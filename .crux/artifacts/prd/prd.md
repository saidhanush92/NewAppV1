# NewsApp — Product Requirements Document (Gate 2)

> Posture: greenfield · Surface: visual · Pipeline: greenfield-visual
> Source documents: requirements.md (Gate 1), prd-agent-assumptions.md (all 4 resolved)

## 1. Executive Summary

NewsApp is a private-beta, web-only news aggregator that turns daily news triage into a sub-five-minute swipe session. It ingests articles from NewsAPI, GDELT, and curated RSS feeds, deduplicates them through a two-tier (URL + trigram) pipeline, pre-computes a one-paragraph Claude Haiku summary at ingest time, and surfaces the result as a Tinder-style card stack. Users right-swipe to save, left-swipe to permanently dismiss, and tap to read in detail. The product targets 5–20 trusted beta users; success is measured by triage speed and saved-article quality, not reach.

### 1.1 Goals

- **G-1.** Reduce time-to-triage for a day's news to under 5 minutes for the primary persona.
- **G-2.** Show every distinct story exactly once across multiple sources (dedup correctness > 95% on observable duplicates).
- **G-3.** Keep operating cost under $30/month at V1 ingest volume (~500 articles/day).
- **G-4.** Deliver a swipe surface where p95 swipe-to-next-card latency is ≤ 150 ms.
- **G-5.** Ship a feed that respects user topic filters with no recommendation ML — predictable, user-controlled.

### 1.2 Success Metrics

- **SM-1.** Median session time on feed: 3–5 minutes (long enough for triage, short enough to indicate signal density is working).
- **SM-2.** ≥ 60% of beta users return at least 4 days/week after week 1.
- **SM-3.** Duplicate-rate complaints (user reports same story twice): < 1 per 100 cards viewed.
- **SM-4.** Saved-article re-read rate (saved → opened from Saved list within 7 days): ≥ 40%.
- **SM-5.** Claude API monthly spend ≤ $30 (NFR ceiling, also a product health signal).

## 2. User Personas & Jobs-To-Be-Done

### 2.1 Persona — The Triage Reader (primary, sole V1 persona)

A knowledge worker who currently skims 3–5 news sources daily. Comfortable with mobile swipe UIs. Time-poor; uses scattered moments (morning coffee, commute) to catch up. Frustrated by duplicate stories across outlets and by clickbait headlines that don't convey the actual fact.

**Demographics:** 25–45, primarily desktop + mobile web user, English-language reader, technically literate.

**Jobs-to-be-done:**
- **JTBD-1.** *When I have 5 minutes between meetings, I want to scan the day's news so I can identify 2–4 stories worth deeper reading without slogging through duplicates.*
- **JTBD-2.** *When I save an article for later, I want a reliable place to find it again so I don't lose the link to an open tab or browser history.*
- **JTBD-3.** *When my interests shift (new project, new domain), I want to adjust the topic filter so the feed reflects what I actually care about right now.*
- **JTBD-4.** *When I see the same story republished by three outlets, I want it surfaced once with cross-source attribution so I'm not burning attention on duplicates.*
- **JTBD-5.** *When I open an article I half-skimmed, I want a quick summary plus the option to jump to the original so I can decide depth-of-read in seconds.*

### 2.2 Anti-Personas (explicitly out of scope)

- The casual public visitor — no public sign-up exists.
- The team/organizational user — no shared accounts, no collaboration.
- The native-mobile-app user — web only in V1.
- The non-English reader — English sources only.

## 3. Scope

### 3.1 In Scope (V1)

- Magic-link auth with admin-allowlisted accounts (5–20 user cap).
- Onboarding topic selection from fixed 5-topic taxonomy.
- Multi-source ingestion (NewsAPI, GDELT, curated RSS), scheduled 4×/day.
- Two-tier dedup (URL canonicalization + pg_trgm fuzzy).
- Claude Haiku pre-computed summaries at ingest time.
- Swipe-card feed (touch + keyboard arrows).
- Saved list and dismissed table (per-user, persistent).
- Article detail view with link to original.
- Settings (topics, email visible, logout).
- Web-only (desktop + mobile responsive).

### 3.2 Out of Scope (V1) — explicit

- Public sign-up, billing, paid tiers, freemium.
- Native mobile apps (iOS / Android).
- Embeddings / semantic dedup / recommendation ML.
- Multi-language sources or translation.
- Social features: sharing, comments, follows, public profiles.
- Push notifications, scheduled email digests.
- Soft-dismiss with cooldown (V1 dismiss is permanent; schema reserves `dismissed_at` for V2).
- Per-user custom RSS feeds.
- Tags or folders inside Saved.
- Search across Saved or feed.
- Admin analytics dashboard beyond raw logs.

## 4. Capabilities & User Stories

### 4.0 Capability Map

| Capability | Modules (provisional) | Surface | Primary FRs |
|---|---|---|---|
| C-1 Auth (Magic Link) | auth, email-delivery | api + visual | FR-AUTH-1..5 |
| C-2 Onboarding & Topic Selection | onboarding, user-prefs | visual | FR-ONB-1..3 |
| C-3 Multi-Source Ingestion | ingestion-newsapi, ingestion-gdelt, ingestion-rss, ingestion-scheduler | api (internal) | FR-ING-1..6 |
| C-4 Two-Tier Deduplication | dedup | api (internal) | FR-DEDUP-1..5 |
| C-5 AI Summarization | summarizer | api (internal) | FR-SUM-1..5 |
| C-6 Swipe Feed | feed-api, feed-ui, gesture-engine | visual | FR-FEED-1..8 |
| C-7 Saved List | saved-api, saved-ui | visual | FR-SAVED-1..4 |
| C-8 Article Detail | detail-ui | visual | FR-DETAIL-1..3 |
| C-9 Settings | settings-ui, user-prefs | visual | FR-SET-1..3 |

### 4a. Surface Baseline Acceptance Criteria

These baselines are mandatory for the visual surface and drive build-review's runtime probe.

## AC-V1: The application is served as a web app with a working HTML entry point and renders without console errors on first load
- **Given** a user navigates to the root URL `/` of a deployed instance
- **When** the page loads in a modern evergreen browser (Chrome/Firefox/Safari latest -2)
- **Then** the HTML document is returned with status 200, the React root mounts within 3 seconds, and zero uncaught errors appear in the browser console
- **Modules:** app-shell, feed-ui
- **Surface:** visual

## AC-V2: Primary user-facing routes are reachable and render their expected top-level component
- **Given** an authenticated user
- **When** they navigate to `/feed`, `/saved`, `/article/:id`, `/settings`, or `/onboarding`
- **Then** each route renders its expected top-level component, the URL updates in the address bar, the page does not throw, and a route-level heading (`h1` or equivalent landmark) is present
- **Modules:** routing, feed-ui, saved-ui, detail-ui, settings-ui, onboarding
- **Surface:** visual

## AC-V3: Keyboard navigation works for primary interactive elements
- **Given** the feed surface is open with at least one card
- **When** on feed route load, the first card container receives programmatic focus, and the user presses `Tab` to navigate between interactive card elements or uses arrow keys `←` / `→`
- **Then** focus is visible on the card container and interactive elements (visible focus outline meeting WCAG 2.1 AA), Tab and arrow-key navigation moves between interactive card elements (save button, dismiss button, open-detail action), and the swipe gesture equivalents work: right-arrow = save, left-arrow = dismiss, Enter/Space = open detail. All outcomes are identical to gesture-based interactions.
- **Modules:** feed-ui, gesture-engine
- **Surface:** visual

## AC-V4: WCAG 2.1 AA color contrast on text and interactive elements
- **Given** any rendered page of the application
- **When** automated accessibility scanning runs (axe-core or equivalent)
- **Then** all text elements have a contrast ratio ≥ 4.5:1 per WCAG 2.1 AA (color-contrast rule 1.4.3) with zero violations on body text, headings, buttons, and links across both default and any provided theme variants. This is the only WCAG contrast obligation in V1; full gesture AA conformance is deferred post-beta.
- **Modules:** app-shell, design-tokens
- **Surface:** visual

### 4b. Feature Acceptance Criteria

#### Capability C-1 — Authentication (Magic Link)

**User Story US-1.** *As a beta user with an allowlisted email, I want to log in by clicking a link in my inbox, so that I never have to manage another password.*

## AC-1: Magic link is sent to allowlisted email and authenticates on first click
- **Given** an email `e@example.com` exists in the users table (added via `invite.ts`)
- **When** the user requests a magic link from the `/login` page by entering that email
- **Then** an email is sent within 30 seconds containing a one-time link, clicking the link within 30 minutes authenticates the user and redirects to `/feed` (or `/onboarding` if no topics selected), and the link cannot be clicked a second time (returns "link already used" error page)
- **Modules:** auth, email-delivery
- **Surface:** visual, api

## AC-2: Magic link from non-allowlisted email returns generic success without sending mail
- **Given** an email `unknown@example.com` is NOT in the users table
- **When** the user submits that email on `/login`
- **Then** the UI shows the same "check your email" success state as a valid request, no email is dispatched, and a server-side log entry records the rejected attempt (no email enumeration leak)
- **Modules:** auth
- **Surface:** visual, api

## AC-3: Magic link expires after exactly 30 minutes
- **Given** a magic link issued at time T
- **When** the user clicks the link at T + 30 minutes + 1 second
- **Then** authentication fails, the page shows "link expired — request a new one", and the link is invalidated server-side
- **Modules:** auth
- **Surface:** api

**Note:** Extended from 15 minutes to 30 minutes to accommodate corporate email scanning delays common in enterprise/knowledge-worker environments.

## AC-4: Session persists 30 days via secure HTTP-only cookie
- **Given** a user has authenticated successfully
- **When** the response is inspected
- **Then** a session cookie is set with `HttpOnly`, `Secure`, `SameSite=Lax`, and a `Max-Age` of 30 days (2592000 seconds), and subsequent requests within that window authenticate without re-prompting
- **Modules:** auth
- **Surface:** api

## AC-5: Logout invalidates the session server-side
- **Given** an authenticated user with an active session cookie
- **When** they click "Log out" in Settings
- **Then** the session is invalidated in the server-side session store, the cookie is cleared client-side, the next request to any protected route redirects to `/login`, and reusing the old cookie value does not re-authenticate
- **Modules:** auth, settings-ui
- **Surface:** visual, api

## AC-6: Magic-link rate limit (≤5/hour/email) returns silent success
- **Given** the same email has requested a magic link 5 times within the past hour
- **When** a 6th request is submitted from any client
- **Then** the API returns the same generic "check your email" success response as an accepted request, no 6th email is dispatched, and a server-side warning log records the throttled email (no `429`, no UI signal — prevents email enumeration)
- **Modules:** auth, rate-limiter
- **Surface:** api

#### Capability C-2 — Onboarding & Topic Selection

**User Story US-2.** *As a first-time user, I want to pick the topics I care about, so that my feed reflects my actual interests from day one.*

## AC-7: First-time user is routed to onboarding after magic-link login
- **Given** a user authenticates for the first time (no topics persisted, `last_login_at` is null)
- **When** the redirect after magic-link click resolves
- **Then** the user lands on `/onboarding` (not `/feed`), and the URL displays the topic-selection screen with all 5 topics (tech, business, world, science, sports) presented as toggleable chips
- **Modules:** onboarding, auth
- **Surface:** visual

## AC-8: Onboarding requires at least one topic before continue
- **Given** a user is on `/onboarding` with zero topics selected
- **When** they attempt to click the "Continue" button
- **Then** the button is disabled (visually and via `aria-disabled`), an inline hint reads "Select at least one topic to continue", and pressing Enter does not submit
- **Modules:** onboarding
- **Surface:** visual

**Note:** The 5-topic taxonomy (tech, business, world, science, sports) is intentionally coarse for V1. Sub-topic filtering (e.g., AI, cybersecurity within tech) is a known retention risk and is deferred to V1.1.

## AC-9: Selected topics persist and route to feed
- **Given** a user selects `tech` and `science` on `/onboarding`
- **When** they click "Continue"
- **Then** the topics array `["tech","science"]` is persisted to `users.topics`, the user is redirected to `/feed`, and the feed query filters to articles tagged with at least one of those topics
- **Modules:** onboarding, user-prefs, feed-api
- **Surface:** visual, api

## AC-ONBOARD-COMPLETE: Onboarding completion is gated on topic selection and first swipe
- **Given** a user has completed magic-link authentication
- **When** they are on the `/onboarding` flow and later the `/feed`
- **Then** onboarding is considered complete only when the user has both (1) selected at least one topic filter AND (2) swiped at least one card (left or right). Until both conditions are met, the app shows an onboarding banner at the top of the feed. Once both conditions are met, the banner disappears permanently.
- **Modules:** onboarding, feed-ui
- **Surface:** visual

## AC-TOPIC-FILTER-METRIC: Rage-dismiss metric tracks topic filter quality
- **Given** a user is swiping through cards filtered by selected topics
- **When** topic filtering is live
- **Then** success metric: track rage-dismiss rate (cards dismissed within 2 seconds of render). If >30% rage-dismiss rate persists for 3+ consecutive days on any single topic, surface a "Refine your interests?" prompt to the user suggesting they adjust their topics on the Settings page.
- **Modules:** feed-api, feed-ui, settings-ui
- **Surface:** visual, api

#### Capability C-3 — News Ingestion

**User Story US-3.** *As a product operator, I want the system to pull news from multiple sources every 6 hours and normalize them into one schema, so that the feed always reflects fresh content without manual intervention.*

## AC-10: Scheduled ingestion runs every 6 hours and completes within 10 minutes
- **Given** the ingestion scheduler is active in production
- **When** the cron tick fires at the configured cadence (4× daily — 00:00, 06:00, 12:00, 18:00 UTC)
- **Then** each scheduled batch begins ingestion within 60 seconds of the tick, all three sources (NewsAPI, GDELT, RSS) are attempted, and the entire batch completes (success or per-source failure) within 10 minutes — observable via `ingest_runs` log table with `started_at`, `finished_at`, per-source status
- **Modules:** ingestion-scheduler, ingestion-newsapi, ingestion-gdelt, ingestion-rss
- **Surface:** api

## AC-11: All ingested articles are normalized to common schema
- **Given** raw responses from any source
- **When** ingestion processes a response
- **Then** every persisted article row contains non-null values for `source`, `source_url`, `canonical_url`, `title`, `published_at`, at least one `topic_tag`, and a non-empty `raw_payload` JSON blob; articles missing any required field are rejected and logged with `reason="schema_validation_failed"`
- **Modules:** ingestion-newsapi, ingestion-gdelt, ingestion-rss
- **Surface:** api

## AC-12: Articles older than 7 days are not ingested
- **Given** a source returns an article with `published_at` more than 7 days before the current ingestion time
- **When** the article is processed
- **Then** it is dropped before dedup, no row is inserted into `articles`, and a counter `articles_dropped_stale` is incremented for the run
- **Modules:** ingestion-newsapi, ingestion-gdelt, ingestion-rss
- **Surface:** api

## AC-13: Per-article ingestion failures do not halt the batch
- **Given** a source returns 50 articles and 3 of them fail parsing (malformed JSON, missing required field)
- **When** ingestion processes the batch
- **Then** the 47 valid articles are persisted, the 3 failures are logged with `article_index`, `source`, and `error_message`, and the batch completes with status `partial_success`
- **Modules:** ingestion-newsapi, ingestion-gdelt, ingestion-rss
- **Surface:** api

## AC-14: One bad source does not block the others
- **Given** NewsAPI returns a 503 and RSS + GDELT respond normally
- **When** the scheduled batch runs
- **Then** RSS and GDELT ingestion both complete and persist articles, NewsAPI failure is logged with `source="newsapi"`, `status="failed"`, `error_code=503`, and the batch overall reports `status="partial_success"` rather than `failed`
- **Modules:** ingestion-scheduler
- **Surface:** api

## AC-15: NewsAPI usage stays within free tier
- **Given** the configured 4×/day cadence
- **When** a 24-hour window of ingestion completes
- **Then** total NewsAPI requests issued is ≤ 100 (observable via NewsAPI's response headers or local request counter), with current targeted volume ≤ 20/day
- **Modules:** ingestion-newsapi
- **Surface:** api

## AC-NEWSAPI-ALERT: NewsAPI circuit breaker alert at 80% and hard stop at 95%
- **Given** the ingestion scheduler is tracking daily NewsAPI request count
- **When** the count reaches 80 (80% of 100/day free tier limit)
- **Then** an operator alert is emitted to the server log at WARN level with text describing the threshold crossing, and if the `ALERT_EMAIL` environment variable is set, an email alert is also sent. Ingestion continues without pause, but the alert fires once per day at the moment the 80-request threshold is crossed.
- **When** the count reaches 95 (95% of 100/day free tier budget)
- **Then** a hard stop is triggered: NewsAPI ingestion is paused for the remainder of the calendar day. GDELT DOC API and RSS feeds continue ingestion. A CRITICAL-level log is emitted at the 95-request hard stop. Ingestion automatically resumes at midnight UTC with a fresh daily counter.
- **Modules:** ingestion-scheduler, ingestion-newsapi
- **Surface:** api

#### Capability C-4 — Two-Tier Deduplication

**User Story US-4.** *As a user, I want to see each distinct story exactly once even if Reuters and AP both publish it, so that I'm not wasting attention on duplicates.*

## AC-16: Tier 1 — exact URL match drops duplicates
- **Given** an article with `source_url=https://example.com/story-X` already exists
- **When** ingestion receives another article with the same `source_url` (or a `canonical_url` that, after stripping tracking params `utm_*`, `fbclid`, `gclid` and normalizing scheme + host, matches an existing row)
- **Then** the duplicate is not inserted, the existing article's `additional_sources` array is updated to include the new source name if different, and a counter `dedup_url_hits` is incremented
- **Modules:** dedup
- **Surface:** api

## AC-17: Tier 2 — pg_trgm similarity ≥ 0.7 within 48h window
- **Given** the `pg_trgm` extension is installed and an article persisted within the last 48 hours has `title="Stocks Rise on Jobs Report"` and a known first paragraph
- **When** a new ingest produces an article with `title="Stocks Climb After Jobs Data"` and a similar first paragraph
- **Then** the trigram similarity score on `(title || ' ' || first_paragraph)` is computed, if `≥ 0.7` the new article is treated as a duplicate, the earliest-published version is kept as canonical, the later article's source is appended to `additional_sources`, and counter `dedup_trgm_hits` is incremented
- **Modules:** dedup
- **Surface:** api

## AC-18: Duplicates are excluded from every user's feed
- **Given** an article is marked as a duplicate in the dedup step
- **When** any user queries `/api/feed`
- **Then** the duplicate row is never returned (only the canonical row may be returned), and the canonical card's UI shows source attribution for all merged sources in the format "Source A · Source B · Source C"
- **Modules:** dedup, feed-api, feed-ui
- **Surface:** visual, api

#### Capability C-5 — AI Summaries

**User Story US-5.** *As a user, I want a 1-paragraph summary on each card so I can decide in seconds whether to read deeper.*

## AC-19: Every non-duplicate article gets a Haiku summary at ingest time
- **Given** an article passes ingest + dedup
- **When** the article is processed by the summarizer module
- **Then** Claude Haiku is invoked with the article's title + body_excerpt, a 50–80 word paragraph is returned and stored in `articles.summary`, and `summary_failed = false`; no Claude call is made in the feed read path
- **Modules:** summarizer
- **Surface:** api

## AC-20: Summary failures retry 3× with exponential backoff
- **Given** the Claude API returns 5xx or times out for an article's first summary attempt
- **When** the summarizer module retries
- **Then** retries occur at 1s, 4s, and 16s intervals (exponential backoff with jitter), if all 3 retries fail the article row is updated with `summary_failed = true` and `summary_failed_reason`, and the article is excluded from feed queries
- **Modules:** summarizer
- **Surface:** api

## AC-21: Daily Claude spend is monitored and remains ≤ $30/month target
- **Given** a daily Claude API usage roll-up job
- **When** the daily total is computed from the response usage data
- **Then** a row is written to a `claude_spend_daily` table with `(date, total_usd, articles_summarized)`, and if the rolling 30-day total exceeds $30 a warning is logged (not enforced as a hard block in V1)
- **Modules:** summarizer, cost-monitor
- **Surface:** api

## AC-COST: Ingestion service enforces daily spend cap at $25 (83% of $30 limit)
- **Given** the ingestion service is processing articles and generating summaries
- **When** the estimated daily Claude API spend reaches $25 (≈83% of the $30/month cap)
- **Then** AI summary generation is paused and a WARN-level log is emitted. Articles ingested after this point receive a 'Summary unavailable' placeholder instead of a Claude summary. The daily counter resets at midnight UTC. The counter is calculated as: `tokens_used × Haiku rate` where Haiku input rate is $0.00025/1K tokens and output rate is $0.00125/1K tokens.
- **Note:** Cost enforcement is a server-side safeguard only. It does not block article display for articles that have already been successfully summarized and ingested. Users will always see previously-summarized articles in their feed; the cost cap only pauses NEW summary generation after the threshold is crossed.
- **Modules:** summarizer, cost-monitor, ingestion-scheduler
- **Surface:** api

#### Capability C-6 — Swipe Feed

**User Story US-6.** *As a user, I want to swipe through cards one at a time, right to save, left to dismiss, so that triaging news feels like a 30-second exercise instead of 10 minutes of clicking.*

## AC-22: Feed displays one card at a time from a Tinder-style stack
- **Given** the user is authenticated and lands on `/feed` with eligible articles
- **When** the feed renders
- **Then** exactly one card is fully visible and interactive at any moment, the next card is visually peeking (slight z-axis hint) but not interactive, and the card shows: title, source(s), relative `published_at` (e.g., "3h ago"), topic tag chip(s), and AI summary paragraph
- **Modules:** feed-ui
- **Surface:** visual

## AC-23: Feed query excludes saved, dismissed, and summary-failed articles
- **Given** the user has 5 saved articles, 12 dismissed articles, and 30 articles whose topics match theirs (of which 2 have `summary_failed=true`)
- **When** the feed query is issued for that user
- **Then** the returned array excludes all 5 saved + all 12 dismissed + the 2 failed, leaving at most 11 candidates ordered by `published_at DESC`
- **Modules:** feed-api
- **Surface:** api

## AC-24: Right-swipe (or `→` arrow key) saves the article
- **Given** the user is viewing card C on the feed
- **When** they perform a right-swipe gesture (touch) OR press the `→` arrow key (keyboard)
- **Then** a row is inserted into `saved` with `(user_id, article_id=C.id, saved_at=now)`, the card animates off-screen to the right, the next card animates into the active position within 150 ms (p95), and the action is reversible via Saved-list removal (re-eligibility per AC-30)
- **Modules:** feed-ui, gesture-engine, saved-api
- **Surface:** visual, api

## AC-25: Left-swipe (or `←` arrow key) permanently dismisses the article
- **Given** the user is viewing card C on the feed
- **When** they perform a left-swipe gesture OR press the `←` arrow key
- **Then** a row is inserted into `dismissed` with `(user_id, article_id=C.id, dismissed_at=now)`, the card animates off-screen to the left, the next card animates in within 150 ms (p95), and the article is excluded from this user's feed forever (V1 — no cooldown)
- **Modules:** feed-ui, gesture-engine, feed-api
- **Surface:** visual, api

## AC-FEED-DISMISS-UNDO: Left-swipe shows a 5-second undo toast
- **Given** the user has just dismissed a card (left-swipe or `←` arrow key)
- **When** the card animates off-screen
- **Then** a 5-second toast appears at the bottom of the screen with the text "Dismissed — Undo?" and an "Undo" button. The DB write (insert into dismissed table) is delayed until the toast expires OR the next card is swiped. If the user taps "Undo" within 5 seconds, the article is removed from the dismissed table and returns to the top of the feed stack. If the toast expires or the user swipes the next card, the dismissed entry is committed to the database.
- **Modules:** feed-ui, gesture-engine, feed-api
- **Surface:** visual, api

## AC-26: Tapping outside the swipe area opens article detail
- **Given** the user is viewing card C
- **When** they tap/click on the card body (not on the explicit save/dismiss buttons and not within the swipe-drag threshold)
- **Then** the route changes to `/article/:id` where `:id = C.id`, the article detail view renders, and back-navigation returns to the feed with C still in the active position (state preserved)
- **Modules:** feed-ui, detail-ui, routing
- **Surface:** visual

## AC-27: Feed prefetches next 10 cards; first-card render p95 ≤ 1.5s
- **Given** a 25 Mbps connection
- **When** the user navigates to `/feed`
- **Then** the first card is fully rendered (title + summary + tags visible, gestures interactive) in p95 ≤ 1.5 s, and the next 10 candidate articles are fetched in a single background request so swipe-to-next latency is p95 ≤ 150 ms
- **Modules:** feed-ui, feed-api
- **Surface:** visual, api

## AC-28: Prefetch failure shows inline retry banner and auto-retries once
- **Given** the user has swiped through 9 of 10 prefetched cards and the next prefetch network request fails
- **When** the user reaches the 10th card and the buffer is empty
- **Then** an inline retry banner appears at the top of the active card reading "Refreshing feed…", the system auto-retries the prefetch exactly once after a 2-second delay, on success new cards load seamlessly, and on a second failure the banner updates to "Connection issue — tap to retry" with a manual retry control
- **Modules:** feed-ui, feed-api
- **Surface:** visual

## AC-29: Empty state differentiates "all caught up" vs "broaden topics"
- **Given** the feed query returns zero candidates
- **When** the empty state renders
- **Then** if zero candidate articles exist in the last 7 days for the user's selected topics → show "Try broadening your topics" with a CTA linking to Settings; otherwise (some articles exist in the last 7 days but all have been swiped) → show benign "You're all caught up — check back later" without a topic-change CTA
- **Modules:** feed-ui, feed-api
- **Surface:** visual, api

## AC-ONBOARD-SWIPE: Gesture hint overlay on first feed visit
- **Given** a user logs in for the first time and navigates to the feed
- **When** the feed first renders
- **Then** a gesture hint overlay is shown: left card edge shows a red X symbol, right card edge shows a green bookmark symbol. The overlay auto-dismisses after 3 seconds or on first swipe gesture (whichever comes first). The overlay never re-appears on subsequent feed visits.
- **Modules:** feed-ui, gesture-engine
- **Surface:** visual

## AC-ANALYTICS-1: Rage-dismiss events are logged from the frontend
- **Given** the frontend renders a card and the user swipes it
- **When** a card is dismissed (left-swipe) within 2000ms of card render
- **Then** the frontend logs a swipe event with timestamp delta (time from render to swipe). Events are tagged as `rage_dismiss=true`. Events are sent to a `/api/events` endpoint with the article_id, user_id, and event metadata, stored in Postgres for aggregate reporting by topic. These events power the rage-dismiss success metric tracking.
- **Modules:** feed-ui, gesture-engine, feed-api
- **Surface:** visual, api

#### Capability C-7 — Saved List

**User Story US-7.** *As a user, I want a Saved screen where every right-swipe lands, ordered newest first, so I never lose an article I meant to read later.*

## AC-30: Saved list shows all right-swiped articles newest-first
- **Given** the user has saved 7 articles across multiple sessions
- **When** they navigate to `/saved`
- **Then** all 7 articles appear, ordered by `saved_at DESC`, each row shows title, source attribution, AI summary, and a relative `saved_at` timestamp ("2h ago")
- **Modules:** saved-ui, saved-api
- **Surface:** visual, api

## AC-31: Removing an item from Saved is un-save (re-eligible if not dismissed)
- **Given** an article A is in the user's Saved list and NOT in their dismissed list
- **When** the user clicks the "Remove" / unsave control on A's row
- **Then** the row in `saved` is deleted, A disappears from `/saved` immediately, A becomes eligible for the feed query again (will re-appear when its topic + freshness conditions are met) — explicitly accepted as rare but intentional V1 behavior
- **Modules:** saved-ui, saved-api, feed-api
- **Surface:** visual, api

## AC-32: Tapping a Saved row opens article detail
- **Given** the user is on `/saved` with at least one saved article
- **When** they tap a row
- **Then** the route changes to `/article/:id`, the detail view renders, and back-navigation returns to `/saved` with scroll position preserved
- **Modules:** saved-ui, detail-ui, routing
- **Surface:** visual

## AC-SAVED-PAGE: Saved list is virtualized with pagination
- **Given** the user navigates to `/saved`
- **When** the page loads with saved articles
- **Then** the saved list is virtualized and supports pagination. Initial load fetches 20 items. Scrolling to within 3 items of the list end triggers the next page fetch (20 items per page). There is no hard cap on saved list size.
- **Modules:** saved-ui, saved-api
- **Surface:** visual, api

#### Capability C-8 — Article Detail

**User Story US-8.** *As a user, I want a detail view with the full excerpt, the summary, source attribution, and a link out to the original, so I can decide depth-of-read.*

## AC-33: Detail view shows excerpt, summary, sources, and external link
- **Given** an article with `id=A` exists
- **When** the user navigates to `/article/A`
- **Then** the page renders the article title (`h1`), all merged source names, relative `published_at`, the AI summary paragraph, the full `body_excerpt`, and a "Read original" link with `target="_blank"` and `rel="noopener noreferrer"` pointing to `source_url`
- **Modules:** detail-ui
- **Surface:** visual

## AC-34: Detail view is reachable from both feed and Saved
- **Given** the same article `A` is currently in the feed AND in the user's Saved list
- **When** the user navigates to `/article/A` from either entrypoint
- **Then** the same detail view renders identically, and back-navigation returns to the originating surface (`/feed` or `/saved`) with its prior state intact
- **Modules:** detail-ui, routing
- **Surface:** visual

#### Capability C-9 — Settings

**User Story US-9.** *As a user, I want to adjust my topics, see my email, and log out from one place.*

## AC-35: Settings shows email, saved-count, and editable topics
- **Given** an authenticated user with email `e@example.com`, 12 saved articles, and topics `["tech","world"]`
- **When** they navigate to `/settings`
- **Then** the page displays `e@example.com`, "12 saved articles", and the 5 topic chips with `tech` + `world` shown as selected
- **Modules:** settings-ui, user-prefs, saved-api
- **Surface:** visual, api

## AC-36: Topic changes take effect on next feed query
- **Given** the user has `tech` selected and is on `/settings`
- **When** they toggle `science` on and click "Save changes"
- **Then** `users.topics` is updated to `["tech","science"]`, a success toast confirms the save, and navigating to `/feed` issues a fresh query that returns articles matching either `tech` OR `science`
- **Modules:** settings-ui, user-prefs, feed-api
- **Surface:** visual, api

## AC-37: Settings enforces ≥1 topic invariant
- **Given** the user has only `tech` selected
- **When** they attempt to deselect it (leaving zero topics)
- **Then** the deselection is blocked client-side, an inline hint reads "Keep at least one topic selected", and the "Save changes" button stays in its prior valid state — the persisted topics array never becomes empty
- **Modules:** settings-ui
- **Surface:** visual

## 5. Non-Functional Requirements Summary

NFRs are detailed in `nfr-manifest.md` (Gate 2 parallel artifact). Headline targets:

- **Performance:** feed first-card p95 ≤ 1.5s; swipe-to-next p95 ≤ 150ms; ingest job ≤ 10 min.
- **Reliability:** 99% uptime; per-source ingestion isolation; degraded-summary articles withheld. Claude summary failure rate must not exceed 5% of ingested articles per day. Feed cards without summaries display a 'Summary unavailable' placeholder. Monitoring must alert if summary_failed rate exceeds 5% in a rolling 24-hour window.
- **Security:** magic-link tokens ≥128 bits, single-use, 30-min TTL; HTTP-only Secure cookies; HSTS; per-user data scoped server-side.
- **Cost:** Claude ≤ $30/month; NewsAPI within free tier.
- **Accessibility:** WCAG 2.1 AA contrast; keyboard equivalents for swipe; screen-reader labels on cards.
- **Privacy:** email-only PII; no third-party trackers; admin-mediated deletion within 7 days.

## 6. Risks & Open Questions

### 6.1 Risks

- **R-1.** GDELT integration complexity — flagged in requirements as the riskiest source. Mitigation: GDELT module is isolated with a stub interface; can be disabled in V1 if integration fails without affecting NewsAPI + RSS.
- **R-2.** pg_trgm threshold (0.7) may produce false-positive merges. Mitigation: log every merge with similarity score for offline review during beta; the threshold becomes a per-environment config if false positives exceed 5%.
- **R-3.** Claude API price changes could exceed $30/month cap. Mitigation: daily spend roll-up + alert at 80% of cap (AC-21).
- **R-4.** Magic-link email deliverability (spam folder, transactional bounce) is the only auth path. Mitigation: pick a reputable provider in Gate 5; surface deliverability metrics post-launch.

### 6.2 Open Questions (deferred from Gate 1)

- **OQ-1.** Initial curated RSS feed list — deferred to ingestion module spec at Gate 3.
- **OQ-2.** Hosting target (Vercel + managed Postgres vs single VPS) — Gate 5 (architecture).
- **OQ-3.** Email provider (SES / Postmark / Resend) — Gate 5.
- **OQ-4.** Dedup canonical preference (earliest-published vs most-authoritative) — V1 default is earliest; revisit post-beta.
- **OQ-5.** pg_trgm threshold tunability — deferred until beta tuning data exists.
- **OQ-6.** `tsvector` column at table creation for V2 search — schema decision at Gate 3.
- **OQ-7.** Sub-topic filtering scope (e.g. AI/cybersecurity within Tech, startups/markets within Business) — should this be V1.1 scope or moved into V1? Decision gate: before Gate 3 module decomposition.

## 7. Approval Checklist

- [x] Posture-correct sections present (greenfield → full PRD with success metrics)
- [x] Baseline surface ACs injected (AC-V1..V4 for visual surface)
- [x] Every FR mapped to at least one AC
- [x] Every AC is testable (Given/When/Then, observable outcome, numeric where applicable)
- [x] All 4 resolved assumptions reflected in ACs (A-1 → AC-29, A-2 → AC-31, A-3 → AC-6, A-4 → AC-28)
- [x] Capability map ties ACs to provisional modules (Gate 3 will refine)
- [x] Out-of-scope items explicitly enumerated
- [x] flow-manifest.md emitted in parallel (visual surface requirement)
