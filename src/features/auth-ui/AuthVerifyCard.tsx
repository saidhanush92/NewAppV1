"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { verifyMagicLink } from "@features/auth-magic-link";

interface AuthVerifyCardProps {
  token: string;
  onVerified?: () => void;
}

type VerifyState = "loading" | "success" | "expired" | "invalid";

function getVerifyError(error: unknown): VerifyState {
  if (error instanceof Error) {
    const errWithCode = error as Error & { code?: string };
    if (errWithCode.code === "TOKEN_EXPIRED") {
      return "expired";
    }
  }
  return "invalid";
}

export function AuthVerifyCard({ token, onVerified }: AuthVerifyCardProps) {
  const router = useRouter();
  const [verifyState, setVerifyState] = useState<VerifyState>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function verify() {
      try {
        await verifyMagicLink(token);
        if (cancelled) return;
        setVerifyState("success");
        onVerified?.();
        router.replace("/");
      } catch (error: unknown) {
        if (cancelled) return;
        const state = getVerifyError(error);
        setVerifyState(state);
        if (state === "invalid") {
          const msg =
            error instanceof Error ? error.message : "This link is not valid or has already been used.";
          setErrorMessage(msg);
        }
      }
    }

    verify();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <article data-testid="auth-verify-card" className="auth-card">
      <span className="auth-eyebrow">Verifying link</span>
      {verifyState === "loading" && (
        <>
          <h2 className="auth-headline" style={{ fontSize: "1.5rem" }}>
            One moment — verifying your link.
          </h2>
          <p className="auth-body">Token signature checked server-side.</p>
        </>
      )}
      {verifyState === "success" && (
        <>
          <h2 className="auth-headline" style={{ fontSize: "1.5rem" }}>
            Verified.
          </h2>
          <p className="auth-body">Redirecting…</p>
        </>
      )}
      {verifyState === "expired" && (
        <div data-testid="auth-expired" className="auth-expired">
          <strong>Link expired.</strong> Magic links expire after 30 minutes for
          security.{" "}
          <a href="/login">Request a new one</a>.
        </div>
      )}
      {verifyState === "invalid" && (
        <p className="auth-error">
          {errorMessage ?? "This link is invalid or not found. Please request a new one."}
        </p>
      )}
    </article>
  );
}
