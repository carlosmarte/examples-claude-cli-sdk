#!/usr/bin/env python3
"""scan_token.py — locate cached Anthropic / Claude API credentials on disk
and in the environment. Read-only.

Usage:
    python3 scan_token.py              # redacted preview
    python3 scan_token.py --show       # print full tokens (DANGEROUS)
    python3 scan_token.py --json       # one JSON object per line

See README.md for the scope caveat: ANTHROPIC_API_KEY is a long-lived secret
with full account scope — treat any leak as a rotation event and revoke at
console.anthropic.com -> API Keys -> revoke.
"""

import argparse
import json
import os
import re
import sys
from pathlib import Path

# --- key-shape patterns -----------------------------------------------------
# Anthropic API key
ANTHROPIC_KEY_RE = re.compile(r"sk-ant-[A-Za-z0-9_-]{20,}")
# AWS access key ID (long-lived AKIA or session ASIA)
AWS_KEY_RE = re.compile(r"(?:AKIA|ASIA)[0-9A-Z]{16}")

# JSON / INI key names whose values should be captured
TOKEN_KEYS = {
    "api_key", "anthropic_api_key", "anthropic_auth_token",
    "access_token", "refresh_token",
    "private_key",            # Vertex service-account
    "client_secret",
    "aws_secret_access_key",
    "aws_access_key_id",
    "aws_session_token",
}

# Regex pass for malformed / embedded JSON
KV_RE = re.compile(
    r'"(api_key|anthropic_api_key|anthropic_auth_token|access_token|refresh_token'
    r'|private_key|client_secret|aws_secret_access_key|aws_access_key_id|aws_session_token)"'
    r'\s*:\s*"([^"]+)"'
)

# INI-style key = value (AWS credentials file)
INI_RE = re.compile(
    r"^[ \t]*(aws_access_key_id|aws_secret_access_key|aws_session_token)[ \t]*=[ \t]*([^\s#]+)",
    re.MULTILINE | re.IGNORECASE,
)

SKIP_EXT = {".db", ".wasm", ".so", ".dylib", ".a", ".zip", ".gz",
            ".png", ".jpg", ".jpeg", ".ico", ".pdf", ".bin"}
MAX_SIZE = 1024 * 1024  # 1 MB

# --- env-var allowlist -------------------------------------------------------
BASE_ENV_KEYS = [
    # Anthropic direct
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BEDROCK_BASE_URL",
    "ANTHROPIC_VERTEX_BASE_URL",
    # Provider gates
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_FOUNDRY",
    # AWS / Bedrock
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_SESSION_TOKEN",
    "AWS_PROFILE",
    "AWS_REGION",
    # Google / Vertex
    "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_CLOUD_PROJECT",
    "CLOUDSDK_CORE_PROJECT",
    "VERTEX_REGION",
]


def env_keys() -> list[str]:
    keys = list(BASE_ENV_KEYS)
    for k in os.environ:
        if k.startswith("CLAUDE_CODE_") and k not in keys:
            keys.append(k)
    return keys


def candidate_paths() -> list[Path]:
    home = Path.home()
    xdg_cache = Path(os.environ.get("XDG_CACHE_HOME", home / ".cache"))
    xdg_config = Path(os.environ.get("XDG_CONFIG_HOME", home / ".config"))
    out: list[Path] = []

    # Anthropic SDK config
    if v := os.environ.get("ANTHROPIC_CONFIG_DIR"):
        out.append(Path(v))
    out.append(xdg_config / "anthropic")

    # Claude Code session / config
    out.append(home / ".claude")
    out.append(xdg_config / "claude-code")

    # Platform-specific Claude app caches
    if sys.platform == "darwin":
        out.append(home / "Library" / "Application Support" / "Claude")
        out.append(home / "Library" / "Caches" / "Claude")
    elif sys.platform == "win32":
        if v := os.environ.get("LOCALAPPDATA"):
            out.append(Path(v) / "Claude")
    else:
        out.append(xdg_cache / "claude")

    # AWS shared credentials (Bedrock path)
    out.append(home / ".aws" / "credentials")
    out.append(home / ".aws" / "config")

    # Google Vertex service-account JSON
    if v := os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
        out.append(Path(v))
    out.append(xdg_config / "gcloud" / "application_default_credentials.json")

    # netrc
    out.append(home / ".netrc")

    return out


def redact(value: str, show: bool) -> str:
    if show:
        return value
    if len(value) <= 12:
        return f"[short:{len(value)}c]"
    return f"{value[:8]}…{value[-4:]}"


def visit_json(obj, prefix: str, sink) -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            full = f"{prefix}.{k}" if prefix else k
            if isinstance(v, str) and k in TOKEN_KEYS and len(v) >= 8:
                sink(full, v)
            elif isinstance(v, (dict, list)):
                visit_json(v, full, sink)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            visit_json(v, f"{prefix}[{i}]", sink)


def scan_file(path: Path, findings: list, show: bool) -> None:
    if path.suffix.lower() in SKIP_EXT:
        return
    try:
        size = path.stat().st_size
    except OSError:
        return
    if size == 0 or size > MAX_SIZE:
        return
    try:
        text = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return
    if "\0" in text[:4096]:
        return

    src = str(path)

    def add(key: str, val: str) -> None:
        if not val:
            return
        # Never print the PEM body even with --show
        if key == "private_key" and "-----BEGIN" in val:
            lines = val.count("\n") + 1
            findings.append({
                "source": src, "key": key,
                "preview": f"[PEM block: {lines} lines]", "length": len(val),
            })
            return
        findings.append({
            "source": src, "key": key,
            "preview": redact(val, show), "length": len(val),
        })

    # 1. Token-shaped substrings
    for m in ANTHROPIC_KEY_RE.finditer(text):
        add("pattern:anthropic-key", m.group(0))
    for m in AWS_KEY_RE.finditer(text):
        add("pattern:aws-key-id", m.group(0))

    # 2. JSON keys (recursive descent)
    if path.suffix == ".json" or text.lstrip().startswith("{"):
        try:
            visit_json(json.loads(text), "", add)
        except json.JSONDecodeError:
            pass

    # 3. Regex pass for malformed / embedded JSON
    for m in KV_RE.finditer(text):
        add(m.group(1), m.group(2))

    # 4. INI-style (AWS credentials file)
    for m in INI_RE.finditer(text):
        add(m.group(1), m.group(2))


def provider_summary() -> str:
    env = os.environ
    if env.get("ANTHROPIC_API_KEY"):
        return "Active provider: ANTHROPIC_API_KEY set -> direct Anthropic API"
    if env.get("CLAUDE_CODE_USE_BEDROCK") == "1" and (
        env.get("AWS_ACCESS_KEY_ID") or env.get("AWS_PROFILE")
    ):
        return "Active provider: CLAUDE_CODE_USE_BEDROCK=1 + AWS creds present -> Bedrock"
    if env.get("CLAUDE_CODE_USE_VERTEX") == "1" and env.get("GOOGLE_APPLICATION_CREDENTIALS"):
        return "Active provider: CLAUDE_CODE_USE_VERTEX=1 + GOOGLE_APPLICATION_CREDENTIALS set -> Vertex"
    return "Active provider: undetermined — set ANTHROPIC_API_KEY, or configure Bedrock/Vertex"


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Scan for cached Anthropic / Claude API credentials."
    )
    ap.add_argument("--show", action="store_true",
                    help="print full credentials (default: redact)")
    ap.add_argument("--json", action="store_true",
                    help="emit one JSON object per finding")
    args = ap.parse_args()

    findings: list[dict] = []

    # Env vars first
    for k in env_keys():
        v = os.environ.get(k)
        if v:
            findings.append({
                "source": "env", "key": k,
                "preview": redact(v, args.show), "length": len(v),
            })

    # Files
    paths = candidate_paths()
    seen: set[Path] = set()
    for entry in paths:
        if entry in seen:
            continue
        seen.add(entry)
        if entry.is_dir():
            for path in entry.rglob("*"):
                if path.is_file():
                    scan_file(path, findings, args.show)
        elif entry.is_file():
            scan_file(entry, findings, args.show)

    if args.json:
        for r in findings:
            print(json.dumps(r))
        return 0

    print("# scan_token.py — read-only Anthropic credential scan (--show to reveal full tokens)")
    print("# Locations checked:")
    for p in paths:
        print(f"#   {p}")
    print()
    print(f"{'SOURCE':<60} {'KEY':<35} PREVIEW")
    print(f"{'------':<60} {'---':<35} -------")
    for r in findings:
        print(f"{r['source']:<60} {r['key']:<35} {r['preview']}  (len={r['length']})")
    if not findings:
        print("(no credentials found — see README.md for setup instructions)")

    print()
    print(f"# {provider_summary()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
