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

export default function ChatArea({ conversation, streamingTexts, streaming, searchStatuses, pendingAgentIds, finishedAgentIds, streamErrors, intermediateTexts, agents, replyToMessage, onSetReplyTo }) {
  const bottomRef = useRef(null)
  const [copiedId, setCopiedId] = useState(null)

  function handleCopy(e, msg, msgId) {
    e.stopPropagation()
    navigator.clipboard.writeText(msg.content)
    setCopiedId(msgId)
    setTimeout(() => setCopiedId(prev => prev === msgId ? null : prev), 1500)
  }

  const messages = conversation?.messages ?? []
  const allAgents = agents || []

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
        const msgId = msg.timestamp || i
        const canReply = msg.role === 'assistant' && !(pendingAgentIds || []).includes(msg.agentId)

        return (
          <div key={msgId} className={msg.role === 'user' ? styles.userRow : undefined}>
            {agentInfo && (
              <div className={[styles.agentHeader, agentInfo.isOffline && styles.offlineAgent].filter(Boolean).join(' ')}>
                <div className={styles.agentBubbleAvatar}>
                  {(AVATARS.find(a => a.key === agentInfo.avatar) || AVATARS[0]).icon}
                </div>
                <span className={styles.agentBubbleName}>{agentInfo.name}</span>
                {agentInfo.isOffline && <span className={styles.offlineBadge}>offline</span>}
              </div>
            )}

            <div
              className={[
                styles.bubble,
                styles[msg.role],
              ].filter(Boolean).join(' ')}
            >
              {msg.role === 'user'
                ? msg.content
                : <>
                    {canReply && (
                      <button
                        className={styles.replyBtn}
                        onClick={(e) => { e.stopPropagation(); onSetReplyTo(msg) }}
                        title="Reply to this message"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="9 17 4 12 9 7" />
                          <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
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
    </div>
  )
}
