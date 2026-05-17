# oauth — Anthropic credential cache scanners

Three read-only scripts that scan the documented cache locations the Anthropic
SDK, Claude Code CLI, and Bedrock / Vertex transports use for stored
credentials, plus the relevant environment variables. Output is redacted by
default.

| Script           | Runtime                |
| ---------------- | ---------------------- |
| `scan-token.sh`  | bash + grep + find     |
| `scan-token.mjs` | node >= 18 (ESM)       |
| `scan_token.py`  | python >= 3.10         |

All three are parity twins: same flags, same output shape, same exit-code
semantics. You can swap runtimes without surprise.

## Usage

```sh
# Redacted preview (first 8 + last 4 chars)
./scan-token.sh
node scan-token.mjs
python3 scan_token.py

# Full credentials — DANGEROUS, never pipe to logs / clipboard / cloud shells
./scan-token.sh --show

# Machine-readable NDJSON (pipe to jq)
node scan-token.mjs --json | jq .
python3 scan_token.py --json | jq .
```

## What gets scanned

### Environment variables

| Variable                       | Purpose                                      |
| ------------------------------ | -------------------------------------------- |
| `ANTHROPIC_API_KEY`            | Primary Anthropic API key (direct transport) |
| `ANTHROPIC_AUTH_TOKEN`         | Alternate auth token (some setups)           |
| `ANTHROPIC_BEDROCK_BASE_URL`   | Custom Bedrock endpoint override             |
| `ANTHROPIC_VERTEX_BASE_URL`    | Custom Vertex endpoint override              |
| `CLAUDE_CODE_USE_BEDROCK`      | Gate: `1` routes SDK to AWS Bedrock          |
| `CLAUDE_CODE_USE_VERTEX`       | Gate: `1` routes SDK to Google Vertex        |
| `CLAUDE_CODE_USE_FOUNDRY`      | Gate: `1` routes SDK to Foundry              |
| `AWS_ACCESS_KEY_ID`            | Bedrock: AWS access key                      |
| `AWS_SECRET_ACCESS_KEY`        | Bedrock: AWS secret key                      |
| `AWS_SESSION_TOKEN`            | Bedrock: temporary session token             |
| `AWS_PROFILE`                  | Bedrock: named AWS profile                   |
| `AWS_REGION`                   | Bedrock: region                              |
| `GOOGLE_APPLICATION_CREDENTIALS` | Vertex: path to service-account JSON       |
| `GOOGLE_CLOUD_PROJECT`         | Vertex: project ID                           |
| `CLOUDSDK_CORE_PROJECT`        | Vertex: project ID (gcloud fallback)         |
| `VERTEX_REGION`                | Vertex: region                               |
| `CLAUDE_CODE_*` (any)          | Any additional Claude Code env vars          |

### Disk locations

Checked in this order (per-platform):

1. `$ANTHROPIC_CONFIG_DIR` if set, else `$XDG_CONFIG_HOME/anthropic`
   (`~/.config/anthropic`)
2. `~/.claude/` — Claude Code session state and project config
3. `$XDG_CONFIG_HOME/claude-code` — Claude Code global config (if present)
4. Platform Claude app cache:
   - macOS: `~/Library/Application Support/Claude` and
     `~/Library/Caches/Claude`
   - Linux: `$XDG_CACHE_HOME/claude` (`~/.cache/claude`)
   - Windows: `%LOCALAPPDATA%\Claude`
5. `~/.aws/credentials` and `~/.aws/config` — AWS shared credentials
   (Bedrock path)
6. `$GOOGLE_APPLICATION_CREDENTIALS` path (if set) — Vertex service-account
   JSON
7. `$XDG_CONFIG_HOME/gcloud/application_default_credentials.json` — Vertex
   ADC fallback
8. `~/.netrc` — some HTTPS-proxy setups embed the Anthropic host here

Inside each directory the scripts walk every regular file <= 1 MB, skip
binary extensions (`.db`, `.wasm`, `.so`, `.dylib`, `.a`, `.zip`, `.gz`,
`.png`, `.jpg`, `.jpeg`, `.ico`, `.pdf`, `.bin`), and look for:

- **Token-shaped substrings** — `sk-ant-…` (Anthropic API keys),
  `AKIA…` / `ASIA…` (AWS access key IDs)
- **JSON keys** (recursive descent, with regex fallback for malformed JSON)
  — `api_key`, `anthropic_api_key`, `anthropic_auth_token`, `access_token`,
  `refresh_token`, `private_key`, `client_secret`, `aws_secret_access_key`,
  `aws_access_key_id`, `aws_session_token`
- **INI-style key = value** — AWS credentials file format

The Vertex service-account `private_key` PEM block is never printed, even
with `--show` — only the line count is shown. Vertex private keys are too
valuable to risk a scroll-back screenshot.

## Provider-vs-credential table

A credential is only valid for the provider it belongs to. Setting the wrong
one is the most common cause of "why isn't auth working":

| Credential                   | Works with Anthropic API | Works with Bedrock | Works with Vertex |
| ---------------------------- | :----------------------: | :----------------: | :---------------: |
| `ANTHROPIC_API_KEY`          | Yes                      | No                 | No                |
| `AWS_ACCESS_KEY_ID` + secret | No                       | Yes                | No                |
| Google service-account JSON  | No                       | No                 | Yes               |

The scripts emit a closing summary line identifying which transport the SDK
will actually use, so you can confirm at a glance whether the right credential
is wired up.

## Empty result?

If you see `(no credentials found …)`, the most common reasons are:

1. No key has been set — visit `console.anthropic.com` to create one, then
   `export ANTHROPIC_API_KEY=sk-ant-...`.
2. For Bedrock: `CLAUDE_CODE_USE_BEDROCK=1` is not set, or AWS credentials
   are held by an IAM role / instance profile (not env vars or `~/.aws/`).
3. For Vertex: `CLAUDE_CODE_USE_VERTEX=1` is not set, or credentials were
   granted via Workload Identity Federation and live outside the scanned
   paths.

## Scope caveat — read this before reusing a found token

`ANTHROPIC_API_KEY` is a **long-lived secret with full account scope**. It is
not an OAuth token with a short TTL. Any exposure must be treated as a
rotation event:

1. Go to `console.anthropic.com` → **API Keys**.
2. Locate the key (identifiable by the redacted `first8…last4` prefix the
   scanner showed).
3. Click **Revoke**.
4. Generate a new key and update all consumers.

| Token / credential                    | Scope                                 |
| ------------------------------------- | ------------------------------------- |
| `ANTHROPIC_API_KEY` (`sk-ant-…`)      | Full account — all models, all usage  |
| AWS temporary session token           | Bounded by IAM policy + TTL           |
| Google Vertex service-account         | Bounded by IAM roles on the project   |

## Safety notes

- Scripts are read-only. They do not write, network, exfiltrate, or modify
  any file.
- `--show` prints raw secrets to stdout. Do not pipe it into shell history,
  cloud-hosted terminals, screen recordings, or chat tools.
- The default redaction (`abcd1234…wxyz  (len=N)`) is enough to identify a
  credential without leaking it.
- The Vertex `private_key` PEM body is never printed, even with `--show`.
