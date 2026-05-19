# Harness

## Stack realization

- language: TypeScript 5.x strict mode
- framework: Next.js 14 App Router
- package_manager: pnpm
- test_framework: Vitest 2 + @vitest/coverage-v8 (80% threshold) + Playwright 1.49 (chromium, firefox, webkit)
- accessibility_testing: @axe-core/playwright (wcag2a + wcag2aa)
- lint_format: ESLint 9 (flat config, typescript-eslint + react + jsx-a11y) + Prettier 3
- typecheck: tsc --noEmit (tsconfig strict: true)
- build_command: next build

## CI

- provider: GitHub Actions
- workflow: .github/workflows/ci.yml
- jobs: install → [lint, typecheck] (parallel) → test → build → e2e
- secret_scan: gitleaks-action (runs at job start, separate job)
- postgres_service: postgres:15-alpine with pg_trgm + pgcrypto enabled in test + e2e jobs

## Modules scaffolded (25)

### Shell layer (2)
- app-shell: src/app/layout.tsx, src/app/page.tsx, src/app/_components/
- routing: src/app/feed/, src/app/saved/, src/app/article/[id]/, src/app/settings/, src/app/onboarding/, src/app/login/, src/app/auth/verify/, src/lib/routing/guards.ts

### Leaf-UI screens (6)
- feed-ui: src/features/feed/
- article-detail-ui: src/features/article-detail/
- saved-list-ui: src/features/saved/
- settings-ui: src/features/settings/
- auth-ui: src/features/auth/
- onboarding-ui: src/features/onboarding/

### Domain services (5)
- auth-magic-link: src/server/auth/magic-link/, src/server/api/auth/
- auth-session: src/server/auth/session/, src/server/middleware/session.ts, scripts/invite.ts
- feed-api: src/server/api/feed/, src/server/api/events/
- saved-api: src/server/api/saved/
- ingestion-scheduler: src/server/ingestion/scheduler/, src/server/ingestion/circuit-breaker.ts

### State-owners (5)
- user-prefs: src/server/prefs/, src/server/api/prefs/
- saved-store: src/server/stores/saved/
- dismissed-store: src/server/stores/dismissed/
- cost-monitor: src/server/cost-monitor/
- (auth-session also counted above as state-owner)

### Adapters (5)
- ingestion-newsapi: src/server/ingestion/adapters/newsapi/
- ingestion-gdelt: src/server/ingestion/adapters/gdelt/
- ingestion-rss: src/server/ingestion/adapters/rss/
- email-delivery: src/server/lib/email/
- rate-limiter: src/server/lib/rate-limiter/

### Algorithm-core (1)
- dedup: src/server/dedup/ (canonicalize.ts, trigram.ts)

### Library (1)
- design-tokens: src/styles/tokens.css, design/mock.html

## Secrets

- pattern: env-var-only (architecture.rules.yaml §secrets, standard policy)
- files:
  - .env.example (committed — placeholder values only)
  - .env.local (gitignored — real values, never committed)
- required_vars: DATABASE_URL, ANTHROPIC_API_KEY, NEWSAPI_KEY, RESEND_API_KEY, MAGIC_LINK_SIGNING_SECRET, SESSION_COOKIE_SECRET, ALERT_EMAIL, CRON_SECRET
- ci_secret_refs: GitHub Actions encrypted secrets (${{ secrets.* }})
- enforcement: gitleaks CI job + .gitleaks.toml custom rules

## Architecture rule enforcement

- read_path_isolation: ESLint no-restricted-imports blocks @anthropic-ai/* in all paths except src/server/summarizer/**
- shared_types_frozen: src/shared-types/** declared in tsconfig paths; AppError base class + all error subclasses scaffolded
- state_mutation: module skeleton comments note sole-writer ownership; enforced at Gate 7 build review
- routing_owner: app-shell owns src/app/layout.tsx + root redirect; routing module owns all page.tsx files
- communication: no event-bus or redis-pubsub patterns introduced; direct-call pattern only
- secrets: no secrets in any src/**, tests/**, design/** file; gitleaks blocks commits

## Cron

- /api/cron/ingest: 0 0,6,12,18 * * * (4x daily)
- /api/cron/cleanup-sessions: 0 3 * * 0 (weekly Sunday, V2 placeholder)
- auth: CRON_SECRET bearer token checked in route handler

## Open items

- @testing-library/jest-dom is listed in tests/setup.ts but not in package.json devDependencies — Gate 7 code-builder must add it or remove the import if unused
- Playwright E2E job in CI downloads build artifact from the build job; the artifact path assumes standard .next output — verify no output directory remapping in next.config.ts
- vitest coverage thresholds will fail until Gate 7 adds real implementation; CI test job should be expected to pass with the two scaffold tests provided (errors + design-tokens), which are scoped to exclude app/ from coverage
