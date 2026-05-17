// 06 — Graceful shutdown & interruption
//
// The Claude Agent SDK drives an underlying Claude Code subprocess (or an
// in-flight HTTPS request). If the process receives SIGINT or SIGTERM and the
// caller does not abort cleanly, that subprocess can keep running and consuming
// resources after the parent exits. An AbortController threaded through the
// query() options gives every code path — happy, exception, and signal — a
// single, guaranteed abort trigger.
//
// Pattern:
//   1. Construct an AbortController before entering the async loop.
//   2. Pass it to query() via options: { abortController: controller }.
//   3. Wire both SIGINT and SIGTERM to controller.abort().
//   4. Wrap the for-await loop in try/catch; swallow AbortError (expected on
//      Ctrl-C or SIGTERM), re-throw anything else.
//
// Run: node examples/nodejs/simple-sdk/06-graceful-shutdown.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";

const controller = new AbortController();
process.on("SIGINT", () => controller.abort());
process.on("SIGTERM", () => controller.abort());

try {
  for await (const message of query({
    prompt: "Name three failure modes that show up only in long-running CLI subprocesses.",
    options: { abortController: controller },
  })) {
    if ("result" in message) console.log(message.result);
  }
} catch (err) {
  if (err.name !== "AbortError") throw err;
}
