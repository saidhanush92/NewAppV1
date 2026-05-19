# NewsApp — Requirements (Gate 1)

## 1. Product Overview

NewsApp is a private-beta news aggregator web application that combines multi-source news ingestion, deduplication, AI-generated summaries, and a Tinder-style swipe interface for fast feed triage. The product targets a small, trusted user group (5–20 users) and emphasizes signal-to-noise over breadth — the user spends seconds, not minutes, per article on the feed surface.

### 1.1 Goals

- Aggregate news from NewsAPI, GDELT, and curated RSS feeds into a single, deduplicated feed.
- Reduce time-to-decide-on-an-article via pre-computed AI summaries shown on swipe cards.
- Let users triage with single-gesture interactions: right-swipe to save, left-swipe to permanently dismiss.
- Let users control their feed via topic filters (tech, business, world, science, sports).
- Provide a persistent "Saved" list and full-article detail view for deeper reading.

### 1.2 Non-Goals (V1)

- No public sign-up, billing, paywall, or freemium tiers.
- No social features (sharing between users, comments, public profiles).
- No mobile native apps — web only.
- No recommendation ML, embeddings, or semantic personalization.
- No multi-language support — English sources only.
- No collaborative or organizational accounts.

## 2. User Personas & Scenarios

### 2.1 Persona — The Triage Reader (Primary)

A knowledge worker who currently skims 3–5 news sources daily and finds the experience repetitive (the same story appears across outlets). Wants a single low-friction surface that filters noise and surfaces signal. Comfortable with swipe-based UIs.

**Goals:** Catch up on the day's news in under 5 minutes; save 2–4 articles per session for deeper reading later.
**Pain:** Duplicate articles across sources; long-form headlines that don't convey the actual story; losing track of "I'll read this later" links.

### 2.2 Scenarios

- **S1 — Morning triage.** User opens the app, sees a feed of fresh cards filtered to their topics, swipes through ~30 cards in 3 minutes, saves 3.
- **S2 — Saved reading.** Later, the user opens the Saved list and reads two articles in detail-view.
- **S3 — Topic adjustment.** A new beta user finishes onboarding (magic link + topic selection); a returning user adjusts topics in settings and sees the feed refresh accordingly.
- **S4 — Dedup correctness.** The same story published by Reuters, AP, and a tech blog appears as a single card, not three.

## 3. Functional Requirements

### 3.1 Authentication (Magic Link)

- **FR-AUTH-1.** Users authenticate via magic link sent to email. No passwords.
- **FR-AUTH-2.** New users are added via an admin-controlled allowlist (no public sign-up). 5–20 user cap in V1. Beta users are enrolled via a CLI script (`invite.ts`) that inserts an email into the users table and sends a magic link.
- **FR-AUTH-3.** Magic links expire after 15 minutes and are single-use.
- **FR-AUTH-4.** Sessions persist for 30 days via secure HTTP-only cookies.
- **FR-AUTH-5.** Logout invalidates the session server-side.

### 3.2 Onboarding

- **FR-ONB-1.** First-time users select one or more topics from the fixed taxonomy: tech, business, world, science, sports.
- **FR-ONB-2.** Topic selections are persisted per-user and editable from a Settings screen at any time.
- **FR-ONB-3.** At least one topic must be selected to view a feed.

### 3.3 News Ingestion

- **FR-ING-1.** The system ingests articles from three source types: NewsAPI, GDELT DOC API (Article Search endpoint), and a configurable RSS feed list. GDELT is implemented as an isolated ingestion module with a stub interface to allow replacement if integration proves difficult.
- **FR-ING-2.** Ingestion runs on a scheduled cadence (4× daily: every 6 hours). At this frequency, NewsAPI usage is ~20 requests/day, staying well within the free tier (≤100 requests/day).
- **FR-ING-3.** Each ingested article is normalized to a common schema: `{ source, source_url, canonical_url, title, body_excerpt, published_at, topic_tags, raw_payload }`.
- **FR-ING-4.** Articles older than 7 days are not ingested.
- **FR-ING-5.** Ingestion failures (rate limit, parse error, network) are logged with article-level granularity and do not halt the batch.
- **FR-ING-6.** Each article is tagged with one or more topics from the fixed taxonomy via source-provided categories where available, with rule-based fallback.

### 3.4 Deduplication

- **FR-DEDUP-1.** Two-tier deduplication runs as part of ingestion before an article is persisted to the feed table.
- **FR-DEDUP-2. Tier 1 (URL).** Exact URL match and canonicalized-URL match (strip tracking params, normalize scheme/host) against existing articles. Match → drop.
- **FR-DEDUP-3. Tier 2 (Fuzzy).** Using Postgres `pg_trgm`, compute trigram similarity on `(title, first_paragraph)` against articles ingested within the last 48 hours. Similarity score ≥ 0.7 → treat as duplicate; merge by keeping the earliest-published version and recording additional sources on the canonical article.
- **FR-DEDUP-4.** Duplicates are not shown in any user's feed. Source attribution may list multiple sources on the canonical card.
- **FR-DEDUP-5.** No embeddings or `pgvector` in V1.

### 3.5 AI Summaries

- **FR-SUM-1.** Every ingested non-duplicate article is summarized at ingest time using Claude Haiku via the Anthropic API.
- **FR-SUM-2.** The summary is a single paragraph (target ~50–80 words) capturing the lede and key fact.
- **FR-SUM-3.** Summaries are stored in Postgres alongside the article and served from cache; no on-demand generation in the read path.
- **FR-SUM-4.** Summary generation failures are retried up to 3 times with exponential backoff; persistent failures mark the article as `summary_failed` and exclude it from the feed.
- **FR-SUM-5.** API cost per article is targeted at ≤ $0.002. Daily Claude API spend is monitored.

### 3.6 Feed (Swipe Cards)

- **FR-FEED-1.** The feed surface displays one card at a time (Tinder-style stack).
- **FR-FEED-2.** Each card shows: title, source(s), published-at (relative), topic tag(s), and the pre-computed AI summary.
- **FR-FEED-3.** The feed query returns articles where: (a) topics match the user's selected topics, (b) the article is not in the user's `dismissed` table, (c) the article is not in the user's `saved` table, (d) `summary_failed = false`. Ordered by `published_at DESC`.
- **FR-FEED-4.** Right-swipe saves the article to the user's Saved list.
- **FR-FEED-5.** Left-swipe permanently dismisses the article for that user; the article will never re-appear in their feed.
- **FR-FEED-6.** Swipe gestures are supported via touch and via keyboard arrow keys (← dismiss, → save) for desktop.
- **FR-FEED-7.** Tapping anywhere on a card (outside the swipe gesture area) navigates to the article detail view.
- **FR-FEED-8.** If no articles remain that match the query, an empty state explains the situation and offers a "broaden topics" CTA.

### 3.7 Saved List

- **FR-SAVED-1.** A dedicated screen lists all articles the user has saved, ordered newest-saved-first.
- **FR-SAVED-2.** Each row shows title, source, summary, saved-at timestamp.
- **FR-SAVED-3.** Users can remove an article from Saved. Removal does NOT dismiss it — the article can re-appear in feed (rare since the user already saw it; this is intentional and acceptable).
- **FR-SAVED-4.** Tapping a saved item opens the Article Detail view.

### 3.8 Article Detail

- **FR-DETAIL-1.** A detail view shows the full article excerpt available from the source, the AI summary, source attribution(s), and a link to the original article.
- **FR-DETAIL-2.** The original-article link opens in a new tab with `rel="noopener noreferrer"`.
- **FR-DETAIL-3.** Detail view is reachable from feed cards (e.g., tap on card) and from Saved list items.

### 3.9 Settings

- **FR-SET-1.** Users can adjust topic filters at any time; changes take effect on the next feed query.
- **FR-SET-2.** Users can log out.
- **FR-SET-3.** Users can see their email and the number of articles in their Saved list.

## 4. Non-Functional Requirements

### 4.1 Performance

- **NFR-PERF-1.** Feed first-card render: p95 ≤ 1.5 s on a ≥25 Mbps connection.
- **NFR-PERF-2.** Swipe-to-next-card latency: p95 ≤ 150 ms (cards prefetched in batches of 10).
- **NFR-PERF-3.** Summaries served from Postgres with no on-demand LLM call in the read path.
- **NFR-PERF-4.** Ingestion job completes within 10 minutes for a 30-minute cadence (no overlap).

### 4.2 Reliability

- **NFR-REL-1.** Source ingestion failures isolated per-source; one bad source does not block the others.
- **NFR-REL-2.** Claude API failures degrade gracefully — articles without summaries are held back from the feed, not shown broken.
- **NFR-REL-3.** Postgres is the system of record; daily logical backup retained for 7 days in V1.
- **NFR-REL-4.** Target: 99% uptime. Degraded ingestion (e.g., one source temporarily unavailable) does not constitute an outage.

### 4.3 Security

- **NFR-SEC-1.** Magic-link tokens are cryptographically random (≥ 128 bits entropy), single-use, time-limited.
- **NFR-SEC-2.** Session cookies are HTTP-only, Secure, SameSite=Lax.
- **NFR-SEC-3.** All HTTP traffic served over TLS; HSTS enabled in production.
- **NFR-SEC-4.** Per-user data (saved, dismissed, topics) is access-isolated server-side; the API enforces user-scope on every query.
- **NFR-SEC-5.** No secrets in source — Anthropic / NewsAPI / SMTP credentials in environment variables.
- **NFR-SEC-6.** Rate limiting on magic-link request endpoint (≤ 5 per email per hour).

### 4.4 Cost

- **NFR-COST-1.** Claude API spend: ≤ $30/month at V1 ingest volume. At 4× daily ingestion (every 6 hours), the target is ≤500 ingested articles/day. Cost per article via Claude Haiku is ~$0.001, yielding ~$15/month actual spend. The $30/month cap provides 2× headroom for volume growth or API price changes.
- **NFR-COST-2.** NewsAPI usage stays within the free tier (≤ 100 requests/day) where possible; budget overage requires opt-in.

### 4.5 Privacy

- **NFR-PRIV-1.** Email addresses are the only PII collected. No analytics tracking pixels, no third-party trackers in V1.
- **NFR-PRIV-2.** Users can request account deletion via email to the admin; data is purged within 7 days.

### 4.6 Accessibility

- **NFR-A11Y-1.** Swipe actions have keyboard equivalents (arrow keys).
- **NFR-A11Y-2.** Color contrast meets WCAG 2.1 AA on text and interactive elements.
- **NFR-A11Y-3.** Screen-reader labels on swipe buttons and card content.

## 5. Schema Notes (Data Model)

### 5.1 Core Tables

The system maintains the following core tables:
- **articles**: `{ id, source, source_url, canonical_url, title, body_excerpt, published_at, topic_tags, raw_payload, summary, summary_failed, created_at }`
- **users**: `{ id, email, topics (JSON array), created_at, last_login_at }`
- **saved**: `{ id, user_id, article_id, saved_at }`
- **dismissed**: `{ id, user_id, article_id, dismissed_at }` — includes `dismissed_at` timestamp to enable future V2 cooldown logic (soft-dismiss with reappearance after N days).

## 6. Out of Scope for V1

- Public sign-up, billing, paid tiers.
- Mobile native apps (iOS/Android).
- Embeddings-based semantic dedup or recommendation.
- Multi-language sources / translation.
- Social features (sharing, comments, follows).
- Push notifications, email digests.
- Soft-dismiss / cooldown semantics (V1 dismiss is permanent; V2 may use `dismissed_at`).
- Custom RSS feeds per-user (admin manages the global RSS list).
- Tag/folder organization within Saved.
- Search within Saved or feed.
- Analytics dashboards for admins beyond basic logs.

## 7. Open Questions

- **OQ-1.** Which specific RSS feeds belong to the initial curated list? (Deferred to ingestion module spec.)
- **OQ-2.** What is the canonical hosting target (Vercel + managed Postgres vs. single VPS)? (Architecture gate.)
- **OQ-3.** What email provider sends magic links — SES, Postmark, Resend? (Architecture gate.)
- **OQ-4.** Should the canonical article in dedup prefer the *earliest published* version or the *most authoritative source*? V1 default is earliest; revisit if users complain about source quality.
- **OQ-5.** Should `pg_trgm` similarity threshold (0.7) be configurable per environment, or hard-coded until tuning data exists?
- **OQ-6.** Should the articles table include a `tsvector` column at creation for zero-migration V2 full-text search? (Enables future search without schema migration.)
