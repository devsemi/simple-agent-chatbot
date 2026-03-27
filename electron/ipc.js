const { ipcMain, BrowserWindow } = require('electron')
const storage = require('./storage')
const { resolveCLI, buildFullSystemPrompt, sendMessage, generateSummary, generateDiscussionSummary } = require('./claude')
const {
  resolveCrossReferences,
  buildRecapContent,
  enforceTokenBudget,
  formatDiscussionInjection,
  deduplicatePinsAndRefs,
  estimateTokens,
} = require('./discussion')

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

ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary, history, agents, pinnedMessages) => {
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
  debugLog(`Send message to ${targetAgents.length} agent(s):`, targetAgents.map(a => `${a.name} (${a.model})`).join(', '))
  if (targetAgents.length === 0) {
    return { ok: false, error: 'No agents targeted' }
  }

  // ── Discussion injection ──────────────────────────────
  // Parse the user message for reference mentions, /recap, and routing
  // (parseMentions is ESM, so we use dynamic import)
  const { parseMentions } = await import('../src/mentionParser.js')
  const allAgentRoster = await storage.loadAgents().then(d => d.agents || [])
  const parsed = parseMentions(userMessage, allAgentRoster)

  // Resolve cross-references (search full history, not capped)
  const fullMessages = history || []
  const crossRefResult = resolveCrossReferences(
    parsed.referencedAgentIds,
    fullMessages,
    allAgentRoster
  )

  // Build per-agent discussion content
  const perAgentDiscussion = {}
  for (const agent of targetAgents) {
    let pins = (pinnedMessages || []).map(p => ({
      agentId: p.agentId,
      agentName: p.agentName,
      content: p.content,
      isOffline: !!allAgentRoster.find(a => a.id === p.agentId)?.deletedAt,
    }))

    let refs = crossRefResult.resolved

    // Deduplicate pins vs refs
    const deduped = deduplicatePinsAndRefs(pins, refs)
    pins = deduped.pins
    refs = deduped.refs

    // Build recap content if /recap or agent is new to the conversation
    let recap = []
    const agentHasHistory = fullMessages.some(m => m.role === 'assistant' && m.agentId === agent.id)
    const crossAgentDiscussionExists = fullMessages.some(m =>
      m.role === 'assistant' && m.agentId !== agent.id
    )

    if (parsed.hasRecap || (!agentHasHistory && crossAgentDiscussionExists)) {
      const HISTORY_CAP = 20
      const recentMessages = fullMessages.length > HISTORY_CAP
        ? fullMessages.slice(-HISTORY_CAP)
        : fullMessages
      recap = buildRecapContent(agent.id, recentMessages, allAgentRoster)
    }

    // Enforce token budget
    const budget = enforceTokenBudget({ pins, refs, recap })

    // If recap needs summarization, attempt async haiku summary
    let recapSummary = null
    if (budget.needsSummarization) {
      const recapText = recap.map(r => `[${r.agentName}]: ${r.content}`).join('\n')
      recapSummary = await generateDiscussionSummary(recapText)
      // If summary generation failed, budget.recapBlocks has truncated fallback
    }

    // Build not-found notes for stdin
    let stdinAppend = ''
    for (const name of crossRefResult.notFound) {
      stdinAppend += ` (Note: ${name} has not responded in this conversation.)`
    }

    // Check if this specific agent was self-referenced (target == reference in original text)
    const selfRefRegex = new RegExp(`(?<!\\w)@${agent.name}'s`, 'i')
    if (selfRefRegex.test(userMessage) && parsed.targetAgentIds.includes(agent.id)) {
      stdinAppend += ' (Referring to your most recent response above)'
    }

    const discussionContent = formatDiscussionInjection({
      pinnedBlocks: budget.pinnedBlocks,
      refBlocks: budget.refBlocks,
      recapBlocks: budget.recapBlocks,
      recapSummary,
    })

    perAgentDiscussion[agent.id] = { discussionContent, stdinAppend }
  }

  // Build per-agent system prompts (now with discussion injection)
  const sentSystemPrompts = {}
  for (const agent of targetAgents) {
    const disc = perAgentDiscussion[agent.id]
    sentSystemPrompts[agent.id] = buildFullSystemPrompt(
      summary, history || [], agent.name, agent.instruction, agent.id,
      disc?.discussionContent || undefined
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

  // Use parsed stdinText (routing stripped, refs → bare names, /commands stripped)
  const baseStdinMessage = parsed.stdinText

  // Spawn parallel subprocesses — fire-and-forget pattern.
  // Return immediately so the renderer's await resolves; results arrive via stream:* events.
  const promises = targetAgents.map(agent => {
    const agentId = agent.id
    const startTime = Date.now()
    const systemPrompt = sentSystemPrompts[agentId]
    const toolUses = []

    const disc = perAgentDiscussion[agentId]
    const agentStdin = baseStdinMessage + (disc?.stdinAppend || '')

    return sendMessage(
      agentStdin,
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
        sentSystemPrompt: systemPrompt,
      }
      if (toolUses.length > 0) msg.toolUses = toolUses
      await storage.appendMessage(id, msg)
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
