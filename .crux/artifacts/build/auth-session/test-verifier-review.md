# Test Verifier — auth-session

## Verdict
REVISE

## Acceptance criteria coverage
2 of 2 criteria covered (AC-4, AC-5)

---

## Acceptance criteria traceability

### AC-4: Session persists 30 days via secure HTTP-only cookie

Tests covering:
- session-lifecycle.integration.test.ts:126 — maxAge equals 2592000 seconds (30 days)
- session-lifecycle.integration.test.ts:136 — HttpOnly flag set to true
- session-lifecycle.integration.test.ts:142 — Secure flag set to true
- session-lifecycle.integration.test.ts:148 — sameSite set to 'lax'
- session-lifecycle.integration.test.ts:154 — stores the session in the database so readSession can retrieve it
- session-lifecycle.integration.test.ts:166 — includes expiresAt approximately 30 days from now
- session-lifecycle.integration.test.ts:183 — allows repeated readSession calls within the 30-day window
- session-lifecycle.integration.test.ts:203 — rejects readSession with SessionExpiredError when TTL has elapsed

Status: COVERED

### AC-5: Logout invalidates the session server-side

Tests covering:
- session-lifecycle.integration.test.ts:219 — invalidateSession causes readSession to return null
- session-lifecycle.integration.test.ts:234 — reusing old cookie does not re-authenticate
- session-lifecycle.integration.test.ts:249 — invalidating one session does not affect a second concurrent session
- session-lifecycle.integration.test.ts:272 — never-created cookie returns null or throws SessionNotFoundError
- session-lifecycle.integration.test.ts:281 — double-invalidation is idempotent (does not throw)

Status: COVERED

---

## Findings (3)

### Finding 1
- Severity: auto-fix-safe
- Type: missing-edge-case
- Test: session-lifecycle.integration.test.ts:203
- Issue: The TTL expiry test creates a fresh session and advances the fake clock past 30 days. This exercises the fake-timer path only. It does not verify that a session row whose expiresAt column in Postgres is already in the past (seeded directly via the DB helper) is rejected by readSession. If the implementation checks expiry against the persisted column rather than a live clock call, the real Postgres-level expiry path is untested. The exact boundary (expiresAt = now()) is also absent.
- Recommended fix: Add two DB-seeded expiry tests that bypass fake timers: (a) seed a session row with expires_at = NOW() - interval '1 second' via db.query and assert that readSession throws SessionExpiredError; (b) seed with expires_at = NOW() + interval '1 second' and assert readSession succeeds. This proves the Postgres column boundary, not just the fake-clock path.

### Finding 2
- Severity: auto-fix-safe
- Type: missing-edge-case
- Test: session-lifecycle.integration.test.ts:272
- Issue: The only non-existent-cookie test uses a UUID-shaped value. There is no test for structurally malformed cookie strings (empty string, plain alphanumeric garbage, JWT-shaped string). If readSession parses the cookie value before querying the DB, malformed input may hit a different code path than a valid-but-missing UUID — potentially raising an unhandled parse exception that becomes a 500 instead of a 401/redirect.
- Recommended fix: Add tests for readSession() and readSession(not-a-valid-cookie-at-all). Both must resolve to null or throw SessionNotFoundError, never an unhandled exception.

### Finding 3
- Severity: human-review
- Type: contract-ambiguity
- Test: session-lifecycle.integration.test.ts:234 and the joint lifecycle test (line 300), both via readSessionOrNull helper at line 74
- Issue: The readSessionOrNull helper normalises null return, SessionNotFoundError, and SessionExpiredError into a single null result. Two AC-5 tests delegate the post-invalidation assertion to this helper, so they accept any of the three outcomes. If the implementation throws SessionExpiredError (incorrect semantics for a freshly-invalidated but non-expired session) instead of SessionNotFoundError, both tests still pass. The contract after invalidation is unspecified at the test level.
- Recommended fix: Before code-builder runs, decide whether readSession on an invalidated-but-not-yet-expired session should (a) return null or (b) throw SessionNotFoundError. Record this decision in the spec slice. Update the two affected tests to assert the specific outcome directly without delegating to readSessionOrNull. The helper may remain for the unknown-cookie test (ac5-unknown-cookie-returns-null) where either error shape is genuinely acceptable per AC-5.

---

## RED phase
verified — suite fails at module-load time:

  Error: Failed to load url pg (resolved id: pg) in tests/helpers/db.ts. Does the file exist?

Failure is a missing harness dependency (node-postgres package not resolved in the test environment), not a syntax error in the test file itself. No test reached execution. Zero tests passed. Once the harness wires the pg package and DATABASE_URL, tests will remain RED for the correct reason (missing module at @server/auth/session/index). RED phase integrity is intact.

---

## Mocking policy audit
- Module under test (@server/auth/session/index): NOT mocked. Correct.
- Database (pg pool): NOT mocked. Tests connect to real Postgres via getTestDb() reading DATABASE_URL from environment. Satisfies the no-mock-DB policy stated in the test file header (architecture.md §4.1 + dispatch mocking guidance).
- Fake timers (vi.useFakeTimers): used only for the TTL expiry test where a 30-day real-time wait is impractical. Usage is scoped and cleaned up in afterEach via vi.useRealTimers(). Acceptable.
- teardownTestDb() called in afterAll. vi.useRealTimers() called in afterEach. Symmetric setup/teardown with no global mutation leaks detected.
- afterEach deletes all sessions WHERE user_id = testUserId, preventing cross-test state leakage. Correct.

## Shared-state mocking blindness check
auth-session is kind: state-owner (server-side, Postgres-backed). It exports no React context, hook, or provider. Section 4a shared-state mocking blindness check does not apply to this module.
