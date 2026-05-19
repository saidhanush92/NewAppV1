"use client";

import React, { useState } from "react";
import { requestMagicLink } from "@features/auth-magic-link";

interface AuthRequestCardProps {
  onMagicLinkRequested?: (email: string) => void;
}

type CardState = "form" | "check-mail";

interface FormError {
  message: string;
}

function validateEmail(email: string): string | null {
  if (!email.trim()) {
    return "Please enter your email address.";
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return "Please enter a valid email address.";
  }
  return null;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    const errWithCode = error as Error & { code?: string; status?: number };
    if (errWithCode.code === "DOMAIN_BLOCKED") {
      return "This email domain is not allowed. Please use a supported email address.";
    }
    if (errWithCode.status === 429) {
      return "Too many requests. Please wait a moment and try again.";
    }
    return `Something went wrong: ${error.message}. Please try again.`;
  }
  return "An unexpected error occurred. Please try again.";
}

export function AuthRequestCard({ onMagicLinkRequested }: AuthRequestCardProps) {
  const [email, setEmail] = useState("");
  const [cardState, setCardState] = useState<CardState>("form");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<FormError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const validationMsg = validateEmail(email);
    if (validationMsg) {
      setValidationError(validationMsg);
      return;
    }

    setValidationError(null);
    setServerError(null);
    setIsSubmitting(true);

    try {
      await requestMagicLink(email);
      onMagicLinkRequested?.(email);
      setCardState("check-mail");
    } catch (error: unknown) {
      setServerError({ message: getErrorMessage(error) });
    } finally {
      setIsSubmitting(false);
    }
  }

  if (cardState === "check-mail") {
    return (
      <article data-testid="auth-request-card" className="auth-card">
        <span className="auth-eyebrow">Check your email</span>
        <h1 className="auth-headline">A sign-in link is on the way.</h1>
        <div
          className="auth-success"
          data-testid="auth-check-mail"
        >
          <div data-testid="login-check-email">
            <p className="auth-body" style={{ margin: 0 }}>
              If <b>{email}</b> is on the beta list, a sign-in link has been
              sent. The link expires in 30 minutes and works once.
            </p>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article data-testid="auth-request-card" className="auth-card">
      <span className="auth-eyebrow">Sign in · Magic link</span>
      <h1 className="auth-headline">
        A one-time link, delivered to your inbox.
      </h1>
      <p className="auth-body">
        No passwords. Click the link from your email within 30 minutes. If your
        address isn&apos;t on the beta list, you&apos;ll still see the success
        message — but no email will arrive.
      </p>
      <form
        data-testid="auth-form"
        className="auth-field"
        onSubmit={handleSubmit}
        noValidate
      >
        {validationError && (
          <p role="alert" className="auth-error">
            {validationError}
          </p>
        )}
        {serverError && (
          <p role="alert" className="auth-error">
            {serverError.message}
          </p>
        )}
        <label className="auth-label" htmlFor="auth-email-input">
          Email address
        </label>
        <input
          id="auth-email-input"
          data-testid="auth-email-input"
          className="auth-input"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          autoComplete="email"
          aria-label="Email address"
        />
        <button
          data-testid="auth-submit"
          className="auth-submit"
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting ? "true" : undefined}
        >
          {isSubmitting ? "Sending…" : "Send magic link"}
        </button>
      </form>
    </article>
  );
}
