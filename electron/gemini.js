const { execFileSync, spawn } = require('child_process')
const os = require('os')
const fs = require('fs')
const crypto = require('crypto')
const config = require('./config')

const HOME = os.homedir()
const path = require('path')
const GEMINI_CWD = path.join(HOME, '.claude-chatbot', 'gemini-cwd')

// Ensure the empty cwd directory exists
if (!fs.existsSync(GEMINI_CWD)) {
  fs.mkdirSync(GEMINI_CWD, { recursive: true })
}
let _geminiPath = null
const DEBUG = !!process.env.DEBUG_GEMINI

function debugLog(...args) {
  if (!DEBUG) return
  const ts = new Date().toISOString().slice(11, 23)
  console.log(`\x1b[32m[gemini ${ts}]\x1b[0m`, ...args)
}

function debugSection(title, content) {
  if (!DEBUG) return
  const ts = new Date().toISOString().slice(11, 23)
  const divider = '─'.repeat(60)
  console.log(`\x1b[32m[gemini ${ts}]\x1b[0m \x1b[1m${title}\x1b[0m`)
  console.log(`\x1b[90m${divider}\x1b[0m`)
  console.log(content)
  console.log(`\x1b[90m${divider}\x1b[0m`)
}

function resolveCLI() {
  if (_geminiPath) return _geminiPath
  try {
    const result = execFileSync('/usr/bin/which', ['gemini'], { encoding: 'utf8' }).trim()
    _geminiPath = result || null
    return _geminiPath
  } catch {
    return null
  }
}

function checkCLI() {
  return !!resolveCLI()
}

/**
 * Write content to a temp file for GEMINI_SYSTEM_MD.
 * Returns the file path.
 */
function writeTempSystemPrompt(content) {
  const id = crypto.randomUUID()
  const filePath = `/tmp/gemini-${id}.md`
  fs.writeFileSync(filePath, content, 'utf8')
  return filePath
}

/**
 * Best-effort cleanup of a temp file.
 */
function cleanupTempFile(filePath) {
  if (!filePath) return
  fs.unlink(filePath, () => {})
}

/**
 * Spawn gemini for a user message. Streams incremental text deltas.
 * Returns a promise that resolves with the final result text, or rejects on error.
 *
 * @param {string} userMessage
 * @param {string} summary - unused (kept for signature parity with claude.js)
 * @param {Array} history - unused (kept for signature parity)
 * @param {function} onChunk - called with each streamed text delta
 * @param {function} [onRateLimit] - unused (Gemini does not emit rate limit events)
 * @param {function} [onToolStart] - called with tool name when tool_use event arrives
 * @param {function} [onIntermediateText] - unused (Gemini has no pre-tool intermediate text)
 * @param {string} [model] - model name, defaults to gemini-2.5-flash
 * @param {string} [systemPrompt] - pre-built system prompt
 * @returns {Promise<string>} - the final result text
 */
function sendMessage(userMessage, summary, history, onChunk, onRateLimit, onToolStart, onIntermediateText, model, systemPrompt) {
  return new Promise((resolve, reject) => {
    const cli = resolveCLI()
    if (!cli) return reject(new Error('gemini CLI not found'))

    // Write system prompt to temp file for GEMINI_SYSTEM_MD
    let tempFile = null
    if (systemPrompt) {
      tempFile = writeTempSystemPrompt(systemPrompt)
    }

    const args = [
      '-p', userMessage,
      '--output-format', 'stream-json',
      '-m', model || 'gemini-2.5-flash',
      '--approval-mode', 'yolo',
    ]

    debugLog(`Spawning: gemini --model ${model || 'gemini-2.5-flash'}`)
    debugSection('SYSTEM PROMPT', (systemPrompt || '(none)').slice(0, 2000) + ((systemPrompt || '').length > 2000 ? '\n… (truncated)' : ''))
    debugSection('USER MESSAGE (-p)', userMessage)

    const env = tempFile ? { ...process.env, GEMINI_SYSTEM_MD: tempFile } : { ...process.env }
    const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: GEMINI_CWD, env })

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

          if (event.type === 'message' && event.role === 'assistant' && event.delta === true) {
            // Incremental text delta — stream to UI
            if (event.content) {
              onChunk(event.content)
              resultText += event.content
            }
          } else if (event.type === 'tool_use') {
            if (event.tool_name === 'google_web_search' && onToolStart) {
              debugLog('Tool start: WebSearch')
              onToolStart('WebSearch')
            } else if (onToolStart) {
              debugLog(`Tool start: ${event.tool_name}`)
              onToolStart(event.tool_name)
            }
          } else if (event.type === 'result') {
            debugLog('Result event. Status:', event.status, 'Stats:', JSON.stringify(event.stats || {}))
            if (event.status !== 'success') {
              resolved = true
              cleanupTempFile(tempFile)
              reject(new Error(`Gemini returned status: ${event.status}`))
            } else if (!resolved && !resultText) {
              debugLog('Result event success but no text accumulated')
            } else if (!resolved && resultText) {
              resolved = true
              debugSection('RESULT', resultText.slice(0, 500) + (resultText.length > 500 ? '\n… (truncated)' : ''))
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

    proc.on('error', (err) => {
      cleanupTempFile(tempFile)
      reject(err)
    })

    proc.on('close', (code) => {
      cleanupTempFile(tempFile)
      if (stderr) debugLog('Stderr:', stderr.slice(0, 500))

      if (resolved) return

      // Process any remaining buffer
      if (buffer.trim()) {
        try {
          const event = JSON.parse(buffer)
          if (event.type === 'message' && event.role === 'assistant' && event.delta === true && event.content) {
            resultText += event.content
            onChunk(event.content)
          }
        } catch { /* skip */ }
      }

      if (resultText) {
        resolve(resultText)
      } else if (code !== 0 && code !== null) {
        reject(new Error(`gemini exited with code ${code}`))
      } else {
        reject(new Error('Empty response from Gemini'))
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
 * Summary generation via Gemini CLI.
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

  // Write minimal system prompt to temp file
  const tempFile = writeTempSystemPrompt('You are a summarization assistant.')

  const args = [
    '-p', prompt,
    '--output-format', 'json',
    '-m', config.SUMMARY_MODEL,
    '--approval-mode', 'plan',
  ]

  const env = { ...process.env, GEMINI_SYSTEM_MD: tempFile }
  const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: GEMINI_CWD, env })

  let timedOut = false
  const timeout = setTimeout(() => {
    timedOut = true
    proc.kill()
    debugLog('Summary: TIMEOUT after', config.SUMMARY_TIMEOUT_MS, 'ms')
    cleanupTempFile(tempFile)
    delete _summaryInProgress[conversationId]
    if (onFailure) onFailure()
    _checkPendingRefresh(conversationId)
  }, config.SUMMARY_TIMEOUT_MS)

  let output = ''
  let stderr = ''

  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (d) => { output += d })
  proc.stderr.setEncoding('utf8')
  proc.stderr.on('data', (d) => { stderr += d })

  proc.on('close', (code) => {
    if (timedOut) return
    clearTimeout(timeout)
    cleanupTempFile(tempFile)
    delete _summaryInProgress[conversationId]
    if (stderr) debugLog('Summary stderr:', stderr.slice(0, 500))
    debugLog('Summary: process exited with code', code)

    try {
      // --output-format json produces a single JSON object with a response field
      const result = JSON.parse(output)
      const summary = result.response || ''
      if (summary) {
        debugLog('Summary: SUCCESS —', summary.slice(0, 200))
        onSuccess(summary)
      } else {
        debugLog('Summary: FAILED — no response in output. Raw output:', output.slice(0, 500))
        if (onFailure) onFailure()
      }
    } catch {
      debugLog('Summary: FAILED — parse error. Raw output:', output.slice(0, 500))
      if (onFailure) onFailure()
    }
    _checkPendingRefresh(conversationId)
  })

  proc.on('error', (err) => {
    if (timedOut) return
    clearTimeout(timeout)
    cleanupTempFile(tempFile)
    delete _summaryInProgress[conversationId]
    debugLog('Summary: FAILED — process error:', err.message)
    if (onFailure) onFailure()
    _checkPendingRefresh(conversationId)
  })
}

function launchAuth() {
  const cliPath = resolveCLI() || 'gemini'
  require('child_process').execFile('/usr/bin/osascript', [
    '-e', `tell application "Terminal" to do script "${cliPath}"`,
    '-e', 'tell application "Terminal" to activate',
  ], (err) => {
    if (err) console.error('[gemini] launchAuth error:', err.message)
  })
}

module.exports = { resolveCLI, checkCLI, sendMessage, generateSummary, launchAuth }
