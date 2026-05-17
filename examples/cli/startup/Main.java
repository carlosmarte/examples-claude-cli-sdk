// Start-up instructions — Java driver for the `claude` CLI.
//
// Inject behavioral rules at launch time via `--append-system-prompt`
// (additive — keeps Claude Code's default persona and tool knowledge) or
// `--system-prompt` (strict override). This example uses the append variant;
// flip APPEND to false to override. Runs as a single-file source program
// (JEP 330, Java 11+).
//
// Pattern reference: CLI.md §2.
//
// Run:
//   java Main.java
//   java Main.java "Describe HTTP PATCH"

public class Main {
    private static final boolean APPEND = true; // false → --system-prompt

    private static final String SYSTEM_RULES =
        "You must reply with a single valid JSON object — " +
        "keys: method, idempotent, safe, summary. " +
        "summary is a one-sentence string. " +
        "No prose outside the JSON, no markdown fences, no preamble.";

    private static final String DEFAULT_PROMPT =
        "Describe the HTTP DELETE method in one short paragraph.";

    public static void main(String[] args) throws Exception {
        String prompt = args.length > 0 ? args[0] : DEFAULT_PROMPT;
        String systemFlag = APPEND ? "--append-system-prompt" : "--system-prompt";

        ProcessBuilder pb = new ProcessBuilder(
            "claude",
            "-p", prompt,
            systemFlag, SYSTEM_RULES
        );
        pb.inheritIO();

        try {
            Process p = pb.start();
            System.exit(p.waitFor());
        } catch (java.io.IOException e) {
            System.err.println("failed to run claude: " + e.getMessage());
            System.exit(127);
        }
    }
}
