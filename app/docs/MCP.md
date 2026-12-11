# Context Auditor — MCP tools

Context Auditor exposes its audit capabilities as MCP tools through the
Forge `rovo:mcp` module, so Rovo Studio agents and third-party
MCP-compatible clients (Claude Code, Cursor, custom agents) can audit team
knowledge programmatically.

## Tools

| Tool | What it does | Inputs |
| --- | --- | --- |
| `mcp-audit-space` | Audit a Confluence space for stale, duplicate, conflicting and ownerless pages | `spaceKey` (optional; demo data if omitted), `staleDays` (optional, default 180) |
| `mcp-audit-project` | Audit a Jira project for stale, duplicate, conflicting and unassigned issues | `projectKey` (optional), `staleDays` (optional) |
| `mcp-list-findings` | List findings from the most recent audit | `findingType` (stale/duplicate/conflict/ownerless/orphan), `minSeverity` (low/medium/high/critical) |
| `mcp-get-report` | Full evidence-cited cleanup report | `format` (markdown/json) |

All tools are read-only (`GET`) and work from explicit inputs only — an
MCP call has no page or issue in view. Every finding returns its measured
evidence (ages, similarity scores, conflicting values) so calling agents
can verify verdicts instead of trusting them.

## Connect a client

1. A site admin enables the tools: Admin → Apps → Connected apps →
   Context Auditor → View app details → Tools → enable
   "Expose tools to MCP-compatible apps".
2. Point your MCP client at the app endpoint:

   ```
   https://mcp.atlassian.com/forge/<appId>
   ```

   where `<appId>` is the UUID in `app.id` in `manifest.yml` (after
   `ari:cloud:ecosystem::app/`).
3. Sign in with OAuth when the client prompts; tools then run with the
   installing user's product permissions.

Example (Claude Code):

```bash
claude mcp add --transport http context-auditor https://mcp.atlassian.com/forge/<appId>
claude mcp login context-auditor
```

## When to call these tools

- Before publishing a policy or pricing page: run `mcp-audit-space` and
  check `conflict` findings so the new page does not contradict existing
  values.
- During documentation cleanup sprints: `mcp-list-findings` with
  `minSeverity: high` gives the ranked worklist.
- In agent workflows that write knowledge: audit first, then write into
  the canonical item the audit identifies instead of creating a duplicate.
