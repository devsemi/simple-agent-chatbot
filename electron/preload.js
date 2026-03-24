const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  // Conversations
  listConversations: () => ipcRenderer.invoke('conversations:list'),
  loadConversation: (id) => ipcRenderer.invoke('conversations:load', id),
  createConversation: () => ipcRenderer.invoke('conversations:create'),
  renameConversation: (id, name) => ipcRenderer.invoke('conversations:rename', id, name),
  deleteConversation: (id) => ipcRenderer.invoke('conversations:delete', id),

  // Messaging
  sendMessage: (id, message, summary) =>
    ipcRenderer.invoke('conversations:send-message', id, message, summary),
  generateSummary: (id, messages) =>
    ipcRenderer.invoke('conversations:generate-summary', id, messages),

  // Streaming events from main → renderer
  onStreamChunk: (callback) => {
    ipcRenderer.on('stream:chunk', (_event, chunk) => callback(chunk))
    return () => ipcRenderer.removeAllListeners('stream:chunk')
  },
  onStreamEnd: (callback) => {
    ipcRenderer.on('stream:end', (_event, result) => callback(result))
    return () => ipcRenderer.removeAllListeners('stream:end')
  },
  onStreamError: (callback) => {
    ipcRenderer.on('stream:error', (_event, error) => callback(error))
    return () => ipcRenderer.removeAllListeners('stream:error')
  },
  onRateLimit: (callback) => {
    ipcRenderer.on('stream:rate-limit', (_event, info) => callback(info))
    return () => ipcRenderer.removeAllListeners('stream:rate-limit')
  },
  onToolStart: (callback) => {
    ipcRenderer.on('stream:tool-start', (_event, tool) => callback(tool))
    return () => ipcRenderer.removeAllListeners('stream:tool-start')
  },

  // Claude CLI check
  checkClaude: () => ipcRenderer.invoke('claude:check'),
})
