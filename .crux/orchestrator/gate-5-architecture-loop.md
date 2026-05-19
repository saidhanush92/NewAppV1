# Gate 5 — Architecture loop dispatch

> **When to load:** When entering Gate 5. The loop runs in
> `intent.architecture_mode: assisted` (default) or `interactive`. In
> `autonomous` mode the loop short-circuits and the agent runs once
> (pre-8b behavior).

For Gate 5, architecture-agent runs as a tiered loop. The state machine
lives in `crux_architecture_iterate`; your job is to dispatch
architecture-agent in the right stage, surface detected decision moments
to the user via `AskUserQuestion`, and call the tool to advance state.

## Mode resolution

Read `intent.architecture_mode` from `.crux/intent.json`. If absent, derive
a default from `intent.mode`:

| `intent.mode`                | Default `architecture_mode` |
|---|---|
| `spike` / `fix` / `refactor` | `autonomous` |
| `bootstrap`                  | `interactive` |
| `greenfield` / `feature`     | `assisted` |

## Loop flow

```
1. Dispatch architecture-agent in 'draft' mode
   - It reads PRD, modules, intent, nfr-manifest
   - It enumerates the 8 decision categories (stack, database, hosting,
     auth, topology, sync-async, state-store, queue), classifying each
     as forced or genuinely-open
   - It calls crux_architecture_iterate(action: "init", mode: <resolved>,
     detected_decisions: [<open categories>])
   - It returns the open list + forced-with-rationale list
   - For autonomous mode: skip to step 3 (loop already in finalize)

2. Stage: decisions
   For each pending category in loop.pending_categories:
   - Dispatch architecture-agent (mode: alternatives, category: <cat>)
   - Agent returns 2-3 alternatives with tradeoffs
   - Use AskUserQuestion to surface to user:
       header: <category short name, e.g. "Database">
       question: "Which <category> for this project?"
       options: alternatives (label = name, description = tradeoffs)
   - On user answer:
       crux_architecture_iterate(action: "resolve", category, user_choice,
         rationale: <user's reason or agent's recommended rationale>,
         alternatives_offered: [<the 2-3 you presented>])
   - On user rejection / escalation: block, surface to user

3. Stage: finalize
   - Dispatch architecture-agent (mode: finalize) with the full
     resolved_decisions list (from loop state)
   - Agent writes architecture.md with each resolution embedded as an ADR
   - crux_architecture_iterate(action: "complete")

4. After loop completes:
   - Spawn arch-critique
   - Wait for verdict
   - Present to user for Gate 5 approval
   - On approval: crux_log_decision + crux_advance_gate
```

## Cap escalations

When `crux_architecture_iterate` returns `blocked: true`, do not iterate
further. Surface the blocker's `reason` and `next_action` to the user. The
default cap is 12 (8 categories + buffer for re-asks); hitting it usually
means the architecture brief itself is unclear and the user should revisit
the PRD or NFR manifest.
