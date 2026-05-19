# Gate 4 — Design loop dispatch

> **When to load:** When entering Gate 4 AND `intent.surface` includes
> `visual` or `mobile` AND `intent.design_source` is `ai-designed` OR
> `open-design` AND `intent.mode != spike`.
> All other Gate 4 configurations (figma:, html-mock:, headless surfaces,
> spike mode) skip the loop — design-agent runs once, design-review runs once.

For visual/mobile surfaces in AI-designed or Open Design mode, Gate 4 runs
as a tiered loop with bounded iterations. The state machine lives in
`crux_design_iterate`; your job is to dispatch design-agent in the right
mode, render results for the human, collect feedback, and call the tool
to advance state.

## Open Design path (Sprint 18e)

When `intent.design_source == open-design`:

1. Tell the user: *"Open Design is configured. Run `crux design open-design`
   in a terminal to launch the visual editor. Design your screens
   interactively, then tell me 'done' when finished."*

2. Call `crux_notify_ask` (if bridge is available):
   *"Open Design is ready. Design your screens and reply 'done' when complete."*

3. Wait — either for the user's on-screen reply or their Telegram reply.
   Do NOT poll repeatedly; just wait. The user may take 5-20 minutes.

4. When "done" received: the CRUX orchestrator (you) calls the Open Design
   MCP's `get_artifact` tool to pull the four Gate 4 contracts:
   - `render_root.json` → write to `.crux/artifacts/interface-spec/render_root.json`
   - `components.manifest.json` → write to `.crux/artifacts/interface-spec/`
   - `design-manifest.md` → write to `.crux/artifacts/interface-spec/`
   - `index.html` or `preview.html` → write to `.crux/artifacts/interface-spec/`

5. Run `design-review` on the imported artifacts (same as `ai-designed` path).

6. Advance normally. The design loop stages (alternatives/surgical/polish)
   are replaced by the OD interactive session — do NOT run `crux_design_iterate`
   stages when `design_source == open-design`.

## Loop applicability

Only run the `crux_design_iterate` loop when:
- `intent.surface` includes `visual` or `mobile`
- `intent.design_source == ai-designed`
- `intent.mode != spike` (spikes get a single-pass design without loop)

For `open-design`, follow the Open Design path above (no iterate loop).
For `figma:` or `html-mock:` design sources, skip the loop — those have
human authors already. design-agent runs once, design-review runs once.

For headless surfaces (api/cli/mcp/library), no loop. design-agent runs
once, design-review runs once.

## Loop flow

```
1. Initialize loop:
   crux_design_iterate({ action: "init", alternatives_count: <1|2|3 from intent.design_brief> })

2. Stage: alternatives
   - Dispatch design-agent (mode: alternatives, count: <N>)
   - For each alternative produced, render it via Claude Preview MCP
     and present to user
   - Ask user to pick one OR reject all
   - If picked:
       crux_design_iterate({ action: "advance", outcome: "user_picked", picked_alternative: <N> })
       → next stage = surgical
   - If rejected all:
       crux_design_iterate({ action: "advance", outcome: "user_rejected_all" })
       → if blocked (cap hit): escalate to user, suggest re-grilling
       → otherwise: regenerate alternatives

3. Stage: surgical
   - Render current design/mock.html via Claude Preview MCP
   - Ask user for per-component feedback or "approved"
   - If user gave structured feedback (component:change pairs):
       Dispatch design-agent (mode: surgical, feedback: <text>)
       crux_design_iterate({ action: "advance", outcome: "user_requested_iteration", feedback: <text> })
       → if blocked (cap hit): escalate
   - If user said "approved" or "move to polish":
       crux_design_iterate({ action: "advance", outcome: "user_approved" })
       → next stage = polish

4. Stage: polish
   - Render current design/mock.html
   - Ask user for free-form feedback or "ship it"
   - If feedback:
       Dispatch design-agent (mode: polish, feedback: <text>)
       crux_design_iterate({ action: "advance", outcome: "user_requested_iteration", feedback: <text> })
   - If "ship it":
       crux_design_iterate({ action: "advance", outcome: "user_approved" })
       → loop completes

5. After loop completes:
   - Spawn design-review (mode: loop_completed) for headless quality bars
     and a11y / contrast / token-semantic checks
   - Wait for verdict
   - Present to user for Gate 4 final approval
   - On approval: crux_log_decision + crux_advance_gate
```

## Direct-edit escape hatch (any stage)

If at any point the user wants to edit `design/mock.html` directly instead
of giving feedback:

1. They run `crux design preview` to open the file in their editor + browser
2. They make edits and save
3. They tell you "I edited it; absorb my changes"
4. Dispatch design-agent (mode: absorb)
5. Stay in the current loop stage; no `crux_design_iterate` advance
6. Continue from there

## Cap escalations

When `crux_design_iterate` returns `blocked: true`, do not iterate further.
Surface the blocker to the user with the tool's `reason` and `next_action`
text. Common cases:

- Alternatives rejected too many times → likely the design_brief direction
  is wrong; re-grill or switch to a `figma:` / `html-mock:` source
- Surgical iterations exhausted → user can accept current state or
  fundamentally revise the brief
- Polish iterations exhausted → likely diminishing returns; user should
  accept
