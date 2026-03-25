# Agent Profile & Copy Button — Design Spec

**Date:** 2026-03-25
**Status:** Draft

---

## Problem

The chatbot has no way to customize its personality, name, or model. The system prompt is
hardcoded with only an injection guard + summary + history. Users cannot tailor the chatbot's
behavior to specific use cases. Additionally, there is no way to copy an assistant response
without manually selecting text.

---

## Goal

1. **Agent profiles** — let users create and edit a chatbot agent with a custom name,
   instruction (personality/system prompt), model selection, and avatar. The agent config
   lives in the sidebar footer and opens a modal editor. Architecture supports multiple
   agents in the future (including group discussion).

2. **Copy button** — add a hover-visible copy icon to assistant message bubbles that copies
   the response text to the clipboard with visual feedback.

---

## Decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Agent section placement | Bottom of sidebar (footer) | Conversations stay primary; agent is always accessible like a user profile card |
| Editor UI | Centered modal | Consistent with existing inspector modal pattern; gives full width for instruction textarea |
| Avatar approach | Predefined SVG icon set | Simple, no upload infrastructure needed; consistent visual quality |
| Model selector | Segmented button (haiku/sonnet/opus) | Maps directly to CLI `--model` aliases; clear, quick selection |
| Copy target | Raw markdown text | Preserves formatting for pasting into other tools |
| Copy scope | Assistant bubbles only | User already has their own input; no need to copy it |
| Storage location | `~/.claude-chatbot/agents.json` | Alongside existing conversation storage; separate file for clean separation |
| Instruction injection point | After injection guard, before summary | Guard must remain first; instruction provides personality context before history |

---

## Data Model

### agents.json

```json
{
  "activeAgentId": "uuid-1",
  "agents": [
    {
      "id": "uuid-1",
      "name": "Code Helper",
      "instruction": "You are a helpful coding assistant. Be concise and provide working examples.",
      "model": "sonnet",
      "avatar": "bot",
      "createdAt": "2026-03-25T00:00:00.000Z",
      "updatedAt": "2026-03-25T00:00:00.000Z"
    }
  ]
}
```

**Fields:**

- `id` — UUID, auto-generated on creation
- `name` — display name, max 40 characters
- `instruction` — free-text personality/behavior prompt, injected into system prompt
- `model` — CLI model alias: `haiku`, `sonnet`, or `opus`
- `avatar` — key into predefined icon set: `bot`, `person`, `code`, `lightning`, `pen`, `info`
- `activeAgentId` — which agent is currently selected globally

**Default on first launch** (no agents.json exists): auto-create one agent with
name="Claude", instruction="", model="sonnet", avatar="bot". Empty instruction means
no personality injection — behaves exactly like today.

---

## Feature 1: Agent Profile

### Sidebar Footer

- Anchored at the bottom of the sidebar, below the conversation list
- Separated from conversation list by a `border-top`
- Small "AGENT" label (uppercase, muted `--text-muted` color, 9px)
- Card layout: avatar icon (30px circle, left) + name & model text (center) + gear icon (right)
- Card background: `--surface-hover` with hover transition
- Clicking anywhere on the card opens the agent editor modal

### Agent Editor Modal

Overlay + centered modal, same pattern as the inspector modal in ChatArea. The modal is
rendered in `App.jsx` (not Sidebar) since it overlays the full window. `App.jsx` owns the
`agentEditorOpen` state and passes an `onOpenAgentEditor` callback to Sidebar. The
`AgentEditorModal` component receives agent data and an `onSave` callback from App.

**Layout (top to bottom):**

1. **Header** — "Edit Agent" title + close (✕) button, separated by border-bottom
2. **Avatar picker** — horizontal row of 6 SVG icons (bot, person, code, lightning, pen, info). Selected icon gets accent border (`--accent`). Others get border on hover.
3. **Name field** — text input, `--bg` background, max 40 chars
4. **Model selector** — three segmented buttons in a row (haiku / sonnet / opus). Active button has accent background (`--user-bubble-bg`) and accent text (`--accent`). Inactive buttons have `--bg` background.
5. **Instruction field** — resizable textarea, `--bg` background, placeholder: "Give this agent a personality, tone, or specific expertise...", min-height 80px
6. **Footer** — Cancel (ghost button) + Save (accent filled button), separated by border-top

**Behavior:**

- Cancel dismisses without saving
- Save validates name is non-empty, writes to agents.json, updates sidebar card, dismisses modal
- Escape key dismisses (same as inspector modal)
- Click on overlay background dismisses (same as inspector modal)

### System Prompt Integration

**Current structure:**

```text
<INJECTION_GUARD>

Previous context: <summary>

Conversation so far:
<last-20-messages>
```

**New structure with agent instruction:**

```text
<INJECTION_GUARD>

<agent-instruction>
You are Code Helper.
You are a helpful coding assistant. Be concise and provide working examples.
</agent-instruction>

Previous context: <summary>

Conversation so far:
<last-20-messages>
```

- Agent instruction block injected after injection guard, before summary
- Block includes agent name as preamble: "You are {name}."
- If instruction is empty, the entire `<agent-instruction>` block is omitted
- Model passed via `--model <value>` flag on CLI subprocess
- `sentSystemPrompt` on each message naturally includes the agent instruction (inspector modal shows it)

### IPC & Storage

**New IPC channels:**

- `agents:load` — returns agents.json contents (creates default if missing)
- `agents:save` — writes updated agents data to agents.json

**New storage functions (electron/storage.js):**

- `loadAgents()` — reads agents.json, returns parsed data; creates default if file missing
- `saveAgents(data)` — writes agents.json

**New preload methods (electron/preload.js):**

- `window.api.loadAgents()` → invokes `agents:load`
- `window.api.saveAgents(data)` → invokes `agents:save`

**Changes to sendMessage flow:**

- Renderer passes the active agent (name, instruction, model) to `window.api.sendMessage()` alongside existing params — consistent with how `summary` and `history` are already passed from renderer to main process
- Main process passes `--model <value>` to CLI subprocess spawn args in `electron/claude.js`
- `buildFullSystemPrompt()` accepts optional agent name and instruction parameters

---

## Feature 2: Copy Button

### Placement & Appearance

- Small clipboard SVG icon (16px), positioned top-right of each assistant message bubble
- Uses `--text-muted` color, transitions to `--text-secondary` on hover
- **Visible on hover only** — appears when hovering the message bubble (keeps UI clean)
- User bubbles do NOT have a copy button

### Behavior

1. Click copies the assistant message's raw markdown text to clipboard via `navigator.clipboard.writeText()`
2. Icon swaps to a checkmark SVG for 1.5 seconds, then reverts to clipboard icon
3. No tooltip needed — the icon is self-explanatory

### CSS

- Absolute positioned within the bubble (position: relative on bubble container)
- `opacity: 0` by default, `opacity: 1` on bubble hover
- Transition: `opacity 150ms ease`
- Checkmark state via React state toggle per message

---

## File Changes

| File | Change |
| --- | --- |
| `electron/storage.js` | Add `loadAgents()`, `saveAgents()`, `getDefaultAgents()` |
| `electron/ipc.js` | Add `agents:load`, `agents:save` handlers; pass model to `sendMessage` |
| `electron/claude.js` | Accept `model` param in `sendMessage()`; accept agent instruction in `buildFullSystemPrompt()` |
| `electron/preload.js` | Expose `window.api.loadAgents()`, `window.api.saveAgents(data)` |
| `src/App.jsx` | Load agent on startup; own `agentEditorOpen` state; pass active agent to Sidebar and sendMessage flow; update `buildContextString` call to include agent instruction (optimistic UI path) |
| `src/components/Sidebar.jsx` | Add agent footer card at bottom; emit event to open editor modal |
| `src/components/AgentEditorModal.jsx` | **New** — modal with avatar, name, model, instruction fields |
| `src/components/AgentEditorModal.module.css` | **New** — modal styles (follows existing inspector modal patterns) |
| `src/components/ChatArea.jsx` | Add copy button to assistant bubbles with hover show/checkmark feedback |
| `src/components/ChatArea.module.css` | Copy button positioning, opacity transitions, checkmark state |
| `src/utils.js` | Update `buildContextString` signature to accept agent name/instruction; include agent instruction block in output |

**New files:** 2 (AgentEditorModal component + CSS module)
**New dependencies:** None (clipboard API is built-in, SVG icons are inline)

---

## Future Considerations (not in scope now)

- **Multiple agent profiles** — agents array already supports it; sidebar footer becomes a picker/dropdown
- **Per-conversation agent binding** — each conversation could store which agent was used
- **Group discussion** — multiple agents collaborating in a single conversation
- **Custom avatar upload** — replace predefined icons with user-uploaded images
- **Tools toggle per agent** — enable/disable WebSearch/WebFetch per agent profile
