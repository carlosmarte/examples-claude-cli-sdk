# `examples/cli/` — Driving the `claude` CLI from six host languages

CLI-driven counterparts of the SDK examples in [`../nodejs/`](../nodejs/). Where
`examples/nodejs/` imports `@anthropic-ai/claude-agent-sdk` and drives Claude
**in-process**, this directory shells out to the `claude` binary as a
**subprocess** — the path you take from non-Node hosts (Go, Java, Python, Rust),
from shell scripts, or from any language without a first-party SDK.

Reference: [`../../CLI.md`](../../CLI.md) — the three invocation patterns
covered here are §1 (one-shot), §3 (few-shot via custom agents), and §2
(start-up system prompts).

## Layout

```
examples/cli/
├── one-shot/   # claude -p "<prompt>"                            (CLI.md §1)
├── few-shot/   # claude -p "..." --agents '{...}' --agent <name> (CLI.md §3)
└── startup/    # claude -p "..." --append-system-prompt "..."    (CLI.md §2)
```

Each pattern directory contains the **same task** implemented in six host
runtimes so you can diff them side-by-side:

| File         | Runtime   | How to run                                  |
| ------------ | --------- | ------------------------------------------- |
| `run.sh`     | bash      | `./run.sh`                                  |
| `run.mjs`    | Node 20+  | `node run.mjs`                              |
| `run.py`     | Python 3  | `python3 run.py`                            |
| `main.go`    | Go        | `go run main.go`                            |
| `Main.java`  | Java 17+  | `java Main.java` (single-file, JEP 330)     |
| `main.rs`    | Rust      | `rustc main.rs -o run && ./run`             |

`run.sh` is the canonical reference — it shows the literal `claude` invocation.
Every other file is a thin host-language wrapper around the same command.

## Prerequisites

- `claude` CLI on `PATH`
  ```sh
  npm install -g @anthropic-ai/claude-code
  claude --version
  ```
- `ANTHROPIC_API_KEY` exported (or one of the Bedrock / Vertex equivalents — see
  [`../../SDK.md`](../../SDK.md#authentication))

That's it — no SDK install required for this directory. The binary handles
auth, sessions, and tool dispatch.

## The three patterns

### 1. One-shot (`one-shot/`)

```sh
claude -p "What is 2 + 2? Reply with only the digit."
```

`-p` (alias `--print`) takes a single prompt, runs it to completion, prints
the result, and exits. No interactive UI, no session retained. The base
building block for any scripted automation.

To bypass permission prompts in CI / headless contexts, add
`--permission-mode bypassPermissions` (only when you trust the prompt and
the working tree).

CLI equivalent of [`../nodejs/simple-sdk/01-hello-world.mjs`](../nodejs/simple-sdk/01-hello-world.mjs).

### 2. Few-shot (`few-shot/`)

```sh
claude -p "<task>" \
  --agents '{"cleaner": {"description":"…","prompt":"…Input:…\nOutput:…"}}' \
  --agent cleaner
```

Define a custom agent inline with `--agents '<json>'` and select it with
`--agent <name>`. The agent's `prompt` field carries the few-shot Input →
Output pairs that pin Claude's behavior to a specific transform. This is the
cleanest way to feed a complex few-shot setup in at launch without bloating
the user prompt itself.

Each example here defines a `cleaner` agent that rewrites sloppy JavaScript
`catch` blocks into structured logger calls — two Input → Output pairs in the
agent's system prompt, then the user prompt is the snippet to rewrite.

### 3. Start-up instructions (`startup/`)

```sh
# Additive: keep the default Claude Code persona, add new rules.
claude -p "<task>" --append-system-prompt "<rules>"

# Strict override: ignore the default persona, follow your rules only.
claude -p "<task>" --system-prompt "<rules>"
```

Use `--append-system-prompt` when you want Claude to retain its built-in
knowledge of how to use tools, edit files, and navigate the working tree but
add specific guardrails. Use `--system-prompt` for a hard reset — e.g. a
strict security auditor that should output ONLY a markdown table with no
agentic behavior.

The examples here append a JSON-only formatting rule, then ask Claude to
describe an HTTP method. Output is guaranteed to be a parseable JSON object,
which is what you want when piping to `jq` or a downstream tool.

## Parity with `../nodejs/` (SDK-driven examples)

| CLI pattern (this dir)            | SDK equivalent in `../nodejs/simple-sdk/`           |
| --------------------------------- | --------------------------------------------------- |
| `one-shot/`                       | `01-hello-world.mjs` (query → print result)         |
| `few-shot/` (custom agent)        | (no direct twin — the SDK uses `agents:` in opts)   |
| `startup/` (`--append-system-prompt`) | `options.systemPrompt` on the `query()` call    |

The SDK gives you typed messages, native tool dispatch, and in-process MCP
servers — reach for it when you're inside a Node service. The CLI gives you
a language-agnostic subprocess interface — reach for it from Go / Java /
Python / Rust / shell, or anywhere you'd rather not link the SDK.

## Interactive variant (not scripted)

Omit `-p` to launch Claude into its interactive UI with the prompt as the
first turn — useful for "kick off a task, then steer it by hand":

```sh
claude "Investigate why the test suite is failing"
```

The host-language wrappers in this directory all pass `-p` because they're
written for automation. If you want the interactive form from a host
language, drop `-p` and pipe the child's stdio to a TTY (or just exec
`claude "<prompt>"` directly from a shell wrapper).
