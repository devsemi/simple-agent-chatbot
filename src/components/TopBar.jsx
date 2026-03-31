import React, { useState, useRef, useEffect } from 'react'
import styles from './TopBar.module.css'
import AVATARS from '../avatars.jsx'

function estimateTokens(messages) {
  let chars = 0
  for (const msg of messages) chars += (msg.content || '').length
  return Math.round(chars / 4)
}

function formatTokens(t) {
  if (t >= 1000) return `~${(t / 1000).toFixed(1)}kt`
  return `~${t}t`
}

export default function TopBar({ conversation, agents, onRename, onDelete, onAddAgent, thresholds }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const menuRef = useRef(null)
  const addRef = useRef(null)
  const renameRef = useRef(null)

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false)
      if (addRef.current && !addRef.current.contains(e.target)) setAddOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  useEffect(() => {
    if (renaming && renameRef.current) renameRef.current.focus()
  }, [renaming])

  // Close menu/rename on conversation change
  useEffect(() => {
    setMenuOpen(false)
    setAddOpen(false)
    setRenaming(false)
  }, [conversation?.id])

  if (!conversation) {
    return (
      <div className={styles.root}>
        <span className={styles.empty}>No conversations</span>
      </div>
    )
  }

  const activeIds = conversation.activeAgentIds || []
  const allAgents = agents || []
  const liveAgents = allAgents.filter(a => !a.deletedAt)

  // Agents not yet in this conversation (for the [+] dropdown)
  const availableAgents = liveAgents.filter(a => !activeIds.includes(a.id))

  function handleRenameSubmit() {
    const trimmed = renameValue.trim()
    if (trimmed) onRename(conversation.id, trimmed)
    setRenaming(false)
  }

  function handleRenameKeyDown(e) {
    if (e.key === 'Enter') handleRenameSubmit()
    if (e.key === 'Escape') setRenaming(false)
  }

  function startRename() {
    setMenuOpen(false)
    setRenameValue(conversation.name)
    setRenaming(true)
  }

  function handleDeleteConv() {
    setMenuOpen(false)
    if (window.confirm(`Delete "${conversation.name}"? This cannot be undone.`)) {
      onDelete(conversation.id)
    }
  }

  return (
    <div className={styles.root}>
      <div className={styles.titleArea}>
        {renaming ? (
          <input
            ref={renameRef}
            className={styles.renameInput}
            value={renameValue}
            onChange={e => setRenameValue(e.target.value)}
            onBlur={handleRenameSubmit}
            onKeyDown={handleRenameKeyDown}
          />
        ) : (
          <span className={styles.title}>{conversation.name}</span>
        )}

        {/* "..." menu */}
        <div className={styles.menuWrap} ref={menuRef}>
          <button className={styles.menuBtn} onClick={() => setMenuOpen(p => !p)} title="Conversation actions">
            ⋯
          </button>
          {menuOpen && (
            <div className={styles.dropdown}>
              <button className={styles.dropdownItem} onClick={startRename}>Rename</button>
              <button className={[styles.dropdownItem, styles.danger].join(' ')} onClick={handleDeleteConv}>Delete</button>
            </div>
          )}
        </div>
      </div>

      {/* Agent avatars */}
      <div className={styles.agentRow}>
        {activeIds.map(id => {
          const agent = allAgents.find(a => a.id === id)
          if (!agent) return null
          const isOffline = !!agent.deletedAt
          const avatarIcon = (AVATARS.find(a => a.key === agent.avatar) || AVATARS[0]).icon
          return (
            <div
              key={id}
              className={[styles.agentDot, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[agent.provider] || styles.avatarClaude, isOffline && styles.offline].filter(Boolean).join(' ')}
              title={isOffline ? `${agent.name} (offline)` : agent.name}
            >
              {avatarIcon}
            </div>
          )
        })}

        {/* [+] add agent button */}
        {availableAgents.length > 0 && (
          <div className={styles.addAgentWrap} ref={addRef}>
            <button className={styles.addAgentBtn} onClick={() => setAddOpen(p => !p)} title="Add agent to conversation">
              +
            </button>
            {addOpen && (
              <div className={styles.dropdown}>
                {availableAgents.map(a => (
                  <button
                    key={a.id}
                    className={styles.dropdownItem}
                    onClick={() => { onAddAgent(a.id); setAddOpen(false) }}
                  >
                    <div className={[styles.agentDot, { claude: styles.avatarClaude, codex: styles.avatarCodex, gemini: styles.avatarGemini }[a.provider] || styles.avatarClaude].join(' ')} style={{ width: 22, height: 22 }}>
                      {(AVATARS.find(av => av.key === a.avatar) || AVATARS[0]).icon}
                    </div>
                    <span className={styles.dropdownAgentName}>{a.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Context stats: 7 metrics in two groups */}
      {conversation.messages.length > 0 && (() => {
        const msgs = conversation.messages
        const totalTokens = estimateTokens(msgs)
        const foldCount = conversation.foldCount || 0
        const coveredCount = conversation.summarizedMessageCount || 0
        const coveredTokens = estimateTokens(msgs.slice(0, coveredCount))
        const summaryTokens = Math.ceil((conversation.summary || '').length / 4)
        const isFresh = !conversation.summaryStale && foldCount > 0
        const isStale = !!conversation.summaryStale
        const unsummarizedCount = msgs.length - coveredCount
        const unsummarizedTokens = estimateTokens(msgs.slice(coveredCount))

        return (
          <div className={styles.statsBar}>
            {/* Group 1: conversation */}
            <span className={styles.stat}>
              <span className={styles.statLabel}>msgs</span>
              <span className={styles.statValue}>{msgs.length}</span>
            </span>
            <span className={styles.statDot}>·</span>
            <span className={styles.stat}>
              <span className={styles.statValue}>{formatTokens(totalTokens)}</span>
            </span>

            {/* Separator */}
            {foldCount > 0 && <span className={styles.statPipe}>│</span>}

            {/* Group 2: summary */}
            {foldCount > 0 && (
              <>
                <span className={styles.stat}>
                  <span className={styles.statLabel}>folds</span>
                  <span className={styles.statValue}>{foldCount}</span>
                </span>
                <span className={styles.statDot}>·</span>
                <span className={styles.stat}>
                  <span className={styles.statLabel}>covered</span>
                  <span className={styles.statValue}>{coveredCount} ({formatTokens(coveredTokens)})</span>
                </span>
                <span className={styles.statValue}>→</span>
                <span className={styles.stat}>
                  <span className={styles.statValue}>{formatTokens(summaryTokens)}</span>
                </span>
                <span className={styles.statDot}>·</span>
                {isFresh && <span className={styles.freshLabel}>fresh</span>}
                {isStale && <span className={styles.staleLabel}>stale</span>}
              </>
            )}

            {/* Group 3: unsummarized thresholds */}
            {thresholds && (
              <>
                <span className={styles.statPipe}>│</span>
                <span className={styles.stat}>
                  <span className={styles.statLabel}>unsummarized</span>
                  <span className={styles.statValue}>
                    {formatTokens(unsummarizedTokens)}/{formatTokens(thresholds.summaryTokenThreshold)}
                  </span>
                </span>
                <span className={styles.statDot}>·</span>
                <span className={styles.stat}>
                  <span className={styles.statValue}>
                    {unsummarizedCount}/{thresholds.summaryMsgThreshold}
                  </span>
                  <span className={styles.statLabel}>msgs</span>
                </span>
              </>
            )}
          </div>
        )
      })()}
    </div>
  )
}
