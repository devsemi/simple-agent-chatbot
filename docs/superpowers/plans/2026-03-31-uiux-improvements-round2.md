# UI/UX Improvements Round 2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 4 UI/UX improvements: copy on user bubbles, click-to-collapse on bubble body, LLM chips in bubble headers, and provider availability indicators with auth flow.

**Architecture:** All renderer changes are in ChatArea.jsx/css and AgentEditorModal.jsx/css. One new IPC channel (`provider:verify`) with a `launchAuth()` export from each provider module. The `AgentBubbleWrapper` gets a new `model` prop for the LLM chip.

**Tech Stack:** React, CSS Modules, Electron IPC, macOS `open -a Terminal.app`

---

### Task 1: Copy Action on User Bubbles

**Files:**

- Modify: `src/components/ChatArea.jsx:169-236` (bubble content + action bar rendering)

- [ ] **Step 1: Add Copy action bar to user bubbles**

In `ChatArea.jsx`, the current action bar is guarded by `msg.role === 'assistant'` at line 184. Restructure so Copy is available for both roles, while Reply and Collapse remain assistant-only.

Replace lines 184-211:

```jsx
{msg.role === 'assistant' && <div className={styles.actionBar}>
  <button
    className={styles.actionBtn}
    onClick={(e) => handleCopy(e, msg, msgId)}
    title="Copy"
  >
    {copiedId === msgId ? ICON_CHECK : ICON_COPY}
    <span>Copy</span>
  </button>
  {canReply && (
    <button
      className={styles.actionBtn}
      onClick={() => onSetReplyTo(msg)}
      title="Reply"
    >
      {ICON_REPLY}
      <span>Reply</span>
    </button>
  )}
  <button
    className={cx(styles.actionBtn, styles.collapseBtn)}
    onClick={() => toggleCollapse(msgId)}
    title={collapsed ? 'Show more' : 'Show less'}
  >
    {collapsed ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP}
    <span>{collapsed ? 'Show more' : 'Show less'}</span>
  </button>
</div>}
```

With:

```jsx
<div className={styles.actionBar}>
  <button
    className={styles.actionBtn}
    onClick={(e) => handleCopy(e, msg, msgId)}
    title="Copy"
  >
    {copiedId === msgId ? ICON_CHECK : ICON_COPY}
    <span>Copy</span>
  </button>
  {msg.role === 'assistant' && canReply && (
    <button
      className={styles.actionBtn}
      onClick={() => onSetReplyTo(msg)}
      title="Reply"
    >
      {ICON_REPLY}
      <span>Reply</span>
    </button>
  )}
  {msg.role === 'assistant' && (
    <button
      className={cx(styles.actionBtn, styles.collapseBtn)}
      onClick={() => toggleCollapse(msgId)}
      title={collapsed ? 'Show more' : 'Show less'}
    >
      {collapsed ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP}
      <span>{collapsed ? 'Show more' : 'Show less'}</span>
    </button>
  )}
</div>
```

- [ ] **Step 2: Verify in the app**

Run: `npm run dev:renderer` (terminal 1), `npm run dev:electron` (terminal 2).

Expected: User bubbles now show a Copy button below them. Clicking it copies the full message text (including @mentions). The checkmark icon appears for 1.5s. Assistant bubbles still show Copy, Reply, and Show more/Show less as before.

- [ ] **Step 3: Commit**

```bash
git add src/components/ChatArea.jsx
git commit -m "feat: add copy action to user message bubbles"
```

---

### Task 2: Click-to-Collapse on Bubble Body

**Files:**

- Modify: `src/components/ChatArea.jsx:169-183` (bubble div)
- Modify: `src/components/ChatArea.module.css:191-196` (collapsed class)

- [ ] **Step 1: Add onClick handler to assistant bubble div**

In `ChatArea.jsx`, the bubble div is at line 171. Add an `onClick` that only fires when the bubble is collapsed, so text selection in expanded bubbles is not disrupted.

Replace line 171:

```jsx
<div className={cx(styles.bubble, styles[msg.role], collapsed && styles.collapsed)}>
```

With:

```jsx
<div
  className={cx(styles.bubble, styles[msg.role], collapsed && styles.collapsed)}
  onClick={collapsed ? () => toggleCollapse(msgId) : undefined}
>
```

- [ ] **Step 2: Add cursor: pointer to collapsed class**

In `ChatArea.module.css`, add `cursor: pointer` to the `.collapsed` class. Replace:

```css
.collapsed {
  max-height: 4.8em;   /* ~3 lines at line-height 1.6 */
  overflow: hidden;
}
```

With:

```css
.collapsed {
  max-height: 4.8em;   /* ~3 lines at line-height 1.6 */
  overflow: hidden;
  cursor: pointer;
}
```

- [ ] **Step 3: Verify in the app**

Expected: Collapsed assistant bubbles show pointer cursor. Clicking the bubble body expands it. Expanded bubbles do NOT show pointer cursor and allow normal text selection. The "Show more/Show less" button still works independently.

- [ ] **Step 4: Commit**

```bash
git add src/components/ChatArea.jsx src/components/ChatArea.module.css
git commit -m "feat: click-to-expand on collapsed assistant bubbles"
```

---

### Task 3: LLM Chips in Bubble Headers

**Files:**

- Modify: `src/components/ChatArea.jsx:28-44` (AgentBubbleWrapper), `~123-131` (getAgentInfo), `~215-227` (persisted bubble), `~240-264` (finished bubbles), `~268-301` (streaming bubbles)
- Modify: `src/components/ChatArea.module.css:105-109` (agentBubbleName area)

- [ ] **Step 1: Add model prop to AgentBubbleWrapper and render chip**

In `ChatArea.jsx`, update the `AgentBubbleWrapper` component. Replace:

```jsx
function AgentBubbleWrapper({ name, avatar, provider, isOffline, replyIndicator, children }) {
  return (
    <div>
      <div className={cx(styles.agentHeader, isOffline && styles.offlineAgent)}>
        <div className={cx(styles.agentBubbleAvatar, providerAvatarClass(provider))}>
          {resolveAvatarIcon(avatar)}
        </div>
        <span className={styles.agentBubbleName}>{name}</span>
        {isOffline && <span className={styles.offlineBadge}>offline</span>}
      </div>
      <div className={styles.bubbleGroup}>
        {replyIndicator}
        {children}
      </div>
    </div>
  )
}
```

With:

```jsx
function AgentBubbleWrapper({ name, avatar, provider, model, isOffline, replyIndicator, children }) {
  return (
    <div>
      <div className={cx(styles.agentHeader, isOffline && styles.offlineAgent)}>
        <div className={cx(styles.agentBubbleAvatar, providerAvatarClass(provider))}>
          {resolveAvatarIcon(avatar)}
        </div>
        <span className={styles.agentBubbleName}>{name}</span>
        {provider && model && <span className={styles.llmChip}>· {provider}/{model}</span>}
        {isOffline && <span className={styles.offlineBadge}>offline</span>}
      </div>
      <div className={styles.bubbleGroup}>
        {replyIndicator}
        {children}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Add CSS for the LLM chip**

In `ChatArea.module.css`, add after the `.agentBubbleName` block (after line 109):

```css
.llmChip {
  font-size: 11px;
  color: var(--text-muted);
}
```

- [ ] **Step 3: Update getAgentInfo to include provider and model**

In `ChatArea.jsx`, update `resolveAgentById` to also return `model`. Replace:

```jsx
function resolveAgentById(agentId) {
  const agent = allAgents.find(a => a.id === agentId)
  return {
    name: agent?.name || 'Agent',
    avatar: agent?.avatar || 'bot',
    provider: agent?.provider || 'claude',
    isOffline: !!agent?.deletedAt,
  }
}

function getAgentInfo(msg) {
  if (!msg.agentId) return null
  const info = resolveAgentById(msg.agentId)
  return {
    ...info,
    name: msg.agentName || info.name,
    avatar: msg.agentAvatar || info.avatar,
  }
}
```

With:

```jsx
function resolveAgentById(agentId) {
  const agent = allAgents.find(a => a.id === agentId)
  return {
    name: agent?.name || 'Agent',
    avatar: agent?.avatar || 'bot',
    provider: agent?.provider || 'claude',
    model: agent?.model || '',
    isOffline: !!agent?.deletedAt,
  }
}

function getAgentInfo(msg) {
  if (!msg.agentId) return null
  const info = resolveAgentById(msg.agentId)
  return {
    ...info,
    name: msg.agentName || info.name,
    avatar: msg.agentAvatar || info.avatar,
    provider: msg.agentProvider || info.provider,
    model: msg.agentModel || info.model,
  }
}
```

- [ ] **Step 4: Pass model prop to all AgentBubbleWrapper call sites**

There are 3 call sites. Update each:

**Persisted messages** (~line 217): Add `model={agentInfo.model}`:

```jsx
<AgentBubbleWrapper
  key={msgId}
  name={agentInfo.name}
  avatar={agentInfo.avatar}
  provider={agentInfo.provider}
  model={agentInfo.model}
  isOffline={agentInfo.isOffline}
  replyIndicator={renderReplyIndicator(replyTo)}
>
```

**Finished streaming bubbles** (~line 247): Add `model={agentInfo.model}`:

```jsx
<AgentBubbleWrapper
  key={`done-${agentId}`}
  name={agentInfo.name}
  avatar={agentInfo.avatar}
  provider={agentInfo.provider}
  model={agentInfo.model}
  replyIndicator={renderReplyIndicator(streamingReplyToMsg)}
>
```

**Pending streaming bubbles** (~line 276): Add `model={agentInfo.model}`:

```jsx
<AgentBubbleWrapper
  key={`stream-${agentId}`}
  name={agentInfo.name}
  avatar={agentInfo.avatar}
  provider={agentInfo.provider}
  model={agentInfo.model}
  replyIndicator={renderReplyIndicator(streamingReplyToMsg)}
>
```

- [ ] **Step 5: Verify in the app**

Expected: Every agent bubble header now shows "AgentName · claude/sonnet" (or whatever the agent's provider/model is). The chip text is 11px and muted. Old messages from before this change will show the chip if the message has `agentProvider` and `agentModel` fields; otherwise just the name.

- [ ] **Step 6: Commit**

```bash
git add src/components/ChatArea.jsx src/components/ChatArea.module.css
git commit -m "feat: show provider/model chip in agent bubble headers"
```

---

### Task 4: Provider Availability Indicators — Green Dot

**Files:**

- Modify: `src/components/AgentEditorModal.jsx:108-122` (provider buttons)
- Modify: `src/components/AgentEditorModal.module.css:139-142` (disabled style)

- [ ] **Step 1: Add green dot to available provider buttons**

In `AgentEditorModal.jsx`, update the provider button rendering. Replace lines 108-122:

```jsx
{PROVIDERS.map(p => {
  const available = providerStatus?.[p] !== false
  return (
    <button
      key={p}
      className={[styles.modelBtn, provider === p && styles.active, !available && styles.disabled].filter(Boolean).join(' ')}
      onClick={() => available && handleProviderChange(p)}
      disabled={!available}
      title={!available ? `${p} CLI not found` : ''}
    >
      {p}
    </button>
  )
})}
```

With:

```jsx
{PROVIDERS.map(p => {
  const available = providerStatus?.[p] !== false
  if (!available) {
    return (
      <button
        key={p}
        className={styles.verifyBtn}
        onClick={() => handleVerify(p)}
      >
        Verify {p}
      </button>
    )
  }
  return (
    <button
      key={p}
      className={[styles.modelBtn, provider === p && styles.active].filter(Boolean).join(' ')}
      onClick={() => handleProviderChange(p)}
    >
      <span className={styles.greenDot} />
      {p}
    </button>
  )
})}
```

- [ ] **Step 2: Add CSS for green dot and verify button**

In `AgentEditorModal.module.css`, replace the `.modelBtn.disabled` block:

```css
.modelBtn.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
```

With:

```css
.greenDot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #4ade80;
  display: inline-block;
  margin-right: 6px;
}

.verifyBtn {
  flex: 1;
  padding: 8px 0;
  text-align: center;
  background: #1a2a3a;
  border: 1px solid #2a5a8a;
  border-radius: 8px;
  color: #68a4e8;
  font-size: 12px;
  cursor: pointer;
  font-family: inherit;
  transition: all 150ms ease;
}

.verifyBtn:hover {
  border-color: #68a4e8;
  filter: brightness(1.15);
}
```

- [ ] **Step 3: Add placeholder handleVerify function**

In `AgentEditorModal.jsx`, add this function after `handleProviderChange` (line 50):

```jsx
function handleVerify(providerName) {
  // Will be wired to IPC in the next task
  console.log('Verify provider:', providerName)
}
```

- [ ] **Step 4: Verify in the app**

Expected: Available providers show a green dot to the left of the name. Unavailable providers show a "Verify codex" / "Verify gemini" button with blue styling. Clicking the verify button logs to console for now.

- [ ] **Step 5: Commit**

```bash
git add src/components/AgentEditorModal.jsx src/components/AgentEditorModal.module.css
git commit -m "feat: green dot indicators and verify button for provider availability"
```

---

### Task 5: Provider Auth Flow — Backend (IPC + launchAuth)

**Files:**

- Modify: `electron/claude.js` (add `launchAuth` export)
- Modify: `electron/codex.js` (add `launchAuth` export)
- Modify: `electron/gemini.js` (add `launchAuth` export)
- Modify: `electron/ipc.js` (add `provider:verify` handler)
- Modify: `electron/preload.js` (expose `verifyProvider`)

- [ ] **Step 1: Add launchAuth to claude.js**

Read the end of `electron/claude.js` to find the `module.exports` block and the `resolveCLI` function. Add `launchAuth` before the exports.

Add this function (uses `osascript` to open a Terminal window running the auth command):

```javascript
function launchAuth() {
  const cliPath = resolveCLI() || 'claude'
  require('child_process').execFile('/usr/bin/osascript', [
    '-e', `tell application "Terminal" to do script "${cliPath} auth"`,
    '-e', 'tell application "Terminal" to activate',
  ], (err) => {
    if (err) console.error('[claude] launchAuth error:', err.message)
  })
}
```

Add `launchAuth` to `module.exports`.

- [ ] **Step 2: Add launchAuth to codex.js**

Same pattern. The codex auth command is `codex login`:

```javascript
function launchAuth() {
  const cliPath = resolveCLI() || 'codex'
  require('child_process').execFile('/usr/bin/osascript', [
    '-e', `tell application "Terminal" to do script "${cliPath} login"`,
    '-e', 'tell application "Terminal" to activate',
  ], (err) => {
    if (err) console.error('[codex] launchAuth error:', err.message)
  })
}
```

Add `launchAuth` to `module.exports`.

- [ ] **Step 3: Add launchAuth to gemini.js**

Gemini uses Google OAuth via browser. Running `gemini` interactively in a terminal triggers the auth flow if not authenticated. There's no dedicated auth subcommand, so just launch `gemini` interactively:

```javascript
function launchAuth() {
  const cliPath = resolveCLI() || 'gemini'
  require('child_process').execFile('/usr/bin/osascript', [
    '-e', `tell application "Terminal" to do script "${cliPath}"`,
    '-e', 'tell application "Terminal" to activate',
  ], (err) => {
    if (err) console.error('[gemini] launchAuth error:', err.message)
  })
}
```

Add `launchAuth` to `module.exports`.

- [ ] **Step 4: Add provider:verify IPC handler**

In `electron/ipc.js`, add after the `providers:check` handler (after line 177):

```javascript
ipcMain.handle('provider:verify', (_e, providerName) => {
  const modules = { claude: claudeModule, codex: codexModule, gemini: geminiModule }
  const mod = modules[providerName]
  if (mod?.launchAuth) mod.launchAuth()
})
```

- [ ] **Step 5: Expose verifyProvider in preload.js**

In `electron/preload.js`, add after the `checkProviders` line (line 59):

```javascript
verifyProvider: (provider) => ipcRenderer.invoke('provider:verify', provider),
```

- [ ] **Step 6: Verify the IPC path**

Run: `npm run dev:electron-debug`

In the agent editor, click a "Verify" button. Expected: A new Terminal.app window opens running the auth command for that provider.

- [ ] **Step 7: Commit**

```bash
git add electron/claude.js electron/codex.js electron/gemini.js electron/ipc.js electron/preload.js
git commit -m "feat: provider:verify IPC + launchAuth for all CLI providers"
```

---

### Task 6: Provider Auth Flow — Frontend Polling

**Files:**

- Modify: `src/components/AgentEditorModal.jsx` (wire handleVerify to IPC + add polling)

- [ ] **Step 1: Wire handleVerify to IPC and add polling**

In `AgentEditorModal.jsx`, replace the placeholder `handleVerify` function with the real implementation. Also add a `localProviderStatus` state to track updates from polling.

Add state at the top of the component (after the existing `useState` calls, ~line 25):

```jsx
const [localProviderStatus, setLocalProviderStatus] = useState(providerStatus)
```

Add `useEffect` to sync when the prop changes:

```jsx
useEffect(() => {
  setLocalProviderStatus(providerStatus)
}, [providerStatus])
```

Replace `handleVerify`:

```jsx
function handleVerify(providerName) {
  window.api.verifyProvider(providerName)
  // Poll checkProviders every 3s for up to 60s
  let elapsed = 0
  const interval = setInterval(async () => {
    elapsed += 3000
    const status = await window.api.checkProviders()
    setLocalProviderStatus(status)
    if (status[providerName] || elapsed >= 60000) {
      clearInterval(interval)
    }
  }, 3000)
  // Store interval id for cleanup
  pollRef.current = interval
}
```

Add a ref at the top of the component for cleanup:

```jsx
const pollRef = React.useRef(null)
```

Add cleanup on unmount (inside the existing `useEffect` that handles keydown, or add a separate one):

```jsx
useEffect(() => {
  return () => {
    if (pollRef.current) clearInterval(pollRef.current)
  }
}, [])
```

- [ ] **Step 2: Use localProviderStatus instead of providerStatus**

In the provider buttons JSX, change the `available` check from `providerStatus` to `localProviderStatus`:

```jsx
const available = localProviderStatus?.[p] !== false
```

- [ ] **Step 3: Verify the full flow**

Expected: Click "Verify codex" → Terminal opens with `codex login` → after completing login in Terminal, within a few seconds the agent editor updates: the "Verify codex" button is replaced by a normal "codex" button with green dot.

- [ ] **Step 4: Commit**

```bash
git add src/components/AgentEditorModal.jsx
git commit -m "feat: wire verify button to IPC with provider status polling"
```

---

### Task 7: Update CLAUDE.md

**Files:**

- Modify: `CLAUDE.md`

- [ ] **Step 1: Update CLAUDE.md**

Update the relevant sections:

1. In the **ChatArea.jsx** file description, add mention of user bubble copy action, click-to-collapse, and LLM chip.
2. In the **AgentEditorModal.jsx** file description, add mention of green dot indicators and verify button.
3. In the **Additional UI Behaviours** section, add entries for:
   - User bubble copy action
   - Click-to-collapse on bubble body
   - LLM chip in bubble headers
   - Provider availability indicators with auth flow
4. Add `verifyProvider` to the preload.js description.

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: update CLAUDE.md for UI/UX improvements round 2"
```
