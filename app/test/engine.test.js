'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { audit, filterFindings, extractFacts } = require('../src/audit/engine');
const { similarity, jaccard, tokenSet } = require('../src/audit/similarity');
const { demoPages, demoIssues, DEMO_NOW } = require('../src/data/seed');
const { buildMarkdownReport, summariseForAgent } = require('../src/report');

test('similarity: identical text scores 1, unrelated text scores low', () => {
  const a = { title: 'Pricing and plans', body: 'Starter price $49 per user per month' };
  const b = { title: 'Pricing and plans', body: 'Starter price $49 per user per month' };
  assert.equal(similarity(a, b).combined, 1);
  const c = { title: 'Office plants rota', body: 'Water the fern on Mondays and Fridays' };
  assert.ok(similarity(a, c).combined < 0.2);
  assert.equal(jaccard(tokenSet('alpha beta'), tokenSet('beta gamma')), 1 / 3);
});

test('extractFacts pulls key:value facts and ignores prose', () => {
  const facts = extractFacts('Starter price: $49\nJust a sentence without a fact\nSupport SLA = 4 hours');
  assert.deepEqual(facts.get('starter price'), ['$49']);
  assert.deepEqual(facts.get('support sla'), ['4 hours']);
  assert.equal(facts.size, 2);
});

test('demo pages audit finds the planted problems', () => {
  const result = audit(demoPages, { now: DEMO_NOW });
  assert.equal(result.itemCount, demoPages.length);

  // Stale: 2025 pricing page, 2024 onboarding copy, refund policy, orphan notes
  assert.ok(result.counts.stale >= 3, `expected >=3 stale, got ${result.counts.stale}`);

  // Duplicates: pricing pair + onboarding pair
  assert.ok(result.counts.duplicate >= 2, `expected >=2 duplicates, got ${result.counts.duplicate}`);
  const dupTitles = result.findings.filter((f) => f.type === 'duplicate').map((f) => f.title).join(' ');
  assert.match(dupTitles, /Pricing/);
  assert.match(dupTitles, /[Oo]nboarding/);

  // Conflicts: starter price, growth price, support SLA
  assert.ok(result.counts.conflict >= 2, `expected >=2 conflicts, got ${result.counts.conflict}`);
  const priceConflict = result.findings.find(
    (f) => f.type === 'conflict' && f.evidence.factKey === 'starter price',
  );
  assert.ok(priceConflict, 'starter price conflict must be found');
  const values = priceConflict.evidence.values.map((v) => v.value);
  assert.ok(values.some((v) => v.includes('$49')));
  assert.ok(values.some((v) => v.includes('$39')));

  // Ownerless: onboarding copy + orphan notes
  assert.ok(result.counts.ownerless >= 2, `expected >=2 ownerless, got ${result.counts.ownerless}`);

  // Orphan: notes page with missing parent
  assert.ok(result.counts.orphan >= 1, `expected >=1 orphan, got ${result.counts.orphan}`);

  // Health score is penalised but sane
  assert.ok(result.healthScore < 100 && result.healthScore >= 0);

  // Findings are severity-ranked and every one carries evidence + recommendation
  for (const f of result.findings) {
    assert.ok(f.evidence && Object.keys(f.evidence).length > 0, `${f.title} lacks evidence`);
    assert.ok(f.recommendation.length > 10, `${f.title} lacks recommendation`);
  }
  assert.equal(result.topCleanups.length, 3);
});

test('demo issues audit finds duplicate + ownerless + conflict', () => {
  const result = audit(demoIssues, { now: DEMO_NOW });
  assert.ok(result.counts.duplicate >= 1);
  assert.ok(result.counts.ownerless >= 2);
  const conflict = result.findings.find((f) => f.type === 'conflict');
  assert.ok(conflict, 'issue price conflict ($49 vs $45) must be found');
});

test('audit is deterministic: same input, same findings', () => {
  const r1 = audit(demoPages, { now: DEMO_NOW });
  const r2 = audit(demoPages, { now: DEMO_NOW });
  assert.deepEqual(r1.findings, r2.findings);
  assert.equal(r1.healthScore, r2.healthScore);
});

test('stale threshold is respected', () => {
  const strict = audit(demoPages, { now: DEMO_NOW, staleDays: 30 });
  const lax = audit(demoPages, { now: DEMO_NOW, staleDays: 1000 });
  assert.ok(strict.counts.stale > lax.counts.stale);
});

test('filterFindings filters by type and severity', () => {
  const result = audit(demoPages, { now: DEMO_NOW });
  const conflicts = filterFindings(result.findings, { findingType: 'conflict' });
  assert.ok(conflicts.every((f) => f.type === 'conflict'));
  const high = filterFindings(result.findings, { minSeverity: 'high' });
  assert.ok(high.every((f) => ['high', 'critical'].includes(f.severity)));
});

test('healthy input scores 100 with no findings', () => {
  const healthy = [{
    id: 'p1', kind: 'page', title: 'Team rituals',
    body: 'Weekly standup on Mondays. Retro on Fridays.',
    owner: 'Amara Osei', author: 'Amara Osei',
    createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-10T09:00:00.000Z',
    parentId: null, labels: ['team'],
  }];
  const result = audit(healthy, { now: DEMO_NOW });
  assert.equal(result.findings.length, 0);
  assert.equal(result.healthScore, 100);
});

test('report cites evidence numbers', () => {
  const result = audit(demoPages, { now: DEMO_NOW });
  const md = buildMarkdownReport(result, { scope: 'demo' });
  assert.match(md, /Knowledge health score/);
  assert.match(md, /\$49/);
  assert.match(md, /\$39/);
  assert.match(md, /days old/);
  const summary = summariseForAgent(result, { scope: 'demo' });
  assert.equal(summary.counts.conflict, result.counts.conflict);
  assert.ok(summary.findings.every((f) => typeof f.evidence === 'string' && f.evidence.length > 0));
});
