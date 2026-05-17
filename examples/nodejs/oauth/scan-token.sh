#!/usr/bin/env bash
# scan-token.sh — locate cached Anthropic / Claude API credentials on disk and
# in the environment. Read-only.
#
# Usage:
#   ./scan-token.sh              # redacted preview of any credentials found
#   ./scan-token.sh --show       # print full tokens (DANGEROUS, never pipe to logs)
#   ./scan-token.sh --json       # emit structured findings as NDJSON lines
#
# See README.md for the scope caveat: ANTHROPIC_API_KEY is a long-lived secret
# with full account scope — treat any leak as a rotation event and revoke at
# console.anthropic.com -> API Keys -> revoke.

set -u

SHOW=0
JSON=0
for arg in "$@"; do
  case "$arg" in
    --show) SHOW=1 ;;
    --json) JSON=1 ;;
    -h|--help)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "unknown arg: $arg" >&2; exit 2 ;;
  esac
done

# --- candidate locations ---------------------------------------------------
HOME_DIR="$HOME"
XDG_CONFIG="${XDG_CONFIG_HOME:-$HOME_DIR/.config}"
XDG_CACHE="${XDG_CACHE_HOME:-$HOME_DIR/.cache}"

candidates=()

# Anthropic SDK config
[ -n "${ANTHROPIC_CONFIG_DIR:-}" ] && candidates+=("$ANTHROPIC_CONFIG_DIR")
candidates+=("$XDG_CONFIG/anthropic")

# Claude Code session / config
candidates+=("$HOME_DIR/.claude")
candidates+=("$XDG_CONFIG/claude-code")

# Platform-specific Claude app caches
case "$(uname -s)" in
  Darwin)
    candidates+=("$HOME_DIR/Library/Application Support/Claude")
    candidates+=("$HOME_DIR/Library/Caches/Claude")
    ;;
  Linux)
    candidates+=("$XDG_CACHE/claude")
    ;;
  MINGW*|MSYS*|CYGWIN*)
    [ -n "${LOCALAPPDATA:-}" ] && candidates+=("$LOCALAPPDATA/Claude")
    ;;
esac

# AWS shared credentials (Bedrock path)
candidates+=("$HOME_DIR/.aws/credentials")
candidates+=("$HOME_DIR/.aws/config")

# Google Vertex service-account JSON
[ -n "${GOOGLE_APPLICATION_CREDENTIALS:-}" ] && candidates+=("$GOOGLE_APPLICATION_CREDENTIALS")
candidates+=("$XDG_CONFIG/gcloud/application_default_credentials.json")

# netrc
candidates+=("$HOME_DIR/.netrc")

# --- env-var allowlist -------------------------------------------------------
env_keys=(
  # Anthropic direct
  ANTHROPIC_API_KEY
  ANTHROPIC_AUTH_TOKEN
  ANTHROPIC_BEDROCK_BASE_URL
  ANTHROPIC_VERTEX_BASE_URL
  # Provider gates
  CLAUDE_CODE_USE_BEDROCK
  CLAUDE_CODE_USE_VERTEX
  CLAUDE_CODE_USE_FOUNDRY
  # AWS / Bedrock
  AWS_ACCESS_KEY_ID
  AWS_SECRET_ACCESS_KEY
  AWS_SESSION_TOKEN
  AWS_PROFILE
  AWS_REGION
  # Google / Vertex
  GOOGLE_APPLICATION_CREDENTIALS
  GOOGLE_CLOUD_PROJECT
  CLOUDSDK_CORE_PROJECT
  VERTEX_REGION
)

# Also surface any CLAUDE_CODE_* vars not already in the list
while IFS='=' read -r k _; do
  case "$k" in CLAUDE_CODE_*)
    found=0
    for ek in "${env_keys[@]}"; do [ "$ek" = "$k" ] && found=1 && break; done
    [ "$found" -eq 0 ] && env_keys+=("$k")
    ;;
  esac
done < <(env)

# --- helpers ----------------------------------------------------------------
redact() {
  local v="$1"
  local n=${#v}
  if [ "$SHOW" -eq 1 ]; then printf '%s' "$v"; return; fi
  if [ "$n" -le 12 ]; then printf '%s' "[short:${n}c]"; return; fi
  printf '%s…%s' "${v:0:8}" "${v: -4}"
}

emit() {
  local source="$1" key="$2" val="$3"
  local preview; preview="$(redact "$val")"
  if [ "$JSON" -eq 1 ]; then
    printf '{"source":"%s","key":"%s","preview":"%s","length":%d}\n' \
      "$source" "$key" "$preview" "${#val}"
  else
    printf '%-60s %-35s %s  (len=%d)\n' "$source" "$key" "$preview" "${#val}"
  fi
}

# --- token-shape patterns ---------------------------------------------------
# Anthropic API key
ANTHROPIC_KEY_RE='sk-ant-[A-Za-z0-9_-]{20,}'
# AWS access key ID (long-lived AKIA or session ASIA)
AWS_KEY_RE='(AKIA|ASIA)[0-9A-Z]{16}'

scan_file() {
  local f="$1"
  [ -f "$f" ] || return 0
  case "$f" in
    *.db|*.wasm|*.so|*.dylib|*.a|*.zip|*.gz|*.png|*.jpg|*.jpeg|*.ico|*.pdf|*.bin) return 0 ;;
  esac
  local size
  size=$(stat -f%z "$f" 2>/dev/null || stat -c%s "$f" 2>/dev/null || echo 0)
  [ "$size" -gt 1048576 ] && return 0
  [ "$size" -eq 0 ] && return 0

  # Binary heuristic: NUL byte in first 4 KB
  if LC_ALL=C grep -qP '\x00' <(head -c 4096 "$f") 2>/dev/null; then return 0; fi

  # 1. Anthropic key-shaped substrings
  local hits
  hits=$(grep -aoE "$ANTHROPIC_KEY_RE" "$f" 2>/dev/null | sort -u)
  if [ -n "$hits" ]; then
    while IFS= read -r tok; do emit "$f" "pattern:anthropic-key" "$tok"; done <<<"$hits"
  fi

  # 2. AWS key-shaped substrings
  hits=$(grep -aoE "$AWS_KEY_RE" "$f" 2>/dev/null | sort -u)
  if [ -n "$hits" ]; then
    while IFS= read -r tok; do emit "$f" "pattern:aws-key-id" "$tok"; done <<<"$hits"
  fi

  # 3. JSON-style key/value pairs for known credential fields
  local kv
  kv=$(grep -aoE '"(api_key|anthropic_api_key|anthropic_auth_token|access_token|refresh_token|private_key|client_secret|aws_secret_access_key|aws_access_key_id|aws_session_token)"[[:space:]]*:[[:space:]]*"[^"]+"' "$f" 2>/dev/null)
  if [ -n "$kv" ]; then
    while IFS= read -r line; do
      local k v
      k=$(printf '%s' "$line" | sed -E 's/^"([^"]+)".*/\1/')
      v=$(printf '%s' "$line" | sed -E 's/.*"([^"]+)"[[:space:]]*$/\1/')
      # Skip PEM blocks (private_key); emit a placeholder instead
      if [ "$k" = "private_key" ] && printf '%s' "$v" | grep -q 'BEGIN'; then
        emit "$f" "$k" "[PEM block]"
      elif [ -n "$v" ] && [ "${#v}" -ge 8 ]; then
        emit "$f" "$k" "$v"
      fi
    done <<<"$kv"
  fi

  # 4. INI-style (AWS credentials file)
  local ini
  ini=$(grep -iaoE '(aws_access_key_id|aws_secret_access_key|aws_session_token)[[:space:]]*=[[:space:]]*[^[:space:]#]+' "$f" 2>/dev/null)
  if [ -n "$ini" ]; then
    while IFS= read -r line; do
      local k v
      k=$(printf '%s' "$line" | sed -E 's/^([^=]+)[[:space:]]*=.*/\1/' | tr -d ' ')
      v=$(printf '%s' "$line" | sed -E 's/^[^=]+=[[:space:]]*//')
      [ -n "$v" ] && emit "$f" "$k" "$v"
    done <<<"$ini"
  fi
}

# --- header ----------------------------------------------------------------
[ "$JSON" -eq 0 ] && {
  echo "# scan-token.sh — read-only Anthropic credential scan (--show to reveal full tokens)"
  echo "# Locations checked:"
  for d in "${candidates[@]}"; do echo "#   $d"; done
  echo
  printf '%-60s %-35s %s\n' "SOURCE" "KEY" "PREVIEW"
  printf '%-60s %-35s %s\n' "------" "---" "-------"
}

# --- env vars ---------------------------------------------------------------
for k in "${env_keys[@]}"; do
  v="${!k:-}"
  [ -n "$v" ] && emit "env" "$k" "$v"
done

# --- files ------------------------------------------------------------------
seen=""
for entry in "${candidates[@]}"; do
  case ":$seen:" in *":$entry:"*) continue ;; esac
  seen="$seen:$entry"
  if [ -d "$entry" ]; then
    while IFS= read -r f; do scan_file "$f"; done < <(find "$entry" -type f 2>/dev/null)
  elif [ -f "$entry" ]; then
    scan_file "$entry"
  fi
done

# --- footer -----------------------------------------------------------------
if [ "$JSON" -eq 0 ]; then
  echo
  # Provider summary
  if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
    echo "# Active provider: ANTHROPIC_API_KEY set -> direct Anthropic API"
  elif [ "${CLAUDE_CODE_USE_BEDROCK:-}" = "1" ] && \
       { [ -n "${AWS_ACCESS_KEY_ID:-}" ] || [ -n "${AWS_PROFILE:-}" ]; }; then
    echo "# Active provider: CLAUDE_CODE_USE_BEDROCK=1 + AWS creds present -> Bedrock"
  elif [ "${CLAUDE_CODE_USE_VERTEX:-}" = "1" ] && [ -n "${GOOGLE_APPLICATION_CREDENTIALS:-}" ]; then
    echo "# Active provider: CLAUDE_CODE_USE_VERTEX=1 + GOOGLE_APPLICATION_CREDENTIALS set -> Vertex"
  else
    echo "# Active provider: undetermined — set ANTHROPIC_API_KEY, or configure Bedrock/Vertex"
  fi
fi
