export function buildContextString(summary, history) {
  const parts = []
  if (summary) parts.push(`Previous context: ${summary}`)
  if (history.length > 0) {
    const transcript = history
      .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n')
    parts.push(`Conversation so far:\n${transcript}`)
  }
  return parts.join('\n\n')
}

export function extractSummary(msg) {
  if (!msg.sentContext) return ''
  const match = msg.sentContext.match(/^Previous context: ([\s\S]*?)(?=\n\nConversation so far:|$)/)
  return match ? match[1].trim() : ''
}

export function groupIntoRuns(messages, upToIndex) {
  const history = messages.slice(0, upToIndex)
  const runs = []
  let i = 0
  while (i < history.length) {
    if (history[i].role === 'user') {
      const assistant = history[i + 1]?.role === 'assistant' ? history[i + 1] : null
      runs.push({ user: history[i], assistant })
      i += assistant ? 2 : 1
    } else {
      i++
    }
  }
  return runs
}
