# Plan: Multi-Provider Agent Architecture — Codex CLI Integration

## Context

The chatbot uses Claude CLI as its sole LLM provider. The user has an OpenAI Codex CLI subscription and wants to add Codex as a second provider. Each agent picks its own provider (agent-level setting). The approach uses separate provider modules (`electron/codex.js` mirroring `electron/claude.js`) with identical function signatures, so `ipc.js` selects the right module per agent.

**Spec:** `docs/superpowers/specs/2026-03-30-multi-provider-codex-design.md`
**Spike:** `docs/query-example/codex-cli-json-events.md`

## Tasks

### 1. Add provider constants to `electron/config.js`
- Add `PROVIDER_MODELS`, `PROVIDER_DEFAULT_MODEL` maps
- Add `SUMMARY_PROVIDER: 'claude'` and update existing `SUMMARY_MODEL: 'haiku'` to sit alongside it
- **File:** `electron/config.js`

### 2. Add storage validation for provider/model
- In `electron/storage.js` `loadAgents()`: normalize `provider` (default `'claude'`), validate against provider enum, fix model/provider mismatches using `config.PROVIDER_MODELS` and `config.PROVIDER_DEFAULT_MODEL`
- **File:** `electron/storage.js`

### 3. Add `checkCLI()` export to `electron/claude.js`
- Wrap existing `resolveCLI()` in a `checkCLI()` boolean export
- **File:** `electron/claude.js`

### 4. Create `electron/codex.js`
- `resolveCLI()` — find `codex` binary via `/usr/bin/which`, cache result
- `checkCLI()` — return boolean
- `sendMessage(...)` — same signature as `claude.js`:
  - Combine systemPrompt + userMessage into single prompt string (no `--system-prompt` flag)
  - Spawn: `codex exec "<prompt>" --json --ephemeral -m <model> --full-auto --skip-git-repo-check -C $HOME -s read-only`
  - JSONL buffer parsing (same pattern as claude.js)
  - Event mapping: `item.started` web_search → `onToolStart('WebSearch')`, `item.completed` web_search open_page → `onToolStart('WebFetch')`, `item.completed` agent_message → `onChunk(text)` + resolve, `turn.completed` → confirm resolve
  - Edge cases: skip malformed JSON, reject on exit 0 with no agent_message, concatenate multiple agent_messages, ignore other item types
  - Stderr captured, logged with `DEBUG_CODEX=1`
- `generateSummary(...)` — same signature as claude.js, uses `--json` (not `stream-json`), parse JSON array for result
- Debug logging: yellow `[codex]` tag, driven by `DEBUG_CODEX=1` env var
- **File:** `electron/codex.js` (new)
- **Reuse:** Buffer parsing pattern from `electron/claude.js`

### 5. Update `electron/ipc.js` — provider routing
- Import `codexModule` from `./codex`
- In `conversations:send-message` handler: select provider module per agent (`agent.provider === 'codex' ? codexModule : claudeModule`)
- Summary generation: select provider module based on `config.SUMMARY_PROVIDER` instead of hardcoding Claude
- Rename `claude:check` IPC → `providers:check`, return `{ claude: bool, codex: bool }`
- **File:** `electron/ipc.js`

### 6. Update `electron/preload.js` — rename IPC method
- Rename `checkClaude` → `checkProviders`, pointing to `providers:check` IPC channel
- **File:** `electron/preload.js`

### 7. Update `src/App.jsx` — provider availability state
- Update startup check: call `window.api.checkProviders()` (was `checkClaude()`)
- Store result as `{ claude: bool, codex: bool }` in state
- Error screen logic: show only if `claude === false`
- Pass provider availability to AgentEditorModal as prop
- **File:** `src/App.jsx`

### 8. Update `src/components/AgentEditorModal.jsx` — provider selector
- Replace hardcoded `MODELS` array with provider-aware model lists matching `config.js`
- Add Provider toggle/dropdown (Claude / Codex) above Model dropdown
- Disable Codex option if CLI not available (prop from App.jsx)
- Changing provider resets model to provider default
- Existing agents without `provider` default to `'claude'` (already normalized by storage)
- **File:** `src/components/AgentEditorModal.jsx`, `src/components/AgentEditorModal.module.css`

### 9. Update sidebar — show provider indicator
- Show provider name or subtle indicator next to model in the agent roster
- **File:** `src/components/Sidebar.jsx`, `src/components/Sidebar.module.css`

### 10. Update debug npm script
- Update `dev:electron-debug` script: `DEBUG_CLAUDE=1 DEBUG_CODEX=1 electron .`
- **File:** `package.json`

### 11. Verify end-to-end
- Create Codex agent (gpt-5.3-codex), send message, verify response in bubble
- Mixed conversation (Claude + Codex agents), verify both respond
- Web search with Codex agent
- Summary generation still works (uses config.SUMMARY_PROVIDER)
- Existing agents default to claude provider
- Agent editor disables Codex when CLI not found
- Debug logging with `npm run dev:electron-debug` shows both `[claude]` and `[codex]` tags
- Storage validation: manually corrupt agents.json with bad provider/model, verify normalization

## Critical Files
- `electron/config.js` — provider model constants, summary provider setting
- `electron/codex.js` — new provider module
- `electron/claude.js` — add `checkCLI` export
- `electron/storage.js` — provider/model validation
- `electron/ipc.js` — provider routing, summary provider selection, IPC rename
- `electron/preload.js` — IPC method rename
- `src/App.jsx` — provider availability state
- `src/components/AgentEditorModal.jsx` — provider selector UI
- `src/components/Sidebar.jsx` — provider indicator
- `package.json` — debug script update

## Verification
1. `npm run dev:renderer` + `npm run dev:electron-debug`
2. Create Codex agent (gpt-5.3-codex), send message, confirm response in bubble
3. Create mixed conversation, verify both providers respond
4. Test web search with Codex agent
5. Verify summary triggers after threshold (uses config.SUMMARY_PROVIDER/SUMMARY_MODEL)
6. Test without codex installed — agent editor disables Codex option
7. Verify old agents load with default `provider: 'claude'`
8. Verify storage validation fixes bad provider/model combos
