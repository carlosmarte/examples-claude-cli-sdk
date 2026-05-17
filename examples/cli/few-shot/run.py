#!/usr/bin/env python3
"""Few-shot — Python driver for the `claude` CLI.

Builds the `--agents` JSON via json.dumps (correct escaping by construction)
and shells out with `-p`, `--agents`, `--agent` so Claude follows the
`cleaner` persona's Input → Output examples. Pattern reference: CLI.md §3.

Run:
    python3 run.py
    python3 run.py "Rewrite: try { fs.readFile(p); } catch(e) { console.log(e); }"
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys


AGENT_PROMPT = "\n".join([
    "You are a strict code formatter. Apply this transformation exactly, with no commentary.",
    "",
    "Input:  catch (e) { console.log(e); }",
    'Output: catch (error) { logger.error({ error }, "operation failed"); }',
    "",
    "Input:  catch(err) { console.error('bad', err); }",
    'Output: catch (error) { logger.error({ error }, "unexpected failure"); }',
    "",
    "Rewrite the snippet the user provides using the same pattern. "
    "Output ONLY the rewritten code — no prose, no markdown fences.",
])

AGENTS = {
    "cleaner": {
        "description": "Rewrites sloppy JavaScript error handling into structured logger form",
        "prompt": AGENT_PROMPT,
    },
}

DEFAULT_PROMPT = "\n".join([
    "Rewrite this snippet using the cleaner pattern:",
    "try { db.connect(); } catch(e) { console.log(e); }",
])


def main() -> int:
    if shutil.which("claude") is None:
        print("`claude` CLI not found on PATH", file=sys.stderr)
        return 127

    prompt = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PROMPT
    return subprocess.run([
        "claude",
        "-p", prompt,
        "--agents", json.dumps(AGENTS),
        "--agent", "cleaner",
    ]).returncode


if __name__ == "__main__":
    sys.exit(main())
