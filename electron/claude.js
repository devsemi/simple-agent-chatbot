const { execSync, spawn } = require('child_process')

let _claudePath = null

function resolveCLI() {
  if (_claudePath) return _claudePath
  try {
    _claudePath = execSync('which claude', { shell: true }).toString().trim()
    return _claudePath
  } catch {
    return null
  }
}

function buildSystemPrompt(summary, history) {
  const parts = []
  if (summary) parts.push(`Previous context: ${summary}`)
  if (history && history.length > 0) {
    const transcript = history
      .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n')
    parts.push(`Conversation so far:\n${transcript}`)
  }
  return parts.join('\n\n')
}

/**
 * Spawn claude for a user message. Streams chunks to the provided callbacks.
 * Returns a promise that resolves with the final result text, or rejects on error.
 *
 * @param {string} userMessage
 * @param {string} summary - prior session summary, or '' to omit
 * @param {Array} history - previous messages [{role, content}] in current session
 * @param {function} onChunk - called with each streamed text string
 * @param {function} [onRateLimit] - called with rate_limit_info when rate limited
 * @returns {Promise<string>} - the authoritative final result text
 */
function sendMessage(userMessage, summary, history, onChunk, onRateLimit, onToolStart) {
  return new Promise((resolve, reject) => {
    const cli = resolveCLI()
    if (!cli) return reject(new Error('claude CLI not found'))

    const args = [
      '-p', '--output-format', 'stream-json',
      '--tools', 'WebSearch,WebFetch',
      '--permission-mode', 'bypassPermissions',
      '--disable-slash-commands',
      '--setting-sources', 'project,local',
    ]

    const systemPrompt = buildSystemPrompt(summary, history)
    if (systemPrompt) {
      args.push('--system-prompt', systemPrompt)
    }

    const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'] })

    proc.stdin.write(userMessage)
    proc.stdin.end()

    let buffer = ''

    proc.stdout.on('data', (data) => {
      buffer += data.toString()
      const lines = buffer.split('\n')
      buffer = lines.pop() // keep incomplete line in buffer

      for (const line of lines) {
        if (!line.trim()) continue
        try {
          const event = JSON.parse(line)
          if (event.type === 'assistant') {
            for (const block of event.message?.content ?? []) {
              if (block.type === 'text' && block.text) {
                onChunk(block.text)
              } else if (block.type === 'tool_use' && onToolStart) {
                if (block.name === 'WebSearch') onToolStart('WebSearch')
                if (block.name === 'WebFetch')  onToolStart('WebFetch')
              }
            }
          } else if (event.type === 'rate_limit_event') {
            const info = event.rate_limit_info
            if (info?.status !== 'allowed' && onRateLimit) {
              onRateLimit(info)
            }
          } else if (event.type === 'result') {
            if (event.is_error) {
              reject(new Error(event.result || 'Claude returned an error'))
            } else {
              resolve(event.result)
            }
          }
        } catch {
          // skip unparseable lines
        }
      }
    })

    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code !== 0 && code !== null) {
        reject(new Error(`claude exited with code ${code}`))
      }
    })
  })
}

// Track per-conversation in-progress summary flags
const _summaryInProgress = {}

/**
 * Fire-and-forget summary generation. Silently skips if one is already running.
 *
 * @param {string} conversationId
 * @param {Array} messages - array of {role, content} objects
 * @param {function} onSuccess - called with the summary string on success
 */
function generateSummary(conversationId, messages, onSuccess) {
  if (_summaryInProgress[conversationId]) return
  _summaryInProgress[conversationId] = true

  const cli = resolveCLI()
  if (!cli) {
    _summaryInProgress[conversationId] = false
    return
  }

  const formatted = messages
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n')

  const prompt =
    `Summarize the following conversation in 3-5 sentences, ` +
    `focusing on the key topics and conclusions. Be concise.\n\n${formatted}`

  const args = ['-p', '--output-format', 'json', '--tools', '', '--disable-slash-commands', '--setting-sources', 'project,local']
  const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'] })

  const timeout = setTimeout(() => {
    proc.kill()
    _summaryInProgress[conversationId] = false
  }, 10000)

  proc.stdin.write(prompt)
  proc.stdin.end()

  let output = ''
  proc.stdout.on('data', (d) => { output += d.toString() })

  proc.on('close', () => {
    clearTimeout(timeout)
    _summaryInProgress[conversationId] = false
    try {
      const parsed = JSON.parse(output)
      const summary = parsed.result || ''
      if (summary) onSuccess(summary)
    } catch {
      // skip silently
    }
  })

  proc.on('error', () => {
    clearTimeout(timeout)
    _summaryInProgress[conversationId] = false
  })
}

module.exports = { resolveCLI, buildSystemPrompt, sendMessage, generateSummary }
