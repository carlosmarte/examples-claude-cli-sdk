---
name: example-credential-cache-scanner
description: Port the read-only Anthropic / Claude credential scanner that walks documented cache locations and env vars, redacts findings by default, and supports `--show` and `--json` flags. Covers ANTHROPIC_API_KEY, AWS Bedrock creds, Google Vertex creds, and the Claude Code config / session caches. Use the sibling reference twins (bash, Node, Python) as the parity contract for any further language.
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Example — Credential Cache Scanner

## Pattern Summary

A diagnostic CLI that, given no input, walks every documented cache location the Claude Code CLI / Claude Agent SDK / Bedrock / Vertex transports are known to write to (plus the relevant env vars), and prints any key-shaped or token-keyed values it finds — redacted by default, with explicit `--show` and `--json` opt-outs. The script is read-only: it does not write, network, or modify any file. The redaction format (`first8…last4`, with full length) is enough to identify a credential without leaking it. The scanner must stay in parity across language twins if more than one ships.

## Root Cause

When a user says "Claude suddenly doesn't authenticate," there are seven likely culprits (env shadowing by `ANTHROPIC_API_KEY` in a parent shell, stale Claude Code config, wrong Bedrock profile, expired AWS session token, missing Vertex service-account, Vertex env present without `CLAUDE_CODE_USE_VERTEX=1`, wrong CLI version) and no one tool surfaces them at once. A read-only scanner across the documented surfaces gives the operator a one-shot diagnostic that distinguishes "no credential anywhere" (need to set one) from "credential present but wrong provider selected" (one of several specific Anthropic / Bedrock / Vertex gotchas the docs cover). Without it, debugging is whack-a-mole.

## Detection Signals

- Target-language repo has SDK examples but no diagnostic / scanner tool
- A user asks "why is auth failing" or "where is my Anthropic key stored" in the target language
- An existing scanner walks only one location (only env vars, or only `~/.config/claude/`) — incomplete
- An existing scanner prints raw keys by default — leakage risk
- The reference repo gains a language port that diverges from the bash/Node/Python parity contract

## Validation Steps

1. Read all reference implementations to establish the parity contract (each shipped twin in this repo's `examples/<lang>/auth/scan-credentials.*`); if none exist yet, this scanner port is the canonical reference
2. Confirm the target language has:
   - Recursive directory walk with stat (`readdirSync withFileTypes`, `os.walk`, `filepath.Walk`, `std::fs::read_dir`)
   - File-size check + binary detection (NUL-byte heuristic in first 4 KB suffices)
   - Regex engine with named groups OR simple groups for key shapes
   - JSON parse (for structured detection) AND a regex fallback (for malformed/embedded JSON)
   - Argv parse for `--show` and `--json` flags

## Remediation Actions

Port by reproducing the same nine-section structure:

1. **Argv parsing** — three flags: default (redacted text), `--show` (raw keys, DANGEROUS), `--json` (one JSON object per line for `jq` / parsing)
2. **Candidate location list** — build in this order:
   - `$CLAUDE_CONFIG_DIR` → `~/.claude/` (Claude Code config + session state)
   - `$ANTHROPIC_CONFIG_DIR` → `~/.config/anthropic/`
   - `~/.config/claude/`
   - `~/.aws/credentials` and `~/.aws/config` (Bedrock path)
   - `$GOOGLE_APPLICATION_CREDENTIALS` → the service-account JSON path (Vertex)
   - `~/.config/gcloud/application_default_credentials.json` (Vertex fallback)
   - `~/.netrc` (some HTTPS-proxy setups leak the Anthropic host here)
3. **Env-var allowlist** — the canonical set:
   - `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BEDROCK_BASE_URL`, `ANTHROPIC_VERTEX_BASE_URL`
   - `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`
   - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`, `AWS_PROFILE`, `AWS_REGION`
   - `GOOGLE_APPLICATION_CREDENTIALS`, `GOOGLE_CLOUD_PROJECT`, `CLOUDSDK_CORE_PROJECT`, `VERTEX_REGION`
4. **Skip filter** — extension blocklist (`.db .wasm .so .dylib .a .zip .gz .png .jpg .jpeg .ico .pdf .bin`) and a max size (1 MB)
5. **Binary detection** — NUL byte in first 4 KB → skip
6. **Key-shape regex** — `sk-ant-[a-z]{3,5}[0-9]{2}-[A-Za-z0-9_-]{80,}` (Anthropic API keys) and `AKIA[0-9A-Z]{16}` (AWS access key ID — Bedrock path); the AWS secret has no fixed prefix, so it is caught via the JSON/key-name pass
7. **Key-name match for JSON/YAML** — `api_key, anthropic_api_key, anthropic_auth_token, aws_access_key_id, aws_secret_access_key, aws_session_token, private_key, private_key_id, refresh_token, access_token`. Recursive descent for nested JSON (the Vertex service-account JSON is the main hit here); line-anchored regex for `~/.aws/credentials` INI files
8. **Redaction** — `first8…last4` for values > 12 chars, `[short:Nc]` for shorter values; full length always reported alongside. The Vertex `private_key` PEM is too large to print even redacted — emit `[PEM block: N lines]`
9. **Output** — tabular text by default with a header row; one JSON object per line under `--json`; explicit `(no credentials found …)` message when the result set is empty. Print a closing summary line that names the active provider (`ANTHROPIC_API_KEY set`, `CLAUDE_CODE_USE_BEDROCK=1 + AWS creds present`, `CLAUDE_CODE_USE_VERTEX=1 + GOOGLE_APPLICATION_CREDENTIALS path readable`) so the operator can confirm which transport the SDK will actually use

## Prevention Guardrails

- Output redaction must be the default; `--show` must be an explicit opt-in with a `DANGEROUS` comment in the source
- The script must be read-only — no `writeFileSync`, no network, no `fetch`, no `exec` of write operations
- The platform-conditional directory list must match across all language twins (any deviation is a regression — the README documents this as the parity contract)
- README scope caveat: an `ANTHROPIC_API_KEY` does NOT authenticate Bedrock or Vertex, and an `AWS_ACCESS_KEY_ID` does NOT authenticate the direct Anthropic API — the README's provider-vs-credential table must be reproduced verbatim in the target language's README to avoid "I have a credential, why doesn't it work"
- Never print the `private_key` PEM body even with `--show` — only the `private_key_id` and a PEM line count. Vertex private keys are too valuable to risk a scroll-back screenshot

## Cross-Project Application

1. Look for existing diagnostic/scanner scripts in the target repo; check whether they cover the same surfaces or only a subset (most existing scripts only check `ANTHROPIC_API_KEY` env)
2. Verify any credential-finder is read-only — a `--cleanup` or `--rotate` mode is a different tool, not a feature of this one
3. Confirm the target language port matches the canonical location list and env-var allowlist exactly; document any platform-specific extension (e.g. Windows-only `%APPDATA%` paths) as an explicit superset

## Usage

When invoked with a target language:

1. Run **Detection Signals**
2. Read all available reference twins for the parity contract
3. Emit a target-language port following **Remediation Actions** — preserve the nine-section structure
4. Apply **Prevention Guardrails** — redaction default, read-only, parity with siblings, PEM body never printed
5. Report PASS / WARN / FAIL with a small diff against the canonical location list and env-var allowlist
