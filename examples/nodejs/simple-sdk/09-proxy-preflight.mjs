// 09 — Preflight a proxy before opening the Claude Agent SDK
//
// The Claude Agent SDK does not surface proxy errors clearly — a misconfigured
// HTTPS_PROXY usually shows up as a long timeout deep inside the Claude Code
// binary subprocess. Detect the failure up front by parsing the proxy URL and
// opening a raw TCP connection to host:port. Only after the proxy answers do we
// call query(). This shortens "why is it hanging" to a 3-second hard error
// rather than a silent multi-minute wait.
//
// Run: node examples/nodejs/simple-sdk/09-proxy-preflight.mjs

import net from "node:net";
import { query } from "@anthropic-ai/claude-agent-sdk";

const proxy = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY;
if (!proxy) {
  console.log("no HTTPS_PROXY set; assuming direct connection.");
} else {
  const { hostname, port } = new URL(proxy);
  const portNum = Number(port) || 8080;
  await new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: hostname, port: portNum, timeout: 3000 });
    socket.once("connect", () => {
      socket.end();
      resolve();
    });
    socket.once("timeout", () => {
      socket.destroy();
      reject(new Error(`proxy ${hostname}:${portNum} did not accept TCP within 3s`));
    });
    socket.once("error", reject);
  }).catch((err) => {
    console.error(`proxy preflight failed: ${err.message}`);
    process.exit(2);
  });
  console.log(`proxy ${hostname}:${portNum} reachable.`);
}

for await (const message of query({
  prompt: "Confirm you are reachable. Reply with the single word OK.",
  options: { allowedTools: [] },
})) {
  if ("result" in message) console.log(message.result);
}
