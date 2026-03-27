import React, { useState, useRef, useEffect, useMemo } from 'react'
import styles from './InputBar.module.css'
import { parseMentions, hasValidMention } from '../mentionParser.js'
import AVATARS from '../avatars.jsx'

export default function InputBar({ disabled, onSend, agents, conversation, pinnedCount, onClearPins }) {
  const [value, setValue] = useState('')
  const composing = useRef(false)
  const textareaRef = useRef(null)

  // Autocomplete state
  const [acOpen, setAcOpen] = useState(false)
  const [acIndex, setAcIndex] = useState(0)
  const [acQuery, setAcQuery] = useState('')

  const liveAgents = agents || []
  const hasActiveAgents = (conversation?.activeAgentIds || []).length > 0
  const isNewConversation = !hasActiveAgents

  const COMMANDS = [
    { name: 'recap', description: 'Inject discussion context from other agents' },
  ]

  // Command autocomplete state
  const [cmdOpen, setCmdOpen] = useState(false)
  const [cmdIndex, setCmdIndex] = useState(0)
  const [cmdQuery, setCmdQuery] = useState('')

  const filteredCommands = useMemo(() => {
    if (!cmdOpen) return []
    const q = cmdQuery.toLowerCase()
    return COMMANDS.filter(c => c.name.toLowerCase().includes(q))
  }, [cmdOpen, cmdQuery])

  useEffect(() => {
    if (filteredCommands.length === 0 && cmdOpen) setCmdOpen(false)
  }, [filteredCommands, cmdOpen])

  // Fuzzy-filter agents based on query after @
  const filteredAgents = useMemo(() => {
    if (!acOpen) return []
    const q = acQuery.toLowerCase()
    return liveAgents.filter(a => a.name.toLowerCase().includes(q))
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

  function detectCommandContext(text, cursorPos) {
    const before = text.slice(0, cursorPos)
    const match = before.match(/(?:^|\s)\/([\w]*)$/)
    if (match) {
      return { commanding: true, query: match[1], startIndex: match.index + (before[match.index] === '/' ? 0 : 1) }
    }
    return { commanding: false, query: '', startIndex: -1 }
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
      setCmdOpen(false)
    } else {
      setAcOpen(false)
      // Check for /command context
      const cmdCtx = detectCommandContext(newValue, cursorPos)
      if (cmdCtx.commanding) {
        setCmdQuery(cmdCtx.query)
        setCmdOpen(true)
        setCmdIndex(0)
      } else {
        setCmdOpen(false)
      }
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

  function insertCommand(commandName) {
    const textarea = textareaRef.current
    if (!textarea) return

    const cursorPos = textarea.selectionStart
    const before = value.slice(0, cursorPos)
    const after = value.slice(cursorPos)

    const match = before.match(/(?:^|\s)\/([\w]*)$/)
    if (!match) return

    const start = match.index + (before[match.index] === '/' ? 0 : 1)
    const newValue = value.slice(0, start) + `/${commandName} ` + after
    setValue(newValue)
    setCmdOpen(false)

    setTimeout(() => {
      textarea.focus()
      const newCursor = start + commandName.length + 2
      textarea.setSelectionRange(newCursor, newCursor)
    }, 0)
  }

  function handleKeyDown(e) {
    if (cmdOpen && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setCmdIndex(prev => (prev + 1) % filteredCommands.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setCmdIndex(prev => (prev - 1 + filteredCommands.length) % filteredCommands.length)
        return
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault()
        insertCommand(filteredCommands[cmdIndex].name)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setCmdOpen(false)
        return
      }
    }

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

    const { targetAgentIds } = parseMentions(trimmed, liveAgents)

    if (isNewConversation && targetAgentIds.length === 0) return

    setValue('')
    setAcOpen(false)
    setCmdOpen(false)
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
      {pinnedCount > 0 && (
        <div className={styles.pinBadge}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 17v5" />
            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v5.76z" />
          </svg>
          <span>{pinnedCount} pinned</span>
          <button className={styles.pinClearBtn} onClick={onClearPins} title="Clear all pins">&times;</button>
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
                <div className={styles.acAvatar}>
                  {(AVATARS.find(a => a.key === agent.avatar) || AVATARS[0]).icon}
                </div>
                <span className={styles.acName}>{agent.name}</span>
                <span className={styles.acModel}>{agent.model}</span>
              </div>
            ))}
          </div>
        )}

        {/* /command autocomplete dropdown */}
        {cmdOpen && filteredCommands.length > 0 && (
          <div className={styles.autocomplete}>
            {filteredCommands.map((cmd, i) => (
              <div
                key={cmd.name}
                className={[styles.acItem, i === cmdIndex && styles.acActive].filter(Boolean).join(' ')}
                onMouseDown={(e) => { e.preventDefault(); insertCommand(cmd.name) }}
                onMouseEnter={() => setCmdIndex(i)}
              >
                <span className={styles.cmdSlash}>/</span>
                <span className={styles.acName}>{cmd.name}</span>
                <span className={styles.cmdDesc}>{cmd.description}</span>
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
