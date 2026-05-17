// 03 — Streaming deltas
//
// The Claude Agent SDK streams by construction — query() is an async generator
// that yields messages as Claude produces them. Iterate it, filter to
// AssistantMessage (message.type === "assistant"), walk message.message.content
// for TextBlock payloads, and write each block to stdout as it arrives.
// No streaming flag is needed; streaming is the default mode of the SDK.
//
// Run: node examples/nodejs/simple-sdk/03-streaming-deltas.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "Write a haiku about garbage collection in JavaScript.",
})) {
  if (message.type === "assistant") {
    for (const block of message.message.content) {
      if (block.type === "text") process.stdout.write(block.text);
    }
  }
}
process.stdout.write("\n");
