// 07 — Route through an authenticated HTTPS proxy
//
// The Claude Agent SDK has no proxy-login API and will not prompt. The SDK
// shells out to the Claude Code binary, which inherits HTTPS_PROXY / HTTP_PROXY
// from the process environment exactly like other Node HTTP clients. To
// authenticate, embed user:password in the URL itself before the first
// query() call.
//
// Run:
//   export HTTPS_PROXY="http://user:pass@proxy.example.com:8080"
//   export HTTP_PROXY="http://user:pass@proxy.example.com:8080"
//   node examples/nodejs/simple-sdk/07-https-proxy.mjs

import { query } from "@anthropic-ai/claude-agent-sdk";

const proxy = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY;
if (!proxy) {
  console.error("HTTPS_PROXY (or HTTP_PROXY) is not set.");
  console.error('export HTTPS_PROXY="http://user:pass@proxy.example.com:8080"');
  process.exit(1);
}

const { hostname, port } = new URL(proxy);
console.log(`routing Claude Agent SDK traffic through ${hostname}:${port}`);

for await (const message of query({
  prompt: "Confirm you are reachable. Reply with the single word OK.",
  options: { allowedTools: [] },
})) {
  if ("result" in message) console.log(message.result);
}
