// 05 — Commit message from staged diff
//
// Ask Claude to run `git diff --cached` itself via the built-in Bash tool,
// then write a Conventional Commits message for whatever is staged.
// Stage changes with `git add` before running.
//
// Run: node examples/nodejs/simple-sdk/05-commit-message-from-diff.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: [
    "Run `git diff --cached`. If it's empty, say so and stop.",
    "Otherwise write a Conventional Commits message:",
    "<type>(<scope>): <subject> on line one, blank line, then short body.",
    "Subject under 72 chars. Focus on the *why*.",
  ].join("\n"),
  options: { allowedTools: ["Bash"], permissionMode: "acceptEdits" },
})) {
  if ("result" in message) console.log(message.result);
}
