const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  // Conversations
  listConversations: () => ipcRenderer.invoke('conversations:list'),
  loadConversation: (id) => ipcRenderer.invoke('conversations:load', id),
  createConversation: () => ipcRenderer.invoke('conversations:create'),
  renameConversation: (id, name) => ipcRenderer.invoke('conversations:rename', id, name),
  deleteConversation: (id) => ipcRenderer.invoke('conversations:delete', id),

  // Agents
  loadAgents: () => ipcRenderer.invoke('agents:load'),
  saveAgents: (data) => ipcRenderer.invoke('agents:save', data),

  // Messaging
  sendMessage: (id, message, summary, history, agent) =>
    ipcRenderer.invoke('conversations:send-message', id, message, summary, history, agent),
  generateSummary: (id, messages) =>
    ipcRenderer.invoke('conversations:generate-summary', id, messages),

  // Streaming events from main → renderer
  onStreamChunk: (callback) => {
    const listener = (_event, chunk) => callback(chunk)
    ipcRenderer.on('stream:chunk', listener)
    return () => ipcRenderer.removeListener('stream:chunk', listener)
  },
  onStreamEnd: (callback) => {
    const listener = (_event, result) => callback(result)
    ipcRenderer.on('stream:end', listener)
    return () => ipcRenderer.removeListener('stream:end', listener)
  },
  onStreamError: (callback) => {
    const listener = (_event, error) => callback(error)
    ipcRenderer.on('stream:error', listener)
    return () => ipcRenderer.removeListener('stream:error', listener)
  },
  onRateLimit: (callback) => {
    const listener = (_event, info) => callback(info)
    ipcRenderer.on('stream:rate-limit', listener)
    return () => ipcRenderer.removeListener('stream:rate-limit', listener)
  },
  onToolStart: (callback) => {
    const listener = (_event, tool) => callback(tool)
    ipcRenderer.on('stream:tool-start', listener)
    return () => ipcRenderer.removeListener('stream:tool-start', listener)
  },

  // Claude CLI check
  checkClaude: () => ipcRenderer.invoke('claude:check'),
})
