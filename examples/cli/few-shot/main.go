// Few-shot — Go driver for the `claude` CLI.
//
// Encodes the `--agents` JSON with encoding/json so embedded quotes and
// newlines are escaped correctly, then runs the CLI with `-p`, `--agents`,
// and `--agent`. The `cleaner` agent's prompt embeds Input → Output examples
// that pin the transformation. Pattern reference: CLI.md §3.
//
// Run:
//   go run main.go
//   go run main.go "Rewrite: try { fs.readFile(p); } catch(e) { console.log(e); }"
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
)

type agentDef struct {
	Description string `json:"description"`
	Prompt      string `json:"prompt"`
}

func main() {
	prompt := strings.Join([]string{
		"You are a strict code formatter. Apply this transformation exactly, with no commentary.",
		"",
		"Input:  catch (e) { console.log(e); }",
		`Output: catch (error) { logger.error({ error }, "operation failed"); }`,
		"",
		`Input:  catch(err) { console.error('bad', err); }`,
		`Output: catch (error) { logger.error({ error }, "unexpected failure"); }`,
		"",
		"Rewrite the snippet the user provides using the same pattern. Output ONLY the rewritten code — no prose, no markdown fences.",
	}, "\n")

	agents := map[string]agentDef{
		"cleaner": {
			Description: "Rewrites sloppy JavaScript error handling into structured logger form",
			Prompt:      prompt,
		},
	}

	agentsJSON, err := json.Marshal(agents)
	if err != nil {
		fmt.Fprintln(os.Stderr, "failed to marshal agents:", err)
		os.Exit(1)
	}

	userPrompt := "Rewrite this snippet using the cleaner pattern:\ntry { db.connect(); } catch(e) { console.log(e); }"
	if len(os.Args) > 1 {
		userPrompt = os.Args[1]
	}

	cmd := exec.Command(
		"claude",
		"-p", userPrompt,
		"--agents", string(agentsJSON),
		"--agent", "cleaner",
	)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr

	err = cmd.Run()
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
