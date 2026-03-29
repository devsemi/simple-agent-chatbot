# Agent Discussion & Collaboration Design

**Date:** 2026-03-27
**Status:** Superseded by `2026-03-29-shared-transcript-context-model.md`
**Branch:** feat/multi-agent-conversations

## Context

The app currently supports multi-agent conversations where agents respond in parallel to @mentions. However, agents operate as independent monologues — there is no mechanism for agents to evaluate, challenge, or build on each other's responses within the same conversation. This design adds **round-table discussion** capabilities: user-driven, multi-round agent collaboration where one agent's output can be routed to another for evaluation, producing higher-quality, critically examined responses.

## Overview

Three new mechanisms for cross-agent context injection, plus a context management strategy to prevent token explosion:

1. **@cross-reference** — `@Critic evaluate @Architect's answer` injects Architect's response into Critic's context
2. **Click-to-pin** — click assistant bubbles to pin them, pinned content injected into the next targeted agent's context
3. **/recap command** — slash command that injects the full discussion context (responses the target agent hasn't seen)
4. **Token-budgeted context management** — 2000-token threshold triggers tiered summarization

## 1. Mention Parsing: Routing vs. References

### Current behavior
`parseMentions(text, agents)` in `src/mentionParser.js` treats all `@Name` tokens as routing targets, resolves against live (non-deleted) agents, and returns `{targetAgentIds, strippedText}`.

### New behavior
The parser must distinguish two types of mentions:

**Routing mentions** — which agents should respond:
- Any `@Name` token that is NOT possessive
- Resolved against live agents only (existing behavior)
- Stripped from stdin

**Reference mentions** — whose response to inject:
- Tokens matching `@Name's` (possessive, with apostrophe-s)
- Resolved against ALL agents including soft-deleted (we only need their historical response, not a live subprocess)
- Replaced with bare name in stdin (e.g., `@Architect's` becomes `Architect's`)

**Slash commands** — app-level commands:
- Tokens matching `/recap` (and future `/` commands)
- Parsed and stripped from stdin in the same pass
- Sets a flag on the parse result

### New return type
```javascript
{
  targetAgentIds: [string],       // routing targets (existing)
  referencedAgentIds: [string],   // NEW: agents whose responses to inject
  hasRecap: boolean,              // NEW: /recap command present
  stdinText: string               // message for stdin (routing stripped, refs → bare names, /commands stripped)
}
```

### Rules
- `@Name's` (possessive) is always a reference, never a routing target. `parseMentions` must skip tokens matching `@\w+'s` during routing resolution.
- Self-reference guard: if the same agent appears as both target and reference, skip injection and append `(Referring to your most recent response above)` to stdin text.
- `/recap` is stripped from stdin. The literal text must not reach the Claude subprocess.

### Files to modify
- `src/mentionParser.js` — extend `parseMentions` to return new fields
- `src/utils.js` — update `buildContextString` if it uses mention parsing

## 2. Cross-Reference Resolution & Injection

When `referencedAgentIds` is non-empty, the system resolves each to a concrete response and injects it into the target agent's system prompt.

### Resolution logic (in `electron/ipc.js`, before `buildFullSystemPrompt`)
1. Search the **full** `messages` array (NOT the HISTORY_CAP-capped subset) backwards
2. Find the most recent message where `role === 'assistant' && agentName === referencedAgent.name`
3. If found: extract `content` for injection
4. If not found: do not inject a block. Append `(Note: [AgentName] has not responded in this conversation.)` to stdin text

### Injection format
Raw labeled block, no behavioral framing:
```
<referenced-response agent="Architect">
[Full response text]
</referenced-response>
```

### Multiple references
`@Critic evaluate @Architect's and @Pragmatist's answers` — each referenced agent gets its own `<referenced-response>` block. Total injection counted toward the 2000-token budget.

### Placement in system prompt
```
[Injection guard]
[Agent instruction]
[Cross-reference / pin / recap injections]    <-- NEW LAYER
[Conversation summary]
[Capped history (last 20 messages, filtered per-agent)]
```

Injections sit between agent instruction and conversation history — the model sees the referenced context before the conversation flow.

### Deleted agent references
Reference mentions resolve against the full agent roster including deleted agents. The system only needs the historical response content, not a live agent. The referenced agent is never spawned as a subprocess.

### Files to modify
- `electron/ipc.js` — cross-reference resolution before prompt building, extend `conversations:send-message` handler
- `electron/claude.js` — `buildFullSystemPrompt` accepts and appends injection content

## 3. Click-to-Pin

### UX flow
1. Hovering an assistant bubble shows a pin icon (alongside existing copy button, top-right)
2. Clicking toggles pin state — bubble gets a visual "PINNED" indicator in the header
3. Multiple bubbles can be pinned simultaneously
4. Input bar shows `"pin-icon N pinned  X"` badge above the textarea when pins are active
5. Pins clear automatically after sending the message

### Guards
- Only assistant bubbles are pinnable (not user messages) — guard on `msg.role === 'assistant'`
- Streaming bubbles (in `pendingAgentIds`) are not pinnable — hide pin icon when bubble is streaming
- Deleted agent bubbles are pinnable — label injection as `(offline)` if agent has `deletedAt`

### State management
Pin state lives in React (`App.jsx`):
```javascript
const [pinnedMessages, setPinnedMessages] = useState([])
// Each entry: { agentId, agentName, content, messageIndex }
```
Transient — not persisted to disk. Cleared on send.

### IPC extension
`sendMessage` call gains a new `pinnedMessages` parameter:
```javascript
window.api.sendMessage(id, message, summary, history, agents, pinnedMessages)
```
Renderer resolves pins to concrete `{agentId, agentName, content}` before sending. Main process injects:
```
<pinned-response agent="Pragmatist">
[Full response text]
</pinned-response>
```

### Conflict: Pin + cross-reference same agent
If the user pins Architect's Round 1 response AND types `@Critic evaluate @Architect's answer` (which would inject Architect's latest/Round 3 response):
- **Same message** (pin and cross-ref resolve to the same response): pin takes precedence, cross-ref suppressed. No duplication.
- **Different messages** (pin = Round 1, cross-ref = Round 3): inject both with clear labels: `<pinned-response agent="Architect" round="1">` and `<referenced-response agent="Architect" round="3">`. Both count toward the 2000-token budget.

### Files to modify
- `src/components/ChatArea.jsx` — pin button on assistant bubbles, pinned visual state
- `src/components/ChatArea.module.css` — pinned bubble styling
- `src/App.jsx` — pinnedMessages state, pass to sendMessage, clear on send
- `src/components/InputBar.jsx` — pin count badge above textarea
- `src/components/InputBar.module.css` — pin badge styling
- `electron/ipc.js` — accept pinnedMessages parameter, inject into system prompt
- `electron/preload.js` — pass pinnedMessages through IPC bridge

## 4. /recap Command

### Purpose
Inject discussion context from other agents that the target agent hasn't seen, bypassing per-agent context isolation.

### Parsing
`/recap` is detected and stripped in the extended `parseMentions` pass. Sets `hasRecap: true` on the result.

### Autocomplete
Typing `/` in the input bar triggers a command autocomplete popover — same UX pattern as existing `@mention` autocomplete:
- Popover shows available commands with descriptions
- Tab/Enter to select, arrow keys to navigate, Escape to dismiss
- Initially only `/recap — Inject discussion context`
- Extensible for future commands

### What /recap injects
All assistant responses from agents **other than the target** that the target hasn't seen in its filtered history (i.e., responses that per-agent context isolation normally hides). Scoped by recency: only from the last 20 messages (aligned with HISTORY_CAP).

### Injection format depends on token count
**Below 2000 tokens** — raw responses:
```
<recap>
[Architect]: [full response text]
[Pragmatist]: [full response text]
</recap>
```

**Above 2000 tokens** — generate discussion summary via background haiku call:
```
<recap summarized="true">
Round 1: Architect proposed X. Critic raised concern Y.
Round 2: Architect addressed Y. Pragmatist flagged timeline.
Unresolved: cost optimization.
</recap>
```

### Edge cases
- `/recap` with no cross-agent discussion: inject `(No cross-agent discussion has occurred in this conversation.)`
- `/recap` + cross-ref + pin in same message: /recap first (broadest), then pins/refs deduplicated against recap content. If already included in recap, mark with label only, don't re-inject.
- Summary generation lag: if haiku summary isn't ready yet, fall back to truncated raw injection (most recent N tokens of cross-agent content)

### New agent joining mid-discussion
When an agent is first mentioned in a conversation that has existing cross-agent responses, automatically inject a recap-equivalent. Detected by checking: does this agent have any prior assistant messages in this conversation? If not, and cross-agent discussion has occurred, inject discussion context without requiring explicit `/recap`.

### Files to modify
- `src/mentionParser.js` — parse `/recap` command
- `src/components/InputBar.jsx` — `/` command autocomplete popover
- `src/components/InputBar.module.css` — command popover styling
- `electron/ipc.js` — recap resolution logic, background haiku summary generation
- `electron/claude.js` — accept recap content in `buildFullSystemPrompt`

## 5. Context Management & Token Budgets

### Problem
Discussion injection is additive to the existing system prompt. Without limits, N agents x M rounds x response length can blow up context.

### Budget structure

| Component | Source | Budget |
|---|---|---|
| Injection guard | Static | ~200 tokens (fixed) |
| Agent instruction | User-defined | ~200 tokens (typical) |
| **Discussion injection** | Cross-refs + pins + /recap | **2000 tokens max** |
| Conversation summary | `generateSummary` | ~300 tokens |
| Capped history | Last 20 messages, filtered | ~2000-3000 tokens |

### Discussion injection budget (2000 tokens)
Fill order (highest priority first):
1. **Pinned responses** — user explicitly selected, always full text
2. **Cross-referenced responses** — user explicitly referenced, always full text
3. **/recap content** — broadest context, fills remaining budget

If pins + cross-refs alone exceed 2000 tokens: summarize the referenced responses that push over budget, starting with the longest.

If /recap content exceeds remaining budget: tiered approach — last 2 rounds of cross-agent discussion in full text, older rounds summarized via background haiku call.

### Summarization trigger
- Threshold: 2000 tokens of total discussion injection content
- Hysteresis: once summarization kicks in, stays on until content drops below 1200 tokens (prevents flip-flopping)
- If haiku summary not yet available (generation lag): fall back to truncated recent content (most recent N tokens)

### Relationship to conversation summary
Conversation summary and discussion injection are independent:
- Conversation summary covers the general conversation arc (for continuity across HISTORY_CAP)
- Discussion injection provides verbatim text for active evaluation
- Overlap is minimal (~50 tokens in the summary restating what's in the injection) — not worth deduplication complexity
- The discussion summary (haiku-generated for /recap) focuses on **arguments, agreements, unresolved points** — different prompt and output from the general conversation summary

### Circular debate protection
Budget is per-send, so even 10 rounds of back-and-forth never exceeds the 2000-token injection cap per message. Older rounds get summarized or dropped.

### Files to modify
- `electron/ipc.js` — token counting, budget enforcement, summarization trigger
- `electron/claude.js` — discussion summary generation function (separate from existing `generateSummary`)

## 6. UI Layout

### Pin button
- Appears on hover alongside existing copy button (top-right corner of assistant bubbles)
- Icon: pin/thumbtack, same size and style as copy button
- Toggle behavior: click to pin (icon filled), click again to unpin

### Pinned bubble indicator
- Subtle highlight border or background tint on pinned bubbles
- "PINNED" text badge in the bubble header row (next to agent name)
- Non-intrusive — doesn't change bubble layout or size

### Pin count badge
- Positioned above the input textarea
- Shows: `"pin-icon N pinned  X"` (pin icon, count, clear-all button)
- Hidden when no pins active

### /command autocomplete
- Same popover pattern as @mention autocomplete
- Triggered by typing `/` in the input bar
- Shows command name + short description
- Tab/Enter to select, Escape to dismiss

### No visual "round" labels
Discussion rounds are implicit from conversation flow. No explicit "Round 1", "Round 2" labels in the UI.

## 7. Data Model

**No changes to the data model.** The `sentSystemPrompt` field on assistant messages already captures the full system prompt sent to the agent, which will include any injected cross-reference/pin/recap content. The inspector modal can display this for debugging.

Injected content uses XML-like tags (`<referenced-response>`, `<pinned-response>`, `<recap>`) which are parseable from the `sentSystemPrompt` string if structured display is needed in the future.

## 8. Stress-Tested Edge Cases

All scenarios below have been analyzed and have defined handling:

| Scenario | Handling |
|---|---|
| Architect has multiple responses — which one? | Most recent, searched backwards through full message array |
| Architect hasn't responded at all | No injection, note appended to stdin |
| Architect is a deleted agent | Reference resolves against full roster including deleted; historical response injected |
| Two targets, one reference (`@Critic @Pragmatist evaluate @Architect's`) | Both targets get the same injection |
| Two references (`@Architect's and @Pragmatist's`) | Each gets own injection block, counted toward budget |
| Self-reference (`@Architect evaluate @Architect's`) | Skip injection, append "(Referring to your most recent response)" |
| Circular debate (A→B→A→B) | Per-send budget cap prevents context explosion |
| Pin + cross-ref same agent, same message | Pin precedence; cross-ref suppressed for that agent |
| Pin + cross-ref same agent, different messages | Both injected with round labels for disambiguation |
| Pin a user message | Not allowed — pin button only on assistant bubbles |
| Pin a streaming bubble | Not allowed — pin icon hidden during streaming |
| Pin a deleted agent's message | Allowed — labeled "(offline)" in injection |
| /recap with no discussion | Note injected: "No cross-agent discussion has occurred" |
| /recap + cross-ref + pin in one message | /recap first, then dedup pins/refs against recap |
| Summary generation lag | Fall back to truncated raw injection |
| Token threshold boundary (1900→2500) | Hysteresis: summarize at 2000, don't un-summarize until below 1200 |
| New agent joins mid-discussion | Auto-inject recap-equivalent on first mention |
| Concurrent cross-refs (same message, multiple agents) | Safe — prompt construction is synchronous |
| Mixed discussion/non-discussion conversation | /recap scoped to last 20 messages (HISTORY_CAP) |
| Cross-ref older than HISTORY_CAP | Resolution searches full message array, not capped subset |
| Multiple independent discussions | Recency scoping naturally favors current discussion; known limitation |
| @mention stripping destroys reference syntax | Routing mentions stripped, reference mentions → bare names |
| /recap literal in stdin | Parsed and stripped before reaching subprocess |
| No IPC path for pin data | sendMessage extended with pinnedMessages parameter |

## 9. Known Limitations

1. **No topic separation in /recap** — multiple independent discussions in one conversation are mixed in /recap output. Recency scoping (HISTORY_CAP) mitigates this. Acceptable for v1.
2. **Summary generation lag** — discussion summary (haiku call) is async. Fast back-and-forth may use truncated raw injection for one round before summary catches up.
3. **No structured injection audit in inspector** — inspector shows raw `sentSystemPrompt` with XML-like tags. No dedicated UI to filter injection sources separately. Tags are parseable for future enhancement.

## 10. Verification Plan

1. **Unit test mention parsing** — verify routing vs. reference distinction, possessive heuristic, /recap detection, self-reference guard, deleted agent resolution
2. **Unit test cross-reference resolution** — verify backward search on full array, not-found handling, deleted agent lookup
3. **Unit test token budget** — verify 2000-token cap, fill order (pins > refs > recap), summarization trigger with hysteresis
4. **Integration test: cross-reference flow** — send `@Critic evaluate @Architect's answer`, verify Critic's system prompt contains Architect's response in `<referenced-response>` block, verify stdin is `evaluate Architect's answer`
5. **Integration test: pin flow** — pin a bubble, send message, verify pinned content in target agent's system prompt, verify pins cleared after send
6. **Integration test: /recap flow** — send `@Synthesizer /recap summarize`, verify Synthesizer gets other agents' responses, verify `/recap` stripped from stdin
7. **Manual test: full discussion simulation** — run the 4-round simulation from the brainstorming session, verify each round's context injection via `npm run dev:electron-debug`
8. **Manual test: edge cases** — self-reference, deleted agent reference, pin + cross-ref conflict, streaming bubble pin guard, /recap with no discussion
