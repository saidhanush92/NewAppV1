import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

/**
 * design-tokens module — smoke test.
 * Verifies all required CSS custom property names are declared in tokens.css.
 */
describe("design-tokens: tokens.css", () => {
  const tokensPath = resolve(__dirname, "../../src/styles/tokens.css");
  const css = readFileSync(tokensPath, "utf-8");

  const requiredTokens = [
    "--bg",
    "--paper",
    "--chip",
    "--kbd-bg",
    "--ink",
    "--ink-2",
    "--muted",
    "--rule",
    "--rule-soft",
    "--signal",
    "--signal-ink",
    "--charcoal",
    "--font-display",
    "--font-body",
    "--font-mono",
    "--shadow-card",
    "--shadow-peek",
  ];

  it.each(requiredTokens)("declares %s", (token) => {
    expect(css).toContain(token);
  });
});
