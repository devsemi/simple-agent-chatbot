// Tunable parameters for history and summarization.
// Restart the app after editing.

module.exports = {
  // History cap: max(HISTORY_CAP_MIN, floor(HISTORY_CAP_BASE / numActiveAgents))
  // Controls how many recent messages are included verbatim in the shared transcript.
  HISTORY_CAP_BASE: 60,
  HISTORY_CAP_MIN: 20,

  // Summary triggers when unsummarized messages > max(SUMMARY_THRESHOLD_MIN, floor(historyCap / 2))
  SUMMARY_THRESHOLD_MIN: 10,

  // Summary generation timeout (ms)
  SUMMARY_TIMEOUT_MS: 30000,

  // Model used for summary generation
  SUMMARY_MODEL: 'haiku',
}
