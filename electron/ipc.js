const { ipcMain, BrowserWindow } = require('electron')
const storage = require('./storage')
const claudeModule = require('./claude')
const codexModule = require('./codex')
const geminiModule = require('./gemini')
const { estimateTokens, computeTokenBudgetCap, buildFullSystemPrompt } = claudeModule
const { parseMentions } = require('./mentionParser')
const config = require('./config')

const DEBUG = !!process.env.DEBUG_CLAUDE
function debugLog(...args) {
  if (!DEBUG) return
  const ts = new Date().toISOString().slice(11, 23)
  console.log(`\x1b[35m[ipc ${ts}]\x1b[0m`, ...args)
}

storage.ensureDataDir()

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
function validateId(id) {
  if (!id || !UUID_RE.test(id)) throw new Error(`Invalid conversation id: ${id}`)
}

const MAX_AGENTS_PER_SEND = 5

ipcMain.handle('conversations:list', () => storage.listConversations())

ipcMain.handle('conversations:load', (_e, id) => { validateId(id); return storage.loadConversation(id) })

ipcMain.handle('conversations:create', () => storage.createConversation())

ipcMain.handle('conversations:rename', (_e, id, name) => {
  validateId(id)
  return storage.renameConversation(id, name)
})

ipcMain.handle('conversations:delete', (_e, id) => {
  validateId(id)
  return storage.deleteConversation(id)
})

ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary, history, agents, replyToMessageId, summarizedMessageCount) => {
  validateId(id)
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win) return { ok: false, error: 'Window not found' }

  const safeSend = (channel, data) => {
    if (!win.isDestroyed()) win.webContents.send(channel, data)
  }

  const targetAgents = (agents || []).slice(0, MAX_AGENTS_PER_SEND)
  debugLog(`Send message to ${targetAgents.length} agent(s):`, targetAgents.map(a => `${a.name} (${a.model})`).join(', '))
  if (targetAgents.length === 0) {
    return { ok: false, error: 'No agents targeted' }
  }

  // Parse mentions for stdinText (routing stripped)
  const allAgentRoster = (storage.loadAgents().agents || [])
  const activeAgentIds = targetAgents.map(a => a.id)
  const parsed = parseMentions(userMessage, allAgentRoster, activeAgentIds)
  const stdinText = parsed.stdinText

  // Resolve reply-to message
  const fullMessages = history || []
  let replyToMessage = null
  if (replyToMessageId) {
    replyToMessage = fullMessages.find(m => m.id === replyToMessageId)
    if (!replyToMessage) {
      // Fallback for old messages without id — match by timestamp
      replyToMessage = fullMessages.find(m => m.timestamp === replyToMessageId)
    }
  }

  // Exclude already-summarized messages from transcript (summary covers them)
  const unsummarizedMessages = summarizedMessageCount > 0
    ? fullMessages.slice(summarizedMessageCount)
    : fullMessages

  // Token-budget history cap (applied to unsummarized messages only)
  const numActiveAgents = targetAgents.length
  const historyCap = computeTokenBudgetCap(unsummarizedMessages)

  // Build per-agent system prompts
  const systemPrompts = {}
  for (const agent of targetAgents) {
    systemPrompts[agent.id] = buildFullSystemPrompt({
      summary,
      messages: unsummarizedMessages,
      agents: allAgentRoster,
      agentName: agent.name,
      agentInstruction: agent.instruction,
      numActiveAgents,
      replyToMessage,
      historyCap,
    })
  }

  debugLog('System prompt for first agent:\n', systemPrompts[targetAgents[0].id])
  debugLog('Stdin:', stdinText)

  // Save user message to disk
  await storage.appendMessage(id, {
    role: 'user',
    content: userMessage,
    timestamp: new Date().toISOString(),
    targetAgentIds: activeAgentIds,
    replyToMessageId: replyToMessageId || undefined,
  })

  // Spawn parallel subprocesses
  const promises = targetAgents.map(agent => {
    const agentId = agent.id
    const startTime = Date.now()
    const systemPrompt = systemPrompts[agentId]
    const toolUses = []

    const providerModule = { claude: claudeModule, codex: codexModule, gemini: geminiModule }[agent.provider] || claudeModule
    return providerModule.sendMessage(
      stdinText,
      summary,
      history,
      (chunk) => safeSend('stream:chunk', { agentId, text: chunk }),
      (info)  => safeSend('stream:rate-limit', { agentId, ...info }),
      (tool)  => {
        toolUses.push({ tool, timestamp: new Date().toISOString() })
        safeSend('stream:tool-start', { agentId, tool })
      },
      (text)  => safeSend('stream:intermediate', { agentId, text }),
      agent.model,
      systemPrompt
    ).then(async (result) => {
      const duration_ms = Date.now() - startTime
      const msg = {
        role: 'assistant',
        content: result,
        timestamp: new Date().toISOString(),
        duration_ms,
        agentId,
        agentName: agent.name,
        agentAvatar: agent.avatar,
      }
      if (replyToMessageId) msg.replyToMessageId = replyToMessageId
      if (toolUses.length > 0) msg.toolUses = toolUses
      await storage.appendMessage(id, msg)
      safeSend('stream:end', { agentId, result })
    }).catch((err) => {
      safeSend('stream:error', { agentId, error: err.message })
    })
  })

  Promise.allSettled(promises).then(() => {
    // Evaluate hybrid summary trigger before notifying renderer
    const conv = storage.loadConversation(id)
    const summarizedCount = conv.summarizedMessageCount || 0
    const unsummarizedMessages = conv.messages.slice(summarizedCount)
    const unsummarizedCount = unsummarizedMessages.length
    let unsummarizedTokens = 0
    for (const m of unsummarizedMessages) unsummarizedTokens += estimateTokens(m.content)

    if (unsummarizedTokens > config.SUMMARY_TOKEN_THRESHOLD || unsummarizedCount > config.SUMMARY_MSG_THRESHOLD) {
      debugLog(`Summary trigger: ${unsummarizedCount} msgs, ~${unsummarizedTokens}t unsummarized`)
      const summaryModule = { claude: claudeModule, codex: codexModule, gemini: geminiModule }[config.SUMMARY_PROVIDER] || claudeModule
      summaryModule.generateSummary(
        id,
        conv.summary || '',
        unsummarizedMessages,
        (summary) => storage.saveSummary(id, summary, conv.messages.length, false),
        () => storage.saveSummary(id, conv.summary || '', undefined, true)
      )
    }

    safeSend('stream:all-done')
  }).catch(() => {})

  return { ok: true }
})

ipcMain.handle('providers:check', () => ({
  claude: claudeModule.checkCLI(),
  codex: codexModule.checkCLI(),
  gemini: geminiModule.checkCLI(),
}))

ipcMain.handle('provider:verify', (_e, providerName) => {
  const modules = { claude: claudeModule, codex: codexModule, gemini: geminiModule }
  const mod = modules[providerName]
  if (mod?.launchAuth) mod.launchAuth()
})

ipcMain.handle('agents:load', () => storage.loadAgents())

ipcMain.handle('agents:save', (_e, data) => {
  storage.saveAgents(data)
  return { ok: true }
})

ipcMain.handle('agents:count-usage', (_e, agentId) => {
  return { count: storage.countAgentUsage(agentId) }
})

ipcMain.handle('conversations:update-agents', async (_e, id, activeAgentIds) => {
  validateId(id)
  await storage.updateConversationAgents(id, activeAgentIds)
  return { ok: true }
})

ipcMain.handle('config:thresholds', () => ({
  summaryTokenThreshold: config.SUMMARY_TOKEN_THRESHOLD,
  summaryMsgThreshold: config.SUMMARY_MSG_THRESHOLD,
}))
