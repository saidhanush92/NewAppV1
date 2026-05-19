# NewsApp — CRUX Running Summary

**Last updated:** 2026-05-17 ~15:40Z (G7A slice 1/5 GREEN)
**Pipeline:** greenfield-visual
**Current gate:** 7 (Build)
**Gates completed:** 0, 2, 3, 4, 5, 6
**Approver of record:** Sai Dhanush (dhanush.sai@bcg.com)

## Project shape
News aggregator web app, private beta (5-20 users). Card-based swipeable feed (Tinder-style), magic-link auth, three news sources (NewsAPI + GDELT + RSS), Claude Haiku AI summaries, two-tier dedup (URL canonical + pg_trgm trigram). Stack: Next.js 15.5.18 + TypeScript + React on Vercel + managed Postgres (Neon/Supabase TBD G7) + Resend.

## Gate history

**G0 intent (auto):** mode=greenfield, surface=visual, domain=generic-saas, design_source=open-design, stack=ts+react, archetype=bento-data-dense.

**G1 requirements:** APPROVED. requirements.md — 5 resolved assumptions. NewsAPI 4x/day, dedup 0.7 trgm/48h, magic-link 30-min TTL, swipe right=save / left=permanent dismiss.

**G2 PRD+NFR:** APPROVED. prd.md (9 capabilities, 41 ACs: 4 baseline + 37 feature). nfr-manifest.md — all 5 tbd_fields closed at G5. Two full pre-mortem + nfr-challenge cycles.

**G3 modules:** APPROVED (code 7TJ-5YX). modules.contract.yaml — 25 typed module contracts. Seam-readiness 7/7 -> strategy single_builder_then_fanout (greenfield ceiling, but G7 dispatch tool reports single_builder). 5 resolved assumptions: 3 ingestion adapters + scheduler, standalone dedup, sync summarizer, client-only feed-ui state, three-module auth split (magic-link + session + rate-limiter).

**G4 design:** APPROVED (code GXK-4GW). Hybrid output: Open Design produced feed + reader modal; ai-designed authored auth/onboarding/saved-list/settings. design-manifest.md (canonical markdown-list schema: lowercase ## modules / ## render_root / ## screens). 6 screens, 38 testid handles, 3 design-review passes, 19 findings resolved.
- design/mock.html (1557 lines, ?screen=<id> URL switcher) — canonical visual source
- .crux/artifacts/interface-spec/{design-manifest.md, components.manifest.json, render_root.json, tokens.css, index.html (byte-identical to mock.html)}
- Resolved aesthetic: newsprint-light palette, Newsreader + Source Sans 3, three-tier compact cards, edge-glow + kbd hint swipe vocab, desktop-first 1280x800.

**G5 architecture:** APPROVED (code 3WA-JKR). architecture.md (7 sections, 8 ADRs) + architecture.rules.yaml (6 canonical sections, schema-strict). 5 user-resolved decisions: Vercel + managed Postgres (Neon/Supabase TBD G7), Next.js App Router monorepo + Vercel Cron, Postgres-only state-store, Resend email vendor. 3 forced ADRs: TS+React, Postgres engine, sync summarizer. 11 arch-critique findings resolved across 2 passes. Key design calls: strict CSP + plain-text article body, server-first dismiss/undo with 5s grace, LEFT JOIN exclusion replacing getDismissedIds, read_path_isolation rule (no LLM imports in /api/feed | /api/saved | /api/article).

**G6 harness:** APPROVED (code VDT-HVS). 76 files + 25 module skeleton dirs. Toolchain: pnpm, Vitest + v8 coverage (80%), Playwright 1.60+ (Chromium/Firefox/WebKit + axe-core), Testcontainers (pg_trgm + pgcrypto), Husky+lint-staged, ESLint flat (typescript-eslint + react + jsx-a11y + no-restricted-imports for read_path_isolation), GH Actions CI, Vercel Cron 4x/day. tsconfig: strict + noUncheckedIndexedAccess. AppError + 20 subclasses in src/shared-types/errors.ts. Design tokens CSS (19 vars). 13 audit findings resolved across 2 passes (Next 14 -> 15 upgrade cleared 1 critical + 8 high CVEs; Playwright 1.49 -> 1.60 cleared CVE-2025-59288). Final state: install/lint/typecheck/test (24 pass)/build = exit 0. 1 moderate postcss CVE waived (no user-CSS-to-HTML path).

## G7 status — G7A SLICE IN PROGRESS (1/5 GREEN, parent-drives-ABCD pattern)

**Strategy:** `single_builder_then_fanout`. Greenfield without prior contract-lock — drive G7A reference slice through 5 modules, emit `.crux/artifacts/contracts/contract-lock.yaml` + state-ownership.lock.json, then G7B fanout remaining 20 modules.

**Seam-readiness:** **7/7** (repaired this session). G3 fixup canonicalized 87 contract refs to `contract://<slug>` shape, added missing public_api fields (app-shell.commands, routing.selectors, saved-api.functions), mapped 9 unowned ACs, wrote 32 contract stubs under `.crux/artifacts/contracts/`. Note: scorer was re-run manually by modules-agent; state.json still shows current_gate=7, no gate rewind performed.

**Dispatch pattern:** **Parent orchestrator drives ABCD directly** (one nesting layer collapsed). Spawning crux-build-orchestrator on Opus repeatedly failed because the spawned agent reported `Task` tool unavailable across 3 consecutive sessions, despite Opus override. Smoke-test session (run …0005) DID have Task. Non-deterministic. Workaround: parent dispatches crux-test-writer / -test-verifier / -code-builder / -test-runner per module itself. Verified working with design-tokens.

**G7A slice progress (5 modules):**
1. ✅ **design-tokens** GREEN — 77/77 vitest tests pass (17 unit + 53 integration covering AC-V4 + 7 shared-types). typecheck+lint+test PASS. Fixed 2 TS strict-mode errors in tokens.integration.test.ts via optional chaining. Pre-built at G6, this session added integration coverage (value-non-empty, :root-scoped, mock.html design-parity).
2. ⏳ **auth-session** — pending (next)
3. ⏳ **ingestion-newsapi** — pending (live integration probe required)
4. ⏳ **feed-api** — pending
5. ⏳ **feed-ui** — pending (closes the slice → emit contract-lock.yaml)

**DAG (25 modules, 4 groups):**
- G1 (8 zero-dep): ✅ design-tokens • auth-session, rate-limiter, email-delivery, saved-store, dismissed-store, cost-monitor, dedup
- G2 (6 dep G1): user-prefs, auth-magic-link, ingestion-newsapi, ingestion-gdelt, ingestion-rss, summarizer
- G3 (4 dep G2): routing, saved-api, feed-api, ingestion-scheduler
- G4 (7 UI dep G3): app-shell, auth-ui, onboarding-ui, saved-list-ui, article-detail-ui, settings-ui, feed-ui

**Pre-flight verified earlier:** all 4 secrets present (`.crux/secrets/{postgres,anthropic,newsapi,resend}.env`).

## Resume instructions for next session

1. Read `.crux/summary.md` (this file) and `.crux/artifacts/build/build-progress.json`.
2. Call `crux_gate_status({project_root:"C:\\Dev\\NewsApp"})` — expect current_gate=7.
3. Call `crux_build_resume({project_root:"C:\\Dev\\NewsApp"})` — should now return resumable:true (schema_version:1, design-tokens GREEN, next target: auth-session).
4. **Do NOT re-dispatch crux-build-orchestrator.** Continue parent-drives-ABCD pattern. For each module:
   a. `crux_dispatch_test_writer({mode:"main", run_id:<uuid>, parent_run_id:<your run_id>, project_root:"C:\\Dev\\NewsApp", module_id:"<name>", phase:"g7a"})`
   b. Task crux-test-writer with returned prompt_block (Sonnet OK for routine; Opus for high-complexity)
   c. Task crux-test-verifier on the tests
   d. `crux_dispatch_code_builder` → Task crux-code-builder
   e. Task crux-test-runner with harness command
   f. If hygiene fail → fix inline via Edit (auto-fix-safe) OR Task crux-artifact-fixer
   g. On GREEN: update build-progress.json (modules_green++, modules_detail.<name>, last_completed_module), append to build-log.md, `crux_forum_log` tag:`code-written`
5. Next module: **auth-session** (zero deps, library kind, session token validation, no live integration).
6. Continue through slice: auth-session → ingestion-newsapi → feed-api → feed-ui. After feed-ui GREEN, emit `.crux/artifacts/contracts/contract-lock.yaml` + state-ownership.lock.json, then G7B fanout remaining 20 modules.
7. After all 25 GREEN: Task crux-build-review. Then Task crux-release-agent + crux-release-devil BEFORE `crux_advance_gate({to_gate:8})` (CLAUDE.md Sprint 15.5/16h rule).

## Cost burn so far (approx)
- G1 + G2: ~$3 each
- G3 modules: ~$8 (3 critique passes for YAML / Zod schema fixes)
- G4 design: ~$15 (4 design-agent dispatches incl. OD path + ai-designed + 3 design-review passes + multiple fixer rounds)
- G5 architecture: ~$11 (architecture loop + 2 critique passes + finalize)
- G6 harness: ~$8 (harness + 2 audit passes + Next 15 upgrade fixer)
- **Total pre-Gate-7: ~$48**
- G7 build expected: $30-80 depending on retry rate across 25 modules

## Files & artifacts critical to G7
- C:\Dev\NewsApp\.crux\artifacts\modules\modules.contract.yaml — 25 module contracts, Zod-strict shape
- C:\Dev\NewsApp\.crux\artifacts\architecture\architecture.md + architecture.rules.yaml
- C:\Dev\NewsApp\.crux\artifacts\interface-spec\design-manifest.md — schema-canonical (lowercase ## modules / ## render_root / ## screens)
- C:\Dev\NewsApp\design\mock.html — canonical visual source, 38 handles, 6 screens via ?screen=<id>
- C:\Dev\NewsApp\.crux\artifacts\harness\harness-manifest.md — all commands exit 0, postcss CVE waived
- C:\Dev\NewsApp\.crux\secrets\{postgres,anthropic,newsapi,resend}.env — populated by user

## Outstanding decisions deferred to G7+
- OQ-7 final pick: Neon vs Supabase (both pin-compatible)
- jsdom dependency to add when first React component test is written
- pnpm-lock.yaml regenerates on install (done during G6 audit)

## Restart signal
User authorized `/clear` at 2026-05-17 ~15:42Z after design-tokens GREEN. Resume per "Resume instructions" above — parent-drives-ABCD pattern verified, do not re-dispatch crux-build-orchestrator.
