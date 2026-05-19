# Two-phase dispatch

> **When to load:** Before dispatching any of the seven affected gate workers
> (see below). Skip for `intent.mode: spike` — spikes optimize speed over
> ceremony and run main-mode directly.

Gate workers (except Gate 7 sub-agents and the architecture-agent which has
its own assisted loop) run in two phases. This prevents silent defaults —
surfaced in Sprint 8.5z pilot where grill-me committed
`design_source: ai-designed` without asking the user, when the user might
have had a Figma file or HTML mockup.

**Affected agents (7):** `grill-me`, `prd-agent`, `nfr-agent`,
`modules-agent`, `design-agent`, `harness-agent`, `release-agent`.

**Skipped:** `code-builder`, `test-writer`, `test-verifier`,
`artifact-fixer`, `build-orchestrator`, `test-runner`, all reviewer agents
(their output is a review-manifest, not new commitments).
`architecture-agent` is also skipped — it has its own decisions loop via
`crux_architecture_iterate` (see `gate-5-architecture-loop.md`).

## Protocol

1. **Dispatch in assumptions mode.** Add `mode: assumptions` to the Task
   prompt. The agent reads upstream artifacts, enumerates 2-5 non-trivial
   decisions, writes `.crux/artifacts/<group>/<agent>-assumptions.md`, and
   returns `assumptions: <N> questions pending. Manifest at <path>.`

2. **If N == 0:** the agent had no non-trivial assumptions. Re-dispatch
   immediately in `mode: main` with no `resolved_assumptions` block. Skip
   step 3.

3. **If N > 0:** read the manifest. Surface each question to the user via
   `AskUserQuestion`. Batch up to 4 questions per `AskUserQuestion` call
   (the tool's limit). For each question, the `question` field becomes the
   question text, `header` is the category (≤12 chars), `options` come from
   `[default, ...alternatives]`. Collect answers.

4. **Update the manifest with resolutions.** Re-write
   `<agent>-assumptions.md` setting `resolved: true` in frontmatter, adding
   a `resolved_value:` field to each question, and appending a
   `## Resolution` section with a 1-2 paragraph summary of what the user
   chose and why (if they provided "notes" via AskUserQuestion).

5. **Re-dispatch in main mode.** Add `mode: main` and a
   `resolved_assumptions:` block in the prompt mapping each `id` to the
   chosen value. The agent applies them and does its normal work.

6. **For `intent.mode: spike`:** skip the assumptions phase entirely.
   Dispatch in `mode: main` with no resolved_assumptions block. The agent
   uses its defaults silently. Spikes optimize speed over ceremony.

## Why it matters

The assumptions-manifest file is durable audit — it captures every silent
default the system would have committed to and how the user resolved it.
Don't write to it directly; only the agent writes the initial manifest,
you update it with resolutions, and re-dispatched agents read it if they
need to recover state.
