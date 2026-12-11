'use strict';

// Evidence-cited report builder. Rule-based summary only: Forge LLM calls
// are billed and Codegeist provides no LLM credits, so the report text is
// generated deterministically from the findings themselves. The Rovo agent
// narrates on top of this structured output.

function evidenceLine(finding) {
  const e = finding.evidence || {};
  switch (finding.type) {
    case 'stale':
      return `Last updated ${e.lastUpdated} — ${e.ageDays} days old (threshold ${e.thresholdDays} days). Owner: ${e.owner || 'none'}.`;
    case 'duplicate':
      return `Similarity ${e.similarity} (title ${e.titleSimilarity}, body ${e.bodySimilarity}; duplicate threshold ${e.threshold}). Last updated: ${e.lastUpdated.join(' vs ')}.`;
    case 'conflict':
      return e.values.map((v) => `"${v.itemTitle}" says ${v.value}`).join('; ') + '.';
    case 'ownerless':
      return `No owner assigned. Author: ${e.author || 'unknown'}. Last updated ${e.lastUpdated} (${e.ageDays} days ago).`;
    case 'orphan':
      return `Parent: ${e.parentId || 'none'} (in audit set: ${e.parentInAuditSet ? 'yes' : 'no'}). Labels: ${e.labels.length ? e.labels.join(', ') : 'none'}.`;
    default:
      return JSON.stringify(e);
  }
}

function buildMarkdownReport(result, context = {}) {
  const lines = [];
  lines.push('# Context Auditor — cleanup report');
  lines.push('');
  lines.push(
    `Audited ${result.itemCount} items${context.scope ? ` in ${context.scope}` : ''} on ${result.generatedAt}. ` +
      `Knowledge health score: **${result.healthScore}/100**.`,
  );
  lines.push('');
  lines.push(
    `Findings: ${result.counts.stale} stale, ${result.counts.duplicate} duplicate, ` +
      `${result.counts.conflict} conflicting, ${result.counts.ownerless} ownerless, ${result.counts.orphan} orphaned.`,
  );
  lines.push('');
  lines.push('## Top cleanups');
  result.topCleanups.forEach((c, i) => {
    lines.push(`${i + 1}. **[${c.severity}] ${c.title}** — ${c.recommendation}`);
  });
  lines.push('');
  lines.push('## All findings (ranked by severity)');
  for (const f of result.findings) {
    lines.push('');
    lines.push(`### [${f.severity.toUpperCase()}] ${f.title}`);
    lines.push(`- Evidence: ${evidenceLine(f)}`);
    lines.push(`- Recommendation: ${f.recommendation}`);
  }
  lines.push('');
  lines.push(
    '_Every finding above cites the measured values that produced it. Context Auditor is read-only: it never edits, moves or deletes content._',
  );
  return lines.join('\n');
}

function summariseForAgent(result, context = {}) {
  // Compact structured summary the Rovo agent can narrate without
  // re-deriving anything. Numbers only from the audit itself.
  return {
    scope: context.scope || 'demo dataset',
    source: context.source || 'demo',
    generatedAt: result.generatedAt,
    // Verbatim headline for the agent to quote exactly — prevents the
    // narrating model from recomputing (and misstating) the numbers.
    headline:
      `Health score ${result.healthScore}/100 · ${result.itemCount} items audited · ` +
      `${result.counts.stale} stale · ${result.counts.duplicate} duplicate · ` +
      `${result.counts.conflict} conflicting · ${result.counts.ownerless} ownerless · ` +
      `${result.counts.orphan} orphaned`,
    itemCount: result.itemCount,
    healthScore: result.healthScore,
    counts: result.counts,
    topCleanups: result.topCleanups,
    findings: result.findings.map((f) => ({
      type: f.type,
      severity: f.severity,
      title: f.title,
      evidence: evidenceLine(f),
      recommendation: f.recommendation,
      itemIds: f.itemIds,
    })),
  };
}

module.exports = { buildMarkdownReport, summariseForAgent, evidenceLine };
