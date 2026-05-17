# `examples/nodejs/` — Claude Agent SDK in Node

Worked examples for [`@anthropic-ai/claude-agent-sdk`](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk), ported from the sibling GitHub Copilot SDK examples (`../examples-github-cli-copilot/examples/nodejs/`). Same task, same numbering, different SDK — useful for picking a runtime and for understanding where the two SDKs differ in shape.

## Layout

```
examples/nodejs/
├── simple-sdk/   # 11 numbered single-file examples (query / multi-turn / streaming / tools / proxy / keychain)
├── oauth/        # read-only Anthropic / Claude credential cache scanner (mjs + py + sh parity twins)
└── docker/       # two-service docker-compose stack with ANTHROPIC_API_KEY injected from the launching env
```

## Prerequisites

- Node 20+
- `ANTHROPIC_API_KEY` exported in the environment (or Bedrock / Vertex equivalents — see [`../../SDK.md`](../../SDK.md#authentication))
- `npm install` from the repo root to pull `@anthropic-ai/claude-agent-sdk`

## Quick start

```sh
export ANTHROPIC_API_KEY=sk-ant-...
npm install
npm run ex:hello
```

Every example is also wired to an `npm run` script at the repo root — see `package.json` for the full list.

## Folder guides

- [`simple-sdk/`](simple-sdk/) — start here. Read [`01-hello-world.mjs`](simple-sdk/01-hello-world.mjs) first.
- [`oauth/`](oauth/) — find Claude / Anthropic credentials cached on disk. Read-only by default.
- [`docker/`](docker/) — run the SDK behind compose with the secret sourced from the macOS Keychain (or env) instead of a committed `.env`.

## SDK reference

See [`../../SDK.md`](../../SDK.md) for the canonical API surface, configuration object, built-in tools list, and MCP integration shape.
