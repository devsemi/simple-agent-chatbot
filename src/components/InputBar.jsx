import React, { useState, useRef } from 'react'
import styles from './InputBar.module.css'

export default function InputBar({ disabled, onSend }) {
  const [value, setValue] = useState('')
  const composing = useRef(false)

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !composing.current) {
      e.preventDefault()
      submit()
    }
  }

  function submit() {
    const trimmed = value.trim()
    if (!trimmed || disabled) return
    setValue('')
    onSend(trimmed)
  }

  const isInactive = disabled || !value.trim()

  return (
    <div className={styles.root}>
      <div className={styles.row}>
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
          disabled={disabled}
          placeholder={disabled && !value ? 'Create a conversation to start' : 'Type your message…'}
          rows={3}
          className={styles.textarea}
        />
        <button
          onClick={submit}
          disabled={isInactive}
          className={[styles.sendBtn, !isInactive && styles.active].filter(Boolean).join(' ')}
        >
          ↑
        </button>
      </div>
    </div>
  )
}
