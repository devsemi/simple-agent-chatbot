# Spike: Web Search Stream-JSON Events

## Goal

Understand what stream-json events the Claude CLI emits when WebSearch is used,
so the app can detect "searching" state and display a "Searching the web…" indicator.

---

## What Doesn't Work (and Why)

### Custom JSON tool definition

```bash
--tools '[{"type":"web_search_20250305","name":"web_search"}]'
```

**Result:** `"tools": []` in init event — the JSON definition is silently ignored.
The `--tools` flag only accepts built-in tool names, not JSON definitions.

### `--permission-mode dontAsk`

```bash
--tools "WebSearch" --permission-mode dontAsk
```

**Result:** Claude attempts to search, but gets a `tool_result` error:
`"Permission to use WebSearch has been denied because Claude Code is running in don't ask mode."`

`dontAsk` means "deny without asking", not "allow without asking".

---

## Working Command

```bash
echo "<user message>" | claude -p \
  --output-format stream-json \
  --tools "WebSearch" \
  --permission-mode bypassPermissions \
  --disable-slash-commands \
  --setting-sources project,local
```

- `--tools "WebSearch"` — enables only WebSearch (no other tools)
- `--permission-mode bypassPermissions` — allows tool use without confirmation

---

## Event Sequence (WebSearch in action)

### 1. `system/init` — confirms WebSearch is loaded

```json
{
  "type": "system",
  "subtype": "init",
  "tools": ["WebSearch"],
  "permissionMode": "bypassPermissions"
}
```

### 2. `assistant` — Claude decides to search (tool_use block)

```json
{
  "type": "assistant",
  "message": {
    "content": [
      {
        "type": "tool_use",
        "id": "toolu_018XsjE7v6SREqLLQmKb28hr",
        "name": "WebSearch",
        "input": { "query": "latest AI news today March 2026" },
        "caller": { "type": "direct" }
      }
    ]
  }
}
```

**This is the trigger event for the "Searching the web…" indicator.**

### 3. `user` — tool result injected back (search results)

```json
{
  "type": "user",
  "message": {
    "role": "user",
    "content": [
      {
        "type": "tool_result",
        "content": "Web search results for query: \"latest AI news today March 2026\"\n\nLinks: [...]",
        "tool_use_id": "toolu_018XsjE7v6SREqLLQmKb28hr"
      }
    ]
  }
}
```

**App can ignore this event.** It's an internal feed-back of search results to the model.

### 4. (Optional repeat) Claude may run additional searches

In this spike, Claude ran **two** WebSearch calls before responding — steps 2 and 3
repeat. The "Searching the web…" indicator should remain visible until text arrives.

### 5. `assistant` — final text response

```json
{
  "type": "assistant",
  "message": {
    "content": [
      {
        "type": "text",
        "text": "Here are the top AI headlines for today, **March 24, 2026**:\n\n..."
      }
    ]
  }
}
```

**This clears the "Searching the web…" indicator.** Normal streaming resumes.

### 6. `result` — final event (unchanged)

```json
{
  "type": "result",
  "result": "Here are the top AI headlines for today...",
  "is_error": false
}
```

---

## Summary: Changes Needed in `claude.js`

| Change | Detail |
| --- | --- |
| Replace `--tools ""` | Use `--tools "WebSearch" --permission-mode bypassPermissions` |
| Stream parser: detect search | `event.type === 'assistant'` + `content[n].type === 'tool_use'` + `content[n].name === 'WebSearch'` → call `onSearching()` |
| Stream parser: handle multiple searches | `onSearching()` may fire multiple times per response; indicator stays until text arrives |
| Stream parser: iterate all content blocks | Current code only reads `content[0].text`; must iterate all blocks to catch tool_use events |
| Stream parser: ignore tool_result | `event.type === 'user'` events are internal; skip them |

---

## Token Overhead (vs baseline with `--tools ""`)

| Config | Context tokens |
| --- | --- |
| `--tools ""` | ~7,322 |
| `--tools "WebSearch" --permission-mode bypassPermissions` | ~9,855 (cache creation on first call) |

Overhead is ~2,500 tokens extra for the WebSearch tool definition.
This is cached after the first call and becomes a cheap cache read on subsequent calls.
