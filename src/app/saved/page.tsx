import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readSession } from "@server/auth/session/index";
import * as savedApi from "@server/api/saved";
import { count as getSavedCount } from "@server/stores/saved";
import { fetchArticleById } from "@server/api/feed";
import { SavedListScreen } from "@features/saved/SavedListScreen";
import { AppShell } from "@/app/_components/AppShell";
import type { NormalizedArticle } from "@shared-types";

const PAGE_LIMIT = 20;

/**
 * Saved articles page — server component.
 * Session check → /login if absent.
 * Fetches initial saved articles server-side, passes to SavedListScreen.
 */
export default async function SavedPage() {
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

  // Fetch initial saved articles page
  const [savedPage, savedCount] = await Promise.all([
    savedApi.list(session.user.id, { limit: PAGE_LIMIT }),
    getSavedCount(session.user.id),
  ]);

  // Fetch full article details for each saved article
  const articles: NormalizedArticle[] = [];
  for (const savedRow of savedPage.items) {
    const article = await fetchArticleById(savedRow.articleId);
    if (article) {
      articles.push(article);
    }
  }

  return (
    <AppShell userEmail={session.user.email} savedCount={savedCount}>
      <SavedListScreen
        initialArticles={articles}
        nextCursor={savedPage.nextCursor}
        sessionCookie={cookieValue}
      />
    </AppShell>
  );
}
