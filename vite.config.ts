import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    target: "es2022",
    outDir: "dist",
    chunkSizeWarningLimit: 4096,
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
