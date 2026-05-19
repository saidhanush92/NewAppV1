import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readSession } from "@server/auth/session/index";
import { getPrefs } from "@server/prefs";
import { count as getSavedCount } from "@server/stores/saved";
import { getRageDismissAggregateByTopic } from "@server/api/feed";
import { SettingsScreen } from "@features/settings";
import { AppShell } from "@/app/_components/AppShell";

/**
 * Settings page — server component.
 * Gathers all props for SettingsScreen server-side.
 */
export default async function SettingsPage() {
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get("session")?.value ?? "";

  let session = null;
  try {
    session = await readSession(cookieValue);
  } catch {
    // Expired session — redirect to login
  }

  if (!session) {
    redirect("/login");
  }

  const userId = session.user.id;

  const [prefs, savedCount, rageDismissRates] = await Promise.all([
    getPrefs(userId),
    getSavedCount(userId),
    getRageDismissAggregateByTopic(userId),
  ]);

  const selectedTopics = prefs.topics ?? [];

  return (
    <AppShell userEmail={session.user.email} savedCount={savedCount}>
      <SettingsScreen
        email={session.user.email}
        savedCount={savedCount}
        selectedTopics={selectedTopics}
        rageDismissRates={rageDismissRates}
      />
    </AppShell>
  );
}
