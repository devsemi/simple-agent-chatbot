# Changelog

All notable changes to this project are documented here.

---

## [1.0.0] — 2026-04-01

Production-ready release with three LLM providers and polished UI.

### Added

- **Gemini CLI integration** — third LLM provider (`electron/gemini.js`). Uses `GEMINI_SYSTEM_MD` temp file for system prompt injection. Streams via `--output-format stream-json` with incremental text deltas. Dedicated empty cwd (`~/.claude-chatbot/gemini-cwd/`) to avoid EPERM and startup scan delays.
- **Provider availability indicators** — agent editor shows green dot on available providers; unavailable providers show a "Verify" button that opens Terminal with the provider's auth command (`claude auth`, `codex login`, `gemini`) and polls until auth succeeds.
- **Provider/model chip** — agent bubble headers show `· provider/model` (e.g. "· claude/sonnet") as muted text.
- **Click-to-collapse** — clicking an assistant bubble body toggles collapse (both expand and collapse). Works with auto-collapse state for first-click correctness.
- **Copy on user bubbles** — copy button added to user message action bar.

### Changed

- Provider-colored avatars applied consistently across all UI surfaces (sidebar, TopBar, chat bubbles, autocomplete, reply-to quote). Claude = warm amber, Codex = mint green, Gemini = blue.
- Provider chips in sidebar roster show colored provider name next to model.

### Fixed

- Clear previous poll interval before starting new verify attempt.
- Click-to-collapse now toggles both ways (was expand-only).
- Exclude already-summarized messages from shared transcript to prevent duplicate context.

---

## [0.6.0] — 2026-03-30

Codex CLI integration and multi-provider architecture.

### Added

- **Codex CLI integration** — second LLM provider (`electron/codex.js`). Uses combined prompt (no `--system-prompt` flag), JSONL event parsing, `--full-auto -s read-only` sandbox. Models: `gpt-5.4-mini`, `gpt-5.3-codex`, `gpt-5.4`.
- **Provider selection in agent editor** — toggle between Claude, Codex, and Gemini per agent. Changing provider resets model to provider default. Unavailable providers are disabled.
- **Provider model maps** — `PROVIDER_MODELS` and `PROVIDER_DEFAULT_MODEL` in `config.js` for per-provider model lists.
- **Debug logging per provider** — color-coded: cyan `[claude]`, yellow `[codex]`, green `[gemini]`, magenta `[ipc]`. Driven by `DEBUG_CLAUDE=1`, `DEBUG_CODEX=1`, `DEBUG_GEMINI=1`.

### Changed

- `sendMessage` in IPC handler selects provider module per agent based on `agent.provider`.
- Agent profile `provider` field validated on load — invalid providers reset to `'claude'`.

---

## [0.5.0] — 2026-03-30

UI/UX improvements: action bar, auto-collapse, reply-to quoted block, context stats thresholds.

### Added

- **Action bar below bubbles** — Copy, Reply, and Show more/Show less buttons (11px text, 12px SVG icons). User bubbles show Copy only.
- **Auto-collapse for old runs** — assistant messages before the latest run auto-collapse to ~3 lines. Manual toggle via click or Show more/less button.
- **Reply-to quoted block** — expandable quote above InputBar textarea showing agent avatar, name, and message content (2-line preview, click to expand).
- **Reply-to indicator on assistant bubbles** — single-line indicator above replied-to responses with provider-colored avatar, name, and truncated content.
- **Context stats thresholds** — unsummarized tokens and message counts shown as fractions of configurable thresholds in the TopBar stats bar.
- **Configurable thresholds IPC** — `config:thresholds` channel exposes summary trigger thresholds to renderer.

### Changed

- Default window size increased to 1400x900.
- `prefers-reduced-motion: reduce` disables action button transitions.

### Fixed

- Action bar appearing on user bubbles (now assistant-only for Reply/Collapse).
- CSS Modules global class scope issue with action bar styles.
- `max-height` used for collapsed bubbles instead of `height` to avoid layout jumps.

---

## [0.4.0] — 2026-03-29

Shared transcript context model, incremental fold summaries, and token-budget history cap.

### Added

- **Shared transcript model** — all agents see the full conversation history with `--- Speaker ---` separators. Agent's own responses labeled `--- You (Name) ---`. Replaces per-agent context isolation.
- **6-section system prompt** — [1] injection guard, [2] agent instruction, [3] discussion rules (multi-agent only), [4] summary, [5] shared transcript, [6] task block (contextual).
- **Incremental fold summary** — instead of re-summarizing the entire conversation, sends existing summary + only new unsummarized messages. Configurable provider/model (`SUMMARY_PROVIDER`, `SUMMARY_MODEL`). Hybrid trigger: token threshold OR message count threshold.
- **Token-budget history cap** — walks backward from most recent message until `HISTORY_TOKEN_BUDGET` (default 6000 tokens) is reached, with `HISTORY_MSG_MIN` (default 6) minimum. Adaptive: short messages get more history.
- **7-metric context stats bar** — TopBar shows conversation metrics in three visual clusters: conversation totals, summary state (fold count, coverage, compression, fresh/stale), and unsummarized progress toward thresholds.
- **`@all` mention** — first option in autocomplete, targets all non-deleted agents in roster.
- **Reply-to task block** — `<task>` block always injected when reply-to is set (no proximity skip).
- **Configurable summary prompts** — `SUMMARY_PROMPT_INITIAL` and `SUMMARY_PROMPT_FOLD` templates in `config.js`.

### Changed

- Per-agent context isolation removed in favor of shared transcript.
- Discussion injection pipeline (`discussion.js`) removed.
- Sent context inspector removed in favor of terminal debug logging.
- Summary generation moved from renderer-triggered to main-process-triggered (after `stream:all-done`).
- `sendMessage` IPC accepts `replyToMessageId` and `summarizedMessageCount`.

### Fixed

- Pre-tool intermediate text stripped from CLI `result` event before saving to disk.
- Empty transcript header and misleading task block on first message.

---

## [0.3.0] — 2026-03-26

Multi-agent conversations with per-agent context isolation.

### Added

- **Multi-agent conversations** — multiple agents can participate in a single conversation. Each agent has its own profile (name, model, instruction, avatar) stored in `~/.claude-chatbot/agents.json`. N subprocesses spawn in parallel (one per active agent).
- **Agent profile editor** — modal for add/edit/delete agent profiles. Configures name (alphanumeric + underscore/hyphen, unique), instruction (personality), model (haiku/sonnet/opus), and avatar (predefined SVG icons). Soft-delete with `deletedAt` preserves past messages.
- **@mention autocomplete** — typing `@` opens a popover listing available agents with fuzzy filtering. Tab or Enter to select, arrow keys to navigate, Escape to dismiss. Mentions route the message to the named agent(s).
- **Per-agent streaming bubbles** — each agent's response streams into its own labeled bubble (avatar + name). Finished agents show their final text as static bubbles until disk reload (no flickering).
- **Intermediate text as status** — pre-tool text from `assistant` events containing `tool_use` blocks is shown as muted status text, not in the response bubble.
- **TopBar agent status row** — avatars for each active agent below the conversation title, with [+] button to add agents.
- **Sidebar agent roster** — lists all non-deleted agents (avatar, name, model) with click-to-edit and [+] add button.
- **"offline" badge** — soft-deleted agents' bubbles display an "offline" badge.
- **Debug logging** — `npm run dev:electron-debug` with color-coded terminal logs.
- **Bubble alignment** — user bubbles right-aligned; agent bubbles left-aligned.

### Changed

- `@mentions` stripped from stdin and history transcript before sending to CLI.
- `stream:end` moves agents from `pendingAgentIds` to `finishedAgentIds` — streamed text stays visible until `stream:all-done`.
- New IPC channels: `stream:intermediate`, `stream:all-done`.

### Fixed

- Flickering bubbles during parallel streaming.
- Other agents' responses leaking into an agent's context.

---

## [0.2.0] — 2026-03-25

UI polish, web search, security hardening, and theming.

### Added

- **CSS Modules** — all inline styles replaced with scoped `.module.css` per component. Unlocked hover/focus states.
- **Web search** — Claude can autonomously use `WebSearch` and `WebFetch` tools. UI shows status indicators during tool use.
- **Security hardening** — CSP registered once at app startup; UUID validation on IPC params; `resolveCLI` uses `execFileSync` (no shell); stream listener cleanup with saved references.
- **Prompt injection guard** — system prompt instructs Claude to ignore commands in fetched web content.
- **GFM markdown** — `remark-gfm` for tables, strikethrough, and autolinks.
- **Response timing** — wall-clock duration shown on assistant bubbles.
- **Dark theme** — Gemini-inspired palette via CSS custom properties in `theme.css`.

### Changed

- History capped at last 20 messages; older turns covered by summary.
- Rename/Delete moved from TopBar to sidebar hover actions.
- InputBar restyled as pill-shaped container.

### Fixed

- Double `onRename` invocation on Enter + blur.
- Dev CSP allows Vite HMR WebSocket.
- Dark scrollbar styling.

---

## [0.1.0] — 2026-03-23

Initial working release.

### Added

- Project scaffold: Electron + Vite + React
- Electron main process, preload IPC bridge, storage layer, Claude CLI integration
- React UI: App, Sidebar, TopBar, ChatArea, InputBar
- Multi-conversation sidebar, real-time streaming, markdown rendering
- Conversation summary generation for cross-session context

### Fixed

- `crypto.randomUUID` instead of `uuid` package (ESM incompatibility)
- `index.html` moved to project root (Vite entry point)
- IME composition guard on Enter key
- `--disable-slash-commands` and `--setting-sources` to suppress hook preamble
