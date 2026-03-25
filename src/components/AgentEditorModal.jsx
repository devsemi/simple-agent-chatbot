import React, { useState, useEffect, useCallback } from 'react'
import styles from './AgentEditorModal.module.css'

const AVATARS = [
  { key: 'bot', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="3"/></svg> },
  { key: 'person', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> },
  { key: 'code', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg> },
  { key: 'lightning', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg> },
  { key: 'pen', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg> },
  { key: 'info', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg> },
]

const MODELS = ['haiku', 'sonnet', 'opus']

export default function AgentEditorModal({ agent, onSave, onClose }) {
  const [name, setName] = useState(agent.name)
  const [instruction, setInstruction] = useState(agent.instruction)
  const [model, setModel] = useState(agent.model)
  const [avatar, setAvatar] = useState(agent.avatar)

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') onClose()
  }, [onClose])

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  function handleSave() {
    const trimmed = name.trim()
    if (!trimmed) return
    onSave({
      ...agent,
      name: trimmed.length > 40 ? trimmed.slice(0, 40) : trimmed,
      instruction,
      model,
      avatar,
    })
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.title}>Edit Agent</div>
          <button className={styles.closeBtn} onClick={onClose}>✕</button>
        </div>

        <div className={styles.body}>
          <div>
            <div className={styles.label}>Avatar</div>
            <div className={styles.avatarRow}>
              {AVATARS.map(a => (
                <div
                  key={a.key}
                  className={[styles.avatarOption, avatar === a.key && styles.selected].filter(Boolean).join(' ')}
                  onClick={() => setAvatar(a.key)}
                >
                  {a.icon}
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className={styles.label}>Name</div>
            <input
              className={styles.input}
              value={name}
              onChange={e => setName(e.target.value.slice(0, 40))}
              placeholder="Agent name"
            />
          </div>

          <div>
            <div className={styles.label}>Model</div>
            <div className={styles.modelRow}>
              {MODELS.map(m => (
                <button
                  key={m}
                  className={[styles.modelBtn, model === m && styles.active].filter(Boolean).join(' ')}
                  onClick={() => setModel(m)}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className={styles.label}>Instruction</div>
            <textarea
              className={styles.textarea}
              value={instruction}
              onChange={e => setInstruction(e.target.value)}
              placeholder="Give this agent a personality, tone, or specific expertise..."
            />
          </div>
        </div>

        <div className={styles.footer}>
          <button className={styles.cancelBtn} onClick={onClose}>Cancel</button>
          <button className={styles.saveBtn} onClick={handleSave} disabled={!name.trim()}>Save</button>
        </div>
      </div>
    </div>
  )
}
