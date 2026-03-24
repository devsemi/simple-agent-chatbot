import React, { useState, useEffect, useCallback, useRef } from 'react'
import Sidebar from './components/Sidebar.jsx'
import TopBar from './components/TopBar.jsx'
import ChatArea from './components/ChatArea.jsx'
import InputBar from './components/InputBar.jsx'
import { buildContextString } from './utils.js'

export default function App() {
  const [conversations, setConversations] = useState([])
  const [selected, setSelected] = useState(null) // full conversation object
  const [streaming, setStreaming] = useState(false)
  const lastSummarized = useRef({}) // { [convId]: messageCount } — avoids redundant summary spawns
  const [streamingText, setStreamingText] = useState('')
  const [searchStatus, setSearchStatus] = useState(null)
  const [claudeFound, setClaudeFound] = useState(true)
  const [rateLimitBanner, setRateLimitBanner] = useState(null)

  useEffect(() => {
    if (!window.api) {
      console.error('window.api is not defined — must run inside Electron')
      return
    }
    window.api.checkClaude().then(({ found }) => setClaudeFound(found))
    loadList()
  }, [])

  async function loadList() {
    const list = await window.api.listConversations()
    setConversations(list)
    return list
  }

  async function selectConversation(id) {
    if (streaming) return
    if (selected && selected.messages.length > 0) {
      const prevCount = lastSummarized.current[selected.id] ?? 0
      if (selected.messages.length > prevCount) {
        window.api.generateSummary(selected.id, selected.messages)
        lastSummarized.current[selected.id] = selected.messages.length
      }
    }
    const conv = await window.api.loadConversation(id)
    setSelected(conv)
    setStreamingText('')
    setSearchStatus(null)
  }

  async function handleNew() {
    const conv = await window.api.createConversation()
    setSelected(conv)
    setStreamingText('')
    setSearchStatus(null)
  }

  async function handleRename(id, name) {
    const updated = await window.api.renameConversation(id, name)
    setSelected(updated)
    await loadList()
  }

  async function handleDelete(id) {
    await window.api.deleteConversation(id)
    const list = await loadList()
    if (list.length > 0) {
      const conv = await window.api.loadConversation(list[0].id)
      setSelected(conv)
    } else {
      setSelected(null)
    }
    setStreamingText('')
    setSearchStatus(null)
  }

  const handleSend = useCallback(async (message) => {
    if (!selected || streaming) return
    setStreaming(true)
    setStreamingText('')

    // Optimistically show user message immediately
    const sentContext = buildContextString(selected.summary || '', selected.messages)
    setSelected(prev => ({
      ...prev,
      messages: [...prev.messages, { role: 'user', content: message, timestamp: new Date().toISOString(), sentContext }],
    }))

    const cleanup1 = window.api.onStreamChunk((chunk) => {
      setSearchStatus(prev => prev ? null : prev)
      setStreamingText((prev) => prev + chunk)
    })
    let cleanup5 = () => {}
    const cleanup2 = window.api.onStreamEnd(async () => {
      cleanup1(); cleanup2(); cleanup3(); cleanup4(); cleanup5()
      setStreaming(false)
      setStreamingText('')
      setSearchStatus(null)
      const conv = await window.api.loadConversation(selected.id)
      setSelected(conv)
      await loadList()
    })
    const cleanup3 = window.api.onStreamError((err) => {
      cleanup1(); cleanup2(); cleanup3(); cleanup4(); cleanup5()
      setStreaming(false)
      setStreamingText(`Error: ${err}`)
      setSearchStatus(null)
    })
    const cleanup4 = window.api.onRateLimit((info) => {
      const resetTime = new Date(info.resetsAt * 1000).toLocaleTimeString()
      setRateLimitBanner(`Rate limit reached. Resets at ${resetTime}.`)
      setTimeout(() => setRateLimitBanner(null), 10000)
    })
    cleanup5 = window.api.onToolStart((tool) => {
      if (tool === 'WebSearch') setSearchStatus('searching')
      if (tool === 'WebFetch')  setSearchStatus('fetching')
    })

    await window.api.sendMessage(selected.id, message, selected.summary || '', selected.messages)
  }, [selected, streaming])

  if (!claudeFound) {
    return (
      <div style={{ padding: 40, fontFamily: 'system-ui', background: 'var(--bg)', color: 'var(--text-primary)' }}>
        <h2>Claude CLI not found</h2>
        <p>Please install Claude Code CLI and ensure it is in your PATH, then restart the app.</p>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: 'system-ui', background: 'var(--bg)', color: 'var(--text-primary)' }}>
      {rateLimitBanner && (
        <div style={{ background: 'var(--surface)', padding: '8px 16px', fontSize: 13, borderBottom: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
          {rateLimitBanner}
        </div>
      )}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <Sidebar
          conversations={conversations}
          selectedId={selected?.id}
          onSelect={selectConversation}
          onNew={handleNew}
          onRename={handleRename}
          onDelete={handleDelete}
        />
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
          <TopBar
            conversation={selected}
          />
          <ChatArea
            conversation={selected}
            streamingText={streamingText}
            streaming={streaming}
            searchStatus={searchStatus}
          />
          <InputBar
            disabled={!selected || streaming}
            onSend={handleSend}
          />
        </div>
      </div>
    </div>
  )
}
