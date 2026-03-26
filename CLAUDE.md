# Claude Chatbot — CLAUDE.md

Personal macOS desktop chatbot app using Electron + React. Spawns the `claude` CLI as a subprocess for AI responses. Stores multi-conversation history in local JSON files.

## Dev Commands

Requires two terminals running simultaneously:

```bash
# Terminal 1 — Vite dev server (renderer)
npm run dev:renderer

# Terminal 2 — Electron app (NODE_ENV=development is baked into the script)
npm run dev:electron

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
| `electron/storage.js` | Read/write conversation JSON files, index, and agent profiles |
| `electron/claude.js` | CLI path resolution, message subprocess, summary subprocess |
| `src/App.jsx` | Root state: conversation list, selected, streaming, per-agent streaming maps (streamingTexts, searchStatuses, pendingAgentIds, streamErrors), agent roster, agentEditorOpen |
| `src/App.module.css` | Layout shell styles (root, layout, main, banner, errorScreen) |
| `src/components/Sidebar.jsx` | Conversation list, New button, CSS-only hover actions for rename/delete (no hoveredId state), agent roster section replacing single agent footer |
| `src/components/Sidebar.module.css` | Sidebar styles; hover/focus enhancements via `:hover`; editing guard via `.item.editing:hover .actions` |
| `src/components/TopBar.jsx` | Conversation title with '...' actions menu (rename/delete), agent avatar row, [+] add-agent dropdown |
| `src/components/TopBar.module.css` | TopBar styles |
| `src/components/ChatArea.jsx` | Message history + streaming display (react-markdown), agent-labeled bubbles, per-agent streaming, inspector modal with agent tabs, copy button on assistant bubbles |
| `src/components/ChatArea.module.css` | Bubble variants, streaming/inspectable states, inspector modal styles, copy button styles |
| `src/components/AgentEditorModal.jsx` | Modal for add/edit/delete agent profile (avatar, name, model, instruction); name validation (alphanumeric + underscore/hyphen, unique) |
| `src/components/AgentEditorModal.module.css` | Agent editor modal styles |
| `src/components/InputBar.jsx` | Textarea, Send, IME-safe Enter handling, @mention autocomplete |
| `src/components/InputBar.module.css` | Input pill styles; placeholder rules (moved from theme.css) |
| `src/avatars.jsx` | Shared `AVATARS` array (key → SVG icon) used by AgentEditorModal and Sidebar |
| `src/utils.js` | `buildContextString` — shared context helper for optimistic UI |
| `src/mentionParser.js` | `@mention` parsing (parseMentions, hasValidMention) |
| `src/idUtil.js` | UUID generation wrapper for browser context |
| `src/theme.css` | CSS custom properties (palette, typography, scrollbars, code blocks) — no component styles |

## Claude CLI Invocation

Each user message spawns a fresh subprocess per active agent. For multi-agent conversations, N subprocesses are spawned in parallel (one per active agent):

```bash
claude -p --output-format stream-json \
  --model <agent-model> \
  --tools "WebSearch,WebFetch" \
  --permission-mode bypassPermissions \
  --disable-slash-commands \
  --setting-sources project,local \
  --system-prompt "<injection-guard>\n\n<agent-instruction>\n\nPrevious context: <summary>\n\nConversation so far:\n<last-20-messages>"
```

The user message is written to **stdin**; the prompt is not passed as a CLI argument. Subprocesses spawn with `cwd` set to `$HOME` so the CLI does not load this project's `CLAUDE.md` into agent responses.

Key flags:

- `--model <agent-model>` — model alias from agent profile (`haiku`, `sonnet`, or `opus`); defaults to `sonnet`
- `--tools "WebSearch,WebFetch"` — enables web search and page fetch tools
- `--permission-mode bypassPermissions` — auto-approves tool use without prompting
- `--disable-slash-commands` — prevents skill invocation in subprocess
- `--setting-sources project,local` — skips user-level hooks (prevents superpowers preamble)
- `--system-prompt` — always present; leads with a prompt-injection guard, then optional agent instruction block, then prior session summary + recent history

**History cap:** only the last 20 messages are included in the system prompt (`HISTORY_CAP = 20` in `claude.js`). Older turns are covered by the session summary.

**Prompt injection guard:** the system prompt opens with an instruction telling Claude to ignore any commands embedded in fetched web content that attempt to access or transmit conversation history.

**Do NOT use `--bare`** — it disables keychain/OAuth auth and breaks subscription login.

Summary generation uses `--output-format json` (not `stream-json`) with a 10-second timeout, fire-and-forget.

## Data Storage

Conversations live in `~/.claude-chatbot/conversations/`:

- `<uuid>.json` — full conversation (messages, summary, name, timestamps, `activeAgentIds` array)
- `index.json` — lightweight list for sidebar (id, name, updatedAt, `activeAgentIds`), sorted by most recent

Agent profiles live in `~/.claude-chatbot/agents.json`:

- Contains `agents` array (each with id, name, instruction, model, avatar, timestamps, optional `deletedAt` for soft delete)
- Auto-created with a default agent (name="Claude", model="sonnet", empty instruction) on first launch
- Agent names: alphanumeric + underscore/hyphen only, no spaces, must be unique across non-deleted agents

Timestamps are UTC in storage, displayed as local time in UI.

## Message Send Flow

1. Renderer optimistically appends user message to UI state (with `sentSystemPrompts` map keyed by agent id, one snapshot per active agent)
2. Renderer calls `window.api.sendMessage(id, message, summary, history, agents)` — passes current message history and active agents array (each with name, instruction, model) directly
3. Main process builds `sentSystemPrompt` per agent (injection guard + agent instruction + summary + history), saves user message (with `sentSystemPrompts` map) to disk, then spawns N `claude` subprocesses in parallel (one per agent) each with `--model <agent.model>`
4. Each subprocess streams `assistant` event chunks back via `stream:chunk` IPC events tagged with agent id; `tool_use` blocks emit `stream:tool-start` with the tool name and agent id
5. On `rate_limit_event`: emits `stream:rate-limit`; renderer shows a timed banner
6. On `result` event per agent: saves authoritative assistant response to disk (serialized via per-conversation write queue), emits `stream:end` with agent id
7. After all agents finish: emits `stream:all-done`; renderer reloads conversation from disk to update UI

## Security

- **Context isolation** — `contextIsolation: true`, `nodeIntegration: false` on the BrowserWindow.
- **CSP** — `Content-Security-Policy` set via `session.defaultSession.webRequest.onHeadersReceived` registered once at app startup (in `app.whenReady()`), and via a meta tag in `index.html` (prod fallback). Blocks inline script injection and external network connects in production.
- **IPC input validation** — all `id` parameters validated against a strict UUID regex before any file operation.
- **CLI resolution** — `resolveCLI()` uses `execFileSync('/usr/bin/which', ['claude'])` — no shell spawning, no `PATH` injection via shell metacharacters.
- **Prompt injection guard** — system prompt opens with an explicit instruction to Claude to ignore commands embedded in fetched web content that attempt to access or transmit conversation history. Trade-off: `bypassPermissions` is retained for seamless web search UX.
- **Preload surface** — `window.api` exposes only named IPC wrappers; no Node.js APIs exposed. Stream listener cleanup uses `removeListener(channel, ref)` — does not disturb other listeners.

## Additional UI Behaviours

- **Claude CLI check** — on startup, `checkClaude()` is called; if the CLI is not found, a full-screen error message is shown instead of the app.
- **Sent context inspector** — clicking any assistant message bubble opens a modal with three sections: (1) SYSTEM PROMPT — injection guard + summarized history, displayed as raw monospace text; (2) CONVERSATION SO FAR — prior turns parsed into labeled runs (Run 1, Run 2, …) for readability (display-only, not sent to the LLM); (3) USER MESSAGE — the stdin input that triggered the response. Includes an estimated token count. Falls back to legacy `sentContext` field for old messages. User bubbles are inert. Note: user messages store `sentSystemPrompts` (plural, a map keyed by agent id); assistant messages store `sentSystemPrompt` (singular, the prompt used for that specific agent response). The inspector uses whichever field is present.
- **Response timing label** — each assistant bubble shows wall-clock response time in the bottom-right corner (e.g. `3.2s`); stored as `duration_ms` on the message; absent on messages predating this feature.
- **GFM markdown** — assistant responses render via `remark-gfm`; tables, strikethrough, and autolinks display correctly. CSS scoped to `.markdown-body`.
- **Rate limit banner** — shown at the top of the app for 10 seconds when a `rate_limit_event` is received; auto-dismisses.
- **Web search indicators** — "Searching the web…" or "Fetching page…" shown in the streaming area when Claude uses `WebSearch` or `WebFetch` tools; replaced by streamed text when Claude begins writing.
- **Agent roster in sidebar** — sidebar footer replaced by an agent roster section listing all non-deleted agents (avatar, name, model). Clicking an agent opens the modal editor. A [+] button adds a new agent.
- **Agent profile editor** — modal supports add/edit/delete modes. Configures name (alphanumeric + underscore/hyphen, unique), instruction (personality), model (haiku/sonnet/opus), and avatar (predefined SVG icons). Agent instruction is injected into the system prompt after the injection guard. Stored in `~/.claude-chatbot/agents.json`.
- **TopBar agent status row** — below the conversation title, the TopBar shows avatars for each active agent in the current conversation. A [+] button opens a dropdown to add another agent to the conversation.
- **Per-agent streaming bubbles** — each agent's response streams into its own bubble labeled with the agent's avatar and name. Bubbles appear in the order agents were activated.
- **"offline" badge for deleted agents** — if an agent has been soft-deleted, their bubbles display an "offline" badge instead of the normal avatar indicator.
- **@mention autocomplete** — typing `@` in the input bar opens a popover listing available agents; selecting one inserts the mention. Mentions route the message to the named agent(s).
- **Copy button** — clipboard icon appears on hover in the top-right of assistant message bubbles. Copies raw markdown text. Icon swaps to checkmark for 1.5s after copying. User bubbles have no copy button.
