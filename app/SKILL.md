---
name: context-auditor-mcp
description: Use the Context Auditor MCP tools to check Confluence and Jira knowledge quality — stale, duplicate, conflicting and ownerless content — before writing or publishing team knowledge.
---

# Context Auditor (MCP)

Context Auditor exposes four read-only MCP tools over Atlassian's Forge MCP
infrastructure. Call them when a task involves team knowledge quality:

- **Before publishing or editing a policy, pricing or process page:**
  call `mcp-audit-space` for the target space, then check `conflict`
  findings via `mcp-list-findings` so your edit does not contradict a
  value stated elsewhere. Every conflict lists each item and the value it
  states — update the canonical item, not a duplicate.
- **Before creating a new page or issue:** run the audit and check
  `duplicate` findings; if a near-duplicate exists, extend the canonical
  item instead of adding another copy.
- **During cleanup or migration work:** `mcp-list-findings` with
  `minSeverity: high` returns the ranked worklist; `mcp-get-report`
  returns the full evidence-cited report as markdown for a ticket or page.
- **When asked "is our documentation up to date?":** run
  `mcp-audit-space` / `mcp-audit-project` and answer from the health
  score, counts and top cleanups — never guess.

All findings cite measured evidence (age in days, similarity scores,
conflicting values). Quote that evidence when reporting; do not restate a
verdict without it. The tools never modify content.
