# UI/UX Improvements Design Spec

**Date:** 2026-03-30
**Status:** Approved

## Overview

Five UI/UX improvements to the chatbot's conversation view: threshold visibility in the stats bar, repositioned bubble actions, auto-collapse for old messages, improved reply-to attachment, and UX polish guided by UI/UX Pro Max recommendations.

## 1. Stats Bar — Summary Threshold Fractions

**Current:** The stats bar shows 7 metrics in two groups (conversation core + summary context) but does not display the summarization trigger thresholds.

**Change:** Add a 3rd group showing unsummarized token count and message count as fractions against their thresholds.

**Format:**
```
msgs 42 · ~3.2kt │ folds 3 · covered 30 (~2.4kt) → ~120t · fresh │ unsummarized ~1.8kt/4kt · 8/12 msgs
```

**Details:**
- New group separated by `│` pipe after the summary group
- Token fraction: `~{unsummarizedTokens}/{SUMMARY_TOKEN_THRESHOLD}` using same `t`/`kt` formatting
- Message fraction: `{unsummarizedMsgCount}/{SUMMARY_MSG_THRESHOLD}`
- Values come from computing `messages.length - summarizedMessageCount` for count, and summing estimated tokens of unsummarized messages for tokens
- Thresholds are read from `electron/config.js` (`SUMMARY_TOKEN_THRESHOLD`, `SUMMARY_MSG_THRESHOLD`) and passed to the renderer via IPC alongside existing stats

**New IPC data fields:**
- `unsummarizedTokens` — estimated tokens of messages not yet covered by summary
- `unsummarizedMsgCount` — number of messages not yet covered by summary
- `summaryTokenThreshold` — value of `SUMMARY_TOKEN_THRESHOLD` from config
- `summaryMsgThreshold` — value of `SUMMARY_MSG_THRESHOLD` from config

## 2. Bubble Action Buttons — Repositioned Below Bubble

**Current:** Copy and reply buttons are absolutely positioned inside the bubble (top-right), shown only on hover.

**Change:** Move all action buttons below the bubble, always visible, right-aligned to the bubble's right edge.

**Button set:**
- **All bubbles:** Copy (clipboard icon + "Copy" label), Reply (arrow icon + "Reply" label)
- **Assistant bubbles only:** Show more / Show less (chevron icon + label) — toggles collapse state
- User bubbles do not get the collapse toggle (they are short enough to always show in full)

**Layout structure:**
```
<div class="messageWrapper">       <!-- flex column, align per role -->
  <div class="agentHeader">...</div>  <!-- agent avatar + name, if assistant -->
  <div class="bubbleGroup">           <!-- max-width: 75%, flex column -->
    <div class="bubble">...</div>
    <div class="actionBar">           <!-- flex row, justify-content: flex-end -->
      <button>Copy</button>
      <button>Reply</button>
      <button>Show more/less</button>  <!-- assistant only -->
    </div>
  </div>
</div>
```

**Styling:**
- Font size: 11px
- Color: `var(--text-muted)` (#5f6368), hover to `var(--text-secondary)`
- Icon size: 12x12 SVG inline
- Gap between buttons: 12px
- Margin-top from bubble: 4px
- "Show more" uses `var(--accent)` color to stand out
- Cursor: pointer on all buttons
- No background or border on buttons

**Removed:** The old `.copyBtn` and `.replyBtn` absolute-positioned overlay styles.

## 3. Auto-Collapse Old Runs

**Concept:** A "run" is one user message plus all agent responses it triggered. Only the latest run is shown fully expanded. All older runs are auto-collapsed.

### Determining Runs

Messages are grouped into runs by walking backward from the end:
1. Find the last user message — this and all subsequent assistant messages form the "latest run"
2. Everything before the latest run is "old" and auto-collapsed

### Collapse Behavior

- **Collapsed state:** Content clamped to 3 lines via CSS `-webkit-line-clamp: 3` with `overflow: hidden`
- **Expanded state:** Full content visible, no clamp
- **Toggle:** Clicking "Show more" expands; clicking "Show less" collapses. This is a per-bubble toggle stored in React state
- **Auto-collapse on new run:** When a new user message is sent, the previously-latest run becomes "old" and all its bubbles auto-collapse. The new run's bubbles start expanded.
- **Manual override persists within session:** If the user manually expands an old bubble, it stays expanded until the page reloads or a new run is sent

### State Management

```jsx
// In App.jsx or ChatArea.jsx
const [collapsedMap, setCollapsedMap] = useState({});
// key: message id, value: true (collapsed) / false (expanded)

// On new run: reset collapsedMap — old messages default to collapsed,
// latest run messages default to expanded
// Manual toggle: set specific message id in collapsedMap
```

**Default behavior** (no entry in collapsedMap):
- Messages in the latest run → expanded
- Messages in older runs → collapsed

### Animation

- Expand/collapse uses `max-height` transition with `ease-out` timing, 200ms duration
- Respects `prefers-reduced-motion` — instant toggle when reduced motion is preferred

### Edge Cases

- Single-message conversations: the one message is the latest run, always expanded
- Streaming bubbles: never collapsed while streaming; collapse state only applies after `stream:end`
- User messages: always fully visible (no collapse toggle), but their action bar (copy, reply) follows the same below-bubble pattern

## 4. Reply-To Quoted Block

**Current:** A small pill chip (`Re: [AgentName] "preview…" ×`) above the textarea.

**Change:** Replace with a quoted block featuring a left accent border, expandable/collapsible on click.

**Layout:**
```
<div class="replyQuote">                    <!-- border-left: 3px solid var(--accent) -->
  <div class="replyQuoteHeader">
    <div class="replyQuoteAgent">
      <avatar />                             <!-- 16x16 circle -->
      <span class="replyQuoteName">Claude</span>
    </div>
    <button class="replyQuoteClose">×</button>
  </div>
  <div class="replyQuoteBody">              <!-- 2-line clamp when collapsed -->
    {message content}
  </div>
  <div class="replyQuoteHint">Click to expand</div>  <!-- only when collapsed -->
</div>
```

**Styling:**
- Border-left: 3px solid `var(--accent)` (#8ab4f8)
- Background: `var(--surface)` at ~50% opacity
- Border-radius: 0 8px 8px 0
- Padding: 8px 12px
- Agent name: 12px bold in accent color
- Avatar: 16x16 circle with agent's avatar icon
- Body text: 13px, `var(--text-secondary)` color, line-height 1.4
- Collapsed: `-webkit-line-clamp: 2`
- Expanded: full content visible, scrollable if very long (max-height: 200px, overflow-y: auto)
- "Click to expand" hint: 10px, `var(--text-muted)`, shown only when collapsed
- Close button: no background/border, `var(--text-muted)`, 16px, hover to `var(--text-primary)`
- Click anywhere on the quote body toggles expand/collapse
- Cursor: pointer on the quote body

**Behavior:**
- Clicking the close button (×) clears `replyToMessage` state
- Clicking the quote body toggles between 2-line clamp and full content
- Clears after sending the message (existing behavior preserved)

## 5. UX Polish (UI/UX Pro Max Recommendations)

Applied from the design system analysis:

- **No hover-only discovery:** All action buttons are always visible (addresses touch-target and hover-vs-tap guidelines)
- **Smooth transitions:** Expand/collapse uses 200ms ease-out (within 150-300ms recommended range)
- **Reduced motion:** All transitions respect `prefers-reduced-motion: reduce`
- **Cursor pointer:** All clickable elements have `cursor: pointer`
- **Color contrast:** Button labels use `var(--text-muted)` (sufficient contrast on dark background); active states use `var(--accent)` which meets 4.5:1 ratio
- **Consistent icon sizing:** All action icons are 12x12, using stroke-based SVGs from the existing codebase style
- **State transitions:** Collapse/expand animates smoothly, not snapping (state-transition guideline)

## Files to Modify

| File | Changes |
|------|---------|
| `electron/config.js` | Export threshold constants (already exists, just need to pass to renderer) |
| `electron/ipc.js` | Compute and include `unsummarizedTokens`, `unsummarizedMsgCount`, threshold values in conversation data sent to renderer |
| `src/components/TopBar.jsx` | Add 3rd stats group with threshold fractions |
| `src/components/TopBar.module.css` | Styles for new stats (reuse existing `.stat`, `.statLabel`, `.statValue`) |
| `src/components/ChatArea.jsx` | Restructure bubble markup (bubbleGroup wrapper), add actionBar, implement collapse state + run detection, remove old overlay buttons |
| `src/components/ChatArea.module.css` | Remove `.copyBtn`/`.replyBtn` overlay styles, add `.bubbleGroup`, `.actionBar`, `.collapsed` clamp styles, expand/collapse transition |
| `src/components/InputBar.jsx` | Replace reply chip with quoted block component |
| `src/components/InputBar.module.css` | Remove `.replyChip` styles, add `.replyQuote*` styles |
| `src/App.jsx` | Pass threshold config values from IPC, manage `collapsedMap` state (or delegate to ChatArea) |

## Out of Scope

- Keyboard shortcuts for collapse/expand
- Persisting collapse state across conversation switches
- Changing the bubble max-width (stays at 75%)
- Modifying the sidebar or agent editor
