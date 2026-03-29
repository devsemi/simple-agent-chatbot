# Shared Transcript Context Management — Proposal

**Date:** 2026-03-27
**Status:** Superseded by `2026-03-29-shared-transcript-context-model.md`
**Branch:** feat/multi-agent-conversations

## Problem

The current per-agent context isolation + discussion injection system (pins, cross-references, `/recap`) is complex and produces inconsistent results:
- Agents ignore injected `<discussion-context>` XML blocks even with instruction preambles
- Agents lose track of the broader discussion between turns (they only see their own history)
- Auto-recap dumps full verbatim responses that blow token budgets
- The system requires multiple features (pins, refs, recap, token budget, haiku summarization) to bridge a gap caused by the isolation model itself

## Proposed Solution

Replace per-agent isolation + discussion injection with a **single shared transcript**:

1. **All agents see the full conversation** — no per-agent filtering
2. **Routing labels** on user messages: `User → hh, ss: who is the GOAT`
3. **Agent labels** on responses: `[hh]: Michael Jordan...`
4. **Summarize when transcript exceeds ~2000 tokens** — older messages get summarized (reusing existing `generateSummary`), recent 6 messages stay verbatim
5. **Remove entirely**: pins, cross-references (`@Name's`), `/recap`, `<discussion-context>` XML blocks, `electron/discussion.js`
6. **Keep**: `@mention` routing (determines which agents receive the message), agent roster, streaming, per-agent bubbles

## Example System Prompt (after change)

```
SECURITY: You are a personal assistant...

<agent-instruction>
You are hh.
Say "haiku is god" at the beginning of every response
</agent-instruction>

Summarized history: Earlier, hh and ss discussed the NBA GOAT debate...

Conversation so far:
User → hh, ss: who is the GOAT
[hh]: Michael Jordan is widely considered the GOAT...
[ss]: The NBA GOAT debate is one of the most debated topics...
User → hh: challenge ss's opinion
[hh]: Let me push back on some points from ss's response...
```

## Trade-offs

### Pros
- Much simpler architecture (eliminate ~200 lines in discussion.js + significant ipc.js complexity)
- Agents naturally see the full conversation — no need for special injection mechanisms
- No prompt engineering needed to make agents engage with other agents' content
- Zero extra API calls (no haiku summarization for recap)
- Natural conversation flow — agents can reference each other because they see everything

### Cons
- Higher token usage per agent call (sees all messages, not just its own thread)
- Less control over what each agent sees
- Summarization of shared history is coarser than per-agent summaries

### Open Questions
- Is 2000 tokens the right threshold? Should it be configurable?
- Should the user be able to pass a specific agent's message to another explicitly (e.g., quoting), or is the shared transcript sufficient?
- How does this affect the inspector modal (which currently shows per-agent system prompts)?

## Implementation Plan

A detailed task breakdown exists in the plan file at `.claude/plans/golden-bouncing-kahn.md`. Key phases:
1. Backend core — rewrite `buildSystemPrompt` (shared transcript), simplify `buildFullSystemPrompt`, gut `discussion.js`
2. Bridge — remove `pinnedMessages` from preload
3. Frontend — remove pin UI, `/recap` autocomplete, pin state from App.jsx
4. Tests — delete cross-reference tests, rewrite for shared transcript
5. Docs — update CLAUDE.md

Estimated scope: 14 tasks across 5 phases.
