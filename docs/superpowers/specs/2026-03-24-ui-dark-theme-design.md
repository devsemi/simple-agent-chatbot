# UI Dark Theme — Design Spec

**Date:** 2026-03-24
**Scope:** Visual polish only. No structural, logic, or IPC changes.

## Goal

Apply a Gemini-inspired dark theme to the app using CSS variables. Improve readability with a proper font scale. No shadows, gradients, or animations — flat and minimal.

## Approach

Introduce a single `src/theme.css` file that declares all CSS variables. Import it once in `src/index.jsx`. Migrate every component from inline `style={{}}` values to `var(--*)` references. No new components; no logic changes.

## Color Palette

| Variable | Value | Usage |
| --- | --- | --- |
| `--bg` | `#131314` | Main background (chat area, topbar, input area) |
| `--surface` | `#1e1f20` | Sidebar, assistant bubble, input field |
| `--surface-hover` | `#2a2a2a` | Hover states, code block backgrounds |
| `--border` | `#2a2a2a` | All borders and dividers |
| `--text-primary` | `#e0e0e0` | Main readable text |
| `--text-secondary` | `#9aa0a6` | Inactive sidebar items, labels |
| `--text-muted` | `#5f6368` | Placeholders, "Thinking…" indicator |
| `--accent` | `#8ab4f8` | Active sidebar item highlight, inline code, send button |
| `--user-bubble-bg` | `#1e3a5f` | User message bubble background |
| `--user-bubble-text` | `#c8e0ff` | User message bubble text |

## Typography

Base font: `system-ui` (maps to SF Pro on macOS — no change needed).

| Element | Size | Weight |
| --- | --- | --- |
| Messages (user & assistant) | 16px | 400 |
| Sidebar items, buttons | 15px | 400 |
| TopBar title | 16px | 500 |
| Inline code | 14px | 400 |
| Secondary text, "Thinking…" | 13px | 400 |

Line height for message bubbles: `1.6`.

## Message Bubbles

Both user and assistant use bubble style:

- **User:** right-aligned, `background: var(--user-bubble-bg)`, `color: var(--user-bubble-text)`, `border-radius: 18px 18px 4px 18px`
- **Assistant:** left-aligned, `background: var(--surface)`, `color: var(--text-primary)`, `border-radius: 18px 18px 18px 4px`
- Max width: 75% of chat area
- Padding: `10px 16px`
- Gap between messages: `14px`

## Input Bar

Pill-shaped input: `border-radius: 26px`, `background: var(--surface)`, `border: 1px solid var(--border)`.
Send button: circular, `background: var(--accent)`, `color: var(--bg)`, 32×32px.

## Active Sidebar Item

Active conversation: `background: var(--user-bubble-bg)`, `color: var(--user-bubble-text)`, left border `2px solid var(--accent)`.
Inactive items: `color: var(--text-secondary)`, hover `background: var(--surface)`.

## Files Changed

| File | Change |
| --- | --- |
| `src/theme.css` | **New.** All CSS variable declarations |
| `src/index.jsx` | Add `import './theme.css'` |
| `src/App.jsx` | Rate-limit banner: `background: var(--surface)`, `border-color: var(--border)`, `color: var(--text-secondary)`; root `background: var(--bg)` |
| `src/components/Sidebar.jsx` | Full restyle with CSS variables |
| `src/components/TopBar.jsx` | Background, border, font size |
| `src/components/ChatArea.jsx` | Bubble colors, border-radius, font sizes, inline code style, "Thinking…" color |
| `src/components/InputBar.jsx` | Pill shape, background, border, send button |

## Out of Scope

- Dark/light toggle
- Custom font (system-ui is sufficient on macOS)
- Shadows, gradients, animations
- Layout/structural changes
- IPC or data changes
