// @vitest-environment jsdom
/**
 * auth-verify-card — Unit tests
 * AC-2: Valid token verification redirects the user.
 * AC-3: Expired or invalid tokens surface appropriate error states.
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock next/navigation — verify card reads a token from the URL and calls router.replace.
const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: mockReplace }),
  useSearchParams: () => new URLSearchParams("token=test-token-123"),
  usePathname: () => "/auth/verify",
}));

// Mock the auth-magic-link integration boundary.
vi.mock("@features/auth-magic-link", () => ({
  verifyMagicLink: vi.fn(),
}));

import { verifyMagicLink } from "@features/auth-magic-link";
import { AuthVerifyCard } from "@features/auth-ui";

const mockVerifyMagicLink = vi.mocked(verifyMagicLink);

// ─── helpers ───────────────────────────────────────────────────────────────

function renderVerifyCard(token = "test-token-123") {
  const onVerified = vi.fn();
  render(<AuthVerifyCard token={token} onVerified={onVerified} />);
  return { onVerified };
}

// ─── Handle presence ───────────────────────────────────────────────────────

describe("AC-2 — auth-verify-card handle attributes", () => {
  beforeEach(() => {
    // Default: pending resolution so loading state is visible.
    mockVerifyMagicLink.mockReturnValue(new Promise(() => {}));
  });

  it("renders data-handle=auth-verify-card", () => {
    renderVerifyCard();
    expect(screen.getByTestId("auth-verify-card")).toBeInTheDocument();
  });
});

// ─── Loading state ─────────────────────────────────────────────────────────

describe("AC-2 — loading state while token is being verified", () => {
  it("renders a loading indicator while verification is in flight", () => {
    mockVerifyMagicLink.mockReturnValue(new Promise(() => {}));
    renderVerifyCard();
    // The card must show some non-empty loading feedback before settling.
    const card = screen.getByTestId("auth-verify-card");
    expect(card).toBeInTheDocument();
    // Assert positive loading signal: the card contains non-empty content.
    expect(card).toHaveTextContent(/.+/);
    // Loading state: auth-expired and error text must NOT yet be visible.
    expect(screen.queryByTestId("auth-expired")).not.toBeInTheDocument();
  });
});

// ─── Success path ───────────────────────────────────────────────────────────

describe("AC-2 — successful verification redirects the user", () => {
  beforeEach(() => {
    mockVerifyMagicLink.mockResolvedValue({ userId: "u-1", sessionToken: "sess-abc" });
  });

  it("calls verifyMagicLink with the token from the URL", async () => {
    renderVerifyCard("valid-token-xyz");
    await waitFor(() => {
      expect(mockVerifyMagicLink).toHaveBeenCalledWith("valid-token-xyz");
    });
  });

  it("redirects to the home/feed route after successful verification", async () => {
    renderVerifyCard();
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalled();
      // The redirect target must be the feed root.
      const target = mockReplace.mock.calls[0]?.[0] as string;
      expect(target).toBe('/');
    });
  });

  it("emits onVerified callback after successful verification", async () => {
    const { onVerified } = renderVerifyCard();
    await waitFor(() => {
      expect(onVerified).toHaveBeenCalled();
    });
  });
});

// ─── Expired token ─────────────────────────────────────────────────────────

describe("AC-3 — expired token renders auth-expired with retry CTA", () => {
  beforeEach(() => {
    mockVerifyMagicLink.mockRejectedValue(
      Object.assign(new Error("Token expired"), { code: "TOKEN_EXPIRED" })
    );
  });

  it("renders data-handle=auth-expired after an expired token rejection", async () => {
    renderVerifyCard();
    await waitFor(() => {
      expect(screen.getByTestId("auth-expired")).toBeInTheDocument();
    });
  });

  it("shows a retry / re-request CTA when the token is expired", async () => {
    renderVerifyCard();
    await waitFor(() => {
      const expiredEl = screen.getByTestId("auth-expired");
      // Must offer the user a way to get a new link.
      expect(expiredEl).toHaveTextContent(/resend|send again|try again|new link|request/i);
    });
  });

  it("does NOT redirect when the token is expired", async () => {
    renderVerifyCard();
    await waitFor(() => {
      expect(screen.getByTestId("auth-expired")).toBeInTheDocument();
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

// ─── Invalid token ─────────────────────────────────────────────────────────

describe("AC-3 — invalid token shows user-visible error", () => {
  beforeEach(() => {
    mockVerifyMagicLink.mockRejectedValue(
      Object.assign(new Error("Invalid token"), { code: "TOKEN_INVALID" })
    );
  });

  it("shows a user-visible error message for an invalid token", async () => {
    renderVerifyCard("bad-token");
    await waitFor(() => {
      const card = screen.getByTestId("auth-verify-card");
      expect(card).toHaveTextContent(/invalid|expired|link.*not valid|not found/i);
    });
  });

  it("does NOT redirect when the token is invalid", async () => {
    renderVerifyCard("bad-token");
    await waitFor(() => {
      const card = screen.getByTestId("auth-verify-card");
      expect(card).toHaveTextContent(/invalid|expired|link.*not valid|not found/i);
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

// ─── Missing token ─────────────────────────────────────────────────────────

describe("AC-3 — missing token is treated as invalid", () => {
  it("renders an error state when no token is provided", async () => {
    // Simulate verifyMagicLink called with empty string or undefined.
    mockVerifyMagicLink.mockRejectedValue(
      Object.assign(new Error("Token required"), { code: "TOKEN_MISSING" })
    );
    renderVerifyCard("");
    await waitFor(() => {
      const card = screen.getByTestId("auth-verify-card");
      expect(card).toHaveTextContent(/invalid|missing|link.*not valid|required/i);
    });
  });
});
