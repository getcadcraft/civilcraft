/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the PLC programming panel (0.12 EC.18), the same in every host. The only file of lib/plcprog that touches a page, and only
 * inside mountPanel(). Text is always set as text, never as HTML.
 *
 * mountPanel(root, host) → { model(), setModel(m), select(i), check(), start(), stop(), reset(), step(ms), running(), read(path), force(path, v),
 *                            unforce(path), press(label, action, value), ba(), messages(), plcopen(), openPlcopen(text), drawing(), unmount() }
 * host = { t(key, vars), storage: {get(k), set(k, v)}, download(name, text, type), problems?: {set(list)},
 *          actions: [{id, label, run(ctx) → text | Promise}]   ctx = {ents, layers, unit, lang}, notes?: [text] }
 */
import { emptyModel, sampleModel, compile, start, toPlcopen, fromPlcopen, checkScreen, readScreen, press, LANGS, UNIT_TYPES, ELEMENT_KINDS, FORMAT } from './model.js';
import { ladFromText } from './ladtext.js';
import { fbdFromText } from '../plc/fbd.js';
import { ladderEnts, fbdEnts, extent, LAYERS } from './draw.js';
import { checkBa, LIMITS, STARTING, OBJECT_TYPES, objectsCsv, groupsCsv } from './ba.js';
import { checkMessages, payload, definitionFile, MQTT } from './edge.js';

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  if (tag === 'select' || tag === 'textarea' || (tag === 'input' && !/^(checkbox|radio|range|file|color|hidden|button|submit)$/.test(n.getAttribute('type') || 'text'))) n.classList.add('field-cc');   // the site's field look
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
const CSS = `
.plcprog-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.6rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.plcprog-panel p{white-space:normal;margin:.2rem 0}
.plcprog-panel summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:.5rem}
.plcprog-panel summary::-webkit-details-marker{display:none}
.plcprog-panel summary .bi{transition:transform .12s}
.plcprog-panel details[open]>summary .bi{transform:rotate(90deg)}
.plcprog-panel input,.plcprog-panel select,.plcprog-panel textarea{box-sizing:border-box;max-width:100%}
.plcprog-panel textarea{width:100%;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92em;resize:vertical;white-space:pre;overflow:auto}
.plcprog-row{display:flex;flex-wrap:wrap;gap:.35rem;margin:.3rem 0;align-items:center}
.plcprog-row>input,.plcprog-row>select{min-width:0;max-width:100%}
.plcprog-note{margin:.2rem 0;font-size:.85em;opacity:.9}
.plcprog-warn{color:#b45309}.plcprog-err{color:#b91c1c}.plcprog-ok{color:#15803d}
.plcprog-scroll{overflow-x:auto;max-width:100%}
.plcprog-table{border-collapse:collapse;font-size:.85em;width:100%}
.plcprog-table td,.plcprog-table th{text-align:left;padding:.12rem .25rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:middle;white-space:nowrap}
.plcprog-table input,.plcprog-table select{width:100%;min-width:3.2rem}
.plcprog-x{border:0;background:none;color:inherit;opacity:.7;padding:0 .2rem;line-height:1;cursor:pointer}
.plcprog-pic{width:100%;height:auto;max-height:24rem;background:#fff;color:#111;border-radius:4px;border:1px solid rgba(128,128,128,.4)}
.plcprog-units{display:flex;flex-wrap:wrap;gap:.25rem}
.plcprog-unit{display:inline-flex;gap:.125rem;align-items:center}.plcprog-unit .btn-icon-cc{width:1.5rem;height:1.5rem;padding:0}
.plcprog-tag{display:inline-block;border-radius:999px;padding:0 .4rem;font-size:.75em;border:1px solid currentColor}
.plcprog-screen{display:grid;grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr));gap:.4rem}
.plcprog-w{border:1px solid rgba(128,128,128,.45);border-radius:6px;padding:.35rem .45rem;display:grid;gap:.2rem;align-content:start}
.plcprog-w span{font-size:.82em;opacity:.85}
.plcprog-lamp{width:1.3rem;height:1.3rem;border-radius:50%;border:2px solid #6b7280;background:#374151}
.plcprog-lamp[data-on]{background:#22c55e;border-color:#15803d;box-shadow:0 0 .5rem #22c55e}
.plcprog-bar{height:.7rem;border-radius:4px;background:rgba(128,128,128,.3);overflow:hidden}
.plcprog-bar i{display:block;height:100%;background:#2f8fd8}
.plcprog-val{font-variant-numeric:tabular-nums;font-weight:600}
.plcprog-pre{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.82em;white-space:pre-wrap;background:rgba(128,128,128,.12);border-radius:4px;padding:.3rem .4rem;margin:.2rem 0}
`;
const INK = { 'PLC-WIRE': '#1f2937', 'PLC-SYMBOL': '#0e7490', 'PLC-TEXT': '#111827', 'PLC-RAIL': '#b91c1c' };

/** Neutral entities as a picture (y up in the drawing, down on the screen). */
export function picture(ents) {
  const b = extent(ents), pad = 8, w = b[2] - b[0] + 2 * pad, h = b[3] - b[1] + 2 * pad;
  const svg = sv('svg', { viewBox: `${b[0] - pad} ${-(b[3] + pad)} ${w} ${h}`, class: 'plcprog-pic', role: 'img', preserveAspectRatio: 'xMinYMin meet', style: 'max-width:' + Math.round(w * 2.6) + 'px' });
  for (const e of ents) {
    const ink = INK[e.layer] || '#111';
    if (e.type === 'line') svg.append(sv('line', { x1: e.a[0], y1: -e.a[1], x2: e.b[0], y2: -e.b[1], stroke: ink, 'stroke-width': e.layer === 'PLC-RAIL' ? 1.2 : 0.6 }));
    else if (e.type === 'poly') svg.append(sv(e.closed ? 'polygon' : 'polyline', { points: e.pts.map((p) => p[0].toFixed(2) + ',' + (-p[1]).toFixed(2)).join(' '), fill: 'none', stroke: ink, 'stroke-width': 0.7 }));
    else { const tx = sv('text', { x: e.at[0], y: -e.at[1], 'font-size': e.h * 1.25, fill: ink, 'text-anchor': e.ha === 'left' ? 'start' : e.ha === 'right' ? 'end' : 'middle', 'font-family': 'sans-serif' }); tx.textContent = e.s; svg.append(tx); }
  }
  return svg;
}
const fmt = (v) => (v === undefined || v === null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(4))) : String(v));
const parseVal = (type, s) => { const u = String(s).trim().toUpperCase(); if (type === 'BOOL') return u === 'TRUE' || u === '1' || u === 'ON'; if (type === 'STRING') return String(s); const n = Number(s); return Number.isFinite(n) ? n : 0; };

export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('plcprog-css')) document.head.append(el('style', { id: 'plcprog-css' }, CSS));
  let model; try { const saved = host.storage.get('project'); model = saved && saved.format === FORMAT ? saved : sampleModel(); } catch { model = sampleModel(); }
  let sel = 0, run = null, timer = null, lastCheck = null, watchFilter = '', baResult = null, msgFindings = null, lastStatus = '';
  const save = () => { try { host.storage.set('project', model); } catch { /* storage is a convenience */ } };
  const status = el('p', { role: 'status', className: 'plcprog-note', 'aria-live': 'polite' });
  const say = (s) => { lastStatus = s; status.textContent = s; };
  const fold = (id, open, ...kids) => el('details', { open, 'data-plcprog-sec': id }, el('summary', {}, el('span', {}, t('plcprog.sec.' + id)), el('i', { className: 'bi bi-chevron-right', 'aria-hidden': 'true' })), ...kids);
  const btn = (id, label, onclick, icon) => el('button', { type: 'button', className: 'btn-line btn-xs-cc' + (/(^|-)stop$/.test(id) ? ' btn-danger' : ''), 'data-plcprog-act': id, onclick }, icon ? el('i', { className: 'bi bi-' + icon + ' me-1', 'aria-hidden': 'true' }) : null, label); // i18n-ignore: icon class names
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
  const invalidate = () => { stop(); run = null; lastCheck = null; };

  /** An editable table: cols [{k, label, type: text | number | select | check, options}] over an array of plain rows. */
  function table(id, cols, rows, changed, blank) {
    const body = el('tbody');
    const draw = () => {
      body.replaceChildren(...rows.map((r, i) => el('tr', {}, ...cols.map((c) => {
        let f;
        if (c.type === 'select') { f = el('select', { 'aria-label': c.label }, ...c.options().map((o) => el('option', { value: o[0], selected: String(r[c.k] ?? '') === String(o[0]) }, o[1]))); }
        else if (c.type === 'check') f = el('input', { type: 'checkbox', checked: !!r[c.k], 'aria-label': c.label, style: 'width:auto;min-width:0' });
        else f = el('input', { type: c.type === 'number' ? 'number' : 'text', value: r[c.k] ?? '', step: 'any', 'aria-label': c.label, style: c.w ? 'min-width:' + c.w : null });
        f.onchange = () => { r[c.k] = c.type === 'check' ? f.checked : c.type === 'number' ? (f.value === '' ? '' : Number(f.value)) : f.value; changed(); };
        return el('td', {}, f);
      }), el('td', {}, el('button', { type: 'button', className: 'plcprog-x', 'aria-label': t('plcprog.remove'), 'data-plcprog-remove': id, onclick: () => { rows.splice(i, 1); changed(); draw(); } }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' }))))));
    };
    draw();
    const wrap = el('div', {}, el('div', { className: 'plcprog-scroll' }, el('table', { className: 'plcprog-table', 'data-plcprog-table': id }, el('thead', {}, el('tr', {}, ...cols.map((c) => el('th', {}, c.label)), el('th', {}))), body)),
      el('div', { className: 'plcprog-row' }, btn('add-' + id, t('plcprog.add'), () => { rows.push(blank()); changed(); draw(); }, 'plus')));
    wrap.redraw = draw;
    return wrap;
  }

  // ---- project ---------------------------------------------------------------------------------------------------------------------
  const unitsBox = el('div', { className: 'plcprog-units' }), nameIn = el('input', { type: 'text', 'aria-label': t('plcprog.project.name') });
  const newName = el('input', { type: 'text', placeholder: t('plcprog.unit.name'), 'aria-label': t('plcprog.unit.name'), style: 'width:8rem' });
  const newType = el('select', { 'aria-label': t('plcprog.unit.type') }, ...UNIT_TYPES.map((k) => el('option', { value: k }, t('plcprog.type.' + k))));
  const newLang = el('select', { 'aria-label': t('plcprog.unit.lang') }, ...LANGS.map((k) => el('option', { value: k }, t('plcprog.lang.' + k))));
  const globalsTa = el('textarea', { rows: 4, spellcheck: 'false', 'aria-label': t('plcprog.globals') });
  const programs = () => [['', ''], ...model.units.filter((u) => u.type === 'program').map((u) => [u.name, u.name])];
  let tasksEd = el('div');
  const drawUnits = () => {
    unitsBox.replaceChildren(...model.units.map((u, i) => el('span', { className: 'plcprog-unit' },
      el('button', { type: 'button', className: 'btn-line btn-xs-cc', 'aria-pressed': String(i === sel), 'data-plcprog-unit': u.name, onclick: () => select(i) }, u.name + ' (' + t('plcprog.lang.short.' + u.lang) + ')'),
      el('button', { type: 'button', className: 'btn-icon-cc', 'aria-label': t('plcprog.unit.remove', { name: u.name }), onclick: () => { model.units.splice(i, 1); sel = Math.max(0, Math.min(sel, model.units.length - 1)); changed(); refreshAll(); } }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' })))));
  };
  // ---- editor ----------------------------------------------------------------------------------------------------------------------
  const declTa = el('textarea', { rows: 7, spellcheck: 'false', 'aria-label': t('plcprog.decl'), 'data-plcprog': 'decl' }), bodyTa = el('textarea', { rows: 9, spellcheck: 'false', 'aria-label': t('plcprog.body'), 'data-plcprog': 'body' });
  const hint = el('p', { className: 'plcprog-note' }), picBox = el('div', { 'data-plcprog': 'picture' }), unitHead = el('p', { className: 'plcprog-note' }), actionRow = el('div', { className: 'plcprog-row' });
  const drawingOf = (u) => { if (!u || u.lang === 'ST') return null; const x = u.lang === 'LD' ? ladFromText(u.body || '') : fbdFromText(u.body || ''); return { ents: u.lang === 'LD' ? ladderEnts(x.body) : fbdEnts(x.body), problems: x.problems }; };
  const drawPicture = () => {
    const u = model.units[sel], d = drawingOf(u);
    if (!d) { picBox.replaceChildren(); return; }
    picBox.replaceChildren(d.ents.length ? picture(d.ents) : el('p', { className: 'plcprog-note' }, t('plcprog.picture.empty')), ...d.problems.map((q) => el('p', { className: 'plcprog-note plcprog-err' }, q.message)));
  };
  const drawEditor = () => {
    const u = model.units[sel];
    declTa.disabled = bodyTa.disabled = !u;
    declTa.value = u ? u.decl || '' : ''; bodyTa.value = u ? u.body || '' : '';
    unitHead.textContent = u ? t('plcprog.unit.head', { name: u.name, type: t('plcprog.type.' + u.type), lang: t('plcprog.lang.' + u.lang) }) : t('plcprog.unit.none');
    hint.textContent = u ? t('plcprog.hint.' + u.lang) : '';
    for (const b of actionRow.querySelectorAll('button')) b.disabled = !u || u.lang === 'ST';
    drawPicture();
  };
  declTa.oninput = () => { const u = model.units[sel]; if (u) { u.decl = declTa.value; changed(); } };
  bodyTa.oninput = () => { const u = model.units[sel]; if (u) { u.body = bodyTa.value; changed(); drawPicture(); } };
  for (const a of host.actions || []) actionRow.append(btn(a.id, a.label, async () => {
    const u = model.units[sel], d = drawingOf(u); if (!d) return;
    try { say(String(await a.run({ ents: d.ents, layers: LAYERS, unit: u.name, lang: u.lang }) || '')); } catch (e) { say(String(e && e.message || e)); }
  }, 'pencil'));
  // ---- check and simulate ------------------------------------------------------------------------------------------------------------
  const probBox = el('div', { 'data-plcprog': 'problems' }), clock = el('span', { className: 'plcprog-val', 'data-plcprog': 'clock' }), watchBody = el('tbody'), watchIn = el('input', { type: 'search', placeholder: t('plcprog.watch.filter'), 'aria-label': t('plcprog.watch.filter'), style: 'width:10rem' });
  const showProblems = (list) => {
    probBox.replaceChildren(list.length ? el('div', {}, ...list.slice(0, 40).map((q) => el('p', { className: 'plcprog-note ' + (q.severity === 'warning' ? 'plcprog-warn' : 'plcprog-err') }, q.message))) : el('p', { className: 'plcprog-note plcprog-ok' }, t('plcprog.check.clean')));
    if (host.problems && typeof host.problems.set === 'function') { try { host.problems.set(list.map((q) => ({ code: 'plcprog.' + String(q.id || 'problem').replace(/^plc:/, ''), severity: q.severity === 'warning' ? 'warning' : 'error', text: q.message }))); } catch { /* the Problems list is optional */ } }
  };
  function check() {
    const c = compile(model); lastCheck = c.problems;
    showProblems(c.problems);
    say(c.problems.length ? t('plcprog.check.found', { n: c.problems.length }) : t('plcprog.check.ok', { units: model.units.length, tasks: (model.tasks || []).filter((x) => x.program).length || 1 }));
    return c.problems;
  }
  const watchRows = new Map();
  const buildWatch = () => {
    watchRows.clear(); watchBody.replaceChildren();
    if (!run) return;
    const f = watchFilter.trim().toUpperCase();
    for (const tag of run.controller.tags().filter((x) => !f || x.path.toUpperCase().includes(f)).slice(0, 250)) {
      const val = el('td', { className: 'plcprog-val' }), fv = el('input', { type: 'text', 'aria-label': t('plcprog.watch.forceValue', { name: tag.path }), style: 'min-width:4rem' });
      const fc = el('input', { type: 'checkbox', 'aria-label': t('plcprog.watch.force', { name: tag.path }), style: 'width:auto;min-width:0', 'data-plcprog-force': tag.path });
      const apply = () => { if (fc.checked) run.controller.force(tag.path, parseVal(tag.type, fv.value)); else run.controller.unforce(tag.path); live(); };
      fc.onchange = apply; fv.onchange = () => { if (fc.checked) apply(); };
      watchBody.append(el('tr', { 'data-plcprog-watch': tag.path }, el('td', {}, tag.path), el('td', {}, tag.type + (tag.address ? ' ' + tag.address : '')), val, el('td', {}, fc), el('td', {}, fv)));
      watchRows.set(tag.path, val);
    }
  };
  // ---- operator screen, axes ---------------------------------------------------------------------------------------------------------
  const screenBox = el('div', { className: 'plcprog-screen', 'data-plcprog': 'screen' }), screenProb = el('div'), axesLive = el('div', { 'data-plcprog': 'axes' });
  let widgets = [];
  const buildScreen = () => {
    widgets = [];
    screenBox.replaceChildren(...(model.screen.elements || []).map((e, i) => {
      const w = el('div', { className: 'plcprog-w', 'data-plcprog-el': e.label || '' }, el('span', {}, e.label || e.tag || ''));
      const act = (action, value) => { if (!run) { say(t('plcprog.sim.first')); return; } press(model.screen, i, run.controller, action, value); live(); };
      let upd = () => {};
      if (e.kind === 'lamp') { const l = el('div', { className: 'plcprog-lamp', role: 'img' }); w.append(l); upd = (v) => { if (v.value) l.setAttribute('data-on', ''); else l.removeAttribute('data-on'); l.setAttribute('aria-label', t(v.value ? 'plcprog.on' : 'plcprog.off')); }; }
      else if (e.kind === 'button') { const b = el('button', { type: 'button', className: 'btn-line btn-xs-cc' }, e.label || ''); b.onpointerdown = () => act('down'); b.onpointerup = b.onpointerleave = () => { if (run) act('up'); }; b.onkeydown = (ev) => { if (ev.key === ' ' || ev.key === 'Enter') act('down'); }; b.onkeyup = () => act('up'); w.append(b); }
      else if (e.kind === 'switch') { const s = el('div', { className: 'form-check form-switch m-0' }), c = el('input', { type: 'checkbox', className: 'form-check-input', role: 'switch', 'aria-label': e.label || '' }); c.onchange = () => act('toggle'); s.append(c); w.append(s); upd = (v) => { c.checked = !!v.value; }; }
      else if (e.kind === 'input') { const n = el('input', { type: 'number', step: 'any', 'aria-label': e.label || '' }); n.onchange = () => act('set', n.value); w.append(el('div', { className: 'plcprog-row' }, n, e.unit ? el('span', {}, e.unit) : null)); upd = (v) => { if (document.activeElement !== n) n.value = v.value ?? ''; }; }
      else if (e.kind === 'bar') { const fill = el('i'), val = el('span', { className: 'plcprog-val' }); w.append(el('div', { className: 'plcprog-bar' }, fill), val); upd = (v) => { fill.style.width = (v.fraction * 100).toFixed(1) + '%'; val.textContent = fmt(v.value) + (e.unit ? ' ' + e.unit : ''); }; }
      else { const val = el('span', { className: 'plcprog-val' }); w.append(val); upd = (v) => { val.textContent = fmt(v.value) + (e.unit ? ' ' + e.unit : ''); }; }
      widgets.push(upd); return w;
    }));
    const tags = run ? run.controller.tags() : null;
    screenProb.replaceChildren(...(tags ? checkScreen(model.screen, tags) : []).map((f) => el('p', { className: 'plcprog-note ' + (f.severity === 'warning' ? 'plcprog-warn' : 'plcprog-err') }, t('plcprog.f.' + f.code, f.vars))));
  };
  function live() {
    if (!run) { clock.textContent = t('plcprog.sim.stopped'); axesLive.replaceChildren(); return; }
    const c = run.controller;
    clock.textContent = t('plcprog.sim.clock', { s: (c.now / 1000).toFixed(2), state: t(timer ? 'plcprog.sim.running' : 'plcprog.sim.paused') });
    for (const [p, cell] of watchRows) cell.textContent = fmt(c.read(p));
    readScreen(model.screen, c).forEach((v, i) => widgets[i] && widgets[i](v));
    axesLive.replaceChildren(run.world.axes.length ? el('table', { className: 'plcprog-table' }, el('thead', {}, el('tr', {}, ...['name', 'state', 'position', 'velocity', 'homed'].map((k) => el('th', {}, t('plcprog.axis.' + k))))),
      el('tbody', {}, ...run.world.snapshot().map((a) => el('tr', { 'data-plcprog-axis': a.name }, el('td', {}, a.name), el('td', {}, t('plcprog.axis.state.' + a.state)), el('td', { className: 'plcprog-val' }, fmt(a.position)), el('td', { className: 'plcprog-val' }, fmt(a.velocity)), el('td', {}, t(a.homed ? 'plcprog.yes' : 'plcprog.no')))))) : '');
    const rt = c.allProblems; if (rt.length) showProblems([...(lastCheck || []), ...rt]);
    if (msgPrev.isConnected) drawPayload();
  }
  function begin() {
    stop(); run = start(model); lastCheck = run.problems; showProblems(run.problems);
    if (run.problems.some((q) => q.severity === 'error')) { run = null; say(t('plcprog.sim.blocked', { n: lastCheck.length })); buildWatch(); buildScreen(); live(); return false; }
    buildWatch(); buildScreen(); live(); return true;
  }
  const play = () => { if (!run && !begin()) return false; stop(); timer = setInterval(() => { run.controller.run(100); live(); }, 100); live(); say(t('plcprog.sim.started')); return true; };
  const pause = () => { stop(); live(); say(t('plcprog.sim.pausedNote')); };
  const stepBy = (ms = 100) => { if (!run && !begin()) return false; stop(); run.controller.run(ms); live(); return true; };
  const reset = () => { stop(); run = null; buildWatch(); buildScreen(); live(); say(t('plcprog.sim.reset')); };
  watchIn.oninput = () => { watchFilter = watchIn.value; buildWatch(); live(); };
  // ---- building automation -----------------------------------------------------------------------------------------------------------
  const baOut = el('div', { 'data-plcprog': 'ba-result' }), styleSel = el('select', { 'aria-label': t('plcprog.ba.style') }, ...['3', '2', 'free'].map((k) => el('option', { value: k }, t('plcprog.ba.style.' + k))));
  const baBox = el('div');
  const lineNames = () => [['', ''], ...(model.ba.lines || []).map((l) => [l.name, l.name])], devNames = () => [['', ''], ...(model.ba.devices || []).map((d) => [d.name, d.name])];
  function checkPlan() {
    baResult = checkBa(model.ba);
    const f = baResult.findings, limitRow = (k) => { const L = LIMITS[k]; return el('tr', {}, el('td', {}, t('plcprog.limit.' + k)), el('td', { className: 'plcprog-val' }, L.value + (L.unit ? ' ' + (/^(m|mA|V)$/.test(L.unit) ? L.unit : t('plcprog.limit.unit.' + L.unit.replace(/ /g, '_'))) : '')), el('td', { style: 'white-space:normal' }, L.standard + '. ' + (L.checked === 'unchecked' ? t('plcprog.limit.where.' + k) : L.where)), el('td', {}, el('span', { className: 'plcprog-tag ' + (L.checked === 'unchecked' ? 'plcprog-warn' : '') }, t('plcprog.checked.' + L.checked)))); };
    baOut.replaceChildren(
      f.length ? el('div', {}, ...f.map((x) => el('p', { className: 'plcprog-note ' + (x.severity === 'warning' ? 'plcprog-warn' : 'plcprog-err'), 'data-plcprog-finding': x.code }, t('plcprog.f.' + x.code, x.vars) + (x.limit && LIMITS[x.limit].checked === 'unchecked' ? ' ' + t('plcprog.unchecked.short') : '')))) : el('p', { className: 'plcprog-note plcprog-ok' }, t('plcprog.ba.clean')),
      el('div', { className: 'plcprog-scroll' }, el('table', { className: 'plcprog-table', 'data-plcprog': 'ba-lines' }, el('thead', {}, el('tr', {}, ...['line', 'devices', 'current', 'drop'].map((k) => el('th', {}, t('plcprog.ba.sum.' + k))))),
        el('tbody', {}, ...baResult.lines.map((l) => el('tr', {}, el('td', {}, l.name + ' (' + t('plcprog.ba.kind.' + l.kind) + ')'), el('td', {}, l.kind === 'dali' ? t('plcprog.ba.sum.gearInputs', { gear: l.gear, inputs: l.inputs }) : String(l.devices)), el('td', {}, fmt(l.current_mA) + ' mA'), el('td', {}, l.drop_V === null ? '' : l.drop_V.toFixed(2) + ' V')))))),
      el('p', { className: 'plcprog-note' }, t('plcprog.ba.starting', { knx: STARTING.knxDevice_mA, gear: STARTING.daliGear_mA, input: STARTING.daliInput_mA })),
      el('details', { 'data-plcprog-sec': 'limits' }, el('summary', {}, el('span', {}, t('plcprog.ba.limits')), el('i', { className: 'bi bi-chevron-right', 'aria-hidden': 'true' })),
        el('div', { className: 'plcprog-scroll' }, el('table', { className: 'plcprog-table' }, el('thead', {}, el('tr', {}, ...['what', 'value', 'source', 'checked'].map((k) => el('th', {}, t('plcprog.limit.h.' + k))))), el('tbody', {}, ...Object.keys(LIMITS).map(limitRow))))),
      el('p', { className: 'plcprog-note' }, t('plcprog.aid')));
    say(f.length ? t('plcprog.ba.found', { n: f.length }) : t('plcprog.ba.ok', { groups: model.ba.groups.length, lines: model.ba.lines.length, devices: model.ba.devices.length }));
    return baResult;
  }
  const buildBa = () => {
    styleSel.value = model.ba.gaStyle || '3';
    const ch = () => { changed(false); };
    baBox.replaceChildren(
      el('div', { className: 'plcprog-row' }, el('label', {}, t('plcprog.ba.style'), ' ', styleSel)),
      el('h6', {}, t('plcprog.ba.groups')), table('groups', [{ k: 'address', label: t('plcprog.ba.address') }, { k: 'name', label: t('plcprog.name.col'), w: '9rem' }, { k: 'dpt', label: t('plcprog.ba.dpt') }], model.ba.groups, ch, () => ({ address: '', name: '', dpt: '1.001' })),
      el('h6', {}, t('plcprog.ba.lines')), table('lines', [{ k: 'name', label: t('plcprog.name.col'), w: '7rem' }, { k: 'kind', label: t('plcprog.ba.kind'), type: 'select', options: () => [['knx', t('plcprog.ba.kind.knx')], ['dali', t('plcprog.ba.kind.dali')]] }, { k: 'area', label: t('plcprog.ba.area'), type: 'number' }, { k: 'line', label: t('plcprog.ba.lineNo'), type: 'number' }, { k: 'segments', label: t('plcprog.ba.segments'), type: 'number' }, { k: 'psu_mA', label: t('plcprog.ba.psu'), type: 'number' }, { k: 'cable_m', label: t('plcprog.ba.cable'), type: 'number' }, { k: 'psuDevice_m', label: t('plcprog.ba.psuDevice'), type: 'number' }, { k: 'deviceDevice_m', label: t('plcprog.ba.deviceDevice'), type: 'number' }, { k: 'mm2', label: t('plcprog.ba.mm2'), type: 'number' }], model.ba.lines, ch, () => ({ name: '', kind: 'knx', area: 1, line: 1, segments: 1, psu_mA: 320, cable_m: '', psuDevice_m: '', deviceDevice_m: '', mm2: '' })),
      el('h6', {}, t('plcprog.ba.devices')), table('devices', [{ k: 'line', label: t('plcprog.ba.line'), type: 'select', options: lineNames }, { k: 'name', label: t('plcprog.name.col'), w: '8rem' }, { k: 'address', label: t('plcprog.ba.address') }, { k: 'role', label: t('plcprog.ba.role'), type: 'select', options: () => [['', ''], ['gear', t('plcprog.ba.role.gear')], ['input', t('plcprog.ba.role.input')]] }, { k: 'mA', label: 'mA', type: 'number' }, { k: 'links', label: t('plcprog.ba.links'), w: '10rem' }], model.ba.devices, ch, () => ({ line: (model.ba.lines[0] || {}).name || '', name: '', address: '', role: '', mA: '', links: '' })),
      el('h6', {}, t('plcprog.ba.objects')), table('objects', [{ k: 'device', label: t('plcprog.ba.device'), type: 'select', options: devNames }, { k: 'type', label: t('plcprog.ba.type'), type: 'select', options: () => OBJECT_TYPES.map((o) => [o, o + ' ' + t('plcprog.ba.obj.' + o)]) }, { k: 'instance', label: t('plcprog.ba.instance'), type: 'number' }, { k: 'name', label: t('plcprog.name.col'), w: '9rem' }], model.ba.objects, ch, () => ({ device: '', type: 'AI', instance: 1, name: '' })),
      el('div', { className: 'plcprog-row' }, btn('ba-check', t('plcprog.ba.check'), checkPlan, 'check2-circle'), btn('ba-groups-csv', t('plcprog.ba.groupsCsv'), () => host.download(fileBase() + '-group-addresses.csv', groupsCsv(model.ba, [t('plcprog.ba.address'), t('plcprog.name.col'), t('plcprog.ba.dpt')]), 'text/csv'), 'download'), btn('ba-objects-csv', t('plcprog.ba.objectsCsv'), () => host.download(fileBase() + '-objects.csv', objectsCsv(model.ba, [t('plcprog.ba.device'), t('plcprog.ba.type'), t('plcprog.ba.instance'), t('plcprog.name.col')]), 'text/csv'), 'download')),
      baOut);
  };
  styleSel.onchange = () => { model.ba.gaStyle = styleSel.value; changed(false); };
  // ---- edge messages -------------------------------------------------------------------------------------------------------------------
  const msgBox = el('div'), msgOut = el('div', { 'data-plcprog': 'msg-result' }), msgPrev = el('div', { 'data-plcprog': 'payload' });
  function checkMsgs() {
    msgFindings = checkMessages(model.messages, run ? run.controller.tags() : (() => { try { return start(model).controller.tags(); } catch { return null; } })());
    msgOut.replaceChildren(msgFindings.length ? el('div', {}, ...msgFindings.map((x) => el('p', { className: 'plcprog-note ' + (x.severity === 'warning' ? 'plcprog-warn' : 'plcprog-err'), 'data-plcprog-finding': x.code }, t('plcprog.f.msg.' + x.code, x.vars) + (x.clause ? ' ' + t('plcprog.msg.clause', { standard: MQTT.standard, clause: x.clause }) : '')))) : el('p', { className: 'plcprog-note plcprog-ok' }, t('plcprog.msg.clean', { standard: MQTT.standard })));
    drawPayload();
    say(msgFindings.length ? t('plcprog.msg.found', { n: msgFindings.length }) : t('plcprog.msg.ok', { n: model.messages.length }));
    return msgFindings;
  }
  function drawPayload() {
    msgPrev.replaceChildren(...(run ? model.messages.map((d) => el('div', {}, el('p', { className: 'plcprog-note' }, d.topic), el('div', { className: 'plcprog-pre', 'data-plcprog-topic': d.topic }, JSON.stringify(payload(d, (p) => run.controller.read(p), run.controller.now))))) : [el('p', { className: 'plcprog-note' }, t('plcprog.msg.nosim'))]));
  }
  const buildMsgs = () => msgBox.replaceChildren(table('messages', [{ k: 'topic', label: t('plcprog.msg.topic'), w: '12rem' }, { k: 'qos', label: t('plcprog.msg.qos'), type: 'select', options: () => [[0, '0'], [1, '1'], [2, '2']] }, { k: 'retain', label: t('plcprog.msg.retain'), type: 'check' }, { k: 'every_ms', label: t('plcprog.msg.every'), type: 'number' }, { k: 'fields', label: t('plcprog.msg.fields'), w: '16rem' }], model.messages, () => changed(false), () => ({ topic: '', qos: 0, retain: false, every_ms: 1000, fields: '' })));
  // ---- files -----------------------------------------------------------------------------------------------------------------------------
  const fileBase = () => String(model.name || 'project').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
  const pick = (accept, done) => { const f = el('input', { type: 'file', accept, style: 'display:none' }); f.onchange = async () => { const file = f.files && f.files[0]; f.remove(); if (file) done(await file.text(), file.name); }; root.append(f); f.click(); };
  function openPlcopen(text) {
    const r = fromPlcopen(text);
    if (!r.model.units.length) { say(t('plcprog.file.xml.none', { why: r.problems[0] ? r.problems[0].message : '' })); return r; }
    r.model.axes = model.axes; r.model.screen = model.screen; r.model.ba = model.ba; r.model.messages = model.messages;
    model = r.model; sel = 0; invalidate(); save(); refreshAll();
    say(t('plcprog.file.xml.opened', { n: model.units.length, problems: r.problems.length }) + (r.problems.length ? ' ' + r.problems.slice(0, 3).map((q) => q.message).join(' ') : ''));
    return r;
  }
  function setModel(m) { model = { ...emptyModel(), ...m, format: FORMAT, screen: { elements: [], ...(m.screen || {}) }, ba: { ...emptyModel().ba, ...(m.ba || {}) } }; sel = 0; invalidate(); save(); refreshAll(); }
  function changed(structural = true) { save(); if (structural) { if (run) { invalidate(); buildWatch(); live(); say(t('plcprog.sim.changed')); } } }
  function select(i) { sel = i; drawUnits(); drawEditor(); }
  const axesEd = el('div'), screenEd = el('div');
  function refreshAll() {
    nameIn.value = model.name || ''; globalsTa.value = model.globals || '';
    drawUnits(); drawEditor();
    tasksEd.replaceChildren(table('tasks', [{ k: 'name', label: t('plcprog.name.col') }, { k: 'program', label: t('plcprog.task.program'), type: 'select', options: programs }, { k: 'interval', label: t('plcprog.task.interval'), type: 'number' }, { k: 'priority', label: t('plcprog.task.priority'), type: 'number' }], model.tasks, () => changed(), () => ({ name: 'Task' + (model.tasks.length + 1), program: (model.units.find((u) => u.type === 'program') || {}).name || '', interval: 10, priority: model.tasks.length })));
    axesEd.replaceChildren(table('axes', [{ k: 'name', label: t('plcprog.name.col') }, { k: 'vmax', label: t('plcprog.axis.vmax'), type: 'number' }, { k: 'softMin', label: t('plcprog.axis.softMin'), type: 'number' }, { k: 'softMax', label: t('plcprog.axis.softMax'), type: 'number' }, { k: 'homeAt', label: t('plcprog.axis.homeAt'), type: 'number' }, { k: 'homeVelocity', label: t('plcprog.axis.homeVelocity'), type: 'number' }, { k: 'start', label: t('plcprog.axis.start'), type: 'number' }], model.axes, () => changed(), () => ({ name: 'Axis' + (model.axes.length + 1), vmax: 100, softMin: '', softMax: '', homeAt: 0, homeVelocity: 10, start: 0 })));
    screenEd.replaceChildren(table('screen', [{ k: 'kind', label: t('plcprog.screen.kind'), type: 'select', options: () => ELEMENT_KINDS.map((k) => [k, t('plcprog.screen.kind.' + k)]) }, { k: 'label', label: t('plcprog.screen.label'), w: '8rem' }, { k: 'tag', label: t('plcprog.screen.tag'), w: '9rem' }, { k: 'min', label: t('plcprog.screen.min'), type: 'number' }, { k: 'max', label: t('plcprog.screen.max'), type: 'number' }, { k: 'unit', label: t('plcprog.screen.unit') }], model.screen.elements, () => { save(); buildScreen(); live(); }, () => ({ kind: 'lamp', label: '', tag: '', min: '', max: '', unit: '' })));
    buildBa(); buildMsgs(); buildWatch(); buildScreen(); live(); baOut.replaceChildren(); msgOut.replaceChildren(); probBox.replaceChildren();
  }
  nameIn.onchange = () => { model.name = nameIn.value; save(); };
  globalsTa.oninput = () => { model.globals = globalsTa.value; changed(); };
  const addUnit = () => {
    const name = newName.value.trim();
    if (!/^[A-Za-z_]\w*$/.test(name) || model.units.some((u) => u.name.toUpperCase() === name.toUpperCase())) { say(t('plcprog.unit.badname')); return false; }
    model.units.push({ name, type: newType.value, lang: newLang.value, ret: newType.value === 'function' ? 'INT' : '', decl: 'VAR\nEND_VAR', body: '' });
    newName.value = ''; sel = model.units.length - 1; changed(); refreshAll(); say(t('plcprog.unit.added', { name })); return true;
  };

  const panel = el('div', { className: 'plcprog-panel' },
    el('p', { className: 'plcprog-note' }, t('plcprog.notice')),
    ...(host.notes || []).map((n) => el('p', { className: 'plcprog-note' }, n)),
    status,
    fold('project', true,
      el('div', { className: 'plcprog-row' }, el('label', {}, t('plcprog.project.name'), ' ', nameIn)),
      el('p', { className: 'plcprog-note' }, t('plcprog.units.help')), unitsBox,
      el('div', { className: 'plcprog-row' }, newName, newType, newLang, btn('add-unit', t('plcprog.unit.add'), addUnit, 'plus')),
      el('h6', {}, t('plcprog.tasks')), el('p', { className: 'plcprog-note' }, t('plcprog.tasks.help')), tasksEd,
      el('h6', {}, t('plcprog.globals')), globalsTa),
    fold('editor', true, unitHead, el('label', {}, t('plcprog.decl')), declTa, el('label', {}, t('plcprog.body')), bodyTa, hint, picBox, actionRow),
    fold('simulate', true,
      el('div', { className: 'plcprog-row' }, btn('check', t('plcprog.check'), check, 'check2-circle'), btn('start', t('plcprog.sim.start'), play, 'play-fill'), btn('pause', t('plcprog.sim.pause'), pause, 'pause-fill'), btn('step', t('plcprog.sim.step'), () => stepBy(100), 'skip-forward-fill'), btn('reset', t('plcprog.sim.resetBtn'), reset, 'arrow-counterclockwise'), clock),
      probBox,
      el('div', { className: 'plcprog-row' }, el('strong', {}, t('plcprog.watch')), watchIn),
      el('p', { className: 'plcprog-note' }, t('plcprog.watch.help')),
      el('div', { className: 'plcprog-scroll', style: 'max-height:18rem;overflow-y:auto' }, el('table', { className: 'plcprog-table', 'data-plcprog': 'watch' }, el('thead', {}, el('tr', {}, ...['name', 'type', 'value', 'force', 'forceValue'].map((k) => el('th', {}, t('plcprog.watch.h.' + k))))), watchBody))),
    fold('screen', true, el('p', { className: 'plcprog-note' }, t('plcprog.screen.help')), screenBox, screenProb, el('details', { 'data-plcprog-sec': 'screen-edit' }, el('summary', {}, el('span', {}, t('plcprog.screen.edit')), el('i', { className: 'bi bi-chevron-right', 'aria-hidden': 'true' })), screenEd)),
    fold('motion', false, el('p', { className: 'plcprog-note' }, t('plcprog.motion.help')), axesEd, axesLive, el('p', { className: 'plcprog-note plcprog-warn' }, t('plcprog.motion.unchecked'))),
    fold('ba', false, el('p', { className: 'plcprog-note' }, t('plcprog.ba.help')), baBox),
    fold('messages', false, el('p', { className: 'plcprog-note' }, t('plcprog.msg.help')), msgBox, el('div', { className: 'plcprog-row' }, btn('msg-check', t('plcprog.msg.check'), checkMsgs, 'check2-circle'), btn('msg-save', t('plcprog.msg.save'), () => host.download(fileBase() + '-messages.json', JSON.stringify(definitionFile(model.messages, run ? run.controller.tags() : start(model).controller.tags(), model.name), null, 1), 'application/json'), 'download')), msgOut, msgPrev),
    fold('files', false,
      el('div', { className: 'plcprog-row' }, btn('xml-save', t('plcprog.file.xml.save'), () => { host.download(fileBase() + '.xml', toPlcopen(model), 'application/xml'); say(t('plcprog.file.xml.saved')); }, 'download'), btn('xml-open', t('plcprog.file.xml.open'), () => pick('.xml,text/xml,application/xml', (text) => openPlcopen(text)), 'folder2-open')),
      el('div', { className: 'plcprog-row' }, btn('json-save', t('plcprog.file.json.save'), () => host.download(fileBase() + '.plcproject.json', JSON.stringify(model, null, 1), 'application/json'), 'download'), btn('json-open', t('plcprog.file.json.open'), () => pick('.json,application/json', (text) => { try { const m = JSON.parse(text); if (m.format !== FORMAT) throw new Error('format'); setModel(m); say(t('plcprog.file.json.opened', { n: model.units.length })); } catch { say(t('plcprog.file.json.bad')); } }), 'folder2-open'), btn('sample', t('plcprog.file.sample'), () => { setModel(sampleModel()); say(t('plcprog.file.sample.done')); }, 'box')),
      el('p', { className: 'plcprog-note' }, t('plcprog.file.help'))),
    el('p', { className: 'plcprog-note' }, t('plcprog.aid')));
  root.append(panel);
  // some hosts draw their own caret on every summary (and set it display:block): then ours is a second caret on the same row, so it is dropped
  const hostCaret = () => { const s = panel.querySelector('summary'); if (!s || !s.isConnected) return false; const c = getComputedStyle(s, '::after').content; return !!c && c !== 'none' && c !== 'normal' && c !== '""' && c !== "''"; };
  const dedupe = () => { if (hostCaret()) panel.querySelectorAll('summary > i.bi-chevron-right').forEach((i) => i.remove()); };
  try { new MutationObserver(dedupe).observe(panel, { childList: true, subtree: true }); panel.addEventListener('toggle', dedupe, true); requestAnimationFrame(dedupe); } catch { /* the carets stay: harmless */ }
  refreshAll();

  return {
    model: () => model, setModel, select, check, start: play, stop: pause, reset, step: stepBy, running: () => !!timer, simulating: () => !!run,
    read: (p) => (run ? run.controller.read(p) : undefined), force: (p, v) => { if (!run) return false; const r = run.controller.force(p, v); live(); return r; }, unforce: (p) => { if (!run) return false; const r = run.controller.unforce(p); live(); return r; },
    press: (label, action, value) => { const i = model.screen.elements.findIndex((e) => e.label === label); if (i < 0 || !run) return false; const r = press(model.screen, i, run.controller, action, value); live(); return r; },
    axes: () => (run ? run.world.snapshot() : []), now: () => (run ? run.controller.now : 0), ba: checkPlan, messages: checkMsgs, plcopen: () => toPlcopen(model), openPlcopen,
    drawing: () => drawingOf(model.units[sel]), status: () => lastStatus, say,
    unmount() { stop(); panel.remove(); },
  };
}
