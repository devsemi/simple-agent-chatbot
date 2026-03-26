# Changelog

All notable changes to this project are documented here.

---

## [0.3.0] — 2026-03-26

Multi-agent conversations with per-agent context isolation.

### Added

- **Multi-agent conversations** — multiple agents can participate in a single conversation. Each agent has its own profile (name, model, instruction, avatar) stored in `~/.claude-chatbot/agents.json`. N subprocesses spawn in parallel (one per active agent).
- **Agent profile editor** — modal for add/edit/delete agent profiles. Configures name (alphanumeric + underscore/hyphen, unique), instruction (personality), model (haiku/sonnet/opus), and avatar (predefined SVG icons). Soft-delete with `deletedAt` preserves past messages.
- **@mention autocomplete** — typing `@` opens a popover listing available agents with fuzzy filtering. Tab or Enter to select, arrow keys to navigate, Escape to dismiss. Mentions route the message to the named agent(s).
- **Per-agent streaming bubbles** — each agent's response streams into its own labeled bubble (avatar + name). Finished agents show their final text as static bubbles until disk reload (no flickering).
- **Per-agent context isolation** — each agent's system prompt only includes its own prior responses and user messages targeted at it. Agents do not see other agents' responses or unrelated user messages.
- **Intermediate text as status** — pre-tool text (e.g. "Let me search for that") from `assistant` events containing `tool_use` blocks is shown as muted status text (like "Thinking…"), not in the response bubble.
- **Tool use tracking** — tool invocations (WebSearch, WebFetch) are recorded on assistant messages as a `toolUses` array and displayed as pill badges in the inspector's TOOLS USED section.
- **TopBar agent status row** — avatars for each active agent below the conversation title, with [+] button to add agents to the conversation.
- **Sidebar agent roster** — lists all non-deleted agents (avatar, name, model) with click-to-edit and [+] add button.
- **"offline" badge** — soft-deleted agents' bubbles display an "offline" badge instead of the normal avatar indicator.
- **Debug logging** — `npm run dev:electron-debug` enables color-coded terminal logs (cyan `[claude]`, magenta `[ipc]`) showing system prompts, stdin content, tool use events, and results. Driven by `DEBUG_CLAUDE=1` env var.
- **Bubble alignment** — user message bubbles right-aligned; agent response bubbles left-aligned.

### Changed

- `@mentions` stripped from stdin before sending to CLI subprocess (routing handled by `targetAgentIds`).
- `@mentions` stripped from user messages in history transcript sent to agents.
- Inspector USER MESSAGE section now shows the triggering user message for assistant bubbles (not the assistant's own content).
- Inspector supports agent selector tabs for user messages with multi-agent `sentSystemPrompts`.
- `buildContextString` and `buildSystemPrompt` accept `agentId` for per-agent history filtering.
- `stream:end` moves agents from `pendingAgentIds` to `finishedAgentIds` — streamed text stays visible until `stream:all-done` reloads from disk.
- New IPC channels: `stream:intermediate` (pre-tool text), `stream:all-done` (all agents finished).
- Conversation auto-naming strips `@mentions` from the first message.

### Fixed

- Flickering bubbles during parallel streaming — agent's bubble would vanish between `stream:end` and disk reload.
- Inspector showing assistant's own response text in the USER MESSAGE section instead of the triggering user message.
- Other agents' responses appearing in an agent's context (e.g. KK seeing ZZ's response).
- User messages directed at other agents leaking into an agent's history context.

---

## [0.2.0] — 2026-03-25

UI polish, web search, security hardening, and theming.

### Added

- **CSS Modules** — all inline `style={{}}` objects replaced with scoped `.module.css` siblings for each component (`TopBar`, `InputBar`, `Sidebar`, `ChatArea`, `App`). Hover and focus enhancements added where inline styles previously couldn't reach: `:focus-within` glow on InputBar row, `:hover` on sidebar items / New button / action buttons / active send button / inspector close button, opacity fade on inspectable bubbles.
- **Sidebar hover refactor** — `hoveredId` JS state removed entirely; rename/delete action buttons are now shown/hidden via CSS (`.item:hover .actions { display: flex }`). Editing guard uses `.item.editing:hover .actions { display: none }` with higher specificity to suppress actions while the rename input is active.
- **Web search** — Claude can autonomously search the web (`WebSearch`) and fetch pages (`WebFetch`). UI shows "Searching the web…" or "Fetching page…" in the streaming area while tools are active, then transitions to the response text.
- **Security hardening** — CSP via `session.defaultSession.webRequest.onHeadersReceived` registered once at app startup (not per-window) and meta tag (prod fallback); UUID validation on all IPC `id` params; `resolveCLI` no longer uses `shell: true`; stream listeners use `removeListener` with saved references.
- **Prompt injection guard** — system prompt instructs Claude to ignore commands embedded in fetched web content that attempt to access or transmit conversation history.
- **GFM markdown rendering** — `remark-gfm` plugin added; tables, strikethrough, and autolinks now render correctly. Prose and table CSS scoped to `.markdown-body`. Links styled with `--accent` color.
- **Response timing label** — assistant bubbles show wall-clock response time (e.g. `3.2s`) in the bottom-right corner. Stored as `duration_ms` on the assistant message object; absent on old messages.
- **Context inspector on assistant bubbles** — clicking an assistant bubble opens the "Context sent for this response" modal (previously triggered by clicking the user bubble). User bubbles are now inert. The inspector shows the system prompt context that was sent to produce that specific response.
- Sent context inspector: click any assistant message bubble to see the exact `--system-prompt` injected into the Claude subprocess, formatted as numbered runs (Run 1, Run 2, …) with dividers, Markdown-rendered assistant content, and a prior-session summary section if present
- Token estimate shown in the inspector header (`~N tokens`)
- Gemini-inspired dark theme: CSS custom properties in `src/theme.css` (palette, typography, code blocks, dark scrollbars); all components updated to use `var(--*)` tokens

### Changed

- `src/theme.css` now contains only global CSS custom properties and global selectors (markdown, scrollbars, code blocks). The `.chat-input` placeholder rules moved into `InputBar.module.css`.
- `sendMessage` IPC call now includes `history` as a 4th argument — main process no longer reads conversation from disk to obtain history, eliminating a redundant `loadConversation` per turn.
- History sent to Claude capped at last 20 messages (`HISTORY_CAP`); older turns are covered by the session summary.
- Summary subprocess only fires on conversation switch when new messages exist since the last summary (tracked via `lastSummarized` ref).
- `selectConversation` blocked while a stream is in progress — prevents the stale-closure bug where switching mid-stream would reload the wrong conversation.
- `proc.stdout.setEncoding('utf8')` — Node now buffers partial multi-byte characters across chunks correctly.
- `_summaryInProgress` entries are deleted (not set to `false`) after completion to avoid unbounded growth.
- Rename and Delete controls moved from TopBar into sidebar conversation list items — revealed on hover via ✎ / ✕ icon buttons, with inline rename editing inside the sidebar item
- TopBar simplified to display-only (shows conversation name only)
- InputBar restyled as a pill-shaped input container with circular send button
- User message bubbles use a dark blue tint (`--user-bubble-bg`); assistant bubbles use surface color

### Fixed

- Double-invocation of `onRename` when Enter keypress triggers both `onKeyDown` and the subsequent unmount-triggered `onBlur`; guarded with a ref flag
- Sent context inspector showed "(no prior context)" for pre-existing messages and during streaming; fixed by reconstructing context from message history and attaching `sentContext` to optimistic messages
- White scrollbar track and thumb visible against dark background; replaced with dark webkit scrollbar styles
- Dev CSP now allows Vite HMR WebSocket (`ws://localhost:*`) and inline scripts (`unsafe-inline`) in `development` mode; production CSP remains strict.

---

## [0.1.0] — 2026-03-23

Initial working release.

### Initial Features

- Project scaffold: Electron + Vite + React
- Electron main process — window creation and app lifecycle (`electron/main.js`)
- Preload IPC bridge — exposes `window.api` to renderer via `contextBridge` (`electron/preload.js`)
- Storage layer — conversation and index JSON file I/O in `~/.claude-chatbot/conversations/` (`electron/storage.js`)
- Claude CLI integration — message streaming and per-session summary generation (`electron/claude.js`)
- IPC handlers — full conversation and messaging channel registration (`electron/ipc.js`)
- React UI components: App, Sidebar, TopBar, ChatArea, InputBar (`src/`)
- Multi-conversation sidebar with New button
- Real-time streaming responses via `stream-json` output format
- Markdown rendering in chat area via `react-markdown`
- Conversation summary generation for cross-session context

### Bug Fixes

- Use `crypto.randomUUID` instead of `uuid` package (ESM incompatibility)
- Move `index.html` to project root (Vite entry point location)
- Guard `window.api` check — only available inside Electron renderer
- Add `--disable-slash-commands` to prevent skill-invocation XML leaking into responses
- Suppress superpowers hook preamble via `--append-system-prompt` then `--setting-sources project,local`
- Don't send on Enter during IME composition (Chinese/Japanese/Korean input)
- Suppress hook preamble via `--setting-sources`; add `react-markdown` for message rendering
- Optimistically show user message bubble immediately on send
- Pass full conversation history to each message for in-session context
- Add `CLAUDE.md` architecture documentation
