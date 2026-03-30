const fs = require('fs')
const path = require('path')
const os = require('os')
const { randomUUID: uuidv4 } = require('crypto')

const DATA_DIR = path.join(os.homedir(), '.claude-chatbot', 'conversations')
const INDEX_PATH = path.join(DATA_DIR, 'index.json')
const AGENTS_PATH = path.join(os.homedir(), '.claude-chatbot', 'agents.json')

const writeQueues = new Map() // convId → Promise chain

function queueWrite(convId, writeFn) {
  const prev = writeQueues.get(convId) || Promise.resolve()
  const next = prev.then(() => writeFn()).catch((err) => { console.error('queueWrite error:', err) })
  writeQueues.set(convId, next)
  return next
}

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(INDEX_PATH)) {
    fs.writeFileSync(INDEX_PATH, JSON.stringify([]), 'utf8')
  }
}

function readIndex() {
  return JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'))
}

function writeIndex(index) {
  const sorted = [...index].sort(
    (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
  )
  fs.writeFileSync(INDEX_PATH, JSON.stringify(sorted, null, 2), 'utf8')
}

function convPath(id) {
  return path.join(DATA_DIR, `${id}.json`)
}

function readConversation(id) {
  return JSON.parse(fs.readFileSync(convPath(id), 'utf8'))
}

function writeConversation(conv) {
  fs.writeFileSync(convPath(conv.id), JSON.stringify(conv, null, 2), 'utf8')
}

function listConversations() {
  return readIndex()
}

function loadConversation(id) {
  return readConversation(id)
}

function createConversation() {
  ensureDataDir()
  const now = new Date().toISOString()
  const conv = {
    id: uuidv4(),
    name: 'New Conversation',
    createdAt: now,
    updatedAt: now,
    summary: '',
    messages: [],
  }
  writeConversation(conv)
  // Do NOT write to index yet — index entry is added on first message send
  return conv
}

function renameConversation(id, rawName) {
  const trimmed = rawName.trim()
  if (!trimmed) return readConversation(id) // ignore empty rename

  const name = trimmed.length > 60 ? trimmed.slice(0, 60) + '…' : trimmed

  const conv = readConversation(id)
  const now = new Date().toISOString()
  conv.name = name
  conv.updatedAt = now
  writeConversation(conv)

  const index = readIndex()
  const entry = index.find((e) => e.id === id)
  if (entry) {
    entry.name = name
    entry.updatedAt = now
    writeIndex(index)
  }
  return conv
}

function deleteConversation(id) {
  const convFile = convPath(id)
  if (fs.existsSync(convFile)) fs.unlinkSync(convFile)

  const index = readIndex()
  writeIndex(index.filter((e) => e.id !== id))
}

function appendMessage(id, message) {
  return queueWrite(id, async () => {
    const conv = readConversation(id)
    if (!message.id) message.id = uuidv4()
    conv.messages.push(message)
    const now = new Date().toISOString()
    conv.updatedAt = now

    // Set name from first user message if still default
    if (conv.name === 'New Conversation' && message.role === 'user') {
      // Strip @mentions for a cleaner display name
      const raw = message.content.replace(/(?<!\w)@\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()
      conv.name = raw.length > 60 ? raw.slice(0, 60) + '…' : (raw || 'New Conversation')
    }

    // Persist activeAgentIds from user message targets
    if (message.role === 'user' && message.targetAgentIds) {
      const existing = conv.activeAgentIds || []
      const merged = [...new Set([...existing, ...message.targetAgentIds])]
      conv.activeAgentIds = merged
    }

    writeConversation(conv)

    // Upsert index entry
    const index = readIndex()
    const existing = index.find((e) => e.id === id)
    if (existing) {
      existing.name = conv.name
      existing.updatedAt = now
      if (conv.activeAgentIds) existing.activeAgentIds = conv.activeAgentIds
    } else {
      const entry = { id: conv.id, name: conv.name, updatedAt: now }
      if (conv.activeAgentIds) entry.activeAgentIds = conv.activeAgentIds
      index.push(entry)
    }
    writeIndex(index)

    return conv
  })
}

function updateConversationAgents(id, activeAgentIds) {
  return queueWrite(id, async () => {
    const conv = readConversation(id)
    conv.activeAgentIds = activeAgentIds
    writeConversation(conv)
    return conv
  })
}

function countAgentUsage(agentId) {
  const index = readIndex()
  let count = 0
  for (const entry of index) {
    if (entry.activeAgentIds && entry.activeAgentIds.includes(agentId)) {
      count++
    }
  }
  return count
}

function saveSummary(id, summary, summarizedMessageCount, summaryStale) {
  return queueWrite(id, async () => {
    const conv = readConversation(id)
    const now = new Date().toISOString()
    conv.summary = summary
    if (summarizedMessageCount != null) {
      conv.summarizedMessageCount = summarizedMessageCount
      conv.foldCount = (conv.foldCount || 0) + 1
    }
    conv.summaryStale = !!summaryStale
    conv.updatedAt = now
    writeConversation(conv)

    const index = readIndex()
    const entry = index.find((e) => e.id === id)
    if (entry) {
      entry.updatedAt = now
      writeIndex(index)
    }
  })
}

function getDefaultAgents() {
  return {
    activeAgentId: uuidv4(),
    agents: [],
  }
}

function loadAgents() {
  fs.mkdirSync(path.dirname(AGENTS_PATH), { recursive: true })
  if (!fs.existsSync(AGENTS_PATH)) {
    const data = getDefaultAgents()
    data.agents.push({
      id: data.activeAgentId,
      name: 'Claude',
      instruction: '',
      model: 'sonnet',
      avatar: 'bot',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deletedAt: null,
    })
    fs.writeFileSync(AGENTS_PATH, JSON.stringify(data, null, 2), 'utf8')
    return data
  }
  const data = JSON.parse(fs.readFileSync(AGENTS_PATH, 'utf8'))
  const config = require('./config')
  for (const agent of data.agents || []) {
    agent.provider = agent.provider || 'claude'
    if (!config.PROVIDER_MODELS[agent.provider]) agent.provider = 'claude'
    const validModels = config.PROVIDER_MODELS[agent.provider]
    if (!validModels.includes(agent.model)) agent.model = config.PROVIDER_DEFAULT_MODEL[agent.provider]
  }
  return data
}

function saveAgents(data) {
  fs.mkdirSync(path.dirname(AGENTS_PATH), { recursive: true })
  fs.writeFileSync(AGENTS_PATH, JSON.stringify(data, null, 2), 'utf8')
}

module.exports = {
  ensureDataDir,
  listConversations,
  loadConversation,
  createConversation,
  renameConversation,
  deleteConversation,
  appendMessage,
  saveSummary,
  loadAgents,
  saveAgents,
  updateConversationAgents,
  countAgentUsage,
}
