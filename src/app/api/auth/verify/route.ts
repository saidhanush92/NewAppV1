/**
 * App Router thin wrapper for GET /api/auth/verify?token=...
 * Delegates to the server-side handler in @server/api/auth/verify.
 * The handler sets the session cookie on success.
 */

export { GET } from "@server/api/auth/verify";
