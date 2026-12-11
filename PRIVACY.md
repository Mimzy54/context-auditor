# Context Auditor — Privacy Policy

Last updated: 11 December 2026

Context Auditor is a read-only Forge app for Confluence and Jira, built by Miracle Chukwu for the Atlassian Codegeist 2026 hackathon. It audits knowledge for stale, duplicate, conflicting and ownerless items and reports findings with evidence.

## What the app accesses

- Confluence pages and spaces in the space you choose to audit (read-only).
- Jira issues in the project you choose to audit (read-only).
- Page and issue metadata needed for the audit: titles, last-updated dates, owners/assignees, and short text excerpts used to detect duplicates and conflicting values.

The app never edits, moves or deletes content. It holds no write scopes for Confluence or Jira content.

## What the app stores

- The most recent audit report for your site, kept in Atlassian Forge app storage (Atlassian-hosted, scoped to your site) so the app page and the Rovo agent can show it again. A report contains finding titles, measured values (such as age in days or similarity scores) and owner/assignee display names where relevant.
- Nothing is stored on any server operated by the developer. The developer has no access to your site's audit data.

## What the app does not do

- No data is sold, shared with advertisers, or sent to third-party analytics.
- No external AI service is called by the app itself. The Rovo agent runs inside Atlassian's Rovo platform under Atlassian's terms.
- No tracking cookies are set by the app.

## Data retention and deletion

The stored audit report is replaced on each new audit. Uninstalling the app removes its Forge app storage for your site under Atlassian's platform rules.

## Contact

Questions about this policy: miraclechukwu624@gmail.com
