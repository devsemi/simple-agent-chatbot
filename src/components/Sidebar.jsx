import React, { useState, useEffect, useRef } from 'react'
import styles from './Sidebar.module.css'

export default function Sidebar({ conversations, selectedId, onSelect, onNew, onRename, onDelete, agent, onOpenAgentEditor }) {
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
    <div className={styles.root}>
      <div className={styles.header}>
        <button onClick={onNew} className={styles.newBtn}>
          + New
        </button>
      </div>
      <div className={styles.list}>
        {conversations.map((conv) => (
          <div
            key={conv.id}
            onClick={() => { if (editingId !== conv.id) onSelect(conv.id) }}
            className={[
              styles.item,
              conv.id === selectedId && styles.selected,
              editingId === conv.id && styles.editing,
            ].filter(Boolean).join(' ')}
          >
            {editingId === conv.id ? (
              <input
                autoFocus
                value={editValue}
                onChange={e => setEditValue(e.target.value)}
                onBlur={confirmEdit}
                onKeyDown={handleKeyDown}
                onClick={e => e.stopPropagation()}
                className={styles.editInput}
              />
            ) : (
              <span className={[styles.nameSpan, conv.id === selectedId && styles.selected].filter(Boolean).join(' ')}>
                {conv.name}
              </span>
            )}
            <div className={styles.actions} onClick={e => e.stopPropagation()}>
              <button onClick={() => startEdit(conv)} className={styles.actionBtn} title="Rename">✎</button>
              <button onClick={() => handleDeleteConv(conv)} className={styles.actionBtn} title="Delete">✕</button>
            </div>
          </div>
        ))}
        {conversations.length === 0 && (
          <div className={styles.empty}>
            No conversations yet
          </div>
        )}
      </div>
      {agent && (
        <div className={styles.agentFooter}>
          <div className={styles.agentLabel}>AGENT</div>
          <div className={styles.agentCard} onClick={onOpenAgentEditor}>
            <div className={styles.agentAvatar}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="10" rx="2"/>
                <circle cx="12" cy="5" r="3"/>
              </svg>
            </div>
            <div className={styles.agentInfo}>
              <div className={styles.agentName}>{agent.name}</div>
              <div className={styles.agentModel}>{agent.model}</div>
            </div>
            <svg className={styles.agentGear} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.32 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          </div>
        </div>
      )}
    </div>
  )
}
