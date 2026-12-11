/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Lightning, earthing and busbars panel (0.12 EC.13), the same in every host. The only file of lib/substation that touches a
 * page, and only inside mountPanel(). Text is set as text, never as HTML. Bootstrap 5.3 classes and tooltips; icons are Bootstrap Icons.
 *
 * mountPanel(root, host) → { state(), setState(s), run(what), results, unmount() }
 * host = { t(key, vars), storage: { get, set }, download(name, text, type), problems?, actions: [{ id, label, icon, where?, run(ctx) → text | Promise }],
 *          notes?: [text], structure?: () → Promise<{ positions, indices, name? } | null>, lps? (drawing on the roof, see lps-ui.js) }       ctx = { state, results, t }
 */
import * as M from './model.js';
import { CLASSES, CLASS_SOURCE, SOURCES, UNREAD } from './standards.js';
import { reportMd, reportCsv, exportState, importState, offerBinderPage } from './report.js';
import { TOOLS as DEPTH_TOOLS, ORDER as DEPTH_ORDER } from './depth.js';
import { buildTool } from './depth-ui.js';
import { makeLps } from './lps-ui.js';

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
// i18n-ignore: a CSS class prefix and a tooltip option name
const icon = (name) => el('i', { className: 'bi bi-' + name, 'aria-hidden': 'true' });
const CSS = `
.ss-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.5rem;font-size:.875rem;min-width:0;max-width:100%;overflow-wrap:anywhere}
.ss-panel p{white-space:normal;margin:.2rem 0}
.ss-fold{min-width:0;max-width:100%}
.ss-fold>.ss-body>*{min-width:0;max-width:100%}
.ss-fold>.ss-head{display:flex;justify-content:space-between;align-items:center;width:100%;background:none;border:0;color:inherit;font-weight:600;padding:.35rem .55rem;text-align:left}
.ss-fold>.ss-body{padding:.2rem .55rem .55rem;display:grid;gap:.4rem;min-width:0}
.ss-fold>.ss-body[hidden]{display:none}
.ss-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem}
.ss-field{display:grid;gap:.1rem;min-width:0;align-content:start;margin:0}
.ss-field>span{font-size:.8em;opacity:.85;overflow-wrap:anywhere;white-space:normal}
.ss-check{display:flex;gap:.4rem;align-items:center;margin:0}
.ss-scroll{overflow:auto;max-height:16rem;max-width:100%}
.ss-table{width:100%;border-collapse:collapse;font-size:.8125rem}
.ss-table th,.ss-table td{text-align:left;padding:.12rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:middle;white-space:nowrap}
.ss-table th{font-weight:600;position:sticky;top:0;background:var(--panel,var(--bs-body-bg,#fff));z-index:1}
.ss-table td.num,.ss-table th.num{text-align:right;font-variant-numeric:tabular-nums}
.ss-edit td{padding:.08rem .12rem}
.ss-edit input.form-control{min-width:3.4rem;width:100%}
.ss-x{border:0;background:none;color:inherit;padding:0 .2rem;line-height:1;opacity:.7;font-size:.8rem}
.ss-x:hover{opacity:1;color:#b91c1c}
.ss-note{font-size:.8125rem;opacity:.9}
.ss-warn{color:#b45309}.ss-err{color:#b91c1c}.ss-ok{color:#15803d}
.ss-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.ss-pic{width:100%;height:auto;max-height:22rem;background:rgba(128,128,128,.08);border-radius:.25rem}
.ss-panel h4{font-size:.875rem;font-weight:600;margin:.4rem 0 .1rem}
`;
const fx = (v, dp = 2) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: dp, minimumFractionDigits: dp }) : '–');

// field specs: [key, kind ('num' | [options] | 'check')]
const F_EARTH = [['rho', 'num'], ['rhoS', 'num'], ['hS', 'num'], ['ts', 'num'], ['weight', ['50', '70']], ['Lx', 'num'], ['Ly', 'num'], ['D', 'num'], ['h', 'num'], ['d', 'num'], ['I0x3', 'num'], ['Sf', 'num'], ['Df', 'num'], ['IG', 'num'], ['nRods', 'num'], ['rodLength', 'num']];
const F_RIGID = [['phases', ['3', '2']], ['ip', 'num'], ['l', 'num'], ['a', 'num'], ['am', 'num'], ['n', 'num'], ['as', 'num'], ['ls', 'num'], ['Z', 'num'], ['Zs', 'num'], ['support', ['supported', 'fixed-supported', 'fixed', 'continuous2', 'continuous3']], ['Rp02', 'num'], ['RpPrime02', 'num'], ['q', 'num'], ['autoReclose', 'check'], ['E', 'num'], ['J', 'num'], ['mPrime', 'num']];
const F_FLEX = [['Ik3', 'num'], ['Tk1', 'num'], ['a', 'num'], ['l', 'num'], ['lc', 'num'], ['mPrime', 'num'], ['Fst', 'num'], ['S', 'num'], ['N', 'num'], ['E', 'num'], ['A', 'num'], ['cth', 'num'], ['bundle', 'check'], ['psi', 'num'], ['deltaM', 'num']];

export const FIELD_SPECS = { earthing: F_EARTH, rigid: F_RIGID, flexible: F_FLEX };
export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('ss-panel-css')) document.head.append(el('style', { id: 'ss-panel-css' }, CSS));
  const get = (k, d) => { try { const v = host.storage.get(k); return v === undefined || v === null ? d : v; } catch { return d; } };
  const put = (k, v) => { try { host.storage.set(k, v); } catch { /* storage is a convenience */ } };
  let st = M.clean(get('state', null));
  let hostModel = null, modelName = '';
  const results = { lightning: null, earthing: null, rigid: null, flexible: null };
  const open = new Set(get('open', ['lightning']));
  const status = el('p', { className: 'ss-note', role: 'status', 'aria-live': 'polite' });
  const say = (text, cls = '') => { status.textContent = text || ''; status.className = 'ss-note ' + cls; };
  const save = () => put('state', st);
  const tips = [];
  // i18n-ignore: a CSS class prefix and a tooltip option name
  const tip = (node, text) => { node.setAttribute('data-bs-toggle', 'tooltip'); node.setAttribute('data-bs-title', text); node.setAttribute('aria-label', text); try { if (window.bootstrap && window.bootstrap.Tooltip) tips.push(new window.bootstrap.Tooltip(node, { trigger: 'hover focus', container: 'body' })); } catch { /* no tooltips */ } return node; };
  const button = (id, label, ic, fn, cls = 'btn-line') => el('button', { type: 'button', className: 'btn-xs-cc ' + cls, 'data-ss-act': id, onclick: fn }, ic ? icon(ic) : null, ic ? ' ' : null, label);
  const aid = () => el('p', { className: 'ss-note ss-warn' }, t('substation.aid'));
  const mark = (key) => el('p', { className: 'ss-note ss-warn', 'data-ss-mark': key }, icon('exclamation-triangle'), ' ', t('substation.mark.' + key));

  /** Bind a form control to state[section][key]. */
  function control(section, key, kind, obj, afterChange) {
    const path = section + '.' + key;
    const label = t('substation.f.' + path), hint = t('substation.tip.' + path);
    let ctl;
    if (kind === 'check') {
      ctl = el('input', { type: 'checkbox', className: 'form-check-input', 'data-ss': path, checked: !!obj[key], onchange: (e) => { obj[key] = e.target.checked; save(); afterChange && afterChange(); } });
      return tip(el('label', { className: 'ss-check' }, ctl, el('span', {}, label)), hint);
    }
    if (Array.isArray(kind)) {
      ctl = el('select', { className: 'form-select form-select-sm', 'data-ss': path, onchange: (e) => { obj[key] = e.target.value; save(); afterChange && afterChange(); } }, kind.map((o) => el('option', { value: o }, t('substation.opt.' + key + '.' + o))));
      ctl.value = String(obj[key] ?? kind[0]);
    } else {
      ctl = el('input', { type: 'number', step: 'any', className: 'form-control form-control-sm', 'data-ss': path, value: obj[key] ?? '', onchange: (e) => { const v = e.target.value.trim(); obj[key] = v === '' ? '' : Number(v); save(); afterChange && afterChange(); } });
    }
    return tip(el('label', { className: 'ss-field' }, el('span', {}, label), ctl), hint);
  }
  const grid = (section, specs, obj, after) => el('div', { className: 'ss-grid' }, specs.map(([k, kind]) => control(section, k, kind, obj, after)));
  const table = (head, rows, numFrom = 1) => el('div', { className: 'ss-scroll' }, el('table', { className: 'ss-table' }, el('thead', {}, el('tr', {}, head.map((h, i) => el('th', { className: i >= numFrom ? 'num' : '' }, h)))), el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c, i) => el('td', { className: i >= numFrom ? 'num' : '' }, c)))))));
  const verdict = (pass) => el('span', { className: pass ? 'ss-ok' : 'ss-err' }, icon(pass ? 'check-circle' : 'x-circle'), ' ', t(pass ? 'substation.pass' : 'substation.fail'));
  const marks = (list) => (list || []).filter((k) => M.MARK_KEYS[k]).map(mark);

  /** An editable list. cols = [keys] */
  function editor(name, cols, rows, make, changed) {
    const body = el('tbody');
    const draw = () => fill(body, ...rows.map((r, i) => el('tr', {}, cols.map((k) => el('td', {}, el('input', { type: 'number', step: 'any', className: 'form-control form-control-sm', 'data-ss': name + '.' + i + '.' + k, value: r[k] ?? '', onchange: (e) => { const v = e.target.value.trim(); r[k] = v === '' ? '' : Number(v); changed(); } }))),
      el('td', {}, tip(el('button', { type: 'button', className: 'ss-x', 'data-ss-remove': name + '.' + i, onclick: () => { rows.splice(i, 1); changed(); draw(); } }, icon('x-lg')), t('substation.row.remove'))))));
    draw();
    return el('div', {}, el('div', { className: 'ss-scroll' }, el('table', { className: 'ss-table ss-edit', 'data-ss-table': name }, el('thead', {}, el('tr', {}, cols.map((k) => el('th', {}, t('substation.col.' + k))), el('th', {}))), body)),
      el('div', { className: 'ss-row' }, button('add-' + name, t('substation.row.add'), 'plus-lg', () => { rows.push(make()); changed(); draw(); })));
  }

  // ------------------------------------------------------------------ plan picture
  function plan(res) {
    const [x0, y0, x1, y1] = res.bounds, w = x1 - x0, h = y1 - y0, pad = Math.max(w, h) * 0.12 + 2, lw = Math.max(w, h) / 300;
    const svg = sv('svg', { viewBox: `${x0 - pad} ${-(y1 + pad)} ${w + 2 * pad} ${h + 2 * pad}`, class: 'ss-pic', role: 'img', 'aria-label': t('substation.l.plan') });
    svg.append(sv('rect', { x: x0, y: -y1, width: w, height: h, fill: 'none', stroke: 'currentColor', 'stroke-width': lw * 1.5 }));
    for (const s of res.termList || M.terminationsOf(st.lightning)) {
      if (s.x0 === s.x1 && s.y0 === s.y1) svg.append(sv('circle', { cx: s.x0, cy: -s.y0, r: lw * 3, fill: '#2f6fd8' }));
      else svg.append(sv('line', { x1: s.x0, y1: -s.y0, x2: s.x1, y2: -s.y1, stroke: '#2f6fd8', 'stroke-width': lw }));
    }
    const step = Math.max(1, Math.floor(res.contacts.length / 1500));
    res.contacts.forEach((p, i) => { if (i % step === 0) svg.append(sv('circle', { cx: p[0], cy: -p[1], r: lw * 1.3, fill: '#b91c1c', 'fill-opacity': 0.55 })); });
    return svg;
  }

  // ------------------------------------------------------------------ sections
  const bodies = {}, outs = {};
  const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  const out = (id) => (outs[id] ||= el('div', { 'data-ss-out': id }));
  const lg = () => st.lightning;

  function buildLightning(body) {
    const l = lg();
    const hint = el('p', { className: 'ss-note' }, t('substation.l.lede'));
    const cls = tip(el('label', { className: 'ss-field' }, el('span', {}, t('substation.f.lightning.cls')), (() => { const s = el('select', { className: 'form-select form-select-sm', 'data-ss': 'lightning.cls', onchange: (e) => { l.cls = e.target.value; save(); classLine(); drawing && drawing.refresh(); } }, Object.keys(CLASSES).map((c) => el('option', { value: c }, t('substation.class.' + c)))); s.value = l.cls; return s; })()), t('substation.tip.lightning.cls'));
    const line = el('p', { className: 'ss-note', 'data-ss-classline': '' });
    const classLine = () => { const c = CLASSES[l.cls]; line.textContent = t('substation.l.classline', { r: c.r, mesh: c.mesh, down: c.down, i: c.imin }); };
    classLine();
    const srcSel = host.structure ? tip(el('label', { className: 'ss-field' }, el('span', {}, t('substation.f.lightning.source')), (() => { const s = el('select', { className: 'form-select form-select-sm', 'data-ss': 'lightning.source', onchange: (e) => { l.source = e.target.value; save(); buildLightning(body); } }, ['box', 'model'].map((o) => el('option', { value: o }, t('substation.opt.source.' + o)))); s.value = l.source; return s; })()), t('substation.tip.lightning.source')) : null;
    const boxFields = el('div', { className: 'ss-grid' }, ['w', 'l', 'h'].map((k) => control('lightning.box', k, 'num', l.box)));
    const readBtn = host.structure && l.source === 'model' ? el('div', { className: 'ss-row' }, button('read-model', t('substation.l.readmodel'), 'box-arrow-in-down', async () => { try { const m = await host.structure(); if (!m || !m.indices || !m.indices.length) { say(t('substation.l.nomodel'), 'ss-warn'); return; } hostModel = m; modelName = m.name || ''; say(t('substation.l.modelread', { n: m.indices.length / 3 })); modelLine.textContent = t('substation.l.modelline', { n: m.indices.length / 3, name: modelName }); } catch (e) { say(String(e && e.message || e), 'ss-err'); } }), el('span', { className: 'ss-note', 'data-ss-modelline': '' })) : null;
    const modelLine = readBtn ? readBtn.querySelector('[data-ss-modelline]') : { textContent: '' };
    if (readBtn && hostModel) modelLine.textContent = t('substation.l.modelline', { n: hostModel.indices.length / 3, name: modelName });
    const changed = () => save();
    const rodLen = el('input', { type: 'number', step: 'any', className: 'form-control form-control-sm', 'data-ss': 'lightning.rodLen', value: get('rodLen', 3), onchange: (e) => put('rodLen', Number(e.target.value)) });
    const helpers = l.source === 'box' ? el('div', { className: 'ss-row' },
      tip(el('label', { className: 'ss-field' }, el('span', {}, t('substation.f.lightning.rodLen')), rodLen), t('substation.tip.lightning.rodLen')),
      button('corner-rods', t('substation.l.cornerrods'), 'plus-lg', () => { l.rods = M.cornerRods(l.box, Number(rodLen.value) || 3); save(); buildLightning(body); }),
      button('roof-mesh', t('substation.l.roofmesh'), 'grid-3x3', () => { l.conductors = M.roofMesh(l.box, l.cls); save(); buildLightning(body); }),
      button('clear-terms', t('substation.l.clearterms'), 'eraser', () => { l.rods = []; l.conductors = []; save(); buildLightning(body); }, 'btn-line btn-danger')) : null;
    const step = control('lightning', 'step', 'num', l);
    const sepBox = el('div', { className: 'ss-grid' }, [control('lightning.sep', 'n', 'num', l.sep, () => sepOut()), control('lightning.sep', 'material', ['air', 'solid'], l.sep, () => sepOut()), control('lightning.sep', 'l', 'num', l.sep, () => sepOut())]);
    const sepRes = el('p', { className: 'ss-note', 'data-ss-sep': '' });
    const sepOut = () => { const s = M.runSeparation(lg()); sepRes.textContent = s.ok ? t('substation.l.sep', { s: fx(s.s, 3), ki: s.ki, kc: fx(s.kc, 2), km: s.km }) : t('substation.l.sep.bad'); };
    sepOut();
    fill(body, hint, el('div', { className: 'ss-grid' }, cls, srcSel), line, boxFields, readBtn,
      el('h4', {}, t('substation.l.rods')), editor('rods', ['x', 'y', 'z', 'len'], l.rods, () => ({ x: 0, y: 0, z: l.box.h || 0, len: 3 }), changed),
      el('h4', {}, t('substation.l.conductors')), editor('conductors', ['x0', 'y0', 'z0', 'x1', 'y1', 'z1'], l.conductors, () => ({ x0: 0, y0: 0, z0: l.box.h || 0, x1: 1, y1: 0, z1: l.box.h || 0 }), changed),
      helpers, el('div', { className: 'ss-grid' }, step), el('div', { className: 'ss-row' }, button('run-lightning', t('substation.l.run'), 'lightning-charge', () => run('lightning'), 'btn-plot')),
      out('lightning'), el('h4', {}, t('substation.l.sepTitle')), sepBox, sepRes);
    drawLightning();
  }
  function drawLightning() {
    const o = out('lightning'), r = results.lightning;
    if (!r) { o.replaceChildren(); return; }
    if (!r.ok) { o.replaceChildren(el('p', { className: 'ss-note ss-err' }, t('substation.bad.' + (r.bad && r.bad[0] || 'input')))); return; }
    const kids = [el('p', { className: 'ss-note ' + (r.protectedSphere ? 'ss-ok' : 'ss-warn'), 'data-ss-summary': 'lightning' }, icon(r.protectedSphere ? 'check-circle' : 'exclamation-triangle'), ' ',
      t(r.protectedSphere ? 'substation.l.safe' : 'substation.l.exposed', { n: r.regions.length, pct: fx(r.fraction * 100, 1), z: fx(r.zMaxExposed, 1), r: fx(r.radius, 0), cls: r.cls })),
      el('p', { className: 'ss-note' }, t('substation.l.accuracy', { h: fx(r.h, 2) })), drawing ? el('p', { className: 'ss-note', 'data-ss-terms': r.drawn ? 'drawn' : 'typed' }, t(r.drawn ? 'substation.lps.usedDrawn' : 'substation.lps.usedTyped', { n: r.terms })) : null, plan(r)];
    if (r.regions.length) kids.push(el('h4', {}, t('substation.l.regions')), table([t('substation.col.x'), t('substation.col.y'), t('substation.col.z'), t('substation.col.points')], r.regions.slice(0, 20).map((g) => [fx(g.at[0], 1), fx(g.at[1], 1), fx(g.at[2], 1), String(g.n)])));
    if (r.rodAngles.length) kids.push(el('h4', {}, t('substation.l.angles')), table([t('substation.col.rod'), t('substation.col.height'), t('substation.col.angle')], r.rodAngles.slice(0, 20).map((a, i) => [String(i + 1), fx(a.h, 1), a.a.angle === null ? t('substation.l.noangle') : fx(a.a.angle, 0) + (a.a.interpolated ? ' ' + t('substation.l.interp') : '')])), mark('angleBetween'));
    kids.push(el('p', { className: 'ss-note', 'data-ss-mesh': '' }, t('substation.l.meshline', { a: r.mesh.alongWidth, b: r.mesh.alongLength, m: r.mesh.mesh, down: r.down, per: fx(r.perimeter, 0), dist: r.class.down })), mark('downMin'), mark('rodRadius'), aid());
    fill(o, ...kids);
  }

  function buildEarthing(body) {
    const e = st.earthing;
    fill(body, el('p', { className: 'ss-note' }, t('substation.e.lede')),
      el('div', { className: 'ss-row' }, button('ex-b1', t('substation.e.exB1'), 'journal-text', () => { st.earthing = M.EXAMPLES.earthingB1(); save(); buildEarthing(body); run('earthing'); }), button('ex-2', t('substation.e.ex2'), 'journal-text', () => { st.earthing = M.EXAMPLES.earthingBaleva(); save(); buildEarthing(body); run('earthing'); })),
      grid('earthing', F_EARTH, e), el('div', { className: 'ss-row' }, button('run-earthing', t('substation.e.run'), 'calculator', () => run('earthing'), 'btn-plot')), out('earthing'));
    drawEarthing();
  }
  function drawEarthing() {
    const o = out('earthing'), r = results.earthing;
    if (!r) { o.replaceChildren(); return; }
    if (!r.ok) { o.replaceChildren(el('p', { className: 'ss-note ss-err' }, t('substation.bad.earthing', { fields: (r.bad || []).join(', ') }))); return; }
    const c = r.checks;
    const kids = [el('p', { className: 'ss-note ' + (r.passes ? 'ss-ok' : 'ss-err'), 'data-ss-summary': 'earthing' }, t(r.passes ? 'substation.e.passes' : 'substation.e.fails')),
      table([t('substation.col.quantity'), t('substation.col.value'), t('substation.col.limit'), t('substation.col.verdict')], [
        [t('substation.e.Rg'), fx(r.Rg, 4) + ' ' + t('substation.unit.ohm'), '', ''],
        [t('substation.e.GPR'), fx(r.GPR, 1) + ' V', fx(r.Etouch, 1) + ' V', verdict(c.gpr.pass)],
        [t('substation.e.Em'), fx(r.Em, 1) + ' V', fx(r.Etouch, 1) + ' V', verdict(c.touch.pass)],
        [t('substation.e.Es'), fx(r.Es, 1) + ' V', fx(r.Estep, 1) + ' V', verdict(c.step.pass)]]),
      table([t('substation.col.quantity'), t('substation.col.value')], [['Cs', fx(r.Cs, 4)], ['n', fx(r.n, 3)], ['Kii', fx(r.Kii, 4)], ['Kh', fx(r.Kh, 4)], ['Km', fx(r.Km, 4)], ['Ki', fx(r.Ki, 4)], ['Ks', fx(r.Ks, 4)], ['LC', fx(r.LC, 1) + ' m'], ['LM', fx(r.LM, 1) + ' m'], ['LS', fx(r.LS, 1) + ' m']])];
    if (c.gpr.pass) kids.push(el('p', { className: 'ss-note' }, t('substation.e.gprbelow')));
    if (r.advice) kids.push(el('p', { className: 'ss-note', 'data-ss-advice': '' }, t('substation.e.advice', { d: fx(r.advice.D, 2), em: fx(r.advice.result.Em, 1), lim: fx(r.advice.result.Etouch, 1) })));
    else if (!r.passes) kids.push(el('p', { className: 'ss-note ss-warn' }, t('substation.e.noadvice')));
    kids.push(mark('ieee80Examples'), mark('ieee80Rods'), aid());
    o.replaceChildren(...kids);
  }

  function buildBusbar(body) {
    const kind = st.busbarKind;
    const sel = tip(el('label', { className: 'ss-field' }, el('span', {}, t('substation.f.busbar.kind')), (() => { const s = el('select', { className: 'form-select form-select-sm', 'data-ss': 'busbar.kind', onchange: (e) => { st.busbarKind = e.target.value; save(); buildBusbar(body); } }, ['rigid', 'flexible'].map((o) => el('option', { value: o }, t('substation.' + o)))); s.value = kind; return s; })()), t('substation.tip.busbar.kind'));
    const specs = kind === 'rigid' ? F_RIGID : F_FLEX, obj = st[kind];
    fill(body, el('p', { className: 'ss-note' }, t('substation.b.lede')), sel,
      el('div', { className: 'ss-row' }, button('ex-busbar', t('substation.b.example'), 'journal-text', () => { st[kind] = kind === 'rigid' ? M.EXAMPLES.rigidAbb() : M.EXAMPLES.flexibleAbb(); save(); buildBusbar(body); run(kind); })),
      grid(kind, specs, obj), el('div', { className: 'ss-row' }, button('run-' + kind, t('substation.b.run'), 'calculator', () => run(kind), 'btn-plot')), out('busbar'));
    drawBusbar();
  }
  function drawBusbar() {
    const o = out('busbar'), kind = st.busbarKind, r = results[kind];
    if (!r) { o.replaceChildren(); return; }
    if (!r.ok) { o.replaceChildren(el('p', { className: 'ss-note ss-err' }, t('substation.bad.busbar', { fields: (r.bad || []).join(', ') }))); return; }
    const kids = [];
    if (kind === 'rigid') {
      kids.push(el('p', { className: 'ss-note ' + (r.passes ? 'ss-ok' : 'ss-err'), 'data-ss-summary': 'rigid' }, t(r.passes ? 'substation.b.rigid.pass' : 'substation.b.rigid.fail')),
        table([t('substation.col.quantity'), t('substation.col.value'), t('substation.col.limit')], [
          [t('substation.b.Fm'), fx(r.Fm, 0) + ' N', ''], r.Fs === null ? null : [t('substation.b.Fs'), fx(r.Fs, 0) + ' N', ''],
          [t('substation.b.sigmaM'), fx(r.sigmaM / 1e6, 2) + ' N/mm2', ''], r.sigmaS === null ? null : [t('substation.b.sigmaS'), fx(r.sigmaS / 1e6, 2) + ' N/mm2', fx(r.limitSub / 1e6, 1) + ' N/mm2'],
          [t('substation.b.sigmaTot'), fx(r.sigmaTot / 1e6, 2) + ' N/mm2', fx(r.limitTot / 1e6, 1) + ' N/mm2'], [t('substation.b.VfVr'), fx(r.VfVr, 3), ''], [t('substation.b.Fd'), fx(r.Fd, 0) + ' N', ''],
          r.fc === null ? null : [t('substation.b.fc'), fx(r.fc, 1) + ' Hz', '']].filter(Boolean)), ...marks(r.marks), mark('VsigmaVr'));
    } else {
      kids.push(el('p', { className: 'ss-note', 'data-ss-summary': 'flexible' }, t(r.needFall ? 'substation.b.flex.fall' : 'substation.b.flex.nofall')),
        table([t('substation.col.quantity'), t('substation.col.value')], [
          ['F\'', fx(r.Fp, 2) + ' N/m'], ['r', fx(r.r, 3)], [t('substation.b.delta1'), fx(r.delta1, 1) + '°'], ['bc', fx(r.bc, 2) + ' m'], ['T', fx(r.T, 2) + ' s'], ['Tres', fx(r.Tres, 2) + ' s'],
          ['ζ', fx(r.zeta, 2)], ['φ', fx(r.phi, 3)], [t('substation.b.deltaK'), fx(r.deltaK, 1) + '°'], [t('substation.b.deltaM'), fx(r.deltaM, 1) + '°'],
          [t('substation.b.Ft'), fx(r.Ft, 0) + ' N'], [t('substation.b.Ff'), r.Ff === null ? t('substation.b.notneeded') : fx(r.Ff, 0) + ' N'],
          [t('substation.b.bh'), r.bh === null ? '–' : fx(r.bh, 2) + ' m'], [t('substation.b.amin'), r.amin === null ? '–' : fx(r.amin, 2) + ' m']]), ...marks(r.marks), mark('psi'));
    }
    kids.push(aid());
    o.replaceChildren(...kids);
  }

  function buildSources(body) {
    const kids = [el('p', { className: 'ss-note' }, t('substation.sources.lede')), el('ul', {}, Object.entries(SOURCES).map(([k, s]) => el('li', { className: 'ss-note', 'data-ss-source': k }, s.title + ' (' + s.quotes + ')'))),
      table([t('substation.col.value'), t('substation.col.readin')], Object.entries(CLASS_SOURCE).map(([k, v]) => [t('substation.cs.' + k), v]), 9),
      el('h4', {}, t('substation.unread.title')), el('p', { className: 'ss-note ss-warn' }, t('substation.unread.lede')),
      el('ul', {}, UNREAD.map((u) => el('li', { className: 'ss-note', 'data-ss-unread': u.id }, el('strong', {}, u.where + ': '), t('substation.unread.' + u.id), ' ', t('substation.unread.' + u.id + '.how'))))];
    fill(body, ...kids);
  }

  const depthCtx = { t, pfx: 'ss', ns: 'substation', tip, button, say, get, put: (k, v) => put(k, v), download: (...a) => host.download(...a), hasKey: (k) => { try { return t(k) !== k; } catch { return false; } },
    extra: { terrain: host.terrain ? () => host.terrain() : null, gridArea: () => { const e = st.earthing; return Number(e.Lx) * Number(e.Ly) || 0; }, applyRho: (v) => { st.earthing.rho = Math.round(v * 100) / 100; save(); results.earthing = null; if (bodies.earthing && !bodies.earthing.hidden) buildEarthing(bodies.earthing); } } };
  // drawing on the roof (MW.278): only where the host can draw
  const drawing = host.lps ? makeLps({ t, lps: host.lps, el, fill: (...a) => fill(...a), tip, button, table, say, get, put, download: (...a) => host.download(...a), cls: () => st.lightning.cls,
    check: () => { st.lightning.source = 'model'; save(); if (!open.has('lightning')) bodies.lightning.parentElement.querySelector('[data-ss-fold="lightning"]').click(); else buildLightning(bodies.lightning); run('lightning'); } }) : null;
  const SECTIONS = { ...(drawing ? { lps: (body) => drawing.build(body) } : {}), lightning: buildLightning, earthing: buildEarthing, busbar: buildBusbar, sources: buildSources, ...Object.fromEntries(DEPTH_ORDER.map((id) => [id, (body) => buildTool(DEPTH_TOOLS[id], body, depthCtx)])) };
  function fold(id) {
    const body = el('div', { className: 'ss-body', 'data-ss-sec': id, hidden: !open.has(id) }), caret = icon(open.has(id) ? 'chevron-down' : 'chevron-right');
    // i18n-ignore: a CSS class prefix and a tooltip option name
    const head = el('button', { type: 'button', className: 'ss-head', 'aria-expanded': open.has(id) ? 'true' : 'false', 'data-ss-fold': id, onclick: () => { const now = body.hidden; body.hidden = !now; head.setAttribute('aria-expanded', now ? 'true' : 'false'); caret.className = 'bi bi-' + (now ? 'chevron-down' : 'chevron-right'); if (now) { open.add(id); SECTIONS[id](body); } else open.delete(id); put('open', [...open]); } }, el('span', {}, t('substation.sec.' + id)), caret);
    bodies[id] = body;
    if (open.has(id)) SECTIONS[id](body);
    return el('div', { className: 'ss-fold' }, head, body);
  }

  // ------------------------------------------------------------------ runs
  function pushProblems() {
    if (!host.problems || typeof host.problems.set !== 'function') return;
    const list = [], e = results.earthing, l = results.lightning;
    if (e && e.ok) { if (!e.checks.touch.pass) list.push({ code: 'substation.touch', severity: 'warning', message: t('substation.problem.touch', { v: fx(e.Em, 0), lim: fx(e.Etouch, 0) }) }); if (!e.checks.step.pass) list.push({ code: 'substation.step', severity: 'warning', message: t('substation.problem.step', { v: fx(e.Es, 0), lim: fx(e.Estep, 0) }) }); }
    if (l && l.ok && !l.protectedSphere) list.push({ code: 'substation.sphere', severity: 'warning', message: t('substation.problem.sphere', { n: l.regions.length }) });
    try { host.problems.set(list); } catch { /* problems are optional */ }
  }
  function run(what) {
    try {
      say(t('substation.status.running'));
      if (what === 'lightning') {
        const drawn = drawing && st.lightning.source === 'model' ? drawing.scene() : null;
        results.lightning = M.runLightning(st, hostModel, drawn); drawLightning();
        if (drawn && results.lightning.ok) drawing.mark(drawn.data, results.lightning.contacts);
      }
      else if (what === 'earthing') { results.earthing = M.runEarthing(st); drawEarthing(); }
      else if (what === 'rigid' || what === 'flexible') { results[what] = what === 'rigid' ? M.runRigid(st) : M.runFlexible(st); drawBusbar(); }
      const r = results[what === 'rigid' || what === 'flexible' ? what : what];
      say(r && r.ok ? t('substation.status.done.' + (what === 'rigid' || what === 'flexible' ? 'busbar' : what)) : t('substation.status.refused'), r && r.ok ? '' : 'ss-warn');
      pushProblems();
      return r;
    } catch (err) { say(String(err && err.message || err), 'ss-err'); return null; }
  }

  // ------------------------------------------------------------------ frame
  const unoffer = offerBinderPage({ id: 'substation', title: () => t('substation.report.title'), md: () => reportMd(results, t) });
  const files = el('div', { className: 'ss-row' },
    button('save-file', t('substation.file.save'), 'download', () => { host.download('substation.json', exportState(st), 'application/json'); say(t('substation.file.saved')); }),
    button('md', t('substation.file.md'), 'filetype-md', () => { host.download('substation.md', reportMd(results, t), 'text/markdown'); say(t('substation.file.reported')); }),
    button('csv', t('substation.file.csv'), 'filetype-csv', () => { host.download('substation.csv', reportCsv(results, t), 'text/csv'); say(t('substation.file.reported')); }),
    (() => { const inp = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-ss-file': '' }); inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; const r = importState(await f.text()); inp.value = ''; if (!r.ok) { say(t('substation.file.bad'), 'ss-err'); return; } st = r.state; save(); for (const id of Object.keys(bodies)) if (!bodies[id].hidden) SECTIONS[id](bodies[id]); say(t('substation.file.opened')); }; return el('span', {}, inp, button('open-file', t('substation.file.open'), 'folder2-open', () => inp.click())); })());
  const hostActions = (host.actions || []).length ? el('div', { className: 'ss-row' }, host.actions.map((a) => button(a.id, a.label, a.icon, async () => { try { say(String(await a.run({ state: st, results, t }) || '')); } catch (e) { say(String(e && e.message || e), 'ss-err'); } }))) : null;
  const notes = (host.notes || []).map((n) => el('p', { className: 'ss-note' }, n));
  root.replaceChildren(el('div', { className: 'ss-panel' }, aid(), ...notes, status, drawing ? fold('lps') : null, fold('lightning'), fold('earthing'), fold('busbar'), ...DEPTH_ORDER.map(fold), fold('sources'), hostActions, files));
  return {
    state: () => st, results, run, drawing,
    modelChanged() { drawing && drawing.refresh(); },
    setState(s) { st = M.clean(s); save(); for (const id of Object.keys(bodies)) if (!bodies[id].hidden) SECTIONS[id](bodies[id]); },
    setModel(m) { hostModel = m; },
    unmount() { try { unoffer(); } catch { /* ok */ } for (const x of tips) { try { x.dispose(); } catch { /* ok */ } } root.replaceChildren(); },
  };
}
