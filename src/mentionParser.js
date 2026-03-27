// src/mentionParser.js

/**
 * Parse @mentions and /commands from message text against an agent roster.
 *
 * Returns:
 *   - targetAgentIds:     IDs of live agents to route to (non-possessive @Name)
 *   - referencedAgentIds: IDs of agents whose responses to inject (@Name's possessive)
 *   - hasRecap:           true if /recap command is present
 *   - stdinText:          text for stdin (routing stripped, refs → bare names, /commands stripped)
 *   - strippedText:       alias for stdinText (backward compat)
 */
export function parseMentions(text, agents) {
  const targetAgentIds = []
  const referencedAgentIds = []
  const seenTargets = new Set()
  const seenRefs = new Set()

  // Detect /recap — must be at word boundary (start of string or after whitespace)
  const hasRecap = /(?:^|\s)\/recap(?:\s|$)/.test(text)

  // Phase 1: find all @mentions, classify as routing vs reference
  // Reference pattern: @Name's (possessive with apostrophe-s)
  const refRegex = /(?<!\w)@(\w[\w-]*)'s/g
  let match

  while ((match = refRegex.exec(text)) !== null) {
    const name = match[1]
    // References resolve against ALL agents (including deleted)
    const agent = agents.find(a => a.name.toLowerCase() === name.toLowerCase())
    if (agent && !seenRefs.has(agent.id)) {
      seenRefs.add(agent.id)
      referencedAgentIds.push(agent.id)
    }
  }

  // Routing pattern: @Name (not possessive)
  const routeRegex = /(?<!\w)@(\w[\w-]*)(?!'s)(?!\w)/g
  while ((match = routeRegex.exec(text)) !== null) {
    const name = match[1]
    const agent = agents.find(
      a => a.name.toLowerCase() === name.toLowerCase() && !a.deletedAt
    )
    if (agent && !seenTargets.has(agent.id)) {
      seenTargets.add(agent.id)
      targetAgentIds.push(agent.id)
    }
  }

  // Self-reference guard: remove agents that appear in both target and reference
  for (const id of targetAgentIds) {
    const idx = referencedAgentIds.indexOf(id)
    if (idx !== -1) {
      referencedAgentIds.splice(idx, 1)
      seenRefs.delete(id)
    }
  }

  // Phase 2: build stdinText
  let stdinText = text

  // Replace matched reference mentions @Name's → Name's (drop @, keep possessive)
  // Unmatched possessives (@Nobody's) get fully stripped
  stdinText = stdinText.replace(/(?<!\w)@(\w[\w-]*)'s/g, (_, name) => {
    const agent = agents.find(a => a.name.toLowerCase() === name.toLowerCase())
    return agent ? `${name}'s` : ''
  })

  // Strip routing @mentions (non-possessive @Name tokens)
  stdinText = stdinText.replace(/(?<!\w)@(\w[\w-]*)(?!'s)(?!\w)/g, '')

  // Strip /recap command
  stdinText = stdinText.replace(/(?:^|\s)\/recap(?=\s|$)/g, '')

  // Collapse whitespace and trim
  stdinText = stdinText.replace(/\s+/g, ' ').trim()

  return {
    targetAgentIds,
    referencedAgentIds,
    hasRecap,
    stdinText,
    strippedText: stdinText, // backward compat alias
  }
}

/**
 * Check if message text contains at least one valid routing @mention.
 */
export function hasValidMention(text, agents) {
  const { targetAgentIds } = parseMentions(text, agents)
  return targetAgentIds.length > 0
}
