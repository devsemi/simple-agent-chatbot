# Design Spec: Claude Code CLI Chatbot Desktop App

**Date:** 2026-03-23
**Status:** Approved

---

## Overview

A personal macOS desktop chatbot app that uses the `claude` CLI as its AI provider.
The app is for one user only, runs as a standard dock app (no menu bar), and maintains
persistent, named conversation history stored in local JSON files.

---

## Architecture

```text
Renderer Process (React UI)
    ↕ Electron IPC
Main Process (Node.js)
    ├── Spawns: claude CLI subprocess (one per message, -p mode)
    └── Reads/writes: ~/.claude-chatbot/conversations/*.json
                      ~/.claude-chatbot/conversations/index.json
```

- **Electron** desktop app with a **React** frontend
- Main process handles all file I/O and subprocess management
- Renderer handles UI only — no direct file or process access
- Communication between renderer and main via Electron IPC

---

## Claude CLI Integration

Each user message spawns a fresh `claude` subprocess in non-interactive (`-p`) mode.
The main process **always uses `child_process.spawn` with an args array** (never a shell
string) to avoid shell injection from user message content or summaries.

**CLI path resolution:** On macOS, Electron's spawned processes do not inherit the user's
shell `$PATH`. At startup, the main process resolves the `claude` binary path by running
`which claude` via `child_process.execSync` with `{ shell: true }` (which inherits the
shell's PATH). The resolved path is cached for all subsequent spawns. If resolution fails,
the app shows the "CLI not installed" setup error.

**Message subprocess flags:**

- `-p` — non-interactive print mode
- `--output-format stream-json` — one JSON event per line, enables real-time streaming
- `--tools ""` — disables all tool definitions, reduces token overhead by ~59%.
  Validated in the spike (see `docs/spike-token-overhead-reduction.md`): passing an empty
  string is the correct form for this flag; it was confirmed working against Claude CLI v2.1.81.
- `--system-prompt "Previous context: <summary>"` — injected only when `summary` is
  non-empty; omitted entirely for new conversations or first sessions with no prior summary

**Summary subprocess flags:** `-p --output-format json --tools ""` — no streaming needed;
`--output-format json` returns a single JSON object with the full result. No `--system-prompt`.

**`--bare` is explicitly NOT used** — it disables keychain/OAuth auth which breaks
subscription-based login.

**Event handling:**

| Event type | Action |
| --- | --- |
| `system/*` | Ignore (hook machinery) |
| `assistant` | Stream `message.content[0].text` to UI in real time. If `content` is empty or has no elements, skip silently (partial chunk before stream starts). |
| `rate_limit_event` | If `status !== "allowed"`, show warning banner: "Rate limit reached. Resets at `<local time derived from rate_limit_info.resetsAt Unix timestamp>`." |
| `result` | `result.result` is the authoritative final text. Overwrite (replace) any streamed text shown so far with this value — do not diff or reconcile. If `is_error === true`, clear all streamed content and show an error bubble instead. |

---

## Session Flow

### Starting a conversation session

1. User selects a conversation (or creates a new one)
2. Load `messages` array from the conversation JSON file
3. If `summary` is non-empty, include `--system-prompt "Previous context: <summary>"` in
   subsequent subprocess calls. If no summary exists, omit `--system-prompt` entirely.
4. Render all previous messages in the chat area

### Sending a message

1. User submits a message from the input bar
2. Disable the Send button and input textarea immediately (re-enable after `result` event)
3. Append `{ role: "user", content, timestamp }` to the in-memory message list
4. Spawn `claude` subprocess via `child_process.spawn` (args array, not shell string),
   pipe the user message via stdin
5. Stream `assistant` event chunks (`message.content[0].text`) to the UI as they arrive
6. On `result` event: overwrite streamed text with `result.result` (authoritative).
   Append `{ role: "assistant", content: result.result, timestamp }` to messages.
7. Write updated conversation JSON to disk (including updated `updatedAt` = now)
8. Update the matching entry in `index.json` with the new `updatedAt` and current `name`
9. Re-enable Send button and input textarea

### Ending / switching a conversation

1. When user switches to another conversation or closes the app, trigger summary generation
   for the active conversation (fire-and-forget — do not block UI)
2. Before spawning the summary subprocess, check if one is already in progress for this
   conversation (tracked by a per-conversation boolean flag in the main process). If one
   is already running, do not spawn a second one — let it finish.
3. Spawn a separate `claude` subprocess with this prompt piped via stdin:

```text
Summarize the following conversation in 3-5 sentences, focusing on the key topics
and conclusions. Be concise.

<messages formatted as "User: ..." / "Assistant: ..." lines>
```

1. On success: save the returned text to `conversation.summary` in the JSON file;
   update `updatedAt` in both the conversation file and `index.json`
2. On failure or timeout (>10s): skip silently — the next session will have no summary
   (not a critical failure)

### Creating a new conversation

1. Generate a new UUID; create `<uuid>.json` with empty `messages`, empty `summary`,
   `name` = "New Conversation", `createdAt` = now, `updatedAt` = now
2. Display "New Conversation" in the sidebar and top bar immediately (before first message)
3. **Do not write to `index.json` yet** — wait until the first message is sent
4. When the first message is sent: set `name` to the first 60 characters of that message
   (truncated with "…" if longer), then write the conversation JSON and append the entry
   to `index.json`, re-sorted by `updatedAt` descending

### Renaming a conversation

1. User clicks `[Rename]` in the top bar
2. The conversation name in the top bar becomes an inline text input, pre-filled with the current name
3. User edits and presses Enter (or clicks away) to confirm; Escape to cancel
4. On confirm: trim whitespace, truncate to 60 characters with "…" if needed
5. Write new `name` to the conversation JSON file and update the matching entry in `index.json`

### Deleting a conversation

1. User clicks `[Delete]` in the top bar
2. Show a confirmation dialog: "Delete this conversation? This cannot be undone."
3. On confirm: delete `<uuid>.json`, remove entry from `index.json`
4. If the deleted conversation was the active one:
   - If other conversations exist: auto-select the most recent one
   - If no conversations remain: show empty state (see UI — Empty State)

---

## Data Model

### Conversation file: `~/.claude-chatbot/conversations/<uuid>.json`

```json
{
  "id": "uuid-v4",
  "name": "How do I center a div in CSS",
  "createdAt": "2026-03-23T10:00:00Z",
  "updatedAt": "2026-03-23T10:05:00Z",
  "summary": "We discussed CSS flexbox and grid centering techniques.",
  "messages": [
    {
      "role": "user",
      "content": "How do I center a div in CSS?",
      "timestamp": "2026-03-23T10:00:00Z"
    },
    {
      "role": "assistant",
      "content": "You can use flexbox...",
      "timestamp": "2026-03-23T10:00:03Z"
    }
  ]
}
```

- All timestamps stored in **UTC**, displayed in **local time** in the UI
- `updatedAt` is written to both the conversation file and `index.json` on every message save, rename, and summary update
- `name` defaults to the first 60 characters of the first user message (truncated with "…")
- `summary` is `""` (empty string) for new conversations with no prior session
- `summary` is generated at session end and injected at the start of the next session

### Index file: `~/.claude-chatbot/conversations/index.json`

```json
[
  {
    "id": "uuid-v4",
    "name": "How do I center a div in CSS",
    "updatedAt": "2026-03-23T10:05:00Z"
  }
]
```

- Loaded at startup for the sidebar — avoids reading all full conversation files
- Sorted by `updatedAt` descending (most recent first)
- Updated on: conversation create, message send, rename, delete

---

## UI Layout

```text
┌──────────────────────────────────────────────────────┐
│  [+ New]    Conversation name        [Rename] [Delete] │
├───────────────┬──────────────────────────────────────┤
│               │                                      │
│ Conversation  │   Chat messages (scrollable)         │
│ list          │                                      │
│               │   You: ...                           │
│ • Conv 1      │   Claude: ...                        │
│ • Conv 2      │                                      │
│ • Conv 3      ├──────────────────────────────────────┤
│               │  [ Type your message...   ]  [Send]  │
└───────────────┴──────────────────────────────────────┘
```

**Components:**

- **Sidebar** — conversation list sorted by most recent; "+" to create new
- **Top bar** — current conversation name (click Rename to edit inline); delete button
- **Chat area** — scrollable history; assistant responses stream in word by word
- **Input bar** — textarea + Send button. **Enter** sends the message; **Shift+Enter** inserts a newline.

**Empty state (no conversations exist):**

- Top bar: hide Rename and Delete buttons; show placeholder name "No conversations"
- Input bar: disabled (grayed out) with placeholder "Create a conversation to start"
- Chat area: show centered text "No conversations yet. Click + to start one."

UI styling is minimal for the prototype — can be refined later.

---

## Error Handling

| Scenario | Behaviour |
| --- | --- |
| `claude` CLI not found at startup | Show setup error: "Claude CLI not installed" |
| `result.is_error === true` | Clear partial streamed content; show inline error bubble |
| Rate limited (`rate_limit_event.status !== "allowed"`) | Show banner with local reset time from `rate_limit_info.resetsAt` |
| Summary generation fails or times out (>10s) | Skip silently; next session has no summary |
| Delete with no remaining conversations | Show empty state (top bar, chat area, input bar) |
| File read/write failure | Log to console (prototype only) |

---

## File Structure

```text
simple-agent-chatbot/
├── package.json
├── electron/
│   ├── main.js          # Electron main process: IPC handlers, CLI spawning, file I/O
│   └── preload.js       # Exposes safe IPC bridge to renderer
├── src/
│   ├── App.jsx          # Root component
│   ├── components/
│   │   ├── Sidebar.jsx       # Conversation list + new button
│   │   ├── ChatArea.jsx      # Message history + streaming display
│   │   ├── InputBar.jsx      # Text input + send button
│   │   └── TopBar.jsx        # Conversation name + rename + delete
│   └── index.jsx        # React entry point
├── public/
│   └── index.html
└── docs/
    ├── claude-cli-stream-json-events.md
    ├── spike-token-overhead-reduction.md
    └── superpowers/specs/
        └── 2026-03-23-chatbot-design.md
```

---

## Out of Scope (for prototype)

- Memory system (planned for future)
- Search across conversations
- Export / import conversations
- Themes or UI customization
- Windows / Linux support
- Automated tests
