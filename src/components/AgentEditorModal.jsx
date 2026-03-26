import React, { useState, useEffect, useCallback } from 'react'
import styles from './AgentEditorModal.module.css'
import AVATARS from '../avatars.jsx'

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
