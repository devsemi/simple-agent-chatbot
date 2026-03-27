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
