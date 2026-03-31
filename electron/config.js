// Tunable parameters for history and summarization.
// Restart the app after editing.

module.exports = {
  // Provider configuration
  PROVIDER_MODELS: {
    claude: ['haiku', 'sonnet', 'opus'],
    codex: ['gpt-5.4-mini', 'gpt-5.3-codex', 'gpt-5.4'],
    gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3.1-pro-preview'],
  },
  PROVIDER_DEFAULT_MODEL: {
    claude: 'sonnet',
    codex: 'gpt-5.3-codex',
    gemini: 'gemini-2.5-flash',
  },

  // Token-budget history cap: walks backward from most recent message, accumulating
  // estimateTokens(chars/4) until HISTORY_TOKEN_BUDGET is reached. Short messages →
  // more history fits; long messages → fewer but substantive. Minimum HISTORY_MSG_MIN
  // messages are always included regardless of budget.
  HISTORY_TOKEN_BUDGET: 6000,
  HISTORY_MSG_MIN: 6,

  // Summary hybrid trigger: fires when EITHER threshold is exceeded.
  // Evaluated in the main process after all agents finish (stream:all-done).
  SUMMARY_TOKEN_THRESHOLD: 4000,
  SUMMARY_MSG_THRESHOLD: 12,

  // Summary generation timeout (ms)
  SUMMARY_TIMEOUT_MS: 30000,

  // Summary provider and model (must be a valid pair — e.g. 'claude'+'haiku', 'gemini'+'gemini-2.5-flash')
  SUMMARY_PROVIDER: 'claude',
  SUMMARY_MODEL: 'haiku',

  // Summary prompt templates. Placeholders: {formatted}, {existingSummary}
  SUMMARY_PROMPT_INITIAL:
    'Summarize this conversation in 3-5 sentences. Preserve each ' +
    "participant's position and any unresolved disagreements. " +
    'Drop outdated details that have been superseded. Be concise.\n\n{formatted}',

  SUMMARY_PROMPT_FOLD:
    'Here is the current conversation summary:\n{existingSummary}\n\n' +
    'Here are the new messages since that summary:\n{formatted}\n\n' +
    'Produce an updated summary incorporating the new messages. Keep it to 3-5 sentences. ' +
    "Preserve each participant's position and any unresolved disagreements. " +
    'Drop outdated details that have been superseded. Be concise.',
}
