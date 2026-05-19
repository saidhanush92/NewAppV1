# Test Verifier — user-prefs

## Verdict
APPROVED

## Acceptance criteria coverage
5 of 5 criteria covered (AC-7, AC-9, AC-36, AC-37, FR-ONB-1)

### Criterion traceability

**AC-7** — First-time user is routed to /onboarding (null topics, null last_login_at)
  - "a newly seeded user has null topics in the database" ✓
  - "a newly seeded user has null last_login_at" ✓
  - "touchLastLogin sets last_login_at to approximately now on first call" ✓
  - "user with null topics and null last_login_at has onboardingComplete = false via the selector" ✓
  Status: COVERED

**AC-9** — Selected topics persist and route to feed
  - "setTopics writes the provided topics array to users.topics in Postgres" ✓
  - "setTopics replaces an existing topics array when called with a new selection" ✓
  - "prefs.topics selector returns the persisted array immediately after setTopics" ✓
  - "setTopics with a single valid topic persists correctly (minimum valid selection)" ✓ [edge]
  - "setTopics with all five valid topics persists all of them (maximum selection)" ✓ [edge]
  Status: COVERED

**AC-36** — Topic changes take effect on next feed query
  - "updating topics from ['tech'] to ['tech','science'] persists the full new array" ✓
  - "prefs.topics selector reflects updated value immediately (no stale cache)" ✓
  - "topics-updated event is emitted with the correct userId and topics payload" ✓
  Status: COVERED

**AC-37** — Settings enforces ≥1 topic invariant (ZeroTopicsError)
  - "setTopics([]) throws ZeroTopicsError" ✓ [negative]
  - "the topics array in Postgres is unchanged after a ZeroTopicsError" ✓ [negative]
  - "ZeroTopicsError has error code ZERO_TOPICS" ✓ [negative]
  Status: COVERED

**FR-ONB-1** — Onboarding marks onboarded_at and fires onboarding-completed event
  - "markOnboardingComplete sets users.onboarded_at to approximately now" ✓
  - "prefs.onboardingComplete selector returns true after markOnboardingComplete" ✓
  - "onboarding-completed event is emitted with the correct userId" ✓
  - "markOnboardingComplete is idempotent — calling it twice does not reset onboarded_at" ✓ [edge]
  - "user with non-null onboarded_at reports onboardingComplete = true via selector" ✓
  Status: COVERED

## Findings (0)

No findings.

## RED phase
verified — all 22 tests fail for the correct reasons:
  - 20 tests fail with `column "topics" of relation "users" does not exist` — the DB schema
    migration has not been applied, which is expected in the pre-implementation state. This
    is a schema/harness absence, not a test defect. The seed helper correctly attempts to
    insert into the correct schema; the error proves the test reaches real Postgres.
  - 2 tests fail with `subscribeToEvents is not a function` — the event subscription API
    has not been implemented yet. The import resolves (module stub exists) but the export
    is missing, which is the correct RED state for unimplemented functionality.
  - No test passes prematurely.

## Notes

**Test isolation**: cleanup uses afterEach with array drain and DELETE...WHERE id = ANY(...)
parameterized — correct, no shared mutable state leaks between tests.

**Implementation coupling**: no private symbol imports, no internal state assertions, no
exact log-string assertions. Error type is asserted by class (`toBeInstanceOf(ZeroTopicsError)`)
and by `.code` property — the `.code` check is contractual (the spec lists `ZeroTopicsError`
in `public_api.errors` and AC-37 names the ZERO_TOPICS code explicitly), not an
implementation detail.

**Event subscription pattern**: `subscribeToEvents` is imported dynamically inside tests
that need it and the unsubscribe handle is called before assertions — correct ordering,
no listener leak.

**Bounded-window time assertion**: uses `before`/`after` timestamps bracketing the call
with a ±5 s tolerance — appropriate for integration tests against a real DB, not a
workaround.

**Missing edge case (nit)**: no test covers `setTopics` with an unknown/invalid topic
string (e.g., `["invalid-topic"]`). The spec does not define a validation error for
unrecognised topic values, so this is not required for AC coverage, but worth noting if
the spec evolves. Severity: nit — no action needed at this gate.

**Schema readiness**: the failing tests expose that the DB migration for
`users.topics`, `users.last_login_at`, and `users.onboarded_at` columns must land before
the test-runner can progress to GREEN. This is expected and correct; code-builder must
apply the migration as the first build step.
