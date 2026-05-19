# Test Verifier — saved-api

## Verdict
REVISE

## Acceptance criteria coverage
7 of 7 criteria covered

### Traceability map

Criterion: AC-24 — Right-swipe saves the article
  Tests: save() first-time, save() visible in list, save() duplicate throws AlreadySavedError, save() user-scoped, save() timestamp within window
  Fixtures: ac24-save-first-time, ac24-save-visible-in-list, ac24-save-duplicate-rejects, ac24-save-user-scoped, ac24-save-timestamp-within-window
  Status: COVERED

Criterion: AC-30 — Saved list shows all right-swiped articles newest-first
  Tests: list() all articles, list() newest-first order, list() empty user, list() item shape
  Fixtures: ac30-list-all-articles, ac30-list-newest-first-order, ac30-list-empty-user, ac30-list-item-shape
  Status: COVERED

Criterion: AC-31 — Removing from Saved is un-save
  Tests: unsave() removes from list, unsave() idempotent, unsave() user isolation, unsave() decrements count
  Fixtures: ac31-unsave-removes-from-list, ac31-unsave-idempotent, ac31-unsave-user-isolation, ac31-unsave-decrements-count
  Status: COVERED

Criterion: AC-32 — Tapping a Saved row opens article detail (list returns articleId)
  Tests: list() articleId fidelity single, list() articleId fidelity multiple
  Fixtures: ac32-list-articleid-fidelity-single, ac32-list-articleid-fidelity-multiple
  Status: COVERED

Criterion: AC-35 — Settings shows saved-count (count() command)
  Tests: count() zero, count() exact value, count() increments on save, count() decrements on unsave
  Fixtures: ac35-count-zero-articles, ac35-count-exact-value, ac35-count-increments-on-save, ac35-count-decrements-on-unsave
  Status: COVERED

Criterion: AC-SAVED-PAGE — Saved list is paginated with cursor
  Tests: first page capped at 20, non-null nextCursor when more exist, last page null cursor, full pagination no duplicates
  Fixtures: ac-saved-page-first-page-capped, ac-saved-page-cursor-non-null, ac-saved-page-last-page-null-cursor, ac-saved-page-full-pagination-no-duplicates
  Status: COVERED

Criterion: FR-SAVED-1 — Public API completeness + auth guard
  Tests: requireSessionUserId valid session, empty cookie, unknown token, garbage token, UnauthorizedSavedAccess shape, toSavedPage (4 pure-function tests)
  Fixtures: fr-saved-1-require-session-valid, fr-saved-1-require-session-empty-cookie, fr-saved-1-require-session-unknown-token, fr-saved-1-require-session-garbage-token, fr-saved-1-unauthorized-error-shape, fr-saved-1-to-saved-page-no-cursor, fr-saved-1-to-saved-page-with-cursor, fr-saved-1-to-saved-page-empty-rows, fr-saved-1-to-saved-page-preserves-saved-at
  Status: COVERED

---

## Findings (1)

### Finding 1
- Severity: human-review
- Type: spec-to-test signature mismatch
- Location: tests/saved-api/saved-api.integration.test.ts — every call to save() and unsave(), and also list() and count()
- Issue: The modules.contract.yaml public_api for saved-api declares:
    save(articleId: string): Promise<void>
    unsave(articleId: string): Promise<void>
    list(page: { cursor?: string, limit: number }): Promise<SavedPage>
    count(): Promise<number>
  None of these signatures include a userId parameter. This implies the implementation
  should resolve the caller identity from the session context internally.
  The tests call save(testUserId, articleId), unsave(testUserId, articleId),
  list(userId, { limit: 20 }), and count(userId) — passing userId as the first argument.
  This is a contract mismatch. The spec and the tests cannot both be correct.
  Code-builder cannot implement the correct signature without a human decision.
  Implementing the wrong shape will cause either the tests or the API integration layer to fail.
- Recommended fix: Confirm with the module owner which is authoritative:
  Option A (userId explicit — tests are correct): Update public_api in modules.contract.yaml to
  save(userId: string, articleId: string), unsave(userId: string, articleId: string),
  list(userId: string, page: PaginationInput): Promise<SavedPage>, count(userId: string): Promise<number>.
  Option B (session-resolved — spec is correct): Rewrite the tests so save/unsave/list/count
  each accept a session cookie value (not a raw userId) and resolve identity via requireSessionUserId.

---

## RED phase
verified — all 33 tests fail with the correct reason (save is not a function, list is not a function,
count is not a function, requireSessionUserId is not a function, etc.), confirming the module
exports only export {} as documented. No test passes prematurely.

---

## Cross-cutting rule: read_path_isolation
SATISFIED — no imports of summarizer, claude-client, callHaiku, or any LLM path found in tests/saved-api.

---

## Additional observations (informational, no gate action required)

1. Test isolation is good. afterEach deletes saved_articles for both test users;
   beforeAll and afterAll are symmetric and clean up in FK-safe order.

2. The AC-30 ordering test (lines 231-253) inserts rows with explicit saved_at timestamps
   via db.query rather than calling save(), which is acceptable for a deterministic ordering
   test. The assertion is on list() output, not on internal DB state.

3. A comment at line 472 states articles were already saved by a previous test and cleaned
   by afterEach. This is misleading: afterEach does clean up, and the test re-seeds independently.
   Behavior is correct; the comment is a nit with no gate consequence.