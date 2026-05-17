---
name: example-secret-via-os-keychain
description: Port the OS-keychain credential pattern for ANTHROPIC_API_KEY — read or prompt-once-then-write the key to the platform credential store (macOS Keychain, Windows Credential Manager, Linux Secret Service / libsecret), then materialize it as an env var only for the lifetime of one Claude Agent SDK invocation. Two variants: single API key, and proxy user+password for HTTPS_PROXY-bound calls.
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Example — Secret Via OS Keychain

## Pattern Summary

A secret (`ANTHROPIC_API_KEY`, AWS Bedrock session token, HTTPS proxy password) lives in the user's OS keychain — not in a shell rc file, not in `.env`, not in `@AppStorage`. The example reads from the keychain at runtime; if no entry exists, it prompts once (password input masked), shape-checks the answer (`ANTHROPIC_API_KEY` should look like `sk-ant-...`), and writes the entry. The secret then enters the process environment only for the lifetime of the downstream Claude Agent SDK call — never persisted to disk, never logged, never visible after the run.

Two reference variants share this pattern: `11-keychain-anthropic-key.<ext>` stores a single `sk-ant-...` value under `service=claude-agent-sdk, account=anthropic-api-key`; `12-keychain-proxy-creds.<ext>` stores `user\npassword` for a proxy host when the SDK is bound to an `HTTPS_PROXY` egress. Both use the macOS `security` CLI; both follow the same six-step shape.

## Root Cause

Storing the Anthropic API key in shell rc files or `.env` exposes it to: backups, dotfile sync (git, iCloud, Dropbox), screen-shares, shell history greps, accidental `git add .`, and every subprocess for the rest of the login session. The OS keychain is purpose-built for at-rest secret storage behind the user's login password and is the only cross-platform credential surface that does not require running a daemon or installing extra packages. Ports that skip the keychain step either hard-code keys (worst), use `.env` (footgun), or invent a one-off encrypted-file scheme (over-engineered and still leaky). The `sk-ant-` prefix means committed keys are trivially greppable — the keychain pattern keeps them out of any text file in the first place.

## Detection Signals

- Target-language repo handles credentials but reads them from `.env`, hard-codes them, or stores them in `@AppStorage` / `UserDefaults`
- Existing port shells out to `security` (macOS) but has no fallback for Linux/Windows callers and no clear "macOS only" exit message
- No shape check on the secret before writing (writing whatever the user typed, including obviously-wrong values like an OpenAI `sk-` key with no `-ant-` segment)
- Password input is not masked (a `TextField` instead of a `SecureField`, or a readline read without echo suppression)
- A `git log -p` shows any commit ever introducing an `sk-ant-` literal — the key must be rotated and the keychain pattern adopted

## Validation Steps

1. Read both references: `11-keychain-anthropic-key.<ext>`, `12-keychain-proxy-creds.<ext>` (if shipped); if not, this scaffold is the canonical reference
2. Confirm the target language has:
   - Subprocess execution returning captured stdout (`spawnSync`, `subprocess.run`, `exec.Command`)
   - Interactive read with echo suppression (`readline` + a sink Writable in Node; `getpass.getpass` in Python; `term.MakeRaw` + manual handling in Go; `rpassword` crate in Rust)
   - Platform-detection primitive (`process.platform`, `sys.platform`, `runtime.GOOS`, `std::env::consts::OS`)
3. Confirm the platform target — for macOS, the `security` CLI is preinstalled; for Linux, `secret-tool` (libsecret) or `keyring` (Python lib) is the equivalent; for Windows, `cmdkey` or `wincred`. The port may legitimately be macOS-only if it mirrors the references; clearly state and check the platform up front

## Remediation Actions

Port by reproducing the six-step shape:

1. **Platform check** — if not the supported platform, print a clear "this example uses <keychain>; not portable" message and exit 1. Better to fail explicitly than to half-implement a Linux fallback inline
2. **Constants** — `SERVICE = "claude-agent-sdk"` (or `claude-agent-sdk-proxy` for variant B), `ACCOUNT = "anthropic-api-key"` (variant A) or the proxy host (variant B). Service+account is the keychain primary key
3. **`readKeychain(account)` helper** — wraps the read subprocess (`security find-generic-password -s SERVICE -a ACCOUNT -w`), returns `null` on non-zero exit, strips the trailing newline on success
4. **`writeKeychain(account, secret)` helper** — wraps the write subprocess (`security add-generic-password -U -s SERVICE -a ACCOUNT -w secret`). The `-U` flag updates an existing entry instead of failing with "already exists"
5. **`ask(label, {mask})` helper** — interactive prompt; when `mask=true`, suppress echo (sink the readline output stream, or use the language's `getpass`). Trim the answer before returning
6. **Top-level flow**:
   - Try `readKeychain(account)` first
   - On hit: use the secret as-is for variant A; split on `\n` for the two-field user+pass variant B
   - On miss: log "no entry yet; prompting once", call `ask` for each field, shape-check the answer (variant A: must start with `sk-ant-` and be ≥ 50 chars; variant B: both fields non-empty), call `writeKeychain`, log "stored"
   - Set `process.env.ANTHROPIC_API_KEY = secret` (variant A) or construct the proxy URL (variant B) just before calling the SDK
   - Run the Claude Agent SDK `query()` and print the result

## Prevention Guardrails

- Naming: `11-keychain-anthropic-key.<ext>` (variant A) and `12-keychain-proxy-creds.<ext>` (variant B)
- Reviewer checklist: platform guard at the top; SERVICE/ACCOUNT constants visible; `-U` flag on the add command; password input masked; shape check (`sk-ant-` prefix for variant A) before write; no `console.log(secret)` anywhere; the env-var assignment must be just before the SDK call and not leak to other subprocess invocations earlier in the script
- Document the cleanup command in a comment near the top — `security delete-generic-password -s claude-agent-sdk -a anthropic-api-key` — so the user can wipe a bad entry without code-spelunking
- A CI guard that greps the example for known Anthropic key shapes (`sk-ant-`) catches accidental commits of real secrets
- For Bedrock-mode callers (`CLAUDE_CODE_USE_BEDROCK=1`), the same pattern applies to `AWS_SESSION_TOKEN` — but prefer `aws sso login` / IMDS / instance-role over keychain for production hosts. The keychain pattern is for developer machines, not servers

## Cross-Project Application

1. Search the target repo for `.env`-based credential handling, hard-coded `sk-ant-` literals, or `@AppStorage` / `UserDefaults` keys named `apiKey`/`anthropic`/`claude`
2. For each finding, propose migration to the keychain pattern with the six-step shape
3. Verify any existing keychain-using code uses the `-U` (update) flag so re-runs do not fail with "already exists"
4. If the target supports multiple platforms, decide explicitly: support all three (libsecret + Keychain + cmdkey wrappers), or document macOS-only with an explicit platform check

## Usage

When invoked with a target language and a downstream consumer (`ANTHROPIC_API_KEY` env, proxy URL, Bedrock session token):

1. Run **Detection Signals**
2. Read the two reference files (or the existing twins, if any)
3. Emit the target-language port following **Remediation Actions** — six steps in order
4. Apply **Prevention Guardrails** — platform guard, masked input, `sk-ant-` shape check, `-U` flag, no logged secrets
5. Report PASS / WARN / FAIL with evidence
