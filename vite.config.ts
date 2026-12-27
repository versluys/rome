import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import Shares from "./tests/shares";
import { devApi } from "./worker/dev";

// The playtest briefing and questions (docs/playtest/questions.json) are served at
// /playtest/questions.json and fetched by the game at runtime, so CI can swap in main's
// latest copy when it deploys a PR preview (see .github/workflows/ci.yml).
const QUESTIONS = "docs/playtest/questions.json";
const playtestQuestions = (): Plugin => ({
  name: "playtest-questions",
  configureServer(server) {
    server.middlewares.use("/playtest/questions.json", (_req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(readFileSync(QUESTIONS, "utf8"));
    });
  },
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "playtest/questions.json", source: readFileSync(QUESTIONS, "utf8") });
  },
});

// Extra pages built beside the game. Art's north star preview (issue #73, Lead issue #82) is
// served at /src/render/style/hero/index.html once its PR lands; until then the entry is skipped.
const HERO = "src/render/style/hero/index.html";
const input: Record<string, string> = { main: "index.html" };
if (existsSync(HERO)) input.hero = HERO;

// Agents keep unit tests next to their code when they cannot write in tests/ (src/ui/aar/aar.test.ts).
const TESTS = ["tests", "src"].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f.replaceAll("\\", "/")}`)).filter((f) => f.endsWith(".test.ts")).sort();
// A test that asks for the time, itself or through a helper beside it, finds its own way in here. The harness of the
// gates times every battle it runs, but only the speed gate looks at that.
const CLOCK = /performance\.now|process\.hrtime|cpuUsage/;
const asks = (f: string) => {
  const text = readFileSync(f, "utf8");
  const helpers = [...text.matchAll(/from ["'](\.[^"']+)["']/g)].map((m) => `${join(dirname(f), m[1]!)}.ts`).filter((h) => h.startsWith("tests") && !h.endsWith("harness.ts") && existsSync(h));
  return CLOCK.test(text) || helpers.some((h) => CLOCK.test(readFileSync(h, "utf8")));
};
const TIMED = TESTS.filter((f) => f === "tests/gates/perf.test.ts" || asks(f));

export default defineConfig({
  plugins: [playtestQuestions(), devApi()],
  build: {
    target: "es2022",
    outDir: "dist",
    chunkSizeWarningLimit: 8192,
    rollupOptions: { input },
  },
  test: {
    environment: "node",
    // Gate tests run whole battles (thousands of ticks).
    testTimeout: 180_000,
    sequence: { sequencer: Shares },
    // Files that measure time run one at a time, after all the others, so that they measure the game
    // and not test workers in each other's way. The rest run two at a time on GitHub's machines. With
    // four at a time each took 1.7 times as long, and tests ran into limits set for a file that runs
    // alone. On our own machines, where other sessions work too, everything runs one file at a time.
    projects: [
      { extends: true, test: { name: "tests", include: TESTS.filter((f) => !TIMED.includes(f)), maxWorkers: process.env.CI ? 2 : 1, sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: "timed", include: TIMED, maxWorkers: 1, sequence: { groupOrder: 1 } } },
    ],
  },
});
