// 11 — Store and load ANTHROPIC_API_KEY from the macOS Keychain
//
// Storing an Anthropic API key in a shell rc file or .env is a well-known
// footgun: it ends up in dotfile backups, screen-shares, and accidental
// commits. On macOS, store it once in the user's login Keychain and read it
// at runtime. If no Keychain entry exists, prompt for the key (masked) and
// add it. On subsequent runs, the key is read silently.
//
// Service:  claude-agent-sdk
// Account:  anthropic-api-key
// Secret:   the raw sk-ant-... key
//
// Run:
//   node examples/nodejs/simple-sdk/11-keychain-anthropic-key.mjs
//
// To clear:
//   security delete-generic-password -s claude-agent-sdk -a anthropic-api-key

import { execFileSync, spawnSync } from "node:child_process";
import readline from "node:readline";
import { Writable } from "node:stream";
import { query } from "@anthropic-ai/claude-agent-sdk";

if (process.platform !== "darwin") {
  console.error("this example uses macOS Keychain (`security`); not portable.");
  process.exit(1);
}

const SERVICE = "claude-agent-sdk";
const ACCOUNT = "anthropic-api-key";

function readKeychain(account) {
  const r = spawnSync(
    "security",
    ["find-generic-password", "-s", SERVICE, "-a", account, "-w"],
    { encoding: "utf8" },
  );
  if (r.status !== 0) return null;
  return r.stdout.replace(/\n$/, "");
}

function writeKeychain(account, secret) {
  // -U updates an existing entry instead of failing with "already exists".
  execFileSync("security", [
    "add-generic-password",
    "-U",
    "-s", SERVICE,
    "-a", account,
    "-w", secret,
  ]);
}

async function ask(label, { mask = false } = {}) {
  // Suppress echo when reading the key by piping output to a sink stream.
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

async function getApiKey() {
  const stored = readKeychain(ACCOUNT);
  if (stored) return stored;

  console.log(`no Keychain entry for ${SERVICE}/${ACCOUNT}; prompting once.`);
  const key = await ask("ANTHROPIC_API_KEY (sk-ant-...): ", { mask: true });

  if (!key.startsWith("sk-ant-") || key.length < 50) {
    console.error(
      "key does not look valid (must start with sk-ant- and be >= 50 chars); not stored.",
    );
    process.exit(1);
  }

  writeKeychain(ACCOUNT, key);
  console.log("stored in login Keychain.");
  return key;
}

const apiKey = await getApiKey();

// Materialize the key into the process environment only for this query.
process.env.ANTHROPIC_API_KEY = apiKey;

for await (const message of query({
  prompt: "Reply with OK.",
  options: { allowedTools: [] },
})) {
  if ("result" in message) console.log(message.result);
}
