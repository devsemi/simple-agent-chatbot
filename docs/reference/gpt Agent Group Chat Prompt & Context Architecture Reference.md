是，我直接貼 **raw markdown** 內容，不放下載連結。

# Agent Group Chat Prompt & Context Architecture Reference

## Purpose

This document summarizes the prompt and context architecture discussed for a **personal-use prototype of an agent group chat system**.

The goal is to support a product where a user can:

* ask multiple agents for answers in the same chat
* ask one agent to challenge or evaluate another agent’s answer
* ask agents to summarize or synthesize the discussion

This reference is intended for **brainstorming and design exploration**, especially in a prototype context.

---

# 1. Core Product Goal

The system is **not** just a multi-response UI.

The real value proposition is:

1. multiple agents can answer the same question from different perspectives
2. agents can explicitly react to each other
3. the discussion can help improve the final answer quality
4. the user can steer which agent should answer and which message should be discussed

Example interaction:

```text
run1
user: Who is the NBA GOAT? @aa @bb
aa: Jordan, because of peak dominance...
bb: LeBron, because of longevity...

run2
user: @bb Do you think aa’s argument makes sense?
bb: aa has a strong case on peak dominance, but...

run3
user: @aa Do you think bb’s response is fair?
aa: bb is right that longevity matters, but...

runN
user: @aa @bb Please summarize this discussion
aa: ...
bb: ...
```

---

# 2. Architecture Principle

## Main conclusion

For a **prototype**, do **not** start with a production-grade orchestration architecture.

Use:

* **shared transcript as the default context model**
* **simple agent-specific prompt differences**
* **minimal reply-to / target-message support**
* **lightweight prompt assembly**

Avoid starting with:

* per-agent isolated memory
* complex state tracking
* argument graphs
* hidden moderator / critic agents
* heavy summarization pipelines
* extensive metadata schemas

---

# 3. Prototype vs Production Boundary

## Prototype should optimize for:

* validating whether multi-agent discussion is useful
* validating whether users actually ask agents to challenge each other
* validating whether agent-to-agent interaction improves answer quality
* keeping implementation and debugging simple

## Prototype should not optimize for:

* perfect context targeting
* long conversation memory quality
* complete orchestration intelligence
* production-grade observability
* schema completeness

A useful principle:

> Prototype validates product assumptions, not final architecture.

---

# 4. Recommended Prototype Context Model

## Preferred model: Shared Transcript

Instead of giving each agent a separate conversation history, all visible agents see the same shared transcript.

This means:

* all agents can see the same message history
* discussion feels more natural
* fewer injection hacks are required
* implementation becomes much simpler

### Why shared transcript is good for prototype

It removes the need for:

* per-agent memory views
* cross-reference injection logic
* pin-based context recovery
* recap commands
* discussion-specific transcript stitching

### Trade-off

Shared transcript is simpler, but weaker on precision:

* token usage is higher
* agents may lose focus on exactly which message they should respond to
* all context is visible, even when not all of it is relevant

So shared transcript should be paired with a minimal **target message / reply-to mechanism**.

---

# 5. Minimum Necessary Data Model

For prototype, the data model can stay small.

## 5.1 Agents

Static config per agent.

```ts
type AgentConfig = {
  agentId: string
  name: string
  model: string
  systemPromptBase: string
}
```

Example:

```ts
const aa = {
  agentId: "aa",
  name: "aa",
  model: "gpt-5.x",
  systemPromptBase:
    "You are aa. You tend to evaluate sports debates using peak dominance, historical impact, and championship influence."
}
```

---

## 5.2 Threads

Basic chat container.

```ts
type Thread = {
  threadId: string
  title: string
  participantIds: string[]
}
```

---

## 5.3 Messages

Canonical chat log.

```ts
type Message = {
  id: string
  threadId: string
  runId: string
  sender: "user" | string
  text: string
  createdAt: string
  mentions?: string[]
  replyToMessageId?: string
}
```

### Important prototype metadata

For prototype, these are the only fields strongly worth keeping beyond raw text:

* `mentions`
* `replyToMessageId`
* `runId`

Not required initially:

* task_mode
* stance_revision
* argument_index
* unresolved_questions
* summary_snapshots

---

# 6. Prompt Architecture

## Main principle

Prompt input should be thought of as 3 logical parts:

1. **Agent identity**
2. **Current task**
3. **Relevant context**

Even if you implement it as one string, the structure should remain visible.

---

## 6.1 Logical Prompt Structure

```text
[Role]
Who the agent is

[Discussion Rules]
How the agent should behave in group discussion

[Task]
What this turn is asking the agent to do

[Target Message] (optional)
The specific message to focus on

[Shared Transcript]
The current discussion history
```

This structure is recommended even in prototype.

---

## 6.2 Why not just dump everything into one undifferentiated prompt

Because even in prototype, you still want:

* basic control
* debuggability
* repeatability
* easier prompt tuning

You do **not** need a large prompt framework, but you **do** want visible semantic sections.

---

# 7. Minimal Prompt Builder

## Suggested runtime input shape

```ts
type PromptInput = {
  agent: {
    agentId: string
    name: string
    systemPromptBase: string
  }
  task: {
    type: "answer" | "challenge" | "summarize"
    userRequest: string
  }
  context: {
    targetMessage?: {
      speaker: string
      text: string
    }
    transcript: {
      speaker: string
      text: string
    }[]
  }
}
```

---

## Example: challenge flow

Conversation:

```text
user: Who is the NBA GOAT? @aa @bb
aa: Jordan, because of peak dominance.
bb: LeBron, because of longevity and completeness.
user: @bb Do you think aa’s argument makes sense?
```

If the latest user message replies to aa’s message, then:

```ts
const promptInput = {
  agent: {
    agentId: "bb",
    name: "bb",
    systemPromptBase:
      "You are bb. You tend to evaluate sports debates using longevity, all-around impact, and adaptability."
  },
  task: {
    type: "challenge",
    userRequest: "@bb Do you think aa’s argument makes sense?"
  },
  context: {
    targetMessage: {
      speaker: "aa",
      text: "Jordan, because of peak dominance."
    },
    transcript: [
      { speaker: "user", text: "Who is the NBA GOAT? @aa @bb" },
      { speaker: "aa", text: "Jordan, because of peak dominance." },
      { speaker: "bb", text: "LeBron, because of longevity and completeness." },
      { speaker: "user", text: "@bb Do you think aa’s argument makes sense?" }
    ]
  }
}
```

---

## Example rendered prompt

```text
[Role]
You are bb. You tend to evaluate sports debates using longevity, all-around impact, and adaptability.

[Discussion Rules]
- State your conclusion first
- When responding to another agent, restate their strongest point fairly
- Partial agreement is allowed, but keep your final position clear
- Do not invent claims that were not stated

[Task]
The user wants you to evaluate another agent’s argument.
User request: @bb Do you think aa’s argument makes sense?

[Target Message]
speaker: aa
text: Jordan, because of peak dominance.

[Shared Transcript]
- user: Who is the NBA GOAT? @aa @bb
- aa: Jordan, because of peak dominance.
- bb: LeBron, because of longevity and completeness.
- user: @bb Do you think aa’s argument makes sense?
```

---

# 8. Context Injection Strategy

## Prototype recommendation

Do **not** start with aggressive context slicing logic.

Start with:

* shared transcript
* recent history
* optional target message

### Suggested rule

#### answer

* send recent transcript
* include latest user request

#### challenge

* send recent transcript
* include explicit target message if available

#### summarize

* send full transcript if still short
* otherwise send transcript summary + recent messages

This is simpler than production-grade task-specific context construction, but still gives basic control.

---

# 9. Why Target Message Support Matters

Shared transcript alone is often too loose.

Without a target-message mechanism, an agent may:

* re-answer the original question instead of reacting
* respond too broadly
* ignore the exact message the user wanted discussed

So the most valuable minimal control mechanism is:

* **reply-to**
* which becomes
* **target message in prompt**

This is not a heavy orchestration feature.
It is a lightweight focus mechanism.

---

# 10. Recommended UI/UX for Minimal Targeting

## Best prototype pattern

Use:

* `@mention` to decide **who should answer**
* `Reply to message` to decide **which message is being discussed**

### User flow

1. User clicks **Reply** on a message
2. Composer shows a small reply/quote bar
3. User types message with optional `@agent`
4. Sent message stores `replyToMessageId`
5. Prompt builder injects the replied-to message as `[Target Message]`

---

## Example UI flow

Conversation:

```text
aa: Jordan, because peak dominance matters most.
bb: LeBron, because longevity and versatility matter more.
```

User clicks Reply on aa’s message.

Composer shows:

```text
Replying to aa:
"Jordan, because peak dominance matters most."
[x]
```

User types:

```text
@bb Do you think this argument is fair?
```

Sent message becomes:

```text
↪ replying to aa: "Jordan, because peak dominance matters most."
@bb Do you think this argument is fair?
```

This is simple, intuitive, and sufficient for prototype.

---

# 11. Why This UI Works

It avoids heavy features such as:

* nested thread trees
* pinboards
* multi-quote systems
* natural language parsers like `@bb respond to aa’s answer`
* cross-reference graphs

Instead it provides one simple mental model:

* mention = who answers
* reply = what is being discussed

This is a strong prototype UX pattern.

---

# 12. Suggested Minimal Composer State

```ts
type ComposerState = {
  text: string
  mentionedAgentIds: string[]
  replyTargetMessageId?: string
}
```

That is enough for v1.

---

# 13. What Not to Build Yet

Avoid these in prototype unless clear evidence demands them:

* per-agent hidden memory
* state extraction pipelines
* automatic argument indexing
* claim/evidence graphing
* hidden critic or synthesizer agents
* advanced prompt-routing engine
* detailed task enums everywhere
* multiple quote targets
* branch/threaded discussion trees
* recap commands
* pin-based context injection

These are likely v2+ concerns.

---

# 14. Future Upgrade Path

If the prototype succeeds, likely next upgrades are:

## v1.1

* configurable transcript window
* configurable token threshold
* click quote to jump to original message
* quick action: “Ask another agent to respond”

## v2

* lightweight summarization for long chats
* better task-specific prompt assembly
* minimal structured metadata for evaluations
* optional hidden synthesizer for final answer quality improvement

## v3

* richer orchestration
* state extraction
* discussion summaries
* evaluation and replay tools
* production observability

---

# 15. Key Trade-offs

## Shared transcript

**Pros**

* simple
* natural
* fast to implement
* easy to reason about

**Cons**

* weaker precision
* more tokens
* possible focus drift

## Minimal reply-to support

**Pros**

* strong UX
* cheap to implement
* fixes major ambiguity problem
* works well with mentions

**Cons**

* only supports one target at a time
* not enough for advanced orchestration

## Production-style state tracking

**Pros**

* more control
* better evalability
* better scaling to long conversations

**Cons**

* too heavy for prototype
* harder to maintain
* risks validating architecture instead of product value

---

# 16. Final Recommendation

For a personal-use prototype, the recommended architecture is:

1. use a **shared transcript**
2. keep **per-agent differences only in prompt identity/instruction**
3. support **@mention**
4. add **minimal reply-to / target message support**
5. keep prompts logically structured as:

   * role
   * discussion rules
   * task
   * target message (optional)
   * shared transcript
6. avoid heavy orchestration until the core product value is validated

In short:

> Start with the simplest architecture that still preserves agent focus.

That means:

* simple shared context
* explicit target message
* lightweight prompt structure
* minimal metadata
* no premature orchestration layer

---

# 17. Questions for Brainstorming

Use these questions to push the design further:

1. In practice, do users actually ask agents to challenge each other, or do they mostly compare parallel answers?
2. Does agent-to-agent discussion improve answer quality meaningfully, or mostly add latency and noise?
3. How many rounds of interaction are users willing to tolerate before the experience feels too slow?
4. Is shared transcript enough, or does the product need stronger “focus on this message” controls?
5. Should summarization be system-driven, user-triggered, or absent in prototype?
6. At what point does token growth become a real product problem?
7. Would users benefit from a hidden synthesis agent, or do they prefer seeing all visible reasoning directly?
8. Is the best UX model closer to group chat, debate, review workflow, or panel discussion?
9. Which matters more for perceived quality: diversity of answers, explicit critique, or final synthesis?
10. What is the smallest amount of structure needed before the system stops feeling messy?

---

# 18. One-Sentence Summary

A good prototype architecture for agent group chat is:

> shared transcript + agent-specific prompt identity + minimal reply-to targeting + simple structured prompt rendering.
