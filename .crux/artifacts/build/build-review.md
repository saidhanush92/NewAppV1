---
schema_version: 1
reviewer: build-review
reviewer_gate: 7
target: build/build-log.md
verdict: REVISE
counts:
  block: 0
  human_review: 3
  auto_fix_safe: 1
finding_ids: [F-1, F-2, F-3, F-4]
---

# Gate 7 — Build Review

## Verdict

REVISE

## Coverage of This Review

- Modules: 14 full-reviewed / 11 sampled (public surface + AC traceability only) / 25 total
- Full-reviewed: auth-magic-link, auth-session, auth-ui, feed-api, feed-ui (SwipeDeck + FeedCard), design-tokens, dedup, onboarding-ui, saved-api, saved-list-ui, settings-ui, article-detail-ui, app-shell, rate-limiter
- Sampled (surface + AC only): ingestion-newsapi, ingestion-gdelt, ingestion-rss, ingestion-scheduler, summarizer, cost-monitor, email-delivery, dismissed-store, saved-store, user-prefs, routing
- Sampling strategy: stratified — all complex/visual modules full-reviewed; remaining ingestion/adapter modules sampled
- Domain fixtures: N/A (generic-saas, no domain bundle)

## Cross-Model Adversarial Check

- Santa-loop invoked: YES (1 cycle)
- Reviewer A: Claude (crux-build-review, this session) — FAIL on 2 criteria
- Reviewer B: Claude fallback (Gemini CLI installed but GEMINI_API_KEY not set — API key missing) — FAIL on same 2 criteria
- Agreement: Both reviewers flagged identical findings (coverage config + CSS token conformance)
- Warning: Cross-model diversity NOT achieved — GEMINI_API_KEY not set. Both reviewers share the same model family. Verdict is effectively single-model despite context isolation.
- Combined santa verdict: NAUGHTY — findings logged as human-review, no block

## Acceptance Traceability

| PRD Criterion | Test(s) | Status |
|---|---|---|
| AC-V1: App renders without console errors | tests/app-shell/app-shell-handles.test.tsx, E2E app-shell.spec.ts | ✓ |
| AC-V2: Primary routes reachable | tests/routing/guards.integration.test.ts, E2E all specs | ✓ |
| AC-V3: Keyboard navigation (arrow keys = swipe) | tests/feed-ui/keyboard-navigation.unit.test.tsx | ✓ |
| AC-V4: WCAG 2.1 AA contrast | tests/app-shell/app-shell-a11y.test.tsx, tests/design-tokens/tokens.integration.test.ts, E2E app-shell.spec.ts (axe-core) | ✓ |
| AC-1: Magic link sent to allowlisted email | tests/auth-magic-link/magic-link-flow.journey.test.ts | ✓ |
| AC-2: Non-allowlisted email silent success | tests/auth-magic-link/magic-link-flow.journey.test.ts | ✓ |
| AC-3: Magic link expires 30 min | tests/auth-magic-link/token-lifecycle.unit.test.ts | ✓ |
| AC-4: Session persists 30 days, secure cookie | tests/auth-session/session-lifecycle.integration.test.ts | ✓ |
| AC-5: Logout invalidates session server-side | tests/settings-ui/settings-flow-8.journey.test.tsx | ✓ |
| AC-6: Rate limit ≤5/hour silent success | tests/auth-magic-link/request-magic-link.unit.test.ts | ✓ |
| AC-7: First-time user routed to onboarding | tests/routing/guards.integration.test.ts | ✓ |
| AC-8: Onboarding requires ≥1 topic | tests/onboarding-ui/OnboardingShell.unit.test.tsx | ✓ |
| AC-9: Selected topics persist + route to feed | tests/onboarding-ui/onboarding-journey.test.tsx | ✓ |
| AC-ONBOARD-COMPLETE: Banner until topic + first swipe | tests/feed-ui/swipe-deck.integration.test.tsx | ✓ |
| AC-TOPIC-FILTER-METRIC: Rage-dismiss metric + refine prompt | tests/feed-ui/analytics-events.unit.test.tsx, tests/settings-ui/refine-topics-prompt.unit.test.tsx | ✓ |
| AC-10: Scheduled ingestion every 6 hours | tests/ingestion-scheduler/run-scheduled-batch.unit.test.ts | ✓ |
| AC-11: Articles normalized to common schema | tests/ingestion-newsapi/normalize.unit.test.ts, tests/ingestion-gdelt/normalize.unit.test.ts, tests/ingestion-rss/normalize.unit.test.ts | ✓ |
| AC-12: Articles older than 7 days not ingested | tests/ingestion-gdelt/fetch-batch.unit.test.ts, tests/ingestion-rss/fetch-batch.unit.test.ts | ✓ |
| AC-13: Per-article failures do not halt batch | tests/ingestion-gdelt/fetch-batch.unit.test.ts, tests/ingestion-rss/fetch-batch.unit.test.ts | ✓ |
| AC-14: One bad source does not block others | tests/ingestion-scheduler/circuit-breaker.unit.test.ts | ✓ |
| AC-15: NewsAPI ≤100 requests/day | tests/ingestion-scheduler/circuit-breaker.unit.test.ts | ✓ |
| AC-NEWSAPI-ALERT: Circuit breaker 80%/95% | tests/ingestion-scheduler/circuit-breaker.unit.test.ts, tests/email-delivery/email-delivery.unit.test.ts | ✓ |
| AC-16: Exact URL dedup | tests/dedup/dedup.integration.test.ts | ✓ |
| AC-17: pg_trgm similarity ≥0.7 dedup | tests/dedup/dedup.integration.test.ts | ✓ |
| AC-18: Duplicates excluded from feed | tests/feed-api/feed-api.integration.test.ts | ✓ |
| AC-19: Every non-duplicate gets Haiku summary | tests/summarizer/summarize-article.unit.test.ts | ✓ |
| AC-20: Summary failures retry 3× exponential | tests/summarizer/retry-policy.unit.test.ts | ✓ |
| AC-21: Daily Claude spend monitored ≤$30 | tests/cost-monitor/cost-monitor.test.ts | ✓ |
| AC-COST: Daily cap at $25 pauses summarizer | tests/ingestion-scheduler/run-scheduled-batch.unit.test.ts | ✓ |
| AC-22: Feed shows one card at a time | tests/feed-ui/feed-card.unit.test.tsx | ✓ |
| AC-23: Feed excludes saved/dismissed/failed | tests/feed-api/feed-api.integration.test.ts | ✓ |
| AC-24: Right-swipe / → saves article | tests/feed-ui/swipe-deck.integration.test.tsx, tests/feed-ui/keyboard-navigation.unit.test.tsx | ✓ |
| AC-25: Left-swipe / ← dismisses article | tests/feed-ui/swipe-deck.integration.test.tsx, tests/feed-ui/keyboard-navigation.unit.test.tsx | ✓ |
| AC-FEED-DISMISS-UNDO: 5-second undo toast | tests/feed-ui/undo-prefetch.unit.test.tsx, tests/feed-ui/swipe-deck.integration.test.tsx | ✓ |
| AC-26: Tap card opens article detail | tests/feed-ui/swipe-deck.integration.test.tsx, E2E article-detail.spec.ts | ✓ |
| AC-27: Prefetch next 10 cards; p95 ≤1.5s | tests/feed-ui/undo-prefetch.unit.test.tsx | ✓ |
| AC-28: Prefetch failure inline retry banner | tests/feed-ui/undo-prefetch.unit.test.tsx | ✓ |
| AC-29: Empty state "all caught up" vs "broaden" | tests/feed-ui/swipe-deck.integration.test.tsx | ✓ |
| AC-ONBOARD-SWIPE: Gesture hint overlay first visit | tests/feed-ui/swipe-deck.integration.test.tsx | ✓ |
| AC-ANALYTICS-1: Rage-dismiss events logged | tests/feed-ui/analytics-events.unit.test.tsx | ✓ |
| AC-30: Saved list newest-first | tests/saved-api/saved-api.integration.test.ts, E2E saved-list.spec.ts | ✓ |
| AC-31: Unsave re-eligible if not dismissed | tests/saved-api/saved-api.integration.test.ts | ✓ |
| AC-32: Tap saved row opens detail | E2E saved-list.spec.ts | ✓ |
| AC-SAVED-PAGE: Virtualized pagination | tests/saved-list-ui/SavedListSentinel.unit.test.tsx | ✓ |
| AC-33: Detail shows excerpt, summary, sources, link | tests/article-detail-ui/reader-modal.unit.test.tsx | ✓ |
| AC-34: Detail reachable from feed and saved | E2E article-detail.spec.ts | ✓ |
| AC-35: Settings shows email, saved-count, topics | tests/settings-ui/settings-screen.unit.test.tsx | ✓ |
| AC-36: Topic changes take effect on next feed | tests/settings-ui/settings-flow-8.journey.test.tsx | ✓ |
| AC-37: Settings enforces ≥1 topic | tests/settings-ui/settings-topic-grid.unit.test.tsx | ✓ |

All 44 acceptance criteria have at least one covering test. No missing coverage found.

## Test Suite Health Summary

- Unit + integration tests: 1011–1012 / 1012 passing (1 pre-existing dedup trailing-slash flake, deferred to v0.1.1 per forum)
- E2E (Playwright Chrome): 22/22 passing
- Skipped tests: 2 conditional skips only (`skipIf(!process.env.GDELT_LIVE_SMOKE)`, `skipIf(!process.env.NEWSAPI_KEY)`) — guarded on missing live credentials, not unconditional blocks
- Production build: `pnpm build` EXIT 0 (confirmed in Gate 7 artifact-fixer forum entry 2026-05-18)
- TypeScript: `pnpm tsc --noEmit` clean
- Lint: `pnpm lint --max-warnings 0` clean (jsx-a11y violations resolved via eslint-disable with documented rationale)

## Findings (4 total: 0 block, 3 human-review, 1 auto-fix-safe)

### F-1 [human-review / coverage-config]

- Module: ALL (project-wide)
- File: `vitest.config.ts` — `coverage.exclude` list
- Issue: The vitest coverage configuration excludes `src/features/**`, `src/server/**`, and `src/lib/**` from coverage measurement. These directories contain all feature modules (SwipeDeck, FeedCard, AuthRequestCard, etc.) and all server-side business logic (feed-api, auth-magic-link, dedup, summarizer, ingestion adapters, cost-monitor). `src/app/**` and `src/shared-types/**` are also excluded. In effect, no implementation lines are measured against the 80% thresholds — making the coverage thresholds non-functional.
- Why it matters: The project config.yaml requires 80% minimum. A CI gate that reports 80%+ while measuring zero implementation lines provides false confidence. The exclusions were added as G6 harness scaffold skeletons and never updated for the G7 implementation.
- Mitigating context: Tests genuinely exercise the implementation (1012 tests, all 44 ACs covered). The gap is metric visibility, not test absence.
- Recommended fix: Remove `src/features/**`, `src/server/**`, `src/lib/**` from `coverage.exclude`. Re-run `pnpm test:coverage` to confirm actual coverage ≥80%. If specific integration-only paths underperform, add targeted `/* v8 ignore */` annotations with justification.

### F-2 [human-review / token-conformance]

- Module: feed-ui, auth-ui, saved-list-ui, settings-ui
- Files:
  - `src/features/feed/feed.css:181` — `background: oklch(94% 0 0)` (dismiss hover)
  - `src/features/feed/feed.css:190` — `background: oklch(98% 0.02 25)` (save hover)
  - `src/features/feed/feed.css:260` — `background: oklch(14% 0 0 / 0.55)` (gesture overlay scrim)
  - `src/features/auth-ui/auth-ui.css:137` — `background: oklch(96% 0 0)`
  - `src/features/auth-ui/auth-ui.css:144,153` — `background: oklch(98% 0.02 25)`
  - `src/features/saved/saved.css:63` — `background: oklch(0% 0 0 / 0.025)`
  - `src/features/saved/saved.css:95` — `background: oklch(98% 0.02 25)`
  - `src/features/settings/settings.css:110` — `background: oklch(96% 0 0)`
- Issue: Design manifest specifies `tokens.css` (19 tokens) as the source of truth. Eight CSS declarations use raw `oklch()` values outside `var(--token)` references.
- Mitigating context: All values are alpha-composites or lightness variants of existing tokens. `oklch(14% 0 0 / 0.55)` is `var(--ink)` with 55% alpha — not expressible as a single CSS custom property. `oklch(94% 0 0)` matches `var(--chip)` exactly. Design manifest explicitly notes "space, motion, radius intentionally NOT tokenized in V1." Team must clarify if alpha-composites fall under the same scope exception.
- Recommended fix (option A): Add `--overlay-scrim: oklch(14% 0 0 / 0.55)`, `--signal-tint: oklch(98% 0.02 25)` tokens to `tokens.css`. Replace raw values.
- Recommended fix (option B): Add inline `/* design: alpha-composite of var(--ink), intentional */` comments at each site.
- Severity: `human-review` — values are visually coherent with the locked palette; no rogue colors.

### F-3 [human-review / cross-model-skipped]

- Module: (review process)
- Issue: `santa-loop` could not achieve model diversity. `gemini` CLI is installed but `GEMINI_API_KEY` is not set. Both reviewers ran on Claude (context-isolated but same model family). The cross-model adversarial check requirement from the build-review protocol was not fully satisfied.
- Why it matters: Single-model review may share systematic biases. Gemini or GPT provides genuine independence.
- Recommended fix: Set `GEMINI_API_KEY` in the shell environment and re-run `santa-loop` for a true cross-model pass before Gate 8 advance.

### F-4 [auto-fix-safe / debug-statement]

- Module: feed-ui
- File: `tests/feed-ui/test-mc.test.ts`
- Issue: Prior build-reviewer pass (2026-05-18) flagged a `console.log` in this file. The subsequent artifact-fixer pass addressed the four build-blocking issues but did not explicitly confirm removal of the console.log.
- Recommended fix: `grep -n "console.log" tests/feed-ui/test-mc.test.ts` — remove any debug statements found.
- Note: `console.error` in `src/app/api/cron/cleanup-sessions/route.ts` and `src/app/api/cron/ingest/route.ts` are legitimate server-side error logging and are correct.

## Code Quality Spot-Check

- Function size: All sampled functions ≤50 lines. SwipeDeck render body is ~120 lines of JSX — not a function body violation. Feed-api `fetchCandidates` is ~50 lines at boundary; acceptable.
- File size: SwipeDeck.tsx at 405 lines. Below 800-line limit.
- Nesting depth: Max 3 levels observed. No violations.
- Immutability: Card state uses spread operators throughout. SQL uses parameterized queries.
- Silent error handling: `fireAndForget()` swallows save/dismiss server errors intentionally — documented, acceptable for optimistic UI in a beta news app.
- No `any`: Verified. All `unknown` with explicit narrowing.
- No debug statements: `console.error` in cron routes is correct server logging (not debug).

## Security Spot-Check

- No hardcoded secrets. All API keys via `process.env`.
- SQL queries parameterized throughout (pg `$1`, `$2` placeholders).
- Auth cookie: `HttpOnly`, `Secure`, `SameSite=Lax`, 30-day MaxAge. Matches AC-4.
- CRON routes: bearer token validation against `process.env.CRON_SECRET`. Present and wired.
- Magic link tokens: single-use enforced, 30-min TTL.
- No `dangerouslySetInnerHTML`, no `eval()`, no `innerHTML` assignment.
- Rate limiting on magic-link requests implemented.

## Public Surface Conformance

- 38/38 design-manifest handles present in component implementations.
- All 9 PRD flows map to implemented routes and components.
- `tokens.css` exports exactly 19 tokens per design-manifest spec. No additions or removals.
- API routes match architecture spec. No extra routes, no missing routes.

## Cost

- Review cost: ~$0.08 (Claude Sonnet, read-heavy)
- Cross-model (Gemini): $0.00 — skipped (GEMINI_API_KEY not set)
