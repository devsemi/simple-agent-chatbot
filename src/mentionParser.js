// src/mentionParser.js

/**
 * Parse @mentions from message text against an agent roster.
 *
 * Returns:
 *   - targetAgentIds: IDs of live agents to route to
 *   - stdinText:      text for stdin (@mentions stripped)
 *   - strippedText:   alias for stdinText (backward compat)
 */
export function parseMentions(text, agents, activeAgentIds) {
  const seenTargets = new Set()
  let targetAgentIds = []

  // Detect @all (case-insensitive)
  const hasAll = /(?<!\w)@all(?!\w)/i.test(text)

  if (hasAll && activeAgentIds && activeAgentIds.length > 0) {
    targetAgentIds = [...activeAgentIds]
  } else {
    // Routing pattern: @Name (any @-token that isn't @all)
    const routeRegex = /(?<!\w)@(\w[\w-]*)(?!\w)/g
    let match
    while ((match = routeRegex.exec(text)) !== null) {
      const name = match[1]
      if (name.toLowerCase() === 'all') continue
      const agent = agents.find(
        a => a.name.toLowerCase() === name.toLowerCase() && !a.deletedAt
      )
      if (agent && !seenTargets.has(agent.id)) {
        seenTargets.add(agent.id)
        targetAgentIds.push(agent.id)
      }
    }
  }

  // Build stdinText: strip ALL @mentions uniformly
  let stdinText = text.replace(/(?<!\w)@\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()

  // Strip possessive 's left behind after @Name removal (e.g., "@Architect's" → "'s" → "")
  stdinText = stdinText.replace(/(?:^|\s)'s\b/g, '').replace(/\s+/g, ' ').trim()

  return {
    targetAgentIds,
    stdinText,
    strippedText: stdinText,
  }
}

/**
 * Check if message text contains at least one valid routing @mention.
 * Note: @all is always valid if present, even without activeAgentIds.
 */
export function hasValidMention(text, agents) {
  if (/(?<!\w)@all(?!\w)/i.test(text)) return true
  const { targetAgentIds } = parseMentions(text, agents, [])
  return targetAgentIds.length > 0
}
