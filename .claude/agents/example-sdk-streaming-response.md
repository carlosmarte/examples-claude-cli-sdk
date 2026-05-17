---
name: example-sdk-streaming-response
description: Port the streaming-deltas example — iterate the `query()` async generator and print each `AssistantMessage`'s `TextBlock` content as it arrives, without waiting for the terminal `ResultMessage`. Reference is the "03 — Streaming deltas" example in SDK.md.
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Example — SDK Streaming Response

## Pattern Summary

The Claude Agent SDK streams by construction — `query()` is an async generator that yields messages as Claude produces them. Streaming-deltas is just "type-check each yielded message and print as it arrives" rather than "buffer everything until the terminal `ResultMessage`". The example iterates the generator, filters to `AssistantMessage` (TS: `message.type === "assistant"`; Python: `isinstance(msg, AssistantMessage)`), walks the content blocks for `TextBlock` payloads, and writes them to stdout without a trailing newline. A single `\n` is written after the loop completes. The non-obvious part is that there is no separate "streaming flag" to enable — streaming is the default mode of the SDK; the difference is whether the consumer prints incrementally or waits.

## Root Cause

Developers coming from request/response HTTP APIs expect a "streaming: true" flag and a separate event subscription. The Claude Agent SDK has neither — every `query()` is streaming, and consumers opt in by printing as they iterate. Ports that look for a streaming flag and find none either (a) conclude the SDK does not stream and read the terminal `ResultMessage.result` instead (buffering the whole answer), or (b) build a wrapper that re-introduces an event bus that the SDK does not need.

## Detection Signals

- Target-language repo has streaming docs but the example reads only the terminal `ResultMessage.result`
- Existing port introduces a separate event-bus wrapper around `query()` instead of iterating it directly
- Existing port prints chunks but adds `\n` after each block — the output is double-spaced because each `TextBlock` already contains its own line breaks
- Existing port writes a trailing newline before the final loop iteration — output is cut off because the last chunk has been queued behind a flush

## Validation Steps

1. Read SDK.md §03 (the "Streaming deltas" example) as reference — note both the TS `message.type === "assistant"` filter and the Python `isinstance(msg, AssistantMessage)` filter
2. Confirm the target-language SDK exposes:
   - A `query()` (or equivalent) returning an async iterable
   - Typed message variants including an `AssistantMessage` with a `content` array of typed blocks
   - A `TextBlock`-shaped variant carrying a `text` field
3. Confirm the target language has an unbuffered stdout write primitive (`process.stdout.write` in Node, `sys.stdout.write` + `sys.stdout.flush()` in Python, `print!` + flush in Rust)

## Remediation Actions

Port the dual-loop shape:

1. **No streaming flag** — there is none; `query()` already streams. Reject any PR that adds a `streaming: true` option
2. **Outer loop iterates messages** — `for await (const message of query(...))` (TS) / `async for msg in query(...)` (Python)
3. **Type-check on assistant message** — only act on `AssistantMessage` variants; ignore `SystemMessage` (init banner) and `ResultMessage` (you do not need its `result` in the streaming variant — you already printed everything)
4. **Inner loop walks content blocks** — `AssistantMessage.content` is an array of typed blocks; filter to `TextBlock` and write the `text` field
5. **Unbuffered write** — `process.stdout.write(block.text)` in TS (no `console.log`, which adds a newline); `sys.stdout.write(block.text)` + `sys.stdout.flush()` in Python
6. **Single trailing newline after the outer loop** — exactly one, not per message, not per block

## Prevention Guardrails

- Naming: `03-streaming-deltas.<ext>` — third numbered example
- Reviewer checklist: no `streaming: true` flag (the SDK does not have one); no `console.log` or `print` inside the inner loop (they add newlines); no read of `ResultMessage.result` in this example — that is the non-streaming variant
- Smoke test: pipe stdout through a "saw at least 2 separate writes within 1 s of each other" detector; a buffered (non-streaming) implementation would arrive as one block
- If the target language has both a buffered terminal-result variant and a streaming variant, ship them as separate numbered examples (`01-*` and `03-*`) so the reader sees the contrast

## Cross-Project Application

1. Find the target SDK's `query()` (or equivalent) return shape — async iterator vs. event emitter vs. promise. The async-iterator shape is the canonical Claude Agent SDK form
2. Identify the typed-message variants — `AssistantMessage`, `TextBlock`, `ResultMessage` — and map them to the target language's idiom
3. Confirm there is no proprietary "streaming flag" in the target SDK; if one exists, the port has accidentally targeted a different SDK (e.g. the Anthropic Client SDK, not the Agent SDK)

## Usage

When invoked with a target language:

1. Run **Detection Signals**
2. Read SDK.md §03
3. Emit a target-language port following **Remediation Actions** — outer loop, type filter, inner block loop, unbuffered write
4. Apply **Prevention Guardrails** — no streaming flag, single trailing newline, type-check before write
5. Report PASS / WARN / FAIL
