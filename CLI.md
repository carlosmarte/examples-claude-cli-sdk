# non-interactive "one-shot" task (scripting/automation) or an interactive session that starts with immediate context.

## 1. One-Shot Executions (Non-Interactive Automation)

If you want Claude Code to take a prompt, execute tools (like editing code or running terminal commands), output the results, and immediately exit back to your terminal, you must use the `-p` or `--print` flag.

### Basic One-Shot

Bash

```
`claude "Refactor index.js to use async/await instead of promises" -p `
```

### One-Shot with Permission Bypass (Fully Automated)

By default, Claude Code might pause to ask for permissions to run dangerous bash commands or make edits. For headless or automated CI/CD environments where you trust the scope, combine it with the permission flags:

Bash

```
`claude "Run npm test and fix any breaking syntax errors in the src/ folder" -p --permission-mode bypassPermissions `
```

---

## 2. Providing Instructions at Startup (System Prompts)

To inject custom rules, operational guidelines, or formatting constraints before Claude starts processing your user prompt, use the system prompt flags.

### Overriding the System Prompt Entirely

Use `--system-prompt` if you want Claude to ignore its default coding agent persona and exclusively follow your strict rules:

Bash

```
`claude "Review auth.js" -p --system-prompt "You are a strict security auditor. Output ONLY a markdown table of vulnerabilities found. No conversational text."`
```

### Appending to the Default Persona

If you want Claude to retain its built-in knowledge of how to use tools, edit files, and navigate your directory, but add specific guardrails, use `--append-system-prompt`:

Bash

```
`claude "Write a new API endpoint for user logout" --append-system-prompt "Always use TypeScript, prefer arrow functions, and ensure all responses follow the JSend JSON specification."`
```

---

## 3. Implementing Few-Shot Prompting (Using Custom Agents)

Few-shot prompting requires providing example inputs and outputs to guide Claude's behavior. The cleanest way to pass a complex, few-shot instruction setup at startup without overloading a single command line is by using the `--agents` and `--agent` flags to define a custom persona.

You can define a custom agent using a inline JSON string, embedding your few-shot examples inside its system prompt:

Bash

```
`claude "Clean up the messy error handling in database.js" \ --agents '{ "cleaner": { "description": "Fixes code format matching a specific pattern", "prompt": "You are a code formatter. Follow these examples:\n\nInput: catch(e) { console.log(e); }\nOutput: catch(error) { logger.error({ error }, \"Database operation failed\"); }\n\nNow fix the provided user code using this exact pattern." } }' \ --agent cleaner `
```

---

## 4. Interactive Start (Prompt on Launch)

If you want to immediately kick off a task but **remain inside the interactive chat UI** to guide Claude through subsequent steps, simply provide the prompt argument _without_ the `-p` flag:

Bash

```
`claude "Investigate why the test suite is failing"`
```

Claude will immediately start analyzing files and running tests, but keep the session active so you can type follow-up responses.
