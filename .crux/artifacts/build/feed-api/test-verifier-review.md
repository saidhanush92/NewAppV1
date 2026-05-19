# Test Verifier — feed-api

## Verdict
APPROVED

---

## Acceptance criteria coverage
11 of 11 required AC IDs covered.

AC-TOPIC-FILTER-METRIC and AC-FEED-DISMISS-UNDO appear in modules.contract.yaml but were not in the required audit list; out of scope for this slice.

### Traceability map

| Criterion | Covering tests (feed-api.integration.test.ts) | Fixture IDs | Status |
|-----------|-----------------------------------------------|-------------|--------|
| FR-FEED-1 | L214-244: 7 export/type tests | fr-feed-1-exports-present, fr-feed-1-unauthorized-feed-access-shape | COVERED |
| AC-9 | L527 topic filter; L574 non-topic excluded | ac9-feed-filters-by-user-topics, ac9-non-topic-article-excluded | COVERED |
| AC-18 | L436 duplicate excluded; L450 canonical+dup pair | ac18-duplicate-article-excluded, ac18-canonical-article-present | COVERED |
| AC-23 | L371 saved; L386 LEFT JOIN dismissed; L407 user-scoped; L422 summary_failed; L467 combined | ac23-* x5 | COVERED |
| AC-25 | L594 dismissed excludes; L612 persists x3; L1000 rate-limit allowed; L1025 rate-limit blocked | ac25-* x4 | COVERED |
| AC-27 | L252 at-most-10; L269 FeedPage shape; L287 item fields | ac27-returns-at-most-10-items, ac27-feedpage-shape | COVERED |
| AC-28 | L313 nextCursor=null; L340 cursor no-overlap (implicit non-null at L349) | ac28-cursor-null-on-last-page, ac28-cursor-non-null-when-more-exist, ac28-cursor-no-overlap | COVERED |
| AC-29 | L681 no-articles-for-topics; L698 all-swiped | ac29-empty-no-articles-for-topics, ac29-empty-all-swiped | COVERED |
| AC-31 | L639 unsave re-eligible; L658 unsave+dismiss still excluded | ac31-unsave-re-eligibility, ac31-unsave-then-dismiss-still-excluded | COVERED |
| AC-36 | L539 add topic; L560 remove topic | ac36-add-topic-articles-appear, ac36-remove-topic-articles-absent | COVERED |
| AC-ANALYTICS-1 | L732 rage=true; L753 rage=false; L774 delta_ms; L794 aggregate+rate; L835 empty; L848 user-scoped | ac-analytics-1-* x6 | COVERED |

---

## Architecture rule enforcement

### LEFT JOIN exclusion (not post-fetch filter)

Two tests enforce this rule:

1. Integration level (L386): seeds canonical article, dismisses it, calls fetchCandidates(), asserts absent.
   Comment at L388-393 documents the LEFT JOIN intent. A post-fetch filter implementation would produce
   identical test output — this test alone is not sufficient to block a regression to post-filtering.

2. Pure-function level (L930): calls buildFeedQuery() and asserts sql.text.toUpperCase() contains LEFT JOIN.
   This is the load-bearing architecture gate. Any implementation omitting the JOIN from the SQL string fails
   this test regardless of end-to-end behavior.

Together the two layers are adequate.

### read_path_isolation

Test file imports: vitest, node:crypto, @server/api/feed/index, @server/prefs/index,
@server/api/saved/index, @server/stores/dismissed/index, ../helpers/db.
No Anthropic, Claude SDK, or LLM packages present. CLEAN.

L941 additionally asserts generated SQL text contains no anthropic/claude/llm strings.

### Rate-limiter boundary

Stub is a plain object with vi.fn() at file scope (L79-81), injected as fourth argument
to fetchCandidates — not a vi.mock() module replacement. vi.clearAllMocks() in afterEach
resets state between tests. Satisfies injectable requirement.

---

## RED phase

VERIFIED. All 47 tests FAIL. Failure reasons are correct:
- export tests: expected undefined to be function — module exports empty object.
- integration tests: fetchCandidates is not a function.
- analytics tests: logRageDismissEvent is not a function.
- error class tests: FeedQueryError is not a constructor.
Zero tests pass prematurely.

---

## Findings (2 — both auto-fix-safe, no blocks)

### Finding 1
- Severity: auto-fix-safe
- Type: fixture-alignment gap
- Criterion: AC-28
- Issue: Fixture ac28-cursor-non-null-when-more-exist has no standalone test.
  The non-null assertion exists only inline at L349 inside the overlap test.
  The fixture is not traceable to a discrete test case.
- Recommended fix: Add a standalone test — seed 12 articles, call fetchCandidates(userId, undefined, 10),
  assert page.nextCursor is not null.

### Finding 2
- Severity: auto-fix-safe
- Type: assertion-strength
- Criterion: AC-25 rate-limiter boundary
- Test: L1017 — toHaveBeenCalledWith(testUserId, feed:candidates)
- Issue: toHaveBeenCalledWith passes even if the stub is called multiple times.
  A double-call regression is invisible.
- Recommended fix: Add toHaveBeenCalledOnce() alongside the existing toHaveBeenCalledWith,
  or use toHaveBeenCalledExactlyOnceWith if the vitest version supports it.

---

## Implementation coupling check

No private internal imports. No assertions on _state or _cache. Error type assertions use
imported class constructors (rejects.toThrow(UnauthorizedFeedAccess), rejects.toThrow(FeedQueryError)),
not message strings. The FeedQueryError.message check at L234 tests the standard Error
constructor contract. CLEAN.

## Workaround detection

None. No setTimeout/sleep. No loosened >= assertions. No swallowed errors.
No mock of the module under test. CLEAN.

## Test isolation

beforeAll seeds two shared users; afterAll symmetrically deletes all rows.
Individual tests use randomUUID() per article and clean up with cleanArticles().
Tests needing a fresh baseline use seedUser() for isolated users.
afterEach calls vi.clearAllMocks(). CLEAN.

## Shared-state mocking (Section 4a)

feed-api is a server-side service module with no shared React context or hook.
Section 4a does not apply.