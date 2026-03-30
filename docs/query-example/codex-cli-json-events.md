# Codex CLI `--json` Event Reference

When you run `codex exec [PROMPT] --json`, the CLI emits one JSON object per line (JSONL).
This document explains every event type observed in the spikes, and which ones matter for the app.

**CLI version:** 0.116.0
**Binary location:** `/opt/homebrew/bin/codex`

---

## Event Types (in order of appearance)

### 1. `thread.started`

Session is initialised. Contains the thread ID for this execution.

```json
{
  "type": "thread.started",
  "thread_id": "019d3dd0-2944-7611-91cc-b59f4d7fd746"
}
```

**Relevance for app:** Optional — can read `thread_id` if you want to display it in the UI. Equivalent to Claude's `system/init` event.

---

### 2. `turn.started`

A new turn has begun. Contains no payload.

```json
{
  "type": "turn.started"
}
```

**Relevance for app:** Optional — could show a "thinking..." indicator.

---

### 3. `item.started` (tool use)

A tool invocation has started. The `item.type` field tells you which tool.

```json
{
  "type": "item.started",
  "item": {
    "id": "item_0",
    "type": "web_search",
    "id": "ws_0230954c...",
    "query": "",
    "action": { "type": "other" }
  }
}
```

**Relevance for app:** Useful — show "Searching the web..." status. Equivalent to Claude's `assistant` event with `tool_use` blocks.

---

### 4. `item.completed` (tool result)

A tool invocation has completed with its result.

**Web search result:**
```json
{
  "type": "item.completed",
  "item": {
    "id": "item_0",
    "type": "web_search",
    "id": "ws_0230954c...",
    "query": "weather: Tokyo, Japan",
    "action": {
      "type": "search",
      "query": "weather: Tokyo, Japan",
      "queries": ["weather: Tokyo, Japan"]
    }
  }
}
```

**Page fetch result:**
```json
{
  "type": "item.completed",
  "item": {
    "id": "item_4",
    "type": "web_search",
    "id": "ws_0230954c...",
    "query": "https://www.theweathernetwork.com/en/city/jp/tokyo/tokyo/current",
    "action": {
      "type": "open_page",
      "url": "https://www.theweathernetwork.com/en/city/jp/tokyo/tokyo/current"
    }
  }
}
```

**Relevance for app:** Useful — can update status text (e.g. "Searching: weather Tokyo" or "Fetching page..."). The `action.type` distinguishes `search` from `open_page`.

---

### 5. `item.completed` (agent message) ← MOST IMPORTANT

The agent's final response text.

```json
{
  "type": "item.completed",
  "item": {
    "id": "item_0",
    "type": "agent_message",
    "text": "Hello there, hope you're well."
  }
}
```

**Relevance for app:** Critical — this is the response text. Extract `item.text`. Equivalent to Claude's `result` event's `result` field.

**Key difference from Claude:** Codex does NOT stream partial text chunks. The `agent_message` arrives as a single complete `item.completed` event. There is no equivalent to Claude's incremental `assistant` streaming events.

---

### 6. `turn.completed` ← COMPLETION SIGNAL

Emitted once at the very end when the turn is done. Contains usage stats.

```json
{
  "type": "turn.completed",
  "usage": {
    "input_tokens": 10106,
    "cached_input_tokens": 8960,
    "output_tokens": 57
  }
}
```

**Relevance for app:** Critical — signals that the agent has finished. Use this as the "done" signal (equivalent to Claude's `result` event). Token usage can be logged or displayed.

---

## Summary: What the App Cares About

| Event | Action |
| --- | --- |
| `thread.started` | Optional: read `thread_id` |
| `turn.started` | Optional: show "thinking..." |
| `item.started` (web_search) | Show "Searching the web..." status |
| `item.completed` (web_search) | Update search status text |
| `item.completed` (agent_message) | **Display `item.text` as the response** |
| `turn.completed` | **Signal completion. Read `usage` for token stats.** |

---

## Key Differences from Claude CLI

| Aspect | Claude CLI (`claude -p`) | Codex CLI (`codex exec`) |
| --- | --- | --- |
| **Output flag** | `--output-format stream-json` | `--json` |
| **Streaming** | Incremental `assistant` chunks as text generates | No streaming — `agent_message` arrives complete |
| **System prompt** | `--system-prompt "..."` flag | No direct flag; embed in prompt or use AGENTS.md file |
| **Completion signal** | `result` event with `is_error` field | `turn.completed` event |
| **Error detection** | `result.is_error === true` | Exit code !== 0 |
| **Tool events** | `assistant` event with `tool_use` blocks | `item.started` / `item.completed` with `type: "web_search"` |
| **Rate limits** | `rate_limit_event` with `status`, `resetsAt` | Not observed in spikes |
| **Permission mode** | `--permission-mode bypassPermissions` | `--dangerously-bypass-approvals-and-sandbox` |
| **Git repo requirement** | Not required (uses `cwd`) | Required by default; use `--skip-git-repo-check` to bypass |
| **Session persistence** | None (stateless per invocation) | Saves to `~/.codex/sessions/`; use `--ephemeral` to disable |
| **Cost tracking** | `result.total_cost_usd` | Not provided in events |
| **Duration** | `result.duration_ms` | Not provided; must measure wall-clock time |

---

## Spike 1 — Simple prompt (no context)

**Command:**

```bash
echo "Say hello in exactly 5 words." | codex exec - --json --ephemeral -m gpt-5.3-codex --skip-git-repo-check -C /tmp
```

**Raw JSONL output:**

```json
{"type":"thread.started","thread_id":"019d3dd0-2944-7611-91cc-b59f4d7fd746"}
{"type":"turn.started"}
{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"Hello there, hope you're well."}}
{"type":"turn.completed","usage":{"input_tokens":10106,"cached_input_tokens":8960,"output_tokens":57}}
```

**Agent response:**

```
Hello there, hope you're well.
```

**Stats:**

- Input tokens: 10,106 (8,960 cached)
- Output tokens: 57

---

## Spike 2 — Context injection via prompt embedding

Codex CLI has no `--system-prompt` flag. Context must be embedded in the prompt itself.

**Command:**

```bash
codex exec "Previous context: The user and I discussed how to make pasta carbonara. \
We covered ingredients: eggs, guanciale, pecorino, black pepper. No cream.

Now the user asks: What was the topic we discussed before?" \
  --json --ephemeral -m gpt-5.3-codex --skip-git-repo-check -C /tmp
```

**Raw JSONL output:**

```json
{"type":"thread.started","thread_id":"019d3dd1-114f-7e30-9a11-1182af0c9c30"}
{"type":"turn.started"}
{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"We discussed how to make **pasta carbonara** — specifically eggs, guanciale, pecorino, and black pepper, with no cream."}}
{"type":"turn.completed","usage":{"input_tokens":10146,"cached_input_tokens":8960,"output_tokens":52}}
```

**Agent response:**

```
We discussed how to make **pasta carbonara** — specifically eggs, guanciale, pecorino, and black pepper, with no cream.
```

**Conclusion:** Context injection works by embedding it in the prompt. The `-c 'instructions=...'` config override was tested but did NOT inject instructions into the model — the model could not recall the context. Prompt embedding is the reliable approach.

---

## Spike 3 — Web search with tool events

**Command:**

```bash
codex exec "Search the web for current weather in Tokyo and give a brief 1-sentence answer." \
  --json --ephemeral -m gpt-5.3-codex --full-auto --skip-git-repo-check -C /tmp
```

**Raw JSONL output:**

```json
{"type":"thread.started","thread_id":"019d3dd1-da7f-7b50-8d4a-c4b80a53cf28"}
{"type":"turn.started"}
{"type":"item.started","item":{"id":"item_0","type":"web_search","id":"ws_0230954c...","query":"","action":{"type":"other"}}}
{"type":"item.completed","item":{"id":"item_0","type":"web_search","id":"ws_0230954c...","query":"weather: Tokyo, Japan","action":{"type":"search","query":"weather: Tokyo, Japan","queries":["weather: Tokyo, Japan"]}}}
{"type":"item.started","item":{"id":"item_1","type":"web_search","id":"ws_0230954c...","query":"","action":{"type":"other"}}}
{"type":"item.completed","item":{"id":"item_1","type":"web_search","id":"ws_0230954c...","query":"weather: Japan, Tokyo, Tokyo","action":{"type":"search","query":"weather: Japan, Tokyo, Tokyo","queries":["weather: Japan, Tokyo, Tokyo"]}}}
{"type":"item.started","item":{"id":"item_2","type":"web_search","id":"ws_0230954c...","query":"","action":{"type":"other"}}}
{"type":"item.completed","item":{"id":"item_2","type":"web_search","id":"ws_0230954c...","query":"weather: Tokyo","action":{"type":"search","query":"weather: Tokyo","queries":["weather: Tokyo"]}}}
{"type":"item.started","item":{"id":"item_3","type":"web_search","id":"ws_0230954c...","query":"","action":{"type":"other"}}}
{"type":"item.completed","item":{"id":"item_3","type":"web_search","id":"ws_0230954c...","query":"Tokyo current weather","action":{"type":"search","query":"Tokyo current weather","queries":["Tokyo current weather"]}}}
{"type":"item.started","item":{"id":"item_4","type":"web_search","id":"ws_0230954c...","query":"","action":{"type":"other"}}}
{"type":"item.completed","item":{"id":"item_4","type":"web_search","id":"ws_0230954c...","query":"https://www.theweathernetwork.com/en/city/jp/tokyo/tokyo/current","action":{"type":"open_page","url":"https://www.theweathernetwork.com/en/city/jp/tokyo/tokyo/current"}}}
{"type":"item.completed","item":{"id":"item_5","type":"agent_message","text":"Tokyo's current weather is **18°C and mostly cloudy** ..."}}
{"type":"turn.completed","usage":{"input_tokens":17115,"cached_input_tokens":8960,"output_tokens":626}}
```

**Agent response:**

```
Tokyo's current weather is **18°C and mostly cloudy** (updated about 9 minutes ago)
according to The Weather Network.
```

**Observations:**

- Web search events use `item.started` → `item.completed` pairs
- Multiple searches can fire in sequence (4 searches + 1 page fetch in this case)
- `action.type` distinguishes `"search"` from `"open_page"`
- The `item.started` event has an empty `query`; the `item.completed` has the actual query/URL
- Tool events appear BEFORE the `agent_message` event

---

## Spike 4 — Bypass approvals mode

**Command:**

```bash
codex exec "What is 2+2? Reply with just the number." \
  --json --ephemeral -m gpt-5.3-codex \
  --dangerously-bypass-approvals-and-sandbox \
  --skip-git-repo-check -C /tmp
```

**Raw JSONL output:**

```json
{"type":"thread.started","thread_id":"019d3dd2-6141-74c3-8687-a0478d265fe3"}
{"type":"turn.started"}
{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"4"}}
{"type":"turn.completed","usage":{"input_tokens":10019,"cached_input_tokens":8960,"output_tokens":5}}
```

**Conclusion:** `--dangerously-bypass-approvals-and-sandbox` works for non-interactive execution without prompts, similar to Claude's `--permission-mode bypassPermissions`.

---

## Recommended CLI Invocation for App Integration

Based on the spikes, the recommended subprocess invocation:

```bash
codex exec "<system-prompt + user-message combined>" \
  --json \
  --ephemeral \
  -m <model> \
  --full-auto \
  --skip-git-repo-check \
  -C "$HOME"
```

**Key flags:**

| Flag | Purpose |
| --- | --- |
| `--json` | JSONL event output (machine-readable) |
| `--ephemeral` | No session persistence (stateless like our claude invocations) |
| `-m <model>` | Model selection (gpt-5.4, gpt-5.3-codex) |
| `--full-auto` | Convenience alias: on-request approval + workspace-write sandbox |
| `--skip-git-repo-check` | Run outside git repos (since we use `-C $HOME`) |
| `-C "$HOME"` | Set working directory to home (same as claude's `cwd: HOME`) |

**System prompt injection:** No `--system-prompt` flag exists. Embed the full system prompt + user message as a single combined prompt string passed as the `PROMPT` argument.

**Stdin vs argument:** Both work. Prompt can be passed as a positional argument or piped via stdin with `-`.
