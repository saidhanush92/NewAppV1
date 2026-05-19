---
schema_version: 1
agent: grill-me
gate: 1
mode: assumptions
question_count: 5
resolved: true
---

# Assumptions — grill-me · Gate 1

## A-1 — Product audience & scope
- question: Who is the primary user and is this a personal/single-user app or multi-user SaaS?
- default: Single-user personal app (you only) — no auth, no user accounts, runs locally or on your own deployment
- alternatives:
  - Multi-user SaaS with accounts: adds auth, per-user feeds, saved articles, profiles — significantly larger scope
  - Friends/private beta (5-20 users): light auth (magic link), shared infra, no billing — middle ground
- why_it_matters: Determines whether we need auth, multi-tenancy, user data isolation, billing, and account management — roughly doubles or halves V1 surface area.
- resolved_value: private-beta — 5–20 users, magic link auth, shared infra, no billing

## A-2 — News source coverage & topic scope
- question: Is the feed general news (all topics) or topic-filtered (e.g., tech, finance, world)?
- default: General news with user-selectable topic filters (tech, business, world, science, sports) chosen at onboarding and adjustable in settings
- alternatives:
  - Single fixed topic (e.g., tech only): simpler, no filter UI, narrower NewsAPI/GDELT queries
  - Fully personalized via ML/embeddings: heavy — recommendation model, embedding store, training loop
- why_it_matters: Drives ingestion query strategy, dedup scope, storage volume, and whether we need a topic taxonomy + filter UI in V1.
- resolved_value: general + user topic filters (tech, business, world, science, sports) — chosen at onboarding, adjustable in settings

## A-3 — AI summary generation timing & cost model
- question: When are AI summaries generated — at ingest time (pre-computed) or on-demand when user views?
- default: Pre-computed at ingest time, stored in Postgres, served instantly — Claude Haiku for cost control, ~$0.001/article
- alternatives:
  - On-demand only: zero waste on unread articles but adds latency to detail view, cache miss UX
  - Hybrid: summary on headline-card pre-computed, deeper "explain" on-demand from detail view
- why_it_matters: Affects Claude API cost (pre-compute = pay for every ingested article whether read or not), latency UX, and Postgres storage growth. Drives a key NFR.
- resolved_value: pre-computed at ingest (Claude Haiku, stored in Postgres, served instantly)

## A-4 — Swipe persistence semantics
- question: What exactly happens on left swipe (dismiss) — hidden forever, hidden for 24h, or just removed from current session?
- default: Left swipe = permanent dismiss (article never re-appears in feed for this user); right swipe = saved to "Saved" list with full article + summary
- alternatives:
  - Session-only dismiss: simpler, no dismiss table, but article reappears next session — annoying UX
  - Soft dismiss (24-48h cooldown): allows re-surfacing if it's still trending, needs scheduled job
- why_it_matters: Determines dismiss-state schema, whether we need a "dismissed" table, and feed-query joins. Also affects how aggressive dedup needs to be vs. dismiss-filter.
- resolved_value: permanent dismiss — per-user dismissed table, excluded from all future feed queries

## A-5 — Deduplication strategy
- question: How aggressive is dedup — URL/title exact-match, or semantic similarity across sources?
- default: Two-tier: (1) exact URL + canonicalized-URL match (fast, cheap), (2) title + first-paragraph fuzzy match via trigram similarity in Postgres (pg_trgm) — no embeddings in V1
- alternatives:
  - Embeddings-based semantic dedup (pgvector + Claude/OpenAI embeddings): catches "same story, different wording" across NewsAPI/GDELT/RSS but adds embedding cost + pgvector ops
  - Exact URL only: cheap but lets through 30-50% near-duplicates when same story is syndicated
- why_it_matters: Same story arrives via 3+ sources constantly. Weak dedup = noisy feed (user dismisses dupes repeatedly). Strong dedup = embedding cost + pgvector infra. This is the single biggest quality/cost tradeoff in the system.
- resolved_value: two-tier — exact URL + pg_trgm fuzzy title/paragraph match (no embeddings, no pgvector in V1)

## Resolution

| ID  | resolved_value |
|-----|----------------|
| A-1 | private-beta (magic link auth, 5–20 users, no billing) |
| A-2 | general + user topic filters (tech/business/world/science/sports) |
| A-3 | pre-computed at ingest (Claude Haiku, stored in Postgres) |
| A-4 | permanent dismiss (per-user dismissed table) |
| A-5 | two-tier: exact URL + pg_trgm fuzzy title/paragraph match |

User chose private-beta scope — adds magic link auth and per-user state (saved/dismissed tables) without full SaaS account management. Feed is general news with user-configurable topic filters. Summaries are pre-computed at ingest with Claude Haiku for instant card rendering. Left swipe permanently dismisses articles per-user. Dedup uses two-tier URL + trigram match — clean feed without embedding infrastructure cost in V1.
