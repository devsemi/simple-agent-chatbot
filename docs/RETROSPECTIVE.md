# Project Retrospective

**Project:** Simple Agent Chatbot
**Duration:** 8 active development days (March 23–31, 2026)
**Scope:** Desktop chatbot app (Electron + React) that spawns CLI subprocesses for multi-agent AI conversations

## By the Numbers

- **189 commits** across 8 days (~24 commits/day)
- **~4,700 lines of application code** (1,712 main process + 2,993 renderer)
- **~28,800 net lines added** (32,279 insertions – 3,497 deletions)
- **3 LLM providers** integrated (Claude, Codex, Gemini)
- **5 components**, **3 provider modules**, **1 storage layer**, **1 IPC bridge**
- **14 design specs**, **13 implementation plans**, **2 test files**
- **4 major versions:** scaffold → dark theme + web search → multi-agent → multi-provider

## What Went Well

### Spec-driven development worked

Every non-trivial feature started with a design spec and implementation plan before code was written. This front-loaded the thinking and prevented mid-implementation pivots. The 14 specs and 13 plans represent real design work — not boilerplate. Trade-off decisions were captured in the spec and could be referenced when questions came up during implementation.

### Clean architecture from day one

The main/renderer/preload separation was established in the first 7 commits and never needed restructuring. The IPC bridge pattern (`window.api` via `contextBridge`) kept the security boundary clean throughout. Adding Codex and Gemini as providers was straightforward because the process-per-agent model was already in place — each new provider was a new module implementing the same interface (`sendMessage`, `generateSummary`, `checkCLI`, `launchAuth`).

### Incremental delivery

Each version was a working product. v0.1.0 was a functional single-agent chatbot. Each subsequent version added a coherent feature set without breaking what existed. The commit history reads like a tutorial — scaffold, then layer by layer.

### Debug logging investment paid off

Adding `npm run dev:electron-debug` with color-coded, per-provider logging was one of the highest-ROI investments. Bugs in prompt assembly, history filtering, and intermediate text stripping were all caught by reading the actual prompts being sent. The lesson "always verify prompts with debug logging after changes" was learned once and then consistently applied.

### CSS Modules migration

Moving from inline styles to CSS Modules mid-project was smooth. The migration was methodical (one component at a time) and immediately unlocked hover/focus states that were impossible with inline styles. Using CSS custom properties in `theme.css` for shared tokens kept the modules independent while maintaining design consistency.

### Lessons Learned section in CLAUDE.md

Documenting pitfalls as they were discovered (17 rules total) prevented the same bugs from recurring. Rules like "never remove an item from a render list if its replacement hasn't loaded yet" and "pre-tool text is status, not response" saved significant debugging time in later features.

## What Didn't Go Well

### Context model pivoted late

The original multi-agent design used per-agent context isolation (each agent only sees its own history). This was fully implemented, then replaced with a shared transcript model. The pivot was the right call — shared context produces better multi-agent discussions — but it meant building, testing, and then tearing out the isolation logic. The discussion injection pipeline (`discussion.js`) was also built and removed. Earlier prototyping of multi-agent conversation dynamics would have surfaced the shared transcript requirement sooner.

### Feature exploration artifacts accumulated

The `docs/query-example/` spike reports, `docs/reference/` LLM-generated architecture docs, and intermediate design iterations accumulated without cleanup. These are valuable as personal development records but would confuse external contributors. The CHANGELOG also fell behind after v0.3.0.

### Sent context inspector built and removed

The sent context inspector (click a bubble to see the system prompt) was built across multiple iterations — first on user bubbles, then moved to assistant bubbles, then reformatted with run labels and markdown. It was ultimately removed in favor of terminal debug logging, which is more useful during development and doesn't add UI complexity. The feature went through 6+ commits before being cut.

### Test coverage is minimal

Only 2 test files exist (`buildSharedTranscript.test.js`, `mentionParser.test.js`). Core logic like prompt assembly, history capping, summary triggering, and streaming state management has no automated tests. The app was verified manually through debug logging and interactive testing, which works at this scale but wouldn't for a larger project.

### Some over-engineering in UI state

The streaming state management in `App.jsx` (streamingTexts, searchStatuses, pendingAgentIds, finishedAgentIds, intermediateTexts, streamErrors, streamingReplyTo, runKey) grew organically. Each piece exists for a reason, but the collective complexity is high. A reducer or state machine would have been cleaner than individual `useState` hooks.

### Known bug left unresolved

The `numActiveAgents` bug (uses per-message target count instead of conversation-level count, causing `<discussion-rules>` and `<task>` blocks to be skipped for single-agent @mentions in multi-agent conversations) was documented but not fixed.

## Lessons for Next Project

### 1. Prototype interaction patterns before building the data model

The shared-vs-isolated context pivot could have been avoided by having two agents talk to each other in a notebook or script before writing any app code. The quality of multi-agent conversation depends on what each agent sees — test that assumption first.

### 2. Set up testing infrastructure in the first session

Adding vitest was easy, but by the time it was added, most logic was already written without tests. Starting with tests would have caught the intermediate text stripping bug and the context isolation leaks faster than manual verification.

### 3. Budget for cleanup passes

Development artifacts (spike reports, removed features, stale docs) are natural in exploratory projects. Plan for periodic cleanup — maybe after each major version — rather than letting them accumulate.

### 4. Limit speculative features

The sent context inspector, discussion injection pipeline, and per-agent context isolation were all reasonable ideas that didn't survive contact with real usage. A lighter-weight prototype or spike before full implementation would have saved effort.

### 5. Use a state management pattern for complex streaming state

When you have 8+ related `useState` hooks that update together during streaming, switch to `useReducer` or a state machine. The current approach works but is fragile — each new streaming feature adds another hook and another cleanup path.

### 6. Document CLI quirks as you discover them

The Gemini cwd scanning issue, Codex's lack of `--system-prompt`, and Claude's `--output-format json` returning an array (not an object) were all discovered through trial and error. Documenting these in CLAUDE.md's Lessons Learned section immediately was the right call — future provider integrations should follow the same practice.

## Architecture Decisions Worth Keeping

- **Process-per-agent model** — spawning a fresh CLI subprocess per message per agent is simple, stateless, and naturally parallelizes. No connection pooling, no session management, no state leaks between turns.
- **Shared transcript with self-labeling** — all agents see the same history, with their own messages marked as "You." Simple, fair, and produces coherent multi-agent conversations.
- **Incremental fold summary** — summarizing only new messages against the existing summary keeps context costs bounded as conversations grow.
- **Token-budget history cap** — walking backward until a token budget is reached is more adaptive than a fixed message count. Short messages get more history; long messages get less.
- **CSS custom properties for design tokens** — single source of truth in `theme.css`, usable across all CSS Modules without import hacks.
- **Provider module interface** — each provider exports the same functions (`sendMessage`, `generateSummary`, `checkCLI`, `launchAuth`), making it straightforward to add new providers.
