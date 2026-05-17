// Start-up instructions — Rust driver for the `claude` CLI.
//
// Inject behavioral rules at launch time via `--append-system-prompt`
// (additive — keeps Claude Code's default persona and tool knowledge) or
// `--system-prompt` (strict override). This example uses the append variant;
// flip APPEND to false to override.
//
// Pattern reference: CLI.md §2.
//
// Run:
//   rustc main.rs -o run && ./run
//   ./run "Describe HTTP PATCH"

use std::env;
use std::process::{Command, exit};

const APPEND: bool = true; // false → --system-prompt (full override)

const SYSTEM_RULES: &str = "You must reply with a single valid JSON object — \
keys: method, idempotent, safe, summary. \
summary is a one-sentence string. \
No prose outside the JSON, no markdown fences, no preamble.";

const DEFAULT_PROMPT: &str = "Describe the HTTP DELETE method in one short paragraph.";

fn main() {
    let prompt = env::args().nth(1).unwrap_or_else(|| DEFAULT_PROMPT.to_string());
    let system_flag = if APPEND { "--append-system-prompt" } else { "--system-prompt" };

    let status = match Command::new("claude")
        .args(["-p", &prompt, system_flag, SYSTEM_RULES])
        .status()
    {
        Ok(s) => s,
        Err(err) => {
            eprintln!("failed to run claude: {err}");
            exit(127);
        }
    };

    exit(status.code().unwrap_or(1));
}
