// 01 — Store ANTHROPIC_API_KEY in the macOS Keychain
//
// The docker-compose stack reads ANTHROPIC_API_KEY from the host environment.
// Avoid putting it in a shared shell rc file or a checked-in .env. Store it
// once in the user's login Keychain and read at compose-up time (see tests/02
// and tests/03). Same Keychain pattern as
// `examples/nodejs/simple-sdk/11-keychain-anthropic-key.mjs`.
//
// Service:  claude-agent-sdk-docker
// Account:  anthropic-api-key
//
// Run: node examples/nodejs/docker/tests/01-keychain-store-token.mjs
//
// To clear:
//   security delete-generic-password -s claude-agent-sdk-docker -a anthropic-api-key

import { execFileSync } from "node:child_process";
import readline from "node:readline";
import { Writable } from "node:stream";

if (process.platform !== "darwin") {
  console.error("this test uses macOS Keychain (`security`); not portable.");
  process.exit(1);
}

const SERVICE = "claude-agent-sdk-docker";
const ACCOUNT = "anthropic-api-key";

async function ask(label, { mask = false } = {}) {
  const out = mask
    ? new Writable({ write(_chunk, _enc, cb) { cb(); } })
    : process.stdout;
  const rl = readline.createInterface({ input: process.stdin, output: out, terminal: true });
  process.stdout.write(label);
  const answer = await new Promise((resolve) => rl.question("", resolve));
  rl.close();
  if (mask) process.stdout.write("\n");
  return answer.trim();
}

const key = await ask("paste ANTHROPIC_API_KEY (input hidden): ", { mask: true });

// Anthropic API keys start with sk-ant- and are well above 20 chars.
if (!key.startsWith("sk-ant-") || key.length < 50) {
  console.error("key does not look valid (must start with sk-ant- and be >= 50 chars); refusing to store.");
  process.exit(1);
}

execFileSync("security", [
  "add-generic-password",
  "-U",
  "-s", SERVICE,
  "-a", ACCOUNT,
  "-w", key,
]);
console.log(`stored ANTHROPIC_API_KEY in Keychain (${SERVICE}/${ACCOUNT}).`);
