#!/usr/bin/env bash
# Start-up instructions — raw CLI
#
# Inject behavioral rules at launch time with one of two flags:
#   --append-system-prompt   keep Claude Code's default persona AND add rules
#   --system-prompt          replace the default persona entirely
#
# This script uses the *append* variant (the safer default — Claude retains
# its built-in tool knowledge and just gets additional guardrails). Swap to
# `--system-prompt` for the strict-override variant shown in CLI.md §2.
#
# Pattern reference: CLI.md §2 "Providing Instructions at Startup (System Prompts)".
#
# Run:
#   ./run.sh
#   ./run.sh "Describe HTTP PATCH"
set -euo pipefail

SYSTEM_RULES='You must reply with a single valid JSON object — keys: method, idempotent, safe, summary. summary is a one-sentence string. No prose outside the JSON, no markdown fences, no preamble.'

PROMPT="${1:-Describe the HTTP DELETE method in one short paragraph.}"

claude -p "$PROMPT" \
  --append-system-prompt "$SYSTEM_RULES"
