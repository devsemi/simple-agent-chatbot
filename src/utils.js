/**
 * Build optimistic system prompt content for the inspector.
 * Mirrors the structure from electron/claude.js but runs in the renderer.
 * Note: this is display-only — the authoritative prompt is built in ipc.js.
 */
export function buildContextString(summary, history, agentName, agentInstruction, agentId, numActiveAgents, agents) {
  const parts = []

  // [2] Agent instruction
  if (agentInstruction) {
    parts.push(`<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>`)
  }

  // [3] Discussion rules (multi-agent only)
  if (numActiveAgents > 1) {
    parts.push(
      '<discussion-rules>\n' +
      'You are one of several agents in a group discussion. The transcript below shows\n' +
      'all messages from the user and all agents. Messages from you are labeled\n' +
      `--- You (${agentName}) ---. Respond only to the user's latest message. Do not\n` +
      'repeat or summarize what other agents said unless the user asks you to. If the\n' +
      "user asks you to challenge or evaluate another agent's response, engage with\n" +
      'specific points.\n' +
      '</discussion-rules>'
    )
  }

  // [4] Summary
  if (summary) parts.push(`Summarized history: ${summary}`)

  // [5] Shared transcript
  if (history.length > 0) {
    const lines = []
    for (const m of history) {
      if (m.role === 'user') {
        const clean = m.content.replace(/(?<!\w)@\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()
        if (m.targetAgentIds && m.targetAgentIds.length > 0) {
          const names = m.targetAgentIds
            .map(id => {
              const a = (agents || []).find(ag => ag.id === id)
              return a ? a.name : '?'
            })
            .join(', ')
          lines.push(`--- User → ${names} ---`)
        } else {
          lines.push('--- User ---')
        }
        lines.push(clean)
        lines.push('')
      } else if (m.role === 'assistant') {
        if (m.agentName === agentName) {
          lines.push(`--- You (${m.agentName}) ---`)
        } else if (m.agentName) {
          lines.push(`--- ${m.agentName} ---`)
        } else {
          lines.push('--- Assistant ---')
        }
        lines.push(m.content)
        lines.push('')
      }
    }
    parts.push('Conversation so far:\n\n' + lines.join('\n'))
  }

  // Note: <task> block is omitted here — this is an optimistic preview for the inspector.
  // The authoritative prompt (with <task>) is built in ipc.js and replaces this after
  // stream:all-done reloads from disk.

  return parts.join('\n\n')
}
