import React, { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import styles from './ChatArea.module.css'
import AVATARS from '../avatars.jsx'

const REMARK_PLUGINS = [remarkGfm]

function estimateTokens(text) {
  if (!text) return 0
  return Math.ceil(text.length / 4)
}

function MarkdownContent({ children }) {
  return (
    <div className="markdown-body">
      <Markdown remarkPlugins={REMARK_PLUGINS}>{children}</Markdown>
    </div>
  )
}

function parseSystemPrompt(raw) {
  if (!raw) return { preamble: '', runs: [] }
  const marker = 'Conversation so far:\n'
  const idx = raw.indexOf(marker)
  if (idx === -1) return { preamble: raw, runs: [] }

  const preamble = raw.slice(0, idx).trimEnd()
  const transcript = raw.slice(idx + marker.length)

  const runs = []
  const lines = transcript.split('\n')
  let currentUser = null
  let currentAssistant = null

  for (const line of lines) {
    if (line.startsWith('User: ')) {
      if (currentUser !== null) {
        runs.push({ user: currentUser, assistant: currentAssistant })
      }
      currentUser = line.slice(6)
      currentAssistant = null
    } else if (line.startsWith('Assistant: ') || /^\[.+\]: /.test(line)) {
      if (currentAssistant !== null) {
        runs.push({ user: currentUser, assistant: currentAssistant })
        currentUser = null
      }
      currentAssistant = line
    } else if (currentAssistant !== null) {
      currentAssistant += '\n' + line
    } else if (currentUser !== null) {
      currentUser += '\n' + line
    }
  }
  if (currentUser !== null || currentAssistant !== null) {
    runs.push({ user: currentUser, assistant: currentAssistant })
  }

  return { preamble, runs }
}

export default function ChatArea({ conversation, streamingTexts, streaming, searchStatuses, pendingAgentIds, finishedAgentIds, streamErrors, intermediateTexts, agents, pinnedMessages, onTogglePin }) {
  const bottomRef = useRef(null)
  const [inspecting, setInspecting] = useState(null)
  const [inspectAgentId, setInspectAgentId] = useState(null)
  const [copiedId, setCopiedId] = useState(null)

  function handleCopy(e, msg, msgId) {
    e.stopPropagation()
    navigator.clipboard.writeText(msg.content)
    setCopiedId(msgId)
    setTimeout(() => setCopiedId(prev => prev === msgId ? null : prev), 1500)
  }

  const messages = conversation?.messages ?? []
  const allAgents = agents || []

  // Inspector state
  const rawPrompt = useMemo(() => {
    if (!inspecting) return ''
    if (inspecting.role === 'assistant') {
      return inspecting.sentSystemPrompt || ''
    }
    if (inspecting.sentSystemPrompts && inspectAgentId) {
      return inspecting.sentSystemPrompts[inspectAgentId] || ''
    }
    return inspecting.sentSystemPrompt || inspecting.sentContext || ''
  }, [inspecting, inspectAgentId])

  // For assistant messages, find the preceding user message that triggered this response
  const userMessage = useMemo(() => {
    if (!inspecting) return ''
    if (inspecting.role === 'user') return inspecting.content
    // Walk backward from this assistant message to find the triggering user message
    const idx = messages.findIndex(m => m === inspecting)
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i].role === 'user') return messages[i].content
    }
    return ''
  }, [inspecting, messages])
  const tokenEstimate = inspecting ? estimateTokens(rawPrompt + '\n' + userMessage) : 0
  const { preamble, runs } = useMemo(() => parseSystemPrompt(rawPrompt), [rawPrompt])

  const inspectAgentOptions = useMemo(() => {
    if (!inspecting || inspecting.role !== 'user' || !inspecting.sentSystemPrompts) return []
    return Object.keys(inspecting.sentSystemPrompts).map(id => {
      const agent = allAgents.find(a => a.id === id)
      return { id, name: agent?.name || id.slice(0, 8) }
    })
  }, [inspecting, allAgents])

  function openInspector(msg) {
    setInspecting(msg)
    if (msg.role === 'user' && msg.sentSystemPrompts) {
      const firstId = Object.keys(msg.sentSystemPrompts)[0]
      setInspectAgentId(firstId || null)
    } else {
      setInspectAgentId(null)
    }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversation?.messages, streamingTexts])

  if (!conversation) {
    return <div className={styles.empty}>No conversations yet. Click + to start one.</div>
  }

  function getAgentInfo(msg) {
    if (!msg.agentId) return null
    return {
      name: msg.agentName || 'Agent',
      avatar: msg.agentAvatar || 'bot',
      isOffline: !!allAgents.find(a => a.id === msg.agentId)?.deletedAt,
    }
  }

  return (
    <div className={styles.root}>
      {messages.map((msg, i) => {
        const agentInfo = msg.role === 'assistant' ? getAgentInfo(msg) : null
        const isInspectable = msg.role === 'assistant' ||
          (msg.role === 'user' && (msg.sentSystemPrompts || msg.sentSystemPrompt || msg.sentContext))
        const msgId = msg.timestamp || i
        const isPinned = msg.role === 'assistant' && (pinnedMessages || []).some(p => p.messageIndex === i)
        const canPin = msg.role === 'assistant' && !(pendingAgentIds || []).includes(msg.agentId)

        return (
          <div key={msgId} className={msg.role === 'user' ? styles.userRow : undefined}>
            {agentInfo && (
              <div className={[styles.agentHeader, agentInfo.isOffline && styles.offlineAgent].filter(Boolean).join(' ')}>
                <div className={styles.agentBubbleAvatar}>
                  {(AVATARS.find(a => a.key === agentInfo.avatar) || AVATARS[0]).icon}
                </div>
                <span className={styles.agentBubbleName}>{agentInfo.name}</span>
                {agentInfo.isOffline && <span className={styles.offlineBadge}>offline</span>}
                {isPinned && <span className={styles.pinnedBadge}>PINNED</span>}
              </div>
            )}

            <div
              onClick={isInspectable ? () => openInspector(msg) : undefined}
              className={[
                styles.bubble,
                styles[msg.role],
                isInspectable && styles.inspectable,
                isPinned && styles.pinned,
              ].filter(Boolean).join(' ')}
            >
              {msg.role === 'user'
                ? msg.content
                : <>
                    {canPin && (
                      <button
                        className={[styles.pinBtn, isPinned && styles.pinActive].filter(Boolean).join(' ')}
                        onClick={(e) => { e.stopPropagation(); onTogglePin(msg, i) }}
                        title={isPinned ? 'Unpin' : 'Pin for context'}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill={isPinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 17v5" />
                          <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v5.76z" />
                        </svg>
                      </button>
                    )}
                    <button
                      className={styles.copyBtn}
                      onClick={(e) => handleCopy(e, msg, msgId)}
                      title="Copy response"
                    >
                      {copiedId === msgId ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                      )}
                    </button>
                    <MarkdownContent>{msg.content}</MarkdownContent>
                    {msg.duration_ms != null && (
                      <div className={styles.duration}>
                        {(msg.duration_ms / 1000).toFixed(1)}s
                      </div>
                    )}
                  </>
              }
            </div>
          </div>
        )
      })}

      {/* Per-agent finished bubbles (done streaming, awaiting disk reload) */}
      {streaming && (finishedAgentIds || []).map(agentId => {
        const text = (streamingTexts || {})[agentId] || ''
        const error = (streamErrors || {})[agentId]
        const agent = allAgents.find(a => a.id === agentId)
        const agentName = agent?.name || 'Agent'
        const agentAvatar = agent?.avatar || 'bot'
        if (!text && !error) return null

        return (
          <div key={`done-${agentId}`}>
            <div className={styles.agentHeader}>
              <div className={styles.agentBubbleAvatar}>
                {(AVATARS.find(a => a.key === agentAvatar) || AVATARS[0]).icon}
              </div>
              <span className={styles.agentBubbleName}>{agentName}</span>
            </div>
            {error ? (
              <div className={[styles.bubble, styles.assistant, styles.errorBubble].join(' ')}>
                {error}
              </div>
            ) : (
              <div className={[styles.bubble, styles.assistant].join(' ')}>
                <MarkdownContent>{text}</MarkdownContent>
              </div>
            )}
          </div>
        )
      })}

      {/* Per-agent streaming bubbles (still in progress) */}
      {streaming && (pendingAgentIds || []).map(agentId => {
        const text = (streamingTexts || {})[agentId] || ''
        const status = (searchStatuses || {})[agentId]
        const error = (streamErrors || {})[agentId]
        const intermediate = (intermediateTexts || {})[agentId]
        const agent = allAgents.find(a => a.id === agentId)
        const agentName = agent?.name || 'Agent'
        const agentAvatar = agent?.avatar || 'bot'

        return (
          <div key={`stream-${agentId}`}>
            <div className={styles.agentHeader}>
              <div className={styles.agentBubbleAvatar}>
                {(AVATARS.find(a => a.key === agentAvatar) || AVATARS[0]).icon}
              </div>
              <span className={styles.agentBubbleName}>{agentName}</span>
            </div>
            {error ? (
              <div className={[styles.bubble, styles.assistant, styles.errorBubble].join(' ')}>
                {error}
              </div>
            ) : text ? (
              <div className={[styles.bubble, styles.assistant, styles.streaming].join(' ')}>
                <MarkdownContent>{text}</MarkdownContent>
              </div>
            ) : status ? (
              <div className={styles.status}>
                {status === 'searching' ? 'Searching the web…' : 'Fetching page…'}
              </div>
            ) : intermediate ? (
              <div className={styles.status}>{intermediate}</div>
            ) : (
              <div className={styles.status}>Thinking…</div>
            )}
          </div>
        )
      })}

      <div ref={bottomRef} />

      {/* Inspector modal */}
      {inspecting && (
        <div className={styles.overlay} onClick={() => setInspecting(null)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <strong className={styles.modalTitle}>Context sent for this response</strong>
              <span className={styles.modalTokens}>~{tokenEstimate} tokens</span>
            </div>
            <div className={styles.modalBody}>
              {inspectAgentOptions.length > 1 && (
                <div className={styles.agentSelector}>
                  <span className={styles.selectorLabel}>Agent:</span>
                  {inspectAgentOptions.map(opt => (
                    <button
                      key={opt.id}
                      className={[styles.selectorBtn, inspectAgentId === opt.id && styles.selectorActive].filter(Boolean).join(' ')}
                      onClick={() => setInspectAgentId(opt.id)}
                    >
                      {opt.name}
                    </button>
                  ))}
                </div>
              )}

              <div className={styles.sectionLabel}>SYSTEM PROMPT</div>
              <pre className={styles.systemPromptBlock}>
                {preamble || '(empty)'}
              </pre>

              {runs.length > 0 && (
                <>
                  <hr className={styles.sectionDivider} />
                  <div className={styles.sectionLabel}>CONVERSATION SO FAR ({runs.length} {runs.length === 1 ? 'run' : 'runs'})</div>
                  {runs.map((run, i) => (
                    <div key={i} className={styles.run}>
                      <div className={styles.runHeader}>Run {i + 1}</div>
                      <div className={styles.runBody}>
                        {run.user && (
                          <>
                            <div className={styles.runRole}>User:</div>
                            <div className={styles.runContent}>{run.user}</div>
                          </>
                        )}
                        {run.assistant && (
                          <>
                            <div className={styles.runRole}>Response:</div>
                            <div className={styles.runContent}>{run.assistant}</div>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}

              <hr className={styles.sectionDivider} />

              <div className={styles.sectionLabel}>USER MESSAGE (stdin)</div>
              <pre className={styles.userMessageBlock}>
                {userMessage}
              </pre>

              {inspecting?.toolUses?.length > 0 && (
                <>
                  <hr className={styles.sectionDivider} />
                  <div className={styles.sectionLabel}>TOOLS USED</div>
                  <div className={styles.toolUsesList}>
                    {inspecting.toolUses.map((tu, i) => (
                      <div key={i} className={styles.toolUseItem}>{tu.tool}</div>
                    ))}
                  </div>
                </>
              )}
            </div>
            <button className={styles.modalClose} onClick={() => setInspecting(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
