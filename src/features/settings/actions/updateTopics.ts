/**
 * contract://update-topics (user-prefs)
 * Updates the authenticated user's topic preferences.
 */

export async function updateTopics(topics: string[]): Promise<{ success: boolean }> {
  const res = await fetch("/api/user/topics", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ topics }),
  });
  if (!res.ok) {
    throw new Error(`updateTopics failed: ${res.status}`);
  }
  return { success: true };
}
