# Context Auditor

A Forge app for Confluence and Jira that audits team knowledge for **stale,
duplicate, conflicting and ownerless** content — and cites the measured
evidence behind every finding, so a reviewer can re-derive each verdict
from the numbers alone.

Built for Atlassian Codegeist 2026 ("Build with context. Ship with
confidence."). Category: **Apps for Business Teams**. Bonus entries:
**Best Agents (Rovo)** and **Best app with Atlassian MCP**.

## What it does

- **Rovo agent** ("Context Auditor") with a `knowledge-audit` skill and four
  read-only actions: audit a Confluence space, audit a Jira project, list
  findings (filter by type/severity), and get the full cleanup report.
- **MCP server** (`rovo:mcp`) exposing the same audit capabilities as tools
  other agents can call: `mcp-audit-space`, `mcp-audit-project`,
  `mcp-list-findings`, `mcp-get-report`. See `docs/MCP.md`.
- **Custom UI panel** in Confluence and Jira: run an audit, see the
  knowledge health score, finding counts and ranked findings with evidence.
- **Deterministic audit core** (no LLM in scoring):
  - *Stale* — days since last update vs a configurable threshold.
  - *Duplicate* — title Jaccard + body TF-cosine similarity.
  - *Conflicting* — `Key: value` facts extracted from page/issue bodies;
    different values for the same key across items are flagged with every
    value and its source item.
  - *Ownerless* — no page owner / no issue assignee.
  - *Orphaned* — missing parent or unlabelled root pages.
  - A 0–100 knowledge health score, normalised per item.
- **Built-in demo dataset** with planted problems, so judges see real
  findings immediately without connecting a real space or project.

Context Auditor is **read-only**: it never edits, moves or deletes content.

## How it meets the Codegeist technology requirement

The app is built on Atlassian Forge (`nodejs24.x` runtime) and integrates
with Confluence (REST API v2 pages + labels), Jira (REST API v3 issue
search), Rovo (`rovo:agent`, `rovo:skill`, `action` modules) and Atlassian
MCP (`rovo:mcp`). It requests only read scopes plus app storage:
`read:confluence-content.all`, `read:confluence-space.summary`,
`read:jira-work`, `storage:app`.

No Forge LLM APIs are called (they are billed and Codegeist provides no
credits); the Rovo agent narrates over the deterministic audit output.

## Install (judges)

1. Open the installation link provided in the Devpost submission and
   install Context Auditor on your Jira/Confluence site (site admin).
2. For the Rovo agent: open Rovo Chat → Browse Agents → enable
   **Context Auditor**, then ask it to "run the demo audit".
3. For the panel: open **Context Auditor** from the Confluence or Jira
   app menu, leave the key blank, and click **Run audit** to see the demo
   findings; or enter a real space/project key.
4. For MCP tools: site admin enables them under Admin → Apps → Connected
   apps → Context Auditor → Tools, then connect any MCP client to
   `https://mcp.atlassian.com/forge/<appId>` (see `docs/MCP.md`).

## Develop

```bash
npm install
npm test          # unit tests for the audit core (node:test, no Forge runtime needed)
npm run build:ui  # bundle the Custom UI panel
forge lint        # manifest + code lint (needs forge login)
forge deploy      # deploy to development
forge site provision        # one-time: Rovo-enabled demo site (90 days)
forge install --demo-site   # install on the demo site for agent testing
```

Note: the free Cloud Developer Bundle site does not include Rovo; use a
Forge demo site (`forge site provision`) to test the agent and MCP tools.

## Project layout

- `manifest.yml` — modules, scopes, agent prompt, MCP tools.
- `src/audit/` — deterministic audit engine + similarity (pure, tested).
- `src/data/` — Confluence/Jira fetchers + built-in demo dataset.
- `src/report.js` — evidence-cited markdown report builder.
- `src/index.js` — action handlers, MCP tool handlers, UI resolver.
- `static/context-auditor/` — Custom UI panel.
- `skills/knowledge-audit/` — Rovo skill playbook.
- `test/` — unit tests (9 tests, all passing).
