/**
 * @vitest-environment jsdom
 *
 * app-shell — public API exports (AC-V1)
 *
 * Verifies that mountAppShell() and showGlobalToast() are exported from
 * the AppShell module as declared in the module spec public_api.commands.
 *
 * These tests run in jsdom but do NOT render the full React tree —
 * they verify the export shape of the public API surface.
 */
import { describe, it, expect } from "vitest";

describe("AC-V1 — AppShell module exports mountAppShell command", () => {
  it("exports mountAppShell as a callable function", async () => {
    // This import WILL fail until the implementation exists (RED phase)
    const mod = await import("@/app/_components/AppShell");
    expect(typeof mod.mountAppShell).toBe("function");
  });
});

describe("AC-V1 — AppShell module exports showGlobalToast command", () => {
  it("exports showGlobalToast as a callable function", async () => {
    const mod = await import("@/app/_components/AppShell");
    expect(typeof mod.showGlobalToast).toBe("function");
  });

  it("showGlobalToast accepts a message string and kind 'info'", async () => {
    const mod = await import("@/app/_components/AppShell");
    // Must not throw when called with valid args
    expect(() => mod.showGlobalToast("Test info message", "info")).not.toThrow();
  });

  it("showGlobalToast accepts a message string and kind 'error'", async () => {
    const mod = await import("@/app/_components/AppShell");
    expect(() =>
      mod.showGlobalToast("Test error message", "error")
    ).not.toThrow();
  });
});
