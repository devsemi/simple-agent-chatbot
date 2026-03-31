import React, { useState, useRef, useEffect, useMemo } from 'react'
import styles from './InputBar.module.css'
import { parseMentions, hasValidMention } from '../mentionParser.js'
import AVATARS from '../avatars.jsx'

export default function InputBar({ disabled, onSend, agents, conversation, replyToMessage, onClearReplyTo }) {
  const [value, setValue] = useState('')
  const composing = useRef(false)
  const textareaRef = useRef(null)
  const [replyExpanded, setReplyExpanded] = useState(false)

  useEffect(() => {
    setReplyExpanded(false)
  }, [replyToMessage?.id])

  // Autocomplete state
  const [acOpen, setAcOpen] = useState(false)
  const [acIndex, setAcIndex] = useState(0)
  const [acQuery, setAcQuery] = useState('')

  const liveAgents = agents || []
  const hasActiveAgents = (conversation?.activeAgentIds || []).length > 0
  const isNewConversation = !hasActiveAgents

  // Fuzzy-filter agents based on query after @
  const filteredAgents = useMemo(() => {
    if (!acOpen) return []
    const q = acQuery.toLowerCase()
    const matched = liveAgents.filter(a => a.name.toLowerCase().includes(q))
    // Add @all as first option if query matches
    if ('all'.includes(q)) {
      return [{ id: '__all__', name: 'all', model: 'All agents', avatar: null }, ...matched]
    }
    return matched
  }, [acOpen, acQuery, liveAgents])

  // Close autocomplete when agents change or value clears
  useEffect(() => {
    if (filteredAgents.length === 0 && acOpen) setAcOpen(false)
  }, [filteredAgents, acOpen])

  function detectMentionContext(text, cursorPos) {
    const before = text.slice(0, cursorPos)
    const match = before.match(/(?<!\w)@([\w-]*)$/)
    if (match) {
      return { mentioning: true, query: match[1], startIndex: match.index }
    }
    return { mentioning: false, query: '', startIndex: -1 }
  }

  function handleChange(e) {
    const newValue = e.target.value
    setValue(newValue)

    const cursorPos = e.target.selectionStart
    const { mentioning, query } = detectMentionContext(newValue, cursorPos)
    if (mentioning) {
      setAcQuery(query)
      setAcOpen(true)
      setAcIndex(0)
    } else {
      setAcOpen(false)
    }
  }

  function insertMention(agentName) {
    const textarea = textareaRef.current
    if (!textarea) return

    const cursorPos = textarea.selectionStart
    const before = value.slice(0, cursorPos)
    const after = value.slice(cursorPos)

    const match = before.match(/(?<!\w)@([\w-]*)$/)
    if (!match) return

    const start = match.index
    const newValue = value.slice(0, start) + `@${agentName} ` + after
    setValue(newValue)
    setAcOpen(false)

    setTimeout(() => {
      textarea.focus()
      const newCursor = start + agentName.length + 2
      textarea.setSelectionRange(newCursor, newCursor)
    }, 0)
  }

  function handleKeyDown(e) {
    if (acOpen && filteredAgents.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setAcIndex(prev => (prev + 1) % filteredAgents.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setAcIndex(prev => (prev - 1 + filteredAgents.length) % filteredAgents.length)
        return
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault()
        insertMention(filteredAgents[acIndex].name)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setAcOpen(false)
        return
      }
    }

    if (e.key === 'Enter' && !e.shiftKey && !composing.current) {
      e.preventDefault()
      submit()
    }
  }

  function submit() {
    const trimmed = value.trim()
    if (!trimmed || disabled) return

    const activeAgentIds = (conversation?.activeAgentIds || [])
    const { targetAgentIds } = parseMentions(trimmed, liveAgents, activeAgentIds)

    if (isNewConversation && targetAgentIds.length === 0) return

    setValue('')
    setAcOpen(false)
    onSend(trimmed, targetAgentIds)
  }

  const trimmed = value.trim()
  const hasMention = trimmed ? hasValidMention(trimmed, liveAgents) : false
  const canSend = !disabled && trimmed && (!isNewConversation || hasMention)

  let placeholder = 'Type your message…'
  if (disabled && !value) {
    placeholder = 'Create a conversation to start'
  } else if (isNewConversation) {
    placeholder = '@mention an agent to start…'
  }

  return (
    <div className={styles.root}>
      {replyToMessage && (
        <div
          className={[styles.replyQuote, replyExpanded && styles.replyQuoteExpanded].filter(Boolean).join(' ')}
        >
          <div className={styles.replyQuoteHeader}>
            <div className={styles.replyQuoteAgent}>
              <div className={[styles.replyQuoteAvatar, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[replyToMessage.agentProvider] || styles.avatarClaude].join(' ')}>
                {(AVATARS.find(a => a.key === replyToMessage.agentAvatar) || AVATARS[0]).icon}
              </div>
              <span className={styles.replyQuoteName}>{replyToMessage.agentName}</span>
            </div>
            <button className={styles.replyQuoteClose} onClick={onClearReplyTo} title="Cancel reply">&times;</button>
          </div>
          <div
            className={styles.replyQuoteBody}
            onClick={() => setReplyExpanded(prev => !prev)}
          >
            {replyToMessage.content}
          </div>
          {!replyExpanded && (
            <div className={styles.replyQuoteHint}>Click to expand</div>
          )}
        </div>
      )}
      <div className={styles.row}>
        {/* Autocomplete dropdown */}
        {acOpen && filteredAgents.length > 0 && (
          <div className={styles.autocomplete}>
            {filteredAgents.map((agent, i) => (
              <div
                key={agent.id}
                className={[styles.acItem, i === acIndex && styles.acActive].filter(Boolean).join(' ')}
                onMouseDown={(e) => { e.preventDefault(); insertMention(agent.name) }}
                onMouseEnter={() => setAcIndex(i)}
              >
                {agent.id === '__all__' ? (
                  <div className={[styles.acAvatar, styles.avatarClaude].join(' ')}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                  </div>
                ) : (
                  <div className={[styles.acAvatar, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[agent.provider] || styles.avatarClaude].join(' ')}>
                    {(AVATARS.find(a => a.key === agent.avatar) || AVATARS[0]).icon}
                  </div>
                )}
                <span className={styles.acName}>{agent.name}</span>
                <span className={styles.acModel}>{agent.model}</span>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={() => { composing.current = false }}
          disabled={disabled}
          placeholder={placeholder}
          rows={3}
          className={styles.textarea}
        />
        <button
          onClick={submit}
          disabled={!canSend}
          className={[styles.sendBtn, canSend && styles.active].filter(Boolean).join(' ')}
        >
          ↑
        </button>
      </div>
      {isNewConversation && trimmed && !hasMention && (
        <div className={styles.mentionHint}>Type @ to mention an agent</div>
      )}
    </div>
  )
}
