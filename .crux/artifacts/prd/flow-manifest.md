---
schema_version: 1
gate: 2
surface: visual
flow_count: 9
---

# Flow Manifest — NewsApp (Gate 2)

One flow per user-story acceptance scenario. Steps use the canonical verbs:
`click | type | press | navigate | assert-url | assert-visible | assert-text | wait-for`.

## flow-1: first-time-magic-link-login
Source: US-1 / AC-1, AC-7
- navigate `/login`
- type `selector=input[name=email]` value `alice@example.com`
- click `selector=button[type=submit]`
- assert-visible `selector=[data-testid=login-check-email]`
- assert-text `selector=[data-testid=login-check-email]` contains `check your email`
- wait-for `event=magic-link-received` (test harness intercepts mail)
- navigate `{magic_link_url}`
- assert-url `/onboarding`
- assert-visible `selector=[data-testid=onboarding-topics]`

## flow-2: non-allowlist-email-silent-success
Source: US-1 / AC-2
- navigate `/login`
- type `selector=input[name=email]` value `stranger@example.com`
- click `selector=button[type=submit]`
- assert-visible `selector=[data-testid=login-check-email]`
- assert-text `selector=[data-testid=login-check-email]` contains `check your email`
- wait-for `duration=2s`
- assert-visible `selector=[data-testid=login-check-email]` (no error UI)

## flow-3: onboarding-topic-selection
Source: US-2 / AC-7, AC-8, AC-9
- navigate `/onboarding`
- assert-visible `selector=[data-topic=tech]`
- assert-visible `selector=button[data-testid=onboarding-continue][aria-disabled=true]`
- click `selector=[data-topic=tech]`
- click `selector=[data-topic=science]`
- assert-visible `selector=button[data-testid=onboarding-continue]:not([aria-disabled=true])`
- click `selector=button[data-testid=onboarding-continue]`
- assert-url `/feed`
- assert-visible `selector=[data-testid=feed-card]`

## flow-4: morning-triage-swipe-session
Source: US-6 / AC-22, AC-24, AC-25, AC-27
- navigate `/feed`
- wait-for `selector=[data-testid=feed-card]`
- assert-visible `selector=[data-testid=feed-card-title]`
- assert-visible `selector=[data-testid=feed-card-summary]`
- press `key=ArrowRight`
- wait-for `selector=[data-testid=feed-card][data-card-index=1]`
- press `key=ArrowLeft`
- wait-for `selector=[data-testid=feed-card][data-card-index=2]`
- assert-visible `selector=[data-testid=feed-card][data-card-index=2]`

## flow-5: tap-card-opens-detail
Source: US-6 / AC-26, US-8 / AC-33
- navigate `/feed`
- wait-for `selector=[data-testid=feed-card]`
- click `selector=[data-testid=feed-card-body]`
- assert-url-matches `^/article/[a-zA-Z0-9-]+$`
- assert-visible `selector=h1[data-testid=detail-title]`
- assert-visible `selector=a[data-testid=detail-original-link][target=_blank]`
- assert-visible `selector=[data-testid=detail-summary]`

## flow-6: saved-list-review
Source: US-7 / AC-30, AC-32
- navigate `/feed`
- wait-for `selector=[data-testid=feed-card]`
- press `key=ArrowRight`
- press `key=ArrowRight`
- navigate `/saved`
- assert-visible `selector=[data-testid=saved-row]`
- assert-text `selector=[data-testid=saved-count]` matches `^\d+ saved`
- click `selector=[data-testid=saved-row]:first-child`
- assert-url-matches `^/article/`

## flow-7: unsave-from-saved-list
Source: US-7 / AC-31
- navigate `/saved`
- wait-for `selector=[data-testid=saved-row]`
- click `selector=[data-testid=saved-row]:first-child [data-testid=unsave-button]`
- wait-for `event=unsave-complete`
- assert-visible `selector=[data-testid=saved-list]`

## flow-8: settings-topic-change-affects-feed
Source: US-2 / AC-36, US-9 / AC-35, AC-37
- navigate `/settings`
- assert-visible `selector=[data-testid=settings-email]`
- assert-visible `selector=[data-testid=settings-saved-count]`
- click `selector=[data-topic=business]`
- click `selector=button[data-testid=settings-save]`
- assert-visible `selector=[data-testid=settings-toast-success]`
- navigate `/feed`
- wait-for `selector=[data-testid=feed-card]`
- assert-visible `selector=[data-topic-tag=business],[data-topic-tag=tech],[data-topic-tag=science]`

## flow-9: empty-state-all-caught-up
Source: US-6 / AC-29
- navigate `/feed?test_state=all_swiped`
- wait-for `selector=[data-testid=feed-empty-state]`
- assert-text `selector=[data-testid=feed-empty-state]` contains `all caught up`
- assert-not-visible `selector=[data-testid=empty-broaden-cta]`
