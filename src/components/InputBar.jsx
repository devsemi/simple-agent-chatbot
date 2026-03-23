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

  return (
    <div style={{
      borderTop: '1px solid #ddd',
      padding: '10px 12px',
      display: 'flex',
      gap: 8,
      background: '#fff',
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
        style={{
          flex: 1,
          resize: 'none',
          fontSize: 14,
          padding: '6px 10px',
          borderRadius: 6,
          border: '1px solid #ccc',
          fontFamily: 'system-ui',
          opacity: disabled ? 0.5 : 1,
        }}
      />
      <button
        onClick={submit}
        disabled={disabled || !value.trim()}
        style={{
          padding: '0 16px',
          fontSize: 14,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
          alignSelf: 'flex-end',
          height: 36,
          borderRadius: 6,
        }}
      >
        Send
      </button>
    </div>
  )
}
