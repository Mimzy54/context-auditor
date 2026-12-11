'use strict';

// Context Auditor — Forge entry points.
// Rovo agent actions and MCP tools share these handlers; the Custom UI
// panel calls the same logic through the resolver. The most recent audit
// is kept in Forge storage so list-findings / get-report work across
// separate agent turns and MCP calls.

const { audit, filterFindings } = require('./audit/engine');
const { loadSpaceItems, loadProjectItems } = require('./data/fetch');
const { buildMarkdownReport, summariseForAgent } = require('./report');

const STORAGE_KEY = 'last-audit';

async function saveAudit(result, context) {
  try {
    const { storage } = require('@forge/api');
    await storage.set(STORAGE_KEY, { result, context });
  } catch (err) {
    // Storage is best-effort in local tests; the audit result is still returned.
    console.warn('Could not persist audit:', err.message);
  }
}

async function loadAudit() {
  try {
    const { storage } = require('@forge/api');
    return await storage.get(STORAGE_KEY);
  } catch (err) {
    return null;
  }
}

async function runSpaceAudit(payload = {}) {
  const context = {
    scope: payload.spaceKey ? `Confluence space ${payload.spaceKey}` : 'built-in demo dataset (Confluence pages)',
    source: payload.spaceKey ? 'confluence' : 'demo',
  };
  try {
    const { items, source, now, diagnostics } = await loadSpaceItems(payload.spaceKey);
    context.source = source;
    const result = audit(items, {
      staleDays: payload.staleDays || undefined,
      now: now || undefined,
    });
    await saveAudit(result, context);
    const summary = summariseForAgent(result, context);
    if (diagnostics && diagnostics.length) summary.diagnostics = diagnostics;
    return summary;
  } catch (err) {
    return { error: err.message, diagnostics: err.diagnostics || [], scope: context.scope };
  }
}

async function runProjectAudit(payload = {}) {
  const context = {
    scope: payload.projectKey ? `Jira project ${payload.projectKey}` : 'built-in demo dataset (Jira issues)',
    source: payload.projectKey ? 'jira' : 'demo',
  };
  try {
    const { items, source, now, diagnostics } = await loadProjectItems(payload.projectKey);
    context.source = source;
    const result = audit(items, {
      staleDays: payload.staleDays || undefined,
      now: now || undefined,
    });
    await saveAudit(result, context);
    const summary = summariseForAgent(result, context);
    if (diagnostics && diagnostics.length) summary.diagnostics = diagnostics;
    return summary;
  } catch (err) {
    return { error: err.message, diagnostics: err.diagnostics || [], scope: context.scope };
  }
}

async function ensureAudit() {
  const stored = await loadAudit();
  if (stored) return stored;
  // No audit yet: run the demo audit so findings exist immediately.
  const { items, source, now } = await loadSpaceItems(null);
  const result = audit(items, { now: now || undefined });
  const context = { scope: 'built-in demo dataset (Confluence pages)', source };
  await saveAudit(result, context);
  return { result, context };
}

// --- Rovo action / MCP tool handlers -------------------------------------

exports.auditSpace = async (payload) => runSpaceAudit(payload || {});
exports.auditProject = async (payload) => runProjectAudit(payload || {});

exports.listFindings = async (payload = {}) => {
  const { result, context } = await ensureAudit();
  const findings = filterFindings(result.findings, {
    findingType: payload.findingType,
    minSeverity: payload.minSeverity,
  });
  return {
    scope: context.scope,
    generatedAt: result.generatedAt,
    headline:
      `Health score ${result.healthScore}/100 · ${result.itemCount} items audited · ` +
      `${result.counts.stale} stale · ${result.counts.duplicate} duplicate · ` +
      `${result.counts.conflict} conflicting · ${result.counts.ownerless} ownerless · ` +
      `${result.counts.orphan} orphaned`,
    healthScore: result.healthScore,
    returned: findings.length,
    findings: findings.map((f) => ({
      type: f.type,
      severity: f.severity,
      title: f.title,
      itemIds: f.itemIds,
      evidence: f.evidence,
      recommendation: f.recommendation,
    })),
  };
};

exports.getReport = async (payload = {}) => {
  const { result, context } = await ensureAudit();
  if (payload.format === 'json') {
    return summariseForAgent(result, context);
  }
  return { report: buildMarkdownReport(result, context) };
};

// --- Custom UI resolver ----------------------------------------------------

function buildResolver() {
  const Resolver = require('@forge/resolver').default;
  const resolver = new Resolver();

  resolver.define('runAudit', async (req) => {
    const { product, key, staleDays } = req.payload || {};
    if (product === 'jira') return runProjectAudit({ projectKey: key, staleDays });
    return runSpaceAudit({ spaceKey: key, staleDays });
  });

  resolver.define('getLastAudit', async () => {
    const stored = await loadAudit();
    if (!stored) return null;
    return summariseForAgent(stored.result, stored.context);
  });

  return resolver.getDefinitions();
}

exports.resolver = buildResolver();
