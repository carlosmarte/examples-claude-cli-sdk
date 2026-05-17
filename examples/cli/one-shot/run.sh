#!/usr/bin/env bash
# One-shot — raw CLI
#
# The smallest useful invocation: hand Claude a prompt with `-p` / `--print` and
# let it run, emit the result to stdout, and exit. No interactive UI, no
# session state retained between runs. Mirrors examples/nodejs/simple-sdk/01-hello-world.mjs
# but drives the CLI subprocess instead of the in-process SDK.
#
# Run:
#   ./run.sh
#   ./run.sh "Refactor index.js to use async/await instead of promises"
set -euo pipefail

PROMPT="${1:-What is 2 + 2? Reply with only the digit.}"

claude -p "$PROMPT"
