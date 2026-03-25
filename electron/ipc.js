const { ipcMain, BrowserWindow } = require('electron')
const storage = require('./storage')
const { resolveCLI, buildFullSystemPrompt, sendMessage, generateSummary } = require('./claude')

storage.ensureDataDir()

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
function validateId(id) {
  if (!id || !UUID_RE.test(id)) throw new Error(`Invalid conversation id: ${id}`)
}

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

ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary, history, agent) => {
  validateId(id)
  const win = BrowserWindow.fromWebContents(event.sender)

  // history is passed from the renderer (selected.messages before the new user message)
  const sentSystemPrompt = buildFullSystemPrompt(summary, history || [], agent?.name, agent?.instruction)
  storage.appendMessage(id, {
    role: 'user',
    content: userMessage,
    timestamp: new Date().toISOString(),
    sentSystemPrompt,
  })

  try {
    const startTime = Date.now()
    const result = await sendMessage(
      userMessage,
      summary,
      history,
      (chunk) => win.webContents.send('stream:chunk', chunk),
      (info)  => win.webContents.send('stream:rate-limit', info),
      (tool)  => win.webContents.send('stream:tool-start', tool),
      agent?.model,
      sentSystemPrompt
    )
    const duration_ms = Date.now() - startTime

    // Append assistant message with authoritative result
    storage.appendMessage(id, {
      role: 'assistant',
      content: result,
      timestamp: new Date().toISOString(),
      duration_ms,
    })

    win.webContents.send('stream:end', result)
    return { ok: true, result }
  } catch (err) {
    win.webContents.send('stream:error', err.message)
    return { ok: false, error: err.message }
  }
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
