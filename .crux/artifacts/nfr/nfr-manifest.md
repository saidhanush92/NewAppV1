# NFR Manifest — NewsApp · Gate 2

schema: docs/MANIFEST-SCHEMAS.md#nfr-manifest
posture: greenfield
surface: web
gate: 2

---

## security

- auth_model: session-cookie
- auth_model_notes: magic-link (cryptographically random token, ≥128-bit entropy, single-use, 30-min TTL) issues http-only session cookie
- session: http-only cookie, Secure flag, SameSite=Lax, 30-day lifetime, server-side invalidation on logout
- transport: TLS everywhere; HSTS enabled in production (max-age ≥ 31536000)
- secret_handling: env-var-only
- data_classification: pii
- data_classification_notes: email address is the only PII collected; no payment data, no analytics trackers
- threat_model: deferred
- threat_model_notes:
  - owner: Sai Dhanush
  - due_gate: 5
  - note: threat model document to be produced at Gate 5 architecture phase
- rate_limiting:
  - magic-link request endpoint: ≤ 5 per email per hour (source: NFR-SEC-6)
  - feed / save / dismiss endpoints: ≤ 60 req/min per authenticated user, enforced in Node.js app-layer middleware (source: resolved A-4)
- access_isolation: per-user data (saved, dismissed, topics) is scoped server-side; every API query enforces user_id = session.user_id
- external_links: all article outbound links use rel="noopener noreferrer" and open in a new tab
- verification: security-reviewer agent at Gate 7 pre-merge; OWASP Top-10 checklist in harness spec

---

## pii_redaction

- policy: emails and user identifiers are scrubbed from all operational log streams before write
- mechanism: logging middleware replaces user.email with user_id (UUID) in all log records
- scope: applies to auth logs, rate-limiter throttle logs, ingestion logs, error logs
- check: integration test asserts no @-containing strings appear in log output for auth and rate-limit flows
- severity: CRITICAL

---

## performance

- latency_p95_feed_first_card_ms: 1500
  - condition: ≥ 25 Mbps connection, cold load; measured after hydration completes
  - source: NFR-PERF-1
  - check: Playwright e2e timing assertion on feed route; CI synthetic test
  - note: FCP measures first contentful paint including skeleton loader. first_card_interactive measures time from hydration complete to first swipeable card rendered.

- latency_p95_swipe_next_card_ms: 150
  - condition: cards prefetched in batches of 10; client-side transition after prefetch
  - source: NFR-PERF-2
  - check: Playwright e2e timing assertion on swipe gesture; client-side performance.now() logged in dev mode

- read_path_llm_calls: 0
  - constraint: summaries served from Postgres only; no on-demand Claude API calls in the feed/saved/detail read path
  - source: NFR-PERF-3 / FR-SUM-3
  - check: integration test asserts no outbound Anthropic calls during feed/saved/detail handler execution

- ingestion_job_wall_time_max_min: 10
  - condition: full 4-source batch (NewsAPI + GDELT + RSS); measured on dev box or CI runner
  - source: NFR-PERF-4 (cadence is 6-hourly; job must complete well within that window)
  - check: ingestion job emits start/end timestamps to structured log; alert if duration > 10 min

- bundle_size_js_gzip_kb: 200
  - scope: feed page entry chunk (heaviest page — includes gesture library + React + routing)
  - source: resolved A-2
  - check: Vite/Next build output parsed by bundlesize or similar; CI fails if > 200 KB gzipped

- bundle_size_css_gzip_kb: 50
  - scope: global + feed page combined
  - source: web/performance.md app-page tier baseline
  - check: same bundlesize CI check as JS

- core_web_vitals:
  - LCP_ms: 2500
  - INP_ms: 200
  - CLS: 0.1
  - FCP_ms: 2500
  - TBT_ms: 200
  - check: Lighthouse CI on feed route; thresholds in lighthouserc.json
  - note: FCP adjusted to 2500ms for realistic React CSR with skeleton loading behavior

---

## reliability

- uptime_slo: 99% per calendar month (~7.2 hrs allowed downtime/month)
  - source: NFR-REL-4 + resolved A-1
  - measurement: uptime monitoring ping every 60 s (tool: tbd_check — hosting provider uptime monitor or UptimeRobot)
  - degraded_ingestion_excluded: yes — one source temporarily down does not count as an outage

- ingestion_fault_isolation: per-source; failure of any single source (NewsAPI / GDELT / RSS) does not halt or error the batch for the other sources
  - source: NFR-REL-1
  - check: integration test injects source errors and asserts remaining sources complete

- summary_failure_handling: articles with persistent summary failure (3 retries with exponential backoff exhausted) are marked summary_failed=true and excluded from feed; they are never surfaced broken
  - source: NFR-REL-2 / FR-SUM-4
  - check: unit test asserts feed query WHERE summary_failed=false

- backup:
  - type: Postgres logical backup
  - retention_days: 7
  - cadence: daily
  - source: NFR-REL-3
  - check: tbd_check — backup job run verification log; restore drill quarterly (manual, deferred to ops runbook)

- rpo: 24h — matches nightly backup cadence. Data loss window is at most one day of user interactions (swipes, saves).

- rto: 4h — acceptable for private beta with no SLA commitments. Target: service restored within 4 hours of confirmed outage.

- magic_link_expiry_enforcement: tokens expire after 30 min and are single-use; expired/replayed tokens return 401
  - source: FR-AUTH-3
  - check: unit test on token validation logic
  - note: TTL extended to 30 minutes for corporate email scanning compatibility

---

## cost

- claude_api_monthly_cap_usd: 30
  - source: NFR-COST-1
  - basis: ~500 ingested articles/day × ~$0.001/article (Claude Haiku) × 30 days ≈ $15/month actual; $30 is 2× headroom
  - check: daily spend alert via Anthropic dashboard or API usage webhook; alert at $20/month (67% of cap)

- newsapi_daily_requests_cap: 100
  - source: NFR-COST-2 (free-tier limit)
  - basis: 4 ingestion runs/day × up to 25 requests per run = ~100 requests; stays within free tier
  - check: NewsAPI response headers log remaining quota; alert if daily total approaches 80 requests

- cost_per_article_target_usd: 0.002
  - source: FR-SUM-5
  - check: ingestion job logs token counts per article; alert if rolling average exceeds $0.002

- summary_failed_rate: max 5% per rolling 24h window; alert at threshold

- cost_enforcement: ingestion pauses Claude summaries when daily estimated spend hits $25; WARN log emitted

- saved_list_virtualization: required NFR — saved list must support virtualized rendering for 500+ items

- swipe_onboarding: first-visit gesture hint overlay required; auto-dismiss after 3s or first swipe

- newsapi_budget_alert: WARN log + ALERT_EMAIL notification when daily request count hits 80/100

- magic_link_ttl: 30 minutes (extended from 15min for corporate email scanning compatibility)

---

## design_nfr

- auto_fail_signatures:
  - uniform card grid with identical height/width and no visual hierarchy
  - default shadcn/tailwind card component with no customisation
  - generic hero CTA (headline + gradient blob + button) as landing state
  - flat layout with no depth, layering, or motion
  - uniform border-radius and shadow across every component
  - safe gray-on-white palette with single accent color
  - unmodified library defaults passed as finished design
- check: design-review agent runs impeccable detect on mock.html before any LLM critique
- required_qualities_minimum: 4
- reference: web/design-quality.md

---

## accessibility

- conformance_scope: WCAG 2.1 AA applies to: (1) text contrast ≥ 4.5:1, (2) keyboard equivalents for swipe gestures, (3) screen-reader labels on interactive elements. Full gesture AA (aria-live, focus management for swipe) is explicitly deferred post-beta. (source: resolved A-3; aligned with PRD AC-V4)
- keyboard_equivalents:
  - left-arrow key → dismiss (mirrors left-swipe)
  - right-arrow key → save (mirrors right-swipe)
  - source: NFR-A11Y-1 / FR-FEED-6
  - check: Playwright keyboard navigation test on feed route

- color_contrast:
  - standard: WCAG 2.1 AA (≥ 4.5:1 for normal text, ≥ 3:1 for large text and interactive elements)
  - source: NFR-A11Y-2
  - check: axe-core automated scan in Playwright test suite; CI fails on contrast violations

- screen_reader_labels:
  - targets: swipe buttons (save / dismiss), card content regions (title, source, summary, topic tag)
  - implementation: aria-label or aria-labelledby on interactive elements; role="article" on cards
  - source: NFR-A11Y-3
  - check: axe-core automated scan; manual VoiceOver/NVDA spot-check on release candidate

---

## observability

- structured_logging:
  - format: JSON to stdout
  - fields: timestamp, level, request_id, user_id (hashed), action, duration_ms, error (if any)
  - check: log schema validated by unit test on logger module

- ingestion_metrics:
  - emitted_per_run: source_name, articles_fetched, articles_deduped, articles_ingested, articles_summary_failed, duration_ms
  - check: ingestion integration test asserts all metric fields present in log output

- feed_api_metrics:
  - emitted_per_request: latency_ms, articles_returned, user_topics_count
  - check: tbd_check — APM or log aggregator query (tool TBD at architecture gate)

- alerting:
  - claude_spend_alert_usd_per_day: 1.00 (triggers if daily Claude spend exceeds $1; ~$30/month run rate)
  - ingestion_job_overrun_alert_min: 10
  - uptime_alert_threshold: any 5-min window with 0 successful health-check pings
  - check: tbd_check — alerting platform TBD at architecture gate (Gate 5)

- health_endpoint:
  - path: GET /api/health
  - response: { status: "ok" | "degraded", db: "ok" | "error", last_ingestion_at: ISO8601 }
  - check: e2e test asserts 200 + schema match

---

## data_retention

- articles_table:
  - ingest_window: articles older than 7 days at ingest time are not ingested (source: FR-ING-4)
  - stored_duration: indefinite in V1 (no purge job); revisit at V2 when volume warrants
  - check: ingestion unit test asserts published_at filter rejects articles > 7 days old

- dismissed_table:
  - retention: indefinite (permanent dismiss in V1; dismissed_at column reserved for V2 cooldown logic)
  - source: section 5.1 schema notes

- saved_table:
  - retention: until user removes item or requests account deletion

- backup_retention:
  - postgres_logical_backup_days: 7
  - source: NFR-REL-3
  - check: tbd_check — backup lifecycle policy verified in ops runbook

- pii_retention:
  - pii_fields: email only (users.email)
  - deletion_sla_days: 7 (admin purge on user request via email)
  - source: NFR-PRIV-2
  - check: manual ops checklist; CLI delete-user script to be specified in harness

---

## inferred_from

The following fields were set from compliance baselines or web/performance.md defaults because no explicit source signal existed in the PRD or grill summary. They require human review before Gate 7.

| Field | Value | Source |
|---|---|---|
| bundle_size_css_gzip_kb | 50 | web/performance.md app-page tier default |
| LCP_ms | 2500 | web/performance.md Core Web Vitals default |
| INP_ms | 200 | web/performance.md Core Web Vitals default |
| CLS | 0.1 | web/performance.md Core Web Vitals default |
| FCP_ms | 2500 | web/performance.md Core Web Vitals default (realistic React CSR) |
| TBT_ms | 200 | web/performance.md Core Web Vitals default |
| structured_logging.format | JSON to stdout | common observability baseline |
| articles_stored_duration | indefinite in V1 | no retention policy specified in PRD |

---

## tbd_fields

| Field | Location | Reason |
|---|---|---|
| threat_model | security.threat_model | No threat-model doc exists on disk; to be authored at Gate 5 (architecture) |
| uptime_monitor_tool | reliability.uptime_slo.check | Hosting provider not yet chosen (OQ-2 open); TBD at Gate 5 |
| apm_tool | observability.feed_api_metrics.check | APM/log aggregator platform TBD at Gate 5 |
| alerting_platform | observability.alerting.check | Alerting tool TBD at Gate 5 |
| backup_verification | data_retention.backup_retention.check | Depends on hosting provider; TBD at Gate 5 |
