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
            onMouseEnter={() => setHoveredId(conv.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={() => { if (editingId !== conv.id) onSelect(conv.id) }}
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 12px',
              cursor: 'pointer',
              background: conv.id === selectedId ? '#dce8ff' : 'transparent',
              borderBottom: '1px solid #eee',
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
                style={{ flex: 1, fontSize: 13, padding: '2px 4px' }}
              />
            ) : (
              <span style={{
                flex: 1,
                fontSize: 13,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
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
                  style={{ fontSize: 11, padding: '1px 5px', cursor: 'pointer' }}
                  title="Rename"
                >✎</button>
                <button
                  onClick={() => handleDeleteConv(conv)}
                  style={{ fontSize: 11, padding: '1px 5px', cursor: 'pointer' }}
                  title="Delete"
                >✕</button>
              </div>
            )}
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
