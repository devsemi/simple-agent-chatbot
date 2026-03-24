# Claude Chatbot — CLAUDE.md

Personal macOS desktop chatbot app using Electron + React. Spawns the `claude` CLI as a subprocess for AI responses. Stores multi-conversation history in local JSON files.

## In-Flight Work

**Web search feature** — spec and plan written, implementation not started.

- Plan: `docs/superpowers/plans/2026-03-24-web-search.md` — 7 tasks, all code spelled out
- Spec: `docs/superpowers/specs/2026-03-24-web-search-design.md`
- To execute: use `superpowers:subagent-driven-development` or `superpowers:executing-plans` skill on the plan above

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
| `src/App.jsx` | Root state: conversation list, selected, streaming, rate-limit banner, claude-found check |
| `src/components/Sidebar.jsx` | Conversation list, New button, hover actions for rename/delete |
| `src/components/TopBar.jsx` | Read-only conversation name display |
| `src/components/ChatArea.jsx` | Message history + streaming display (react-markdown), sent-context inspector modal |
| `src/components/InputBar.jsx` | Textarea, Send, IME-safe Enter handling |
| `src/utils.js` | `buildContextString`, `extractSummary`, `groupIntoRuns` — shared context helpers |
| `src/theme.css` | CSS custom properties (palette, typography, scrollbars, code blocks) |

## Claude CLI Invocation

Each user message spawns a fresh subprocess:

```bash
claude -p --output-format stream-json --tools "" --disable-slash-commands --setting-sources project,local [--system-prompt "Previous context: <summary>\n\nConversation so far:\n<history>"]
```

The user message is written to **stdin**; the prompt is not passed as a CLI argument.

Key flags:

- `--tools ""` — disables tool definitions (~59% token reduction)
- `--disable-slash-commands` — prevents skill invocation in subprocess
- `--setting-sources project,local` — skips user-level hooks (prevents superpowers preamble)
- `--system-prompt` — injects prior session summary + current session history for context

**Do NOT use `--bare`** — it disables keychain/OAuth auth and breaks subscription login.

Summary generation uses `--output-format json` (not `stream-json`) with a 10-second timeout, fire-and-forget.

## Data Storage

Conversations live in `~/.claude-chatbot/conversations/`:

- `<uuid>.json` — full conversation (messages, summary, name, timestamps)
- `index.json` — lightweight list for sidebar (id, name, updatedAt), sorted by most recent

Timestamps are UTC in storage, displayed as local time in UI.

## Message Send Flow

1. Renderer optimistically appends user message to UI state (with `sentContext` snapshot)
2. Renderer calls `window.api.sendMessage(id, message, summary)`
3. Main process builds `sentContext`, saves user message (with `sentContext`) to disk, then spawns `claude` subprocess
4. Streams `assistant` event chunks back via `stream:chunk` IPC events
5. On `rate_limit_event`: emits `stream:rate-limit`; renderer shows a timed banner
6. On `result` event: saves authoritative assistant response to disk, emits `stream:end`
7. Renderer reloads conversation from disk to update UI

## Additional UI Behaviours

- **Claude CLI check** — on startup, `checkClaude()` is called; if the CLI is not found, a full-screen error message is shown instead of the app.
- **Sent context inspector** — clicking any user message bubble opens a modal showing the exact context sent to Claude for that turn (previous session summary + prior conversation runs), with an estimated token count.
- **Rate limit banner** — shown at the top of the app for 10 seconds when a `rate_limit_event` is received; auto-dismisses.
