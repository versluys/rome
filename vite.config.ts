import { existsSync, readFileSync } from "node:fs";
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

export default defineConfig({
  plugins: [playtestQuestions(), devApi()],
  build: {
    target: "es2022",
    outDir: "dist",
    chunkSizeWarningLimit: 8192,
    rollupOptions: { input },
  },
  test: {
    // Agents keep unit tests next to their code when they cannot write in tests/ (src/ui/aar/aar.test.ts).
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    environment: "node",
    // Gate tests run whole battles (thousands of ticks). Run files one at a time so the
    // performance gate measures the sim, not CPU contention between test workers.
    testTimeout: 180_000,
    fileParallelism: false,
  },
});
