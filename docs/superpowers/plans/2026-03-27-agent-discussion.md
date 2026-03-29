# Agent Discussion & Collaboration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add round-table discussion capabilities to multi-agent conversations — cross-references (`@Name's`), click-to-pin, `/recap`, and token-budgeted context injection.

**Architecture:** Extend the mention parser to distinguish routing vs. reference mentions and slash commands. Add a new "discussion injection" layer in the system prompt (between agent instruction and conversation history). Pin state is transient React state, cleared on send. Token budget (2000) enforced in the main process before prompt assembly, with haiku-powered summarization as a fallback.

**Tech Stack:** Electron (main process: Node.js/CJS), React 18 (renderer: ESM), Vitest for unit tests (new), Claude CLI subprocess.

---

## File Structure

### New files
| File | Responsibility |
|---|---|
| `tests/mentionParser.test.js` | Unit tests for extended mention parser |
| `tests/tokenBudget.test.js` | Unit tests for token counting and budget enforcement |
| `tests/crossReference.test.js` | Unit tests for cross-reference resolution logic |
| `electron/discussion.js` | Discussion injection logic: cross-ref resolution, pin injection, recap assembly, token budget enforcement, discussion summary generation |
| `vitest.config.js` | Vitest configuration |

### Modified files
| File | What changes |
|---|---|
| `package.json` | Add vitest dev dependency + test script |
| `src/mentionParser.js` | Add reference mention parsing (`@Name's`), `/recap` detection, new return fields |
| `src/components/InputBar.jsx` | `/command` autocomplete popover, pin count badge |
| `src/components/InputBar.module.css` | Pin badge + command popover styles |
| `src/components/ChatArea.jsx` | Pin button on assistant bubbles, pinned visual indicator |
| `src/components/ChatArea.module.css` | Pin button + pinned bubble styles |
| `src/App.jsx` | `pinnedMessages` state, pass to sendMessage, clear on send, pass to InputBar |
| `src/utils.js` | Update `buildContextString` to include discussion injection for optimistic UI |
| `electron/preload.js` | Pass `pinnedMessages` through IPC bridge |
| `electron/ipc.js` | Accept `pinnedMessages`, resolve cross-refs, invoke discussion injection, handle recap, auto-recap for new agents |
| `electron/claude.js` | `buildFullSystemPrompt` accepts `discussionContent` parameter, new `generateDiscussionSummary` function |

---

## Task 1: Set Up Vitest

**Files:**
- Modify: `package.json`
- Create: `vitest.config.js`

The project has no test framework. We need Vitest for unit-testing the parser and budget logic. Vitest supports both ESM (`src/`) and CJS (`electron/`) with minimal config.

- [ ] **Step 1: Install vitest**

Run: `npm install --save-dev vitest`

- [ ] **Step 2: Create vitest config**

```javascript
// vitest.config.js
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
  },
})
```

- [ ] **Step 3: Add test script to package.json**

Add to the `"scripts"` block:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 4: Verify vitest runs (no tests yet)**

Run: `npx vitest run`
Expected: "No test files found" (exits 0)

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json vitest.config.js
git commit -m "chore: add vitest test framework"
```

---

## Task 2: Extend Mention Parser — Reference Mentions & /recap

**Files:**
- Modify: `src/mentionParser.js`
- Create: `tests/mentionParser.test.js`

Currently `parseMentions` returns `{targetAgentIds, strippedText}`. We extend it to also return `referencedAgentIds`, `hasRecap`, and rename `strippedText` to `stdinText` (keeping `strippedText` as an alias for backward compat).

### Sub-task 2a: Write failing tests for reference mentions

- [ ] **Step 1: Write tests**

```javascript
// tests/mentionParser.test.js
import { describe, it, expect } from 'vitest'
import { parseMentions, hasValidMention } from '../src/mentionParser.js'

const agents = [
  { id: 'a1', name: 'Architect', deletedAt: null },
  { id: 'a2', name: 'Critic', deletedAt: null },
  { id: 'a3', name: 'Pragmatist', deletedAt: null },
  { id: 'a4', name: 'OldBot', deletedAt: '2026-01-01T00:00:00Z' },
]

describe('parseMentions — routing mentions (existing behavior)', () => {
  it('resolves live agents as routing targets', () => {
    const result = parseMentions('@Architect @Critic tell me about AI', agents)
    expect(result.targetAgentIds).toEqual(['a1', 'a2'])
  })

  it('does not route deleted agents', () => {
    const result = parseMentions('@OldBot hello', agents)
    expect(result.targetAgentIds).toEqual([])
  })

  it('deduplicates routing targets', () => {
    const result = parseMentions('@Architect @Architect hello', agents)
    expect(result.targetAgentIds).toEqual(['a1'])
  })
})

describe('parseMentions — reference mentions (@Name\'s)', () => {
  it('detects possessive as reference, not routing', () => {
    const result = parseMentions("@Critic evaluate @Architect's answer", agents)
    expect(result.targetAgentIds).toEqual(['a2'])
    expect(result.referencedAgentIds).toEqual(['a1'])
  })

  it('resolves deleted agents as references', () => {
    const result = parseMentions("@Critic review @OldBot's response", agents)
    expect(result.targetAgentIds).toEqual(['a2'])
    expect(result.referencedAgentIds).toEqual(['a4'])
  })

  it('handles multiple references', () => {
    const result = parseMentions("@Critic evaluate @Architect's and @Pragmatist's answers", agents)
    expect(result.targetAgentIds).toEqual(['a2'])
    expect(result.referencedAgentIds).toEqual(['a1', 'a3'])
  })

  it('replaces reference mentions with bare names in stdinText', () => {
    const result = parseMentions("@Critic evaluate @Architect's answer", agents)
    expect(result.stdinText).toBe("evaluate Architect's answer")
  })

  it('strips routing mentions from stdinText', () => {
    const result = parseMentions("@Critic @Pragmatist evaluate @Architect's answer", agents)
    expect(result.stdinText).toBe("evaluate Architect's answer")
  })

  it('deduplicates references', () => {
    const result = parseMentions("@Critic compare @Architect's and @Architect's points", agents)
    expect(result.referencedAgentIds).toEqual(['a1'])
  })

  it('handles unmatched possessive gracefully', () => {
    const result = parseMentions("@Critic evaluate @Nobody's answer", agents)
    expect(result.referencedAgentIds).toEqual([])
    // unmatched possessive stripped from stdinText like any @mention
    expect(result.stdinText).toBe("evaluate answer")
  })
})

describe('parseMentions — /recap command', () => {
  it('detects /recap and sets hasRecap', () => {
    const result = parseMentions('@Critic /recap summarize the discussion', agents)
    expect(result.hasRecap).toBe(true)
    expect(result.targetAgentIds).toEqual(['a2'])
  })

  it('strips /recap from stdinText', () => {
    const result = parseMentions('@Critic /recap summarize', agents)
    expect(result.stdinText).toBe('summarize')
  })

  it('hasRecap is false when not present', () => {
    const result = parseMentions('@Critic hello', agents)
    expect(result.hasRecap).toBe(false)
  })

  it('does not match /recap in the middle of a word', () => {
    const result = parseMentions('@Critic no/recap here', agents)
    expect(result.hasRecap).toBe(false)
  })
})

describe('parseMentions — self-reference guard', () => {
  it('excludes self from referencedAgentIds when same agent is target and reference', () => {
    const result = parseMentions("@Architect evaluate @Architect's answer", agents)
    expect(result.targetAgentIds).toEqual(['a1'])
    expect(result.referencedAgentIds).toEqual([])
  })
})

describe('parseMentions — backward compatibility', () => {
  it('strippedText is an alias for stdinText', () => {
    const result = parseMentions('@Critic hello world', agents)
    expect(result.strippedText).toBe(result.stdinText)
  })
})

describe('hasValidMention', () => {
  it('returns true for valid routing mention', () => {
    expect(hasValidMention('@Architect hi', agents)).toBe(true)
  })

  it('returns false for reference-only mention', () => {
    expect(hasValidMention("evaluate @Architect's answer", agents)).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/mentionParser.test.js`
Expected: Multiple failures — `referencedAgentIds`, `hasRecap`, `stdinText` are not returned by current implementation.

### Sub-task 2b: Implement the extended parser

- [ ] **Step 3: Implement the extended parseMentions**

Replace the contents of `src/mentionParser.js`:

```javascript
// src/mentionParser.js

/**
 * Parse @mentions and /commands from message text against an agent roster.
 *
 * Returns:
 *   - targetAgentIds:     IDs of live agents to route to (non-possessive @Name)
 *   - referencedAgentIds: IDs of agents whose responses to inject (@Name's possessive)
 *   - hasRecap:           true if /recap command is present
 *   - stdinText:          text for stdin (routing stripped, refs → bare names, /commands stripped)
 *   - strippedText:       alias for stdinText (backward compat)
 */
export function parseMentions(text, agents) {
  const targetAgentIds = []
  const referencedAgentIds = []
  const seenTargets = new Set()
  const seenRefs = new Set()

  // Detect /recap — must be at word boundary (start of string or after whitespace)
  const hasRecap = /(?:^|\s)\/recap(?:\s|$)/.test(text)

  // Phase 1: find all @mentions, classify as routing vs reference
  // Reference pattern: @Name's (possessive with apostrophe-s)
  const refRegex = /(?<!\w)@(\w[\w-]*)'s/g
  let match

  while ((match = refRegex.exec(text)) !== null) {
    const name = match[1]
    // References resolve against ALL agents (including deleted)
    const agent = agents.find(a => a.name.toLowerCase() === name.toLowerCase())
    if (agent && !seenRefs.has(agent.id)) {
      seenRefs.add(agent.id)
      referencedAgentIds.push(agent.id)
    }
  }

  // Routing pattern: @Name (not possessive)
  const routeRegex = /(?<!\w)@(\w[\w-]*)(?!'s)(?!\w)/g
  while ((match = routeRegex.exec(text)) !== null) {
    const name = match[1]
    // Also skip if this token is actually part of a possessive we already matched
    // (the negative lookahead handles this, but double-check)
    const agent = agents.find(
      a => a.name.toLowerCase() === name.toLowerCase() && !a.deletedAt
    )
    if (agent && !seenTargets.has(agent.id)) {
      seenTargets.add(agent.id)
      targetAgentIds.push(agent.id)
    }
  }

  // Self-reference guard: remove agents that appear in both target and reference
  for (const id of targetAgentIds) {
    const idx = referencedAgentIds.indexOf(id)
    if (idx !== -1) {
      referencedAgentIds.splice(idx, 1)
      seenRefs.delete(id)
    }
  }

  // Phase 2: build stdinText
  let stdinText = text

  // Replace reference mentions @Name's → Name's (preserve the possessive, just drop @)
  stdinText = stdinText.replace(/(?<!\w)@(\w[\w-]*)'s/g, "$1's")

  // Strip routing @mentions (non-possessive @Name tokens)
  stdinText = stdinText.replace(/(?<!\w)@(\w[\w-]*)(?!'s)(?!\w)/g, '')

  // Strip /recap command
  stdinText = stdinText.replace(/(?:^|\s)\/recap(?=\s|$)/g, '')

  // Collapse whitespace and trim
  stdinText = stdinText.replace(/\s+/g, ' ').trim()

  return {
    targetAgentIds,
    referencedAgentIds,
    hasRecap,
    stdinText,
    strippedText: stdinText, // backward compat alias
  }
}

/**
 * Check if message text contains at least one valid routing @mention.
 */
export function hasValidMention(text, agents) {
  const { targetAgentIds } = parseMentions(text, agents)
  return targetAgentIds.length > 0
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/mentionParser.test.js`
Expected: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/mentionParser.js tests/mentionParser.test.js
git commit -m "feat: extend mention parser with reference mentions, /recap, and self-ref guard"
```

---

## Task 3: Discussion Injection Module — Token Budget & Cross-Reference Resolution

**Files:**
- Create: `electron/discussion.js`
- Create: `tests/tokenBudget.test.js`
- Create: `tests/crossReference.test.js`

This module lives in the main process (CJS). It handles:
1. Resolving cross-referenced agent responses from the message history
2. Assembling pinned content
3. Building recap content
4. Enforcing the 2000-token budget with fill-order priority

### Sub-task 3a: Write failing tests for token budget

- [ ] **Step 1: Write token budget tests**

```javascript
// tests/tokenBudget.test.js
import { describe, it, expect } from 'vitest'

// We'll import from a CJS module — vitest handles this
const { estimateTokens, enforceTokenBudget } = await import('../electron/discussion.js')

describe('estimateTokens', () => {
  it('estimates ~1 token per 4 chars', () => {
    expect(estimateTokens('abcd')).toBe(1)
    expect(estimateTokens('a'.repeat(100))).toBe(25)
  })

  it('returns 0 for empty string', () => {
    expect(estimateTokens('')).toBe(0)
  })
})

describe('enforceTokenBudget', () => {
  const SHORT = 'Short response.' // ~4 tokens
  const LONG = 'x'.repeat(4000)   // ~1000 tokens

  it('includes all content when under budget', () => {
    const result = enforceTokenBudget({
      pins: [{ agentName: 'A', content: SHORT }],
      refs: [{ agentName: 'B', content: SHORT }],
      recap: [],
    })
    expect(result.pinnedBlocks).toHaveLength(1)
    expect(result.refBlocks).toHaveLength(1)
    expect(result.overBudget).toBe(false)
  })

  it('pins have highest priority — never truncated', () => {
    const result = enforceTokenBudget({
      pins: [
        { agentName: 'A', content: LONG },
        { agentName: 'B', content: LONG },
      ],
      refs: [],
      recap: [],
    })
    // Both pins included even though they exceed 2000 tokens
    expect(result.pinnedBlocks).toHaveLength(2)
    expect(result.overBudget).toBe(true)
  })

  it('recap fills remaining budget after pins and refs', () => {
    const result = enforceTokenBudget({
      pins: [{ agentName: 'A', content: SHORT }],
      refs: [{ agentName: 'B', content: SHORT }],
      recap: [
        { agentName: 'C', content: LONG },
        { agentName: 'D', content: LONG },
      ],
    })
    // Pins and refs included; recap may be truncated
    expect(result.pinnedBlocks).toHaveLength(1)
    expect(result.refBlocks).toHaveLength(1)
    expect(result.needsSummarization).toBe(true)
  })

  it('returns empty blocks when no content', () => {
    const result = enforceTokenBudget({ pins: [], refs: [], recap: [] })
    expect(result.pinnedBlocks).toHaveLength(0)
    expect(result.refBlocks).toHaveLength(0)
    expect(result.recapBlocks).toHaveLength(0)
    expect(result.overBudget).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/tokenBudget.test.js`
Expected: FAIL — module does not exist.

### Sub-task 3b: Write failing tests for cross-reference resolution

- [ ] **Step 3: Write cross-reference resolution tests**

```javascript
// tests/crossReference.test.js
import { describe, it, expect } from 'vitest'

const { resolveCrossReferences } = await import('../electron/discussion.js')

const agents = [
  { id: 'a1', name: 'Architect', deletedAt: null },
  { id: 'a2', name: 'Critic', deletedAt: null },
  { id: 'a3', name: 'OldBot', deletedAt: '2026-01-01T00:00:00Z' },
]

const messages = [
  { role: 'user', content: 'hello', targetAgentIds: ['a1'] },
  { role: 'assistant', content: 'First response from Architect', agentName: 'Architect', agentId: 'a1' },
  { role: 'user', content: 'more', targetAgentIds: ['a1'] },
  { role: 'assistant', content: 'Second response from Architect', agentName: 'Architect', agentId: 'a1' },
  { role: 'assistant', content: 'Response from Critic', agentName: 'Critic', agentId: 'a2' },
  { role: 'assistant', content: 'Old response from OldBot', agentName: 'OldBot', agentId: 'a3' },
]

describe('resolveCrossReferences', () => {
  it('finds most recent response from referenced agent (backward search)', () => {
    const result = resolveCrossReferences(['a1'], messages, agents)
    expect(result.resolved).toHaveLength(1)
    expect(result.resolved[0].agentName).toBe('Architect')
    expect(result.resolved[0].content).toBe('Second response from Architect')
  })

  it('resolves deleted agents', () => {
    const result = resolveCrossReferences(['a3'], messages, agents)
    expect(result.resolved).toHaveLength(1)
    expect(result.resolved[0].agentName).toBe('OldBot')
    expect(result.resolved[0].content).toBe('Old response from OldBot')
  })

  it('returns notFound for agents with no responses', () => {
    const noResponseAgent = { id: 'a9', name: 'Ghost', deletedAt: null }
    const result = resolveCrossReferences(['a9'], messages, [...agents, noResponseAgent])
    expect(result.resolved).toHaveLength(0)
    expect(result.notFound).toEqual(['Ghost'])
  })

  it('resolves multiple references', () => {
    const result = resolveCrossReferences(['a1', 'a2'], messages, agents)
    expect(result.resolved).toHaveLength(2)
    expect(result.resolved[0].agentName).toBe('Architect')
    expect(result.resolved[1].agentName).toBe('Critic')
  })
})
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `npx vitest run tests/crossReference.test.js`
Expected: FAIL — module does not exist.

### Sub-task 3c: Implement discussion.js

- [ ] **Step 5: Create electron/discussion.js**

```javascript
// electron/discussion.js
// Discussion injection: cross-reference resolution, pin assembly, recap, token budget.

const TOKEN_BUDGET = 2000
const BUDGET_HYSTERESIS_LOW = 1200

/**
 * Estimate token count from text (~4 chars per token).
 */
function estimateTokens(text) {
  if (!text) return 0
  return Math.ceil(text.length / 4)
}

/**
 * Search messages backwards for the most recent assistant response from each referenced agent.
 *
 * @param {string[]} referencedAgentIds - agent IDs to resolve
 * @param {Array} messages - full message array (NOT capped)
 * @param {Array} agents - full agent roster (including deleted)
 * @returns {{ resolved: Array<{agentId, agentName, content}>, notFound: string[] }}
 */
function resolveCrossReferences(referencedAgentIds, messages, agents) {
  const resolved = []
  const notFound = []

  for (const refId of referencedAgentIds) {
    const agent = agents.find(a => a.id === refId)
    if (!agent) {
      notFound.push(refId)
      continue
    }

    let found = false
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role === 'assistant' && m.agentId === refId) {
        resolved.push({ agentId: refId, agentName: agent.name, content: m.content })
        found = true
        break
      }
    }
    if (!found) {
      notFound.push(agent.name)
    }
  }

  return { resolved, notFound }
}

/**
 * Build recap content: all assistant responses from agents OTHER than the target
 * that the target hasn't seen (filtered out by per-agent context isolation).
 *
 * @param {string} targetAgentId - the agent receiving the recap
 * @param {Array} messages - recent messages (HISTORY_CAP scope)
 * @param {Array} agents - full roster
 * @returns {Array<{agentName, content}>}
 */
function buildRecapContent(targetAgentId, messages, agents) {
  const recap = []

  for (const m of messages) {
    if (m.role !== 'assistant') continue
    if (m.agentId === targetAgentId) continue
    // This is a response the target agent wouldn't see due to per-agent isolation
    const agent = agents.find(a => a.id === m.agentId)
    const name = agent?.name || m.agentName || 'Agent'
    recap.push({ agentName: name, content: m.content })
  }

  return recap
}

/**
 * Enforce the 2000-token discussion injection budget.
 * Fill order: pins (highest) → refs → recap (lowest).
 *
 * @param {{ pins: Array, refs: Array, recap: Array }} content
 * @returns {{ pinnedBlocks: Array, refBlocks: Array, recapBlocks: Array, overBudget: boolean, needsSummarization: boolean }}
 */
function enforceTokenBudget({ pins, refs, recap }) {
  let used = 0
  const pinnedBlocks = []
  const refBlocks = []
  const recapBlocks = []
  let overBudget = false
  let needsSummarization = false

  // 1. Pins — always included (user explicitly selected)
  for (const pin of pins) {
    const tokens = estimateTokens(pin.content)
    used += tokens
    pinnedBlocks.push(pin)
  }

  if (used > TOKEN_BUDGET) {
    overBudget = true
  }

  // 2. Cross-references — always included (user explicitly referenced)
  for (const ref of refs) {
    const tokens = estimateTokens(ref.content)
    used += tokens
    refBlocks.push(ref)
  }

  if (used > TOKEN_BUDGET) {
    overBudget = true
  }

  // 3. Recap — fills remaining budget
  const remaining = Math.max(0, TOKEN_BUDGET - used)
  if (recap.length > 0) {
    let recapUsed = 0
    const totalRecapTokens = recap.reduce((sum, r) => sum + estimateTokens(r.content), 0)

    if (totalRecapTokens <= remaining) {
      // All recap fits
      recapBlocks.push(...recap)
    } else {
      // Need summarization
      needsSummarization = true
      // Include most recent entries that fit (for fallback truncation)
      for (let i = recap.length - 1; i >= 0; i--) {
        const tokens = estimateTokens(recap[i].content)
        if (recapUsed + tokens <= remaining) {
          recapBlocks.unshift(recap[i])
          recapUsed += tokens
        } else {
          break
        }
      }
    }
  }

  return { pinnedBlocks, refBlocks, recapBlocks, overBudget, needsSummarization }
}

/**
 * Format all discussion injection content into a single string for the system prompt.
 *
 * @param {{ pinnedBlocks: Array, refBlocks: Array, recapBlocks: Array, recapSummary: string|null }} content
 * @returns {string} formatted injection text, or '' if nothing to inject
 */
function formatDiscussionInjection({ pinnedBlocks, refBlocks, recapBlocks, recapSummary }) {
  const parts = []

  for (const pin of pinnedBlocks) {
    const offlineLabel = pin.isOffline ? ' (offline)' : ''
    parts.push(`<pinned-response agent="${pin.agentName}${offlineLabel}">\n${pin.content}\n</pinned-response>`)
  }

  for (const ref of refBlocks) {
    parts.push(`<referenced-response agent="${ref.agentName}">\n${ref.content}\n</referenced-response>`)
  }

  if (recapSummary) {
    parts.push(`<recap summarized="true">\n${recapSummary}\n</recap>`)
  } else if (recapBlocks.length > 0) {
    const recapBody = recapBlocks.map(r => `[${r.agentName}]: ${r.content}`).join('\n')
    parts.push(`<recap>\n${recapBody}\n</recap>`)
  }

  return parts.join('\n\n')
}

/**
 * Deduplicate pins vs cross-refs. If the same agent's same message appears in both,
 * the pin takes precedence and the cross-ref is suppressed.
 *
 * @param {Array} pins - [{agentId, agentName, content, messageIndex}]
 * @param {Array} refs - [{agentId, agentName, content}] from resolveCrossReferences
 * @returns {{ pins: Array, refs: Array }} deduplicated
 */
function deduplicatePinsAndRefs(pins, refs) {
  const dedupedRefs = refs.filter(ref => {
    // Check if any pin covers the same agent with the same content
    const dupPin = pins.find(p => p.agentId === ref.agentId && p.content === ref.content)
    return !dupPin
  })
  return { pins, refs: dedupedRefs }
}

module.exports = {
  estimateTokens,
  resolveCrossReferences,
  buildRecapContent,
  enforceTokenBudget,
  formatDiscussionInjection,
  deduplicatePinsAndRefs,
  TOKEN_BUDGET,
  BUDGET_HYSTERESIS_LOW,
}
```

- [ ] **Step 6: Run all tests to verify they pass**

Run: `npx vitest run`
Expected: All tests in `mentionParser.test.js`, `tokenBudget.test.js`, and `crossReference.test.js` pass.

- [ ] **Step 7: Commit**

```bash
git add electron/discussion.js tests/tokenBudget.test.js tests/crossReference.test.js
git commit -m "feat: add discussion injection module with cross-ref resolution and token budget"
```

---

## Task 4: Extend buildFullSystemPrompt to Accept Discussion Content

**Files:**
- Modify: `electron/claude.js`

Add a `discussionContent` parameter to `buildFullSystemPrompt`. When provided, it's inserted between the agent instruction and conversation history blocks.

- [ ] **Step 1: Modify buildFullSystemPrompt in electron/claude.js**

Change the function signature and body. Find:

```javascript
function buildFullSystemPrompt(summary, history, agentName, agentInstruction, agentId) {
  let prompt = INJECTION_GUARD
  if (agentInstruction) {
    prompt += `<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>\n\n`
  }
  const contextPrompt = buildSystemPrompt(summary, history, agentName, agentId)
  if (contextPrompt) prompt += contextPrompt
  return prompt
}
```

Replace with:

```javascript
function buildFullSystemPrompt(summary, history, agentName, agentInstruction, agentId, discussionContent) {
  let prompt = INJECTION_GUARD
  if (agentInstruction) {
    prompt += `<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>\n\n`
  }
  if (discussionContent) {
    prompt += discussionContent + '\n\n'
  }
  const contextPrompt = buildSystemPrompt(summary, history, agentName, agentId)
  if (contextPrompt) prompt += contextPrompt
  return prompt
}
```

- [ ] **Step 2: Verify existing functionality unchanged**

Run: `npm run dev:electron` (quick smoke test — send a message, verify response streams normally).
Expected: No change in behavior — `discussionContent` is `undefined` for all existing callers.

- [ ] **Step 3: Commit**

```bash
git add electron/claude.js
git commit -m "feat: extend buildFullSystemPrompt to accept discussion injection content"
```

---

## Task 5: Add Discussion Summary Generation

**Files:**
- Modify: `electron/claude.js`

Add a `generateDiscussionSummary` function that uses haiku to summarize cross-agent discussion content. This is used when recap content exceeds the token budget.

- [ ] **Step 1: Add generateDiscussionSummary to electron/claude.js**

Add this function before the `module.exports` line:

```javascript
/**
 * Generate a structured discussion summary using haiku.
 * Returns a promise that resolves with the summary string, or null on failure/timeout.
 *
 * @param {string} discussionText - raw cross-agent discussion text
 * @returns {Promise<string|null>}
 */
function generateDiscussionSummary(discussionText) {
  return new Promise((resolve) => {
    const cli = resolveCLI()
    if (!cli) return resolve(null)

    const prompt =
      'Summarize this multi-agent discussion in 3-5 sentences. ' +
      'Focus on: key arguments, points of agreement, unresolved disagreements. ' +
      'Use format: "Round N: Agent proposed X. Agent raised Y." Be concise.\n\n' +
      discussionText

    const args = ['-p', '--output-format', 'json', '--model', 'haiku', '--tools', '', '--disable-slash-commands', '--setting-sources', 'project,local']
    const proc = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: HOME })

    const timeout = setTimeout(() => {
      proc.kill()
      resolve(null)
    }, 10000)

    proc.stdin.write(prompt)
    proc.stdin.end()

    let output = ''
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (d) => { output += d })

    proc.on('close', () => {
      clearTimeout(timeout)
      try {
        const parsed = JSON.parse(output)
        resolve(parsed.result || null)
      } catch {
        resolve(null)
      }
    })

    proc.on('error', () => {
      clearTimeout(timeout)
      resolve(null)
    })
  })
}
```

- [ ] **Step 2: Update module.exports**

Change:

```javascript
module.exports = { resolveCLI, buildSystemPrompt, buildFullSystemPrompt, sendMessage, generateSummary }
```

To:

```javascript
module.exports = { resolveCLI, buildSystemPrompt, buildFullSystemPrompt, sendMessage, generateSummary, generateDiscussionSummary }
```

- [ ] **Step 3: Commit**

```bash
git add electron/claude.js
git commit -m "feat: add discussion summary generation via haiku for recap budget overflow"
```

---

## Task 6: Wire Up IPC — Cross-References, Pins, Recap

**Files:**
- Modify: `electron/ipc.js`
- Modify: `electron/preload.js`

This is the core wiring task. The `conversations:send-message` handler gains:
- A `pinnedMessages` parameter
- Cross-reference resolution from `referencedAgentIds`
- Recap assembly when `hasRecap` is true
- Auto-recap for agents joining mid-discussion
- Token budget enforcement via the discussion module

### Sub-task 6a: Extend preload.js

- [ ] **Step 1: Update sendMessage in preload.js**

Find:

```javascript
  sendMessage: (id, message, summary, history, agents) =>
    ipcRenderer.invoke('conversations:send-message', id, message, summary, history, agents),
```

Replace with:

```javascript
  sendMessage: (id, message, summary, history, agents, pinnedMessages) =>
    ipcRenderer.invoke('conversations:send-message', id, message, summary, history, agents, pinnedMessages),
```

### Sub-task 6b: Extend ipc.js send-message handler

- [ ] **Step 2: Update ipc.js imports**

Find:

```javascript
const { resolveCLI, buildFullSystemPrompt, sendMessage, generateSummary } = require('./claude')
```

Replace with:

```javascript
const { resolveCLI, buildFullSystemPrompt, sendMessage, generateSummary, generateDiscussionSummary } = require('./claude')
const {
  resolveCrossReferences,
  buildRecapContent,
  enforceTokenBudget,
  formatDiscussionInjection,
  deduplicatePinsAndRefs,
  estimateTokens,
} = require('./discussion')
```

- [ ] **Step 3: Update the send-message handler signature and add discussion logic**

Find (the handler signature line):

```javascript
ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary, history, agents) => {
```

Replace with:

```javascript
ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary, history, agents, pinnedMessages) => {
```

Then, after the `targetAgents` validation block (after `if (targetAgents.length === 0)`) and before the `// Build per-agent system prompts` comment, insert the following block:

```javascript
  // ── Discussion injection ──────────────────────────────
  // Parse the user message for reference mentions, /recap, and routing
  // (parseMentions is ESM, so we use dynamic import)
  const { parseMentions } = await import('../src/mentionParser.js')
  const allAgentRoster = await storage.loadAgents().then(d => d.agents || [])
  const parsed = parseMentions(userMessage, allAgentRoster)

  // Resolve cross-references (search full history, not capped)
  const fullMessages = history || []
  const crossRefResult = resolveCrossReferences(
    parsed.referencedAgentIds,
    fullMessages,
    allAgentRoster
  )

  // Build per-agent discussion content
  const perAgentDiscussion = {}
  for (const agent of targetAgents) {
    let pins = (pinnedMessages || []).map(p => ({
      agentId: p.agentId,
      agentName: p.agentName,
      content: p.content,
      isOffline: !!allAgentRoster.find(a => a.id === p.agentId)?.deletedAt,
    }))

    let refs = crossRefResult.resolved

    // Deduplicate pins vs refs
    const deduped = deduplicatePinsAndRefs(pins, refs)
    pins = deduped.pins
    refs = deduped.refs

    // Build recap content if /recap or agent is new to the conversation
    let recap = []
    const agentHasHistory = fullMessages.some(m => m.role === 'assistant' && m.agentId === agent.id)
    const crossAgentDiscussionExists = fullMessages.some(m =>
      m.role === 'assistant' && m.agentId !== agent.id
    )

    if (parsed.hasRecap || (!agentHasHistory && crossAgentDiscussionExists)) {
      const HISTORY_CAP = 20
      const recentMessages = fullMessages.length > HISTORY_CAP
        ? fullMessages.slice(-HISTORY_CAP)
        : fullMessages
      recap = buildRecapContent(agent.id, recentMessages, allAgentRoster)
    }

    // Enforce token budget
    const budget = enforceTokenBudget({ pins, refs, recap })

    // If recap needs summarization, attempt async haiku summary
    let recapSummary = null
    if (budget.needsSummarization) {
      const recapText = recap.map(r => `[${r.agentName}]: ${r.content}`).join('\n')
      recapSummary = await generateDiscussionSummary(recapText)
      // If summary generation failed, budget.recapBlocks has truncated fallback
    }

    // Build not-found notes for stdin
    let stdinAppend = ''
    for (const name of crossRefResult.notFound) {
      stdinAppend += ` (Note: ${name} has not responded in this conversation.)`
    }

    // Self-reference note
    for (const targetId of targetAgents.map(a => a.id)) {
      if (parsed.referencedAgentIds.includes(targetId)) {
        // Self-ref was already removed from referencedAgentIds by parseMentions,
        // but we still need to append the note if the original text referenced self
      }
    }

    // Check if this specific agent was self-referenced (target == reference in original text)
    const selfRefRegex = new RegExp(`(?<!\\w)@${agent.name}'s`, 'i')
    if (selfRefRegex.test(userMessage) && parsed.targetAgentIds.includes(agent.id)) {
      stdinAppend += ' (Referring to your most recent response above)'
    }

    const discussionContent = formatDiscussionInjection({
      pinnedBlocks: budget.pinnedBlocks,
      refBlocks: budget.refBlocks,
      recapBlocks: budget.recapBlocks,
      recapSummary,
    })

    perAgentDiscussion[agent.id] = { discussionContent, stdinAppend }
  }
```

Then update the system prompt building loop. Find:

```javascript
  // Build per-agent system prompts
  const sentSystemPrompts = {}
  for (const agent of targetAgents) {
    sentSystemPrompts[agent.id] = buildFullSystemPrompt(
      summary, history || [], agent.name, agent.instruction, agent.id
    )
  }
```

Replace with:

```javascript
  // Build per-agent system prompts (now with discussion injection)
  const sentSystemPrompts = {}
  for (const agent of targetAgents) {
    const disc = perAgentDiscussion[agent.id]
    sentSystemPrompts[agent.id] = buildFullSystemPrompt(
      summary, history || [], agent.name, agent.instruction, agent.id,
      disc?.discussionContent || undefined
    )
  }
```

Then update the stdin message building. Find:

```javascript
  // Strip @mentions from user message for stdin (routing is already handled)
  const stdinMessage = userMessage.replace(/(?<!\w)@\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()
```

Replace with:

```javascript
  // Use parsed stdinText (routing stripped, refs → bare names, /commands stripped)
  const baseStdinMessage = parsed.stdinText
```

Then update the subprocess spawning to use per-agent stdin. Find:

```javascript
    return sendMessage(
      stdinMessage,
```

Replace with:

```javascript
    const disc = perAgentDiscussion[agentId]
    const agentStdin = baseStdinMessage + (disc?.stdinAppend || '')

    return sendMessage(
      agentStdin,
```

- [ ] **Step 4: Verify with debug logging**

Run: `npm run dev:electron-debug`

Test 1: Send `@Architect hello` then `@Critic evaluate @Architect's answer`
Expected in debug log: Critic's system prompt contains `<referenced-response agent="Architect">` block.

Test 2: Send `@Architect /recap what do others think`
Expected: stdin shows `what do others think` (no `/recap`), system prompt shows `<recap>` block or note about no discussion.

- [ ] **Step 5: Commit**

```bash
git add electron/ipc.js electron/preload.js
git commit -m "feat: wire cross-reference, pin, and recap injection into IPC send-message"
```

---

## Task 7: Click-to-Pin — React State & UI

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/components/ChatArea.jsx`
- Modify: `src/components/ChatArea.module.css`
- Modify: `src/components/InputBar.jsx`
- Modify: `src/components/InputBar.module.css`

### Sub-task 7a: Pin state in App.jsx

- [ ] **Step 1: Add pinnedMessages state to App.jsx**

After the existing state declarations (after `const [intermediateTexts, setIntermediateTexts] = useState({})`), add:

```javascript
  const [pinnedMessages, setPinnedMessages] = useState([])
```

- [ ] **Step 2: Add pin toggle handler**

After `resetStreamState()` function, add:

```javascript
  function handleTogglePin(msg, msgIndex) {
    setPinnedMessages(prev => {
      const exists = prev.findIndex(p => p.messageIndex === msgIndex)
      if (exists !== -1) {
        return prev.filter((_, i) => i !== exists)
      }
      return [...prev, {
        agentId: msg.agentId,
        agentName: msg.agentName,
        content: msg.content,
        messageIndex: msgIndex,
      }]
    })
  }

  function handleClearPins() {
    setPinnedMessages([])
  }
```

- [ ] **Step 3: Clear pins on send and pass to sendMessage**

In the `handleSend` callback, after the `await window.api.sendMessage(...)` call, add pin clearing. Find:

```javascript
    await window.api.sendMessage(
      convId,
      message,
      convSummary,
      convMessages,
      targetAgents.map(a => ({ id: a.id, name: a.name, instruction: a.instruction, model: a.model, avatar: a.avatar }))
    )
```

Replace with:

```javascript
    await window.api.sendMessage(
      convId,
      message,
      convSummary,
      convMessages,
      targetAgents.map(a => ({ id: a.id, name: a.name, instruction: a.instruction, model: a.model, avatar: a.avatar })),
      pinnedMessages
    )

    // Clear pins after sending
    setPinnedMessages([])
```

- [ ] **Step 4: Pass pin props to ChatArea and InputBar**

In the JSX, update the `<ChatArea>` component. Find:

```jsx
          <ChatArea
            conversation={selected}
            streamingTexts={streamingTexts}
            streaming={streaming}
            searchStatuses={searchStatuses}
            pendingAgentIds={pendingAgentIds}
            finishedAgentIds={finishedAgentIds}
            streamErrors={streamErrors}
            intermediateTexts={intermediateTexts}
            agents={agents}
          />
```

Replace with:

```jsx
          <ChatArea
            conversation={selected}
            streamingTexts={streamingTexts}
            streaming={streaming}
            searchStatuses={searchStatuses}
            pendingAgentIds={pendingAgentIds}
            finishedAgentIds={finishedAgentIds}
            streamErrors={streamErrors}
            intermediateTexts={intermediateTexts}
            agents={agents}
            pinnedMessages={pinnedMessages}
            onTogglePin={handleTogglePin}
          />
```

Update the `<InputBar>` component. Find:

```jsx
          <InputBar
            disabled={!selected || streaming}
            onSend={handleSend}
            agents={liveAgents}
            conversation={selected}
          />
```

Replace with:

```jsx
          <InputBar
            disabled={!selected || streaming}
            onSend={handleSend}
            agents={liveAgents}
            conversation={selected}
            pinnedCount={pinnedMessages.length}
            onClearPins={handleClearPins}
          />
```

### Sub-task 7b: Pin button on assistant bubbles in ChatArea

- [ ] **Step 5: Update ChatArea.jsx to show pin button and pinned indicator**

Add `pinnedMessages` and `onTogglePin` to the component destructuring. Find:

```javascript
export default function ChatArea({ conversation, streamingTexts, streaming, searchStatuses, pendingAgentIds, finishedAgentIds, streamErrors, intermediateTexts, agents }) {
```

Replace with:

```javascript
export default function ChatArea({ conversation, streamingTexts, streaming, searchStatuses, pendingAgentIds, finishedAgentIds, streamErrors, intermediateTexts, agents, pinnedMessages, onTogglePin }) {
```

In the message rendering loop, add a pin check. After `const msgId = msg.timestamp || i`, add:

```javascript
        const isPinned = msg.role === 'assistant' && (pinnedMessages || []).some(p => p.messageIndex === i)
        const canPin = msg.role === 'assistant' && !(pendingAgentIds || []).includes(msg.agentId)
```

Add the pin button next to the copy button inside the assistant bubble. Find:

```jsx
                    <button
                      className={styles.copyBtn}
                      onClick={(e) => handleCopy(e, msg, msgId)}
                      title="Copy response"
                    >
```

Before this button, add the pin button:

```jsx
                    {canPin && (
                      <button
                        className={[styles.pinBtn, isPinned && styles.pinActive].filter(Boolean).join(' ')}
                        onClick={(e) => { e.stopPropagation(); onTogglePin(msg, i) }}
                        title={isPinned ? 'Unpin' : 'Pin for context'}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill={isPinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 17v5" />
                          <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v5.76z" />
                        </svg>
                      </button>
                    )}
```

Add pinned indicator to the agent header. Find:

```jsx
                {agentInfo.isOffline && <span className={styles.offlineBadge}>offline</span>}
```

After that line, add:

```jsx
                {isPinned && <span className={styles.pinnedBadge}>PINNED</span>}
```

Add a pinned class to the bubble div. Find:

```jsx
              className={[
                styles.bubble,
                styles[msg.role],
                isInspectable && styles.inspectable,
              ].filter(Boolean).join(' ')}
```

Replace with:

```jsx
              className={[
                styles.bubble,
                styles[msg.role],
                isInspectable && styles.inspectable,
                isPinned && styles.pinned,
              ].filter(Boolean).join(' ')}
```

### Sub-task 7c: Pin styles in ChatArea.module.css

- [ ] **Step 6: Add pin CSS to ChatArea.module.css**

Append to the end of the file:

```css
/* ── Pin button ───────────────────────────────────────────────── */

.pinBtn {
  position: absolute;
  top: 8px;
  right: 36px;
  opacity: 0;
  background: var(--surface-hover);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 4px;
  cursor: pointer;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 150ms ease, color 150ms ease;
  z-index: 1;
}

.bubble:hover .pinBtn {
  opacity: 1;
}

.pinBtn:hover {
  color: var(--text-secondary);
}

.pinBtn.pinActive {
  opacity: 1;
  color: var(--accent);
}

/* ── Pinned bubble indicator ──────────────────────────────────── */

.pinned {
  border: 1px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 5%, var(--surface));
}

.pinnedBadge {
  font-size: 10px;
  font-weight: 600;
  color: var(--accent);
  letter-spacing: 0.05em;
}
```

### Sub-task 7d: Pin count badge in InputBar

- [ ] **Step 7: Add pin count badge to InputBar.jsx**

Add `pinnedCount` and `onClearPins` to the props destructuring. Find:

```javascript
export default function InputBar({ disabled, onSend, agents, conversation }) {
```

Replace with:

```javascript
export default function InputBar({ disabled, onSend, agents, conversation, pinnedCount, onClearPins }) {
```

Add the badge JSX. Before the `<div className={styles.row}>` line, add:

```jsx
      {pinnedCount > 0 && (
        <div className={styles.pinBadge}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 17v5" />
            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V5a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v5.76z" />
          </svg>
          <span>{pinnedCount} pinned</span>
          <button className={styles.pinClearBtn} onClick={onClearPins} title="Clear all pins">&times;</button>
        </div>
      )}
```

- [ ] **Step 8: Add pin badge CSS to InputBar.module.css**

Append to the end of the file:

```css
/* ── Pin count badge ─────────────────────────────────────────── */

.pinBadge {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--accent) 20%, var(--border));
  border-radius: 16px;
  width: fit-content;
}

.pinClearBtn {
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 16px;
  cursor: pointer;
  padding: 0 2px;
  line-height: 1;
}

.pinClearBtn:hover {
  color: var(--text-primary);
}
```

- [ ] **Step 9: Manual test — pin flow**

Run: `npm run dev:electron-debug`

1. Send a message to get an assistant response.
2. Hover the assistant bubble — verify pin icon appears next to copy icon.
3. Click pin — verify "PINNED" badge in header, accent border on bubble, pin count badge above input.
4. Click clear (×) — verify pin removed.
5. Pin a bubble, send a new message — verify pin count badge disappears after send.
6. Verify streaming bubbles do NOT show pin icon.

- [ ] **Step 10: Commit**

```bash
git add src/App.jsx src/components/ChatArea.jsx src/components/ChatArea.module.css src/components/InputBar.jsx src/components/InputBar.module.css
git commit -m "feat: add click-to-pin UI for assistant bubbles with count badge"
```

---

## Task 8: /command Autocomplete in InputBar

**Files:**
- Modify: `src/components/InputBar.jsx`
- Modify: `src/components/InputBar.module.css`

Add a `/` command autocomplete popover using the same UX pattern as the existing `@mention` autocomplete.

- [ ] **Step 1: Add command definitions and state to InputBar.jsx**

After the existing `const liveAgents = agents || []` line, add:

```javascript
  const COMMANDS = [
    { name: 'recap', description: 'Inject discussion context from other agents' },
  ]

  // Command autocomplete state
  const [cmdOpen, setCmdOpen] = useState(false)
  const [cmdIndex, setCmdIndex] = useState(0)
  const [cmdQuery, setCmdQuery] = useState('')

  const filteredCommands = useMemo(() => {
    if (!cmdOpen) return []
    const q = cmdQuery.toLowerCase()
    return COMMANDS.filter(c => c.name.toLowerCase().includes(q))
  }, [cmdOpen, cmdQuery])

  useEffect(() => {
    if (filteredCommands.length === 0 && cmdOpen) setCmdOpen(false)
  }, [filteredCommands, cmdOpen])
```

- [ ] **Step 2: Add command context detection to handleChange**

In the `handleChange` function, after the `@mention` detection block, add `/command` detection. Find:

```javascript
    if (mentioning) {
      setAcQuery(query)
      setAcOpen(true)
      setAcIndex(0)
    } else {
      setAcOpen(false)
    }
```

Replace with:

```javascript
    if (mentioning) {
      setAcQuery(query)
      setAcOpen(true)
      setAcIndex(0)
      setCmdOpen(false)
    } else {
      setAcOpen(false)
      // Check for /command context
      const cmdCtx = detectCommandContext(newValue, cursorPos)
      if (cmdCtx.commanding) {
        setCmdQuery(cmdCtx.query)
        setCmdOpen(true)
        setCmdIndex(0)
      } else {
        setCmdOpen(false)
      }
    }
```

Add the `detectCommandContext` function after `detectMentionContext`:

```javascript
  function detectCommandContext(text, cursorPos) {
    const before = text.slice(0, cursorPos)
    const match = before.match(/(?:^|\s)\/([\w]*)$/)
    if (match) {
      return { commanding: true, query: match[1], startIndex: match.index + (before[match.index] === '/' ? 0 : 1) }
    }
    return { commanding: false, query: '', startIndex: -1 }
  }
```

- [ ] **Step 3: Add command insertion function**

After `insertMention`, add:

```javascript
  function insertCommand(commandName) {
    const textarea = textareaRef.current
    if (!textarea) return

    const cursorPos = textarea.selectionStart
    const before = value.slice(0, cursorPos)
    const after = value.slice(cursorPos)

    const match = before.match(/(?:^|\s)\/([\w]*)$/)
    if (!match) return

    const start = match.index + (before[match.index] === '/' ? 0 : 1)
    const newValue = value.slice(0, start) + `/${commandName} ` + after
    setValue(newValue)
    setCmdOpen(false)

    setTimeout(() => {
      textarea.focus()
      const newCursor = start + commandName.length + 2
      textarea.setSelectionRange(newCursor, newCursor)
    }, 0)
  }
```

- [ ] **Step 4: Handle command autocomplete keyboard navigation**

In `handleKeyDown`, add command autocomplete handling. Find (the existing agent autocomplete block):

```javascript
    if (acOpen && filteredAgents.length > 0) {
```

Before this block, add:

```javascript
    if (cmdOpen && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setCmdIndex(prev => (prev + 1) % filteredCommands.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setCmdIndex(prev => (prev - 1 + filteredCommands.length) % filteredCommands.length)
        return
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault()
        insertCommand(filteredCommands[cmdIndex].name)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setCmdOpen(false)
        return
      }
    }
```

- [ ] **Step 5: Update the submit function to pass parsed data**

Find the `submit` function:

```javascript
  function submit() {
    const trimmed = value.trim()
    if (!trimmed || disabled) return

    const { targetAgentIds } = parseMentions(trimmed, liveAgents)

    if (isNewConversation && targetAgentIds.length === 0) return

    setValue('')
    setAcOpen(false)
    onSend(trimmed, targetAgentIds)
  }
```

Replace with:

```javascript
  function submit() {
    const trimmed = value.trim()
    if (!trimmed || disabled) return

    const { targetAgentIds } = parseMentions(trimmed, liveAgents)

    if (isNewConversation && targetAgentIds.length === 0) return

    setValue('')
    setAcOpen(false)
    setCmdOpen(false)
    onSend(trimmed, targetAgentIds)
  }
```

- [ ] **Step 6: Add command autocomplete popover JSX**

In the JSX, after the existing `@mention` autocomplete popover and before the `<textarea>`, add:

```jsx
        {/* /command autocomplete dropdown */}
        {cmdOpen && filteredCommands.length > 0 && (
          <div className={styles.autocomplete}>
            {filteredCommands.map((cmd, i) => (
              <div
                key={cmd.name}
                className={[styles.acItem, i === cmdIndex && styles.acActive].filter(Boolean).join(' ')}
                onMouseDown={(e) => { e.preventDefault(); insertCommand(cmd.name) }}
                onMouseEnter={() => setCmdIndex(i)}
              >
                <span className={styles.cmdSlash}>/</span>
                <span className={styles.acName}>{cmd.name}</span>
                <span className={styles.cmdDesc}>{cmd.description}</span>
              </div>
            ))}
          </div>
        )}
```

- [ ] **Step 7: Add command autocomplete CSS to InputBar.module.css**

Append:

```css
/* ── /command autocomplete ───────────────────────────────────── */

.cmdSlash {
  font-size: 14px;
  font-weight: 600;
  color: var(--accent);
  flex-shrink: 0;
}

.cmdDesc {
  font-size: 11px;
  color: var(--text-muted);
  margin-left: auto;
}
```

- [ ] **Step 8: Manual test — command autocomplete**

Run: `npm run dev:electron`

1. Type `/` in the input — verify popover appears showing `/recap — Inject discussion context`.
2. Press Enter or Tab — verify `/recap ` is inserted.
3. Type `/re` — verify it filters to `/recap`.
4. Press Escape — verify popover dismisses.

- [ ] **Step 9: Commit**

```bash
git add src/components/InputBar.jsx src/components/InputBar.module.css
git commit -m "feat: add /command autocomplete popover in InputBar"
```

---

## Task 9: Update Optimistic UI (buildContextString)

**Files:**
- Modify: `src/utils.js`

The renderer builds an optimistic `sentSystemPrompts` for the inspector using `buildContextString`. This needs to accept the new `discussionContent` parameter so the inspector preview is accurate.

- [ ] **Step 1: Update buildContextString signature and body**

Find:

```javascript
export function buildContextString(summary, history, agentName, agentInstruction, agentId) {
  const parts = []
  if (agentInstruction) {
    parts.push(`<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>`)
  }
```

Replace with:

```javascript
export function buildContextString(summary, history, agentName, agentInstruction, agentId, discussionContent) {
  const parts = []
  if (agentInstruction) {
    parts.push(`<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>`)
  }
  if (discussionContent) {
    parts.push(discussionContent)
  }
```

- [ ] **Step 2: Commit**

```bash
git add src/utils.js
git commit -m "feat: extend buildContextString to include discussion injection content"
```

---

## Task 10: Integration Test — End-to-End Discussion Flow

**Files:**
- No new files — manual testing with debug logging

This task verifies the full discussion flow works end-to-end.

- [ ] **Step 1: Test cross-reference flow**

Run: `npm run dev:electron-debug`

1. Create a new conversation.
2. Send `@Architect what are the pros and cons of microservices?`
3. Wait for Architect's response.
4. Send `@Critic evaluate @Architect's answer`
5. Check terminal debug output: Critic's SYSTEM PROMPT should contain `<referenced-response agent="Architect">` with Architect's full response text.
6. Check terminal debug output: Critic's stdin should be `evaluate Architect's answer` (no `@` symbols).

- [ ] **Step 2: Test pin flow**

1. Pin Architect's response bubble (click pin icon).
2. Verify pin count badge ("1 pinned") above input bar.
3. Send `@Critic what do you think?`
4. Check terminal: Critic's SYSTEM PROMPT should contain `<pinned-response agent="Architect">`.
5. After send completes, verify pin badge is gone.

- [ ] **Step 3: Test /recap flow**

1. After both Architect and Critic have responded, send `@Pragmatist /recap summarize the discussion so far`
2. Check terminal: Pragmatist's SYSTEM PROMPT should contain `<recap>` with Architect's and Critic's responses.
3. Check terminal: stdin should be `summarize the discussion so far` (no `/recap`).

- [ ] **Step 4: Test auto-recap for new agent**

1. In the same conversation, send `@Pragmatist what's your take?` (first time Pragmatist responds).
2. Check terminal: Pragmatist should get auto-injected recap content since it's new to the conversation and cross-agent discussion exists.

- [ ] **Step 5: Test edge cases**

1. Self-reference: send `@Architect evaluate @Architect's answer` — stdin should include `(Referring to your most recent response above)`.
2. Nonexistent reference: send `@Critic evaluate @Nobody's answer` — stdin should include `(Note: Nobody has not responded...)`.
3. Pin a streaming bubble — should NOT be possible (pin icon hidden during streaming).

- [ ] **Step 6: Run all unit tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 7: Commit (if any fixes were needed)**

```bash
git add -A
git commit -m "fix: integration test fixes for discussion flow"
```

---

## Summary of Task Dependencies

```
Task 1 (vitest) ──► Task 2 (parser) ──► Task 6 (IPC wiring)
                    Task 3 (discussion module) ──► Task 6
                    Task 4 (buildFullSystemPrompt) ──► Task 6
                    Task 5 (discussion summary) ──► Task 6
                                                    Task 6 ──► Task 10 (integration)
                    Task 7 (pin UI) ──────────────► Task 10
                    Task 8 (command autocomplete) ─► Task 10
                    Task 9 (optimistic UI) ────────► Task 10
```

Tasks 2, 3, 4, 5 can run in parallel after Task 1.
Tasks 7, 8, 9 can run in parallel and are independent of Tasks 2-6.
Task 6 depends on Tasks 2-5.
Task 10 depends on all other tasks.
