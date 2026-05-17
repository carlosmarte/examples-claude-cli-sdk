---
name: example-sdk-minimal-roundtrip
description: Port the smallest viable Claude-Agent-SDK example to a target language — one query, one prompt, iterate messages, print the result. Reference is the "01 — Hello world" example in SDK.md.
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Example — SDK Minimal Roundtrip

## Pattern Summary

The smallest useful program against the Claude Agent SDK: import `query`, await an async iterator of messages from a single prompt, look for the terminal `ResultMessage` (the one with a `result` field), print it. This is the canonical "hello world" for any Claude Agent SDK port and the foundational shape every other example builds on. Each step is mandatory — iterating the async generator without checking the message type prints intermediate `SystemMessage` / `AssistantMessage` payloads and the user concludes the SDK is noisy; reading `message.text` instead of looking for the `result` field on the terminal message returns undefined silently; omitting `allowed_tools=[]` lets Claude reach for `Read` / `Bash` on a question that needs neither.

## Root Cause

`query()` is an async generator that yields a stream of typed messages — `SystemMessage` (init), `AssistantMessage` (one per turn), `UserMessage` (tool results), `ResultMessage` (final). Beginners coming from a request/response HTTP mental model expect one return value, miss that messages are typed, and either print everything (noise) or filter incorrectly (silence). Ports that ship without all four steps (import → iterate → type-check → print) drift into the same defects in every language.

## Detection Signals

This skill applies when:

- The user asks for a "hello world" / "smoke test" / "minimal example" port of the Claude Agent SDK in a language other than the one already shipped (TS or Python)
- A target-language repo has `@anthropic-ai/claude-agent-sdk` or `claude-agent-sdk` installed but no smallest-possible-roundtrip example yet
- An existing port iterates messages but does not check `"result" in message` (TS) / `hasattr(msg, "result")` (Python) — output is noisy or empty
- An existing port omits `allowed_tools` and reads files / runs shell on a no-tools question

## Validation Steps

Before porting, confirm the target language has the four primitives:

1. Read SDK.md §01 (the "Hello world" example) as the reference shape
2. Confirm the target language has an SDK binding (or an HTTP-level fallback against the Messages API) exposing: a `query()` entrypoint, an async-iterable / async-generator result, typed message variants with a terminal `ResultMessage`-shaped record, and a `ClaudeAgentOptions` equivalent for `allowed_tools` / `allowedTools`
3. Confirm the target language has a top-level-await equivalent (Node ≥ 20 ESM, `asyncio.run`, `tokio::main`, etc.) — synchronous languages need an explicit `main()` wrapper
4. Confirm the documented terminal field is `result` on a `ResultMessage` (TS uses `"result" in message`; Python uses `hasattr(msg, "result")`) — reject ports that read `message.content` or `message.text` for the final answer

## Remediation Actions

Port the example by reproducing each numbered step from the reference, in order:

1. **Import `query` and `ClaudeAgentOptions`** — the target language's idiomatic import (`import { query } from "@anthropic-ai/claude-agent-sdk"` in TS, `from claude_agent_sdk import query, ClaudeAgentOptions` in Python)
2. **Pass `allowed_tools=[]`** — the minimal example asks a math question that needs no tools; pinning to the empty list keeps Claude from speculatively reaching for `Read` / `Bash`
3. **Iterate the async generator with `for await` / `async for`** — sequential consumption is mandatory; do not buffer the whole stream first
4. **Type-check each message** — print only the terminal `ResultMessage`'s `result` field (`if ("result" in message)` in TS, `if hasattr(message, "result")` in Python). Do not print every message — that pollutes stdout with init/system payloads
5. **No try/catch yet** — the minimal example deliberately lets failures throw. Robust shutdown belongs in `example-sdk-graceful-shutdown`, not here
6. **No client / session construction** — `query()` is fire-and-forget; the multi-turn session client (`ClaudeSDKClient` in Python) belongs in `example-sdk-multi-turn-session`

## Prevention Guardrails

- Every port directory MUST contain `01-hello-world.<ext>` as the first numbered example before any other example file lands
- The minimal example must pass `allowed_tools: []` / `allowed_tools=[]` — otherwise it is not minimal, it is "hello world with implicit Read/Bash"
- CI smoke step: run the hello-world example with a recorded mock backend (or skip if no `ANTHROPIC_API_KEY`) — it must complete in < 10 s and exit 0
- Reviewer checklist: no `try/catch`, no signal handlers, no streaming print of intermediate messages, no `allowed_tools` other than `[]` in `01-*` — those belong in their own examples

## Cross-Project Application

To find or port this pattern in another SDK / project:

1. Locate the SDK's documented "getting started" page; identify the four primitives (import, iterate, type-check, print)
2. Search the repo for a file matching `01-hello-world.*`, `hello.*`, or `minimal.*` — if absent, scaffold one
3. Check for the four anti-patterns in any existing minimal example: missing terminal-message type check, missing `allowed_tools=[]`, printing every message variant, swallowed errors

## Usage

When invoked with a target language and an output directory:

1. Run **Detection Signals** — confirm the port is wanted and a hello-world doesn't already exist
2. Read SDK.md §01 to lock in the shape
3. For each **Remediation Actions** step, emit the target-language equivalent
4. Apply **Prevention Guardrails** — confirm the new file numbering, naming, and minimality
5. Report findings as: PASS (port written and runs to completion), WARN (port written but prerequisites unverified), or FAIL (target language missing a required primitive)
