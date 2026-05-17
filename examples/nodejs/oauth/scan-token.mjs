#!/usr/bin/env node
// scan-token.mjs — locate cached Anthropic / Claude API credentials on disk
// and in the environment. Read-only.
//
// Usage:
//   node scan-token.mjs                 # redacted preview
//   node scan-token.mjs --show          # print full tokens (DANGEROUS)
//   node scan-token.mjs --json          # structured findings, one JSON object per line
//
// See README.md for the scope caveat: ANTHROPIC_API_KEY is a long-lived secret
// with full account scope — treat any leak as a rotation event and revoke at
// console.anthropic.com → API Keys → revoke.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { homedir, platform } from "node:os";

const argv = new Set(process.argv.slice(2));
const SHOW = argv.has("--show"); // DANGEROUS — prints raw secrets
const JSON_OUT = argv.has("--json");

// --- candidate locations ---------------------------------------------------
const home = homedir();
const xdgCache = process.env.XDG_CACHE_HOME || join(home, ".cache");
const xdgConfig = process.env.XDG_CONFIG_HOME || join(home, ".config");

const candidates = [];

// Anthropic SDK config
if (process.env.ANTHROPIC_CONFIG_DIR) candidates.push(process.env.ANTHROPIC_CONFIG_DIR);
candidates.push(join(xdgConfig, "anthropic"));

// Claude Code session / config
candidates.push(join(home, ".claude"));
candidates.push(join(xdgConfig, "claude-code"));

// Platform-specific Claude app caches
if (platform() === "darwin") {
  candidates.push(join(home, "Library", "Application Support", "Claude"));
  candidates.push(join(home, "Library", "Caches", "Claude"));
} else if (platform() === "win32") {
  if (process.env.LOCALAPPDATA) candidates.push(join(process.env.LOCALAPPDATA, "Claude"));
} else {
  candidates.push(join(xdgCache, "claude"));
}

// AWS shared credentials (Bedrock path)
candidates.push(join(home, ".aws", "credentials"));
candidates.push(join(home, ".aws", "config"));

// Google Vertex service-account JSON
if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  candidates.push(process.env.GOOGLE_APPLICATION_CREDENTIALS);
}
candidates.push(join(xdgConfig, "gcloud", "application_default_credentials.json"));

// netrc (some HTTPS-proxy setups leak the Anthropic host here)
candidates.push(join(home, ".netrc"));

// --- env-var allowlist -----------------------------------------------------
const ENV_KEYS = [
  // Anthropic direct
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BEDROCK_BASE_URL",
  "ANTHROPIC_VERTEX_BASE_URL",
  // Provider gates
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
  // AWS / Bedrock
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
  "AWS_PROFILE",
  "AWS_REGION",
  // Google / Vertex
  "GOOGLE_APPLICATION_CREDENTIALS",
  "GOOGLE_CLOUD_PROJECT",
  "CLOUDSDK_CORE_PROJECT",
  "VERTEX_REGION",
];

// Also surface any CLAUDE_CODE_* vars set in the environment
for (const k of Object.keys(process.env)) {
  if (k.startsWith("CLAUDE_CODE_") && !ENV_KEYS.includes(k)) ENV_KEYS.push(k);
}

// --- skip filter -----------------------------------------------------------
const SKIP_EXT = new Set([
  ".db", ".wasm", ".so", ".dylib", ".a", ".zip", ".gz",
  ".png", ".jpg", ".jpeg", ".ico", ".pdf", ".bin",
]);
const MAX_SIZE = 1024 * 1024; // 1 MB

// --- key-shape patterns ----------------------------------------------------
// Anthropic API key: sk-ant- prefix
const ANTHROPIC_KEY_RE = /sk-ant-[A-Za-z0-9_-]{20,}/g;
// AWS access key ID (long-lived AKIA or session ASIA)
const AWS_KEY_RE = /(?:AKIA|ASIA)[0-9A-Z]{16}/g;

// JSON / INI key names whose values should be captured
const TOKEN_KEYS = new Set([
  "api_key", "anthropic_api_key", "anthropic_auth_token",
  "access_token", "refresh_token",
  "private_key",        // Vertex service-account
  "client_secret",
  "aws_secret_access_key",
  "aws_access_key_id",
  "aws_session_token",
]);

// INI-style key=value (AWS credentials file)
const INI_RE = /^[ \t]*(aws_access_key_id|aws_secret_access_key|aws_session_token)[ \t]*=[ \t]*([^\s#]+)/gim;

const findings = [];

// --- helpers ---------------------------------------------------------------
function redact(v) {
  if (SHOW) return v;
  if (v.length <= 12) return `[short:${v.length}c]`;
  return `${v.slice(0, 8)}…${v.slice(-4)}`;
}

function record(source, key, value) {
  if (!value) return;
  // Never print the PEM body even with --show; show line count instead
  if (key === "private_key" && value.includes("-----BEGIN")) {
    const lines = value.split("\n").length;
    findings.push({ source, key, preview: `[PEM block: ${lines} lines]`, length: value.length });
    return;
  }
  findings.push({ source, key, preview: redact(value), length: value.length });
}

function* walk(dir) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); }
  catch { return; }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile()) yield p;
  }
}

function scanFile(path) {
  if (SKIP_EXT.has(extname(path).toLowerCase())) return;
  let st; try { st = statSync(path); } catch { return; }
  if (st.size > MAX_SIZE || st.size === 0) return;

  let text;
  try { text = readFileSync(path, "utf-8"); } catch { return; }
  // Binary heuristic: NUL byte in first 4 KB
  if (text.slice(0, 4096).includes("\0")) return;

  // 1. Token-shaped substrings
  for (const m of text.matchAll(ANTHROPIC_KEY_RE)) record(path, "pattern:anthropic-key", m[0]);
  for (const m of text.matchAll(AWS_KEY_RE)) record(path, "pattern:aws-key-id", m[0]);

  // 2. JSON keys (recursive descent)
  if (path.endsWith(".json") || text.trimStart().startsWith("{")) {
    try {
      const parsed = JSON.parse(text);
      const visit = (obj, prefix = "") => {
        if (!obj || typeof obj !== "object") return;
        for (const [k, v] of Object.entries(obj)) {
          const full = prefix ? `${prefix}.${k}` : k;
          if (typeof v === "string" && TOKEN_KEYS.has(k) && v.length >= 8) {
            record(path, full, v);
          } else if (v && typeof v === "object") visit(v, full);
        }
      };
      visit(parsed);
    } catch { /* fall through to regex */ }
  }

  // 3. Regex pass for malformed / embedded JSON
  const kvRe = /"(api_key|anthropic_api_key|anthropic_auth_token|access_token|refresh_token|private_key|client_secret|aws_secret_access_key|aws_access_key_id|aws_session_token)"\s*:\s*"([^"]+)"/g;
  for (const m of text.matchAll(kvRe)) record(path, m[1], m[2]);

  // 4. INI-style (AWS credentials file)
  for (const m of text.matchAll(INI_RE)) record(path, m[1], m[2]);
}

// --- env vars --------------------------------------------------------------
for (const k of ENV_KEYS) {
  if (process.env[k]) record("env", k, process.env[k]);
}

// --- files -----------------------------------------------------------------
const seen = new Set();
for (const entry of candidates) {
  if (seen.has(entry)) continue;
  seen.add(entry);
  let st; try { st = statSync(entry); } catch { continue; }
  if (st.isDirectory()) {
    for (const f of walk(entry)) scanFile(f);
  } else if (st.isFile()) {
    scanFile(entry);
  }
}

// --- output ----------------------------------------------------------------
if (JSON_OUT) {
  for (const r of findings) console.log(JSON.stringify(r));
} else {
  console.log("# scan-token.mjs — read-only Anthropic credential scan (--show to reveal full tokens)");
  console.log("# Locations checked:");
  for (const d of candidates) console.log(`#   ${d}`);
  console.log();
  console.log("SOURCE".padEnd(60), "KEY".padEnd(35), "PREVIEW");
  console.log("------".padEnd(60), "---".padEnd(35), "-------");
  for (const r of findings) {
    console.log(r.source.padEnd(60), r.key.padEnd(35), `${r.preview}  (len=${r.length})`);
  }
  if (findings.length === 0) {
    console.log("(no credentials found — see README.md for setup instructions)");
  }

  // Provider summary
  console.log();
  const env = process.env;
  if (env.ANTHROPIC_API_KEY) {
    console.log("# Active provider: ANTHROPIC_API_KEY set → direct Anthropic API");
  } else if (env.CLAUDE_CODE_USE_BEDROCK === "1" && (env.AWS_ACCESS_KEY_ID || env.AWS_PROFILE)) {
    console.log("# Active provider: CLAUDE_CODE_USE_BEDROCK=1 + AWS creds present → Bedrock");
  } else if (env.CLAUDE_CODE_USE_VERTEX === "1" && env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.log("# Active provider: CLAUDE_CODE_USE_VERTEX=1 + GOOGLE_APPLICATION_CREDENTIALS set → Vertex");
  } else {
    console.log("# Active provider: undetermined — set ANTHROPIC_API_KEY, or configure Bedrock/Vertex");
  }
}
