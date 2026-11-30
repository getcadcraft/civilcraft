/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Block diagram panel (0.12 EC.14), the same in every host. The only files of the add-on that touch a page are this one,
 * editor.js and plot.js, and only inside mountPanel(). Text is always set as text, never as HTML. Every word comes from host.t(key).
 *
 * mountPanel(root, host) → { diagram(), setDiagram(d | json), loadExample(id), run(), result(), control(values?), signal(values?),
 *                            filter(values?), code(), tune(values?), place(text), discretize(values?), unmount() }
 * host = { t(key, vars), storage: { get(k), set(k, v) }, download(name, text, type), problems?: { set(list) },
 *          actions?: [{ id, label, run(diagram, label(block)) → text | Promise }], notes?: [text] }
 * Four sections: Diagram (draw, simulate), Control design, Signals and filters, C code. Nothing leaves the page; no program is run.
 */
import { blocks as B, control as C, dsp as D, cgen as G } from '../sys/index.js';
import { EXAMPLES, EXAMPLE_IDS } from './examples.js';
import { mountEditor } from './editor.js';
import { plot, short } from './plot.js';
import { chartSection } from './chart-panel.js';
import { fixedSection, targetSection } from './fixed-panel.js';

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const CSS = `
.bd-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.5rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.bd-panel p{white-space:normal;margin:.2rem 0}
.bd-panel details{border:1px solid var(--line,#7a8796);border-radius:.375rem;padding:0 .5rem .1rem}
.bd-panel summary{list-style:none;display:flex;justify-content:space-between;align-items:center;gap:.5rem;cursor:pointer;font-weight:600;padding:.35rem 0}
.bd-panel summary::-webkit-details-marker{display:none}
.bd-panel summary .bi{transition:transform .12s}
.bd-panel details[open]>summary .bi{transform:rotate(90deg)}
.bd-panel h4{font-size:1em;font-weight:600;margin:.6rem 0 .2rem}
.bd-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.3rem .5rem;margin:.3rem 0}
.bd-grid3{grid-template-columns:repeat(3,minmax(0,1fr))}
.bd-field{display:grid;gap:.1rem;min-width:0;align-content:start;margin:0}
.bd-field>span{font-size:.85em;opacity:.85}
.bd-wide{grid-column:1/-1}
.bd-panel .form-control,.bd-panel .form-select{background-color:#fff;color:#111;border-color:#9aa5b1;font-size:.9em;padding:.15rem .35rem;min-height:0}
.bd-panel .form-select{padding-right:1.6rem}
.bd-panel textarea.form-control{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.78em;white-space:pre;resize:vertical}
.bd-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:end;margin:.3rem 0}
.bd-row>.bd-field{flex:1 1 6rem}
.bd-note{margin:.2rem 0;font-size:.85em;opacity:.9}
.bd-warn{color:#b45309}
.bd-err{color:#b91c1c}
.bd-table{width:100%;border-collapse:collapse;font-size:.85em;table-layout:fixed}
.bd-table td,.bd-table th{text-align:left;padding:.12rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top;font-weight:400}
.bd-table th{font-weight:600}
.bd-canvas{display:block;max-width:none;background:rgba(128,128,128,.08);border-radius:.375rem;touch-action:none;user-select:none}
.bd-plot{width:100%;height:auto;display:block}
.bd-sel{border:1px dashed var(--line,#7a8796);border-radius:.375rem;padding:.3rem .45rem;margin:.3rem 0}
.bd-sel-head{display:flex;justify-content:space-between;align-items:center;gap:.4rem;font-weight:600}
.bd-x{border:0;background:none;color:inherit;padding:0 .2rem;line-height:1;opacity:.7}
.bd-x:hover{opacity:1;color:#b91c1c}
`;
const fx = (v) => short(v);   // one rounding only (4 significant digits): rounding to 5 first and then to 4 turned 0.42265 into 0.4227
const listText = (a) => [].concat(a).map((v) => String(Number(Number(v).toPrecision(10)))).join(', ');
const parseList = (s) => String(s).split(/[\s,;]+/).filter(Boolean).map(Number);
const cxText = (z) => (Math.abs(z[1]) < 1e-12 * Math.max(1, Math.abs(z[0])) ? fx(z[0]) : fx(z[0]) + (z[1] < 0 ? ' − ' : ' + ') + fx(Math.abs(z[1])) + 'j');
/** "-2+4j, -2-4j, -10" → [[−2, 4], [−2, −4], [−10, 0]]; null when a part cannot be read. */
export function parsePoles(text) {
  const out = [];
  for (const part of String(text).split(/[,;]+/).map((s) => s.replace(/\s+/g, '').replace(/−/g, '-')).filter(Boolean)) {
    let m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i.exec(part); if (m) { out.push([Number(m[1]), 0]); continue; }
    m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)?([+-](?:\d+\.?\d*|\.\d+)?(?:e[+-]?\d+)?)[ij]$/i.exec(part); if (!m) return null;
    const im = m[2] === '+' || m[2] === '-' ? Number(m[2] + '1') : Number(m[2]); out.push([Number(m[1] || 0), im]);
  }
  return out;
}

export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('bd-panel-css')) document.head.append(el('style', { id: 'bd-panel-css' }, CSS));
  const get = (k, def) => { try { const v = host.storage.get(k); return v === undefined || v === null ? def : v; } catch { return def; } };
  const put = (k, v) => { try { host.storage.set(k, v); } catch { /* storage is a convenience */ } };
  const tips = [];
  const tip = (node, text) => { node.setAttribute('aria-label', text); node.setAttribute('data-bs-toggle', 'tooltip'); node.setAttribute('data-bs-title', text); try { if (globalThis.bootstrap && globalThis.bootstrap.Tooltip) tips.push(new globalThis.bootstrap.Tooltip(node)); } catch { /* a page without Bootstrap's script */ } return node; };
  const btn = (key, onclick, attrs = {}, icon = null) => el('button', { type: 'button', className: 'btn btn-sm ' + (attrs.primary ? 'btn-primary' : 'btn-outline-secondary'), onclick, ...attrs, primary: null }, icon ? el('i', { className: 'bi ' + icon + ' me-1', 'aria-hidden': 'true' }) : null, t(key));
  const xBtn = (key, onclick, attrs = {}) => tip(el('button', { type: 'button', className: 'bd-x', onclick, ...attrs }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' })), t(key));
  const field = (label, input, wide = false) => el('label', { className: 'bd-field' + (wide ? ' bd-wide' : '') }, el('span', {}, label), input);
  const input = (attrs = {}) => el('input', { type: 'text', className: 'form-control form-control-sm', spellcheck: 'false', autocomplete: 'off', ...attrs });
  const select = (attrs, options) => el('select', { className: 'form-select form-select-sm', ...attrs }, options.map(([v, label]) => el('option', { value: v }, label)));
  const table = (rows, head = null) => el('table', { className: 'bd-table' }, head ? el('thead', {}, el('tr', {}, head.map((h) => el('th', {}, h)))) : null, el('tbody', {}, rows.map((r) => el('tr', { className: r.cls || '' }, (r.cells || r).map((c) => el('td', {}, c ?? ''))))));
  const note = (text, cls = '') => el('p', { className: 'bd-note ' + cls }, text);
  const fold = (id, open, ...kids) => el('details', { open, 'data-bd-sec': id }, el('summary', {}, el('span', {}, t('blockdiagram.sec.' + id)), el('i', { className: 'bi bi-chevron-right', 'aria-hidden': 'true' })), ...kids);
  const status = el('p', { className: 'bd-note', role: 'status' });
  const say = (text, bad = false) => { status.textContent = text || ''; status.className = 'bd-note' + (bad ? ' bd-err' : ''); };
  const problemText = (p) => { const key = 'blockdiagram.problem.' + p.code, s = t(key, p.vars || {}); return s === key ? p.text : s; };

  // ------------------------------------------------------------------ state
  let d = null;
  { const saved = get('diagram', null); if (saved) { const r = B.fromJSON(saved); if (r.ok && r.diagram.blocks.length) d = r.diagram; } if (!d) d = EXAMPLES.pid(); }
  let last = null, lastCtl = null, lastSig = null, lastFilter = null, lastCode = null, editor = null;
  const save = () => put('diagram', B.toJSON(d));
  const label = (b) => (b.type === 'gain' ? '× ' + b.params.k : b.type === 'constant' ? String(b.params.value) : b.type === 'sum' ? 'Σ ' + b.params.signs : b.type === 'inport' || b.type === 'outport' ? t('blockdiagram.block.' + b.type) + ' ' + b.params.name : t('blockdiagram.block.' + b.type));

  // ------------------------------------------------------------------ section 1: the diagram
  const exSel = select({ 'data-bd': 'example', 'aria-label': t('blockdiagram.example.label') }, EXAMPLE_IDS.map((id) => [id, t('blockdiagram.example.' + id)]));
  const addSel = el('select', { className: 'form-select form-select-sm', 'data-bd': 'add-type', 'aria-label': t('blockdiagram.add.label') }, B.GROUPS.map((g) => el('optgroup', { label: t('blockdiagram.group.' + g) }, B.BLOCK_TYPES.filter((k) => B.BLOCKS[k].group === g).map((k) => el('option', { value: k }, t('blockdiagram.block.' + k))))));
  const canvasHost = el('div'), hint = el('p', { className: 'bd-note', 'data-bd-out': 'hint' }, t('blockdiagram.hint.idle')), selBox = el('div'), probBox = el('div', { 'data-bd-out': 'problems' }), runOut = el('div', { 'data-bd-out': 'run' });
  const simIn = { tEnd: input({ 'data-bd': 'tEnd', inputmode: 'decimal' }), dt: input({ 'data-bd': 'dt', inputmode: 'decimal' }), solver: select({ 'data-bd': 'solver' }, ['rk4', 'rk45', 'euler'].map((s) => [s, t('blockdiagram.solver.' + s)])) };
  const syncSim = () => { simIn.tEnd.value = String(d.sim.tEnd); simIn.dt.value = String(d.sim.dt); simIn.solver.value = d.sim.solver; };
  for (const k of ['tEnd', 'dt']) simIn[k].onchange = () => { const v = Number(simIn[k].value); if (v > 0) { d.sim[k] = v; save(); } else simIn[k].value = String(d.sim[k]); };
  simIn.solver.onchange = () => { d.sim.solver = simIn.solver.value; save(); };
  const fileIn = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-bd': 'open-file' });
  fileIn.onchange = async () => { const f = fileIn.files && fileIn.files[0]; fileIn.value = ''; if (!f) return; const r = B.fromJSON(await f.text()); if (!r.ok) { say(problemText(r.problems[0]), true); return; } setDiagram(r.diagram); say(t('blockdiagram.opened', { name: f.name, n: r.diagram.blocks.length }) + (r.problems.length ? ' ' + r.problems.map(problemText).join(' ') : '')); };

  function showProblems(list) {
    const errs = list || [];
    probBox.replaceChildren(errs.length ? table(errs.map((p) => ({ cls: p.severity === 'error' ? 'bd-err' : 'bd-warn', cells: [t('blockdiagram.sev.' + (p.severity === 'error' ? 'error' : 'warning')), problemText(p)] }))) : '');
    if (host.problems) { try { host.problems.set(errs.map((p) => ({ code: p.code, part: p.id, severity: p.severity === 'error' ? 'error' : 'warning', text: problemText(p), about: [] }))); } catch { /* a build without Problems */ } }
  }
  function showSelection(sel) {
    selBox.replaceChildren();
    if (!sel) return;
    if (sel.wire) {
      selBox.append(el('div', { className: 'bd-sel', 'data-bd-sel': 'wire' }, el('div', { className: 'bd-sel-head' }, el('span', {}, t('blockdiagram.wire.title', { from: sel.wire.from, to: sel.wire.to, port: sel.wire.port + 1 })), xBtn('blockdiagram.wire.remove', () => { B.disconnect(d, sel.wire.to, sel.wire.port); changed('wire'); editor.select(null); showSelection(null); }, { 'data-bd-act': 'remove-wire' }))));
      return;
    }
    const b = d.blocks.find((x) => x.id === sel.block); if (!b) return;
    const T = B.BLOCKS[b.type], fields = T.params.map((p) => {
      let inp;
      if (p.kind === 'choice') { inp = select({ 'data-bd-param': p.k }, p.options.map((v) => [v, t('blockdiagram.fn.' + v)])); inp.value = b.params[p.k]; }
      else { inp = input({ 'data-bd-param': p.k, inputmode: p.kind === 'num' ? 'decimal' : 'text' }); inp.value = Array.isArray(b.params[p.k]) ? listText(b.params[p.k]) : String(b.params[p.k] ?? ''); }
      inp.onchange = () => {
        const s = inp.value.trim(), before = B.inputCount(b.type, b.params);
        b.params[p.k] = p.kind === 'num' ? (s === '' || !Number.isFinite(Number(s)) ? s : Number(s)) : p.kind === 'list' ? (parseList(s).every(Number.isFinite) && s ? parseList(s) : s) : s;
        const after = B.inputCount(b.type, b.params); if (after < before) d.wires = d.wires.filter((w) => !(w.to === b.id && w.port >= after));
        changed('param');
      };
      return field(t('blockdiagram.param.' + p.k) + (p.kind === 'list' ? ' ' + t('blockdiagram.param.list') : ''), inp, p.kind === 'list');
    });
    selBox.append(el('div', { className: 'bd-sel', 'data-bd-sel': 'block' },
      el('div', { className: 'bd-sel-head' }, el('span', {}, b.id + ' · ' + t('blockdiagram.block.' + b.type)), xBtn('blockdiagram.block.remove', () => { B.removeBlock(d, b.id); editor.select(null); showSelection(null); changed('block'); }, { 'data-bd-act': 'remove-block' })),
      note(t('blockdiagram.help.' + b.type)),
      fields.length ? el('div', { className: 'bd-grid' }, fields) : null,
      (b.type === 'tf' || b.type === 'dtf') ? el('div', { className: 'bd-row' }, btn('blockdiagram.ctl.fromBlock', () => { control({ num: listText(parseList(listText([].concat(b.params.num)))), den: listText([].concat(b.params.den)), Ts: b.type === 'dtf' ? Number(b.params.Ts) : 0, delay: 0 }); openSec('control'); }, { 'data-bd-act': 'to-control' }, 'bi-graph-up')) : null));
  }
  function changed(kind) {
    save(); if (editor) editor.draw();
    if (kind !== 'move') { const c = B.compile(d); showProblems(c.problems); lastCode = null; drawCode(); }
  }
  function setDiagram(next) {
    if (typeof next === 'string') { const r = B.fromJSON(next); if (!r.ok) return r; next = r.diagram; }
    d = next; last = null; save(); syncSim(); if (editor) { editor.select(null); } showSelection(null); runOut.replaceChildren(); changed('load'); fillSignalSources();
    return { ok: true, diagram: d };
  }
  function run() {
    const t0 = Date.now(); let r;
    try { r = B.simulate(d); } catch (err) { say(String((err && err.message) || err), true); return null; }
    last = r; showProblems(r.problems);
    if (!r.t) { runOut.replaceChildren(); say(t('blockdiagram.run.failed'), true); return r; }
    const shown = d.blocks.filter((b) => b.type === 'scope' || b.type === 'outport').map((b) => ({ id: b.id, name: b.type === 'scope' ? (b.params.label || b.id) : b.params.name, y: r.signals[b.id] })).filter((s) => s.y);
    const stairs = !B.kindOf(d).continuous;
    runOut.replaceChildren(
      shown.length ? plot({ series: shown.map((s) => (stairs ? stair(r.t, s.y, s.name) : { x: r.t, y: s.y, label: s.name })), xLabel: t('blockdiagram.axis.time'), yLabel: shown.length === 1 ? shown[0].name : '', title: shown.length === 1 ? shown[0].name : '' }) : note(t('blockdiagram.run.noscope'), 'bd-warn'),
      shown.length ? table(shown.map((s) => { const info = C.stepInfo(r.t, s.y); return [s.name, fx(s.y[s.y.length - 1]), fx(Math.min(...s.y)), fx(Math.max(...s.y)), Number.isFinite(info.overshoot) && info.overshoot > 0.05 && info.overshoot < 1000 ? fx(info.overshoot, 3) + ' %' : '–']; }), [t('blockdiagram.col.signal'), t('blockdiagram.col.final'), t('blockdiagram.col.min'), t('blockdiagram.col.max'), t('blockdiagram.col.overshoot')]) : null);
    say(r.ok ? t('blockdiagram.run.done', { steps: r.t.length - 1, dt: fx(r.dt), ms: Date.now() - t0 }) : t('blockdiagram.run.stopped'), !r.ok);
    fillSignalSources();
    return r;
  }
  const stair = (x, y, name) => { const sx = [], sy = []; for (let i = 0; i < x.length; i++) { if (i) { sx.push(x[i]); sy.push(y[i - 1]); } sx.push(x[i]); sy.push(y[i]); } return { x: sx, y: sy, label: name }; };
  const actionRow = el('div', { className: 'bd-row' }, (host.actions || []).map((a) => el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', 'data-bd-act': a.id, onclick: async () => { try { say(await a.run(d, label)); } catch (err) { say(String((err && err.message) || err), true); } } }, a.label)));
  const secDiagram = fold('diagram', true,
    el('div', { className: 'bd-row' }, field(t('blockdiagram.example.label'), exSel), btn('blockdiagram.example.load', () => { loadExample(exSel.value); }, { 'data-bd-act': 'load-example' })),
    canvasHost, hint, selBox,
    el('div', { className: 'bd-row' }, field(t('blockdiagram.add.label'), addSel), btn('blockdiagram.add.button', () => { const id = B.addBlock(d, addSel.value, {}, [20 + 10 * (d.blocks.length % 12), 150 + 12 * (d.blocks.length % 6)]); changed('block'); editor.select({ block: id }); showSelection({ block: id }); }, { 'data-bd-act': 'add' }, 'bi-plus-lg')),
    el('div', { className: 'bd-grid bd-grid3' }, field(t('blockdiagram.sim.tEnd'), simIn.tEnd), field(t('blockdiagram.sim.dt'), simIn.dt), field(t('blockdiagram.sim.solver'), simIn.solver)),
    el('div', { className: 'bd-row' }, btn('blockdiagram.run.button', () => run(), { 'data-bd-act': 'run', primary: true }, 'bi-play-fill'),
      btn('blockdiagram.save', () => { host.download((d.name || 'diagram') + '.blocks.json', B.toJSON(d), 'application/json'); say(t('blockdiagram.saved')); }, { 'data-bd-act': 'save' }, 'bi-download'),
      btn('blockdiagram.open', () => fileIn.click(), { 'data-bd-act': 'open' }, 'bi-folder2-open'), fileIn),
    probBox, runOut, actionRow);

  // ------------------------------------------------------------------ section 2: control design
  const ctl = { num: '1', den: '1, 6, 5, 0', Ts: 0, delay: 0, view: 'bode', ...get('control', {}) };
  const ctlIn = { num: input({ 'data-bd': 'ctl-num' }), den: input({ 'data-bd': 'ctl-den' }), Ts: input({ 'data-bd': 'ctl-Ts', inputmode: 'decimal' }), delay: input({ 'data-bd': 'ctl-delay', inputmode: 'decimal' }), view: select({ 'data-bd': 'ctl-view' }, ['bode', 'nyquist', 'rlocus', 'step'].map((v) => [v, t('blockdiagram.view.' + v)])) };
  const ctlOut = el('div', { 'data-bd-out': 'control' }), ctlPlot = el('div', { 'data-bd-out': 'control-plot' });
  for (const k of Object.keys(ctlIn)) ctlIn[k].onchange = () => { ctl[k] = k === 'Ts' || k === 'delay' ? Math.max(0, Number(ctlIn[k].value) || 0) : ctlIn[k].value; control(); };
  const plant = () => C.tf(parseList(ctl.num), parseList(ctl.den), Number(ctl.Ts) || 0, Number(ctl.Ts) ? 0 : Number(ctl.delay) || 0);
  function control(values) {
    if (values) Object.assign(ctl, values);
    put('control', ctl); for (const k of Object.keys(ctlIn)) ctlIn[k].value = String(ctl[k]);
    let g; try { g = plant(); } catch { lastCtl = null; ctlOut.replaceChildren(note(t('blockdiagram.ctl.bad'), 'bd-err')); ctlPlot.replaceChildren(); drawTune(); drawPlace(); drawC2d(); return null; }
    const P = C.poles(g), Z = C.zeros(g), m = C.margins(g), stable = C.isStable(g), dc = C.dcGain(g);
    lastCtl = { g, poles: P, zeros: Z, margins: m, stable, dcGain: dc };
    ctlOut.replaceChildren(table([
      [t('blockdiagram.ctl.kind'), g.Ts ? t('blockdiagram.ctl.discrete', { Ts: fx(g.Ts) }) : t('blockdiagram.ctl.continuous')],
      [t('blockdiagram.ctl.poles'), P.length ? P.map(cxText).join(' ; ') : '–'], [t('blockdiagram.ctl.zeros'), Z.length ? Z.map(cxText).join(' ; ') : '–'],
      [t('blockdiagram.ctl.dc'), fx(dc)], [t('blockdiagram.ctl.stable'), stable ? t('blockdiagram.yes') : t('blockdiagram.no')],
      [t('blockdiagram.ctl.gm'), Number.isFinite(m.gm) ? t('blockdiagram.ctl.gmValue', { gm: fx(m.gm), db: fx(m.gmDb, 4), w: fx(m.wPhase) }) : t('blockdiagram.ctl.none')],
      [t('blockdiagram.ctl.pm'), Number.isFinite(m.pm) ? t('blockdiagram.ctl.pmValue', { pm: fx(m.pm, 4), w: fx(m.wGain) }) : t('blockdiagram.ctl.none')],
    ]), note(t('blockdiagram.ctl.marginNote')));
    try { ctlPlot.replaceChildren(...controlPlots(g, P, Z, m)); } catch (err) { ctlPlot.replaceChildren(note(String((err && err.message) || err), 'bd-err')); }
    drawTune(); drawPlace(); drawC2d();
    return lastCtl;
  }
  function controlPlots(g, P, Z, m) {
    if (ctl.view === 'bode') { const b = C.bode(g); return [plot({ series: [{ x: b.w, y: b.magDb }], xLog: true, yLabel: t('blockdiagram.axis.db'), height: 150, yMin: -200, marks: Number.isFinite(m.wGain) ? [{ x: m.wGain, y: 0, shape: 'dot' }] : [] }), plot({ series: [{ x: b.w, y: b.phaseDeg }], xLog: true, xLabel: t('blockdiagram.axis.rad'), yLabel: t('blockdiagram.axis.deg'), height: 160, marks: Number.isFinite(m.wPhase) ? [{ x: m.wPhase, y: -180, shape: 'dot' }] : [] })]; }
    if (ctl.view === 'nyquist') { const n = C.nyquist(g), keep = n.re.map((re, i) => Math.hypot(re, n.im[i]) < 25); const re = n.re.filter((_, i) => keep[i]), im = n.im.filter((_, i) => keep[i]); return [plot({ series: [{ x: re, y: im, label: t('blockdiagram.ny.pos') }, { x: re, y: im.map((v) => -v), label: t('blockdiagram.ny.neg'), dash: 1 }], equal: true, height: 260, xLabel: t('blockdiagram.axis.re'), yLabel: t('blockdiagram.axis.im'), marks: [{ x: -1, y: 0, shape: 'x', label: '−1', color: '#d9534f' }] }), note(t('blockdiagram.ny.note'))]; }
    if (ctl.view === 'rlocus') {
      const rl = C.rootLocus(g), lim = 4 * Math.max(1, ...P.map((p) => Math.hypot(p[0], p[1])), ...Z.map((p) => Math.hypot(p[0], p[1])));
      const series = rl.branches.map((br) => { const pts = br.filter((q) => Math.hypot(q[0], q[1]) <= lim); return { x: pts.map((q) => q[0]), y: pts.map((q) => q[1]), color: '#2f7ed8' }; });
      if (g.Ts) { const th = Array.from({ length: 121 }, (_, i) => i * Math.PI / 60); series.push({ x: th.map(Math.cos), y: th.map(Math.sin), color: '#7a8796', dash: 2 }); }
      return [plot({ series, equal: true, height: 260, xLabel: t('blockdiagram.axis.re'), yLabel: t('blockdiagram.axis.im'), marks: [...P.map((p) => ({ x: p[0], y: p[1], shape: 'x' })), ...Z.map((p) => ({ x: p[0], y: p[1], shape: 'o' }))] }),
        table([[t('blockdiagram.rl.breakaway'), rl.breakaway.length ? rl.breakaway.map((b) => t('blockdiagram.rl.at', { s: fx(b.s), k: fx(b.k) })).join(' ; ') : '–'], [t('blockdiagram.rl.crossing'), rl.crossings.length ? rl.crossings.map((c) => t('blockdiagram.rl.cross', { k: fx(c.k), w: fx(c.w) })).join(' ; ') : t('blockdiagram.ctl.none')], [t('blockdiagram.rl.centroid'), Number.isFinite(rl.centroid) ? fx(rl.centroid) + ' · ' + rl.asymptoteAngles.map((a) => fx(a) + '°').join(', ') : '–']]), note(t('blockdiagram.rl.note'))];
    }
    if (!C.isProper(g)) return [note(t('blockdiagram.step.improper'), 'bd-warn')];
    const s = C.stepResponse(g), info = C.stepInfo(s.t, s.y, { final: Number.isFinite(C.dcGain(g)) && C.isStable(g) ? C.dcGain(g) : undefined });
    return [plot({ series: [g.Ts ? stair(s.t, s.y) : { x: s.t, y: s.y }], xLabel: t('blockdiagram.axis.time'), yLabel: t('blockdiagram.view.step') }), table([[t('blockdiagram.step.rise'), fx(info.riseTime) + ' s'], [t('blockdiagram.step.overshoot'), fx(info.overshoot, 4) + ' %'], [t('blockdiagram.step.settle'), fx(info.settlingTime) + ' s'], [t('blockdiagram.step.final'), fx(info.final)]])];
  }
  // PID tuning
  const tuneV = { method: 'ultimate', kind: 'PID', K: 1, T: 1, L: 0.2, ...get('tune', {}) }, tuneOut = el('div', { 'data-bd-out': 'tune' }), tuneFields = el('div', { className: 'bd-grid bd-grid3' });
  const tuneIn = { method: select({ 'data-bd': 'tune-method' }, ['ultimate', 'reaction', 'simc'].map((v) => [v, t('blockdiagram.tune.' + v)])), kind: select({ 'data-bd': 'tune-kind' }, ['P', 'PI', 'PID'].map((v) => [v, v])), K: input({ 'data-bd': 'tune-K' }), T: input({ 'data-bd': 'tune-T' }), L: input({ 'data-bd': 'tune-L' }) };
  for (const k of Object.keys(tuneIn)) tuneIn[k].onchange = () => { tuneV[k] = k === 'method' || k === 'kind' ? tuneIn[k].value : Number(tuneIn[k].value); tune(); };
  let lastTune = null;
  function tune(values) { if (values) Object.assign(tuneV, values); put('tune', tuneV); return drawTune(); }
  function drawTune() {
    for (const k of Object.keys(tuneIn)) tuneIn[k].value = String(tuneV[k]);
    tuneFields.replaceChildren(...(tuneV.method === 'ultimate' ? [] : [field(t('blockdiagram.tune.K'), tuneIn.K), field(t('blockdiagram.tune.T'), tuneIn.T), field(t('blockdiagram.tune.L'), tuneIn.L)]));
    lastTune = null;
    if (!lastCtl) { tuneOut.replaceChildren(); return null; }
    let k = null, rows = [], why = '';
    if (tuneV.method === 'ultimate') {
      const u = lastCtl.g.Ts ? null : C.ultimate(lastCtl.g);
      if (!u) why = lastCtl.g.Ts ? t('blockdiagram.tune.needContinuous') : t('blockdiagram.tune.noUltimate');
      else { k = C.znUltimate(u.Ku, u.Tu, tuneV.kind); rows = [[t('blockdiagram.tune.Ku'), fx(u.Ku)], [t('blockdiagram.tune.Tu'), fx(u.Tu) + ' s']]; }
    } else if (!(tuneV.K !== 0 && tuneV.T > 0 && tuneV.L > 0)) why = t('blockdiagram.tune.needKTL');
    else k = tuneV.method === 'reaction' ? C.znReaction(tuneV.K, tuneV.T, tuneV.L, tuneV.kind) : C.simc(tuneV.K, tuneV.T, tuneV.L);
    if (!k) { tuneOut.replaceChildren(note(why, 'bd-warn')); return null; }
    const Ki = Number.isFinite(k.Ti) ? k.Kp / k.Ti : 0, Kd = k.Kp * k.Td; lastTune = { ...k, Ki, Kd };
    rows.push(['Kp', fx(k.Kp)], ['Ti', Number.isFinite(k.Ti) ? fx(k.Ti) + ' s' : '–'], ['Td', k.Td ? fx(k.Td) + ' s' : '–'], ['Ki = Kp / Ti', fx(Ki)], ['Kd = Kp · Td', fx(Kd)]);
    const g = lastCtl.g; let extra = null;
    if (!g.Ts && !g.delay) { try { const cl = C.feedback(C.series(C.pidTf(k), g)); if (C.isProper(cl)) { const s = C.stepResponse(cl), info = C.stepInfo(s.t, s.y, { final: 1 }); lastTune.overshoot = info.overshoot; lastTune.stable = C.isStable(cl); rows.push([t('blockdiagram.tune.loop'), lastTune.stable ? t('blockdiagram.tune.loopValue', { os: fx(info.overshoot, 3), ts: fx(info.settlingTime) }) : t('blockdiagram.tune.unstable')]); extra = plot({ series: [{ x: s.t, y: s.y }], xLabel: t('blockdiagram.axis.time'), yLabel: t('blockdiagram.tune.loopAxis'), height: 150 }); } } catch { /* no closed form: the table stands without it */ } }
    tuneOut.replaceChildren(table(rows), extra, note(t('blockdiagram.tune.note.' + tuneV.method)),
      el('div', { className: 'bd-row' }, btn('blockdiagram.tune.build', () => { buildLoop(); }, { 'data-bd-act': 'build-loop' }, 'bi-diagram-3')));
    return lastTune;
  }
  function buildLoop() {
    if (!lastCtl || !lastTune || lastCtl.g.Ts) { say(t('blockdiagram.tune.needContinuous'), true); return null; }
    const g = lastCtl.g, n = B.newDiagram('tuned_loop'); let prev = 'ctl', x = 320;
    B.addBlock(n, 'step', { time: 0, before: 0, after: 1 }, [20, 60], 'ref'); B.addBlock(n, 'sum', { signs: '+-' }, [120, 60], 'err');
    B.addBlock(n, 'pid', { Kp: lastTune.Kp, Ki: lastTune.Ki, Kd: lastTune.Kd, N: 100 }, [220, 60], 'ctl'); B.addBlock(n, 'tf', { num: g.num.slice(), den: g.den.slice() }, [x, 60], 'plant');
    B.connect(n, 'ref', 'err', 0); B.connect(n, 'err', 'ctl'); B.connect(n, 'ctl', 'plant'); prev = 'plant';
    if (g.delay) { x += 100; B.addBlock(n, 'delay', { T: g.delay, initial: 0 }, [x, 60], 'dead'); B.connect(n, 'plant', 'dead'); prev = 'dead'; }
    B.addBlock(n, 'scope', { label: 'y' }, [x + 110, 60], 'y'); B.connect(n, prev, 'y'); B.connect(n, prev, 'err', 1);
    const s = C.stepResponse(g.delay ? C.tf(g.num, g.den) : g), tEnd = Math.max(1, Number((3 * s.t[s.t.length - 1] / 7 * 4 + 6 * (g.delay || 0)).toPrecision(2)));
    n.sim = { tEnd, dt: Number((tEnd / 4000).toPrecision(1)), solver: 'rk4' };
    setDiagram(n); openSec('diagram'); return run();
  }
  // pole placement
  const placeIn = input({ 'data-bd': 'place-poles', placeholder: '-2+4j, -2-4j, -10' }), placeOut = el('div', { 'data-bd-out': 'place' }); placeIn.value = get('place', '');
  placeIn.onchange = () => place(placeIn.value);
  let lastPlace = null;
  function place(text) { if (text !== undefined) { placeIn.value = text; put('place', text); } return drawPlace(); }
  function drawPlace() {
    lastPlace = null; const text = placeIn.value.trim();
    if (!lastCtl || !text) { placeOut.replaceChildren(); return null; }
    const g = lastCtl.g, want = parsePoles(text);
    if (!C.isProper(g) || C.order(g) < 1) { placeOut.replaceChildren(note(t('blockdiagram.place.needProper'), 'bd-warn')); return null; }
    if (!want) { placeOut.replaceChildren(note(t('blockdiagram.place.badText'), 'bd-err')); return null; }
    const ss = C.tf2ss(g), r = C.acker(ss.A, ss.B, want);
    if (!r.ok) { placeOut.replaceChildren(note(r.why === 'count' ? t('blockdiagram.place.count', { n: ss.A.length, got: want.length }) : t('blockdiagram.place.uncontrollable'), 'bd-err')); return null; }
    if (!r.K.every(Number.isFinite) || r.poly.some((v) => !Number.isFinite(v))) { placeOut.replaceChildren(note(t('blockdiagram.place.badText'), 'bd-err')); return null; }
    const Acl = ss.A.map((row, i) => row.map((v, j) => v - ss.B[i][0] * r.K[j])), got = C.eig(Acl); lastPlace = { K: r.K, A: ss.A, B: ss.B, C: ss.C, D: ss.D, closedPoles: got };
    const mat = (M) => M.map((row) => row.map((v) => fx(v)).join('  ')).join('\n');
    placeOut.replaceChildren(table([['K', r.K.map((v) => fx(v, 6)).join(' , ')], [t('blockdiagram.place.closed'), got.map(cxText).join(' ; ')]]), note(t('blockdiagram.place.form')),
      el('textarea', { className: 'form-control', rows: Math.min(8, ss.A.length + 4), readonly: true, 'aria-label': t('blockdiagram.place.matrices') }, 'A =\n' + mat(ss.A) + '\nB = ' + ss.B.map((r2) => fx(r2[0])).join('  ') + '\nC = ' + ss.C[0].map((v) => fx(v)).join('  ') + '\nD = ' + fx(ss.D[0][0])));
    return lastPlace;
  }
  // continuous to discrete
  const c2dV = { Ts: 0.1, method: 'zoh', ...get('c2d', {}) }, c2dIn = { Ts: input({ 'data-bd': 'c2d-Ts', inputmode: 'decimal' }), method: select({ 'data-bd': 'c2d-method' }, ['zoh', 'tustin'].map((v) => [v, t('blockdiagram.c2d.' + v)])) }, c2dOut = el('div', { 'data-bd-out': 'c2d' });
  for (const k of Object.keys(c2dIn)) c2dIn[k].onchange = () => { c2dV[k] = k === 'Ts' ? Number(c2dIn[k].value) : c2dIn[k].value; discretize(); };
  let lastC2d = null;
  function discretize(values) { if (values) Object.assign(c2dV, values); put('c2d', c2dV); return drawC2d(); }
  function drawC2d() {
    c2dIn.Ts.value = String(c2dV.Ts); c2dIn.method.value = c2dV.method; lastC2d = null;
    if (!lastCtl) { c2dOut.replaceChildren(); return null; }
    const g = lastCtl.g;
    if (g.Ts || g.delay || !C.isProper(g) || !(c2dV.Ts > 0)) { c2dOut.replaceChildren(note(g.Ts ? t('blockdiagram.c2d.already') : g.delay ? t('blockdiagram.c2d.delay') : !(c2dV.Ts > 0) ? t('blockdiagram.c2d.needTs') : t('blockdiagram.step.improper'), 'bd-warn')); return null; }
    try { lastC2d = C.c2d(g, c2dV.Ts, c2dV.method); } catch (err) { c2dOut.replaceChildren(note(String((err && err.message) || err), 'bd-err')); return null; }
    const z = lastC2d;
    c2dOut.replaceChildren(table([[t('blockdiagram.c2d.num'), listText(z.num)], [t('blockdiagram.c2d.den'), listText(z.den)], [t('blockdiagram.ctl.poles'), C.poles(z).map(cxText).join(' ; ')]]),
      el('div', { className: 'bd-row' }, btn('blockdiagram.c2d.add', () => { const id = B.addBlock(d, 'dtf', { num: z.num.slice(), den: z.den.slice(), Ts: z.Ts }, [20, 170 + 14 * (d.blocks.length % 5)]); changed('block'); editor.select({ block: id }); showSelection({ block: id }); openSec('diagram'); say(t('blockdiagram.c2d.added', { id })); }, { 'data-bd-act': 'c2d-add' }, 'bi-plus-lg'),
        btn('blockdiagram.c2d.use', () => control({ num: listText(z.num), den: listText(z.den), Ts: z.Ts, delay: 0 }), { 'data-bd-act': 'c2d-use' })));
    return lastC2d;
  }
  const secControl = fold('control', false,
    note(t('blockdiagram.ctl.intro')),
    el('div', { className: 'bd-grid' }, field(t('blockdiagram.ctl.num'), ctlIn.num, true), field(t('blockdiagram.ctl.den'), ctlIn.den, true), field(t('blockdiagram.ctl.Ts'), ctlIn.Ts), field(t('blockdiagram.ctl.delay'), ctlIn.delay)),
    ctlOut, field(t('blockdiagram.view.label'), ctlIn.view), ctlPlot,
    el('h4', {}, t('blockdiagram.tune.title')), el('div', { className: 'bd-grid' }, field(t('blockdiagram.tune.method'), tuneIn.method), field(t('blockdiagram.tune.kind'), tuneIn.kind)), tuneFields, tuneOut,
    el('h4', {}, t('blockdiagram.place.title')), field(t('blockdiagram.place.poles'), placeIn), placeOut,
    el('h4', {}, t('blockdiagram.c2d.title')), el('div', { className: 'bd-grid' }, field(t('blockdiagram.c2d.Ts'), c2dIn.Ts), field(t('blockdiagram.c2d.method'), c2dIn.method)), c2dOut);

  // ------------------------------------------------------------------ section 3: signals and filters
  const sig = { source: 'test', fs: 1000, n: 1000, f1: 50, a1: 1, f2: 180, a2: 0.3, window: 'hann', ...get('signal', {}) };
  const flt = { method: 'butterworth', type: 'lowpass', order: 4, taps: 51, f1: 100, f2: 200, ripple: 1, window: 'hamming', ...get('filter', {}) };
  const sigIn = { source: select({ 'data-bd': 'sig-source' }, [['test', t('blockdiagram.sig.test')]]), window: select({ 'data-bd': 'sig-window' }, D.WINDOWS.filter((w) => w !== 'kaiser').map((w) => [w, t('blockdiagram.window.' + w)])) };
  for (const k of ['fs', 'n', 'f1', 'a1', 'f2', 'a2']) sigIn[k] = input({ 'data-bd': 'sig-' + k, inputmode: 'decimal' });
  const fltIn = { method: select({ 'data-bd': 'flt-method' }, ['butterworth', 'chebyshev1', 'fir'].map((v) => [v, t('blockdiagram.flt.' + v)])), type: select({ 'data-bd': 'flt-type' }, ['lowpass', 'highpass', 'bandpass', 'bandstop'].map((v) => [v, t('blockdiagram.flt.' + v)])), window: select({ 'data-bd': 'flt-window' }, D.WINDOWS.filter((w) => w !== 'flattop').map((w) => [w, t('blockdiagram.window.' + w)])) };
  for (const k of ['order', 'taps', 'f1', 'f2', 'ripple']) fltIn[k] = input({ 'data-bd': 'flt-' + k, inputmode: 'decimal' });
  const sigTest = el('div', { className: 'bd-grid bd-grid3' }), sigOut = el('div', { 'data-bd-out': 'signal' }), fltFields = el('div', { className: 'bd-grid bd-grid3' }), fltOut = el('div', { 'data-bd-out': 'filter' });
  for (const k of Object.keys(sigIn)) sigIn[k].onchange = () => { sig[k] = k === 'source' || k === 'window' ? sigIn[k].value : Number(sigIn[k].value); signal(); };
  for (const k of Object.keys(fltIn)) fltIn[k].onchange = () => { flt[k] = ['method', 'type', 'window'].includes(k) ? fltIn[k].value : Number(fltIn[k].value); filter(); };
  function fillSignalSources() {
    const opts = [['test', t('blockdiagram.sig.test')]];
    if (last && last.t && last.t.length > 8) for (const b of d.blocks) if ((b.type === 'scope' || b.type === 'outport') && last.signals[b.id]) opts.push(['run:' + b.id, t('blockdiagram.sig.fromRun', { name: b.type === 'scope' ? (b.params.label || b.id) : b.params.name })]);
    sigIn.source.replaceChildren(...opts.map(([v, l]) => el('option', { value: v }, l)));
    if (!opts.some(([v]) => v === sig.source)) sig.source = 'test'; sigIn.source.value = sig.source;
  }
  function samples() {
    if (sig.source.startsWith('run:') && last && last.signals[sig.source.slice(4)]) return { x: last.signals[sig.source.slice(4)], fs: 1 / last.dt };
    const n = Math.max(8, Math.min(65536, Math.round(sig.n) || 1024)), fs = sig.fs > 0 ? sig.fs : 1000;
    return { x: Array.from({ length: n }, (_, i) => sig.a1 * Math.sin(2 * Math.PI * sig.f1 * i / fs) + sig.a2 * Math.sin(2 * Math.PI * sig.f2 * i / fs)), fs };
  }
  function signal(values) {
    if (values) Object.assign(sig, values); put('signal', sig); fillSignalSources();
    for (const k of Object.keys(sigIn)) if (k !== 'source') sigIn[k].value = String(sig[k]);
    sigTest.hidden = sig.source !== 'test';
    const s = samples(), sp = D.spectrum(s.x, s.fs, { window: sig.window });
    const peaks = []; for (let i = 1; i < sp.amp.length - 1; i++) if (sp.amp[i] > sp.amp[i - 1] && sp.amp[i] >= sp.amp[i + 1]) peaks.push(i); peaks.sort((a, b) => sp.amp[b] - sp.amp[a]);
    const top = peaks.slice(0, 4).filter((i) => sp.amp[i] > 1e-6 * sp.amp[peaks[0]]);
    lastSig = { ...s, spectrum: sp, peaks: top.map((i) => ({ f: sp.f[i], amp: sp.amp[i] })) };
    sigOut.replaceChildren(
      plot({ series: [{ x: sp.f, y: sp.db.map((v) => Math.max(v, -160)) }], xLabel: t('blockdiagram.axis.hz'), yLabel: t('blockdiagram.axis.ampDb'), height: 170 }),
      table([[t('blockdiagram.sig.points'), String(s.x.length)], [t('blockdiagram.sig.df'), fx(sp.df) + ' Hz'], [t('blockdiagram.sig.enbw'), fx(sp.enbw, 5)], [t('blockdiagram.sig.cg'), fx(sp.coherentGain, 5)]]),
      top.length ? table(top.map((i) => [fx(sp.f[i]) + ' Hz', fx(sp.amp[i], 4)]), [t('blockdiagram.sig.peakF'), t('blockdiagram.sig.peakA')]) : null,
      note(t('blockdiagram.sig.note')));
    filter();
    return lastSig;
  }
  function filter(values) {
    if (values) Object.assign(flt, values); put('filter', flt);
    for (const k of Object.keys(fltIn)) fltIn[k].value = String(flt[k]);
    const fir = flt.method === 'fir', band = flt.type === 'bandpass' || flt.type === 'bandstop', fs = (lastSig && lastSig.fs) || sig.fs;
    fltFields.replaceChildren(...[fir ? field(t('blockdiagram.flt.taps'), fltIn.taps) : field(t('blockdiagram.flt.order'), fltIn.order), field(t(band ? 'blockdiagram.flt.f1band' : 'blockdiagram.flt.f1'), fltIn.f1), band ? field(t('blockdiagram.flt.f2'), fltIn.f2) : null, flt.method === 'chebyshev1' ? field(t('blockdiagram.flt.ripple'), fltIn.ripple) : null, fir ? field(t('blockdiagram.flt.window'), fltIn.window) : null].filter(Boolean));
    const f = fir ? D.firDesign({ type: flt.type, taps: flt.taps, fs, f1: flt.f1, f2: flt.f2, window: flt.window }) : D.iirDesign({ family: flt.method, type: flt.type, order: flt.order, fs, f1: flt.f1, f2: flt.f2, rippleDb: flt.ripple });
    if (!f.ok) { lastFilter = null; fltOut.replaceChildren(note(t('blockdiagram.flt.bad.' + f.problems[f.problems.length - 1], { nyq: fx(fs / 2) }), 'bd-err')); return null; }
    const H = D.freqz(f.b, f.a, 400, fs), y = lastSig ? (f.sos ? D.sosFilter(f.sos, lastSig.x) : D.filter(f.b, f.a, lastSig.x)) : null, sp2 = y ? D.spectrum(y, fs, { window: sig.window }) : null;
    lastFilter = { ...f, fs, response: H, filtered: y, spectrum: sp2 };
    fltOut.replaceChildren(
      plot({ series: [{ x: H.f, y: H.db.map((v) => Math.max(v, -140)) }], xLabel: t('blockdiagram.axis.hz'), yLabel: t('blockdiagram.axis.gainDb'), height: 170, marks: [{ x: flt.f1, y: D.freqz(f.b, f.a, [flt.f1], fs).db[0], shape: 'dot' }] }),
      table([[t('blockdiagram.flt.at', { f: fx(flt.f1) }), fx(D.freqz(f.b, f.a, [flt.f1], fs).db[0], 4) + ' dB'], [t('blockdiagram.flt.count'), fir ? t('blockdiagram.flt.countFir', { n: f.b.length }) : t('blockdiagram.flt.countIir', { n: f.a.length - 1, s: f.sos.length })], f.problems.includes('odd') ? { cls: 'bd-warn', cells: ['', t('blockdiagram.flt.odd')] } : null].filter(Boolean)),
      sp2 ? plot({ series: [{ x: lastSig.spectrum.f, y: lastSig.spectrum.db.map((v) => Math.max(v, -160)), label: t('blockdiagram.flt.before') }, { x: sp2.f, y: sp2.db.map((v) => Math.max(v, -160)), label: t('blockdiagram.flt.after') }], xLabel: t('blockdiagram.axis.hz'), yLabel: t('blockdiagram.axis.ampDb'), height: 170 }) : null,
      field(t('blockdiagram.flt.coefB'), el('textarea', { className: 'form-control', rows: 2, readonly: true, 'data-bd-out': 'coef-b' }, listText(f.b)), true),
      fir ? null : field(t('blockdiagram.flt.coefA'), el('textarea', { className: 'form-control', rows: 2, readonly: true, 'data-bd-out': 'coef-a' }, listText(f.a)), true),
      el('div', { className: 'bd-row' }, btn('blockdiagram.flt.add', () => { const id = B.addBlock(d, 'dtf', { num: f.b.slice(), den: fir ? [1, ...new Array(f.b.length - 1).fill(0)] : f.a.slice(), Ts: 1 / fs }, [20, 170 + 14 * (d.blocks.length % 5)]); changed('block'); editor.select({ block: id }); showSelection({ block: id }); openSec('diagram'); say(t('blockdiagram.c2d.added', { id })); }, { 'data-bd-act': 'flt-add' }, 'bi-plus-lg')));
    return lastFilter;
  }
  for (const k of ['fs', 'n', 'f1', 'a1', 'f2', 'a2']) sigTest.append(field(t('blockdiagram.sig.' + k), sigIn[k]));
  const secSignal = fold('signal', false, note(t('blockdiagram.sig.intro')),
    el('div', { className: 'bd-grid' }, field(t('blockdiagram.sig.source'), sigIn.source), field(t('blockdiagram.sig.window'), sigIn.window)), sigTest, sigOut,
    el('h4', {}, t('blockdiagram.flt.title')), el('div', { className: 'bd-grid' }, field(t('blockdiagram.flt.method'), fltIn.method), field(t('blockdiagram.flt.type'), fltIn.type)), fltFields, fltOut);

  // ------------------------------------------------------------------ section 4: C code
  const codeOut = el('div', { 'data-bd-out': 'code' });
  const CHECK_STEPS = 200;
  function code() {
    const g = G.generateC(d); lastCode = g; drawCode(); return g;
  }
  function checkProgram(g) {
    const Ts = g.Ts, inputs = {}; for (const n of g.inputs) { const b = d.blocks.find((x) => x.type === 'inport' && x.params.name === n); inputs[n] = new Array(CHECK_STEPS).fill(Number(b && b.params.value) || 0); }
    const r = B.simulate(d, { tEnd: (CHECK_STEPS - 1) * Ts, dt: Ts, inputs }); if (!r.ok) return null;
    const expected = {}; for (const o of g.outputs) expected[o.name] = r.signals[o.block];
    return G.harness(g, { steps: CHECK_STEPS, inputs, expected, tol: 1e-9 });
  }
  function drawCode() {
    const g = lastCode;
    if (!g) { codeOut.replaceChildren(note(t('blockdiagram.code.press'))); return; }
    if (!g.ok) { codeOut.replaceChildren(table(g.problems.map((p) => ({ cls: 'bd-err', cells: [t('blockdiagram.sev.error'), problemText(p)] }))), note(t('blockdiagram.code.onlyDiscrete'), 'bd-warn')); return; }
    const cmd = `cc -std=c99 -ffp-contract=off ${g.name}.c ${g.name}_check.c -lm -o ${g.name}_check`;
    codeOut.replaceChildren(
      table([[t('blockdiagram.code.Ts'), fx(g.Ts) + ' s'], [t('blockdiagram.code.inputs'), g.inputs.join(', ') || '–'], [t('blockdiagram.code.outputs'), g.outputs.map((o) => o.name).join(', ')], [t('blockdiagram.code.lines'), String(g.source.split('\n').length + g.header.split('\n').length)]]),
      field(g.name + '.c', el('textarea', { className: 'form-control', rows: 12, readonly: true, 'data-bd-out': 'code-c' }, g.source), true),
      field(g.name + '.h', el('textarea', { className: 'form-control', rows: 6, readonly: true, 'data-bd-out': 'code-h' }, g.header), true),
      el('div', { className: 'bd-row' },
        btn('blockdiagram.code.saveC', () => { host.download(g.name + '.c', g.source, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: g.name + '.c' })); }, { 'data-bd-act': 'save-c' }, 'bi-download'),
        btn('blockdiagram.code.saveH', () => { host.download(g.name + '.h', g.header, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: g.name + '.h' })); }, { 'data-bd-act': 'save-h' }, 'bi-download'),
        btn('blockdiagram.code.saveCheck', () => { const text = checkProgram(g); if (!text) { say(t('blockdiagram.run.failed'), true); return; } host.download(g.name + '_check.c', text, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: g.name + '_check.c' })); }, { 'data-bd-act': 'save-check' }, 'bi-download')),
      note(t('blockdiagram.code.check', { n: CHECK_STEPS })), field(t('blockdiagram.code.command'), el('textarea', { className: 'form-control', rows: 2, readonly: true }, cmd), true),
      note(t('blockdiagram.code.noCompiler'), 'bd-warn'), note(t('blockdiagram.code.limits')));
  }
  const secCode = fold('code', false, note(t('blockdiagram.code.intro')), el('div', { className: 'bd-row' }, btn('blockdiagram.code.make', () => code(), { 'data-bd-act': 'make-code', primary: true }, 'bi-code-slash')), codeOut);

  // ------------------------------------------------------------------ mount
  // ---- 0.12 EC.14.2: three more sections (state machine, fixed-point code, run on a target), each re-drawn on its own
  const exts = {};
  const mountExt = (id, make) => {
    const body = el('div', { 'data-bd-ext': id }); const det = fold(id, false, body);
    const X = { el, t, btn, field, input, select, table, note, say, host, put, get, xBtn, tip, problemText, diagram: () => d, open: (k) => { (secs[k] || det).open = true; }, redraw: () => { const r = exts[id]; if (r) body.replaceChildren(...r.render()); } };
    const part = make(X); exts[id] = part; body.replaceChildren(...part.render()); return { det, part };
  };
  const chartX = mountExt('chart', (X) => chartSection(X));
  const fixedX = mountExt('fixed', (X) => fixedSection(X));
  const targetX = mountExt('target', (X) => targetSection(X, chartX.part.api, fixedX.part.api));
  const secs = { diagram: secDiagram, control: secControl, signal: secSignal, code: secCode, chart: chartX.det, fixed: fixedX.det, target: targetX.det };
  const openSec = (id) => { secs[id].open = true; };
  root.replaceChildren(el('div', { className: 'bd-panel' }, note(t('blockdiagram.notice'), 'bd-warn'), ...(host.notes || []).map((n) => note(n)), secDiagram, secControl, secSignal, secCode, chartX.det, fixedX.det, targetX.det, status));
  editor = mountEditor(canvasHost, { t, diagram: () => d, label, changed, selected: showSelection, pending: (from) => { hint.textContent = from ? t('blockdiagram.hint.wire', { from }) : t('blockdiagram.hint.idle'); } });
  function loadExample(id) { if (!EXAMPLES[id]) return null; exSel.value = id; setDiagram(EXAMPLES[id]()); return run(); }
  syncSim(); showProblems(B.compile(d).problems); fillSignalSources(); drawCode(); control(); signal(); run();
  return {
    diagram: () => d, setDiagram, loadExample, run, result: () => last, control, controlResult: () => lastCtl, tune, tuneResult: () => lastTune, buildLoop, place, placeResult: () => lastPlace,
    chart: chartX.part.api, fixed: fixedX.part.api, target: targetX.part.api,
    discretize, signal, filter, code, checkProgram: () => (lastCode && lastCode.ok ? checkProgram(lastCode) : null), open: openSec, select: (s) => { editor.select(s); showSelection(s); },
    unmount() { for (const x of tips) { try { x.dispose(); } catch { /* gone with the page */ } } if (host.problems) { try { host.problems.set([]); } catch { /* */ } } document.getElementById('bd-panel-css')?.remove(); },
  };
}
