import React, { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { buildContextString } from '../utils.js'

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

  const inspectingContext = inspecting
    ? getDisplayContext(inspecting.msg, inspecting.index, conversation?.messages ?? [])
    : null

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
            <pre style={{
              flex: 1,
              overflowY: 'auto',
              fontSize: 12,
              lineHeight: 1.5,
              background: '#f5f5f5',
              padding: 12,
              borderRadius: 4,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              margin: 0,
            }}>
              {inspectingContext || '(no prior context)'}
            </pre>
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
