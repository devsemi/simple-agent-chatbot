# UI Dark Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply a Gemini-inspired dark theme to all UI components using CSS variables.

**Architecture:** Introduce `src/theme.css` with all color/size variables, import it once in `src/index.jsx`, then migrate each component's inline `style={{}}` values to `var(--*)` references. No logic changes anywhere.

**Tech Stack:** React, Electron, Vite, plain CSS variables (no CSS-in-JS)

---

## File Map

| File | Action |
| --- | --- |
| `src/theme.css` | **Create** — all CSS variable declarations + textarea placeholder rule |
| `src/index.jsx` | **Modify** — add `import './theme.css'` |
| `src/App.jsx` | **Modify** — root div bg, rate-limit banner colors |
| `src/components/Sidebar.jsx` | **Modify** — full restyle |
| `src/components/TopBar.jsx` | **Modify** — full restyle |
| `src/components/ChatArea.jsx` | **Modify** — bubbles, inspect modal, streaming states |
| `src/components/InputBar.jsx` | **Modify** — pill wrapper, textarea, send button |

---

## Task 1: Create `src/theme.css`

**Files:**

- Create: `src/theme.css`

- [ ] **Step 1: Create the file**

```css
/* src/theme.css */
:root {
  --bg:               #131314;
  --surface:          #1e1f20;
  --surface-hover:    #2a2a2a;
  --border:           #2a2a2a;
  --text-primary:     #e0e0e0;
  --text-secondary:   #9aa0a6;
  --text-muted:       #5f6368;
  --accent:           #8ab4f8;
  --user-bubble-bg:   #1e3a5f;
  --user-bubble-text: #c8e0ff;
}

/* Placeholder color can't be set via inline style — needs CSS */
.chat-input::placeholder {
  color: var(--text-muted);
}

.chat-input:disabled::placeholder {
  color: var(--text-muted);
  opacity: 0.6;
}

/* Inline code rendered by react-markdown */
code {
  background: var(--surface-hover);
  color: var(--accent);
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 0.875em;
}

/* Fenced code blocks rendered by react-markdown */
pre {
  background: var(--surface-hover);
  border-radius: 6px;
  padding: 12px 16px;
  overflow-x: auto;
}

pre code {
  background: transparent;
  padding: 0;
  font-size: 0.875em;
  color: var(--text-primary);
}
```

- [ ] **Step 2: Commit**

```bash
git add src/theme.css
git commit -m "feat: add dark theme CSS variables"
```

---

## Task 2: Wire theme into app entry point and `App.jsx`

**Files:**

- Modify: `src/index.jsx`
- Modify: `src/App.jsx`

- [ ] **Step 1: Import theme in `src/index.jsx`**

Add one line after the existing imports:

```jsx
import './theme.css'
```

Full file after change:

```jsx
import React from 'react'
import { createRoot } from 'react-dom/client'
import './theme.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(<App />)
```

- [ ] **Step 2: Update root layout background in `App.jsx`**

Change the outer `<div>` style from:

```jsx
<div style={{ display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: 'system-ui' }}>
```

to:

```jsx
<div style={{ display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: 'system-ui', background: 'var(--bg)', color: 'var(--text-primary)' }}>
```

- [ ] **Step 3: Update rate-limit banner colors**

Change:

```jsx
<div style={{ background: '#fff3cd', padding: '8px 16px', fontSize: 13, borderBottom: '1px solid #ffc107' }}>
```

to:

```jsx
<div style={{ background: 'var(--surface)', padding: '8px 16px', fontSize: 13, borderBottom: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
```

- [ ] **Step 4: Start dev server and verify dark background appears**

```bash
npm run dev:renderer
# In a second terminal:
NODE_ENV=development npm run dev:electron
```

The app background should now be near-black (#131314). Sidebar and chat area will still have their old light colors — that's expected.

- [ ] **Step 5: Commit**

```bash
git add src/index.jsx src/App.jsx
git commit -m "feat: wire dark theme — root bg and rate-limit banner"
```

---

## Task 3: Restyle `Sidebar.jsx`

**Files:**

- Modify: `src/components/Sidebar.jsx`

- [ ] **Step 1: Replace the outer container style**

Change:

```jsx
<div style={{
  width: 220,
  borderRight: '1px solid #ddd',
  display: 'flex',
  flexDirection: 'column',
  background: '#f5f5f5',
}}>
```

to:

```jsx
<div style={{
  width: 220,
  borderRight: '1px solid var(--border)',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--bg)',
}}>
```

- [ ] **Step 2: Replace the header (New button wrapper) style**

Change:

```jsx
<div style={{ padding: '12px 8px', borderBottom: '1px solid #ddd' }}>
```

to:

```jsx
<div style={{ padding: '12px 8px', borderBottom: '1px solid var(--border)' }}>
```

- [ ] **Step 3: Replace the New button style**

Change:

```jsx
style={{ width: '100%', padding: '6px 0', cursor: 'pointer' }}
```

to:

```jsx
style={{
  width: '100%',
  padding: '8px 0',
  cursor: 'pointer',
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 6,
  color: 'var(--text-primary)',
  fontSize: 15,
}}
```

- [ ] **Step 4: Replace conversation item container style**

Change:

```jsx
style={{
  display: 'flex',
  alignItems: 'center',
  padding: '10px 12px',
  cursor: 'pointer',
  background: conv.id === selectedId ? '#dce8ff' : 'transparent',
  borderBottom: '1px solid #eee',
}}
```

to:

```jsx
style={{
  display: 'flex',
  alignItems: 'center',
  padding: '11px 14px',
  cursor: 'pointer',
  background: conv.id === selectedId
    ? 'var(--user-bubble-bg)'
    : hoveredId === conv.id ? 'var(--surface)' : 'transparent',
  borderBottom: '1px solid var(--border)',
  borderLeft: conv.id === selectedId ? '2px solid var(--accent)' : '2px solid transparent',
}}
```

- [ ] **Step 5: Replace conversation name span style**

Change:

```jsx
style={{
  flex: 1,
  fontSize: 13,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}}
```

to:

```jsx
style={{
  flex: 1,
  fontSize: 15,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  color: conv.id === selectedId ? 'var(--user-bubble-text)' : 'var(--text-secondary)',
}}
```

- [ ] **Step 6: Replace empty state style**

Change:

```jsx
<div style={{ padding: 12, fontSize: 12, color: '#999' }}>
```

to:

```jsx
<div style={{ padding: 12, fontSize: 13, color: 'var(--text-muted)' }}>
```

- [ ] **Step 7: Verify sidebar looks correct in the running app**

Sidebar should show: dark background, white-ish New button, muted text for inactive items, blue-tinted active item with left accent border.

- [ ] **Step 8: Commit**

```bash
git add src/components/Sidebar.jsx
git commit -m "feat: restyle Sidebar with dark theme"
```

---

## Task 4: Restyle `TopBar.jsx`

**Files:**

- Modify: `src/components/TopBar.jsx`

> **Note:** As of the last refactor, `TopBar.jsx` contains only a title span — rename/delete controls were moved to `Sidebar.jsx`. The replacement below is the complete return block.

- [ ] **Step 1: Replace full component styles**

Replace the entire return block with:

```jsx
return (
  <div style={{
    height: 52,
    borderBottom: '1px solid var(--border)',
    display: 'flex',
    alignItems: 'center',
    padding: '0 18px',
    background: 'var(--bg)',
  }}>
    {!conversation
      ? <span style={{ color: 'var(--text-muted)', fontSize: 15 }}>No conversations</span>
      : <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--text-primary)' }}>{conversation.name}</span>
    }
  </div>
)
```

- [ ] **Step 2: Verify topbar looks correct**

Should show dark background, conversation name in `#e0e0e0`.

- [ ] **Step 3: Commit**

```bash
git add src/components/TopBar.jsx
git commit -m "feat: restyle TopBar with dark theme"
```

---

## Task 5: Restyle `ChatArea.jsx`

**Files:**

- Modify: `src/components/ChatArea.jsx`

- [ ] **Step 1: Replace outer scroll container style**

Change:

```jsx
<div style={{
  flex: 1,
  overflowY: 'auto',
  padding: '16px 20px',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
}}>
```

to:

```jsx
<div style={{
  flex: 1,
  overflowY: 'auto',
  padding: '20px 24px',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  background: 'var(--bg)',
}}>
```

- [ ] **Step 2: Replace message bubble styles**

Change:

```jsx
style={{
  alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
  maxWidth: '75%',
  background: msg.role === 'user' ? '#0070f3' : '#f0f0f0',
  color: msg.role === 'user' ? '#fff' : '#000',
  borderRadius: 12,
  padding: '8px 14px',
  fontSize: 14,
  cursor: msg.role === 'user' ? 'pointer' : 'default',
}}
```

to:

```jsx
style={{
  alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
  maxWidth: '75%',
  background: msg.role === 'user' ? 'var(--user-bubble-bg)' : 'var(--surface)',
  color: msg.role === 'user' ? 'var(--user-bubble-text)' : 'var(--text-primary)',
  borderRadius: msg.role === 'user' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
  padding: '10px 16px',
  fontSize: 16,
  lineHeight: 1.6,
  cursor: msg.role === 'user' ? 'pointer' : 'default',
}}
```

- [ ] **Step 3: Replace streaming bubble style**

Change:

```jsx
<div style={{
  alignSelf: 'flex-start',
  maxWidth: '75%',
  background: '#f0f0f0',
  borderRadius: 12,
  padding: '8px 14px',
  fontSize: 14,
  opacity: 0.85,
}}>
```

to:

```jsx
<div style={{
  alignSelf: 'flex-start',
  maxWidth: '75%',
  background: 'var(--surface)',
  color: 'var(--text-primary)',
  borderRadius: '18px 18px 18px 4px',
  padding: '10px 16px',
  fontSize: 16,
  lineHeight: 1.6,
  opacity: 0.9,
}}>
```

- [ ] **Step 4: Replace "Thinking…" style**

Change:

```jsx
<div style={{ alignSelf: 'flex-start', color: '#999', fontSize: 13 }}>
```

to:

```jsx
<div style={{ alignSelf: 'flex-start', color: 'var(--text-muted)', fontSize: 14 }}>
```

- [ ] **Step 5: Replace empty conversation state style**

Change:

```jsx
<div style={{
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#999',
  fontSize: 14,
}}>
```

to:

```jsx
<div style={{
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--text-muted)',
  fontSize: 15,
  background: 'var(--bg)',
}}>
```

- [ ] **Step 6: Replace inspect modal styles**

Replace the modal backdrop div style:

```jsx
style={{
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.4)',
  ...
}}
```

to:

```jsx
style={{
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.6)',
  ...
}}
```

Replace the modal panel div style:

```jsx
style={{
  background: '#fff',
  borderRadius: 8,
  padding: 20,
  ...
}}
```

to:

```jsx
style={{
  background: 'var(--surface)',
  borderRadius: 8,
  padding: 20,
  border: '1px solid var(--border)',
  ...
}}
```

Replace the modal header token count color:

```jsx
<span style={{ fontSize: 12, color: '#666' }}>
```

to:

```jsx
<span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
```

Replace the `<strong>` title:

```jsx
<strong style={{ fontSize: 14 }}>Sent context</strong>
```

to:

```jsx
<strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>Sent context</strong>
```

Replace the context body area:

```jsx
style={{
  flex: 1,
  overflowY: 'auto',
  fontSize: 12,
  lineHeight: 1.5,
  background: '#f5f5f5',
  padding: 12,
  borderRadius: 4,
}}
```

to:

```jsx
style={{
  flex: 1,
  overflowY: 'auto',
  fontSize: 13,
  lineHeight: 1.5,
  background: 'var(--bg)',
  color: 'var(--text-primary)',
  padding: 12,
  borderRadius: 4,
}}
```

Replace `(no prior context)` span:

```jsx
<span style={{ color: '#999' }}>(no prior context)</span>
```

to:

```jsx
<span style={{ color: 'var(--text-muted)' }}>(no prior context)</span>
```

Replace section label divs (PREVIOUS SESSION SUMMARY, RUN N):

```jsx
style={{ fontWeight: 600, fontSize: 11, color: '#666', marginBottom: 4 }}
```

to:

```jsx
style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}
```

(Apply to both label divs.)

Replace the `<hr>` divider:

```jsx
<hr style={{ border: 'none', borderTop: '1px solid #ddd', margin: '10px 0' }} />
```

to:

```jsx
<hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '10px 0' }} />
```

- [ ] **Step 7: Verify chat area in running app**

Send a test message. Both bubbles should appear in dark colors. Click a user bubble — the inspect modal should open with dark background. "Thinking…" should appear in muted gray.

- [ ] **Step 8: Commit**

```bash
git add src/components/ChatArea.jsx
git commit -m "feat: restyle ChatArea with dark theme"
```

---

## Task 6: Restyle `InputBar.jsx`

**Files:**

- Modify: `src/components/InputBar.jsx`

- [ ] **Step 1: Replace the outer container and restructure to pill layout**

The current layout has a bare textarea + button side by side. Replace the entire return block:

```jsx
return (
  <div style={{
    borderTop: '1px solid var(--border)',
    padding: '14px 18px',
    background: 'var(--bg)',
  }}>
    <div style={{
      display: 'flex',
      alignItems: 'flex-end',
      gap: 8,
      background: 'var(--surface)',
      border: '1px solid var(--border)',
      borderRadius: 26,
      padding: '8px 8px 8px 18px',
    }}>
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={() => { composing.current = false }}
        disabled={disabled}
        placeholder={disabled && !value ? 'Create a conversation to start' : 'Type your message…'}
        rows={3}
        className="chat-input"
        style={{
          flex: 1,
          resize: 'none',
          fontSize: 16,
          padding: '4px 0',
          border: 'none',
          outline: 'none',
          background: 'transparent',
          color: 'var(--text-primary)',
          fontFamily: 'system-ui',
          lineHeight: 1.5,
          opacity: disabled ? 0.5 : 1,
        }}
      />
      <button
        onClick={submit}
        disabled={disabled || !value.trim()}
        style={{
          flexShrink: 0,
          width: 32,
          height: 32,
          borderRadius: '50%',
          border: 'none',
          background: (disabled || !value.trim()) ? 'var(--surface-hover)' : 'var(--accent)',
          color: (disabled || !value.trim()) ? 'var(--text-muted)' : 'var(--bg)',
          fontSize: 18,
          cursor: (disabled || !value.trim()) ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background 0.15s',
        }}
      >
        ↑
      </button>
    </div>
  </div>
)
```

- [ ] **Step 2: Verify input bar in running app**

Input area should show: dark pill-shaped container, no visible textarea border, send button becomes blue accent when text is typed, placeholder text in muted gray.

- [ ] **Step 3: Commit**

```bash
git add src/components/InputBar.jsx
git commit -m "feat: restyle InputBar with dark theme pill layout"
```

---

## Task 7: Add `.superpowers/` to `.gitignore`

**Files:**

- Modify: `.gitignore` (create if it doesn't exist)

- [ ] **Step 1: Check if `.gitignore` exists**

```bash
cat .gitignore
```

- [ ] **Step 2: Add entry**

Add this line if not already present:

```text
.superpowers/
```

- [ ] **Step 3: Commit**

```bash
git add .gitignore
git commit -m "chore: ignore .superpowers/ brainstorm artifacts"
```
