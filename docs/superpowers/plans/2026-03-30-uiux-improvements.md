# UI/UX Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve chat UI with threshold visibility in stats bar, repositioned bubble actions, auto-collapse for old messages, and a redesigned reply-to attachment.

**Architecture:** Four independent UI changes plus one IPC data extension. Stats bar gets a new metrics group. ChatArea bubbles get restructured markup with external action bars and collapse state. InputBar reply chip becomes a quoted block. Main process passes threshold config values to renderer.

**Tech Stack:** React, CSS Modules, Electron IPC

---

## File Structure

| File | Changes |
|------|---------|
| `electron/ipc.js` | New IPC handler `config:thresholds` returning threshold constants |
| `electron/preload.js` | Expose `getThresholds()` on `window.api` |
| `src/App.jsx` | Fetch thresholds on mount, pass to TopBar; pass `onSetReplyTo` with expanded data for quoted block |
| `src/components/TopBar.jsx` | Add 3rd stats group (unsummarized fractions) |
| `src/components/ChatArea.jsx` | Restructure bubbles into `bubbleGroup` wrapper, add `actionBar` below each bubble, implement collapse state + run detection |
| `src/components/ChatArea.module.css` | Remove overlay button styles, add `bubbleGroup`, `actionBar`, `collapsed`, transition styles |
| `src/components/InputBar.jsx` | Replace reply chip with expandable quoted block |
| `src/components/InputBar.module.css` | Remove `replyChip` styles, add `replyQuote*` styles |

---

### Task 1: Pass Threshold Config to Renderer

**Files:**
- Modify: `electron/ipc.js:1-5` (add handler)
- Modify: `electron/preload.js:3-60` (expose new API)
- Modify: `src/App.jsx:10-29` (fetch thresholds)

- [ ] **Step 1: Add IPC handler for thresholds**

In `electron/ipc.js`, add after line 5 (after `const config = require('./config')`), before `storage.ensureDataDir()` at line 14:

```javascript
// At the end of the file (after line 187), add:
ipcMain.handle('config:thresholds', () => ({
  summaryTokenThreshold: config.SUMMARY_TOKEN_THRESHOLD,
  summaryMsgThreshold: config.SUMMARY_MSG_THRESHOLD,
}))
```

- [ ] **Step 2: Expose in preload**

In `electron/preload.js`, add after line 59 (`checkClaude`), before the closing `})`:

```javascript
  // Config
  getThresholds: () => ipcRenderer.invoke('config:thresholds'),
```

- [ ] **Step 3: Fetch thresholds in App.jsx**

In `src/App.jsx`, add state after the existing state declarations (around line 20):

```javascript
const [thresholds, setThresholds] = useState(null)
```

In the existing `useEffect` that calls `loadList()` on mount, add a call to fetch thresholds:

```javascript
window.api.getThresholds().then(setThresholds)
```

Pass `thresholds` to TopBar. In the TopBar JSX (around line 290), add the prop:

```jsx
<TopBar
  conversation={selectedConvo}
  agents={agents}
  onRename={handleRename}
  onDelete={handleDelete}
  onAddAgent={handleAddAgentToConversation}
  thresholds={thresholds}
/>
```

- [ ] **Step 4: Test manually**

Run: `npm run dev:renderer` and `npm run dev:electron`
Verify: No errors in console. App loads normally.

- [ ] **Step 5: Commit**

```bash
git add electron/ipc.js electron/preload.js src/App.jsx
git commit -m "feat: expose summary threshold config to renderer via IPC"
```

---

### Task 2: Stats Bar — Unsummarized Threshold Fractions

**Files:**
- Modify: `src/components/TopBar.jsx:16,158-206`

- [ ] **Step 1: Accept thresholds prop**

In `src/components/TopBar.jsx`, change the component signature at line 16 from:

```javascript
export default function TopBar({ conversation, agents, onRename, onDelete, onAddAgent }) {
```

to:

```javascript
export default function TopBar({ conversation, agents, onRename, onDelete, onAddAgent, thresholds }) {
```

- [ ] **Step 2: Compute unsummarized metrics**

Inside the stats bar IIFE (line 158), after line 166 (`const isStale = ...`), add:

```javascript
        const unsummarizedCount = msgs.length - coveredCount
        const unsummarizedTokens = estimateTokens(msgs.slice(coveredCount))
```

- [ ] **Step 3: Add the 3rd stats group**

After line 203 (closing of the `foldCount > 0` fragment, before the closing `</div>` of statsBar), add the new group:

```jsx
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
```

- [ ] **Step 4: Test manually**

Run the app. Send a few messages in a conversation. Verify the stats bar shows a third group like `│ unsummarized ~1.2kt/4kt · 5/12 msgs`. Verify the values update after sending messages.

- [ ] **Step 5: Commit**

```bash
git add src/components/TopBar.jsx
git commit -m "feat: show unsummarized token/msg fractions against thresholds in stats bar"
```

---

### Task 3: Restructure Bubble Markup and Action Bar

**Files:**
- Modify: `src/components/ChatArea.jsx:48-110`
- Modify: `src/components/ChatArea.module.css:22-97,151-177`

This is the largest task — it restructures how bubbles render and adds the action bar below each bubble.

- [ ] **Step 1: Add collapse state and run detection**

In `src/components/ChatArea.jsx`, after line 19 (`const [copiedId, setCopiedId] = useState(null)`), add:

```javascript
  const [collapsedMap, setCollapsedMap] = useState({})

  function toggleCollapse(msgId) {
    setCollapsedMap(prev => ({ ...prev, [msgId]: !prev[msgId] }))
  }

  // Determine the "latest run" — last user message + all subsequent assistant messages
  function getLatestRunStart(msgs) {
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') return i
    }
    return 0
  }

  const latestRunStart = getLatestRunStart(messages)

  function isCollapsed(msgId, msgIndex) {
    if (msgId in collapsedMap) return collapsedMap[msgId]
    // Default: collapsed if before latest run, expanded if in latest run
    return msgIndex < latestRunStart
  }
```

- [ ] **Step 2: Reset collapse state on new send**

In `src/App.jsx`, find the send handler (around line 158). The handler currently clears reply-to at line 251. After that line, add the reset. But since `collapsedMap` lives in ChatArea, we need a different approach: use a `runKey` that changes on each send.

Instead of the approach above, modify the collapse state in ChatArea to use a `runKey` prop. In `src/App.jsx`, add state:

```javascript
const [runKey, setRunKey] = useState(0)
```

In the send handler, after `setReplyToMessage(null)` (line 251), add:

```javascript
setRunKey(k => k + 1)
```

Pass `runKey` to ChatArea:

```jsx
<ChatArea
  ...existing props...
  runKey={runKey}
/>
```

In ChatArea, accept the prop and reset collapsedMap when it changes:

```javascript
export default function ChatArea({ conversation, streamingTexts, streaming, searchStatuses, pendingAgentIds, finishedAgentIds, streamErrors, intermediateTexts, agents, replyToMessage, onSetReplyTo, runKey }) {
```

```javascript
  useEffect(() => {
    setCollapsedMap({})
  }, [runKey])
```

- [ ] **Step 3: Restructure the bubble JSX**

Replace the message rendering block (lines 50-109 of ChatArea.jsx) with:

```jsx
      {messages.map((msg, i) => {
        const agentInfo = msg.role === 'assistant' ? getAgentInfo(msg) : null
        const msgId = msg.timestamp || i
        const canReply = msg.role === 'assistant' && !(pendingAgentIds || []).includes(msg.agentId)
        const collapsed = msg.role === 'assistant' && isCollapsed(msgId, i)

        return (
          <div key={msgId} className={msg.role === 'user' ? styles.userRow : undefined}>
            {agentInfo && (
              <div className={[styles.agentHeader, agentInfo.isOffline && styles.offlineAgent].filter(Boolean).join(' ')}>
                <div className={styles.agentBubbleAvatar}>
                  {(AVATARS.find(a => a.key === agentInfo.avatar) || AVATARS[0]).icon}
                </div>
                <span className={styles.agentBubbleName}>{agentInfo.name}</span>
                {agentInfo.isOffline && <span className={styles.offlineBadge}>offline</span>}
              </div>
            )}

            <div className={styles.bubbleGroup}>
              <div
                className={[
                  styles.bubble,
                  styles[msg.role],
                  collapsed && styles.collapsed,
                ].filter(Boolean).join(' ')}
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
                  {copiedId === msgId ? (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  ) : (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                  )}
                  <span>Copy</span>
                </button>
                {canReply && (
                  <button
                    className={styles.actionBtn}
                    onClick={() => onSetReplyTo(msg)}
                    title="Reply"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 17 4 12 9 7" />
                      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
                    </svg>
                    <span>Reply</span>
                  </button>
                )}
                {msg.role === 'assistant' && (
                  <button
                    className={[styles.actionBtn, styles.collapseBtn].filter(Boolean).join(' ')}
                    onClick={() => toggleCollapse(msgId)}
                    title={collapsed ? 'Show more' : 'Show less'}
                  >
                    {collapsed ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>
                    ) : (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="18 15 12 9 6 15"/></svg>
                    )}
                    <span>{collapsed ? 'Show more' : 'Show less'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )
      })}
```

- [ ] **Step 4: Update CSS — remove old overlay styles, add new styles**

In `src/components/ChatArea.module.css`:

**Remove** the entire `.copyBtn` block (lines 72-96) and `.replyBtn` block (lines 153-177), including the hover rules.

**Remove** `position: relative;` from `.bubble` (line 32) — no longer needed for absolute positioning.

**Add** the following new styles at the end of the file:

```css
/* ── Bubble group wrapper ────────────────────────────────── */

.bubbleGroup {
  max-width: 75%;
  display: flex;
  flex-direction: column;
}

.userRow .bubbleGroup {
  align-items: flex-end;
}

/* Override bubble max-width since bubbleGroup constrains it */
.bubbleGroup .bubble {
  max-width: 100%;
}

/* ── Collapsed bubble ────────────────────────────────────── */

.collapsed {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Hide markdown-body block-level margins when collapsed to keep clamp tight */
.collapsed .markdown-body > :first-child {
  margin-top: 0;
}

/* ── Action bar below bubble ─────────────────────────────── */

.actionBar {
  display: flex;
  gap: 12px;
  margin-top: 4px;
  padding: 2px 4px;
  justify-content: flex-end;
}

.actionBtn {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  color: var(--text-muted);
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  transition: color 150ms ease;
}

.actionBtn:hover {
  color: var(--text-secondary);
}

.collapseBtn {
  color: var(--accent);
}

.collapseBtn:hover {
  color: var(--accent);
  filter: brightness(1.2);
}
```

- [ ] **Step 5: Test manually**

Run the app. Verify:
1. Buttons appear below each bubble, right-aligned to the bubble's right edge
2. "Show more" / "Show less" toggles collapse
3. Old runs are auto-collapsed, latest run is expanded
4. Copy still works
5. Reply still works
6. Streaming bubbles are unaffected

- [ ] **Step 6: Commit**

```bash
git add src/components/ChatArea.jsx src/components/ChatArea.module.css src/App.jsx
git commit -m "feat: move action buttons below bubbles, add collapse/expand with auto-collapse for old runs"
```

---

### Task 4: Reply-To Quoted Block

**Files:**
- Modify: `src/components/InputBar.jsx:141-150`
- Modify: `src/components/InputBar.module.css:147-182`
- Modify: `src/App.jsx` (expand reply-to data)

- [ ] **Step 1: Expand reply-to data in App.jsx**

In `src/App.jsx`, find `handleSetReplyTo` (around line 65). Currently it stores a 60-char preview. Change to store more data for the quoted block:

Replace the current `handleSetReplyTo` function:

```javascript
  function handleSetReplyTo(msg) {
    setReplyToMessage({
      id: msg.timestamp || msg.id,
      agentName: msg.agentName || 'Agent',
      agentAvatar: msg.agentAvatar || 'bot',
      content: msg.content || '',
      contentPreview: (msg.content || '').slice(0, 60) + ((msg.content || '').length > 60 ? '…' : ''),
    })
  }
```

This adds `agentAvatar` and `content` (full content) alongside the existing `contentPreview`.

- [ ] **Step 2: Replace reply chip with quoted block in InputBar.jsx**

In `src/components/InputBar.jsx`, add the AVATARS import at the top:

```javascript
import AVATARS from '../avatars.jsx'
```

Replace the reply chip block (lines 141-150) with:

```jsx
      {replyToMessage && (
        <div
          className={[styles.replyQuote, replyExpanded && styles.replyQuoteExpanded].filter(Boolean).join(' ')}
        >
          <div className={styles.replyQuoteHeader}>
            <div className={styles.replyQuoteAgent}>
              <div className={styles.replyQuoteAvatar}>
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
```

Add state for the expanded toggle. After the existing state declarations in InputBar (around line 9):

```javascript
  const [replyExpanded, setReplyExpanded] = useState(false)
```

Reset expanded state when the reply message changes. Add a `useEffect`:

```javascript
  useEffect(() => {
    setReplyExpanded(false)
  }, [replyToMessage?.id])
```

- [ ] **Step 3: Update InputBar CSS**

In `src/components/InputBar.module.css`, remove the `.replyChip`, `.replyChip span`, and `.replyClearBtn` blocks (lines 147-182).

Add the new styles:

```css
/* ── Reply-to quoted block ───────────────────────────────── */

.replyQuote {
  border-left: 3px solid var(--accent);
  padding: 8px 12px;
  margin: 0 4px 6px;
  border-radius: 0 8px 8px 0;
  background: color-mix(in srgb, var(--surface) 50%, transparent);
  cursor: default;
}

.replyQuoteHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 3px;
}

.replyQuoteAgent {
  display: flex;
  align-items: center;
  gap: 6px;
}

.replyQuoteAvatar {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--bg);
}

.replyQuoteAvatar svg {
  width: 9px;
  height: 9px;
}

.replyQuoteName {
  font-size: 12px;
  font-weight: 600;
  color: var(--accent);
}

.replyQuoteClose {
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 16px;
  cursor: pointer;
  padding: 0 4px;
  line-height: 1;
}

.replyQuoteClose:hover {
  color: var(--text-primary);
}

.replyQuoteBody {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.4;
  cursor: pointer;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.replyQuoteExpanded .replyQuoteBody {
  -webkit-line-clamp: unset;
  display: block;
  max-height: 200px;
  overflow-y: auto;
}

.replyQuoteHint {
  font-size: 10px;
  color: var(--text-muted);
  margin-top: 4px;
}
```

- [ ] **Step 4: Test manually**

Run the app. Verify:
1. Clicking reply on a bubble shows the quoted block above the input
2. Quote shows agent avatar, name in accent color, and 2-line preview
3. Clicking the body expands to full content; clicking again collapses
4. "Click to expand" hint shows when collapsed, hidden when expanded
5. Close button (×) clears the reply
6. Sending a message clears the reply

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx src/components/InputBar.jsx src/components/InputBar.module.css
git commit -m "feat: replace reply-to chip with expandable quoted block"
```

---

### Task 5: Reduced Motion Support

**Files:**
- Modify: `src/components/ChatArea.module.css`

- [ ] **Step 1: Add reduced-motion media query**

At the end of `src/components/ChatArea.module.css`, add:

```css
/* ── Reduced motion ──────────────────────────────────────── */

@media (prefers-reduced-motion: reduce) {
  .actionBtn {
    transition: none;
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/ChatArea.module.css
git commit -m "fix: respect prefers-reduced-motion for action button transitions"
```

---

### Task 6: Final Verification

- [ ] **Step 1: Full manual test**

Run: `npm run dev:renderer` and `npm run dev:electron`

Test checklist:
1. Stats bar shows `│ unsummarized ~Xt/4kt · N/12 msgs` third group
2. All bubbles have Copy, Reply (assistant only), Show more/less buttons below, right-aligned to bubble edge
3. Old runs (everything before last user message) are auto-collapsed to 3 lines
4. Latest run is fully expanded
5. Manually expanding an old bubble keeps it expanded
6. Sending a new message resets collapse state (old messages collapse)
7. Reply-to shows as a quoted block with accent left border
8. Quote body click toggles expand/collapse
9. Quote close button clears reply
10. Streaming bubbles show normally (no action bar during streaming)
11. Copy button still works, shows checkmark for 1.5s
12. No console errors

- [ ] **Step 2: Test with debug logging**

Run: `npm run dev:electron-debug`
Verify system prompts and stdin are unaffected by UI changes.
