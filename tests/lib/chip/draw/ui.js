/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — the Draw tab of the Chip design add-on (0.12 EC.15): draw and edit a layout cell by hand on a technology file, place cells
 * and arrays, make devices with the generators, see the width / spacing / enclosure checks after every change, and write the
 * devices' netlist in SPICE form. The host mounts it; nothing here reaches outside the element it is given.
 *
 *   panels(ctx) → [{ id: 'chip-draw', title, mount(el, ctx) }]      ctx as in lib/chip/fmt/ui.js (files, problems, t, download)
 * The engine is in tech.js, edit.js, check.js, gen.js, extract.js, parasitic.js, rf.js (DOM-free, tested by bin/test-chip-draw.mjs and bin/test-chip-rcx.mjs). The drawing is kept in
 * the project as a file of our own (<name>.cclay.json); GDSII and OASIS are written with the add-on's writers.
 * For page tests the mounted element carries `_draw` (the state and the same actions the buttons call).
 */
import { readTech, layerMapOf } from './tech.js';
import * as E from './edit.js';
import { checkLayout } from './check.js';
import { deviceKinds, placeDevice } from './gen.js';
import { extractNetlist } from './extract.js';
import { extractParasitics } from './parasitic.js';
import { spiralInductor, placeSpiral, plateCapModel } from './rf.js';
import { writeGds } from '../fmt/gds.js';
import { writeOasis } from '../fmt/oasis.js';
import { openFile } from '../fmt/open.js';

let EN = null;
async function loadEn() { if (EN) return EN; try { EN = await (await fetch(new URL('./strings.en.json', import.meta.url))).json(); } catch { EN = {}; } return EN; }
const words = (ctx) => (k, vars) => { let s = ctx?.t ? ctx.t(k, vars) : undefined; if (!s || s === k) s = EN?.[k] ?? k; if (vars) s = s.replace(/\{(\w+)\}/g, (m, v) => (vars[v] !== undefined ? String(vars[v]) : m)); return s; };
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c)); return e; };
const CSS = `
.cdw{display:flex;flex-direction:column;gap:.45rem;font:inherit}
.cdw .cdw-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.cdw .cdw-in{max-width:100%}
.cdw input.cdw-num{width:5.2rem}.cdw input.cdw-n{width:3.6rem}
.cdw canvas{display:block;width:100%;height:380px;border:1px solid var(--ws-line,rgba(127,127,127,.4));background:#14181d;touch-action:none;outline:none;border-radius:.25rem}
.cdw canvas:focus-visible{border-color:#0d6efd}
.cdw details{border-top:1px solid var(--ws-line,rgba(127,127,127,.3));padding-top:.3rem}
.cdw summary{list-style:none;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-weight:600;gap:.5rem}
.cdw summary::-webkit-details-marker{display:none}
.cdw summary .cdw-caret{transition:transform .12s}.cdw details[open]>summary .cdw-caret{transform:rotate(90deg)}
.cdw .cdw-layers{display:flex;flex-wrap:wrap;gap:.25rem;margin-top:.3rem}
.cdw .cdw-layer{display:inline-flex;align-items:center;gap:.3rem;border:1px solid var(--ws-line,rgba(127,127,127,.4));border-radius:.25rem;padding:.05rem .4rem;background:none;color:inherit;font-size:.9em}
.cdw .cdw-layer[aria-pressed=true]{outline:2px solid #0d6efd;font-weight:600}
.cdw .cdw-sw{width:.8rem;height:.8rem;border-radius:2px;display:inline-block;border:1px solid rgba(0,0,0,.35)}
.cdw .cdw-list{list-style:none;margin:.3rem 0 0;padding:0;max-height:13rem;overflow:auto}
.cdw .cdw-list li{display:flex;gap:.4rem;align-items:baseline;padding:.1rem 0;border-bottom:1px solid var(--ws-line,rgba(127,127,127,.2))}
.cdw .cdw-list button{background:none;border:0;color:inherit;text-align:left;padding:0;cursor:pointer;flex:1}
.cdw .cdw-rule{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em;white-space:nowrap}
.cdw .cdw-muted{opacity:.75;font-size:.92em}.cdw .cdw-note{margin:0;font-size:.92em}
.cdw textarea{width:100%;min-height:7rem;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.88em}
.cdw .cdw-badge{font-weight:600}.cdw .cdw-bad{color:#b02a37}.cdw .cdw-good{color:#146c43}
.cdw label{display:inline-flex;align-items:center;gap:.25rem;margin:0}
.cdw .form-control,.cdw .form-select{font-size:.82rem;line-height:1.3;padding:.12rem .4rem;min-height:0;height:auto;width:auto}
.cdw .btn i{font-size:.9em}.cdw .btn-icon-cc{display:inline-flex;align-items:center;justify-content:center;width:1.75rem;height:1.5rem}.cdw input[type=checkbox]{width:auto;height:auto}
`;
const um = (db, k) => +(db / k).toFixed(4);

async function mountDraw(el, ctx) {
  await loadEn();
  const t = words(ctx), d = document;
  if (!d.getElementById('cdw-css')) d.head.append(h('style', { id: 'cdw-css' }, CSS));
  el.replaceChildren();
  const root = h('div', { class: 'cdw', 'data-draw-root': '1' }); el.append(root);
  const st = { tech: null, techName: '', doc: E.newDoc('layout'), cell: 'top', tool: 'select', layer: '', sel: new Set(), view: { x: -2000, y: -2000, s: 0.1 }, pts: [], cursor: null, drag: null, violations: [], check: null, dirty: false, file: 'layout.cclay.json', place: '', ortho: true };
  E.addCell(st.doc, 'top'); st.doc.history.undo.length = 0;
  const say = h('div', { class: 'cdw-muted', role: 'status', 'data-draw': 'status' });
  const tips = () => { try { const B = globalThis.bootstrap; if (B && B.Tooltip) for (const n of root.querySelectorAll('[data-bs-toggle="tooltip"]')) B.Tooltip.getOrCreateInstance(n); } catch { /* the aria-label is still there */ } };
  const ibtn = (icon, key, on, extra = {}) => h('button', { type: 'button', class: 'btn-icon-cc', 'aria-label': t(key), 'data-bs-toggle': 'tooltip', 'data-bs-title': t(key), onclick: on, ...extra }, h('i', { class: 'bi ' + icon, 'aria-hidden': 'true' }));
  const tbtn = (icon, key, on, extra = {}) => h('button', { type: 'button', class: 'btn-line btn-xs-cc', onclick: on, ...extra }, icon ? h('i', { class: 'bi ' + icon, 'aria-hidden': 'true' }) : null, icon ? ' ' : null, t(key));
  const fold = (key, open, id, ...kids) => h('details', { open, 'data-draw-sec': id }, h('summary', {}, h('span', {}, t(key)), h('i', { class: 'bi bi-chevron-right cdw-caret', 'aria-hidden': 'true' })), ...kids);
  const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
  const K = () => st.doc.dbPerUm, grid = () => (st.tech ? Math.max(1, st.tech.db(st.tech.grid)) : 5);
  const snap = (v) => Math.round(v / grid()) * grid();
  const lay = () => (st.tech ? st.tech.byName.get(st.layer) : null);

  // ---------------------------------------------------------------- canvas
  const cv = h('canvas', { tabindex: '0', 'aria-label': t('chip.draw.canvas'), 'data-draw': 'canvas' });
  const size = () => { const r = cv.getBoundingClientRect(), dpr = globalThis.devicePixelRatio || 1; const w = Math.max(200, Math.round((r.width || 800) * dpr)), hh = Math.max(150, Math.round((r.height || 380) * dpr)); if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; } return dpr; };
  const X = (x) => (x - st.view.x) * st.view.s, Y = (y) => cv.height - (y - st.view.y) * st.view.s;
  const world = (e) => { const r = cv.getBoundingClientRect(), kx = cv.width / (r.width || 1), ky = cv.height / (r.height || 1); return [st.view.x + (e.clientX - r.left) * kx / st.view.s, st.view.y + (cv.height - (e.clientY - r.top) * ky) / st.view.s]; };
  const colourOf = (key) => { const l = st.tech && st.tech.byGds.get(key); if (l) return l.color; const [a, b] = key.split('/').map(Number), hue = Math.round((a * 137.508 + b * 47) % 360); return 'hsl(' + hue + ' 55% 55%)'; };
  const order = (key) => { const i = st.tech ? st.tech.layers.findIndex((l) => l.gds[0] + '/' + l.gds[1] === key) : -1; return i < 0 ? 999 : i; };
  function paint() {
    size();
    const g = cv.getContext('2d'), W = cv.width, H = cv.height; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    if (!st.doc.cells[st.cell]) return;
    // grid dots, at a step that stays readable
    let step = grid(); while (step * st.view.s < 14) step *= step.toString().startsWith('2') ? 2.5 : 2; step = Math.round(step);
    if ((W / (step * st.view.s)) * (H / (step * st.view.s)) < 20000) { g.fillStyle = 'rgba(255,255,255,.22)'; for (let x = Math.ceil(st.view.x / step) * step; X(x) < W; x += step) for (let y = Math.ceil(st.view.y / step) * step; Y(y) > 0; y += step) g.fillRect(X(x) - 0.5, Y(y) - 0.5, 1.5, 1.5); }
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0) - 8, Y(0)); g.lineTo(X(0) + 8, Y(0)); g.moveTo(X(0), Y(0) - 8); g.lineTo(X(0), Y(0) + 8); g.stroke();
    const flat = E.flatten(st.doc, st.cell, { max: 150000 });
    for (const key of [...flat.rects.keys()].sort((a, b) => order(a) - order(b))) { g.fillStyle = colourOf(key); g.globalAlpha = 0.5; for (const r of flat.rects.get(key)) g.fillRect(X(r[0]), Y(r[3]), (r[2] - r[0]) * st.view.s, (r[3] - r[1]) * st.view.s); }
    const c = st.doc.cells[st.cell];
    for (const s of c.shapes) if (!E.shapeRects(s)) { const p = s.kind === 'path' ? null : E.shapeOutline(s); g.globalAlpha = 0.5; g.fillStyle = g.strokeStyle = colourOf(s.l + '/' + s.d); if (p) { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); g.closePath(); g.fill(); } else { g.lineWidth = Math.max(1, s.width * st.view.s); g.beginPath(); for (let i = 0; i < s.xy.length; i += 2) (i ? g.lineTo(X(s.xy[i]), Y(s.xy[i + 1])) : g.moveTo(X(s.xy[i]), Y(s.xy[i + 1]))); g.stroke(); } }
    g.globalAlpha = 1; g.lineWidth = 1;
    g.setLineDash([4, 3]); g.strokeStyle = 'rgba(255,255,255,.55)';
    for (const r of c.refs) { const b = E.refBox(st.doc, r); g.strokeRect(X(b[0]), Y(b[3]), (b[2] - b[0]) * st.view.s, (b[3] - b[1]) * st.view.s); }
    g.setLineDash([]);
    g.fillStyle = '#fff'; g.font = Math.round(12 * (globalThis.devicePixelRatio || 1)) + 'px sans-serif';
    for (const l of flat.labels) if (!l.path) { g.fillRect(X(l.x) - 2, Y(l.y) - 2, 4, 4); g.fillText(l.text, X(l.x) + 5, Y(l.y) - 4); }
    // violations
    g.strokeStyle = '#ff5c6c'; g.lineWidth = 2;
    for (const v of st.violations) { const b = v.box, x = X(b[0]), y = Y(b[3]), w = Math.max(4, (b[2] - b[0]) * st.view.s), hh = Math.max(4, (b[3] - b[1]) * st.view.s); g.strokeRect(x, y, w, hh); g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + hh); g.moveTo(x + w, y); g.lineTo(x, y + hh); g.stroke(); }
    // selection
    g.strokeStyle = '#ffd43b'; g.lineWidth = 2;
    for (const id of st.sel) { const f = E.find(st.doc, st.cell, id); if (!f) continue; const b = f.list === 'shapes' ? E.shapeBox(f.item) : f.list === 'refs' ? E.refBox(st.doc, f.item) : [f.item.x - 3 / st.view.s, f.item.y - 3 / st.view.s, f.item.x + 3 / st.view.s, f.item.y + 3 / st.view.s]; g.strokeRect(X(b[0]) - 1, Y(b[3]) - 1, (b[2] - b[0]) * st.view.s + 2, (b[3] - b[1]) * st.view.s + 2); }
    // what is being drawn
    if (st.pts.length && st.cursor) {
      g.strokeStyle = '#fff'; g.setLineDash([3, 3]); g.lineWidth = 1.5;
      if (st.tool === 'rect') { const [ax, ay] = st.pts[0], [bx, by] = st.cursor; g.strokeRect(X(Math.min(ax, bx)), Y(Math.max(ay, by)), Math.abs(bx - ax) * st.view.s, Math.abs(by - ay) * st.view.s); }
      else { g.beginPath(); st.pts.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); g.lineTo(X(st.cursor[0]), Y(st.cursor[1])); g.stroke(); }
      g.setLineDash([]);
    }
  }
  const fit = () => { size(); const b = E.cellBox(st.doc, st.cell) || [-1000, -1000, 4000, 3000], w = Math.max(100, b[2] - b[0]), hh = Math.max(100, b[3] - b[1]), s = Math.min(cv.width / w, cv.height / hh) * 0.85; st.view = { s, x: (b[0] + b[2]) / 2 - cv.width / s / 2, y: (b[1] + b[3]) / 2 - cv.height / s / 2 }; paint(); };
  const zoomTo = (b) => { size(); const m = Math.max(400, (b[2] - b[0]) * 3, (b[3] - b[1]) * 3), s = Math.min(cv.width, cv.height) / m; st.view = { s, x: (b[0] + b[2]) / 2 - cv.width / s / 2, y: (b[1] + b[3]) / 2 - cv.height / s / 2 }; paint(); };

  // ---------------------------------------------------------------- the checks, after every change
  const checkList = h('ul', { class: 'cdw-list', 'aria-label': t('chip.draw.checks'), 'data-draw': 'violations' }), checkHead = h('div', { 'data-draw': 'checkhead' });
  let checkTimer = null;
  function runCheck() {
    if (!st.tech) { st.violations = []; checkHead.textContent = t('chip.draw.check.notech'); checkList.replaceChildren(); return; }
    const flat = E.flatten(st.doc, st.cell), res = checkLayout(flat, st.tech);
    st.check = res; st.violations = res.violations;
    const n = res.violations.length;
    checkHead.replaceChildren(h('span', { class: 'cdw-badge ' + (n ? 'cdw-bad' : 'cdw-good'), 'data-draw': 'count' }, n ? t(n === 1 ? 'chip.draw.check.one' : 'chip.draw.check.n', { n }) : t('chip.draw.check.none')), ' ',
      h('span', { class: 'cdw-muted' }, t('chip.draw.check.stats', { shapes: res.stats.rects, rules: res.stats.rules, ms: res.stats.ms })));
    const notes = res.notes.map((c) => h('li', { class: 'cdw-muted' }, t('chip.draw.check.note.' + c, { n: flat.angled })));
    checkList.replaceChildren(...notes, ...res.violations.slice(0, 300).map((v, i) => h('li', {}, h('span', { class: 'cdw-rule' }, v.rule), h('button', { type: 'button', 'data-draw-v': i, onclick: () => zoomTo(v.box) }, t('chip.draw.check.row', { text: v.text, found: v.found, min: v.min, unit: v.unit === 'um2' ? t('chip.draw.um2') : t('chip.draw.um') })))));
    ctx.problems?.set('draw', res.violations.slice(0, 500).map((v) => ({ code: v.rule, severity: 'warning', text: t('chip.draw.problem', { rule: v.rule, text: v.text, found: v.found, min: v.min, unit: v.unit === 'um2' ? t('chip.draw.um2') : t('chip.draw.um'), cell: st.cell, x: um(v.box[0], K()), y: um(v.box[1], K()) }) })));
  }
  const changed = (quiet = false) => { st.dirty = true; clearTimeout(checkTimer); if (quiet) { runCheck(); paint(); } else checkTimer = setTimeout(() => { runCheck(); paint(); }, 40); paint(); refreshCells(); undoB.disabled = !E.canUndo(st.doc); redoB.disabled = !E.canRedo(st.doc); };
  const guard = (fn) => { try { return fn(); } catch (e) { say.textContent = t('chip.draw.refused', { why: String(e.message || e) }); return undefined; } };

  // ---------------------------------------------------------------- top row: technology, cell, file
  const techSel = h('select', { class: 'form-select form-select-sm cdw-in', style: 'width:auto', 'aria-label': t('chip.draw.tech'), 'data-draw': 'tech' });
  const cellSel = h('select', { class: 'form-select form-select-sm cdw-in', style: 'width:auto', 'aria-label': t('chip.draw.cell'), 'data-draw': 'cell', onchange: () => { st.cell = cellSel.value; st.sel.clear(); st.pts = []; changed(true); fit(); } });
  const nameIn = h('input', { class: 'form-control form-control-sm cdw-in', style: 'width:9rem', 'aria-label': t('chip.draw.newcell.name'), placeholder: t('chip.draw.newcell.name'), 'data-draw': 'newname' });
  const fileSel = h('select', { class: 'form-select form-select-sm cdw-in', style: 'width:auto', 'aria-label': t('chip.draw.open'), 'data-draw': 'file' });
  const placeSel = h('select', { class: 'form-select form-select-sm cdw-in', style: 'width:auto', 'aria-label': t('chip.draw.place.cell'), 'data-draw': 'placecell', onchange: () => { st.place = placeSel.value; } });
  function refreshCells() {
    const fill = (sel, names, keep) => { sel.replaceChildren(...names.map((n) => h('option', { value: n }, n))); if (names.includes(keep)) sel.value = keep; };
    fill(cellSel, st.doc.order, st.cell);
    const others = st.doc.order.filter((n) => n !== st.cell); fill(placeSel, others, st.place); st.place = placeSel.value || '';
  }
  const refreshFiles = async () => { const list = (await ctx.files.list()).map((f) => (typeof f === 'string' ? f : f.name)); const keep = fileSel.value; fileSel.replaceChildren(h('option', { value: '' }, t('chip.draw.open')), ...list.filter((n) => /\.(cclay\.json|gds|gds2|gdsii|oas|oasis)$/i.test(n)).map((n) => h('option', { value: n }, n))); fileSel.value = keep && list.includes(keep) ? keep : '';
    const tk = techSel.value; techSel.replaceChildren(h('option', { value: '@open130' }, t('chip.draw.tech.open130')), ...list.filter((n) => /\.tech\.json$/i.test(n)).map((n) => h('option', { value: n }, n))); if ([...techSel.options].some((o) => o.value === tk)) techSel.value = tk; };
  async function loadTech(which) {
    let text;
    if (which === '@open130') text = await (await fetch(new URL('./tech/open130.tech.json', import.meta.url))).text(); else text = await ctx.files.read(which);
    const r = readTech(text);
    ctx.problems?.set('draw-tech', r.problems.map((p) => ({ code: p.code, severity: p.severity, text: p.text })));
    if (!r.tech) { say.textContent = t('chip.draw.tech.bad', { why: r.problems[0]?.text || '' }); return false; }
    st.tech = r.tech; st.techName = which; st.doc.tech = r.tech.name; st.layer = r.tech.byName.has(st.layer) ? st.layer : (r.tech.byName.has('met1') ? 'met1' : r.tech.layers[0].name);
    drawLayers(); drawDevices(); drawTech(); changed(true);
    say.textContent = t('chip.draw.tech.loaded', { name: r.tech.title || r.tech.name, layers: r.tech.layers.length, rules: r.tech.rules.filter((x) => x.kind !== 'value').length });
    return true;
  }
  techSel.addEventListener('change', () => loadTech(techSel.value));
  async function openFileNamed(n) {
    if (!n) return;
    if (/\.cclay\.json$/i.test(n)) { const r = E.readDoc(await ctx.files.read(n)); if (!r.doc) { say.textContent = t('chip.draw.open.bad', { why: r.problems[0] || '' }); return; } st.doc = r.doc; say.textContent = t('chip.draw.open.done', { name: n, cells: r.doc.order.length }) + (r.problems.length ? ' ' + r.problems[0] : ''); }
    else { const b = await ctx.files.readBytes(n), r = openFile(n, b instanceof Uint8Array ? b : new Uint8Array(b)); if (!r.model || !(r.kind === 'gds' || r.kind === 'oasis')) { say.textContent = t('chip.draw.open.bad', { why: n }); return; } const f = E.fromLib(r.model, { name: n.replace(/\.[^.]+$/, '') }); st.doc = f.doc; say.textContent = t('chip.draw.open.done', { name: n, cells: f.doc.order.length }) + ' ' + t('chip.draw.open.nodevices') + (f.notes.length ? ' ' + f.notes[0] : ''); }
    st.file = n.replace(/\.(cclay\.json|gds|gds2|gdsii|oas|oasis)$/i, '') + '.cclay.json';
    if (!st.doc.order.length) E.addCell(st.doc, 'top');
    const placed = new Set(st.doc.order.flatMap((c) => st.doc.cells[c].refs.map((r) => r.cell)));
    st.cell = st.doc.order.filter((c) => !placed.has(c)).pop() || st.doc.order[0]; st.sel.clear(); st.pts = []; st.doc.history.undo.length = 0; changed(true); st.dirty = false; fit();
  }
  fileSel.addEventListener('change', () => openFileNamed(fileSel.value));
  const save = async () => { await ctx.files.write(st.file, E.writeDoc(st.doc)); st.dirty = false; say.textContent = t('chip.draw.saved', { name: st.file }); };
  const exportAs = async (kind) => { const probs = [], lib = E.toLib(st.doc), name = st.file.replace(/\.cclay\.json$/i, '') + (kind === 'gds' ? '.gds' : '.oas'), data = kind === 'gds' ? writeGds(lib, { problems: probs }) : writeOasis(lib, { problems: probs }); await ctx.files.write(name, data); if (st.tech) await ctx.files.write(st.tech.name + '.layermap.json', JSON.stringify({ format: 'cc-layer-map', ...layerMapOf(st.tech) }, null, 1)); say.textContent = t('chip.draw.exported', { name, bytes: data.length }); return name; };
  const newCell = () => guard(() => { const n = nameIn.value.trim() || E.freeName(st.doc, 'cell'); E.addCell(st.doc, n); st.cell = n; nameIn.value = ''; st.sel.clear(); changed(true); fit(); say.textContent = t('chip.draw.newcell.done', { name: n }); return n; });
  const dropCell = () => guard(() => { if (st.doc.order.length < 2) throw new Error(t('chip.draw.cell.last')); const n = st.cell; E.removeCell(st.doc, n); st.cell = st.doc.order[0]; st.sel.clear(); changed(true); fit(); say.textContent = t('chip.draw.cell.removed', { name: n }); });

  // ---------------------------------------------------------------- tools
  const TOOLS = [['select', 'bi-cursor'], ['rect', 'bi-square'], ['poly', 'bi-pentagon'], ['path', 'bi-bezier2'], ['label', 'bi-tag'], ['place', 'bi-grid-3x3-gap']];
  const toolBtns = new Map();
  const setTool = (id) => { st.tool = id; st.pts = []; for (const [k, b] of toolBtns) { b.classList.toggle('active', k === id); b.setAttribute('aria-pressed', String(k === id)); } for (const n of root.querySelectorAll('[data-draw-for]')) n.hidden = !n.getAttribute('data-draw-for').split(' ').includes(id); say.textContent = t('chip.draw.tool.' + id + '.how'); paint(); };
  const toolBar = h('div', { class: 'btn-group', role: 'group', 'aria-label': t('chip.draw.tools') }, ...TOOLS.map(([id, icon]) => { const b = ibtn(icon, 'chip.draw.tool.' + id, () => setTool(id), { 'data-draw-tool': id, 'aria-pressed': 'false' }); toolBtns.set(id, b); return b; }));
  const undoB = ibtn('bi-arrow-counterclockwise', 'chip.draw.undo', () => { if (E.undo(st.doc)) { if (!st.doc.cells[st.cell]) st.cell = st.doc.order[0]; st.sel.clear(); changed(true); } }, { 'data-draw': 'undo', disabled: true });
  const redoB = ibtn('bi-arrow-clockwise', 'chip.draw.redo', () => { if (E.redo(st.doc)) { st.sel.clear(); changed(true); } }, { 'data-draw': 'redo', disabled: true });
  const removeSel = () => { if (!st.sel.size) return; guard(() => E.remove(st.doc, st.cell, [...st.sel])); st.sel.clear(); changed(); };
  const widthIn = h('input', { class: 'form-control form-control-sm cdw-in cdw-num', value: '0.14', inputmode: 'decimal', 'aria-label': t('chip.draw.path.width'), 'data-draw': 'pathwidth' });
  const labelIn = h('input', { class: 'form-control form-control-sm cdw-in', style: 'width:8rem', value: 'VDD', 'aria-label': t('chip.draw.label.text'), 'data-draw': 'labeltext' });
  const orthoIn = h('input', { type: 'checkbox', class: 'form-check-input', checked: true, onchange: () => { st.ortho = orthoIn.checked; } });
  const arr = Object.fromEntries(['nx', 'ny'].map((k) => [k, h('input', { class: 'form-control form-control-sm cdw-in cdw-n', value: '1', inputmode: 'numeric', 'aria-label': t('chip.draw.place.' + k), 'data-draw': k })]));
  const pitch = Object.fromEntries(['dx', 'dy'].map((k) => [k, h('input', { class: 'form-control form-control-sm cdw-in cdw-num', value: '0', inputmode: 'decimal', 'aria-label': t('chip.draw.place.' + k), 'data-draw': k })]));
  const angleSel = h('select', { class: 'form-select form-select-sm cdw-in', style: 'width:auto', 'aria-label': t('chip.draw.place.angle') }, ...[0, 90, 180, 270].map((a) => h('option', { value: a }, a + '°')));
  const flipIn = h('input', { type: 'checkbox', class: 'form-check-input' });

  // actions the pointer handlers and the tests share (coordinates in database units)
  const act = {
    rect: (x0, y0, x1, y1) => guard(() => { const l = lay(); const id = E.addRect(st.doc, st.cell, l.gds[0], l.gds[1], x0, y0, x1, y1); changed(); return id; }),
    poly: (pts) => guard(() => { const l = lay(); const id = E.addPoly(st.doc, st.cell, l.gds[0], l.gds[1], pts.flat()); changed(); return id; }),
    path: (pts, w) => guard(() => { const l = lay(); const id = E.addPath(st.doc, st.cell, l.gds[0], l.gds[1], pts.flat(), w ?? Math.round(num(widthIn.value) * K())); changed(); return id; }),
    label: (x, y, text) => guard(() => { const l = lay(), n = l.label || l.gds; const id = E.addLabel(st.doc, st.cell, n[0], n[1], x, y, text ?? labelIn.value); changed(); return id; }),
    place: (x, y, o = {}) => guard(() => { const target = o.cell || st.place; if (!target) throw new Error(t('chip.draw.place.none')); const id = E.addRef(st.doc, st.cell, { cell: target, x, y, angle: o.angle ?? Number(angleSel.value), flip: o.flip ?? flipIn.checked, nx: o.nx ?? num(arr.nx.value), ny: o.ny ?? num(arr.ny.value), dx: o.dx ?? Math.round(num(pitch.dx.value) * K()), dy: o.dy ?? Math.round(num(pitch.dy.value) * K()) }); changed(); return id; }),
    move: (ids, dx, dy) => guard(() => { E.move(st.doc, st.cell, ids, dx, dy); changed(); }),
    stretch: (id, part, dx, dy) => guard(() => { E.stretch(st.doc, st.cell, id, part, dx, dy); changed(); }),
    remove: (ids) => guard(() => { E.remove(st.doc, st.cell, ids); for (const i of ids) st.sel.delete(i); changed(); }),
    undo: () => undoB.click(), redo: () => redoB.click(),
  };
  const finish = () => { if (st.tool === 'poly' && st.pts.length >= 3) act.poly(st.pts); else if (st.tool === 'path' && st.pts.length >= 2) act.path(st.pts); st.pts = []; paint(); };
  const orthoPt = (p) => { if (!st.ortho || !st.pts.length) return p; const a = st.pts[st.pts.length - 1]; return Math.abs(p[0] - a[0]) >= Math.abs(p[1] - a[1]) ? [p[0], a[1]] : [a[0], p[1]]; };
  cv.addEventListener('pointerdown', (e) => {
    cv.focus(); if (e.button !== 0 && e.button !== 1) return;
    const [wx, wy] = world(e), p = [snap(wx), snap(wy)], tol = 5 / st.view.s * (globalThis.devicePixelRatio || 1);
    cv.setPointerCapture(e.pointerId);
    if (e.button === 1 || st.tool === 'select') {
      if (e.button === 0) {
        // one selected shape: an edge or a point near the pointer is stretched
        if (st.sel.size === 1) { const f = E.find(st.doc, st.cell, [...st.sel][0]); if (f && f.list === 'shapes') { const s = f.item; let part = -1;
          if (s.kind === 'rect') { const b = s.box, inY = wy >= b[1] - tol && wy <= b[3] + tol, inX = wx >= b[0] - tol && wx <= b[2] + tol; part = inY && Math.abs(wx - b[0]) < tol ? 0 : inY && Math.abs(wx - b[2]) < tol ? 2 : inX && Math.abs(wy - b[1]) < tol ? 1 : inX && Math.abs(wy - b[3]) < tol ? 3 : -1; }
          else for (let i = 0; i < s.xy.length; i += 2) if (Math.hypot(wx - s.xy[i], wy - s.xy[i + 1]) < tol) { part = i / 2; break; }
          if (part >= 0) { st.drag = { kind: 'stretch', id: s.id, part, from: p, last: p }; return; } } }
        const hits = E.hit(st.doc, st.cell, wx, wy, tol);
        if (hits.length) { const id = hits[0].id; if (e.shiftKey) { if (st.sel.has(id)) st.sel.delete(id); else st.sel.add(id); } else if (!st.sel.has(id)) { st.sel.clear(); st.sel.add(id); } st.drag = { kind: 'move', from: p, last: p, moved: false }; selInfo(); paint(); return; }
        if (!e.shiftKey) st.sel.clear(); selInfo();
      }
      st.drag = { kind: 'pan', x: e.clientX, y: e.clientY, v: { ...st.view } }; paint(); return;
    }
    if (!st.tech) { say.textContent = t('chip.draw.check.notech'); return; }
    if (st.tool === 'rect') { if (st.pts.length) { act.rect(st.pts[0][0], st.pts[0][1], p[0], p[1]); st.pts = []; } else { st.pts = [p]; st.drag = { kind: 'rect', from: p }; } }
    else if (st.tool === 'poly' || st.tool === 'path') { const q = orthoPt(p); if (e.detail >= 2) { finish(); return; } st.pts.push(q); }
    else if (st.tool === 'label') act.label(p[0], p[1]);
    else if (st.tool === 'place') act.place(p[0], p[1]);
    paint();
  });
  cv.addEventListener('pointermove', (e) => {
    const [wx, wy] = world(e), p = [snap(wx), snap(wy)]; st.cursor = st.tool === 'poly' || st.tool === 'path' ? orthoPt(p) : p;
    coord.textContent = t('chip.draw.at', { x: um(p[0], K()), y: um(p[1], K()) });
    const g = st.drag;
    if (g && g.kind === 'pan') { const r = cv.getBoundingClientRect(), k = cv.width / (r.width || 1) / g.v.s; st.view = { ...g.v, x: g.v.x - (e.clientX - g.x) * k, y: g.v.y + (e.clientY - g.y) * k }; }
    else if (g && g.kind === 'move' && (p[0] !== g.last[0] || p[1] !== g.last[1])) { if (!g.moved) { g.moved = true; guard(() => E.move(st.doc, st.cell, [...st.sel], p[0] - g.last[0], p[1] - g.last[1])); } else { const ids = new Set(st.sel), c = st.doc.cells[st.cell], dx = p[0] - g.last[0], dy = p[1] - g.last[1]; for (const s of c.shapes) if (ids.has(s.id)) { if (s.kind === 'rect') s.box = [s.box[0] + dx, s.box[1] + dy, s.box[2] + dx, s.box[3] + dy]; else for (let i = 0; i < s.xy.length; i += 2) { s.xy[i] += dx; s.xy[i + 1] += dy; } } for (const r of [...c.refs, ...c.labels]) if (ids.has(r.id)) { r.x += dx; r.y += dy; } } g.last = p; changed(); return; }   // one undo step for the whole drag
    else if (g && g.kind === 'stretch' && (p[0] !== g.last[0] || p[1] !== g.last[1])) { if (g.started) E.undo(st.doc); g.started = true; if (guard(() => E.stretch(st.doc, st.cell, g.id, g.part, p[0] - g.from[0], p[1] - g.from[1])) === undefined) g.started = false; g.last = p; changed(); return; }
    paint();
  });
  cv.addEventListener('pointerup', (e) => {
    const g = st.drag; st.drag = null;
    if (g && g.kind === 'rect') { const [wx, wy] = world(e), p = [snap(wx), snap(wy)]; if (p[0] !== g.from[0] && p[1] !== g.from[1]) { act.rect(g.from[0], g.from[1], p[0], p[1]); st.pts = []; } }
    paint();
  });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); const [wx, wy] = world(e), f = e.deltaY < 0 ? 1.25 : 0.8, s = Math.max(1e-4, Math.min(5, st.view.s * f)); st.view = { s, x: wx - (wx - st.view.x) * st.view.s / s, y: wy - (wy - st.view.y) * st.view.s / s }; paint(); }, { passive: false });
  cv.addEventListener('keydown', (e) => {
    if (e.key === 'Delete' || e.key === 'Backspace') { removeSel(); e.preventDefault(); }
    else if (e.key === 'Escape') { st.pts = []; st.sel.clear(); selInfo(); paint(); }
    else if (e.key === 'Enter') finish();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { (e.shiftKey ? redoB : undoB).click(); e.preventDefault(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { redoB.click(); e.preventDefault(); }
  });
  const coord = h('span', { class: 'cdw-muted', 'data-draw': 'coord' }), selLine = h('span', { class: 'cdw-muted', 'data-draw': 'selection' });
  function selInfo() {
    if (st.sel.size !== 1) { selLine.textContent = st.sel.size ? t('chip.draw.sel.n', { n: st.sel.size }) : ''; return; }
    const f = E.find(st.doc, st.cell, [...st.sel][0]); if (!f) { selLine.textContent = ''; return; }
    if (f.list === 'shapes') { const b = E.shapeBox(f.item), l = st.tech && st.tech.byGds.get(f.item.l + '/' + f.item.d); selLine.textContent = t('chip.draw.sel.shape', { kind: t('chip.draw.tool.' + f.item.kind), layer: l ? l.name : f.item.l + '/' + f.item.d, w: um(b[2] - b[0], K()), h: um(b[3] - b[1], K()) }); }
    else if (f.list === 'refs') selLine.textContent = t('chip.draw.sel.ref', { cell: f.item.cell, nx: f.item.nx, ny: f.item.ny });
    else selLine.textContent = t('chip.draw.sel.label', { text: f.item.text });
  }

  // ---------------------------------------------------------------- layers, devices, netlist, technology
  const layerBox = h('div', { class: 'cdw-layers', role: 'group', 'aria-label': t('chip.draw.layers'), 'data-draw': 'layers' });
  function drawLayers() { layerBox.replaceChildren(...(st.tech ? st.tech.layers : []).map((l) => h('button', { type: 'button', class: 'cdw-layer', 'aria-pressed': String(l.name === st.layer), 'data-draw-layer': l.name, 'data-bs-toggle': 'tooltip', 'data-bs-title': l.title + ' (' + l.gds.join('/') + ')', onclick: () => { st.layer = l.name; drawLayers(); const wr = st.tech.rules.find((r) => r.kind === 'width' && r.layer === l.name); if (wr) widthIn.value = String(wr.min); } }, h('span', { class: 'cdw-sw', style: 'background:' + l.color }), l.name))); tips(); }
  const devBox = h('div', { 'data-draw': 'devices' });
  let devState = { id: '', vals: {} };
  function drawDevices() {
    if (!st.tech) { devBox.replaceChildren(); return; }
    const kinds = deviceKinds(st.tech); if (!kinds.length) { devBox.replaceChildren(h('p', { class: 'cdw-note' }, t('chip.draw.dev.none'))); return; }
    if (!kinds.some((k) => k.id === devState.id)) devState = { id: kinds[0].id, vals: {} };
    const kind = kinds.find((k) => k.id === devState.id), dev = st.tech.devices[kind.id];
    const sel = h('select', { class: 'form-select form-select-sm cdw-in', style: 'width:auto', 'aria-label': t('chip.draw.dev.kind'), 'data-draw': 'devkind', onchange: () => { devState = { id: sel.value, vals: {} }; drawDevices(); } }, ...kinds.map((k) => h('option', { value: k.id, selected: k.id === kind.id }, t('chip.draw.dev.' + k.kind) + ' · ' + k.id)));
    const fields = kind.params.map((p) => { const plates = p.id === 'plates';
      const inp = plates ? h('select', { class: 'form-select form-select-sm cdw-in', style: 'width:auto', 'data-draw-param': p.id }, ...(dev.plates || []).map((pl, i) => h('option', { value: i }, pl.lower + ' / ' + pl.upper))) : h('input', { class: 'form-control form-control-sm cdw-in cdw-num', value: String(devState.vals[p.id] ?? p.value), inputmode: 'decimal', 'data-draw-param': p.id });
      inp.addEventListener('change', () => { devState.vals[p.id] = inp.value; });
      return h('label', {}, t('chip.draw.dev.p.' + p.id), inp, !plates && p.id !== 'nf' ? h('span', { class: 'cdw-muted' }, t('chip.draw.um')) : null); });
    const facts = dev.kind === 'mos' ? t('chip.draw.dev.mos.note', { model: dev.model }) : dev.kind === 'res' ? t('chip.draw.dev.res.note', { ohms: dev.sheetOhms ?? '?' }) : t('chip.draw.dev.cap.note');
    devBox.replaceChildren(h('div', { class: 'cdw-row' }, sel, ...fields, tbtn('bi-plus-lg', 'chip.draw.dev.make', () => makeDev(), { 'data-draw': 'makedev' })), h('p', { class: 'cdw-note cdw-muted' }, facts));
  }
  const makeDev = (id, params) => guard(() => {
    const kid = id || devState.id, p = params || Object.fromEntries([...devBox.querySelectorAll('[data-draw-param]')].map((n) => [n.getAttribute('data-draw-param'), num(n.value)]));
    const name = placeDevice(st.doc, st.tech, kid, p); st.place = name; refreshCells(); placeSel.value = name; setTool('place'); changed();
    say.textContent = t('chip.draw.dev.made', { name }); return name;
  });
  const netOut = h('textarea', { readonly: true, class: 'form-control cdw-in', 'aria-label': t('chip.draw.net.title'), 'data-draw': 'spice' }), netSay = h('div', { class: 'cdw-muted', 'data-draw': 'netsay' });
  const subIn = h('input', { type: 'checkbox', class: 'form-check-input' });
  const netlist = async () => {
    if (!st.tech) return null;
    const x = extractNetlist(st.doc, st.cell, st.tech, { subckt: subIn.checked }), name = st.cell.replace(/[^\w.-]+/g, '_') + '.spice';
    netOut.value = x.spice; await ctx.files.write(name, x.spice);
    ctx.problems?.set('draw-netlist', x.problems.map((p) => ({ code: p.code, severity: p.severity === 'note' ? 'note' : p.severity, text: p.text })));
    netSay.textContent = t('chip.draw.net.done', { name, devices: x.stats.devices, nets: x.stats.nets }) + (x.problems.length ? ' ' + x.problems.map((p) => p.text).slice(0, 3).join(' ') : '');
    return x;
  };

  // ---------------------------------------------------------------- parasitics (EC.15.2)
  const rcxOut = h('textarea', { readonly: true, class: 'form-control cdw-in', 'aria-label': t('chip.draw.rcx.title'), 'data-draw': 'rcx-out' }), rcxSay = h('div', { class: 'cdw-muted', 'data-draw': 'rcx-say' });
  const rcxGround = h('input', { class: 'form-control form-control-sm cdw-in cdw-num', value: '0', inputmode: 'decimal', 'aria-label': t('chip.draw.rcx.ground'), 'data-draw': 'rcx-ground' });
  let lastRcx = null;
  const parasitics = async () => {
    if (!st.tech) return null;
    if (!st.tech.rcx) { rcxSay.textContent = t('chip.draw.rcx.none'); return null; }
    const g = num(rcxGround.value), ground = g > 0 ? Object.fromEntries(st.tech.conductors.map((n) => [n, g])) : {};
    const x = extractParasitics(st.doc, st.cell, st.tech, { ground }); lastRcx = x;
    const base = st.cell.replace(/[^\w.-]+/g, '_');
    await ctx.files.write(base + '.rc.spice', x.spice); await ctx.files.write(base + '.post.spice', x.spiceDevices); await ctx.files.write(base + '.spef', x.spef);
    const fF = (v) => (v * 1e15).toFixed(4), lines = [t('chip.draw.rcx.head', { nets: x.stats.nets, nodes: x.stats.nodes, resistors: x.stats.resistors, caps: x.stats.caps })];
    for (const n of x.nets.slice(0, 40)) lines.push(n.name + ': ' + fF(n.cTotal) + ' fF (' + fF(n.cCoupling) + ' ' + t('chip.draw.rcx.coupling') + ')' + (n.reff.length ? ', ' + n.reff.slice(0, 3).map((r) => r.from + ' to ' + r.to + ' ' + (Number.isFinite(r.ohms) ? r.ohms.toPrecision(5) + ' Ω' : t('chip.draw.rcx.open'))).join('; ') : ''));
    if (x.coupling.length) { lines.push('', t('chip.draw.rcx.pairs')); for (const c of x.coupling.slice(0, 20)) lines.push(c.a + ' / ' + c.b + ': ' + fF(c.farads) + ' fF'); }
    rcxOut.value = lines.join('\n');
    ctx.problems?.set('draw-rcx', x.problems.map((p) => ({ code: p.code, severity: p.severity === 'note' ? 'note' : p.severity, text: p.text })));
    rcxSay.textContent = t('chip.draw.rcx.done', { a: base + '.rc.spice', b: base + '.post.spice', c: base + '.spef' });
    return x;
  };
  // ---------------------------------------------------------------- RF devices (EC.15.2)
  const rfOut = h('textarea', { readonly: true, class: 'form-control cdw-in', 'aria-label': t('chip.draw.rf.title'), 'data-draw': 'rf-out' }), rfSay = h('div', { class: 'cdw-muted', 'data-draw': 'rf-say' });
  const rfKind = h('select', { class: 'form-select form-select-sm cdw-in', style: 'width:auto', 'aria-label': t('chip.draw.rf.kind'), 'data-draw': 'rf-kind', onchange: () => rfFields() }, h('option', { value: 'spiral' }, t('chip.draw.rf.spiral')), h('option', { value: 'cap' }, t('chip.draw.rf.cap')));
  const rfIn = {}; const rfBox = h('div', { class: 'cdw-row', 'data-draw': 'rf-fields' });
  const rfDefs = { spiral: [['turns', 3], ['dOut', 100], ['w', 2], ['s', 1], ['freq', 2]], cap: [['w', 20], ['l', 30], ['plates', 1], ['freq', 1]] };
  function rfFields() { rfBox.replaceChildren(...rfDefs[rfKind.value].map(([k, v]) => { const i = h('input', { class: 'form-control form-control-sm cdw-in cdw-num', value: String(v), inputmode: 'decimal', 'data-draw-rf': k, 'aria-label': t('chip.draw.rf.p.' + k) }); rfIn[k] = i; return h('label', {}, t('chip.draw.rf.p.' + k), i, k === 'freq' ? h('span', { class: 'cdw-muted' }, t('chip.draw.rf.ghz')) : k === 'turns' || k === 'plates' ? null : h('span', { class: 'cdw-muted' }, t('chip.draw.um'))); })); }
  const rfVals = () => Object.fromEntries(Object.entries(rfIn).map(([k, i]) => [k, num(i.value)]));
  const rfCompute = (place = false) => guard(async () => {
    if (!st.tech) return null; const v = rfVals(), f = v.freq * 1e9, lines = [];
    if (rfKind.value === 'spiral') {
      const g = spiralInductor(st.tech, { turns: v.turns, dOut: v.dOut, w: v.w, s: v.s }), m = g.model, gg = g.geometry;
      lines.push(t('chip.draw.rf.sp.geom', { turns: gg.turns, d: gg.dOutUm, w: gg.wUm, s: gg.sUm, len: gg.lengthUm.toFixed(1), inner: gg.innerOpeningUm.toFixed(1) }), t('chip.draw.rf.sp.L', { L: (m.L * 1e9).toPrecision(4) }), t('chip.draw.rf.sp.R', { R: m.Rdc.toPrecision(4) }), t('chip.draw.rf.sp.C', { C: (m.Cs * 1e15).toPrecision(4) }), t('chip.draw.rf.sp.Q', { f: v.freq, Q: m.qAt(f).toPrecision(4) }), t('chip.draw.rf.sp.srf', { f: Number.isFinite(m.srf) ? (m.srf / 1e9).toPrecision(4) : '-' }), '', m.spice('spiral'));
      if (place) { const name = placeSpiral(st.doc, st.tech, { turns: v.turns, dOut: v.dOut, w: v.w, s: v.s }); st.place = name; refreshCells(); placeSel.value = name; setTool('place'); changed(); rfSay.textContent = t('chip.draw.rf.placed', { name }); await ctx.files.write(name + '.model.spice', m.spice('spiral')); }
      else rfSay.textContent = t('chip.draw.rf.computed');
      rfOut.value = lines.join('\n'); return { geometry: gg, model: m };
    }
    const m = plateCapModel(st.tech, { w: v.w, l: v.l, plates: v.plates });
    lines.push(t('chip.draw.rf.cap.C', { C: (m.C * 1e15).toPrecision(5), pair: m.lower + ' / ' + m.upper, d: m.density }), t('chip.draw.rf.cap.esr', { R: m.esr.toPrecision(4) }), t('chip.draw.rf.cap.Q', { f: v.freq, Q: m.qAt(f).toPrecision(4) }), '', m.spice('platecap'));
    if (place) { const name = makeDev('capacitor', { w: v.w, l: v.l, plates: v.plates }); await ctx.files.write(name + '.model.spice', m.spice('platecap')); rfSay.textContent = t('chip.draw.rf.placed', { name }); } else rfSay.textContent = t('chip.draw.rf.computed');
    rfOut.value = lines.join('\n'); return { model: m };
  });
  const techBox = h('div', { 'data-draw': 'techinfo' });
  function drawTech() {
    if (!st.tech) { techBox.replaceChildren(); return; }
    techBox.replaceChildren(h('p', { class: 'cdw-note' }, st.tech.note),
      h('ul', { class: 'cdw-list' }, ...st.tech.sources.map((s) => h('li', {}, h('span', {}, s.title + (s.read ? ' (' + t('chip.draw.tech.read', { date: s.read }) + ')' : '') + ' '), s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.url) : null))),   // i18n-ignore: attribute value, not text
      st.tech.notChecked.length ? h('p', { class: 'cdw-note' }, t('chip.draw.tech.notchecked')) : null, h('ul', { class: 'cdw-list' }, ...st.tech.notChecked.map((s) => h('li', {}, s))));
  }

  root.append(
    h('p', { class: 'cdw-note', 'data-draw': 'honest' }, h('i', { class: 'bi bi-info-circle', 'aria-hidden': 'true' }), ' ', t('chip.draw.honest')),
    h('div', { class: 'cdw-row' }, techSel, fileSel, tbtn('bi-save', 'chip.draw.save', save, { 'data-draw': 'save' }), tbtn('', 'chip.draw.export.gds', () => exportAs('gds'), { 'data-draw': 'gds' }), tbtn('', 'chip.draw.export.oas', () => exportAs('oasis'), { 'data-draw': 'oas' })),
    h('div', { class: 'cdw-row' }, h('label', {}, t('chip.draw.cell'), cellSel), nameIn, tbtn('bi-plus-lg', 'chip.draw.newcell', newCell, { 'data-draw': 'newcell' }), ibtn('bi-x-lg', 'chip.draw.cell.remove', dropCell, { 'data-draw': 'dropcell' })),
    h('div', { class: 'cdw-row' }, toolBar, h('div', { class: 'btn-group', role: 'group' }, undoB, redoB), ibtn('bi-x-lg', 'chip.draw.delete', removeSel, { 'data-draw': 'delete' }), ibtn('bi-arrows-fullscreen', 'chip.draw.fit', fit, { 'data-draw': 'fit' }),
      h('label', { 'data-draw-for': 'poly path' }, orthoIn, t('chip.draw.ortho')),   // i18n-ignore: attribute value, not text
      h('label', { 'data-draw-for': 'path' }, t('chip.draw.path.width'), widthIn, h('span', { class: 'cdw-muted' }, t('chip.draw.um'))),
      h('span', { 'data-draw-for': 'poly path' }, tbtn('bi-check-lg', 'chip.draw.finish', finish, { 'data-draw': 'finish' })),   // i18n-ignore: attribute value, not text
      h('label', { 'data-draw-for': 'label' }, t('chip.draw.label.text'), labelIn),
      h('span', { class: 'cdw-row', 'data-draw-for': 'place' }, h('label', {}, t('chip.draw.place.cell'), placeSel), h('label', {}, t('chip.draw.place.nx'), arr.nx), h('label', {}, t('chip.draw.place.ny'), arr.ny), h('label', {}, t('chip.draw.place.dx'), pitch.dx), h('label', {}, t('chip.draw.place.dy'), pitch.dy), h('label', {}, t('chip.draw.place.angle'), angleSel), h('label', {}, flipIn, t('chip.draw.place.flip')))),
    cv, h('div', { class: 'cdw-row' }, coord, selLine), say,
    fold('chip.draw.layers', true, 'layers', layerBox),
    fold('chip.draw.checks', true, 'checks', checkHead, checkList),
    fold('chip.draw.dev.title', true, 'devices', devBox),
    fold('chip.draw.net.title', false, 'netlist', h('p', { class: 'cdw-note cdw-muted' }, t('chip.draw.net.about')), h('div', { class: 'cdw-row' }, tbtn('bi-file-earmark-text', 'chip.draw.net.write', netlist, { 'data-draw': 'netlist' }), h('label', {}, subIn, t('chip.draw.net.subckt'))), netSay, netOut),
    fold('chip.draw.rcx.title', false, 'parasitics', h('p', { class: 'cdw-note cdw-muted' }, t('chip.draw.rcx.about')), h('div', { class: 'cdw-row' }, tbtn('bi-diagram-3', 'chip.draw.rcx.run', parasitics, { 'data-draw': 'rcx' }), h('label', {}, t('chip.draw.rcx.ground'), rcxGround, h('span', { class: 'cdw-muted' }, 'aF/µm²'))), rcxSay, rcxOut),
    fold('chip.draw.rf.title', false, 'rf', h('p', { class: 'cdw-note cdw-muted' }, t('chip.draw.rf.about')), h('div', { class: 'cdw-row' }, rfKind, rfBox), h('div', { class: 'cdw-row' }, tbtn('bi-calculator', 'chip.draw.rf.compute', () => rfCompute(false), { 'data-draw': 'rf-compute' }), tbtn('bi-plus-lg', 'chip.draw.rf.place', () => rfCompute(true), { 'data-draw': 'rf-place' })), rfSay, rfOut),
    fold('chip.draw.tech.title', false, 'tech', techBox));
  rfFields(); await refreshFiles(); refreshCells(); await loadTech('@open130'); setTool('select'); tips();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => paint()) : null; if (ro) ro.observe(cv);
  requestAnimationFrame(() => fit());
  const handle = { st, act, fit, paint, runCheck, setTool, loadTech, makeDev, netlist, parasitics, rf: { compute: rfCompute, kind: rfKind, fields: rfIn }, lastRcx: () => lastRcx, newCell, save, exportAs, open: openFileNamed, setLayer: (n) => { st.layer = n; drawLayers(); }, setCell: (n) => { if (st.doc.cells[n]) { st.cell = n; st.sel.clear(); refreshCells(); changed(true); fit(); } }, E };
  root._draw = handle; globalThis.ccChipDraw = handle;
  return { refresh: refreshFiles, destroy: () => { if (ro) ro.disconnect(); if (globalThis.ccChipDraw === handle) delete globalThis.ccChipDraw; } };
}

export function panels(ctx) {
  const w = words(ctx), title = w('chip.draw.title');
  return [{ id: 'chip-draw', title: title === 'chip.draw.title' ? 'Draw' : title, mount: (el, c) => mountDraw(el, c || ctx) }];
}
