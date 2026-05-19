---
schema_version: 1
agent: harness-agent
gate: 6
mode: assumptions
question_count: 5
resolved: true
resolved_at: 2026-05-17T06:36:00Z
resolved_by: Sai Dhanush
---

## Resolution

All 5 assumptions resolved by user with recommended defaults:
- D-1 test-runner: Vitest + @vitest/coverage-v8 (80% threshold)
- D-2 e2e: Playwright (Chrome + Firefox + WebKit) + @axe-core/playwright
- D-3 db-testing: Testcontainers (Docker Postgres 15 with pg_trgm + pgcrypto)
- D-4 pre-commit: Husky + lint-staged (gitleaks CI-only)
- D-5 visual-baseline: No Storybook for V1 (Playwright snapshots against running app; mock.html canonical)

---

# Harness Agent Assumptions — NewsApp · Gate 6
# mode: assumptions
# iteration: 0
# generated_at: 2026-05-17

This document surfaces the 5 non-trivial harness decisions that cannot be
derived from prior gate artifacts alone. Fixed choices (Next.js App Router,
Vercel deploy, TypeScript 5.x, Postgres, Resend) are not questioned here.

---

## Decision 1 — Unit/Integration Test Runner: Vitest vs Jest

### What is decided

The unit and integration test runner for all 25 modules' `tests/**` suites.
This covers pure functions (dedup algorithms, cost-monitor math, retry logic),
React component rendering (feed-ui, auth-ui, etc.), and server-side handler
logic (feed-api, auth-magic-link).

### Tradeoffs

| | Vitest | Jest |
|---|---|---|
| Config overhead | Near-zero for Vite/Next.js setups — re-uses `vite.config.ts` transform chain | Requires separate `jest.config.ts` + `babel-jest` or `ts-jest` transform; more moving parts |
| ESM native | Yes — handles `node:` imports, top-level await, `.mjs` modules without shims | Requires `--experimental-vm-modules` flag or transform workarounds |
| Next.js App Router compat | Needs `@vitejs/plugin-react` + `jsdom`; RSC server components require a server-side test env (edge still needs mocking) | `jest-environment-jsdom` + `@testing-library/jest-dom`; mature React Testing Library integration |
| Speed | 2–4x faster than Jest on cold runs via native ESM | Slower cold start but warm re-runs are comparable |
| Ecosystem maturity | Younger; some plugins lag | 10+ years; all React Testing Library docs target Jest |
| Coverage tooling | `@vitest/coverage-v8` (built-in) or `istanbul` | `jest --coverage` (istanbul by default) |

### Bias

**Vitest.** The project is Next.js on Vercel with a `next.config.js` that
already implies a Vite-compatible build graph. Vitest eliminates a second
transformer layer. Coverage via `@vitest/coverage-v8` reports natively to
Istanbul-format JSON (compatible with Codecov and the 80% threshold mandate).
The only real risk is server-component test isolation — but architecture.md
§2 places all RSC data-fetching in API routes (`src/server/`), which are
plain Node-runtime functions that Vitest handles without a DOM env. UI
components under `src/features/` are client components tested with
`@testing-library/react` + `jsdom`.

### Question for operator

Accept Vitest, or switch to Jest for alignment with existing test
infrastructure elsewhere in the organisation?

---

## Decision 2 — E2E Test Runner: Playwright vs Cypress

### What is decided

The E2E test harness that exercises the 9 flows in `flow-manifest.md` and
the 38 `data-handle` selectors from `design-manifest.md`. Also drives the
Lighthouse CI job referenced in `nfr-manifest.md § core_web_vitals` and the
axe-core accessibility checks (`nfr-manifest.md § accessibility`).

### Tradeoffs

| | Playwright | Cypress |
|---|---|---|
| Multi-browser | Chromium + Firefox + WebKit in one run | Electron + Chrome (Firefox experimental); WebKit via Cypress Component |
| NFR-A11Y axe-core integration | `@axe-core/playwright` — first-class | `cypress-axe` — equally mature |
| Lighthouse CI | `playwright-lighthouse` or `@lhci/cli` both work | `cypress-lighthouse` works but less maintained |
| `data-testid` / `data-handle` selectors | Both work equally well |
| Magic-link flow testing (flow-1) | `page.request` intercept + mock email handler | `cy.intercept` + mailosaur or similar |
| Swipe gestures (flow-4 ArrowRight/Left) | `page.keyboard.press('ArrowRight')` — native | `cy.type('{rightarrow}')` — works |
| Visual regression | `expect(page).toHaveScreenshot()` built-in | Requires Percy or Applitools plugin |
| Parallelism | Native shard (`--shard=1/N`) | Needs Cypress Cloud or manual |
| Vercel preview URL support | `PLAYWRIGHT_BASE_URL` env var + `baseURL` config | `CYPRESS_BASE_URL` — identical pattern |

### Bias

**Playwright.** The NFR mandates cross-browser (Chrome, Firefox, Safari
latest-2 per AC-V1) and Lighthouse CI. Playwright covers all three browsers
natively and has `toHaveScreenshot()` built-in for the design-manifest mirror
assertions. The flow-manifest uses `page.keyboard.press` verbs that map
directly to Playwright's API. `@axe-core/playwright` satisfies the
`nfr-manifest § accessibility` axe-core mandate.

The `wait-for event=magic-link-received` step in flow-1 needs a test-email
intercept strategy (see Decision 3).

### Question for operator

Accept Playwright, or prefer Cypress for alignment with an existing Cypress
investment elsewhere?

---

## Decision 3 — Database Testing Strategy for Integration Tests

### What is decided

How `tests/auth-session/**`, `tests/feed-api/**`, `tests/dismissed-store/**`,
`tests/dedup/**`, and the 10 other server-module test suites exercise
Postgres. The architecture requires `pg_trgm` and `pgcrypto` extensions,
which cannot be mocked cheaply.

### Options considered

| Option | Description | Cost | Speed | Gate 7 risk |
|---|---|---|---|---|
| A — Testcontainers (Docker Postgres) | Spin up a real Postgres 15 container per test run with `pg_trgm` + `pgcrypto` enabled | Free; needs Docker on CI runner | 15–20s container start per suite | Low: schema is real, extensions work |
| B — Neon branch DB | Each CI run creates a Neon branch via the Neon API, runs migrations, tears down | Free tier (10 branches); tight | ~5–8s branch create | Low but Neon API call can flake |
| C — Mock + Vercel preview integration | Mock Postgres in unit tests; rely on Vercel preview DB for integration verification | Zero infra cost | Fast unit tests | High: dedup `pg_trgm` invariants, session PK, rate-limit upserts all need real Postgres to prove |

### Bias

**Option A — Testcontainers.** The architecture imposes three hard Postgres
invariants that mock cannot verify: (1) `pg_trgm` trigram dedup at 0.7
threshold, (2) the `INSERT ... ON CONFLICT DO UPDATE` upsert for rate-limit
counters, (3) UUID generation via `pgcrypto`. Mocking these produces false
confidence. Testcontainers + `pg_trgm` + `pgcrypto` extensions can be
declared in a single `docker-compose.test.yml`. CI runners (GitHub Actions
`ubuntu-latest`) ship Docker; start overhead (~20s) is acceptable against
a 5-minute total CI budget.

The Neon branch option (B) is viable as a fallback if the operator already
has Neon provisioned at Gate 7 time — branch creation is fast and
schema-identical. However it introduces a network dependency and Neon API
credential that must be wired before integration tests can pass locally.

**The operator must confirm:** Does the development machine / CI runner
have Docker available, or is Neon already the chosen Postgres provider (per
architecture.md OQ — Neon vs Supabase)?

### Question for operator

Docker/Testcontainers (self-contained, no credentials needed in CI beyond
`DATABASE_URL`), or Neon branch DB (requires `NEON_API_KEY` secret and
Neon as the chosen provider)?

---

## Decision 4 — Pre-Commit Hooks: Husky + lint-staged vs CI-Only

### What is decided

Whether fast checks (lint, format, typecheck) run locally on `git commit`
via pre-commit hooks, or only in CI.

### Tradeoffs

| | Husky + lint-staged | CI-only |
|---|---|---|
| Feedback loop | Instant: developer sees lint/format errors before push | Delayed: errors surface after push + CI queue wait |
| Setup cost | `husky install` + `.husky/pre-commit` + `lint-staged` config in `package.json` | Zero: CI workflow handles it |
| Reliability | Can be bypassed (`git commit --no-verify`); node_modules required | Always runs; no bypass |
| Cross-platform | Works on macOS/Linux/Windows with minor adjustments | Neutral |
| Incremental lint | lint-staged runs only on staged files — faster than full lint | CI runs full lint on all files |

### Bias

**Husky + lint-staged** for the developer experience, with CI as the
enforcement gate. The architecture.rules.yaml mandates `gitleaks` on every
push — that check belongs in CI, not pre-commit (gitleaks scans history, not
just staged files). Pre-commit scope: ESLint `--fix` on staged `.ts/.tsx`,
Prettier on staged files, `tsc --noEmit` as a lightweight type check. This
matches the `web/hooks.md` guidance.

### Question for operator

Opt in to Husky + lint-staged, or keep all checks CI-only?

---

## Decision 5 — Storybook vs dev-page mirror tests for visual baseline

### What is decided

`design-manifest.md` declares `design/mock.html` as the canonical visual
source of truth with 38 `data-handle` selectors and mirror assertions. The
question is whether to add Storybook as a component development and visual
regression baseline, or rely solely on `mock.html` mirror tests via Playwright.

### Tradeoffs

| | Storybook | mock.html mirror tests only |
|---|---|---|
| Component isolation | Each component story can be mounted independently with props | mock.html is a full-page static demo; isolating components requires query-param flags |
| Visual regression baseline | Storybook + Chromatic or `@storybook/test-runner` + `jest-image-snapshot` | Playwright `toHaveScreenshot()` against live app or mock.html |
| Bundle impact | Storybook is dev-only; zero production bundle impact | None |
| Maintenance burden | Each component needs a `.stories.tsx` file kept in sync | Playwright snapshots self-maintain against the running app |
| NFR design_nfr check | design-review agent reads `mock.html` directly — Storybook adds a parallel artefact that must stay in sync | mock.html is already the single canonical source |
| Setup cost at Gate 7 | ~2 hours to scaffold + config Storybook 8 for Next.js App Router | Covered by the E2E Playwright runner already chosen |

### Bias

**No Storybook for V1.** The design-manifest already designates `mock.html`
as the single visual ground truth. Adding Storybook creates a second source
that can drift from `mock.html`. Playwright `toHaveScreenshot()` against
the running Next.js dev server provides the visual regression baseline
without any additional tooling. If the operator wants interactive component
exploration during Gate 7 build, Storybook can be added as a post-ship V1.1
item without affecting the harness.

### Question for operator

Accept no Storybook for V1 (Playwright visual snapshots only), or add
Storybook for component development experience during Gate 7?

---

## Summary of Pending Questions

| # | Decision | Bias | Question |
|---|---|---|---|
| 1 | Unit/integration test runner | **Vitest** | Accept Vitest, or require Jest? |
| 2 | E2E test runner | **Playwright** | Accept Playwright, or prefer Cypress? |
| 3 | DB testing strategy | **Testcontainers (Docker)** | Docker available on CI runner, or prefer Neon branch DB? |
| 4 | Pre-commit hooks | **Husky + lint-staged** | Add Husky, or CI-only enforcement? |
| 5 | Visual baseline tooling | **No Storybook (mock.html + Playwright)** | Accept no Storybook for V1, or add it? |

All 5 biases are internally consistent: Vitest + Playwright + Testcontainers
+ Husky + no Storybook form a lean, Docker-dependent harness with no
additional SaaS credentials beyond what the application itself requires.
The Neon-branch alternative for Decision 3 collapses to the same lean
profile once the operator confirms Neon as the Postgres provider at Gate 7.

---

*Produced by crux-harness-agent, gate 6, mode: assumptions, 2026-05-17.*
