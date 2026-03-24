# Design: Markdown Rendering, Link Visibility, and Inspector Trigger

**Date:** 2026-03-24
**Status:** Reviewed

---

## Problem

Three UI issues identified in the chat app:

1. **Markdown not rendered correctly** — tables render as raw `|`-delimited text because `react-markdown` does not support GitHub Flavored Markdown (GFM) tables without the `remark-gfm` plugin. Other prose elements (headings, lists) lack spacing.
2. **Links are hard to see** — no `a` link styling exists in `theme.css`. Browser default link blue (`#0000EE`) is nearly invisible on the dark background.
3. **Inspector trigger is counterintuitive** — clicking a *sent* user bubble to see context is not the natural action; clicking the *response* to see what prompted it is more intuitive.

---

## Approach

Option B: targeted fixes plus extracting a shared `<MarkdownContent>` component to avoid repeating the `remark-gfm` plugin wiring in 3 places.

---

## Design

### 1. Markdown Rendering

**Package:** Install `remark-gfm`. The project uses `react-markdown` v10 — use `remark-gfm` v4.x, which is compatible with `react-markdown` v8+.

**Component:** Add a `MarkdownContent` component at the top of `ChatArea.jsx`:

```jsx
function MarkdownContent({ children }) {
  return (
    <div className="markdown-body">
      <Markdown remarkPlugins={[remarkGfm]}>{children}</Markdown>
    </div>
  )
}
```

Replace all 3 bare `<Markdown>` calls in `ChatArea.jsx` with `<MarkdownContent>`:
- Inside the `messages.map()` assistant branch (where `msg.role !== 'user'`)
- Inside the streaming bubble `<div>` (rendered outside the map when `streaming && streamingText`)
- Inside the inspector modal's `run.assistant` block (where assistant content is rendered per-run)

The third replacement (inspector modal) also ties sections 1 and 3 together: the modal renders prior assistant messages as markdown, and those now benefit from GFM support too.

**CSS:** Scope all markdown-specific styles to `.markdown-body` in `theme.css` to prevent bleed into non-markdown UI elements. Styles to add:
- Prose spacing: `p`, `ul`, `ol`, `li`, `h1`–`h6`, `blockquote`
- Table styles: `table`, `th`, `td` with borders and padding
- Remove default top margin on first child (`> *:first-child { margin-top: 0 }`)

### 2. Link Color

Add inside `.markdown-body` in `theme.css`:

```css
.markdown-body a {
  color: var(--accent);        /* #8ab4f8 */
  text-decoration: underline;
}
.markdown-body a:hover {
  opacity: 0.8;
}
```

Uses the existing `--accent` token — no new color introduced.

### 3. Inspector Trigger

**Trigger moves from user bubble → assistant bubble.**

- Persisted assistant message bubbles: add `onClick` handler and `cursor: pointer`
- User bubbles: remove `onClick` and set `cursor: default` (inert)
- **Streaming bubble**: does not receive an `onClick` and keeps `cursor: default` — it looks like an assistant bubble but represents an in-flight response with no preceding user message index resolved yet
- Modal title: `<strong>Sent context</strong>` (in the modal header section of `ChatArea.jsx`) → `<strong>Context sent for this response</strong>`

**Context resolution:** Clicking an assistant bubble at index `i` resolves to `messages[i-1]` (the preceding user message) for the context lookup. This means `getDisplayContext`, `extractSummary`, and `groupIntoRuns` all work without modification.

**Edge case — `i === 0`:** An assistant message at index 0 would have no preceding user message. This is structurally impossible under the current send flow (all conversations begin with a user message), but the click handler should guard against it with a no-op:

```jsx
// on assistant bubble click:
onClick={() => {
  if (i === 0) return
  setInspecting({ msg: messages[i - 1], index: i - 1 })
}}
```

---

## Files Changed

| File | Change |
|------|--------|
| `package.json` | Add `remark-gfm` v4.x dependency |
| `src/components/ChatArea.jsx` | Add `MarkdownContent` component; replace 3× `<Markdown>` with `<MarkdownContent>`; move inspector click to persisted assistant bubbles with `i === 0` guard; user bubbles become inert; streaming bubble keeps no click handler; update modal title |
| `src/theme.css` | Add `.markdown-body` prose + table CSS; add `.markdown-body a` link color |

---

## Out of Scope

- Syntax highlighting for code blocks (separate concern)
- Markdown rendering in user message bubbles (user messages are plain text)
- Inspector on the streaming bubble (in-flight response, no resolved user message index)
