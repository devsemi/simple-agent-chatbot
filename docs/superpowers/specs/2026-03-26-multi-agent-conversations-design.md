# Multi-Agent Conversations — Design Spec

**Date:** 2026-03-26
**Status:** Draft

---

## Problem

The chatbot currently supports only a single active agent. Users cannot bring multiple AI
personalities into the same conversation. There is no way to ask two specialized agents to
respond in parallel, compare their perspectives, or assign different roles within one thread.

---

## Goal

Enable multi-agent conversations where users can `@mention` agents from a reusable roster,
receive parallel streaming responses, and manage agent lifecycle (create, edit, delete) while
preserving conversation history and visual clarity.

---

## User Stories

1. CRUD agents in a sidebar roster; `@mention` them in messages to add to a conversation
2. See each agent's response as a distinct bubble with avatar and name
3. Converse across multiple runs; each agent has its own system prompt but shares conversation history
4. Visually distinguish alive vs deleted agents in the UI
5. See which agents are involved in each conversation (top bar + sidebar list)
6. `@mention` autocomplete with fuzzy filtering from the full agent roster

---

## Decisions

| Decision | Choice | Reason |
| --- | --- | --- |
| Agent targeting | `@name` targets one agent; no mention = all active agents respond | Natural group-chat convention; low friction |
| First message rule | First message in a new conversation MUST contain at least one `@mention` | No active agents exist yet; `@mention` is the only way to add them |
| Parallel execution | Spawn N subprocesses simultaneously for N targeted agents | CLI subprocesses are already independent; no shared state |
| Context model | Shared 20-turn history window (all agents' messages included) | Simple v1; each agent sees the full conversation but has its own system prompt |
| History cap | Keep `HISTORY_CAP = 20` total turns across all agents | Prevents context explosion; summary covers older turns |
| Agent deletion | Soft-delete with `deletedAt` timestamp; messages preserved | History remains intact; UI shows ghost/grayed treatment |
| Agent roster UI | Bottom section of sidebar (below conversations) | Conversations stay primary; agents always accessible |
| Bubble layout | Stacked full-width bubbles, each with avatar + agent name | Group chat pattern; works with any number of agents |
| Conversation indicators | Avatar stack on RIGHT side of sidebar items; avatar row with status on top bar | Compact, visual, scannable |
| Conversation actions | "..." button next to title in top bar for rename/delete | Cleaner than inline hover actions on title |
| Deleted agent terminology | Show "offline" badge, NOT strikethrough or "deleted" | Softer, implies recoverable state |
| Autocomplete | Dropdown anchored to `@` cursor, fuzzy-filtered as user types | Standard mention UX (Slack/Discord/GitHub) |
| Streaming scoping | IPC events include `agentId` to route chunks to correct bubble | Prevents cross-contamination of parallel streams |
| File write serialization | Sequential save via main-process queue, not parallel writes | Prevents race condition on conversation JSON |
| Agent name constraints | No spaces; alphanumeric + underscore/hyphen; must be unique | Simplifies `@mention` parsing; prevents ambiguity |
| Max agents per message | Cap at 5 simultaneous agents per send | Prevents resource exhaustion from too many parallel subprocesses |

---

## Data Model Changes

### agents.json

```javascript
{
  // activeAgentId is kept for backward compat but ignored by multi-agent logic.
  // On first load, the existing default agent becomes the first roster agent.
  agents: [
    {
      id: "<uuid>",
      name: "QQ",              // no spaces — alphanumeric + underscore/hyphen
      instruction: "You focus on AI agent skills...",
      model: "sonnet",
      avatar: "code",
      createdAt: "...",
      updatedAt: "...",
      deletedAt: null          // NEW — soft delete timestamp, null = alive
    }
  ]
}
```

### Conversation JSON

```javascript
{
  id: "<uuid>",
  name: "tell me about AI agents",    // @mentions stripped from auto-name
  createdAt: "...",
  updatedAt: "...",
  summary: "...",
  activeAgentIds: ["<qq-id>", "<yy-id>"],  // NEW — agents participating in this thread
  messages: [
    {
      role: "user",
      content: "@QQ @YY tell me about AI agents",
      timestamp: "...",
      targetAgentIds: ["<qq-id>", "<yy-id>"],  // NEW — parsed from @mentions
      sentSystemPrompts: {                      // NEW — one per targeted agent
        "<qq-id>": "<injection-guard>\n<QQ instruction>\n<summary>\n<history>",
        "<yy-id>": "<injection-guard>\n<YY instruction>\n<summary>\n<history>"
      }
    },
    {
      role: "assistant",
      content: "Here's what I found about skills...",
      timestamp: "...",
      duration_ms: 3200,
      agentId: "<qq-id>",             // NEW — which agent produced this
      agentName: "QQ",                // NEW — snapshot for display after deletion
      agentAvatar: "code",            // NEW — snapshot for display after deletion
      sentSystemPrompt: "..."         // NEW — this agent's specific system prompt
    },
    {
      role: "assistant",
      content: "From a workflow perspective...",
      timestamp: "...",
      duration_ms: 4100,
      agentId: "<yy-id>",
      agentName: "YY",
      agentAvatar: "lightning",
      sentSystemPrompt: "..."
    }
  ]
}
```

**Key details:**
- `agentName` and `agentAvatar` are snapshotted at send time so deleted/renamed agents render correctly
- User messages store `sentSystemPrompts` (plural, map) — one entry per targeted agent for the inspector
- Assistant messages store `sentSystemPrompt` (singular) — the specific prompt that agent received
- Conversation auto-name strips `@mentions`: `@QQ @YY tell me about AI` → `tell me about AI`

---

## Architecture

### Message Send Flow (Multi-Agent)

```
User types: "@QQ @YY what's new in AI agents?"
       │
       ▼
  ┌─ Parse @mentions ─────────────────────────┐
  │  targetAgentIds = [qq-id, yy-id]          │
  │  Strip @mentions for auto-name if needed  │
  │  Update activeAgentIds on conversation    │
  └────────────────┬──────────────────────────┘
                   │
                   ▼
  ┌─ Save user message to disk ───────────────┐
  │  (single write, before any subprocess)    │
  └────────────────┬──────────────────────────┘
                   │
            ┌──────┴──────┐
            ▼              ▼
       Spawn QQ        Spawn YY         (parallel subprocesses)
       subprocess      subprocess
            │              │
            ▼              ▼
       stream:chunk    stream:chunk      (scoped by agentId)
       {agentId:qq,    {agentId:yy,
        text:"..."}     text:"..."}
            │              │
            ▼              ▼
       QQ bubble       YY bubble         (independent streaming)
       grows           grows
            │              │
            ▼              ▼
       On resolve:     On resolve:
       Queue save      Queue save        (serialized via write queue)
            │              │
            └──────┬───────┘
                   ▼
          stream:all-done               (after ALL saves complete)
                   │
                   ▼
          Renderer reloads from disk
          Updates sidebar list
```

### File Write Serialization (addresses C1)

**Problem:** Multiple agents finishing near-simultaneously causes read-modify-write races on
the conversation JSON file.

**Solution:** Introduce a per-conversation write queue in `storage.js`:

```javascript
// storage.js
const writeQueues = new Map()  // convId → Promise chain

function queueWrite(convId, writeFn) {
  const prev = writeQueues.get(convId) || Promise.resolve()
  const next = prev.then(() => writeFn()).catch(() => {})
  writeQueues.set(convId, next)
  return next
}

// Usage in appendMessage:
function appendMessage(convId, message) {
  return queueWrite(convId, async () => {
    const conv = await readConversation(convId)
    conv.messages.push(message)
    conv.updatedAt = new Date().toISOString()
    await writeConversation(convId, conv)
    await writeIndex(...)
    return conv
  })
}
```

This ensures sequential writes per conversation even when multiple agents resolve concurrently.

### IPC Changes (addresses C2, M4)

**Modified channels — all payloads become objects:**

```javascript
// Main → Renderer (scoped streaming)
'stream:chunk'      → { agentId, text }          // was: string
'stream:end'        → { agentId, result }         // was: string
'stream:error'      → { agentId, error }          // was: string
'stream:tool-start' → { agentId, tool }           // was: string
'stream:rate-limit' → { agentId, ...info }        // was: object without agentId
'stream:all-done'   → null                        // NEW — all agents finished, disk is settled

// Renderer → Main
'send-message'      → (id, message, summary, history, agents[])
//                     agents: array of { id, name, instruction, model, avatar }
//                     Returns immediately with { ok: true } — no awaiting result
//                     All results delivered via stream:* events
```

**Key contract change:** `sendMessage` IPC becomes fire-and-forget. It returns `{ ok: true }`
immediately after saving the user message and spawning subprocesses. The renderer relies
entirely on `stream:*` events for progress and completion. This replaces the current
request-response pattern where the renderer `await`s the full result.

### Renderer Streaming State (addresses C2)

Replace single `streamingText` string with a per-agent map:

```javascript
// App.jsx state changes
const [streaming, setStreaming] = useState(false)
const [streamingTexts, setStreamingTexts] = useState({})  // { [agentId]: string }
const [searchStatuses, setSearchStatuses] = useState({})   // { [agentId]: 'searching'|'fetching'|null }
const [pendingAgentIds, setPendingAgentIds] = useState([])  // agents still streaming

// On stream:chunk
onStreamChunk(({ agentId, text }) => {
  setSearchStatuses(prev => ({ ...prev, [agentId]: null }))
  setStreamingTexts(prev => ({ ...prev, [agentId]: (prev[agentId] || '') + text }))
})

// On stream:end (per agent)
onStreamEnd(({ agentId }) => {
  setPendingAgentIds(prev => prev.filter(id => id !== agentId))
})

// On stream:all-done (global)
onAllDone(() => {
  cleanupAllListeners()
  setStreaming(false)
  setStreamingTexts({})
  setSearchStatuses({})
  setPendingAgentIds([])
  reloadConversationFromDisk()
})
```

**Listener lifecycle:** All stream listeners are registered once per `handleSend` call.
Individual `stream:end` events update per-agent state but do NOT clean up listeners.
Only `stream:all-done` triggers full cleanup — same pattern as today but deferred to
the "all done" signal.

### First Message in New Conversation (addresses C3)

**Rule:** The first message in a new conversation MUST contain at least one `@mention`.

**Enforcement:**
- Input bar send button is disabled if the conversation has no `activeAgentIds` and the
  message contains no `@mention`
- Placeholder text changes for empty conversations: `"@mention an agent to start..."`
- If the user types a message without `@mention` in an empty conversation, the send button
  stays disabled and a subtle hint appears below the input

**After the first message:** `activeAgentIds` is populated from the `@mentions`. Subsequent
messages without `@mentions` go to all agents in `activeAgentIds`.

### Input While Streaming (addresses M2)

**Rule:** Input remains disabled during streaming (same as current behavior).

The `disabled={!selected || streaming}` prop continues to block input while any agent is
still streaming. This is the simplest correct behavior for v1. Users must wait for all
agents to finish before sending the next message.

If one agent errors while others succeed:
- The errored agent's bubble shows the error message inline (red text)
- The successful agents' messages are saved normally
- `stream:all-done` still fires after all agents resolve (success or error)
- The conversation continues with the errored agent's response missing from history
- The user can retry by sending a new message mentioning the errored agent

### System Prompt Per Agent

Each agent subprocess receives the same prompt structure as today:

```
<injection-guard>

<agent-instruction>
You are QQ.
<instruction text>
</agent-instruction>

Summarized history: <summary>

Conversation so far:
User: @QQ @YY tell me about AI agents
[QQ]: Here's what I found about skills...
[YY]: From a workflow perspective...
User: interesting, tell me more
[QQ]: ...
[YY]: ...
```

**History format change:** assistant messages are prefixed with `[AgentName]:` instead of
`Assistant:` so each agent can distinguish who said what in the shared transcript.

### Summary Generation (addresses M1)

**One summary per conversation** (shared across all agents). Changes:

- `generateSummary` in `claude.js` is updated to format messages with `[AgentName]:` prefix
  for assistant messages (using the `agentName` field on each message)
- Legacy messages without `agentName` fall back to `Assistant:` prefix
- Summary generation trigger remains on conversation switch (unchanged)
- Each agent receives the same summary in its system prompt — this is intentional; agents
  should be aware of the full conversation context

### sentSystemPrompt and Inspector (addresses M3)

**User messages:** store `sentSystemPrompts` (plural) as a map `{ [agentId]: string }`.
Each entry contains the full system prompt that specific agent received.

**Assistant messages:** store `sentSystemPrompt` (singular) — the specific prompt for
that agent, copied from the user message's map entry.

**Inspector modal changes:**
- Clicking a user bubble shows a tab/dropdown to select which agent's system prompt to view
- Clicking an assistant bubble shows that agent's specific system prompt (from the message)
- Legacy messages (no `agentId`) render the old single-prompt inspector

---

## UI Components

### 1. Sidebar — Agent Roster (bottom section)

```
┌─────────────────────────┐
│  + New                  │  ← conversations
│  ┌─────────────────────┐│
│  │ AI Agent Disc [QQ][YY]│  ← name + avatar stack on RIGHT
│  └─────────────────────┘│
│  ┌─────────────────────┐│
│  │ Code Review     [PP] ││  ← name + single avatar on RIGHT
│  └─────────────────────┘│
│                         │
│ ─── AGENTS ──────────── │  ← divider label
│  + Add Agent            │  ← create button
│  ┌─────────────────────┐│
│  │ (<>) QQ      sonnet ││  ← agent card (click to edit)
│  │ (⚡) YY      haiku  ││
│  │ (✎)  PP      opus   ││
│  └─────────────────────┘│
└─────────────────────────┘
```

- Each agent card shows avatar icon, name, model
- Click opens the AgentEditorModal (reused, with add/edit mode)
- Delete button on hover (with confirmation: "Delete QQ? This agent is used in N conversations. Past messages will be preserved but you can no longer mention this agent.")
- Deleted agents disappear from roster but remain in conversation history
- Agent roster section is scrollable independently from conversation list
- Empty state: "Create your first agent to start chatting" + "Add Agent" button

### 2. Top Bar — Agent Status Row

```
┌──────────────────────────────────────────────┐
│  AI Agent Discussion ...   [QQ] [YY]  [+]   │
│                      ▲      ▲     ▲     ▲    │
│                    menu   alive  alive  add   │
└──────────────────────────────────────────────┘
```

- "..." button next to title: opens menu for rename/delete conversation actions
- Active agents: small avatar circles with colored background, name on hover tooltip
- Offline agents: grayed/dimmed avatar, "offline" in tooltip
- `[+]` button: opens dropdown of roster agents to add to this conversation's `activeAgentIds`
- No top bar agents shown for legacy conversations (no `activeAgentIds`)

### 3. Chat Bubbles

```
┌──────────────────────────────────────────────┐
│                         ┌──────────────────┐ │
│                         │ @QQ @YY tell me  │ │  ← single user bubble
│                         │ about AI agents  │ │
│                         └──────────────────┘ │
│                                              │
│  ┌─┐                                        │
│  │<>│ QQ                                     │  ← avatar + name label
│  └─┘ ┌──────────────────────────────────┐    │
│      │ Here's what I found about        │    │
│      │ skills in the AI agent space...  │    │
│      │                           3.2s   │    │
│      └──────────────────────────────────┘    │
│                                              │
│  ┌─┐                                        │
│  │⚡│ YY                                     │
│  └─┘ ┌──────────────────────────────────┐    │
│      │ From a workflow perspective,     │    │
│      │ the key developments are...      │    │
│      │                           4.1s   │    │
│      └──────────────────────────────────┘    │
└──────────────────────────────────────────────┘
```

- Each assistant bubble has avatar icon + agent name above it
- Offline agents: dimmed avatar, muted name + small "offline" badge pill next to name
- Copy button unchanged (per bubble)
- Streaming: placeholder bubbles for all targeted agents appear immediately in `targetAgentIds` order (deterministic). Each bubble streams independently.
- Error state: if an agent's subprocess errors, its bubble shows red error text instead of content

### 4. Input Bar — @mention Autocomplete

```
┌──────────────────────────────────────────────┐
│  @Q█                                    Send │
│  ┌──────────────┐                            │
│  │ (<>) QQ      │  ← filtered dropdown       │
│  └──────────────┘                            │
└──────────────────────────────────────────────┘
```

- Triggered when user types `@` (not preceded by a word character)
- Dropdown anchored above the `@` position in the textarea
- Shows all non-deleted agents from roster, fuzzy-filtered as user types after `@`
- Arrow keys to navigate, Enter to select (inserts `@AgentName `), Escape to dismiss
- Clicking an item selects it; clicking outside dismisses
- `@NonExistentAgent` in the message text is treated as plain text (ignored by parser)
- `@DeletedAgent` manually typed is also ignored (agent not in active roster)
- Empty conversation placeholder: `"@mention an agent to start..."`
- Send button disabled in empty conversations if no `@mention` detected

---

## UI/UX Guidelines Applied

| Rule | Application |
| --- | --- |
| `touch-target-size` | Agent cards, avatar circles, autocomplete items all >= 44px hit area |
| `state-clarity` | Alive vs offline agents visually distinct: colored vs dimmed + "offline" badge pill |
| `loading-states` | Each agent bubble shows its own streaming indicator independently |
| `empty-states` | Agent roster: "Create your first agent"; empty conv: "@mention to start" |
| `color-not-only` | Offline state uses dimmed avatar + "offline" badge pill, not color alone |
| `progressive-disclosure` | Autocomplete only on `@`; agent details only on click |
| `nav-state-active` | Active conversation agents highlighted in top bar |
| `confirmation-dialogs` | Agent deletion warns about conversation count |
| `z-index-management` | Autocomplete above input (z-50), below modals (z-100) |
| `keyboard-nav` | Arrow keys in autocomplete; Enter selects; Escape dismisses |
| `error-feedback` | Per-agent error shown inline in bubble, not blocking other agents |
| `error-recovery` | User can retry errored agent by mentioning in next message |

---

## Backward Compatibility

- Existing conversations without `activeAgentIds` render as before (no avatar labels)
- Messages without `agentId` display legacy style (no avatar/name above bubble)
- `activeAgentId` in agents.json is ignored; the existing default agent becomes first roster entry
- On first launch after upgrade: if `agents.json` has the old format with `activeAgentId`,
  the app loads normally — the agent array is already compatible, `activeAgentId` is simply unused
- No data migration script needed — all new fields are additive

---

## Spike Test: Parallel Subprocess Feasibility

Before full implementation, run a spike to verify:

1. **Spawn 3 simultaneous `claude -p` subprocesses** with different `--model` and `--system-prompt`
2. **Verify stream isolation** — each subprocess's stdout is independent (no cross-contamination)
3. **Check rate limiting** — do parallel requests share a rate limit bucket? How does `rate_limit_event` surface per-subprocess?
4. **Measure resource usage** — CPU/memory with 3 concurrent Claude processes on macOS
5. **Test error handling** — kill one subprocess mid-stream; verify others continue
6. **Test write queue** — verify serialized file writes produce correct conversation JSON

Spike script: `docs/superpowers/spikes/parallel-subprocess-test.js`

---

## Out of Scope (v1)

- Cross-agent references (`@YY what do you think about @QQ's opinion?`) — future version
- Agent-to-agent direct conversation without user mediation
- Per-agent history caps or smart compression (v1 uses shared HISTORY_CAP=20)
- Agent sharing/import/export
- Agent grouping or presets
- Drag-to-reorder agents in roster
- Abort/cancel mid-stream (no cancel mechanism exists today either)
- Sending new messages while agents are still streaming

---

## Verification Plan

1. Create 3 agents (QQ, YY, PP) with different models and instructions
2. Start new conversation: `@QQ @YY what's new in AI?` — verify both respond in parallel with labeled bubbles
3. Follow up with no mention: `tell me more` — verify both respond again
4. Follow up with `@QQ elaborate on skills` — verify only QQ responds
5. Delete YY — verify: roster removes YY; sidebar shows dimmed avatar; topbar shows dimmed avatar; YY's past bubbles show "offline" badge pill; autocomplete excludes YY
6. Verify `@` autocomplete: typing `@` shows all agents; typing `@Q` filters to QQ; arrow keys + Enter selects; Escape dismisses
7. Open old (pre-feature) conversations — verify they render without errors (no avatar labels)
8. Inspector modal: click user bubble → shows per-agent system prompt selector; click assistant bubble → shows that agent's prompt
9. Test rate limit: trigger rate limit on one agent — verify banner shows, other agent continues
10. Test error: force one agent to error — verify error shows inline, other agent's response is saved
11. New conversation without `@mention` — verify send button is disabled, hint shown
12. Verify conversation auto-name strips `@mentions` from display name
