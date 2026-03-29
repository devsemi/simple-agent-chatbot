# Reference: Multi-Agent Shared Transcript Architecture

## 1. Core Philosophy: The Shared Transcript
The system replaces per-agent context isolation and manual injection mechanisms (such as Pins and Recaps) with a single, chronological "Shared Transcript" visible to all agents. This approach leverages the LLM's inherent ability to follow dialogue flow and distinguish between different speakers using structured labels.

## 2. Data Schema (Message Model)
To support accurate routing and history rendering, each message in the database includes the following metadata:

| Field | Type | Description |
| :--- | :--- | :--- |
| `message_id` | UUID | Unique identifier for the message. |
| `sender_id` | String | ID of the sender (`user` or `agent_name`). |
| `content` | Text | The raw text of the message. |
| `target_agent_ids`| Array | List of agents explicitly tagged in the message. |
| `timestamp` | DateTime | Used for chronological sorting and context management. |

## 3. System Prompt Architecture
Each API call is constructed using a layered "sandwich" structure to maintain identity and context awareness:

### A. Component Stack
1.  **Injection Guard**: A static security layer to prevent prompt injection.
2.  **Agent Instruction**: Specific persona and behavioral rules (e.g., "You are hh").
3.  **Summarized History**: A compressed version of older messages preceding the current verbatim buffer.
4.  **Shared Transcript**: Recent messages rendered with explicit routing and speaker labels.

### B. Transcript Formatting Template
```text
User → AgentA, AgentB: [Question/Task]
[AgentA]: [Response content]
[AgentB]: [Response content]
User → AgentA: [Follow-up or challenge to AgentB's response]

Routing Labels: User → agent1, agent2: identifies the intended recipients.

Speaker Labels: [agentName]: identifies the source of agent responses.

4. Context Management & Token Budgeting
To prevent context overflow and ensure model focus, the following rules are applied:

Token Threshold: A limit of approximately 2,000 tokens is set for the transcript.

Tiered Summarization: When the transcript exceeds the threshold, older messages are summarized while the most recent ~6 messages remain verbatim.

Asynchronous Processing: Summarization is triggered after the response stream is complete (stream:all-done) to avoid blocking the user experience.

5. Engineering Rationale
Simplicity: Eliminates complex possessive parsing (e.g., @AgentA's) and state management for pins.

Model Performance: Agents naturally engage with other agents' content because it exists within the standard dialogue history.

Efficiency: Removes the need for extra API calls to generate specific "recaps" or haiku-based summaries for cross-references.

6. Interaction Logic
Targeting: Agents respond when their ID is included in the routing label.

Referencing: If the User asks one agent to "Challenge" another, the agent uses the speaker labels within the shared history to locate the relevant arguments.