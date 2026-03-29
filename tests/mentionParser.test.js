// tests/mentionParser.test.js
import { describe, it, expect } from 'vitest'
import { parseMentions, hasValidMention } from '../src/mentionParser.js'

const agents = [
  { id: 'a1', name: 'Architect', deletedAt: null },
  { id: 'a2', name: 'Critic', deletedAt: null },
  { id: 'a3', name: 'Pragmatist', deletedAt: null },
  { id: 'a4', name: 'OldBot', deletedAt: '2026-01-01T00:00:00Z' },
]

const activeAgentIds = ['a1', 'a2', 'a3']

describe('parseMentions — routing mentions', () => {
  it('resolves live agents as routing targets', () => {
    const result = parseMentions('@Architect @Critic tell me about AI', agents, activeAgentIds)
    expect(result.targetAgentIds).toEqual(['a1', 'a2'])
  })

  it('does not route deleted agents', () => {
    const result = parseMentions('@OldBot hello', agents, activeAgentIds)
    expect(result.targetAgentIds).toEqual([])
  })

  it('deduplicates routing targets', () => {
    const result = parseMentions('@Architect @Architect hello', agents, activeAgentIds)
    expect(result.targetAgentIds).toEqual(['a1'])
  })

  it('strips all @mentions from stdinText', () => {
    const result = parseMentions("@Critic evaluate @Architect's answer", agents, activeAgentIds)
    expect(result.stdinText).toBe("evaluate answer")
  })

  it('strips routing mentions from stdinText', () => {
    const result = parseMentions("@Critic @Pragmatist evaluate this", agents, activeAgentIds)
    expect(result.stdinText).toBe("evaluate this")
  })
})

describe('parseMentions — @all', () => {
  it('expands @all to all non-deleted agents in roster', () => {
    const result = parseMentions('@all what do you think', agents, activeAgentIds)
    expect(result.targetAgentIds).toEqual(['a1', 'a2', 'a3'])
  })

  it('@all works with empty activeAgentIds (new conversation)', () => {
    const result = parseMentions('@all what do you think', agents, [])
    expect(result.targetAgentIds).toEqual(['a1', 'a2', 'a3'])
  })

  it('@all excludes soft-deleted agents', () => {
    const result = parseMentions('@all hello', agents, [])
    expect(result.targetAgentIds).not.toContain('a4')
  })

  it('@all takes precedence over individual mentions (no duplicates)', () => {
    const result = parseMentions('@all @Architect what do you think', agents, activeAgentIds)
    expect(result.targetAgentIds).toEqual(['a1', 'a2', 'a3'])
  })

  it('@all is case-insensitive', () => {
    const result = parseMentions('@ALL hello', agents, [])
    expect(result.targetAgentIds).toEqual(['a1', 'a2', 'a3'])
  })

  it('@all is stripped from stdinText', () => {
    const result = parseMentions('@all what do you think', agents, activeAgentIds)
    expect(result.stdinText).toBe('what do you think')
  })
})

describe('parseMentions — no referencedAgentIds or hasRecap', () => {
  it('does not return referencedAgentIds', () => {
    const result = parseMentions("@Critic evaluate @Architect's answer", agents, activeAgentIds)
    expect(result.referencedAgentIds).toBeUndefined()
  })

  it('does not return hasRecap', () => {
    const result = parseMentions('@Critic /recap summarize', agents, activeAgentIds)
    expect(result.hasRecap).toBeUndefined()
  })
})

describe('parseMentions — backward compatibility', () => {
  it('strippedText is an alias for stdinText', () => {
    const result = parseMentions('@Critic hello world', agents, activeAgentIds)
    expect(result.strippedText).toBe(result.stdinText)
  })
})

describe('hasValidMention', () => {
  it('returns true for valid routing mention', () => {
    expect(hasValidMention('@Architect hi', agents)).toBe(true)
  })

  it('returns false for no mentions', () => {
    expect(hasValidMention('just text', agents)).toBe(false)
  })

  it('returns true for @all', () => {
    expect(hasValidMention('@all hello', agents)).toBe(true)
  })
})
