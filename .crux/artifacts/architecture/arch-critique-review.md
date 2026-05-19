---
schema_version: 1
reviewer: arch-critique
reviewer_gate: 5
target: architecture/architecture.md
verdict: REVISE
counts:
  block: 0
  human_review: 0
  auto_fix_safe: 2
finding_ids: [R-1, R-2]
---

# Architecture Critique — NewsApp (Pass 2 of 2)

## Verdict
REVISE

All 9 findings from pass 1 are confirmed closed. Two residual `auto-fix-safe`
documentation gaps remain: a stale reference in the §1 flow diagram (R-1, residual
of F-4.1) and missing dismiss route entries in the §2 route table (R-2, new). No
`block` or `human-review` findings. After artifact-fixer resolves R-1 and R-2,
the architecture is ready for Gate 6.

---

## Prior Finding Closure Status

| Finding | Description | Status |
|---------|-------------|--------|
| F-3.1 | CSP block in §4.5a, plain-text article body, article_body_rendering rule in rules.yaml | CLOSED |
| F-3.2 | HSTS one-line confirmation in §4.5 | CLOSED |
| F-3.3 | invite.ts owned by auth-session module, §4.7 Admin Tooling section added | CLOSED |
| F-3.4 | Server-first dismiss/undo, 5s grace server-enforced, 409 Conflict, dismiss_undo_grace rule in rules.yaml | CLOSED |
| F-4.1 | LEFT JOIN exclusion SQL and composite index added in §3 — authoritative query correct; §1 flow diagram still shows stale getDismissedIds call | PARTIALLY CLOSED — see R-1 |
| F-5.1 | SameSite=Lax confirmed in §4.1, CSRF posture explicitly documented in §4.2 | CLOSED |
| F-6.1 | Session sweeper V2 note added to §7 Open Questions | CLOSED |
| F-7.1 | read_path_isolation predicate present in architecture.rules.yaml | CLOSED |
| F-7.2 | summary_failed_rate_alert predicate present in architecture.rules.yaml | CLOSED |

---

## Dimension 1: Topology Coherence

The overall topology is sound. §2 Component Layout table correctly maps all 25 modules
to a single Vercel deployment. The new dismiss-undo flow in §1 is correctly described
as server-first (immediate DB write, server-enforced 5s grace). Four execution surfaces
(pages, API routes, cron, static assets) are coherent and well-bounded.

One residual gap: POST /api/dismiss and POST /api/dismiss/undo are described in the §1
flow and backed by the dismiss_undo_grace rule but are absent from the §2 route table.
See R-2.

## Dimension 2: Stack Alignment

TypeScript 5.x + React 18 + Next.js App Router + Postgres. Matches intent.json
`stack: typescript, framework: react` and all 25 modules in modules.contract.yaml.
No changes to stack introduced by the fixer pass. No findings.

## Dimension 3: Cross-Cutting Concerns

F-3.1 closed: §4.5a now contains a full CSP block (nonce-based script-src, style-src
'self', img-src, frame-src 'none', object-src 'none', base-uri 'self') plus additional
security headers (X-Content-Type-Options, X-Frame-Options, Referrer-Policy,
Permissions-Policy). CSP wired via next.config.js headers().

F-3.2 closed: §4.5 now contains the HSTS confirmation one-liner:
"HSTS enforced via Vercel edge (default Strict-Transport-Security: max-age=63072000;
includeSubDomains; preload)."

F-3.3 closed: §4.7 Admin Tooling documents invite.ts owned by auth-session, CLI
syntax, env var usage, silent-success behaviour for non-allowlisted emails.

F-3.4 closed: §1 dismiss-undo flow correctly implements server-first model (immediate
insert on POST /api/dismiss, 409 Conflict after 5s). dismiss_undo_grace rule in
rules.yaml enforces the same. PRD AC-FEED-DISMISS-UNDO's "delayed write" language is
superseded by the architecture's explicit server-first decision.

F-5.1 closed: §4.2 explicitly states "CSRF mitigation: SameSite=Lax on the session
cookie blocks cross-site form-POST attacks from third-party origins; no additional
CSRF token is provisioned for V1."

No new cross-cutting findings.

## Dimension 4: Data Integrity / Query Correctness

F-4.1 is substantially closed. The authoritative feed query in §3 uses the correct
LEFT JOIN exclusion pattern:

```sql
SELECT a.* FROM articles a
LEFT JOIN dismissed d ON d.article_id = a.id AND d.user_id = $userId
WHERE d.article_id IS NULL
  AND a.published_at > now() - interval '30 days'
  AND a.summary_failed = false
  AND a.published_at > $since
ORDER BY a.published_at DESC
LIMIT $limit
```

Composite index `dismissed (user_id, article_id)` is present.

However, the §1 request flow diagram still shows the old pattern:
```
├─→ dismissed-store.getDismissedIds (Postgres: dismissed)
└─→ articles SELECT (Postgres: articles, joined w/ summaries)
```

A Gate 7 builder reading §1 before §3 might implement getDismissedIds as a pre-fetch
step, contradicting the JOIN-based approach in §3. See R-1.

## Dimension 5: Security Posture

SameSite=Lax on session cookie confirmed (§4.1). CSP with nonce confirmed (§4.5a).
PII redaction middleware confirmed (§4.4). STRIDE-lite threat model complete (§4.6).
Magic-link token model (128-bit, SHA-256 stored, single-use, 30-min TTL) unchanged.
Access isolation (WHERE user_id = session.user_id) explicit.

No new security findings.

## Dimension 6: Operational Readiness

F-6.1 closed: §7 Open Questions now contains:
"Session sweeper — V1: expired sessions rows accumulate at beta scale (acceptable; 20
users × 30-day TTL = bounded row count). V2: add a weekly DELETE FROM sessions WHERE
expires_at < now() as a Vercel Cron task."

All 5 NFR tbd_fields remain resolved from pass 1. No regressions introduced.

## Dimension 7: ADR Completeness / Rule Predicates

F-7.1 closed: architecture.rules.yaml contains read_path_isolation rule with
forbidden_imports for @anthropic-ai/* across all read-path locations
(src/server/api/feed/**, src/server/api/saved/**, src/server/api/events/**,
src/app/feed/**, src/app/saved/**, src/app/article/**).

F-7.2 closed: architecture.rules.yaml contains monitoring.summary_failed_rate_alert
with threshold_pct: 5, window: 24h, SQL check query, and alert_via: email-delivery.

New rules added in this pass (dismiss_undo_grace, article_body_rendering) are
well-formed and machine-checkable. No rule contradicts another. No ADR regressions.

---

## Findings (2 total: 0 block / 0 human-review / 2 auto-fix-safe)

### R-1 [auto-fix-safe / data-integrity]
- Section: §1 Request flow diagram (read path)
- Issue: The §1 flow diagram still lists `dismissed-store.getDismissedIds (Postgres: dismissed)` as
  a discrete pre-step before the articles SELECT. This is the pre-F-4.1 in-memory-list pattern.
  The authoritative feed query in §3 uses LEFT JOIN exclusion — there is no separate getDismissedIds
  call. The stale reference creates a risk that Gate 7 builders reading §1 implement the wrong
  pattern (loading dismissed IDs into memory), contradicting §3.
- Recommended fix: In the §1 flow diagram, replace:
    `├─→ dismissed-store.getDismissedIds (Postgres: dismissed)`
    `└─→ articles SELECT (Postgres: articles, joined w/ summaries)`
  with:
    `└─→ articles SELECT w/ LEFT JOIN dismissed exclusion (Postgres: articles, dismissed)`
  removing getDismissedIds as a discrete step. Optionally add a note: "dismissed
  exclusion is handled inside the articles query via LEFT JOIN; see §3 for the full SQL."

### R-2 [auto-fix-safe / topology]
- Section: §2 Component Layout — Vercel surface / API routes table
- Issue: POST /api/dismiss and POST /api/dismiss/undo are described in the §1 dismiss-undo
  flow and enforced by the dismiss_undo_grace rule in architecture.rules.yaml, but neither
  route appears in the §2 route table. The table lists feed/, saved/, auth/, prefs/, events/
  route trees. Gate 6 harness-agent reads §2 to enumerate API surfaces to wire up; missing
  entries will cause the dismiss endpoints to be skipped.
- Recommended fix: Add dismiss routes to the §2 table. Either add a new row:
    `| **API routes** /api/dismiss/*, /api/dismiss/undo | dismissed-store, auth-session | Node |`
  Or extend the existing feed/ row with a note:
    `feed/ (+ dismiss/ and dismiss/undo — dismiss is a feed-action endpoint)`
  The dismiss module association is dismissed-store (state owner) and auth-session (for
  user_id extraction from session).

---

## Re-verify Loop
- This is review iteration: **2 of 2**
- Max 2 iterations — this is the final pass.
- Both remaining findings (R-1, R-2) are `auto-fix-safe`. No `block` or `human-review`
  findings exist. Artifact-fixer may apply these two targeted corrections without
  requiring human input. After those corrections, the architecture is approved for Gate 6.
