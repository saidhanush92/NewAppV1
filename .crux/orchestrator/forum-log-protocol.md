# Forum log protocol

> **When to load:** Before posting to `.crux/forum.jsonl` for any reason
> (gate close, cross-agent broadcast, replan, integration finding). NEVER
> write to forum.jsonl directly — Sprint 11a.8: the heredoc pattern
> corrupted JSON on Windows when paths contained backslashes.

## Call shape (canonical)

```
crux_forum_log({
  agent:   "crux-orchestrator",          // or your canonical name
  gate:    <N>,                          // 0-8
  tag:     "global",                     // see allowed tags below
  summary: "<one paragraph or structured>",
  affects: ["<modules>"]                 // optional
})
```

## Allowed tags

| Tag | When to use |
|---|---|
| `finished` | Agent finished its work (required by finish-message contract) |
| `global` | Cross-cutting status update (gate-close, milestone) |
| `milestone` | A named project milestone reached |
| `integration` | Module discovered a constraint affecting other modules |
| `schema-decision` | API/data-shape choice that downstream modules must honor |
| `export-shape` | Public-surface decision in a library/MCP module |
| `replan-request` | Module is blocked and needs reassignment |
| `replan-resolved` | Previously-replanned scope is back on track |
| `compliance-advisory` | Compliance gap surfaced as a forum warning |
| `flow-advisory` | Flow coverage gap (Gate 2 advisory) |
| `nfr-not-addressed` | NFR not visibly referenced in architecture (Gate 5) |
| `skill-skipped` | A configured Skill wasn't loaded; recording the gap |
| `test-issue` | Builder disagrees with a test; orchestrator should re-route |

## Why this discipline

Direct appends previously wrote literal `\D` / `\C` byte sequences on
Windows that broke the console's `/api/snapshot` with "Bad escaped
character in JSON". The MCP tool uses `JSON.stringify` so embedded
Windows paths (`C:\\Dev\\…`), quotes, control chars, and non-BMP
unicode are escaped correctly.

In Gate 7, module-builders call `crux_forum_log` with
`tag: "schema-decision"` / `"integration"` / `"export-shape"` when they
discover constraints that affect other modules. Filter by `affects` when
reading forum.jsonl — don't load the whole file.

## Required `finished` entry shape

Every agent must call `crux_forum_log` immediately before returning its
summary, with `tag: "finished"`. The summary field must be:

1. **Bold headline on the first line** — the one thing a reviewer should
   take away. Always ends with a period.
2. **Blank line, then a bulleted list of 3–6 key facts.** Each bullet is
   one line: numbers, file paths, ADRs added, modules touched, costs.
   Don't use a bullet for prose; use a bullet for facts.
3. **Optional brief prose paragraph** only if the headline + bullets miss
   important context. If you're tempted to write more than two sentences
   here, the bullets weren't specific enough — go back.
4. **Do NOT prefix the summary with `[finished]` or `[<tag>]`** — the tag
   is already on the entry's `tag` field and rendered as a badge.

Replan, integration, schema-decision, and module-blocked entries remain
separate and continue to be posted *as well as* the finished entry. The
finished entry is the floor, not the ceiling.
