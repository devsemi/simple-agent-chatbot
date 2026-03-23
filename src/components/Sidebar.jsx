import React from 'react'

export default function Sidebar({ conversations, selectedId, onSelect, onNew }) {
  return (
    <div style={{
      width: 220,
      borderRight: '1px solid #ddd',
      display: 'flex',
      flexDirection: 'column',
      background: '#f5f5f5',
    }}>
      <div style={{ padding: '12px 8px', borderBottom: '1px solid #ddd' }}>
        <button
          onClick={onNew}
          style={{ width: '100%', padding: '6px 0', cursor: 'pointer' }}
        >
          + New
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {conversations.map((conv) => (
          <div
            key={conv.id}
            onClick={() => onSelect(conv.id)}
            style={{
              padding: '10px 12px',
              cursor: 'pointer',
              background: conv.id === selectedId ? '#dce8ff' : 'transparent',
              borderBottom: '1px solid #eee',
              fontSize: 13,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {conv.name}
          </div>
        ))}
        {conversations.length === 0 && (
          <div style={{ padding: 12, fontSize: 12, color: '#999' }}>
            No conversations yet
          </div>
        )}
      </div>
    </div>
  )
}
