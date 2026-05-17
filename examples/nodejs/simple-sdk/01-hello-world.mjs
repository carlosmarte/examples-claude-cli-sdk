// 01 — Hello world
//
// The smallest useful Claude Agent SDK program: call query() with one prompt,
// iterate the async message stream, print the terminal result.
//
// Run: node examples/nodejs/simple-sdk/01-hello-world.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "What is 2 + 2?",
  options: { allowedTools: [] },
})) {
  if ("result" in message) console.log(message.result);
}
