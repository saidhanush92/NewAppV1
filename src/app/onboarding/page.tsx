import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readSession } from "@server/auth/session/index";
import { OnboardingShell } from "@features/onboarding";

/**
 * Onboarding page — server component.
 * Session check → /login if absent.
 * OnboardingShell handles topic selection and completion client-side.
 */
export default async function OnboardingPage() {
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

  return <OnboardingShell userId={session.user.id} />;
}
