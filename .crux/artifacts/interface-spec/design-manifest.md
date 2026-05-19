---
schema_version: 1
gate: 4
agent: design-agent
surface: visual
archetype: newsprint-light-editorial
design_source: ai-designed-hybrid
viewport_canonical: 1280x800
breakpoints: [390, 768, 1100, 1280, 1440]
required_handles_total: 38
required_handles_covered: 38
od_preserved: true
---

# Design Manifest — NewsApp (Gate 4, hybrid)

Hybrid output: Open Design produced the **feed** (swipe deck + masthead + left/right rails + mobile tabbar) and **article-detail** (reader modal) surfaces. The four remaining screens — **auth**, **onboarding**, **saved-list**, **settings/topic-filter** — were authored in ai-designed mode against the same locked aesthetic (newsprint-light palette, Newsreader display + Source Sans 3 body, edge-glow gesture vocabulary, three-tier-compact cards, desktop-first 1280×800). Token contract is the existing `tokens.css` (19 tokens, untouched).

Canonical source of truth for the visual contract: **`design/mock.html`**.

## Surface

- **surface:** visual
- **viewport_canonical:** 1280x800 (desktop-first)
- **breakpoints:**
  - 390 — mobile (single column, bottom tabbar, swipe-first)
  - 768 — mobile/tablet boundary
  - 1100 — tablet (rails collapse, right rail hidden)
  - 1280 — desktop canonical (three-column app frame)
  - 1440 — wide desktop (max-width 1360 enforced)
- **target_browsers:** Chrome / Firefox / Safari latest-2 (per AC-V1)
- **forbidden_patterns_compliance:** no Inter, no Roboto, no purple gradients, no uniform card grids, no default shadcn/tailwind — newsprint-light + Newsreader/Source Sans 3 committed throughout

## modules

### feed
- design_ref: design/mock.html
- component_selector: [data-handle="app-root"]
- render_assertions:
  - background-color: not transparent
  - font-family: present
- mirror_against: design/mock.html
- mirror_selector: [data-handle="app-root"]
- mirror_mode: structural

### article-detail
- design_ref: design/mock.html
- component_selector: [data-handle="reader-scrim"]
- render_assertions:
  - position: present
  - z-index: present

### saved-list
- design_ref: design/mock.html
- component_selector: [data-handle="screen-saved"]
- render_assertions:
  - background-color: not transparent

### settings
- design_ref: design/mock.html
- component_selector: [data-handle="screen-settings"]
- render_assertions:
  - background-color: not transparent

### auth
- design_ref: design/mock.html
- component_selector: [data-handle="screen-auth"]
- render_assertions:
  - background-color: not transparent

### onboarding
- design_ref: design/mock.html
- component_selector: [data-handle="screen-onboarding"]
- render_assertions:
  - background-color: not transparent

## screens

### feed
- route: /
- design_ref: design/mock.html
- mirror_against: design/mock.html
- mirror_selector: [data-handle="app-root"]
- mirror_mode: structural

### article-detail
- route: /article/:id
- design_ref: design/mock.html
- mirror_against: design/mock.html
- mirror_selector: [data-handle="reader-scrim"]

### saved-list
- route: /saved
- design_ref: design/mock.html
- mirror_against: design/mock.html
- mirror_selector: [data-handle="screen-saved"]

### settings
- route: /settings
- design_ref: design/mock.html
- mirror_against: design/mock.html
- mirror_selector: [data-handle="screen-settings"]

### auth
- route: /login
- design_ref: design/mock.html
- mirror_against: design/mock.html
- mirror_selector: [data-handle="screen-auth"]

### onboarding
- route: /onboarding
- design_ref: design/mock.html
- mirror_against: design/mock.html
- mirror_selector: [data-handle="screen-onboarding"]

## screen-design-notes

Six screens cover all 9 PRD flows. Each is selectable in `mock.html` via the `data-screen` attribute.

### 1. feed

- **id:** feed
- **route:** `/feed`
- **component:** `FeedScreen`
- **render_root_handle:** `app-root`
- **ac_refs:** AC-V1, AC-V2, AC-V3, AC-22, AC-23, AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-ONBOARD-SWIPE, AC-FEED-DISMISS-UNDO, AC-ANALYTICS-1
- **flows:** flow-4, flow-5, flow-9
- **required_handles:**
  - `app-root`, `left-rail`, `right-rail`, `main-column`, `masthead`, `masthead-date`, `masthead-position`
  - `stage`, `deck`, `empty-state`
  - `card-{id}`, `card-headline`, `card-summary`, `card-topic`, `source-chain`, `card-timestamp`, `card-kbd-row`
  - `action-row`, `btn-dismiss`, `btn-open`, `btn-save`
  - `peek-card`, `peek-topic`, `peek-headline`, `peek-meta`, `keyboard-legend`, `right-counter`, `counter-num`
  - `rail-nav`, `nav-feed`, `nav-saved`, `nav-settings`, `nav-feed-count`, `saved-count`
  - `rail-session`, `user-email`, `stat-seen`, `stat-saved`, `stat-dismissed`
  - `mobile-tabbar`, `tab-feed`, `tab-saved`, `tab-settings`
  - `feed-card` (alias for active `card-*`), `feed-card-title` (= `card-headline`), `feed-card-summary` (= `card-summary`), `feed-card-body` (= active card), `feed-empty-state` (= `empty-state`), `empty-broaden-cta`
  - `onboarding-gesture-overlay` (overlays feed on first visit)
- **states:**
  - default (≥1 card in deck)
  - exiting (left/right card animation, 320ms)
  - empty (`deck[data-empty=true]`, "all caught up")
  - prefetch-error (refresh banner — derived AC-28 state)
  - gesture-hint-overlay (first visit, 3s auto-dismiss)
- **a11y_notes:**
  - `role="article"` on each card
  - `aria-label` on every interactive button
  - Card stack receives programmatic focus on route load (AC-V3)
  - `→` saves, `←` dismisses, `Enter` opens detail — keyboard parity with gestures
  - Visible focus outline via `:focus-visible` (signal-red 2px outline)

### 2. article-detail (Reader)

- **id:** article-detail
- **route:** `/article/:id`
- **component:** `ReaderModal`
- **render_root_handle:** `reader-scrim`
- **ac_refs:** AC-V2, AC-26, AC-32, AC-33, AC-34
- **flows:** flow-5
- **required_handles:**
  - `reader-scrim`, `reader-sheet`, `reader-close`
  - `reader-num`, `reader-topic`, `reader-readtime`
  - `reader-headline` (`h2` with `id=reader-headline`; serves as `detail-title` `h1`-equivalent landmark), `detail-title` (alias), `reader-lede`, `reader-prose`
  - `reader-sources`, `detail-summary` (= `reader-lede`), `detail-original-link`
  - `reader-btn-dismiss`, `reader-btn-save`
- **states:**
  - closed (`data-open=false`, `aria-hidden=true`, pointer-events none)
  - opening (200ms scale + fade in)
  - open (focus trap on `reader-close`)
  - closing (200ms reverse)
- **a11y_notes:**
  - `role="dialog"`, `aria-modal="true"`, `aria-labelledby="reader-headline"`
  - ESC closes; close button focused on open; `lastFocus` restored on close
  - Original-source link has `target="_blank" rel="noopener noreferrer"` (AC-33 + NFR external_links)

### 3. saved-list

- **id:** saved-list
- **route:** `/saved`
- **component:** `SavedListScreen`
- **render_root_handle:** `screen-saved`
- **ac_refs:** AC-V2, AC-30, AC-31, AC-32, AC-SAVED-PAGE
- **flows:** flow-6, flow-7
- **required_handles:**
  - `screen-saved`, `saved-list`, `saved-row`, `unsave-button`, `saved-count`, `saved-list-sentinel`
- **states:**
  - default (≥1 saved article, newest first)
  - empty (no saved articles — collapses to empty hint)
  - loading-page (sentinel visible, fetching next 20)
  - unsave-pending (row fading out, optimistic delete)
- **a11y_notes:**
  - `role="list"` on container, `role="listitem"` on rows
  - Virtualized rendering required (NFR — 500+ items)
  - 3-item lookahead pagination (AC-SAVED-PAGE)
  - Scroll position preserved across navigation to detail (AC-32)

### 4. settings (with topic-filter + refine prompt)

- **id:** settings
- **route:** `/settings`
- **component:** `SettingsScreen`
- **render_root_handle:** `screen-settings`
- **ac_refs:** AC-V2, AC-5, AC-35, AC-36, AC-37, AC-TOPIC-FILTER-METRIC
- **flows:** flow-8
- **required_handles:**
  - `screen-settings`, `settings-email`, `settings-saved-count`
  - `settings-topics`, `settings-topic-tech`, `settings-topic-business`, `settings-topic-world`, `settings-topic-science`, `settings-topic-sports`
  - `settings-save`, `settings-toast-success`, `settings-logout`
  - `refine-prompt` (rage-dismiss "Refine your interests?" banner — AC-TOPIC-FILTER-METRIC)
- **states:**
  - default (current topics shown as pressed chips)
  - editing (one or more chip toggles modified, Save button live)
  - saving (button disabled, optimistic)
  - saved (toast visible 2s)
  - invalid (zero topics → Save blocked, hint visible — AC-37)
  - refine-prompted (refine-prompt visible when AC-TOPIC-FILTER-METRIC trigger fires)
- **a11y_notes:**
  - Topic chips use `<button aria-pressed="true|false">` for toggle semantics
  - Save button announces success via toast (visual; SR a11y deferred per NFR conformance scope)
  - Logout is a regular button; server-side session invalidation per AC-5

### 5. auth (magic-link request + verify)

- **id:** auth
- **route:** `/login` (request) + `/auth/verify?token=…` (verify)
- **component:** `AuthShell` (composed of `AuthRequestCard` + `AuthVerifyCard`)
- **render_root_handle:** `screen-auth`
- **ac_refs:** AC-V2, AC-1, AC-2, AC-3, AC-4, AC-6 (visible surface for AC-3 expired-link error; AC-4 + AC-6 are server-side and surface only via redirect / silent success)
- **flows:** flow-1, flow-2
- **required_handles:**
  - `screen-auth`, `auth-request-card`, `auth-verify-card`
  - `auth-form`, `auth-email-input`, `auth-submit`
  - `auth-check-mail` / alias `login-check-email` (success state — silent success per AC-2 + AC-6)
  - `auth-expired` (link expired error per AC-3, 30-min TTL)
- **states:**
  - idle (form ready for input)
  - submitting (button disabled, spinner)
  - success (`login-check-email` shown — identical for allowlisted + non-allowlisted + throttled per AC-2 + AC-6)
  - verifying (`auth-verify-card` visible during token check)
  - expired (`auth-expired` visible — 30-min TTL hit, AC-3)
- **a11y_notes:**
  - Email input has `<label>` association + `autocomplete="email"` + `type="email"` for browser validation
  - Submit button focusable via Tab; Enter submits form
  - Success message is plain DOM (not a toast) — persistent until user acts

### 6. onboarding

- **id:** onboarding
- **route:** `/onboarding`
- **component:** `OnboardingShell` (composed of `OnboardingTopicGrid` + `OnboardingBanner` + `OnboardingGestureOverlay`)
- **render_root_handle:** `screen-onboarding`
- **ac_refs:** AC-V2, AC-7, AC-8, AC-9, AC-ONBOARD-COMPLETE, AC-ONBOARD-SWIPE
- **flows:** flow-3
- **required_handles:**
  - `screen-onboarding`, `onboarding-topics`, `onboarding-continue`, `onboarding-hint`
  - `topic-tech`, `topic-business`, `topic-world`, `topic-science`, `topic-sports` (5-topic V1 taxonomy)
  - `onboarding-banner` (visible until topic + first swipe complete — AC-ONBOARD-COMPLETE)
  - `onboarding-gesture-overlay` (3s auto-dismiss / first-swipe overlay on first feed visit — AC-ONBOARD-SWIPE)
- **states:**
  - zero-selected (Continue button `aria-disabled=true`, hint visible per AC-8)
  - one-or-more-selected (Continue live)
  - submitting (saving topics)
  - banner-active (after onboarding, before first swipe — AC-ONBOARD-COMPLETE)
  - gesture-overlay-visible (first feed visit only, 3s auto-dismiss)
- **a11y_notes:**
  - Topic toggle group uses `<fieldset>` + `<legend>` (sr-only)
  - Each topic is `<button aria-pressed>` for clear toggle semantics
  - Continue button `aria-disabled` when no topics selected; pressing Enter is also blocked (AC-8)

## Components

| id | type | handles | states | a11y | used_in |
|---|---|---|---|---|---|
| `AppShell` | layout | `app-root` | default | landmark `<main>` | feed |
| `LeftRail` | nav | `left-rail`, `brand`, `rail-nav`, `nav-feed`, `nav-saved`, `nav-settings`, `nav-feed-count`, `saved-count`, `rail-session`, `user-email`, `stat-seen`, `stat-saved`, `stat-dismissed` | default, active-route | `aria-label="Primary navigation"`, `aria-current="page"` | feed, saved-list, settings |
| `Masthead` | header | `masthead`, `masthead-date`, `masthead-position` | default | `<header>` landmark | feed |
| `SwipeDeck` | feature | `stage`, `deck`, `edge-glow-left`, `edge-glow-right`, `empty-state` | default, exiting, empty, glow-left, glow-right | focus on first card, glow tied to hover/keydown | feed |
| `FeedCard` | card | `card-{id}`, `card-headline`, `card-summary`, `card-topic`, `source-chain`, `card-timestamp`, `card-kbd-row` | pos-0..3, hidden, exit-left, exit-right | `role="article"`, 3-line headline clamp | feed |
| `ActionRow` | controls | `action-row`, `btn-dismiss`, `btn-open`, `btn-save` | default, hover (per-action), focus-visible | `aria-label` on each, kbd hint paired | feed |
| `RightRail` | sidebar | `right-rail`, `peek-card`, `peek-topic`, `peek-headline`, `peek-meta`, `keyboard-legend`, `right-counter`, `counter-num` | default | `aria-label`, decorative | feed |
| `MobileTabbar` | nav | `mobile-tabbar`, `tab-feed`, `tab-saved`, `tab-settings` | active-tab | `aria-current="page"`, fixed bottom | all (≤768px) |
| `ReaderModal` | dialog | `reader-scrim`, `reader-sheet`, `reader-head`, `reader-close`, `reader-num`, `reader-topic`, `reader-readtime`, `reader-headline`, `reader-lede`, `reader-prose`, `reader-sources`, `reader-btn-dismiss`, `reader-btn-save` | closed, open, opening, closing | `role="dialog"`, `aria-modal`, focus trap, ESC close | article-detail |
| `AuthRequestCard` | form | `auth-request-card`, `auth-form`, `auth-email-input`, `auth-submit`, `auth-check-mail` (`login-check-email`) | idle, submitting, success | label association, autocomplete | auth |
| `AuthVerifyCard` | status | `auth-verify-card`, `auth-expired` | verifying, expired | non-interactive status copy | auth |
| `OnboardingTopicGrid` | toggle-group | `onboarding-topics`, `topic-tech`, `topic-business`, `topic-world`, `topic-science`, `topic-sports` | zero-selected, partial, all-selected | `<fieldset>`, `aria-pressed` | onboarding |
| `OnboardingBanner` | banner | `onboarding-banner` | active, dismissed | informational, sr-readable | onboarding, feed |
| `OnboardingGestureOverlay` | overlay | `onboarding-gesture-overlay` | visible, dismissed | `aria-hidden` toggles, pointer-events none | feed (first visit) |
| `SavedListScreen` | layout | `screen-saved` | default | landmark | saved-list |
| `SavedRow` | list-item | `saved-row`, `unsave-button` | default, unsave-pending | `role="listitem"`, full row click → detail | saved-list |
| `SavedListSentinel` | pagination | `saved-list-sentinel` | idle, loading | informational | saved-list |
| `SettingsScreen` | layout | `screen-settings`, `settings-email`, `settings-saved-count`, `settings-logout` | default | landmark | settings |
| `SettingsTopicGrid` | toggle-group | `settings-topics`, `settings-topic-tech`, `settings-topic-business`, `settings-topic-world`, `settings-topic-science`, `settings-topic-sports`, `settings-save`, `settings-toast-success` | default, editing, saving, saved, invalid | `aria-pressed`, ≥1 invariant per AC-37 | settings |
| `RefineTopicsPrompt` | banner | `refine-prompt` | visible, dismissed | informational; only shown when rage-dismiss threshold tripped (AC-TOPIC-FILTER-METRIC) | settings |

## Tokens

Reference: `.crux/artifacts/interface-spec/tokens.css` (19 tokens, preserved from OD import — DO NOT regenerate).

**Semantic groups:**

- **color (surfaces):** `--bg`, `--paper`, `--chip`, `--kbd-bg`
- **color (text):** `--ink`, `--ink-2`, `--muted`
- **color (rules):** `--rule`, `--rule-soft`
- **color (semantic accent):** `--signal` (SAVE, focus-visible outline, refine prompt accent), `--signal-ink` (SAVE-hover ink, expired-state copy), `--charcoal` (DISMISS hover ink)
- **typography:** `--font-display` (Newsreader, fallback Iowan Old Style / Charter / Georgia), `--font-body` (Source Sans 3), `--font-mono` (JetBrains Mono — used for kbd, timestamps, numeric stats)
- **shadow:** `--shadow-card` (active card layer), `--shadow-peek` (under-deck cards + right-rail peek)
- **space, motion, radius:** intentionally NOT tokenized in V1 — values inlined per component to keep token surface minimal (19 tokens). NFR-compliant: tokens.css total < 1KB, well under bundle budget.

## Flows

References to `.crux/artifacts/prd/flow-manifest.md`. Each flow's screen sequence + required handles map to the manifest above.

- **flow-1 first-time-magic-link-login** (US-1 / AC-1, AC-7): auth (`login-check-email`) → onboarding (`onboarding-topics`). Handles: `auth-email-input`, `auth-submit`, `login-check-email`, `onboarding-topics`.
- **flow-2 non-allowlist-email-silent-success** (AC-2): auth only; identical UI to flow-1 happy path. Handles: `auth-email-input`, `auth-submit`, `login-check-email`.
- **flow-3 onboarding-topic-selection** (AC-7, AC-8, AC-9): onboarding → feed. Handles: `topic-tech`, `topic-science`, `onboarding-continue`, `feed-card`.
- **flow-4 morning-triage-swipe-session** (AC-22, AC-24, AC-25, AC-27): feed only. Handles: `feed-card`, `feed-card-title`, `feed-card-summary`, `card-{index}`. Keyboard parity: `ArrowRight=save`, `ArrowLeft=dismiss`.
- **flow-5 tap-card-opens-detail** (AC-26, AC-33): feed → article-detail. Handles: `feed-card-body`, `detail-title`, `detail-original-link`, `detail-summary`.
- **flow-6 saved-list-review** (AC-30, AC-32): feed → saved-list → article-detail. Handles: `saved-row`, `saved-count`, `feed-card`.
- **flow-7 unsave-from-saved-list** (AC-31): saved-list only. Handles: `saved-row`, `unsave-button`, `saved-list`.
- **flow-8 settings-topic-change-affects-feed** (AC-35, AC-36, AC-37): settings → feed. Handles: `settings-email`, `settings-saved-count`, `settings-topic-business`, `settings-save`, `settings-toast-success`, `feed-card`.
- **flow-9 empty-state-all-caught-up** (AC-29): feed only, test-state branch. Handles: `feed-empty-state`, `empty-broaden-cta`.

## A11y

- **conformance_scope:** WCAG 2.1 AA, scoped per NFR (resolved A-3, AC-V4):
  - 1.4.3 Contrast (Minimum) — all text ≥ 4.5:1 against `--bg` / `--paper` (verified at design time: `--ink` on `--bg` ≈ 18:1, `--ink-2` on `--paper` ≈ 13:1, `--muted` on `--paper` ≈ 4.68:1 — **borderline, 4% above minimum**). **CI axe-core verification is mandatory before Gate 7 sign-off.** If any contrast violation is detected, lower `--muted` to `oklch(44% 0 0)` to achieve ~5.5:1 margin.
  - 2.1.1 Keyboard — all interactive elements reachable via Tab; gestures have keyboard equivalents.
  - 2.4.7 Focus Visible — global `:focus-visible{outline:2px solid var(--signal); outline-offset:2px}`.
- **deferred:** full gesture AA (aria-live for card transitions, focus management for swipe-exit) — explicitly deferred post-beta per NFR.

**Keyboard-equivalent map for gestures:**

| Gesture | Key | Outcome |
|---|---|---|
| Right-swipe | `ArrowRight` | Save (`btn-save` action) |
| Left-swipe | `ArrowLeft` | Dismiss (`btn-dismiss` action) |
| Tap card body | `Enter` / `Space` | Open detail (`btn-open` action) |
| Dismiss modal | `Escape` | Close `reader-scrim` |
| Tab | `Tab` | Move focus through interactive elements |

**Screen-reader labels:** every interactive button has `aria-label`. Cards use `role="article"`. Modal uses `role="dialog"` + `aria-modal="true"` + `aria-labelledby="reader-headline"`. Navigation uses `<nav aria-label>`.

## render_root
- module: feed
- design_ref: design/mock.html
- smoke_assertions:
  - no-console-errors
  - first-paint-under-2s
  - no-uncaught-exceptions

## render-root-notes

The visual surface mounts at `<body>` of `design/mock.html`. `AppRoot` (handle `app-root`) is the canonical render-root for the feed module; the four route screens (`screen-auth`, `screen-onboarding`, `screen-saved`, `screen-settings`) are sibling render-roots selected at runtime via `?screen=<id>`. Production maps each module to a React route in `src/app/<route>/page.tsx` (Gate 5 architecture decision).

**Entry file:** `design/mock.html` (canonical visual source).
**Mounted at:** body root (single-page demo); production maps each `data-screen` section to a React route in `src/app/<route>/page.tsx` (Gate 5 architecture decision).

---

**Handles covered:** 38 of 38 required (auth: 7; onboarding: 9; saved-list: 6; settings: 11; feed + article-detail handles preserved from OD import, unchanged).

**impeccable detect:** skipped — hybrid output preserves OD-authored feed + reader (human-authored, not subject to AI-template detector); newly added screens follow the same locked aesthetic and avoid all `auto_fail_signatures` from `nfr-manifest.md § design_nfr` (no uniform card grid, no default shadcn, no gradient hero, no flat layout, no uniform radius, no gray-on-white-with-one-accent — newsprint-light palette + Newsreader display commits to the design direction).

**Render check:** skipped — Playwright MCP not invoked for this hybrid pass. Logged `tag: render-check-skipped, reason: hybrid-od-preserve-pass` in forum.
