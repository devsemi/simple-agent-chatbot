# Claude CLI `--output-format stream-json` Event Reference

When you run `claude -p --output-format stream-json`, the CLI emits one JSON object per line.
This document explains every event type observed in the two spikes, and which ones matter for the app.

---

## Event Types (in order of appearance)

### 1. `system` / `hook_started`

A configured hook (e.g. SessionStart) has begun executing.

```json
{
  "type": "system",
  "subtype": "hook_started",
  "hook_name": "SessionStart:startup",
  "hook_event": "SessionStart",
  "session_id": "...",
  "uuid": "..."
}
```

**Relevance for app:** Ignore. Internal Claude Code hook machinery.

---

### 2. `system` / `hook_response`

The hook finished and returned its output (e.g. injected system context).

```json
{
  "type": "system",
  "subtype": "hook_response",
  "hook_name": "SessionStart:startup",
  "hook_event": "SessionStart",
  "exit_code": 0,
  "outcome": "success",
  "session_id": "...",
  "uuid": "..."
}
```

**Relevance for app:** Ignore. Internal Claude Code hook machinery.

---

### 3. `system` / `init`

Session is initialised. Contains metadata about the Claude process.

```json
{
  "type": "system",
  "subtype": "init",
  "session_id": "358f3f40-da7a-4661-b7ad-62e399b2a113",
  "model": "claude-sonnet-4-6",
  "permissionMode": "default",
  "cwd": "/Users/macminim4/Claude-Project/simple-agent-chatbot",
  "claude_code_version": "2.1.81",
  "tools": ["Bash", "Read", "Write", "..."],
  "uuid": "..."
}
```

**Relevance for app:** Optional — can read `session_id` and `model` if you want to display them in the UI.

---

### 4. `assistant`  ← MOST IMPORTANT FOR STREAMING

The assistant's response chunk. This is emitted as text streams in.

```json
{
  "type": "assistant",
  "message": {
    "role": "assistant",
    "content": [
      {
        "type": "text",
        "text": "Hello there, how can I help?"
      }
    ],
    "usage": {
      "input_tokens": 2,
      "output_tokens": 2,
      "cache_read_input_tokens": 14759,
      "cache_creation_input_tokens": 3066
    }
  },
  "session_id": "...",
  "uuid": "..."
}
```

**Relevance for app:** THIS is what you display to the user in real time.

- Extract: `message.content[0].text`
- Can arrive as partial chunks during streaming — concatenate them as they arrive.

---

### 5. `rate_limit_event`

Informs whether the current request was allowed or rate-limited.

```json
{
  "type": "rate_limit_event",
  "rate_limit_info": {
    "status": "allowed",
    "resetsAt": 1774267200,
    "rateLimitType": "five_hour",
    "overageStatus": "rejected"
  },
  "session_id": "...",
  "uuid": "..."
}
```

**Relevance for app:** Useful — if `status` is not `"allowed"`, show a warning in the UI ("Rate limit reached, resets at `time`).

---

### 6. `result`  ← MOST IMPORTANT FOR COMPLETION

Emitted once at the very end when the full response is ready.

```json
{
  "type": "result",
  "subtype": "success",
  "is_error": false,
  "duration_ms": 2118,
  "result": "Hello there, how can I help?",
  "stop_reason": "end_turn",
  "session_id": "358f3f40-da7a-4661-b7ad-62e399b2a113",
  "total_cost_usd": 0.016,
  "usage": {
    "input_tokens": 2,
    "output_tokens": 11,
    "cache_read_input_tokens": 14759,
    "cache_creation_input_tokens": 3066
  },
  "uuid": "..."
}
```

**Relevance for app:** Critical.

- `result` — the complete final response text (save this to the JSON conversation file)
- `is_error` — check this to detect failures
- `total_cost_usd` — optionally display in UI
- `duration_ms` — optionally display response time
- `stop_reason: "end_turn"` — normal completion; other values may indicate truncation

---

## Summary: What the App Cares About

| Event | Action |
| --- | --- |
| `system/hook_started` | Ignore |
| `system/hook_response` | Ignore |
| `system/init` | Optional: read `session_id`, `model` |
| `assistant` | **Stream `message.content[0].text` to UI in real time** |
| `rate_limit_event` | Warn user if `status !== "allowed"` |
| `result` | **Save `result` text to conversation JSON. Check `is_error`.** |

---

## Spike 1 — Simple prompt (no context)

**Command:**

```bash
echo "Say hello in exactly 5 words." | claude -p --output-format stream-json
```

**Assistant response:**

```txt
Hello there, how can I help?
```

**Stats:**

- Duration: 2118ms
- Input tokens: 2 (prompt) + 14,759 (cache read) + 3,066 (cache creation)
- Output tokens: 11
- Cost: ~$0.016

---

## Spike 2 — Prompt with injected prior context via `--system-prompt`

**Command:**

```bash
echo "What was the topic we discussed before?" | claude -p --output-format stream-json \
  --system-prompt "Previous context: The user and I discussed how to make pasta carbonara. \
  We covered ingredients: eggs, guanciale, pecorino, black pepper. No cream."
```

**Assistant response:**

```txt
We discussed how to make pasta carbonara! Specifically, we covered the key ingredients:

- Eggs
- Guanciale (cured pork cheek)
- Pecorino Romano cheese
- Black pepper

And one important rule: no cream!
```

**Stats:**

- Duration: 3585ms
- Input tokens: 2 (prompt) + 8,857 (cache read) + 3,065 (cache creation)
- Output tokens: 76
- Cost: ~$0.015

**Conclusion:** The `--system-prompt` flag successfully injects prior context. Claude correctly
recalled the injected summary as if it were part of the conversation history.
