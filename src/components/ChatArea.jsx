import React, { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { buildContextString, extractSummary, groupIntoRuns } from '../utils.js'

function estimateTokens(text) {
  if (!text) return 0
  return Math.ceil(text.length / 4)
}

function getDisplayContext(msg, index, messages) {
  if (msg.sentContext !== undefined) return msg.sentContext
  return buildContextString('', messages.slice(0, index))
}

export default function ChatArea({ conversation, streamingText, streaming }) {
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
        color: '#999',
        fontSize: 14,
      }}>
        No conversations yet. Click + to start one.
      </div>
    )
  }

  return (
    <div style={{
      flex: 1,
      overflowY: 'auto',
      padding: '16px 20px',
      display: 'flex',
      flexDirection: 'column',
      gap: 12,
    }}>
      {conversation.messages.map((msg, i) => (
        <div
          key={i}
          onClick={msg.role === 'user' ? () => setInspecting({ msg, index: i }) : undefined}
          style={{
            alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth: '75%',
            background: msg.role === 'user' ? '#0070f3' : '#f0f0f0',
            color: msg.role === 'user' ? '#fff' : '#000',
            borderRadius: 12,
            padding: '8px 14px',
            fontSize: 14,
            cursor: msg.role === 'user' ? 'pointer' : 'default',
          }}
        >
          {msg.role === 'user'
            ? msg.content
            : <Markdown>{msg.content}</Markdown>
          }
        </div>
      ))}

      {streaming && streamingText && (
        <div style={{
          alignSelf: 'flex-start',
          maxWidth: '75%',
          background: '#f0f0f0',
          borderRadius: 12,
          padding: '8px 14px',
          fontSize: 14,
          opacity: 0.85,
        }}>
          <Markdown>{streamingText}</Markdown>
        </div>
      )}

      {streaming && !streamingText && (
        <div style={{ alignSelf: 'flex-start', color: '#999', fontSize: 13 }}>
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
            background: 'rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff',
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
              <strong style={{ fontSize: 14 }}>Sent context</strong>
              <span style={{ fontSize: 12, color: '#666' }}>
                ~{estimateTokens(inspectingContext)} tokens
              </span>
            </div>
            <div style={{
              flex: 1,
              overflowY: 'auto',
              fontSize: 12,
              lineHeight: 1.5,
              background: '#f5f5f5',
              padding: 12,
              borderRadius: 4,
            }}>
              {!inspectingSummary && inspectingRuns.length === 0 ? (
                <span style={{ color: '#999' }}>(no prior context)</span>
              ) : (
                <>
                  {inspectingSummary && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontWeight: 600, fontSize: 11, color: '#666', marginBottom: 4 }}>
                        PREVIOUS SESSION SUMMARY
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{inspectingSummary}</div>
                    </div>
                  )}
                  {inspectingRuns.map((run, i) => (
                    <div key={run.user.timestamp || i}>
                      {(i > 0 || inspectingSummary) && (
                        <hr style={{ border: 'none', borderTop: '1px solid #ddd', margin: '10px 0' }} />
                      )}
                      <div style={{ fontWeight: 600, fontSize: 11, color: '#666', marginBottom: 6 }}>
                        RUN {i + 1}
                      </div>
                      <div style={{ marginBottom: 6 }}>
                        <span style={{ fontWeight: 500 }}>User: </span>
                        <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{run.user.content}</span>
                      </div>
                      {run.assistant && (
                        <div>
                          <span style={{ fontWeight: 500 }}>Assistant: </span>
                          <Markdown>{run.assistant.content}</Markdown>
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
            <button
              onClick={() => setInspecting(null)}
              style={{ alignSelf: 'flex-end', fontSize: 12 }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
