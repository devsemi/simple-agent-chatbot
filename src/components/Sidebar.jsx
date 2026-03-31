import React, { useState, useEffect, useRef } from 'react'
import styles from './Sidebar.module.css'
import AVATARS from '../avatars.jsx'

export default function Sidebar({ conversations, selectedId, onSelect, onNew, onRename, onDelete, agents, onOpenAgentEditor, onDeleteAgent }) {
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

  const liveAgents = (agents || []).filter(a => !a.deletedAt)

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
            {/* Avatar stack for conversations with active agents */}
            {conv.activeAgentIds && conv.activeAgentIds.length > 0 && editingId !== conv.id && (
              <div className={styles.avatarStack}>
                {conv.activeAgentIds.slice(0, 3).map(id => {
                  const agent = (agents || []).find(a => a.id === id)
                  if (!agent) return null
                  const avatarIcon = (AVATARS.find(a => a.key === agent.avatar) || AVATARS[0]).icon
                  return (
                    <div
                      key={id}
                      className={[styles.stackDot, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[agent.provider] || styles.avatarClaude, agent.deletedAt && styles.stackOffline].filter(Boolean).join(' ')}
                      title={agent.name}
                    >
                      {avatarIcon}
                    </div>
                  )
                })}
              </div>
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

      {/* ── Agent Roster ──────────────────────────────── */}
      <div className={styles.agentSection}>
        <div className={styles.agentSectionHeader}>
          <div className={styles.agentLabel}>AGENTS</div>
          <button className={styles.addAgentBtn} onClick={() => onOpenAgentEditor(null)}>
            + Add
          </button>
        </div>
        <div className={styles.agentList}>
          {liveAgents.map(agent => (
            <div
              key={agent.id}
              className={styles.agentCard}
              onClick={() => onOpenAgentEditor(agent)}
            >
              <div className={[styles.agentAvatar, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[agent.provider] || styles.avatarClaude].join(' ')}>
                {(AVATARS.find(a => a.key === agent.avatar) || AVATARS[0]).icon}
              </div>
              <div className={styles.agentInfo}>
                <div className={styles.agentName}>{agent.name}</div>
              </div>
              <div className={styles.agentModel}>
                <span className={{ claude: styles.chipClaude, codex: styles.chipCodex, gemini: styles.chipGemini }[agent.provider] || styles.chipClaude}>
                  {agent.provider || 'claude'}
                </span>
                {agent.model}
              </div>
            </div>
          ))}
          {liveAgents.length === 0 && (
            <div className={styles.agentEmpty}>
              Create your first agent to start chatting
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
