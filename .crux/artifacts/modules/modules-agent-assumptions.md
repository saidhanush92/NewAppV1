---
schema_version: 1
agent: modules-agent
gate: 3
mode: assumptions
question_count: 5
resolved: true
resolved_at: 2026-05-17T05:25:00Z
resolved_by: Sai Dhanush
---

## Resolution

All 5 assumptions resolved by user with recommended defaults:
- A-1: Three adapters + scheduler (ingestion-newsapi, ingestion-gdelt, ingestion-rss, ingestion-scheduler)
- A-2: Standalone algorithm-core dedup (dedupByUrl + dedupByTrgm)
- A-3: Synchronous in-pipeline summarizer (retry policy AC-20 + cost cap AC-COST internal)
- A-4: Client-only feed state in feed-ui (10-card buffer, 5s dismiss-undo, rage-dismiss timer)
- A-5: Three auth modules (auth-magic-link + auth-session + rate-limiter) + email-delivery adapter


# Assumptions — modules-agent · Gate 3

## Context & bias

Pipeline is **greenfield-visual**: Gate 4 ran before Gate 3, so the design-manifest already declares 6 SCREEN-level modules (feed, article-detail, saved-list, settings, auth, onboarding) with their handles + components. The PRD capability map (§4.0) provisionally names 17 domain modules (auth, email-delivery, onboarding, user-prefs, ingestion-newsapi, ingestion-gdelt, ingestion-rss, ingestion-scheduler, dedup, summarizer, cost-monitor, feed-api, feed-ui, gesture-engine, saved-api, saved-ui, detail-ui, settings-ui, rate-limiter, routing, app-shell, design-tokens).

**My default bias:** the screen-modules in design-manifest are `leaf-ui` route owners — they own their handles + DOM selectors but are NOT the same modules that own server state, dedup, or ingestion. The G3 contract should layer **domain modules** (state-owners, services, adapters, algorithm-cores) UNDER the 6 screen-modules. Net: ~14-18 modules total. Decisions below sharpen exactly how.

## A-1 — ingestion decomposition shape
- question: One ingestion module with adapter sub-modules per source, or three independent ingestion modules?
- default: **Three sibling adapter modules** (`ingestion-newsapi`, `ingestion-gdelt`, `ingestion-rss`) + one `ingestion-scheduler` (state-owner for `ingest_runs`, owns cron + per-source isolation per AC-14).
- alternatives:
  - One `ingestion` module with internal source adapters: simpler dep graph; weaker AC-14 isolation seam; harder to disable GDELT independently (R-1 mitigation).
  - Three independent modules + NO scheduler module (scheduler is cross-cutting infra): collapses scheduling into infra layer; loses the `ingest_runs` state owner; AC-10/AC-14 evidence becomes harder to attribute.
- why_it_matters: Drives 4 module rows vs 1, dictates whether NewsAPI circuit-breaker (AC-NEWSAPI-ALERT) is owned by scheduler or newsapi-adapter, and whether GDELT can be killed in V1 without touching the others (R-1).

## A-2 — dedup placement (standalone vs embedded)
- question: Is `dedup` a standalone `algorithm-core` module, or embedded inside the ingestion pipeline?
- default: **Standalone `algorithm-core` module** with typed functions `dedupByUrl(article) → DedupResult` and `dedupByTrgm(article, window=48h) → DedupResult`, depended on by all three ingestion adapters and by the summarizer (dedup runs before summary per AC-19).
- alternatives:
  - Embedded in `ingestion-scheduler` pipeline stage: fewer modules; couples dedup tuning (R-2 threshold) to scheduler lifecycle; harder to unit-test the trigram seam in isolation.
  - Split into two modules (`dedup-url`, `dedup-trgm`): over-decomposed; URL + trgm share canonicalization helpers and the same `additional_sources` write path.
- why_it_matters: Determines whether dedup is a reusable seam (good for R-2 threshold-tuning evidence) or a hidden ingestion subroutine, and whether `dedup_url_hits` / `dedup_trgm_hits` counters are owned at the module boundary or buried.

## A-3 — summarizer execution model (sync in-pipeline vs async worker)
- question: Is Claude Haiku summarization synchronous inside the ingest pipeline, or an async worker module with its own queue?
- default: **Synchronous, in-pipeline** — `summarizer` is a `service` module called by the scheduler AFTER dedup, before article row commits with summary in place. Retry policy (AC-20: 1s/4s/16s × 3) lives inside the module; cost-cap check (AC-COST $25) blocks new calls.
- alternatives:
  - Async worker with queue (e.g., articles inserted with `summary=null`, worker picks them up): better fault isolation; lets articles appear without summaries (violates AC-23 which excludes `summary_failed=true` from feed — would need a third "pending" state); adds queue infra at G5.
  - Synchronous but with circuit-breaker that fast-fails the whole article when Claude is down: simpler than queue; loses retry-with-backoff evidence for AC-20.
- why_it_matters: Async path adds a queue/worker module (more state, more infra), splits cost-cap enforcement across two modules, and changes the meaning of "summary_failed" — but it's the cleanest answer if AC-21/AC-COST or NFR 5%-failure-alarm gets tighter.

## A-4 — feed-state ownership for dismissed-undo + prefetch buffer
- question: Where does the swipe-deck's transient state live — client-only in `feed-ui`, or a server-side session state-owner?
- default: **Client-only in `feed-ui`** (a `leaf-ui` module that owns the 10-card prefetch buffer, the 5s dismiss-undo toast pending-write, and the rage-dismiss timer per AC-FEED-DISMISS-UNDO + AC-ANALYTICS-1). The server-side `feed-api` is a stateless `service` that returns candidate articles; `saved` + `dismissed` tables are owned by separate state-owner modules (`saved-store`, `dismissed-store`).
- alternatives:
  - Server-side session state-owner for swipe history: enables cross-device continuity; adds latency to the p95 ≤ 150 ms swipe seam (AC-24/AC-25); overkill for V1 single-device beta.
  - Combined `feed-store` state-owner that holds BOTH client buffer AND server-side dismissed/saved writes: violates single-owner rule for `dismissed` table (which `feed-api` and `saved-api` already touch per AC-25 + AC-30).
- why_it_matters: Decides whether the dismiss-undo 5s window is a UI concern (default) or needs durable server-side intent storage, and where the rage-dismiss `/api/events` ownership sits (default: `feed-ui` posts, a separate `analytics-store` owns the table).

## A-5 — auth boundary granularity (combined vs split magic-link / session / rate-limit)
- question: Single `auth` module covering magic-link issuance + verification + session + rate-limit, or split into `auth-magic-link` + `auth-session` + `rate-limiter`?
- default: **Three modules** — `auth-magic-link` (service: issuance + verify + 30-min TTL per AC-1, AC-3), `auth-session` (state-owner: HttpOnly cookie, 30-day Max-Age, server-side session store per AC-4, AC-5), `rate-limiter` (adapter: ≤5/hr/email enforcement per AC-6, also reusable by `feed-api` for `/api/events`). Plus `email-delivery` (adapter wrapping the chosen provider — OQ-3 defers vendor to G5).
- alternatives:
  - Single `auth` module: PRD draft style; obscures the session-vs-issuance lifecycle split, makes AC-5 logout testing harder (which store gets invalidated?).
  - Two modules (`auth` combining magic-link+session, `rate-limiter` separate): middle ground; still couples token TTL with session TTL — two genuinely different invariants.
- why_it_matters: Drives 3-4 module rows vs 1, decides whether rate-limit is a cross-cutting middleware (reusable by `/api/events` AC-ANALYTICS-1) or auth-internal, and whether session-store swaps (Redis vs Postgres at G5) touch one module or three.

## Notes on items NOT asked

- **Cost-cap enforcement (AC-COST / AC-21):** defaulting to a dedicated `cost-monitor` state-owner (owns `claude_spend_daily` table + daily counter), depended on by `summarizer`. PRD already names it; no real alternative.
- **Routing:** defaulting to a `routing` shell module (kind: `shell`) owning the 6 routes from design-manifest. Forced by AC-V2 + AC-26 + AC-32.
- **User-prefs / topics:** defaulting to a `user-prefs` state-owner for `users.topics` + `users.last_login_at` (AC-7, AC-9, AC-36, AC-37). The 3 UI screens that read/write it (`onboarding`, `settings`, `feed`) declare `shared_state_read` or call its commands.
- **Screen alignment:** each of the 6 design-manifest screen-modules becomes a `leaf-ui` module owning its `data-handle="..."` selectors. They depend on domain services + state-owners but do NOT own server state.
