# UI/UX Improvements Round 2 — Design Spec

**Date:** 2026-03-31
**Status:** Approved

Four targeted UI/UX improvements to the chatbot interface: copy for user bubbles, click-to-collapse, LLM chips in bubble headers, and provider availability indicators with auth flow.

---

## 1. Copy Action on User Bubbles

**Current:** Only assistant bubbles have an action bar (Copy, Reply, Show more/Show less). User bubbles have no actions.

**Change:** Add a Copy button to user bubbles. Renders as an action bar below the user bubble, matching the existing assistant action bar style (11px text, 12px SVG icon).

**Behavior:**
- Copies the full message text including `@mentions` (the raw `content` field from the message object, not the stripped version sent to the CLI)
- Icon swaps to checkmark for 1.5s, same as assistant Copy
- No Reply or Show more/Show less buttons on user bubbles — only Copy

**Implementation notes:**
- In `ChatArea.jsx`, the `msg.role === 'assistant'` guard on the action bar needs to be relaxed for the Copy button
- The action bar for user bubbles should be right-aligned (matching bubble alignment) using the existing `.bubbleGroup` inline-flex pattern
- Reuse the existing `handleCopy` function and `ICON_COPY`/`ICON_CHECK` constants

---

## 2. Click-to-Collapse on Bubble Body

**Current:** Collapse is toggled only via the "Show more/Show less" button in the action bar below assistant bubbles.

**Change:** Make the assistant bubble body itself a click target for toggling collapse. The "Show more/Show less" button remains in the action bar.

**Behavior:**
- Clicking anywhere on the bubble body (the `.bubble` element) calls `toggleCollapse(msgId)`
- Only applies to assistant bubbles (user bubbles are never collapsed)
- `cursor: pointer` on the bubble when collapsed, to hint it's clickable
- When expanded, the bubble body should NOT show `cursor: pointer` — it contains selectable text, links, code blocks. Only collapsed bubbles get the pointer cursor.
- Clicking inside code blocks or links within an expanded bubble must NOT trigger collapse — this is naturally handled since the click handler only fires when collapsed, but worth noting for edge cases

**Implementation notes:**
- Add `onClick` to the bubble div for assistant messages; the handler should only call `toggleCollapse` if the bubble is currently collapsed (i.e. `isCollapsed(msgId, msgIndex)` returns true), so text selection in expanded bubbles is not disrupted
- Apply `cursor: pointer` conditionally via `styles.collapsed` (already has `max-height: 4.8em; overflow: hidden`)
- The action bar's "Show more/Show less" button continues to work independently

---

## 3. LLM Chips in Chat Area Bubble Headers

**Current:** Agent bubble headers show: `[avatar] AgentName` and optionally an "offline" badge.

**Change:** Add inline muted text after the agent name showing `provider/model` (e.g. "· claude/sonnet").

**Format:** `[avatar] AgentName · provider/model`

**Styling:**
- Separator: `·` (middle dot) with space on each side
- Font size: 11px (one step smaller than the 12px agent name)
- Color: `var(--text-muted)` — same muted color used elsewhere
- No background, no border, no chip styling — just plain text

**Data source:**
- For persisted messages: `msg.agentProvider` and `msg.agentModel` fields (already stored on assistant messages)
- For streaming bubbles: resolved from the agent roster via agent ID
- For deleted/unknown agents: fall back to message-level fields, show whatever is available

**Implementation notes:**
- Add to the `AgentBubbleWrapper` component — new props `provider` and `model`
- The `resolveAgentById` / `getAgentInfo` two-layer lookup already provides provider and model
- Ensure model field is passed through the streaming sections (pending + finished agents)

---

## 4. Provider Availability Indicators + Auth Flow

**Current:** In the agent editor modal, unavailable providers show as disabled buttons with `opacity: 0.4` and tooltip "CLI not found". No way to fix this from within the app.

**Change:** Two states for each provider button:

### Available state
- Green dot (7px circle, `#4ade80`) rendered to the left of the provider name inside the button
- Button remains clickable to select the provider (existing behavior)

### Unavailable state
- Button text changes to "Verify [provider]" (e.g. "Verify codex")
- Button is NOT disabled — it's clickable
- Styled distinctly: blue-tinted background (`#1a2a3a`), blue border (`#2a5a8a`), blue text (`#68a4e8`) — visually different from both active and normal states
- Clicking triggers the auth/verification flow (see below)

### Auth flow
1. User clicks "Verify codex" in the agent editor
2. Renderer calls `window.api.verifyProvider('codex')` (new IPC channel)
3. Main process spawns the CLI's auth command in a new Terminal window:
   - Claude: `open -a Terminal.app -- claude auth` (or equivalent)
   - Codex: `open -a Terminal.app -- codex auth`
   - Gemini: `open -a Terminal.app -- gemini auth`
4. The IPC handler returns immediately (does not wait for Terminal to close)
5. After returning, the renderer calls `window.api.checkProviders()` on a short poll (e.g. every 3 seconds for 60 seconds, or until the modal closes) to detect when auth succeeds
6. When `checkProviders` returns `true` for that provider, update the button to the available state (green dot + provider name)

### IPC additions
- New channel: `provider:verify` — takes provider name string, spawns auth in Terminal, returns void
- New main-process function per provider module: `launchAuth()` — spawns the auth command
- `checkProviders` remains unchanged (still checks binary existence only — auth success is inferred if the CLI binary exists and the user completed the Terminal flow)

### Fallback
- If the CLI binary doesn't exist at all (not just unauthenticated), the auth command will fail in Terminal. The user will see the error there. The poll will keep returning `false`. After 60 seconds the poll stops. No error shown in the app — the button stays as "Verify [provider]".
- Future improvement: distinguish "CLI not installed" from "CLI not authenticated" — out of scope for this round.

**Implementation notes:**
- `AgentEditorModal.jsx`: replace the disabled button with the verify button when `providerStatus[p] === false`
- `AgentEditorModal.module.css`: new `.verifyBtn` class for the blue-tinted style
- `electron/ipc.js`: new `provider:verify` handler
- `electron/preload.js`: expose `verifyProvider` on `window.api`
- Polling logic lives in the modal component (cleanup on unmount)

---

## Files Modified

| File | Changes |
|------|---------|
| `src/components/ChatArea.jsx` | Copy on user bubbles, click-to-collapse on bubble body, LLM chip in AgentBubbleWrapper |
| `src/components/ChatArea.module.css` | `cursor: pointer` on `.collapsed`, user action bar alignment |
| `src/components/AgentEditorModal.jsx` | Green dot on available providers, verify button + polling logic |
| `src/components/AgentEditorModal.module.css` | `.greenDot`, `.verifyBtn` styles |
| `electron/ipc.js` | New `provider:verify` handler |
| `electron/preload.js` | Expose `verifyProvider` on `window.api` |
| `electron/claude.js` | Export `launchAuth()` function |
| `electron/codex.js` | Export `launchAuth()` function |
| `electron/gemini.js` | Export `launchAuth()` function |

## Design constraints

- Match existing action bar styling (11px text, 12px icons, `--text-muted` color, hover to `--text-secondary`)
- User bubble action bar right-aligns (matching bubble alignment)
- LLM chip uses `--text-muted` color, no background — plain inline text
- Green dot is purely CSS (no SVG), 7px, `#4ade80`
- Verify button visually distinct from disabled state — it's an action, not a dead-end
- Auth spawns in macOS Terminal.app via `open -a Terminal.app`
- No UI changes to sidebar, TopBar, or InputBar
