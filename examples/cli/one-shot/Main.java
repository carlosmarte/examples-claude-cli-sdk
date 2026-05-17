// One-shot — Java driver for the `claude` CLI.
//
// Uses ProcessBuilder.inheritIO() so the child writes straight to the parent's
// stdout/stderr, then forwards the exit code. Runs as a single-file source
// program (JEP 330, Java 11+) — no build step.
//
// Run:
//   java Main.java
//   java Main.java "Refactor index.js to use async/await instead of promises"

public class Main {
    public static void main(String[] args) throws Exception {
        String prompt = args.length > 0
            ? args[0]
            : "What is 2 + 2? Reply with only the digit.";

        ProcessBuilder pb = new ProcessBuilder("claude", "-p", prompt);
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
