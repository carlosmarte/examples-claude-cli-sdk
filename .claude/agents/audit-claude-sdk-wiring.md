---
name: audit-claude-sdk-wiring
description: Audits an existing @anthropic-ai/claude-agent-sdk (or claude-agent-sdk Python) integration for the canonical correctness checks — missing ResultMessage filter (reading message.content as if it were the final answer), missing AbortController wiring (Ctrl-C hangs), permission_mode left at default in scripted contexts, ClaudeSDKClient used outside async with, CJS/ESM mismatch, missing ANTHROPIC_API_KEY check, multi-handler client fan-out — and emits a per-file PASS / WARN / FAIL report with remediation patches.
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Audit Claude SDK Wiring

## Pattern Summary

A repo has already adopted `@anthropic-ai/claude-agent-sdk` (TS) or `claude-agent-sdk` (Python) but the integration is suspected of correctness defects: the caller reads `message.content` or `message.text` instead of filtering on `ResultMessage.result` and gets silent undefined / empty answers; `ClaudeSDKClient` is constructed without `async with` so disconnect never runs on exception; long-running queries have no `AbortController`/`interrupt()` path so Ctrl-C hangs; `permission_mode` is left at the default `"default"` in a scripted context that needs `"acceptEdits"` or `"bypassPermissions"` and the script blocks forever waiting on a prompt that nobody will answer; the host is CJS while the SDK is ESM-only. This skill runs each check, classifies findings, and emits remediation patches.

## Root Cause

The SDK's surface is small but its failure modes are quiet. None of these defects throw at integration time:

- Reading `message.content` for the final answer returns the per-turn assistant blocks (which may be an array of typed blocks, not a string) — the caller often logs `[object Object]` or `undefined` and chases ghosts. The correct path is to filter for `ResultMessage` and read `result`
- `ClaudeSDKClient(...)` constructed without `async with` (Python) silently never calls `disconnect()` on exception — the underlying `claude` subprocess leaks
- A long-running query with no abort path hangs indefinitely on Ctrl-C until the OS kills the parent
- `permission_mode="default"` in a non-interactive script causes the SDK to pause for a Y/n that nobody will answer — the process appears wedged
- CJS hosts get an `ERR_REQUIRE_ESM` only when the import line first executes — often inside a route handler that's never hit in unit tests

Because none of these are loud, they survive PR review and only surface in production or under Ctrl-C. A standing audit that runs each check is the cheapest backstop.

## Detection Signals

Run these greps over the target repo (excluding `node_modules` / `.venv` / `site-packages`):

- `grep -rIn -E "(message|msg)\.content\b" --include='*.mjs' --include='*.js' --include='*.ts' --include='*.py'` — likely a misread of the message shape; the correct path is to filter `ResultMessage` (TS: `"result" in message`; Python: `hasattr(msg, "result")`) and read `result` for the final answer, OR to walk `AssistantMessage.content` for typed blocks for streaming
- `grep -rIn "ClaudeSDKClient(" --include='*.py'` — every hit must be inside an `async with ClaudeSDKClient(...) as client:` block OR matched by an explicit `await client.disconnect()` on every path
- `grep -rIn -E "(query|ClaudeSDKClient)" --include='*.mjs' --include='*.js' --include='*.ts' --include='*.py'` paired with absence of `AbortController` / `client.interrupt(` / `add_signal_handler` — long-running call with no abort path
- `grep -rIn "permission_mode" --include='*.py'` and `grep -rIn "permissionMode" --include='*.mjs' --include='*.js' --include='*.ts'` — confirm `"acceptEdits"` or `"bypassPermissions"` in scripted contexts; default `"default"` in a non-interactive script is a hang risk
- `grep -rIn "require(['\"]@anthropic-ai/claude-agent-sdk['\"])" --include='*.js' --include='*.cjs'` — the SDK is ESM; CJS `require()` will fail
- `grep -rIn "@anthropic-ai/claude-agent-sdk" package.json` while `grep -rIn '"type"' package.json` does NOT show `"module"` and the importing files are `.js` (not `.mjs`) — likely CJS/ESM mismatch
- `grep -rIln -E "(query|ClaudeSDKClient)" --include='*.mjs' --include='*.js' --include='*.ts' --include='*.py'` count > 1 distinct module — possible call-site fan-out (handler-per-handler integration instead of a single `lib/claude.*`)
- `grep -rIn "ANTHROPIC_API_KEY\|CLAUDE_CODE_USE_BEDROCK\|CLAUDE_CODE_USE_VERTEX" .` — at least one boot path must check the credential env or document it; absent → silent failure on first call

## Validation Steps

For each signal, confirm the defect:

1. **ResultMessage filter.** For each `message.content` read in a context that looks like "final answer" (top-level print, return from a helper), confirm the surrounding loop iterates `query()` messages and that no `"result" in message` / `hasattr(msg, "result")` check is present. Mismatch → FAIL ("reads per-turn content as if it were the final answer")
2. **`async with` accounting.** For each Python file with `ClaudeSDKClient(`, grep the same file for `async with` on the same line / next line. Constructions without `async with` AND without an explicit `await client.disconnect()` on every code path (including the `except` branch) → FAIL
3. **Abort path.** For each `query(` or `client.query(` call site with a non-trivial prompt (anything that's not a constant string < 100 chars), confirm there's an `AbortController` passed via `options.abortController` (TS) or a `client.interrupt()` wired to a signal handler (Python). Absent → WARN ("Ctrl-C will hang until OS kills parent")
4. **Permission mode.** For each script / handler that uses `allowed_tools` containing `Bash` / `Write` / `Edit`, confirm `permission_mode` is `"acceptEdits"` or `"bypassPermissions"` (or that the script is genuinely interactive). Default `"default"` in a non-interactive context → FAIL ("script will hang on permission prompt")
5. **CJS/ESM.** If `package.json` has `@anthropic-ai/claude-agent-sdk` but `"type": "module"` is absent and the importer is `.js` rather than `.mjs`, run `node -e "require('@anthropic-ai/claude-agent-sdk')"` from the repo root. Throws `ERR_REQUIRE_ESM` → FAIL
6. **Credential env.** Check whether any boot-time path either reads `ANTHROPIC_API_KEY` (or `CLAUDE_CODE_USE_BEDROCK=1` / `CLAUDE_CODE_USE_VERTEX=1`) or documents it as a prerequisite in README. Absent → WARN ("first SDK call will fail with a credential error")
7. **Call-site fan-out.** Count distinct files containing `query(` or `ClaudeSDKClient(`. > 1 → WARN ("each handler reinvents message filtering; consider centralizing in `lib/claude.mjs` per `wire-claude-sdk-into-node-app`")
8. **Idempotent shutdown.** Search for SIGINT/SIGTERM handlers; confirm they call `controller.abort()` (TS) or `client.interrupt()` (Python) and survive being invoked twice (e.g. SIGINT during shutdown). Missing → WARN

## Remediation Actions

For each confirmed defect:

1. **FAIL: `message.content` read as final answer** — change the message loop to either (a) filter on `ResultMessage` and read `result` for the buffered shape, or (b) filter on `AssistantMessage` and walk `content` for `TextBlock` for the streaming shape. Pick based on what the caller actually wants. Add a unit test that asserts the return is `string` (not `undefined`, not an object) for a known-good prompt
2. **FAIL: `ClaudeSDKClient` without `async with`** — wrap in `async with ClaudeSDKClient() as client:` on every call site. If the client must outlive a single block (rare), wrap in `try/finally` with `await client.disconnect()` in the `finally`
3. **FAIL: scripted call with default `permission_mode`** — set `permission_mode="acceptEdits"` (autonomous file edits / Bash) or `"bypassPermissions"` (CI / sandboxed). Document the choice in a comment so the reviewer knows it was deliberate
4. **FAIL: CJS/ESM mismatch** — set `"type": "module"` in `package.json` and rename `.js` importers to `.mjs` (or leave them `.js` since type:module makes them ESM). If the host *must* stay CJS, hide the SDK behind a dynamic `import()` inside an `async` boundary
5. **WARN: missing abort path** — construct an `AbortController` (TS) or wire `loop.add_signal_handler(SIGINT, ...client.interrupt())` (Python) before the call. For long-running queries this is mandatory; for sub-second prompts it is optional
6. **WARN: missing credential env** — add a boot-time `assert ANTHROPIC_API_KEY` (or document Bedrock/Vertex), and add a Setup section to README
7. **WARN: call-site fan-out** — invoke `wire-claude-sdk-into-node-app` to consolidate into `lib/claude.mjs`
8. **WARN: non-idempotent shutdown** — guard `abort()` / `interrupt()` with a `stopped` boolean so double-SIGINT during shutdown doesn't throw

## Prevention Guardrails

- ESLint custom rule (or grep-based pre-commit hook): in any file that imports from `@anthropic-ai/claude-agent-sdk`, any `message.content` read must be paired with a same-file `message.type === "assistant"` check (the block-walker case)
- ESLint / lint rule: any `query(` call site whose prompt is non-trivial must include `abortController` in its options
- Python lint rule (or grep): every `ClaudeSDKClient(` must be on a line that starts with or follows `async with ` — anything else is a finding
- TypeScript users: declare the return type of any helper as `string` (the buffered shape) or `AsyncIterable<string>` (the streaming shape) and let `tsc` reject `undefined` returns from helpers that forget the `ResultMessage` filter
- CI step: `node -e "import('@anthropic-ai/claude-agent-sdk').then(() => process.exit(0))"` to assert the package loads under the host's `package.json` settings before running any tests
- README must document the `ANTHROPIC_API_KEY` (or alternate credential) prerequisite; CI must export it (from a secret) before running tests that exercise the SDK

## Cross-Project Application

To assess any project for this audit:

1. Confirm `@anthropic-ai/claude-agent-sdk` or `claude-agent-sdk` is in the manifest. Absent → not in scope (use `scaffold-claude-sdk-integration` or `wire-claude-sdk-into-node-app`)
2. Walk every detection grep; tally hits per file; classify each per the validation steps
3. For polyglot monorepos, scope the audit to both the JS/TS and Python workspaces (the Agent SDK is published in both) — Go / Rust / Swift siblings won't be using it
4. For server frameworks (Express, Fastify, Hono, FastAPI), additionally check that the framework's `onClose` / shutdown hook calls `abort()` on any in-flight `AbortController`. The framework will exit before the SDK's request finishes otherwise
5. For test suites, ensure the SDK is mocked at the module boundary — calling the real SDK in unit tests means tests fail without `ANTHROPIC_API_KEY` and burn quota

## Usage

When invoked against a target project:

1. Run all **Detection Signals** greps and tally per-file hits
2. For each hit, execute the matching **Validation Step** to confirm or rule out
3. For each confirmed defect, apply the matching **Remediation Action** (or recommend it, if the user wants a report-only pass)
4. Recommend applicable **Prevention Guardrails** for any FAIL/WARN that landed
5. Report findings as a per-file table:
   - **PASS** — file imports the SDK correctly, `ResultMessage` filter present, `async with` used, abort wired, permission mode appropriate
   - **WARN** — non-blocking issues (missing abort path, call-site fan-out, missing credential env doc, non-idempotent shutdown)
   - **FAIL** — confirmed defects (wrong message-shape read, `ClaudeSDKClient` without `async with`, scripted default permission, CJS/ESM mismatch)
   Include `path:lineno` evidence for every finding so the user can navigate directly
