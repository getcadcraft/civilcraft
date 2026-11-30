/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hammer.js — the "Water hammer and surge" fold of the WaterWorks tab (0.12 WN.10). It runs the transient engine (lib/surge.js, method of characteristics)
 * on the project's Water mains: the initial steady state is CivilCraft's own solver, the events and devices are typed one per line (grammar in
 * lib/surge-text.js), the answer is the highest and lowest head and pressure at every node, an envelope along each pipe, the head over time at the
 * nodes you name, vapour pressure flagged, and a CSV. Nothing is written to the project. A calculation aid: an engineer checks every result.
 */
import { el, field, numInput, select, table, download } from './ui.js';

const fx = (v, d = 1) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); for (const c of kids) if (c) n.append(c); return n; };
const MATERIALS = ['ductile', 'steel', 'cast', 'pvc', 'hdpe', 'concrete', 'ac', 'grp'];

/** A small line chart (inline SVG): lines = [{ ys, color, dash }], xs shared. Text only, no HTML from data. */
function chart(xs, lines, { xl, yl, label }) {
  const W = 320, H = 178, L = 46, R = 8, T = 18, B = 30;
  const all = lines.flatMap((l) => l.ys).filter(Number.isFinite);
  if (!xs.length || !all.length) return el('div');
  let y0 = Math.min(...all), y1 = Math.max(...all); if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.05; y0 -= pad; y1 += pad;
  const x0 = xs[0], x1 = xs[xs.length - 1] > xs[0] ? xs[xs.length - 1] : xs[0] + 1;
  const X = (x) => L + (x - x0) / (x1 - x0) * (W - L - R), Y = (y) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const tx = (x, y, s, anchor = 'start') => { const n = sv('text', { x, y, 'font-size': 10, fill: 'currentColor', 'text-anchor': anchor }); n.textContent = s; return n; };
  const g = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label, class: 'wn-chart', style: 'width:100%;max-width:26rem;height:auto' },
    sv('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'none', stroke: 'currentColor', 'stroke-opacity': 0.3 }),
    tx(L - 4, T + 8, fx(y1, 1), 'end'), tx(L - 4, H - B, fx(y0, 1), 'end'), tx(L, H - B + 12, fx(x0, 1)), tx(W - R, H - B + 12, fx(x1, 1), 'end'),
    tx((L + W - R) / 2, H - 4, xl, 'middle'), tx(L, 11, yl));
  for (const l of lines) g.append(sv('polyline', { fill: 'none', stroke: l.color, 'stroke-width': 1.4, 'stroke-dasharray': l.dash || '', points: xs.map((x, i) => (Number.isFinite(l.ys[i]) ? X(x).toFixed(1) + ',' + Y(l.ys[i]).toFixed(1) : '')).filter(Boolean).join(' ') }));
  return g;
}

export function mountHammer(ctx, root, helpers) {
  const { t, WN } = ctx;
  const { say, needNet, errWords, fold } = helpers;
  const U = () => ctx.units();
  const unit = { q: () => (U() === 'm' ? 'L/s' : 'gpm'), p: () => (U() === 'm' ? 'kPa' : 'psi'), l: () => (U() === 'm' ? 'm' : 'ft'), v: () => (U() === 'm' ? 'm/s' : 'ft/s'), v3: () => (U() === 'm' ? 'm³' : 'ft³') };   // i18n-ignore: unit symbols
  const last = {};
  const note = (k, v) => el('p', { className: 'wn-note' }, t(k, v));
  const script = el('textarea', { rows: 6, placeholder: t('wn.hm.script.ph'), 'data-wn-hm-script': '' });
  const aIn = numInput('', { min: 1, placeholder: '' }), mat = select(MATERIALS.map((m) => [m, t('wn.hm.mat.' + m)]), 'ductile');
  const dur = numInput(30, { min: 1 }), segs = numInput(5, { min: 1, max: 100, step: 1 }), fric = select([['steady', t('wn.hm.fric.steady')], ['none', t('wn.hm.fric.none')]], 'steady');
  const cav = el('input', { type: 'checkbox', checked: true }), series = el('input', { type: 'text', placeholder: 'J9, J12' }), rating = numInput('', { min: 0 });
  const out = el('div'), pipeSel = el('select', {}), nodeSel = el('select', {});
  const plots = el('div');

  const drawPipe = () => {
    const r = last.res, p = r && r.pipes[pipeSel.value]; if (!p) return plots.replaceChildren();
    plots.replaceChildren(el('p', { className: 'wn-note' }, t('wn.hm.plot.pipe', { id: p.id, a: fx(p.waveSpeed, 0), u: unit.v() })),
      chart(p.x, [{ ys: p.maxHead, color: '#c0392b' }, { ys: p.minHead, color: '#2b6cb0' }], { xl: t('wn.hm.x.dist', { u: unit.l() }), yl: t('wn.hm.y.head', { u: unit.l() }), label: t('wn.hm.plot.pipe', { id: p.id, a: fx(p.waveSpeed, 0), u: unit.v() }) }),
      note('wn.hm.legend'));
  };
  const drawNode = () => {
    const r = last.res, id = nodeSel.value, s = r && r.series.nodes[id]; if (!s) return;
    plots.append(el('p', { className: 'wn-note' }, t('wn.hm.plot.node', { id })), chart(r.series.t, [{ ys: s.head, color: '#2b6cb0' }], { xl: t('wn.hm.x.time'), yl: t('wn.hm.y.head', { u: unit.l() }), label: t('wn.hm.plot.node', { id }) }));
  };
  const draw = () => { drawPipe(); drawNode(); };
  pipeSel.addEventListener('change', draw); nodeSel.addEventListener('change', draw);

  const hmRun = () => {
    const w = needNet(); if (!w) return;
    try {
      say(t('wn.running'));
      const parsed = WN.parseSurge(script.value);
      const ids = series.value.split(/[\s,;]+/).filter(Boolean);
      const cfg = { duration: Number(dur.value), segments: Number(segs.value), friction: fric.value, cavitation: cav.checked, material: mat.value, events: parsed.events, devices: parsed.devices, series: ids };
      if (Number(aIn.value) > 0) cfg.waveSpeed = Number(aIn.value);
      if (Number(rating.value) > 0) cfg.rating = Number(rating.value);
      const r = WN.surge(w, U(), cfg);
      last.res = r; last.parsed = parsed;
      const rows = Object.values(r.nodes).filter((n) => n.kind === 'junction').sort((a, b) => b.maxPressure - a.maxPressure);
      const flagged = r.checks;
      pipeSel.replaceChildren(...Object.keys(r.pipes).map((id) => el('option', { value: id }, id)));
      const sIds = Object.keys(r.series.nodes);
      nodeSel.replaceChildren(...sIds.map((id) => el('option', { value: id }, id)));
      out.replaceChildren(...[
        parsed.errors.length ? note('wn.hm.errors', { lines: parsed.errors.map((e) => e.line).join(', ') }) : null,
        parsed.events.length || parsed.devices.length ? null : note('wn.hm.noevents'),
        el('p', { 'data-wn-hm-summary': '' }, t('wn.hm.result', { steps: fx(r.steps, 0), dt: fx(r.dt, 4), cells: fx(r.cells, 0), adj: fx(r.waveAdjustWorst * 100, 1) })),
        flagged.length ? table([t('wn.hm.col.what'), t('wn.hm.col.where'), t('wn.hm.col.value'), t('wn.hm.col.time')], flagged.slice(0, 40).map((c) => ({ cls: 'bad', cells: [t('wn.hm.check.' + c.code), c.id, c.code === 'column_separation' ? fx(c.value, 3) : fx(c.value, 1), c.time != null ? fx(c.time, 1) + ' s' : '–'] }))) : note('wn.hm.none'),
        table([t('wn.col.node'), t('wn.hm.col.maxh', { u: unit.l() }), t('wn.hm.col.minh', { u: unit.l() }), t('wn.hm.col.maxp', { p: unit.p() }), t('wn.hm.col.minp', { p: unit.p() }), t('wn.hm.col.tmax')],
          rows.slice(0, 40).map((n) => ({ cls: n.vapour ? 'bad' : '', cells: [n.id, fx(n.maxHead, 1), fx(n.minHead, 1), fx(n.maxPressure, 1), fx(n.minPressure, 1), fx(n.tMax, 1) + ' s'] }))),
        r.devices.length ? table([t('wn.hm.dev'), t('wn.col.node'), t('wn.hm.dev.what')], r.devices.map((d) => ({ cells: [t('wn.hm.dev.' + d.type), d.node, deviceLine(d)] }))) : null,
        el('label', { className: 'wn-field' }, el('span', {}, t('wn.hm.pipe')), pipeSel), sIds.length ? el('label', { className: 'wn-field' }, el('span', {}, t('wn.hm.nodeplot')), nodeSel) : null, plots,
        el('button', { type: 'button', className: 'btn-line', onclick: () => download('wn-surge.csv', WN.surgeCsv(r)) }, t('wn.csv')),
        el('ul', { className: 'wn-note' }, ...r.notes.map((k) => el('li', {}, t('wn.hm.note.' + k)))) ].filter(Boolean));
      draw(); say(t('wn.done'));
    } catch (e) { say(errWords(e)); }
  };
  const deviceLine = (d) => {
    const u = unit.l(), u3 = unit.v3();
    if (d.type === 'tank') return t('wn.hm.dev.tank.r', { lo: fx(d.minLevel, 2), hi: fx(d.maxLevel, 2), u, flag: d.emptied ? t('wn.hm.dev.emptied') : d.overflowed ? t('wn.hm.dev.overflow') : '' });
    if (d.type === 'chamber') return t('wn.hm.dev.chamber.r', { lo: fx(d.gasMin, 3), hi: fx(d.gasMax, 3), u3, flag: d.emptied ? t('wn.hm.dev.emptied') : '' });
    if (d.type === 'airvalve') return t('wn.hm.dev.airvalve.r', { v: fx(d.airAdmitted, 3), p: fx(d.maxPocket, 3), u3 });
    if (d.type === 'relief') return d.opened ? t('wn.hm.dev.relief.r', { v: fx(d.dischargedVolume, 2), q: fx(d.peakFlow, 1), u3, uq: unit.q() }) : t('wn.hm.dev.relief.no');
    return '';
  };
  const body = fold(t('wn.sec.hammer'), note('wn.hm.help'), note('wn.hm.grammar'), field(t('wn.hm.script'), script), field(t('wn.hm.a', { v: unit.v() }), aIn), field(t('wn.hm.material'), mat), field(t('wn.hm.dur'), dur),
    field(t('wn.hm.segs'), segs), field(t('wn.hm.fric'), fric), el('label', { className: 'wn-field' }, el('span', {}, t('wn.hm.cav')), cav), field(t('wn.hm.series'), series), field(t('wn.hm.rating', { p: unit.p() }), rating),
    el('button', { type: 'button', className: 'btn-plot', 'data-wn-hm-run': '', onclick: hmRun }, t('wn.run')), out);
  root.append(body);
  return { run: hmRun, last, set: { script: (s) => { script.value = s; }, series: (s) => { series.value = s; }, a: (v) => { aIn.value = v; }, dur: (v) => { dur.value = v; }, segs: (v) => { segs.value = v; }, material: (m) => { mat.value = m; } } };
}
