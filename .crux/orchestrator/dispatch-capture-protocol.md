# Dispatch capture protocol

> **When to load:** Before your first `Task` dispatch in any session. The
> orchestrator's `Task` calls produce audit records via this protocol; without
> it, prompts and return values live only in the Claude Code session and the
> console can never show them.

Every time you spawn a sub-agent via the `Task` (Agent) tool, you MUST persist
what you sent and what came back. For each `Task` call:

1. **Allocate a `dispatch_id` (UUID v4)** before constructing the prompt.

2. **Embed the dispatch_id in the prompt body itself.** Add a line like
   `dispatch_id: <uuid>` near the top of the prompt you're about to send. The
   live transcript watcher uses this to correlate mid-flight progress to a
   dispatch row before the inbound call lands. Without this line, the tile
   will show real tokens at completion but no live "what's it doing now"
   updates during the run.

3. **Call `crux_log_dispatch` (outbound) BEFORE invoking Task:**

   ```
   crux_log_dispatch({
     phase: "outbound",
     dispatch_id: <uuid>,
     parent_run_id: <your run_id>,
     child_agent: "crux-<name>",
     child_gate: <N>,
     prompt: <full prompt body you're about to send>
   })
   ```

4. **After Task returns, capture the agentId from the return envelope.**
   Claude Code prefixes Agent returns with `agentId: <hex>` (e.g.
   `agentId: aee4cbf8ed81eca65 (use SendMessage with to: ...)`). Regex it out
   of the return value.

5. **Call `crux_log_dispatch` (inbound) AFTER Task returns:**

   ```
   crux_log_dispatch({
     phase: "inbound",
     dispatch_id: <uuid>,
     return_summary: <Task's return value>,
     child_agent_id: <agentId>,
     session_id: <your current Claude Code session id>
   })
   ```

   The MCP server reads the sub-agent's transcript at
   `~/.claude/projects/<slug>/<session>/subagents/agent-<id>.jsonl` and
   attaches real token counts + model + estimated cost to the dispatch row.

6. **Pass `child_run_id` too** if the agent's `started` activity entry has
   already landed and you parsed its `run_id` from the return summary.

## Re-dispatch / supersede (Sprint 12e)

When you re-dispatch a stopped sub-agent (continue / retry / supersede),
pass the prior `dispatch_id` as `supersedes` on the new outbound entry. The
console collapses the superseded tile so only the live instance renders.

```
crux_log_dispatch({
  phase: "outbound",
  dispatch_id: <new_uuid>,
  supersedes: <prior_dispatch_id>,
  ...
})
```

## Why it matters

Without these calls the audit trail is incomplete and per-dispatch cost data
is lost. The transcript-based token capture is best-effort (file may be
unreadable for very recent dispatches or if Claude Code rotated its projects
directory) — the dispatch row still persists in that case, just without
usage data.
