# Spike: Reducing Token Overhead per Request

## Problem

Every `claude -p --output-format stream-json` call carries a large hidden system prompt
loaded by the Claude Code CLI — tool definitions (Bash, Read, Write, Glob...), hooks,
superpowers skills, CLAUDE.md context, etc.

For a chatbot that just needs to chat, this overhead is wasted.

---

## Approaches Tested

### Spike 1 — No flags (baseline)

```bash
echo "Say hello in exactly 5 words." | claude -p --output-format stream-json
```

| Token type | Count |
| --- | --- |
| input_tokens (prompt) | 2 |
| cache_read_input_tokens | 14,759 |
| cache_creation_input_tokens | 3,066 |
| **Total context tokens** | **17,827** |
| output_tokens | 11 |
| Cost | ~$0.016 |

The 17,825 overhead tokens come from: tool definitions + hooks + superpowers skills context.

---

### Spike 2 — `--bare` flag

```bash
echo "Say hello in exactly 5 words." | claude -p --output-format stream-json --bare --tools ""
```

**Result: FAILED — authentication error.**

```txt
"Not logged in · Please run /login"
```

**Why:** `--bare` disables keychain and OAuth reads. Since the subscription login is
stored in the keychain (not an `ANTHROPIC_API_KEY`), `--bare` breaks auth entirely.

**Conclusion: Do NOT use `--bare`** when relying on a Claude subscription (non-API-key auth).

---

### Spike 3 — `--tools ""` only (recommended)

```bash
echo "Say hello in exactly 5 words." | claude -p --output-format stream-json --tools ""
```

| Token type | Count |
| --- | --- |
| input_tokens (prompt) | 2 |
| cache_read_input_tokens | 2,541 |
| cache_creation_input_tokens | 4,779 |
| **Total context tokens** | **7,322** |
| output_tokens | 11 |
| Cost | ~$0.019 |

**Note on cost:** Cost appears slightly higher here because it's a fresh cache creation
(4,779 new tokens cached). On subsequent runs these become `cache_read` (cheaper).
The baseline spike benefited from a warmer cache.

---

## Comparison

| Flag combo | Context overhead | Auth works? | Notes |
| --- | --- | --- | --- |
| (none) | ~17,827 tokens | Yes | All tool defs + hooks loaded |
| `--bare --tools ""` | 0 tokens | **No** | Breaks subscription auth |
| `--tools ""` | ~7,322 tokens | Yes | Removes tool defs; hooks still fire |

**`--tools ""`** reduces overhead by ~59% (from ~17,825 → ~7,320 context tokens)
while keeping authentication working.

---

## Why Does Overhead Remain with `--tools ""`?

The remaining ~7,320 tokens come from the **SessionStart hook** still firing.
The hook injects the superpowers skills context into every session. This cannot be
disabled without either:

1. Removing the hook from `~/.claude/settings.json` (would affect all Claude Code usage)
2. Using `--bare` (breaks subscription auth)

For the chatbot app, this overhead is acceptable. It gets cached after the first call
and subsequent reads are cheap.

---

## Conclusion & Recommendation

**Use `--tools ""` for all chatbot `claude` subprocess invocations.**

Final command template for the app:

```bash
echo "<user message>" | claude -p \
  --output-format stream-json \
  --tools "" \
  --system-prompt "Previous context: <summary>"
```

This gives us:

- ~59% reduction in context token overhead vs baseline
- Working subscription-based authentication
- Streaming JSON output for real-time UI updates
- Summary injection via `--system-prompt`
