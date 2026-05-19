---
schema_version: 1
reviewer: nfr-challenge
reviewer_gate: 2
target: prd/nfr-manifest.md
verdict: APPROVE
counts:
  block: 0
  human_review: 0
  auto_fix_safe: 0
finding_ids: []
---

# NFR Challenge — Final Re-Verify (Pass 2 of 2)

## Verdict
APPROVED

## Findings: 0

This is the final re-verify pass. The sole remaining finding from the prior
pass (F-7.1 — magic-link TTL read "15-min TTL" in the security header while
all other sections said 30 minutes) has been resolved. No new findings were
identified across all seven lenses.

---

## F-7.1 Resolution Confirmation

**Prior finding**: `security.auth_model` inline description still read
`single-use, 15-min TTL` after the first artifact-fixer run.

**Status: RESOLVED.**

Line 12 of the manifest now reads:
> `auth_model: magic-link (cryptographically random token, >=128-bit entropy, single-use, 30-min TTL)`

Line 144 also confirms:
> `magic_link_ttl: 30 minutes (extended from 15min for corporate email scanning compatibility)`

The contradiction is gone. All three locations that reference the magic-link
TTL (security header, reliability section, cost section) are now consistent
at 30 minutes.

---

## All Prior Findings — Resolution Audit

| Finding | Original Severity | Status |
|---|---|---|
| F-1.1 PII redaction missing | block | RESOLVED — pii_redaction section added with policy, mechanism, scope, check |
| F-6.1 auto_fail_signatures missing | block | RESOLVED — 7 named, observable signatures declared |
| F-1.2 threat_model no owner/due_gate | human-review | RESOLVED — owner: Sai Dhanush, due_gate: 5 |
| F-2.1 FCP 500ms unrealistic | human-review | RESOLVED — FCP changed to 2500ms with CSR justification note |
| F-3.1 RPO undeclared | block | RESOLVED — rpo: 24h declared with rationale |
| F-3.2 RTO undeclared | block | RESOLVED — rto: 4h declared with rationale |
| F-4.1 WCAG conformance contradiction | human-review | RESOLVED — 3 explicit criteria named; gesture AA deferral explicit; aligned with PRD AC-V4 |
| F-7.1 TTL contradiction in security header | auto-fix-safe | RESOLVED — line 12 now reads 30-min TTL |

---

## Lens 1: Security — PASS

- `auth_model`: magic-link with 30-min TTL, >=128-bit entropy, single-use.
  F-7.1 confirmed resolved.
- `secret_handling`: env-var-only (Anthropic API key, NewsAPI key, SMTP
  credentials). Appropriate for V1 non-regulated app.
- `data_classification`: low-PII (email only). No PHI or PCI data. Correct.
- `pii_redaction`: full section present — policy, mechanism (email replaced
  with UUID in all log streams), scope (auth / rate-limiter / ingestion /
  error logs), integration test check, severity CRITICAL. Satisfies the
  pii_redaction_required requirement.
- `threat_model`: deferred to Gate 5 with named owner (Sai Dhanush) and
  explicit due_gate. Deferral is documented and owned.
- `rate_limiting`: magic-link endpoint (5/hour/email) and feed/save/dismiss
  (60 req/min per user) both declared with enforcement mechanism.
- `access_isolation`: per-user scoping enforced server-side with check.
- No new security gaps.

---

## Lens 2: Performance — PASS

All targets are numeric. No qualitative phrasing.

- `latency_p95_feed_first_card_ms: 1500` — realistic for React CSR with
  skeleton loading on >=25 Mbps. Playwright check specified.
- `latency_p95_swipe_next_card_ms: 150` — client-side transition after
  prefetch. Achievable. Playwright check specified.
- `read_path_llm_calls: 0` — enforced by integration test.
- `ingestion_job_wall_time_max_min: 10` — background job, well within
  6-hourly cadence.
- `bundle_size_js_gzip_kb: 200` — feed page with React + gesture library +
  routing. Achievable for Vite/Next at this scope.
- `bundle_size_css_gzip_kb: 50` — consistent with web/performance.md
  app-page tier.
- Core Web Vitals all numeric, consistent with web/performance.md defaults.
  FCP 2500ms adjustment for React CSR explicitly noted.
- No impossible-by-construction targets detected.

---

## Lens 3: Reliability — PASS

- `uptime_slo: 99%` per calendar month — declared with measurement cadence
  and degraded-ingestion exclusion.
- `backup`: daily Postgres logical backup, 7-day retention.
- `rpo: 24h` — matches daily backup cadence. Appropriate for private beta
  with no billing data at risk.
- `rto: 4h` — declared with justification (no SLA commitments at beta scale).
- Ingestion fault isolation (per-source, with integration test check) and
  summary failure handling (3-retry, exponential backoff, graceful exclusion)
  both declared.

---

## Lens 4: Accessibility — PASS

- `wcag_level`: WCAG 2.1 AA declared with explicit conformance scope covering
  3 criteria: text contrast >=4.5:1, keyboard equivalents, screen-reader labels.
- `screen_reader_labels`: required — targets listed (swipe buttons, card
  content regions), implementation strategy (aria-label / aria-labelledby /
  role="article"), axe-core + manual VoiceOver/NVDA check.
- `keyboard_navigation`: required — left-arrow=dismiss, right-arrow=save.
  Playwright keyboard navigation test specified.
- Full gesture AA (aria-live, focus management) explicitly deferred post-beta
  with PRD reference (AC-V4). Deferral is documented.
- `i18n_scope`: not declared. No non-English market signals present in PRD or
  grill summary. Not a finding for this project.

---

## Lens 5: Database — PASS

- `consistency_model`: not explicitly declared. App carries no financial,
  healthcare, or legal-artifact data. Standard Postgres row-level operations
  provide strong consistency implicitly. No block triggered.
- `data_growth_per_month_gb`: not declared. Private beta with ~500
  articles/day and small user base means estimated growth is well under 1
  GB/month. Acceptable for V1.
- `backup_strategy`: daily logical backup with 7-day retention. Appropriate
  for a non-regulated private beta. Quarterly restore drill noted in ops
  runbook.
- `read_write_ratio`: not declared — optional field, absence is acceptable.

---

## Lens 6: Visual Design Auto-Fail Signatures — PASS

- `design_nfr.auto_fail_signatures`: present with 7 named signatures.
- All 7 describe specific, observable DOM/CSS/visual patterns:
  1. "uniform card grid with identical height/width and no visual hierarchy"
  2. "default shadcn/tailwind card component with no customisation"
  3. "generic hero CTA (headline + gradient blob + button) as landing state"
  4. "flat layout with no depth, layering, or motion"
  5. "uniform border-radius and shadow across every component"
  6. "safe gray-on-white palette with single accent color"
  7. "unmodified library defaults passed as finished design"
- 7 signatures exceeds the 3-signature minimum. All are specific and map to
  programmatically testable probes (class name inspection, CSS property scan,
  color token analysis, layout probe).
- `required_qualities_minimum: 4` declared.
- Detection mechanism specified (design-review agent runs impeccable detect
  on mock.html before any LLM critique).

---

## Lens 7: Mobile — SKIPPED

`intent.surface: web`. PRD section 3.2 explicitly excludes native mobile
apps. Mobile lens not applicable.

---

## Negative Test Scenarios

The following scenarios were produced in the prior pass and are carried
forward unchanged. They map to declared NFR fields and are for the test-writer
to consume at Gate 6/7.

### NT-01 [auto-fix-safe]
**For**: `performance.latency_p95_feed_first_card_ms = 1500`
**Scenario**: "A user navigates to /feed and the server-side feed query takes
3 seconds (DB under load). Does the UI show a skeleton loader within 200ms
and a degraded/retry state by 5s? Is there a Playwright test asserting the
skeleton appears before the first card?"
**Test file**: `tests/perf/feed-first-card-latency.spec.ts`

### NT-02 [auto-fix-safe]
**For**: `performance.latency_p95_swipe_next_card_ms = 150`
**Scenario**: "A user swipes right on card N and the prefetch buffer is empty
(all 10 pre-fetched cards consumed). Does the next-card transition block beyond
150ms and show a loading state, or hang silently? Is there a test covering
empty-buffer swipe behavior?"
**Test file**: `tests/perf/swipe-empty-buffer.spec.ts`

### NT-03 [auto-fix-safe]
**For**: `pii_redaction.policy — emails scrubbed from log streams`
**Scenario**: "An auth flow error occurs for user@example.com. Does the
emitted log line contain the literal '@' anywhere in message, level, or
structured fields? Is there an integration test that triggers an auth error
and asserts no @-containing string appears in log output?"
**Test file**: `tests/security/pii-redaction.spec.ts`

### NT-04 [auto-fix-safe]
**For**: `accessibility.keyboard_equivalents — left-arrow=dismiss, right-arrow=save`
**Scenario**: "A screen-reader user navigates to /feed using only the keyboard.
Can they reach the first card's save and dismiss actions using only Tab and
arrow keys? Is there a Playwright keyboard-only navigation test that asserts
both actions are reachable and produce the correct outcome without mouse
events?"
**Test file**: `tests/a11y/keyboard-navigation-feed.spec.ts`

### NT-05 [auto-fix-safe]
**For**: `security.auth_model — magic-link, single-use, 30-min TTL`
**Scenario**: "What if an attacker replays a used magic-link token? What if
the token is submitted after 31 minutes? What if a token issued for userA is
submitted for userB? Are there unit tests asserting: (a) second use returns
401, (b) expired token returns 401 with 'link expired' message, (c) token
issued for userA cannot authenticate userB?"
**Test file**: `tests/auth/magic-link-security.spec.ts`

### NT-06 [auto-fix-safe]
**For**: `reliability.uptime_slo: 99% — degraded_ingestion_excluded: yes`
**Scenario**: "What if NewsAPI returns 503 for 2 consecutive ingestion runs?
Does the app serve stale feed data gracefully (articles from prior runs) or
return an empty feed? Is there an integration test that disables NewsAPI and
asserts the feed still returns articles from GDELT/RSS runs?"
**Test file**: `tests/reliability/source-outage-graceful-degradation.spec.ts`

### NT-07 [auto-fix-safe]
**For**: `reliability.summary_failure_handling — max 5% per rolling 24h`
**Scenario**: "What if the Claude API goes down for 2 hours causing 30% of
articles to be summary_failed=true? Does the feed query correctly exclude all
summary_failed articles? Does the monitoring alert fire at the 5% threshold?
Is there a test that inserts summary_failed articles and asserts they never
appear in /api/feed responses?"
**Test file**: `tests/reliability/summary-failure-exclusion.spec.ts`

---

## Findings Summary

| Severity | Count |
|---|---|
| block | 0 |
| human-review | 0 |
| auto-fix-safe | 0 |

*Negative test scenarios (7) are tagged auto-fix-safe for the test-writer
to consume at Gate 6/7. They are not findings against the manifest itself.*

---

## Verdict Reasoning

This is a clean re-verify pass. F-7.1 — the only remaining finding from the
prior pass — is confirmed resolved. The security header now consistently reads
30-min TTL, matching all other references in the manifest.

All eight findings from the full review cycle (7 original + F-7.1 added on
first re-verify) are now resolved. The manifest is structurally complete
across all applicable lenses:

- Security: auth, PII redaction, rate limiting, access isolation all
  declared with checks. Threat model deferral has a named human owner and
  due gate.
- Performance: all targets numeric and stack-realistic.
- Reliability: uptime, RPO, RTO, backup, fault isolation all declared.
- Accessibility: WCAG 2.1 AA declared with explicit scope, keyboard
  equivalents, and screen-reader labels. Post-beta deferral for full gesture
  AA is documented and aligned with the PRD.
- Database: non-regulated data; no consistency or growth finding warranted
  at private beta scale.
- Visual design: 7 specific, observable auto-fail signatures present.
- Mobile: not applicable.

No block, human-review, or auto-fix-safe findings remain. The NFR manifest
is approved to proceed to Gate 3.
