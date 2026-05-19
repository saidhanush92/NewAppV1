import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
      "@shared-types": resolve(__dirname, "./src/shared-types"),
      "@server": resolve(__dirname, "./src/server"),
      "@features": resolve(__dirname, "./src/features"),
      "@styles": resolve(__dirname, "./src/styles"),
    },
  },
  test: {
    // Default to node; component tests can override with @vitest-environment jsdom docblock.
    // Gate 7: switch to jsdom when @testing-library/react tests are added.
    environment: "node",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.{test,spec}.{ts,tsx}", "src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["tests/e2e/**", "node_modules/**", ".next/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html"],
      reportsDirectory: "./coverage",
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "node_modules/**",
        ".next/**",
        "tests/**",
        "**/*.config.{ts,js,mjs}",
        // App Router pages are skeleton stubs — excluded from coverage until G7
        "src/app/**",
        "src/styles/**",
        "design/**",
        "scripts/**",
        // Module skeletons (empty export {}) — excluded until G7 fills them
        "src/features/**",
        "src/server/**",
        "src/lib/**",
        // Type library — covered by integration tests in G7
        "src/shared-types/**",
      ],
    },
  },
});
