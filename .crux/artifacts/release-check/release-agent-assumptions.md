---
schema_version: 1
agent: release-agent
gate: 8
mode: assumptions
question_count: 4
resolved: true
---

# Assumptions — release-agent · Gate 8

## A-1 — Rollback Strategy for Greenfield Release

- **question**: For a first-ever production release (no prior deployment to restore), should rollback be (a) domain disabling + fix-forward only, (b) schema reset with backup, or (c) explicit waiver (n/a)?
- **default**: (a) Domain disabling + fix-forward. Instant app takedown via Vercel domain removal + triage in staging. If root cause is < 30 min, redeploy v0.1.0 fixed; else postpone to v0.1.1. Schema and data retained; no loss.
- **alternatives**:
  - (b) Schema reset + restore from backup: Requires pre-deploy Postgres snapshot. Adds complexity for initial release; better suited to v0.2+.
  - (c) Explicit waiver (rollback n/a): Declare rollback genuinely impossible for greenfield; accept risk that post-deploy hard failures require extended downtime.
- **why_it_matters**: Rollback command and trigger thresholds directly affect post-deploy SLA and data safety guarantees. Greenfield releases have no "prior version," so the command shape changes materially. Policy requires a *concrete* rollback plan, not a "will improvise if needed."
- **resolved_value**: (a) Domain disabling + fix-forward

## A-2 — Known Issues as Deferred Acceptance Criteria vs. Shipped Known Issues

- **question**: The 3 human-review items from Gate 7 (vitest coverage exclusions, oklch alpha-composite tokens, single-model santa-loop) — should these be recorded as (a) **deferred acceptance criteria** (with forum pointers + waivers), or (b) **shipped known issues** (documented but AC-independent)?
- **default**: (b) Shipped known issues. These are implementation deferral notes (coverage tooling detail, design-token alpha-value handling, secondary model loop) — not functional acceptance criteria. AC-44 (swipe surface) is unaffected. Record in manifest's `known_issues_shipped` section with v0.1.1 backlog ticket IDs, not in `deferred_acceptance_criteria`.
- **alternatives**:
  - (a) Deferred ACs: Treat as AC deferrals requiring explicit waiver + forum reference. More conservative; escalates to user approval of risk.
  - (c) Block the release: Treat as blocking issues and escalate. Requires completion before v0.1.0 ships.
- **why_it_matters**: The distinction affects whether the release manifest carries Tier 2 waiver overhead and whether users see these as "acceptance criteria we consciously deferred" (risky accountability) vs. "implementation notes we documented" (normal QA). Policy says "no silent deferrals" — if you choose (a), each deferred AC must reference a forum entry with rationale.
- **resolved_value**: (b) Shipped known issues

## A-3 — Neon Free-Tier Pool Exhaustion on Parallel Integration Tests

- **question**: The Neon free-tier connection pool exhaustion during CI parallel test runs — is this a (a) **pre-deploy blocker** (affects staging/prod and must be fixed before v0.1.0), (b) **CI-only known issue** (doesn't affect staging/prod, document and defer to v0.1.1), or (c) **separate from release manifest** (not a production concern)?
- **default**: (b) CI-only known issue. The exhaustion is a test harness artifact (parallel integration tests hit the free tier's 20-connection limit). Staging and prod will use Neon's standard tier (higher limits). Not a production risk. Document in `known_issues_shipped` as "Free-tier CI pool limits parallel test execution; standard/prod tiers unaffected."
- **alternatives**:
  - (a) Pre-deploy blocker: Require connection-pooling middleware (PgBouncer, Neon's built-in pooler) in staging before v0.1.0 ships. Adds pre-deploy scope.
  - (c) Omit entirely: Treat as internal CI detail, not a release-manifest concern. Minimal documentation.
- **why_it_matters**: If treated as (a), pre-deploy checklist includes staging environment pooling validation, extending the go/no-go decision tree. If (b) or (c), the release proceeds without additional staging work and the pooler becomes a v0.1.1 task.
- **resolved_value**: (b) CI-only known issue

## A-4 — Release Owner & Approval Signature

- **question**: Release-owner sign-off on the manifest must be a named human (policy: forbidden_owner_names excludes "crux", "ai", "claude", "orchestrator", "agent", "system", "automated"). The draft has dhanush.sai@bcg.com. Should I (a) accept dhanush.sai@bcg.com as release owner + rollback accountable, (b) ask the user to confirm a different owner, or (c) defer this to main mode?
- **default**: (a) Accept dhanush.sai@bcg.com (Sai Dhanush, the user). Build reviewer already approved under this context; continuation is natural.
- **alternatives**:
  - (b) Prompt for different owner: If another named human should hold accountability (e.g., product lead, ops engineer).
  - (c) Defer to main mode: Leave as a resolved_assumption when the user confirms.
- **why_it_matters**: Release accountability is named-human-only and non-delegable. The owner is called out on post-deploy alerts + incident response. Policy forbids automation or generic role names.
- **resolved_value**: (a) dhanush.sai@bcg.com (Sai Dhanush)

---

## Resolution

User (Sai Dhanush) confirmed all four defaults in orchestrator session 2026-05-19:

- **A-1**: Domain disabling + fix-forward rollback strategy. Greenfield release; no prior version to restore. Vercel domain removal is the canonical takedown path. Schema/data retained on rollback.
- **A-2**: The three Gate 7 deferrals (vitest coverage exclusions, oklch alpha tokens, single-model santa-loop) are recorded as **shipped known issues** in `known_issues_shipped` with v0.1.1 backlog ticket IDs. No AC waiver needed — these are implementation notes, not deferred functional ACs.
- **A-3**: Neon free-tier pool exhaustion is a **CI-only known issue**. Staging/prod will use Neon's standard tier with higher connection limits or the built-in pooler. Not a production risk. Document in `known_issues_shipped`; defer pooler middleware to v0.1.1.
- **A-4**: Release owner is **dhanush.sai@bcg.com** (Sai Dhanush). Rollback-accountable + post-deploy alert recipient.

Proceed to main mode with these resolutions.
