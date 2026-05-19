"use client";

import React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AuthRequestCard } from "./AuthRequestCard";
import { AuthVerifyCard } from "./AuthVerifyCard";
import "./auth-ui.css";

export function AuthShell() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isVerifyRoute = pathname === "/auth/verify";
  const token = searchParams.get("token") ?? "";

  return (
    <section data-testid="screen-auth" className="auth-screen">
      <div className="auth-shell">
        <div className="auth-brand">
          Broadsheet <small>AI</small>
        </div>
        {isVerifyRoute ? (
          <AuthVerifyCard token={token} />
        ) : (
          <AuthRequestCard />
        )}
        <div className="auth-foot">Beta access only · Allowlisted accounts</div>
      </div>
    </section>
  );
}
