import React, { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import styles from './ChatArea.module.css'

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

export default function ChatArea({ conversation, streamingText, streaming, searchStatus }) {
  const bottomRef = useRef(null)
  const [inspecting, setInspecting] = useState(null) // user message object or null

  const messages = conversation?.messages ?? []

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversation?.messages, streamingText])

  if (!conversation) {
    return <div className={styles.empty}>No conversations yet. Click + to start one.</div>
  }

  // Derive inspector values from the inspected user message
  const systemPrompt = inspecting
    ? (inspecting.sentSystemPrompt || inspecting.sentContext || '')
    : ''
  const userMessage = inspecting ? inspecting.content : ''
  const tokenEstimate = inspecting
    ? estimateTokens(systemPrompt + '\n' + userMessage)
    : 0

  return (
    <div className={styles.root}>
      {conversation.messages.map((msg, i) => {
        const inspectable = msg.role === 'assistant' && i > 0
        return (
          <div
            key={msg.timestamp || i}
            onClick={inspectable ? () => setInspecting(messages[i - 1]) : undefined}
            className={[styles.bubble, styles[msg.role], inspectable && styles.inspectable].filter(Boolean).join(' ')}
          >
            {msg.role === 'user'
              ? msg.content
              : <>
                  <MarkdownContent>{msg.content}</MarkdownContent>
                  {msg.duration_ms != null && (
                    <div className={styles.duration}>
                      {(msg.duration_ms / 1000).toFixed(1)}s
                    </div>
                  )}
                </>
            }
          </div>
        )
      })}

      {streaming && streamingText && (
        <div className={[styles.bubble, styles.assistant, styles.streaming].join(' ')}>
          <MarkdownContent>{streamingText}</MarkdownContent>
        </div>
      )}

      {streaming && searchStatus && (
        <div className={styles.status}>
          {searchStatus === 'searching' ? 'Searching the web…' : 'Fetching page…'}
        </div>
      )}

      {streaming && !streamingText && !searchStatus && (
        <div className={styles.status}>Thinking…</div>
      )}

      <div ref={bottomRef} />

      {inspecting && (
        <div className={styles.overlay} onClick={() => setInspecting(null)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <strong className={styles.modalTitle}>Context sent for this response</strong>
              <span className={styles.modalTokens}>~{tokenEstimate} tokens</span>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.sectionLabel}>SYSTEM PROMPT</div>
              <pre className={styles.systemPromptBlock}>
                {systemPrompt || '(empty)'}
              </pre>

              <hr className={styles.sectionDivider} />

              <div className={styles.sectionLabel}>USER MESSAGE (stdin)</div>
              <pre className={styles.userMessageBlock}>
                {userMessage}
              </pre>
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
