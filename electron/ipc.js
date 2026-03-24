const { ipcMain, BrowserWindow } = require('electron')
const storage = require('./storage')
const { resolveCLI, buildSystemPrompt, sendMessage, generateSummary } = require('./claude')

storage.ensureDataDir()

ipcMain.handle('conversations:list', () => storage.listConversations())

ipcMain.handle('conversations:load', (_e, id) => storage.loadConversation(id))

ipcMain.handle('conversations:create', () => storage.createConversation())

ipcMain.handle('conversations:rename', (_e, id, name) =>
  storage.renameConversation(id, name)
)

ipcMain.handle('conversations:delete', (_e, id) =>
  storage.deleteConversation(id)
)

ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary) => {
  const win = BrowserWindow.fromWebContents(event.sender)

  // Load history BEFORE appending new user message
  const conv = storage.loadConversation(id)
  const history = conv.messages

  const sentContext = buildSystemPrompt(summary, history)
  storage.appendMessage(id, {
    role: 'user',
    content: userMessage,
    timestamp: new Date().toISOString(),
    sentContext,
  })

  try {
    const result = await sendMessage(
      userMessage,
      summary,
      history,
      (chunk) => win.webContents.send('stream:chunk', chunk),
      (info)  => win.webContents.send('stream:rate-limit', info),
      (tool)  => win.webContents.send('stream:tool-start', tool)
    )

    // Append assistant message with authoritative result
    storage.appendMessage(id, {
      role: 'assistant',
      content: result,
      timestamp: new Date().toISOString(),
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
