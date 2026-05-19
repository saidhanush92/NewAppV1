---
schema_version: 1
agent: prd-agent
gate: 2
mode: assumptions
question_count: 4
resolved: true
---

# Assumptions — prd-agent · Gate 2

## A-1 — Empty-feed UX threshold
- question: When should the feed show "broaden topics" empty state vs just "no new articles, check back later"?
- default: Show "broaden topics" CTA only when zero candidate articles exist for selected topics in the last 7 days; otherwise show benign "all caught up" state.
- resolved_value: "broaden topics" CTA only when 0 articles in 7 days; otherwise "all caught up"

## A-2 — Saved-list removal semantics in AC
- question: Should removing an item from Saved be treated as a hard delete or as un-save (article still eligible to reappear in feed)?
- default: Un-save only — removal deletes the saved row; article re-enters feed candidacy if not dismissed.
- resolved_value: un-save only — article re-enters feed candidacy if not dismissed

## A-3 — Magic-link rate-limit response shape
- question: When the magic-link request rate limit (5/hour/email) trips, should the API return success (silent throttle) or an explicit 429?
- default: Return generic success regardless (silent throttle) to avoid email enumeration; log the throttle server-side.
- resolved_value: silent success — throttle logged server-side only (no email enumeration leak)

## A-4 — Feed prefetch failure UX
- question: If the prefetch batch of 10 next cards fails mid-session, how should the UI behave?
- default: Show inline retry banner on the current card; auto-retry once after 2s; surface "connection issue" only after second failure.
- resolved_value: inline retry banner + auto-retry once after 2s; "connection issue" on second failure

## Resolution

| ID  | resolved_value |
|-----|----------------|
| A-1 | "broaden topics" CTA only when 0 articles in 7 days; otherwise "all caught up" |
| A-2 | un-save only — article re-enters feed if not dismissed |
| A-3 | silent success on rate-limit trip; server-side log only |
| A-4 | inline retry banner + auto-retry 2s; "connection issue" on second failure |

All defaults accepted by user. PRD acceptance criteria should reflect these exact observable behaviors.
