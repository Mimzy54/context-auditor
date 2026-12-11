import { invoke } from '@forge/bridge';

const out = document.getElementById('out');
const runBtn = document.getElementById('run');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const SEV_COLORS = { critical: '#bf2600', high: '#de350b', medium: '#ff8b00', low: '#4c9aff' };
function badge(sev) {
  const bg = SEV_COLORS[sev] || '#5e6c84';
  return `<span style="display:inline-block;padding:1px 8px;border-radius:8px;font-size:11px;font-weight:700;color:#ffffff;background:${bg};text-transform:uppercase">${esc(sev)}</span>`;
}
function typeChip(type) {
  return `<span style="display:inline-block;padding:1px 8px;border-radius:8px;font-size:11px;font-weight:600;color:#403294;background:#eae6ff">${esc(type)}</span>`;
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
  const scoreCls = result.healthScore >= 70 ? '#36b37e' : result.healthScore >= 45 ? '#ff8b00' : '#de350b';
  const kpis = `
    <div class="kpi score" style="background:#f4f5f7;border:1px solid #dfe1e6;border-radius:6px;padding:12px 16px;min-width:190px"><div class="num" style="font-size:26px;font-weight:700">${esc(result.healthScore)}/100</div>
      <div style="height:10px;background:#ffffff;border:1px solid #dfe1e6;border-radius:6px;overflow:hidden;margin:6px 0 4px"><div style="height:100%;border-radius:6px;background:${scoreCls};width:${Math.max(0, Math.min(100, result.healthScore))}%"></div></div>
      <div class="lbl" style="font-size:12px;color:#5e6c84">Knowledge health</div></div>` + [
    [result.itemCount, 'Items audited'],
    [c.stale, 'Stale'],
    [c.duplicate, 'Duplicates'],
    [c.conflict, 'Conflicts'],
    [c.ownerless, 'Ownerless'],
    [c.orphan, 'Orphaned'],
  ].map(([n, l]) => `<div class="kpi" style="background:#f4f5f7;border:1px solid #dfe1e6;border-radius:6px;padding:12px 16px;min-width:120px"><div class="num" style="font-size:26px;font-weight:700">${esc(n)}</div><div class="lbl" style="font-size:12px;color:#5e6c84">${esc(l)}</div></div>`).join('');

  const top = (result.topCleanups && result.topCleanups.length) ? `
    <div class="topcard" style="background:#f3f0ff;border:1px solid #d9d2f5;border-radius:8px;padding:14px 18px;margin-bottom:18px"><h2 style="font-size:15px;margin:0 0 8px;color:#403294">Top cleanups — highest value first</h2><ol style="margin:0;padding-left:20px;font-size:13.5px">${
      result.topCleanups.map((t) => `<li style="margin-bottom:5px">${badge(t.severity)} <strong>${esc(t.title)}</strong> — ${esc(t.recommendation)}</li>`).join('')
    }</ol></div>` : '';

  const findings = result.findings.map((f) => `
    <div class="finding ${esc(f.severity)}" style="border:1px solid #dfe1e6;border-left:4px solid ${SEV_COLORS[f.severity] || '#5e6c84'};border-radius:6px;padding:12px 16px;margin-bottom:10px">
      <h3 style="margin:0 0 6px;font-size:15px">${badge(f.severity)} ${typeChip(f.type)} ${esc(f.title)}</h3>
      <p class="evidence" style="font-size:13px;color:#5e6c84;margin:4px 0"><strong>Evidence:</strong> ${esc(f.evidence)}</p>
      <p class="rec" style="font-size:13px;margin:4px 0 0"><strong>Cleanup:</strong> ${esc(f.recommendation)}</p>
    </div>`).join('');

  out.innerHTML = `
    <p class="scope-line">Scope: ${esc(result.scope)} · ${esc(result.generatedAt)}</p>
    <div class="kpis">${kpis}</div>
    ${top}
    ${result.findings.length ? '<h2 class="section">All findings (ranked by severity)</h2>' + findings : '<p class="empty">No findings — this knowledge looks healthy. Try a stricter stale threshold.</p>'}`;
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
