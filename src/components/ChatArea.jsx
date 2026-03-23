import React, { useEffect, useRef } from 'react'
import Markdown from 'react-markdown'

export default function ChatArea({ conversation, streamingText, streaming }) {
  const bottomRef = useRef(null)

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
        <div key={i} style={{
          alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
          maxWidth: '75%',
          background: msg.role === 'user' ? '#0070f3' : '#f0f0f0',
          color: msg.role === 'user' ? '#fff' : '#000',
          borderRadius: 12,
          padding: '8px 14px',
          fontSize: 14,
        }}>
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
    </div>
  )
}
