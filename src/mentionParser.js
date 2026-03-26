// src/mentionParser.js

/**
 * Parse @mentions from message text against a roster of agents.
 *
 * @param {string} text - raw message text (e.g. "@QQ @YY tell me about AI")
 * @param {Array<{id: string, name: string, deletedAt: string|null}>} agents - full agent roster
 * @returns {{ targetAgentIds: string[], strippedText: string }}
 *   - targetAgentIds: IDs of matched, non-deleted agents (in mention order, deduplicated)
 *   - strippedText: text with @mentions removed and trimmed (for auto-naming)
 */
export function parseMentions(text, agents) {
  const mentionRegex = /(?<!\w)@(\w[\w-]*)/g
  const targetAgentIds = []
  const seen = new Set()
  let match

  while ((match = mentionRegex.exec(text)) !== null) {
    const name = match[1]
    const agent = agents.find(
      a => a.name.toLowerCase() === name.toLowerCase() && !a.deletedAt
    )
    if (agent && !seen.has(agent.id)) {
      seen.add(agent.id)
      targetAgentIds.push(agent.id)
    }
  }

  // Strip all @word tokens (whether matched or not) for auto-naming
  const strippedText = text.replace(/(?<!\w)@\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()

  return { targetAgentIds, strippedText }
}

/**
 * Check if message text contains at least one valid @mention.
 */
export function hasValidMention(text, agents) {
  const { targetAgentIds } = parseMentions(text, agents)
  return targetAgentIds.length > 0
}
