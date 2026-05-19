import { redirect, notFound } from "next/navigation";
import { cookies } from "next/headers";
import { readSession } from "@server/auth/session/index";
import { fetchArticleById } from "@server/api/feed";
import { count as getSavedCount } from "@server/stores/saved";
import { ReaderModal } from "@features/article-detail";
import { AppShell } from "@/app/_components/AppShell";

interface ArticleDetailPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Article detail page — server component.
 * Session check → /login if absent.
 * Fetches article detail server-side, then passes to ReaderModal.
 */
export default async function ArticleDetailPage({ params }: ArticleDetailPageProps) {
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

  // Validate the id param exists (notFound for missing slug)
  const { id } = await params;
  if (!id) {
    notFound();
  }

  // Fetch article detail server-side
  const [article, savedCount] = await Promise.all([
    fetchArticleById(id),
    getSavedCount(session.user.id),
  ]);
  if (!article) {
    notFound();
  }

  return (
    <AppShell userEmail={session.user.email} savedCount={savedCount}>
      <ReaderModal
        article={article}
        sessionCookie={cookieValue}
      />
    </AppShell>
  );
}
