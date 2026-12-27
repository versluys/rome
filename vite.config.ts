import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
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
// A test that asks for the time finds its own way in here. The speed gate asks through its harness.
const TIMED = TESTS.filter((f) => f === "tests/gates/perf.test.ts" || /performance\.now|process\.hrtime|cpuUsage/.test(readFileSync(f, "utf8")));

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
    // Files that measure time run one at a time, after all the others, so that they measure the game
    // and not test workers in each other's way. The rest run side by side on GitHub's machine, which
    // has four cores: one after the other they took 38 to 45 minutes. On our own machines, where other
    // sessions work too, everything runs one file at a time as before.
    projects: [
      { extends: true, test: { name: "tests", include: TESTS.filter((f) => !TIMED.includes(f)), maxWorkers: process.env.CI ? 4 : 1, sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: "timed", include: TIMED, maxWorkers: 1, sequence: { groupOrder: 1 } } },
    ],
  },
});
