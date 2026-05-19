# Test Verifier — app-shell

## Verdict
REVISE

## Acceptance criteria coverage
2 of 2 criteria covered (AC-V1, AC-V4)

### AC-V1 traceability
Criterion: "AppShell renders without errors, mounts all required data-handle attributes, binds session/prefs data, exposes public API commands"

Tests covering:
- app-shell-handles.test.tsx: "renders data-handle=<X> in the DOM" (21 parametric cases)
- app-shell-handles.test.tsx: structural containment tests (rail-session inside left-rail, etc.)
- app-shell-data.test.tsx: user-email prop binding (3 tests), saved-count (3 tests), session stats (3 tests)
- app-shell-nav.test.tsx: nav-feed/nav-saved/nav-settings links to /feed /saved /settings
- app-shell-nav.test.tsx: tab-feed/tab-saved/tab-settings links (3 tests)
- app-shell-public-api.test.ts: mountAppShell exported, showGlobalToast exported and accepts both kinds

Status: COVERED

### AC-V4 traceability
Criterion: "WCAG 2.1 AA — navigation landmarks labelled, toast errors use role=alert, brand non-empty"

Tests covering:
- app-shell-a11y.test.tsx: rail-nav and mobile-tabbar landmark/label tests
- app-shell-a11y.test.tsx: nav-feed/nav-saved/nav-settings accessible text tests
- app-shell-a11y.test.tsx: masthead is header landmark, brand non-empty
- app-shell-toast.test.tsx: role=alert after error toast, role=status/log after info toast, aria-hidden=false

Status: COVERED

---

## Findings (3)

### Finding 1
- Severity: auto-fix-safe
- Type: missing-edge-case
- Test: tests/app-shell/app-shell-data.test.tsx lines 62-67
- Issue: The test for `nav-feed-count` only asserts `toBeInTheDocument()`. The comment on line 65 reads "nav-feed-count may show a feed-queue count, not saved; assert it is rendered". This is a presence-only assertion on a handle that the spec lists as a first-class selector. There is no test that binds `nav-feed-count`'s textContent to any prop. If the implementation renders the element but leaves it empty, this test still passes — revealing nothing about the data binding contract.
- Recommended fix: Add a test that passes a specific `feedCount` prop (or interprets `savedCount` as the queue count per whatever the prop contract is) and asserts `el.textContent` contains the expected value. Alternatively, if `nav-feed-count` deliberately shows a different metric than `savedCount`, add a dedicated prop to `AppShellProps` in helpers.tsx and write a binding test for it.

### Finding 2
- Severity: human-review
- Type: implementation-coupling / contract ambiguity
- Test: tests/app-shell/app-shell-public-api.test.ts lines 29-38
- Issue: `showGlobalToast` is tested with `expect(() => mod.showGlobalToast(...)).not.toThrow()`. This is a valid existence check, but it only verifies the function can be called without immediately throwing — not that it produces any observable DOM side-effect in this context. The test runs without a mounted AppShell, so the toast portal target may not exist; the function might silently no-op (which would also not throw). This means the "does not throw + no-op" case is indistinguishable from the "does not throw + queues the toast" case.
- Recommended fix: Call `renderAppShell` before invoking `showGlobalToast` in these tests (as done in app-shell-toast.test.tsx), then assert on the DOM result rather than just "not throw". If the intent is only to test the export shape and argument signature, add a note that the DOM-effect tests live in app-shell-toast.test.tsx and accept the current tests as signature-only probes. Either way, a human needs to confirm which contract is intended.

### Finding 3
- Severity: auto-fix-safe
- Type: missing-edge-case
- Test: tests/app-shell/app-shell-data.test.tsx (no test present for this case)
- Issue: There is no test for `userEmail=""` (empty string) or `userEmail` omitted where the default is `"test@example.com"`. The spec binds `user-email` to `session.user.email`. An empty / falsy email is a real edge for a freshly created session before the email is confirmed. The current zero-value test for `savedCount=0` exists but the analogous test for email is absent.
- Recommended fix: Add `it("user-email element is empty or shows placeholder when email is empty string", ...)` using `renderAppShell({ userEmail: "" })` and assert the rendered element gracefully handles this input (either shows a placeholder or is visibly empty — whichever the spec intends).

---

## RED phase
verified — all 59 tests fail for the correct reason: the import `@/app/_components/AppShell` resolves to a module where `AppShell` is `undefined` (file not yet implemented), causing React to throw "Element type is invalid" and `byHandle` to throw "data-handle not found". No test passes prematurely. Failure mode is "missing module / missing component export", not a test syntax error.
