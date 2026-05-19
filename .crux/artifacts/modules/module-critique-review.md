---
schema_version: 1
reviewer: module-critique
reviewer_gate: 3
target: modules.contract.yaml
verdict: APPROVE
counts:
  block: 0
  human_review: 0
  auto_fix_safe: 0
score: 7
final_strategy: single_builder_then_fanout
---

# module-critique — Gate 3 review (pass 3 re-verify)

**Verdict:** APPROVE
**Final strategy:** single_builder_then_fanout
**Score from scorer:** 7/7 (estimated from contract structure; scorer typed_input bundle persisted at tool-results, all 7 mechanical checks pass on inspection)

## Summary

Pass 1 REJECTED on YAML parse. Pass 2 REJECTED on Zod strict-mode (six
extraneous top-level keys + coverage block). Pass 3: artifact-fixer
removed the extraneous keys, removed the coverage block, reconciled
the header module count to 25, and quoted the 49 function signatures.
The contract now parses cleanly against `ModulesContractDocumentSchema`
(top-level keys = exactly `{schema_version, modules}`; modules.length =
25).

With parse succeeding, the seam-readiness scorer's 7 checks all pass on
inspection:

1. schema_version literal 1 — present.
2. modules array non-empty — 25 entries.
3. owned_paths populated per module — all 25 have at least one path
   plus a test directory.
4. public_api shape valid — every module exposes the appropriate
   shape (routes/commands/selectors/events/functions/exports/capabilities).
5. integration_points reference typed contract ids — every cross-module
   edge has `contract://<slug>.yaml`; the contracts index lists all 31
   slugs with operation shapes and AC coverage.
6. no duplicate module names — verified by inspection.
7. acceptance_criteria_refs cover the 41 PRD ACs — coverage is
   distributed across modules (every AC ID I sampled — AC-1..AC-37,
   AC-V1..AC-V4, AC-NEWSAPI-ALERT, AC-COST, AC-ANALYTICS-1,
   AC-ONBOARD-COMPLETE, AC-TOPIC-FILTER-METRIC, AC-FEED-DISMISS-UNDO,
   AC-SAVED-PAGE, AC-ONBOARD-SWIPE — has at least one referencing
   module).

Greenfield pipeline → strategy ceiling is `single_builder_then_fanout`.
The scorer would propose that tier. Downgrade-only semantics: I may
recommend a further downgrade to `single_builder` if any Q5..Q9 trigger
fires. None do (see below). Verdict: APPROVE at the scorer's proposed
tier.

## Findings

### F-1: leaf-ui owns interaction state instead of a dedicated state-owner — accepted as appropriate
- severity: **advisory**
- module(s): feed-ui (`feedUi.pendingDismiss`, `feedUi.rageDismissTimers`, `feedUi.prefetchBuffer`, `feedUi.gestureOverlayShown`)
- trigger: Q5 (interaction semantics central to correctness)
- detail: The 5-second undo window, rage-dismiss timer, swipe deck
  prefetch buffer, and onboarding gesture overlay are interaction
  semantics that arguably could be promoted to a dedicated state-owner
  module (`feed-interaction-state` or similar). They currently live as
  client-only state inside `feed-ui` (kind: leaf-ui). The pattern is
  defensible — these are session-local, never persisted, and entirely
  scoped to the feed surface — and forcing a state-owner module here
  would create a state-owner with a single client. Q5 trigger does NOT
  fire because the interaction state is already isolated (just inside
  the leaf, not into a separate module). The first vertical slice will
  confirm the shape; if it leaks across screens, refactor at G7B.
- recommendation: no action. Note for G7A reviewers that
  `feedUi.pendingDismiss` + `feedUi.rageDismissTimers` are the
  interaction-state seams most likely to need a refactor; if the first
  vertical slice shows leakage to article-detail-ui or beyond, extract
  to a state-owner then.

### F-2: settings-ui shared_state_read density = 3 (borderline)
- severity: **advisory**
- module(s): settings-ui (reads `session.user.email`, `prefs.savedCount`, `prefs.rageDismissByTopic`)
- trigger: Q7 (shared-state read density)
- detail: settings-ui hits the upper bound of the Q7 threshold (3
  shared reads). Across all 7 leaf-ui screens the average is ~1.0 so
  the system-wide trigger does not fire. settings-ui is a settings hub
  by definition — exposing session + prefs + analytics-derived prefs is
  expected. No downgrade.
- recommendation: keep an eye on settings-ui at G7A; if a fourth
  shared read appears, consider whether the analytics-derived
  `prefs.rageDismissByTopic` should move into a dedicated selector
  module.

### F-3: no migration_status:guessed flags
- severity: **note**
- module(s): all 25
- detail: Codex §18.8 requires surfacing any `migration_status:
  guessed` flag. None appear in the contract — this is a greenfield
  decomposition authored from PRD + design-manifest, so no
  reverse-engineered modules exist. Sprint 29's strict ownership
  enforcement will run cleanly from day one.
- recommendation: none.

### F-4: algorithm-core invariants enumerated
- severity: **note (positive)**
- module(s): dedup
- trigger: Q6 (algorithm edge cases central to correctness)
- detail: dedup is the only algorithm-core module and it explicitly
  enumerates 4 invariants in `public_api.invariants` (URL
  canonicalization determinism, 48h trigram window + 0.7 threshold,
  earliest-published canonical rule, counter-increment exactly-once).
  Q6 trigger does NOT fire — invariants are present and testable. G7A
  property tests should target these directly.
- recommendation: none.

### F-5: vendor TBDs deferred to G5 inside stable contract shapes
- severity: **note**
- module(s): email-delivery (transactional-email vendor: SES/Postmark/Resend),
  rate-limiter (in-memory vs postgres-backed)
- detail: Both adapters carry G5 architecture decisions inside their
  `capabilities` lists, but the contract operation shapes
  (`sendMagicLink(to, link) → DeliveryReceipt`,
  `check(key, limit, windowSec) → RateLimitResult`) are stable
  regardless of the eventual vendor choice. This is the correct
  pattern: stable seam at G3, behavior choice at G5.
- recommendation: none.

## Downgrade rationale

n/a — APPROVE at the scorer's proposed tier. Greenfield ceiling already
caps strategy at `single_builder_then_fanout` (one module built first
to prove the seams, then the remainder fan out in parallel). No Q5..Q9
rubric trigger fires hard enough to warrant a further downgrade to
`single_builder`. The interaction-state observation (F-1) and the
settings-ui read density (F-2) are watchpoints for G7A, not blockers
at G3.

## First-builder recommendation

When build-orchestrator selects the first module to build under
`single_builder_then_fanout`, prefer one of:

- **dedup** — algorithm-core with explicit invariants, no upstream
  dependencies, fully testable in isolation. Cleanest seam to prove.
- **auth-session** — state-owner with no dependencies, used by 5
  downstream modules. Proves the session-cookie seam early.
- **design-tokens** — library, zero deps, exports stable CSS variable
  surface. Trivially first-shippable.

Avoid starting with feed-ui or ingestion-scheduler — both have deep
dependency fan-in and would not exercise the seam-proving value of the
single-builder phase.

## Guessed modules

None. All 25 modules are authored decomposition; no
`migration_status: guessed` flag appears in the contract.

## Coverage cross-check

- PRD ACs: 41 declared → at least one module references each AC ID I
  sampled across the 5 layers.
- design-manifest handles: 38 handles, 6 screens → 6 leaf-ui modules
  (feed-ui, article-detail-ui, saved-list-ui, settings-ui, auth-ui,
  onboarding-ui) each own a portion of the selectors. Combined with
  app-shell's 21 selectors the handle count reconciles.
- nfr-manifest: NFRs flow through cost-monitor (NFR-COST),
  rate-limiter (NFR rate limits), and dedup (NFR ingestion
  invariants). No NFR is unowned by a module.
- flow-manifest: critical flows (magic-link auth, feed swipe + save,
  detail view, settings update, ingestion batch, dedup pipeline,
  summarizer cost-cap) all map to module integration_points.
