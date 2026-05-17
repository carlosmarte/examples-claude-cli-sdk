#!/usr/bin/env python3
"""One-shot — Python driver for the `claude` CLI.

Shells out to `claude -p "<prompt>"`, inherits stdio so the result streams
straight to the parent terminal, and propagates the exit code. Python
equivalent of examples/nodejs/simple-sdk/01-hello-world.mjs but driving the
CLI subprocess instead of the in-process SDK.

Run:
    python3 run.py
    python3 run.py "Refactor index.js to use async/await instead of promises"
"""

from __future__ import annotations

import shutil
import subprocess
import sys


def main() -> int:
    if shutil.which("claude") is None:
        print("`claude` CLI not found on PATH", file=sys.stderr)
        return 127

    prompt = sys.argv[1] if len(sys.argv) > 1 else "What is 2 + 2? Reply with only the digit."
    return subprocess.run(["claude", "-p", prompt]).returncode


if __name__ == "__main__":
    sys.exit(main())
