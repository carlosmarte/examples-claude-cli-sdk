# Claude Agent SDK

Anthropic's **Claude Agent SDK** is the developer library that exposes the same agent loop, context compaction, and built-in tools that power the `claude` CLI. You import it and drive Claude programmatically — no subprocess parsing, no manual tool dispatch.

Reference: <https://code.claude.com/docs/en/agent-sdk/>

---

## SDK Availability

| Language   | Package                              |
| ---------- | ------------------------------------ |
| TypeScript | `@anthropic-ai/claude-agent-sdk`     |
| Python     | `claude-agent-sdk` (≥ Python 3.10)   |

### Install

```bash
# TypeScript / Node
npm install @anthropic-ai/claude-agent-sdk

# Python
pip install claude-agent-sdk
```

> The TypeScript SDK bundles a native Claude Code binary as an optional dependency — no separate CLI install required. The Python SDK shells out to a Claude Code binary on `PATH`.

### Authentication

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

Bedrock / Vertex / Foundry / Claude-Platform-on-AWS are supported via `CLAUDE_CODE_USE_BEDROCK=1`, `CLAUDE_CODE_USE_VERTEX=1`, etc.

---

## Core Surface

Two entry points cover most use cases:

| API | When to use | Returns |
| --- | --- | --- |
| `query()` | Single prompt → stream of messages. The "fire-and-forget" form. | `AsyncIterator<Message>` |
| `ClaudeSDKClient` (Python) / streaming `query` input (TS) | Multi-turn, interruptible, long-lived session. | Client with `query()`, `receive_response()`, `interrupt()`, `disconnect()` |

Both run the **agent loop natively** — model invocation, tool-call parsing, tool execution, tool-result re-injection, and context compaction are all handled by the SDK.

### Configuration object

`ClaudeAgentOptions` (Python) / `options` (TS) — the same field names with python_case / camelCase translation:

| Field (Python / TS)                       | Purpose                                              |
| ----------------------------------------- | ---------------------------------------------------- |
| `allowed_tools` / `allowedTools`          | Whitelist of tools Claude may call                   |
| `permission_mode` / `permissionMode`      | `"default"`, `"acceptEdits"`, `"plan"`, `"bypassPermissions"` |
| `system_prompt` / `systemPrompt`          | Override or append to the system prompt              |
| `model`                                   | Model id (e.g. `"claude-sonnet-4-6"`)                |
| `cwd`                                     | Working directory for built-in tools                 |
| `mcp_servers` / `mcpServers`              | MCP server registry (stdio, SSE, or in-process SDK)  |
| `agents`                                  | Named sub-agent definitions                          |
| `hooks`                                   | Lifecycle callbacks (`PreToolUse`, `PostToolUse`, …) |
| `resume`                                  | Session id to continue                               |
| `setting_sources` / `settingSources`      | Restrict which `.claude/` dirs load                  |

---

## Programmatic Integration Examples

Each example is shown in both TypeScript and Python so you can pick the runtime that matches your project.

### 01 — Hello world

The smallest useful program: open a query, iterate messages, print the final result.

```typescript
// TypeScript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "What is 2 + 2?",
  options: { allowedTools: [] },
})) {
  if ("result" in message) console.log(message.result);
}
```

```python
# Python
import asyncio
from claude_agent_sdk import query, ClaudeAgentOptions


async def main() -> None:
    async for message in query(
        prompt="What is 2 + 2?",
        options=ClaudeAgentOptions(allowed_tools=[]),
    ):
        if hasattr(message, "result"):
            print(message.result)


asyncio.run(main())
```

### 02 — Multi-turn conversation

One client, several sequential prompts. Earlier turns are kept as context, so later prompts can refer back. Use `ClaudeSDKClient` (Python) or pass an async-iterable `prompt` (TS).

```typescript
// TypeScript
import { query } from "@anthropic-ai/claude-agent-sdk";

async function* prompts() {
  yield { type: "user", message: { role: "user", content: "One-line description of the Fibonacci sequence." } };
  yield { type: "user", message: { role: "user", content: "Now write a TypeScript function that returns the nth value." } };
  yield { type: "user", message: { role: "user", content: "Add a memoized version below the first one." } };
}

for await (const message of query({ prompt: prompts() })) {
  if ("result" in message) console.log(message.result);
}
```

```python
# Python
import asyncio
from claude_agent_sdk import ClaudeSDKClient, AssistantMessage, TextBlock

TURNS = [
    "One-line description of the Fibonacci sequence.",
    "Now write a Python function that returns the nth value.",
    "Add a memoized version below the first one.",
]


async def main() -> None:
    async with ClaudeSDKClient() as client:
        for prompt in TURNS:
            print(f"\n>>> {prompt}\n")
            await client.query(prompt)
            async for msg in client.receive_response():
                if isinstance(msg, AssistantMessage):
                    for block in msg.content:
                        if isinstance(block, TextBlock):
                            print(block.text)


asyncio.run(main())
```

### 03 — Streaming deltas

Both SDKs stream incrementally — every `AssistantMessage` arrives as soon as Claude produces it. Print chunks as they arrive instead of waiting for the final `ResultMessage`.

```typescript
// TypeScript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: "Write a haiku about garbage collection in JavaScript.",
})) {
  if (message.type === "assistant") {
    for (const block of message.message.content) {
      if (block.type === "text") process.stdout.write(block.text);
    }
  }
}
process.stdout.write("\n");
```

```python
# Python
import asyncio, sys
from claude_agent_sdk import query, AssistantMessage, TextBlock


async def main() -> None:
    async for msg in query(prompt="Write a haiku about Python's GIL."):
        if isinstance(msg, AssistantMessage):
            for block in msg.content:
                if isinstance(block, TextBlock):
                    sys.stdout.write(block.text)
                    sys.stdout.flush()
    sys.stdout.write("\n")


asyncio.run(main())
```

### 04 — Explain a code file

Let Claude *read the file itself* via the built-in `Read` tool — no need to slurp it into the prompt.

```typescript
// TypeScript
import { query } from "@anthropic-ai/claude-agent-sdk";

const target = process.argv[2];
if (!target) {
  console.error("usage: node 04-explain.mjs <file>");
  process.exit(1);
}

for await (const message of query({
  prompt: `Explain ${target} in 4-6 bullets. Call out subtle issues (races, swallowed errors, hidden side effects).`,
  options: { allowedTools: ["Read"] },
})) {
  if ("result" in message) console.log(message.result);
}
```

```python
# Python
import asyncio, sys
from claude_agent_sdk import query, ClaudeAgentOptions


async def main() -> None:
    if len(sys.argv) < 2:
        print("usage: python 04-explain.py <file>", file=sys.stderr)
        sys.exit(1)
    target = sys.argv[1]
    async for msg in query(
        prompt=f"Explain {target} in 4-6 bullets. Call out subtle issues (races, swallowed errors, hidden side effects).",
        options=ClaudeAgentOptions(allowed_tools=["Read"]),
    ):
        if hasattr(msg, "result"):
            print(msg.result)


asyncio.run(main())
```

### 05 — Commit message from staged diff

Let Claude run `git diff --cached` itself via the `Bash` tool.

```typescript
// TypeScript
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const message of query({
  prompt: [
    "Run `git diff --cached`. If it's empty, say so and stop.",
    "Otherwise write a Conventional Commits message:",
    "<type>(<scope>): <subject> on line one, blank line, then short body.",
    "Subject under 72 chars. Focus on the *why*.",
  ].join("\n"),
  options: { allowedTools: ["Bash"], permissionMode: "acceptEdits" },
})) {
  if ("result" in message) console.log(message.result);
}
```

```python
# Python
import asyncio
from claude_agent_sdk import query, ClaudeAgentOptions

PROMPT = "\n".join([
    "Run `git diff --cached`. If empty, say so and stop.",
    "Otherwise write a Conventional Commits message:",
    "<type>(<scope>): <subject> on line one, blank line, then short body.",
    "Subject under 72 chars. Focus on the *why*.",
])


async def main() -> None:
    async for msg in query(
        prompt=PROMPT,
        options=ClaudeAgentOptions(
            allowed_tools=["Bash"],
            permission_mode="acceptEdits",
        ),
    ):
        if hasattr(msg, "result"):
            print(msg.result)


asyncio.run(main())
```

### 06 — Graceful shutdown & interruption

Long-running sessions need a guaranteed cleanup path. Python's `ClaudeSDKClient` supports `async with` (auto-disconnect) plus `interrupt()` for SIGINT-style cancellation.

```python
# Python
import asyncio, signal, sys
from claude_agent_sdk import ClaudeSDKClient, ResultMessage


async def main() -> None:
    async with ClaudeSDKClient() as client:
        loop = asyncio.get_running_loop()

        async def cancel() -> None:
            await client.interrupt()

        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, lambda: asyncio.create_task(cancel()))

        await client.query("Count slowly from 1 to 100, one number per line.")
        async for msg in client.receive_response():
            if isinstance(msg, ResultMessage):
                print(f"done: {msg.subtype}")


try:
    asyncio.run(main())
except Exception as err:
    print(f"session failed: {err}", file=sys.stderr)
    sys.exit(1)
```

```typescript
// TypeScript
import { query } from "@anthropic-ai/claude-agent-sdk";

const controller = new AbortController();
process.on("SIGINT", () => controller.abort());
process.on("SIGTERM", () => controller.abort());

try {
  for await (const message of query({
    prompt: "Count slowly from 1 to 100, one per line.",
    options: { abortController: controller },
  })) {
    if ("result" in message) console.log(message.result);
  }
} catch (err) {
  if ((err as any).name !== "AbortError") throw err;
}
```

### 07 — Custom in-process tool

Define your own tool as a native Python/TS function — no subprocess, no separate MCP server binary. Useful for exposing internal APIs, DB queries, or domain logic to Claude.

```python
# Python
import asyncio
from claude_agent_sdk import (
    tool, create_sdk_mcp_server, query, ClaudeAgentOptions,
)


@tool("add", "Add two numbers", {"a": float, "b": float})
async def add(args):
    return {"content": [{"type": "text", "text": f"Sum: {args['a'] + args['b']}"}]}


calc = create_sdk_mcp_server(name="calculator", version="1.0.0", tools=[add])


async def main() -> None:
    async for msg in query(
        prompt="What is 5 + 3? Use the calculator tool.",
        options=ClaudeAgentOptions(
            mcp_servers={"calc": calc},
            allowed_tools=["mcp__calc__add"],
        ),
    ):
        if hasattr(msg, "result"):
            print(msg.result)


asyncio.run(main())
```

```typescript
// TypeScript
import { query, tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

const calc = createSdkMcpServer({
  name: "calculator",
  version: "1.0.0",
  tools: [
    tool(
      "add",
      "Add two numbers",
      { a: z.number(), b: z.number() },
      async ({ a, b }) => ({
        content: [{ type: "text", text: `Sum: ${a + b}` }],
      }),
    ),
  ],
});

for await (const message of query({
  prompt: "What is 5 + 3? Use the calculator tool.",
  options: {
    mcpServers: { calc },
    allowedTools: ["mcp__calc__add"],
  },
})) {
  if ("result" in message) console.log(message.result);
}
```

### 08 — Hooks: audit every file edit

Run custom code at lifecycle points — `PreToolUse`, `PostToolUse`, `Stop`, `SessionStart`, `SessionEnd`, `UserPromptSubmit`.

```python
# Python
import asyncio
from datetime import datetime
from claude_agent_sdk import query, ClaudeAgentOptions, HookMatcher


async def audit(input_data, tool_use_id, ctx):
    path = input_data.get("tool_input", {}).get("file_path", "?")
    with open("audit.log", "a") as f:
        f.write(f"{datetime.now().isoformat()} edited {path}\n")
    return {}


async def main() -> None:
    async for msg in query(
        prompt="Refactor utils.py for readability.",
        options=ClaudeAgentOptions(
            permission_mode="acceptEdits",
            hooks={"PostToolUse": [HookMatcher(matcher="Edit|Write", hooks=[audit])]},
        ),
    ):
        if hasattr(msg, "result"):
            print(msg.result)


asyncio.run(main())
```

### 09 — Sub-agents

Delegate focused work to a named sub-agent with its own prompt and tool scope. Include `"Agent"` in `allowed_tools` so the parent can dispatch.

```python
# Python
import asyncio
from claude_agent_sdk import query, ClaudeAgentOptions, AgentDefinition


async def main() -> None:
    async for msg in query(
        prompt="Use the code-reviewer sub-agent to audit src/.",
        options=ClaudeAgentOptions(
            allowed_tools=["Read", "Glob", "Grep", "Agent"],
            agents={
                "code-reviewer": AgentDefinition(
                    description="Quality and security reviewer.",
                    prompt="Analyze for bugs, security issues, and clarity. Be terse.",
                    tools=["Read", "Glob", "Grep"],
                ),
            },
        ),
    ):
        if hasattr(msg, "result"):
            print(msg.result)


asyncio.run(main())
```

---

## Built-in Tools

Pass any subset via `allowed_tools` / `allowedTools`:

| Tool       | Purpose                                              |
| ---------- | ---------------------------------------------------- |
| `Read`     | Read a file in the working directory                 |
| `Write`    | Create new files                                     |
| `Edit`     | Precise edits to existing files                      |
| `Bash`     | Run shell commands, scripts, git                     |
| `Glob`     | Path-pattern search (`**/*.ts`)                      |
| `Grep`     | Regex search of file contents                        |
| `Monitor`  | Tail a background process and react to each line    |
| `WebSearch`| Search the web                                       |
| `WebFetch` | Fetch and parse a URL                                |
| `Agent`    | Dispatch to a sub-agent defined in `agents`          |
| `AskUserQuestion` | Multiple-choice prompt back to the user       |

---

## MCP Integration

Three transports, all configured the same way:

```python
ClaudeAgentOptions(
    mcp_servers={
        # 1. stdio (external process)
        "playwright": {"command": "npx", "args": ["@playwright/mcp@latest"]},
        # 2. SSE / HTTP
        "github":     {"type": "sse", "url": "https://mcp.example.com/github"},
        # 3. In-process SDK server (see example 07)
        "calc":       calc,
    },
    allowed_tools=["mcp__playwright__browse", "mcp__calc__add"],
)
```

Tool names follow `mcp__<server-name>__<tool-name>`.

---

## Sessions: resume / fork

Capture the session id from the first `SystemMessage(subtype="init")`, then pass it to `resume` on a later `query()` to continue with full context (file reads, tool history, conversation).

```python
session_id = None
async for msg in query(prompt="Read auth.py.", options=ClaudeAgentOptions(allowed_tools=["Read"])):
    if hasattr(msg, "subtype") and msg.subtype == "init":
        session_id = msg.data["session_id"]

async for msg in query(prompt="Now find all callers of it.",
                       options=ClaudeAgentOptions(resume=session_id)):
    if hasattr(msg, "result"):
        print(msg.result)
```

---

## Filesystem Configuration

If `.claude/` exists in your working directory (or `~/.claude/`), the SDK auto-loads:

| Feature         | Location                              |
| --------------- | ------------------------------------- |
| Skills          | `.claude/skills/*/SKILL.md`           |
| Slash commands  | `.claude/commands/*.md`               |
| Memory          | `CLAUDE.md` or `.claude/CLAUDE.md`    |
| Plugins         | via `plugins` option                  |

Restrict sources with `setting_sources=["project"]` (or `["user"]`, `["local"]`) to keep agents hermetic.

---

## Comparison: Agent SDK vs Anthropic Client SDK

```python
# Client SDK — you write the tool loop
response = client.messages.create(...)
while response.stop_reason == "tool_use":
    result = your_executor(response.tool_use)
    response = client.messages.create(tool_result=result, **params)

# Agent SDK — Claude runs it for you
async for message in query(prompt="Fix the bug in auth.py"):
    print(message)
```

Use the **Client SDK** when you want raw model access and own the tool layer. Use the **Agent SDK** when you want Claude Code's behavior — built-in tools, agent loop, compaction, hooks, sub-agents — embedded in your process.

---

## When to Reach For It

- You want the Claude Code agent loop without re-implementing it.
- You want the same built-in tools (Bash/Read/Write/Glob/Grep/Edit) the CLI uses.
- You need to embed custom tools via in-process MCP without spawning a separate server.
- You want lifecycle hooks for auditing, gating, or transforming agent actions.
- You need parity across a TypeScript service and a Python pipeline.
