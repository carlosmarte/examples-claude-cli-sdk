#!/usr/bin/env python3
"""Start-up instructions — Python driver for the `claude` CLI.

Inject behavioral rules at launch time via `--append-system-prompt`
(additive — keeps Claude Code's default persona and tool knowledge) or
`--system-prompt` (strict override). This example uses the append variant;
flip APPEND to False to override.

Pattern reference: CLI.md §2.

Run:
    python3 run.py
    python3 run.py "Describe HTTP PATCH"
"""

from __future__ import annotations

import shutil
import subprocess
import sys


APPEND = True  # False → use --system-prompt (full override)

SYSTEM_RULES = (
    "You must reply with a single valid JSON object — "
    "keys: method, idempotent, safe, summary. "
    "summary is a one-sentence string. "
    "No prose outside the JSON, no markdown fences, no preamble."
)

DEFAULT_PROMPT = "Describe the HTTP DELETE method in one short paragraph."


def main() -> int:
    if shutil.which("claude") is None:
        print("`claude` CLI not found on PATH", file=sys.stderr)
        return 127

    prompt = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PROMPT
    system_flag = "--append-system-prompt" if APPEND else "--system-prompt"

    return subprocess.run([
        "claude",
        "-p", prompt,
        system_flag, SYSTEM_RULES,
    ]).returncode


if __name__ == "__main__":
    sys.exit(main())
