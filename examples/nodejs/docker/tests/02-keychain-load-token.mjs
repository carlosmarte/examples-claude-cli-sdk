// 02 — Load the API key from Keychain and emit it to stdout
//
// Two output modes:
//   default — prints `export ANTHROPIC_API_KEY='<value>'` so the result
//             can be eval'd by a shell:
//               eval "$(node examples/nodejs/docker/tests/02-keychain-load-token.mjs)"
//   --raw   — prints just the key value, for command substitution:
//               ANTHROPIC_API_KEY=$(node examples/nodejs/docker/tests/02-keychain-load-token.mjs --raw) \
//                 docker compose up -d
//
// Exits non-zero (with a stderr message) if no Keychain entry exists.
//
// Run:
//   node examples/nodejs/docker/tests/02-keychain-load-token.mjs
//   node examples/nodejs/docker/tests/02-keychain-load-token.mjs --raw

import { spawnSync } from "node:child_process";

if (process.platform !== "darwin") {
  console.error("macOS Keychain only.");
  process.exit(1);
}

const SERVICE = "claude-agent-sdk-docker";
const ACCOUNT = "anthropic-api-key";
const raw = process.argv.includes("--raw");

const r = spawnSync(
  "security",
  ["find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w"],
  { encoding: "utf8" },
);
if (r.status !== 0) {
  console.error(`no Keychain entry for ${SERVICE}/${ACCOUNT}.`);
  console.error("run tests/01-keychain-store-token.mjs first.");
  process.exit(1);
}

const key = r.stdout.replace(/\n$/, "");

if (raw) {
  process.stdout.write(key);
} else {
  // Single-quote-escape: replace ' with '\''
  const escaped = key.replace(/'/g, "'\\''");
  console.log(`export ANTHROPIC_API_KEY='${escaped}'`);
}
