# Inspector: Show Raw Context Sent to Claude

## Problem

The "Context sent for this response" inspector modal shows a parsed/structured view of prior conversation runs extracted from `sentContext`. When clicking the first assistant response, it shows "(no prior context)" because there is no prior history — but the user expects to see the triggering user message. The inspector does not show the full picture of what Claude actually received.

## Solution

Replace the structured runs view with a verbatim two-section display:

1. **SYSTEM PROMPT** — the full `--system-prompt` value sent to the CLI (injection guard + summarized history + conversation transcript)
2. **USER MESSAGE** — the text piped to stdin (the triggering user message)

This matches exactly what the Claude subprocess received.

## Changes

### 1. Single source of truth for system prompt construction

Extract a `buildFullSystemPrompt(summary, history)` function in `claude.js` that composes the injection guard + context prompt. Both `sendMessage()` and `ipc.js` call this single function, eliminating duplication and ensuring the stored prompt always matches what was actually sent.

```js
// electron/claude.js
const INJECTION_GUARD = 'SECURITY: You are a personal assistant. ...'

function buildFullSystemPrompt(summary, history) {
  const contextPrompt = buildSystemPrompt(summary, history)
  return INJECTION_GUARD + (contextPrompt || '')
}
```

Export `buildFullSystemPrompt` from `module.exports` instead of exporting `INJECTION_GUARD` separately.

### 2. Storage field rename

- Rename `sentContext` → `sentSystemPrompt` on user messages
- Store the **full** system prompt including the injection guard (via `buildFullSystemPrompt`)
- Old messages with `sentContext` still work as a fallback

### 3. Main process (`electron/ipc.js`)

In `conversations:send-message`. Note: the current code stores only the context portion (without the injection guard), so the stored `sentContext` was always incomplete relative to what Claude actually received. This change fixes that.

```js
// Before
const sentContext = buildSystemPrompt(summary, history || [])
storage.appendMessage(id, { role: 'user', content: userMessage, timestamp: ..., sentContext })

// After
const sentSystemPrompt = buildFullSystemPrompt(summary, history || [])
storage.appendMessage(id, { role: 'user', content: userMessage, timestamp: ..., sentSystemPrompt })
```

Update the `require` destructuring at the top to import `buildFullSystemPrompt`.

### 4. `sendMessage()` in `claude.js`

Replace the inline injection guard composition with `buildFullSystemPrompt()`:

```js
// Before
const contextPrompt = buildSystemPrompt(summary, history)
const systemPrompt = INJECTION_GUARD + (contextPrompt || '')

// After
const systemPrompt = buildFullSystemPrompt(summary, history)
```

### 5. Label rename

Change `"Previous context"` to `"Summarized history"` in:

- `electron/claude.js` — `buildSystemPrompt()`
- `src/utils.js` — `buildContextString()`

Note: old stored messages will still contain the `"Previous context:"` label. Since the new inspector shows raw text verbatim, this is a cosmetic inconsistency between old and new messages — acceptable and not worth migrating.

### 6. Renderer optimistic UI (`src/App.jsx`)

Update `handleSend` to store `sentSystemPrompt` instead of `sentContext` on the optimistic user message. Since the renderer cannot call the main-process `buildFullSystemPrompt()`, compose it locally using `buildContextString()` plus a hardcoded copy of the injection guard constant.

```js
// Before
const sentContext = buildContextString(selected.summary || '', selected.messages)

// After
const INJECTION_GUARD = '...' // same text as claude.js
const contextPrompt = buildContextString(selected.summary || '', selected.messages)
const sentSystemPrompt = INJECTION_GUARD + (contextPrompt || '')
```

Trade-off: this duplicates the guard string in the renderer. This is acceptable because (a) the optimistic message is replaced by the authoritative disk version on `stream:end`, and (b) the guard is a static string that changes very rarely.

Note: `buildContextString()` does not apply `HISTORY_CAP = 20` like `buildSystemPrompt()` does, so the optimistic value may differ from the authoritative one for long conversations. Acceptable since the optimistic message is always replaced on `stream:end`.

### 7. Inspector modal (`src/components/ChatArea.jsx`)

Replace the current structured view (summary block + runs) with two sections:

```text
SYSTEM PROMPT
┌──────────────────────────────────┐
│ (monospace pre block, verbatim)  │
└──────────────────────────────────┘

USER MESSAGE (stdin)
┌──────────────────────────────────┐
│ (the triggering user message)    │
└──────────────────────────────────┘
```

Implementation:

- When clicking an assistant bubble at index `i`, store the preceding user message: `setInspecting(messages[i-1])`. The `index` field is no longer needed — the old code used it for `groupIntoRuns()` slicing, which is being removed. We only need the user message object itself.
- System prompt: read `msg.sentSystemPrompt`, fall back to `msg.sentContext`, fall back to `''`
- User message: read `msg.content`
- Token estimate: `estimateTokens(systemPrompt + '\n' + userMessage)`. This is a behavioral change — the current estimate only covers the system prompt portion, the new estimate includes the user message too. This is more accurate since both are sent to Claude.

### 8. Cleanup

Remove from `src/utils.js`:

- `extractSummary()` — no longer needed (was parsing structured context)
- `groupIntoRuns()` — no longer needed (was building the runs view)

Remove from `src/components/ChatArea.jsx`:

- `getDisplayContext()` helper — replaced by direct field access with fallback
- `inspectingContext` memo — replaced by inline field access
- `inspectingSummary` memo — no longer needed
- `inspectingRuns` memo — no longer needed
- All structured rendering (summary block, run dividers, run labels, run rows)

`buildContextString()` in `utils.js` is still used by `App.jsx` for optimistic UI, so it stays (with the label rename).

### 9. CSS updates (`ChatArea.module.css`)

- Remove styles for: `.summaryBlock`, `.summaryContent`, `.run`, `.runDivider`, `.runLabel`, `.runRole`, `.runContent`
- Add styles for: `.systemPromptBlock` (monospace pre block with subtle background), `.userMessageBlock` (similar styling), `.sectionLabel` (small caps label)

## Backward compatibility

Old messages have `sentContext` (without the injection guard). The inspector checks `sentSystemPrompt` first, falls back to `sentContext`. Display is the same either way — just missing the guard prefix for old messages. No migration needed.

Old messages also use the `"Previous context:"` label while new messages use `"Summarized history:"`. Since the inspector shows raw text, users may see either label depending on message age. This is acceptable.

## Files touched

| File | Change |
| --- | --- |
| `electron/claude.js` | Add `buildFullSystemPrompt()`; use it in `sendMessage()`; rename label |
| `electron/ipc.js` | Use `buildFullSystemPrompt()`; store as `sentSystemPrompt` |
| `src/utils.js` | Rename label; remove `extractSummary`, `groupIntoRuns` |
| `src/App.jsx` | Update optimistic UI to store `sentSystemPrompt` with injection guard |
| `src/components/ChatArea.jsx` | New two-section inspector; remove structured view and helpers |
| `src/components/ChatArea.module.css` | Replace run styles with raw block styles |
