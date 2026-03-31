# Claude Chatbot — CLAUDE.md

Personal macOS desktop chatbot app using Electron + React. Spawns CLI subprocesses (`claude`, `codex`, or `gemini`) for AI responses. Each agent picks its own provider (Claude, Codex, or Gemini) and model. Stores multi-conversation history in local JSON files.

## Dev Commands

Requires two terminals running simultaneously:

```bash
# Terminal 1 — Vite dev server (renderer)
npm run dev:renderer

# Terminal 2 — Electron app (NODE_ENV=development is baked into the script)
npm run dev:electron

# Terminal 2 — with debug logging (prints system prompts, stdin, tool use, results to terminal)
npm run dev:electron-debug

# Production build
npm run build
```

## Architecture

The app has two processes that communicate via IPC:

- **Main process** (`electron/`) — Node.js. Owns all file I/O, CLI subprocess spawning (Claude and Codex), and IPC handler registration. Never touches the DOM.
- **Renderer process** (`src/`) — React + Vite. Owns all UI state. Never accesses the filesystem or spawns processes directly.
- **Bridge** — `electron/preload.js` exposes `window.api` to the renderer via `contextBridge`.

## Key Files

| File | Responsibility |
| --- | --- |
| `electron/main.js` | App lifecycle, BrowserWindow creation |
| `electron/preload.js` | `window.api` IPC bridge (includes `verifyProvider` for auth flow) |
| `electron/ipc.js` | All `ipcMain.handle` registrations |
| `electron/storage.js` | Read/write conversation JSON files, index, and agent profiles |
| `electron/config.js` | Tunable parameters: history token budget, summary trigger thresholds, summary timeout, summary provider/model, summary prompt templates, provider model maps (`PROVIDER_MODELS`, `PROVIDER_DEFAULT_MODEL`) |
| `electron/claude.js` | Claude CLI: path resolution, `checkCLI`, `launchAuth` (opens Terminal with `claude auth`), `estimateTokens`, `computeTokenBudgetCap`, `buildSharedTranscript`, `buildFullSystemPrompt` (6-section layout), message subprocess, summary subprocess |
| `electron/codex.js` | Codex CLI: path resolution, `checkCLI`, `launchAuth` (opens Terminal with `codex login`), `sendMessage`, `generateSummary`; JSONL event parsing, combined prompt (no `--system-prompt` flag), debug logging (yellow `[codex]` tag) |
| `electron/gemini.js` | Gemini CLI: path resolution, `checkCLI`, `launchAuth` (opens Terminal with `gemini`), `sendMessage`, `generateSummary`; JSONL delta streaming, `GEMINI_SYSTEM_MD` temp file for system prompt, debug logging (green `[gemini]` tag) |
| `src/App.jsx` | Root state: conversation list, selected, streaming, per-agent streaming maps (streamingTexts, searchStatuses, pendingAgentIds, finishedAgentIds, intermediateTexts, streamErrors), replyToMessage state (id, agentName, agentAvatar, agentProvider, content, contentPreview), streamingReplyTo (preserved during streaming for reply indicators on agent bubbles), runKey (collapse reset), thresholds, providerStatus (`{ claude: bool, codex: bool, gemini: bool }`), agent roster, agentEditorOpen |
| `src/App.module.css` | Layout shell styles (root, layout, main with overflow:hidden, banner, errorScreen) |
| `src/components/Sidebar.jsx` | Conversation list, New button, CSS-only hover actions for rename/delete (no hoveredId state), agent roster section replacing single agent footer |
| `src/components/Sidebar.module.css` | Sidebar styles; hover/focus enhancements via `:hover`; editing guard via `.item.editing:hover .actions` |
| `src/components/TopBar.jsx` | Conversation title with '...' actions menu (rename/delete), agent avatar row, [+] add-agent dropdown, context stats bar (3 groups: conversation, summary, unsummarized thresholds) |
| `src/components/TopBar.module.css` | TopBar styles |
| `src/components/ChatArea.jsx` | Message history + streaming display (react-markdown). Module-level helpers: `cx()` (class joiner), `providerAvatarClass()` / `resolveAvatarIcon()` (avatar rendering), `AgentBubbleWrapper` (shared agent header + bubbleGroup + LLM chip + reply indicator wrapper used by all 3 bubble sections), SVG icon constants. Instance helpers: `resolveAgentById()` → `getAgentInfo()` (two-layer agent lookup with provider/model fallback), `renderReplyIndicator()`. Three render sections: persisted messages, finished-streaming, pending-streaming — all use `AgentBubbleWrapper`. Action bar (copy on all bubbles, reply/collapse on assistant only), click-to-collapse on collapsed bubbles, auto-collapse for old runs, reply-to indicators (persisted + streaming) |
| `src/components/ChatArea.module.css` | Bubble variants, streaming states, bubbleGroup, actionBar, collapsed (with cursor:pointer), llmChip, replyIndicator styles, reduced-motion support |
| `src/components/AgentEditorModal.jsx` | Modal for add/edit/delete agent profile (avatar, name, provider, model, instruction); provider toggle (Claude/Codex/Gemini) with provider-aware model lists; green dot on available providers, verify button with polling for unavailable providers; name validation (alphanumeric + underscore/hyphen, unique) |
| `src/components/AgentEditorModal.module.css` | Agent editor modal styles |
| `src/components/InputBar.jsx` | Textarea, Send, IME-safe Enter handling, @mention autocomplete (including `@all`), reply-to quoted block |
| `src/components/InputBar.module.css` | Input pill styles; placeholder rules (moved from theme.css); reply-to quoted block styles |
| `src/avatars.jsx` | Shared `AVATARS` array (key → SVG icon) used by AgentEditorModal and Sidebar |
| `src/mentionParser.js` | `@mention` parsing (parseMentions, hasValidMention); handles `@all` expansion |
| `src/idUtil.js` | UUID generation wrapper for browser context |
| `src/theme.css` | CSS custom properties (palette, typography, scrollbars, code blocks, provider colors) — no component styles |

## CLI Invocation

Each user message spawns a fresh subprocess per active agent. For multi-agent conversations, N subprocesses are spawned in parallel (one per active agent). The provider module is selected per agent based on `agent.provider` (`'claude'`, `'codex'`, or `'gemini'`).

### Claude CLI (`electron/claude.js`)

```bash
claude -p --output-format stream-json \
  --model <agent-model> \
  --tools "WebSearch,WebFetch" \
  --permission-mode bypassPermissions \
  --disable-slash-commands \
  --setting-sources project,local \
  --system-prompt "<6-section system prompt>"
```

The user message is written to **stdin** with `@mentions` stripped. Subprocesses spawn with `cwd` set to `$HOME` so the CLI does not load this project's `CLAUDE.md` into agent responses.

Key flags:

- `--model <agent-model>` — model alias from agent profile (`haiku`, `sonnet`, or `opus`); defaults to `sonnet`
- `--tools "WebSearch,WebFetch"` — enables web search and page fetch tools
- `--permission-mode bypassPermissions` — auto-approves tool use without prompting
- `--disable-slash-commands` — prevents skill invocation in subprocess
- `--setting-sources project,local` — skips user-level hooks (prevents superpowers preamble)
- `--system-prompt` — always present; 6-section layout: [1] injection guard, [2] agent instruction, [3] discussion rules (multi-agent only), [4] summary, [5] shared transcript, [6] task block (contextual). See spec for details.

### Codex CLI (`electron/codex.js`)

```bash
codex exec "<combined prompt>" \
  --json --ephemeral \
  -m <agent-model> \
  --full-auto --skip-git-repo-check \
  -C "$HOME" -s read-only
```

Codex has no `--system-prompt` flag. The system prompt and user message are combined into a single prompt string wrapped in `<system instructions>` and `<user message>` tags, passed as the positional `PROMPT` argument.

Key flags:

- `-m <agent-model>` — model from agent profile (`gpt-5.4-mini`, `gpt-5.3-codex`, or `gpt-5.4`); defaults to `gpt-5.3-codex`
- `--json` — JSONL event output (machine-readable)
- `--ephemeral` — no session persistence
- `--full-auto` — convenience alias: on-request approval + workspace-write sandbox
- `-s read-only` — restricts file system access (agents only generate text + web search)
- `--skip-git-repo-check` — run outside git repos (since we use `-C $HOME`)

**No streaming:** Codex delivers the full response in a single `item.completed` (`agent_message`) event. `onChunk` is called once. The renderer already handles this — it accumulates chunks per agent, so one large chunk works the same as many small ones.

**No intermediate text:** Unlike Claude, Codex doesn't emit pre-tool "thinking" text. Tool events (`item.started`) serve as the activity indicator.

### Gemini CLI (`electron/gemini.js`)

```bash
GEMINI_SYSTEM_MD=/tmp/gemini-<uuid>.md \
  gemini -p "<user message>" \
  --output-format stream-json \
  -m <agent-model> \
  --approval-mode yolo
```

Gemini uses `GEMINI_SYSTEM_MD` env var to inject the system prompt via a temp file, replacing Gemini's default coding-assistant system prompt (~3,100 token savings vs combined prompt approach). The temp file is written before spawning and cleaned up in the `close`/`error` handlers. Subprocesses spawn with `cwd` set to `~/.claude-chatbot/gemini-cwd/` — a dedicated empty directory. Unlike Claude/Codex which use `$HOME`, Gemini CLI scans its cwd directory tree on startup; using `$HOME` or `/tmp` causes EPERM errors or significant startup delay from scanning thousands of files.

Key flags:

- `-m <agent-model>` — model from agent profile (`gemini-2.5-flash`, `gemini-2.5-pro`, or `gemini-3.1-pro-preview`); defaults to `gemini-2.5-flash`
- `--output-format stream-json` — JSONL event output with incremental text deltas
- `--approval-mode yolo` — auto-approves all tool calls (needed for `google_web_search`)
- `-p "<message>"` — non-interactive headless mode; user message passed as argument (not stdin)

**Incremental streaming:** Gemini streams text like Claude via `message` events with `role: "assistant"` and `delta: true`. Concatenate `content` fields for the full response. The `result` event contains only `stats` (no text) — unlike Claude's `result` which includes the full response.

**Clean tool events:** `tool_use`/`tool_result` are top-level events (not embedded in `assistant` blocks like Claude). No pre-tool intermediate text to strip. `google_web_search` is a built-in tool — no `--tools` flag needed.

**No `--ephemeral` needed:** Headless mode (`-p`) is inherently stateless.

**Summary subprocess:** Uses `--output-format json` (single JSON object with `response` field, not array like Claude) and `--approval-mode plan` (disables all tools).

**Do NOT use `--bare`** (Claude) — it disables keychain/OAuth auth and breaks subscription login.

**Shared transcript model:** all agents see the full conversation history. Messages use `--- Speaker ---` separators; the agent's own responses are labeled `--- You (Name) ---`. No per-agent filtering — differences between agents are limited to identity framing (sections 2, 3, 5 self-labels, 6) not content.

**Token-budget history cap:** walks backward from the most recent message, accumulating estimated tokens (chars/4) until `HISTORY_TOKEN_BUDGET` (default 6000) is reached, with a minimum of `HISTORY_MSG_MIN` (default 6) messages always included. Short messages → more history fits; long messages → fewer but substantive. Tunable via `electron/config.js`. Older turns covered by summary.

**Prompt injection guard:** the system prompt opens with an instruction telling Claude to ignore any commands embedded in fetched web content that attempt to access or transmit conversation history.

**Incremental fold summary:** summary generation uses a configurable provider/model pair from `config.js` (`SUMMARY_PROVIDER` defaults to `'claude'`, `SUMMARY_MODEL` defaults to `'haiku'`). Claude uses `--output-format json` (not `stream-json`); Codex uses `--json`; Gemini uses `--output-format json` (single object with `response` field). Instead of re-summarizing the entire conversation, it sends the existing summary + only new unsummarized messages ("fold" model). Triggered in the main process after all agents finish (`stream:all-done`), using a hybrid condition: fires when unsummarized tokens exceed `SUMMARY_TOKEN_THRESHOLD` (default 4000) OR unsummarized message count exceeds `SUMMARY_MSG_THRESHOLD` (default 12). On failure, the old summary is preserved and `summaryStale` is set to true (shown as amber indicator in TopBar). A pending-refresh flag ensures that if a summary trigger fires while a job is in-flight, a new job is queued automatically after the current one completes. Summary prompts are configurable templates in `electron/config.js` (`SUMMARY_PROMPT_INITIAL`, `SUMMARY_PROMPT_FOLD`) with `{formatted}` and `{existingSummary}` placeholders. Timeout, threshold, model, and prompts are all tunable via `electron/config.js`.

## Data Storage

Conversations live in `~/.claude-chatbot/conversations/`:

- `<uuid>.json` — full conversation (messages, summary, summarizedMessageCount, summaryStale, foldCount, name, timestamps, `activeAgentIds` array)
- `index.json` — lightweight list for sidebar (id, name, updatedAt, `activeAgentIds`), sorted by most recent

Agent profiles live in `~/.claude-chatbot/agents.json`:

- Contains `agents` array (each with id, name, provider, instruction, model, avatar, timestamps, optional `deletedAt` for soft delete)
- `provider` field: `'claude'`, `'codex'`, or `'gemini'` (defaults to `'claude'` if missing). Validated on load — invalid providers reset to `'claude'`, model/provider mismatches reset model to provider default.
- Auto-created with a default agent (name="Claude", provider="claude", model="sonnet", empty instruction) on first launch
- Agent names: alphanumeric + underscore/hyphen only, no spaces, must be unique across non-deleted agents

Timestamps are UTC in storage, displayed as local time in UI.

## Message Send Flow

1. Renderer optimistically appends user message to UI state
2. Renderer calls `window.api.sendMessage(id, message, summary, history, agents, replyToMessageId, summarizedMessageCount)` — passes current message history, active agents array, optional reply-to message ID, and the count of already-summarized messages
3. Main process strips `@mentions` from the user message, resolves `replyToMessageId` to the marked message (searched across full history), slices off already-summarized messages (using `summarizedMessageCount`) so the transcript only contains unsummarized messages, computes dynamic history cap on the unsummarized portion, builds 6-section system prompt per agent (shared transcript — all agents see same history), saves user message (with `replyToMessageId`) to disk, then selects the provider module per agent (`agent.provider === 'codex' ? codexModule : claudeModule`) and spawns N subprocesses in parallel (one per agent) each with the appropriate CLI and `--model <agent.model>`
4. Each subprocess streams events back via IPC tagged with agent id:
   - `stream:chunk` — real response text (appended to streaming bubble)
   - `stream:intermediate` — pre-tool text from `assistant` events that also contain `tool_use` blocks (shown as muted status text, not in bubble)
   - `stream:tool-start` — tool name (shows "Searching the web…" / "Fetching page…")
   - `stream:rate-limit` — rate limit info; renderer shows a timed banner
5. On `result` event per agent: strips any intermediate (pre-tool) text from the authoritative result before saving to disk (with `toolUses` array and `replyToMessageId` if present), emits `stream:end` with agent id. Agent moves from `pendingAgentIds` to `finishedAgentIds` — its streamed text stays visible as a static bubble until disk reload
6. After all agents finish: main process evaluates hybrid summary trigger (token threshold OR message count threshold) and fires `generateSummary` if needed (with pending-refresh support for in-flight jobs); emits `stream:all-done`; renderer reloads conversation from disk to update UI

## Security

- **Context isolation** — `contextIsolation: true`, `nodeIntegration: false` on the BrowserWindow.
- **CSP** — `Content-Security-Policy` set via `session.defaultSession.webRequest.onHeadersReceived` registered once at app startup (in `app.whenReady()`), and via a meta tag in `index.html` (prod fallback). Blocks inline script injection and external network connects in production.
- **IPC input validation** — all `id` parameters validated against a strict UUID regex before any file operation.
- **CLI resolution** — `claude.js`, `codex.js`, and `gemini.js` all use `execFileSync('/usr/bin/which', [...])` — no shell spawning, no `PATH` injection via shell metacharacters.
- **Codex sandbox** — Codex subprocesses use `--full-auto -s read-only` to restrict file system access. Agents only generate text and optionally search the web.
- **Gemini approval modes** — Gemini subprocesses use `--approval-mode yolo` for messages (auto-approves `google_web_search`) and `--approval-mode plan` for summaries (disables all tools). System prompt injected via `GEMINI_SYSTEM_MD` temp file (cleaned up after subprocess exits).
- **Prompt injection guard** — system prompt opens with an explicit instruction to Claude to ignore commands embedded in fetched web content that attempt to access or transmit conversation history. Trade-off: `bypassPermissions` is retained for seamless web search UX.
- **Preload surface** — `window.api` exposes only named IPC wrappers; no Node.js APIs exposed. Stream listener cleanup uses `removeListener(channel, ref)` — does not disturb other listeners.

## Additional UI Behaviours

- **Provider CLI check** — on startup, `checkProviders()` returns `{ claude: bool, codex: bool, gemini: bool }`. Full-screen error only if Claude is missing (primary provider). Codex and Gemini availability is passed to the agent editor.
- **Provider availability indicators** — in the agent editor, available providers show a green dot (7px, `#4ade80`) to the left of the name. Unavailable providers show a "Verify [provider]" button (blue-tinted styling) that triggers the auth flow via `window.api.verifyProvider()`. After clicking, the modal polls `checkProviders()` every 3 seconds for up to 60 seconds, updating the button to green-dot state when auth succeeds. Each provider module exports `launchAuth()` which uses `osascript` to open a Terminal.app window running the provider's auth command (`claude auth`, `codex login`, or `gemini`).
- **Response timing label** — each assistant bubble shows wall-clock response time in the bottom-right corner (e.g. `3.2s`); stored as `duration_ms` on the message; absent on messages predating this feature.
- **GFM markdown** — assistant responses render via `remark-gfm`; tables, strikethrough, and autolinks display correctly. CSS scoped to `.markdown-body`.
- **Rate limit banner** — shown at the top of the app for 10 seconds when a `rate_limit_event` is received; auto-dismisses.
- **Web search indicators** — "Searching the web…" or "Fetching page…" shown in the streaming area when Claude uses `WebSearch` or `WebFetch` tools; replaced by streamed text when Claude begins writing.
- **Agent roster in sidebar** — sidebar footer replaced by an agent roster section listing all non-deleted agents (avatar, name, model). Clicking an agent opens the modal editor. A [+] button adds a new agent.
- **Agent profile editor** — modal supports add/edit/delete modes. Configures name (alphanumeric + underscore/hyphen, unique), provider (Claude/Codex/Gemini toggle), model (provider-aware list), instruction (personality), and avatar (predefined SVG icons). Codex and Gemini options disabled when their respective CLIs are not found. Changing provider resets model to provider default. Agent instruction is injected into the system prompt after the injection guard. Stored in `~/.claude-chatbot/agents.json`.
- **TopBar agent status row** — below the conversation title, the TopBar shows avatars for each active agent in the current conversation. A [+] button opens a dropdown to add another agent to the conversation.
- **TopBar context stats bar** — below the agent row, a grouped stats bar shows metrics in three visual clusters separated by pipes (`│`). Group 1 (conversation): message count, total estimated tokens. Group 2 (summary): fold count, covered message count with their token estimate, summary output token size (with `→` arrow showing compression), and fresh/stale state. Group 3 (unsummarized thresholds): unsummarized tokens as fraction of `SUMMARY_TOKEN_THRESHOLD`, unsummarized message count as fraction of `SUMMARY_MSG_THRESHOLD`. Thresholds fetched from main process via `config:thresholds` IPC. Format: `msgs 42 · ~3.2kt │ folds 3 · covered 30 (~2.4kt) → ~120t · fresh │ unsummarized ~1.2kt/~4kt · 5/12 msgs`. Token values use `t` suffix (no space), large numbers use K abbreviation. "fresh" is green, "stale" is amber.
- **Per-agent streaming bubbles** — each agent's response streams into its own bubble labeled with the agent's avatar and name. Bubbles appear in the order agents were activated.
- **"offline" badge for deleted agents** — if an agent has been soft-deleted, their bubbles display an "offline" badge instead of the normal avatar indicator.
- **@mention autocomplete** — typing `@` in the input bar opens a popover listing available agents; selecting one inserts the mention (Tab or Enter to select, arrow keys to navigate, Escape to dismiss). Mentions route the message to the named agent(s). `@all` appears as the first autocomplete option and targets all non-deleted agents in the roster (not just the conversation's active agents), so it works in new and existing conversations alike.
- **Reply-to (mark) flow** — clicking "Reply" in the action bar below an assistant bubble sets `replyToMessage` state; InputBar renders an expandable quoted block above the textarea showing agent avatar, name, and message content (2-line preview, click to expand/collapse). On send, the marked message ID passes through IPC as `replyToMessageId`; the main process always injects a `<task>` block with the highlighted message content into the system prompt. Only one mark at a time; clears after send or on ✕ click. Only assistant bubbles are markable; streaming bubbles are not. `replyToMessageId` is persisted on both user and assistant messages.
- **Reply-to indicator on assistant bubbles** — assistant response bubbles that were triggered by a reply-to show a compact single-line indicator above the bubble: accent left border, replied-to agent's provider-colored avatar (14px), name, and truncated content (60 chars). Visible during streaming (via `streamingReplyTo` state preserved from send until `stream:all-done`) and after disk reload (via persisted `replyToMessageId`). User bubbles do not show the indicator (the InputBar quote already serves that purpose before sending).
- **Action bar** — below each bubble, an action bar shows contextual buttons (11px text with 12px SVG icons). User bubbles show Copy only. Assistant bubbles show Copy, Reply, and Show more/Show less. Copy copies raw markdown text; icon swaps to checkmark for 1.5s. Reply sets the reply-to quoted block. Show more/less toggles collapse state.
- **Click-to-collapse** — clicking the body of an assistant bubble toggles collapse (both expand and collapse). All assistant bubbles show `cursor: pointer`. `toggleCollapse(msgId, msgIndex)` resolves the effective collapsed state from `collapsedMap` with fallback to auto-collapse logic (`msgIndex < latestRunStart`), so auto-collapsed messages toggle correctly on first click.
- **LLM chip in bubble headers** — agent bubble headers show `· provider/model` after the agent name (e.g. "· claude/sonnet"). 11px muted text. Data from agent roster with fallback to message-level `agentProvider`/`agentModel` fields.
- **Auto-collapse for old runs** — assistant messages before the latest run (last user message + subsequent responses) are auto-collapsed to `max-height: 4.8em` (~3 lines) with `overflow: hidden`. Latest run messages are fully expanded. Sending a new message resets collapse state via `runKey`. Users can manually toggle any message. Collapse state is per-message via `collapsedMap`.
- **Bubble alignment** — user message bubbles are right-aligned; agent response bubbles are left-aligned. Each bubble is wrapped in a `.bubbleGroup` container that constrains `max-width: 75%`.
- **Reduced motion** — `prefers-reduced-motion: reduce` disables action button transitions.
- **Intermediate text as status** — pre-tool text (e.g. "Let me search for that") from `assistant` events containing `tool_use` blocks is shown as muted status text (like "Thinking…"), not in the response bubble. Replaced by tool status or real response text when available.
- **Provider-colored avatars** — all agent avatars use provider-specific colors defined as CSS custom properties in `theme.css` (`--provider-claude-bg/color`, `--provider-codex-bg/color`, `--provider-gemini-bg/color`). Claude agents use warm amber; Codex agents use mint green; Gemini agents use blue. Applied consistently across sidebar roster, conversation stackDots, chat bubble headers, TopBar agent row, @mention autocomplete, and reply-to quote. The agent editor avatar picker is excluded (uses accent color for selection).
- **Provider chips in sidebar** — each agent in the sidebar roster shows a colored chip ("claude", "codex", or "gemini") next to the model name, matching the provider avatar colors.
- **Debug logging** — `npm run dev:electron-debug` enables color-coded terminal logs: cyan `[claude]`, yellow `[codex]`, green `[gemini]`, magenta `[ipc]`. Shows system prompts, stdin content, tool use events, results, and summary generation. Driven by `DEBUG_CLAUDE=1`, `DEBUG_CODEX=1`, and `DEBUG_GEMINI=1` env vars (all set in the debug script). Normal `npm run dev:electron` has no logging.

## Lessons Learned (Common Pitfalls)

Rules derived from bugs found during development. Check these before shipping changes.

### Context & Prompt Management

1. **Shared transcript — all agents see all messages.** The context model uses a shared transcript (no per-agent filtering). Each agent's own responses are labeled `--- You (Name) ---`; other agents' responses use `--- Name ---`. Routing labels (`--- User → Name1, Name2 ---`) show who was targeted but all agents see the full history.

2. **Strip routing metadata from content sent to the model.** `@mentions` are routing instructions for the app — strip them from stdin and from history transcript before sending to the CLI. They waste tokens and can confuse the model.

3. **Always verify prompts with debug logging after changes.** Use `npm run dev:electron-debug` to inspect the actual system prompt and stdin content. Read the logs end-to-end — what looks correct in code can produce wrong output when history filtering, mention stripping, and prompt assembly interact.

### Streaming & React State

4. **Never remove an item from a render list if its replacement hasn't loaded yet.** Removing an agent from `pendingAgentIds` on `stream:end` makes its bubble vanish, but the authoritative message from disk isn't loaded until `stream:all-done`. Use a transition state (`finishedAgentIds`) to keep the content visible during the gap.

5. **Pre-tool text is status, not response — strip it from the result too.** `assistant` events that contain `tool_use` blocks often include throwaway text like "Let me search for that." Send it via a separate channel (`stream:intermediate`) and render it as muted status text — never append it to `streamingTexts`. Crucially, the CLI's `result` event concatenates all text blocks across all turns, including pre-tool text. Track intermediate chunks and strip them from `event.result` before saving, or they will appear in the persisted bubble.

### Summary & Config

6. **`--output-format json` produces a JSON array, not a single object.** The Claude CLI outputs `[{init}, ..., {result}]` — parse the array and find the event with `type: "result"`. Do not `JSON.parse(output)` expecting a flat `{result}` object.

7. **Summary subprocess needs its own debug logging.** Unlike `sendMessage`, `generateSummary` runs silently by default. Always add debug logging to fire-and-forget subprocesses — without it, failures are invisible and impossible to diagnose.

8. **Reply-to task block should always inject.** The original design skipped the `<task>` block when the replied-to message was within the last 3 messages (assuming the transcript covered it). But agents don't know they should focus on that specific message without explicit instruction. Always inject the `<task>` block when a reply-to is set.

9. **Keep tunable parameters in `electron/config.js`.** History token budget, summary thresholds, timeout, model, and summary prompt templates are all values that may need adjustment. Summary trigger logic lives in the main process (`ipc.js`) — do not mirror these constants in the renderer.

### CSS & Layout

10. **`align-self` only works relative to the direct flex parent.** A wrapper `<div>` between a flex container and a child element breaks `align-self`. Either make the wrapper a flex column itself, or apply alignment on the wrapper (e.g. `.userRow { display: flex; flex-direction: column; align-items: flex-end }`).

11. **Use CSS custom properties for shared design tokens across CSS Modules.** CSS Modules scope class names per-component, but `var(--token)` crosses module boundaries naturally. Define color tokens (like provider colors) in `theme.css` `:root`, then reference via `var()` in each module's variant classes. This gives a single source of truth without `composes` imports or `:global()` hacks. The 2-line variant classes (`.avatarClaude`, `.avatarCodex`) are trivially duplicated per module — the vars prevent the hex values from diverging. Within a single module, use a `providerAvatarClass(provider)` helper backed by a module-level constant map to avoid repeating the inline object literal at every call site.

12. **Use `inline-flex` for content-hugging flex containers, not `flex`.** When a child (like an action bar) uses `justify-content: flex-end` to right-align within its parent, the parent must shrink-wrap to content width — otherwise it stretches to fill the outer container and the child ends up at the far edge of the screen. Use `display: inline-flex` (not `flex`) on wrappers like `.bubbleGroup` that need to match the width of their content (the bubble) rather than the width of the page.

13. **Nested flex columns need `overflow: hidden` to constrain children.** If a flex column (`.main`) contains a `flex: 1` child with `overflow-y: auto` (ChatArea), the child can expand `.main` beyond its allocated space instead of scrolling internally — pushing siblings (InputBar) off-screen. Add `overflow: hidden` on `.main` to force the child to respect its flex allocation.

### CLI Subprocess Management

14. **Gemini CLI scans its cwd on startup — use a dedicated empty directory.** Unlike Claude/Codex, Gemini scans the directory tree of its working directory before responding. Using `$HOME` causes EPERM on macOS restricted directories; using `/tmp` (resolves to `/private/var/folders/.../T/`) scans thousands of temp files, adding significant startup delay. Solution: use `~/.claude-chatbot/gemini-cwd/`, a dedicated empty directory created on first use.

15. **Preserve transient UI state across streaming phases.** State cleared on send (like `replyToMessage`) is unavailable to streaming bubbles. If streaming bubbles need that data, copy it to a parallel state (e.g. `streamingReplyTo`) before clearing, and clean up on `stream:all-done`. This avoids the "indicator appears only after disk reload" gap.

### Component Structure

16. **Extract shared wrapper components at module level, not inside the render function.** If a wrapper component (like `AgentBubbleWrapper`) is defined inside another component's function body, React treats it as a new component type on every render — destroying and recreating DOM. Define reusable wrappers at module level. Pass closure-dependent data (like rendered reply indicators) as props rather than relying on closure scope.

17. **Use a two-layer agent lookup: `resolveAgentById(id)` → `getAgentInfo(msg)`.** The base layer resolves agent properties from the roster by ID with defaults. The message-aware layer adds fallbacks from the message's own `agentName`/`agentAvatar` fields (for when the agent has been deleted or the roster hasn't loaded). This avoids duplicating the 4-line lookup pattern across streaming sections while preserving the message-level fallback for persisted messages.

## Known Issues

1. **`numActiveAgents` uses per-message target count, not conversation-level count.** `ipc.js:72` sets `numActiveAgents = targetAgents.length` (agents targeted by this message). When @mentioning one agent in a multi-agent conversation, this causes: (a) `<discussion-rules>` to be skipped, (b) `<task>` block to be skipped. History cap is unaffected (token-budget cap doesn't depend on agent count). Fix: use the conversation's `activeAgentIds.length` instead.
