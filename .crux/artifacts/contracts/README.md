# Contracts Index — NewsApp Gate 3

Each `contract://<slug>.yaml` referenced from `modules.contract.yaml`
is a typed interface stub authored as one row in this index. At Gate 5,
each row expands into its own file with the full operation signature.
This single-file index is the G3-coherent form per Sprint 28 §7: every
non-TBD integration_point has a contract id with a fixed operation
shape that downstream gates can prove.

> **Codex §18.9 reminder.** Coherence, not proof. G7A proves the seams.

| contract id | producer → consumer | operation shape | AC coverage |
|---|---|---|---|
| session-read.yaml | auth-session → app-shell, feed-api, saved-api, settings-ui, user-prefs | `readSession(cookieHeader) → Session \| null`; throws SessionExpiredError | AC-4, AC-5 |
| saved-count.yaml | saved-api → app-shell | `count() → number` | AC-35 |
| routing-mount.yaml | routing → app-shell | mount React Router with the 7 routes; emits `route-changed(path)` | AC-V2 |
| route-guard.yaml | auth-session → routing | `requireSession(path) → redirect("/login") \| pass` | AC-V2, AC-26, AC-32 |
| onboarding-guard.yaml | user-prefs → routing | `requireOnboarded(userId) → redirect("/onboarding") \| pass` (gates `/feed` on first login) | AC-7 |
| feed-candidates.yaml | feed-api → feed-ui | `fetchCandidates(cursor, limit) → FeedPage { items, nextCursor }` | AC-23, AC-27, AC-28, AC-29 |
| save-article.yaml | saved-api → feed-ui, article-detail-ui | `save(articleId) → void`; idempotent | AC-24 |
| dismiss-article.yaml | dismissed-store (via feed-api) → feed-ui, article-detail-ui | `dismiss(articleId) → void`; supports `undoDismiss(articleId)` within 5s window | AC-25, AC-FEED-DISMISS-UNDO |
| prefs-read.yaml | user-prefs → feed-ui, feed-api, settings-ui | `read(userId) → { topics, onboardingComplete }` | AC-9, AC-36 |
| article-by-id.yaml | feed-api → article-detail-ui | `fetchArticleById(id) → ArticleDetail` | AC-33, AC-34 |
| saved-list-page.yaml | saved-api → saved-list-ui | `list({cursor, limit:20}) → SavedPage` | AC-30, AC-SAVED-PAGE |
| unsave-article.yaml | saved-api → saved-list-ui | `unsave(articleId) → void` | AC-31 |
| update-topics.yaml | user-prefs → settings-ui, onboarding-ui | `setTopics(userId, topics) → void`; rejects empty array | AC-9, AC-36, AC-37 |
| logout.yaml | auth-session → settings-ui | `invalidateSession(sessionId) → void`; clears cookie | AC-5 |
| rage-dismiss-aggregate.yaml | feed-api → settings-ui | `getRageDismissAggregateByTopic(userId) → TopicRageRate[]` | AC-TOPIC-FILTER-METRIC |
| request-magic-link.yaml | auth-magic-link → auth-ui | `requestMagicLink(email) → RequestResult` (silent success per AC-2, AC-6) | AC-1, AC-2, AC-6 |
| verify-magic-link.yaml | auth-magic-link → auth-ui | `verifyMagicLink(token) → VerifyResult` | AC-1, AC-3 |
| initial-topics.yaml | user-prefs → onboarding-ui | `setTopics(userId, topics)` + `markOnboardingComplete(userId)` | AC-7, AC-8, AC-9, AC-ONBOARD-COMPLETE |
| send-magic-link-email.yaml | email-delivery → auth-magic-link | `sendMagicLink(to, link) → DeliveryReceipt` | AC-1 |
| check-rate-limit.yaml | rate-limiter → auth-magic-link, feed-api | `check(key, limit, windowSec) → RateLimitResult` | AC-6, AC-ANALYTICS-1 |
| create-session.yaml | auth-session → auth-magic-link | `createSession(userId) → SessionCookie` | AC-4 |
| ingestion-source.yaml | ingestion-{newsapi,gdelt,rss} → ingestion-scheduler | `fetchBatch(since) → RawArticle[]`; `normalize(raw) → NormalizedArticle[]` | AC-10, AC-11, AC-12, AC-13 |
| dedup-pipeline.yaml | dedup → ingestion-scheduler | `dedupByUrl(article)` then `dedupByTrgm(article, 48h)` chained | AC-16, AC-17, AC-18 |
| dedup-input.yaml | dedup → ingestion-{newsapi,gdelt,rss} | `dedupByUrl(NormalizedArticle) → DedupResult` (called before commit) | AC-16, AC-18 |
| summarize-article.yaml | summarizer → ingestion-scheduler | `summarizeArticle(articleId) → SummaryResult`; retries 3× per AC-20 | AC-19, AC-20 |
| cost-check.yaml | cost-monitor → summarizer, ingestion-scheduler | `checkBudget(dateUtc) → { usd, capped }` | AC-21, AC-COST |
| cost-record.yaml | cost-monitor → summarizer | `recordSpend(date, usd, articlesSummarized) → void` | AC-21 |
| send-operator-alert.yaml | email-delivery → ingestion-scheduler | `sendAlert(to, subject, body) → DeliveryReceipt` when ALERT_EMAIL set | AC-NEWSAPI-ALERT |
| saved-ids-read.yaml | saved-store → feed-api | `getSavedIds(userId) → string[]` (exclude-set for feed query) | AC-23 |
| dismissed-ids-read.yaml | dismissed-store → feed-api | `getDismissedIds(userId) → string[]` | AC-23, AC-25 |
| saved-store-ops.yaml | saved-store → saved-api | `save / unsave / list / count` ops surface | AC-24, AC-30, AC-31, AC-SAVED-PAGE |

## TBDs at G3

None. All integration_points are typed by id. Vendor selection for
`email-delivery` (OQ-3) is a behavioural TBD inside the adapter
boundary and does NOT affect the contract shape — `sendMagicLink(to,
link) → DeliveryReceipt` is stable regardless of SES vs Postmark vs
Resend (G5 architecture decision).
