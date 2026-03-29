// tests/buildSharedTranscript.test.js
import { describe, it, expect } from 'vitest'
import { buildSharedTranscript } from '../electron/claude.js'

const agents = [
  { id: 'a1', name: 'Architect' },
  { id: 'a2', name: 'Critic' },
]

describe('buildSharedTranscript', () => {
  it('formats user messages with routing labels', () => {
    const messages = [
      { role: 'user', content: '@Architect @Critic what is AI', targetAgentIds: ['a1', 'a2'] },
    ]
    const result = buildSharedTranscript(messages, agents, 'Architect', 20)
    expect(result).toContain('--- User → Architect, Critic ---')
    expect(result).toContain('what is AI')
    // @mentions stripped from content
    expect(result).not.toContain('@Architect')
  })

  it('formats user messages without targets as --- User ---', () => {
    const messages = [
      { role: 'user', content: 'hello world' },
    ]
    const result = buildSharedTranscript(messages, agents, 'Architect', 20)
    expect(result).toContain('--- User ---')
    expect(result).toContain('hello world')
  })

  it('labels own responses as You (Name)', () => {
    const messages = [
      { role: 'assistant', content: 'My response', agentName: 'Architect' },
    ]
    const result = buildSharedTranscript(messages, agents, 'Architect', 20)
    expect(result).toContain('--- You (Architect) ---')
    expect(result).toContain('My response')
  })

  it('labels other agent responses by name only', () => {
    const messages = [
      { role: 'assistant', content: 'Critic response', agentName: 'Critic' },
    ]
    const result = buildSharedTranscript(messages, agents, 'Architect', 20)
    expect(result).toContain('--- Critic ---')
    expect(result).toContain('Critic response')
  })

  it('labels legacy assistant as --- Assistant ---', () => {
    const messages = [
      { role: 'assistant', content: 'old response' },
    ]
    const result = buildSharedTranscript(messages, agents, 'Architect', 20)
    expect(result).toContain('--- Assistant ---')
  })

  it('respects history cap', () => {
    const messages = Array.from({ length: 25 }, (_, i) => ({
      role: 'user', content: `msg ${i}`,
    }))
    const result = buildSharedTranscript(messages, agents, 'Architect', 10)
    expect(result).not.toContain('msg 0')
    expect(result).toContain('msg 15')
    expect(result).toContain('msg 24')
  })

  it('starts with Conversation so far header when messages exist', () => {
    const messages = [
      { role: 'user', content: 'hello' },
    ]
    const result = buildSharedTranscript(messages, agents, 'Architect', 20)
    expect(result.startsWith('Conversation so far:\n\n')).toBe(true)
  })

  it('returns empty string when no messages', () => {
    const result = buildSharedTranscript([], agents, 'Architect', 20)
    expect(result).toBe('')
  })

  it('resolves targetAgentIds to names via agents array', () => {
    const messages = [
      { role: 'user', content: 'hello', targetAgentIds: ['a1'] },
    ]
    const result = buildSharedTranscript(messages, agents, 'Critic', 20)
    expect(result).toContain('--- User → Architect ---')
  })

  it('uses ? for unresolvable agent IDs', () => {
    const messages = [
      { role: 'user', content: 'hello', targetAgentIds: ['unknown-id'] },
    ]
    const result = buildSharedTranscript(messages, agents, 'Architect', 20)
    expect(result).toContain('--- User → ? ---')
  })
})
