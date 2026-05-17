// Few-shot — Node ESM driver for the `claude` CLI
//
// Builds the `--agents` JSON in-memory with JSON.stringify (so embedded
// quotes and newlines are correctly escaped), then spawns the CLI with
// `-p`, `--agents`, and `--agent` so Claude follows the cleaner persona's
// Input → Output examples. Mirrors CLI.md §3.
//
// Run:
//   node run.mjs
//   node run.mjs "Rewrite: try { fs.readFile(p); } catch(e) { console.log(e); }"

import { spawn } from "node:child_process";

const agents = {
  cleaner: {
    description: "Rewrites sloppy JavaScript error handling into structured logger form",
    prompt: [
      "You are a strict code formatter. Apply this transformation exactly, with no commentary.",
      "",
      "Input:  catch (e) { console.log(e); }",
      'Output: catch (error) { logger.error({ error }, "operation failed"); }',
      "",
      "Input:  catch(err) { console.error('bad', err); }",
      'Output: catch (error) { logger.error({ error }, "unexpected failure"); }',
      "",
      "Rewrite the snippet the user provides using the same pattern. Output ONLY the rewritten code — no prose, no markdown fences.",
    ].join("\n"),
  },
};

const prompt = process.argv[2] ?? [
  "Rewrite this snippet using the cleaner pattern:",
  "try { db.connect(); } catch(e) { console.log(e); }",
].join("\n");

const child = spawn(
  "claude",
  ["-p", prompt, "--agents", JSON.stringify(agents), "--agent", "cleaner"],
  { stdio: "inherit" },
);

child.on("error", (err) => {
  console.error(`failed to spawn claude: ${err.message}`);
  process.exit(127);
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
