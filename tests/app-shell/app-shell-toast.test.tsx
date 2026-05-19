/**
 * @vitest-environment jsdom
 *
 * app-shell — showGlobalToast renders an accessible alert (AC-V1, AC-V4)
 *
 * Tests that invoking showGlobalToast("msg", "error") places a live region
 * with role="alert" in the DOM so screen readers announce the message.
 */
import { describe, it, expect } from "vitest";
import { screen, cleanup, act } from "@testing-library/react";
import { renderAppShell } from "./helpers";

describe("AC-V4 — showGlobalToast error renders an accessible alert region", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders role=alert in the DOM after showGlobalToast is called with kind=error", async () => {
    // Render the shell first so the toast portal target exists
    await renderAppShell({ userEmail: "u@test.com" });

    const { showGlobalToast } = await import("@/app/_components/AppShell");

    await act(async () => {
      showGlobalToast("Something went wrong", "error");
    });

    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(alert.textContent).toContain("Something went wrong");
  });

  it("renders role=status or role=log for kind=info (non-assertive)", async () => {
    await renderAppShell({ userEmail: "u@test.com" });

    const { showGlobalToast } = await import("@/app/_components/AppShell");

    await act(async () => {
      showGlobalToast("Article saved", "info");
    });

    // Info toasts use a polite live region — role=status is the common pattern
    const statusEl =
      screen.queryByRole("status") ?? screen.queryByRole("log");
    expect(statusEl).not.toBeNull();
  });
});

describe("AC-V4 — showGlobalToast error message is visible to assistive technology", () => {
  afterEach(() => {
    cleanup();
  });

  it("toast alert element is not aria-hidden", async () => {
    await renderAppShell({ userEmail: "u@test.com" });
    const { showGlobalToast } = await import("@/app/_components/AppShell");

    await act(async () => {
      showGlobalToast("Critical error", "error");
    });

    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("aria-hidden")).not.toBe("true");
  });
});
