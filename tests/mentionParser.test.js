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
