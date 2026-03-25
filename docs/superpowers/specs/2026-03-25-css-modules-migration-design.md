# CSS Modules Migration Design

**Date:** 2026-03-25
**Scope:** Refactor all inline `style={{}}` objects in the React renderer to CSS Modules (`.module.css` per component), replacing JS-driven hover state with CSS where possible.

---

## Goals

- Remove all inline `style={{}}` from JSX across all 5 files
- Preserve exact visual output and all existing behavior
- Replace `Sidebar`'s `hoveredId` React state with CSS `:hover`
- Add `:hover`/`:focus-visible` pseudo-classes where inline styles made them impossible
- Keep `var(--*)` tokens from `theme.css` — no hardcoded color values

## Non-Goals

- No CSS-in-JS runtime (styled-components, Emotion, etc.)
- No Tailwind or utility framework
- No `clsx` dependency
- No CSS transitions (deferred to follow-up)
- No visual design changes

---

## File Structure

```text
src/
  App.module.css           ← new
  theme.css                ← keep; remove .chat-input (moves to InputBar.module.css)
  components/
    TopBar.module.css      ← new
    InputBar.module.css    ← new (absorbs .chat-input from theme.css)
    Sidebar.module.css     ← new
    ChatArea.module.css    ← new
```

---

## Naming Conventions

- Semantic, not presentational: `.bubble` not `.blueRoundedBox`
- Role variants as modifier classes using the role string directly: `.user`, `.assistant`
  - Enables `styles[msg.role]` — no ternary needed
- State modifiers: `.inspectable`, `.active`, `.selected`, `.editing`, `.streaming`
- Structural containers: `.root`, `.header`, `.body`, `.footer`, `.list`, `.item`, `.actions`
- Conditional class composition via `.filter(Boolean).join(' ')`:

  ```js
  [styles.bubble, styles[msg.role], inspectable && styles.inspectable]
    .filter(Boolean).join(' ')
  ```

---

## Component Plans

### 1. TopBar (simplest)

**Classes:** `.root`, `.title`, `.empty`

`.title` and `.empty` are sibling alternatives — both are `<span>` children of `.root`, rendered mutually exclusively. They are not a base+modifier pair. No dynamic states. Straightforward 1:1 conversion.

---

### 2. InputBar

**Classes:** `.root`, `.row`, `.textarea`, `.sendBtn`, `.sendBtn.active`

- `.chat-input` placeholder rules move from `theme.css` into `InputBar.module.css`. The `className="chat-input"` attribute on the `<textarea>` JSX is replaced with `className={styles.textarea}`.
- Send button: `.sendBtn` base + `.active` modifier (changes background/color/cursor)
- The existing `transition: 'background 0.15s'` on the send button is preserved in `.sendBtn` — it is a pre-existing transition, not a new one, so it does not conflict with the no-new-transitions non-goal.
- **New:** `:hover` on `.sendBtn.active` — slightly lighter accent
- **New:** Focus glow on `.row` wrapper: use `.row:focus-within` (not `:focus-visible` — `.row` is a `<div>` and never receives focus directly; `:focus-within` fires when any descendant is focused). Remove the browser default outline on `.textarea` with `outline: none`.

---

### 3. Sidebar

**Classes:** `.root`, `.header`, `.newBtn`, `.list`, `.item`, `.item.selected`, `.nameSpan`, `.nameSpan.selected`, `.actions`, `.editInput`, `.empty`, `.actionBtn`

Key changes:

- **Remove `hoveredId` state**, `setHoveredId`, `onMouseEnter`, `onMouseLeave` entirely
- Item hover background: `.item:hover` in CSS
- `.actions` hidden by default (`display: none`), shown via `.item:hover .actions { display: flex }`
- The existing `editingId` guard (`hoveredId === conv.id && editingId !== conv.id`) is partially replaced by CSS but the edit-mode suppression must be handled explicitly: add `className={editingId === conv.id ? styles.item + ' ' + styles.editing : styles.item}` (or equivalent filter composition) to the item div, and add `.item.editing .actions { display: none }` in the CSS. This ensures rename-action buttons do not appear while the rename input is active.
- Selected state: `.item.selected` for background + left border; `.nameSpan.selected` for color
- **New:** `:hover` on `.newBtn`
- **New:** `:hover` on `.actionBtn`

---

### 4. ChatArea (most complex)

**Classes:**

| Class | Element |
| --- | --- |
| `.root` | Outer scroll container |
| `.empty` | "No conversations yet" state |
| `.bubble` | Base message bubble |
| `.user` | User bubble modifier |
| `.assistant` | Assistant bubble modifier |
| `.inspectable` | Clickable assistant bubble |
| `.duration` | Response time label |
| `.status` | Thinking/Searching/Fetching text |
| `.streaming` | In-flight streaming bubble (reduced opacity) |
| `.overlay` | Inspector modal backdrop |
| `.modal` | Inspector modal panel |
| `.modalHeader` | Flex row containing title + token count |
| `.modalTitle` | "Context sent for this response" `<strong>` |
| `.modalTokens` | "~N tokens" `<span>` |
| `.modalBody` | Scrollable context content |
| `.modalClose` | Close button |
| `.run` | Each conversation run block |
| `.runLabel` | "RUN N" / "PREVIOUS SESSION SUMMARY" label |
| `.runDivider` | `<hr>` separator between runs |
| `.runRole` | "User:" / "Assistant:" label `<span>` (font-weight 500) |
| `.runContent` | Pre-wrapped content `<span>` (white-space: pre-wrap, word-break: break-word) |
| `.summaryContent` | Pre-wrapped summary body `<div>` (same pre-wrap treatment as `.runContent`) |
| `.noContext` | "(no prior context)" muted span |

Bubble composition:

```js
[styles.bubble, styles[msg.role], inspectable && styles.inspectable]
  .filter(Boolean).join(' ')
```

Streaming bubble:

```js
[styles.bubble, styles.assistant, styles.streaming].join(' ')
```

**New:** `:hover` opacity on `.bubble.inspectable`
**New:** `:hover` tint on `.modalClose`

---

### 5. App

**Classes:** `.root`, `.banner`, `.layout`, `.main`, `.errorScreen`

No dynamic states. Layout shell only.

---

## CSS Enhancements Summary

These are additions that inline styles could not provide:

| File | Enhancement |
| --- | --- |
| `Sidebar` | `:hover` replaces `hoveredId` JS state entirely |
| `Sidebar` | `.item:hover .actions` replaces `hoveredId` conditional render |
| `Sidebar` | `:hover` on New button |
| `Sidebar` | `:hover` on action buttons (✎ ✕) |
| `InputBar` | `:hover` on active send button |
| `InputBar` | `:focus-within` glow on `.row` wrapper (fires when textarea is focused) |
| `ChatArea` | `:hover` opacity on inspectable bubble |
| `ChatArea` | `:hover` tint on inspector close button |

---

## Migration Order

1. `TopBar` — warmup, no risk
2. `InputBar` — one dynamic state, good practice run
3. `Sidebar` — JS state removal; highest behavioral change
4. `ChatArea` — most CSS, lowest behavioral change
5. `App` — shell-only, no dynamic states

Each step: inline styles and CSS Modules coexist across files during transition. A file is fully migrated when its `style={{}}` count reaches zero.

---

## Acceptance Criteria

- Zero `style={{}}` remaining in any of the 5 files after migration
- `hoveredId` state removed from `Sidebar`
- `.chat-input` removed from `theme.css` (moved to `InputBar.module.css`)
- All `var(--*)` tokens preserved — no hardcoded hex values in module files
- Visual output identical to pre-migration
- All existing behaviors preserved (inspect modal, rename/delete on hover, disabled send button, streaming, rate limit banner)
- Rename/delete action buttons are hidden while the rename input is active (`.item.editing .actions { display: none }`)
- `className="chat-input"` removed from `InputBar.jsx` `<textarea>`; replaced with `className={styles.textarea}`
