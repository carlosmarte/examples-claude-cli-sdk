// 04 — Explain a code file
//
// Ask Claude to read a source file and explain it in plain English.
// Claude fetches the file itself via the built-in Read tool — the file
// contents are never slurped into the prompt by the caller.
//
// Run: node examples/nodejs/simple-sdk/04-explain-code-file.mjs <file>
// e.g. node examples/nodejs/simple-sdk/04-explain-code-file.mjs examples/nodejs/simple-sdk/01-hello-world.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";

const target = process.argv[2];
if (!target) {
  console.error("usage: node examples/nodejs/simple-sdk/04-explain-code-file.mjs <file>");
  process.exit(1);
}

for await (const message of query({
  prompt: [
    `Explain ${target} in 4-6 bullet points.`,
    `Call out anything subtle (race conditions, swallowed errors, hidden side effects).`,
  ].join("\n"),
  options: { allowedTools: ["Read"] },
})) {
  if ("result" in message) console.log(message.result);
}
