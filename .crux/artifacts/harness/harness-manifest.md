---
schema_version: 1
gate: 6
project_root: C:/Dev/NewsApp
commands:
  - name: install
    cmd: pnpm install
    exit_code: 0
    duration_ms: 75700
    ts: 2026-05-17T07:28:00Z
  - name: lint
    cmd: pnpm lint
    exit_code: 0
    duration_ms: 3200
    ts: 2026-05-17T07:45:00Z
    findings: 0
    severity: none
  - name: typecheck
    cmd: pnpm typecheck
    exit_code: 0
    duration_ms: 8000
    ts: 2026-05-17T07:45:30Z
    findings: 0
    severity: none
  - name: test
    cmd: pnpm test
    exit_code: 0
    duration_ms: 3800
    ts: 2026-05-17T07:46:00Z
    findings: 0
    severity: none
  - name: build
    cmd: pnpm build
    exit_code: 0
    duration_ms: 28000
    ts: 2026-05-17T07:47:00Z
    findings: 0
    severity: none
  - name: deps_audit
    cmd: pnpm audit --prod
    exit_code: 0
    duration_ms: 4200
    ts: 2026-05-17T07:47:30Z
    findings: 1
    severity: moderate
waivers:
  - finding: postcss-CVE-2026-41305-moderate
    cve: CVE-2026-41305
    package: postcss
    version: 8.4.31
    severity: moderate
    rationale: |
      Transitive dep via next@15.5.18. CVE requires user-submitted CSS being
      parsed and re-stringified for HTML <style> embedding. NewsApp does not
      accept user CSS — only ingested article text rendered as plain text per
      architecture.rules.yaml article_body_rendering rule. No exploitable path.
    waived_by: Sai Dhanush
    waived_at: 2026-05-17
    review_at: 2026-08-17
---

# Harness Manifest — NewsApp Gate 6 (post-fix, verified passing)

All commands run on a clean Windows 11 machine after the artifact-fixer passes resolved 13 audit findings (Next 14→15 upgrade, Playwright 1.49→1.60 upgrade, @eslint/js dep, vitest types, coverage exclusions, eslint ignores).

## Command results (final)

- **install**: EXIT 0 — pnpm install creates fresh lockfile. Husky warn about `.git can't be found` (expected pre-init).
- **lint**: EXIT 0 — ESLint passes with `--max-warnings 0`.
- **typecheck**: EXIT 0 — `tsc --noEmit` clean.
- **test**: EXIT 0 — 24 tests pass. Coverage threshold met (src/shared-types/** excluded as type-only).
- **build**: EXIT 0 — Next.js 15.5.18 builds 11 routes; 102 kB first-load JS shared chunk (within NFR-PERF 200 kB budget).
- **deps_audit**: EXIT 0 — 1 moderate (postcss CVE-2026-41305 — waived above, no exploitable path).

## Verified at Gate 6 close

All 6 architecture.rules.yaml sections wired (state_mutation, routing, communication, shared_types, errors, secrets). 25 module skeletons present matching modules.contract.yaml. CI workflow has lint + typecheck + test + e2e + build jobs.
