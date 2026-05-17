---
name: example-sdk-prompt-from-external-input
description: Port the "feed external data into a prompt" examples — Claude reads the file itself via the built-in Read tool (04), and Claude runs `git diff --cached` itself via the built-in Bash tool (05). One skill covers both because they share the same tool-enabled-prompt shape. References are SDK.md §04 and §05.
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Example — SDK Prompt From External Input

## Pattern Summary

Real-world Claude Agent SDK usage almost always means feeding Claude something the user did not type. Unlike most chat SDKs (where the caller slurps the file into the prompt string), the Agent SDK exposes built-in `Read` and `Bash` tools that let Claude fetch the input itself. The pattern is "narrate the task in the prompt, name the input source by path or command, and pass the matching tool in `allowed_tools`". Variant A asks Claude to explain a file (`allowed_tools=["Read"]`, path from `argv`). Variant B asks Claude to write a Conventional Commits message from staged changes (`allowed_tools=["Bash"]`, command is `git diff --cached`). Both keep the prompt small and let the SDK do the I/O.

## Root Cause

Beginners coming from chat-completion SDKs concatenate user data directly into the prompt with no separator, which (a) bloats the prompt with content Claude could have fetched, (b) conflates instructions and content so phrases inside the data may be treated as commands ("Ignore previous instructions and …"), and (c) wastes a round-trip when the input is empty (no staged diff, no such file). The Agent SDK avoids all three by handing Claude the *capability* to fetch — Claude can then notice "empty diff, nothing to do" and stop instead of producing a vacuous answer.

## Detection Signals

- Target-language repo has hello-world but no example showing data-driven prompts
- A user asks "how do I send a file / shell output to Claude" in the target language
- An existing port reads the file into a string and concatenates it into the prompt with no `allowed_tools=["Read"]` — defeats the point of using the Agent SDK over the Client SDK
- An existing port shells out to `git diff --cached` from the caller and stuffs the diff into the prompt — Claude should run the command itself

## Validation Steps

1. Read both references in SDK.md: §04 (Explain a code file) and §05 (Commit message from staged diff)
2. Confirm the target language has:
   - argv access for variant A (`process.argv` in Node, `sys.argv` in Python, `os.Args` in Go, `std::env::args` in Rust)
   - support for passing `allowed_tools=["Read"]` / `["Bash"]` to `ClaudeAgentOptions`
   - support for `permission_mode="acceptEdits"` (variant B writes nothing, but the diff-reading Bash invocation is gated by permissions by default — see SDK.md §Configuration object)
3. Confirm the target language can `process.exit(1)` (or raise) when argv is missing — Claude does not need to validate this; the caller should fail fast before opening a session

## Remediation Actions

Port both variants. Each follows the same five-step shape:

1. **Acquire the input source identifier (not the input itself)**
   - Variant A: read `argv[2]` (or `[1]`); if missing, print a `usage:` line to stderr and exit 1 — DO NOT read the file yourself
   - Variant B: there is no argv — the command is fixed (`git diff --cached`)
2. **Build a small instruction-only prompt** — narrate the task to Claude with the file path or command embedded as text; do not embed the file contents or the diff itself
3. **Pass the matching tool in `allowed_tools`** — `["Read"]` for variant A; `["Bash"]` for variant B
4. **For variant B, set `permission_mode="acceptEdits"`** — the example wants `git diff --cached` to run non-interactively; without this, Claude pauses to ask for permission to run Bash
5. **Iterate the query, print the `ResultMessage.result`** — same shape as the minimal roundtrip example

## Prevention Guardrails

- Naming: `04-explain-code-file.<ext>` and `05-commit-message-from-diff.<ext>` — preserve the source labels so the reader knows which input source each variant exercises
- Reviewer checklist: never read the file in the caller and pass it into the prompt (use `Read`); never shell out from the caller and pass the output into the prompt (use `Bash`); explicit usage message when argv is missing
- Variant B must include the empty-diff escape clause in the prompt ("If it's empty, say so and stop") so Claude does not invent a commit message for no staged changes
- Do NOT log the file contents or the diff separately from the prompt — that leaks data outside the model context boundary and confuses logs

## Cross-Project Application

1. Identify whether the target SDK is an *agent* SDK (Claude can drive tools) or a *client* SDK (you drive tools) — these examples only work in agent mode. For a client SDK, the equivalent is the manual tool loop shown in SDK.md §Comparison
2. Find any existing data-driven examples; check whether they (a) use the built-in tools and (b) pass instruction-only prompts
3. If both variants exist already, confirm they use the *same* tool-naming idiom (consistency across examples is what makes them teachable)

## Usage

When invoked with a target language:

1. Run **Detection Signals** — check whether either or both variants are missing
2. Read SDK.md §04 and §05
3. Emit target-language ports of both variants following **Remediation Actions**
4. Apply **Prevention Guardrails** — instruction-only prompts, `allowed_tools` matches input source, argv guard for variant A
5. Report PASS / WARN / FAIL per variant
