import React, { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { buildContextString, extractSummary, groupIntoRuns } from '../utils.js'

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

const statusTextStyle = { alignSelf: 'flex-start', color: 'var(--text-muted)', fontSize: 14 }

const assistantBubbleStyle = {
  alignSelf: 'flex-start',
  maxWidth: '75%',
  background: 'var(--surface)',
  color: 'var(--text-primary)',
  borderRadius: '18px 18px 18px 4px',
  padding: '10px 16px',
  fontSize: 16,
  lineHeight: 1.6,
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
    return (
      <div style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
        fontSize: 15,
        background: 'var(--bg)',
      }}>
        No conversations yet. Click + to start one.
      </div>
    )
  }

  return (
    <div style={{
      flex: 1,
      overflowY: 'auto',
      padding: '20px 24px',
      display: 'flex',
      flexDirection: 'column',
      gap: 14,
      background: 'var(--bg)',
    }}>
      {conversation.messages.map((msg, i) => {
        const inspectable = msg.role === 'assistant' && i > 0
        return (
        <div
          key={msg.timestamp || i}
          onClick={inspectable ? () => setInspecting({ msg: messages[i - 1], index: i - 1 }) : undefined}
          style={{
            alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth: '75%',
            background: msg.role === 'user' ? 'var(--user-bubble-bg)' : 'var(--surface)',
            color: msg.role === 'user' ? 'var(--user-bubble-text)' : 'var(--text-primary)',
            borderRadius: msg.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
            padding: '10px 16px',
            fontSize: 16,
            lineHeight: 1.6,
            cursor: inspectable ? 'pointer' : 'default',
          }}
        >
          {msg.role === 'user'
            ? msg.content
            : <>
                <MarkdownContent>{msg.content}</MarkdownContent>
                {msg.duration_ms != null && (
                  <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    {(msg.duration_ms / 1000).toFixed(1)}s
                  </div>
                )}
              </>
          }
        </div>
      )})}

      {streaming && streamingText && (
        <div style={{ ...assistantBubbleStyle, opacity: 0.9 }}>
          <MarkdownContent>{streamingText}</MarkdownContent>
        </div>
      )}

      {streaming && searchStatus && (
        <div style={statusTextStyle}>
          {searchStatus === 'searching' ? 'Searching the web…' : 'Fetching page…'}
        </div>
      )}

      {streaming && !streamingText && !searchStatus && (
        <div style={statusTextStyle}>
          Thinking…
        </div>
      )}

      <div ref={bottomRef} />

      {inspecting && (
        <div
          onClick={() => setInspecting(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: 20,
              maxWidth: 560,
              width: '90%',
              maxHeight: '70vh',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>Context sent for this response</strong>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                ~{estimateTokens(inspectingContext)} tokens
              </span>
            </div>
            <div style={{
              flex: 1,
              overflowY: 'auto',
              fontSize: 13,
              lineHeight: 1.5,
              background: 'var(--bg)',
              color: 'var(--text-primary)',
              padding: 12,
              borderRadius: 4,
            }}>
              {!inspectingSummary && inspectingRuns.length === 0 ? (
                <span style={{ color: 'var(--text-muted)' }}>(no prior context)</span>
              ) : (
                <>
                  {inspectingSummary && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>
                        PREVIOUS SESSION SUMMARY
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{inspectingSummary}</div>
                    </div>
                  )}
                  {inspectingRuns.map((run, i) => (
                    <div key={run.user.timestamp || i}>
                      {(i > 0 || inspectingSummary) && (
                        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '10px 0' }} />
                      )}
                      <div style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-secondary)', marginBottom: 6 }}>
                        RUN {i + 1}
                      </div>
                      <div style={{ marginBottom: 6 }}>
                        <span style={{ fontWeight: 500 }}>User: </span>
                        <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{run.user.content}</span>
                      </div>
                      {run.assistant && (
                        <div>
                          <span style={{ fontWeight: 500 }}>Assistant: </span>
                          <MarkdownContent>{run.assistant.content}</MarkdownContent>
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
            <button
              onClick={() => setInspecting(null)}
              style={{
                alignSelf: 'flex-end',
                fontSize: 13,
                padding: '4px 12px',
                background: 'var(--surface-hover)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border)',
                borderRadius: 4,
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
