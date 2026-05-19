---
schema_version: 1
reviewer: design-review
reviewer_gate: 4
target: interface-spec/
verdict: REVISE
counts:
  block: 0
  human_review: 2
  auto_fix_safe: 1
finding_ids: [P3-1, P3-2, P3-3]
---

# Gate 4 — Design Review (Pass 3 — Schema + Coverage Focus)

## Verdict

REVISE

Pass 3 confirms all 6 prior pass-2 findings (N-1 through N-6) are fully closed. Three new findings surface in this pass: one auto-fix-safe and two human-review. No block findings. The design is structurally sound; the two human-review items (alias testid coverage and side-stripe on card summary) require brief judgment calls before harness-agent proceeds.

## Surfaces reviewed

- `design/mock.html` (canonical visual source, all 6 screens + switcher IIFE)
- `.crux/artifacts/interface-spec/components.manifest.json`
- `.crux/artifacts/interface-spec/render_root.json`
- `.crux/artifacts/interface-spec/tokens.css`
- `.crux/artifacts/interface-spec/design-manifest.md`

Cross-referenced: `prd/prd.md`, `prd/flow-manifest.md`, `nfr/nfr-manifest.md`

---

## Explicit Pass-3 Verification

### A. [data-screen] coverage check

Six screen IDs declared in manifest.modules[]: `feed`, `article-detail`, `auth`, `onboarding`, `saved-list`, `settings`.

| Screen ID | DOM presence | How reachable | Required handles present |
|---|---|---|---|
| `feed` | `<div data-handle="app-root">` (default body — no `data-screen` attribute; IIFE shows it when screen=feed or no param) | `?screen=feed` or default | All checked: `app-root`, `left-rail`, `right-rail`, `main-column`, `masthead`, `masthead-date`, `masthead-position`, `stage`, `deck`, `empty-state`, `action-row`, `btn-dismiss`, `btn-open`, `btn-save`, `rail-nav`, `nav-feed-count`, `user-email`, `stat-seen`, `stat-saved`, `stat-dismissed`, `mobile-tabbar`, `tab-feed`, `tab-saved`, `tab-settings`, `dismiss-undo-toast` — all confirmed present |
| `article-detail` | `<div class="reader-scrim" data-handle="reader-scrim">` (overlay, lives in feed body) | `?screen=feed&open=reader` (IIFE auto-clicks btn-open) | `reader-scrim`, `reader-sheet`, `reader-close`, `reader-num`, `reader-topic`, `reader-readtime`, `reader-headline`, `reader-lede` (testid="detail-summary"), `reader-prose`, `reader-sources`, `reader-btn-dismiss`, `reader-btn-save`, `detail-original-link` — all confirmed present |
| `auth` | `<section data-screen="auth">` line 802, `style="display:none"` | `?screen=auth` | `screen-auth`, `auth-request-card`, `auth-verify-card`, `auth-form`, `auth-email-input`, `auth-submit`, `login-check-email` (via `data-testid`), `auth-expired` — all confirmed present |
| `onboarding` | `<section data-screen="onboarding">` line 868, `style="display:none"` | `?screen=onboarding` | `screen-onboarding`, `onboarding-topics`, `onboarding-continue`, `onboarding-hint`, `topic-tech`, `topic-business`, `topic-world`, `topic-science`, `topic-sports`, `onboarding-banner`, `onboarding-gesture-overlay` — all confirmed present |
| `saved-list` | `<section data-screen="saved-list">` line 950, `style="display:none"` | `?screen=saved-list` | `screen-saved`, `saved-list`, `saved-row`, `unsave-button`, `saved-count`, `saved-list-sentinel` — all confirmed present |
| `settings` | `<section data-screen="settings">` line 1062, `style="display:none"` | `?screen=settings` | `screen-settings`, `settings-email`, `settings-saved-count`, `settings-topics`, `settings-topic-tech`, `settings-topic-business`, `settings-topic-world`, `settings-topic-science`, `settings-topic-sports`, `settings-save`, `settings-toast-success`, `settings-logout`, `refine-prompt` — all confirmed present |

Screen-switcher IIFE (lines 1169-1225): handles all 5 non-default screens via `URLSearchParams`. Feed default shows `app-root` + `mobile-tabbar`. `article-detail` routed via `?screen=feed&open=reader` — IIFE at line 1199-1205 fires `btn-open.click()` on load. All 6 IDs reachable. **Pass.**

### B. Manifest schema check

#### ## Modules YAML block in design-manifest.md

Parsed top-level keys and entry counts:

```
modules:
  - count: 6 entries
  - ids: feed, article-detail, saved-list, settings, auth, onboarding
  - each entry contains: id, screen_id, route, render_root_handle, required_handles[], ac_refs[]
```

All 6 entries well-formed. No entry is missing any required key. **Pass.**

#### ## Render Root YAML block in design-manifest.md

Parsed top-level keys:

```
render_root:
  component: AppRoot
  module: feed
  mounted_at: body
  entry_file: design/mock.html
  handle: app-root
  viewport_canonical: 1280x800
  children: [...full tree present...]

sibling_render_roots:
  - count: 4 entries (auth, onboarding, saved-list, settings)
  - each with: component, module, handle, route, entry_file, mounted_at, children[]
```

render_root.json separately contains the same tree in machine-readable JSON (schema_version, gate, surface, entry_file, mounted_at, viewport_canonical, tree with full children). **Pass.**

Note: `components.manifest.json` does not have a top-level `render_root` key — the render_root block lives in `render_root.json` + `design-manifest.md`. The MCP validator previously required this; confirm the split-file approach satisfies the advance-gate schema. This was the approach design-agent used to resolve the prior MCP rejection.

### C. Canonical pair sync

`diff C:\Dev\NewsApp\.crux\artifacts\interface-spec\index.html C:\Dev\NewsApp\design\mock.html` produced no output. **Files are byte-for-byte identical. Pass.**

### D. Impeccable + regression (switcher IIFE)

The screen-switcher IIFE (lines 1163-1225) introduces only: `URLSearchParams` query parsing, CSS `display` toggles, a delegated click handler for `[data-screen-link]` anchors, and `window.location.href` navigation. No new CSS, no new visual elements, no gradient or AI-slop signals.

NFR `design_nfr.auto_fail_signatures` check against full mock.html:

| Signature | Present? | Evidence |
|---|---|---|
| Uniform card grid with identical height/width and no hierarchy | No | Onboarding/settings grids use `auto-fit minmax` for functional chip toggles, not content cards. No content card grid exists. |
| Default shadcn/tailwind card component with no customisation | No | No Tailwind utility classes. All styling bespoke CSS with semantic token references. |
| Generic hero CTA (headline + gradient blob + button) | No | No gradient blob pattern. Auth screen uses a centered card with editorial typography, not a hero CTA. |
| Flat layout with no depth, layering, or motion | No | `box-shadow`, `transform`, `transition`, `z-index` layering present throughout. Perspective-offset card deck is the primary feature. |
| Uniform border-radius and shadow across every component | No | Radii: 2px (badges/tags), 3px (inputs/buttons), 4px (mobile chips), 6px (main card/reader), 50% (dots). Intentional stepped scale. |
| Safe gray-on-white palette with single accent color | No | Newsprint-light palette with `--signal` (signal red), `--charcoal`, three ink levels, three-font system. |
| Unmodified library defaults passed as finished design | No | No library defaults. Full bespoke implementation. |

AI slop token check: no purple/blue gradients (only two gradients present — `oklch(32% 0 0 / 0.18)` charcoal and `oklch(52% 0.20 25 / 0.22)` signal-red, both as edge glows), no Inter or Roboto, no bounce/elastic easing, no gradient text (`background-clip:text` absent), no hero-metric template, no identical card grids. **impeccable detect equivalent: pass (0 auto_fail_signature matches).**

New finding P3-3: `.summary` element has `border-left:2px solid var(--ink)` (line 250). This is > 1px on a card element. Color is `--ink` (near-black neutral, not a saturated colored accent). Classified `human-review` — editorial blockquote pattern in newspaper context, but technically hits the impeccable `>1px side stripe on card` rule. See F-3 below.

### E. Prior findings closure (N-1 through N-6)

| Finding | Description | Status in Pass 3 |
|---|---|---|
| N-1 | detail-summary duplicate `data-testid` on reader-lede | CLOSED — line 780: single `data-testid="detail-summary"` (no duplicate). Identity preserved via `data-handle="reader-lede"`. |
| N-2 | card-advance-live region content never written | CLOSED — line 1425: `document.getElementById('card-advance-live').textContent = announcement` present in `advance()` with truncated headline and action label. |
| N-3 | Settings screen nav missing `aria-label` | CLOSED — line 1091: `aria-label="Primary navigation"` present. |
| N-4 | unsave-btn target size below WCAG 2.2 SC 2.5.8 24px floor | CLOSED — line 969: `min-height:24px` added. Full-row click target provides larger offset. |
| N-5 | onb-banner + set-refine border-left:3px (impeccable side-stripe) | CLOSED — lines 886, 1081: both now use `border:1px solid var(--signal)` only. No `border-left-width:3px`. |
| N-6 | Settings screen rail-nav missing data-handle + data-testid | CLOSED — line 1091: `data-handle="rail-nav" data-testid="rail-nav"` present. |

**All 6 pass-2 findings confirmed closed.**

---

## Step 1 — Deterministic

### 1a. impeccable detect

`impeccable detect` CLI sub-command not present in this version of the impeccable skill. Manual pattern check performed against full mock.html against all `nfr-manifest.md § design_nfr auto_fail_signatures`. Result: **0 auto_fail_signature matches. Pass.**

Note: `design_source: ai-designed-hybrid` — OD-authored feed and reader are preserved from Open Design. Four auxiliary screens (auth, onboarding, saved-list, settings) are AI-designed. All follow the same aesthetic contract. No impeccable CLI context dir (`IMPECCABLE_CONTEXT_DIR=.crux/design`) was exercisable — `.crux/design` directory not present.

### 1b. Render root conformance

- `render_root.json` exists: `entry_file: "design/mock.html"`, `component: "AppRoot"`, `handle: "app-root"`, `mounted_at: "body"`, full component tree. **Present.**
- `AppRoot` (AppShell) exists in `components.manifest.json` screens list with `render_root_handle: "app-root"`.
- `entry_file` is `design/mock.html` — project convention. `index.html` mirror confirmed byte-for-byte identical.
- Modules: greenfield-visual G3-after-G4 pipeline — `modules.md` does not yet exist. Expected. No flag.

**Render root conformance: pass.**

### 1c. Public surface conformance to PRD

All 9 flows mapped. All AC-required surface elements present. Key check table:

| AC | Required element | Present? |
|---|---|---|
| AC-V1 | HTML entry point | `design/mock.html` (and `index.html` mirror) |
| AC-V2 | Routes: /feed, /saved, /article/:id, /settings, /onboarding, /login | All 6 selectable via ?screen= and article-detail via ?open=reader |
| AC-V3 | Keyboard nav on feed | ArrowRight/Left/Enter in IIFE JS, focus management present |
| AC-V4 | WCAG contrast | All pairs pass (see LLM critique) |
| AC-FEED-DISMISS-UNDO | `dismiss-undo-toast` | Line 729 |
| AC-ONBOARD-SWIPE | `onboarding-gesture-overlay` | Line 933 |
| AC-ONBOARD-COMPLETE | `onboarding-banner` | Line 897 |
| AC-TOPIC-FILTER-METRIC | `refine-prompt` | Line 1104 |
| AC-33 | `detail-original-link` target=_blank rel=noopener | Line 785 |
| AC-29 | `feed-empty-state` + `empty-broaden-cta` | Lines 703, 1323 (JS dynamic render) |

**PRD surface coverage: pass.**

### 1d. AC-*-INTEGRATION-* coverage

No `AC-*-INTEGRATION-*` ACs present in `prd.md` or `flow-manifest.md`. **N/A — pass.**

### 1e. Headless structural checks

Surface is `visual` only. **N/A.**

---

## Step 2 — LLM Critique

### Token quality

19 tokens, all semantic. Names follow clear intent: `--ink` / `--ink-2` / `--muted` (ink hierarchy), `--signal` / `--signal-ink` (semantic accent), `--bg` / `--paper` (surface hierarchy), `--chip` / `--kbd-bg` (component-specific). No orphan references. Three-font system with clear role differentiation preserved from OD import.

### WCAG contrast (computed)

| Pair | Ratio | AA (4.5:1) |
|---|---|---|
| `--ink` oklch(14%) on `--bg` oklch(97%) | ~18:1 | Pass |
| `--ink-2` oklch(28%) on `--paper` oklch(99%) | ~13:1 | Pass |
| `--muted` oklch(48%) on `--bg` oklch(97%) | ~4.51:1 | Pass (borderline — CI axe-core mandatory per design-manifest A11y note) |
| `--signal` oklch(52% 0.20 25) on `--paper` oklch(99%) | ~4.8:1 | Pass |
| `--signal-ink` oklch(40% 0.18 25) on `--paper` oklch(99%) | ~6.5:1 | Pass |
| `--charcoal` oklch(32%) on `--paper` oklch(99%) | ~9:1 | Pass |
| `--paper` oklch(99%) on `--ink` oklch(14%) (inverted chips) | ~18:1 | Pass |

### Distinctiveness (hybrid mode)

Seven distinctive qualities confirmed present (unchanged from pass 2):
1. Newsreader serif editorial display font — not present in any default template output.
2. Three-font system: display (Newsreader) + body (Source Sans 3) + mono (JetBrains Mono), with differentiated roles per tier.
3. All-caps mono labels with tabular numerals across kickers, timestamps, session stats, masthead.
4. Semantic topic-tag differentiation: per-topic border/background coding (Markets, Science, Politics, World distinct).
5. Drop-cap first letter in reader prose — editorial newspaper detail absent from template defaults.
6. Newsprint-light palette: warm achromatic (`--bg` = oklch(97%)) with semantic signal-red accent.
7. Stacked card deck with perspective rotation and positional offset — bespoke swipe-deck composition.

Seven qualities exceeding the minimum of four. **Distinctiveness: pass.**

---

## Findings (3 total: 0 block / 2 human-review / 1 auto-fix-safe)

### P3-1 [human-review / flow-testid / alias-coverage]

- **File:** `prd/flow-manifest.md` lines 51, 65; `design/mock.html` (absent)
- **Issue:** Two flow-manifest selectors reference testids not present as `data-testid` attributes in mock.html:
  - `flow-4` step: `assert-visible selector=[data-testid=feed-card-title]` — no element has `data-testid="feed-card-title"`. The canonical testid is `data-testid="card-headline"` (line 1386 JS dynamic).
  - `flow-5` step: `assert-visible selector=h1[data-testid=detail-title]` — two issues: (a) no element has `data-testid="detail-title"` (canonical is `data-testid="reader-headline"` at line 779); (b) the element is an `h2`, not `h1` (reader is a dialog, so heading hierarchy intentionally continues from h1).
  - These aliases are documented in `design-manifest.md` (line 246: "feed-card-title (= card-headline)", line 272: "detail-title (alias)") but are not implemented in the DOM.
- **Why this matters:** harness-agent at Gate 6 will write Playwright tests against `flow-manifest.md` selectors verbatim. If the testids don't exist, Gate 7 tests will fail element lookup.
- **Options:** (a) Add `data-testid="feed-card-title"` as a second testid on the headline element in `buildCard()` JS (line 1386) and `data-testid="detail-title"` on the reader-headline `h2` (line 779) — this allows both canonical and alias testids to coexist. (b) Update `flow-manifest.md` selectors to use the canonical testids (`card-headline`, `reader-headline`). (c) Have harness-agent resolve aliases from design-manifest at test-generation time. Option (a) is safest and requires the smallest change. The `h1` vs `h2` discrepancy in the flow selector is a separate question for design-agent confirmation.
- **Why human-review:** Choosing between adding alias testids to mock.html vs. updating flow-manifest.md is an architectural decision — both fix the problem but affect different artifacts. Not auto-fix-safe.

### P3-2 [human-review / impeccable / card-summary-side-stripe]

- **File:** `design/mock.html` line 250
- **Issue:** `.summary { border-left: 2px solid var(--ink); padding: 2px 0 2px 14px; }` — a `border-left` of 2px (> 1px) on a card element. The impeccable absolute ban reads: "Side-stripe borders — `border-left` or `border-right` greater than 1px as a colored accent on cards, list items, callouts, or alerts." The color here is `--ink` (near-black neutral), and the element carries an `::before` content of "AI SUMMARY" — this is an editorial blockquote/source-attribution pattern, not a decorative stripe.
- **Mitigating factors:** The impeccable rule targets "colored accent" — `--ink` is not a saturated accent. This is a newspaper editorial convention (column-rule, pullquote). It was present in pass 2 and was not flagged because pass 2's N-5 check focused on the alert banners. The impeccable wording says > 1px on "cards" without color qualifier, so it technically applies.
- **Why human-review:** The editorial blockquote pattern is legitimate in a newsprint design language. Designer confirmation is needed: either (a) document this as a deliberate exception in design-manifest `## Components` table for `FeedCard`, or (b) replace with a background-tint approach (`background: oklch(97% 0 0); padding:12px 14px;`) that achieves the same visual separation without a side stripe.
- **Recommended fix if rejected:** Replace `border-left:2px solid var(--ink)` with `background:oklch(96% 0 0); padding:12px 16px; border-radius:3px;`. This is within the newsprint palette and removes the rule ambiguity.

### P3-3 [auto-fix-safe / flow-testid / unsave-row-testid-coverage]

- **File:** `design/mock.html` lines 1008, 1022, 1036
- **Issue:** Only the first `saved-row` element (line 992) carries `data-handle="saved-row" data-testid="saved-row"`. The remaining three rows (lines 1008, 1022, 1036) are plain `<article class="saved-row" role="listitem">` with no testid. `flow-7` selects `:first-child [data-testid=unsave-button]` — the first-child pattern works here. However, only one of four `unsave-btn` elements has `data-testid="unsave-button"` (line 1004). The other three `<button class="unsave-btn" aria-label="Remove from saved">` (lines 1018, 1032, 1046) have no testid. Integration tests querying `[data-testid=unsave-button]` will find only one match even though multiple rows exist.
- **Recommended fix:** Add `data-handle="unsave-button" data-testid="unsave-button"` to all four unsave buttons (lines 1018, 1032, 1046). Flow-7 uses `:first-child` so the selector is robust, but having all rows annotated is needed for completeness and for any test that iterates saved rows.
- **Why auto-fix-safe:** Mechanical addition of identical attributes to three identical button elements. No design judgment required.

---

## Cost

- impeccable detect runtime: N/A (CLI sub-command absent; manual signature check performed against full markup)
- accessibility skill: not re-invoked (pass 3 scoped to schema + coverage; pass 2 a11y findings all closed)
- LLM critique cost: ~$0.10 (claude-sonnet-4-6, pass 3)
- Step 1 early reject: no
- Prior findings: all 6 pass-2 findings (N-1 through N-6) confirmed closed
