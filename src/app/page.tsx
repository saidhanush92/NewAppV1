import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readSession } from "@server/auth/session/index";

/**
 * Root page — session check then redirect.
 * Authenticated  → /feed
 * Unauthenticated → /login
 */
export default async function RootPage() {
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get("session")?.value ?? "";
  let session = null;
  try {
    session = await readSession(cookieValue);
  } catch {
    // Expired session — treat as unauthenticated
  }

  if (session) {
    redirect("/feed");
  } else {
    redirect("/login");
  }
}
