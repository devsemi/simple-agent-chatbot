# Web Search Feature — Design Spec

**Date:** 2026-03-24
**Status:** Approved

---

## Problem

The chatbot uses Claude CLI as a subprocess with `--tools ""`, which disables all tools.
This means Claude cannot access current information and gives outdated or "I don't know"
responses to queries about recent events, live data, or time-sensitive topics.

---

## Goal

Enable Claude to autonomously search the web when it judges a query needs current
information. Show a "Searching the web…" or "Fetching page…" indicator in the UI
during the network operation so the user understands why there is a delay.

---

## Decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Who decides when to search? | Claude (autonomous) | Avoids wasted searches on static questions |
| Tools to enable | `WebSearch`, `WebFetch` | WebFetch pairs naturally with search (fetch a found URL); all other tools are risky or irrelevant for a chatbot |
| Permission mode | `bypassPermissions` | `dontAsk` denies tools silently; `bypassPermissions` allows them without prompting |
| UI indicator | Per-tool strings in streaming slot | Natural placement; no layout changes needed |

---

## CLI Invocation Change

**Before:**
```
--tools ""
```

**After:**
```
--tools "WebSearch,WebFetch" --permission-mode bypassPermissions
```

Full command template:
```bash
claude -p --output-format stream-json \
  --tools "WebSearch,WebFetch" \
  --permission-mode bypassPermissions \
  --disable-slash-commands \
  --setting-sources project,local \
  [--system-prompt "..."]
```

---

## Stream Event Handling

When tools are enabled, `assistant` events may carry `tool_use` content blocks instead
of (or in addition to) text blocks. The parser must iterate all content blocks.

### New event types to handle

**Tool use initiated** (Claude is about to search/fetch):
```json
{
  "type": "assistant",
  "message": {
    "content": [
      {
        "type": "tool_use",
        "name": "WebSearch",
        "input": { "query": "latest AI news March 2026" }
      }
    ]
  }
}
```
→ Call `onToolStart("WebSearch")` or `onToolStart("WebFetch")`

**Tool result** (search results fed back to Claude):
```json
{
  "type": "user",
  "message": {
    "content": [{ "type": "tool_result", "content": "Web search results..." }]
  }
}
```
→ Ignore. Internal CLI machinery; not displayed to user.

**Multiple searches per response:** Claude may call WebSearch more than once before
responding. The tool indicator should remain visible until text starts streaming.

### Updated parser logic (pseudocode)

```js
if (event.type === 'assistant') {
  for (const block of event.message.content) {
    if (block.type === 'text' && block.text) {
      onChunk(block.text)            // clears indicator implicitly
    } else if (block.type === 'tool_use') {
      if (block.name === 'WebSearch') onToolStart('WebSearch')
      if (block.name === 'WebFetch')  onToolStart('WebFetch')
    }
  }
}
// 'user' events (tool_result) → skip
```

---

## Architecture Changes

### `electron/claude.js`

1. Replace `'--tools', ''` with `'--tools', 'WebSearch,WebFetch', '--permission-mode', 'bypassPermissions'`
2. Add optional `onToolStart` callback parameter to `sendMessage`
3. Update stream parser to iterate all content blocks (not just `content[0]`)
4. Emit `onToolStart(toolName)` on `tool_use` blocks for WebSearch and WebFetch

### `electron/ipc.js`

Wire `onToolStart` to emit `stream:tool-start` IPC event with `{ id, tool }` payload.

### `electron/preload.js`

Expose `onToolStart(callback)` on `window.api` alongside existing `onChunk`/`onEnd`.

### `src/App.jsx`

- Add `searchStatus` state: `null | "searching" | "fetching"`
- On `stream:tool-start`:
  - `"WebSearch"` → `setSearchStatus("searching")`
  - `"WebFetch"` → `setSearchStatus("fetching")`
- On `stream:chunk` → `setSearchStatus(null)`
- On `stream:end` → `setSearchStatus(null)`
- Pass `searchStatus` to `ChatArea`

### `src/components/ChatArea.jsx`

In the streaming bubble area, when `searchStatus` is set and `streamingText` is empty:

| `searchStatus` | Displayed text |
| --- | --- |
| `"searching"` | Searching the web… |
| `"fetching"` | Fetching page… |
| `null` | Nothing (normal streaming) |

The indicator occupies the same slot as the streaming text. No layout changes required.

---

## Token Overhead

| Config | Context tokens |
| --- | --- |
| `--tools ""` (current) | ~7,322 |
| `--tools "WebSearch,WebFetch"` | ~9,855 (cache creation on first call; cached reads after) |

Overhead: ~2,500 extra tokens for tool definitions, cached after the first call.

---

## What Is Not Changing

- Conversation storage format (no changes to JSON files)
- Summary generation subprocess (keeps `--tools ""`)
- All other IPC events (`stream:chunk`, `stream:end`, `stream:rate-limit`)
- Sidebar, TopBar, InputBar, sent-context inspector

---

## Spike Reference

See `docs/query-example/spike-web-search-events.md` for raw event observations,
failed approaches, and the confirmed working command.
