# Multi-Provider Agent Architecture — Codex CLI Integration

**Date:** 2026-03-30
**Status:** Draft

## Context

The chatbot currently uses the Claude CLI (`claude -p`) as its sole LLM provider. The user has an OpenAI Codex CLI subscription and wants to add Codex as a second provider so agents can use either Claude or OpenAI models. The goal is to follow the same subprocess-based pattern: create an agent in the FE with a provider choice, then execute the appropriate CLI to communicate with the LLM.

Spike results are documented in `docs/query-example/codex-cli-json-events.md`.

## Design

### Data Model

Agent profiles gain a `provider` field. Models are hardcoded per provider (3 each):

```js
// Agent profile in ~/.claude-chatbot/agents.json
{
  id: UUID,
  name: 'MyAgent',
  provider: 'claude' | 'codex',      // NEW — default 'claude'
  model: '<provider-specific model>',
  instruction: '...',
  avatar: '...',
  createdAt, updatedAt, deletedAt
}

// Provider → model mapping (hardcoded in config.js)
const PROVIDER_MODELS = {
  claude: ['haiku', 'sonnet', 'opus'],
  codex:  ['gpt-5.4-mini', 'gpt-5.3-codex', 'gpt-5.4'],
}

// Default model per provider
const PROVIDER_DEFAULT_MODEL = {
  claude: 'sonnet',
  codex: 'gpt-5.3-codex',
}
```

Model tiers map across providers:
| Tier | Claude | Codex |
|------|--------|-------|
| Fast/cheap | haiku | gpt-5.4-mini |
| Balanced (default) | sonnet | gpt-5.3-codex |
| Best | opus | gpt-5.4 |

### New File: `electron/codex.js`

Mirrors `electron/claude.js` with identical exports:

- `resolveCLI()` — finds `codex` via `execFileSync('/usr/bin/which', ['codex'])`, caches result
- `checkCLI()` — returns `true` if CLI is found
- `sendMessage(userMessage, summary, history, onChunk, onRateLimit, onToolStart, onIntermediateText, model, systemPrompt)` — same signature as `claude.js`
- `generateSummary(convId, existingSummary, newMessages, onSuccess, onFailure)` — same signature

**CLI invocation:**

```bash
codex exec "<combined prompt>" \
  --json \
  --ephemeral \
  -m <model> \
  --full-auto \
  --skip-git-repo-check \
  -C "$HOME" \
  -s read-only
```

**Sandbox:** Use `--sandbox read-only` (`-s read-only`) to restrict file system access. The chatbot agents only need to generate text and optionally search the web — they should not write files or execute commands on the user's machine. Combined with `--full-auto` (which sets approval to `on-request`), this provides a secure-by-default posture.

**System prompt handling:** Codex has no `--system-prompt` flag. The system prompt and user message are combined into a single prompt string:

```
<system instructions>
{output of buildFullSystemPrompt()}
</system instructions>

<user message>
{stdin text with @mentions stripped}
</user message>
```

This combined string is passed as the positional `PROMPT` argument to `codex exec`. No stdin piping needed.

**Event parsing:** JSONL buffer parsing (same pattern as `claude.js`), mapping Codex events:

| Codex Event | Callback | Notes |
|---|---|---|
| `item.started` (type: web_search) | `onToolStart('WebSearch')` | Show "Searching the web..." |
| `item.completed` (type: web_search, action: open_page) | `onToolStart('WebFetch')` | Show "Fetching page..." |
| `item.completed` (type: agent_message) | `onChunk(item.text)` + resolve | Full response, called once |
| `turn.completed` | (confirmation) | Resolve if not already resolved |
| Exit code !== 0 | reject | Error handling |
| Malformed JSON line | skip | Same as `claude.js` — catch and continue |
| Exit 0 with no `agent_message` | reject('Empty response') | Guard against silent failures |
| Multiple `agent_message` items | concatenate | Join all message texts in order |
| Other `item` types (command, file_change, etc.) | ignore | Not expected with read-only sandbox |

**Stderr:** Captured but not parsed. Logged when `DEBUG_CODEX=1` is set. Not sent to renderer.

**Process timeout:** Codex subprocesses use the same timeout pattern as Claude — no explicit timeout on message sends (user can close the window), but summary subprocesses use `SUMMARY_TIMEOUT_MS` (30s).

**No streaming:** Codex delivers the full response in a single `item.completed` event. `onChunk` is called once with the complete text. The renderer already handles this — it accumulates chunks per agent, so one large chunk works the same as many small ones.

**No intermediate text:** Unlike Claude, Codex doesn't emit pre-tool "thinking" text in `assistant` events. `onIntermediateText` is never called. Tool events (`item.started`) serve as the activity indicator.

### Changes to `electron/ipc.js`

Provider module selection in the send-message handler:

```js
const claudeModule = require('./claude')
const codexModule = require('./codex')

// In the per-agent spawn loop:
const providerModule = agent.provider === 'codex' ? codexModule : claudeModule
return providerModule.sendMessage(stdinText, ...)
```

Summary generation uses a configurable provider/model pair from `config.js` (default: Claude haiku). This is conversation-level, not agent-level.

### Changes to `electron/claude.js`

Add `checkCLI()` export wrapping `resolveCLI()`:

```js
function checkCLI() { return !!resolveCLI() }
module.exports = { sendMessage, generateSummary, checkCLI, ... }
```

### Startup CLI Check

Rename `claude:check` IPC to `providers:check`. Returns per-provider availability:

```js
// ipc.js
ipcMain.handle('providers:check', () => ({
  claude: claudeModule.checkCLI(),
  codex: codexModule.checkCLI(),
}))
```

Update `preload.js` to expose `checkProviders()` instead of `checkClaude()`. Update `App.jsx` to call the renamed method.

Renderer updates: no full-screen error if only Codex is missing. Error screen only if Claude is missing (it's the primary provider and default summary provider). Codex availability is passed to the agent editor to enable/disable the Codex provider option.

### Changes to `electron/config.js`

Add provider model constants and summary provider setting:

```js
// Provider configuration
PROVIDER_MODELS: {
  claude: ['haiku', 'sonnet', 'opus'],
  codex: ['gpt-5.4-mini', 'gpt-5.3-codex', 'gpt-5.4'],
},
PROVIDER_DEFAULT_MODEL: {
  claude: 'sonnet',
  codex: 'gpt-5.3-codex',
},

// Summary provider (configurable — defaults to Claude haiku)
SUMMARY_PROVIDER: 'claude',    // 'claude' | 'codex'
SUMMARY_MODEL: 'haiku',        // must match a model in PROVIDER_MODELS[SUMMARY_PROVIDER]
```

The existing `SUMMARY_MODEL` constant is retained but now paired with `SUMMARY_PROVIDER`. The summary subprocess in `ipc.js` selects the provider module based on `config.SUMMARY_PROVIDER`.

### Agent Editor UI Changes (`src/components/AgentEditorModal.jsx`)

- Add **Provider** selector (Claude / Codex) — rendered as a toggle or dropdown above the Model dropdown
- If Codex CLI is not installed, the Codex option is disabled with a tooltip ("Codex CLI not found")
- Model dropdown updates based on selected provider:
  - Claude selected → haiku, sonnet, opus
  - Codex selected → gpt-5.4-mini, gpt-5.3-codex, gpt-5.4
- Changing provider resets model to that provider's default
- Existing agents without `provider` field default to `'claude'`

### Agent Editor: Provider availability

The CLI check result (`{ claude: true, codex: false }`) is fetched once at app startup and stored in App.jsx state. Passed as a prop to AgentEditorModal to control which providers are selectable.

### No Changes Required

- **Storage** (`electron/storage.js`) — message format unchanged; `provider` lives on the agent profile, not on messages
- **Preload** (`electron/preload.js`) — no new IPC channels needed
- **Renderer streaming** (`src/App.jsx`) — per-agent state maps already handle varying chunk sizes
- **Mention parsing** — provider-agnostic
- **ChatArea** — renders based on message content, not provider
- **Sidebar** — shows agent name/avatar, not provider details

### Storage Validation

On agent load, normalize and validate:

```js
// In storage.js loadAgents() or at the consumer boundary
agent.provider = agent.provider || 'claude'                           // default missing
if (!['claude', 'codex'].includes(agent.provider)) agent.provider = 'claude'  // fix invalid
const validModels = config.PROVIDER_MODELS[agent.provider]
if (!validModels.includes(agent.model)) agent.model = config.PROVIDER_DEFAULT_MODEL[agent.provider]  // fix mismatch
```

This handles:
- Existing agents with no `provider` field (migration)
- Invalid provider values
- Model/provider mismatches (e.g. agent has `provider: 'codex'` but `model: 'sonnet'`)

No migration script needed — validated at read time.

### Debug Logging

Use `DEBUG_CODEX=1` env var for Codex subprocess logging (separate from `DEBUG_CLAUDE=1`). Add a new npm script:

```json
"dev:electron-debug": "DEBUG_CLAUDE=1 DEBUG_CODEX=1 electron ."
```

Both flags are enabled together in the debug script. Codex logs use a distinct color tag (e.g. yellow `[codex]`) to distinguish from Claude's cyan `[claude]`.

## Verification

1. Create a Codex agent (provider: codex, model: gpt-5.3-codex) in the agent editor
2. Start a conversation with the Codex agent, send a message, verify response appears
3. Create a mixed conversation with both Claude and Codex agents, verify both respond
4. Test web search with a Codex agent ("search the web for...")
5. Verify summary generation still works (uses Claude haiku regardless)
6. Test with Codex CLI not installed — verify agent editor disables Codex option
7. Test existing agents load correctly with default `provider: 'claude'`
8. Run `npm run dev:electron-debug` and verify debug logging works for Codex subprocesses
