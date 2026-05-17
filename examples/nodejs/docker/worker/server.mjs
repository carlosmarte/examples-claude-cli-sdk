// Worker service: tiny HTTP server that runs a Claude Agent SDK query and
// returns the result. The ANTHROPIC_API_KEY is injected into the container
// environment at compose-up time via the ${ANTHROPIC_API_KEY} interpolation
// in docker-compose.yml — never baked into the image.
//
// Routes:
//   POST /query  { "prompt": "..." }  → { "result": "..." }
//   GET  /health                      → { "ok": true }
//   *                                 → 404

import http from "node:http";
import { query } from "@anthropic-ai/claude-agent-sdk";

const PORT = Number(process.env.PORT ?? 4321);

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method === "POST" && req.url === "/query") {
    let body = "";
    for await (const chunk of req) body += chunk;

    let prompt;
    try {
      ({ prompt } = JSON.parse(body));
    } catch {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "invalid_json" }));
      return;
    }

    if (typeof prompt !== "string" || !prompt.trim()) {
      res.writeHead(422, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "prompt_required" }));
      return;
    }

    try {
      let result = null;
      for await (const message of query({ prompt, options: { allowedTools: [] } })) {
        if ("result" in message) result = message.result;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ result }));
    } catch (err) {
      console.error("query error:", err.message);
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "query_failed", detail: err.message }));
    }
    return;
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "not_found", path: req.url }));
});

server.listen(PORT, () => {
  console.log(`worker listening on :${PORT}`);
});
