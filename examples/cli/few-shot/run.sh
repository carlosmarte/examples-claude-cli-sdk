#!/usr/bin/env bash
# Few-shot — raw CLI
#
# Define a custom agent inline via `--agents '<json>'` and select it with
# `--agent <name>`. The agent's `prompt` field carries the few-shot examples
# (Input → Output pairs) that pin Claude's behavior to a specific transform.
# `-p` keeps the invocation non-interactive.
#
# Pattern reference: CLI.md §3 "Implementing Few-Shot Prompting (Using Custom Agents)".
#
# Run:
#   ./run.sh
#   ./run.sh "Rewrite: try { fs.readFile(p); } catch(e) { console.log(e); }"
set -euo pipefail

# Heredoc with a quoted delimiter (<<'JSON') keeps the body verbatim — no
# shell expansion, no escaping of embedded single quotes or backslashes.
AGENTS_JSON=$(cat <<'JSON'
{
  "cleaner": {
    "description": "Rewrites sloppy JavaScript error handling into structured logger form",
    "prompt": "You are a strict code formatter. Apply this transformation exactly, with no commentary.\n\nInput:  catch (e) { console.log(e); }\nOutput: catch (error) { logger.error({ error }, \"operation failed\"); }\n\nInput:  catch(err) { console.error('bad', err); }\nOutput: catch (error) { logger.error({ error }, \"unexpected failure\"); }\n\nRewrite the snippet the user provides using the same pattern. Output ONLY the rewritten code — no prose, no markdown fences."
  }
}
JSON
)

PROMPT="${1:-Rewrite this snippet using the cleaner pattern:
try { db.connect(); } catch(e) { console.log(e); }}"

claude -p "$PROMPT" \
  --agents "$AGENTS_JSON" \
  --agent cleaner
