// One-shot — Rust driver for the `claude` CLI.
//
// Spawns `claude -p "<prompt>"` with std::process::Command, inherits the
// parent's stdio so output streams through, and forwards the exit code.
// Single-file Rust — compile and run with `rustc main.rs && ./main "..."`.
//
// Run:
//   rustc main.rs -o run && ./run
//   ./run "Refactor index.js to use async/await instead of promises"

use std::env;
use std::process::{Command, exit};

fn main() {
    let prompt = env::args()
        .nth(1)
        .unwrap_or_else(|| "What is 2 + 2? Reply with only the digit.".to_string());

    let status = match Command::new("claude").args(["-p", &prompt]).status() {
        Ok(s) => s,
        Err(err) => {
            eprintln!("failed to run claude: {err}");
            exit(127);
        }
    };

    exit(status.code().unwrap_or(1));
}
