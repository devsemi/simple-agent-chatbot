// electron/mentionParser.js
// CJS mirror of src/mentionParser.js for use in the main process.
// The renderer uses the ESM version in src/; this file must stay in sync.

function parseMentions(text, agents, activeAgentIds) {
  const seenTargets = new Set()
  let targetAgentIds = []

  const hasAll = /(?<!\w)@all(?!\w)/i.test(text)

  if (hasAll && activeAgentIds && activeAgentIds.length > 0) {
    targetAgentIds = [...activeAgentIds]
  } else {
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

  let stdinText = text.replace(/(?<!\w)@\w[\w-]*/g, '').replace(/\s+/g, ' ').trim()
  stdinText = stdinText.replace(/(?:^|\s)'s\b/g, '').replace(/\s+/g, ' ').trim()

  return {
    targetAgentIds,
    stdinText,
    strippedText: stdinText,
  }
}

module.exports = { parseMentions }
