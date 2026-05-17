// Few-shot — Java driver for the `claude` CLI.
//
// Builds the `--agents` JSON as a text block (JEP 378, Java 15+) — newlines
// inside string values are written as the literal two-character escape `\\n`
// so the receiving JSON parser converts them back to newlines. Runs as a
// single-file source program (JEP 330, Java 11+); no build step required.
// Pattern reference: CLI.md §3.
//
// Run:
//   java Main.java
//   java Main.java "Rewrite: try { fs.readFile(p); } catch(e) { console.log(e); }"

public class Main {
    private static final String AGENTS_JSON = """
        {
          "cleaner": {
            "description": "Rewrites sloppy JavaScript error handling into structured logger form",
            "prompt": "You are a strict code formatter. Apply this transformation exactly, with no commentary.\\n\\nInput:  catch (e) { console.log(e); }\\nOutput: catch (error) { logger.error({ error }, \\"operation failed\\"); }\\n\\nInput:  catch(err) { console.error('bad', err); }\\nOutput: catch (error) { logger.error({ error }, \\"unexpected failure\\"); }\\n\\nRewrite the snippet the user provides using the same pattern. Output ONLY the rewritten code — no prose, no markdown fences."
          }
        }
        """;

    private static final String DEFAULT_PROMPT =
        "Rewrite this snippet using the cleaner pattern:\n" +
        "try { db.connect(); } catch(e) { console.log(e); }";

    public static void main(String[] args) throws Exception {
        String prompt = args.length > 0 ? args[0] : DEFAULT_PROMPT;

        ProcessBuilder pb = new ProcessBuilder(
            "claude",
            "-p", prompt,
            "--agents", AGENTS_JSON,
            "--agent", "cleaner"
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
