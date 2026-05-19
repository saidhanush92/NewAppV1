"use client";

import React, { Suspense } from "react";
import { AuthShell } from "@features/auth-ui";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <AuthShell />
    </Suspense>
  );
}
