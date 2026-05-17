// One-shot — Node ESM driver for the `claude` CLI
//
// Spawns `claude -p "<prompt>"` as a child process, inherits stdio so the
// result streams straight to the parent terminal, and forwards the exit code.
// This is the CLI-driven equivalent of examples/nodejs/simple-sdk/01-hello-world.mjs.
//
// Run:
//   node run.mjs
//   node run.mjs "Refactor index.js to use async/await instead of promises"

import { spawn } from "node:child_process";

const prompt = process.argv[2] ?? "What is 2 + 2? Reply with only the digit.";

const child = spawn("claude", ["-p", prompt], { stdio: "inherit" });

child.on("error", (err) => {
  console.error(`failed to spawn claude: ${err.message}`);
  process.exit(127);
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
