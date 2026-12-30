/* SPDX-License-Identifier: Apache-2.0 */
/**
 * templates-ui.js — corridor templates in CivilCraft (0.9 SU.1110 + WB.6, session `civil-templates-09`). The numbers are
 * templates.js and corridor.js (bin/test-civilcraft-templates.mjs); this file is the dialogs and the Properties blocks.
 *
 *   createTemplates(ctx) → { command(c), corridorBlock(a, c, key, item), moreCorridors(a), terrainBlock(), materialsBlock(),
 *                            sceneItems(), library, openManager(), openEditor(tpl) }
 *   ctx = { root, el, project: () => Project, units: () => 'ft'|'m', numInput, say, download(text, name, type), fileStem(),
 *           showProject() (select nothing, so Properties shows the project) }
 *
 * Where a person reaches it:
 *   Design › More › Corridor templates… (command `corridor-templates`): the template manager — the project's templates, My
 *     library (this browser, localStorage `civilcraft.templates`, reused in every project), the examples (marked for checking by
 *     an engineer), Import / Export a .cctemplates.json file; New, Edit, Copy → the template editor (the creation tool): params,
 *     points with their constraints (slope, offset and rise, vertical, daylight, to the ground, wall) and targets, components,
 *     a live drawing and the template's problems.
 *   An alignment's Properties › Corridor › "Build from templates by station": regions (a start station each), each side's
 *     pavement templates and its own end condition, each use's values and point targets; the corridor's From / To; "Corridors on
 *     this alignment" adds more corridors on other station ranges.
 *   Design › More › Terrain templates… (command `terrain-templates`) and the project's Properties: templates draped on a terrain
 *     inside a parcel, pad or closed feature line, with each layer's area and volume; the volumes go into Earthwork ›
 *     Materials and the quantities file for TakeoffCraft.
 * Every change to the project is one undo step (project.change).
 */

import { stylesOf } from './element-styles.js';
import { styleSelect, putStyle } from './element-styles-ui.js';
import { readCodeList, openCodeList } from './element-codelist.js';
import { t, has } from './i18n.js';
import { takeNumber } from './history/ids.js';   // 0.11 DC.27: the project's counter (session tags)
import { fixed, formatStation, readCommas } from './units.js';
import { buildAlignment } from './alignment.js';
import { flatten as flattenLine } from './featureline.js';
import { MAX_KEYS, MAX_RANGES, cleanRanges } from './feature-templates.js';
import { TPL_KINDS, POINT_KINDS, kindOfStyle, PARAM_KINDS, MAX_POINTS, MAX_COMPS, MAX_PARAMS, MAX_REGIONS, MAX_USES, MAX_NAMED, TPL_EXT,
  cleanTemplate, templateProblems, bindingCheck, namedValueAt, evalTemplate, exampleTemplates, templatesFile, readTemplatesFile, endKind, paramValue } from './templates.js';
import { targetSources } from './targets-ui.js';
import { targetPickButton, lazyList } from './target-pick-ui.js';   // 0.13.2 #2598
import { CORRIDOR_LINES } from './corridor.js';
import { LAYERS } from './scene.js';
import { ttShapes, regionOutlines, regionHas, regionBounds, makeRegion } from './terrain-regions.js';   // 0.13 FX.779 (+ FX.845: the pick button)
import { createPointControlsUi } from './point-controls-ui.js';   // 0.13 WB.10
import * as AD from './apply-draft.js';   // 0.15 FX.1070: a new terrain template is a draft until Apply; a change to an applied one waits
import { applyBar } from './apply-draft-ui.js';
import { editCorridor, applyCorridor, discardCorridor } from './apply-pc.js';   // 0.15 FX.1088: a corridor's stations, widths and templates wait for Apply
import { shapeField } from './shape-pick-ui.js';   // 0.15 FX.1071
import { stationBox } from './station-box.js';   // 0.13.2 #2564: 10+00 or 1000 in every station box, and a Pick button on the alignment

const STORE = 'civilcraft.templates';
if (!LAYERS.some((l) => l.name === 'C-TOPO-TMPL')) LAYERS.push({ name: 'C-TOPO-TMPL', token: 'green', aci: 3, get label() { return t('tpl.layer'); } });

/** A stored name: a text key (examples) shown in the reader's language, else the person's own words. */
export const label = (s) => (typeof s === 'string' && /^tpl\.[a-z0-9.]+$/.test(s) && has(s) ? t(s) : s || '');
/** A copy of a template with its key names turned into words (what goes into a project or the library). */
function worded(tpl) {
  const c = JSON.parse(JSON.stringify(tpl));
  c.name = label(c.name); c.note = label(c.note);
  for (const k of c.components || []) { k.name = label(k.name); k.material = label(k.material); }
  for (const p of c.points || []) { if (p.name) p.name = label(p.name); if (p.material) p.material = label(p.material); }
  return c;
}

export function createTemplates(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const U = () => ctx.units();
  const uShort = () => (U() === 'm' ? 'm' : 'ft');
  const area = () => (U() === 'm' ? 'sq m' : 'sq ft');   // i18n-ignore: unit abbreviations as the app writes them
  const vol = (v) => (U() === 'm' ? fixed(v, 1) + ' m³' : fixed(v / 27, 1) + ' CY');   // i18n-ignore: unit abbreviations
  const btn = (text, onclick, data = {}, extra = {}) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick, ...Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])), ...extra }, text);
  const icon = (ic, title, onclick, data = {}, disabled = false) => el('button', { type: 'button', className: 'cv-x btn-icon-cc', 'aria-label': title, title, disabled, onclick, ...Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])) }, el('i', { className: 'bi ' + ic, 'aria-hidden': 'true' }));

  const pcUi = createPointControlsUi({ el, ctx, btn, icon, label, P });   // 0.13 WB.10: template point controls

  // ------------------------------------------------------------------------------------------ the library (this browser)
  const library = {
    list() { try { const v = JSON.parse(localStorage.getItem(STORE) || 'null'); return readTemplatesFile(v, U()).templates.map((x) => ({ ...x, source: 'mine' })); } catch { return []; } },
    save(list) { try { localStorage.setItem(STORE, JSON.stringify(templatesFile(list.slice(0, 200)))); return true; } catch { ctx.say(t('tpl.lib.blocked')); return false; } },
    add(tpl) { const c = worded(tpl); const list = this.list(); c.id = 'my' + Date.now().toString(36) + list.length; delete c.check; list.push(c); return this.save(list) ? c : null; },
    remove(id) { this.save(this.list().filter((x) => x.id !== id)); },
  };
  /** Copy a template into a project state (inside a change); returns the new id. */
  function addToState(s, tpl) {
    const c = cleanTemplate(worded(tpl), s.units);
    if (!c) return null;
    const n = takeNumber(s);   // 0.11 DC.27
    c.id = 'tp' + n; c.source = 'project';
    if (tpl.check) c.check = true;
    (s.templates ||= []).push(c);
    return c.id;
  }
  /** Copy a template into the project (one undo step); returns the new id. */
  function addToProject(tpl) {
    let id = null;
    P().change(t('tpl.undo.add'), (s) => { id = addToState(s, tpl); });
    return id;
  }
  /** An example in the project (inside a change): the copy already there, else a new copy. */
  function exampleIn(s, exId) {
    const ex = exampleTemplates(s.units).find((x) => x.id === 'ex-' + exId);
    const have = (s.templates || []).find((x) => x.name === label(ex.name) && x.check);
    return have ? have.id : addToState(s, ex);
  }
  const projectTpls = (kinds) => (P().state.templates || []).filter((x) => !kinds || kinds.includes(x.kind));

  // ------------------------------------------------------------------------------------------ the manager dialog
  function openManager() {
    const did = 'cv-tpl-mgr';
    root().querySelector('#' + did)?.remove();
    const body = el('div', { className: 'cv-dlg-body' });
    const dlg = el('dialog', { className: 'cv-dialog cv-tpl-dlg', id: did, 'aria-labelledby': did + '-t', 'data-tpl-manager': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: did + '-t' }, t('tpl.mgr.title')), icon('bi-x-lg', t('tpl.close'), () => dlg.close())),
        body,
        el('div', { className: 'cv-dlg-foot' },
          btn(t('tpl.mgr.new'), () => openEditor(null), { 'tpl-new': '' }),
          btn(t('tpl.mgr.import'), () => file.click(), { 'tpl-import': '' }),
          btn(t('tpl.mgr.export'), exportFile, { 'tpl-export': '' }, { disabled: !projectTpls().length }),
          btn(t('tpl.close'), () => dlg.close(), { 'tpl-close': '' }))));
    const file = el('input', { type: 'file', accept: '.json,' + TPL_EXT, hidden: true, 'data-tpl-file': '' });
    file.addEventListener('change', async () => { const f = file.files?.[0]; if (f) importText(await f.text(), f.name); file.value = ''; draw(); });
    dlg.append(file);
    const row = (x, where) => {
      const kind = t('tpl.kind.' + x.kind) + (x.kind === 'end' && endKind(x) ? ' · ' + t('tpl.end.' + endKind(x)) : '');
      const acts = [];
      if (where === 'project') {
        acts.push(btn(t('tpl.mgr.edit'), () => openEditor(x), { 'tpl-edit': x.id }));
        acts.push(btn(t('tpl.mgr.tolib'), () => { if (library.add(x)) { ctx.say(t('tpl.lib.added', { name: label(x.name) })); draw(); } }, { 'tpl-tolib': x.id }));
        const used = usesOf(x.id);
        acts.push(icon('bi-trash3', used ? t('tpl.mgr.inuse', { name: label(x.name), n: used }) : t('tpl.mgr.remove', { name: label(x.name) }), () => { P().change(t('tpl.undo.remove'), (s) => { s.templates = s.templates.filter((y) => y.id !== x.id); if (!s.templates.length) delete s.templates; }); draw(); }, { 'tpl-remove': x.id }, used > 0));
      } else {
        acts.push(btn(t('tpl.mgr.use'), () => { const id = addToProject(x); ctx.say(t('tpl.added', { name: label(x.name) })); draw(); if (id) ctx.refresh?.(); }, { 'tpl-use': x.id }));
        if (where === 'mine') acts.push(icon('bi-trash3', t('tpl.mgr.remove', { name: label(x.name) }), () => { library.remove(x.id); draw(); }, { 'tpl-libremove': x.id }));
      }
      return el('tr', { 'data-tpl-row': x.id },
        el('td', { className: 'cv-tpl-thumb' }, preview(x, { w: 120, h: 48 })),
        el('td', {}, el('strong', {}, label(x.name)), x.check ? el('span', { className: 'cv-badge', 'data-tpl-check': '' }, t('tpl.check')) : '', el('div', { className: 'cv-note' }, kind)),
        el('td', { className: 'cv-tpl-acts' }, el('div', {}, ...acts)));
    };
    const table = (list, where, empty) => (list.length ? el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', ['data-tpl-list']: where }, el('tbody', {}, ...list.map((x) => row(x, where))))) : el('p', { className: 'cv-note', ['data-tpl-empty']: where }, empty));
    function draw() {
      body.replaceChildren(
        el('p', { className: 'cv-note' }, t('tpl.mgr.lede')),
        el('h3', { className: 'cv-h3' }, t('tpl.mgr.project')), table(projectTpls(), 'project', t('tpl.mgr.project.none')),
        el('h3', { className: 'cv-h3' }, t('tpl.mgr.mine')), el('p', { className: 'cv-note' }, t('tpl.mgr.mine.note')), table(library.list(), 'mine', t('tpl.mgr.mine.none')),
        el('h3', { className: 'cv-h3' }, t('tpl.mgr.examples')), el('div', { className: 'cv-report', 'data-tpl-examples-note': '' }, el('p', {}, t('tpl.mgr.examples.note'))), table(exampleTemplates(U()), 'examples', ''));
      dlg.querySelector('[data-tpl-export]')?.toggleAttribute('disabled', !projectTpls().length);
    }
    draw();
    dlg.addEventListener('close', () => dlg.remove());
    managerRedraw = draw;
    root().append(dlg);
    dlg.showModal();
  }
  let managerRedraw = null;
  const root = () => ctx.root;
  function usesOf(id) {
    let n = 0;
    for (const a of P().state.alignments) for (const c of [a.corridor, ...(a.corridors || [])]) for (const r of c?.regions || []) for (const sd of [r.L, r.R]) for (const u of [...sd.uses, sd.end]) if (u?.tpl === id) n++;
    for (const x of P().state.terrainTemplates || []) if (x.tpl === id) n++;
    return n;
  }
  function exportFile() {
    const list = projectTpls().map(worded);
    ctx.download(JSON.stringify(templatesFile(list), null, 1), ctx.fileStem() + TPL_EXT, 'application/json');
    ctx.say(t('tpl.exported', { n: list.length }));
  }
  /** Import a .cctemplates.json: every template into My library AND the project (one undo step). */
  function importText(text, name) {
    let obj = null;
    try { obj = JSON.parse(text); } catch { ctx.say(t('tpl.file.notjson', { name })); return 0; }
    const r = readTemplatesFile(obj, U());
    if (!r.templates.length) { ctx.say(r.notes[0] ? t('tpl.file.' + r.notes[0].code, r.notes[0].vars || {}) : t('tpl.file.none', { name })); return 0; }
    P().change(t('tpl.undo.import'), (s) => { for (const x of r.templates) addToState(s, x); });
    for (const x of r.templates) library.add(x);
    ctx.say(t('tpl.imported', { n: r.templates.length, name }) + (r.notes.length ? ' ' + t('tpl.file.' + r.notes[0].code, r.notes[0].vars || {}) : ''));
    return r.templates.length;
  }

  // ------------------------------------------------------------------------------------------ the drawing of a template
  function preview(tpl, { w = 360, h = 200, params = {}, labels = false } = {}) {
    const cv = el('canvas', { width: w * 2, height: h * 2, style: `width:${w}px;height:${h}px`, className: 'cv-tpl-canvas', role: 'img', 'aria-label': t('tpl.ed.drawing', { name: label(tpl?.name) }) });
    requestAnimationFrame(() => drawTemplate(cv, tpl, { params, labels }));
    return cv;
  }
  function drawTemplate(cv, tpl, { params = {}, labels = false } = {}) {
    const g = cv.getContext('2d');
    if (!g || !tpl) return;
    const cs = getComputedStyle(cv), ink = cs.getPropertyValue('--ink').trim() || '#222', line = cs.getPropertyValue('--line').trim() || '#999';
    const fills = ['--layer-ochre', '--layer-blue', '--layer-green', '--layer-magenta', '--layer-cyan', '--layer-orange'].map((k) => cs.getPropertyValue(k).trim() || '#c90');
    const r = evalTemplate(tpl, { params });
    const all = [...r.pts.values(), ...r.comps.flatMap((c) => c.poly)];
    let x0 = Math.min(...all.map((p) => p.o)), x1 = Math.max(...all.map((p) => p.o)), z0 = Math.min(...all.map((p) => p.z)), z1 = Math.max(...all.map((p) => p.z));
    if (!(x1 - x0 > 1e-9)) { x0 -= 1; x1 += 1; }
    if (!(z1 - z0 > 1e-9)) { z0 -= 0.5; z1 += 0.5; }
    const W = cv.width, H = cv.height, pad = 14 * (labels ? 2 : 1);
    const k = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (z1 - z0));   // true shape (no exaggeration)
    const X = (o) => pad + (o - x0) * k + ((W - 2 * pad) - (x1 - x0) * k) / 2, Z = (z) => H - pad - (z - z0) * k - ((H - 2 * pad) - (z1 - z0) * k) / 2;
    g.clearRect(0, 0, W, H);
    r.comps.forEach((c, i) => {
      g.beginPath(); c.poly.forEach((p, j) => (j ? g.lineTo(X(p.o), Z(p.z)) : g.moveTo(X(p.o), Z(p.z)))); g.closePath();
      g.globalAlpha = 0.35; g.fillStyle = fills[i % fills.length]; g.fill(); g.globalAlpha = 1; g.strokeStyle = line; g.lineWidth = 1.5; g.stroke();
    });
    const o = r.pts.get('0');
    g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(X(o.o) - 8, Z(o.z)); g.lineTo(X(o.o) + 8, Z(o.z)); g.moveTo(X(o.o), Z(o.z) - 8); g.lineTo(X(o.o), Z(o.z) + 8); g.stroke();
    let prev = o;
    for (const p of r.top) {
      g.setLineDash(p.kind === 'preview' ? [6, 4] : []);
      g.lineWidth = 3; g.strokeStyle = ink; g.beginPath(); g.moveTo(X(prev.o), Z(prev.z)); g.lineTo(X(p.o), Z(p.z)); g.stroke();
      prev = p;
    }
    g.setLineDash([]);
    if (labels) {
      g.fillStyle = ink; g.font = '20px system-ui, sans-serif';
      for (const p of r.pts.values()) { g.beginPath(); g.arc(X(p.o), Z(p.z), 4, 0, 2 * Math.PI); g.fill(); g.fillText(p.code, X(p.o) + 6, Z(p.z) - 6); }
    }
  }

  // ------------------------------------------------------------------------------------------ the creation tool (editor)
  function openEditor(src) {
    const did = 'cv-tpl-ed';
    root().querySelector('#' + did)?.remove();
    const base = src ? worded(src) : { name: t('tpl.ed.newname'), kind: 'pavement', note: '', params: [], points: [{ code: 'P1', from: '0', kind: 'slope', dx: U() === 'm' ? 3 : 10, slope: -0.02, top: true }], components: [] };
    const d = JSON.parse(JSON.stringify(base));   // the draft; nothing in the project changes until Save
    const editingId = src?.source === 'project' ? src.id : null;
    const body = el('div', { className: 'cv-dlg-body' }), probs = el('div', { 'data-tpl-problems': '', 'aria-live': 'polite' });
    const canvas = el('canvas', { width: 720, height: 400, style: 'width:360px;height:200px', className: 'cv-tpl-canvas', role: 'img', 'data-tpl-preview': '', 'aria-label': t('tpl.ed.drawing', { name: d.name }) });
    const redraw = () => { drawTemplate(canvas, cleanTemplate(d, U()) || d, { labels: true }); const c = cleanTemplate(d, U()); const ps = [...(c ? templateProblems(c) : [{ code: 'empty' }]), ...bindingCheck(d).problems.map((p) => ({ ...p, code: 'bind.' + p.code }))]; probs.replaceChildren(...(ps.length ? [el('ul', { className: 'cv-report is-error' }, ...ps.map((p) => el('li', { 'data-tpl-problem': p.code }, t('tpl.prob.' + p.code, { at: p.at || '', ...(p.vars || {}) }))))] : [el('p', { className: 'cv-note', 'data-tpl-ok': '' }, t('tpl.ed.ok'))])); };
    const txt = (v, on, attrs = {}) => { const i = el('input', { type: 'text', className: 'cv-input', value: v ?? '', ...attrs }); i.addEventListener('change', () => { on(i.value); redraw(); }); return i; };
    // a number field: a number, or a param key (with a leading - for its negative)
    const numKey = (v, on, attrs) => txt(v === undefined ? '' : String(v), (s) => { const x = s.trim(), n = Number(readCommas(x)); on(x === '' ? undefined : Number.isFinite(n) ? n : x); }, { style: 'width:4.6rem', ...attrs });
    const sel = (v, opts, on, attrs = {}) => { const s = el('select', { className: 'cv-select', ...attrs }, ...opts.map(([val, lab]) => el('option', { value: val, selected: val === v }, lab))); s.addEventListener('change', () => { on(s.value); draw(); }); return s; };
    // s-3037: element style and Existing (No unless said) of a point or a component; the code list fills them for a code it knows
    const styles = stylesOf(P().state);
    const listId = did + '-codes';
    const styled = (o, types, what, attr, i) => {
      // s-3194: a component has no kind box of its own; its style says the kind, and Default names the kind it keeps
      const comp = attr === 'c';
      const es = styleSelect(el, styles, types, o.es, (v) => { putStyle(o, 'es', v); if (comp) { const k = kindOfStyle(v); if (k) o.kind = k; draw(); } }, { 'aria-label': t('es.field.of', { name: what }), ['data-tpl-' + attr + 'es']: i });
      if (comp && o.kind && o.kind !== 'other') es.options[0].textContent = t('es.default.kind', { kind: t('tpl.ck.' + o.kind) });
      const ex = el('select', { className: 'cv-select', 'aria-label': t('es.existing.of', { name: what }), ['data-tpl-' + attr + 'ex']: i }, el('option', { value: 'no' }, t('es.no')), el('option', { value: 'yes' }, t('es.yes')));
      ex.value = o.existing ? 'yes' : 'no';
      ex.addEventListener('change', () => putStyle(o, 'existing', ex.value === 'yes'));
      return [el('td', {}, es), el('td', {}, ex)];
    };
    const fromList = (p) => { const hit = readCodeList().find((r) => r.code === p.code); if (hit) { putStyle(p, 'es', hit.es); putStyle(p, 'existing', hit.existing); } };
    function draw() {
      const codes = ['0', ...d.points.map((p) => p.code)];
      const head = el('div', { className: 'cv-props' },
        el('label', { for: 'cv-tpl-name' }, t('tpl.ed.name')), txt(d.name, (v) => { d.name = v; }, { id: 'cv-tpl-name', maxLength: 80, 'data-tpl-name': '' }),
        el('label', { for: 'cv-tpl-kind' }, t('tpl.ed.kind')), sel(d.kind, TPL_KINDS.map((k) => [k, t('tpl.kind.' + k)]), (v) => { d.kind = v; }, { id: 'cv-tpl-kind', 'data-tpl-kind': '' }),
        el('label', { for: 'cv-tpl-note' }, t('tpl.ed.note')), txt(d.note, (v) => { d.note = v; }, { id: 'cv-tpl-note', maxLength: 500 }));
      // params
      const prow = d.params.map((p, i) => el('tr', { 'data-tpl-param': i },
        el('td', {}, txt(p.key, (v) => { p.key = v.trim(); }, { 'aria-label': t('tpl.ed.p.key', { n: i + 1 }), style: 'width:6rem', 'data-tpl-pkey': i })),
        el('td', {}, numKey(p.value, (v) => { p.value = Number(v); }, { 'aria-label': t('tpl.ed.p.value', { n: i + 1 }), 'data-tpl-pvalue': i })),
        el('td', {}, sel(p.kind, PARAM_KINDS.map((k) => [k, t('tpl.pk.' + k)]), (v) => { p.kind = v; }, { 'aria-label': t('tpl.ed.p.kind', { n: i + 1 }) })),
        el('td', {}, icon('bi-x', t('tpl.ed.p.remove', { key: p.key }), () => { d.params.splice(i, 1); draw(); }))));
      // points
      const fields = { slope: ['dx', 'slope'], delta: ['dx', 'dz'], vertical: ['dz'], daylight: ['cut', 'fill'], ground: ['dx'], wall: ['dx'] };
      const ptrow = d.points.map((p, i) => {
        const fs = fields[p.kind] || [];
        const cells = ['dx', 'dz', 'slope', 'cut', 'fill'].map((f) => el('td', {}, fs.includes(f) ? numKey(p[f], (v) => { p[f] = v; }, { 'aria-label': t('tpl.ed.pt.field', { code: p.code, what: t('tpl.f.' + f) }), ['data-tpl-' + f]: i }) : ''));
        const canTarget = p.kind === 'slope' || p.kind === 'delta' || p.kind === 'vertical';
        return el('tr', { 'data-tpl-point': i },
          el('td', {}, txt(p.code, (v) => { const nv = v.trim().toUpperCase(); for (const q of d.points) if (q.from === p.code) q.from = nv; for (const c of d.components) c.pts = c.pts.map((x) => (x === p.code ? nv : x)); p.code = nv; fromList(p); draw(); }, { style: 'width:4.5rem', 'aria-label': t('tpl.ed.pt.code', { n: i + 1 }), 'data-tpl-code': i, list: listId })),
          el('td', {}, sel(p.from, codes.slice(0, i + 1).map((c) => [c, c === '0' ? t('tpl.ed.origin') : c]), (v) => { p.from = v; }, { 'aria-label': t('tpl.ed.pt.from', { code: p.code }), 'data-tpl-from': i })),
          el('td', {}, sel(p.kind, POINT_KINDS.map((k) => [k, t('tpl.pt.' + k)]), (v) => { p.kind = v; }, { 'aria-label': t('tpl.ed.pt.kind', { code: p.code }), 'data-tpl-ptkind': i })),
          ...cells,
          el('td', {}, el('input', { type: 'checkbox', checked: p.top || p.kind === 'wall', disabled: p.kind === 'wall', 'aria-label': t('tpl.ed.pt.top', { code: p.code }), 'data-tpl-top': i, onchange: (e) => { p.top = e.target.checked; redraw(); } })),
          el('td', {}, canTarget ? sel(p.target || '', [['', t('tpl.tg.none')], ['width', t('tpl.tg.width')], ['elev', t('tpl.tg.elev')]].filter(([k]) => p.kind !== 'vertical' || k !== 'width'), (v) => { if (v) p.target = v; else delete p.target; }, { 'aria-label': t('tpl.ed.pt.target', { code: p.code }), 'data-tpl-target': i }) : ''),
          ...styled(p, ['Template feature'], p.code, 'pt', i),
          el('td', { style: 'white-space:nowrap' },
            icon('bi-arrow-up', t('tpl.ed.up', { code: p.code }), () => { [d.points[i - 1], d.points[i]] = [d.points[i], d.points[i - 1]]; draw(); }, {}, i === 0),
            icon('bi-x', t('tpl.ed.pt.remove', { code: p.code }), () => { d.points.splice(i, 1); draw(); }, { 'tpl-ptremove': i })));
      });
      // components
      const crow = d.components.map((c, i) => el('tr', { 'data-tpl-comp': i },
        el('td', {}, txt(c.name, (v) => { c.name = v; }, { 'aria-label': t('tpl.ed.c.name', { n: i + 1 }), style: 'width:7rem', 'data-tpl-cname': i })),
        el('td', {}, txt(c.material, (v) => { c.material = v; }, { 'aria-label': t('tpl.ed.c.material', { n: i + 1 }), style: 'width:7rem' })),
        el('td', {}, txt(c.pts.join(' '), (v) => { c.pts = v.trim().toUpperCase().split(/[\s,]+/).filter(Boolean); }, { 'aria-label': t('tpl.ed.c.pts', { n: i + 1 }), style: 'width:11rem', 'data-tpl-cpts': i })),
        ...styled(c, ['Template Component'], c.name || String(i + 1), 'c', i),
        el('td', {}, icon('bi-x', t('tpl.ed.c.remove', { n: i + 1 }), () => { d.components.splice(i, 1); draw(); }))));
      const th = (keys) => el('thead', {}, el('tr', {}, ...keys.map((k) => el('th', { scope: 'col' }, k ? t(k) : ''))));
      const codeList = el('datalist', { id: listId }, ...readCodeList().map((r) => el('option', { value: r.code }, r.es || '')));
      body.replaceChildren(
        el('p', { className: 'cv-note' }, t('tpl.ed.lede')),
        head, ...(d.kind === 'site' ? [el('p', { className: 'cv-note', 'data-tpl-site-note': '' }, t('tpl.kind.site.hint'))] : []), el('div', { className: 'cv-tpl-draw' }, canvas, el('p', { className: 'cv-note' }, t('tpl.ed.drawnote'))), probs,
        el('h3', { className: 'cv-h3' }, t('tpl.ed.params')), el('p', { className: 'cv-note' }, t('tpl.ed.params.note')),
        el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-tpl-params': '' }, th(['tpl.ed.p.k', 'tpl.ed.p.v', 'tpl.ed.p.kd', '']), el('tbody', {}, ...prow))),
        el('div', { className: 'cv-actions' }, btn(t('tpl.ed.p.add'), () => { let n = d.params.length + 1; while (d.params.some((p) => p.key === 'p' + n)) n++; d.params.push({ key: 'p' + n, value: 1, kind: 'len' }); draw(); }, { 'tpl-padd': '' }, { disabled: d.params.length >= MAX_PARAMS })),
        el('h3', { className: 'cv-h3' }, t('tpl.ed.points')), el('p', { className: 'cv-note' }, t('tpl.ed.points.note')),
        el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-tpl-points': '' }, th(['tpl.ed.pt.c', 'tpl.ed.pt.f', 'tpl.ed.pt.k', 'tpl.f.dx', 'tpl.f.dz', 'tpl.f.slope', 'tpl.f.cut', 'tpl.f.fill', 'tpl.ed.pt.t', 'tpl.ed.pt.tg', 'es.field', 'es.existing', '']), el('tbody', {}, ...ptrow))), codeList,
        el('div', { className: 'cv-actions' }, btn(t('tpl.ed.pt.add'), () => { let n = d.points.length + 1; while (d.points.some((p) => p.code === 'P' + n)) n++; const last = d.points[d.points.length - 1]; d.points.push({ code: 'P' + n, from: last ? last.code : '0', kind: 'slope', dx: U() === 'm' ? 1 : 3, slope: 0, top: true }); draw(); }, { 'tpl-ptadd': '' }, { disabled: d.points.length >= MAX_POINTS }),
          btn(t('es.codelist'), () => openCodeList({ el, root: root(), styles, say: ctx.say, onSaved: draw }), { 'tpl-codelist': '' })),
        ...pcUi.editorSection(d, draw, redraw),   // 0.13 WB.10
        el('h3', { className: 'cv-h3' }, t('tpl.ed.comps')), el('p', { className: 'cv-note' }, t('tpl.ed.comps.note')),
        el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-tpl-comps': '' }, th(['tpl.ed.c.n', 'tpl.ed.c.m', 'tpl.ed.c.p', 'es.field', 'es.existing', '']), el('tbody', {}, ...crow))),
        el('div', { className: 'cv-actions' }, btn(t('tpl.ed.c.add'), () => { d.components.push({ name: '', material: '', kind: 'other', pts: [] }); draw(); }, { 'tpl-cadd': '' }, { disabled: d.components.length >= MAX_COMPS })));
      redraw();
    }
    const save = () => {
      const c = cleanTemplate(d, U());
      if (!c) { ctx.say(t('tpl.prob.empty')); return; }
      if (editingId) P().change(t('tpl.undo.edit'), (s) => { const i = s.templates.findIndex((x) => x.id === editingId); if (i >= 0) s.templates[i] = { ...c, id: editingId, source: 'project', ...(src.check ? { check: true } : {}) }; });
      else addToProject(c);
      ctx.say(t('tpl.saved', { name: c.name }));
      dlg.close();
      managerRedraw?.();
      ctx.refresh?.();
    };
    const dlg = el('dialog', { className: 'cv-dialog cv-tpl-dlg cv-tpl-ed', id: did, 'aria-labelledby': did + '-t', 'data-tpl-editor': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: did + '-t' }, t(editingId ? 'tpl.ed.title.edit' : 'tpl.ed.title.new')), icon('bi-x-lg', t('tpl.close'), () => dlg.close())),
        body,
        el('div', { className: 'cv-dlg-foot' },
          btn(t(editingId ? 'tpl.ed.save' : 'tpl.ed.saveproject'), save, { 'tpl-save': '' }),
          btn(t('tpl.ed.savelib'), () => { const c = cleanTemplate(d, U()); if (c && library.add(c)) ctx.say(t('tpl.lib.added', { name: c.name })); }, { 'tpl-savelib': '' }),
          btn(t('tpl.ed.cancel'), () => dlg.close(), { 'tpl-cancel': '' }))));
    draw();
    dlg.addEventListener('close', () => dlg.remove());
    root().append(dlg);
    dlg.showModal();
    return dlg;
  }

  // ------------------------------------------------------------------------------------------ named values by station (0.11 SU.1941)
  /** The corridor's named values: a template param (its key) set along the corridor by a table of start station, stop station, start
   *  value and stop value; linear inside a row. They win over a use's own fixed value. */
  function namedBlock(c, byId, edit, key, sbox) {
    const out = [el('h3', { className: 'cv-h3' }, t('tpl.nv.head')), el('p', { className: 'cv-note' }, t('tpl.nv.note'))];
    const params = new Map();
    for (const r of c.regions || []) for (const sd of [r.L, r.R]) for (const u of [...sd.uses, sd.end]) for (const p of byId.get(u?.tpl)?.params || []) if (!params.has(p.key)) params.set(p.key, p);
    const named = c.named || [];
    const fromBox = (kind, v) => (kind === 'slope' ? String(Math.round(v * 1e6) / 1e4) : fixed(v, 3));
    const toVal = (kind, s) => { const x = Number(s); return Number.isFinite(x) && s.trim() !== '' ? (kind === 'slope' ? x / 100 : x) : null; };
    named.forEach((n, ni) => {
      const p = params.get(n.key), kind = p?.kind || 'len', unit = kind === 'slope' ? '%' : kind === 'ratio' ? ':1' : uShort();
      const setRows = (label, fn) => edit(label, (cc) => { const x = cc.named?.[ni]; if (x) fn(x); });
      const stBox = (v, field, ri, lab) => sbox(v, t(lab, { key: n.key, n: ri + 1 }), (x) => { if (x === null) return false; setRows(t('tpl.nv.undo'), (X) => { X.rows[ri][field] = x; X.rows.sort((a, b) => a.sta0 - b.sta0); }); }, { width: '8rem' });
      const vBox = (v, field, ri, lab) => ctx.numInput(fromBox(kind, v), (s) => { const x = toVal(kind, s); if (x === null) return false; setRows(t('tpl.nv.undo'), (X) => { X.rows[ri][field] = x; }); }, { label: t(lab, { key: n.key, n: ri + 1 }), width: '5rem' });
      out.push(el('div', { className: 'cv-tpl-named', 'data-tpl-named': n.key },
        el('div', { className: 'cv-row' }, el('strong', {}, n.key), ' ', el('span', { className: 'cv-unit' }, unit), p ? '' : el('span', { className: 'cv-note' }, ' ' + t('tpl.nv.gone')),
          icon('bi-x', t('tpl.nv.remove', { key: n.key }), () => edit(t('tpl.nv.undo'), (cc) => { cc.named.splice(ni, 1); if (!cc.named.length) delete cc.named; }), { 'tpl-nv-remove': n.key })),
        el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-tpl-nv-table': n.key },
          el('thead', {}, el('tr', {}, ...['tpl.nv.c.sta0', 'tpl.nv.c.sta1', 'tpl.nv.c.v0', 'tpl.nv.c.v1', ''].map((k) => el('th', { scope: 'col' }, k ? t(k) : '')))),
          el('tbody', {}, ...n.rows.map((r, ri) => el('tr', { 'data-tpl-nv-row': ri },
            el('td', {}, stBox(r.sta0, 'sta0', ri, 'tpl.nv.sta0.of')), el('td', {}, stBox(r.sta1, 'sta1', ri, 'tpl.nv.sta1.of')),
            el('td', {}, vBox(r.v0, 'v0', ri, 'tpl.nv.v0.of')), el('td', {}, vBox(r.v1, 'v1', ri, 'tpl.nv.v1.of')),
            el('td', {}, icon('bi-x', t('tpl.nv.row.remove', { key: n.key, n: ri + 1 }), () => edit(t('tpl.nv.undo'), (cc) => { const X = cc.named?.[ni]; if (!X) return; X.rows.splice(ri, 1); if (!X.rows.length) { cc.named.splice(ni, 1); if (!cc.named.length) delete cc.named; } }), {}, false))))))),
        el('div', { className: 'cv-actions' }, btn(t('tpl.nv.row.add'), () => setRows(t('tpl.nv.undo'), (X) => { const l = X.rows[X.rows.length - 1]; X.rows.push({ sta0: l.sta1, sta1: l.sta1 + 50, v0: l.v1, v1: l.v1 }); }), { 'tpl-nv-rowadd': n.key }))));
    });
    const free = [...params.values()].filter((p) => !named.some((n) => n.key === p.key));
    if (free.length && named.length < MAX_NAMED) {
      const pick = el('select', { className: 'cv-select', 'aria-label': t('tpl.nv.pick'), 'data-tpl-nv-pick': key }, ...free.map((p) => el('option', { value: p.key }, p.key)));
      const al = null; void al;
      out.push(el('div', { className: 'cv-actions' }, pick, btn(t('tpl.nv.add'), () => edit(t('tpl.nv.undo'), (cc) => { const p = params.get(pick.value); if (!p) return; const at = Number.isFinite(cc.from) ? cc.from : cc.regions[0].from; (cc.named ||= []).push({ key: p.key, rows: [{ sta0: at, sta1: at + 50, v0: p.value, v1: p.value }] }); }), { 'tpl-nv-add': key })));
    } else if (!params.size) out.push(el('p', { className: 'cv-note' }, t('tpl.nv.none')));
    return out;
  }

  // ------------------------------------------------------------------------------------------ a corridor's regions
  /** The corridor's "Build from templates by station" block. `key` = the alignment's id (its own corridor) or a cr<n> id. */
  function corridorBlock(a, c, key, item) {
    const out = [];
    c = AD.working(c);   // 0.15 FX.1088: the corridor as it is being edited (changes waiting for Apply over the applied one)
    const edit = (label, fn) => editCorridor(P(), key, label, fn, { auto: !!ctx.autoApply?.() });   // a station or template change waits as the corridor's pending copy until Apply
    const al = P().alignment(a);
    const on = el('input', { type: 'checkbox', id: 'cv-tpl-on-' + key, checked: !!c.regions, 'data-tpl-on': key });
    on.addEventListener('change', () => {
      if (!on.checked) { edit(t('tpl.undo.off'), (cc) => { delete cc.regions; }); return; }
      // start from the examples: two lanes and a daylight on each side (copied into the project once; one undo step)
      edit(t('tpl.undo.on'), (cc, s) => { const lanes = exampleIn(s, 'lanes'), day = exampleIn(s, 'daylight'); cc.regions = [{ from: Number.isFinite(cc.from) ? cc.from : al.ok ? al.start : 0, L: { uses: [{ tpl: lanes }], end: { tpl: day } }, R: { uses: [{ tpl: lanes }], end: { tpl: day } } }]; });
    });
    out.push(el('h3', { className: 'cv-h3', 'data-co-type': 'templates' }, t('co.type.tpl')), el('p', { className: 'cv-note', 'data-co-type-note': 'templates' }, t('co.type.tpl.note')), el('label', { className: 'cv-check', for: 'cv-tpl-on-' + key }, on, ' ', t('tpl.co.on')));
    // the corridor's own station range (several corridors on one alignment)
    const sbox = (value, label, onset, extra = {}) => stationBox(ctx, { value, label, what: label, alignment: () => P().alignment(a), onCommit: onset, ...extra });   // 0.13.2 #2564
    const stIn = (v, k, id) => sbox(v, t(k === 'from' ? 'tpl.co.from' : 'tpl.co.to'), (x) => {
      const other = k === 'from' ? c.to : c.from;
      if (x !== null && Number.isFinite(other) && (k === 'from' ? other <= x : x <= other)) { ctx.say(t('co.err.range')); return false; }
      edit(t('tpl.undo.range'), (cc) => { if (x === null) delete cc[k]; else cc[k] = x; });
    }, { id, width: '8rem', data: { 'tpl-sta': k } });
    const fid = 'cv-tpl-from-' + key, tid = 'cv-tpl-to-' + key;
    out.push(el('div', { className: 'cv-props', 'data-tpl-range': key }, el('label', { for: fid }, t('tpl.co.from')), stIn(c.from, 'from', fid), el('label', { for: tid }, t('tpl.co.to')), stIn(c.to, 'to', tid)),
      el('p', { className: 'cv-note' }, t('tpl.co.range.note')));
    if (!c.regions) { out.push(el('p', { className: 'cv-note' }, t('tpl.co.off.note'))); return out; }
    const all = projectTpls(), byId = new Map(all.map((x) => [x.id, x]));
    const paves = all.filter((x) => x.kind !== 'terrain' && !endKind(x)), ends = all.filter((x) => endKind(x));
    const opt = (list, v, none) => [...(none ? [el('option', { value: '' }, none)] : []), ...list.map((x) => el('option', { value: x.id, selected: x.id === v }, label(x.name) + (x.check ? ' · ' + t('tpl.check.short') : '')))];
    const sources = targetSources(P(), a);
    c.regions.forEach((r, ri) => {
      const box = el('div', { className: 'cv-tpl-region', 'data-tpl-region': ri });
      const from = sbox(r.from, t('tpl.co.region.from', { n: ri + 1 }), (x) => { if (x === null) return false; edit(t('tpl.undo.region'), (cc) => { cc.regions[ri].from = x; cc.regions.sort((p, q) => p.from - q.from); }); }, { width: '8rem', data: { 'tpl-sta': 'region' + ri } });
      box.append(el('div', { className: 'cv-row' }, el('strong', {}, t('tpl.co.region', { n: ri + 1 })), ' ', el('span', { className: 'cv-unit' }, t('tpl.co.region.at')), from,
        icon('bi-x', t('tpl.co.region.remove', { n: ri + 1 }), () => edit(t('tpl.undo.region'), (cc) => { cc.regions.splice(ri, 1); if (!cc.regions.length) delete cc.regions; }), { 'tpl-region-remove': ri }, c.regions.length <= 1)));
      for (const side of ['L', 'R']) {
        const sd = r[side], sname = t(side === 'L' ? 'as.left' : 'as.right');
        const setSide = (label, fn) => edit(label, (cc) => fn(cc.regions[ri][side]));
        const useRow = (u, ui, isEnd) => {
          const tpl = byId.get(u.tpl);
          // 0.13.2 #2564: an end condition is a template, the daylight at the corridor's slopes (nothing chosen), or NONE: the side stops at the outer edge of its last template (intersections, ramp gores, walls, matching existing work)
          const NOEND = '__none';
          const endOpts = isEnd ? [el('option', { value: '' }, t('tpl.co.end.none')), el('option', { value: NOEND, selected: !!sd.noEnd }, t('tpl.co.end.off')), ...opt(ends, sd.noEnd ? '' : u.tpl)] : opt(paves, u.tpl);
          const pick = el('select', { className: 'cv-select', 'aria-label': t(isEnd ? 'tpl.co.end.of' : 'tpl.co.use.of', { side: sname, n: ui + 1, region: ri + 1 }), [isEnd ? 'data-tpl-end' : 'data-tpl-use']: side + ri + (isEnd ? '' : ':' + ui) }, ...endOpts);
          pick.addEventListener('change', () => setSide(t('tpl.undo.use'), (S) => { if (isEnd) { if (pick.value === NOEND) { S.end = null; S.noEnd = true; } else { delete S.noEnd; if (pick.value) S.end = { tpl: pick.value }; else S.end = null; } } else S.uses[ui] = { tpl: pick.value }; }));
          const cells = [pick];
          if (!isEnd) cells.push(icon('bi-x', t('tpl.co.use.remove', { side: sname, n: ui + 1 }), () => setSide(t('tpl.undo.use'), (S) => { S.uses.splice(ui, 1); }), { 'tpl-use-remove': side + ri + ':' + ui }));
          // this use's values (the template's params; a box left empty = the template's own value)
          for (const p of tpl?.params || []) {
            const cur = u.params?.[p.key];
            const inp = ctx.numInput(cur === undefined ? '' : String(p.kind === 'slope' ? cur * 100 : cur), (s) => {
              const x = s.trim() === '' ? null : Number(s); if (x !== null && !Number.isFinite(x)) return false;
              setSide(t('tpl.undo.param'), (S) => { const U2 = isEnd ? S.end : S.uses[ui]; if (!U2) return; U2.params ||= {}; if (x === null) delete U2.params[p.key]; else U2.params[p.key] = p.kind === 'slope' ? x / 100 : x; if (!Object.keys(U2.params).length) delete U2.params; });
            }, { label: t('tpl.co.param', { key: p.key, name: label(tpl.name), side: sname }), width: '3.6rem', calc: p.kind === 'len' });
            inp.placeholder = p.kind === 'slope' ? fixed(p.value * 100, 2) : fixed(p.value, 2);
            inp.dataset.tplParam = side + ri + ':' + (isEnd ? 'E' : ui) + ':' + p.key;
            cells.push(el('span', { className: 'cv-unit' }, p.key + (p.kind === 'slope' ? ' %' : p.kind === 'ratio' ? ' :1' : '')), inp);
          }
          // this use's targets: the template's points that may follow a line
          for (const q of (tpl?.points || []).filter((x) => x.target)) {
            const curT = u.targets?.[q.code];
            const keyOf = (f) => (f ? f.kind + ':' + f.id + (f.line ? ':' + f.line : '') : '');
            const gone = curT && !sources.some((o) => o.value === keyOf(curT));   // a target whose line was deleted: shown, so it is not mistaken for "no target" (the corridor keeps the template's own value there)
            const tgLabel = t('tpl.co.target', { code: q.code, what: t('tpl.tg.' + q.target), side: sname });
            const { node: tgNode, select: s2 } = lazyList(ctx, { value: keyOf(curT), label: tgLabel, attrs: { 'aria-label': tgLabel, 'data-tpl-tg': side + ri + ':' + (isEnd ? 'E' : ui) + ':' + q.code },
              rows: [['', t('tpl.co.target.none', { code: q.code, what: t('tpl.tg.' + q.target) })], ...(gone ? [[keyOf(curT), t('corr.tg.gone')]] : []), ...sources.map((o) => [o.value, o.label])] });   // a long list is filled when it is used (0.13.2 #2598)
            const takeTarget = (from) => setSide(t('tpl.undo.target'), (S) => { const U2 = isEnd ? S.end : S.uses[ui]; if (!U2) return; U2.targets ||= {}; if (from) U2.targets[q.code] = from; else delete U2.targets[q.code]; if (!Object.keys(U2.targets).length) delete U2.targets; });
            s2.addEventListener('change', () => { const src = sources.find((o) => o.value === s2.value); takeTarget(src ? src.from : null); });
            const pk = targetPickButton(ctx, { what: t('tpl.co.target.pickwhat', { code: q.code, what: t('tpl.tg.' + q.target), side: sname }), onPick: (hit) => { if (hit.from.kind === 'alignment' && hit.from.id === a.id) { ctx.say(t('pick.tg.own')); return; } takeTarget(hit.from); } });
            if (pk) pk.dataset.tplTgPick = side + ri + ':' + (isEnd ? 'E' : ui) + ':' + q.code;
            cells.push(pk ? el('span', { className: 'cv-tg-pickrow' }, tgNode, pk) : tgNode);
          }
          const ctlBox = pcUi.useControls({ a, c, tpl, u, isEnd, side, ri, ui, setSide });   // 0.13 WB.10
          const rowEl = el('div', { className: 'cv-row cv-tpl-use' }, ...cells);
          return ctlBox ? el('div', { className: 'cv-tpl-use-wrap' }, rowEl, ctlBox) : rowEl;
        };
        // 0.13.2 #2564: nothing is pre-chosen: "Add" shows the list of templates and a click on one adds it (a template that is not part of the corridor is never shown as if it were)
        const addList = el('div', { className: 'cv-tpl-addlist', 'data-tpl-add-pick': side + ri, role: 'group', 'aria-label': t('tpl.co.add.of', { side: sname, region: ri + 1 }), hidden: true },
          ...paves.map((x) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tpl-add-tpl': x.id, onclick: () => setSide(t('tpl.undo.use'), (S) => { if (S.uses.length < MAX_USES) S.uses.push({ tpl: x.id }); }) }, label(x.name) + (x.check ? ' · ' + t('tpl.check.short') : ''))),
          // the examples this project does not hold yet (one copy is made into the project when one is picked, in the same undo step)
          ...exampleTemplates(U()).filter((x) => x.kind !== 'terrain' && !endKind(x) && !paves.some((q) => q.check && q.name === label(x.name))).map((x) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tpl-add-example': x.id, onclick: () => edit(t('tpl.undo.use'), (cc, s2) => { const S = cc.regions[ri][side]; if (S.uses.length >= MAX_USES) return; const id = exampleIn(s2, x.id.replace(/^ex-/, '')); if (id) S.uses.push({ tpl: id }); }) }, label(x.name) + ' · ' + t('tpl.check.short'))));
        box.append(el('div', { className: 'cv-tpl-side', 'data-tpl-side': side + ri },
          el('div', { className: 'cv-unit' }, t(side === 'L' ? 'tpl.co.left' : 'tpl.co.right')),
          el('div', { className: 'cv-note' }, t('tpl.co.pavement')),
          ...sd.uses.map((u, ui) => useRow(u, ui, false)),
          el('div', { className: 'cv-actions' }, btn(t('tpl.co.add'), (e) => { const open = addList.hidden; addList.hidden = !open; e.currentTarget.setAttribute('aria-expanded', String(open)); }, { 'tpl-add': side + ri }, { disabled: !paves.length || sd.uses.length >= MAX_USES, 'aria-expanded': 'false' })),
          addList,
          el('div', { className: 'cv-note' }, t('tpl.co.end')),
          useRow(sd.end || { tpl: '' }, 0, true)));
      }
      box.append(el('div', { className: 'cv-actions' },
        btn(t('tpl.co.copy.lr'), () => edit(t('tpl.undo.copy'), (cc) => { cc.regions[ri].R = JSON.parse(JSON.stringify(cc.regions[ri].L)); }), { 'tpl-copy': 'lr' + ri }),
        btn(t('tpl.co.copy.rl'), () => edit(t('tpl.undo.copy'), (cc) => { cc.regions[ri].L = JSON.parse(JSON.stringify(cc.regions[ri].R)); }), { 'tpl-copy': 'rl' + ri })));
      out.push(box);
    });
    out.push(...namedBlock(c, byId, edit, key, sbox));   // 0.11 SU.1941
    out.push(...pcUi.superBlock(c, edit, key, sbox), ...pcUi.reportBlock(item));   // 0.13 WB.10: the super elevation table, and a line per control used
    const last = c.regions[c.regions.length - 1], end = Number.isFinite(c.to) ? c.to : al.ok ? al.end : last.from + 100;
    out.push(el('div', { className: 'cv-actions' },
      btn(t('tpl.co.region.add'), () => edit(t('tpl.undo.region'), (cc) => { const L = cc.regions[cc.regions.length - 1]; const at = Math.round(((L.from + end) / 2) * 100) / 100; cc.regions.push({ from: at > L.from ? at : L.from + 1, L: JSON.parse(JSON.stringify(L.L)), R: JSON.parse(JSON.stringify(L.R)) }); }), { 'tpl-region-add': key }, { disabled: c.regions.length >= MAX_REGIONS }),
      btn(t('tpl.co.manage'), openManager, { 'tpl-manage': key })));
    out.push(el('p', { className: 'cv-note' }, t('tpl.co.note')));
    // what this corridor's components add up to
    const comps = item?.components || [];
    if (comps.length) {
      out.push(el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-tpl-qty': key },
        el('thead', {}, el('tr', {}, ...['tpl.q.comp', 'tpl.q.where', 'tpl.q.length', 'tpl.q.volume'].map((k) => el('th', { scope: 'col' }, t(k, { u: uShort() }))))),
        el('tbody', {}, ...comps.map((q) => el('tr', {}, el('td', {}, (label(q.name) || t('tpl.ck.' + q.kind)) + (q.material ? ' (' + label(q.material) + ')' : '') + (q.wall ? ' · ' + t('tpl.q.wallh', { h: fixed(q.maxH, 2), u: uShort() }) : '')),
          el('td', {}, t('tpl.q.at', { side: t(q.side === 'L' ? 'as.left' : 'as.right'), n: q.region + 1 })), el('td', { className: 'num' }, fixed(q.length, 1)), el('td', { className: 'num', 'data-tpl-vol': '' }, vol(q.volume))))))),
      el('p', { className: 'cv-note' }, t('tpl.q.note')));
    }
    return out;
  }

  /** "Corridors on this alignment": more corridors on other station ranges (each with its own templates). */
  function moreCorridors(a, graded) {
    const out = [el('h3', { className: 'cv-h3' }, t('tpl.more.head'))];
    const more = a.corridors || [];
    const al = P().alignment(a);
    const edit = (label, fn) => P().change(label, (s) => { const x = s.alignments.find((y) => y.id === a.id); fn(x, s); });
    out.push(el('p', { className: 'cv-note' }, t(more.length ? 'tpl.more.note' : 'tpl.more.none')));
    more.forEach((c, i) => {
      const it = graded?.items?.find((x) => x.id === c.id);
      const on = el('input', { type: 'checkbox', id: 'cv-more-on-' + c.id, checked: !!c.on, 'data-more-on': c.id });
      on.addEventListener('change', () => edit(t('tpl.undo.more'), (x) => { x.corridors[i].on = on.checked; }));
      const nm = el('input', { type: 'text', className: 'cv-input', value: c.name, maxLength: 80, 'aria-label': t('tpl.more.name', { n: i + 2 }), 'data-more-name': c.id });
      nm.addEventListener('change', () => edit(t('tpl.undo.more'), (x) => { x.corridors[i].name = nm.value.trim().slice(0, 80) || t('tpl.corr.default'); }));
      const box = el('div', { className: 'cv-tpl-region', 'data-more': c.id },
        el('div', { className: 'cv-row' }, el('label', { className: 'cv-check', for: 'cv-more-on-' + c.id }, on, ' ', t('tpl.more.on')), nm,
          icon('bi-trash3', t('tpl.more.remove', { name: c.name }), () => edit(t('tpl.undo.more'), (x) => { x.corridors.splice(i, 1); if (!x.corridors.length) delete x.corridors; }), { 'more-remove': c.id })));
      if (it?.problems?.length) box.append(el('div', { className: 'cv-report is-error' }, el('ul', {}, ...it.problems.map((p) => el('li', {}, p)))));
      else if (it?.sections) box.append(el('p', { className: 'cv-note', 'data-more-facts': c.id }, t('tpl.more.facts', { n: it.sections.length, from: fixed(it.from, 2), to: fixed(it.to, 2) })));
      box.append(...corridorBlock(a, c, c.id, it));
      box.append(...applyBar({ el, autoApply: ctx.autoApply || (() => false) }, { items: [c], key: 'co-' + c.id, missing: () => [],   // 0.15 FX.1088
        apply: () => { applyCorridor(P(), c.id, t('ap.undo.corridor')); ctx.say(t('ap.applied', { names: c.name })); },
        discard: () => { discardCorridor(P(), c.id, t('ap.undo.discard')); ctx.say(t('ap.discarded')); } }));
      out.push(box);
    });
    out.push(el('div', { className: 'cv-actions' }, btn(t('tpl.more.add'), () => {
      edit(t('tpl.undo.more'), (x, s) => {
        const main = x.corridor || {};
        const L = al.ok ? al.length : 100, st = al.ok ? al.start : 0, end = al.ok ? al.end : st + L;
        const split = Number.isFinite(main.to) ? main.to : Math.round((st + L / 2) * 100) / 100;
        if (x.corridor && !Number.isFinite(main.to)) x.corridor.to = split;
        const last = (x.corridors || []).reduce((m, y) => Math.max(m, Number.isFinite(y.to) ? y.to : -Infinity), -Infinity);
        const from = Number.isFinite(last) && last < end ? last : split;
        const n = takeNumber(s);   // 0.11 DC.27
        const regions = main.regions ? JSON.parse(JSON.stringify(main.regions.slice(-1))).map((r) => ({ ...r, from })) : undefined;
        (x.corridors ||= []).push({ id: 'cr' + n, name: t('tpl.more.default', { n: x.corridors.length + 2 }), on: true, lane: main.lane ?? 12, laneSlope: main.laneSlope ?? 0.02, shoulder: main.shoulder ?? 4, shoulderSlope: main.shoulderSlope ?? 0.04, cut: main.cut ?? 2, fill: main.fill ?? 3, step: main.step ?? 10, from, to: end, ...(regions ? { regions } : {}) });
      });
    }, { 'more-add': a.id }, { disabled: more.length >= 20 || !al.ok })));
    return out;
  }

  // ------------------------------------------------------------------------------------------ terrain templates
  /** 0.13 FX.779: set a template's shapes (inside an edit). One exterior shape = the older single `clip` form; `clip` always holds the first exterior one. */
  function setShapes(z, list) {
    const l = list.filter((q) => q.clip);
    if (l.length === 1 && !l[0].hole) { z.clip = l[0].clip; delete z.shapes; return; }
    z.clip = l.find((q) => !q.hole)?.clip || null;
    if (l.length) z.shapes = l.map((q) => ({ clip: q.clip, hole: !!q.hole })); else delete z.shapes;
  }
  /** Pads and closed design lines that have a worked-out outline, for the ready-made zones (top, side slopes). */
  function zoneObjects() {
    return (P().graded().items || []).filter((it) => (it.kind === 'pad' || it.kind === 'feature') && it.poly?.length >= 3 && it.daylight?.length >= 3).map((it) => ({ id: it.id, name: it.name || it.id, kind: it.kind }));
  }
  /** 0.13 FX.779: in the Properties of a pad (or closed design line): a terrain template on its top, on its side slopes, or both. */
  function zoneBlock(kind, id) {
    if (kind !== 'pad' && kind !== 'feature') return [];
    const o = zoneObjects().find((q) => q.id === id);
    if (!o) return [];
    const add = (what) => P().change(t('tpl.undo.tt'), (st) => {
      for (const w of what) {
        const tid = w === 'top' ? exampleIn(st, 'gravel') : exampleIn(st, 'topsoil');
        const n = st.seq || 1; st.seq = n + 1;
        (st.terrainTemplates ||= []).push({ id: 'tt' + n, name: t(w === 'top' ? 'tpl.zone.name.top' : 'tpl.zone.name.slopes', { name: o.name }), tpl: tid, surface: 'fg', clip: { kind: w, id } });
      }
    });
    const have = (P().state.terrainTemplates || []).filter((x) => ttShapes(x).some((q) => (q.clip?.kind === 'top' || q.clip?.kind === 'slopes') && q.clip.id === id));
    const b = (label, what, key) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-zone': key, onclick: () => { add(what); ctx.showProject?.(); } }, label);
    return [el('h3', { className: 'cv-h3', 'data-zone-head': id }, t('tpl.zone.head')),
      el('p', { className: 'cv-note' }, t('tpl.zone.lede')),
      ...(have.length ? [el('p', { className: 'cv-note', 'data-zone-have': id }, t('tpl.zone.have', { names: have.map((x) => x.name).join(', ') }))] : []),
      el('div', { className: 'cv-actions' }, b(t('tpl.zone.both'), ['top', 'slopes'], 'both'), b(t('tpl.zone.top'), ['top'], 'top'), b(t('tpl.zone.slopes'), ['slopes'], 'slopes'))];
  }

  /** s-3311: how one feature template runs along its line: no end condition, the interval, key stations and point controls from station to station. */
  const openAlong = new Set();
  function alongBlock(f, x, edit) {
    const unit = ctx.units();
    let al = null;
    const line = () => (al ||= /^(a|oa|rt)\d/.test(f.id) ? P().lineRef(f.id)?.al : buildAlignment({ pis: flattenLine(f).filter((q, i, a) => !i || Math.hypot(q.x - a[i - 1].x, q.y - a[i - 1].y) > 1e-9).map((q) => ({ x: q.x, y: q.y })), start: 0 }));
    const first = () => Number((line()?.start ?? 0).toFixed(3)), last = () => Number((line()?.end ?? 0).toFixed(3));
    const box = (value, label, key, onset) => stationBox(ctx, { value, label, what: label, alignment: line, data: { [key]: x.id }, width: '6.5rem', onCommit: (v) => { if (v === null) return false; onset(v); } });
    const numIn = (value, label, data, onset) => { const n = ctx.numInput(value === undefined || value === null ? '' : String(value), (s) => { const v = s.trim() === '' ? null : Number(s); if (v !== null && (!Number.isFinite(v) || v < 0)) return false; onset(v); }, { label, width: '4.5rem', calc: true }); Object.assign(n.dataset, data); return n; };
    const none = el('input', { type: 'checkbox', checked: x.noEnd === true, 'data-ft-noend': x.id });
    // s-3311 (2026-12-26): a switch, so never held back for Apply (as the corridor's own "No end condition"); the other pending changes keep waiting
    none.addEventListener('change', () => P().change(t('ft.undo'), (st) => { const z = (st.featureTemplates || []).find((q) => q.id === x.id); if (!z) return; const before = AD.snapBody(z); if (none.checked) z.noEnd = true; else delete z.noEnd; AD.rebase(z, before); }));
    const every = numIn(x.every, t('ft.every', { u: unit }), { ftEvery: x.id }, (v) => edit(x.id, (z) => { if (v >= 0.05) z.every = v; else delete z.every; }));
    // key stations
    const keys = x.keys || [];
    const addKey = box(null, t('ft.key.add'), 'ft-key-add', (v) => edit(x.id, (z) => { const k = [...new Set([...(z.keys || []), v])].sort((a, b) => a - b).slice(0, MAX_KEYS); z.keys = k; }));
    const keyList = keys.map((k, i) => el('li', { 'data-ft-key': x.id }, formatStation(k, unit), ' ', icon('bi-x', t('ft.key.remove', { sta: formatStation(k, unit) }), () => edit(x.id, (z) => { z.keys.splice(i, 1); if (!z.keys.length) delete z.keys; }))));
    // point controls
    const tpl = (P().state.templates || []).find((y) => y.id === x.tpl), codes = (tpl?.points || []).filter((q) => ['slope', 'delta', 'vertical'].includes(q.kind)).map((q) => q.code);
    const sources = [['', t('ft.pc.width')], ...[...(P().state.offsetAlignments || []), ...(P().state.curveReturns || []), ...(P().state.alignments || []), ...(P().state.features || []).slice(0, 500)].filter((o) => o.id !== f.id).map((o) => [o.id, o.name])];
    const select = (value, options, label, data, onset) => { const s = el('select', { className: 'cv-select', 'aria-label': label }, ...options.map(([v, n]) => el('option', { value: v, selected: v === value }, n))); Object.assign(s.dataset, data); s.addEventListener('change', () => onset(s.value)); return s; };
    const setRow = (i, fn) => edit(x.id, (z) => { const r = z.ctl?.[i]; if (r) fn(r); });
    const rows = (x.ctl || []).map((r, i) => {
      const at = { row: String(i) };
      const src = select(r.src || '', sources, t('ft.pc.by'), { ftPcSrc: x.id, ...at }, (v) => setRow(i, (q) => { if (v) { q.src = v; delete q.off; delete q.off2; } else { delete q.src; delete q.z; q.off = 0; } }));
      const z = el('input', { type: 'checkbox', checked: r.z === true, 'data-ft-pc-z': x.id }); z.addEventListener('change', () => setRow(i, (q) => { if (z.checked) q.z = true; else delete q.z; }));
      return el('div', { className: 'cv-tpl-region', 'data-ft-pc': x.id + ':' + i },
        el('div', { className: 'cv-row' }, select(r.code, [...new Set([r.code, ...codes])].map((c) => [c, c]), t('ft.pc.point'), { ftPcCode: x.id, ...at }, (v) => setRow(i, (q) => { q.code = v; })), src,
          icon('bi-trash3', t('ft.pc.remove', { n: i + 1 }), () => edit(x.id, (q) => { q.ctl.splice(i, 1); if (!q.ctl.length) delete q.ctl; }), { 'ft-pc-remove': x.id })),
        el('div', { className: 'cv-row' }, el('span', { className: 'cv-unit' }, t('ft.pc.from')), box(r.from, t('ft.pc.from'), 'ft-pc-from', (v) => setRow(i, (q) => { q.from = v; if (q.to < v) q.to = v; })),
          el('span', { className: 'cv-unit' }, t('ft.pc.to')), box(r.to, t('ft.pc.to'), 'ft-pc-to', (v) => setRow(i, (q) => { q.to = v; if (q.from > v) q.from = v; }))),
        r.src ? el('label', { className: 'cv-check' }, z, ' ', t('ft.pc.z'))
          : el('div', { className: 'cv-row' }, el('span', { className: 'cv-unit' }, t('ft.pc.off', { u: unit })), numIn(r.off, t('ft.pc.off', { u: unit }), { ftPcOff: x.id, ...at }, (v) => setRow(i, (q) => { q.off = v ?? 0; })),
            el('span', { className: 'cv-unit' }, t('ft.pc.off2', { u: unit })), numIn(r.off2, t('ft.pc.off2', { u: unit }), { ftPcOff2: x.id, ...at }, (v) => setRow(i, (q) => { if (v === null) delete q.off2; else q.off2 = v; }))));
    });
    const add = btn(t('ft.pc.add'), () => edit(x.id, (z) => {
      const code = codes[0];
      const made = cleanRanges([{ code, from: first(), to: last(), off: unit === 'm' ? 3.6 : 12 }]);
      if (made.length && (z.ctl?.length || 0) < MAX_RANGES) z.ctl = [...(z.ctl || []), ...made];
    }), { 'ft-pc-add': x.id }, { disabled: !codes.length });
    const d = el('details', { className: 'cv-pc', 'data-ft-along': x.id, open: openAlong.has(x.id) },
      el('summary', {}, t('ft.along')),
      el('label', { className: 'cv-check' }, none, ' ', t('ft.noend')),
      el('div', { className: 'cv-row' }, el('span', { className: 'cv-unit' }, t('ft.every', { u: unit })), every),
      el('p', { className: 'cv-note' }, t('ft.every.note')),
      el('div', { className: 'cv-row' }, el('span', { className: 'cv-unit' }, t('ft.key.add')), addKey),
      keyList.length ? el('ul', { className: 'cv-plainlist' }, ...keyList) : '',
      el('h4', { className: 'cv-h3' }, t('ft.pc.head')), el('p', { className: 'cv-note' }, t('ft.pc.note', { a: formatStation(first(), unit), b: formatStation(last(), unit) })),
      ...rows, el('div', { className: 'cv-actions' }, add));
    d.addEventListener('toggle', () => { if (d.open) openAlong.add(x.id); else openAlong.delete(x.id); });
    return d;
  }

  /** 0.13 FX.779: in a feature line's Properties: the feature templates on it (one template along the line, its own object), and Apply template. */
  function featureBlock(f) {
    if (!f?.pts || f.pts.length < 2) return [];
    const mine = (P().state.featureTemplates || []).filter((x) => x.line === f.id);
    const tpls = projectTpls(['pavement', 'site', 'end']);
    const out = [el('h3', { className: 'cv-h3', 'data-ft-head': f.id }, t('ft.head')), el('p', { className: 'cv-note' }, t('ft.lede'))];
    const auto = () => !!ctx.autoApply?.();
    const edit = (id, fn) => P().change(t('ft.undo'), (st) => { const x = (st.featureTemplates || []).find((q) => q.id === id); if (x) AD.edit(x, fn, { auto: auto(), st }); });   // 0.15 FX.1088: a draft in place, an applied one on its pending copy
    for (const x0 of mine) {
      const x = AD.working(x0);
      const side = el('select', { className: 'cv-select', 'aria-label': t('ft.side', { name: x.name }), 'data-ft-side': x.id }, ...['both', 'L', 'R'].map((v) => el('option', { value: v, selected: x.side === v }, t('ft.side.' + v.toLowerCase()))));
      side.addEventListener('change', () => edit(x.id, (z) => { z.side = side.value; }));
      const pick = el('select', { className: 'cv-select', 'aria-label': t('ft.tpl', { name: x.name }), 'data-ft-tpl': x.id }, ...(x.tpl ? [] : [el('option', { value: '', selected: true }, t('ap.choose.tpl'))]), ...tpls.map((y) => el('option', { value: y.id, selected: y.id === x.tpl }, label(y.name))));
      pick.addEventListener('change', () => pick.value && edit(x.id, (z) => { z.tpl = pick.value; }));
      const nm = el('input', { type: 'text', className: 'cv-input', value: x.name, maxLength: 120, 'aria-label': t('ft.name', { name: x.name }), 'data-ft-name': x.id });
      nm.addEventListener('change', () => P().change(t('ft.undo'), (st) => { const z = (st.featureTemplates || []).find((q) => q.id === x.id); if (z) { z.name = nm.value.trim().slice(0, 120) || t('ft.name.default'); if (z.pend) z.pend.name = z.name; } }));   // a new name is never held back
      const it = x0.draft ? null : (P().graded().items || []).find((q) => q.id === x.id);
      out.push(el('div', { className: 'cv-tpl-region', 'data-ft': x.id },
        el('div', { className: 'cv-row' }, nm, icon('bi-trash3', t('ft.remove', { name: x.name }), () => P().change(t('ft.undo'), (st) => { st.featureTemplates = st.featureTemplates.filter((q) => q.id !== x.id); if (!st.featureTemplates.length) delete st.featureTemplates; for (const g of st.featureGroups || []) g.members = g.members.filter((m) => !(m.kind === 'template' && m.id === x.id)); }), { 'ft-remove': x.id })),
        el('div', { className: 'cv-props' }, el('span', { className: 'k' }, t('tpl.tt.l.tpl')), pick, el('span', { className: 'k' }, t('ft.l.side')), side),
        alongBlock(f, x, edit),
        ...(it?.problems?.length ? [el('p', { className: 'cv-report is-error', 'data-ft-problem': x.id }, it.problems[0])] : [])));
    }
    const groups = P().state.featureGroups || [];
    const waiting = mine.filter((x) => x.draft || x.pend);
    const ftMissing = (x) => (AD.working(x).tpl ? [] : [t('ap.miss.tpl')]);
    if (mine.length) out.push(...applyBar({ el, autoApply: ctx.autoApply || (() => false) }, { items: mine, key: 'ft-' + f.id, missing: ftMissing,
      apply: () => { if (waiting.some((x) => ftMissing(x).length)) return; P().change(t('ap.undo.ft'), (st) => { for (const z of st.featureTemplates || []) if (mine.some((q) => q.id === z.id)) AD.commit(z); }); ctx.say(t('ap.applied', { names: waiting.map((x) => x.name).join(', ') })); },
      discard: () => { P().change(t('ap.undo.discard'), (st) => { for (const z of st.featureTemplates || []) if (mine.some((q) => q.id === z.id)) { AD.drop(z); } }); ctx.say(t('ap.discarded')); } }));   // 0.15 FX.1088: Apply under the templates
    out.push(el('div', { className: 'cv-actions' },
      btn(t('ft.apply'), () => {
        P().change(t('ft.undo'), (st) => { const tid = (st.templates || []).find((y) => ['pavement', 'site', 'end'].includes(y.kind))?.id || exampleIn(st, 'curb'); const n = st.seq || 1; st.seq = n + 1; (st.featureTemplates ||= []).push({ id: 'ft' + n, name: t('ft.named', { name: f.name, n: mine.length + 1 }), line: f.id, side: 'both', on: true, ...(auto() ? { tpl: tid } : { draft: true }) }); });   // 0.15 FX.1088: a new one is a draft with no template chosen, nothing worked out, until Apply
      }, { 'ft-apply': f.id })));
    if (mine.some((x) => !x.draft) && groups.length) {
      const g = el('select', { className: 'cv-select', 'aria-label': t('ft.group.pick'), 'data-ft-group': f.id }, ...groups.map((q) => el('option', { value: q.id }, q.name)));
      out.push(el('div', { className: 'cv-props' }, el('span', { className: 'k' }, t('ft.group')), g, btn(t('ft.group.add'), () => P().change(t('ft.undo'), (st) => { const grp = st.featureGroups.find((q) => q.id === g.value); for (const x of mine.filter((q) => !q.draft)) if (grp && !grp.members.some((m) => m.kind === 'template' && m.id === x.id)) grp.members.push({ kind: 'template', id: x.id }); }), { 'ft-group-add': f.id })));
    }
    return out;
  }

  /** 0.15 FX.1070: the shape rows a working copy shows: raw (a row with no `clip` key is not chosen yet; clip null = the whole surface, chosen). */
  const rowsOf = (w) => (Array.isArray(w.shapes) && w.shapes.length ? w.shapes.map((r) => ({ ...r, hole: !!r.hole })) : w.clip ? [{ clip: w.clip, hole: false }] : []);
  /** Set a working copy's shapes: strict = the applied form (rows with no shape left out, one outside shape = the single `clip`), else kept as they are (a draft or a pending copy). */
  function setRows(z, rows, strict) {
    if (strict) { setShapes(z, rows.filter((r) => r.clip).map((r) => ({ clip: r.clip, hole: r.hole }))); return; }
    z.clip = rows.find((r) => !r.hole && r.clip)?.clip || null;
    if (rows.length) z.shapes = rows.map((r) => ({ ...r })); else delete z.shapes;
  }
  /** What a terrain template still needs before Apply (words): a surface, and for a new one a shape (or "whole surface" chosen). */
  function ttMissing(x) {
    const w = AD.working(x), rows = rowsOf(w), out = [];
    if (!w.terrain && !w.surface) out.push(t('ap.miss.surface'));
    if (rows.some((r) => !('clip' in r)) || (x.draft && !rows.length && !w.terrain)) out.push(t('ap.miss.shape'));   // a whole terrain needs no shape of its own
    return out;
  }
  function terrainBlock() {
    const s = P().state, list = s.terrainTemplates || [], res = P().terrainResults();
    const out = [el('h3', { className: 'cv-h3', id: 'cv-tt-head', tabIndex: -1, 'data-tt-block': '' }, t('tpl.tt.head'))];
    out.push(el('p', { className: 'cv-note' }, t('tpl.tt.lede')));
    const tpls = projectTpls();
    const shapes = [['', t('tpl.tt.whole')],
      ...(s.parcels || []).map((x) => ['parcel:' + x.id, t('tpl.tt.s.parcel', { name: x.name })]),
      ...s.pads.map((x) => ['pad:' + x.id, t('tpl.tt.s.pad', { name: x.name })]),
      ...(s.features || []).filter((f) => f.closed).map((x) => ['feature:' + x.id, t('tpl.tt.s.feature', { name: x.name })]),
      ...(s.featureGroups || []).map((g) => ['group:' + g.id, t('tpl.tt.s.group', { name: g.name })]),   // 0.13 FX.777: a feature group's outline
      ...(s.terrains || []).filter((tn) => tn.boundary).map((tn) => ['terrain:' + tn.id, t('tpl.tt.s.terrain', { name: tn.name })])];   // 0.12 pass 163: a terrain's exterior boundary
    for (const z of zoneObjects()) shapes.push(['top:' + z.id, t('tpl.tt.s.top', { name: z.name })], ['slopes:' + z.id, t('tpl.tt.s.slopes', { name: z.name })]);   // 0.13 FX.779: a pad's ready-made zones
    const auto = () => !!ctx.autoApply?.();
    const edit = (label, i, fn) => P().change(label, (st) => { const z = st.terrainTemplates[i]; if (z) AD.edit(z, fn, { auto: auto(), st }); });   // 0.15 FX.1070: a draft in place, an applied one on its pending copy
    list.forEach((x0, i) => {
      const x = AD.working(x0), strict = () => auto() && !x0.draft;
      const r = res.find((y) => y.id === x0.id), tpl = tpls.find((y) => y.id === x.tpl);
      const pick = el('select', { className: 'cv-select', 'aria-label': t('tpl.tt.tpl', { name: x.name }), 'data-tt-tpl': x.id }, ...tpls.map((y) => el('option', { value: y.id, selected: y.id === x.tpl }, label(y.name))));
      pick.addEventListener('change', () => edit(t('tpl.undo.tt'), i, (z) => { z.tpl = pick.value; delete z.params; }));
      // 0.13 FX.845: the surface the template lies on: a site surface (existing ground, proposed surface) or a whole terrain, each with its kind in front
      const cur = x.terrain ? 'tn:' + x.terrain : x.surface === 'fg' ? 'fg' : x.surface === 'eg' ? 'eg' : '', terrs = s.terrains || [];   // '' = not chosen yet (a new template takes no default surface)
      const surf = el('select', { className: 'cv-select', 'aria-label': t('tpl.tt.basis.of', { name: x.name }), 'data-tt-surface': x.id },
        ...(cur === '' ? [el('option', { value: '', selected: true }, t('ap.choose.surface'))] : []), el('option', { value: 'eg', selected: cur === 'eg' }, t('tpl.tt.opt.surface', { name: t('tpl.tt.eg') })), el('option', { value: 'fg', selected: cur === 'fg' }, t('tpl.tt.opt.surface', { name: t('tpl.tt.fg') })),
        ...terrs.map((tn) => el('option', { value: 'tn:' + tn.id, selected: cur === 'tn:' + tn.id }, t('tpl.tt.opt.terrain', { name: tn.name }))),
        ...(x.terrain && !terrs.some((q) => q.id === x.terrain) ? [el('option', { value: cur, selected: true }, t('tpl.tt.prob.nobasis'))] : []));
      surf.addEventListener('change', () => surf.value && edit(t('tpl.undo.tt'), i, (z) => { if (surf.value.startsWith('tn:')) z.terrain = surf.value.slice(3); else { delete z.terrain; z.surface = surf.value; } }));
      // 0.13 FX.779: several shapes, each exterior (lies inside) or interior (a hole)
      const clipOf = (v) => { const [k, id] = v.split(':'); const tn = k === 'terrain' ? (P().state.terrains || []).find((q) => q.id === id) : null; return tn && tn.boundary ? { kind: 'feature', id: tn.boundary, terrain: tn.id } : k && k !== 'terrain' ? { kind: k, id } : null; };
      const valueOf = (c) => (c ? (c.terrain ? 'terrain:' + c.terrain : c.kind + ':' + c.id) : '__whole');
      const rows = rowsOf(x);
      const areaOf = (R) => { const b = regionBounds(R); return b ? (b.maxX - b.minX) * (b.maxY - b.minY) : Infinity; };
      const shapeRows = rows.map((sh, k) => {
        // 0.15 FX.1071: the list (long ones fill when opened, with a filter box), the crosshair Pick button and a typed name
        const opts = shapes.filter((q) => q[0] !== '' || rows.length === 1).map(([v, l]) => ({ v: v === '' ? '__whole' : v, label: l, name: v === '' ? '' : l.replace(/^[^:]*:\s*/, '') }));
        const field = shapeField({ el, say: ctx.say, armPick: ctx.armPick, tol: ctx.tol }, { options: opts, value: 'clip' in sh ? valueOf(sh.clip) : '', aria: t('tpl.tt.shape.pick', { n: k + 1, name: x.name }), key: x0.id + ':' + k, noneLabel: t('sp.choose'),
          hit: (v, w) => { if (v === '__whole') return null; const one = P().clipRegion(clipOf(v)), R = one ? makeRegion([one], []) : null; return R && regionHas(R, w.x, w.y) ? areaOf(R) : null; },
          onChoose: (v) => edit(t('tpl.undo.tt'), i, (z) => setRows(z, rowsOf(z).map((q, m) => (m === k ? { ...q, clip: v === '__whole' ? null : clipOf(v) } : q)), strict())) });
        field.select.dataset.ttShape = x0.id; field.select.dataset.ttShapeN = String(k);
        const pk = field.node.querySelector('[data-sp-pick]'); if (pk) pk.dataset.ttShapePick = x0.id + ':' + k;
        const mode = el('select', { className: 'cv-select', 'aria-label': t('tpl.tt.shape.mode', { n: k + 1, name: x.name }), 'data-tt-mode': x0.id, 'data-tt-mode-n': String(k) }, el('option', { value: 'in', selected: !sh.hole }, t('tpl.tt.mode.in')), el('option', { value: 'out', selected: !!sh.hole }, t('tpl.tt.mode.out')));
        mode.addEventListener('change', () => edit(t('tpl.undo.tt'), i, (z) => setRows(z, rowsOf(z).map((q, m) => (m === k ? { ...q, hole: mode.value === 'out' } : q)), strict())));
        return el('div', { className: 'cv-stack', 'data-tt-shape-row': x0.id }, field.node, el('div', { className: 'cv-row' }, mode, icon('bi-x-lg', t('tpl.tt.shape.remove', { n: k + 1, name: x.name }), () => edit(t('tpl.undo.tt'), i, (z) => setRows(z, rowsOf(z).filter((_, m) => m !== k), strict())), { 'tt-shape-remove': x0.id + ':' + k })));
      });
      const addShape = btn(t('tpl.tt.shape.add'), () => edit(t('tpl.undo.tt'), i, (z) => {
        const have = rowsOf(z), hole = have.length > 0;
        if (strict()) { setShapes(z, [...ttShapes(z), { clip: clipOf((shapes.find((q) => q[0] && !ttShapes(z).some((r) => valueOf(r.clip) === q[0])) || shapes[1] || ['', ''])[0]), hole }]); return; }   // the old way, on request: the first shape not used yet
        setRows(z, [...have, { hole }], false);   // 0.15 FX.1070: a new row takes no shape: the person chooses, picks or types it
      }), { 'tt-shape-add': x0.id }, { disabled: shapes.length < 2 });
      const bar = applyBar({ el, autoApply: ctx.autoApply || (() => false) }, { items: [x0], key: x0.id, missing: ttMissing,
        apply: () => { if (ttMissing(x0).length) return; P().change(t('ap.undo.tt'), (st) => { const z = st.terrainTemplates[i]; if (!z) return; AD.commit(z); setRows(z, rowsOf(z).filter((q) => q.clip), true); z.surface ||= 'eg'; }); ctx.say(t('ap.applied', { names: x.name })); },
        discard: () => { P().change(t('ap.undo.discard'), (st) => { const z = st.terrainTemplates[i]; if (z) AD.drop(z); }); ctx.say(t('ap.discarded')); } });
      const shape = el('div', { className: 'cv-stack' }, ...(shapeRows.length ? shapeRows : [el('span', { className: 'cv-note' }, t(x0.draft ? 'ap.shape.none.draft' : 'tpl.tt.shape.none'))]), addShape, ...bar);
      const nm = el('input', { type: 'text', className: 'cv-input', value: x.name, maxLength: 80, 'aria-label': t('tpl.tt.name', { n: i + 1 }), 'data-tt-name': x.id });
      nm.addEventListener('change', () => P().change(t('tpl.undo.tt'), (st) => { const z = st.terrainTemplates[i]; if (z) { z.name = nm.value.trim().slice(0, 80) || t('tpl.tt.default', { n: i + 1 }); if (z.pend) z.pend.name = z.name; } }));   // a new name is never held back
      const box = el('div', { className: 'cv-tpl-region', 'data-tt': x.id },
        el('div', { className: 'cv-row' }, nm, icon('bi-trash3', t('tpl.tt.remove', { name: x.name }), () => P().change(t('tpl.undo.tt'), (st) => { st.terrainTemplates.splice(i, 1); if (!st.terrainTemplates.length) delete st.terrainTemplates; }), { 'tt-remove': x.id })),
        el('div', { className: 'cv-props' }, el('span', { className: 'k' }, t('tpl.tt.l.tpl')), pick, el('span', { className: 'k' }, t('tpl.tt.l.basis')), surf),
        el('div', { className: 'cv-sp-block' }, el('span', { className: 'k' }, t('tpl.tt.l.shape')), shape));
      for (const p of tpl?.params || []) {
        const v = x.params?.[p.key];
        const inp = ctx.numInput(v === undefined ? '' : String(v), (sv) => { const n = sv.trim() === '' ? null : Number(sv); if (n !== null && !Number.isFinite(n)) return false; edit(t('tpl.undo.param'), i, (z) => { z.params ||= {}; if (n === null) delete z.params[p.key]; else z.params[p.key] = n; if (!Object.keys(z.params).length) delete z.params; }); }, { label: t('tpl.tt.param', { key: p.key, name: x.name }), width: '4rem' });
        inp.placeholder = fixed(paramValue(tpl, p.key), 3);
        inp.dataset.ttParam = x.id + ':' + p.key;
        box.append(el('div', { className: 'cv-row' }, el('span', { className: 'cv-unit' }, p.key), inp, el('span', { className: 'cv-unit' }, uShort())));
      }
      if (r?.problem) box.append(el('p', { className: 'cv-report is-error', 'data-tt-problem': r.problem }, t('tpl.tt.prob.' + r.problem)));
      else if (r?.q) {
        box.append(el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-tt-qty': x.id },
          el('thead', {}, el('tr', {}, ...['tpl.tt.layer', 'tpl.tt.place', 'tpl.tt.t', 'tpl.tt.area', 'tpl.q.volume'].map((k) => el('th', { scope: 'col' }, t(k, { u: uShort(), a: area() }))))),
          el('tbody', {}, ...r.q.layers.map((L) => el('tr', {}, el('td', {}, (label(L.name) || t('tpl.ck.' + L.kind)) + (L.material ? ' (' + label(L.material) + ')' : '')), el('td', {}, t('tpl.tt.where.' + L.where)),
            el('td', { className: 'num' }, fixed(L.t, 3)), el('td', { className: 'num' }, fixed(L.planArea, 1)), el('td', { className: 'num', 'data-tt-vol': '' }, vol(L.volume))))))),
        ...(r.q.grade ? [el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-tt-grade': x.id },   // 0.15 FX.1300: cut and fill to the finished grade and to the bottom of the lowest component
          el('thead', {}, el('tr', {}, ...['tpl.tt.g.to', 'tpl.tt.g.cut', 'tpl.tt.g.fill'].map((k) => el('th', { scope: 'col' }, t(k))))),
          el('tbody', {},
            el('tr', { 'data-tt-grade-row': 'fg' }, el('td', {}, t('tpl.tt.g.fg')), el('td', { className: 'num' }, vol(r.q.grade.cutFG)), el('td', { className: 'num' }, vol(r.q.grade.fillFG))),
            el('tr', { 'data-tt-grade-row': 'sub' }, el('td', {}, t('tpl.tt.g.sub', { d: fixed(r.q.grade.depth, 3), u: uShort() })), el('td', { className: 'num' }, vol(r.q.grade.cutSub)), el('td', { className: 'num' }, vol(r.q.grade.fillSub))))))] : []),
        el('p', { className: 'cv-note' }, t('tpl.tt.note', { n: r.q.cells, cell: fixed(r.q.cell, 3), u: uShort(), sloped: fixed(r.q.slopedArea, 1), a: area() })));
      }
      out.push(box);
    });
    out.push(el('div', { className: 'cv-actions' },
      btn(t('tpl.tt.add'), () => {
        P().change(t('tpl.undo.tt'), (st) => { const tid = (st.templates || []).find((y) => y.kind === 'terrain')?.id || exampleIn(st, 'topsoil'); const n = st.seq || 1; st.seq = n + 1; (st.terrainTemplates ||= []).push({ id: 'tt' + n, name: t('tpl.tt.default', { n: (st.terrainTemplates.length || 0) + 1 }), tpl: tid, ...(ctx.autoApply?.() ? { surface: 'eg', clip: null } : { draft: true }) }); });   // 0.15 FX.1070: a new one is a draft (no surface, no shape, nothing computed) until Apply; "Apply each change at once" keeps the old default
      }, { 'tt-add': '' }),
      btn(t('tpl.co.manage'), openManager, { 'tt-manage': '' })));
    return out;
  }

  /** Earthwork › Materials: everything the templates place (corridor components and terrain layers). */
  function materialsBlock() {
    const rows = P().materials();
    if (!rows.length) return [];
    return [el('h3', { className: 'cv-h3' }, t('tpl.mat.head')), el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-tpl-materials': '' },
      el('thead', {}, el('tr', {}, ...['tpl.mat.what', 'tpl.mat.from', 'tpl.q.volume'].map((k) => el('th', { scope: 'col' }, t(k))))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, el('td', {}, (label(r.name) || t('tpl.ck.' + r.kind)) + (r.material ? ' (' + label(r.material) + ')' : '')), el('td', {}, r.item + (r.side ? ' · ' + t(r.side === 'L' ? 'as.left' : 'as.right') : '')), el('td', { className: 'num' }, vol(r.volume))))))),
    el('p', { className: 'cv-note' }, t('tpl.mat.note'))];
  }

  /** Plan: each terrain template's shape (dashed) with its name, on C-TOPO-TMPL. */
  function sceneItems() {
    const out = [];
    for (const x of P().ttApplied()) {   // 0.15 FX.1070: a draft has no shape on the plan yet
      const R = P().ttRegion(x);
      if (!R) continue;
      const outl = regionOutlines(R);
      for (const o of outl) if (o.pts.length >= 3) out.push({ layer: 'C-TOPO-TMPL', kind: 'poly', pts: [...o.pts, o.pts[0]], dashed: true });
      const first = (R.inc[0]?.ext[0]) || outl[0]?.pts;
      if (!first) continue;
      const cx = first.reduce((v, q) => v + q.x, 0) / first.length, cy = first.reduce((v, q) => v + q.y, 0) / first.length;
      out.push({ layer: 'C-TOPO-TMPL', kind: 'text', x: cx, y: cy, rot: 0, mm: 2.0, align: 'center', middle: true, text: x.name, mask: true });
    }
    return out;
  }

  /** 0.12 pass 163 (Terrains explorer › Terrain template…): a terrain template on the proposed surface, its shape the terrain's exterior
   *  boundary (kept by the terrain's id), then Properties shows it. One undo step. A terrain that already has one just shows it. → the template's id. */
  function addForTerrain(tn) {
    const have = (P().state.terrainTemplates || []).find((x) => x.clip && x.clip.terrain === tn.id);
    let id = have?.id;
    if (!have) {
      id = 'tt' + (P().state.seq || 1);
      P().change(t('tpl.undo.tt'), (st) => {
        const cur = (st.terrains || []).find((q) => q.id === tn.id), tid = (st.templates || []).find((y) => y.kind === 'terrain')?.id || exampleIn(st, 'topsoil'), n = st.seq || 1; st.seq = n + 1;
        (st.terrainTemplates ||= []).push({ id: 'tt' + n, name: t('tpl.tt.named', { name: tn.name }), tpl: tid, surface: 'fg', clip: { kind: 'feature', id: cur.boundary, terrain: tn.id } });
      });
    }
    ctx.showProject();
    requestAnimationFrame(() => { const b = root().querySelector('[data-tt="' + id + '"]') || root().querySelector('[data-tt-block]'); b?.scrollIntoView?.({ block: 'center' }); b?.querySelector?.('select')?.focus?.(); });
    return id;
  }

  /** s-3311: a terrain template on an intersection corridor (or any feature group): the one there is, else a new one with its shape. */
  function addForGroup(g) {
    let id = (P().state.terrainTemplates || []).find((x) => x.clip?.kind === 'group' && x.clip.id === g.id)?.id;
    if (!id) P().change(t('tpl.undo.tt'), (st) => {
      const tid = (st.templates || []).find((y) => y.kind === 'terrain')?.id || exampleIn(st, 'parking'), n = st.seq || 1; st.seq = n + 1; id = 'tt' + n;
      (st.terrainTemplates ||= []).push({ id, name: t('tpl.tt.named', { name: g.name }), tpl: tid, surface: 'fg', clip: { kind: 'group', id: g.id } });
    });
    ctx.showProject();
    requestAnimationFrame(() => { const b = root().querySelector('[data-tt="' + id + '"]') || root().querySelector('[data-tt-block]'); b?.scrollIntoView?.({ block: 'center' }); b?.querySelector?.('select')?.focus?.(); });
    return id;
  }

  /** s-3311: Properties at one terrain template (its dashed shape was clicked on the plan). */
  function showTerrain(id) {
    ctx.showProject();
    requestAnimationFrame(() => { const b = root().querySelector('[data-tt="' + id + '"]') || root().querySelector('[data-tt-block]'); b?.scrollIntoView?.({ block: 'center' }); b?.querySelector?.('input, select')?.focus?.({ preventScroll: true }); });
  }
  /** The terrain template whose shape's line is within `tol` of w, or null. */
  function pickTerrain(w, tol) {
    for (const x of P().ttApplied()) {
      const R = P().ttRegion(x);
      for (const o of R ? regionOutlines(R) : []) for (let i = 0; i < o.pts.length; i++) {
        const a = o.pts[i], b = o.pts[(i + 1) % o.pts.length], dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((w.x - a.x) * dx + (w.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(w.x - a.x - dx * u, w.y - a.y - dy * u) <= tol) return { kind: 'ttemplate', id: x.id, name: x.name };
      }
    }
    return null;
  }

  function command(c) {
    if (c === 'corridor-templates') { openManager(); return true; }
    if (c === 'terrain-templates') { ctx.showProject(); requestAnimationFrame(() => root().querySelector('[data-tt-block]')?.focus()); return true; }
    return false;
  }
  return { command, showTerrain, pickTerrain, addForGroup, exampleIn, addForTerrain, zoneBlock, featureBlock, corridorBlock, moreCorridors, terrainBlock, materialsBlock, sceneItems, library, openManager, openEditor, importText, label };
}

export { CORRIDOR_LINES };
