// One-shot — Go driver for the `claude` CLI.
//
// Spawns `claude -p "<prompt>"` with os/exec, wires stdio through to the
// parent terminal, and forwards the exit code. Go equivalent of
// examples/nodejs/simple-sdk/01-hello-world.mjs driving the CLI subprocess
// instead of the in-process SDK.
//
// Run:
//   go run main.go
//   go run main.go "Refactor index.js to use async/await instead of promises"
package main

import (
	"errors"
	"os"
	"os/exec"
)

func main() {
	prompt := "What is 2 + 2? Reply with only the digit."
	if len(os.Args) > 1 {
		prompt = os.Args[1]
	}

	cmd := exec.Command("claude", "-p", prompt)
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
	// PathError (binary not on PATH) and friends.
	os.Stderr.WriteString("failed to run claude: " + err.Error() + "\n")
	os.Exit(127)
}
