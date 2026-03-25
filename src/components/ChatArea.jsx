import React, { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import styles from './ChatArea.module.css'

const REMARK_PLUGINS = [remarkGfm]

function estimateTokens(text) {
  if (!text) return 0
  return Math.ceil(text.length / 4)
}

function MarkdownContent({ children }) {
  return (
    <div className="markdown-body">
      <Markdown remarkPlugins={REMARK_PLUGINS}>{children}</Markdown>
    </div>
  )
}

/**
 * Parse the raw system prompt into structured parts:
 * - preamble: everything before "Conversation so far:\n" (injection guard + summary)
 * - runs: array of { user, assistant } pairs parsed from the transcript
 */
function parseSystemPrompt(raw) {
  if (!raw) return { preamble: '', runs: [] }
  const marker = 'Conversation so far:\n'
  const idx = raw.indexOf(marker)
  if (idx === -1) return { preamble: raw, runs: [] }

  const preamble = raw.slice(0, idx).trimEnd()
  const transcript = raw.slice(idx + marker.length)

  // Split transcript into User:/Assistant: segments
  const runs = []
  const lines = transcript.split('\n')
  let currentUser = null
  let currentAssistant = null

  for (const line of lines) {
    if (line.startsWith('User: ')) {
      // Save previous run if exists
      if (currentUser !== null) {
        runs.push({ user: currentUser, assistant: currentAssistant })
      }
      currentUser = line.slice(6)
      currentAssistant = null
    } else if (line.startsWith('Assistant: ')) {
      currentAssistant = line.slice(11)
    } else if (currentAssistant !== null) {
      currentAssistant += '\n' + line
    } else if (currentUser !== null) {
      currentUser += '\n' + line
    }
  }
  // Push final run
  if (currentUser !== null) {
    runs.push({ user: currentUser, assistant: currentAssistant })
  }

  return { preamble, runs }
}

export default function ChatArea({ conversation, streamingText, streaming, searchStatus }) {
  const bottomRef = useRef(null)
  const [inspecting, setInspecting] = useState(null) // user message object or null

  const messages = conversation?.messages ?? []

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversation?.messages, streamingText])

  if (!conversation) {
    return <div className={styles.empty}>No conversations yet. Click + to start one.</div>
  }

  // Derive inspector values from the inspected user message
  const rawPrompt = inspecting
    ? (inspecting.sentSystemPrompt || inspecting.sentContext || '')
    : ''
  const userMessage = inspecting ? inspecting.content : ''
  const tokenEstimate = inspecting
    ? estimateTokens(rawPrompt + '\n' + userMessage)
    : 0
  const { preamble, runs } = useMemo(() => parseSystemPrompt(rawPrompt), [rawPrompt])

  return (
    <div className={styles.root}>
      {conversation.messages.map((msg, i) => {
        const inspectable = msg.role === 'assistant' && i > 0
        return (
          <div
            key={msg.timestamp || i}
            onClick={inspectable ? () => setInspecting(messages[i - 1]) : undefined}
            className={[styles.bubble, styles[msg.role], inspectable && styles.inspectable].filter(Boolean).join(' ')}
          >
            {msg.role === 'user'
              ? msg.content
              : <>
                  <MarkdownContent>{msg.content}</MarkdownContent>
                  {msg.duration_ms != null && (
                    <div className={styles.duration}>
                      {(msg.duration_ms / 1000).toFixed(1)}s
                    </div>
                  )}
                </>
            }
          </div>
        )
      })}

      {streaming && streamingText && (
        <div className={[styles.bubble, styles.assistant, styles.streaming].join(' ')}>
          <MarkdownContent>{streamingText}</MarkdownContent>
        </div>
      )}

      {streaming && searchStatus && (
        <div className={styles.status}>
          {searchStatus === 'searching' ? 'Searching the web…' : 'Fetching page…'}
        </div>
      )}

      {streaming && !streamingText && !searchStatus && (
        <div className={styles.status}>Thinking…</div>
      )}

      <div ref={bottomRef} />

      {inspecting && (
        <div className={styles.overlay} onClick={() => setInspecting(null)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <strong className={styles.modalTitle}>Context sent for this response</strong>
              <span className={styles.modalTokens}>~{tokenEstimate} tokens</span>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.sectionLabel}>SYSTEM PROMPT</div>
              <pre className={styles.systemPromptBlock}>
                {preamble || '(empty)'}
              </pre>

              {runs.length > 0 && (
                <>
                  <hr className={styles.sectionDivider} />
                  <div className={styles.sectionLabel}>CONVERSATION SO FAR ({runs.length} {runs.length === 1 ? 'run' : 'runs'})</div>
                  {runs.map((run, i) => (
                    <div key={i} className={styles.run}>
                      <div className={styles.runHeader}>Run {i + 1}</div>
                      <div className={styles.runBody}>
                        <div className={styles.runRole}>User:</div>
                        <div className={styles.runContent}>{run.user}</div>
                        {run.assistant && (
                          <>
                            <div className={styles.runRole}>Assistant:</div>
                            <div className={styles.runContent}>{run.assistant}</div>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </>
              )}

              <hr className={styles.sectionDivider} />

              <div className={styles.sectionLabel}>USER MESSAGE (stdin)</div>
              <pre className={styles.userMessageBlock}>
                {userMessage}
              </pre>
            </div>
            <button className={styles.modalClose} onClick={() => setInspecting(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
