# Claude Chatbot Desktop App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a personal macOS Electron + React chatbot desktop app that spawns the `claude` CLI as a subprocess and stores multi-conversation history in local JSON files.

**Architecture:** The Electron main process owns all file I/O and CLI subprocess management; the React renderer owns all UI state. They communicate via a typed IPC bridge exposed through preload.js. Each user message spawns a fresh `claude -p --output-format stream-json --tools ""` process; streaming chunks are forwarded to the renderer via IPC events.

**Tech Stack:** Electron 33, React 18, Vite 5, Node.js built-ins (`fs`, `path`, `child_process`), `uuid` for IDs. No database. No test framework (prototype).

**Spec:** `docs/superpowers/specs/2026-03-23-chatbot-design.md`

---

## File Map

| File | Responsibility |
| --- | --- |
| `package.json` | NPM scripts, dependencies |
| `vite.config.js` | Vite bundler config for renderer |
| `public/index.html` | HTML shell for renderer |
| `src/index.jsx` | React entry point |
| `src/App.jsx` | Root state: selected conversation, list, streaming flag |
| `src/components/Sidebar.jsx` | Conversation list + New button |
| `src/components/TopBar.jsx` | Conversation name, Rename, Delete |
| `src/components/ChatArea.jsx` | Message history + streaming display + empty state |
| `src/components/InputBar.jsx` | Textarea, Send button, Enter/Shift+Enter, disabled during stream |
| `electron/main.js` | App lifecycle, BrowserWindow creation, loads ipc.js |
| `electron/preload.js` | `contextBridge` IPC bridge exposed to renderer as `window.api` |
| `electron/ipc.js` | All `ipcMain.handle` registrations, delegates to storage/claude |
| `electron/storage.js` | All file I/O: conversations dir, index.json, conversation CRUD |
| `electron/claude.js` | CLI path resolution, message subprocess, summary subprocess |

---

## Task 1: Project scaffold

**Files:**

- Create: `package.json`
- Create: `vite.config.js`
- Create: `public/index.html`
- Create: `src/index.jsx`
- Create: `.gitignore`

- [ ] **Step 1: Initialize git and npm**

```bash
cd /Users/macminim4/Claude-Project/simple-agent-chatbot
git init
npm init -y
```

- [ ] **Step 2: Install dependencies**

```bash
npm install --save-dev electron@33 vite@5 @vitejs/plugin-react
npm install react@18 react-dom@18 uuid
```

- [ ] **Step 3: Create `.gitignore`**

```text
node_modules/
dist/
.DS_Store
```

- [ ] **Step 4: Write `vite.config.js`**

```js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist' },
  server: { port: 5173 },
})
```

- [ ] **Step 5: Write `public/index.html`**

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Claude Chatbot</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/index.jsx"></script>
  </body>
</html>
```

- [ ] **Step 6: Write `src/index.jsx`**

```jsx
import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(<App />)
```

- [ ] **Step 7: Update `package.json` scripts**

Replace the `scripts` section with:

```json
"scripts": {
  "dev:renderer": "vite",
  "dev:electron": "electron electron/main.js",
  "build": "vite build"
},
"main": "electron/main.js"
```

- [ ] **Step 8: Commit**

```bash
git add .
git commit -m "feat: project scaffold — Electron + Vite + React"
```

---

## Task 2: Electron main process

**Files:**

- Create: `electron/main.js`

- [ ] **Step 1: Write `electron/main.js`**

```js
const { app, BrowserWindow } = require('electron')
const path = require('path')

const isDev = process.env.NODE_ENV === 'development'

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 750,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDev) {
    win.loadURL('http://localhost:5173')
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

app.whenReady().then(() => {
  require('./ipc')
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

- [ ] **Step 2: Verify the app opens (no UI yet)**

Start the Vite dev server in a terminal: `npm run dev:renderer`

In a second terminal: `NODE_ENV=development npm run dev:electron`

Expected: Electron window opens loading `http://localhost:5173`. Console shows React is rendering (even if App.jsx is a placeholder).

- [ ] **Step 3: Commit**

```bash
git add electron/main.js
git commit -m "feat: electron main process — window creation"
```

---

## Task 3: IPC bridge (preload)

**Files:**

- Create: `electron/preload.js`

The preload script exposes `window.api` to the renderer. All IPC calls go through here — the renderer never calls `ipcRenderer` directly.

- [ ] **Step 1: Write `electron/preload.js`**

```js
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  // Conversations
  listConversations: () => ipcRenderer.invoke('conversations:list'),
  loadConversation: (id) => ipcRenderer.invoke('conversations:load', id),
  createConversation: () => ipcRenderer.invoke('conversations:create'),
  renameConversation: (id, name) => ipcRenderer.invoke('conversations:rename', id, name),
  deleteConversation: (id) => ipcRenderer.invoke('conversations:delete', id),

  // Messaging
  sendMessage: (id, message, summary) =>
    ipcRenderer.invoke('conversations:send-message', id, message, summary),
  generateSummary: (id, messages) =>
    ipcRenderer.invoke('conversations:generate-summary', id, messages),

  // Streaming events from main → renderer
  onStreamChunk: (callback) => {
    ipcRenderer.on('stream:chunk', (_event, chunk) => callback(chunk))
    return () => ipcRenderer.removeAllListeners('stream:chunk')
  },
  onStreamEnd: (callback) => {
    ipcRenderer.on('stream:end', (_event, result) => callback(result))
    return () => ipcRenderer.removeAllListeners('stream:end')
  },
  onStreamError: (callback) => {
    ipcRenderer.on('stream:error', (_event, error) => callback(error))
    return () => ipcRenderer.removeAllListeners('stream:error')
  },
  onRateLimit: (callback) => {
    ipcRenderer.on('stream:rate-limit', (_event, info) => callback(info))
    return () => ipcRenderer.removeAllListeners('stream:rate-limit')
  },
})
```

- [ ] **Step 2: Verify `window.api` is defined**

Add a temporary `console.log(window.api)` to `src/App.jsx`, reload the app.

Expected: DevTools console shows the `api` object with all methods listed.

Remove the `console.log` after verification.

- [ ] **Step 3: Commit**

```bash
git add electron/preload.js
git commit -m "feat: preload IPC bridge — exposes window.api to renderer"
```

---

## Task 4: Storage layer

**Files:**

- Create: `electron/storage.js`

Handles all file I/O. Data lives in `~/.claude-chatbot/conversations/`.

- [ ] **Step 1: Write `electron/storage.js`**

```js
const fs = require('fs')
const path = require('path')
const os = require('os')
const { v4: uuidv4 } = require('uuid')

const DATA_DIR = path.join(os.homedir(), '.claude-chatbot', 'conversations')
const INDEX_PATH = path.join(DATA_DIR, 'index.json')

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(INDEX_PATH)) {
    fs.writeFileSync(INDEX_PATH, JSON.stringify([]), 'utf8')
  }
}

function readIndex() {
  ensureDataDir()
  return JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'))
}

function writeIndex(index) {
  const sorted = [...index].sort(
    (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
  )
  fs.writeFileSync(INDEX_PATH, JSON.stringify(sorted, null, 2), 'utf8')
}

function convPath(id) {
  return path.join(DATA_DIR, `${id}.json`)
}

function readConversation(id) {
  return JSON.parse(fs.readFileSync(convPath(id), 'utf8'))
}

function writeConversation(conv) {
  fs.writeFileSync(convPath(conv.id), JSON.stringify(conv, null, 2), 'utf8')
}

function listConversations() {
  return readIndex()
}

function loadConversation(id) {
  return readConversation(id)
}

function createConversation() {
  ensureDataDir()
  const now = new Date().toISOString()
  const conv = {
    id: uuidv4(),
    name: 'New Conversation',
    createdAt: now,
    updatedAt: now,
    summary: '',
    messages: [],
  }
  writeConversation(conv)
  // Do NOT write to index yet — index entry is added on first message send
  return conv
}

function renameConversation(id, rawName) {
  const name = rawName.trim().slice(0, 60) + (rawName.trim().length > 60 ? '…' : '')
  if (!name) return // ignore empty rename

  const conv = readConversation(id)
  const now = new Date().toISOString()
  conv.name = name
  conv.updatedAt = now
  writeConversation(conv)

  const index = readIndex()
  const entry = index.find((e) => e.id === id)
  if (entry) {
    entry.name = name
    entry.updatedAt = now
    writeIndex(index)
  }
  return conv
}

function deleteConversation(id) {
  const convFile = convPath(id)
  if (fs.existsSync(convFile)) fs.unlinkSync(convFile)

  const index = readIndex()
  writeIndex(index.filter((e) => e.id !== id))
}

function appendMessage(id, message) {
  const conv = readConversation(id)
  conv.messages.push(message)
  const now = new Date().toISOString()
  conv.updatedAt = now

  // Set name from first user message if still default
  if (conv.name === 'New Conversation' && message.role === 'user') {
    const raw = message.content.trim()
    conv.name = raw.length > 60 ? raw.slice(0, 60) + '…' : raw
  }

  writeConversation(conv)

  // Upsert index entry
  const index = readIndex()
  const existing = index.find((e) => e.id === id)
  if (existing) {
    existing.name = conv.name
    existing.updatedAt = now
  } else {
    index.push({ id: conv.id, name: conv.name, updatedAt: now })
  }
  writeIndex(index)

  return conv
}

function saveSummary(id, summary) {
  const conv = readConversation(id)
  const now = new Date().toISOString()
  conv.summary = summary
  conv.updatedAt = now
  writeConversation(conv)

  const index = readIndex()
  const entry = index.find((e) => e.id === id)
  if (entry) {
    entry.updatedAt = now
    writeIndex(index)
  }
}

module.exports = {
  ensureDataDir,
  listConversations,
  loadConversation,
  createConversation,
  renameConversation,
  deleteConversation,
  appendMessage,
  saveSummary,
}
```

- [ ] **Step 2: Manually verify storage works**

Open a Node.js REPL in the project root:

```bash
node -e "
const s = require('./electron/storage');
const conv = s.createConversation();
console.log('Created:', conv.id);
console.log('List:', s.listConversations());
"
```

Expected: prints the new conversation id, then an empty index (index is empty until first message).

- [ ] **Step 3: Commit**

```bash
git add electron/storage.js
git commit -m "feat: storage layer — conversation and index file I/O"
```

---

## Task 5: Claude CLI integration

**Files:**

- Create: `electron/claude.js`

- [ ] **Step 1: Write `electron/claude.js`**

```js
const { execSync, spawn } = require('child_process')

let _claudePath = null

function resolveCLI() {
  if (_claudePath) return _claudePath
  try {
    _claudePath = execSync('which claude', { shell: true }).toString().trim()
    return _claudePath
  } catch {
    return null
  }
}

/**
 * Spawn claude for a user message. Streams chunks to the provided callbacks.
 * Returns a promise that resolves with the final result text, or rejects on error.
 *
 * @param {string} userMessage
 * @param {string} summary - prior conversation summary, or '' to omit
 * @param {function} onChunk - called with each streamed text string
 * @param {function} [onRateLimit] - called with rate_limit_info when rate limited
 * @returns {Promise<string>} - the authoritative final result text
 */
function sendMessage(userMessage, summary, onChunk, onRateLimit) {
  return new Promise((resolve, reject) => {
    const cli = resolveCLI()
    if (!cli) return reject(new Error('claude CLI not found'))

    const args = ['-p', '--output-format', 'stream-json', '--tools', '']
    if (summary) args.push('--system-prompt', `Previous context: ${summary}`)

    const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'] })

    proc.stdin.write(userMessage)
    proc.stdin.end()

    let buffer = ''

    proc.stdout.on('data', (data) => {
      buffer += data.toString()
      const lines = buffer.split('\n')
      buffer = lines.pop() // keep incomplete line in buffer

      for (const line of lines) {
        if (!line.trim()) continue
        try {
          const event = JSON.parse(line)
          if (event.type === 'assistant') {
            const text = event.message?.content?.[0]?.text
            if (text) onChunk(text)
          } else if (event.type === 'rate_limit_event') {
            const info = event.rate_limit_info
            if (info?.status !== 'allowed' && onRateLimit) {
              onRateLimit(info)
            }
          } else if (event.type === 'result') {
            if (event.is_error) {
              reject(new Error(event.result || 'Claude returned an error'))
            } else {
              resolve(event.result)
            }
          }
        } catch {
          // skip unparseable lines
        }
      }
    })

    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code !== 0 && code !== null) {
        reject(new Error(`claude exited with code ${code}`))
      }
    })
  })
}

// Track per-conversation in-progress summary flags
const _summaryInProgress = {}

/**
 * Fire-and-forget summary generation. Silently skips if one is already running.
 * Updates the conversation file on success.
 *
 * @param {string} conversationId
 * @param {Array} messages - array of {role, content} objects
 * @param {function} onSuccess - called with the summary string on success
 */
function generateSummary(conversationId, messages, onSuccess) {
  if (_summaryInProgress[conversationId]) return
  _summaryInProgress[conversationId] = true

  const cli = resolveCLI()
  if (!cli) {
    _summaryInProgress[conversationId] = false
    return
  }

  const formatted = messages
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n')

  const prompt =
    `Summarize the following conversation in 3-5 sentences, ` +
    `focusing on the key topics and conclusions. Be concise.\n\n${formatted}`

  const args = ['-p', '--output-format', 'json', '--tools', '']
  const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'] })

  const timeout = setTimeout(() => {
    proc.kill()
    _summaryInProgress[conversationId] = false
  }, 10000)

  proc.stdin.write(prompt)
  proc.stdin.end()

  let output = ''
  proc.stdout.on('data', (d) => { output += d.toString() })

  proc.on('close', () => {
    clearTimeout(timeout)
    _summaryInProgress[conversationId] = false
    try {
      const parsed = JSON.parse(output)
      const summary = parsed.result || ''
      if (summary) onSuccess(summary)
    } catch {
      // skip silently
    }
  })

  proc.on('error', () => {
    clearTimeout(timeout)
    _summaryInProgress[conversationId] = false
  })
}

module.exports = { resolveCLI, sendMessage, generateSummary }
```

- [ ] **Step 2: Verify CLI path resolution**

```bash
node -e "const c = require('./electron/claude'); console.log(c.resolveCLI())"
```

Expected: prints the full path to `claude`, e.g. `/usr/local/bin/claude`.

- [ ] **Step 3: Verify sendMessage works**

```bash
node -e "
const c = require('./electron/claude');
c.sendMessage('Say hello in 3 words.', '', (chunk) => process.stdout.write(chunk))
  .then(r => console.log('\nFinal:', r))
  .catch(console.error);
"
```

Expected: prints streamed text, then prints the final result on a new line.

- [ ] **Step 4: Commit**

```bash
git add electron/claude.js
git commit -m "feat: claude CLI integration — message streaming and summary generation"
```

---

## Task 6: IPC handlers

**Files:**

- Create: `electron/ipc.js`

- [ ] **Step 1: Write `electron/ipc.js`**

```js
const { ipcMain, BrowserWindow } = require('electron')
const storage = require('./storage')
const { resolveCLI, sendMessage, generateSummary } = require('./claude')

storage.ensureDataDir()

ipcMain.handle('conversations:list', () => storage.listConversations())

ipcMain.handle('conversations:load', (_e, id) => storage.loadConversation(id))

ipcMain.handle('conversations:create', () => storage.createConversation())

ipcMain.handle('conversations:rename', (_e, id, name) =>
  storage.renameConversation(id, name)
)

ipcMain.handle('conversations:delete', (_e, id) =>
  storage.deleteConversation(id)
)

ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary) => {
  const win = BrowserWindow.fromWebContents(event.sender)

  // Append user message first
  storage.appendMessage(id, {
    role: 'user',
    content: userMessage,
    timestamp: new Date().toISOString(),
  })

  try {
    const result = await sendMessage(
      userMessage,
      summary,
      (chunk) => win.webContents.send('stream:chunk', chunk),
      (info) => win.webContents.send('stream:rate-limit', info)
    )

    // Append assistant message with authoritative result
    storage.appendMessage(id, {
      role: 'assistant',
      content: result,
      timestamp: new Date().toISOString(),
    })

    win.webContents.send('stream:end', result)
    return { ok: true, result }
  } catch (err) {
    win.webContents.send('stream:error', err.message)
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('conversations:generate-summary', (_e, id, messages) => {
  generateSummary(id, messages, (summary) => {
    storage.saveSummary(id, summary)
  })
  return { ok: true } // fire-and-forget
})

// Expose CLI check for startup error display
ipcMain.handle('claude:check', () => {
  const path = resolveCLI()
  return { found: !!path, path }
})
```

- [ ] **Step 2: Add `claude:check` to preload**

In `electron/preload.js`, add to the `contextBridge.exposeInMainWorld` object:

```js
checkClaude: () => ipcRenderer.invoke('claude:check'),
```

- [ ] **Step 3: Commit**

```bash
git add electron/ipc.js electron/preload.js
git commit -m "feat: IPC handlers — all conversation and messaging channels"
```

---

## Task 7: App.jsx root component

**Files:**

- Create: `src/App.jsx`

App owns top-level state: the conversation list (from index.json), the selected conversation (full object), and whether a stream is in progress.

- [ ] **Step 1: Write `src/App.jsx`**

```jsx
import React, { useState, useEffect, useCallback } from 'react'
import Sidebar from './components/Sidebar.jsx'
import TopBar from './components/TopBar.jsx'
import ChatArea from './components/ChatArea.jsx'
import InputBar from './components/InputBar.jsx'

export default function App() {
  const [conversations, setConversations] = useState([])
  const [selected, setSelected] = useState(null) // full conversation object
  const [streaming, setStreaming] = useState(false)
  const [streamingText, setStreamingText] = useState('')
  const [claudeFound, setClaudeFound] = useState(true)
  const [rateLimitBanner, setRateLimitBanner] = useState(null) // { resetsAt: number }

  useEffect(() => {
    window.api.checkClaude().then(({ found }) => setClaudeFound(found))
    loadList()
  }, [])

  async function loadList() {
    const list = await window.api.listConversations()
    setConversations(list)
    return list
  }

  async function selectConversation(id) {
    if (selected && selected.messages.length > 0) {
      // fire-and-forget summary for previous conversation
      window.api.generateSummary(selected.id, selected.messages)
    }
    const conv = await window.api.loadConversation(id)
    setSelected(conv)
    setStreamingText('')
  }

  async function handleNew() {
    const conv = await window.api.createConversation()
    setSelected(conv)
    setStreamingText('')
    // Don't add to list yet — will appear after first message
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
  }

  const handleSend = useCallback(async (message) => {
    if (!selected || streaming) return
    setStreaming(true)
    setStreamingText('')

    const cleanup1 = window.api.onStreamChunk((chunk) => {
      setStreamingText((prev) => prev + chunk)
    })
    const cleanup2 = window.api.onStreamEnd(async () => {
      cleanup1(); cleanup2(); cleanup3()
      setStreaming(false)
      setStreamingText('')
      const conv = await window.api.loadConversation(selected.id)
      setSelected(conv)
      await loadList()
    })
    const cleanup3 = window.api.onStreamError((err) => {
      cleanup1(); cleanup2(); cleanup3(); cleanup4()
      setStreaming(false)
      setStreamingText(`Error: ${err}`)
    })
    const cleanup4 = window.api.onRateLimit((info) => {
      const resetTime = new Date(info.resetsAt * 1000).toLocaleTimeString()
      setRateLimitBanner(`Rate limit reached. Resets at ${resetTime}.`)
      setTimeout(() => setRateLimitBanner(null), 10000)
    })

    await window.api.sendMessage(selected.id, message, selected.summary || '')
  }, [selected, streaming])

  if (!claudeFound) {
    return (
      <div style={{ padding: 40, fontFamily: 'system-ui' }}>
        <h2>Claude CLI not found</h2>
        <p>Please install Claude Code CLI and ensure it is in your PATH, then restart the app.</p>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: 'system-ui' }}>
      {rateLimitBanner && (
        <div style={{ background: '#fff3cd', padding: '8px 16px', fontSize: 13, borderBottom: '1px solid #ffc107' }}>
          {rateLimitBanner}
        </div>
      )}
    <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
      <Sidebar
        conversations={conversations}
        selectedId={selected?.id}
        onSelect={selectConversation}
        onNew={handleNew}
      />
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        <TopBar
          conversation={selected}
          onRename={handleRename}
          onDelete={handleDelete}
        />
        <ChatArea
          conversation={selected}
          streamingText={streamingText}
          streaming={streaming}
        />
        <InputBar
          disabled={!selected || streaming}
          onSend={handleSend}
        />
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Verify app renders without crashing**

With `npm run dev:renderer` and `NODE_ENV=development npm run dev:electron` both running,
reload the app. Expected: white screen (components not yet written), no console errors.

- [ ] **Step 3: Commit**

```bash
git add src/App.jsx
git commit -m "feat: App.jsx — root state management and conversation orchestration"
```

---

## Task 8: Sidebar component

**Files:**

- Create: `src/components/Sidebar.jsx`

- [ ] **Step 1: Write `src/components/Sidebar.jsx`**

```jsx
import React from 'react'

export default function Sidebar({ conversations, selectedId, onSelect, onNew }) {
  return (
    <div style={{
      width: 220,
      borderRight: '1px solid #ddd',
      display: 'flex',
      flexDirection: 'column',
      background: '#f5f5f5',
    }}>
      <div style={{ padding: '12px 8px', borderBottom: '1px solid #ddd' }}>
        <button
          onClick={onNew}
          style={{ width: '100%', padding: '6px 0', cursor: 'pointer' }}
        >
          + New
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {conversations.map((conv) => (
          <div
            key={conv.id}
            onClick={() => onSelect(conv.id)}
            style={{
              padding: '10px 12px',
              cursor: 'pointer',
              background: conv.id === selectedId ? '#dce8ff' : 'transparent',
              borderBottom: '1px solid #eee',
              fontSize: 13,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {conv.name}
          </div>
        ))}
        {conversations.length === 0 && (
          <div style={{ padding: 12, fontSize: 12, color: '#999' }}>
            No conversations yet
          </div>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Verify sidebar renders**

Reload the app. Expected: left sidebar visible with "+ New" button and empty list.

- [ ] **Step 3: Commit**

```bash
git add src/components/Sidebar.jsx
git commit -m "feat: Sidebar — conversation list and new button"
```

---

## Task 9: TopBar component

**Files:**

- Create: `src/components/TopBar.jsx`

- [ ] **Step 1: Write `src/components/TopBar.jsx`**

```jsx
import React, { useState, useEffect } from 'react'

export default function TopBar({ conversation, onRename, onDelete }) {
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState('')

  useEffect(() => {
    setEditing(false)
  }, [conversation?.id])

  function startEdit() {
    setEditValue(conversation.name)
    setEditing(true)
  }

  function confirmEdit() {
    const trimmed = editValue.trim()
    if (trimmed) onRename(conversation.id, trimmed)
    setEditing(false)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') confirmEdit()
    if (e.key === 'Escape') setEditing(false)
  }

  function handleDelete() {
    if (window.confirm('Delete this conversation? This cannot be undone.')) {
      onDelete(conversation.id)
    }
  }

  const isEmpty = !conversation

  return (
    <div style={{
      height: 48,
      borderBottom: '1px solid #ddd',
      display: 'flex',
      alignItems: 'center',
      padding: '0 12px',
      gap: 8,
      background: '#fff',
    }}>
      {isEmpty ? (
        <span style={{ flex: 1, color: '#999', fontSize: 14 }}>No conversations</span>
      ) : editing ? (
        <input
          autoFocus
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={confirmEdit}
          onKeyDown={handleKeyDown}
          style={{ flex: 1, fontSize: 14, padding: '2px 6px' }}
        />
      ) : (
        <span style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>
          {conversation.name}
        </span>
      )}
      {!isEmpty && !editing && (
        <>
          <button onClick={startEdit} style={{ fontSize: 12 }}>Rename</button>
          <button onClick={handleDelete} style={{ fontSize: 12 }}>Delete</button>
        </>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Verify TopBar renders**

Reload app. Expected: top bar shows "No conversations" when nothing selected; shows conversation name + Rename/Delete buttons when a conversation is selected.

- [ ] **Step 3: Commit**

```bash
git add src/components/TopBar.jsx
git commit -m "feat: TopBar — conversation name, inline rename, delete with confirmation"
```

---

## Task 10: ChatArea component

**Files:**

- Create: `src/components/ChatArea.jsx`

- [ ] **Step 1: Write `src/components/ChatArea.jsx`**

```jsx
import React, { useEffect, useRef } from 'react'

export default function ChatArea({ conversation, streamingText, streaming }) {
  const bottomRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversation?.messages, streamingText])

  if (!conversation) {
    return (
      <div style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#999',
        fontSize: 14,
      }}>
        No conversations yet. Click + to start one.
      </div>
    )
  }

  return (
    <div style={{
      flex: 1,
      overflowY: 'auto',
      padding: '16px 20px',
      display: 'flex',
      flexDirection: 'column',
      gap: 12,
    }}>
      {conversation.messages.map((msg, i) => (
        <div key={i} style={{
          alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
          maxWidth: '75%',
          background: msg.role === 'user' ? '#0070f3' : '#f0f0f0',
          color: msg.role === 'user' ? '#fff' : '#000',
          borderRadius: 12,
          padding: '8px 14px',
          fontSize: 14,
          whiteSpace: 'pre-wrap',
        }}>
          {msg.content}
        </div>
      ))}

      {streaming && streamingText && (
        <div style={{
          alignSelf: 'flex-start',
          maxWidth: '75%',
          background: '#f0f0f0',
          borderRadius: 12,
          padding: '8px 14px',
          fontSize: 14,
          whiteSpace: 'pre-wrap',
          opacity: 0.85,
        }}>
          {streamingText}
        </div>
      )}

      {streaming && !streamingText && (
        <div style={{ alignSelf: 'flex-start', color: '#999', fontSize: 13 }}>
          Thinking…
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  )
}
```

- [ ] **Step 2: Verify ChatArea renders**

Reload app. Expected: chat area shows empty state when no conversation selected; shows message bubbles when a conversation with messages is loaded.

- [ ] **Step 3: Commit**

```bash
git add src/components/ChatArea.jsx
git commit -m "feat: ChatArea — message history, streaming display, empty state"
```

---

## Task 11: InputBar component

**Files:**

- Create: `src/components/InputBar.jsx`

- [ ] **Step 1: Write `src/components/InputBar.jsx`**

```jsx
import React, { useState } from 'react'

export default function InputBar({ disabled, onSend }) {
  const [value, setValue] = useState('')

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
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
```

- [ ] **Step 2: Verify InputBar renders and keyboard works**

Reload app. Expected:

- Input bar at bottom
- Enter sends (clears textarea)
- Shift+Enter inserts newline
- Input is disabled (grayed) when no conversation selected

- [ ] **Step 3: Commit**

```bash
git add src/components/InputBar.jsx
git commit -m "feat: InputBar — textarea, send button, Enter/Shift+Enter handling"
```

---

## Task 12: End-to-end verification

No automated tests — manually verify all flows.

- [ ] **Step 1: Basic chat flow**

1. Click "+ New"
2. Type "What is the capital of France?" and press Enter
3. Expected: message appears in chat area, "Thinking…" shows, then Claude's response streams in

- [ ] **Step 2: Conversation persistence**

1. Quit the app (Cmd+Q)
2. Restart: `NODE_ENV=development npm run dev:electron`
3. Expected: conversation appears in sidebar with the first message as its name; full history loads on click

- [ ] **Step 3: Context continuity across sessions**

1. Open the saved conversation
2. Send a follow-up that requires prior context (e.g. "What country is it in?")
3. Expected: Claude answers correctly using the injected summary

- [ ] **Step 4: Rename flow**

1. Click Rename → edit name → Enter
2. Expected: name updates in top bar and sidebar immediately

- [ ] **Step 5: Delete flow**

1. Click Delete → confirm
2. Expected: conversation removed from sidebar; next most recent auto-selected (or empty state if none)

- [ ] **Step 6: Multiple conversations**

1. Create three conversations on different topics
2. Switch between them
3. Expected: each shows its own independent history

- [ ] **Step 7: Rate limit banner (if triggerable)**

Inspect the DevTools console and verify `rate_limit_event` events appear in the stream output with `status: "allowed"`.

- [ ] **Step 8: Final commit**

```bash
git add .
git commit -m "chore: end-to-end verification complete — prototype working"
```
