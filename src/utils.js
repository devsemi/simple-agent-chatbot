export function buildContextString(summary, history, agentName, agentInstruction) {
  const parts = []
  if (agentInstruction) {
    parts.push(`<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>`)
  }
  if (summary) parts.push(`Summarized history: ${summary}`)
  if (history.length > 0) {
    const transcript = history
      .map(m => {
        if (m.role === 'user') return `User: ${m.content}`
        const label = m.agentName ? `[${m.agentName}]` : 'Assistant'
        return `${label}: ${m.content}`
      })
      .join('\n')
    parts.push(`Conversation so far:\n${transcript}`)
  }
  return parts.join('\n\n')
}
