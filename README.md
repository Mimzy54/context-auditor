# Context Auditor

A Forge app for Codegeist 2026 (Apps for Business Teams) that audits
Confluence and Jira knowledge for stale, duplicate, conflicting and
ownerless content — with measured evidence behind every finding.

- **Rovo agent + skill** (`rovo:agent`, `rovo:skill`, `action` modules):
  ask Rovo to audit a space or project and get an evidence-cited cleanup
  report with a 0–100 health score.
- **MCP server** (`rovo:mcp`): the same audit tools exposed to Rovo
  Studio and third-party MCP clients.
- **Custom UI panel** in Confluence and Jira showing findings, evidence
  and the latest audit.

Scoring is deterministic (staleness, duplicate detection, conflicting
`Key: value` facts, ownerless and orphan detection); no Forge LLM APIs
are called. All scopes are read-only.

The Forge app lives in [`app/`](app/). Deployment runs through GitHub
Actions (`.github/workflows/forge-deploy.yml`) using encrypted
repository secrets — see the workflow header for setup.
