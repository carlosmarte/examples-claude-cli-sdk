---
name: wire-claude-sdk-into-node-app
description: Detects an existing Node app that needs to call Claude programmatically and wires in @anthropic-ai/claude-agent-sdk via a single canonical entrypoint module (lib/claude.mjs) with a sendPrompt() helper, ESM normalization, ANTHROPIC_API_KEY check, and graceful shutdown — instead of letting handlers reinvent query/client lifecycle inline.
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Wire Claude SDK Into Node App

## Pattern Summary

An existing Node app (CLI, server, worker, script collection) needs to call Claude but has no integration yet, or has it scattered across handlers that each call `query()` or instantiate `ClaudeSDKClient` directly, forget to filter on `ResultMessage`, and parse `message.content` differently. This skill wires the SDK in once — a single `lib/claude.mjs` module that owns the SDK import, exposes a `sendPrompt(prompt, opts)` helper plus an optional `streamPrompt(prompt, onChunk, opts)` helper, and is the only place that imports `@anthropic-ai/claude-agent-sdk`. Handlers consume the helpers; message-type filtering, default `allowed_tools`, and abort-controller wiring become invariants instead of per-handler choices.

## Root Cause

`@anthropic-ai/claude-agent-sdk` looks like a stateless function library on first read, but it bundles a Claude Code binary and `query()` returns an async iterator of typed messages. Every inlined call site has to filter the message stream correctly, pick a sane `allowed_tools` default, and decide whether to use the buffered (`ResultMessage.result`) or streaming (per-`AssistantMessage` `TextBlock`) shape. When integration is inlined per handler, you get N copies of message filtering — usually with at least one written as `message.content` or `message.text` and silently broken. Centralizing into one module with two well-shaped helpers (one buffered, one streaming) makes the surface auditable.

## Detection Signals

This skill applies when the target repo shows:

- A `package.json` with handlers, routes, or commands but no `@anthropic-ai/claude-agent-sdk` dependency, paired with prose, comments, or issues mentioning Claude integration as planned/needed
- Multiple files containing `import { query }` from `@anthropic-ai/claude-agent-sdk` (or `ClaudeSDKClient`) with no shared module — i.e. ad-hoc per handler
- A `package.json` without `"type": "module"` while the planned integration uses ESM-only imports (the SDK is published as ESM)
- A `lib/`, `src/`, or `internal/` directory with utility modules but no `claude.*` entrypoint among them
- README or PR description naming Claude / Anthropic but no `import` of the SDK anywhere

## Validation Steps

Before wiring, characterize the host app:

1. `cat package.json | grep -E '"type"|"engines"|claude-agent-sdk'` — confirm ESM stance and whether the dep is already present
2. `grep -rIn -E "(query|ClaudeSDKClient)" --include='*.mjs' --include='*.js' --include='*.ts' . | grep -v node_modules` — count call sites. Zero → fresh wire-in. Multiple → consolidate into one module
3. `find . -type d \( -name lib -o -name src -o -name internal \) -not -path './node_modules/*'` — pick the canonical module directory
4. `[ -n "$ANTHROPIC_API_KEY" ] || echo "missing"` — confirm the API-key env is set; if missing, the integration cannot be smoke-tested, so document the env requirement in the host README
5. `node --version` — confirm Node ≥ 20 (top-level `await` and stable ESM)
6. `grep -rIn "process.on('SIGINT'" .` — check whether the host already has a shutdown lane to hook into

## Remediation Actions

When wiring is confirmed needed, install the dep and add one canonical module:

1. **Add the dependency**: `npm install @anthropic-ai/claude-agent-sdk`. If the project is CJS-only, switch `package.json` to `"type": "module"` (or namespace the new module as `.mjs` and load it with dynamic `import()` from CJS callers — prefer the former)
2. **Create `lib/claude.mjs`** (or `src/claude.mjs`) as the *only* file that imports from `@anthropic-ai/claude-agent-sdk`. Export:
   - `sendPrompt(prompt, { model = "claude-sonnet-4-6", allowedTools = [], permissionMode, abortController } = {})` — calls `query()` with the assembled options, iterates the messages, returns the `ResultMessage.result` string. Throws if no `ResultMessage` arrives (transport failure)
   - `streamPrompt(prompt, onChunk, { model, allowedTools = [], permissionMode, abortController } = {})` — same shape but iterates `AssistantMessage` content blocks and calls `onChunk(text)` for each `TextBlock`. Resolves when the loop ends
   - `getAbortController()` — helper that constructs an `AbortController` and pre-wires it to SIGINT/SIGTERM idempotently; returns the controller so the caller can pass `controller.signal` (via the options) and/or call `.abort()` manually
3. **Hook shutdown into the host's existing lifecycle**: if the host has a SIGINT/SIGTERM handler, add a call that aborts any outstanding `AbortController` instances. If the host has none, install handlers that abort and exit
4. **Migrate any existing inline `query(` / `ClaudeSDKClient(` call sites** to import `sendPrompt` / `streamPrompt` from `lib/claude.mjs`. Delete the inline construction and inline message-loop code
5. **Add a smoke script** `scripts/claude-smoke.mjs` that calls `sendPrompt("ping")` and prints the result — wired as `npm run claude:smoke` — so developers can verify their `ANTHROPIC_API_KEY` before debugging handler code
6. **Document the prereq** in README: install the SDK, set `ANTHROPIC_API_KEY` (or the Bedrock/Vertex envs), then `npm install`. Link `https://code.claude.com/docs/en/agent-sdk/`

## Prevention Guardrails

- Lint rule (or review checklist): `import {...} from "@anthropic-ai/claude-agent-sdk"` is allowed in exactly one file (`lib/claude.mjs`). Anywhere else is a finding
- Every entrypoint that imports `sendPrompt` / `streamPrompt` must register a shutdown hook (process exit / SIGINT / framework `onClose`). Audit by grepping for the helper names and confirming each importing module is reachable from a shutdown lane
- The `sendPrompt` helper must filter on `ResultMessage` (TS: `"result" in message`) — never read `message.content` or `message.text` for the final answer. Add a unit test that asserts the return type is `string`, not `undefined`, for known-good prompts
- The `streamPrompt` helper must check `message.type === "assistant"` and walk `content` for `block.type === "text"` — anything else is a wrong message variant
- The default `allowedTools = []` keeps `sendPrompt` deterministic for non-tool-needing prompts; handlers that need `Read` / `Bash` / `Edit` must pass them explicitly
- Pin `"engines": { "node": ">=20" }` so CJS-targeted forks fail loudly instead of half-importing the ESM-only SDK

## Cross-Project Application

To assess whether another Node project needs this skill applied:

1. `grep -rIn "@anthropic-ai/claude-agent-sdk" package.json` — present → check whether call sites are centralized
2. `grep -rIn -E "(query|ClaudeSDKClient)" --include='*.mjs' --include='*.js' --include='*.ts' . | grep -v node_modules | wc -l` — > 1 distinct file → consolidation candidate
3. `grep -rIn "ResultMessage" .` — if absent in a repo that *does* import `query`, the message-filtering convention is missing
4. Check the framework: Express, Fastify, Hono, Yargs/Commander CLIs, and worker scripts each have a different idiomatic shutdown hook — wire abort/SIGINT into the right one. For request-scoped frameworks, prefer per-request `AbortController` over a singleton
5. If the host is a long-running server, prefer one shared `streamPrompt` per request; if it's a one-shot CLI invocation, prefer `sendPrompt` + `process.exit(0)` after the result is printed

## Usage

When invoked against a target Node project:

1. Run the **Detection Signals** checks
2. For each signal that fires, execute the **Validation Steps** to characterize the host (ESM/CJS, framework, existing shutdown hooks, call-site count)
3. Apply **Remediation Actions** in order — dep install, `lib/claude.mjs` write, lifecycle hook, migration of inline call sites, smoke script, README update
4. Recommend applicable **Prevention Guardrails** (single-import rule, ResultMessage filter, default `allowedTools: []`, engines pin)
5. Report findings as: PASS (already centralized — refer to `audit-claude-sdk-wiring` for correctness), WARN (host detected but prerequisites missing — list blockers), or FAIL (wired in, list files added/modified, list inline call sites migrated)
