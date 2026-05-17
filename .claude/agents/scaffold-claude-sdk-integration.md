---
name: scaffold-claude-sdk-integration
description: Greenfield scaffold of a Node ESM (or Python) project that integrates with @anthropic-ai/claude-agent-sdk (or claude-agent-sdk) — package manifest, examples/, README, and the six canonical usage patterns (hello, multi-turn, streaming, file-explainer, commit-message, graceful-shutdown).
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Scaffold Claude SDK Integration

## Pattern Summary

A repo wants to call Claude programmatically via the Agent SDK but has no wiring at all — no `@anthropic-ai/claude-agent-sdk` (TS) or `claude-agent-sdk` (Python) dependency, no examples, no docs. Without a canonical starting layout, every consumer reinvents the same six patterns (hello-world, multi-turn, streaming, file-explainer, commit-message-from-diff, graceful-shutdown), usually getting one or two of them wrong (e.g. omitting `allowed_tools=[]` from the minimal example, reading `message.content` instead of filtering on the terminal `ResultMessage.result`, or forgetting `async with` on `ClaudeSDKClient`). This skill emits a known-good greenfield layout in one shot.

## Root Cause

The Claude Agent SDK is thin and ergonomic, but it depends on either (a) the bundled native Claude Code binary (TS — installed as an optional dependency of the npm package) or (b) the `claude` binary on `PATH` (Python — installed separately), plus an `ANTHROPIC_API_KEY` (or the equivalent Bedrock / Vertex env). New projects that skip either prerequisite (CJS-only `package.json`, missing `claude --version`, no API key check, ad-hoc one-off scripts) hit the same class of failures: subprocess-leak on uncaught throws (Python), `import` syntax errors on CJS hosts (TS), and `ResultMessage.result` read as `message.content`. Scaffolding all six canonical patterns up front establishes the conventions before the first real handler is written.

## Detection Signals

This skill applies when the target repo:

- Has no `@anthropic-ai/claude-agent-sdk` (TS) or `claude-agent-sdk` (Python) entry in any manifest
- Has no `examples/` directory referencing `query` or `ClaudeSDKClient`
- Mentions Claude / Anthropic in `README.md` / issues / PR descriptions but contains no actual SDK calls
- Is empty or contains only a stub `README.md` plus `.git/`

## Validation Steps

Before scaffolding, confirm greenfield state and prerequisites:

1. `git ls-files | head` — confirm the repo is empty or stub-only
2. `grep -rIn "claude-agent-sdk" --include='package.json' --include='pyproject.toml' --include='requirements*.txt' .` — must return zero matches
3. `grep -rIn -E "(from claude_agent_sdk|@anthropic-ai/claude-agent-sdk)" --include='*.mjs' --include='*.js' --include='*.ts' --include='*.py' .` — must return zero matches
4. `command -v claude && claude --version` — confirm the Claude Code binary is installed and on `PATH` (warn if not; the TS SDK ships its own binary but the Python SDK shells out, so this affects Python ports)
5. `[ -n "$ANTHROPIC_API_KEY" ] || echo "missing"` — warn if unset; the SDK will refuse on first call without it
6. `node --version` (Node target) — confirm Node ≥ 20 for top-level `await`; OR `python3 --version` (Python target) — confirm Python ≥ 3.10

## Remediation Actions

When greenfield is confirmed, scaffold the canonical layout (Node ESM shown; mirror as Python with `pyproject.toml` + `examples/` `.py` files):

1. **`package.json`** — `"type": "module"`, `"engines": { "node": ">=20" }`, `"@anthropic-ai/claude-agent-sdk": "*"` dep, one `ex:*` script per example
2. **`examples/01-hello-world.mjs`** — minimal `query({ prompt: "What is 2 + 2?", options: { allowedTools: [] } })` with the `for await` loop and the `"result" in message` check (per SDK.md §01)
3. **`examples/02-multi-turn-conversation.mjs`** — async-iterable prompt generator yielding three related Fibonacci prompts; single `query()` call (per SDK.md §02)
4. **`examples/03-streaming-deltas.mjs`** — iterate `query()`, filter `message.type === "assistant"`, walk `content`, `process.stdout.write(block.text)` for each `TextBlock`; single trailing newline after the loop (per SDK.md §03)
5. **`examples/04-explain-code-file.mjs`** — `process.argv[2]` path → instruction-only prompt → `allowedTools: ["Read"]` (per SDK.md §04)
6. **`examples/05-commit-message-from-diff.mjs`** — instruction-only prompt that tells Claude to run `git diff --cached` itself; `allowedTools: ["Bash"]`, `permissionMode: "acceptEdits"` (per SDK.md §05)
7. **`examples/06-graceful-shutdown.mjs`** — `AbortController` wired to SIGINT/SIGTERM, `try/catch` that filters `AbortError` (per SDK.md §06)
8. **`README.md`** — table of examples, setup instructions (install via npm/pip, set `ANTHROPIC_API_KEY`), the documented API surface, the message-type table, and a link to `https://code.claude.com/docs/en/agent-sdk/`

## Prevention Guardrails

- Pin `"engines": { "node": ">=20" }` in `package.json` so CJS-only consumers are flagged early (for Python: pin `requires-python = ">=3.10"` in `pyproject.toml`)
- Set `"type": "module"` so all `.js` files are ESM by default; use `.mjs` for unambiguity
- Every example that uses `ClaudeSDKClient` (Python) must do so inside `async with` — make this a review checklist item
- Every example with no tool-use must pass `allowed_tools=[]` / `allowedTools: []` so Claude does not speculatively reach for `Read` / `Bash`
- README must link `https://code.claude.com/docs/en/agent-sdk/` so future readers can verify the API surface against the canonical doc
- Prefer top-level `await` (Node ≥ 20) / `asyncio.run(main())` over wrapping every example in nested closures — fewer footguns, simpler reading

## Cross-Project Application

To assess whether another project should adopt this scaffold:

1. Look for manifest dependencies on `@anthropic-ai/claude-agent-sdk` / `claude-agent-sdk`. Absent → candidate for scaffold. Present → switch to `wire-claude-sdk-into-node-app` or `audit-claude-sdk-wiring`
2. Check for any `*.{mjs,js,ts,py}` file importing `query`, `ClaudeSDKClient`, or `ClaudeAgentOptions`. Zero hits → greenfield
3. Confirm the repo's runtime: TS SDK requires Node ≥ 18 (≥ 20 for top-level await); Python SDK requires Python ≥ 3.10. If the project is Go / Rust / Swift, this skill does not apply — the Agent SDK is not currently published in those languages
4. If `claude --version` fails on the developer machine (relevant for the Python SDK), add a Setup section in the README that links to the Claude Code install docs before scaffolding examples that depend on it

## Usage

When invoked against a target project:

1. Run the **Detection Signals** checks against the target
2. For each signal that fires, execute the **Validation Steps**
3. If greenfield is confirmed, apply **Remediation Actions** to write the eight files
4. Recommend applicable **Prevention Guardrails** (engines pin, type:module, `async with` checklist, `allowed_tools=[]` for minimal)
5. Report findings as: PASS (already wired — skill does not apply), WARN (partial wiring — defer to `wire-claude-sdk-into-node-app`), or FAIL (greenfield — scaffold applied, list files written)
