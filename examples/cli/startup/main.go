// Start-up instructions — Go driver for the `claude` CLI.
//
// Inject behavioral rules at launch time via `--append-system-prompt`
// (additive — keeps Claude Code's default persona and tool knowledge) or
// `--system-prompt` (strict override). This example uses the append variant;
// flip `append` to false to override.
//
// Pattern reference: CLI.md §2.
//
// Run:
//   go run main.go
//   go run main.go "Describe HTTP PATCH"
package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
)

const (
	systemRules = "You must reply with a single valid JSON object — " +
		"keys: method, idempotent, safe, summary. " +
		"summary is a one-sentence string. " +
		"No prose outside the JSON, no markdown fences, no preamble."
	defaultPrompt = "Describe the HTTP DELETE method in one short paragraph."
)

func main() {
	appendMode := true // false → use --system-prompt (full override)

	prompt := defaultPrompt
	if len(os.Args) > 1 {
		prompt = os.Args[1]
	}

	systemFlag := "--append-system-prompt"
	if !appendMode {
		systemFlag = "--system-prompt"
	}

	cmd := exec.Command(
		"claude",
		"-p", prompt,
		systemFlag, systemRules,
	)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr

	err := cmd.Run()
	if err == nil {
		return
	}

	var exitErr *exec.ExitError
	if errors.As(err, &exitErr) {
		os.Exit(exitErr.ExitCode())
	}
	fmt.Fprintln(os.Stderr, "failed to run claude:", err)
	os.Exit(127)
}
