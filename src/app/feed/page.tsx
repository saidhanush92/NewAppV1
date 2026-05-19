import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readSession } from "@server/auth/session/index";
import { getPrefs } from "@server/prefs";
import { fetchCandidates } from "@server/api/feed";
import { count as getSavedCount } from "@server/stores/saved";
import { SwipeDeck } from "@features/feed/SwipeDeck";
import { AppShell } from "@/app/_components/AppShell";
import type { Topic } from "@shared-types";

/**
 * Feed page — server component.
 * 1. Session check → /login if absent.
 * 2. Prefs check → /onboarding if not complete.
 * 3. Fetch initial feed page.
 * 4. Render SwipeDeck with server-prefetched data.
 */
export default async function FeedPage() {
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
  const prefs = await getPrefs(userId);

  if (!prefs.onboardingComplete) {
    redirect("/onboarding");
  }

  const [initialFeed, savedCount] = await Promise.all([
    fetchCandidates(userId, undefined, 10),
    getSavedCount(userId),
  ]);

  // firstVisit: no obvious source in server state — use false as safe default
  const firstVisit = false;

  // Adapter: getPrefs returns topics as string[] | null;
  // SwipeDeck expects prefs.topics typed as Topic[] | null.
  // The Topic type is a string union; string[] is assignable at runtime.
  const deckPrefs = {
    onboardingComplete: prefs.onboardingComplete,
    topics: prefs.topics as Topic[] | null,
  };

  return (
    <AppShell userEmail={session.user.email} savedCount={savedCount}>
      <SwipeDeck
        initialFeed={initialFeed}
        userId={userId}
        sessionCookie={cookieValue}
        prefs={deckPrefs}
        firstVisit={firstVisit}
      />
    </AppShell>
  );
}
