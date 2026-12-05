import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    target: "es2022",
    outDir: "dist",
    chunkSizeWarningLimit: 8192,
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Gate tests run whole battles (thousands of ticks). Run files one at a time so the
    // performance gate measures the sim, not CPU contention between test workers.
    testTimeout: 180_000,
    fileParallelism: false,
  },
});
