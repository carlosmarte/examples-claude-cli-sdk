---
name: example-sdk-multi-turn-session
description: Port the multi-turn conversation example — one session, sequential prompts where later turns build on earlier answers. Reference is the "02 — Multi-turn conversation" example in SDK.md (ClaudeSDKClient in Python, async-iterable prompt in TS).
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Example — SDK Multi-Turn Session

## Pattern Summary

A single Claude Agent SDK session is reused across N sequential prompts so prior turns remain in context and later prompts can refer to earlier answers ("Now write a function for that", "Add a memoized version below the first one"). In Python the shape is `async with ClaudeSDKClient() as client: for prompt in turns: await client.query(prompt); async for msg in client.receive_response(): ...`. In TS the shape is an async-iterable `prompt` passed to `query({ prompt: prompts() })`. Both keep conversation history without the caller having to thread it manually.

## Root Cause

Stateless HTTP APIs train developers to think every request is independent. The Claude Agent SDK inverts this expectation: a `ClaudeSDKClient` (Python) or a single `query()` driven by an async-iterable prompt source (TS) accumulates history, while two separate `query()` calls see zero shared context unless one passes `resume=<session_id>` to the second. Ports that ignore this distinction either (a) call `query()` per turn and silently lose context, or (b) manually concatenate history into each prompt when the SDK already tracks it.

## Detection Signals

- Target-language repo has `01-hello-world` but no follow-up showing session reuse
- An existing port loops over prompts but calls `query()` per iteration (each call is a fresh session)
- An existing port uses `ClaudeSDKClient` but opens a new one per turn (defeats the `async with` lifetime)
- A user asks "how do I make Claude remember the previous answer" in the target language

## Validation Steps

1. Read SDK.md §02 (the "Multi-turn conversation" example) as reference — note both the TS async-iterable form and the Python `ClaudeSDKClient` form
2. Confirm the target-language SDK supports either: a long-lived client with a `query()` method that can be called multiple times AND a `receive_response()` async iterator (Python shape), OR a `query()` entrypoint that accepts an async-iterable prompt source (TS shape)
3. Confirm `await`/`async` semantics in the target language allow a sequential for-loop over prompts (not parallel — sequence matters for turn ordering)

## Remediation Actions

Port by reproducing:

1. **One client (Python) or one async-iterable prompt source (TS), constructed outside the loop** — in Python wrap in `async with ClaudeSDKClient() as client`; in TS define `async function* prompts() { yield { type: "user", message: { role: "user", content: "..." } }; ... }`
2. **A list of related prompts** — at least three turns where turn N references the answer from turn N−1 (the reference uses Fibonacci description → implementation → memoized variant)
3. **Sequential await in a loop** — Python: `for prompt in turns: await client.query(prompt); async for msg in client.receive_response(): ...`. TS: yield each prompt sequentially from the generator. Do NOT use `Promise.all` / `asyncio.gather` / parallel constructs; parallelism breaks turn ordering and conversation context
4. **Print each prompt + response together** — the reference prefixes prompts with `>>>` so the output shows the conversational arc
5. **In Python, rely on `async with` for cleanup** — no explicit `disconnect()` needed inside the block. In TS, the generator finishing closes the stream

## Prevention Guardrails

- Naming: `02-multi-turn-conversation.<ext>` — second numbered example, after hello-world
- Reviewer checklist: zero `query(` calls inside the Python loop (must be `client.query`); zero `new ClaudeSDKClient` calls inside the loop; zero parallel-await constructs; at least one prompt referring to a prior answer to prove context retention
- A test that compares the third response against a sentinel from the first answer can detect lost-context regressions
- The TS variant's async-generator must `yield` not `return` — returning ends the conversation after the first prompt

## Cross-Project Application

1. Search the target SDK's docs for "session", "client", "conversation", or "resume" — note the documented stateful unit
2. Find any existing port loop; verify it opens the session once and reuses it
3. Look for evidence the example exercises multi-turn (prompts that semantically depend on prior turns), not just N independent queries

## Usage

When invoked with a target language:

1. Run **Detection Signals**
2. Read SDK.md §02
3. Emit a target-language port following **Remediation Actions** step-for-step (pick the client-with-loop shape if the language has a context-manager idiom; pick the async-iterable-prompt shape if it has generator support)
4. Apply **Prevention Guardrails** — sequential loop, single session, prompts that depend on prior turns
5. Report PASS / WARN / FAIL with evidence
