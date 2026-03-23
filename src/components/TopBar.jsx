import React, { useState, useEffect } from 'react'

export default function TopBar({ conversation, onRename, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState('')

  useEffect(() => {
    setEditing(false)
  }, [conversation?.id])

  function startEdit() {
    setEditValue(conversation.name)
    setEditing(true)
  }

  function confirmEdit() {
    const trimmed = editValue.trim()
    if (trimmed) onRename(conversation.id, trimmed)
    setEditing(false)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') confirmEdit()
    if (e.key === 'Escape') setEditing(false)
  }

  function handleDelete() {
    if (window.confirm('Delete this conversation? This cannot be undone.')) {
      onDelete(conversation.id)
    }
  }

  const isEmpty = !conversation

  return (
    <div style={{
      height: 48,
      borderBottom: '1px solid #ddd',
      display: 'flex',
      alignItems: 'center',
      padding: '0 12px',
      gap: 8,
      background: '#fff',
    }}>
      {isEmpty ? (
        <span style={{ flex: 1, color: '#999', fontSize: 14 }}>No conversations</span>
      ) : editing ? (
        <input
          autoFocus
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={confirmEdit}
          onKeyDown={handleKeyDown}
          style={{ flex: 1, fontSize: 14, padding: '2px 6px' }}
        />
      ) : (
        <span style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>
          {conversation.name}
        </span>
      )}
      {!isEmpty && !editing && (
        <>
          <button onClick={startEdit} style={{ fontSize: 12 }}>Rename</button>
          <button onClick={handleDelete} style={{ fontSize: 12 }}>Delete</button>
        </>
      )}
    </div>
  )
}
