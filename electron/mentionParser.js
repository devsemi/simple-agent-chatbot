// electron/mentionParser.js
// CJS mirror of src/mentionParser.js for use in the main process.
// The renderer uses the ESM version in src/; this file must stay in sync.

/**
 * Parse @mentions and /commands from message text against an agent roster.
 */
function parseMentions(text, agents) {
  const targetAgentIds = []
  const referencedAgentIds = []
  const seenTargets = new Set()
  const seenRefs = new Set()

  const hasRecap = /(?:^|\s)\/recap(?:\s|$)/.test(text)

  const refRegex = /(?<!\w)@(\w[\w-]*)'s/g
  let match

  while ((match = refRegex.exec(text)) !== null) {
    const name = match[1]
    const agent = agents.find(a => a.name.toLowerCase() === name.toLowerCase())
    if (agent && !seenRefs.has(agent.id)) {
      seenRefs.add(agent.id)
      referencedAgentIds.push(agent.id)
    }
  }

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

  for (const id of targetAgentIds) {
    const idx = referencedAgentIds.indexOf(id)
    if (idx !== -1) {
      referencedAgentIds.splice(idx, 1)
      seenRefs.delete(id)
    }
  }

  let stdinText = text

  stdinText = stdinText.replace(/(?<!\w)@(\w[\w-]*)'s/g, (_, name) => {
    const agent = agents.find(a => a.name.toLowerCase() === name.toLowerCase())
    return agent ? `${name}'s` : ''
  })

  stdinText = stdinText.replace(/(?<!\w)@(\w[\w-]*)(?!'s)(?!\w)/g, '')
  stdinText = stdinText.replace(/(?:^|\s)\/recap(?=\s|$)/g, '')
  stdinText = stdinText.replace(/\s+/g, ' ').trim()

  return {
    targetAgentIds,
    referencedAgentIds,
    hasRecap,
    stdinText,
    strippedText: stdinText,
  }
}

module.exports = { parseMentions }
