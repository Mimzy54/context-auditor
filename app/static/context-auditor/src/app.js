import { invoke } from '@forge/bridge';

const out = document.getElementById('out');
const runBtn = document.getElementById('run');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const SEV_CLASSES = { critical: 'critical', high: 'high', medium: 'medium', low: 'low' };
function badge(sev) {
  const cls = SEV_CLASSES[sev] || 'unknown';
  return `<span class="badge ${cls}">${esc(sev)}</span>`;
}
function typeChip(type) {
  return `<span class="typechip">${esc(type)}</span>`;
}

function render(result) {
  if (!result) {
    out.innerHTML = '<p class="empty">No audit yet.</p>';
    return;
  }
  if (result.error) {
    const diag = (result.diagnostics || []).map((d) =>
      `<li><strong>${esc(d.attempt)}</strong> → HTTP ${esc(d.status)}: ${esc(d.body)}</li>`).join('');
    out.innerHTML = `<p class="error">Audit failed: ${esc(result.error)}. Check the space/project key and that the app has access, then try again.</p>` +
      (diag ? `<p class="evidence">API diagnostics:</p><ul class="evidence">${diag}</ul>` : '');
    return;
  }
  const c = result.counts;
  const scoreCls = result.healthScore >= 70 ? 'score-good' : result.healthScore >= 45 ? 'score-mid' : 'score-bad';
  const kpis = `
    <div class="kpi score"><div class="num">${esc(result.healthScore)}/100</div>
      <div class="scorebar"><div id="scorefill" class="${scoreCls}"></div></div>
      <div class="lbl">Knowledge health</div></div>` + [
    [result.itemCount, 'Items audited'],
    [c.stale, 'Stale'],
    [c.duplicate, 'Duplicates'],
    [c.conflict, 'Conflicts'],
    [c.ownerless, 'Ownerless'],
    [c.orphan, 'Orphaned'],
  ].map(([n, l]) => `<div class="kpi"><div class="num">${esc(n)}</div><div class="lbl">${esc(l)}</div></div>`).join('');

  const top = (result.topCleanups && result.topCleanups.length) ? `
    <div class="topcard"><h2>Top cleanups — highest value first</h2><ol>${
      result.topCleanups.map((t) => `<li>${badge(t.severity)} <strong>${esc(t.title)}</strong> — ${esc(t.recommendation)}</li>`).join('')
    }</ol></div>` : '';

  const findings = result.findings.map((f) => `
    <div class="finding ${esc(SEV_CLASSES[f.severity] || '')}">
      <h3>${badge(f.severity)} ${typeChip(f.type)} ${esc(f.title)}</h3>
      <p class="evidence"><strong>Evidence:</strong> ${esc(f.evidence)}</p>
      <p class="rec"><strong>Cleanup:</strong> ${esc(f.recommendation)}</p>
    </div>`).join('');

  out.innerHTML = `
    <p class="scope-line">Scope: ${esc(result.scope)} · ${esc(result.generatedAt)}</p>
    <div class="kpis">${kpis}</div>
    ${top}
    ${result.findings.length ? '<h2 class="section">All findings (ranked by severity)</h2>' + findings : '<p class="empty">No findings — this knowledge looks healthy. Try a stricter stale threshold.</p>'}`;

  const fill = document.getElementById('scorefill');
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, result.healthScore))}%`;
}

runBtn.addEventListener('click', async () => {
  runBtn.disabled = true;
  runBtn.textContent = 'Auditing…';
  try {
    const product = document.getElementById('product').value;
    const key = document.getElementById('key').value.trim() || undefined;
    const staleDays = parseInt(document.getElementById('stale').value, 10) || undefined;
    const result = await invoke('runAudit', { product, key, staleDays });
    render(result);
  } catch (err) {
    out.innerHTML = `<p class="error">Audit failed: ${esc(err.message || err)}. Check the space/project key and that the app has access, then try again.</p>`;
  } finally {
    runBtn.disabled = false;
    runBtn.textContent = 'Run audit';
  }
});

invoke('getLastAudit').then(render).catch(() => {});
