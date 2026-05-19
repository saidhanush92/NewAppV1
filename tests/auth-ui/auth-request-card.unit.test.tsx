// @vitest-environment jsdom
/**
 * auth-request-card — Unit tests
 * AC-1: User can request a magic link by submitting a valid email address.
 * Covers: validation errors, success transition, rate-limit error, blocked-domain error.
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the auth-magic-link integration boundary.
vi.mock("@features/auth-magic-link", () => ({
  requestMagicLink: vi.fn(),
}));

// Mock next/navigation — not exercised here but the component likely imports it.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/login",
}));

import { requestMagicLink } from "@features/auth-magic-link";
import { AuthRequestCard } from "@features/auth-ui";

const mockRequestMagicLink = vi.mocked(requestMagicLink);

// ─── helpers ───────────────────────────────────────────────────────────────

function renderCard() {
  const onRequested = vi.fn();
  render(<AuthRequestCard onMagicLinkRequested={onRequested} />);
  return { onRequested };
}

function getEmailInput() {
  return screen.getByTestId("auth-email-input");
}

function getSubmitButton() {
  return screen.getByTestId("auth-submit");
}

// ─── Handle presence ───────────────────────────────────────────────────────

describe("AC-1 — auth-request-card handle attributes", () => {
  it("renders data-handle=auth-request-card container", () => {
    renderCard();
    expect(screen.getByTestId("auth-request-card")).toBeInTheDocument();
  });

  it("renders data-handle=auth-form inside the card", () => {
    renderCard();
    expect(screen.getByTestId("auth-form")).toBeInTheDocument();
  });

  it("renders data-handle=auth-email-input field", () => {
    renderCard();
    expect(getEmailInput()).toBeInTheDocument();
  });

  it("renders data-handle=auth-submit button", () => {
    renderCard();
    expect(getSubmitButton()).toBeInTheDocument();
  });
});

// ─── Validation — empty email ───────────────────────────────────────────────

describe("AC-1 — empty email submit is rejected", () => {
  it("shows a validation error and does NOT call requestMagicLink when email is empty", async () => {
    renderCard();
    await userEvent.click(getSubmitButton());

    // No network call was made.
    expect(mockRequestMagicLink).not.toHaveBeenCalled();

    // A user-visible validation message must appear.
    const form = screen.getByTestId("auth-form");
    expect(form).toHaveTextContent(/email/i);
  });

  it("does not emit magic-link-requested event when email is empty", async () => {
    const { onRequested } = renderCard();
    await userEvent.click(getSubmitButton());
    expect(onRequested).not.toHaveBeenCalled();
  });
});

// ─── Validation — malformed email ──────────────────────────────────────────

describe("AC-1 — malformed email submit is rejected", () => {
  it("shows a validation error for a non-email string", async () => {
    renderCard();
    await userEvent.type(getEmailInput(), "not-an-email");
    await userEvent.click(getSubmitButton());

    expect(mockRequestMagicLink).not.toHaveBeenCalled();
    expect(screen.getByTestId("auth-form")).toHaveTextContent(/email/i);
  });
});

// ─── Success path ───────────────────────────────────────────────────────────

describe("AC-1 — valid email triggers magic link request and check-mail state", () => {
  beforeEach(() => {
    mockRequestMagicLink.mockResolvedValue(undefined);
  });

  it("calls requestMagicLink with the submitted email address", async () => {
    renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      expect(mockRequestMagicLink).toHaveBeenCalledWith("user@example.com");
    });
  });

  it("emits magic-link-requested event with the email", async () => {
    const { onRequested } = renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      expect(onRequested).toHaveBeenCalledWith("user@example.com");
    });
  });

  it("transitions to check-mail state — renders data-handle=auth-check-mail", async () => {
    renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      expect(screen.getByTestId("auth-check-mail")).toBeInTheDocument();
    });
  });

  it("transitions to check-mail state — renders data-handle=login-check-email", async () => {
    renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      expect(screen.getByTestId("login-check-email")).toBeInTheDocument();
    });
  });

  it("hides the auth form after successful submission", async () => {
    renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      expect(screen.queryByTestId("auth-form")).not.toBeInTheDocument();
    });
  });
});

// ─── Server error ──────────────────────────────────────────────────────────

describe("AC-1 — generic server error shows user-visible error message", () => {
  it("displays an error message when the API rejects with a generic server error", async () => {
    mockRequestMagicLink.mockRejectedValue(
      new Error("Internal server error")
    );

    renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      const form = screen.getByTestId("auth-form");
      // Must communicate the server error to the user (visible error message).
      expect(form).toHaveTextContent(/error|try again|something went wrong/i);
    });
  });
});

// ─── Rate-limited error ────────────────────────────────────────────────────

describe("AC-1 — rate-limited response shows user-visible error", () => {
  it("displays a rate-limit error message when the API rejects with 429", async () => {
    mockRequestMagicLink.mockRejectedValue(
      Object.assign(new Error("Too many requests"), { status: 429 })
    );

    renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      const form = screen.getByTestId("auth-form");
      // Must communicate the rate-limit situation to the user.
      expect(form).toHaveTextContent(/too many|rate.?limit|try again/i);
    });
  });

  it("keeps the auth form visible so the user can retry after a rate-limit error", async () => {
    mockRequestMagicLink.mockRejectedValue(
      Object.assign(new Error("Too many requests"), { status: 429 })
    );

    renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      expect(screen.getByTestId("auth-form")).toBeInTheDocument();
    });
  });
});

// ─── Double-submit guard ──────────────────────────────────────────────────

describe("AC-1 — double-submit guard disables button during request", () => {
  it("disables submit button or sets aria-busy after first click when request is pending", async () => {
    // Mock requestMagicLink to never settle, simulating a hung request.
    mockRequestMagicLink.mockReturnValue(new Promise(() => {}));

    renderCard();
    await userEvent.type(getEmailInput(), "user@example.com");
    const submitBtn = getSubmitButton();

    // First click: submit the form.
    await userEvent.click(submitBtn);

    // After first click, the button must be disabled or have aria-busy=true.
    await waitFor(() => {
      expect(
        submitBtn.hasAttribute("disabled") || submitBtn.getAttribute("aria-busy") === "true"
      ).toBe(true);
    });

    // Second click attempt: button should not accept the click or request should not be duplicated.
    await userEvent.click(submitBtn);

    // Only one request should have been made.
    expect(mockRequestMagicLink).toHaveBeenCalledTimes(1);
  });
});

// ─── Blocked domain error ──────────────────────────────────────────────────

describe("AC-1 — blocked domain response shows user-visible error", () => {
  it("displays a domain-blocked error when the API rejects with DOMAIN_BLOCKED", async () => {
    mockRequestMagicLink.mockRejectedValue(
      Object.assign(new Error("Domain not allowed"), { code: "DOMAIN_BLOCKED" })
    );

    renderCard();
    await userEvent.type(getEmailInput(), "user@blocked.test");
    await userEvent.click(getSubmitButton());

    await waitFor(() => {
      const form = screen.getByTestId("auth-form");
      expect(form).toHaveTextContent(/not (allowed|supported|permitted)|blocked|domain/i);
    });
  });
});
