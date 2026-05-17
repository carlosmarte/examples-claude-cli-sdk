// Few-shot — Rust driver for the `claude` CLI.
//
// The `--agents` JSON is stored as a raw string literal (`r#"..."#`) so
// backslash sequences like `\n` and embedded double quotes are passed
// through verbatim — the receiving JSON parser handles the escapes.
// Pattern reference: CLI.md §3.
//
// Run:
//   rustc main.rs -o run && ./run
//   ./run "Rewrite: try { fs.readFile(p); } catch(e) { console.log(e); }"

use std::env;
use std::process::{Command, exit};

const AGENTS_JSON: &str = r#"{
  "cleaner": {
    "description": "Rewrites sloppy JavaScript error handling into structured logger form",
    "prompt": "You are a strict code formatter. Apply this transformation exactly, with no commentary.\n\nInput:  catch (e) { console.log(e); }\nOutput: catch (error) { logger.error({ error }, \"operation failed\"); }\n\nInput:  catch(err) { console.error('bad', err); }\nOutput: catch (error) { logger.error({ error }, \"unexpected failure\"); }\n\nRewrite the snippet the user provides using the same pattern. Output ONLY the rewritten code — no prose, no markdown fences."
  }
}"#;

const DEFAULT_PROMPT: &str =
    "Rewrite this snippet using the cleaner pattern:\ntry { db.connect(); } catch(e) { console.log(e); }";

fn main() {
    let prompt = env::args().nth(1).unwrap_or_else(|| DEFAULT_PROMPT.to_string());

    let status = match Command::new("claude")
        .args(["-p", &prompt, "--agents", AGENTS_JSON, "--agent", "cleaner"])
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
