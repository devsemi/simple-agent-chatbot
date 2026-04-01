English | [繁體中文](README.zh-TW.md)

# Simple Agent Chatbot

A macOS desktop chatbot that lets you talk to multiple AI agents in the same conversation. Built with Electron + React, it spawns CLI subprocesses for each agent — supporting **Claude**, **Codex**, and **Gemini** as LLM providers.

Each agent has its own name, personality, avatar, provider, and model. Send a message to one agent with `@name`, or broadcast to all with `@all`. Agents see the full conversation history and can build on each other's responses.

## Features

- **Multi-agent conversations** — add multiple agents to a conversation, each with their own provider and model
- **Three LLM providers** — Claude (Anthropic), Codex (OpenAI), and Gemini (Google) via their respective CLI tools
- **Real-time streaming** — responses stream token-by-token into per-agent bubbles
- **Web search** — agents can search the web and fetch pages autonomously
- **@mention routing** — target specific agents with `@name` or all agents with `@all`
- **Reply-to** — reply to a specific agent message to focus the conversation
- **Incremental summaries** — long conversations are automatically summarized to keep context manageable
- **Conversation management** — multiple conversations with rename, delete, and persistent history
- **Dark theme** — Gemini-inspired dark palette

## Prerequisites

- **macOS** (uses `osascript` for auth flows)
- **Node.js** 18+
- **At least one CLI tool installed and authenticated:**
  - [Claude Code](https://docs.anthropic.com/en/docs/claude-code) — `claude` CLI
  - [Codex CLI](https://github.com/openai/codex) — `codex` CLI
  - [Gemini CLI](https://github.com/google-gemini/gemini-cli) — `gemini` CLI

Claude is the primary provider. The app will show a full-screen error if `claude` is not found. Codex and Gemini are optional — unavailable providers are disabled in the agent editor with a "Verify" button to trigger auth.

## Setup

```bash
# Clone and install
git clone https://github.com/devsemi/simple-agent-chatbot.git
cd simple-agent-chatbot
npm install
```

## Usage

Run two terminals simultaneously:

```bash
# Terminal 1 — Vite dev server (renderer)
npm run dev:renderer

# Terminal 2 — Electron app
npm run dev:electron
```

The app opens a desktop window. Create a conversation, configure agents in the sidebar, and start chatting.

### Debug mode

To see the actual system prompts, stdin, tool use events, and results being sent to each CLI:

```bash
# Terminal 2 — with color-coded debug logging
npm run dev:electron-debug
```

### Production build

```bash
npm run build
```

## How It Works

Each user message spawns a fresh CLI subprocess per targeted agent. The app builds a system prompt with:

1. **Injection guard** — prevents prompt injection from fetched web content
2. **Agent instruction** — the agent's personality/role from its profile
3. **Discussion rules** — guidelines for multi-agent conversations
4. **Summary** — incremental fold summary of older conversation history
5. **Shared transcript** — recent message history (token-budget capped)
6. **Task block** — reply-to context when replying to a specific message

Responses stream back via IPC and render in real-time. After all agents respond, the app evaluates whether a summary update is needed based on configurable token and message count thresholds.

## Architecture

```
electron/           # Main process (Node.js)
  main.js           # App lifecycle, BrowserWindow
  preload.js        # IPC bridge (window.api)
  ipc.js            # All ipcMain.handle registrations
  storage.js        # Conversation JSON file I/O
  config.js         # Tunable parameters (history budget, summary thresholds, models)
  claude.js         # Claude CLI integration
  codex.js          # Codex CLI integration
  gemini.js         # Gemini CLI integration

src/                # Renderer process (React + Vite)
  App.jsx           # Root state management
  theme.css         # CSS custom properties (palette, typography, provider colors)
  components/
    Sidebar.jsx     # Conversation list + agent roster
    TopBar.jsx      # Title, agent avatars, context stats bar
    ChatArea.jsx    # Message history + streaming display
    InputBar.jsx    # Textarea, @mention autocomplete, reply-to quote
    AgentEditorModal.jsx  # Agent profile CRUD
```

Data is stored locally in `~/.claude-chatbot/`:
- `conversations/<uuid>.json` — full conversation data
- `conversations/index.json` — sidebar index
- `agents.json` — agent profiles

## Configuration

Tunable parameters in `electron/config.js`:

| Parameter | Default | Description |
|---|---|---|
| `HISTORY_TOKEN_BUDGET` | 6000 | Max tokens for conversation history in system prompt |
| `HISTORY_MSG_MIN` | 6 | Minimum messages always included regardless of budget |
| `SUMMARY_TOKEN_THRESHOLD` | 4000 | Trigger summary when unsummarized tokens exceed this |
| `SUMMARY_MSG_THRESHOLD` | 12 | Trigger summary when unsummarized messages exceed this |
| `SUMMARY_TIMEOUT` | 30000 | Summary generation timeout (ms) |
| `SUMMARY_PROVIDER` | `'claude'` | Provider for summary generation |
| `SUMMARY_MODEL` | `'haiku'` | Model for summary generation |

## License

MIT
