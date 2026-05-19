// @vitest-environment jsdom
/**
 * auth-shell — Unit tests
 * Covers route-level handle rendering and route-switching between /login and /auth/verify.
 * AC-1, AC-2, AC-3 (shell-level), AC-V2 (design-tokens compliance — tokens imported, no style assertions).
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── next/navigation mocks — controlled per describe block ───────────────────
const mockPathnameRef = { value: "/login" };
const mockSearchParamsRef = { value: new URLSearchParams() };

beforeEach(() => {
  mockPathnameRef.value = "/login";
  mockSearchParamsRef.value = new URLSearchParams();
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => mockSearchParamsRef.value,
  usePathname: () => mockPathnameRef.value,
}));

// Mock integration boundaries so the shell can render without a real backend.
vi.mock("@features/auth-magic-link", () => ({
  requestMagicLink: vi.fn().mockResolvedValue(undefined),
  verifyMagicLink: vi.fn().mockReturnValue(new Promise(() => {})),
}));

import { AuthShell } from "@features/auth-ui";

// ─── screen-auth wrapper ────────────────────────────────────────────────────

describe("auth-shell — screen-auth wrapper handle", () => {
  it("renders data-handle=screen-auth on the /login route", () => {
    mockPathnameRef.value = "/login";
    mockSearchParamsRef.value = new URLSearchParams();
    render(<AuthShell />);
    expect(screen.getByTestId("screen-auth")).toBeInTheDocument();
  });

  it("renders data-handle=screen-auth on the /auth/verify route", () => {
    mockPathnameRef.value = "/auth/verify";
    mockSearchParamsRef.value = new URLSearchParams("token=tok-123");
    render(<AuthShell />);
    expect(screen.getByTestId("screen-auth")).toBeInTheDocument();
  });
});

// ─── /login route — request card ────────────────────────────────────────────

describe("auth-shell — /login route renders auth-request-card", () => {
  it("renders data-handle=auth-request-card on /login", () => {
    mockPathnameRef.value = "/login";
    mockSearchParamsRef.value = new URLSearchParams();
    render(<AuthShell />);
    expect(screen.getByTestId("auth-request-card")).toBeInTheDocument();
  });

  it("does NOT render data-handle=auth-verify-card on /login", () => {
    mockPathnameRef.value = "/login";
    mockSearchParamsRef.value = new URLSearchParams();
    render(<AuthShell />);
    expect(screen.queryByTestId("auth-verify-card")).not.toBeInTheDocument();
  });

  it("renders data-handle=auth-email-input on /login", () => {
    mockPathnameRef.value = "/login";
    mockSearchParamsRef.value = new URLSearchParams();
    render(<AuthShell />);
    expect(screen.getByTestId("auth-email-input")).toBeInTheDocument();
  });

  it("renders data-handle=auth-submit on /login", () => {
    mockPathnameRef.value = "/login";
    mockSearchParamsRef.value = new URLSearchParams();
    render(<AuthShell />);
    expect(screen.getByTestId("auth-submit")).toBeInTheDocument();
  });
});

// ─── /auth/verify route — verify card ────────────────────────────────────────

describe("auth-shell — /auth/verify route renders auth-verify-card", () => {
  it("renders data-handle=auth-verify-card on /auth/verify", () => {
    mockPathnameRef.value = "/auth/verify";
    mockSearchParamsRef.value = new URLSearchParams("token=tok-abc");
    render(<AuthShell />);
    expect(screen.getByTestId("auth-verify-card")).toBeInTheDocument();
  });

  it("does NOT render data-handle=auth-request-card on /auth/verify", () => {
    mockPathnameRef.value = "/auth/verify";
    mockSearchParamsRef.value = new URLSearchParams("token=tok-abc");
    render(<AuthShell />);
    expect(screen.queryByTestId("auth-request-card")).not.toBeInTheDocument();
  });
});

// ─── Shell-level state machine wiring ──────────────────────────────────────

describe("auth-shell — shell-level state machine wiring", () => {
  it("transitions from auth-request-card to auth-check-mail after valid email submit", async () => {
    const { requestMagicLink } = await import("@features/auth-magic-link");
    const mockRequest = vi.mocked(requestMagicLink);
    mockRequest.mockResolvedValue(undefined);

    mockPathnameRef.value = "/login";
    mockSearchParamsRef.value = new URLSearchParams();
    render(<AuthShell />);

    // Initially on /login, auth-request-card should be visible.
    expect(screen.getByTestId("auth-request-card")).toBeInTheDocument();

    // Submit a valid email to trigger requestMagicLink.
    const emailInput = screen.getByTestId("auth-email-input") as HTMLInputElement;
    await userEvent.type(emailInput, "user@example.com");
    const submitBtn = screen.getByTestId("auth-submit");
    await userEvent.click(submitBtn);

    // After successful request, check-mail state should be visible.
    await waitFor(() => {
      expect(screen.getByTestId("auth-check-mail")).toBeInTheDocument();
    });
  });
});

// ─── AC-V2 design-tokens import smoke test ────────────────────────────────────

describe("AC-V2 — design-tokens CSS is importable without throwing", () => {
  it("importing the auth-ui module does not throw (design-tokens compliance smoke)", async () => {
    // This test verifies the module boundary: the auth-ui feature must import
    // without side-effect errors. Token assertions on computed styles are
    // out of scope for unit tests (JSDOM does not compute CSS variables).
    await expect(import("@features/auth-ui")).resolves.toBeDefined();
  });
});
