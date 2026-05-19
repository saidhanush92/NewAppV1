# Gate 7 — build-orchestrator output handling

> **When to load:** When entering Gate 7.

## Entry: check for a resumable checkpoint first (Sprint 21a)

Before dispatching build-orchestrator, call `crux_build_resume` (with
`project_root` if needed). Three outcomes:

| Response | Action |
|---|---|
| `{ resumable: false, build_complete: true }` | All modules done — skip to step 3 (spawn build-review) |
| `{ resumable: true, modules_pending: [...] }` | Prior session died mid-build. Dispatch build-orchestrator with `mode: resume, resume_from: <modules_pending>` — do NOT re-run GREEN modules |
| `{ resumable: false }` | No checkpoint. Dispatch build-orchestrator fresh (normal path) |

## Normal dispatch (fresh build or resume)

Dispatch `crux-build-orchestrator`. It writes two checkpoint files after
every parallel group:

- `.crux/artifacts/build/build-progress.json` — overwritten each group
- `.crux/artifacts/build/build-log.md` — appended each group

After the build-orchestrator Task returns:

1. Confirm `build-log.md` exists at `.crux/artifacts/build/build-log.md`
2. Spawn `build-review` on the whole codebase

## Why build-orchestrator now owns the Write (Sprint 21a)

Previously build-orchestrator was read-only for files and returned
build-log.md as a fenced markdown block for the parent to write. When the
parent session died mid-build (Casio_Graph pilot 2026-05-15), 11/13
completed modules had no checkpoint — the entire Gate 7 state lived only
in RAM. The new design writes progress after every group, so any new
session can resume exactly where the last one stopped.

The `Write` tool is **scoped to `.crux/artifacts/build/` only**. The
build-orchestrator still cannot write source files or tests — that remains
the domain of `code-builder` and `test-writer` dispatched via Task. The
constraint that motivated the original read-only restriction (preventing
inline code writing) still holds.

## Session-death recovery

If the orchestrator session dies mid-Gate 7:

1. Open a new Claude Code session
2. Call `crux_build_resume({ project_root })` — returns which modules are pending
3. Dispatch build-orchestrator with `mode: resume` for the pending modules only
4. When it finishes, spawn build-review normally
