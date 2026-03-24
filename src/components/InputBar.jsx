import React, { useState, useRef } from 'react'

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
    <div style={{
      borderTop: '1px solid var(--border)',
      padding: '14px 18px',
      background: 'var(--bg)',
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: 8,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 26,
        padding: '8px 8px 8px 18px',
      }}>
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
          disabled={disabled}
          placeholder={disabled && !value ? 'Create a conversation to start' : 'Type your message…'}
          rows={3}
          className="chat-input"
          style={{
            flex: 1,
            resize: 'none',
            fontSize: 16,
            padding: '4px 0',
            border: 'none',
            outline: 'none',
            background: 'transparent',
            color: 'var(--text-primary)',
            fontFamily: 'system-ui',
            lineHeight: 1.5,
            opacity: disabled ? 0.5 : 1,
          }}
        />
        <button
          onClick={submit}
          disabled={isInactive}
          style={{
            flexShrink: 0,
            width: 32,
            height: 32,
            borderRadius: '50%',
            border: 'none',
            background: isInactive ? 'var(--surface-hover)' : 'var(--accent)',
            color: isInactive ? 'var(--text-muted)' : 'var(--bg)',
            fontSize: 18,
            cursor: isInactive ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'background 0.15s',
          }}
        >
          ↑
        </button>
      </div>
    </div>
  )
}
