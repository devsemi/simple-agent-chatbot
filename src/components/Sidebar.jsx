import React, { useState, useEffect, useRef } from 'react'

export default function Sidebar({ conversations, selectedId, onSelect, onNew, onRename, onDelete }) {
  const [hoveredId, setHoveredId] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [editValue, setEditValue] = useState('')
  const editHandledRef = useRef(false)

  useEffect(() => {
    setEditingId(null)
    setEditValue('')
  }, [selectedId])

  function startEdit(conv) {
    editHandledRef.current = false
    setEditValue(conv.name)
    setEditingId(conv.id)
  }

  function confirmEdit() {
    if (editHandledRef.current) return
    editHandledRef.current = true
    const trimmed = editValue.trim()
    if (trimmed && editingId) onRename(editingId, trimmed)
    setEditingId(null)
    setEditValue('')
  }

  function cancelEdit() {
    editHandledRef.current = true
    setEditingId(null)
    setEditValue('')
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') confirmEdit()
    if (e.key === 'Escape') cancelEdit()
  }

  function handleDeleteConv(conv) {
    if (window.confirm(`Delete "${conv.name}"? This cannot be undone.`)) onDelete(conv.id)
  }

  return (
    <div style={{
      width: 220,
      borderRight: '1px solid var(--border)',
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--bg)',
    }}>
      <div style={{ padding: '12px 8px', borderBottom: '1px solid var(--border)' }}>
        <button
          onClick={onNew}
          style={{
            width: '100%',
            padding: '8px 0',
            cursor: 'pointer',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 6,
            color: 'var(--text-primary)',
            fontSize: 15,
          }}
        >
          + New
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {conversations.map((conv) => (
          <div
            key={conv.id}
            onMouseEnter={() => setHoveredId(conv.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={() => { if (editingId !== conv.id) onSelect(conv.id) }}
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '11px 14px',
              cursor: 'pointer',
              background: conv.id === selectedId
                ? 'var(--user-bubble-bg)'
                : hoveredId === conv.id ? 'var(--surface)' : 'transparent',
              borderBottom: '1px solid var(--border)',
              borderLeft: conv.id === selectedId ? '2px solid var(--accent)' : '2px solid transparent',
            }}
          >
            {editingId === conv.id ? (
              <input
                autoFocus
                value={editValue}
                onChange={e => setEditValue(e.target.value)}
                onBlur={confirmEdit}
                onKeyDown={handleKeyDown}
                onClick={e => e.stopPropagation()}
                style={{
                  flex: 1,
                  fontSize: 15,
                  padding: '2px 4px',
                  background: 'var(--surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border)',
                  borderRadius: 3,
                  outline: 'none',
                }}
              />
            ) : (
              <span style={{
                flex: 1,
                fontSize: 15,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                color: conv.id === selectedId ? 'var(--user-bubble-text)' : 'var(--text-secondary)',
              }}>
                {conv.name}
              </span>
            )}
            {hoveredId === conv.id && editingId !== conv.id && (
              <div
                style={{ display: 'flex', gap: 2, flexShrink: 0 }}
                onClick={e => e.stopPropagation()}
              >
                <button
                  onClick={() => startEdit(conv)}
                  style={{
                    fontSize: 11,
                    padding: '1px 5px',
                    cursor: 'pointer',
                    background: 'var(--surface-hover)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border)',
                    borderRadius: 3,
                  }}
                  title="Rename"
                >✎</button>
                <button
                  onClick={() => handleDeleteConv(conv)}
                  style={{
                    fontSize: 11,
                    padding: '1px 5px',
                    cursor: 'pointer',
                    background: 'var(--surface-hover)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border)',
                    borderRadius: 3,
                  }}
                  title="Delete"
                >✕</button>
              </div>
            )}
          </div>
        ))}
        {conversations.length === 0 && (
          <div style={{ padding: 12, fontSize: 13, color: 'var(--text-muted)' }}>
            No conversations yet
          </div>
        )}
      </div>
    </div>
  )
}
