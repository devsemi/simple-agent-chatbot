import React, { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { buildContextString, extractSummary, groupIntoRuns } from '../utils.js'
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

function getDisplayContext(msg, index, messages) {
  if (msg.sentContext !== undefined) return msg.sentContext
  return buildContextString('', messages.slice(0, index))
}

export default function ChatArea({ conversation, streamingText, streaming, searchStatus }) {
  const bottomRef = useRef(null)
  const [inspecting, setInspecting] = useState(null)

  const messages = conversation?.messages ?? []

  const inspectingContext = useMemo(
    () => inspecting ? getDisplayContext(inspecting.msg, inspecting.index, messages) : null,
    [inspecting, messages]
  )
  const inspectingSummary = useMemo(
    () => inspecting ? extractSummary(inspecting.msg) : '',
    [inspecting]
  )
  const inspectingRuns = useMemo(
    () => inspecting ? groupIntoRuns(messages, inspecting.index) : [],
    [inspecting, messages]
  )

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversation?.messages, streamingText])

  if (!conversation) {
    return <div className={styles.empty}>No conversations yet. Click + to start one.</div>
  }

  return (
    <div className={styles.root}>
      {conversation.messages.map((msg, i) => {
        const inspectable = msg.role === 'assistant' && i > 0
        return (
          <div
            key={msg.timestamp || i}
            onClick={inspectable ? () => setInspecting({ msg: messages[i - 1], index: i - 1 }) : undefined}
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
              <span className={styles.modalTokens}>~{estimateTokens(inspectingContext)} tokens</span>
            </div>
            <div className={styles.modalBody}>
              {!inspectingSummary && inspectingRuns.length === 0 ? (
                <span className={styles.noContext}>(no prior context)</span>
              ) : (
                <>
                  {inspectingSummary && (
                    <div className={styles.summaryBlock}>
                      <div className={styles.runLabel}>PREVIOUS SESSION SUMMARY</div>
                      <div className={styles.summaryContent}>{inspectingSummary}</div>
                    </div>
                  )}
                  {inspectingRuns.map((run, i) => (
                    <div key={run.user.timestamp || i} className={styles.run}>
                      {(i > 0 || inspectingSummary) && (
                        <hr className={styles.runDivider} />
                      )}
                      <div className={styles.runLabel}>RUN {i + 1}</div>
                      <div className={styles.runRow}>
                        <span className={styles.runRole}>User: </span>
                        <span className={styles.runContent}>{run.user.content}</span>
                      </div>
                      {run.assistant && (
                        <div>
                          <span className={styles.runRole}>Assistant: </span>
                          <MarkdownContent>{run.assistant.content}</MarkdownContent>
                        </div>
                      )}
                    </div>
                  ))}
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
