# CSS Modules Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace all inline `style={{}}` objects across 5 React files with CSS Modules, removing `Sidebar`'s JS hover state and adding `:hover`/`:focus-within` enhancements where inline styles couldn't.

**Architecture:** One `.module.css` sibling per JSX file, migrated sequentially (TopBar → InputBar → Sidebar → ChatArea → App). `theme.css` keeps only global vars and selectors; `.chat-input` moves to `InputBar.module.css`. Conditional classes composed via `[styles.a, condition && styles.b].filter(Boolean).join(' ')`. No `clsx`, no new transitions, no visual changes.

**Tech Stack:** React, Vite (native CSS Modules via `.module.css`), CSS custom properties from `src/theme.css`

---

## File Map

**Create:**

- `src/components/TopBar.module.css`
- `src/components/InputBar.module.css`
- `src/components/Sidebar.module.css`
- `src/components/ChatArea.module.css`
- `src/App.module.css`

**Modify:**

- `src/components/TopBar.jsx`
- `src/components/InputBar.jsx` — also remove `className="chat-input"` from `<textarea>`
- `src/components/Sidebar.jsx` — remove `hoveredId` state, `onMouseEnter`, `onMouseLeave`
- `src/components/ChatArea.jsx` — remove module-level style consts
- `src/App.jsx`
- `src/theme.css` — remove `.chat-input` rules (lines 15–23)

---

## Note on Testing

This is a pure CSS/structure refactor with no testable logic changes (except `Sidebar` state removal). TDD is not applicable. Verification is: run the app, check appearance and hover/click behaviors match pre-migration, then grep for zero remaining `style={{}}`.

---

## Task 1: Migrate TopBar

**Files:**

- Create: `src/components/TopBar.module.css`
- Modify: `src/components/TopBar.jsx`

- [ ] **Step 1: Create `TopBar.module.css`**

```css
/* src/components/TopBar.module.css */
.root {
  height: 52px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  padding: 0 18px;
  background: var(--bg);
}

.title {
  font-size: 16px;
  font-weight: 500;
  color: var(--text-primary);
}

.empty {
  color: var(--text-muted);
  font-size: 15px;
}
```

- [ ] **Step 2: Update `TopBar.jsx`**

Replace the entire file:

```jsx
import React from 'react'
import styles from './TopBar.module.css'

export default function TopBar({ conversation }) {
  return (
    <div className={styles.root}>
      {!conversation
        ? <span className={styles.empty}>No conversations</span>
        : <span className={styles.title}>{conversation.name}</span>
      }
    </div>
  )
}
```

- [ ] **Step 3: Verify no remaining inline styles**

```bash
grep 'style={{' src/components/TopBar.jsx
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/components/TopBar.module.css src/components/TopBar.jsx
git commit -m "refactor: migrate TopBar to CSS Modules"
```

---

## Task 2: Migrate InputBar + move `.chat-input` from `theme.css`

**Files:**

- Create: `src/components/InputBar.module.css`
- Modify: `src/components/InputBar.jsx`
- Modify: `src/theme.css`

- [ ] **Step 1: Create `InputBar.module.css`**

Includes the `.chat-input` placeholder rules from `theme.css`, now scoped as `.textarea`:

```css
/* src/components/InputBar.module.css */
.root {
  border-top: 1px solid var(--border);
  padding: 14px 18px;
  background: var(--bg);
}

.row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 26px;
  padding: 8px 8px 8px 18px;
}

/* New: focus glow on wrapper when textarea is focused */
.row:focus-within {
  border-color: var(--accent);
}

.textarea {
  flex: 1;
  resize: none;
  font-size: 16px;
  padding: 4px 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-family: system-ui;
  line-height: 1.5;
}

.textarea:disabled {
  opacity: 0.5;
}

/* Moved from theme.css .chat-input::placeholder */
.textarea::placeholder {
  color: var(--text-muted);
}

.textarea:disabled::placeholder {
  color: var(--text-muted);
  opacity: 0.6;
}

.sendBtn {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: none;
  background: var(--surface-hover);
  color: var(--text-muted);
  font-size: 18px;
  cursor: not-allowed;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s; /* preserved from original inline style */
}

.sendBtn.active {
  background: var(--accent);
  color: var(--bg);
  cursor: pointer;
}

/* New: hover brightening on active send button */
.sendBtn.active:hover {
  filter: brightness(1.15);
}
```

- [ ] **Step 2: Update `InputBar.jsx`**

Replace the entire file:

```jsx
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
```

- [ ] **Step 3: Remove `.chat-input` rules from `theme.css`**

Delete these lines from `src/theme.css` (currently lines 15–23):

```css
/* Placeholder color can't be set via inline style — needs CSS */
.chat-input::placeholder {
  color: var(--text-muted);
}

.chat-input:disabled::placeholder {
  color: var(--text-muted);
  opacity: 0.6;
}
```

The file should jump directly from the `:root {}` block to the `code` rule.

- [ ] **Step 4: Verify no remaining inline styles or old class**

```bash
grep 'style={{' src/components/InputBar.jsx
grep 'chat-input' src/components/InputBar.jsx
grep 'chat-input' src/theme.css
```

Expected: all three return no output.

- [ ] **Step 5: Commit**

```bash
git add src/components/InputBar.module.css src/components/InputBar.jsx src/theme.css
git commit -m "refactor: migrate InputBar to CSS Modules, move .chat-input into module"
```

---

## Task 3: Migrate Sidebar + remove `hoveredId` state

**Files:**

- Create: `src/components/Sidebar.module.css`
- Modify: `src/components/Sidebar.jsx`

The key behavioral change: `hoveredId` state + `onMouseEnter`/`onMouseLeave` handlers are removed entirely. Hover background and `.actions` visibility move to CSS. The `editingId` guard on `.actions` visibility is preserved via `.item.editing .actions { display: none }`.

- [ ] **Step 1: Create `Sidebar.module.css`**

```css
/* src/components/Sidebar.module.css */
.root {
  width: 220px;
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.header {
  padding: 12px 8px;
  border-bottom: 1px solid var(--border);
}

.newBtn {
  width: 100%;
  padding: 8px 0;
  cursor: pointer;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text-primary);
  font-size: 15px;
}

/* New: hover tint on New button */
.newBtn:hover {
  background: var(--surface-hover);
}

.list {
  flex: 1;
  overflow-y: auto;
}

.item {
  display: flex;
  align-items: center;
  padding: 11px 14px;
  cursor: pointer;
  background: transparent;
  border-bottom: 1px solid var(--border);
  border-left: 2px solid transparent;
}

/* New: hover background (replaces hoveredId JS state) */
.item:hover {
  background: var(--surface);
}

.item.selected {
  background: var(--user-bubble-bg);
  border-left-color: var(--accent);
}

/* New: hide actions when rename input is active */
.item.editing .actions {
  display: none;
}

/* Actions hidden by default; revealed on hover via .item:hover .actions */
.actions {
  display: none;
  gap: 2px;
  flex-shrink: 0;
}

/* New: show actions on hover (replaces hoveredId conditional render) */
.item:hover .actions {
  display: flex;
}

.nameSpan {
  flex: 1;
  font-size: 15px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-secondary);
}

.nameSpan.selected {
  color: var(--user-bubble-text);
}

.editInput {
  flex: 1;
  font-size: 15px;
  padding: 2px 4px;
  background: var(--surface);
  color: var(--text-primary);
  border: 1px solid var(--border);
  border-radius: 3px;
  outline: none;
}

.actionBtn {
  font-size: 11px;
  padding: 1px 5px;
  cursor: pointer;
  background: var(--surface-hover);
  color: var(--text-secondary);
  border: 1px solid var(--border);
  border-radius: 3px;
}

/* New: hover tint on action buttons */
.actionBtn:hover {
  background: var(--border);
}

.empty {
  padding: 12px;
  font-size: 13px;
  color: var(--text-muted);
}
```

- [ ] **Step 2: Update `Sidebar.jsx`**

Replace the entire file. Key removals: `hoveredId` state, `setHoveredId`, `onMouseEnter`, `onMouseLeave`, `actionBtnStyle` object. Key change: `.actions` div is always rendered (CSS hides/shows it).

```jsx
import React, { useState, useEffect, useRef } from 'react'
import styles from './Sidebar.module.css'

export default function Sidebar({ conversations, selectedId, onSelect, onNew, onRename, onDelete }) {
  const [editingId, setEditingId] = useState(null)
  const [editValue, setEditValue] = useState('')
  const editHandledRef = useRef(false)

  useEffect(() => {
    setEditingId(null)
    setEditValue('')
  }, [selectedId])

  function startEdit(conv) {
    editHandledRef.current = false
    setEditValue(conv.name)
    setEditingId(conv.id)
  }

  function confirmEdit() {
    if (editHandledRef.current) return
    editHandledRef.current = true
    const trimmed = editValue.trim()
    if (trimmed && editingId) onRename(editingId, trimmed)
    setEditingId(null)
    setEditValue('')
  }

  function cancelEdit() {
    editHandledRef.current = true
    setEditingId(null)
    setEditValue('')
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') confirmEdit()
    if (e.key === 'Escape') cancelEdit()
  }

  function handleDeleteConv(conv) {
    if (window.confirm(`Delete "${conv.name}"? This cannot be undone.`)) onDelete(conv.id)
  }

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <button onClick={onNew} className={styles.newBtn}>
          + New
        </button>
      </div>
      <div className={styles.list}>
        {conversations.map((conv) => (
          <div
            key={conv.id}
            onClick={() => { if (editingId !== conv.id) onSelect(conv.id) }}
            className={[
              styles.item,
              conv.id === selectedId && styles.selected,
              editingId === conv.id && styles.editing,
            ].filter(Boolean).join(' ')}
          >
            {editingId === conv.id ? (
              <input
                autoFocus
                value={editValue}
                onChange={e => setEditValue(e.target.value)}
                onBlur={confirmEdit}
                onKeyDown={handleKeyDown}
                onClick={e => e.stopPropagation()}
                className={styles.editInput}
              />
            ) : (
              <span className={[styles.nameSpan, conv.id === selectedId && styles.selected].filter(Boolean).join(' ')}>
                {conv.name}
              </span>
            )}
            <div className={styles.actions} onClick={e => e.stopPropagation()}>
              <button onClick={() => startEdit(conv)} className={styles.actionBtn} title="Rename">✎</button>
              <button onClick={() => handleDeleteConv(conv)} className={styles.actionBtn} title="Delete">✕</button>
            </div>
          </div>
        ))}
        {conversations.length === 0 && (
          <div className={styles.empty}>
            No conversations yet
          </div>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Verify no remaining inline styles**

```bash
grep 'style={{' src/components/Sidebar.jsx
grep 'hoveredId' src/components/Sidebar.jsx
```

Expected: both return no output.

- [ ] **Step 4: Commit**

```bash
git add src/components/Sidebar.module.css src/components/Sidebar.jsx
git commit -m "refactor: migrate Sidebar to CSS Modules, replace hoveredId with CSS :hover"
```

---

## Task 4: Migrate ChatArea

**Files:**

- Create: `src/components/ChatArea.module.css`
- Modify: `src/components/ChatArea.jsx`

Removes two module-level style consts (`assistantBubbleStyle`, `statusTextStyle`). The `styles[msg.role]` pattern covers user/assistant variants without ternaries — both `.user` and `.assistant` must be defined in the CSS (`.assistant` as an empty rule to ensure the class token exists).

Note: `.summaryBlock` and `.runRow` are two extra classes not in the spec's table but required to cover styled wrapper divs in the modal body.

- [ ] **Step 1: Create `ChatArea.module.css`**

```css
/* src/components/ChatArea.module.css */
.root {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: var(--bg);
}

.empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-size: 15px;
  background: var(--bg);
}

/* Base bubble — defaults to assistant appearance */
.bubble {
  max-width: 75%;
  padding: 10px 16px;
  font-size: 16px;
  line-height: 1.6;
  align-self: flex-start;
  border-radius: 18px 18px 18px 4px;
  background: var(--surface);
  color: var(--text-primary);
}

/* Must be defined so styles['assistant'] returns a valid class token */
.assistant {
  /* inherits all appearance from .bubble */
}

.bubble.user {
  align-self: flex-end;
  background: var(--user-bubble-bg);
  color: var(--user-bubble-text);
  border-radius: 18px 18px 4px 18px;
}

/* New: pointer cursor + hover opacity to signal clickability */
.bubble.inspectable {
  cursor: pointer;
}

.bubble.inspectable:hover {
  opacity: 0.85;
}

.bubble.streaming {
  opacity: 0.9;
}

.duration {
  text-align: right;
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
}

.status {
  align-self: flex-start;
  color: var(--text-muted);
  font-size: 14px;
}

/* ── Inspector modal ────────────────────────────────────────────── */

.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 20px;
  max-width: 560px;
  width: 90%;
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.modalHeader {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.modalTitle {
  font-size: 14px;
  color: var(--text-primary);
}

.modalTokens {
  font-size: 12px;
  color: var(--text-secondary);
}

.modalBody {
  flex: 1;
  overflow-y: auto;
  font-size: 13px;
  line-height: 1.5;
  background: var(--bg);
  color: var(--text-primary);
  padding: 12px;
  border-radius: 4px;
}

.modalClose {
  align-self: flex-end;
  font-size: 13px;
  padding: 4px 12px;
  background: var(--surface-hover);
  color: var(--text-secondary);
  border: 1px solid var(--border);
  border-radius: 4px;
  cursor: pointer;
}

/* New: hover tint on close button */
.modalClose:hover {
  background: var(--border);
}

.noContext {
  color: var(--text-muted);
}

/* ── Modal body content ─────────────────────────────────────────── */

/* Wrapper for the entire summary section */
.summaryBlock {
  margin-bottom: 12px;
}

/* "PREVIOUS SESSION SUMMARY" and "RUN N" labels */
.runLabel {
  font-weight: 600;
  font-size: 11px;
  color: var(--text-secondary);
  margin-bottom: 6px;
}

.runDivider {
  border: none;
  border-top: 1px solid var(--border);
  margin: 10px 0;
}

/* Wrapper div for a User:/Assistant: line (adds bottom spacing on user row) */
.runRow {
  margin-bottom: 6px;
}

/* "User:" / "Assistant:" label span */
.runRole {
  font-weight: 500;
}

/* Pre-wrapped content span inside a run row */
.runContent {
  white-space: pre-wrap;
  word-break: break-word;
}

/* Pre-wrapped summary body text */
.summaryContent {
  white-space: pre-wrap;
  word-break: break-word;
}
```

- [ ] **Step 2: Update `ChatArea.jsx`**

Replace the entire file:

```jsx
import React, { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { buildContextString, extractSummary, groupIntoRuns } from '../utils.js'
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

function getDisplayContext(msg, index, messages) {
  if (msg.sentContext !== undefined) return msg.sentContext
  return buildContextString('', messages.slice(0, index))
}

export default function ChatArea({ conversation, streamingText, streaming, searchStatus }) {
  const bottomRef = useRef(null)
  const [inspecting, setInspecting] = useState(null)

  const messages = conversation?.messages ?? []

  const inspectingContext = useMemo(
    () => inspecting ? getDisplayContext(inspecting.msg, inspecting.index, messages) : null,
    [inspecting, messages]
  )
  const inspectingSummary = useMemo(
    () => inspecting ? extractSummary(inspecting.msg) : '',
    [inspecting]
  )
  const inspectingRuns = useMemo(
    () => inspecting ? groupIntoRuns(messages, inspecting.index) : [],
    [inspecting, messages]
  )

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversation?.messages, streamingText])

  if (!conversation) {
    return <div className={styles.empty}>No conversations yet. Click + to start one.</div>
  }

  return (
    <div className={styles.root}>
      {conversation.messages.map((msg, i) => {
        const inspectable = msg.role === 'assistant' && i > 0
        return (
          <div
            key={msg.timestamp || i}
            onClick={inspectable ? () => setInspecting({ msg: messages[i - 1], index: i - 1 }) : undefined}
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
              <span className={styles.modalTokens}>~{estimateTokens(inspectingContext)} tokens</span>
            </div>
            <div className={styles.modalBody}>
              {!inspectingSummary && inspectingRuns.length === 0 ? (
                <span className={styles.noContext}>(no prior context)</span>
              ) : (
                <>
                  {inspectingSummary && (
                    <div className={styles.summaryBlock}>
                      <div className={styles.runLabel}>PREVIOUS SESSION SUMMARY</div>
                      <div className={styles.summaryContent}>{inspectingSummary}</div>
                    </div>
                  )}
                  {inspectingRuns.map((run, i) => (
                    <div key={run.user.timestamp || i} className={styles.run}>
                      {(i > 0 || inspectingSummary) && (
                        <hr className={styles.runDivider} />
                      )}
                      <div className={styles.runLabel}>RUN {i + 1}</div>
                      <div className={styles.runRow}>
                        <span className={styles.runRole}>User: </span>
                        <span className={styles.runContent}>{run.user.content}</span>
                      </div>
                      {run.assistant && (
                        <div>
                          <span className={styles.runRole}>Assistant: </span>
                          <MarkdownContent>{run.assistant.content}</MarkdownContent>
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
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
```

- [ ] **Step 3: Verify no remaining inline styles**

```bash
grep 'style={{' src/components/ChatArea.jsx
grep 'assistantBubbleStyle\|statusTextStyle' src/components/ChatArea.jsx
```

Expected: both return no output.

- [ ] **Step 4: Commit**

```bash
git add src/components/ChatArea.module.css src/components/ChatArea.jsx
git commit -m "refactor: migrate ChatArea to CSS Modules"
```

---

## Task 5: Migrate App

**Files:**

- Create: `src/App.module.css`
- Modify: `src/App.jsx`

No dynamic states. Layout shell + rate limit banner + error screen.

- [ ] **Step 1: Create `App.module.css`**

```css
/* src/App.module.css */
.root {
  display: flex;
  flex-direction: column;
  height: 100vh;
  font-family: system-ui;
  background: var(--bg);
  color: var(--text-primary);
}

.banner {
  background: var(--surface);
  padding: 8px 16px;
  font-size: 13px;
  border-bottom: 1px solid var(--border);
  color: var(--text-secondary);
}

.layout {
  display: flex;
  flex: 1;
  overflow: hidden;
}

.main {
  display: flex;
  flex-direction: column;
  flex: 1;
}

.errorScreen {
  padding: 40px;
  font-family: system-ui;
  background: var(--bg);
  color: var(--text-primary);
}
```

- [ ] **Step 2: Update `App.jsx`**

Add the import and replace all `style={{}}` with `className`. Only the JSX return needs changing — all state, handlers, and effects remain identical:

```jsx
import React, { useState, useEffect, useCallback, useRef } from 'react'
import Sidebar from './components/Sidebar.jsx'
import TopBar from './components/TopBar.jsx'
import ChatArea from './components/ChatArea.jsx'
import InputBar from './components/InputBar.jsx'
import { buildContextString } from './utils.js'
import styles from './App.module.css'

export default function App() {
  const [conversations, setConversations] = useState([])
  const [selected, setSelected] = useState(null)
  const [streaming, setStreaming] = useState(false)
  const lastSummarized = useRef({})
  const [streamingText, setStreamingText] = useState('')
  const [searchStatus, setSearchStatus] = useState(null)
  const [claudeFound, setClaudeFound] = useState(true)
  const [rateLimitBanner, setRateLimitBanner] = useState(null)

  useEffect(() => {
    if (!window.api) {
      console.error('window.api is not defined — must run inside Electron')
      return
    }
    window.api.checkClaude().then(({ found }) => setClaudeFound(found))
    loadList()
  }, [])

  async function loadList() {
    const list = await window.api.listConversations()
    setConversations(list)
    return list
  }

  async function selectConversation(id) {
    if (streaming) return
    if (selected && selected.messages.length > 0) {
      const prevCount = lastSummarized.current[selected.id] ?? 0
      if (selected.messages.length > prevCount) {
        window.api.generateSummary(selected.id, selected.messages)
        lastSummarized.current[selected.id] = selected.messages.length
      }
    }
    const conv = await window.api.loadConversation(id)
    setSelected(conv)
    setStreamingText('')
    setSearchStatus(null)
  }

  async function handleNew() {
    const conv = await window.api.createConversation()
    setSelected(conv)
    setStreamingText('')
    setSearchStatus(null)
  }

  async function handleRename(id, name) {
    const updated = await window.api.renameConversation(id, name)
    setSelected(updated)
    await loadList()
  }

  async function handleDelete(id) {
    await window.api.deleteConversation(id)
    const list = await loadList()
    if (list.length > 0) {
      const conv = await window.api.loadConversation(list[0].id)
      setSelected(conv)
    } else {
      setSelected(null)
    }
    setStreamingText('')
    setSearchStatus(null)
  }

  const handleSend = useCallback(async (message) => {
    if (!selected || streaming) return
    setStreaming(true)
    setStreamingText('')

    const sentContext = buildContextString(selected.summary || '', selected.messages)
    setSelected(prev => ({
      ...prev,
      messages: [...prev.messages, { role: 'user', content: message, timestamp: new Date().toISOString(), sentContext }],
    }))

    const cleanup1 = window.api.onStreamChunk((chunk) => {
      setSearchStatus(prev => prev ? null : prev)
      setStreamingText((prev) => prev + chunk)
    })
    let cleanup5 = () => {}
    const cleanup2 = window.api.onStreamEnd(async () => {
      cleanup1(); cleanup2(); cleanup3(); cleanup4(); cleanup5()
      setStreaming(false)
      setStreamingText('')
      setSearchStatus(null)
      const conv = await window.api.loadConversation(selected.id)
      setSelected(conv)
      await loadList()
    })
    const cleanup3 = window.api.onStreamError((err) => {
      cleanup1(); cleanup2(); cleanup3(); cleanup4(); cleanup5()
      setStreaming(false)
      setStreamingText(`Error: ${err}`)
      setSearchStatus(null)
    })
    const cleanup4 = window.api.onRateLimit((info) => {
      const resetTime = new Date(info.resetsAt * 1000).toLocaleTimeString()
      setRateLimitBanner(`Rate limit reached. Resets at ${resetTime}.`)
      setTimeout(() => setRateLimitBanner(null), 10000)
    })
    cleanup5 = window.api.onToolStart((tool) => {
      if (tool === 'WebSearch') setSearchStatus('searching')
      if (tool === 'WebFetch')  setSearchStatus('fetching')
    })

    await window.api.sendMessage(selected.id, message, selected.summary || '', selected.messages)
  }, [selected, streaming])

  if (!claudeFound) {
    return (
      <div className={styles.errorScreen}>
        <h2>Claude CLI not found</h2>
        <p>Please install Claude Code CLI and ensure it is in your PATH, then restart the app.</p>
      </div>
    )
  }

  return (
    <div className={styles.root}>
      {rateLimitBanner && (
        <div className={styles.banner}>
          {rateLimitBanner}
        </div>
      )}
      <div className={styles.layout}>
        <Sidebar
          conversations={conversations}
          selectedId={selected?.id}
          onSelect={selectConversation}
          onNew={handleNew}
          onRename={handleRename}
          onDelete={handleDelete}
        />
        <div className={styles.main}>
          <TopBar conversation={selected} />
          <ChatArea
            conversation={selected}
            streamingText={streamingText}
            streaming={streaming}
            searchStatus={searchStatus}
          />
          <InputBar
            disabled={!selected || streaming}
            onSend={handleSend}
          />
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Verify no remaining inline styles**

```bash
grep 'style={{' src/App.jsx
```

Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/App.module.css src/App.jsx
git commit -m "refactor: migrate App to CSS Modules"
```

---

## Task 6: Final verification

- [ ] **Step 1: Confirm zero inline styles across all 5 files**

```bash
grep -n 'style={{' src/App.jsx src/components/TopBar.jsx src/components/InputBar.jsx src/components/Sidebar.jsx src/components/ChatArea.jsx
```

Expected: no output.

- [ ] **Step 2: Confirm `.chat-input` is gone from theme.css**

```bash
grep 'chat-input' src/theme.css src/components/InputBar.jsx
```

Expected: no output.

- [ ] **Step 3: Confirm `hoveredId` is gone from Sidebar**

```bash
grep 'hoveredId' src/components/Sidebar.jsx
```

Expected: no output.

- [ ] **Step 4: Launch the app and verify visually**

Start both processes:

```bash
# Terminal 1
npm run dev:renderer

# Terminal 2
npm run dev:electron
```

Check each behavior:

- TopBar shows conversation name / "No conversations" correctly
- InputBar send button is grey when empty/disabled, accent when active; focus glows the row border
- Sidebar: hover shows item background and rename/delete buttons; selected item has blue background + left accent; rename mode hides the action buttons
- ChatArea: user bubbles right-aligned, assistant bubbles left-aligned; clicking an assistant bubble opens the inspector modal; inspector close button hover works; streaming shows reduced opacity
- Rate limit banner appears at top when triggered (can verify by inspecting the banner CSS)

- [ ] **Step 5: Final commit (if any fixup needed)**

```bash
git add -p   # stage any fixups
git commit -m "fix: css modules migration cleanup"
```
