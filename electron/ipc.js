const { ipcMain, BrowserWindow } = require('electron')
const storage = require('./storage')
const { resolveCLI, buildFullSystemPrompt, sendMessage, generateSummary } = require('./claude')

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

ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary, history, agents) => {
  validateId(id)
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win) return { ok: false, error: 'Window not found' }

  // Guard against sending to a destroyed window during async streaming
  const safeSend = (channel, data) => {
    if (!win.isDestroyed()) win.webContents.send(channel, data)
  }

  // agents is an array of { id, name, instruction, model, avatar }
  // Enforce max agents cap
  const targetAgents = (agents || []).slice(0, MAX_AGENTS_PER_SEND)
  if (targetAgents.length === 0) {
    return { ok: false, error: 'No agents targeted' }
  }

  // Build per-agent system prompts
  const sentSystemPrompts = {}
  for (const agent of targetAgents) {
    sentSystemPrompts[agent.id] = buildFullSystemPrompt(
      summary, history || [], agent.name, agent.instruction
    )
  }

  // Save user message to disk (single write, before any subprocess)
  await storage.appendMessage(id, {
    role: 'user',
    content: userMessage,
    timestamp: new Date().toISOString(),
    targetAgentIds: targetAgents.map(a => a.id),
    sentSystemPrompts,
  })

  // Spawn parallel subprocesses — fire-and-forget pattern.
  // Return immediately so the renderer's await resolves; results arrive via stream:* events.
  const promises = targetAgents.map(agent => {
    const agentId = agent.id
    const startTime = Date.now()
    const systemPrompt = sentSystemPrompts[agentId]

    return sendMessage(
      userMessage,
      summary,
      history,
      (chunk) => safeSend('stream:chunk', { agentId, text: chunk }),
      (info)  => safeSend('stream:rate-limit', { agentId, ...info }),
      (tool)  => safeSend('stream:tool-start', { agentId, tool }),
      agent.model,
      systemPrompt
    ).then(async (result) => {
      const duration_ms = Date.now() - startTime
      await storage.appendMessage(id, {
        role: 'assistant',
        content: result,
        timestamp: new Date().toISOString(),
        duration_ms,
        agentId,
        agentName: agent.name,
        agentAvatar: agent.avatar,
        sentSystemPrompt: systemPrompt,
      })
      safeSend('stream:end', { agentId, result })
    }).catch((err) => {
      safeSend('stream:error', { agentId, error: err.message })
    })
  })

  // Return immediately — don't block the IPC call on subprocess completion.
  // After all agents resolve, signal all-done to the renderer.
  Promise.allSettled(promises).then(() => {
    safeSend('stream:all-done')
  }).catch(() => {})

  return { ok: true }
})

ipcMain.handle('conversations:generate-summary', (_e, id, messages) => {
  generateSummary(id, messages, (summary) => {
    storage.saveSummary(id, summary)
  })
  return { ok: true } // fire-and-forget
})

ipcMain.handle('claude:check', () => {
  const path = resolveCLI()
  return { found: !!path, path }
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
