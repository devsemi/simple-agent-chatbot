export function buildContextString(summary, history) {
  const parts = []
  if (summary) parts.push(`Summarized history: ${summary}`)
  if (history.length > 0) {
    const transcript = history
      .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n')
    parts.push(`Conversation so far:\n${transcript}`)
  }
  return parts.join('\n\n')
}
