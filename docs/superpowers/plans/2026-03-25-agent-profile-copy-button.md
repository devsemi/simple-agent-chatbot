# Agent Profile & Copy Button — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users customize the chatbot's personality (name, instruction, model, avatar) via an agent profile, and copy assistant responses with one click.

**Architecture:** Two independent features sharing no code paths. Feature 1 (agent profile) adds a storage layer (`agents.json`), IPC bridge, system prompt injection, and a modal editor accessible from the sidebar footer. Feature 2 (copy button) adds a hover-visible clipboard icon to assistant bubbles. Both follow existing patterns (IPC handlers, CSS Modules, modal overlay).

**Tech Stack:** Electron IPC, React (useState/useCallback), CSS Modules, navigator.clipboard API, inline SVGs.

---

## Task 1: Agent Storage Layer

**Files:**

- Modify: `electron/storage.js:1-145`

- [ ] **Step 1: Add agent storage constants and helper**

Add below the existing `INDEX_PATH` constant (line 7), and add the three new functions before `module.exports`:

```js
// After line 7:
const AGENTS_PATH = path.join(os.homedir(), '.claude-chatbot', 'agents.json')

// Before module.exports (line 136):
function getDefaultAgents() {
  return {
    activeAgentId: uuidv4(),
    agents: [],
  }
}

// The default agent is inserted with that activeAgentId inside loadAgents():
function loadAgents() {
  fs.mkdirSync(path.dirname(AGENTS_PATH), { recursive: true })
  if (!fs.existsSync(AGENTS_PATH)) {
    const data = getDefaultAgents()
    data.agents.push({
      id: data.activeAgentId,
      name: 'Claude',
      instruction: '',
      model: 'sonnet',
      avatar: 'bot',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    fs.writeFileSync(AGENTS_PATH, JSON.stringify(data, null, 2), 'utf8')
    return data
  }
  return JSON.parse(fs.readFileSync(AGENTS_PATH, 'utf8'))
}

function saveAgents(data) {
  fs.mkdirSync(path.dirname(AGENTS_PATH), { recursive: true })
  fs.writeFileSync(AGENTS_PATH, JSON.stringify(data, null, 2), 'utf8')
}
```

- [ ] **Step 2: Export the new functions**

Update `module.exports` to include `loadAgents` and `saveAgents`:

```js
module.exports = {
  ensureDataDir,
  listConversations,
  loadConversation,
  createConversation,
  renameConversation,
  deleteConversation,
  appendMessage,
  saveSummary,
  loadAgents,
  saveAgents,
}
```

- [ ] **Step 3: Verify manually**

Run the Electron app. In the main process console, the new functions should be available. Check that `~/.claude-chatbot/agents.json` is created on first call to `loadAgents()`. (Full verification happens in Task 4.)

- [ ] **Step 4: Commit**

```bash
git add electron/storage.js
git commit -m "feat: add agent profile storage (loadAgents, saveAgents)"
```

---

### Task 2: IPC Handlers & Preload Bridge

**Files:**

- Modify: `electron/ipc.js:1-79`
- Modify: `electron/preload.js:1-46`

- [ ] **Step 1: Add agent IPC handlers in ipc.js**

Add after the `claude:check` handler (line 79):

```js
ipcMain.handle('agents:load', () => storage.loadAgents())

ipcMain.handle('agents:save', (_e, data) => {
  storage.saveAgents(data)
  return { ok: true }
})
```

- [ ] **Step 2: Update sendMessage IPC handler to accept agent param**

Change the handler signature on line 28 to accept `agent`:

```js
ipcMain.handle('conversations:send-message', async (event, id, userMessage, summary, history, agent) => {
```

Update `buildFullSystemPrompt` call (line 33) to pass agent:

```js
  const sentSystemPrompt = buildFullSystemPrompt(summary, history || [], agent?.name, agent?.instruction)
```

Update the `sendMessage` call (lines 43-50) to pass agent model:

```js
    const result = await sendMessage(
      userMessage,
      summary,
      history,
      onChunk,
      onRateLimit,
      onToolStart,
      agent?.model
    )
```

Where `onChunk`, `onRateLimit`, `onToolStart` are the existing lambda callbacks on lines 47-49.

- [ ] **Step 3: Add agent IPC methods to preload.js**

Add in the `// Conversations` section (after line 9), or in a new `// Agents` section before `// Messaging`:

```js
  // Agents
  loadAgents: () => ipcRenderer.invoke('agents:load'),
  saveAgents: (data) => ipcRenderer.invoke('agents:save'),
```

Update the `sendMessage` bridge (line 12-13) to pass agent through:

```js
  sendMessage: (id, message, summary, history, agent) =>
    ipcRenderer.invoke('conversations:send-message', id, message, summary, history, agent),
```

- [ ] **Step 4: Commit**

```bash
git add electron/ipc.js electron/preload.js
git commit -m "feat: add agent IPC handlers and preload bridge"
```

---

### Task 3: System Prompt & Model Integration

**Files:**

- Modify: `electron/claude.js:26-69`
- Modify: `src/utils.js:1-11`

- [ ] **Step 1: Update buildFullSystemPrompt in claude.js**

Change the signature and body of `buildFullSystemPrompt` (line 39-42):

```js
function buildFullSystemPrompt(summary, history, agentName, agentInstruction) {
  let prompt = INJECTION_GUARD
  if (agentInstruction) {
    prompt += `<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>\n\n`
  }
  const contextPrompt = buildSystemPrompt(summary, history)
  if (contextPrompt) prompt += contextPrompt
  return prompt
}
```

Note: If instruction is empty string, the entire `<agent-instruction>` block is omitted — behaves exactly like today. The agent name alone is not worth injecting without an instruction.

- [ ] **Step 2: Update sendMessage in claude.js to accept model**

Change the signature (line 55) to add `model` as the last parameter:

```js
function sendMessage(userMessage, summary, history, onChunk, onRateLimit, onToolStart, model) {
```

Add `--model` to the args array (after line 61, before `--tools`):

```js
    const args = [
      '-p', '--output-format', 'stream-json',
      '--model', model || 'sonnet',
      '--tools', 'WebSearch,WebFetch',
      '--permission-mode', 'bypassPermissions',
      '--disable-slash-commands',
      '--setting-sources', 'project,local',
    ]
```

- [ ] **Step 3: Update buildContextString in src/utils.js**

Replace the entire file content:

```js
export function buildContextString(summary, history, agentName, agentInstruction) {
  const parts = []
  if (agentInstruction) {
    parts.push(`<agent-instruction>\nYou are ${agentName}.\n${agentInstruction}\n</agent-instruction>`)
  }
  if (summary) parts.push(`Summarized history: ${summary}`)
  if (history.length > 0) {
    const transcript = history
      .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n')
    parts.push(`Conversation so far:\n${transcript}`)
  }
  return parts.join('\n\n')
}
```

- [ ] **Step 4: Commit**

```bash
git add electron/claude.js src/utils.js
git commit -m "feat: inject agent instruction into system prompt, add --model flag"
```

---

### Task 4: App.jsx — Agent State & Wiring

**Files:**

- Modify: `src/App.jsx:1-173`

- [ ] **Step 1: Add agent state and load on startup**

Add after the `rateLimitBanner` state (line 26):

```js
  const [agent, setAgent] = useState(null)
  const [agentEditorOpen, setAgentEditorOpen] = useState(false)
```

Add agent loading inside the existing `useEffect` (after line 34, after the `checkClaude` call):

```js
    window.api.loadAgents().then((data) => {
      const active = data.agents.find(a => a.id === data.activeAgentId) || data.agents[0]
      if (active) setAgent(active)
    })
```

- [ ] **Step 2: Add agent save handler**

Add after the `handleDelete` function (around line 82):

```js
  async function handleSaveAgent(updatedAgent) {
    const data = await window.api.loadAgents()
    const idx = data.agents.findIndex(a => a.id === updatedAgent.id)
    if (idx !== -1) {
      data.agents[idx] = { ...updatedAgent, updatedAt: new Date().toISOString() }
    }
    await window.api.saveAgents(data)
    setAgent(data.agents[idx])
    setAgentEditorOpen(false)
  }
```

- [ ] **Step 3: Update handleSend to include agent**

Update the `buildContextString` call (line 90) to include agent:

```js
    const contextPrompt = buildContextString(selected.summary || '', selected.messages, agent?.name, agent?.instruction)
```

Update the `sendMessage` call (line 127) to pass agent:

```js
    await window.api.sendMessage(selected.id, message, selected.summary || '', selected.messages, agent ? { name: agent.name, instruction: agent.instruction, model: agent.model } : undefined)
```

- [ ] **Step 4: Update JSX to pass agent props and render modal**

Add the `AgentEditorModal` import at the top (after line 5):

```js
import AgentEditorModal from './components/AgentEditorModal.jsx'
```

Update the `Sidebar` component (around line 147) to pass agent props:

```jsx
        <Sidebar
          conversations={conversations}
          selectedId={selected?.id}
          onSelect={selectConversation}
          onNew={handleNew}
          onRename={handleRename}
          onDelete={handleDelete}
          agent={agent}
          onOpenAgentEditor={() => setAgentEditorOpen(true)}
        />
```

Add the `AgentEditorModal` render after the closing `</div>` of the layout div (before the final `</div>` of root, around line 170):

```jsx
      {agentEditorOpen && agent && (
        <AgentEditorModal
          agent={agent}
          onSave={handleSaveAgent}
          onClose={() => setAgentEditorOpen(false)}
        />
      )}
```

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx
git commit -m "feat: wire agent state, loading, saving, and modal toggle in App"
```

---

### Task 5: Sidebar Agent Footer

**Files:**

- Modify: `src/components/Sidebar.jsx:1-91`
- Modify: `src/components/Sidebar.module.css:1-116`

- [ ] **Step 1: Update Sidebar component to accept agent props**

Change the destructured props (line 4):

```js
export default function Sidebar({ conversations, selectedId, onSelect, onNew, onRename, onDelete, agent, onOpenAgentEditor }) {
```

- [ ] **Step 2: Add agent footer JSX**

Add after the closing `</div>` of `.list` (line 88, before the final `</div>` of root) — the SVG icons are inline for each avatar type. For now, use a simple bot icon:

```jsx
      {agent && (
        <div className={styles.agentFooter}>
          <div className={styles.agentLabel}>AGENT</div>
          <div className={styles.agentCard} onClick={onOpenAgentEditor}>
            <div className={styles.agentAvatar}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="10" rx="2"/>
                <circle cx="12" cy="5" r="3"/>
              </svg>
            </div>
            <div className={styles.agentInfo}>
              <div className={styles.agentName}>{agent.name}</div>
              <div className={styles.agentModel}>{agent.model}</div>
            </div>
            <svg className={styles.agentGear} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.32 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          </div>
        </div>
      )}
```

- [ ] **Step 3: Add agent footer CSS**

Append to `Sidebar.module.css`:

```css
/* ── Agent footer ──────────────────────────────────────────────── */

.agentFooter {
  border-top: 1px solid var(--border);
  padding: 10px 12px;
}

.agentLabel {
  color: var(--text-muted);
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: 1px;
  margin-bottom: 6px;
}

.agentCard {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: var(--surface-hover);
  border-radius: 8px;
  cursor: pointer;
  transition: background 150ms ease;
}

.agentCard:hover {
  background: var(--border);
}

.agentAvatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--user-bubble-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
  flex-shrink: 0;
}

.agentInfo {
  flex: 1;
  min-width: 0;
}

.agentName {
  color: var(--text-primary);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.agentModel {
  color: var(--text-secondary);
  font-size: 10px;
}

.agentGear {
  color: var(--text-muted);
  flex-shrink: 0;
}
```

- [ ] **Step 4: Commit**

```bash
git add src/components/Sidebar.jsx src/components/Sidebar.module.css
git commit -m "feat: add agent footer card to sidebar"
```

---

### Task 6: Agent Editor Modal Component

**Files:**

- Create: `src/components/AgentEditorModal.jsx`
- Create: `src/components/AgentEditorModal.module.css`

- [ ] **Step 1: Create AgentEditorModal.module.css**

```css
/* src/components/AgentEditorModal.module.css */

.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  width: 440px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border);
}

.title {
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 600;
}

.closeBtn {
  color: var(--text-muted);
  cursor: pointer;
  font-size: 18px;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  border: none;
  background: none;
}

.closeBtn:hover {
  background: var(--surface-hover);
}

.body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow-y: auto;
}

.label {
  color: var(--text-secondary);
  font-size: 11px;
  margin-bottom: 6px;
  font-weight: 500;
}

/* Avatar picker */
.avatarRow {
  display: flex;
  gap: 8px;
}

.avatarOption {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--surface-hover);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  border: 2px solid transparent;
  color: var(--text-secondary);
  transition: border-color 150ms ease;
}

.avatarOption:hover {
  border-color: var(--text-muted);
}

.avatarOption.selected {
  background: var(--user-bubble-bg);
  border-color: var(--accent);
  color: var(--accent);
}

/* Text input */
.input {
  width: 100%;
  box-sizing: border-box;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
  color: var(--text-primary);
  font-size: 13px;
  outline: none;
  font-family: inherit;
}

.input:focus {
  border-color: var(--accent);
}

/* Model selector */
.modelRow {
  display: flex;
  gap: 6px;
}

.modelBtn {
  flex: 1;
  padding: 8px 0;
  text-align: center;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
  transition: all 150ms ease;
}

.modelBtn:hover {
  border-color: var(--text-muted);
}

.modelBtn.active {
  background: var(--user-bubble-bg);
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 600;
}

/* Textarea */
.textarea {
  width: 100%;
  box-sizing: border-box;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
  color: var(--text-primary);
  font-size: 13px;
  outline: none;
  resize: vertical;
  min-height: 80px;
  line-height: 1.5;
  font-family: inherit;
}

.textarea:focus {
  border-color: var(--accent);
}

/* Footer */
.footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 16px 20px;
  border-top: 1px solid var(--border);
}

.cancelBtn {
  padding: 8px 16px;
  background: none;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
}

.cancelBtn:hover {
  border-color: var(--text-muted);
}

.saveBtn {
  padding: 8px 20px;
  background: var(--accent);
  border: none;
  border-radius: 8px;
  color: var(--bg);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.saveBtn:hover {
  filter: brightness(1.15);
}

.saveBtn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
```

- [ ] **Step 2: Create AgentEditorModal.jsx**

```jsx
import React, { useState, useEffect, useCallback } from 'react'
import styles from './AgentEditorModal.module.css'

const AVATARS = [
  { key: 'bot', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="3"/></svg> },
  { key: 'person', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> },
  { key: 'code', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg> },
  { key: 'lightning', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg> },
  { key: 'pen', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg> },
  { key: 'info', icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg> },
]

const MODELS = ['haiku', 'sonnet', 'opus']

export default function AgentEditorModal({ agent, onSave, onClose }) {
  const [name, setName] = useState(agent.name)
  const [instruction, setInstruction] = useState(agent.instruction)
  const [model, setModel] = useState(agent.model)
  const [avatar, setAvatar] = useState(agent.avatar)

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') onClose()
  }, [onClose])

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  function handleSave() {
    const trimmed = name.trim()
    if (!trimmed) return
    onSave({
      ...agent,
      name: trimmed.length > 40 ? trimmed.slice(0, 40) : trimmed,
      instruction,
      model,
      avatar,
    })
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.title}>Edit Agent</div>
          <button className={styles.closeBtn} onClick={onClose}>✕</button>
        </div>

        <div className={styles.body}>
          <div>
            <div className={styles.label}>Avatar</div>
            <div className={styles.avatarRow}>
              {AVATARS.map(a => (
                <div
                  key={a.key}
                  className={[styles.avatarOption, avatar === a.key && styles.selected].filter(Boolean).join(' ')}
                  onClick={() => setAvatar(a.key)}
                >
                  {a.icon}
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className={styles.label}>Name</div>
            <input
              className={styles.input}
              value={name}
              onChange={e => setName(e.target.value.slice(0, 40))}
              placeholder="Agent name"
            />
          </div>

          <div>
            <div className={styles.label}>Model</div>
            <div className={styles.modelRow}>
              {MODELS.map(m => (
                <button
                  key={m}
                  className={[styles.modelBtn, model === m && styles.active].filter(Boolean).join(' ')}
                  onClick={() => setModel(m)}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className={styles.label}>Instruction</div>
            <textarea
              className={styles.textarea}
              value={instruction}
              onChange={e => setInstruction(e.target.value)}
              placeholder="Give this agent a personality, tone, or specific expertise..."
            />
          </div>
        </div>

        <div className={styles.footer}>
          <button className={styles.cancelBtn} onClick={onClose}>Cancel</button>
          <button className={styles.saveBtn} onClick={handleSave} disabled={!name.trim()}>Save</button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Verify the modal renders**

Run the app. Click the agent card in the sidebar footer. The modal should open with the default agent's values pre-filled. Edit fields, click Save, verify `agents.json` updates on disk. Click Cancel / Escape / overlay to dismiss.

- [ ] **Step 4: Commit**

```bash
git add src/components/AgentEditorModal.jsx src/components/AgentEditorModal.module.css
git commit -m "feat: add agent editor modal component"
```

---

### Task 7: Copy Button on Assistant Bubbles

**Files:**

- Modify: `src/components/ChatArea.jsx:89-112`
- Modify: `src/components/ChatArea.module.css`

- [ ] **Step 1: Add copiedId state in ChatArea**

Add after the `inspecting` state (line 67):

```js
  const [copiedId, setCopiedId] = useState(null)
```

- [ ] **Step 2: Add copy handler function**

Add after the state declarations:

```js
  function handleCopy(e, msg, msgId) {
    e.stopPropagation()
    navigator.clipboard.writeText(msg.content)
    setCopiedId(msgId)
    setTimeout(() => setCopiedId(prev => prev === msgId ? null : prev), 1500)
  }
```

- [ ] **Step 3: Add copy button inside assistant bubble render**

Update the assistant bubble content (inside the `msg.role !== 'user'` branch, lines 101-108). Replace:

```jsx
              : <>
                  <MarkdownContent>{msg.content}</MarkdownContent>
                  {msg.duration_ms != null && (
                    <div className={styles.duration}>
                      {(msg.duration_ms / 1000).toFixed(1)}s
                    </div>
                  )}
                </>
```

With:

```jsx
              : <>
                  <button
                    className={styles.copyBtn}
                    onClick={(e) => handleCopy(e, msg, msg.timestamp || i)}
                    title="Copy response"
                  >
                    {copiedId === (msg.timestamp || i) ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    )}
                  </button>
                  <MarkdownContent>{msg.content}</MarkdownContent>
                  {msg.duration_ms != null && (
                    <div className={styles.duration}>
                      {(msg.duration_ms / 1000).toFixed(1)}s
                    </div>
                  )}
                </>
```

- [ ] **Step 4: Add copy button CSS**

Append to `ChatArea.module.css` (after the `.bubble` styles, before the inspector modal section):

```css
/* ── Copy button ───────────────────────────────────────────────── */

.bubble {
  position: relative;
}

.copyBtn {
  position: absolute;
  top: 8px;
  right: 8px;
  opacity: 0;
  background: var(--surface-hover);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 4px;
  cursor: pointer;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 150ms ease, color 150ms ease;
  z-index: 1;
}

.bubble:hover .copyBtn {
  opacity: 1;
}

.copyBtn:hover {
  color: var(--text-secondary);
}
```

Note: The `.bubble` rule adds `position: relative` — since the existing `.bubble` rule doesn't set `position`, this addition is compatible. CSS Modules will merge both `.bubble` declarations in the same file.

- [ ] **Step 5: Verify copy button works**

Run the app. Hover over an assistant bubble — copy icon should appear top-right. Click it — text should be in clipboard and icon should switch to checkmark for 1.5s. User bubbles should not show the icon.

- [ ] **Step 6: Commit**

```bash
git add src/components/ChatArea.jsx src/components/ChatArea.module.css
git commit -m "feat: add copy button on assistant message bubbles"
```

---

### Task 8: End-to-End Verification

**Files:** None (manual testing)

- [ ] **Step 1: Fresh launch test**

Delete `~/.claude-chatbot/agents.json` if it exists. Launch the app. Verify:

- Default agent "Claude" with model "sonnet" appears in sidebar footer
- `agents.json` is created in `~/.claude-chatbot/`

- [ ] **Step 2: Agent editor test**

Click the agent card. Verify:

- Modal opens with default values
- Change name to "Code Helper", model to "opus", add instruction, pick different avatar
- Click Save — sidebar footer updates, `agents.json` updates on disk

- [ ] **Step 3: System prompt integration test**

Send a message. Click the assistant response to open inspector modal. Verify:

- SYSTEM PROMPT section shows the `<agent-instruction>` block with the name and instruction
- The model in the CLI init event matches what was selected (check main process console for `--model opus`)

- [ ] **Step 4: Copy button test**

Hover over an assistant bubble — copy icon appears. Click — text copies to clipboard (paste somewhere to verify). Icon shows checkmark for ~1.5s. User bubbles have no copy icon.

- [ ] **Step 5: Edge cases**

- Empty instruction: send a message, verify no `<agent-instruction>` block in inspector
- Long instruction: type 500+ chars, save, verify it persists and appears in system prompt
- Cancel/Escape: open editor, make changes, press Escape — verify no changes saved
- Rate limit: if possible, trigger rate limit to verify banner still works

- [ ] **Step 6: Commit any fixes**

If any fixes were needed during verification:

```bash
git add -A
git commit -m "fix: address issues found during e2e verification"
```
