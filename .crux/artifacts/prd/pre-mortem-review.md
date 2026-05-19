---
schema_version: 1
reviewer: pre-mortem
reviewer_gate: 2
target: prd/prd.md
verdict: APPROVE
counts:
  block: 0
  human_review: 0
  auto_fix_safe: 0
finding_ids: []
---

# Pre-Mortem — NewsApp (Final Re-Verify)

> "It is November 2026. This is the final re-verify pass confirming the two previously open human-review findings are resolved."

## Verdict
APPROVE

## Re-verify summary

This is the final re-verify pass (pass 2 of 2 allowed). Both findings flagged in the previous round are confirmed resolved in the current PRD.

### FM-1.2 — RESOLVED

**What was required:** rage-dismiss metric (AC-TOPIC-FILTER-METRIC) added, OQ-7 added for sub-topic scope decision.

**Confirmed present:**

- **AC-TOPIC-FILTER-METRIC** (Section 4b, Capability C-2): rage-dismiss tracking is now specified — cards dismissed within 2 seconds of render are tagged `rage_dismiss=true`. If >30% rage-dismiss rate persists for 3+ consecutive days on any single topic, a "Refine your interests?" prompt is surfaced to the user. This provides an actionable retention signal tied directly to the topic filter quality concern.

- **AC-ANALYTICS-1** (Section 4b, Capability C-6): frontend event logging for rage-dismiss events is specified — swipe events with timestamp delta, `rage_dismiss=true` tag, sent to `/api/events`, stored in Postgres for aggregate reporting by topic.

- **OQ-7** (Section 6.2): "Sub-topic filtering scope (e.g. AI/cybersecurity within Tech, startups/markets within Business) — should this be V1.1 scope or moved into V1? Decision gate: before Gate 3 module decomposition." This explicitly gates the taxonomy scope decision before architecture proceeds.

Finding FM-1.2 is resolved. The product now has an instrumented signal for topic filter quality and an explicit open question ensuring the taxonomy scope is decided before Gate 3.

---

### FM-4.1 — RESOLVED

**What was required:** NewsAPI hard circuit breaker at 95 requests with CRITICAL log, ingestion pause, and GDELT+RSS fallback.

**Confirmed present:**

- **AC-NEWSAPI-ALERT** (Section 4b, Capability C-3): Two-threshold circuit breaker is now specified:
  - **80 requests (80%):** WARN-level alert emitted to server log; optional email alert if `ALERT_EMAIL` is set; ingestion continues.
  - **95 requests (95%):** Hard stop triggered — NewsAPI ingestion paused for remainder of the calendar day. GDELT DOC API and RSS feeds continue ingestion unaffected. A CRITICAL-level log is emitted at the hard stop. Counter resets at midnight UTC with automatic resumption.

This directly addresses the original failure mode: the product can no longer go dark on NewsAPI articles for the rest of the day due to an unchecked overage. The 95-request hard stop with GDELT+RSS fallback is a substantive circuit breaker, not alert-only monitoring.

Finding FM-4.1 is resolved.

---

## Findings summary

| Severity | Count |
|---|---|
| block | 0 |
| human-review | 0 |
| auto-fix-safe | 0 |

No open findings remain. All previously identified failure modes from the original pre-mortem and the re-verify round are resolved.

### Full resolution history

| Original Finding | Severity | Resolution |
|---|---|---|
| FM-1.1 (permanent dismiss UX) | human-review | AC-FEED-DISMISS-UNDO: 5-second undo toast with delayed DB write |
| FM-1.2 (topic taxonomy / rage-dismiss) | human-review | AC-TOPIC-FILTER-METRIC + AC-ANALYTICS-1 + OQ-7 |
| FM-2.1 (gesture-engine composition failure) | block | AC-V3: programmatic focus on first card container at route load |
| FM-2.2 (summary_failed monitoring) | auto-fix-safe | Section 5 NFR: 5% ceiling with monitoring alert and placeholder behavior |
| FM-2.3 (saved list pagination) | auto-fix-safe | AC-SAVED-PAGE: virtualized list, 20-item pages, scroll-triggered fetch |
| FM-3.1 (magic-link TTL for corporate email) | auto-fix-safe | AC-3 extended from 15 to 30 minutes with enterprise scanning rationale |
| FM-3.2 (onboarding gesture discoverability) | auto-fix-safe | AC-ONBOARD-SWIPE: gesture hint overlay, auto-dismisses after 3s or first swipe |
| FM-4.1 (NewsAPI daily limit overage) | human-review | AC-NEWSAPI-ALERT: hard stop at 95 requests, CRITICAL log, GDELT+RSS fallback |
| FM-5.1 (cost cap enforcement) | auto-fix-safe | AC-COST: hard summarization pause at $25/day with token math and midnight UTC reset |

## Verdict reasoning

Both previously open `human-review` findings (FM-1.2 and FM-4.1) are now addressed with concrete, testable acceptance criteria. No new block, human-review, or auto-fix-safe findings were identified in this final pass. The PRD is coherent, well-scoped for a private beta, and has explicit instrumentation for the two primary retention risks (topic filter quality and NewsAPI reliability). All nine original failure modes identified across the full pre-mortem lifecycle are resolved.

Verdict: **APPROVE** — no open findings. Safe to advance to Gate 3 (modules).
