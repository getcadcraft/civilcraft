/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the RF panel (0.12 EC.8), the same in every host. The only file of lib/rf that touches a page, and only inside mountPanel().
 * Text is always set as text, never as HTML. Every string is a key of the add-on's lang/en.json (rf.*).
 *
 * mountPanel(root, host) → { unmount(), state }
 * host = { t(key, vars), storage: { get(k), set(k, v) }, download(name, text, type), actions?: [{ id, label, run(ctx) → text | Promise }],
 *          notes?: [text], readWalls?({ filter }) → [{ a:[x,y], b:[x,y], layer }] in metres (or a Promise), readBuildings?({ filter }) → [{ poly:[[x,y]…], h?, layer }] in metres, problems?, ownData?: { store } (0.12 EC.23, lib/owndata: kept masks and the "Your own data" block; without it they are left out) }
 * Thirteen folding sections: networks (Touchstone), lines, Smith chart and matching, chain budget, link and radar, phased array, eye diagram, indoor coverage;
 * and (round 2, panel2.js) harmonic balance, pre-distortion, campus coverage, vias and connectors, bus masks.
 */
import * as R from './index.js';
import { lineChart, smithChart, eyeChart, coverageMap, colourBar, eng } from './charts.js';
import { C, cabs, carg, deg, db20 } from './cx.js';
import { mountDepth } from './panel2.js';

export const LIMITS = { fileBytes: 30e6, wallLines: 2000 };
const SUFFIX = { f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, m: 1e-3, k: 1e3, M: 1e6, meg: 1e6, G: 1e9, T: 1e12 };
/** "2.4G" → 2.4e9, "10p" → 1e-11, "1e-3" → 0.001. NaN when it is not a number. Capital M and "meg" are mega, small m is milli. */
export function num(s) {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(meg|[fpnumkMGT])?\s*$/.exec(String(s)); if (!m) return NaN;
  return Number(m[1]) * (m[2] ? SUFFIX[m[2]] : 1);
}
const g4 = (v, d = 4) => (Number.isFinite(v) ? Number(v.toPrecision(d)).toString() : v === Infinity ? '∞' : '–');
const dbS = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const cplx = (c, d = 4) => g4(c.re, d) + (c.im < 0 ? ' − j' : ' + j') + g4(Math.abs(c.im), d);
const resid = (v) => (v < 1e-9 ? '< 1e-9' : v.toExponential(0));
const polarS = (c) => g4(cabs(c), 4) + ' ∠ ' + deg(carg(c)).toFixed(1) + '°';

const CSS = `
.rf-panel{display:flex;flex-direction:column;gap:.5rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.rf-panel p{white-space:normal;margin:.2rem 0}
.rf-fold{border:1px solid var(--line,rgba(127,127,127,.4));border-radius:.3rem}
.rf-fold>summary{list-style:none;cursor:pointer;display:flex!important;align-items:center;justify-content:space-between!important;gap:.5rem;padding:.3rem .5rem;font-weight:600}
.rf-fold>summary::-webkit-details-marker{display:none}.rf-fold>summary::after,.rf-fold>summary::before{content:none!important}
.rf-fold>summary .bi{transition:transform .12s}.rf-fold[open]>summary .bi{transform:rotate(90deg)}
.rf-body{display:flex;flex-direction:column;gap:.4rem;padding:.2rem .5rem .5rem}
.rf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr));gap:.3rem .5rem}
.rf-f{display:flex;flex-direction:column;gap:.1rem;min-width:0}.rf-f>span{font-size:.9em;opacity:.85}
.rf-f input,.rf-f select,.rf-f textarea{background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:.2rem;padding:.15rem .3rem;font:inherit;width:100%;box-sizing:border-box}
.rf-f textarea{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em;min-height:5rem;resize:vertical;white-space:pre}
.rf-wide{grid-column:1/-1}
.rf-row{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center}
.rf-btn{border:1px solid #6b7785;background:transparent;color:inherit;border-radius:.25rem;padding:.15rem .55rem;cursor:pointer;font:inherit}
.rf-btn:hover{background:rgba(127,127,127,.15)}
.rf-x{border:0;background:transparent;color:inherit;cursor:pointer;padding:0 .3rem;opacity:.7}.rf-x:hover{opacity:1}
.rf-note{font-size:.85em;opacity:.9}.rf-warn{color:#b45309}.rf-err{color:#b91c1c}.rf-ok{color:#15803d}
.rf-table{width:100%;border-collapse:collapse;font-size:.88em}
.rf-table td,.rf-table th{text-align:left;padding:.12rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top}
.rf-table td.rf-v,.rf-table th.rf-v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.rf-table input{background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:.2rem;padding:.1rem .25rem;width:100%;min-width:3.2rem;box-sizing:border-box;font:inherit}
.rf-chart{width:100%;max-width:42rem;height:auto;color:inherit}.rf-smith{max-width:26rem}.rf-map{max-width:40rem;cursor:crosshair}
.rf-sub{margin:.3rem 0 0;font-weight:600;font-size:1em}
.rf-out{display:flex;flex-direction:column;gap:.4rem}
`;

export function mountPanel(root, host) {
  const t = host.t, doc = root.ownerDocument || document;
  const h = (tag, attrs = {}, kids = []) => { const e = doc.createElement(tag); for (const k in attrs) { if (k === 'text') e.textContent = attrs[k]; else if (attrs[k] !== false && attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]); } e.append(...[].concat(kids).filter(Boolean)); return e; };
  const store = (k, v) => { try { if (v === undefined) return host.storage.get(k); host.storage.set(k, v); } catch { /* storage is a convenience */ } return undefined; };
  const style = h('style', { text: CSS }); const panel = h('div', { class: 'rf-panel', 'data-rf-panel': '' }); root.append(style, panel);
  const state = { a: null, f1: null, f2: null, last: {} };
  const btn = (key, run, attrs = {}) => { const b = h('button', { type: 'button', class: 'rf-btn', text: t(key), ...attrs }); b.addEventListener('click', async () => { try { await run(); } catch (e) { fail(attrs['data-rf-out'] || null, e); } }); return b; };
  const fold = (id, body) => h('details', { class: 'rf-fold', 'data-rf-sec': id, open: store('open.' + id) ? '' : undefined }, [h('summary', {}, [h('span', { text: t('rf.sec.' + id) }), h('i', { class: 'bi bi-chevron-right', 'aria-hidden': 'true' })]), h('div', { class: 'rf-body' }, body)]);
  const note = (key, vars, cls = 'rf-note') => h('p', { class: cls, text: t(key, vars || {}) });
  const outs = {}; const out = (id) => (outs[id] = outs[id] || h('div', { class: 'rf-out', 'data-rf-out': id, 'aria-live': 'polite' }));
  const fail = (id, e) => { const code = e && e.message; const msg = /^[A-Za-z0-9]+$/.test(code || '') ? t('rf.err.' + code) : (code || String(e)); const o = outs[id] || netInfo; o.prepend(h('p', { class: 'rf-err', text: msg })); };
  const table = (rows, head) => { const tb = h('table', { class: 'rf-table' }); if (head) tb.append(h('tr', {}, head.map((c, i) => h('th', { text: c, class: i ? 'rf-v' : '' })))); for (const r of rows) tb.append(h('tr', r.attrs || {}, r.cells.map((c, i) => h('td', { text: c, class: i ? 'rf-v' : '' })))); return tb; };
  const field = (ns, key, def, { choices = null, area = false, wide = false, unit = '' } = {}) => {
    const id = 'rf-' + ns + '-' + key, saved = store(ns + '.' + key);
    const inp = choices ? h('select', { id, ['data-rf-' + ns]: key }, choices.map((c) => h('option', { value: c, text: t('rf.' + ns + '.' + key + '.' + c) }))) : area ? h('textarea', { id, ['data-rf-' + ns]: key, rows: 4, spellcheck: 'false' }) : h('input', { id, ['data-rf-' + ns]: key, type: 'text', inputmode: 'text', autocomplete: 'off', spellcheck: 'false' });
    inp.value = String(saved === undefined || saved === null ? def : saved); if (choices && !choices.includes(inp.value)) inp.value = String(def);
    inp.addEventListener('change', () => store(ns + '.' + key, inp.value));
    const label = h('label', { class: 'rf-f' + (wide || area ? ' rf-wide' : ''), for: id }, [h('span', { text: t('rf.' + ns + '.f.' + key) + (unit ? ' (' + unit + ')' : '') }), inp]);
    return { el: label, inp, n: () => num(inp.value), v: () => inp.value, set: (v) => { inp.value = String(v); store(ns + '.' + key, inp.value); } };
  };
  const need = (...vals) => { for (const [v, key] of vals) if (!Number.isFinite(v)) throw new Error(key || 'number'); };
  const openText = (accept, use) => { const input = Object.assign(doc.createElement('input'), { type: 'file', accept, hidden: true }); input.addEventListener('change', async () => { const f = input.files && input.files[0]; input.remove(); if (!f) return; try { if (f.size > LIMITS.fileBytes) throw new Error('tooBig'); use(await f.text(), f.name); } catch (e) { fail('net', e); } }); doc.body.append(input); input.click(); };
  const aid = () => h('p', { class: 'rf-note', text: t('rf.aid') });

  // ================================================================================================ 1 networks
  const netInfo = out('netinfo'), netPlot = out('netplot'), netRead = out('netread');
  const nf = { fmt: field('net', 'format', 'MA', { choices: ['MA', 'RI', 'DB'] }), unit: field('net', 'unit', 'GHz', { choices: ['Hz', 'kHz', 'MHz', 'GHz'] }), r: field('net', 'renorm', '75', { unit: t('rf.u.ohm') }), f: field('net', 'at', '', { unit: t('rf.u.hz') }),
    len: field('net', 'fixlen', '20m', { unit: t('rf.u.m') }), er: field('net', 'fixer', '4.4'), z0: field('net', 'fixz0', '50', { unit: t('rf.u.ohm') }), slot: field('net', 'fixslot', 'f1', { choices: ['f1', 'f2'] }) };
  const setNet = (slot, net, name) => { state[slot] = net; state[slot + 'Name'] = name; if (slot === 'a') { drawNet(); } else netInfo.append(h('p', { class: 'rf-note', text: t('rf.net.slotLoaded', { slot: t('rf.net.slot.' + slot), name: name || '', n: net.freqs.length }) })); };
  const load = (slot) => (text, name) => {
    const r = R.parseTouchstone(text, { name }); if (!r.ok) { const p = r.problems[0]; throw new Error(t('rf.err.' + p.message) + (p.line ? ' ' + t('rf.err.line', { n: p.line }) : '')); }
    setNet(slot, r.net, name); for (const p of r.problems) netInfo.append(h('p', { class: 'rf-warn', text: t('rf.err.' + p.message) }));
  };
  const slotName = (s) => t('rf.net.slot.' + s);
  function drawNet() {
    const n = state.a; netInfo.replaceChildren(); netPlot.replaceChildren(); netRead.replaceChildren(); if (!n) return;
    const chk = R.checkNetwork(n), f = n.freqs, rows = [{ cells: [t('rf.net.ports'), String(n.nports)] }, { cells: [t('rf.net.points'), String(f.length)] }, { cells: [t('rf.net.range'), eng(f[0], t('rf.u.hz')) + ' – ' + eng(f[f.length - 1], t('rf.u.hz'))] }, { cells: [t('rf.net.ref'), n.z0.map((z) => g4(z)).join(', ') + ' ' + t('rf.u.ohm')] }];
    if (n.nports === 2) rows.push({ cells: [t('rf.net.passive'), chk.passive ? t('rf.yes') : t('rf.net.notPassive', { v: g4(chk.worstSingular) })] });
    rows.push({ cells: [t('rf.net.recip'), chk.reciprocal ? t('rf.yes') : t('rf.net.notRecip', { v: g4(chk.worstRecip) })] });
    if (n.noise) rows.push({ cells: [t('rf.net.noise'), t('rf.net.noisePoints', { n: n.noise.length })] });
    netInfo.append(table(rows));
    const series = []; for (let i = 0; i < Math.min(2, n.nports); i++) for (let j = 0; j < Math.min(2, n.nports); j++) series.push({ name: 'S' + (i + 1) + (j + 1), y: n.s.map((m) => db20(Math.max(cabs(m[i][j]), 1e-6))) });
    netPlot.append(lineChart(doc, { x: f.map((v) => v / 1e9), series, xlabel: t('rf.net.xGhz'), ylabel: t('rf.net.yDb'), ymin: -60, label: t('rf.net.chart') }));
    const tr = [{ name: 'S11', pts: n.s.map((m) => [m[0][0].re, m[0][0].im]) }]; if (n.nports >= 2) tr.push({ name: 'S22', pts: n.s.map((m) => [m[1][1].re, m[1][1].im]) });
    netPlot.append(smithChart(doc, { traces: tr, label: t('rf.net.smith') }));
    readAt();
  }
  function readAt() {
    netRead.replaceChildren(); const n = state.a; if (!n) return;
    let fq = nf.f.n(); if (!Number.isFinite(fq)) fq = n.freqs[Math.floor(n.freqs.length / 2)];
    const m = R.at(n, fq); if (!m) { netRead.append(note('rf.net.outside', null, 'rf-warn')); return; }
    const res = R.resample(n, [fq]).s[0], rows = [];
    for (let i = 0; i < n.nports; i++) for (let j = 0; j < n.nports; j++) { const c = res[i][j]; rows.push({ cells: ['S' + (i + 1) + (j + 1), dbS(db20(Math.max(cabs(c), 1e-12))) + ' ' + t('rf.u.db'), polarS(c)] }); if (rows.length >= 8) break; }
    const s11 = res[0][0], z = R.zFromGamma(s11, n.z0[0]);
    rows.push({ cells: [t('rf.net.zin'), cplx(z, 4) + ' ' + t('rf.u.ohm'), ''] }, { cells: [t('rf.net.vswr'), g4(R.vswr(s11), 4), ''] }, { cells: [t('rf.net.rl'), dbS(R.returnLossDb(s11)) + ' ' + t('rf.u.db'), ''] });
    if (n.nports === 2) { const st = R.stability(res); rows.push({ cells: [t('rf.net.k'), g4(st.K, 4), st.unconditional ? t('rf.net.stable') : t('rf.net.potUnstable')] }, { cells: [t('rf.net.mag'), st.mag === null ? t('rf.net.msg', { v: dbS(db20(st.msg)) }) : dbS(db20(st.mag)) + ' ' + t('rf.u.db'), ''] }); }
    netRead.append(h('p', { class: 'rf-sub', text: t('rf.net.readAt', { f: eng(fq, t('rf.u.hz')) }) }), table(rows));
  }
  const needA = () => { if (!state.a) throw new Error('noNet'); if (state.a.nports !== 2) throw new Error('twoPortOnly'); };
  const fixture = () => { needA(); const l = nf.len.n(), er = nf.er.n(), z0 = nf.z0.n(); need([l], [er], [z0]); const net = R.lineNetwork(state.a.freqs, (f) => R.lossless({ z0, er, f }), l, state.a.z0[0]); setNet(nf.slot.v(), net, t('rf.net.lineName', { l: g4(l), er: g4(er), z: g4(z0) })); };
  const netSec = fold('net', [
    note('rf.net.intro'),
    h('div', { class: 'rf-row' }, [btn('rf.net.open', () => openText('.s1p,.s2p,.s3p,.s4p,.s5p,.s6p,.s7p,.s8p,.snp,.txt', load('a')), { 'data-rf-act': 'open' }), btn('rf.net.example', () => load('a')(R.EXAMPLE_S2P, 'example.s2p'), { 'data-rf-act': 'example' }),
      btn('rf.net.save', () => { if (!state.a) throw new Error('noNet'); const nm = (state.aName || 'network').replace(/\.[^.]*$/, ''); host.download(nm + '.s' + state.a.nports + 'p', R.writeTouchstone(state.a, { format: nf.fmt.v(), unit: nf.unit.v(), comment: t('rf.net.savedBy') }), 'text/plain'); }, { 'data-rf-act': 'save' })]),
    h('div', { class: 'rf-grid' }, [nf.fmt.el, nf.unit.el, nf.f.el]),
    netInfo, netPlot, netRead,
    h('p', { class: 'rf-sub', text: t('rf.net.edit') }), note('rf.net.editHelp'),
    h('div', { class: 'rf-row' }, [btn('rf.net.openF1', () => openText('.s2p,.txt', load('f1')), { 'data-rf-act': 'openF1' }), btn('rf.net.openF2', () => openText('.s2p,.txt', load('f2')), { 'data-rf-act': 'openF2' })]),
    h('div', { class: 'rf-grid' }, [nf.len.el, nf.er.el, nf.z0.el, nf.slot.el]), h('div', { class: 'rf-row' }, [btn('rf.net.makeLine', fixture, { 'data-rf-act': 'line' })]),
    h('div', { class: 'rf-row' }, [
      btn('rf.net.cascade', () => { needA(); if (!state.f2) throw new Error('noF2'); state.a = R.cascade(state.a, state.f2); drawNet(); netInfo.append(note('rf.net.done.cascade')); }, { 'data-rf-act': 'cascade' }),
      btn('rf.net.deembed', () => { needA(); if (!state.f1 && !state.f2) throw new Error('noFix'); state.a = R.deembed(state.a, state.f1, state.f2); drawNet(); netInfo.append(note('rf.net.done.deembed')); }, { 'data-rf-act': 'deembed' }),
      btn('rf.net.renorm', () => { if (!state.a) throw new Error('noNet'); const z = nf.r.n(); need([z]); state.a = R.renormalize(state.a, z); drawNet(); netInfo.append(note('rf.net.done.renorm', { z: g4(z) })); }, { 'data-rf-act': 'renorm' }), nf.r.el]),
    note('rf.net.limits')]);
  nf.f.inp.addEventListener('change', readAt);

  // ================================================================================================ 2 lines
  const lnOut = out('line');
  const lf = { kind: field('line', 'kind', 'microstrip', { choices: ['microstrip', 'stripline', 'coax'] }), er: field('line', 'er', '4.4'), h: field('line', 'h', '1.6m', { unit: t('rf.u.m') }), z0: field('line', 'z0', '50', { unit: t('rf.u.ohm') }), w: field('line', 'w', '', { unit: t('rf.u.m') }), tand: field('line', 'tand', '0.02'), f: field('line', 'f', '1G', { unit: t('rf.u.hz') }), a: field('line', 'a', '0.455m', { unit: t('rf.u.m') }), b: field('line', 'b', '1.5m', { unit: t('rf.u.m') }), len: field('line', 'len', '10m', { unit: t('rf.u.m') }) };
  const lineCalc = () => {
    lnOut.replaceChildren(); const kind = lf.kind.v(), er = lf.er.n(), f = lf.f.n(), rows = []; need([er], [f]);
    const tand = Number.isFinite(lf.tand.n()) ? lf.tand.n() : 0;
    let z0, ee = er, alpha = 0;
    if (kind === 'microstrip') {
      const hh = lf.h.n(); need([hh]); let u; const w = lf.w.n();
      if (Number.isFinite(w)) { u = w / hh; } else { const z = lf.z0.n(); need([z]); u = R.microstripSynthesis({ z0: z, er }).wOverH; lf.w.inp.value = ''; rows.push({ cells: [t('rf.line.widthNeeded'), eng(u * hh, t('rf.u.m')) + ' (W/h ' + g4(u, 4) + ')'] }); }
      const a = R.microstripAnalysis({ wOverH: u, er, tand, f }); z0 = a.z0; ee = a.er; alpha = a.alphaD; rows.push({ cells: [t('rf.line.z0'), g4(z0, 5) + ' ' + t('rf.u.ohm')] }, { cells: [t('rf.line.eeff'), g4(ee, 5)] });
      if (u < 0.05 || u > 20) lnOut.append(note('rf.line.fitRange', null, 'rf-warn'));
    } else if (kind === 'stripline') {
      const b = lf.h.n(), w = lf.w.n(); need([b], [w]); const a = R.striplineAnalysis({ wOverB: w / b, er }); z0 = a.z0; rows.push({ cells: [t('rf.line.z0'), g4(z0, 5) + ' ' + t('rf.u.ohm')] }); alpha = ((2 * Math.PI * f * Math.sqrt(er)) / R.C0) * tand / 2;
    } else {
      const a = lf.a.n(), b = lf.b.n(); need([a], [b]); if (!(b > a)) throw new Error('coaxRadii'); const c = R.coax({ a, b, er, tand, f }); z0 = c.z0; alpha = c.alpha; rows.push({ cells: [t('rf.line.z0'), g4(z0, 5) + ' ' + t('rf.u.ohm')] }, { cells: [t('rf.line.alphaC'), dbS(c.alphaC * 8.685889638, 4) + ' ' + t('rf.u.dbm')] }, { cells: [t('rf.line.ratio'), g4(b / a, 4)] });
    }
    const l = lf.len.n(); const lam = R.wavelength(f, ee);
    rows.push({ cells: [t('rf.line.vp'), g4(R.C0 / Math.sqrt(ee) / 1e8, 4) + '×10⁸ ' + t('rf.u.ms')] }, { cells: [t('rf.line.lambda'), eng(lam, t('rf.u.m'))] });
    if (Number.isFinite(l)) rows.push({ cells: [t('rf.line.elen'), g4(R.electricalLengthDeg(l, f, ee), 5) + '°'] }, { cells: [t('rf.line.delay'), eng((l * Math.sqrt(ee)) / R.C0, t('rf.u.s'))] }, { cells: [t('rf.line.loss'), dbS(alpha * 8.685889638 * l, 4) + ' ' + t('rf.u.db') + (kind === 'microstrip' || kind === 'stripline' ? ' ' + t('rf.line.dielOnly') : '')] });
    lnOut.append(table(rows), aid());
  };
  const lineSec = fold('line', [note('rf.line.intro'), h('div', { class: 'rf-grid' }, [lf.kind.el, lf.er.el, lf.h.el, lf.w.el, lf.z0.el, lf.tand.el, lf.f.el, lf.a.el, lf.b.el, lf.len.el]), note('rf.line.help'), h('div', { class: 'rf-row' }, [btn('rf.line.calc', lineCalc, { 'data-rf-act': 'line', 'data-rf-out': 'line' })]), lnOut]);

  // ================================================================================================ 3 Smith chart and matching
  const smOut = out('smith');
  const sf = { r: field('sm', 'r', '100', { unit: t('rf.u.ohm') }), x: field('sm', 'x', '50', { unit: t('rf.u.ohm') }), z0: field('sm', 'z0', '50', { unit: t('rf.u.ohm') }), f: field('sm', 'f', '1G', { unit: t('rf.u.hz') }), l: field('sm', 'l', '0', { unit: t('rf.u.deg') }) };
  const smithCalc = () => {
    smOut.replaceChildren(); const r = sf.r.n(), x = sf.x.n(), z0 = sf.z0.n(), f = sf.f.n(), ld = sf.l.n() || 0; need([r], [x], [z0], [f]); if (!(z0 > 0)) throw new Error('z0'); if (r < 0) throw new Error('negR');
    const zl = C(r, x), fg = R.loadFigures(zl, z0), g = fg.gamma, zn = C(r / z0, x / z0);
    smOut.append(table([{ cells: [t('rf.sm.gamma'), polarS(g)] }, { cells: [t('rf.sm.vswr'), g4(fg.vswr, 4)] }, { cells: [t('rf.sm.rl'), dbS(fg.returnLossDb) + ' ' + t('rf.u.db')] }, { cells: [t('rf.sm.ml'), dbS(fg.mismatchLossDb, 3) + ' ' + t('rf.u.db')] }, { cells: [t('rf.sm.zn'), cplx(zn, 4)] }]));
    const path = R.linePath(g, (ld * Math.PI) / 180 || 0.0001, 90), markers = [{ at: [g.re, g.im], label: t('rf.sm.load') }];
    if (ld) { const ge = R.towardGenerator(g, (ld * Math.PI) / 180), ze = R.zFromGamma(ge, z0); markers.push({ at: [ge.re, ge.im], label: t('rf.sm.after'), color: '#2563eb' }); smOut.append(note('rf.sm.afterLine', { l: g4(ld), z: cplx(ze, 4) })); }
    const circ = fg.mag > 0 ? [[0, 0, fg.mag]] : [];
    smOut.append(smithChart(doc, { traces: ld ? [{ name: t('rf.sm.path'), pts: path }] : [], markers, circles: circ, label: t('rf.sm.chart') }));
    if (fg.mag < 1e-9) { smOut.append(note('rf.sm.matched')); return; }
    if (Math.abs(x) < 1e-9 * Math.max(1, r) && r !== z0) { const zt = R.quarterWave(z0, r), bw = fg.mag < 1 ? R.quarterWaveBandwidth(z0, r, 0.1) : 0; smOut.append(h('p', { class: 'rf-sub', text: t('rf.sm.qw') }), table([{ cells: [t('rf.sm.qwZ'), g4(zt, 5) + ' ' + t('rf.u.ohm')] }, { cells: [t('rf.sm.qwLen'), eng(R.C0 / (4 * f), t('rf.u.m')) + ' ' + t('rf.sm.qwFree')] }, { cells: [t('rf.sm.qwBw'), g4(bw * 100, 3) + ' %'] }]), note('rf.sm.qwHelp')); }
    const ls = R.lMatch(zl, z0, f), el = (e, unitKey) => (e.type === 'none' ? t('rf.sm.none') : e.type === 'L' ? t('rf.sm.ind') + ' ' + eng(e.value, t('rf.u.h')) : t('rf.sm.cap') + ' ' + eng(e.value, t('rf.u.f')));
    smOut.append(h('p', { class: 'rf-sub', text: t('rf.sm.lmatch') }));
    if (!ls.length) smOut.append(note('rf.sm.noL', null, 'rf-warn')); else {
      smOut.append(table(ls.map((s) => ({ attrs: { 'data-rf-l': s.layout }, cells: [t('rf.sm.layout.' + s.layout) + (s.lowpass ? ' · ' + t('rf.sm.lowpass') : ''), t('rf.sm.series') + ': ' + el(s.series), t('rf.sm.shunt') + ': ' + el(s.shunt), resid(s.check)] })), [t('rf.sm.layoutH'), t('rf.sm.seriesH'), t('rf.sm.shuntH'), t('rf.sm.resid')]));
      const first = ls[0], fr = Array.from({ length: 101 }, (_, i) => f * (0.5 + i / 100)), rls = ls.slice(0, 2).map((s, k) => ({ name: t('rf.sm.sol', { n: k + 1 }), y: R.lResponse(s, zl, z0, f, fr).map((m) => (m < 1e-6 ? 120 : -20 * Math.log10(m))) }));
      smOut.append(lineChart(doc, { x: fr.map((v) => v / 1e9), series: rls, xlabel: t('rf.net.xGhz'), ylabel: t('rf.sm.rlAxis'), ymin: 0, ymax: 40, label: t('rf.sm.resp') }), note('rf.sm.respHelp'));
    }
    const ss = R.singleStub(zl, z0); smOut.append(h('p', { class: 'rf-sub', text: t('rf.sm.stub') }));
    if (!ss.length) smOut.append(note('rf.sm.noStub', null, 'rf-warn')); else smOut.append(table(ss.map((s, k) => ({ attrs: { 'data-rf-stub': String(k) }, cells: [t('rf.sm.sol', { n: k + 1 }), g4(s.dOverLambda, 4) + ' λ', g4(s.openOverLambda, 4) + ' λ', g4(s.shortOverLambda, 4) + ' λ', resid(s.check)] })), [t('rf.sm.solH'), t('rf.sm.dist'), t('rf.sm.open'), t('rf.sm.short'), t('rf.sm.resid')]), note('rf.sm.stubHelp'));
    smOut.append(aid());
  };
  const smithSec = fold('smith', [note('rf.sm.intro'), h('div', { class: 'rf-grid' }, [sf.r.el, sf.x.el, sf.z0.el, sf.f.el, sf.l.el]), h('div', { class: 'rf-row' }, [btn('rf.sm.calc', smithCalc, { 'data-rf-act': 'smith', 'data-rf-out': 'smith' })]), smOut]);

  // ================================================================================================ 4 chain budget
  const chOut = out('chain'), chRows = h('table', { class: 'rf-table', 'data-rf-chain': '' });
  const cf = { pin: field('ch', 'pin', '-70', { unit: t('rf.u.dbm') }), bw: field('ch', 'bw', '1M', { unit: t('rf.u.hz') }), snr: field('ch', 'snr', '10', { unit: t('rf.u.db') }), temp: field('ch', 'temp', '290', { unit: t('rf.u.k') }) };
  let stages = store('ch.stages'); if (!Array.isArray(stages) || !stages.length) stages = [{ name: t('rf.ch.stage.filter'), gain: '-1.5', nf: '1.5', oip3: '', op1: '' }, { name: t('rf.ch.stage.lna'), gain: '20', nf: '1', oip3: '25', op1: '12' }, { name: t('rf.ch.stage.mixer'), gain: '-7', nf: '8', oip3: '12', op1: '2' }, { name: t('rf.ch.stage.if'), gain: '25', nf: '4', oip3: '30', op1: '18' }];
  const drawRows = () => {
    chRows.replaceChildren(h('tr', {}, ['rf.ch.name', 'rf.ch.gain', 'rf.ch.nf', 'rf.ch.oip3', 'rf.ch.op1', ''].map((k) => h('th', { text: k ? t(k) : '' }))));
    stages.forEach((s, i) => {
      const cell = (key) => { const inp = h('input', { type: 'text', value: s[key], 'data-rf-stage': i + '.' + key, 'aria-label': t('rf.ch.' + (key === 'oip3' ? 'oip3' : key === 'op1' ? 'op1' : key)) }); inp.addEventListener('change', () => { s[key] = inp.value; store('ch.stages', stages); }); return h('td', {}, [inp]); };
      const x = h('button', { type: 'button', class: 'rf-x', 'aria-label': t('rf.ch.remove'), 'data-rf-remove': String(i) }, [h('i', { class: 'bi bi-x-lg', 'aria-hidden': 'true' })]); x.addEventListener('click', () => { stages.splice(i, 1); store('ch.stages', stages); drawRows(); });
      chRows.append(h('tr', {}, [cell('name'), cell('gain'), cell('nf'), cell('oip3'), cell('op1'), h('td', {}, [x])]));
    });
  };
  const chainCalc = () => {
    chOut.replaceChildren(); const st = stages.map((s, i) => { const g = num(s.gain), nfv = num(s.nf); if (!Number.isFinite(g) || !Number.isFinite(nfv)) throw new Error('stageNumber'); const o = num(s.oip3), p = num(s.op1); return { name: s.name || String(i + 1), gainDb: g, nfDb: nfv, oip3Dbm: Number.isFinite(o) ? o : undefined, op1dbDbm: Number.isFinite(p) ? p : undefined }; });
    const pin = cf.pin.n(), bw = cf.bw.n(), snr = cf.snr.n(), tk = cf.temp.n(); need([pin], [bw], [snr], [tk]); if (!st.length) throw new Error('noStages'); if (!(bw > 0)) throw new Error('bandwidth');
    const c = R.budget.chain(st, { pinDbm: pin, bandwidthHz: bw, snrDb: snr, tempK: tk });
    for (const p of c.problems) chOut.append(h('p', { class: 'rf-err', text: t('rf.ch.nfNegative', { n: p.stage + 1 }) }));
    chOut.append(table(c.rows.map((r) => ({ cells: [r.name, dbS(r.gainDb, 1), dbS(r.cumGainDb, 1), dbS(r.cumNfDb, 2), dbS(r.levelOutDbm, 1), r.headroomDb === null ? '–' : dbS(r.headroomDb, 1)] })), [t('rf.ch.name'), t('rf.ch.gain'), t('rf.ch.cumGain'), t('rf.ch.cumNf'), t('rf.ch.level'), t('rf.ch.headroom')]));
    const tot = [[t('rf.ch.totGain'), dbS(c.gainDb) + ' ' + t('rf.u.db')], [t('rf.ch.totNf'), dbS(c.nfDb, 3) + ' ' + t('rf.u.db')], [t('rf.ch.floor'), dbS(c.noiseFloorInDbm) + ' ' + t('rf.u.dbm')], [t('rf.ch.sens'), dbS(c.sensitivityDbm) + ' ' + t('rf.u.dbm')], [t('rf.ch.pout'), dbS(c.poutDbm) + ' ' + t('rf.u.dbm')], [t('rf.ch.snrOut'), dbS(c.snrOutDb) + ' ' + t('rf.u.db')]];
    if (c.iip3Dbm !== null) tot.push([t('rf.ch.iip3'), dbS(c.iip3Dbm) + ' ' + t('rf.u.dbm')], [t('rf.ch.oip3t'), dbS(c.oip3Dbm) + ' ' + t('rf.u.dbm')], [t('rf.ch.im3'), dbS(c.im3Dbc) + ' ' + t('rf.u.dbc')], [t('rf.ch.sfdr'), dbS(c.sfdrDb) + ' ' + t('rf.u.db')]);
    if (c.ip1dbDbm !== null) tot.push([t('rf.ch.ip1'), dbS(c.ip1dbDbm) + ' ' + t('rf.u.dbm')]);
    chOut.append(table(tot.map((r) => ({ cells: r })))); if (c.compressed) chOut.append(note('rf.ch.compressed', null, 'rf-warn')); if (c.snrOutDb < snr) chOut.append(note('rf.ch.belowSens', null, 'rf-warn'));
    state.last.chain = c; chOut.append(note('rf.ch.approx'), aid());
  };
  const addStage = (s) => { stages.push(s); store('ch.stages', stages); drawRows(); };
  const chainSec = fold('chain', [note('rf.ch.intro'), chRows, h('div', { class: 'rf-row' }, [btn('rf.ch.add', () => addStage({ name: '', gain: '10', nf: '3', oip3: '', op1: '' }), { 'data-rf-act': 'addStage' }), btn('rf.ch.addPad', () => addStage({ name: t('rf.ch.pad'), gain: '-3', nf: '3', oip3: '', op1: '' }), { 'data-rf-act': 'addPad' })]), h('div', { class: 'rf-grid' }, [cf.pin.el, cf.bw.el, cf.snr.el, cf.temp.el]), note('rf.ch.help'), h('div', { class: 'rf-row' }, [btn('rf.ch.calc', chainCalc, { 'data-rf-act': 'chain', 'data-rf-out': 'chain' })]), chOut]);
  drawRows();

  // ================================================================================================ 5 link and radar
  const lkOut = out('link'), rdOut = out('radar');
  const kf = { pt: field('lk', 'pt', '30', { unit: t('rf.u.dbm') }), gt: field('lk', 'gt', '10', { unit: t('rf.u.dbi') }), gr: field('lk', 'gr', '10', { unit: t('rf.u.dbi') }), f: field('lk', 'f', '2.4G', { unit: t('rf.u.hz') }), d: field('lk', 'd', '5k', { unit: t('rf.u.m') }), loss: field('lk', 'loss', '2', { unit: t('rf.u.db') }), model: field('lk', 'model', 'free', { choices: ['free', 'tworay'] }), ht: field('lk', 'ht', '10', { unit: t('rf.u.m') }), hr: field('lk', 'hr', '2', { unit: t('rf.u.m') }), gas: field('lk', 'gas', '0', { unit: t('rf.u.dbkm') }), bw: field('lk', 'bw', '20M', { unit: t('rf.u.hz') }), nf: field('lk', 'nf', '6', { unit: t('rf.u.db') }), snr: field('lk', 'snr', '10', { unit: t('rf.u.db') }) };
  const linkCalc = () => {
    lkOut.replaceChildren(); const v = Object.fromEntries(Object.entries(kf).map(([k, x]) => [k, x.n()]));
    if (kf.model.v() === 'tworay') need([v.ht], [v.hr]); need([v.pt], [v.gt], [v.gr], [v.f], [v.d], [v.loss], [v.gas], [v.bw], [v.nf], [v.snr]); if (!(v.f > 0 && v.d > 0 && v.bw > 0)) throw new Error('positive');
    const r = R.budget.linkBudget({ ptDbm: v.pt, gtDb: v.gt, grDb: v.gr, f: v.f, d: v.d, extraLossDb: v.loss, model: kf.model.v(), ht: v.ht, hr: v.hr, gasDbPerKm: v.gas, bandwidthHz: v.bw, nfDb: v.nf, snrDb: v.snr });
    lkOut.append(table([[t('rf.lk.eirp'), dbS(r.eirpDbm) + ' ' + t('rf.u.dbm')], [t('rf.lk.pl'), dbS(r.pathLossDb) + ' ' + t('rf.u.db')], [t('rf.lk.pr'), dbS(r.prDbm) + ' ' + t('rf.u.dbm')], [t('rf.lk.floor'), dbS(r.noiseFloorDbm) + ' ' + t('rf.u.dbm')], [t('rf.lk.sens'), dbS(r.sensitivityDbm) + ' ' + t('rf.u.dbm')], [t('rf.lk.margin'), dbS(r.marginDb) + ' ' + t('rf.u.db')], [t('rf.lk.range'), eng(r.maxRangeM, t('rf.u.m'))]].map((c) => ({ cells: c }))));
    lkOut.append(note(r.marginDb >= 0 ? 'rf.lk.closes' : 'rf.lk.fails', { m: dbS(Math.abs(r.marginDb)) }, r.marginDb >= 0 ? 'rf-ok' : 'rf-warn'), note(kf.model.v() === 'tworay' ? 'rf.lk.tworayHelp' : 'rf.lk.freeHelp'), aid());
    const ds = Array.from({ length: 80 }, (_, i) => v.d * 10 ** (-1.5 + (2 * i) / 79)), pr = ds.map((d) => R.budget.linkBudget({ ptDbm: v.pt, gtDb: v.gt, grDb: v.gr, f: v.f, d, extraLossDb: v.loss, model: kf.model.v(), ht: v.ht, hr: v.hr, gasDbPerKm: v.gas, bandwidthHz: v.bw, nfDb: v.nf, snrDb: v.snr }).prDbm);
    lkOut.append(lineChart(doc, { x: ds.map((d) => Math.log10(d)), series: [{ name: t('rf.lk.pr'), y: pr }, { name: t('rf.lk.sens'), y: ds.map(() => r.sensitivityDbm), color: '#dc2626' }], xlabel: t('rf.lk.xLog'), ylabel: t('rf.u.dbm'), label: t('rf.lk.chart') }));
  };
  const rf = { pt: field('rd', 'pt', '1M', { unit: t('rf.u.w') }), g: field('rd', 'g', '35', { unit: t('rf.u.dbi') }), f: field('rd', 'f', '3G', { unit: t('rf.u.hz') }), s: field('rd', 's', '1', { unit: t('rf.u.m2') }), bw: field('rd', 'bw', '1M', { unit: t('rf.u.hz') }), nf: field('rd', 'nf', '3', { unit: t('rf.u.db') }), loss: field('rd', 'loss', '4', { unit: t('rf.u.db') }), snr: field('rd', 'snr', '13', { unit: t('rf.u.db') }), n: field('rd', 'n', '1'), prf: field('rd', 'prf', '1k', { unit: t('rf.u.hz') }), r: field('rd', 'r', '', { unit: t('rf.u.m') }) };
  const radarCalc = () => {
    rdOut.replaceChildren(); const v = Object.fromEntries(Object.entries(rf).map(([k, x]) => [k, x.n()])); need([v.pt], [v.g], [v.f], [v.s], [v.bw], [v.nf], [v.loss], [v.snr], [v.n]); if (!(v.pt > 0 && v.f > 0 && v.s > 0 && v.bw > 0)) throw new Error('positive');
    const r = R.budget.radar({ ptW: v.pt, gainDb: v.g, f: v.f, rcsM2: v.s, bandwidthHz: v.bw, nfDb: v.nf, lossDb: v.loss, snrMinDb: v.snr, pulses: v.n, prfHz: Number.isFinite(v.prf) ? v.prf : null, rangeM: Number.isFinite(v.r) ? v.r : null });
    const rows = [[t('rf.rd.rmax'), eng(r.maxRangeM, t('rf.u.m'))], [t('rf.rd.floor'), dbS(r.noiseDbm) + ' ' + t('rf.u.dbm')], [t('rf.rd.res'), eng(r.rangeResolutionM, t('rf.u.m'))], [t('rf.rd.integ'), dbS(r.integrationGainDb) + ' ' + t('rf.u.db')]];
    if (r.unambiguousM) rows.push([t('rf.rd.unamb'), eng(r.unambiguousM, t('rf.u.m'))]); if (r.prDbm !== undefined) rows.push([t('rf.rd.pr'), dbS(r.prDbm) + ' ' + t('rf.u.dbm')], [t('rf.rd.snr'), dbS(r.snrDb) + ' ' + t('rf.u.db')]);
    rdOut.append(table(rows.map((c) => ({ cells: c }))), note('rf.rd.help')); if (r.ambiguous) rdOut.append(note('rf.rd.ambiguous', null, 'rf-warn')); rdOut.append(aid());
  };
  const linkSec = fold('link', [note('rf.lk.intro'), h('p', { class: 'rf-sub', text: t('rf.lk.title') }), h('div', { class: 'rf-grid' }, Object.values(kf).map((x) => x.el)), h('div', { class: 'rf-row' }, [btn('rf.lk.calc', linkCalc, { 'data-rf-act': 'link', 'data-rf-out': 'link' })]), lkOut,
    h('p', { class: 'rf-sub', text: t('rf.rd.title') }), h('div', { class: 'rf-grid' }, Object.values(rf).map((x) => x.el)), h('div', { class: 'rf-row' }, [btn('rf.rd.calc', radarCalc, { 'data-rf-act': 'radar', 'data-rf-out': 'radar' })]), rdOut]);
  // the radar keys have no rf. prefix in the code above on purpose-free: map them
  // (t('rf.rd.…') is looked up as rf.rd.… below)

  // ================================================================================================ 6 phased array
  const arOut = out('array');
  const af = { n: field('ar', 'n', '16'), d: field('ar', 'd', '0.5', { unit: t('rf.u.lambda') }), steer: field('ar', 'steer', '0', { unit: t('rf.u.deg') }), taper: field('ar', 'taper', 'uniform', { choices: R.array.TAPERS }), sll: field('ar', 'sll', '30', { unit: t('rf.u.db') }), bits: field('ar', 'bits', '0'), q: field('ar', 'q', '0') };
  const arrayCalc = () => {
    arOut.replaceChildren(); const n = af.n.n(), d = af.d.n(), st = af.steer.n(), sll = af.sll.n(), bits = af.bits.n(), q = af.q.n(); need([n], [d], [st], [sll], [bits], [q]); if (!(n >= 1 && n <= 512) || !(d > 0 && d <= 4) || Math.abs(st) > 89) throw new Error('arrayRange');
    const a = R.array.design({ n: Math.round(n), spacing: d, steerDeg: st, taper: af.taper.v(), sll, bits: Math.round(bits), elementExp: q, points: 1441 });
    arOut.append(table([[t('rf.ar.peak'), g4(a.peakDeg, 4) + '°'], [t('rf.ar.hpbw'), a.hpbwDeg === null ? '–' : g4(a.hpbwDeg, 4) + '°'], [t('rf.ar.sll'), a.sllDb === Infinity ? '–' : dbS(a.sllDb) + ' ' + t('rf.u.db')], [t('rf.ar.dir'), dbS(a.directivityDb) + ' ' + t('rf.u.dbi')], [t('rf.ar.dmax'), g4(a.dMaxForNoGrating, 4) + ' λ'], [t('rf.ar.grating'), a.gratingDeg.length ? a.gratingDeg.map((x) => g4(x, 4) + '°').join(', ') : t('rf.ar.none')]].map((c) => ({ cells: c }))));
    if (a.warnings.includes('grating')) arOut.append(note('rf.ar.gratingWarn', null, 'rf-warn')); if (a.warnings.includes('quantised')) arOut.append(note('rf.ar.quantWarn', null, 'rf-warn'));
    arOut.append(lineChart(doc, { x: a.theta, series: [{ name: t('rf.ar.pattern'), y: a.db }], xlabel: t('rf.ar.xTheta'), ylabel: t('rf.u.db'), ymin: -60, ymax: 3, label: t('rf.ar.chart') }));
    arOut.append(lineChart(doc, { x: a.weights.map((_, i) => i + 1), series: [{ name: t('rf.ar.weights'), y: a.weights }], xlabel: t('rf.ar.xElem'), ylabel: t('rf.ar.yAmp'), ymin: 0, ymax: 1.05, label: t('rf.ar.wchart'), height: 150 }), note('rf.ar.help'), aid());
    state.last.array = a;
  };
  const arraySec = fold('array', [note('rf.ar.intro'), h('div', { class: 'rf-grid' }, Object.values(af).map((x) => x.el)), h('div', { class: 'rf-row' }, [btn('rf.ar.calc', arrayCalc, { 'data-rf-act': 'array', 'data-rf-out': 'array' })]), arOut]);

  // ================================================================================================ 7 eye
  const eyOut = out('eye');
  const ef = { src: field('ey', 'src', 'line', { choices: ['line', 'net'] }), br: field('ey', 'br', '10G', { unit: t('rf.u.bps') }), tr: field('ey', 'tr', '20p', { unit: t('rf.u.s') }), sw: field('ey', 'sw', '1', { unit: t('rf.u.v') }), a: field('ey', 'a', '0.1'), b: field('ey', 'b', '0.1'), len: field('ey', 'len', '10', { unit: t('rf.u.in') }), dly: field('ey', 'dly', '1.4n', { unit: t('rf.u.s') }), pi: field('ey', 'pi', '1'), pj: field('ey', 'pj', '0') };
  const eyeCalc = () => {
    eyOut.replaceChildren(); const br = ef.br.n(), tr = ef.tr.n(), sw = ef.sw.n(); need([br], [tr], [sw]); if (!(br > 0 && br <= 100e9)) throw new Error('bitRate');
    let ch;
    if (ef.src.v() === 'net') { if (!state.a) throw new Error('noNet'); if (state.a.nports < 2) throw new Error('twoPortOnly'); const i = Math.round(ef.pi.n()) - 1, j = Math.round(ef.pj.n()); ch = R.eye.channelFromNetwork(state.a, Math.max(1, i), Math.max(0, j)); }
    else { const a = ef.a.n(), b = ef.b.n(), len = ef.len.n(), dly = ef.dly.n(); need([a], [b], [len], [dly]); ch = R.eye.lossyLineChannel({ aSkin: a, bDiel: b, lengthIn: len, delay: dly, fmax: 8 * br, points: 400 }); }
    const e = R.eye.eye(ch, { bitRate: br, riseTime: tr, swing: sw, samplesPerUi: 32 });
    for (const w of e.warnings) eyOut.append(note('rf.ey.warn.' + w, null, 'rf-warn'));
    eyOut.append(table([[t('rf.ey.height'), g4(e.heightFrac * sw * 1000, 4) + ' ' + t('rf.u.mv') + ' (' + g4(e.heightFrac * 100, 3) + ' %)'], [t('rf.ey.width'), g4(e.widthFrac * 100, 3) + ' % ' + t('rf.ey.ui') + ' (' + eng(e.widthFrac * e.ui, t('rf.u.s')) + ')'], [t('rf.ey.pd'), g4(e.peakDistortionHeight * sw * 1000, 4) + ' ' + t('rf.u.mv')], [t('rf.ey.main'), g4(e.cursors.main, 4)], [t('rf.ey.isi'), g4(e.isi, 4)], [t('rf.ey.delay'), eng(e.delay, t('rf.u.s'))]].map((c) => ({ cells: c }))));
    eyOut.append(eyeChart(doc, { traces: e.traces, label: t('rf.ey.chart'), xlabel: t('rf.ey.x2ui') }));
    const p = e.pulse, i0 = p.shift - 2 * p.spu, i1 = p.shift + 12 * p.spu; eyOut.append(lineChart(doc, { x: p.t.slice(i0, i1).map((v) => v * 1e9), series: [{ name: t('rf.ey.pulse'), y: p.p.slice(i0, i1) }], xlabel: t('rf.ey.xNs'), ylabel: t('rf.ey.yPulse'), label: t('rf.ey.pchart'), height: 170 }), note('rf.ey.help'), aid());
    state.last.eye = e;
  };
  const eyeSec = fold('eye', [note('rf.ey.intro'), h('div', { class: 'rf-grid' }, Object.values(ef).map((x) => x.el)), h('div', { class: 'rf-row' }, [btn('rf.ey.calc', eyeCalc, { 'data-rf-act': 'eye', 'data-rf-out': 'eye' })]), eyOut]);

  // ================================================================================================ 8 indoor coverage
  const inOut = out('indoor'), inMap = h('div', { class: 'rf-out', 'data-rf-map': '' }), inRays = h('div', { class: 'rf-out', 'data-rf-rays': '' });
  const wf = { f: field('in', 'f', '2.4G', { unit: t('rf.u.hz') }), pt: field('in', 'pt', '20', { unit: t('rf.u.dbm') }), n: field('in', 'n', '2'), order: field('in', 'order', '1', { choices: ['0', '1', '2'] }), mode: field('in', 'mode', 'power', { choices: ['power', 'coherent'] }), thr: field('in', 'thr', '-70', { unit: t('rf.u.dbm') }), step: field('in', 'step', '0.5', { unit: t('rf.u.m') }), defLoss: field('in', 'defloss', '8', { unit: t('rf.u.db') }), filter: field('in', 'filter', 'WALL'), angle: field('in', 'angle', 'off', { choices: ['off', 'on'] }),
    walls: field('in', 'walls', R.indoor.EXAMPLE_PLAN.walls.map((w) => [...w.a, ...w.b, w.lossDb, w.name].join(' ')).join('\n'), { area: true }), txs: field('in', 'txs', '2 4 20', { area: true }) };
  const parseWalls = () => {
    const walls = [], lines = wf.walls.v().split('\n'); if (lines.length > LIMITS.wallLines * 4) throw new Error('tooManyWalls');
    lines.forEach((ln, i) => { const s = ln.trim(); if (!s || s[0] === '#') return; const p = s.split(/\s+/), v = p.slice(0, 5).map(num); if (p.length < 4 || v.slice(0, 4).some((x) => !Number.isFinite(x))) throw new Error(t('rf.in.badWall', { n: i + 1 })); walls.push({ a: [v[0], v[1]], b: [v[2], v[3]], lossDb: Number.isFinite(v[4]) ? v[4] : num(wf.defLoss.v()) || 0, name: p[5] || '' }); });
    if (walls.length > LIMITS.wallLines) throw new Error('tooManyWalls'); return walls;
  };
  const parseTx = () => { const txs = []; wf.txs.v().split('\n').forEach((ln, i) => { const s = ln.trim(); if (!s || s[0] === '#') return; const v = s.split(/\s+/).map(num); if (v.length < 2 || v.slice(0, 2).some((x) => !Number.isFinite(x))) throw new Error(t('rf.in.badTx', { n: i + 1 })); txs.push({ x: v[0], y: v[1], ptDbm: Number.isFinite(v[2]) ? v[2] : num(wf.pt.v()) }); }); if (!txs.length) throw new Error('noTx'); return txs; };
  const boundsOf = (walls, txs) => { const xs = [...walls.flatMap((w) => [w.a[0], w.b[0]]), ...txs.map((t0) => t0.x)], ys = [...walls.flatMap((w) => [w.a[1], w.b[1]]), ...txs.map((t0) => t0.y)]; return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  let lastCov = null;
  const indoorCalc = () => {
    inOut.replaceChildren(); inMap.replaceChildren(); inRays.replaceChildren(); const walls = parseWalls(), txs = parseTx(), f = wf.f.n(), thr = wf.thr.n(); let step = wf.step.n(); const n = wf.n.n(); need([f], [thr], [step], [n]); if (!(f > 0 && step > 0 && n > 0)) throw new Error('positive');
    const b = boundsOf(walls, txs); if (!(b[2] > b[0] && b[3] > b[1])) throw new Error('flatPlan');
    const cells = ((b[2] - b[0]) / step) * ((b[3] - b[1]) / step); if (cells > 20000) { step = Math.sqrt(((b[2] - b[0]) * (b[3] - b[1])) / 20000); inOut.append(note('rf.in.coarser', { s: g4(step) }, 'rf-warn')); }
    const opts = { f, ptDbm: num(wf.pt.v()), n, maxOrder: Number(wf.order.v()), coherent: wf.mode.v() === 'coherent', angle: wf.angle.v() === 'on', thresholdDbm: thr };
    const t0 = Date.now(), cov = R.indoor.coverage(txs, walls, { ...opts, x0: b[0], y0: b[1], x1: b[2], y1: b[3], step }); lastCov = { cov, walls, txs, bounds: b, opts };
    const lo = Math.floor(Math.min(cov.minDbm, thr - 10) / 10) * 10, hi = Math.ceil(Math.max(cov.maxDbm, thr + 10) / 10) * 10;
    inOut.append(table([[t('rf.in.cells'), cov.nx + ' × ' + cov.ny], [t('rf.in.frac'), g4(cov.fractionAbove * 100, 3) + ' %'], [t('rf.in.min'), dbS(cov.minDbm, 1) + ' ' + t('rf.u.dbm')], [t('rf.in.max'), dbS(cov.maxDbm, 1) + ' ' + t('rf.u.dbm')], [t('rf.in.time'), String(Date.now() - t0) + ' ' + t('rf.u.msec')]].map((c) => ({ cells: c }))));
    const draw = (probe, rays) => { inMap.replaceChildren(); const svg = coverageMap(doc, { ...cov, walls, txs, bounds: b, lo, hi, thresholdDbm: thr, rays, probe, label: t('rf.in.chart') }); svg.addEventListener('click', (ev) => { const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, px = ((ev.clientX - r.left) / r.width) * vb.width, py = ((ev.clientY - r.top) / r.height) * vb.height, m = svg.__map, x = b[0] + (px - 10) / m.k, y = b[3] - (py - 10) / m.k; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) probeAt([x, y]); }); inMap.append(svg, colourBar(doc, lo, hi), note('rf.in.mapHelp')); };
    const probeAt = (pt) => {
      let best = null; for (const tx of txs) { const r = R.indoor.received([tx.x, tx.y], pt, walls, { ...opts, ptDbm: tx.ptDbm }); if (!best || r.prDbm > best.r.prDbm) best = { tx, r }; }
      draw(pt, best.r.rays.slice(0, 12)); inRays.replaceChildren(h('p', { class: 'rf-sub', text: t('rf.in.at', { x: g4(pt[0], 3), y: g4(pt[1], 3), p: dbS(best.r.prDbm, 1) }) }), table(best.r.rays.slice(0, 8).map((q) => ({ cells: [t('rf.in.order', { n: q.order }), eng(q.length, t('rf.u.m')), String(q.crossings), dbS(q.lossDb, 1), dbS(q.powerDbm, 1)] })), [t('rf.in.ray'), t('rf.in.len'), t('rf.in.walls'), t('rf.in.loss'), t('rf.in.pw')]), note('rf.in.spread', { s: g4(best.r.rmsDelaySpread * 1e9, 3) }));
    };
    state.last.indoor = { cov, probeAt }; draw(null, null); inOut.append(note('rf.in.help'), aid());
  };
  const readWalls = async () => { if (!host.readWalls) throw new Error('noDrawing'); const w = await host.readWalls({ filter: wf.filter.v() }); if (!w || !w.length) { inOut.prepend(note('rf.in.noneRead', null, 'rf-warn')); return; } const dl = num(wf.defLoss.v()) || 0; wf.walls.set(w.map((q) => [q.a[0].toFixed(3), q.a[1].toFixed(3), q.b[0].toFixed(3), q.b[1].toFixed(3), dl, (q.layer || '').replace(/\s+/g, '_')].join(' ')).join('\n')); inOut.prepend(note('rf.in.read', { n: w.length })); };
  const extra = (host.actions || []).filter((a) => a.id !== 'readWalls').map((a) => btn('rf.in.act.' + a.id, async () => { if (!lastCov) indoorCalc(); const msg = await a.run({ ...lastCov, rays: null }); inOut.prepend(h('p', { class: 'rf-note', text: msg || '' })); }, { 'data-rf-act': a.id }));
  const indoorSec = fold('indoor', [note('rf.in.intro'), h('div', { class: 'rf-grid' }, [wf.f.el, wf.pt.el, wf.n.el, wf.order.el, wf.mode.el, wf.angle.el, wf.thr.el, wf.step.el, wf.defLoss.el, wf.filter.el]), wf.walls.el, note('rf.in.wallsHelp'), wf.txs.el,
    h('div', { class: 'rf-row' }, [btn('rf.in.calc', indoorCalc, { 'data-rf-act': 'indoor', 'data-rf-out': 'indoor' }), host.readWalls ? btn('rf.in.readDrawing', readWalls, { 'data-rf-act': 'readWalls', 'data-rf-out': 'indoor' }) : null, ...extra]), inOut, inMap, inRays]);

  // round 2 (EC.8.2): harmonic balance, pre-distortion, campus coverage, vias and connectors, bus masks (panel2.js)
  const depth = mountDepth({ h, t, doc, fold, note, out, table, field, btn, need, aid, openText, host, state, num });
  for (const n of host.notes || []) panel.append(h('p', { class: 'rf-note', text: n }));
  panel.append(aid(), netSec, lineSec, smithSec, chainSec, linkSec, arraySec, eyeSec, indoorSec, ...depth.sections);
  for (const d of panel.querySelectorAll('details.rf-fold')) d.addEventListener('toggle', () => store('open.' + d.getAttribute('data-rf-sec'), d.open ? 1 : 0));
  return { state, unmount() { panel.remove(); style.remove(); }, num, runs: { lineCalc, smithCalc, chainCalc, linkCalc, radarCalc, arrayCalc, eyeCalc, indoorCalc, drawNet, ...depth.runs } };
}
