/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Robot cells panel (0.12 EC.19), the same in every host. The only file of lib/robotcell that touches a page, and only inside
 * mountPanel(). Text is always set as text, never as HTML.
 *
 * mountPanel(root, host) → { cell(), program(), setProgram(text), loadSample(), loadUrdf(urdfText, files), addBox(o), removeObstacle(name), analyze(), analysis(),
 *                            scrub(seconds), runPlc(), plcResult(), exportFile(id), status(), unmount() }
 * host = { t(key, vars), storage: {get(k), set(k, v)}, download(name, text, type), problems?: {set(list)}, notes?: [text] }
 */
import { loadCell, Cell } from './cell.js';
import { parseProgram, analyzeProgram } from './program.js';
import { signalWiring, signalCsv, makePlc, runWithPlc } from './plcio.js';
import { FORMATS, exportProgram } from './offline.js';
import { sampleCell, SAMPLE_PROGRAM, SAMPLE_COLLIDING, SAMPLE_PLC } from './sample.js';
import { box, transformed, bounds } from './geom.js';

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
const CSS = `
.robotcell-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.6rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.robotcell-panel p{white-space:normal;margin:.2rem 0}
.robotcell-panel details{border:1px solid var(--line,#7a8796);border-radius:4px;padding:.3rem .5rem}
.robotcell-panel summary{cursor:pointer;font-weight:600;list-style:none;display:flex;justify-content:space-between;align-items:center;gap:.5rem}
.robotcell-panel summary::-webkit-details-marker{display:none}
.robotcell-panel summary .bi{transition:transform .12s}
.robotcell-panel details[open]>summary .bi{transform:rotate(90deg)}
.robotcell-panel input,.robotcell-panel select,.robotcell-panel textarea{background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:3px;padding:.15rem .3rem;box-sizing:border-box;max-width:100%;font-size:inherit}
.robotcell-panel textarea{width:100%;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92em;resize:vertical;white-space:pre;overflow:auto}
.robotcell-row{display:flex;flex-wrap:wrap;gap:.35rem;margin:.3rem 0;align-items:center}
.robotcell-note{margin:.2rem 0;font-size:.85em;opacity:.9}
.robotcell-warn{color:#b45309}.robotcell-err{color:#b91c1c}.robotcell-ok{color:#15803d}
.robotcell-scroll{overflow-x:auto;max-width:100%}
.robotcell-table{border-collapse:collapse;font-size:.85em;width:100%}
.robotcell-table td,.robotcell-table th{text-align:left;padding:.12rem .25rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:middle;white-space:nowrap}
.robotcell-table tr[data-bad] td{color:#b91c1c}.robotcell-table tr[data-warn] td{color:#b45309}
.robotcell-x{border:0;background:none;color:inherit;opacity:.7;padding:0 .2rem;line-height:1;cursor:pointer}
.robotcell-views{display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:.4rem}
.robotcell-pic{width:100%;height:auto;max-height:22rem;background:#fff;color:#111;border-radius:4px;border:1px solid rgba(128,128,128,.4)}
.robotcell-pre{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.82em;white-space:pre-wrap;background:rgba(128,128,128,.12);border-radius:4px;padding:.3rem .4rem;margin:.2rem 0}
.robotcell-val{font-variant-numeric:tabular-nums;font-weight:600}
.robotcell-num{width:5rem}
`;
const KIND_FILL = { robot: '#5b7ea6', cell: '#6f9a6f', tool: '#d9902f' };

/** The cell at coordinates q as two flat views: side (x to the right, z up) and top (x to the right, y up). */
export function scenePictures(cell, q, hitOwners, extent) {
  const T = cell.poses(q), meshes = cell.pieces.map((p, i) => ({ p, m: transformed(p.bvh.mesh, T[i]) }));
  const views = [['side', (v) => [v[0], v[2]], (v) => v[1]], ['top', (v) => [v[0], v[1]], (v) => v[2]]];
  return views.map(([id, proj, depth]) => {
    const e = extent[id], pad = 0.05, w = e.max[0] - e.min[0] + 2 * pad, h = e.max[1] - e.min[1] + 2 * pad;
    const svg = sv('svg', { viewBox: `${e.min[0] - pad} ${-(e.max[1] + pad)} ${w} ${h}`, class: 'robotcell-pic', role: 'img', 'data-robotcell-view': id, preserveAspectRatio: 'xMidYMid meet' });
    svg.append(sv('line', { x1: e.min[0] - pad, y1: 0, x2: e.max[0] + pad, y2: 0, stroke: '#9aa5b1', 'stroke-width': 0.004, 'stroke-dasharray': '0.02 0.02' }));
    const tris = [];
    for (const { p, m } of meshes) for (const t of m.tri) { const a = m.pos[t[0]], b = m.pos[t[1]], c = m.pos[t[2]]; tris.push({ owner: p.owner, kind: p.kind, d: (depth(a) + depth(b) + depth(c)) / 3, pts: [a, b, c].map(proj) }); }
    tris.sort((x, y) => x.d - y.d);
    for (const t of tris) { const hit = hitOwners.has(t.owner); svg.append(sv('polygon', { points: t.pts.map((p) => p[0].toFixed(4) + ',' + (-p[1]).toFixed(4)).join(' '), fill: hit ? '#d33' : KIND_FILL[t.kind], 'fill-opacity': hit ? 0.7 : 0.35, stroke: hit ? '#a00' : '#2b3a4a', 'stroke-width': 0.0025, 'stroke-linejoin': 'round' })); }
    return svg;
  });
}
function extentOf(cell, analysis) {
  const ext = { side: { min: [Infinity, Infinity], max: [-Infinity, -Infinity] }, top: { min: [Infinity, Infinity], max: [-Infinity, -Infinity] } };
  const take = (m) => { const b = bounds(m); for (const [id, i, j] of [['side', 0, 2], ['top', 0, 1]]) { ext[id].min[0] = Math.min(ext[id].min[0], b.min[i]); ext[id].max[0] = Math.max(ext[id].max[0], b.max[i]); ext[id].min[1] = Math.min(ext[id].min[1], b.min[j]); ext[id].max[1] = Math.max(ext[id].max[1], b.max[j]); } };
  const qs = [new Array(cell.robot.dof).fill(0)]; if (analysis) for (const s of analysis.segments) if (s.qs && s.qs.length) { qs.push(s.qs[0], s.qs[s.qs.length - 1], s.qs[s.qs.length >> 1]); }
  for (const q of qs) { const T = cell.poses(q); cell.pieces.forEach((p, i) => take(transformed(p.bvh.mesh, T[i]))); }
  for (const id of ['side', 'top']) { const e = ext[id]; for (const k of [0, 1]) if (e.max[k] - e.min[k] < 0.5) { const c = (e.max[k] + e.min[k]) / 2; e.min[k] = c - 0.25; e.max[k] = c + 0.25; } }
  return ext;
}
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '');
const sig = (v) => (Number.isFinite(v) ? (v < 1e-4 ? '0' : v.toFixed(3)) : '');

export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('robotcell-css')) document.head.append(el('style', { id: 'robotcell-css' }, CSS));
  let cell, programText, plcText, analysis = null, prog = null, plcRes = null, scrubT = 0, lastStatus = '', extent = null, sample = true;
  const save = () => { try { host.storage.set('state', { program: programText, plc: plcText }); } catch { /* storage is a convenience */ } };
  const status = el('p', { role: 'status', className: 'robotcell-note', 'aria-live': 'polite' });
  const say = (s) => { lastStatus = s; status.textContent = s; };
  const fold = (id, open, ...kids) => el('details', { open, 'data-robotcell-sec': id }, el('summary', {}, el('span', {}, t('robotcell.sec.' + id)), el('i', { className: 'bi bi-chevron-right', 'aria-hidden': 'true' })), ...kids);
  // i18n-ignore: CSS class names of the icon font
  const btn = (id, label, onclick, icon) => el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', 'data-robotcell-act': id, onclick }, icon ? el('i', { className: 'bi bi-' + icon + ' me-1', 'aria-hidden': 'true' }) : null, label);

  const cellInfo = el('div', { 'data-robotcell': 'cell' }), obstBody = el('tbody'), views = el('div', { className: 'robotcell-views', 'data-robotcell': 'views' });
  const slider = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0, 'aria-label': t('robotcell.scrub'), style: 'width:100%', 'data-robotcell': 'scrub' }), scrubInfo = el('p', { className: 'robotcell-note', 'data-robotcell': 'scrub-info' });
  const progTa = el('textarea', { rows: 14, spellcheck: 'false', 'aria-label': t('robotcell.sec.program'), 'data-robotcell': 'program' }), sumBox = el('div', { 'data-robotcell': 'summary' }), probBox = el('div', { 'data-robotcell': 'problems' }), segBody = el('tbody');
  const wireBox = el('pre', { className: 'robotcell-pre', 'data-robotcell': 'wiring' }), plcTa = el('textarea', { rows: 6, spellcheck: 'false', 'aria-label': t('robotcell.plc.source'), 'data-robotcell': 'plc' }), cycleIn = el('input', { type: 'number', min: 1, step: 1, value: 10, className: 'robotcell-num', 'aria-label': t('robotcell.plc.cycle') });
  const plcBox = el('div', { 'data-robotcell': 'plc-result' });

  function qAt(a, tt) {
    let q = a.segments[0].qs[0].slice();
    for (const s of a.segments) { if (s.op === 'start') continue; if (s.at) { if (tt < s.t0 + s.T - 1e-12 || s === a.segments[a.segments.length - 1]) { if (tt >= s.t0) return s.at(Math.min(tt - s.t0, s.T)); return q; } q = s.at(s.T); } }
    return q;
  }
  function drawScene() {
    const q = analysis ? qAt(analysis, scrubT) : sample0();
    const hits = cell.collisions(q), owners = new Set(hits.flatMap((h) => h.pair));
    if (!extent) extent = extentOf(cell, analysis);
    views.replaceChildren(...scenePictures(cell, q, owners, extent));
    scrubInfo.textContent = t('robotcell.scrub.at', { time: scrubT.toFixed(2), tool: cell.toolPoint(q).map((v) => v.toFixed(3)).join(', ') }) + (hits.length ? ' ' + t('robotcell.scrub.hit', { pairs: hits.map((h) => h.pair.join(' / ')).join('; ') }) : '');
    scrubInfo.className = 'robotcell-note' + (hits.length ? ' robotcell-err' : '');
  }
  const sample0 = () => (analysis ? analysis.segments[0].qs[0] : (cell._q0 || new Array(cell.robot.dof).fill(0)));
  function drawCell() {
    const r = cell.robot;
    cellInfo.replaceChildren(
      el('p', {}, t('robotcell.cell.robot', { name: r.name, n: r.dof })),
      el('div', { className: 'robotcell-scroll' }, el('table', { className: 'robotcell-table' }, el('thead', {}, el('tr', {}, ...['joint', 'type', 'lower', 'upper', 'speed'].map((k) => el('th', {}, t('robotcell.col.' + k))))),
        el('tbody', {}, ...r.dofJoints.map((j) => el('tr', {}, el('td', {}, j.name), el('td', {}, j.type), el('td', {}, j.limit ? String(+(j.type === 'prismatic' ? j.limit.lower : j.limit.lower * 180 / Math.PI).toFixed(1)) : ''), el('td', {}, j.limit ? String(+(j.type === 'prismatic' ? j.limit.upper : j.limit.upper * 180 / Math.PI).toFixed(1)) : ''), el('td', {}, j.limit && j.limit.velocity ? String(j.limit.velocity) : t('robotcell.noset'))))))),
      el('p', { className: 'robotcell-note' }, t('robotcell.cell.units')),
      el('p', { className: 'robotcell-note' }, t('robotcell.cell.tool', { link: cell.toolLink, tool: cell.tool ? cell.tool.name : t('robotcell.none'), pieces: cell.pieces.length, pairs: cell.pairCount })));
    obstBody.replaceChildren(...cell.obstacles.map((o) => { const b = bounds(o.mesh); return el('tr', { 'data-robotcell-obst': o.name }, el('td', {}, o.name), el('td', {}, [0, 1, 2].map((k) => (o.T.p[k]).toFixed(2)).join(' ')), el('td', {}, [0, 1, 2].map((k) => (b.max[k] - b.min[k]).toFixed(2)).join(' ')), el('td', {}, el('button', { type: 'button', className: 'robotcell-x', 'aria-label': t('robotcell.obst.remove', { name: o.name }), onclick: () => removeObstacle(o.name) }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' })))); }));
  }
  function showProblems(list) {
    probBox.replaceChildren(...list.map((q) => el('p', { className: 'robotcell-note ' + (q.severity === 'error' ? 'robotcell-err' : q.severity === 'warning' ? 'robotcell-warn' : ''), 'data-robotcell-problem': q.code }, q.text)));
    if (host.problems && typeof host.problems.set === 'function') { try { host.problems.set(list.filter((q) => q.severity !== 'note').map((q) => ({ code: q.code, severity: q.severity === 'warning' ? 'warning' : 'error', text: q.text }))); } catch { /* optional */ } }
  }
  function analyze() {
    programText = progTa.value; save();
    prog = parseProgram(programText, cell); analysis = analyzeProgram(cell, prog, { q0: cell._q0 });
    extent = null; plcRes = null; plcBox.replaceChildren();
    const a = analysis, errs = a.problems.filter((p) => p.severity === 'error').length, warns = a.problems.filter((p) => p.severity === 'warning').length;
    sumBox.replaceChildren(
      el('p', {}, el('strong', {}, t('robotcell.sum.cycle') + ' '), el('span', { className: 'robotcell-val', 'data-robotcell': 'cycle' }, f2(a.cycleTime) + ' s'), ' ', t('robotcell.sum.parts', { motion: f2(a.motionTime), wait: f2(a.waitTime) })),
      el('p', { className: 'robotcell-note' }, t('robotcell.sum.method', { rad: a.stepRad, m: a.stepM, pairs: a.pairs, sigma: a.singularBelow })),
      a.signalsAssumed ? el('p', { className: 'robotcell-note robotcell-warn' }, t('robotcell.sum.signals')) : null,
      el('p', { className: errs ? 'robotcell-err' : 'robotcell-ok', 'data-robotcell': 'verdict' }, errs ? t('robotcell.sum.errors', { n: errs, w: warns }) : warns ? t('robotcell.sum.warnings', { n: warns }) : t('robotcell.sum.clear')));
    showProblems(a.problems);
    segBody.replaceChildren(...a.segments.filter((s) => s.op !== 'start').map((s) => {
      const bad = s.collisions.length > 0 || s.reached === false, warn = s.limits.length > 0 || !!s.singular, mv = s.op === 'movej' || s.op === 'movel';
      return el('tr', { 'data-bad': bad || null, 'data-warn': warn && !bad ? '' : null, 'data-robotcell-seg': s.line }, el('td', {}, String(s.line)), el('td', {}, s.label), el('td', {}, f2(s.t0)), el('td', {}, s.op === 'waitin' ? '' : f2(s.T)), el('td', {}, mv ? sig(s.minSigma) : ''), el('td', {}, mv ? String(s.collisions.length) : ''), el('td', {}, mv ? String(s.limits.length) : ''), el('td', {}, mv ? (s.singular ? t('robotcell.yes') : t('robotcell.no')) : ''));
    }));
    slider.max = String(Math.max(a.cycleTime, 0.01)); scrubT = 0; slider.value = '0'; drawScene(); drawWiring();
    say(errs ? t('robotcell.status.errors', { n: errs }) : t('robotcell.status.ok', { time: f2(a.cycleTime) }));
    return a;
  }
  function drawWiring() {
    const w = signalWiring(prog ? prog.steps : []);
    wireBox.textContent = w.st ? w.st : t('robotcell.plc.nosignals');
  }
  function runPlc() {
    if (!analysis) analyze();
    const w = signalWiring(prog.steps), m = makePlc('PROGRAM Main\n' + w.st + '\n' + plcTa.value + '\nEND_PROGRAM', { cycleMs: Math.max(1, Number(cycleIn.value) || 10) });
    plcText = plcTa.value; save();
    if (!m.plc) { plcRes = { ok: false, problems: m.problems }; plcBox.replaceChildren(el('p', { className: 'robotcell-err' }, t('robotcell.plc.bad')), ...m.problems.map((p) => el('p', { className: 'robotcell-note robotcell-err' }, (p.message || p.text || '') + (p.line ? ' (' + p.line + ')' : '')))); say(t('robotcell.plc.bad')); return plcRes; }
    const r = runWithPlc(cell, prog, analysis, { plc: m.plc });
    plcRes = r;
    plcBox.replaceChildren(
      el('p', { className: r.ok ? 'robotcell-ok' : 'robotcell-err', 'data-robotcell': 'plc-verdict' }, r.ok ? t('robotcell.plc.done', { time: f2(r.time), bare: f2(analysis.cycleTime), extra: f2(r.time - analysis.cycleTime) }) : t('robotcell.plc.stopped')),
      ...r.problems.map((p) => el('p', { className: 'robotcell-note robotcell-err', 'data-robotcell-problem': p.code }, p.text)),
      el('div', { className: 'robotcell-scroll' }, el('table', { className: 'robotcell-table', 'data-robotcell': 'plc-steps' }, el('thead', {}, el('tr', {}, ...['line', 'step', 'from', 'to', 'waited'].map((k) => el('th', {}, t('robotcell.col.' + k))))), el('tbody', {}, ...r.steps.map((s) => el('tr', { 'data-bad': s.stalled || null }, el('td', {}, String(s.line)), el('td', {}, s.label), el('td', {}, f2(s.t0)), el('td', {}, f2(s.t1)), el('td', {}, s.waited ? f2(s.waited) : '')))))),
      el('p', { className: 'robotcell-note' }, t('robotcell.plc.events', { list: r.events.map((e) => f2(e.t) + ' s ' + e.signal + ' ' + (e.value ? 'on' : 'off')).join(', ') })));
    say(r.ok ? t('robotcell.plc.done', { time: f2(r.time), bare: f2(analysis.cycleTime), extra: f2(r.time - analysis.cycleTime) }) : t('robotcell.plc.stopped'));
    return r;
  }
  function setCell(c, q0, text, plc, isSample) {
    cell = c; cell._q0 = q0 || new Array(c.robot.dof).fill(0); sample = isSample; analysis = null; prog = null; extent = null; plcRes = null; plcBox.replaceChildren(); sumBox.replaceChildren(); probBox.replaceChildren(); segBody.replaceChildren();
    progTa.value = programText = text; plcTa.value = plcText = plc; slider.max = '1'; scrubT = 0; slider.value = '0';
    drawCell(); drawScene(); drawWiring();
  }
  function loadSample() { const s = sampleCell(); setCell(s.cell, s.q0, SAMPLE_PROGRAM, SAMPLE_PLC, true); say(t('robotcell.status.sample')); }
  function loadUrdf(urdfText, files) {
    const r = loadCell(urdfText, files instanceof Map ? files : new Map(Object.entries(files || {})));
    if (!r.cell) { showProblems(r.problems); say(t('robotcell.file.bad')); return r; }
    const names = r.cell.robot.names.length;
    // i18n-ignore: statements of the cell's own program language, written into the program box
    setCell(r.cell, null, '# ' + t('robotcell.file.program.hint') + '\n# ' + r.cell.robot.names.join(' ') + '\npoint home joints ' + new Array(names).fill(0).join(' ') + '\nmovej home\n', '', false);
    showProblems(r.problems); say(t('robotcell.file.loaded', { name: r.cell.robot.name, n: names, shapes: r.cell.pieces.length }));
    return r;
  }
  function addBox(o) {
    const v = [o.x, o.y, o.z, o.sx, o.sy, o.sz].map(Number);
    if (!o.name || v.some((x) => !Number.isFinite(x)) || v[3] <= 0 || v[4] <= 0 || v[5] <= 0 || cell.obstacles.some((x) => x.name === o.name) || cell.robot.links.has(o.name)) { say(t('robotcell.obst.bad')); return false; }
    cell.obstacles.push({ name: o.name, mesh: box(v.slice(3)), T: { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: v.slice(0, 3) } }); cell._rebuild(); extent = null; analysis = null; drawCell(); drawScene(); say(t('robotcell.obst.added', { name: o.name })); return true;
  }
  function removeObstacle(name) { cell.obstacles = cell.obstacles.filter((o) => o.name !== name); cell.allowedList = cell.allowedList.filter((p) => !p.includes(name)); cell._rebuild(); extent = null; analysis = null; drawCell(); drawScene(); say(t('robotcell.obst.removed', { name })); }
  function scrub(s) { if (!analysis) return false; scrubT = Math.min(Math.max(Number(s) || 0, 0), analysis.cycleTime); slider.value = String(scrubT); drawScene(); return true; }
  function exportFile(id) {
    if (!analysis) analyze();
    const r = exportProgram(id, cell, analysis, { name: cell.robot.name + '-program' });
    if (!r.ok) { say(t('robotcell.export.refused', { why: r.refused.text })); return r; }
    host.download(r.file.name, r.file.text, r.file.mime); say(t('robotcell.export.done', { name: r.file.name }) + (r.omitted.length ? ' ' + t('robotcell.export.omitted', { list: r.omitted.join(', ') }) : '')); return r;
  }
  async function readFiles(list) {
    const files = new Map(); let urdf = null;
    for (const f of list) { if (/\.(urdf|xml)$/i.test(f.name)) urdf = await f.text(); else files.set(f.name, new Uint8Array(await f.arrayBuffer())); }
    if (!urdf) { say(t('robotcell.file.nourdf')); return; }
    loadUrdf(urdf, files);
  }
  slider.oninput = () => scrub(slider.value);
  const boxIn = {}; const num = (k, v, w = 'robotcell-num') => (boxIn[k] = el('input', { type: k === 'name' ? 'text' : 'number', step: 0.05, value: v, className: w, 'aria-label': t('robotcell.obst.' + k) }));

  const panel = el('div', { className: 'robotcell-panel', 'data-robotcell-root': '' },
    el('p', { className: 'robotcell-note' }, t('robotcell.notice')), ...(host.notes || []).map((n) => el('p', { className: 'robotcell-note' }, n)), status,
    fold('cell', true, cellInfo, views, el('div', { className: 'robotcell-row' }, el('label', {}, t('robotcell.scrub')), slider), scrubInfo,
      el('h6', {}, t('robotcell.obst.title')), el('div', { className: 'robotcell-scroll' }, el('table', { className: 'robotcell-table' }, el('thead', {}, el('tr', {}, ...['name', 'centre', 'size'].map((k) => el('th', {}, t('robotcell.obst.col.' + k))), el('th', {}))), obstBody)),
      el('div', { className: 'robotcell-row' }, num('name', 'box1', ''), ...['x', 'y', 'z'].map((k) => num(k, 0)), ...['sx', 'sy', 'sz'].map((k) => num(k, 0.2)), btn('obst-add', t('robotcell.obst.add'), () => addBox({ name: boxIn.name.value.trim(), x: boxIn.x.value, y: boxIn.y.value, z: boxIn.z.value, sx: boxIn.sx.value, sy: boxIn.sy.value, sz: boxIn.sz.value }), 'plus-lg')),
      el('p', { className: 'robotcell-note' }, t('robotcell.obst.help')),
      el('div', { className: 'robotcell-row' }, btn('sample', t('robotcell.sample'), loadSample, 'box'), el('label', { className: 'btn btn-sm btn-outline-secondary mb-0' }, el('i', { className: 'bi bi-folder2-open me-1', 'aria-hidden': 'true' }), t('robotcell.file.open'), el('input', { type: 'file', multiple: true, accept: '.urdf,.xml,.stl', style: 'display:none', 'data-robotcell': 'file', onchange: (e) => { readFiles([...e.target.files]); e.target.value = ''; } }))),
      el('p', { className: 'robotcell-note' }, t('robotcell.file.help'))),
    fold('program', true, el('p', { className: 'robotcell-note' }, t('robotcell.program.help')), progTa,
      el('div', { className: 'robotcell-row' }, btn('analyze', t('robotcell.analyze'), analyze, 'check2-circle'), btn('ex-ok', t('robotcell.example.ok'), () => { progTa.value = SAMPLE_PROGRAM; analysis = null; say(t('robotcell.example.loaded')); }, 'file-earmark-text'), btn('ex-bad', t('robotcell.example.hit'), () => { progTa.value = SAMPLE_COLLIDING; analysis = null; say(t('robotcell.example.loaded')); }, 'exclamation-triangle')),
      sumBox, probBox,
      el('div', { className: 'robotcell-scroll' }, el('table', { className: 'robotcell-table', 'data-robotcell': 'segments' }, el('thead', {}, el('tr', {}, ...['line', 'step', 'from', 'time', 'sigma', 'hits', 'limits', 'singular'].map((k) => el('th', {}, t('robotcell.col.' + k))))), segBody)),
      el('p', { className: 'robotcell-note' }, t('robotcell.limits'))),
    fold('plc', false, el('p', { className: 'robotcell-note' }, t('robotcell.plc.help')), el('strong', {}, t('robotcell.plc.decl')), wireBox, el('label', {}, t('robotcell.plc.source')), plcTa,
      el('div', { className: 'robotcell-row' }, el('label', {}, t('robotcell.plc.cycle')), cycleIn, btn('plc-run', t('robotcell.plc.run'), runPlc, 'play-fill'), btn('plc-csv', t('robotcell.plc.csv'), () => { if (!prog) analyze(); host.download('cell-signals.csv', signalCsv(signalWiring(prog.steps).table), 'text/csv'); say(t('robotcell.plc.csv.done')); }, 'download')),
      plcBox, el('p', { className: 'robotcell-note robotcell-warn' }, t('robotcell.plc.real'))),
    fold('files', false, el('p', { className: 'robotcell-note' }, t('robotcell.export.help')), el('div', { className: 'robotcell-row' }, ...FORMATS.map((f) => btn('export-' + f.id, t('robotcell.export.' + f.id), () => exportFile(f.id), 'download'))), el('p', { className: 'robotcell-note' }, t('robotcell.export.note'))),
    el('p', { className: 'robotcell-note' }, t('robotcell.aid')));
  root.append(panel);
  // some hosts draw their own caret on every summary (and set it display:block): then ours is a second caret on the same row, so it is dropped
  const hostCaret = () => { const s = panel.querySelector('summary'); if (!s || !s.isConnected) return false; const c = getComputedStyle(s, '::after').content; return !!c && c !== 'none' && c !== 'normal' && c !== '""' && c !== "''"; };
  const dedupe = () => { if (hostCaret()) panel.querySelectorAll('summary > i.bi-chevron-right').forEach((i) => i.remove()); };
  try { new MutationObserver(dedupe).observe(panel, { childList: true, subtree: true }); panel.addEventListener('toggle', dedupe, true); requestAnimationFrame(dedupe); } catch { /* the carets stay: harmless */ }
  let saved = null; try { saved = host.storage.get('state'); } catch { saved = null; }
  loadSample(); if (saved && typeof saved.program === 'string') { progTa.value = programText = saved.program; if (typeof saved.plc === 'string') plcTa.value = plcText = saved.plc; }
  say(t('robotcell.status.sample'));

  // i18n-ignore: statements of the cell's own program language, written into the program box
  return { cell: () => cell, program: () => progTa.value, setProgram: (s) => { progTa.value = s; analysis = null; }, loadSample, loadUrdf, addBox, removeObstacle, analyze, analysis: () => analysis, scrub, runPlc, plcResult: () => plcRes, exportFile, status: () => lastStatus, say, useCell(c, problems, name) { const n = c.robot.names.length; setCell(c, null, '# ' + t('robotcell.file.program.hint') + '\n# ' + c.robot.names.join(' ') + '\npoint home joints ' + new Array(n).fill(0).join(' ') + '\nmovej home\n', '', false); showProblems(problems || []); say(t('robotcell.file.loaded', { name: name || c.robot.name, n, shapes: c.pieces.length })); }, appendProgram(text) { progTa.value = progTa.value.replace(/\s*$/, '\n') + text; analysis = null; }, unmount() { panel.remove(); } };
}
void Cell;
