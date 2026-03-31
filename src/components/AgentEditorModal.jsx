import React, { useState, useEffect, useCallback, useRef } from 'react'
import styles from './AgentEditorModal.module.css'
import AVATARS from '../avatars.jsx'
import { randomUUID } from '../idUtil.js'

const PROVIDER_MODELS = {
  claude: ['haiku', 'sonnet', 'opus'],
  codex: ['gpt-5.4-mini', 'gpt-5.3-codex', 'gpt-5.4'],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3.1-pro-preview'],
}
const PROVIDER_DEFAULT_MODEL = {
  claude: 'sonnet',
  codex: 'gpt-5.3-codex',
  gemini: 'gemini-2.5-flash',
}
const PROVIDERS = ['claude', 'codex', 'gemini']
const NAME_RE = /^[\w-]+$/ // alphanumeric + underscore + hyphen, no spaces

export default function AgentEditorModal({ agent, existingNames, providerStatus, onSave, onDelete, onClose }) {
  const isNew = !agent
  const [name, setName] = useState(agent?.name || '')
  const [instruction, setInstruction] = useState(agent?.instruction || '')
  const [provider, setProvider] = useState(agent?.provider || 'claude')
  const [model, setModel] = useState(agent?.model || 'sonnet')
  const [avatar, setAvatar] = useState(agent?.avatar || 'bot')
  const [localProviderStatus, setLocalProviderStatus] = useState(providerStatus)
  const pollRef = useRef(null)

  useEffect(() => {
    setLocalProviderStatus(providerStatus)
  }, [providerStatus])

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [])

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') onClose()
  }, [onClose])

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  const trimmedName = name.trim()
  const nameValid = trimmedName.length > 0 && NAME_RE.test(trimmedName)
  const nameUnique = isNew
    ? !existingNames.some(n => n.toLowerCase() === trimmedName.toLowerCase())
    : !existingNames.some(n => n.toLowerCase() === trimmedName.toLowerCase() && n.toLowerCase() !== agent.name.toLowerCase())
  const canSave = nameValid && nameUnique

  let nameError = ''
  if (trimmedName && !nameValid) nameError = 'Letters, numbers, _ and - only. No spaces.'
  else if (trimmedName && !nameUnique) nameError = 'Name already taken.'

  function handleProviderChange(newProvider) {
    setProvider(newProvider)
    setModel(PROVIDER_DEFAULT_MODEL[newProvider])
  }

  function handleVerify(providerName) {
    if (pollRef.current) clearInterval(pollRef.current)
    window.api.verifyProvider(providerName)
    let elapsed = 0
    const interval = setInterval(async () => {
      elapsed += 3000
      const status = await window.api.checkProviders()
      setLocalProviderStatus(status)
      if (status[providerName] || elapsed >= 60000) {
        clearInterval(interval)
      }
    }, 3000)
    pollRef.current = interval
  }

  function handleSave() {
    if (!canSave) return
    const base = agent || { id: randomUUID() }
    onSave({
      ...base,
      name: trimmedName.length > 40 ? trimmedName.slice(0, 40) : trimmedName,
      instruction,
      provider,
      model,
      avatar,
    })
  }

  function handleNameChange(e) {
    // Strip spaces as they type
    setName(e.target.value.replace(/\s/g, '').slice(0, 40))
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.title}>{isNew ? 'Add Agent' : 'Edit Agent'}</div>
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
              className={[styles.input, nameError && styles.inputError].filter(Boolean).join(' ')}
              value={name}
              onChange={handleNameChange}
              placeholder="AgentName"
            />
            {nameError && <div className={styles.nameError}>{nameError}</div>}
          </div>

          <div>
            <div className={styles.label}>Provider</div>
            <div className={styles.modelRow}>
              {PROVIDERS.map(p => {
                const available = localProviderStatus?.[p] !== false
                if (!available) {
                  return (
                    <button
                      key={p}
                      className={styles.verifyBtn}
                      onClick={() => handleVerify(p)}
                    >
                      Verify {p}
                    </button>
                  )
                }
                return (
                  <button
                    key={p}
                    className={[styles.modelBtn, provider === p && styles.active].filter(Boolean).join(' ')}
                    onClick={() => handleProviderChange(p)}
                  >
                    <span className={styles.greenDot} />
                    {p}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <div className={styles.label}>Model</div>
            <div className={styles.modelRow}>
              {PROVIDER_MODELS[provider].map(m => (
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
          {onDelete && (
            <button className={styles.deleteBtn} onClick={onDelete}>Delete</button>
          )}
          <div className={styles.footerSpacer} />
          <button className={styles.cancelBtn} onClick={onClose}>Cancel</button>
          <button className={styles.saveBtn} onClick={handleSave} disabled={!canSave}>
            {isNew ? 'Add' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
