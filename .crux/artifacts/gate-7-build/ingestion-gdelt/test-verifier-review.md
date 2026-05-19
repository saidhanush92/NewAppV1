# Test Verifier — ingestion-gdelt

## Verdict
REVISE

## Acceptance criteria coverage
4 of 4 criteria covered (AC-10, AC-11, AC-12, AC-13)

### AC-10 — Scheduled ingestion / fetchBatch completes and returns articles
- fetch-batch.unit.test.ts: "returns a non-empty array when the GDELT API responds with valid articles"
- fetch-batch.unit.test.ts: "targets the gdeltproject.org API domain for requests"
- fetch-batch.unit.test.ts: "includes the since timestamp in the GDELT API request URL"
- fetch-batch.unit.test.ts: "calls fetch exactly once per fetchBatch call"
- fetch-batch.unit.test.ts: GdeltHttpError on 500/503/network failure
Status: COVERED

### AC-11 — Normalized schema / required fields on every article
- normalize.unit.test.ts: full field-mapping suite
- normalize.unit.test.ts: URL canonicalization suite
- normalize.unit.test.ts: discard null/empty url, title, invalid/null seendate
- fetch-batch.unit.test.ts: per-article validation + SchemaValidationFailed errors
- dedup-boundary.unit.test.ts: dedupByUrl called per normalized article
Status: COVERED

### AC-12 — Staleness filter / articles older than 7 days are dropped
- fetch-batch.unit.test.ts: stale vs. recent, all-stale returns empty
- normalize.unit.test.ts: 8-day drop, 7-day boundary keep, all-stale empty
Status: COVERED

### AC-13 — Per-article failures do not halt the batch
- fetch-batch.unit.test.ts: partial batch (2 of 3 valid), all bad returns []
- normalize.unit.test.ts: partial success (2 of 4 valid), all bad no throw
Status: COVERED

## Findings (4)

### Finding 1
- Severity: auto-fix-safe
- Type: weak-assertion (implementation-coupling risk)
- Test: tests/ingestion-gdelt/fetch-batch.unit.test.ts lines 119-122
- Issue: The since-in-URL test asserts `calledUrl.toContain('2026')`. This passes trivially for any URL containing "2026" anywhere — including a hardcoded path segment — and does not verify the since argument is actually reflected as a query parameter. The manifest entry describes checking startdatetime or equivalent.
- Recommended fix: Assert the specific query parameter key and value, e.g. `expect(calledUrl).toMatch(/[?&]startdatetime=20260517/i)`.

### Finding 2
- Severity: auto-fix-safe
- Type: missing-edge-case (4xx non-rate-limit HTTP error)
- Test: tests/ingestion-gdelt/fetch-batch.unit.test.ts — HTTP error suite
- Issue: Only 429, 500, 503 tested. The spec declares GdeltHttpError for "HTTP 4xx/5xx". HTTP 404 is a structurally different 4xx class and a common GDELT transient error.
- Recommended fix: Add a test verifying fetchBatch throws GdeltHttpError on 404.

### Finding 3
- Severity: auto-fix-safe
- Type: missing-edge-case (boundary clock fudge)
- Test: tests/ingestion-gdelt/normalize.unit.test.ts line 306
- Issue: The 7-day boundary article uses `Date.now() - 7d + 60s` rather than exactly 7 days. The 60-second fudge does not exercise the precise boundary the spec describes ("exactly 7 days ago is valid"). A test without the fudge (using a controlled clock) is needed to pin the strict greater-than boundary.
- Recommended fix: Mock Date.now or inject a clock. Test exactly 7d in the past (kept) and exactly 7d+1s in the past (dropped).

### Finding 4
- Severity: auto-fix-safe
- Type: test-isolation (missing mock call-count reset)
- Test: tests/ingestion-gdelt/dedup-boundary.unit.test.ts lines 83-91
- Issue: beforeEach resets mock implementations but not call history. toHaveBeenCalledTimes(2) assertions can accumulate counts across tests if the framework shares the mock object instance.
- Recommended fix: Add `vi.clearAllMocks()` to beforeEach in dedup-boundary.unit.test.ts.

## RED phase
verified — all 55 tests fail; 53 with "fetchBatch/normalize is not a function", 2 with "instanceof needs a constructor" for missing error classes. No test passes prematurely. Failure reason is uniformly missing implementation, not syntax errors.
