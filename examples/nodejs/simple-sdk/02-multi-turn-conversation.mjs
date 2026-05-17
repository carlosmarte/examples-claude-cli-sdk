// 02 — Multi-turn conversation
//
// One session, multiple sequential prompts. The async-iterable prompts()
// generator keeps all three turns in the same session so later turns can
// refer to earlier answers (e.g. "Add a memoized version below the first one").
//
// Run: node examples/nodejs/simple-sdk/02-multi-turn-conversation.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";

const turns = [
  "Give me a one-line description of the Fibonacci sequence.",
  "Now write a JavaScript function that returns the nth Fibonacci number.",
  "Add a memoized version below the first one.",
];

async function* prompts() {
  for (const content of turns) {
    yield { type: "user", message: { role: "user", content } };
  }
}

let turnIndex = 0;

for await (const message of query({ prompt: prompts() })) {
  if ("result" in message) {
    console.log(`\n>>> ${turns[turnIndex++]}\n`);
    console.log(message.result);
  }
}
