// 04 — Probe the worker port directly from the host
//
// docker-compose maps the container's 4321 to host 4321. This test confirms
// the worker is listening — useful for catching key-related boot failures: the
// worker process exits before binding if ANTHROPIC_API_KEY is missing or
// malformed, so a TCP failure here almost always means "bad key" rather than
// a network problem.
//
// Run: node examples/nodejs/docker/tests/04-worker-reachable.mjs

import net from "node:net";

const HOST = process.env.WORKER_HOST ?? "127.0.0.1";
const PORT = Number(process.env.WORKER_PORT ?? 4321);

const ok = await new Promise((resolve) => {
  const s = net.createConnection({ host: HOST, port: PORT, timeout: 2000 });
  s.once("connect", () => { s.end(); resolve(true); });
  s.once("timeout", () => { s.destroy(); resolve(false); });
  s.once("error", () => resolve(false));
});

if (!ok) {
  console.error(`worker not reachable on ${HOST}:${PORT}`);
  console.error("hint: docker compose logs worker  (ANTHROPIC_API_KEY may be invalid or missing)");
  process.exit(1);
}
console.log(`worker reachable on ${HOST}:${PORT}.`);
