# Design: Markdown Rendering, Link Visibility, and Inspector Trigger

**Date:** 2026-03-24
**Status:** Approved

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

**Package:** Install `remark-gfm`.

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
- Assistant message bubbles (line 95)
- Streaming bubble (line 102)
- Inspector modal assistant content (line 191)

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

- Assistant bubbles: add `onClick` handler and `cursor: pointer`
- User bubbles: remove `onClick` and set `cursor: default` (inert)

**Context resolution:** Clicking an assistant bubble at index `i` resolves to `messages[i-1]` (the preceding user message) for the context lookup. This means `getDisplayContext`, `extractSummary`, and `groupIntoRuns` all work without modification — they continue to receive a user message and its index.

```jsx
// on assistant bubble click:
onClick={() => {
  const userIdx = i - 1
  setInspecting({ msg: messages[userIdx], index: userIdx })
}}
```

**Modal title:** "Sent context" → "Context sent for this response"

---

## Files Changed

| File | Change |
|------|--------|
| `package.json` | Add `remark-gfm` dependency |
| `src/components/ChatArea.jsx` | Add `MarkdownContent` component; swap `<Markdown>` → `<MarkdownContent>`; move inspector click to assistant bubbles; user bubbles become inert; update modal title |
| `src/theme.css` | Add `.markdown-body` prose + table CSS; add `.markdown-body a` link color |

---

## Out of Scope

- Syntax highlighting for code blocks (separate concern)
- Markdown rendering in user message bubbles (user messages are plain text)
- Inspector for streaming messages (no preceding user message resolved yet)
