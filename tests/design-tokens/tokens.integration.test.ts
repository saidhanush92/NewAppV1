import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

/**
 * design-tokens — G7A integration tests (AC-V4)
 *
 * Validates:
 * 1. Every public_api token is declared with a non-empty value in tokens.css
 * 2. Every public_api token is declared inside a :root rule
 * 3. All 17 tokens appear in design/mock.html (design-parity cross-check)
 * 4. Token values satisfy format expectations (no placeholder / TODO strings)
 */

const PUBLIC_API_TOKENS = [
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
] as const;

const tokensPath = resolve(__dirname, "../../src/styles/tokens.css");
const mockPath = resolve(__dirname, "../../design/mock.html");

const css = readFileSync(tokensPath, "utf-8");
const mockHtml = readFileSync(mockPath, "utf-8");

// Extract the :root block content for scoped assertions
const rootBlockMatch = css.match(/:root\s*\{([^}]*)\}/s);
const rootBlockContent = rootBlockMatch?.[1] ?? "";

/**
 * AC-V4 — all design tokens are defined in tokens.css
 * Each token must be declared with a real value (not empty, not a placeholder).
 */
describe("AC-V4 — all public_api tokens declared with values in tokens.css", () => {
  it.each(PUBLIC_API_TOKENS)(
    "%s is declared with a non-empty value",
    (token) => {
      // Match: --token-name: <value>;
      const declarationRegex = new RegExp(
        `${token.replace(/-/g, "\\-")}\\s*:\\s*([^;]+);`
      );
      const match = css.match(declarationRegex);
      expect(
        match,
        `Expected "${token}" to have a value declaration in tokens.css`
      ).not.toBeNull();
      const value = (match?.[1] ?? "").trim();
      expect(value.length, `Expected "${token}" value to be non-empty`).toBeGreaterThan(0);
      expect(value, `Expected "${token}" value not to be a placeholder`).not.toMatch(
        /^(TODO|FIXME|TBD|placeholder)$/i
      );
    }
  );
});

/**
 * AC-V4 — all tokens must be scoped inside :root
 */
describe("AC-V4 — all public_api tokens are declared inside :root", () => {
  it("tokens.css contains a :root rule", () => {
    expect(
      rootBlockContent.length,
      "Expected a non-empty :root block in tokens.css"
    ).toBeGreaterThan(0);
  });

  it.each(PUBLIC_API_TOKENS)(
    "%s appears inside the :root block",
    (token) => {
      expect(
        rootBlockContent,
        `Expected "${token}" to be scoped within :root`
      ).toContain(token);
    }
  );
});

/**
 * Design-parity — every public_api token must be referenced in design/mock.html
 * This ensures the living design reference stays in sync with the token set.
 */
describe("AC-V4 — design-parity: all tokens referenced in design/mock.html", () => {
  it.each(PUBLIC_API_TOKENS)(
    "%s is referenced in mock.html",
    (token) => {
      expect(
        mockHtml,
        `Expected design/mock.html to reference token "${token}"`
      ).toContain(token);
    }
  );
});

/**
 * AC-V4 — completeness: the full set of 17 public_api tokens and no fewer
 */
describe("AC-V4 — completeness: tokens.css declares exactly the full public_api set", () => {
  it("all 17 public_api tokens are present", () => {
    const missingTokens = PUBLIC_API_TOKENS.filter(
      (token) => !css.includes(token)
    );
    expect(
      missingTokens,
      `Missing tokens: ${missingTokens.join(", ")}`
    ).toHaveLength(0);
  });
});
