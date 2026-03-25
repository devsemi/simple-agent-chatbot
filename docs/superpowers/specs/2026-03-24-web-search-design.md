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
| UI indicator | Per-tool strings in streaming slot | Replaces existing "Thinking…" fallback; no layout changes needed |

---

## CLI Invocation Change

**Before:**

```text
--tools ""
```

**After:**

```text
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

`system` events (e.g. `system/init`, `system/hook_started`) — ignore, same as today.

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

→ Call `onToolStart("WebSearch")` or `onToolStart("WebFetch")`.
Note: `WebFetch` event structure is assumed to be identical; spike confirmed `WebSearch`
only. **Verify `WebFetch` event shape with a spike before merging** — treat this as a
merge gate.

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
  for (const block of event.message?.content ?? []) {
    if (block.type === 'text' && block.text) {
      onChunk(block.text)            // clears indicator implicitly
    } else if (block.type === 'tool_use') {
      if (block.name === 'WebSearch' && onToolStart) onToolStart('WebSearch')
      if (block.name === 'WebFetch'  && onToolStart) onToolStart('WebFetch')
    }
  }
}
// 'user' events (tool_result) → skip
// 'system' events → skip (same as today)
```

---

## Architecture Changes

### `electron/claude.js`

1. Replace `'--tools', ''` with `'--tools', 'WebSearch,WebFetch', '--permission-mode', 'bypassPermissions'`
2. Add optional `onToolStart` callback as 6th parameter to `sendMessage`:

   ```js
   function sendMessage(userMessage, summary, history, onChunk, onRateLimit, onToolStart)
   ```

3. Update stream parser to iterate all content blocks (not just `content[0]`)
4. Emit `onToolStart(toolName)` on `tool_use` blocks for WebSearch and WebFetch

### `electron/ipc.js`

Add `onToolStart` as 6th argument at the `sendMessage` call site:

```js
sendMessage(
  message, summary, history,
  (chunk) => win.webContents.send('stream:chunk', chunk),
  (info)  => win.webContents.send('stream:rate-limit', info),
  (tool)  => win.webContents.send('stream:tool-start', tool)   // NEW
)
```

Payload is a plain tool name string (e.g. `"WebSearch"`), consistent with how
`stream:chunk` passes a plain string.

### `electron/preload.js`

Add `onToolStart` to `window.api`, following the existing cleanup pattern:

```js
onToolStart: (callback) => {
  ipcRenderer.on('stream:tool-start', (_event, tool) => callback(tool))
  return () => ipcRenderer.removeAllListeners('stream:tool-start')
},
```

### `src/App.jsx`

- Add `searchStatus` state: `null | "searching" | "fetching"`
- Add `searchStatus` state: `null | "searching" | "fetching"`
- In `handleSend`, register `onToolStart` as `cleanup5` alongside `cleanup1`–`cleanup4`:

  ```js
  const cleanup5 = window.api.onToolStart((tool) => {
    if (tool === 'WebSearch') setSearchStatus('searching')
    if (tool === 'WebFetch')  setSearchStatus('fetching')
  })
  ```

- On `stream:chunk` → `if (searchStatus) setSearchStatus(null)` (conditional to avoid
  redundant state updates on every streamed token)
- Update all three termination handlers (`onStreamEnd`, `onStreamError`, and the
  existing inline cleanup block) to include `cleanup5()`:

  ```js
  cleanup1(); cleanup2(); cleanup3(); cleanup4(); cleanup5()
  ```

- On `stream:end`   → also `setSearchStatus(null)`
- On `stream:error` → also `setSearchStatus(null)` (prevents indicator sticking on crash)
- In `selectConversation` and `handleNew`, add `setSearchStatus(null)` alongside the
  existing `setStreamingText('')` resets (defensive hygiene)
- Pass `searchStatus` to `ChatArea`

### `src/components/ChatArea.jsx`

The existing "Thinking…" block (renders when `streaming && !streamingText`) is updated
to check `searchStatus` first. The three states in priority order:

| Condition | Displayed text |
| --- | --- |
| `streaming && searchStatus === "searching"` | Searching the web… |
| `streaming && searchStatus === "fetching"` | Fetching page… |
| `streaming && !streamingText` | Thinking… (unchanged fallback) |
| `streaming && streamingText` | Streaming text (unchanged) |

This is a modification of the existing block, not an addition. No new DOM elements or
layout changes required.

---

## Token Overhead

| Config | Context tokens |
| --- | --- |
| `--tools ""` (current) | ~7,322 |
| `--tools "WebSearch,WebFetch"` | ~9,855+ (spike measured `WebSearch` only; `WebFetch` adds additional tokens — treat as approximate until measured) |

Overhead: ~2,500+ extra tokens for tool definitions, cached after the first call.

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
