import React, { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import styles from './ChatArea.module.css'
import AVATARS from '../avatars.jsx'

const REMARK_PLUGINS = [remarkGfm]

function cx(...classes) {
  return classes.filter(Boolean).join(' ')
}

const PROVIDER_AVATAR = {
  claude: styles.avatarClaude,
  codex: styles.avatarCodex,
  gemini: styles.avatarGemini,
}
function providerAvatarClass(provider) {
  return PROVIDER_AVATAR[provider] || PROVIDER_AVATAR.claude
}

const AVATAR_ICON_MAP = new Map(AVATARS.map(a => [a.key, a.icon]))
const DEFAULT_AVATAR_ICON = AVATARS[0].icon
function resolveAvatarIcon(key) {
  return AVATAR_ICON_MAP.get(key) || DEFAULT_AVATAR_ICON
}

function AgentBubbleWrapper({ name, avatar, provider, model, isOffline, replyIndicator, children }) {
  return (
    <div>
      <div className={cx(styles.agentHeader, isOffline && styles.offlineAgent)}>
        <div className={cx(styles.agentBubbleAvatar, providerAvatarClass(provider))}>
          {resolveAvatarIcon(avatar)}
        </div>
        <span className={styles.agentBubbleName}>{name}</span>
        {provider && model && <span className={styles.llmChip}>· {provider}/{model}</span>}
        {isOffline && <span className={styles.offlineBadge}>offline</span>}
      </div>
      <div className={styles.bubbleGroup}>
        {replyIndicator}
        {children}
      </div>
    </div>
  )
}

const ICON_CHECK = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
const ICON_COPY = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
const ICON_REPLY = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 17 4 12 9 7" /><path d="M20 18v-2a4 4 0 0 0-4-4H4" /></svg>
const ICON_CHEVRON_DOWN = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>
const ICON_CHEVRON_UP = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="18 15 12 9 6 15"/></svg>

function MarkdownContent({ children }) {
  return (
    <div className="markdown-body">
      <Markdown remarkPlugins={REMARK_PLUGINS}>{children}</Markdown>
    </div>
  )
}

export default function ChatArea({ conversation, streamingTexts, streaming, searchStatuses, pendingAgentIds, finishedAgentIds, streamErrors, intermediateTexts, agents, replyToMessage, streamingReplyTo, onSetReplyTo, runKey }) {
  const bottomRef = useRef(null)
  const [copiedId, setCopiedId] = useState(null)
  const [collapsedMap, setCollapsedMap] = useState({})

  function toggleCollapse(msgId, msgIndex) {
    setCollapsedMap(prev => {
      const current = msgId in prev ? prev[msgId] : msgIndex < latestRunStart
      return { ...prev, [msgId]: !current }
    })
  }

  // Determine the "latest run" — last user message + all subsequent assistant messages
  function getLatestRunStart(msgs) {
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') return i
    }
    return 0
  }

  function isCollapsed(msgId, msgIndex) {
    if (msgId in collapsedMap) return collapsedMap[msgId]
    // Default: collapsed if before latest run, expanded if in latest run
    return msgIndex < latestRunStart
  }

  useEffect(() => {
    setCollapsedMap({})
  }, [runKey])

  function handleCopy(e, msg, msgId) {
    e.stopPropagation()
    navigator.clipboard.writeText(msg.content)
    setCopiedId(msgId)
    setTimeout(() => setCopiedId(prev => prev === msgId ? null : prev), 1500)
  }

  const messages = conversation?.messages ?? []
  const allAgents = agents || []
  const latestRunStart = getLatestRunStart(messages)

  const streamingReplyToMsg = streamingReplyTo ? { ...streamingReplyTo, role: 'assistant' } : null

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversation?.messages, streamingTexts])

  if (!conversation) {
    return <div className={styles.empty}>No conversations yet. Click + to start one.</div>
  }

  function getReplyToMessage(msg) {
    if (!msg.replyToMessageId) return null
    return messages.find(m => m.timestamp === msg.replyToMessageId || m.id === msg.replyToMessageId) || null
  }

  function resolveAgentById(agentId) {
    const agent = allAgents.find(a => a.id === agentId)
    return {
      name: agent?.name || 'Agent',
      avatar: agent?.avatar || 'bot',
      provider: agent?.provider || 'claude',
      model: agent?.model || '',
      isOffline: !!agent?.deletedAt,
    }
  }

  function getAgentInfo(msg) {
    if (!msg.agentId) return null
    const info = resolveAgentById(msg.agentId)
    return {
      ...info,
      name: msg.agentName || info.name,
      avatar: msg.agentAvatar || info.avatar,
      provider: msg.agentProvider || info.provider,
      model: msg.agentModel || info.model,
    }
  }

  function renderReplyIndicator(replyToMsg) {
    if (!replyToMsg) return null
    const rAgent = replyToMsg.role === 'assistant'
      ? (getAgentInfo(replyToMsg) || {
          name: replyToMsg.agentName || 'Agent',
          avatar: replyToMsg.agentAvatar || 'bot',
          provider: replyToMsg.agentProvider || 'claude',
        })
      : null
    return (
      <div className={styles.replyIndicator}>
        {rAgent && (
          <div className={cx(styles.replyIndicatorAvatar, providerAvatarClass(rAgent.provider))}>
            {resolveAvatarIcon(rAgent.avatar)}
          </div>
        )}
        <span className={styles.replyIndicatorName}>
          {rAgent ? rAgent.name : 'You'}
        </span>
        <span className={styles.replyIndicatorText}>
          {replyToMsg.content.length > 60 ? replyToMsg.content.slice(0, 60) + '…' : replyToMsg.content}
        </span>
      </div>
    )
  }

  return (
    <div className={styles.root}>
      {messages.map((msg, i) => {
        const agentInfo = msg.role === 'assistant' ? getAgentInfo(msg) : null
        const msgId = msg.timestamp || i
        const canReply = msg.role === 'assistant' && !(pendingAgentIds || []).includes(msg.agentId)
        const collapsed = msg.role === 'assistant' && isCollapsed(msgId, i)

        const replyTo = msg.role === 'assistant' ? getReplyToMessage(msg) : null

        const bubbleContent = (
          <>
            <div
              className={cx(styles.bubble, styles[msg.role], collapsed && styles.collapsed, msg.role === 'assistant' && styles.clickable)}
              onClick={msg.role === 'assistant' ? () => toggleCollapse(msgId, i) : undefined}
            >
              {msg.role === 'user'
                ? msg.content
                : <>
                    <MarkdownContent>{msg.content}</MarkdownContent>
                    {msg.duration_ms != null && !collapsed && (
                      <div className={styles.duration}>
                        {(msg.duration_ms / 1000).toFixed(1)}s
                      </div>
                    )}
                  </>
              }
            </div>
            <div className={styles.actionBar}>
              <button
                className={styles.actionBtn}
                onClick={(e) => handleCopy(e, msg, msgId)}
                title="Copy"
              >
                {copiedId === msgId ? ICON_CHECK : ICON_COPY}
                <span>Copy</span>
              </button>
              {msg.role === 'assistant' && canReply && (
                <button
                  className={styles.actionBtn}
                  onClick={() => onSetReplyTo(msg)}
                  title="Reply"
                >
                  {ICON_REPLY}
                  <span>Reply</span>
                </button>
              )}
              {msg.role === 'assistant' && (
                <button
                  className={cx(styles.actionBtn, styles.collapseBtn)}
                  onClick={() => toggleCollapse(msgId, i)}
                  title={collapsed ? 'Show more' : 'Show less'}
                >
                  {collapsed ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP}
                  <span>{collapsed ? 'Show more' : 'Show less'}</span>
                </button>
              )}
            </div>
          </>
        )

        if (agentInfo) {
          return (
            <AgentBubbleWrapper
              key={msgId}
              name={agentInfo.name}
              avatar={agentInfo.avatar}
              provider={agentInfo.provider}
              model={agentInfo.model}
              isOffline={agentInfo.isOffline}
              replyIndicator={renderReplyIndicator(replyTo)}
            >
              {bubbleContent}
            </AgentBubbleWrapper>
          )
        }

        return (
          <div key={msgId} className={styles.userRow}>
            <div className={styles.bubbleGroup}>
              {bubbleContent}
            </div>
          </div>
        )
      })}

      {/* Per-agent finished bubbles (done streaming, awaiting disk reload) */}
      {streaming && (finishedAgentIds || []).map(agentId => {
        const text = (streamingTexts || {})[agentId] || ''
        const error = (streamErrors || {})[agentId]
        const agentInfo = resolveAgentById(agentId)
        if (!text && !error) return null

        return (
          <AgentBubbleWrapper
            key={`done-${agentId}`}
            name={agentInfo.name}
            avatar={agentInfo.avatar}
            provider={agentInfo.provider}
            model={agentInfo.model}
            replyIndicator={renderReplyIndicator(streamingReplyToMsg)}
          >
            {error ? (
              <div className={cx(styles.bubble, styles.errorBubble)}>
                {error}
              </div>
            ) : (
              <div className={styles.bubble}>
                <MarkdownContent>{text}</MarkdownContent>
              </div>
            )}
          </AgentBubbleWrapper>
        )
      })}

      {/* Per-agent streaming bubbles (still in progress) */}
      {streaming && (pendingAgentIds || []).map(agentId => {
        const text = (streamingTexts || {})[agentId] || ''
        const status = (searchStatuses || {})[agentId]
        const error = (streamErrors || {})[agentId]
        const intermediate = (intermediateTexts || {})[agentId]
        const agentInfo = resolveAgentById(agentId)

        return (
          <AgentBubbleWrapper
            key={`stream-${agentId}`}
            name={agentInfo.name}
            avatar={agentInfo.avatar}
            provider={agentInfo.provider}
            model={agentInfo.model}
            replyIndicator={renderReplyIndicator(streamingReplyToMsg)}
          >
            {error ? (
              <div className={cx(styles.bubble, styles.errorBubble)}>
                {error}
              </div>
            ) : text ? (
              <div className={cx(styles.bubble, styles.streaming)}>
                <MarkdownContent>{text}</MarkdownContent>
              </div>
            ) : status ? (
              <div className={styles.status}>
                {status === 'searching' ? 'Searching the web…' : 'Fetching page…'}
              </div>
            ) : intermediate ? (
              <div className={styles.status}>{intermediate}</div>
            ) : (
              <div className={styles.status}>Thinking…</div>
            )}
          </AgentBubbleWrapper>
        )
      })}

      <div ref={bottomRef} />
    </div>
  )
}
