# Multi-Agent Group Chat — Prompt & Context Architecture Reference

> **Purpose:** Reference guide for designing a multi-agent group chat system where users discuss topics with multiple LLM-backed agents, and agents can challenge, respond to, and summarize each other's answers.
>
> **Scope:** Data model, prompt assembly, context injection, and API call construction for a prototype-stage system.

---

## 1. Core Concept

Maintain a **single shared conversation log**. On each API call, dynamically assemble a system prompt + conversation history tailored to the target agent. The key differentiator across calls is not "what data to store" (store everything), but **"how to assemble the prompt for each call."**

### Design Principles

- **Shared transcript model:** All agents see the full conversation history. No per-agent isolation.
- **Role mapping:** Only the target agent's own prior responses use `role: assistant`. All other participants (user + other agents) use `role: user` with sender labels.
- **Explicit task focus:** When an agent is asked to respond to another agent's message, the target message is explicitly surfaced in the system prompt's `[Target]` section — even though it already exists in the conversation history. This is intentional redundancy for attention alignment.
- **Prototype-first:** No orchestration engine, no state machine, no claim graphs. Validate core experience before adding complexity.

---

## 2. Data Model (3 Tables)

### 2.1 Agents (static config)

```json
{
  "agent_id": "aa",
  "name": "AA",
  "model": "claude-sonnet-4-20250514",
  "base_prompt": "You are basketball analyst AA, specializing in data-driven and historical analysis of players."
}
```

### 2.2 Threads (minimal metadata)

```json
{
  "thread_id": "t1",
  "title": "NBA GOAT Discussion",
  "participants": ["user", "aa", "bb"]
}
```

### 2.3 Messages (canonical log, append-only)

```json
{
  "msg_id": "m1",
  "thread_id": "t1",
  "run_id": "run1",
  "sender": "user",
  "text": "Who is the NBA GOAT?",
  "mentions": ["aa", "bb"],
  "reply_to": null,
  "target_message_id": null
}
```

| Field | Purpose |
|---|---|
| `msg_id` | Unique identifier |
| `thread_id` | Links to thread for multi-experiment isolation |
| `run_id` | Groups a user prompt + all agent responses in one turn. Essential for replay and eval |
| `sender` | `"user"` or agent_id |
| `text` | Raw content |
| `mentions` | Which agents were @mentioned (routing targets) |
| `reply_to` | Which message this is a direct response to |
| `target_message_id` | When user asks agent to challenge/evaluate a specific message, points to that message |

### What NOT to store at prototype stage

- `thread_state` (agent stances, argument indices, unresolved points)
- `summary_snapshots`
- `stance_revision`
- `task_mode` enum
- `claim_graph` or `argument_index`

These are v2/v3 orchestration features. Add them after validating that multi-agent discussion actually improves answer quality.

---

## 3. System Prompt Structure

One string, four semantic sections. Not a framework — just disciplined string templating.

```
[Role]
{agent.base_prompt}

[Rules]
You are in a group discussion. Participants: User, You ({agent.name}), {other_agent_names}.
Respond as {agent.name}.

[Task]
{dynamic_task_instruction}

[Target]              ← only present when responding to a specific message
{target_agent}'s response: "{target_message_text}"
```

### Why four sections instead of one blob

- **Debuggable:** You can see which section caused a behavior change.
- **AB-testable:** Swap `[Task]` while keeping everything else constant.
- **Low cost:** It's still one string — no framework, no builder classes, no separate tables.

### Task instruction examples by scenario

| Scenario | Task instruction |
|---|---|
| Answer a question | Answer the user's question. |
| Challenge another agent | The user wants you to evaluate {agent}'s answer. State where you agree and disagree. Do not re-answer the original question. |
| Respond to a challenge | The user wants you to respond to {agent}'s critique of your answer. State where you agree and disagree. Do not re-answer the original question. |
| Summarize discussion | Summarize the key arguments, points of agreement, and remaining disagreements from this discussion. Give your final assessment. |

---

## 4. Conversation History Assembly

### The Role-Mapping Rule

When building `messages[]` for an API call targeting agent X:

| Message sender | Maps to | Content format |
|---|---|---|
| Agent X (self) | `role: assistant` | Raw text (LLM recognizes "I said this") |
| User | `role: user` | `"──── User ────\n{text}"` |
| Other agent Y | `role: user` | `"──── {Y.name}'s response ────\n{text}"` |

**Critical:** Never put another agent's response in `role: assistant`. The LLM will think it said that itself, causing identity confusion.

### Separator style

Use visual separators (`────`) rather than plain brackets (`[AA]`) to create stronger boundaries between speakers. This reduces misattribution when 3+ agents are in the conversation.

### Optional: Merge consecutive user-role messages

Some models handle consecutive same-role messages inconsistently. You can merge them into one message block:

```json
{
  "role": "user",
  "content": "──── User ────\nWho is the NBA GOAT?\n\n──── AA's response ────\nJordan. Six championships...\n\n──── User ────\nDo you think AA's argument is valid?"
}
```

This ensures strict `user` / `assistant` alternation.

### The `name` field (model-dependent)

OpenAI's API supports a `name` field on messages, which is the cleanest way to distinguish speakers:

```json
{"role": "user", "name": "AA", "content": "Jordan. Six championships..."}
```

Anthropic's API does not support `name`. For cross-model compatibility, rely on content-level labels instead.

---

## 5. Target Message Injection (Redundant by Design)

When a user asks one agent to respond to another agent's specific message, the target message appears **twice** in the API call:

1. **In the conversation history** — provides temporal context (who said what, in what order)
2. **In the `[Target]` section of the system prompt** — provides explicit focus ("this is what you're responding to right now")

This is analogous to highlighting a paragraph in a document with a sticky note saying "respond to this." The paragraph is already in the document, but the highlight prevents the reader from drifting to other content.

### Why not just trim the context instead?

Trimming context to only include the target message risks losing temporal context and conversation flow. A better approach: **send full history, but use `[Target]` to direct attention.** The issue of agents going off-topic is a prompt engineering problem (vague task instructions), not a context engineering problem (too much history).

---

## 6. Complete API Call Examples

### 6.1 Run 1 — User asks both agents (parallel, independent)

**UI:**

```
User: Who is the NBA GOAT? @AA @BB
```

**→ To AA:**

```json
{
  "model": "claude-sonnet-4-20250514",
  "messages": [
    {
      "role": "system",
      "content": "[Role]\nYou are basketball analyst AA, specializing in data-driven and historical analysis.\n\n[Rules]\nYou are in a group discussion. Participants: User, You (AA), BB.\nRespond as AA.\n\n[Task]\nAnswer the user's question."
    },
    {
      "role": "user",
      "content": "Who is the NBA GOAT?"
    }
  ]
}
```

**→ To BB:** Same structure, different `[Role]` and model. Both calls execute in parallel — neither sees the other's response.

---

### 6.2 Run 2 — User asks BB to challenge AA

**UI:**

```
User: @BB AA's take is different from yours. Do you think it makes sense?
```

**→ To BB:**

```json
{
  "model": "gpt-4o",
  "messages": [
    {
      "role": "system",
      "content": "[Role]\nYou are basketball commentator BB, analyzing players through cultural impact and versatility.\n\n[Rules]\nYou are in a group discussion. Participants: User, You (BB), AA.\nRespond as BB.\n\n[Task]\nThe user wants you to evaluate AA's answer. State where you agree and disagree. Do not re-answer the original question.\n\n[Target]\nAA's response: \"Jordan. Six championships, never went to Game 7...\""
    },
    {
      "role": "user",
      "content": "──── User ────\nWho is the NBA GOAT?"
    },
    {
      "role": "user",
      "content": "──── AA's response ────\nJordan. Six championships, never went to Game 7..."
    },
    {
      "role": "assistant",
      "content": "LeBron. Four titles across three teams, all-time scoring leader..."
    },
    {
      "role": "user",
      "content": "──── User ────\nAA's take is different from yours. Do you think it makes sense?"
    }
  ]
}
```

**Key observations:**

- BB's own prior response → `role: assistant`
- AA's response → `role: user` with label
- AA's response appears twice: once in history, once in `[Target]`

---

### 6.3 Run 3 — User asks AA to respond to BB's challenge

**→ To AA:**

```json
{
  "model": "claude-sonnet-4-20250514",
  "messages": [
    {
      "role": "system",
      "content": "[Role]\nYou are basketball analyst AA, specializing in data-driven and historical analysis.\n\n[Rules]\nYou are in a group discussion. Participants: User, You (AA), BB.\nRespond as AA.\n\n[Task]\nThe user wants you to respond to BB's critique. State where you agree and disagree. Do not re-answer the original question.\n\n[Target]\nBB's response: \"AA's point about six championships is strong, but...\""
    },
    {
      "role": "user",
      "content": "──── User ────\nWho is the NBA GOAT?"
    },
    {
      "role": "assistant",
      "content": "Jordan. Six championships, never went to Game 7..."
    },
    {
      "role": "user",
      "content": "──── BB's response ────\nLeBron. Four titles across three teams, all-time scoring leader..."
    },
    {
      "role": "user",
      "content": "──── User ────\nAA's take is different from yours. Do you think it makes sense?"
    },
    {
      "role": "user",
      "content": "──── BB's response ────\nAA's point about six championships is strong, but..."
    },
    {
      "role": "user",
      "content": "──── User ────\nDo you think BB's response to you makes sense?"
    }
  ]
}
```

---

### 6.4 Run N — Both agents summarize (parallel)

**→ To AA:**

```json
{
  "model": "claude-sonnet-4-20250514",
  "messages": [
    {
      "role": "system",
      "content": "[Role]\nYou are basketball analyst AA...\n\n[Rules]\n...\n\n[Task]\nSummarize the key arguments, points of agreement, and remaining disagreements from this discussion. Give your final assessment."
    },
    // ... full conversation history with role mapping ...
    {
      "role": "user",
      "content": "──── User ────\nPlease summarize this discussion."
    }
  ]
}
```

**→ To BB:** Same history (role-mapped for BB's perspective), different `[Role]`, parallel execution.

---

## 7. Assembly Logic (Pseudocode)

```python
def build_api_call(target_agent, thread_messages, task_instruction, target_msg=None):
    agent = get_agent(target_agent)
    other_agents = get_other_agents(thread_id, exclude=target_agent)

    # ---- System Prompt ----
    task_section = f"[Task]\n{task_instruction}"
    if target_msg:
        task_section += f'\n\n[Target]\n{target_msg.sender_name}\'s response: "{target_msg.text}"'

    system = f"""[Role]
{agent.base_prompt}

[Rules]
You are in a group discussion. Participants: User, You ({agent.name}), {', '.join(a.name for a in other_agents)}.
Respond as {agent.name}.

{task_section}"""

    # ---- Conversation History ----
    messages = []
    for msg in thread_messages:
        if msg.sender == target_agent:
            messages.append({"role": "assistant", "content": msg.text})
        elif msg.sender == "user":
            messages.append({"role": "user", "content": f"──── User ────\n{msg.text}"})
        else:
            sender_name = get_agent(msg.sender).name
            messages.append({"role": "user", "content": f"──── {sender_name}'s response ────\n{msg.text}"})

    return {
        "model": agent.model,
        "messages": [{"role": "system", "content": system}] + messages
    }
```

---

## 8. Shared Transcript Format (for display in system prompt)

When the conversation is injected as a block in the system prompt (alternative to individual messages), use this format:

```
Conversation so far:
User → AA, BB: Who is the NBA GOAT?
[AA]: Jordan. Six championships, never went to Game 7...
[BB]: LeBron. Four titles across three teams...
User → BB: AA's take is different from yours. Do you think it makes sense?
[BB]: AA's point about six championships is strong, but...
```

- User messages show routing targets: `User → agent1, agent2:`
- Agent responses use bracket labels: `[agentName]:`
- This format is human-readable and debuggable in prompt inspection tools.

---

## 9. Context Window Management

### Prototype defaults

- **Send full history** to every agent call.
- **No context trimming** until token limits are hit.
- **Summarization trigger:** When transcript exceeds ~2000 tokens, summarize older messages and keep the most recent 6 messages verbatim.
- **Summary prompt adjustment:** Include "Preserve each participant's stance and key arguments" in the summary generation prompt to retain inter-agent disagreement structure.

### When to add smarter context management

- When conversations regularly exceed 10+ rounds
- When agents start confusing each other's positions
- When API costs become a concern

These are signals to add sliding-window summarization — not something to build upfront.

---

## 10. Execution Modes

| Mode | Execution | Agents see each other? |
|---|---|---|
| Parallel answer | Fire all calls simultaneously | No (independent) |
| Sequential answer | Call agents one by one, each sees prior responses | Yes (ordered) |
| Challenge / Respond | Single agent call | Yes (full history) |
| Summarize | Parallel calls, both get full history | Yes (full history) |

**Prototype default:** Parallel for initial answers, single-agent for challenge/respond. Sequential is a UX enhancement for later — it adds latency but may improve answer diversity.

---

## 11. Known Limitations & Future Enhancements

### Limitations at prototype stage

| Limitation | Impact | Mitigation |
|---|---|---|
| All agents share the same history format | Less control over per-agent context | Sufficient for 2-3 agents |
| No automatic stance tracking | Can't programmatically detect agreement/disagreement | Users observe this directly |
| No hidden critic/synthesizer | Final synthesis relies on visible agents | Add after validating user behavior |
| Token growth is linear with participants × rounds | Cost increases with conversation length | Summarization threshold handles this |

### v2 candidates (add only after prototype validation)

- `thread_state` with automatic stance extraction
- Hidden synthesizer/critic agent for quality assurance
- Structured argument indexing for complex debates
- Per-agent context pruning based on task relevance
- Automatic disagreement detection and resolution prompts

---

## 12. Validation Checklist

Before shipping the prototype, verify:

- [ ] Agent correctly identifies its own prior responses vs. other agents'
- [ ] Challenge mode: agent addresses the target message, not the original question
- [ ] Summarize mode: agent captures all participants' positions, not just its own
- [ ] 5+ round conversation: no identity confusion or stance misattribution
- [ ] `run_id` and `reply_to` are correctly stored for every message
- [ ] Prompt can be reconstructed from stored data for replay/debugging
