# Gemini CLI `--output-format stream-json` Event Reference

When you run `gemini -p "..." --output-format stream-json`, the CLI emits one JSON object per line (JSONL).
This document explains every event type observed in the spikes, and which ones matter for the app.

**CLI version:** 0.34.0
**Binary location:** `/opt/homebrew/bin/gemini`
**Package:** `@google/gemini-cli` (npm global)

---

## Event Types (in order of appearance)

### 1. `init`

Session initialised. Contains session ID and model name.

```json
{
  "type": "init",
  "timestamp": "2026-03-31T07:06:42.455Z",
  "session_id": "cb05f3a7-7036-4952-a383-8473e4aa1dad",
  "model": "gemini-2.5-flash"
}
```

**Relevance for app:** Optional — can read `session_id` and `model`. Equivalent to Claude's `system/init` event.

---

### 2. `message` (role: user)

Echo of the user's prompt. Emitted once immediately after `init`.

```json
{
  "type": "message",
  "timestamp": "2026-03-31T07:06:42.456Z",
  "role": "user",
  "content": "Say hello in exactly 5 words."
}
```

**Relevance for app:** Ignore. The app already has the user's message.

---

### 3. `message` (role: assistant, delta: true) <-- MOST IMPORTANT FOR STREAMING

The assistant's response, streamed incrementally. Multiple events arrive as text generates.

```json
{
  "type": "message",
  "timestamp": "2026-03-31T07:06:44.135Z",
  "role": "assistant",
  "content": "Hello",
  "delta": true
}
```

```json
{
  "type": "message",
  "timestamp": "2026-03-31T07:06:44.148Z",
  "role": "assistant",
  "content": ", how may I help?",
  "delta": true
}
```

**Relevance for app:** THIS is what you display to the user in real time.

- Extract: `content` field
- `delta: true` means this is an incremental chunk — concatenate them as they arrive
- **Key difference from Codex:** Gemini streams incrementally like Claude, unlike Codex which delivers the full response in one event

---

### 4. `tool_use` <-- TOOL INVOCATION

A tool call has been initiated by the model.

```json
{
  "type": "tool_use",
  "timestamp": "2026-03-31T07:07:03.364Z",
  "tool_name": "google_web_search",
  "tool_id": "google_web_search_1774940823364_0",
  "parameters": {
    "query": "current weather in Tokyo"
  }
}
```

**Relevance for app:** Useful — show "Searching the web..." status. The `tool_name` field tells you which tool. Known tool names: `google_web_search`, `list_directory`, `read_file`, `write_file`, etc.

---

### 5. `tool_result` <-- TOOL COMPLETION

A tool call has finished.

```json
{
  "type": "tool_result",
  "timestamp": "2026-03-31T07:07:07.472Z",
  "tool_id": "google_web_search_1774940823364_0",
  "status": "success",
  "output": "Search results for \"current weather in Tokyo\" returned."
}
```

**Relevance for app:** Optional — can update status text. The `tool_id` correlates back to the `tool_use` event.

---

### 6. `result` <-- MOST IMPORTANT FOR COMPLETION

Emitted once at the very end when the full response is ready. Contains aggregated stats.

```json
{
  "type": "result",
  "timestamp": "2026-03-31T07:06:44.161Z",
  "status": "success",
  "stats": {
    "total_tokens": 4439,
    "input_tokens": 4396,
    "output_tokens": 7,
    "cached": 0,
    "input": 4396,
    "duration_ms": 1706,
    "tool_calls": 0,
    "models": {
      "gemini-2.5-flash": {
        "total_tokens": 4439,
        "input_tokens": 4396,
        "output_tokens": 7,
        "cached": 0,
        "input": 4396
      }
    }
  }
}
```

**Relevance for app:** Critical.

- `status` — `"success"` or error; equivalent to Claude's `is_error`
- `stats.duration_ms` — response time
- `stats.total_tokens`, `stats.input_tokens`, `stats.output_tokens` — token usage
- `stats.cached` — cached input tokens
- `stats.tool_calls` — number of tool invocations
- `stats.models` — per-model breakdown (Gemini may use multiple models internally, e.g. `gemini-2.5-flash` for main + `gemini-3-flash-preview` for tool processing)
- **No `result` text field** — unlike Claude's `result` event, Gemini does not include the complete response text in the `result` event. You must concatenate the `message` delta chunks yourself.

---

## Summary: What the App Cares About

| Event | Action |
| --- | --- |
| `init` | Optional: read `session_id`, `model` |
| `message` (user) | Ignore |
| `message` (assistant, delta) | **Stream `content` to UI in real time (concatenate deltas)** |
| `tool_use` | Show "Searching the web..." or tool status |
| `tool_result` | Optional: update tool status |
| `result` | **Signal completion. Check `status`. Read `stats` for token usage.** |

---

## Key Differences from Claude and Codex CLI

| Aspect | Claude CLI (`claude -p`) | Codex CLI (`codex exec`) | Gemini CLI (`gemini -p`) |
| --- | --- | --- | --- |
| **Output flag** | `--output-format stream-json` | `--json` | `--output-format stream-json` |
| **Streaming** | Incremental `assistant` chunks | No streaming — complete in one event | Incremental `message` deltas |
| **System prompt** | `--system-prompt "..."` (inline) | None (combined prompt) | `GEMINI_SYSTEM_MD=file.md` (file path env var) or combined prompt |
| **Completion signal** | `result` event with `result` text | `turn.completed` event | `result` event (no text — concat deltas) |
| **Error detection** | `result.is_error === true` | Exit code !== 0 | `result.status !== "success"` |
| **Tool events** | `assistant` with `tool_use` blocks | `item.started`/`item.completed` | `tool_use`/`tool_result` pairs |
| **Permission mode** | `--permission-mode bypassPermissions` | `--full-auto` | `--approval-mode yolo` or `plan` |
| **Session** | Stateless per invocation | `--ephemeral` to disable | Headless mode (`-p`) is inherently stateless |
| **Cost tracking** | `result.total_cost_usd` | Not provided | Not provided |
| **Duration** | `result.duration_ms` | Not provided (wall-clock) | `result.stats.duration_ms` |
| **Rate limits** | `rate_limit_event` | Not observed | Not observed |
| **Batch JSON** | `--output-format json` (JSON array) | N/A | `--output-format json` (single object) |

---

## Spike 1 — Simple prompt with `stream-json` and `--approval-mode plan`

**Command:**

```bash
gemini -p "Say hello in exactly 5 words." \
  --output-format stream-json \
  -m gemini-2.5-flash \
  --approval-mode plan
```

**Raw JSONL output:**

```json
{"type":"init","timestamp":"2026-03-31T07:06:42.455Z","session_id":"cb05f3a7-7036-4952-a383-8473e4aa1dad","model":"gemini-2.5-flash"}
{"type":"message","timestamp":"2026-03-31T07:06:42.456Z","role":"user","content":"Say hello in exactly 5 words."}
{"type":"message","timestamp":"2026-03-31T07:06:44.135Z","role":"assistant","content":"Hello","delta":true}
{"type":"message","timestamp":"2026-03-31T07:06:44.148Z","role":"assistant","content":", how may I help?","delta":true}
{"type":"result","timestamp":"2026-03-31T07:06:44.161Z","status":"success","stats":{"total_tokens":4439,"input_tokens":4396,"output_tokens":7,"cached":0,"input":4396,"duration_ms":1706,"tool_calls":0}}
```

**Assistant response:**

```
Hello, how may I help?
```

**Stats:**

- Duration: 1706ms
- Input tokens: 4,396
- Output tokens: 7
- Tool calls: 0

**Observations:**

- `--approval-mode plan` prevents all tool use (read-only mode) — no `list_directory` calls
- Without `plan` mode, Gemini aggressively uses filesystem tools (`list_directory`) even for simple prompts
- Text arrives in 2 delta chunks (incremental streaming works)
- The `result` event has no `result` text field — must concatenate deltas

---

## Spike 2 — Batch JSON output (`--output-format json`)

**Command:**

```bash
gemini -p "Say hello in exactly 5 words." \
  --output-format json \
  -m gemini-2.5-flash
```

**Raw JSON output:**

```json
{
  "session_id": "dd24c753-7d46-49f0-a7e7-40896581cce3",
  "response": "Hello from your Gemini CLI.",
  "stats": {
    "models": {
      "gemini-2.5-flash": {
        "api": {
          "totalRequests": 1,
          "totalErrors": 0,
          "totalLatencyMs": 12382
        },
        "tokens": {
          "input": 594,
          "prompt": 4482,
          "candidates": 6,
          "total": 4511,
          "cached": 3888,
          "thoughts": 23,
          "tool": 0
        }
      }
    },
    "tools": {
      "totalCalls": 0,
      "totalSuccess": 0,
      "totalFail": 0,
      "totalDurationMs": 0
    }
  }
}
```

**Observations:**

- Single JSON object (not an array like Claude's `--output-format json`)
- `response` field contains the complete text — usable for summary generation
- `stats` structure is more detailed than `stream-json` result event
- Includes `thoughts` token count (model reasoning overhead)

---

## Spike 3 — System prompt via `GEMINI_SYSTEM_MD` environment variable

**Command:**

```bash
# Write system prompt to a temp file
cat > /tmp/gemini-system-prompt.md << 'EOF'
You are a helpful assistant named Gemini-Bot.
You always start your responses with "Greetings!".
Previous context: The user and I discussed how to make pasta carbonara.
We covered ingredients: eggs, guanciale, pecorino, black pepper. No cream.
EOF

GEMINI_SYSTEM_MD=/tmp/gemini-system-prompt.md \
  gemini -p "What was the topic we discussed before?" \
  --output-format stream-json \
  -m gemini-2.5-flash \
  --approval-mode plan
```

**Raw JSONL output:**

```json
{"type":"init","timestamp":"2026-03-31T07:06:52.148Z","session_id":"a97fb3f8-c922-4f6e-9ccb-cccc863d9a0e","model":"gemini-2.5-flash"}
{"type":"message","timestamp":"2026-03-31T07:06:52.149Z","role":"user","content":"What was the topic we discussed before?"}
{"type":"message","timestamp":"2026-03-31T07:06:53.755Z","role":"assistant","content":"Greetings!","delta":true}
{"type":"message","timestamp":"2026-03-31T07:06:53.766Z","role":"assistant","content":" We discussed how to make pasta carbonara. We covered the key ingredients: eggs, guanciale, pecorino cheese, and black pepper, and specifically","delta":true}
{"type":"message","timestamp":"2026-03-31T07:06:53.769Z","role":"assistant","content":" noted that no cream is used in an authentic carbonara.","delta":true}
{"type":"result","timestamp":"2026-03-31T07:06:53.784Z","status":"success","stats":{"total_tokens":1411,"input_tokens":1297,"output_tokens":46,"cached":0,"input":1297,"duration_ms":1637,"tool_calls":0}}
```

**Assistant response:**

```
Greetings! We discussed how to make pasta carbonara. We covered the key ingredients: eggs, guanciale, pecorino cheese, and black pepper, and specifically noted that no cream is used in an authentic carbonara.
```

**Observations:**

- `GEMINI_SYSTEM_MD` **replaces** the default Gemini system prompt entirely
- The model followed the custom instruction ("Greetings!" prefix) and recalled injected context
- **Token savings: 1,297 input tokens vs 4,396 without** — ~3,100 tokens saved by replacing the default system prompt
- The file path is set as an environment variable on the subprocess — easy to implement in Node.js via `spawn()` options

---

## Spike 4 — Combined prompt (Codex-style, no `GEMINI_SYSTEM_MD`)

**Command:**

```bash
gemini -p '<system instructions>
You are a helpful assistant named Gemini-Bot.
You always start your responses with "Greetings!".
Previous context: The user and I discussed how to make pasta carbonara.
We covered ingredients: eggs, guanciale, pecorino, black pepper. No cream.
</system instructions>
<user message>
What was the topic we discussed before?
</user message>' \
  --output-format stream-json \
  -m gemini-2.5-flash \
  --approval-mode plan
```

**Raw JSONL output:**

```json
{"type":"init","timestamp":"2026-03-31T07:08:01.506Z","session_id":"7abe8b9a-0c16-4359-89b8-aad78897147f","model":"gemini-2.5-flash"}
{"type":"message","timestamp":"2026-03-31T07:08:01.507Z","role":"user","content":"<system instructions>\nYou are a helpful assistant named Gemini-Bot.\n..."}
{"type":"message","timestamp":"2026-03-31T07:08:04.784Z","role":"assistant","content":"Greetings! We discussed how to make pasta carbonara, covering ingredients like eggs, guanciale","delta":true}
{"type":"message","timestamp":"2026-03-31T07:08:04.799Z","role":"assistant","content":", pecorino, and black pepper, and specifically noting that cream is not used.","delta":true}
{"type":"result","timestamp":"2026-03-31T07:08:04.811Z","status":"success","stats":{"total_tokens":4599,"input_tokens":4476,"output_tokens":37,"cached":4200,"input":276,"duration_ms":3306,"tool_calls":0}}
```

**Observations:**

- Combined prompt works — model follows instructions and recalls context
- **4,476 input tokens** vs 1,297 with `GEMINI_SYSTEM_MD` — 3.4x more tokens because the default system prompt is retained
- Both approaches produce correct results, but `GEMINI_SYSTEM_MD` is significantly more token-efficient

---

## Spike 5 — Web search with `--approval-mode yolo`

**Command:**

```bash
gemini -p "Search the web for current weather in Tokyo and give a brief 1-sentence answer." \
  --output-format stream-json \
  -m gemini-2.5-flash \
  --approval-mode yolo
```

**Raw JSONL output:**

```json
{"type":"init","timestamp":"2026-03-31T07:07:01.506Z","session_id":"8e73b80f-b50c-42d9-b199-22d00c9ce630","model":"gemini-2.5-flash"}
{"type":"message","timestamp":"2026-03-31T07:07:01.508Z","role":"user","content":"Search the web for current weather in Tokyo and give a brief 1-sentence answer."}
{"type":"tool_use","timestamp":"2026-03-31T07:07:03.364Z","tool_name":"google_web_search","tool_id":"google_web_search_1774940823364_0","parameters":{"query":"current weather in Tokyo"}}
{"type":"tool_result","timestamp":"2026-03-31T07:07:07.472Z","tool_id":"google_web_search_1774940823364_0","status":"success","output":"Search results for \"current weather in Tokyo\" returned."}
{"type":"message","timestamp":"2026-03-31T07:07:09.138Z","role":"assistant","content":"The current weather in Tokyo is light to moderate rain with a temperature of 62°F (17°C), feeling like 57°F","delta":true}
{"type":"message","timestamp":"2026-03-31T07:07:09.152Z","role":"assistant","content":" (14°C), and SSW winds at 20 mph.","delta":true}
{"type":"result","timestamp":"2026-03-31T07:07:09.169Z","status":"success","stats":{"total_tokens":17935,"input_tokens":17632,"output_tokens":222,"cached":6656,"input":10976,"duration_ms":7663,"tool_calls":1,"models":{"gemini-2.5-flash":{"total_tokens":13923},"gemini-3-flash-preview":{"total_tokens":4012}}}}
```

**Assistant response:**

```
The current weather in Tokyo is light to moderate rain with a temperature of 62°F (17°C), feeling like 57°F (14°C), and SSW winds at 20 mph.
```

**Observations:**

- `google_web_search` is a built-in tool — no flag needed to enable it (unlike Claude's `--tools "WebSearch,WebFetch"`)
- `--approval-mode yolo` is required for auto-approving tool calls
- Tool events use `tool_use`/`tool_result` pairs (cleaner than Claude's embedded `tool_use` blocks in `assistant` events)
- Gemini used two models internally: `gemini-2.5-flash` (main) + `gemini-3-flash-preview` (tool processing)
- Duration: 7663ms (includes web search latency)

---

## Spike 6 — Default approval mode causes aggressive tool use

**Command:**

```bash
cd /tmp && gemini -p "Say hello in exactly 5 words." \
  --output-format stream-json -m gemini-2.5-flash
```

**Observation:** Without `--approval-mode plan` or `yolo`, Gemini defaults to prompting for approval but in headless mode (`-p`) it auto-accepts. The model aggressively calls `list_directory` multiple times even for a simple "say hello" prompt, exploring the filesystem. This is problematic for a chatbot:

- Wastes tokens on irrelevant tool calls
- Increases latency
- May expose filesystem contents

**Mitigation:** Use `--approval-mode plan` for text-only responses, `--approval-mode yolo` when web search is needed. Alternatively, `GEMINI_SYSTEM_MD` can replace the default system prompt to remove filesystem tool instructions entirely.

---

## CWD Considerations

Running with `cwd: $HOME` produces an EPERM error scanning `~/.Trash` (macOS). The error is non-fatal (logged to stderr, not stdout) and does not prevent execution. Options:

1. **Use `cwd: $HOME`** and ignore the EPERM on stderr (it's just a warning)
2. **Use a temp directory** like `/tmp/gemini-sandbox` — avoids the error entirely
3. **Use the project directory** — but this loads `GEMINI.md` if present

For our app, option 1 (matching Claude/Codex behavior) is simplest. Filter the EPERM from stderr when checking for real errors.

---

## System Prompt Strategy: `GEMINI_SYSTEM_MD` vs Combined Prompt

| Approach | Input tokens | Pros | Cons |
| --- | --- | --- | --- |
| `GEMINI_SYSTEM_MD=file.md` | ~1,300 | 3.4x fewer tokens; true system prompt replacement; cleanest separation | Requires writing a temp file per request; replaces ALL default instructions |
| Combined prompt (Codex-style) | ~4,500 | No temp file; same pattern as Codex | Retains default system prompt overhead (~3,100 tokens); system instructions in user message slot |

**Recommendation:** Use `GEMINI_SYSTEM_MD` with a temp file. The token savings are substantial and the implementation is straightforward — write the system prompt to a temp file, pass the path as an env var, clean up after subprocess exits. This is a proper system prompt injection (not a user-message hack) and avoids the ~3,100 token overhead of Gemini's default coding-assistant system prompt.

---

## Recommended CLI Invocation for App Integration

### Message subprocess (streaming)

```bash
GEMINI_SYSTEM_MD=/tmp/gemini-<uuid>.md \
  gemini -p "<user message>" \
  --output-format stream-json \
  -m <model> \
  --approval-mode yolo
```

### Summary subprocess (batch)

```bash
GEMINI_SYSTEM_MD=/tmp/gemini-summary-<uuid>.md \
  gemini -p "<summary prompt>" \
  --output-format json \
  -m <model> \
  --approval-mode plan
```

**Key flags:**

| Flag | Purpose |
| --- | --- |
| `--output-format stream-json` | JSONL event output for streaming |
| `--output-format json` | Single JSON object for batch (summary) |
| `-p "<prompt>"` | Non-interactive headless mode |
| `-m <model>` | Model selection |
| `--approval-mode yolo` | Auto-approve all tools (needed for web search) |
| `--approval-mode plan` | Read-only mode, no tool use (for summaries) |
| `GEMINI_SYSTEM_MD=<path>` | System prompt file (env var on subprocess) |

**Models available:**

| Model | Notes |
| --- | --- |
| `gemini-2.5-flash` | Fast, cost-efficient (tested in spikes) |
| `gemini-2.5-pro` | More capable, higher latency |
| `gemini-3-flash` / `gemini-3.1-flash` | Latest generation flash |
| `gemini-3.1-flash-lite` | Most cost-efficient |
| `gemini-3.1-pro-preview` | Most capable (preview) |

**No `--ephemeral` needed:** Headless mode (`-p`) is inherently stateless — no session persistence.

**No `--skip-git-repo-check` needed:** Gemini does not require a git repo.

**No `--tools` flag:** `google_web_search` is enabled by default. Other tools (filesystem) are controlled by `--approval-mode`. Use `plan` mode to disable all tools; use `yolo` to auto-approve all.

---

## Integration Considerations for the App

1. **Streaming model matches Claude.** Gemini streams incremental text deltas like Claude, unlike Codex which delivers everything at once. The renderer's existing streaming accumulation logic works directly.

2. **System prompt via temp file.** Write the 6-section system prompt to a temp file, pass path via `GEMINI_SYSTEM_MD` env var. Clean up the file in the subprocess `close` handler. This is the recommended approach for token efficiency.

3. **No `result` text in completion event.** Unlike Claude's `result` event (which includes the full `result` text), Gemini's `result` event only has `stats`. The authoritative response text must be built by concatenating all `message` deltas with `role: "assistant"`. This is a parsing difference from Claude.

4. **Tool event format is cleaner.** `tool_use`/`tool_result` are top-level events (not nested in `assistant` content blocks like Claude). No pre-tool intermediate text issue — tool events and message events are cleanly separated.

5. **Approval mode controls tool access.** Use `--approval-mode plan` for text-only (summary generation) and `--approval-mode yolo` for web-search-enabled message responses.

6. **Multi-model usage.** Gemini may internally use multiple models (e.g. `gemini-2.5-flash` + `gemini-3-flash-preview`) for a single request. The `stats.models` breakdown shows per-model token usage. For display purposes, use the model specified in the `init` event.

7. **Auth is Google account based.** Uses cached credentials (likely from `gcloud` or browser OAuth). Free tier: 60 req/min, 1000 req/day. No API key needed if authenticated via Google account.

8. **stderr noise.** Gemini emits IDE client errors and EPERM warnings to stderr even when they're non-fatal. Parse stdout only for JSONL events; filter stderr for actual error detection.
