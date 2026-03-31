import React, { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import styles from './ChatArea.module.css'
import AVATARS from '../avatars.jsx'

const REMARK_PLUGINS = [remarkGfm]

function MarkdownContent({ children }) {
  return (
    <div className="markdown-body">
      <Markdown remarkPlugins={REMARK_PLUGINS}>{children}</Markdown>
    </div>
  )
}

export default function ChatArea({ conversation, streamingTexts, streaming, searchStatuses, pendingAgentIds, finishedAgentIds, streamErrors, intermediateTexts, agents, replyToMessage, streamingReplyTo, onSetReplyTo, runKey }) {
  const bottomRef = useRef(null)
  const [copiedId, setCopiedId] = useState(null)
  const [collapsedMap, setCollapsedMap] = useState({})

  function toggleCollapse(msgId) {
    setCollapsedMap(prev => ({ ...prev, [msgId]: !prev[msgId] }))
  }

  // Determine the "latest run" — last user message + all subsequent assistant messages
  function getLatestRunStart(msgs) {
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') return i
    }
    return 0
  }

  function isCollapsed(msgId, msgIndex) {
    if (msgId in collapsedMap) return collapsedMap[msgId]
    // Default: collapsed if before latest run, expanded if in latest run
    return msgIndex < latestRunStart
  }

  useEffect(() => {
    setCollapsedMap({})
  }, [runKey])

  function handleCopy(e, msg, msgId) {
    e.stopPropagation()
    navigator.clipboard.writeText(msg.content)
    setCopiedId(msgId)
    setTimeout(() => setCopiedId(prev => prev === msgId ? null : prev), 1500)
  }

  const messages = conversation?.messages ?? []
  const allAgents = agents || []
  const latestRunStart = getLatestRunStart(messages)

  // Build a message-like object from streamingReplyTo for rendering reply indicators on streaming bubbles
  const streamingReplyToMsg = streamingReplyTo ? {
    role: 'assistant',
    content: streamingReplyTo.content,
    agentName: streamingReplyTo.agentName,
    agentAvatar: streamingReplyTo.agentAvatar,
    agentProvider: streamingReplyTo.agentProvider,
  } : null

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversation?.messages, streamingTexts])

  if (!conversation) {
    return <div className={styles.empty}>No conversations yet. Click + to start one.</div>
  }

  function getReplyToMessage(msg) {
    if (!msg.replyToMessageId) return null
    return messages.find(m => m.timestamp === msg.replyToMessageId || m.id === msg.replyToMessageId) || null
  }

  function getAgentInfo(msg) {
    if (!msg.agentId) return null
    const agent = allAgents.find(a => a.id === msg.agentId)
    return {
      name: msg.agentName || 'Agent',
      avatar: msg.agentAvatar || 'bot',
      provider: agent?.provider || 'claude',
      isOffline: !!agent?.deletedAt,
    }
  }

  function renderReplyIndicator(replyToMsg) {
    if (!replyToMsg) return null
    const rAgent = replyToMsg.role === 'assistant'
      ? (getAgentInfo(replyToMsg) || {
          name: replyToMsg.agentName || 'Agent',
          avatar: replyToMsg.agentAvatar || 'bot',
          provider: replyToMsg.agentProvider || 'claude',
        })
      : null
    return (
      <div className={styles.replyIndicator}>
        {rAgent && (
          <div className={[styles.replyIndicatorAvatar, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[rAgent.provider] || styles.avatarClaude].join(' ')}>
            {(AVATARS.find(a => a.key === rAgent.avatar) || AVATARS[0]).icon}
          </div>
        )}
        <span className={styles.replyIndicatorName}>
          {rAgent ? rAgent.name : 'You'}
        </span>
        <span className={styles.replyIndicatorText}>
          {replyToMsg.content.length > 60 ? replyToMsg.content.slice(0, 60) + '…' : replyToMsg.content}
        </span>
      </div>
    )
  }

  return (
    <div className={styles.root}>
      {messages.map((msg, i) => {
        const agentInfo = msg.role === 'assistant' ? getAgentInfo(msg) : null
        const msgId = msg.timestamp || i
        const canReply = msg.role === 'assistant' && !(pendingAgentIds || []).includes(msg.agentId)
        const collapsed = msg.role === 'assistant' && isCollapsed(msgId, i)

        const replyTo = msg.role === 'assistant' ? getReplyToMessage(msg) : null

        return (
          <div key={msgId} className={msg.role === 'user' ? styles.userRow : undefined}>
            {agentInfo && (
              <div className={[styles.agentHeader, agentInfo.isOffline && styles.offlineAgent].filter(Boolean).join(' ')}>
                <div className={[styles.agentBubbleAvatar, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[agentInfo.provider] || styles.avatarClaude].join(' ')}>
                  {(AVATARS.find(a => a.key === agentInfo.avatar) || AVATARS[0]).icon}
                </div>
                <span className={styles.agentBubbleName}>{agentInfo.name}</span>
                {agentInfo.isOffline && <span className={styles.offlineBadge}>offline</span>}
              </div>
            )}

            <div className={styles.bubbleGroup}>
              {renderReplyIndicator(replyTo)}
              <div
                className={[
                  styles.bubble,
                  styles[msg.role],
                  collapsed && styles.collapsed,
                ].filter(Boolean).join(' ')}
              >
                {msg.role === 'user'
                  ? msg.content
                  : <>
                      <MarkdownContent>{msg.content}</MarkdownContent>
                      {msg.duration_ms != null && !collapsed && (
                        <div className={styles.duration}>
                          {(msg.duration_ms / 1000).toFixed(1)}s
                        </div>
                      )}
                    </>
                }
              </div>
              {msg.role === 'assistant' && <div className={styles.actionBar}>
                <button
                  className={styles.actionBtn}
                  onClick={(e) => handleCopy(e, msg, msgId)}
                  title="Copy"
                >
                  {copiedId === msgId ? (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  ) : (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                  )}
                  <span>Copy</span>
                </button>
                {canReply && (
                  <button
                    className={styles.actionBtn}
                    onClick={() => onSetReplyTo(msg)}
                    title="Reply"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 17 4 12 9 7" />
                      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
                    </svg>
                    <span>Reply</span>
                  </button>
                )}
                {msg.role === 'assistant' && (
                  <button
                    className={[styles.actionBtn, styles.collapseBtn].filter(Boolean).join(' ')}
                    onClick={() => toggleCollapse(msgId)}
                    title={collapsed ? 'Show more' : 'Show less'}
                  >
                    {collapsed ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>
                    ) : (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="18 15 12 9 6 15"/></svg>
                    )}
                    <span>{collapsed ? 'Show more' : 'Show less'}</span>
                  </button>
                )}
              </div>}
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
        const agentProvider = agent?.provider || 'claude'
        if (!text && !error) return null

        return (
          <div key={`done-${agentId}`}>
            <div className={styles.agentHeader}>
              <div className={[styles.agentBubbleAvatar, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[agentProvider] || styles.avatarClaude].join(' ')}>
                {(AVATARS.find(a => a.key === agentAvatar) || AVATARS[0]).icon}
              </div>
              <span className={styles.agentBubbleName}>{agentName}</span>
            </div>
            <div className={styles.bubbleGroup}>
              {renderReplyIndicator(streamingReplyToMsg)}
              {error ? (
                <div className={[styles.bubble, styles.errorBubble].join(' ')}>
                  {error}
                </div>
              ) : (
                <div className={styles.bubble}>
                  <MarkdownContent>{text}</MarkdownContent>
                </div>
              )}
            </div>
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
        const agentProvider = agent?.provider || 'claude'

        return (
          <div key={`stream-${agentId}`}>
            <div className={styles.agentHeader}>
              <div className={[styles.agentBubbleAvatar, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[agentProvider] || styles.avatarClaude].join(' ')}>
                {(AVATARS.find(a => a.key === agentAvatar) || AVATARS[0]).icon}
              </div>
              <span className={styles.agentBubbleName}>{agentName}</span>
            </div>
            <div className={styles.bubbleGroup}>
              {renderReplyIndicator(streamingReplyToMsg)}
              {error ? (
                <div className={[styles.bubble, styles.errorBubble].join(' ')}>
                  {error}
                </div>
              ) : text ? (
                <div className={[styles.bubble, styles.streaming].join(' ')}>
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
          </div>
        )
      })}

      <div ref={bottomRef} />
    </div>
  )
}
