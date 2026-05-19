/**
 * contract://initial-topics (user-prefs → onboarding-ui)
 * Server action: persist the initial topic selection for a new user.
 *
 * This is the contract-boundary shim consumed by onboarding-ui.
 * Ownership: user-prefs module (pending contract-lock update).
 */

"use server";

import { setTopics, markOnboardingComplete } from "@server/prefs";

/**
 * Save the initial topic selection for a user completing onboarding.
 * Persists topics and marks onboarding as complete.
 * Throws if topics is empty (ZeroTopicsError from user-prefs).
 */
export async function saveInitialTopics(
  userId: string,
  topics: string[]
): Promise<undefined> {
  await setTopics(userId, topics);
  await markOnboardingComplete(userId);
  return undefined;
}
