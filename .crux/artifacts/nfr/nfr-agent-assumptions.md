---
schema_version: 1
agent: nfr-agent
gate: 2
mode: assumptions
question_count: 4
resolved: true
---

# Assumptions — nfr-agent · Gate 2

## A-1 — uptime SLO measurement window

- question: Should the 99% uptime SLO be measured monthly or annually?
- default: monthly (99% monthly = ~7.2 hrs downtime/month)
- resolved_value: monthly — 99% uptime per calendar month (~7.2 hrs downtime/month max)

## A-2 — JS bundle size budget

- question: What is the target gzipped JS budget for the feed page?
- default: 200 kb (app page tier — bento-dense card UI with gesture library)
- resolved_value: 200 KB gzipped — enough for gesture library + React + routing

## A-3 — accessibility conformance scope

- question: Should WCAG 2.1 AA apply to the full app or only to text/contrast/keyboard equivalents?
- default: partial-AA (keyboard equivalents + contrast + screen-reader labels as called out in NFR-A11Y-1/2/3; gesture-only interactions are exempt for private-beta)
- resolved_value: partial AA — keyboard equivalents, contrast, screen-reader labels as specified only. Full gesture AA deferred post-beta.

## A-4 — API rate limiting posture for non-auth endpoints

- question: Should feed/save/dismiss API endpoints have per-user rate limits enforced server-side?
- default: yes — 60 req/min per user on feed/save/dismiss endpoints (lightweight middleware)
- resolved_value: 60 req/min per-user middleware on feed, save, dismiss endpoints in Node.js app layer

## Resolution

| ID  | resolved_value |
|-----|----------------|
| A-1 | monthly 99% uptime SLO |
| A-2 | 200 KB gzipped JS budget |
| A-3 | partial WCAG 2.1 AA (named items only) |
| A-4 | 60 req/min per-user middleware (app layer) |

All defaults accepted by user.
