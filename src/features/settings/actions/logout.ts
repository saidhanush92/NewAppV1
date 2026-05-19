/**
 * contract://logout (auth-session)
 * Invalidates the current session and redirects to login.
 */

export async function logout(): Promise<{ success: boolean }> {
  const res = await fetch("/api/auth/logout", { method: "POST" });
  if (!res.ok) {
    throw new Error(`logout failed: ${res.status}`);
  }
  return { success: true };
}
