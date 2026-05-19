# Test Verifier — routing (G7A)

## Verdict
APPROVED

## Acceptance criteria coverage
4 of 4 criteria covered (AC-7, AC-26, AC-32, AC-34)

### Traceability map

**AC-26 — Protected routes redirect to /login when unauthenticated**
- `guards.integration.test.ts:59` — `/feed` with null session → redirect `/login`
- `guards.integration.test.ts:72` — `/saved` with null session → redirect `/login`
- `guards.integration.test.ts:81` — `/settings` with null session → redirect `/login`
- `guards.integration.test.ts:90` — `/article/:id` with null session → redirect `/login`
- `guards.integration.test.ts:103` — `/login` itself allowed unauthenticated
- `guards.integration.test.ts:111` — `/auth/verify` allowed unauthenticated
- Fixtures: `unauthenticated-*-redirects-to-login` (4), `public-*-allowed-unauthenticated` (2)
- Status: COVERED

**AC-7 — First-time user is routed to /onboarding**
- `guards.integration.test.ts:129` — auth + `onboardingComplete=false` on `/feed` → `/onboarding`
- `guards.integration.test.ts:142` — auth + `onboardingComplete=false` on `/saved` → `/onboarding`
- `guards.integration.test.ts:155` — auth + `onboardingComplete=false` allowed on `/onboarding` itself
- `guards.integration.test.ts:167` — auth + `onboardingComplete=true` → allow (no spurious redirect)
- `guards.integration.test.ts:180` — unauthenticated → `/login`, not `/onboarding` (precedence guard)
- Fixtures: `authenticated-not-onboarded-*` (3), `authenticated-onboarded-feed-allowed`, `unauthenticated-redirects-to-login-not-onboarding`
- Status: COVERED

**AC-32 — Article detail navigation preserves articleId**
- `guards.integration.test.ts:199` — `buildArticleDetailRoute("art-xyz-789")` returns `/article/art-xyz-789`
- `guards.integration.test.ts:205` — hyphenated slug round-trip without mutation
- `guards.integration.test.ts:213` — guard allows `/article/:id` for auth+onboarded and exposes `params.id`
- `guards.integration.test.ts:228` — guard redirects `/article/:id` to `/login`, not leaking id
- Fixtures: `build-article-route-*` (2), `guard-allows-article-with-id-param`, `guard-redirects-article-to-login-unauthenticated`
- Status: COVERED

**AC-34 — Settings reachable when authenticated + onboarded**
- `guards.integration.test.ts:248` — auth + onboarded → allow `/settings`
- `guards.integration.test.ts:260` — null session → redirect `/login`
- `guards.integration.test.ts:272` — auth + `onboardingComplete=false` → redirect `/onboarding`
- Fixtures: `settings-allowed-authenticated-onboarded`, `settings-redirects-to-login-unauthenticated`, `settings-redirects-to-onboarding-not-onboarded`
- Status: COVERED

---

## Findings (2)

### Finding 1
- Severity: auto-fix-safe
- Type: missing-edge-case
- Test: `tests/routing/guards.integration.test.ts` — `buildArticleDetailRoute` block (lines 199-241)
- Issue: No test for `buildArticleDetailRoute("")` (empty-string id). The function constructs a URL path segment; an empty id would produce `/article/` which is a different route pattern entirely and could silently match or 404. This is a meaningful boundary value for a URL builder.
- Recommended fix: Add `it("buildArticleDetailRoute throws or returns a sentinel for empty id")` asserting the chosen contract (throw, or explicit empty-string guard returning a fallback).

### Finding 2
- Severity: auto-fix-safe
- Type: missing-edge-case
- Test: `tests/routing/guards.integration.test.ts` — AC-26 / AC-34 describe blocks
- Issue: No test for an expired session (a `Session` object where `expiresAt` is in the past). The spec's auth-session module lists `SessionExpiredError`. If the routing guard is expected to treat an expired session as unauthenticated, this case is unverified. If expiry is enforced upstream (middleware), it is still worth a negative assertion.
- Recommended fix: Add one test with `makeSession({ expiresAt: new Date(Date.now() - 1000) })` on a protected route and assert `result.type === "redirect"` with destination `/login`.

---

## RED phase
verified — all 25 tests fail with `TypeError: resolveRouteGuard is not a function` / `buildArticleDetailRoute is not a function`. Failure reason is correct (missing stub exports). No test passes prematurely.

---

## Additional checks (no findings)

**Implementation coupling:** None detected. All assertions target `result.type`, `result.destination`, and `result.params.id` — the declared public contract. No private fields, no internal call counts, no log string assertions.

**Workarounds:** None. No `>=` loosening, no caught-and-swallowed errors, no `setTimeout` patterns. The one loose assertion (`toContain(id)`) on line 209 is paired with a `startsWith` check that together fully constrain the contract — not a workaround.

**UI rendering:** None. No React imports, no `render()` calls. Tests are pure function invocations against `GuardInput` → `GuardResult`.

**Guard precedence:** Explicitly covered at line 180-191. Unauthenticated user with null prefs on `/feed` goes to `/login` (not `/onboarding`). The auth-before-onboarding ordering is verified.

**Shared-state mocking blindness (§4a):** Not applicable. The routing module (`kind: shell`) has `state_owned: []` and uses real-shaped value objects (Session, UserPrefs) constructed inline via factory helpers — no context provider or hook being mocked. The module under test is a pure-function guard, not a React consumer of shared state.

**Test isolation:** Each test constructs its own `GuardInput` via factory helpers with no shared mutable state between tests. `beforeEach` is imported but not used (no setup needed for pure functions — non-issue).

**Fixture coverage:** 18 fixtures in `test-data-manifest.yaml` map 1:1 to the logical cases exercised by the 25 tests (some fixtures correspond to multiple related assertions within a single `it` block). All fixture `ac_id` values align with the four required ACs.

**Public API pins:** Tests import exactly the four locked exports — `resolveRouteGuard`, `isProtectedRoute`, `buildArticleDetailRoute`, `GuardInput`, `GuardResult` — from `@/lib/routing/guards`. No additional private imports observed.
