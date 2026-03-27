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
