// Feature-side client for auth-magic-link.
// Wraps the server endpoints in src/app/api/auth/* so UI components can
// trigger the flow with a plain async function call.

export interface MagicLinkVerifyResult {
  userId: string;
  sessionToken: string;
}

interface ErrorResponseBody {
  error?: string;
  retryAfterMs?: number;
}

interface MagicLinkError extends Error {
  status?: number;
  code?: string;
  retryAfterMs?: number;
}

function buildError(
  status: number,
  body: ErrorResponseBody | null,
  fallback: string,
): MagicLinkError {
  const message = body?.error ?? fallback;
  const err = new Error(message) as MagicLinkError;
  err.status = status;
  if (status === 429) {
    err.code = "RATE_LIMITED";
    if (typeof body?.retryAfterMs === "number") {
      err.retryAfterMs = body.retryAfterMs;
    }
    return err;
  }
  // Map server error messages to UI error codes used by AuthVerifyCard.
  const lower = message.toLowerCase();
  if (lower.includes("expired")) {
    err.code = "TOKEN_EXPIRED";
  } else if (lower.includes("already used")) {
    err.code = "TOKEN_ALREADY_USED";
  } else if (lower.includes("allow")) {
    err.code = "DOMAIN_BLOCKED";
  } else if (status === 400) {
    err.code = "TOKEN_INVALID";
  }
  return err;
}

async function parseJsonSafe(response: Response): Promise<ErrorResponseBody | null> {
  try {
    return (await response.json()) as ErrorResponseBody;
  } catch {
    return null;
  }
}

export async function requestMagicLink(email: string): Promise<void> {
  const response = await fetch("/api/auth/request", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });

  if (!response.ok) {
    const body = await parseJsonSafe(response);
    throw buildError(response.status, body, "Failed to request magic link");
  }
}

export async function verifyMagicLink(token: string): Promise<MagicLinkVerifyResult> {
  const response = await fetch(
    `/api/auth/verify?token=${encodeURIComponent(token)}`,
    { method: "GET" },
  );

  if (!response.ok) {
    const body = await parseJsonSafe(response);
    throw buildError(response.status, body, "Failed to verify magic link");
  }

  // The server sets the session cookie via Set-Cookie; the JSON body only
  // confirms ok. Surface a minimal MagicLinkVerifyResult so existing
  // consumers compile. userId/sessionToken are not returned in the body
  // for security reasons — the cookie is the source of truth.
  return { userId: "", sessionToken: "" };
}
