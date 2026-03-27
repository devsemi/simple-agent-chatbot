export function buildContextString(summary, history, agentName, agentInstruction, agentId, discussionContent) {
  const parts = []
  if (agentInstruction) {
    parts.push(`<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>`)
  }
  if (discussionContent) {
    parts.push(discussionContent)
  }
  if (summary) parts.push(`Summarized history: ${summary}`)
  if (history.length > 0) {
    // Filter: keep only this agent's own responses + user messages targeted at this agent
    const filtered = history.filter(m => {
      if (m.role === 'user') {
        return !m.targetAgentIds || m.targetAgentIds.includes(agentId)
      }
      return !m.agentName || m.agentName === agentName
    })
    if (filtered.length > 0) {
      const transcript = filtered
        .map(m => {
          if (m.role === 'user') {
            const clean = m.content.replace(/(?<!\w)@\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()
            return `User: ${clean}`
          }
          const label = m.agentName ? `[${m.agentName}]` : 'Assistant'
          return `${label}: ${m.content}`
        })
        .join('\n')
      parts.push(`Conversation so far:\n${transcript}`)
    }
  }
  return parts.join('\n\n')
}
