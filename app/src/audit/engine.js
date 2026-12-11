'use strict';

// Context Auditor — deterministic audit core.
//
// Input items are normalised knowledge items:
//   { id, kind: 'page'|'issue', title, body, url, owner, author,
//     createdAt, updatedAt, parentId, labels, status, spaceKey/projectKey }
//
// Every finding carries the measured evidence that produced it (ages,
// similarity scores, conflicting values), so a reviewer can re-derive each
// verdict from the numbers alone. No LLM is involved in scoring.

const { similarity, tokenSet } = require('./similarity');

const DAY_MS = 24 * 60 * 60 * 1000;

const SEVERITY_ORDER = { low: 1, medium: 2, high: 3, critical: 4 };

const DEFAULTS = {
  staleDays: 180,
  duplicateThreshold: 0.55,
  nearDuplicateThreshold: 0.4,
  now: null, // injectable clock for tests
};

// Extract "key: value" style facts (e.g. "Price: $49", "SLA: 4 hours",
// "Owner team: Support") so two items stating different values for the same
// key can be flagged as conflicting.
const FACT_PATTERN = /^[\s\-*•]*([A-Za-z][A-Za-z0-9 /&_-]{1,40}?)\s*[:=]\s*(.+)$/;

function extractFacts(body) {
  const facts = new Map();
  if (!body) return facts;
  for (const rawLine of String(body).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(FACT_PATTERN);
    if (!match) continue;
    const key = match[1].trim().toLowerCase().replace(/\s+/g, ' ');
    const value = match[2].trim().replace(/\s+/g, ' ');
    if (key.length < 2 || value.length === 0 || value.length > 120) continue;
    if (!facts.has(key)) facts.set(key, []);
    facts.get(key).push(value);
  }
  return facts;
}

function ageDays(iso, now) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.floor((now - t) / DAY_MS);
}

function severityForStale(age, staleDays) {
  if (age >= staleDays * 4) return 'critical';
  if (age >= staleDays * 2) return 'high';
  if (age >= staleDays) return 'medium';
  return 'low';
}

function audit(items, options = {}) {
  // Ignore undefined option values: spreading {staleDays: undefined}
  // would override the default and silently disable stale detection
  // (the Rovo action omits staleDays, the UI passes it explicitly).
  const opts = { ...DEFAULTS };
  for (const [k, v] of Object.entries(options || {})) {
    if (v !== undefined) opts[k] = v;
  }
  const now = opts.now ? Date.parse(opts.now) : Date.now();
  const findings = [];
  const byId = new Map(items.map((i) => [i.id, i]));

  // --- Staleness -----------------------------------------------------------
  for (const item of items) {
    const age = ageDays(item.updatedAt, now);
    if (age === null) continue;
    if (age >= opts.staleDays) {
      findings.push({
        type: 'stale',
        severity: severityForStale(age, opts.staleDays),
        itemIds: [item.id],
        title: `Stale ${item.kind}: "${item.title}"`,
        evidence: {
          lastUpdated: item.updatedAt,
          ageDays: age,
          thresholdDays: opts.staleDays,
          owner: item.owner || null,
        },
        recommendation:
          'Review with the owner: refresh the content, archive it, or mark it as still current so the next audit clears it.',
      });
    }
  }

  // --- Duplicates ----------------------------------------------------------
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (a.kind !== b.kind) continue;
      const sim = similarity(a, b);
      if (sim.combined < opts.nearDuplicateThreshold) continue;
      const isDuplicate = sim.combined >= opts.duplicateThreshold;
      findings.push({
        type: 'duplicate',
        severity: isDuplicate ? 'high' : 'medium',
        itemIds: [a.id, b.id],
        title: `${isDuplicate ? 'Duplicate' : 'Near-duplicate'} ${a.kind}s: "${a.title}" / "${b.title}"`,
        evidence: {
          similarity: sim.combined,
          titleSimilarity: sim.titleScore,
          bodySimilarity: sim.bodyScore,
          threshold: opts.duplicateThreshold,
          titles: [a.title, b.title],
          lastUpdated: [a.updatedAt, b.updatedAt],
        },
        recommendation:
          'Keep the newer or better-owned copy as canonical, merge anything unique from the other, and replace the loser with a link to the canonical item.',
      });
    }
  }

  // --- Conflicting values ----------------------------------------------------
  const factIndex = new Map(); // key -> [{ itemId, value }]
  for (const item of items) {
    for (const [key, values] of extractFacts(item.body)) {
      if (!factIndex.has(key)) factIndex.set(key, []);
      for (const value of values) {
        factIndex.get(key).push({ itemId: item.id, value });
      }
    }
  }
  for (const [key, entries] of factIndex) {
    const distinct = new Map(); // normalised value -> entries
    for (const e of entries) {
      const norm = e.value.toLowerCase().replace(/[^a-z0-9.]/g, '');
      if (!distinct.has(norm)) distinct.set(norm, []);
      distinct.get(norm).push(e);
    }
    if (distinct.size < 2) continue;
    const itemIds = [...new Set(entries.map((e) => e.itemId))];
    if (itemIds.length < 2) continue; // same item repeating itself is not a cross-item conflict
    findings.push({
      type: 'conflict',
      severity: 'high',
      itemIds,
      title: `Conflicting values for "${key}" across ${itemIds.length} items`,
      evidence: {
        factKey: key,
        values: entries.map((e) => ({
          itemId: e.itemId,
          itemTitle: byId.get(e.itemId)?.title || e.itemId,
          value: e.value,
        })),
      },
      recommendation:
        'Decide the single correct value, update every item to match, and link the others to the canonical source so the conflict cannot silently return.',
    });
  }

  // --- Ownerless -------------------------------------------------------------
  for (const item of items) {
    if (!item.owner) {
      findings.push({
        type: 'ownerless',
        severity: item.kind === 'issue' ? 'high' : 'medium',
        itemIds: [item.id],
        title: `Ownerless ${item.kind}: "${item.title}"`,
        evidence: {
          owner: null,
          author: item.author || null,
          lastUpdated: item.updatedAt,
          ageDays: ageDays(item.updatedAt, now),
        },
        recommendation:
          'Assign an owner (page owner / issue assignee) so someone is accountable for keeping this current, or archive it if nobody will own it.',
      });
    }
  }

  // --- Orphans ---------------------------------------------------------------
  // Pages whose parent is missing from the audited set, and pages with no
  // labels and no parent link are hard to discover — flag them as orphans.
  for (const item of items) {
    if (item.kind !== 'page') continue;
    const parentMissing = item.parentId && !byId.has(item.parentId);
    const unlabelledRoot = !item.parentId && (!item.labels || item.labels.length === 0);
    if (parentMissing || unlabelledRoot) {
      findings.push({
        type: 'orphan',
        severity: parentMissing ? 'medium' : 'low',
        itemIds: [item.id],
        title: `Orphaned page: "${item.title}"`,
        evidence: {
          parentId: item.parentId || null,
          parentInAuditSet: item.parentId ? byId.has(item.parentId) : false,
          labels: item.labels || [],
        },
        recommendation:
          'Move the page under the right parent or add labels so people and search can find it; orphaned pages rot unseen.',
      });
    }
  }

  findings.sort(
    (x, y) =>
      SEVERITY_ORDER[y.severity] - SEVERITY_ORDER[x.severity] ||
      x.type.localeCompare(y.type) ||
      x.title.localeCompare(y.title),
  );

  const counts = { stale: 0, duplicate: 0, conflict: 0, ownerless: 0, orphan: 0 };
  for (const f of findings) counts[f.type] += 1;

  // Knowledge health score: start at 100, deduct per finding weighted by
  // severity, normalised per item so big spaces are not unfairly punished.
  const weights = { critical: 10, high: 6, medium: 3, low: 1 };
  const penalty = findings.reduce((sum, f) => sum + weights[f.severity], 0);
  const perItem = items.length === 0 ? 0 : penalty / items.length;
  const deduction = Math.min(90, perItem * 5);
  const healthScore = Math.max(0, Math.min(100, Math.round(100 - deduction)));

  return {
    generatedAt: new Date(now).toISOString(),
    itemCount: items.length,
    healthScore,
    counts,
    findings,
    topCleanups: findings.slice(0, 3).map((f) => ({
      title: f.title,
      severity: f.severity,
      recommendation: f.recommendation,
    })),
  };
}

function filterFindings(findings, { findingType, minSeverity } = {}) {
  return findings.filter((f) => {
    if (findingType && f.type !== findingType) return false;
    if (minSeverity && SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[minSeverity]) return false;
    return true;
  });
}

module.exports = { audit, filterFindings, extractFacts, DEFAULTS };
