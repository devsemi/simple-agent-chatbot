import React from 'react'

export default function TopBar({ conversation }) {
  return (
    <div style={{
      height: 48,
      borderBottom: '1px solid #ddd',
      display: 'flex',
      alignItems: 'center',
      padding: '0 12px',
      background: '#fff',
    }}>
      {!conversation
        ? <span style={{ color: '#999', fontSize: 14 }}>No conversations</span>
        : <span style={{ fontSize: 14, fontWeight: 500 }}>{conversation.name}</span>
      }
    </div>
  )
}
