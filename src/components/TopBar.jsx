import React from 'react'

export default function TopBar({ conversation }) {
  return (
    <div style={{
      height: 52,
      borderBottom: '1px solid var(--border)',
      display: 'flex',
      alignItems: 'center',
      padding: '0 18px',
      background: 'var(--bg)',
    }}>
      {!conversation
        ? <span style={{ color: 'var(--text-muted)', fontSize: 15 }}>No conversations</span>
        : <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--text-primary)' }}>{conversation.name}</span>
      }
    </div>
  )
}
