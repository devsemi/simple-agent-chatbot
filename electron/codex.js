const { execFileSync, spawn } = require('child_process')
const os = require('os')
const config = require('./config')

const HOME = os.homedir()
let _codexPath = null
const DEBUG = !!process.env.DEBUG_CODEX

function debugLog(...args) {
  if (!DEBUG) return
  const ts = new Date().toISOString().slice(11, 23)
  console.log(`\x1b[33m[codex ${ts}]\x1b[0m`, ...args)
}

function debugSection(title, content) {
  if (!DEBUG) return
  const ts = new Date().toISOString().slice(11, 23)
  const divider = '─'.repeat(60)
  console.log(`\x1b[33m[codex ${ts}]\x1b[0m \x1b[1m${title}\x1b[0m`)
  console.log(`\x1b[90m${divider}\x1b[0m`)
  console.log(content)
  console.log(`\x1b[90m${divider}\x1b[0m`)
}

function resolveCLI() {
  if (_codexPath) return _codexPath
  try {
    const result = execFileSync('/usr/bin/which', ['codex'], { encoding: 'utf8' }).trim()
    _codexPath = result || null
    return _codexPath
  } catch {
    return null
  }
}

function checkCLI() {
  return !!resolveCLI()
}

/**
 * Spawn codex for a user message. Delivers the full response via onChunk (single call).
 * Returns a promise that resolves with the final result text, or rejects on error.
 *
 * @param {string} userMessage
 * @param {string} summary - unused (kept for signature parity with claude.js)
 * @param {Array} history - unused (kept for signature parity)
 * @param {function} onChunk - called once with the complete response text
 * @param {function} [onRateLimit] - unused (Codex does not emit rate limit events)
 * @param {function} [onToolStart] - called with tool name when web search starts
 * @param {function} [onIntermediateText] - unused (Codex has no intermediate text)
 * @param {string} [model] - model alias, defaults to gpt-5.3-codex
 * @param {string} [systemPrompt] - pre-built system prompt
 * @returns {Promise<string>} - the final result text
 */
function sendMessage(userMessage, summary, history, onChunk, onRateLimit, onToolStart, onIntermediateText, model, systemPrompt) {
  return new Promise((resolve, reject) => {
    const cli = resolveCLI()
    if (!cli) return reject(new Error('codex CLI not found'))

    // Combine system prompt and user message into a single prompt
    let combinedPrompt = ''
    if (systemPrompt) {
      combinedPrompt += '<system instructions>\n' + systemPrompt + '\n</system instructions>\n\n'
    }
    combinedPrompt += '<user message>\n' + userMessage + '\n</user message>'

    const args = [
      'exec', combinedPrompt,
      '--json',
      '--ephemeral',
      '-m', model || 'gpt-5.3-codex',
      '--full-auto',
      '--skip-git-repo-check',
      '-C', HOME,
      '-s', 'read-only',
    ]

    debugLog(`Spawning: codex exec --model ${model || 'gpt-5.3-codex'}`)
    debugSection('COMBINED PROMPT', combinedPrompt.slice(0, 2000) + (combinedPrompt.length > 2000 ? '\n… (truncated)' : ''))

    const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: HOME })

    let buffer = ''
    let resultText = ''
    let resolved = false
    let stderr = ''

    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (data) => {
      buffer += data
      const lines = buffer.split('\n')
      buffer = lines.pop() // keep incomplete line in buffer

      for (const line of lines) {
        if (!line.trim()) continue
        try {
          const event = JSON.parse(line)

          if (event.type === 'item.started') {
            const item = event.item || {}
            if (item.type === 'web_search' && onToolStart) {
              debugLog('Tool start: WebSearch')
              onToolStart('WebSearch')
            }
          } else if (event.type === 'item.completed') {
            const item = event.item || {}
            if (item.type === 'web_search' && item.action?.type === 'open_page' && onToolStart) {
              debugLog('Tool: WebFetch —', item.action.url?.slice(0, 100))
              onToolStart('WebFetch')
            } else if (item.type === 'agent_message' && item.text) {
              debugLog('Agent message received:', item.text.slice(0, 200))
              resultText += (resultText ? '\n\n' : '') + item.text
            }
          } else if (event.type === 'turn.completed') {
            debugLog('Turn completed. Usage:', JSON.stringify(event.usage || {}))
            if (!resolved && resultText) {
              resolved = true
              onChunk(resultText)
              resolve(resultText)
            }
          }
        } catch {
          // skip malformed JSON lines
        }
      }
    })

    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (d) => { stderr += d })

    proc.on('error', reject)
    proc.on('close', (code) => {
      if (stderr) debugLog('Stderr:', stderr.slice(0, 500))

      if (resolved) return

      // Process any remaining buffer
      if (buffer.trim()) {
        try {
          const event = JSON.parse(buffer)
          if (event.type === 'item.completed' && event.item?.type === 'agent_message' && event.item.text) {
            resultText += (resultText ? '\n\n' : '') + event.item.text
          }
        } catch { /* skip */ }
      }

      if (resultText) {
        onChunk(resultText)
        resolve(resultText)
      } else if (code !== 0 && code !== null) {
        reject(new Error(`codex exited with code ${code}`))
      } else {
        reject(new Error('Empty response from Codex'))
      }
    })
  })
}

// Track per-conversation in-progress and pending-refresh flags
const _summaryInProgress = {}
const _summaryPendingRefresh = {}

function _checkPendingRefresh(conversationId) {
  const pending = _summaryPendingRefresh[conversationId]
  if (!pending) return
  delete _summaryPendingRefresh[conversationId]
  debugLog('Summary: processing pending refresh for', conversationId)
  const storage = require('./storage')
  const conv = storage.loadConversation(conversationId)
  const summarizedCount = conv.summarizedMessageCount || 0
  const unsummarizedMessages = conv.messages.slice(summarizedCount)
  if (unsummarizedMessages.length > 0) {
    generateSummary(conversationId, conv.summary || '', unsummarizedMessages, pending.onSuccess, pending.onFailure)
  }
}

/**
 * Summary generation via Codex CLI.
 * Same signature as claude.js generateSummary.
 */
function generateSummary(conversationId, existingSummary, newMessages, onSuccess, onFailure) {
  if (_summaryInProgress[conversationId]) {
    debugLog('Summary already in progress for', conversationId, '— flagging pending refresh')
    _summaryPendingRefresh[conversationId] = { onSuccess, onFailure }
    return
  }
  _summaryInProgress[conversationId] = true

  const cli = resolveCLI()
  if (!cli) {
    debugLog('Summary: CLI not found')
    _summaryInProgress[conversationId] = false
    if (onFailure) onFailure()
    return
  }

  const formatted = newMessages
    .map((m) => {
      if (m.role === 'user') {
        const clean = m.content.replace(/(?<!\w)@\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()
        return `--- User ---\n${clean}`
      }
      if (m.agentName) return `--- ${m.agentName} ---\n${m.content}`
      return `--- Assistant ---\n${m.content}`
    })
    .join('\n\n')

  let prompt
  if (existingSummary) {
    prompt = config.SUMMARY_PROMPT_FOLD
      .replace('{existingSummary}', existingSummary)
      .replace('{formatted}', formatted)
  } else {
    prompt = config.SUMMARY_PROMPT_INITIAL
      .replace('{formatted}', formatted)
  }

  debugLog(`Summary: starting for ${conversationId} (${newMessages.length} new messages)`)
  debugSection('SUMMARY PROMPT', prompt)

  const args = [
    'exec', prompt,
    '--json',
    '--ephemeral',
    '-m', config.SUMMARY_MODEL,
    '--full-auto',
    '--skip-git-repo-check',
    '-C', HOME,
    '-s', 'read-only',
  ]

  const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: HOME })

  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    proc.kill()
    debugLog('Summary: TIMEOUT after', config.SUMMARY_TIMEOUT_MS, 'ms')
    delete _summaryInProgress[conversationId]
    if (onFailure) onFailure()
    _checkPendingRefresh(conversationId)
  }, config.SUMMARY_TIMEOUT_MS)

  let buffer = ''
  let resultText = ''
  let stderr = ''

  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (data) => {
    buffer += data
    const lines = buffer.split('\n')
    buffer = lines.pop()

    for (const line of lines) {
      if (!line.trim()) continue
      try {
        const event = JSON.parse(line)
        if (event.type === 'item.completed' && event.item?.type === 'agent_message' && event.item.text) {
          resultText += (resultText ? '\n\n' : '') + event.item.text
        }
      } catch { /* skip */ }
    }
  })

  proc.stderr.setEncoding('utf8')
  proc.stderr.on('data', (d) => { stderr += d })

  proc.on('close', (code) => {
    if (timedOut) return
    clearTimeout(timeout)
    delete _summaryInProgress[conversationId]
    if (stderr) debugLog('Summary stderr:', stderr.slice(0, 500))
    debugLog('Summary: process exited with code', code)

    if (resultText) {
      debugLog('Summary: SUCCESS —', resultText.slice(0, 200))
      onSuccess(resultText)
    } else {
      debugLog('Summary: FAILED — no agent_message in output')
      if (onFailure) onFailure()
    }
    _checkPendingRefresh(conversationId)
  })

  proc.on('error', (err) => {
    if (timedOut) return
    clearTimeout(timeout)
    delete _summaryInProgress[conversationId]
    debugLog('Summary: FAILED — process error:', err.message)
    if (onFailure) onFailure()
    _checkPendingRefresh(conversationId)
  })
}

function launchAuth() {
  const cliPath = resolveCLI() || 'codex'
  require('child_process').execFile('/usr/bin/osascript', [
    '-e', `tell application "Terminal" to do script "${cliPath} login"`,
    '-e', 'tell application "Terminal" to activate',
  ], (err) => {
    if (err) console.error('[codex] launchAuth error:', err.message)
  })
}

module.exports = { resolveCLI, checkCLI, sendMessage, generateSummary, launchAuth }
