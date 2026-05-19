# Architecture — NewsApp · Gate 5

schema: docs/MANIFEST-SCHEMAS.md#architecture
posture: greenfield
surface: visual (web)
architecture_mode: assisted
gate: 5
generated_at: 2026-05-17
inputs:
  - .crux/intent.json
  - .crux/artifacts/prd/prd.md
  - .crux/artifacts/modules/modules.contract.yaml (25 modules)
  - .crux/artifacts/nfr/nfr-manifest.md
  - .crux/artifacts/interface-spec/design-manifest.md
  - .crux/artifacts/requirements/requirements.md

---

## 1. Overview / Runtime Topology

NewsApp is a single-deploy Next.js application (App Router, TypeScript,
React 18) hosted on Vercel, backed by a managed Postgres instance
(Neon or Supabase — choice deferred to operator at Gate 7
provisioning; both are pin-compatible with the schema).

The runtime is composed of four execution surfaces inside one
Next.js project:

1. **UI pages (React Server / Client Components)** — the six
   leaf-UI screens declared in `modules.contract.yaml`
   (`/feed`, `/saved`, `/article/[id]`, `/settings`, `/onboarding`,
   `/login`, `/auth/verify`). Rendered via React on Vercel's
   Edge/Node runtime.
2. **REST API routes (`src/app/api/**`)** — synchronous Node-runtime
   handlers grouped into four route trees: `feed/`, `saved/`, `auth/`,
   `prefs/`. Plus `events/` for analytics. Authenticated via the
   session cookie issued by `auth-magic-link`.
3. **Cron functions (`src/app/api/cron/**`)** — invoked by Vercel
   Cron 4× / day (00:00, 06:00, 12:00, 18:00 UTC). One handler:
   `/api/cron/ingest`, which executes `ingestion-scheduler.runScheduledBatch`.
4. **Static assets** — design tokens, fonts, mock.html (used by
   harness mirror tests).

There is **no separate worker tier and no message queue**. Per ADR-005
the cron-triggered serverless function IS the queue: 4 invocations/day,
each running a per-source batch with per-source isolation. The job
window (10-minute max per NFR-PERF-4) fits comfortably inside Vercel's
maxDuration cap (300s for cron functions on Pro plan).

### Request flow (read path, NFR-PERF-3 zero LLM calls)

```
Browser
  └─→ /feed (RSC page, fetches initial 10 candidates via direct DB
            query in server component using session cookie)
        └─→ /api/feed/candidates?cursor=... (subsequent prefetch
                                            batches of 10)
              └─→ feed-api.fetchCandidates
                    ├─→ auth-session.readSession (Postgres: sessions)
                    ├─→ user-prefs (Postgres: users.topics)
                    ├─→ saved-store.getSavedIds (Postgres: saved)
                    └─→ articles SELECT with LEFT JOIN dismissed exclusion (Postgres: articles + dismissed)
```

No call path from a read handler reaches Anthropic / the summarizer.
This is enforced by the integration test referenced in NFR-PERF-3.

### Dismiss-undo flow (server-first model with 5s grace period)

```
User swipes left (dismiss gesture)
  ├─→ Client sends POST /api/dismiss { articleId }
  │     └─→ Server inserts row into dismissed table with dismissed_at = NOW()
  │     └─→ Server returns 201 + dismissId
  ├─→ Client shows "Dismissed" toast with undo button (5-second timer)
  └─→ If user clicks undo before 5s expire:
        └─→ Client sends POST /api/dismiss/undo { articleId }
              └─→ Server checks: if (now() - dismissed_at > 5s) return 409 Conflict
              └─→ Otherwise delete the dismissed row
              └─→ Return 204
  └─→ If user closes tab before clicking undo:
        └─→ Dismiss is already committed to DB (survives tab close)
```

The 5-second grace period is enforced server-side. Client undo requests with `request_time - dismissed_at > 5s` are rejected with 409 Conflict.



### Ingestion flow (write path, async-from-user perspective)

```
Vercel Cron (4×/day) ─→ POST /api/cron/ingest
                          └─→ ingestion-scheduler.runScheduledBatch
                                ├─ parallel: ingestion-newsapi.fetchBatch
                                ├─ parallel: ingestion-gdelt.fetchBatch
                                ├─ parallel: ingestion-rss.fetchBatch
                                ├─ dedup.dedupByUrl + dedupByTrgm
                                │    └─ Postgres pg_trgm extension
                                ├─ for each new article: summarizer.summarizeArticle
                                │    ├─ cost-monitor.checkBudget (hard-stop at $25/day)
                                │    └─ Anthropic Claude Haiku (synchronous call, w/ retry)
                                └─ cost-monitor.recordSpend
```

Per-source fault isolation (NFR-REL-1): each source's `fetchBatch` runs
in a separate try/catch; one source's failure cannot abort the others.

## 2. Component Layout — 25 Modules → Deploy Units

All 25 modules live in **one Vercel deployment**. Module boundaries
are enforced by directory ownership (`owned_paths` in
`modules.contract.yaml`) and Sprint 22's state-mutation rule
(only owner module may mutate owned state — see
`architecture.rules.yaml`).

| Vercel surface | Modules | Runtime |
|---|---|---|
| **Next.js pages** (RSC + client) | `app-shell`, `routing`, `feed-ui`, `article-detail-ui`, `saved-list-ui`, `settings-ui`, `auth-ui`, `onboarding-ui`, `design-tokens` | Edge+Node (Node for RSC fetching sessions; Edge OK for static shells) |
| **API routes** `/api/feed/*` | `feed-api`, depends-on: `auth-session`, `user-prefs`, `saved-store`, `dismissed-store`, `rate-limiter` | Node runtime |
| **API routes** `/api/dismiss` | `dismissed-store`, `feed-api` | Node runtime |
| **API routes** `/api/dismiss/undo` | `dismissed-store` | Node runtime |
| **API routes** `/api/saved/*` | `saved-api`, depends-on: `auth-session`, `saved-store` | Node |
| **API routes** `/api/auth/*` (request, verify, logout) | `auth-magic-link`, `auth-session`, depends-on: `email-delivery`, `rate-limiter` | Node |
| **API routes** `/api/prefs/*` | `user-prefs` | Node |
| **API routes** `/api/events/*` | `feed-api` (rage-dismiss + analytics) | Node |
| **Cron function** `/api/cron/ingest` | `ingestion-scheduler`, `ingestion-newsapi`, `ingestion-gdelt`, `ingestion-rss`, `dedup`, `summarizer`, `cost-monitor`, `email-delivery` | Node (300s cap) |
| **Health** `/api/health` | inline handler reading `ingest_runs.last_finished_at` | Edge |

`rate-limiter` is invoked from auth + feed API routes and uses a
Postgres-backed counter (ADR-007, no Redis).

## 3. Data Stores

**Single Postgres instance.** Managed service (Neon or Supabase).
Extensions required: `pg_trgm` (dedup invariant, see modules.contract
dedup module), `pgcrypto` (UUID + magic-link token hashing).

### Schema seed (table-by-state-owner)

| Owner module | Tables | Key columns |
|---|---|---|
| `auth-session` | `sessions`, `users` | sessions(id uuid PK, user_id uuid FK, token_hash, expires_at, created_at); users(id uuid PK, email UNIQUE, last_login_at, onboarded_at) — V1: no last_seen_at / ip_hash |
| `auth-magic-link` | `magic_link_tokens` | token_hash PK, user_id FK, issued_at, expires_at, used_at |
| `user-prefs` | (extends) `users.topics jsonb`, `users.onboarded_at` | jsonb (not text[]) — G7A normalization. |
| `db/000_articles` (shared) | `articles` | id uuid PK, url, canonical_url (NOT UNIQUE — dedup flags post-insert), title, body_excerpt, published_at, source, topic, raw_source, additional_sources text[], dedup_status, summary, summary_failed, summary_failed_reason |
| `saved-store` | `saved_articles` | (user_id uuid, article_id uuid) PK, saved_at; FK→articles(id), FK→users(id) |
| `dismissed-store` | `dismissed_articles` | (user_id uuid, article_id uuid) PK, dismissed_at; FK→articles(id), FK→users(id) |
| `dedup` | `dedup_url_hits`, `dedup_trgm_hits` | canonical_id uuid FK→articles(id), detected_at; trigram GIN index on `articles.title` |
| `feed-api` | `swipe_events` | (user_id uuid, article_id uuid FK→articles(id), delta_ms int, rage_dismiss bool, created_at) — V1 simplified from event_type enum |
| `ingestion-scheduler` | `ingest_runs`, `newsapi_daily_counter` | run_id PK, started_at, finished_at, status, per_source_status jsonb |
| `cost-monitor` | `claude_spend_daily` | date PK, total_usd numeric(10,4), articles_summarized int |
| `rate-limiter` | `rate_limit_counters` | (key text, window_started_at) PK, count int |

### Indexes (performance-critical)

- `articles (published_at DESC) WHERE summary_failed=false` — feed query
- `articles USING gin (title gin_trgm_ops)` — dedup
- `articles (canonical_url)` — URL dedup lookup
- `saved_articles (user_id, saved_at DESC, article_id DESC)` — saved list page
- `dismissed_articles (user_id, article_id)` PK — undo-within-grace lookup + feed exclusion
- `swipe_events (user_id)` and `(article_id)` — analytics scans
- `sessions (expires_at)` — session sweeper (full index; partial-with-now() predicate would be non-immutable and Postgres rejects it)

### Feed query pattern (dismissed exclusion)

Instead of loading all dismissed IDs into memory and using `NOT IN (...)`, the feed query uses a LEFT JOIN exclusion pattern:

```sql
-- Illustrative shape only. Canonical implementation lives in
-- src/server/api/feed/index.ts (buildFeedQuery + applyPaginationToQuery).
SELECT a.* FROM articles a
LEFT JOIN dismissed_articles da ON da.article_id = a.id AND da.user_id = $1
LEFT JOIN saved_articles     sa ON sa.article_id = a.id AND sa.user_id = $1
WHERE a.topic = ANY($2::text[])
  AND a.dedup_status = 'canonical'
  AND a.summary_failed = false
  AND da.article_id IS NULL
  AND sa.article_id IS NULL
ORDER BY a.published_at DESC
LIMIT $limit
```

This pattern lets PostgreSQL use the `dismissed_articles (user_id, article_id)` PK index to efficiently exclude dismissed articles even at large scales (1000+ dismissed articles per user).

### §change-log — G7A normalization (2026-05-18)

The schema-name drift between this document (written at Gate 5) and the
G7A reference-slice implementation was reconciled in favor of the
implementation, since 6 modules had already converged on it:

- `saved` table → `saved_articles` (Postgres-convention plural)
- `dismissed` table → `dismissed_articles`
- `url_canonical` column → `canonical_url`
- `users.topics text[]` → `users.topics jsonb` (better fit for arrays of typed unions; user-prefs already chose jsonb)
- `articles.canonical_url` is **not UNIQUE** — dedup flags duplicates post-insert via `dedup_status`; UNIQUE would force reject-at-insert and break dedup's flag-after-insert pattern.
- `swipe_events` lost the `event_type` enum for V1 — only `rage_dismiss` boolean + `delta_ms` are written. Open/save/dismiss events live in their own tables (saved_articles, dismissed_articles). Reinstate event_type when refine-topics analytics ships post-V1.
- `articles` table promoted from "owned by dedup (which ALTERed it ambiently)" to a **shared base migration** at `src/server/db/migrations/000_articles.sql`. Every reader (saved/dismissed/dedup/feed/summarizer) now has an explicit FK target.
- Article IDs are `uuid` everywhere (no `text` fork). The `text_eq_uuid` operator workaround in dedup's pre-G7A migration was deleted.

### Backups (NFR-REL-3, closes OQ-2 backup verification)

Managed-Postgres provider (Neon or Supabase) supplies daily logical
backups with 7-day retention out of the box. Verification: monthly
restore drill into a scratch database, logged in ops runbook.

## 4. Cross-Cutting Concerns

### 4.1 Auth & sessions

Magic-link flow per FR-AUTH-1..3:
- `POST /api/auth/request` → `auth-magic-link.requestMagicLink` → issue
  128-bit random token, store SHA-256 hash with 30-min TTL, send via
  `email-delivery` (Resend, ADR-008).
- `POST /api/auth/verify?token=...` → `consumeToken` → `auth-session.createSession` → set http-only Secure SameSite=Lax cookie (30-day lifetime).
- Session middleware (`src/server/middleware/session.ts`) attaches
  `session.user.id` to every authenticated request.

### 4.2 Rate-limiting (NFR-SEC `rate_limiting`)

Postgres-backed token bucket via `rate_limit_counters` table.
- `/api/auth/request`: ≤ 5/hour/email.
- `/api/feed/*`, `/api/saved/*`, `/api/events/*`: ≤ 60/min/user.

Implementation: row-level `INSERT ... ON CONFLICT DO UPDATE` with
window-bucket key (e.g. `key = "user:{userId}:feed:202605170610"` for
per-minute windows). The hot path is one indexed upsert. Across
serverless invocations Postgres is the single source of truth, so no
Redis is needed (ADR-007).

**CSRF mitigation:** SameSite=Lax on the session cookie blocks cross-site form-POST attacks from third-party origins; no additional CSRF token is provisioned for V1.

### 4.3 Cost monitor (NFR-COST-1, AC-COST)

`cost-monitor` persists rolling daily Claude spend. The summarizer
calls `checkBudget` before every Claude invocation; at $25/day it
short-circuits, emits a structured `daily-cost-hard-stop` event, and
sends an operator alert via `email-delivery`. Soft warning at $20/day.

### 4.4 Observability (closes OQ-2 apm/alerting/uptime)

- **Logging:** JSON to stdout per NFR observability section. Vercel's
  log drain forwards to **Vercel Logs** (built-in; 1-day retention on
  Hobby, 30-day on Pro). Adequate for private beta.
- **APM / metrics:** Vercel Analytics + Vercel Speed Insights cover
  Core Web Vitals (LCP/INP/CLS/FCP/TBT) automatically. Custom metrics
  (ingestion duration, feed latency, dedup hits) are emitted as
  structured log records — queryable in Vercel Logs.
- **Uptime monitor:** **Better Stack** (free tier, 10 monitors,
  3-min poll). Pings `/api/health` every 60 s, alerts via email
  on 5-min consecutive failure. Replaces NFR `uptime_monitor_tool` TBD.
- **Alerting platform:** Better Stack handles uptime alerts; cost +
  ingestion alerts go through `email-delivery` (Resend) to
  `ALERT_EMAIL` env var. Replaces NFR `alerting_platform` TBD.
- **Backup verification:** Provider dashboard (Neon/Supabase) +
  monthly manual restore drill logged in ops runbook. Replaces NFR
  `backup_verification` TBD.
- **PII redaction (CRITICAL):** A logging middleware
  (`src/server/lib/logger.ts`) replaces any field matching
  `user.email` with the user UUID before write. Integration test asserts
  no `@`-containing string appears in log output for auth + rate-limit
  flows (NFR pii_redaction check).

### 4.5 Secrets & Security Headers

Env-var-only (NFR-SEC `secret_handling`). Stored in Vercel project
env vars, encrypted at rest by the platform. HSTS enforced via Vercel edge (default Strict-Transport-Security: max-age=63072000; includeSubDomains; preload).

The following env vars are required:
- `DATABASE_URL` — Postgres connection string
- `ANTHROPIC_API_KEY` — Claude Haiku
- `NEWSAPI_KEY` — NewsAPI free tier
- `RESEND_API_KEY` — email vendor
- `MAGIC_LINK_SIGNING_SECRET` — HMAC for token hashing
- `SESSION_COOKIE_SECRET` — HMAC for cookie integrity
- `ALERT_EMAIL` — operator notification target
- `CRON_SECRET` — required header on `/api/cron/ingest` to reject
  unauthenticated callers (Vercel injects this on cron invocations).

**Forbidden locations** (enforced by `architecture.rules.yaml`):
secrets MUST NOT appear in `src/**` or `tests/**`. CI runs `gitleaks`
on every push.

### 4.5a Security Headers & Content Policy

**Content Security Policy (CSP)** is configured via `next.config.js` `async headers()` to enforce a strict nonce-based script policy. The CSP includes:
- `script-src 'nonce-{RANDOM}'` for inline scripts (generated per request)
- `style-src 'self'` for stylesheets
- `img-src 'self' data: https:` for images
- `frame-src 'none'` to block iframe injection
- `object-src 'none'` to block plugins
- `base-uri 'self'` to prevent base tag hijacking

**Article body rendering:** The `article-detail-ui` module renders article body excerpts as plain text only. HTML rendering is disabled (no `dangerouslySetInnerHTML`). This eliminates XSS surface for embedded article content from external sources. Full article access is via outbound link to source (`rel="noopener noreferrer"`).

**Additional security headers:**
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`

All configured at the Next.js edge via the `headers()` array in `next.config.js`.

### 4.6 Threat model (closes NFR `threat_model` TBD)

STRIDE-lite for the private-beta surface:

| Threat | Surface | Mitigation |
|---|---|---|
| Spoofing (auth bypass) | magic-link verify | 128-bit token, SHA-256 stored, single-use, 30-min TTL, rate-limited |
| Tampering (session) | session cookie | HMAC-signed (`SESSION_COOKIE_SECRET`), http-only, Secure, SameSite=Lax |
| Repudiation | swipe events | server-side `swipe_events` log keyed on session-derived user_id |
| Information disclosure (PII) | logs | email redaction middleware; users.email scoped to backend only |
| Denial of service | feed/auth endpoints | rate-limiter (5/hr email, 60/min/user); Vercel's edge-level WAF |
| Elevation of privilege | feed/saved API | every query enforces `WHERE user_id = session.user_id` |
| Cron abuse | `/api/cron/ingest` | `CRON_SECRET` header check; Vercel cron only |
| External link injection | article URLs | `rel="noopener noreferrer"` + URL canonicalization in dedup |

Full threat-model walkthrough deferred to ops runbook at Gate 8.

### 4.7 Admin Tooling

**User allowlist script (`scripts/invite.ts`):** For private-beta user onboarding, the operator invokes an offline CLI script to add email addresses to the `users` allowlist before they can request a magic link. The script is owned by the `auth-session` module.

```
pnpm invite <email> <email>...
```

Reads `DATABASE_URL` from environment. Inserts rows into the `users` table with `id = gen_random_uuid()` and the provided email. Rejects if email already exists. Output logs success/failure per email.

Magic-link `requestMagicLink` checks `allowlist_status` (or presence in `users` table) and silently succeeds for non-allowlisted users per AC-2 (users not on allowlist see email sent message but the token is never issued). This allows operator to silently prepare the allowlist before beta launch without user-facing error messages.

### 4.8 Error handling

Base class `AppError extends Error` with `code`, `httpStatus`,
`userMessage`. All thrown errors in `src/server/**` MUST extend
`AppError` (rule enforced in `architecture.rules.yaml`). API route
wrappers convert unknown errors to 500 + structured log.

## 5. ADRs

### ADR-001: TypeScript + React frontend stack

- **Status**: accepted (forced)
- **Date**: 2026-05-17
- **Context**: `intent.json` declared `stack: typescript, framework: react`; design-manifest authored 6 leaf-UI screens in React component vocabulary; 25-module decomposition embeds React idioms (hooks, RSC, `data-handle` selectors).
- **Decision**: TypeScript 5.x + React 18 + Next.js App Router.
- **Consequences**: positive — single-language stack (TS server + client), strong typing across module seams; negative — Next.js opinionated, vendor coupling to Vercel; neutral — bundle budget (200KB gz feed page, NFR-PERF) is tight but achievable.
- **Alternatives rejected**: Remix (smaller community), SvelteKit (forces stack switch incompatible with intent).
- **Sources**: `intent.json` (line 13-14), `design-manifest.md` § screens, `Skill(architecture-decision-records)`.

### ADR-002: PostgreSQL as the only persistent store

- **Status**: accepted (forced)
- **Date**: 2026-05-17
- **Context**: 5 state-owner modules + the dedup module declare `pg_trgm`-based fuzzy match as an invariant. Sessions, saved/dismissed, swipe_events, articles, ingestion runs, cost ledger all have well-defined relational shape with cross-table queries.
- **Decision**: PostgreSQL 15+ as the single source of truth.
- **Consequences**: positive — transactional integrity for save/unsave/dismiss flows; `pg_trgm` natively supports the dedup invariant; one backup story. Negative — Postgres-as-rate-limiter is hotter than Redis-as-rate-limiter (mitigated by indexed upserts on small counter table). Neutral — managed-Postgres pricing predictable at private-beta scale.
- **Alternatives rejected**: MongoDB (no relational join story for swipe-events analytics + can't run pg_trgm); SQLite (Vercel serverless filesystem is ephemeral); DynamoDB (wrong shape for joins, no native trigram).
- **Sources**: `modules.contract.yaml` § dedup invariants, `Skill(postgres-patterns)`, `Skill(database-migrations)`.

### ADR-003: Vercel + managed Postgres (Neon or Supabase) hosting

- **Status**: accepted (resolved via Sprint 8b assisted loop)
- **Date**: 2026-05-17
- **Context**: Private-beta news aggregator with 4×/day batch ingest, magic-link auth, ~500 articles/day. Operator wants minimal ops surface and the 5 NFR `tbd_fields` (uptime monitor, APM, alerting, backup verification) closed without separately provisioning each.
- **Decision**: Deploy to Vercel (Pro plan recommended for 300s cron cap and 30-day log retention); Postgres on Neon or Supabase (final pick deferred to Gate 7 provisioning — both are pin-compatible; selection driven by free-tier limits at that time).
- **Consequences**: positive — closes 4 of 5 NFR `tbd_fields` via Vercel Analytics (APM, Core Web Vitals), Vercel Logs (structured logs), provider-managed backups (NFR-REL-3), and Vercel Cron (NFR-PERF-4 cadence). Single deploy unit; preview deploys per PR. Negative — vendor lock-in to Vercel; cold-start latency on cron functions (acceptable for batch). Neutral — cost predictable: Vercel Pro $20/mo + Neon $0-19/mo at beta scale.
- **Alternatives rejected**: Fly.io + Fly Postgres (more ops, no built-in cron); AWS (Lambda + RDS + EventBridge + CloudWatch — too many moving parts for private beta); Render.com (weaker observability story).
- **Sources**: NFR-manifest `tbd_fields`, Sprint 8b loop resolution, `Skill(architecture-decision-records)`. **Source: user (Sprint 8b assisted loop).**

### ADR-004: Next.js monorepo with pages + API routes + cron functions

- **Status**: accepted (resolved via Sprint 8b assisted loop)
- **Date**: 2026-05-17
- **Context**: 25 modules; 6 leaf-UI screens; 4 service modules; 5 state-owner modules. Operator wants single deploy, single repo, single CI lane.
- **Decision**: Single Next.js (App Router) project. 6 UI pages + 4 API route groups (`feed/`, `saved/`, `auth/`, `prefs/`, `events/`) + 1 cron handler. All 25 modules live under `src/` with the directory layout from `modules.contract.yaml owned_paths`.
- **Consequences**: positive — one `pnpm install`, one `pnpm build`, one Vercel deploy; shared types between server and client; module boundaries enforced by `owned_paths` + Sprint 22 state-mutation rule. Negative — UI and ingestion ship in lockstep (a UI typo can't deploy without also redeploying the cron). Neutral — bundle splitting handled by Next.js per-route.
- **Alternatives rejected**: separate UI app + separate Node API service (doubles ops surface, no upside for beta); microservices per state-owner (vastly overkill).
- **Sources**: `modules.contract.yaml` 25-module list, Sprint 8b loop resolution. **Source: user (Sprint 8b assisted loop).**

### ADR-005: Vercel Cron as the ingestion trigger (queue = cron)

- **Status**: accepted (resolved via Sprint 8b assisted loop)
- **Date**: 2026-05-17
- **Context**: Ingestion cadence is 4×/day per NFR-PERF-4. Total batch wall-time budget is 10 min/run. ~500 articles/day total across 3 sources. Per-source fault isolation required (NFR-REL-1).
- **Decision**: Vercel Cron triggers `POST /api/cron/ingest` 4×/day (00/06/12/18 UTC). Inside the handler, the 3 sources run in parallel `Promise.allSettled`, each isolated. No SQS / no Redis queue / no BullMQ.
- **Consequences**: positive — zero queue infrastructure; cron is idempotent (each run records to `ingest_runs` with unique `run_id`); per-source isolation via try/catch boundary. Negative — if a run fails mid-batch the next retry is 6 hours later (acceptable: data loss window is replaceable from sources). 300s Vercel cron cap means a single source can't exceed ~100s (well within 10-min total budget).
- **Alternatives rejected**: Vercel Queue (beta, immature); BullMQ + Redis (forces Redis just for ingestion); GitHub Actions cron (slower scheduling, no observability).
- **Sources**: NFR-PERF-4, modules `ingestion-scheduler.circuit-breaker`, Sprint 8b loop resolution. **Source: user (Sprint 8b assisted loop).**

### ADR-006: Synchronous summarizer (no queue)

- **Status**: accepted (forced — resolved at G3)
- **Date**: 2026-05-17
- **Context**: ~500 articles/day. Claude Haiku p50 latency ~500ms, p95 ~2s. 500 articles × 2s = 1000s = 17 min, but with concurrency=10 inside one cron run that's ~100s. Well inside the 10-min batch budget.
- **Decision**: Summarizer is called inline from `ingestion-scheduler` after dedup. No async queue; retry-with-backoff (3 attempts) inside the same cron invocation.
- **Consequences**: positive — simpler model, no queue state to reconcile, summary appears in DB before the cron returns. Negative — a cron timeout near the 300s cap could leave a few articles unsummarized (handled: `summary_failed=true` exclusion from feed per FR-SUM-4).
- **Alternatives rejected**: separate summarizer queue (adds queue infra for no win at this scale).
- **Sources**: G3 module-critique resolution, modules `summarizer` retry-policy.

### ADR-007: Postgres-only state store (no Redis)

- **Status**: accepted (resolved via Sprint 8b assisted loop)
- **Date**: 2026-05-17
- **Context**: State surfaces requiring fast access: sessions (read per request), rate-limit counters (read+write per request). Both have low cardinality and naturally bounded write rate.
- **Decision**: Sessions persisted in Postgres `sessions` table (read on every authenticated request, ~50ms via indexed PK lookup). Rate-limit counters persisted in Postgres `rate_limit_counters` table (indexed upsert per request, ~5ms). No Redis instance provisioned.
- **Consequences**: positive — one data store; no cache-invalidation bugs; rate-limit state is durable across serverless invocations; no Redis ops cost. Negative — every authenticated request pays one Postgres round-trip for session lookup (mitigated: connection pooling via Neon/Supabase pgBouncer; can add an in-Lambda LRU cache in V2 if hot). Neutral — Postgres connection limit must be managed via PgBouncer transaction pooling.
- **Alternatives rejected**: Upstash Redis (extra vendor, $10/mo minimum, premature for beta scale); in-memory cache (incompatible with serverless instance fanout).
- **Sources**: NFR-SEC rate_limiting, Sprint 8b loop resolution. **Source: user (Sprint 8b assisted loop).**

### ADR-008: Resend as transactional email vendor (closes OQ-3)

- **Status**: accepted (resolved via Sprint 8b assisted loop)
- **Date**: 2026-05-17
- **Context**: `email-delivery` module sends two kinds of mail: magic-link login (every login attempt) and operator alerts (cost cap, NewsAPI quota, uptime). Volume at private beta: ~50 magic-links/week + ~5 alerts/week. NFR-A11Y / FR-AUTH-3 require 30-min link freshness across corporate email scanners (some scanners prefetch links).
- **Decision**: Resend (resend.com) as the transactional email vendor. Free tier: 3000 emails/month, 100/day. Free tier sufficient through private beta.
- **Consequences**: positive — modern API, idiomatic TS SDK, good deliverability reputation, React Email integration for templating; works fine with magic-link prefetch (single-use tokens are still safe because tokens are HMAC-derived from the email, not bound to the click-through URL alone). Negative — vendor coupling (mitigated: `email-delivery` adapter abstracts the SDK; swap to SES/Postmark is one-file change). Neutral — paid tier at $20/mo gives 50k emails — far beyond beta need.
- **Alternatives rejected**: AWS SES (great deliverability but ops-heavy: domain verification, sandbox-mode promotion); Postmark (more expensive at low volume — $15/mo minimum).
- **Sources**: PRD OQ-3, `email-delivery` module capabilities, Sprint 8b loop resolution. **Source: user (Sprint 8b assisted loop).**

## 6. NFR Fulfilment

| NFR field | How fulfilled |
|---|---|
| `performance.latency_p95_feed_first_card_ms ≤ 1500` | RSC initial render of /feed pulls 10 candidates inline; Vercel Edge cache + CDN. Verified by Lighthouse CI on feed route. |
| `performance.latency_p95_swipe_next_card_ms ≤ 150` | Client-side prefetch buffer (10 cards) in `feed-ui.usePrefetchBuffer`; swipe is local state transition (no network on critical path). |
| `performance.read_path_llm_calls = 0` | Architecture rule + integration test (no `anthropic` import in `src/server/api/feed/**` or `src/server/api/saved/**`). |
| `performance.ingestion_job_wall_time_max_min = 10` | Vercel cron 300s cap × 1 invocation = 5 min; with concurrency=10 in summarizer fits well under 10-min ceiling. Wall-time logged per `ingest_runs` row. |
| `performance.bundle_size_js_gzip_kb ≤ 200` | Next.js App Router automatic per-route splitting; gesture lib (e.g. `@use-gesture/react`, ~10KB) dynamically imported on `/feed`. CI bundlesize check. |
| `performance.core_web_vitals` | Vercel Analytics + Speed Insights (built-in, free). Lighthouse CI fails build on regression. |
| `reliability.uptime_slo 99%/mo` | Better Stack uptime monitor pings `/api/health` every 60s. Closes `uptime_monitor_tool` TBD. |
| `reliability.ingestion_fault_isolation` | `Promise.allSettled` per source inside cron handler. Tested in `ingestion-scheduler` integration test. |
| `reliability.summary_failure_handling` | `summary_failed=true` column; feed query has `WHERE summary_failed=false`. Tested. |
| `reliability.backup` | Provider-managed (Neon/Supabase) daily logical backup, 7d retention. Closes `backup_verification` TBD. |
| `cost.claude_api_monthly_cap_usd ≤ 30` | `cost-monitor.checkBudget` short-circuits summarizer at $25/day; soft warn at $20. |
| `cost.newsapi_daily_requests_cap ≤ 100` | `newsapi_daily_counter` tracked in `ingestion-scheduler`; alert at 80/day via Resend. |
| `security.threat_model` | § 4.6 STRIDE-lite table. Closes `threat_model` TBD. |
| `pii_redaction (CRITICAL)` | Logging middleware in `src/server/lib/logger.ts`. Closes integration check. |
| `observability.feed_api_metrics` (apm_tool) | Vercel Logs + Speed Insights. Closes `apm_tool` TBD. |
| `observability.alerting` | Better Stack (uptime) + Resend (cost/NewsAPI/operator). Closes `alerting_platform` TBD. |

**All 5 NFR `tbd_fields` are now resolved.**

## 7. Open Questions Remaining

| OQ | Resolution gate |
|---|---|
| OQ — Neon vs Supabase final pick | Gate 7 (provisioning); both pin-compatible. Operator picks based on free-tier limits at provisioning time. |
| OQ — Better Stack vs UptimeRobot for uptime | Default Better Stack; revisit if free-tier monitor count exceeded. |
| OQ-4 — Source-merge canonicalization rule beyond V1 | Deferred to V2 per `dedup` invariants (V1: earliest-published wins). |
| Session sweeper | V1: expired `sessions` rows accumulate at beta scale (acceptable; 20 users × 30-day TTL = bounded row count). V2: add a weekly `DELETE FROM sessions WHERE expires_at < now()` as a Vercel Cron task. |

No architectural open questions block Gate 6.
