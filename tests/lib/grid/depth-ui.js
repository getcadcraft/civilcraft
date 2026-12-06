/* SPDX-License-Identifier: Apache-2.0 */
/**
 * depth-ui.js — one small renderer for the "tool" folds of an add-on panel (0.12 EC.11.2 / EC.13.2). The same file sits in lib/grid and lib/substation
 * (each add-on ships its own copy; the only difference is the class prefix and the text-key namespace passed in).
 *
 * A tool spec = { id, fields: [{ k, kind: 'num' | 'text' | 'area' | [options], def, show?(values) }], run(values, ctx) → result, examples? }
 * A result = { ok, error?: textKey, lines: [{ key, vars, cls }], table?: { head: [textKey], rows: [[cell]] }, chart?: { series: [{ name, pts }], xLabel, yLabel },
 *              plan?: { bounds: [x0, y0, x1, y1], items: [{ t: 'rect' | 'line' | 'poly' | 'circle' | 'text', ... }] }, files?: [{ name, text, type, labelKey }],
 *              marks?: [textKey], actions?: [{ labelKey, run() → text }] }
 * Text keys: <ns>.d.<id>.title|lede|run, <ns>.d.<id>.f.<k> (+ .tip), <ns>.d.<id>.opt.<k>.<option>. Text is set as text, never as HTML.
 */
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
const CSS = `
.dp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem}
.dp-field{display:grid;gap:.1rem;min-width:0;align-content:start;margin:0}
.dp-field>span{font-size:.8em;opacity:.85;overflow-wrap:anywhere;white-space:normal}
.dp-wide{grid-column:1/-1}
.dp-in textarea.form-control,.dp-in input.form-control,.dp-in select.form-select{background-color:#fff;color:#111;font-size:.8125rem;padding:.15rem .35rem;min-height:0}
.dp-in textarea.form-control{font-family:var(--bs-font-monospace,monospace);resize:vertical}
.dp-in select.form-select{padding-right:1.6rem}
.dp-pic{width:100%;height:auto;max-height:22rem;background:rgba(128,128,128,.08);border-radius:.25rem}
`;
const fx = (v, dp = 3) => (Number.isFinite(v) ? (Math.abs(v) >= 1e5 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(3) : Number(v).toLocaleString('en-US', { maximumFractionDigits: dp, minimumFractionDigits: 0 })) : '–');
export { fx };

export function plan(p, label, pfx) {
  const [x0, y0, x1, y1] = p.bounds, w = Math.max(1e-9, x1 - x0), h = Math.max(1e-9, y1 - y0), pad = Math.max(w, h) * 0.04, lw = Math.max(w, h) / 400;
  const svg = sv('svg', { viewBox: `${x0 - pad} ${-(y1 + pad)} ${w + 2 * pad} ${h + 2 * pad}`, class: 'dp-pic', role: 'img', 'aria-label': label, preserveAspectRatio: 'xMidYMid meet' });
  for (const it of p.items) {
    if (it.t === 'rect') svg.append(sv('rect', { x: it.x0, y: -it.y1, width: it.x1 - it.x0, height: it.y1 - it.y0, fill: it.fill || 'none', 'fill-opacity': it.opacity ?? 1, stroke: it.stroke || 'none', 'stroke-width': lw }));
    else if (it.t === 'line') svg.append(sv('line', { x1: it.x0, y1: -it.y0, x2: it.x1, y2: -it.y1, stroke: it.stroke || 'currentColor', 'stroke-width': lw * (it.w || 1) }));
    else if (it.t === 'poly') svg.append(sv('polyline', { points: it.pts.map((q) => q[0] + ',' + -q[1]).join(' '), fill: 'none', stroke: it.stroke || 'currentColor', 'stroke-width': lw * (it.w || 1.5), 'stroke-linejoin': 'round' }));
    else if (it.t === 'circle') svg.append(sv('circle', { cx: it.x, cy: -it.y, r: it.r, fill: it.fill || 'currentColor', 'fill-opacity': it.opacity ?? 1, stroke: it.stroke || 'none', 'stroke-width': lw }));
    else if (it.t === 'text') { const tx = sv('text', { x: it.x, y: -it.y, 'font-size': it.size || Math.max(w, h) / 40, fill: it.fill || 'currentColor' }); tx.textContent = it.s; svg.append(tx); }
  }
  return svg;
}
export function chart(series, { xLabel = '', yLabel = '' } = {}) {
  const W = 320, H = 170, L = 38, B = 22, T = 8, Rm = 8, all = series.flatMap((s) => s.pts).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'dp-pic', role: 'img', 'aria-label': yLabel });
  if (!all.length) return svg;
  let x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
  if (y1 - y0 < 1e-12) { y0 -= 1; y1 += 1; } if (x1 - x0 < 1e-12) x1 = x0 + 1;
  const X = (x) => L + (x - x0) / (x1 - x0) * (W - L - Rm), Y = (y) => H - B - (y - y0) / (y1 - y0) * (H - B - T), inks = ['#2f6fd8', '#b0489b', '#2e7d32', '#c2410c', '#0e7490', '#b91c1c'];
  svg.append(sv('rect', { x: L, y: T, width: W - L - Rm, height: H - B - T, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.5 }));
  const label = (x, y, s, anchor = 'middle') => { const tx = sv('text', { x, y, 'font-size': 8, fill: 'currentColor', 'text-anchor': anchor }); tx.textContent = s; svg.append(tx); };
  for (let i = 0; i <= 4; i++) { const yv = y0 + (y1 - y0) * i / 4, xv = x0 + (x1 - x0) * i / 4; svg.append(sv('line', { x1: L, x2: W - Rm, y1: Y(yv), y2: Y(yv), stroke: 'currentColor', 'stroke-width': 0.2, 'stroke-opacity': 0.5 })); label(L - 3, Y(yv) + 3, fx(yv, 2), 'end'); label(X(xv), H - B + 10, fx(xv, 2)); }
  label((L + W - Rm) / 2, H - 2, xLabel); label(4, T + 6, yLabel, 'start');
  series.forEach((s, i) => { const step = Math.max(1, Math.floor(s.pts.length / 400)); svg.append(sv('polyline', { points: s.pts.filter((_, k) => k % step === 0 || k === s.pts.length - 1).map((p) => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' '), fill: 'none', stroke: inks[i % inks.length], 'stroke-width': 1.2 })); label(L + 4 + i * 70, T + 16, s.name, 'start'); });
  return svg;
}
/** Parse "a, b, c" lines into rows of numbers (a line that does not parse is kept as null so the caller can say so). */
export const rowsOf = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/[,;\s]+/).filter(Boolean).map(Number));

/** Mount one tool into `body`. ctx = { t, pfx, ns, tip, button, say, get, put, download, extra } */
export function buildTool(spec, body, ctx) {
  const { t, pfx, ns } = ctx, k0 = `${ns}.d.${spec.id}`;
  if (!document.getElementById('dp-css')) document.head.append(el('style', { id: 'dp-css' }, CSS));
  const values = { ...Object.fromEntries(spec.fields.map((f) => [f.k, f.def])), ...(ctx.get('d.' + spec.id, {}) || {}) };
  const out = el('div', { 'data-dp-out': spec.id });
  const save = () => ctx.put('d.' + spec.id, values);
  const draw = () => {
    const fields = spec.fields.filter((f) => !f.show || f.show(values)).map((f) => {
      // i18n-ignore: key names built from the spec id, read with t()
      const label = t(`${k0}.f.${f.k}`), hint = ctx.hasKey(`${k0}.f.${f.k}.tip`) ? t(`${k0}.f.${f.k}.tip`) : null;
      let c;
      if (Array.isArray(f.kind)) { c = el('select', { className: 'form-select form-select-sm', 'data-dp': `${spec.id}.${f.k}`, onchange: (e) => { values[f.k] = e.target.value; save(); draw(); } }, f.kind.map((o) => el('option', { value: o }, t(`${k0}.opt.${f.k}.${o}`)))); c.value = String(values[f.k] ?? f.kind[0]); }
      else if (f.kind === 'area') c = el('textarea', { className: 'form-control form-control-sm', rows: f.rows || 4, 'data-dp': `${spec.id}.${f.k}`, spellcheck: 'false', onchange: (e) => { values[f.k] = e.target.value; save(); } }, String(values[f.k] ?? ''));
      else c = el('input', { type: f.kind === 'text' ? 'text' : 'number', step: 'any', className: 'form-control form-control-sm', 'data-dp': `${spec.id}.${f.k}`, value: values[f.k] ?? '', onchange: (e) => { const v = e.target.value.trim(); values[f.k] = f.kind === 'text' ? v : v === '' ? '' : Number(v); save(); } });
      const wrap = el('label', { className: 'dp-field' + (f.kind === 'area' || f.wide ? ' dp-wide' : '') }, el('span', {}, label), c);
      return hint ? ctx.tip(wrap, hint) : wrap;
    });
    const mount = el('div', { className: 'dp-in' }, el('div', { className: 'dp-grid' }, fields));
    body.replaceChildren(el('p', { className: pfx + '-note' }, t(`${k0}.lede`)), spec.examples ? el('div', { className: pfx + '-row' }, ctx.button('dp-example-' + spec.id, t(`${k0}.example`), 'journal-text', () => { Object.assign(values, spec.examples()); save(); draw(); go(); })) : null,
      mount, el('div', { className: pfx + '-row' }, ctx.button('dp-run-' + spec.id, t(`${k0}.run`), 'play-fill', go, 'btn-primary')), out);
  };
  function go() {
    let r;
    try { r = spec.run({ ...values }, ctx); } catch (e) { out.replaceChildren(el('p', { className: pfx + '-note ' + pfx + '-err' }, String(e && e.message || e))); return null; }
    paint(r); ctx.say(r.ok ? t(`${k0}.done`) : t(ns + '.depth.refused'), r.ok ? '' : pfx + '-warn');
    ctx.last = ctx.last || {}; ctx.last[spec.id] = r;
    return r;
  }
  function paint(r) {
    if (!r.ok) { out.replaceChildren(el('p', { className: pfx + '-note ' + pfx + '-err', 'data-dp-error': spec.id }, t(r.error || ns + '.depth.bad', r.vars || {}))); return; }
    const kids = [];
    for (const l of r.lines || []) kids.push(el('p', { className: pfx + '-note ' + (l.cls || ''), 'data-dp-line': l.id || '' }, t(l.key, l.vars || {})));
    if (r.chart) kids.push(chart(r.chart.series, r.chart));
    if (r.plan) kids.push(plan(r.plan, t(`${k0}.plan`), pfx));
    if (r.table) kids.push(el('div', { className: pfx + '-scroll' }, el('table', { className: pfx + '-table', 'data-dp-table': spec.id }, el('thead', {}, el('tr', {}, r.table.head.map((h, i) => el('th', { className: i ? 'num' : '' }, t(h))))), el('tbody', {}, r.table.rows.map((row) => el('tr', {}, row.map((c, i) => el('td', { className: i ? 'num' : '' }, c))))))));
    for (const m of r.marks || []) kids.push(el('p', { className: pfx + '-note ' + pfx + '-warn', 'data-dp-mark': m }, el('i', { className: 'bi bi-exclamation-triangle', 'aria-hidden': 'true' }), ' ', t(m)));
    const btns = [...(r.files || []).map((f) => ctx.button('dp-file-' + f.name, t(f.labelKey), 'download', () => { ctx.download(f.name, f.text, f.type || 'text/plain'); ctx.say(t(ns + '.depth.saved', { name: f.name })); })),
      ...(r.actions || []).map((a, i) => ctx.button('dp-action-' + i, t(a.labelKey), 'box-arrow-in-down', () => { try { ctx.say(String(a.run() || '')); } catch (e) { ctx.say(String(e && e.message || e), pfx + '-err'); } }))];
    if (btns.length) kids.push(el('div', { className: pfx + '-row' }, btns));
    kids.push(el('p', { className: pfx + '-note ' + pfx + '-warn' }, t(ns + '.depth.aid')));
    out.replaceChildren(...kids);
  }
  draw();
  return { values, run: go, last: () => ctx.last && ctx.last[spec.id] };
}
