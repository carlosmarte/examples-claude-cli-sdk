---
name: example-sdk-graceful-shutdown
description: Port the graceful-shutdown example — cleanup must run on success, on throw, and on SIGINT/SIGTERM so the underlying Claude Code subprocess (Python) or aborted in-flight request (TS) never leaks. Reference is the "06 — Graceful shutdown & interruption" example in SDK.md.
tools: Read, Glob, Grep, Bash
model: sonnet
---

# Example — SDK Graceful Shutdown

## Pattern Summary

The Claude Agent SDK owns a Claude Code subprocess (Python: shells out to the binary on `PATH`) or an in-flight HTTPS connection (TS: bundled-binary or native fetch). Either way the consumer needs three independent paths to clean up: the success path, the exception path, and the signal-interrupted path (Ctrl-C / SIGTERM). Python uses `async with ClaudeSDKClient() as client` for context-manager-driven disconnect plus `client.interrupt()` for SIGINT-style cancellation, registered via `loop.add_signal_handler`. TS uses an `AbortController` whose `signal` is passed via `options.abortController` and triggered from `process.on("SIGINT", () => controller.abort())`; the `for await` loop then surfaces an `AbortError` that must be caught and swallowed.

## Root Cause

A naive shutdown is `await query()` at the end of `main` — fine on the happy path, broken when any prior `await` throws, broken when the user hits Ctrl-C. Each missed path leaves either a Claude Code subprocess running (Python) or an in-flight request consuming an API quota slot (TS). The leaked subprocesses accumulate across runs and the user eventually notices when they hit a fd / process / quota limit. The Python `async with` block handles disconnect on both success and exception automatically; the gap is wiring `client.interrupt()` to OS signals. TS has no client to dispose, but the `AbortController` must be wired to signals AND the `AbortError` must be caught (an uncaught `AbortError` exits 1 with a confusing stack trace).

## Detection Signals

- Target-language repo has SDK examples but none demonstrating signal handling
- Existing port omits `async with` (Python) and never calls `disconnect()` explicitly
- Existing port creates an `AbortController` (TS) but does not wire it to SIGINT/SIGTERM, or wires it without catching the resulting `AbortError`
- Existing port catches `AbortError` together with other errors and re-throws — Ctrl-C becomes a noisy crash instead of a clean exit
- An ops report mentions accumulated subprocesses, leaked sessions, or stuck Claude Code processes on repeated runs

## Validation Steps

1. Read SDK.md §06 (the "Graceful shutdown & interruption" example) as reference — note both the Python `async with` + `loop.add_signal_handler` form and the TS `AbortController` + `process.on` form
2. Confirm the target language has:
   - A context-manager equivalent (`async with` in Python, `using` in C#, RAII in Rust) OR a try/finally that runs cleanup on exception
   - Signal-handler registration that can call async cleanup (`signal.signal` in Python, `signal.Notify` channel in Go, `tokio::signal` in Rust)
   - An abort/cancel primitive that the SDK accepts (Python: `client.interrupt()`; TS: `AbortController`; Go: `context.Context` with cancellation)
3. Confirm the target language's process-exit primitive (`process.exit`, `sys.exit`, `os.Exit`) accepts a numeric code

## Remediation Actions

Port by reproducing the three-path discipline:

1. **Python — wrap the work in `async with ClaudeSDKClient() as client`** — disconnect runs on both happy path and exception path automatically
2. **Python — register signal handlers BEFORE running the query** — `loop.add_signal_handler(sig, lambda: asyncio.create_task(client.interrupt()))` for SIGINT and SIGTERM
3. **TS — construct an `AbortController` outside the try block** — pass `controller.signal` (via `options.abortController`) to `query()`
4. **TS — register `process.on("SIGINT", () => controller.abort())` and same for SIGTERM** BEFORE entering the `for await` loop
5. **TS — wrap the `for await` loop in try/catch and check the error name** — `if ((err as any).name !== "AbortError") throw err`. AbortError on Ctrl-C is expected; any other error should re-throw
6. **Catch and report at the outermost level** — the example wraps `asyncio.run(main())` in try/except (Python) and uses a top-level try/catch (TS) so unexpected errors print a message and exit non-zero, while expected aborts exit cleanly

## Prevention Guardrails

- Naming: `06-graceful-shutdown.<ext>` — sixth numbered example, after all the simple roundtrip variants
- Reviewer checklist (Python): `ClaudeSDKClient` is used inside `async with`; signal handlers call `client.interrupt()` not `os._exit()`; the outer `asyncio.run` is wrapped in try/except for unexpected errors
- Reviewer checklist (TS): `AbortController` constructed outside try; SIGINT + SIGTERM both wired; `AbortError` filtered in the catch
- Smoke test: spawn the example, send SIGINT after 1 s, confirm the parent process exits within 2 s AND no orphan `claude-code` subprocesses remain
- Lint rule (if available): every `ClaudeSDKClient(` (Python) must be inside an `async with` or matched by an explicit `.disconnect()`; every TS `query(` with a long-running prompt should have an `abortController` option

## Cross-Project Application

1. Search the target codebase for SDK entrypoints; count instances vs. matching cleanup paths
2. For each entrypoint, confirm at least one path to cleanup from a signal handler
3. Check for the anti-pattern of registering signal handlers that call `process.exit` directly without first triggering the SDK's abort/cancel primitive — the in-flight request will continue billing until the network notices

## Usage

When invoked with a target language:

1. Run **Detection Signals**
2. Read SDK.md §06
3. Emit a target-language port following **Remediation Actions** — three independent paths to cleanup
4. Apply **Prevention Guardrails** — context-manager scoping, signal wiring, AbortError filter
5. Report PASS / WARN / FAIL
