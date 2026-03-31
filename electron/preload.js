const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  // Conversations
  listConversations: () => ipcRenderer.invoke('conversations:list'),
  loadConversation: (id) => ipcRenderer.invoke('conversations:load', id),
  createConversation: () => ipcRenderer.invoke('conversations:create'),
  renameConversation: (id, name) => ipcRenderer.invoke('conversations:rename', id, name),
  deleteConversation: (id) => ipcRenderer.invoke('conversations:delete', id),
  updateConversationAgents: (id, activeAgentIds) => ipcRenderer.invoke('conversations:update-agents', id, activeAgentIds),

  // Agents
  loadAgents: () => ipcRenderer.invoke('agents:load'),
  saveAgents: (data) => ipcRenderer.invoke('agents:save', data),
  countAgentUsage: (agentId) => ipcRenderer.invoke('agents:count-usage', agentId),

  // Messaging — agents is an array of { id, name, instruction, model, avatar }
  sendMessage: (id, message, summary, history, agents, replyToMessageId, summarizedMessageCount) =>
    ipcRenderer.invoke('conversations:send-message', id, message, summary, history, agents, replyToMessageId, summarizedMessageCount),

  // Streaming events from main → renderer (all payloads are objects with agentId)
  onStreamChunk: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('stream:chunk', listener)
    return () => ipcRenderer.removeListener('stream:chunk', listener)
  },
  onStreamEnd: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('stream:end', listener)
    return () => ipcRenderer.removeListener('stream:end', listener)
  },
  onStreamError: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('stream:error', listener)
    return () => ipcRenderer.removeListener('stream:error', listener)
  },
  onRateLimit: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('stream:rate-limit', listener)
    return () => ipcRenderer.removeListener('stream:rate-limit', listener)
  },
  onToolStart: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('stream:tool-start', listener)
    return () => ipcRenderer.removeListener('stream:tool-start', listener)
  },
  onIntermediateText: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('stream:intermediate', listener)
    return () => ipcRenderer.removeListener('stream:intermediate', listener)
  },
  onAllDone: (callback) => {
    const listener = (_event) => callback()
    ipcRenderer.on('stream:all-done', listener)
    return () => ipcRenderer.removeListener('stream:all-done', listener)
  },

  // Provider CLI checks
  checkProviders: () => ipcRenderer.invoke('providers:check'),
  verifyProvider: (provider) => ipcRenderer.invoke('provider:verify', provider),

  // Config
  getThresholds: () => ipcRenderer.invoke('config:thresholds'),
})
