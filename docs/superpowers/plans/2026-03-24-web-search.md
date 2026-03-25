# Web Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable Claude to autonomously search the web and show "Searching the web…" / "Fetching page…" indicators in the UI while it does so.

**Architecture:** Replace `--tools ""` with `--tools "WebSearch,WebFetch" --permission-mode bypassPermissions` in the Claude CLI subprocess. Update the stream parser in `electron/claude.js` to iterate all content blocks and fire an `onToolStart` callback on `tool_use` events. Thread that callback through IPC to the React state in `App.jsx`, which drives an updated status indicator in `ChatArea.jsx`.

**Tech Stack:** Electron (Node.js main process), React (renderer), Claude CLI subprocess, IPC via contextBridge.

---

## File Map

| File | Change |
| --- | --- |
| `electron/claude.js` | New CLI flags; updated stream parser; new `onToolStart` callback param |
| `electron/ipc.js` | Pass `onToolStart` lambda as 6th arg to `sendMessage` |
| `electron/preload.js` | Expose `onToolStart` on `window.api` with cleanup pattern |
| `src/App.jsx` | Add `searchStatus` state; register `cleanup5`; update `handleSend`, `selectConversation`, `handleNew` |
| `src/components/ChatArea.jsx` | Update "Thinking…" block to show per-tool status text |

No new files. No changes to storage, Sidebar, TopBar, InputBar, or summary subprocess.

---

## Task 1: Update CLI flags and stream parser in `electron/claude.js`

**Files:**

- Modify: `electron/claude.js`

This is the core change. Two things happen here:

1. The args array gets new flags enabling WebSearch and WebFetch with auto-approval.
2. The stream parser stops assuming `content[0]` is always text and instead iterates all blocks.

Read `electron/claude.js` in full before editing — it is 161 lines.

- [ ] **Step 1: Replace the `--tools` flag**

In `electron/claude.js`, find the `args` array inside `sendMessage` (lines 43–48):

```js
const args = [
  '-p', '--output-format', 'stream-json',
  '--tools', '',
  '--disable-slash-commands',
  '--setting-sources', 'project,local',
]
```

Replace with:

```js
const args = [
  '-p', '--output-format', 'stream-json',
  '--tools', 'WebSearch,WebFetch',
  '--permission-mode', 'bypassPermissions',
  '--disable-slash-commands',
  '--setting-sources', 'project,local',
]
```

- [ ] **Step 2: Add `onToolStart` to the `sendMessage` signature**

Change the function signature from:

```js
function sendMessage(userMessage, summary, history, onChunk, onRateLimit) {
```

To:

```js
function sendMessage(userMessage, summary, history, onChunk, onRateLimit, onToolStart) {
```

- [ ] **Step 3: Update the stream parser to iterate all content blocks**

Find the current parser block inside `proc.stdout.on('data', ...)` (around lines 71–74):

```js
if (event.type === 'assistant') {
  const text = event.message?.content?.[0]?.text
  if (text) onChunk(text)
}
```

Replace with:

```js
if (event.type === 'assistant') {
  for (const block of event.message?.content ?? []) {
    if (block.type === 'text' && block.text) {
      onChunk(block.text)
    } else if (block.type === 'tool_use' && onToolStart) {
      if (block.name === 'WebSearch') onToolStart('WebSearch')
      if (block.name === 'WebFetch')  onToolStart('WebFetch')
    }
  }
}
```

- [ ] **Step 4: Verify the file looks correct**

Run:

```bash
node -e "require('./electron/claude.js'); console.log('OK')"
```

Expected: `OK` with no errors.

- [ ] **Step 5: Commit**

```bash
git add electron/claude.js
git commit -m "feat: enable WebSearch/WebFetch tools and update stream parser"
```

---

## Task 2: Wire `onToolStart` in `electron/ipc.js`

**Files:**

- Modify: `electron/ipc.js`

The IPC handler calls `sendMessage` with 5 args today. Add the 6th.

- [ ] **Step 1: Update the `sendMessage` call site**

Find the `sendMessage` call in `ipc.js` (lines 37–43):

```js
const result = await sendMessage(
  userMessage,
  summary,
  history,
  (chunk) => win.webContents.send('stream:chunk', chunk),
  (info) => win.webContents.send('stream:rate-limit', info)
)
```

Replace with:

```js
const result = await sendMessage(
  userMessage,
  summary,
  history,
  (chunk) => win.webContents.send('stream:chunk', chunk),
  (info)  => win.webContents.send('stream:rate-limit', info),
  (tool)  => win.webContents.send('stream:tool-start', tool)
)
```

- [ ] **Step 2: Verify the file loads cleanly**

```bash
node -e "require('./electron/ipc.js')" 2>&1 | head -5
```

Expected: Either no output or an Electron-context error (acceptable — `ipcMain` only runs inside Electron). No syntax errors.

- [ ] **Step 3: Commit**

```bash
git add electron/ipc.js
git commit -m "feat: emit stream:tool-start IPC event from sendMessage"
```

---

## Task 3: Expose `onToolStart` in `electron/preload.js`

**Files:**

- Modify: `electron/preload.js`

Follow the exact same pattern as `onStreamChunk`, `onStreamEnd`, `onStreamError`, and `onRateLimit` — register the listener and return a cleanup function.

- [ ] **Step 1: Add `onToolStart` to the `window.api` object**

Find the `onRateLimit` entry in `preload.js` (lines 30–33):

```js
onRateLimit: (callback) => {
  ipcRenderer.on('stream:rate-limit', (_event, info) => callback(info))
  return () => ipcRenderer.removeAllListeners('stream:rate-limit')
},
```

Add immediately after it (before the `checkClaude` line):

```js
onToolStart: (callback) => {
  ipcRenderer.on('stream:tool-start', (_event, tool) => callback(tool))
  return () => ipcRenderer.removeAllListeners('stream:tool-start')
},
```

- [ ] **Step 2: Verify syntax**

```bash
node -e "require('./electron/preload.js')" 2>&1 | head -5
```

Expected: A context error about `contextBridge` not being available outside Electron — that's fine. No syntax errors.

- [ ] **Step 3: Commit**

```bash
git add electron/preload.js
git commit -m "feat: expose onToolStart on window.api"
```

---

## Task 4: Add `searchStatus` state to `src/App.jsx`

**Files:**

- Modify: `src/App.jsx`

Four changes in this file:

1. Add `searchStatus` state.
2. Register `cleanup5` in `handleSend`.
3. Clear `searchStatus` in all termination paths.
4. Pass `searchStatus` to `ChatArea`.

Read `src/App.jsx` in full before editing — it is 143 lines.

- [ ] **Step 1: Add the `searchStatus` state**

Find the existing state declarations (lines 9–14):

```js
const [streaming, setStreaming] = useState(false)
const [streamingText, setStreamingText] = useState('')
const [claudeFound, setClaudeFound] = useState(true)
const [rateLimitBanner, setRateLimitBanner] = useState(null)
```

Add `searchStatus` after `streamingText`:

```js
const [streaming, setStreaming] = useState(false)
const [streamingText, setStreamingText] = useState('')
const [searchStatus, setSearchStatus] = useState(null)
const [claudeFound, setClaudeFound] = useState(true)
const [rateLimitBanner, setRateLimitBanner] = useState(null)
```

- [ ] **Step 2: Add `setSearchStatus(null)` to `selectConversation`, `handleNew`, and `handleDelete`**

In `selectConversation` (lines 31–38), add alongside `setStreamingText('')`:

```js
async function selectConversation(id) {
  if (selected && selected.messages.length > 0) {
    window.api.generateSummary(selected.id, selected.messages)
  }
  const conv = await window.api.loadConversation(id)
  setSelected(conv)
  setStreamingText('')
  setSearchStatus(null)
}
```

In `handleNew` (lines 40–44), same:

```js
async function handleNew() {
  const conv = await window.api.createConversation()
  setSelected(conv)
  setStreamingText('')
  setSearchStatus(null)
}
```

In `handleDelete` (lines 52–62), add `setSearchStatus(null)` next to both `setStreamingText('')` calls:

```js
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
```

- [ ] **Step 3: Register `cleanup5` in `handleSend` and update all cleanup call sites**

In `handleSend`, find where `cleanup1`–`cleanup4` are registered (lines 76–96).

After `cleanup4`, add `cleanup5`:

```js
const cleanup5 = window.api.onToolStart((tool) => {
  if (tool === 'WebSearch') setSearchStatus('searching')
  if (tool === 'WebFetch')  setSearchStatus('fetching')
})
```

Update the `stream:chunk` handler to clear `searchStatus` only when needed:

```js
const cleanup1 = window.api.onStreamChunk((chunk) => {
  setSearchStatus(prev => prev ? null : prev) // functional form avoids stale searchStatus closure inside useCallback
  setStreamingText((prev) => prev + chunk)
})
```

Update both termination handlers to include `cleanup5()` and clear `searchStatus`:

```js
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
```

- [ ] **Step 4: Pass `searchStatus` to `ChatArea`**

Find the `ChatArea` usage (lines 130–134):

```jsx
<ChatArea
  conversation={selected}
  streamingText={streamingText}
  streaming={streaming}
/>
```

Add `searchStatus`:

```jsx
<ChatArea
  conversation={selected}
  streamingText={streamingText}
  streaming={streaming}
  searchStatus={searchStatus}
/>
```

- [ ] **Step 5: Verify the renderer builds**

```bash
npm run dev:renderer
```

Expected: Vite starts with no errors. Press Ctrl+C after confirming.

- [ ] **Step 6: Commit**

```bash
git add src/App.jsx
git commit -m "feat: add searchStatus state and wire onToolStart in handleSend"
```

---

## Task 5: Update the status indicator in `src/components/ChatArea.jsx`

**Files:**

- Modify: `src/components/ChatArea.jsx`

One change: update the "Thinking…" block to show the right text based on `searchStatus`.
This is a modification of lines 104–108, not an addition.

- [ ] **Step 1: Add `searchStatus` to the component props**

Find the function signature (line 26):

```js
export default function ChatArea({ conversation, streamingText, streaming }) {
```

Add `searchStatus`:

```js
export default function ChatArea({ conversation, streamingText, streaming, searchStatus }) {
```

- [ ] **Step 2: Update the status indicator block**

Find the "Thinking…" block (lines 104–108):

```jsx
{streaming && !streamingText && (
  <div style={{ alignSelf: 'flex-start', color: 'var(--text-muted)', fontSize: 14 }}>
    Thinking…
  </div>
)}
```

Replace with two separate blocks — the tool indicator is independent of `streamingText`
so it shows even if text has already begun (e.g. a second search mid-response):

```jsx
{streaming && searchStatus && (
  <div style={{ alignSelf: 'flex-start', color: 'var(--text-muted)', fontSize: 14 }}>
    {searchStatus === 'searching' ? 'Searching the web…' : 'Fetching page…'}
  </div>
)}

{streaming && !streamingText && !searchStatus && (
  <div style={{ alignSelf: 'flex-start', color: 'var(--text-muted)', fontSize: 14 }}>
    Thinking…
  </div>
)}
```

- [ ] **Step 3: Verify the renderer builds**

```bash
npm run dev:renderer
```

Expected: Vite starts with no errors. Press Ctrl+C after confirming.

- [ ] **Step 4: Commit**

```bash
git add src/components/ChatArea.jsx
git commit -m "feat: show Searching/Fetching indicators in streaming bubble"
```

---

## Task 6: Verify WebFetch event shape (merge gate)

**Files:** None — spike only, no code changes.

The design spec flags `WebFetch` event shape as unverified (spike confirmed `WebSearch`
only). Run a spike to confirm `WebFetch` emits the same structure before shipping.

- [ ] **Step 1: Run a query that forces a URL fetch**

```bash
echo "Please fetch and summarize the content at https://example.com" | claude -p \
  --output-format stream-json \
  --tools "WebFetch" \
  --permission-mode bypassPermissions \
  --disable-slash-commands \
  --setting-sources project,local 2>&1 | python3 -c "
import sys, json
for line in sys.stdin:
    line = line.strip()
    if not line: continue
    try:
        e = json.loads(line)
        if e.get('type') == 'assistant':
            for b in e.get('message', {}).get('content', []):
                if b.get('type') == 'tool_use':
                    print('TOOL_USE name:', b.get('name'), 'input:', b.get('input'))
    except: pass
"
```

Expected output:

```text
TOOL_USE name: WebFetch input: {'url': 'https://example.com', ...}
```

- [ ] **Step 2: Confirm the `tool_use` block structure matches WebSearch**

The key fields to verify:

- `event.type === 'assistant'` ✓
- `content[n].type === 'tool_use'` ✓
- `content[n].name === 'WebFetch'` ✓

If the structure is different, update `electron/claude.js` Task 1 Step 3 to handle it.

- [ ] **Step 3: No commit needed** — spike only.

---

## Task 7: End-to-end manual verification

**Files:** None — verification only.

Run the full app and confirm the feature works end-to-end.

- [ ] **Step 1: Start the app**

Terminal 1:

```bash
npm run dev:renderer
```

Terminal 2:

```bash
NODE_ENV=development npm run dev:electron
```

- [ ] **Step 2: Test web search trigger**

Open a new conversation. Send a message that requires current info:

```text
What is today's top AI news?
```

Expected:

- "Searching the web…" appears in the assistant bubble area while Claude searches
- After 5–15 seconds, the indicator disappears and Claude's response streams in with real news

- [ ] **Step 3: Test no-search query**

Send a message that doesn't need current info:

```text
Explain what a closure is in JavaScript.
```

Expected:

- "Thinking…" appears (no "Searching the web…")
- Claude responds with a standard explanation

- [ ] **Step 4: Test fetch trigger (if WebFetch spike passed)**

```text
Please fetch and summarize https://example.com
```

Expected:

- "Fetching page…" appears while Claude fetches
- Claude responds with a summary of the page content

- [ ] **Step 5: Final commit**

```bash
git add .
git commit -m "docs: update CLAUDE.md with WebSearch/WebFetch flags"
```

Update `CLAUDE.md` in the Claude CLI Invocation section to reflect the new flags:

```markdown
claude -p --output-format stream-json \
  --tools "WebSearch,WebFetch" \
  --permission-mode bypassPermissions \
  --disable-slash-commands \
  --setting-sources project,local \
  [--system-prompt "..."]
```

---

## Reference

- Design spec: `docs/superpowers/specs/2026-03-24-web-search-design.md`
- Spike results: `docs/query-example/spike-web-search-events.md`
