# Claude Chatbot — CLAUDE.md

Personal macOS desktop chatbot app using Electron + React. Spawns the `claude` CLI as a subprocess for AI responses. Stores multi-conversation history in local JSON files.

## Dev Commands

Requires two terminals running simultaneously:

```bash
# Terminal 1 — Vite dev server (renderer)
npm run dev:renderer

# Terminal 2 — Electron app
NODE_ENV=development npm run dev:electron

# Production build
npm run build
```

## Architecture

The app has two processes that communicate via IPC:

- **Main process** (`electron/`) — Node.js. Owns all file I/O, Claude CLI subprocess spawning, and IPC handler registration. Never touches the DOM.
- **Renderer process** (`src/`) — React + Vite. Owns all UI state. Never accesses the filesystem or spawns processes directly.
- **Bridge** — `electron/preload.js` exposes `window.api` to the renderer via `contextBridge`.

## Key Files

| File | Responsibility |
| --- | --- |
| `electron/main.js` | App lifecycle, BrowserWindow creation |
| `electron/preload.js` | `window.api` IPC bridge |
| `electron/ipc.js` | All `ipcMain.handle` registrations |
| `electron/storage.js` | Read/write conversation JSON files and index |
| `electron/claude.js` | CLI path resolution, message subprocess, summary subprocess |
| `src/App.jsx` | Root state: conversation list, selected, streaming |
| `src/components/Sidebar.jsx` | Conversation list + New button |
| `src/components/TopBar.jsx` | Conversation name, Rename, Delete |
| `src/components/ChatArea.jsx` | Message history + streaming display (react-markdown) |
| `src/components/InputBar.jsx` | Textarea, Send, IME-safe Enter handling |

## Claude CLI Invocation

Each user message spawns a fresh subprocess:

```bash
claude -p --output-format stream-json --tools "" --disable-slash-commands --setting-sources project,local [--system-prompt "Previous context: <summary>\n\nConversation so far:\n<history>"]
```

Key flags:

- `--tools ""` — disables tool definitions (~59% token reduction)
- `--disable-slash-commands` — prevents skill invocation in subprocess
- `--setting-sources project,local` — skips user-level hooks (prevents superpowers preamble)
- `--system-prompt` — injects prior session summary + current session history for context

**Do NOT use `--bare`** — it disables keychain/OAuth auth and breaks subscription login.

## Data Storage

Conversations live in `~/.claude-chatbot/conversations/`:

- `<uuid>.json` — full conversation (messages, summary, name, timestamps)
- `index.json` — lightweight list for sidebar (id, name, updatedAt), sorted by most recent

Timestamps are UTC in storage, displayed as local time in UI.

## Message Send Flow

1. Renderer calls `window.api.sendMessage(id, message, summary)`
2. Main process loads conversation history from disk
3. Spawns `claude` subprocess with history in `--system-prompt`
4. Streams `assistant` event chunks back via `stream:chunk` IPC events
5. On `result` event: saves authoritative response to disk, emits `stream:end`
6. Renderer reloads conversation from disk to update UI
