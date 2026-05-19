import React from "react";
import { AuthVerifyCard } from "@features/auth-ui";

interface AuthVerifyPageProps {
  searchParams: Promise<{ token?: string }>;
}

/**
 * Magic-link verify page — passes token from search params to AuthVerifyCard.
 * Server page; AuthVerifyCard is a "use client" component that verifies on mount.
 */
export default async function AuthVerifyPage({ searchParams }: AuthVerifyPageProps) {
  const params = await searchParams;
  const token = params.token ?? "";
  return <AuthVerifyCard token={token} />;
}
