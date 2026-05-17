# `examples/nodejs/docker/` — Claude Agent SDK behind docker-compose

A two-service compose stack that runs the `@anthropic-ai/claude-agent-sdk` in
a `worker` container alongside a minimal `api` container that health-checks it
from inside the docker network. Six numbered tests exercise the full lifecycle.

The `ANTHROPIC_API_KEY` is sourced from the **macOS Keychain** following the
same pattern as
[`examples/nodejs/simple-sdk/11-keychain-anthropic-key.mjs`](../simple-sdk/11-keychain-anthropic-key.mjs).

## Layout

```
examples/nodejs/docker/
├── docker-compose.yml      # two-service stack: worker + api
├── Dockerfile.worker       # builds the Claude Agent SDK runner image
├── Dockerfile.api          # builds the dep-free api image
├── .env.example            # template; do NOT commit a real .env
├── worker/
│   ├── package.json
│   └── server.mjs          # POST /query { prompt } → { result }; GET /health
├── api/
│   ├── package.json
│   └── server.mjs          # dep-free — GET /health TCP-probes worker:4321
└── tests/
    ├── 01-keychain-store-token.mjs        # interactive: prompt for key, store in Keychain
    ├── 02-keychain-load-token.mjs         # print as `export …` (or --raw)
    ├── 03-compose-up-with-injected-key.mjs# source from Keychain → docker compose up -d → wait
    ├── 04-worker-reachable.mjs            # TCP probe 127.0.0.1:4321
    ├── 05-api-end-to-end.mjs              # GET /health on the api → expect 200
    └── 06-compose-down.mjs                # docker compose down (--volumes optional)
```

## Prerequisites

- Docker Desktop (or any `docker compose` v2 CLI)
- macOS for tests 01–03 (uses the `security` CLI)
- An Anthropic API key (`sk-ant-…`) from `console.anthropic.com → API Keys`

## Quick start

```sh
cd examples/nodejs/docker

# one-time: store the key in the login Keychain
node tests/01-keychain-store-token.mjs

# bring the stack up; key is sourced from Keychain at run time
node tests/03-compose-up-with-injected-key.mjs

# verify
node tests/04-worker-reachable.mjs
node tests/05-api-end-to-end.mjs

# tear down (add --volumes to also drop session-data)
node tests/06-compose-down.mjs
```

The test scripts are also wired to npm scripts at the repo root:

```sh
npm run dk:store-token
npm run dk:load-token
npm run dk:up
npm run dk:worker-reachable
npm run dk:e2e
npm run dk:down
```

## Why Keychain over `.env`

The compose file expects `${ANTHROPIC_API_KEY}` from the host environment with
no default value — launching with the variable unset fails loudly rather than
silently shipping an empty key. The two common ways to provide it are both
footguns:

- **Shell rc files** (`~/.zshrc` `export ANTHROPIC_API_KEY=…`) — leaks into
  every subprocess for the rest of your login session and into screen-shares,
  shell-history greps, and dotfile backups.
- **`.env` next to `docker-compose.yml`** — survives the run, easy to
  accidentally `git add .`, and tools like `direnv` cache it in places you
  forget about.

Storing in the login Keychain (service `claude-agent-sdk-docker`,
account `anthropic-api-key`) keeps the key at rest behind the user's login
password and only materializes it as a process-env var for the lifetime of
the `docker compose up` invocation.

> **Caveat.** Once `docker compose up -d` runs, the key is visible in the
> *container's* environment (via `docker inspect worker`). Anyone with
> docker-socket access on the host can read it; Keychain only protects the
> key at rest on the host filesystem. For production workloads, prefer
> Bedrock IAM roles or Vertex service accounts — no key in the environment
> at all.

> **Key rotation.** Revoke and reissue keys at `console.anthropic.com → API Keys`.
> After rotation, re-run test 01 to overwrite the Keychain entry (`-U` flag
> updates in place), then `dk:up` to restart the stack with the new key.

## Manual override (without Keychain)

```sh
# one-shot, no rc-file persistence:
ANTHROPIC_API_KEY='sk-ant-…' docker compose up -d

# or via .env (add `.env` to .gitignore first):
cp .env.example .env
$EDITOR .env
docker compose --env-file .env up -d
```

## Bedrock / Vertex alternatives

The same injection pattern works for the other transports — swap the key
variable for the appropriate credentials, never write them to a file:

```sh
# Bedrock (AWS IAM — no ANTHROPIC_API_KEY needed):
CLAUDE_CODE_USE_BEDROCK=1 \
  AWS_ACCESS_KEY_ID=… \
  AWS_SECRET_ACCESS_KEY=… \
  AWS_REGION=us-east-1 \
  docker compose up -d

# Vertex (Google service account):
CLAUDE_CODE_USE_VERTEX=1 \
  GOOGLE_CLOUD_PROJECT=my-project \
  docker compose up -d
```

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Test 04 fails (port 4321 closed) but test 03 reported "up" | `worker` exited after compose started — invalid/expired key. `docker compose logs worker`. |
| Test 05 returns 503 with `worker_reachable=false` | api is up but cannot reach `worker:4321` inside the compose network — check `docker compose ps` for the worker container's state. |
| `security: SecKeychainSearchCopyNext: The specified item could not be found` | No Keychain entry yet. Run `tests/01-keychain-store-token.mjs`. |
| Key works locally but not in CI | Keychain is macOS-only. Use `--env-file` or pass `ANTHROPIC_API_KEY` directly via CI secrets. |
