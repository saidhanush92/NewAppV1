# Test Verifier - ingestion-newsapi

## Verdict
REVISE

## Acceptance criteria coverage
6 of 6 criteria covered, but 2 criteria have partial gaps (Findings 1 and 2)

---

## Acceptance Criteria Traceability

AC-10: COVERED
  Tests: happy path, since-timestamp encoding, 500/503 handling

AC-11: COVERED (with caveats - Findings 5 and 6)
  Tests: full field-mapping suite, URL canonicalization suite, integration field-check, schema-mismatch tests

AC-12: PARTIAL - array filtering tested, articles_dropped_stale counter not asserted (Finding 2)
  Tests: stale-article drop test

AC-13: COVERED
  Tests: integration batch partial-success, normalize null/empty discard suite

AC-15: COVERED
  Tests: single-request-per-call test, newsapi.org domain test

AC-NEWSAPI-ALERT: PARTIAL - 80% soft-alert path tested, 95% hard-stop not tested (Findings 1 and 3)
  Tests: shouldAlert=true on 429, dailyLimit from header

---

## Findings (8)

### Finding 1
- Severity: block
- Type: missing-acceptance-coverage
- Spec: AC-NEWSAPI-ALERT hard stop at 95 requests/day
- Issue: No test exercises the 95-request hard-stop behavior. Only the 80-threshold shouldAlert=true path is covered. The two thresholds have distinct observable behaviors: WARN log plus continue vs CRITICAL log plus ingestion suppressed for the day.
- Recommended fix: Add a test simulating request counter at 95. Assert fetchBatch throws a typed hard-stop error distinct from NewsApiQuotaExceeded, or the scheduler receives a suppression signal. If hard-stop ownership belongs to ingestion-scheduler, confirm coverage exists there.

### Finding 2
- Severity: block
- Type: missing-acceptance-coverage
- Spec: AC-12 counter articles_dropped_stale must be incremented per run
- Issue: AC-12 test only asserts stale articles are absent from the returned array. The observability counter articles_dropped_stale is untested entirely.
- Recommended fix: Extend the AC-12 test to assert return value or batch metadata includes a droppedStale count. If emitted as a structured log entry, pass a mock logger and assert the expected log call.

### Finding 3
- Severity: block
- Type: workaround
- Test: fetch-batch.integration.test.ts lines 358-404 (AC-NEWSAPI-ALERT describe block)
- Issue: The alert is asserted via shouldAlert: true on the thrown error. The PRD specifies the observable as a WARN-level server log entry. Asserting a private flag on an exception does not verify the log is emitted. If the implementation logs in the scheduler layer rather than setting this flag, the test passes while no log fires.
- Recommended fix: Pass a mock structured logger into fetchBatch or the scheduler layer and assert logger.warn() was called with a message describing the threshold. Keep shouldAlert only if it is explicitly a public contract field.

### Finding 4
- Severity: auto-fix-safe
- Type: missing-edge-case - network timeout and abort
- Test: fetch-batch.integration.test.ts
- Issue: No test covers fetch Promise rejection (network error, DNS failure, AbortError). All mocks use mockResolvedValue. A Promise rejection is a different code path from a non-2xx status response.
- Recommended fix: Add test with mockRejectedValue(new TypeError("Failed to fetch")) and assert fetchBatch propagates a typed error.

### Finding 5
- Severity: auto-fix-safe
- Type: missing-edge-case - response.json() parse failure inaccurately simulated
- Test: fetch-batch.integration.test.ts lines 343-353
- Issue: The malformed-body test passes a plain string to makeFetchResponse which resolves json() with the string rather than rejecting. Real fetch rejects json() with SyntaxError on non-JSON text. The test exercises schema-validation-on-string, not real JSON parse rejection.
- Recommended fix: Change the mock to json: () => Promise.reject(new SyntaxError("Unexpected token")) for the malformed-JSON test case.

### Finding 6
- Severity: auto-fix-safe
- Type: missing-edge-case - invalid publishedAt values
- Test: normalize.unit.test.ts
- Issue: No test covers publishedAt = "not-a-date", empty string, or null. new Date("not-a-date") returns Invalid Date without throwing, which passes toBeInstanceOf(Date) while carrying a corrupt timestamp. AC-11 requires articles missing required fields to be rejected.
- Recommended fix: Add three tests for publishedAt = "not-a-date", publishedAt = "", and publishedAt = null. Each should result in article discard without throwing.

### Finding 7
- Severity: auto-fix-safe
- Type: missing-edge-case - Retry-After header on 429
- Test: fetch-batch.integration.test.ts quota handling block
- Issue: 429 tests verify X-Api-Key-Limit header but not Retry-After. RFC 6585 specifies Retry-After for 429. The PRD requires resumption at midnight UTC. No test forces a decision on whether the header is exposed to the scheduler or ignored.
- Recommended fix: Add a test with 429 and Retry-After: 3600 header. Assert either NewsApiQuotaExceeded carries retryAfterSeconds: 3600 or the header is safely ignored without crash.

### Finding 8
- Severity: auto-fix-safe
- Type: missing-edge-case - empty articles array at fetchBatch integration level
- Test: fetch-batch.integration.test.ts
- Issue: normalize.unit.test.ts covers empty articles at the pure-function level. fetch-batch.integration.test.ts has no test for fetchBatch receiving 200 with totalResults: 0 and articles: []. The integration layer may have its own guard or log path for this condition.
- Recommended fix: Add test with mocked 200 returning totalResults: 0 and articles: [] and assert return value is empty array without throwing.

---

## RED phase
verified - all 39 tests fail for the correct reason (missing module exports: fetchBatch is not a function, normalize is not a function). 1 test correctly skipped (live smoke test gated on NEWSAPI_KEY). Zero tests pass prematurely.

Structural note: three tests using try/catch followed by expect(caughtError).toBeInstanceOf(NewsApiHttpError) fail with "The instanceof assertion needs a constructor but undefined was given" rather than "fetchBatch is not a function". This occurs because the TypeError from calling undefined() is caught by the try block, then toBeInstanceOf(undefined) fails. Tests are still RED for the correct underlying reason. This is a structural fragility to be aware of: once the module exists but an error class is exported under a different name, the failure mode is the same misleading message rather than a clear contract violation.
