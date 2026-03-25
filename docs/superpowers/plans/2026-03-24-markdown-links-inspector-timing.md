# Markdown, Links, Inspector Trigger & Response Timing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix GFM markdown rendering (tables + prose), make links visible, move the context inspector trigger from user bubbles to assistant bubbles, and show response timing inside assistant bubbles.

**Architecture:** All UI changes are in `src/components/ChatArea.jsx` and `src/theme.css`. The timing data is added in `electron/ipc.js` and persisted automatically by the existing `appendMessage` storage function. A shared `MarkdownContent` component centralises the `remark-gfm` wiring used in three places.

**Tech Stack:** React (Electron renderer), `react-markdown` v10, `remark-gfm` v4, CSS custom properties in `theme.css`.

---

## File Map

| File | What changes |
| --- | --- |
| `package.json` | Add `remark-gfm` dependency |
| `src/theme.css` | Add `.markdown-body` prose/table/link CSS |
| `src/components/ChatArea.jsx` | Add `MarkdownContent`; replace 3× `<Markdown>`; move inspector click to assistant bubbles; add timing label |
| `electron/ipc.js` | Add `startTime` + `duration_ms` to assistant message save |

---

## How to run the app during development

Two terminals required:

```bash
# Terminal 1
npm run dev:renderer

# Terminal 2
NODE_ENV=development npm run dev:electron
```

---

## Task 1: Install remark-gfm

**Files:**

- Modify: `package.json`

- [ ] **Step 1: Install the package**

```bash
cd /Users/macminim4/Claude-Project/simple-agent-chatbot
npm install remark-gfm@^4
```

Expected: `remark-gfm` appears under `dependencies` in `package.json`.

- [ ] **Step 2: Verify**

```bash
grep remark-gfm package.json
```

Expected output: `"remark-gfm": "^4.x.x"`

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: install remark-gfm for GFM table support"
```

---

## Task 2: Add markdown CSS to theme.css

**Files:**

- Modify: `src/theme.css`

- [ ] **Step 1: Append `.markdown-body` styles to the end of `src/theme.css`**

Add this block at the bottom of the file:

```css
/* Markdown prose — scoped to avoid bleeding into non-markdown UI */
.markdown-body p {
  margin: 0 0 10px 0;
}
.markdown-body p:last-child {
  margin-bottom: 0;
}
.markdown-body ul,
.markdown-body ol {
  margin: 0 0 10px 0;
  padding-left: 20px;
}
.markdown-body li {
  margin-bottom: 4px;
}
.markdown-body h1,
.markdown-body h2,
.markdown-body h3,
.markdown-body h4,
.markdown-body h5,
.markdown-body h6 {
  margin: 16px 0 8px 0;
  font-weight: 600;
  line-height: 1.3;
}
.markdown-body h1 { font-size: 1.4em; }
.markdown-body h2 { font-size: 1.2em; }
.markdown-body h3 { font-size: 1.1em; }
.markdown-body blockquote {
  margin: 0 0 10px 0;
  padding: 4px 12px;
  border-left: 3px solid var(--border);
  color: var(--text-secondary);
}
.markdown-body > *:first-child { margin-top: 0; }
.markdown-body > *:last-child  { margin-bottom: 0; }

/* Markdown tables */
.markdown-body table {
  border-collapse: collapse;
  width: 100%;
  margin: 0 0 10px 0;
  font-size: 0.9em;
}
.markdown-body th,
.markdown-body td {
  border: 1px solid var(--border);
  padding: 6px 12px;
  text-align: left;
}
.markdown-body th {
  background: var(--surface-hover);
  font-weight: 600;
}
.markdown-body tr:nth-child(even) {
  background: rgba(255, 255, 255, 0.03);
}

/* Markdown links */
.markdown-body a {
  color: var(--accent);
  text-decoration: underline;
}
.markdown-body a:hover {
  opacity: 0.8;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/theme.css
git commit -m "style: add .markdown-body prose, table, and link CSS"
```

---

## Task 3: Add MarkdownContent component and replace Markdown calls

**Files:**

- Modify: `src/components/ChatArea.jsx`

`ChatArea.jsx` currently imports `Markdown` from `react-markdown` and uses it in three places:

1. The assistant branch inside `messages.map()` — line ~95
2. The streaming bubble — line ~102
3. The inspector modal's `run.assistant` block — line ~191

This task adds the `MarkdownContent` wrapper component and replaces all three.

- [ ] **Step 1: Add the remarkGfm import at the top of `ChatArea.jsx`**

After the existing `import Markdown from 'react-markdown'` line, add:

```js
import remarkGfm from 'remark-gfm'
```

- [ ] **Step 2: Add the MarkdownContent component**

Immediately after the `estimateTokens` function (and before `getDisplayContext`), add:

```jsx
function MarkdownContent({ children }) {
  return (
    <div className="markdown-body">
      <Markdown remarkPlugins={[remarkGfm]}>{children}</Markdown>
    </div>
  )
}
```

- [ ] **Step 3: Replace the assistant bubble `<Markdown>` call**

Find (inside `messages.map()`, the assistant branch):

```jsx
: <Markdown>{msg.content}</Markdown>
```

Replace with:

```jsx
: <MarkdownContent>{msg.content}</MarkdownContent>
```

- [ ] **Step 4: Replace the streaming bubble `<Markdown>` call**

Find:

```jsx
<Markdown>{streamingText}</Markdown>
```

Replace with:

```jsx
<MarkdownContent>{streamingText}</MarkdownContent>
```

- [ ] **Step 5: Replace the inspector modal `<Markdown>` call**

Find (inside the `run.assistant` block in the inspector modal):

```jsx
<Markdown>{run.assistant.content}</Markdown>
```

Replace with:

```jsx
<MarkdownContent>{run.assistant.content}</MarkdownContent>
```

- [ ] **Step 6: Start the dev app and verify GFM rendering**

Start both dev terminals (see top of plan). Send a message that produces a table (e.g. "show me a markdown table of the planets"). Verify:

- Table renders as an HTML table with borders and alternating row shading
- Bullet lists have proper spacing
- Links are light blue (`#8ab4f8`) and underlined

- [ ] **Step 7: Commit**

```bash
git add src/components/ChatArea.jsx
git commit -m "feat: add MarkdownContent with remark-gfm, fix table and prose rendering"
```

---

## Task 4: Move inspector trigger to assistant bubbles

**Files:**

- Modify: `src/components/ChatArea.jsx`

Currently the `onClick` and `cursor: pointer` are on user bubbles. This task moves the trigger to assistant bubbles and makes user bubbles inert.

- [ ] **Step 1: Update the message bubble div**

Find this block inside `messages.map()`:

```jsx
<div
  key={msg.timestamp || i}
  onClick={msg.role === 'user' ? () => setInspecting({ msg, index: i }) : undefined}
  style={{
    alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
    maxWidth: '75%',
    background: msg.role === 'user' ? 'var(--user-bubble-bg)' : 'var(--surface)',
    color: msg.role === 'user' ? 'var(--user-bubble-text)' : 'var(--text-primary)',
    borderRadius: msg.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
    padding: '10px 16px',
    fontSize: 16,
    lineHeight: 1.6,
    cursor: msg.role === 'user' ? 'pointer' : 'default',
  }}
>
```

Replace with:

```jsx
<div
  key={msg.timestamp || i}
  onClick={msg.role === 'assistant' && i > 0 ? () => setInspecting({ msg: messages[i - 1], index: i - 1 }) : undefined}
  style={{
    alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
    maxWidth: '75%',
    background: msg.role === 'user' ? 'var(--user-bubble-bg)' : 'var(--surface)',
    color: msg.role === 'user' ? 'var(--user-bubble-text)' : 'var(--text-primary)',
    borderRadius: msg.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
    padding: '10px 16px',
    fontSize: 16,
    lineHeight: 1.6,
    cursor: msg.role === 'assistant' && i > 0 ? 'pointer' : 'default',
  }}
>
```

- [ ] **Step 2: Update the modal title**

Find in the inspector modal header:

```jsx
<strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>Sent context</strong>
```

Replace with:

```jsx
<strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>Context sent for this response</strong>
```

- [ ] **Step 3: Verify in the dev app**

- Click an assistant bubble → inspector modal opens, title reads "Context sent for this response"
- Click a user bubble → nothing happens
- The first assistant message (if any) at index 0 does nothing when clicked (guard)

- [ ] **Step 4: Commit**

```bash
git add src/components/ChatArea.jsx
git commit -m "feat: move context inspector trigger to assistant bubbles"
```

---

## Task 5: Add timing label to assistant bubbles

**Files:**

- Modify: `src/components/ChatArea.jsx`

- [ ] **Step 1: Add timing label after MarkdownContent inside the assistant bubble**

Find (inside `messages.map()`, the assistant branch, immediately after the content):

```jsx
  : <MarkdownContent>{msg.content}</MarkdownContent>
}
```

Replace with:

```jsx
  : <>
      <MarkdownContent>{msg.content}</MarkdownContent>
      {msg.duration_ms != null && (
        <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
          {(msg.duration_ms / 1000).toFixed(1)}s
        </div>
      )}
    </>
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/ChatArea.jsx
git commit -m "feat: add response timing label to assistant bubbles"
```

Note: The label will only appear after Task 6 is complete (no `duration_ms` data yet).

---

## Task 6: Record and persist response timing in ipc.js

**Files:**

- Modify: `electron/ipc.js`

The `conversations:send-message` handler currently saves the assistant message without timing. This task adds `startTime` immediately before the `sendMessage(...)` call and includes `duration_ms` in the `appendMessage` call.

- [ ] **Step 1: Add startTime and duration_ms to the send-message handler**

Find this block in `electron/ipc.js`:

```js
  try {
    const result = await sendMessage(
      userMessage,
      summary,
      history,
      (chunk) => win.webContents.send('stream:chunk', chunk),
      (info)  => win.webContents.send('stream:rate-limit', info),
      (tool)  => win.webContents.send('stream:tool-start', tool)
    )

    // Append assistant message with authoritative result
    storage.appendMessage(id, {
      role: 'assistant',
      content: result,
      timestamp: new Date().toISOString(),
    })
```

Replace with:

```js
  try {
    const startTime = Date.now()
    const result = await sendMessage(
      userMessage,
      summary,
      history,
      (chunk) => win.webContents.send('stream:chunk', chunk),
      (info)  => win.webContents.send('stream:rate-limit', info),
      (tool)  => win.webContents.send('stream:tool-start', tool)
    )
    const duration_ms = Date.now() - startTime

    // Append assistant message with authoritative result
    storage.appendMessage(id, {
      role: 'assistant',
      content: result,
      timestamp: new Date().toISOString(),
      duration_ms,
    })
```

- [ ] **Step 2: Start the dev app and verify timing appears**

Send a message. After the response completes, the assistant bubble should show a muted time label (e.g. `4.3s`) in the bottom-right corner.

Verify:

- New messages show the timing label
- Old messages (no `duration_ms` in storage) show nothing — label is absent, not broken
- Error responses (if tested) do not crash — no label, no timing field saved

- [ ] **Step 3: Commit**

```bash
git add electron/ipc.js
git commit -m "feat: record and persist response duration_ms on assistant messages"
```
