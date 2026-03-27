// electron/discussion.js
// Discussion injection: cross-reference resolution, pin assembly, recap, token budget.

const TOKEN_BUDGET = 2000
const BUDGET_HYSTERESIS_LOW = 1200

/**
 * Estimate token count from text (~4 chars per token).
 */
function estimateTokens(text) {
  if (!text) return 0
  return Math.ceil(text.length / 4)
}

/**
 * Search messages backwards for the most recent assistant response from each referenced agent.
 */
function resolveCrossReferences(referencedAgentIds, messages, agents) {
  const resolved = []
  const notFound = []

  for (const refId of referencedAgentIds) {
    const agent = agents.find(a => a.id === refId)
    if (!agent) {
      notFound.push(refId)
      continue
    }

    let found = false
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role === 'assistant' && m.agentId === refId) {
        resolved.push({ agentId: refId, agentName: agent.name, content: m.content })
        found = true
        break
      }
    }
    if (!found) {
      notFound.push(agent.name)
    }
  }

  return { resolved, notFound }
}

/**
 * Build recap content: all assistant responses from agents OTHER than the target.
 */
function buildRecapContent(targetAgentId, messages, agents) {
  const recap = []

  for (const m of messages) {
    if (m.role !== 'assistant') continue
    if (m.agentId === targetAgentId) continue
    const agent = agents.find(a => a.id === m.agentId)
    const name = agent?.name || m.agentName || 'Agent'
    recap.push({ agentName: name, content: m.content })
  }

  return recap
}

/**
 * Enforce the 2000-token discussion injection budget.
 * Fill order: pins (highest) → refs → recap (lowest).
 */
function enforceTokenBudget({ pins, refs, recap }) {
  let used = 0
  const pinnedBlocks = []
  const refBlocks = []
  const recapBlocks = []
  let overBudget = false
  let needsSummarization = false

  // 1. Pins — always included (user explicitly selected)
  for (const pin of pins) {
    const tokens = estimateTokens(pin.content)
    used += tokens
    pinnedBlocks.push(pin)
  }

  if (used >= TOKEN_BUDGET) {
    overBudget = true
  }

  // 2. Cross-references — always included (user explicitly referenced)
  for (const ref of refs) {
    const tokens = estimateTokens(ref.content)
    used += tokens
    refBlocks.push(ref)
  }

  if (used >= TOKEN_BUDGET) {
    overBudget = true
  }

  // 3. Recap — fills remaining budget
  const remaining = Math.max(0, TOKEN_BUDGET - used)
  if (recap.length > 0) {
    let recapUsed = 0
    const totalRecapTokens = recap.reduce((sum, r) => sum + estimateTokens(r.content), 0)

    if (totalRecapTokens <= remaining) {
      // All recap fits
      recapBlocks.push(...recap)
    } else {
      // Need summarization
      needsSummarization = true
      // Include most recent entries that fit (for fallback truncation)
      for (let i = recap.length - 1; i >= 0; i--) {
        const tokens = estimateTokens(recap[i].content)
        if (recapUsed + tokens <= remaining) {
          recapBlocks.unshift(recap[i])
          recapUsed += tokens
        } else {
          break
        }
      }
    }
  }

  return { pinnedBlocks, refBlocks, recapBlocks, overBudget, needsSummarization }
}

/**
 * Format all discussion injection content into a single string for the system prompt.
 */
function formatDiscussionInjection({ pinnedBlocks, refBlocks, recapBlocks, recapSummary }) {
  const hasPins = pinnedBlocks.length > 0
  const hasRefs = refBlocks.length > 0
  const hasRecap = recapSummary || recapBlocks.length > 0

  if (!hasPins && !hasRefs && !hasRecap) return ''

  // Build preamble explaining what the blocks mean
  const instructions = [
    'The following are responses from other agents in this multi-agent conversation.',
  ]
  if (hasPins) instructions.push('- Pinned responses: The user selected these as important context for you to consider.')
  if (hasRefs) instructions.push('- Referenced responses: The user is asking you to directly engage with, evaluate, or respond to this content.')
  if (hasRecap) instructions.push('- Recap: Responses from other agents you haven\'t seen yet, to help you catch up on the discussion.')
  instructions.push('Use this context to inform your response.')

  const parts = [instructions.join('\n')]

  for (const pin of pinnedBlocks) {
    const offlineLabel = pin.isOffline ? ' (offline)' : ''
    parts.push(`<pinned-response agent="${pin.agentName}${offlineLabel}">\n${pin.content}\n</pinned-response>`)
  }

  for (const ref of refBlocks) {
    parts.push(`<referenced-response agent="${ref.agentName}">\n${ref.content}\n</referenced-response>`)
  }

  if (recapSummary) {
    parts.push(`<recap summarized="true">\n${recapSummary}\n</recap>`)
  } else if (recapBlocks.length > 0) {
    const recapBody = recapBlocks.map(r => `[${r.agentName}]: ${r.content}`).join('\n')
    parts.push(`<recap>\n${recapBody}\n</recap>`)
  }

  return '<discussion-context>\n' + parts.join('\n\n') + '\n</discussion-context>'
}

/**
 * Deduplicate pins vs cross-refs.
 */
function deduplicatePinsAndRefs(pins, refs) {
  const dedupedRefs = refs.filter(ref => {
    const dupPin = pins.find(p => p.agentId === ref.agentId && p.content === ref.content)
    return !dupPin
  })
  return { pins, refs: dedupedRefs }
}

module.exports = {
  estimateTokens,
  resolveCrossReferences,
  buildRecapContent,
  enforceTokenBudget,
  formatDiscussionInjection,
  deduplicatePinsAndRefs,
  TOKEN_BUDGET,
  BUDGET_HYSTERESIS_LOW,
}
