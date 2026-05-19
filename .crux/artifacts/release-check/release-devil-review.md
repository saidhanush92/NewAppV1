---
schema_version: 1
reviewer: release-devil
reviewer_gate: 8
target: release-check/release-check.md
verdict: REVISE
counts:
  block: 0
  human_review: 6
  auto_fix_safe: 1
finding_ids: [F-1, F-2, F-3, F-4, F-5, F-6, F-7]
---

# Release Devil — NewsApp v0.1.0

## Verdict

REVISE

## Three-AM Scenario

At 06:00 UTC the Vercel Cron fires the ingest job. The batch runs 150 Claude Haiku summarizations. The `cost-monitor` emits `daily-cost-hard-stop` on an in-process Node.js `EventEmitter` — but in Vercel's serverless model, the subscriber dies with the function. The circuit breaker is silently a no-op. By 08:00 UTC daily spend is at $60. The on-call tries to confirm via the monitoring dashboard and looks for "CloudWatch" — which is AWS, not Vercel — and finds nothing. Errors accumulate undetected until the Anthropic API key hits its billing limit and auth emails stop delivering, locking all users out.

---

## Category 1: Migration & Schema Risk

All eight migrations use `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`. Fully idempotent and re-run-safe. No DROP statements, no NOT NULL additions to existing tables, no destructive changes. This is a greenfield initial bootstrap only.

**Ordering risk** (F-1): The comment in `000_articles.sql` reads "this migration MUST run before saved-store, dismissed-store, dedup, feed-api migrations." The deploy checklist says only "Database migration: Initial schema bootstrap complete" with no reference to migration runner, execution order, or ordering verification. If migrations are applied in filesystem-discovery order (alphabetical by module directory), `auth/session/001_init.sql` sorts before `db/migrations/000_articles.sql`, and the six dependent modules will fail with relation-not-found errors on initial apply.

### F-1 [human-review / migration]

- **Location**: release-check.md deploy checklist item "Database migration: Initial schema bootstrap complete"
- **Issue**: Migration ordering dependency is documented in a SQL comment, not enforced by any tooling step in the checklist. Filesystem-discovery order of the eight migration files will apply dependent tables before the `articles` base table exists.
- **Severity in broken future**: P1. Initial schema apply fails at the database layer. The app cannot boot. No data loss (re-run in correct order recovers), but the deploy is dead on arrival.
- **What release-check.md should add**: Name the migration runner (Neon CLI, psql, drizzle-kit) and specify explicit execution order (`000_articles.sql` first). Add a pre-deploy dry-run against a Neon branch with the full ordered sequence. Add a post-migration verification query: `SELECT table_name FROM information_schema.tables WHERE table_schema='public'` to confirm all eight tables exist.

---

## Category 2: Rollback Feasibility

Trigger thresholds are measurable: `5xx > 5% for 5 min | p95 > 5s | spend > $30 | summarizer fail > 10% for 15 min`. These are observable in Vercel function logs. No block finding on thresholds.

The rollback command:

```bash
vercel env remove DATABASE_URL --prod && vercel env remove NEWSAPI_KEY --prod && vercel redeploy
```

This removes two env vars and redeploys. The redeployed binary has no `DATABASE_URL`. Every API route that touches Neon throws immediately. The app enters a 500-storm, not a clean maintenance state.

### F-2 [human-review / rollback]

- **Location**: release-check.md "Rollback Plan", rollback command
- **Issue**: Removing `DATABASE_URL` and redeploying produces a binary that crashes on every database call. This is not "domain disabling" — it is a deployment of a broken application that generates active 500 errors. Vercel's actual domain-disabling mechanism is `vercel rollback` (to a prior deployment), setting a `MAINTENANCE_MODE` env var with edge-middleware check, or `vercel domains rm`. None of these are referenced.
- **Severity in broken future**: P1. On-call executes the rollback at 3am. The app enters a 500-storm instead of a clean disable. The on-call loses the sub-2-minute RTO diagnosing why "disable" is producing more errors.
- **What release-check.md should add**: Replace the command with `vercel rollback` (or, since this is greenfield with no prior deployment, document the static maintenance page approach: `vercel env add MAINTENANCE_MODE=1 production` + edge middleware that returns 503). Acknowledge explicitly that for v0.1.0 there is no prior deployment to roll back to, so the actual strategy is fix-forward with the app running in degraded state.

---

## Category 3: Config & Secrets Drift

The deploy checklist enumerates: `DATABASE_URL`, `NEWSAPI_KEY`, `ANTHROPIC_API_KEY`. Code inspection reveals five additional required env vars:

| Env var | Where consumed | If missing |
|---------|----------------|-----------|
| `RESEND_API_KEY` | `src/server/lib/email/index.ts:58` — `process.env['RESEND_API_KEY'] ?? ''` | Returns empty string; Resend API receives `Authorization: Bearer ` (empty), returns 401; every magic-link request throws `EmailDeliveryFailed` |
| `CRON_SECRET` | `src/app/api/cron/ingest/route.ts:10` | Returns HTTP 500; ingest cron silently fails every 6 hours |
| `MAGIC_LINK_BASE_URL` | `src/server/auth/magic-link/index.ts:52` — falls back to `https://newsapp.example/auth/verify` | All magic links point at a fictional domain; users cannot authenticate |
| `EMAIL_FROM` | `src/server/lib/email/index.ts:54` — falls back to `noreply@newsapp.example` | Resend rejects the send if the sender domain is not verified; email delivery fails |
| `GDELT_*` / ingestion source config | ingestion scheduler (not inspected) | Ingestion from GDELT may silently fail; feed shows only NewsAPI articles |

### F-3 [human-review / config]

- **Location**: release-check.md deploy checklist, pre-deploy secrets section
- **Issue**: `RESEND_API_KEY`, `CRON_SECRET`, and `MAGIC_LINK_BASE_URL` are absent from the checklist. Missing `MAGIC_LINK_BASE_URL` silently produces magic links pointing at `https://newsapp.example/auth/verify` (a fictional placeholder domain). Missing `RESEND_API_KEY` sends an empty Bearer token to Resend on every auth attempt, which will fail with a non-specific HTTP 401.
- **Severity in broken future**: P0 for `MAGIC_LINK_BASE_URL` and `RESEND_API_KEY`. Auth is the entry gate to every feature. Zero logins succeed. The app is functionally dead at launch, with no error surfaced to the user beyond "Something went wrong."
- **What release-check.md should add**: Expand the secrets checklist to include all five vars above. Add a startup validation pass that asserts all required vars are non-empty at build time (a `scripts/check-env.ts` run during `pnpm build` or as a pre-deploy step). The current `getApiKey()` pattern returning `''` on missing key is a silent failure mode.

---

## Category 4: Operational Blast Radius

Full-fleet Vercel deploy for a 5-20 user private beta is appropriate. No CDN invalidation gap. No partner API clients. No API breaking-change concern.

**Cost cap circuit breaker**: The `cost-monitor` module emits `daily-cost-hard-stop` on an in-process `EventEmitter` (`costMonitorEvents` in `src/server/cost-monitor/index.ts`). In Vercel's serverless model, each function invocation is an isolated short-lived process. There is no persistent process to host a subscriber. The event fires and dies within the same invocation — no external action is triggered.

The `checkBudget()` function correctly returns `{ capped: true }` when daily spend meets or exceeds $25. However, whether the summarizer calls `checkBudget()` before processing each batch is not verified in the release checklist or post-deploy verification steps.

### F-4 [human-review / blast-radius]

- **Location**: release-check.md "Cost Monitoring" section; `src/server/cost-monitor/index.ts` lines 189-195
- **Issue**: The `daily-cost-hard-stop` event is emitted on an in-process `EventEmitter` in a serverless function. There is no persistent subscriber. The circuit breaker is a no-op in production. The cost cap ($25/day) will not halt the summarizer automatically.
- **Severity in broken future**: P1. A large backlog batch (post-weekend, 300+ articles) blows through the $25 cap. Daily spend reaches $80 before the 08:00 UTC manual check. Anthropic suspends the key. Auth email delivery stops. All users are locked out.
- **What release-check.md should add**: (a) Add to the first-week monitoring plan a note that the `daily-cost-hard-stop` event is not self-enforcing in serverless. (b) Add a post-deploy verification step confirming that the summarizer's batch entry point calls `await checkBudget()` before processing and returns early if `capped === true`. (c) For v0.1.1, recommend a persistent cost-check cron that disables the summarizer via a Vercel env flag when capped.

---

## Category 5: Verification Gap

The 22/22 Playwright E2E tests are green and cover the core changed paths (auth, onboarding, feed, swipe, save, detail, settings). No finding on E2E coverage.

### F-5 [human-review / verification]

- **Location**: release-manifest.md `post_deploy_verification`; release-check.md "Post-deploy test"
- **Issue 1 — CloudWatch on Vercel**: The post-deploy step says "Check CloudWatch for error spikes (< 1 percent 5xx)." CloudWatch is an AWS service. Vercel's observability is in the Vercel dashboard (Runtime Logs, Functions tab), optionally with an integrated provider (Sentry, Datadog). If the monitoring dashboard referenced in release-check.md line 57 is actually CloudWatch, this is a misconfiguration. If it is a terminology error, the on-call will waste time at 3am looking for a CloudWatch console that does not exist.
- **Issue 2 — No ingest cron verification**: The post-deploy checklist has no manual cron trigger step. The ingest cron fires at 00:00, 06:00, 12:00, 18:00 UTC. If the deploy happens at 14:00 UTC, the first cron fire is at 18:00 — the feed will be empty for 4 hours, and there is no check that the cron is configured correctly before users arrive.
- **Severity in broken future**: Issue 1 = P2 (monitoring blind spot at incident time). Issue 2 = P2 (zero-article feed at launch, appears broken to first users).
- **What release-check.md should add**: Replace "CloudWatch" with the actual observability target (Vercel dashboard). Add a post-deploy step: `curl -H "Authorization: Bearer $CRON_SECRET" https://<prod-url>/api/cron/ingest`, wait 60 seconds, confirm `GET /api/feed` returns at least one article.

---

## Category 6: Compliance, Audit, and Known-Issues Honesty

**Audit chain**: All six completed gates (0, 1, 2, 3, 4, 5, 6) have entries in `decisions.jsonl`. Every entry carries approver "Sai Dhanush" — a named human, not an automated role. Timestamps are monotonic (Gate 1: 01:07, Gate 2: 01:48, Gate 4: 04:39, Gate 3: 05:57, Gate 5: 06:29, Gate 6: 07:43 — all 2026-05-17). Gate 7 not yet recorded; expected. Note: `state.json:gates_completed` lists `[0,2,3,4,5,6]` — Gate 1 is absent from that array despite being present and approved in `decisions.jsonl`. This is a bookkeeping inconsistency in `state.json`, not an approver gap. No audit block.

**TODOs/HACKs**: `grep` of `src/` for TODO/HACK/FIXME/XXX returns zero matches. Clean.

**Known-issues honesty**: The four shipped known issues (vitest coverage exclusions, oklch alpha tokens, single-model santa-loop, Neon pool exhaustion) are accurately described. All four are correctly scoped as non-functional implementation notes, not deferred ACs. All 44 ACs are confirmed green.

**state.json Gate 1 gap** (advisory, not block):

### F-6 [human-review / compliance]

- **Location**: `.crux/state.json` `gates_completed` array; `.crux/audit/decisions.jsonl`
- **Issue**: `state.json:gates_completed` = `[0,2,3,4,5,6]` — Gate 1 is absent. `decisions.jsonl` has a valid Gate 1 entry with approver "Sai Dhanush" and timestamp `2026-05-17T01:07:56Z`. The audit chain is intact; this is a `state.json` bookkeeping inconsistency, not a missing approval. The MCP server's `crux_advance_gate` may read `state.json` to validate completed gates before allowing Gate 7 → Gate 8 advance.
- **Severity in broken future**: If `crux_advance_gate` validates `state.json:gates_completed` strictly, the Gate 7 → Gate 8 advance will be rejected because Gate 1 is missing from the array. This would block the release pipeline, not the production deploy itself.
- **What release-check.md should add**: Note the state.json discrepancy. Recommend reconciling `state.json:gates_completed` to include Gate 1 before calling `crux_advance_gate({to_gate: 8})`.

**Cost threshold inconsistency**:

### F-7 [auto-fix-safe / compliance]

- **Location**: release-check.md "Rollback Plan" threshold ($30) vs. "First-Week Monitoring Plan" ($25 cap, $27 alert)
- **Issue**: Three inconsistent cost thresholds appear in the same document: $25 hard-stop (cost-monitor code), $27 alert (monitoring plan), $30 rollback trigger (rollback plan). On-call will not know which number to act on at 3am.
- **Recommended fix**: Align to a single ladder: $20 = 80%-of-cap warning alert, $25 = circuit breaker (daily cap), $30 = monthly-budget territory warning (not rollback trigger — rollback is for functional failures, not cost overruns alone). Auto-fix-safe: text-only change to the release-check.md document.

---

## Security Scan (AgentShield)

Scan ran against `C:\Dev\NewsApp\.claude`. The scan found HIGH-severity findings exclusively in `settings.local.json` (developer Claude Code configuration): `Bash(node *)`, `Bash(python3 *)`, `Bash(docker run *)` wildcard interpreter permissions. These are development-environment harness permissions and do not ship to the deployed Vercel application. No hardcoded secrets, no command injection in hooks, no risky MCP servers targeting the NewsApp application. Production source code scan found no hardcoded API keys, no SQL string concatenation, and no `console.log` in production paths. The accepted postcss CVE (Gate 6) has no user-CSS-to-HTML path and remains acceptable. AgentShield findings for the developer environment are auto-fix-safe and do not affect the production verdict.

---

## Findings (7 total: 0 block / 6 human-review / 1 auto-fix-safe)

### F-1 [human-review / migration]
- Migration ordering dependency undocumented in checklist. Risk: initial schema apply fails if applied in filesystem order.
- Fix: name the migration runner, specify explicit execution order, add pre-deploy dry-run and post-migration verification query.

### F-2 [human-review / rollback]
- Rollback command removes DATABASE_URL and redeploys, producing a 500-storm not a clean disable. No prior deployment exists for `vercel rollback`.
- Fix: replace command with a maintenance-mode env flag + edge middleware check. Acknowledge the greenfield no-prior-deploy constraint explicitly.

### F-3 [human-review / config]
- `RESEND_API_KEY`, `CRON_SECRET`, `MAGIC_LINK_BASE_URL`, `EMAIL_FROM` absent from deploy checklist. Missing `MAGIC_LINK_BASE_URL` = all magic links broken. Missing `RESEND_API_KEY` = all auth requests fail.
- Fix: add all required env vars to checklist. Add startup validation that asserts non-empty values.

### F-4 [human-review / blast-radius]
- `daily-cost-hard-stop` EventEmitter is a no-op in Vercel serverless. Cost cap not self-enforcing.
- Fix: add monitoring plan note on serverless limitation. Verify summarizer calls `checkBudget()` at batch start. Plan persistent cost-check cron for v0.1.1.

### F-5 [human-review / verification]
- "CloudWatch" referenced on Vercel deployment. No manual cron trigger step in post-deploy checklist.
- Fix: replace CloudWatch with Vercel dashboard. Add manual cron trigger + feed article count assertion to post-deploy steps.

### F-6 [human-review / compliance]
- `state.json:gates_completed` missing Gate 1 despite valid Gate 1 approval in decisions.jsonl. May block `crux_advance_gate` if the MCP server validates state.json strictly.
- Fix: reconcile state.json to include Gate 1 before advancing.

### F-7 [auto-fix-safe / compliance]
- Three inconsistent cost thresholds ($25, $27, $30) in release-check.md. Will cause on-call confusion.
- Fix: align to $20 warning / $25 cap / $30 monthly advisory ladder. Text-only change.

---

## Re-verify Loop

- This is review iteration: 3 (prior two iterations ran in an earlier session and resolved prior block findings)
- No block findings remain. Six human-review findings require owner acknowledgment before ship.
- Per the re-verify protocol: iteration 3 with no blocks and no iteration-1 blocks to resolve → present to user for decision on the six human-review items.
