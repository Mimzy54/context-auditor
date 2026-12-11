import { invoke } from '@forge/bridge';

const out = document.getElementById('out');
const runBtn = document.getElementById('run');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function render(result) {
  if (!result) {
    out.innerHTML = '<p class="empty">No audit yet.</p>';
    return;
  }
  const c = result.counts;
  const kpis = [
    [result.healthScore + '/100', 'Knowledge health'],
    [result.itemCount, 'Items audited'],
    [c.stale, 'Stale'],
    [c.duplicate, 'Duplicates'],
    [c.conflict, 'Conflicts'],
    [c.ownerless, 'Ownerless'],
    [c.orphan, 'Orphaned'],
  ].map(([n, l]) => `<div class="kpi"><div class="num">${esc(n)}</div><div class="lbl">${esc(l)}</div></div>`).join('');

  const findings = result.findings.map((f) => `
    <div class="finding ${esc(f.severity)}">
      <h3><span class="sev">${esc(f.severity)}</span> · ${esc(f.title)}</h3>
      <p class="evidence"><strong>Evidence:</strong> ${esc(f.evidence)}</p>
      <p class="rec"><strong>Cleanup:</strong> ${esc(f.recommendation)}</p>
    </div>`).join('');

  out.innerHTML = `
    <p class="sub">Scope: ${esc(result.scope)} · ${esc(result.generatedAt)}</p>
    <div class="kpis">${kpis}</div>
    ${result.findings.length ? findings : '<p class="empty">No findings — this knowledge looks healthy. Try a stricter stale threshold.</p>'}`;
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
