// Start-up instructions — Node ESM driver for the `claude` CLI
//
// Inject behavioral rules at launch time via `--append-system-prompt`
// (additive — keeps Claude Code's default persona and tool knowledge) or
// `--system-prompt` (strict override — Claude follows only your rules).
// This example uses the append variant; flip APPEND to false to override.
//
// Pattern reference: CLI.md §2.
//
// Run:
//   node run.mjs
//   node run.mjs "Describe HTTP PATCH"

import { spawn } from "node:child_process";

const APPEND = true; // false → use --system-prompt (full override)

const SYSTEM_RULES = [
  "You must reply with a single valid JSON object —",
  "keys: method, idempotent, safe, summary.",
  "summary is a one-sentence string.",
  "No prose outside the JSON, no markdown fences, no preamble.",
].join(" ");

const prompt = process.argv[2] ?? "Describe the HTTP DELETE method in one short paragraph.";

const systemFlag = APPEND ? "--append-system-prompt" : "--system-prompt";

const child = spawn(
  "claude",
  ["-p", prompt, systemFlag, SYSTEM_RULES],
  { stdio: "inherit" },
);

child.on("error", (err) => {
  console.error(`failed to spawn claude: ${err.message}`);
  process.exit(127);
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
