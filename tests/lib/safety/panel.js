/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Safety and requirements panel (0.12 EC.22), the same in every host. The only file of lib/safety that touches a page, and
 * only inside mountPanel(). Text is always set as text, never as HTML. Bootstrap 5.3 classes and icons; no native title, alert or prompt.
 *
 * mountPanel(root, host) → { project(), tab(id), edit(what, detail, fn), results(), reload(), unmount() }
 * host = { t(key, vars), storage: { get(k), set(k, v) }, download(name, text, type), problems?: { set(list) }, signedIn: '' | name,
 *          file: { load() → object | null, save(object, label), where: text, kept: boolean, onChange?(fn) → off },
 *          actions?: [{ id, label, icon, tab, run(ctx) → text | Promise }], notes?: [text] }
 * Every change goes through edit(): the project is changed, one history entry is appended (who, what, when, chained by hash) and the host
 * saves the whole safety file as one undo step of its own.
 */
import { Spec, KINDS, LINK_TYPES, STATUSES, OUTCOMES, veeCoverage, veeCsv, matrixCsv, readReqif, writeReqif, check as traceCheck, DISCLAIMER as TRACE_NOTE } from '../trace/index.js';
import { fmea, faultTree, fussellVeselyCutSets, fmeda, FMEDA_REFS, rollup, readPartsCsv, tara, TREATMENTS, TARA_STEPS, RATE_UNITS, FIT, perHour, partsCount, ENVIRONMENTS, PART_CLASSES, classById, qualityLevels, MIL217_SOURCE } from '../risk/index.js';
import { emptyProject, cleanProject, readProjectText, projectText, treeLogic, record, takeBaseline, sinceBaseline, historyState, nextId, currentDigests, GATES } from './project.js';
import { PACKS, packStatus, packCsv } from './packs.js';
import { setTranslator as setSafetyWords } from './messages.js';
import { setTranslator as setTraceWords } from '../trace/messages.js';
import { setTranslator as setRiskWords } from '../risk/messages.js';
import { newReview, makeDecision, addDecision, reviewStatus, currentSignoff, exportRecord, readRecord, signRecord, mergeRecord, DECISIONS } from './review.js';
import { FRS, ASSET_KINDS, zoneAnalysis, zoneLayout, zonesCsv } from './zones.js';
import { drawTree, extent } from './ftdraw.js';
import { EXAMPLE_TREES, sampleProject } from './examples.js';
import { fmeaCsv, cutSetsCsv, fmedaCsv, partsCsv, taraCsv, historyCsv, reportMd, mil217Csv } from './report.js';

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
const icon = (name) => el('i', { className: 'bi bi-' + name, 'aria-hidden': 'true' });   // i18n-ignore: a CSS class name
const CSS = `
.sf-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.55rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere;text-align:left}
.sf-panel p{white-space:normal;margin:.15rem 0}
.sf-tabs{display:flex;gap:.25rem;overflow-x:auto;overflow-y:hidden;flex-wrap:nowrap;padding-bottom:.35rem;scrollbar-width:thin;min-height:2.6rem;align-self:start}
.sf-tabs .btn{white-space:nowrap;flex:0 0 auto}
.sf-sec{border:1px solid rgba(128,128,128,.45);border-radius:4px}
.sf-head{display:flex;align-items:center;gap:.4rem;width:100%;background:none;border:0;color:inherit;font:inherit;font-weight:600;padding:.3rem .5rem;text-align:left;cursor:pointer}
.sf-head .sf-title{flex:1 1 auto;min-width:0}
.sf-head .sf-count{font-weight:400;opacity:.8;font-size:.9em}
.sf-body{padding:.15rem .5rem .5rem;display:grid;grid-template-columns:minmax(0,1fr);gap:.4rem}
.sf-scroll{overflow-x:auto;max-width:100%}
.sf-table{border-collapse:collapse;font-size:.92em;width:100%}
.sf-table th,.sf-table td{text-align:left;padding:.12rem .25rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top;white-space:nowrap}
.sf-table td.sf-wrap{white-space:normal;min-width:12rem}
.sf-table th{font-weight:600;font-size:.92em}
.sf-panel input.form-control,.sf-panel select.form-select,.sf-panel textarea.form-control{background-color:#fff;color:#111;border:1px solid #9aa5b1;min-width:4.2rem;font-size:1em;padding:.1rem .3rem;height:auto;min-height:0}
.sf-panel select.form-select{padding-right:1.5rem;background-position:right .3rem center}
.sf-panel input.sf-w-s{width:4.6rem;min-width:4.6rem}.sf-panel input.sf-w-m{width:9rem;min-width:9rem}.sf-panel input.sf-w-l{width:16rem;min-width:12rem}
.sf-panel input[type=checkbox]{width:1rem;height:1rem;accent-color:#2563eb}
.sf-x{border:0;background:none;color:inherit;opacity:.7;padding:0 .15rem;line-height:1;font-size:1em;cursor:pointer}.sf-x:hover{opacity:1;color:#b91c1c}
.sf-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.sf-field{display:inline-grid;gap:.05rem}.sf-field span{font-size:.85em;opacity:.85}
.sf-note{font-size:.88em;opacity:.9}.sf-warn{color:#b45309}.sf-err{color:#b91c1c}.sf-ok{color:#15803d}
.sf-tag{display:inline-block;border-radius:999px;padding:0 .45rem;font-size:.8em;border:1px solid currentColor;white-space:nowrap}
.sf-retired td{opacity:.55;text-decoration:line-through}.sf-retired td:last-child{text-decoration:none;opacity:1}
.sf-pic{width:100%;height:auto;max-height:26rem;background:rgba(128,128,128,.08);border-radius:4px}
.sf-meter{display:grid;grid-template-columns:repeat(auto-fit,minmax(6.5rem,1fr));gap:.35rem}
.sf-meter div{border:1px solid rgba(128,128,128,.4);border-radius:4px;padding:.2rem .4rem}.sf-meter b{display:block;font-size:1.15em}
.sf-backdrop{position:fixed;inset:0;z-index:1055;background:rgba(0,0,0,.45);display:flex;padding:2.5rem 2rem}
.sf-backdrop .sf-panel{background:var(--sheet,var(--bs-body-bg,#fff));color:var(--ink,var(--bs-body-color,#111));border-radius:6px;padding:1rem;overflow:auto;width:100%;box-shadow:0 .6rem 2rem rgba(0,0,0,.4);align-content:start;font-size:14px}
.sf-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));gap:.4rem}
.sf-review{border:1px solid rgba(128,128,128,.35);border-radius:4px;padding:.3rem .45rem;display:grid;gap:.3rem}
.sf-zpic{width:100%;height:auto;max-height:22rem;background:rgba(128,128,128,.08);border-radius:4px}
.sf-probs{margin:0;padding-left:1.1rem}.sf-probs li{margin:.1rem 0}
`;
const INK = { 'SAFETY-FT-BOX': 'currentColor', 'SAFETY-FT-GATE': '#2563eb', 'SAFETY-FT-EVENT': '#15803d', 'SAFETY-FT-LINE': 'currentColor', 'SAFETY-FT-TEXT': 'currentColor' };

/** Neutral entities (ftdraw.js) as a picture: y up in the drawing, down on the screen. */
export function picture(ents) {
  const b = extent(ents), w = Math.max(1, b[2] - b[0]), h = Math.max(1, b[3] - b[1]), pad = 4;
  const svg = sv('svg', { viewBox: `${b[0] - pad} ${-(b[3] + pad)} ${w + 2 * pad} ${h + 2 * pad}`, class: 'sf-pic', role: 'img', preserveAspectRatio: 'xMidYMin meet', xmlns: NS });
  for (const e of ents) {
    const ink = INK[e.layer] || 'currentColor';
    if (e.type === 'poly') svg.append(sv(e.closed ? 'polygon' : 'polyline', { points: e.pts.map((p) => p[0].toFixed(2) + ',' + (-p[1]).toFixed(2)).join(' '), fill: 'none', stroke: ink, 'stroke-width': 0.4 }));
    else if (e.type === 'line') svg.append(sv('line', { x1: e.a[0], y1: -e.a[1], x2: e.b[0], y2: -e.b[1], stroke: ink, 'stroke-width': 0.4 }));
    else if (e.type === 'text') { const tx = sv('text', { x: e.at[0], y: -e.at[1] + e.h * 0.35, 'font-size': e.h * 1.25, fill: ink, 'text-anchor': e.ha === 'left' ? 'start' : e.ha === 'right' ? 'end' : 'middle' }); tx.textContent = e.s; svg.append(tx); }
  }
  // i18n-ignore: CSS
  svg.setAttribute('style', `max-width:${Math.max(22, (w + 2 * pad) * 0.36)}rem`);
  return svg;
}
/** A number in a few significant digits; small and large ones with an exponent. */
export function fx(v, sig = 4) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a < 1e-3 || a >= 1e7) return v.toExponential(Math.max(0, sig - 1)).replace(/\.?0+e/, 'e');
  return String(Number(v.toPrecision(sig)));
}
const pct = (v, dp = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : (v * 100).toFixed(dp) + ' %');
const when = (iso) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(String(iso)) ? String(iso).slice(0, 10) + ' ' + String(iso).slice(11, 16) + ' UTC' : String(iso || ''));
const TABS = ['req', 'fmea', 'tree', 'fmeda', 'parts', 'tara', 'process', 'review', 'secure', 'hist'];
const TAB_ICON = { req: 'diagram-3', fmea: 'table', tree: 'bezier2', fmeda: 'cpu', parts: 'list-ol', tara: 'shield-lock', process: 'list-check', review: 'patch-check', secure: 'diagram-2', hist: 'clock-history' };

export function mountPanel(root, host) {
  const t = host.t, doc = root.ownerDocument;
  // the three engines have no page of their own: they take their words from the add-on's language table through this t (English stays in their own tables)
  for (const set of [setSafetyWords, setTraceWords, setRiskWords]) set(t);
  if (!doc.getElementById('sf-panel-css')) doc.head.append(el('style', { id: 'sf-panel-css' }, CSS));
  const store = { get: (k, d) => { try { const v = host.storage.get(k); return v === undefined || v === null ? d : v; } catch { return d; } }, set: (k, v) => { try { host.storage.set(k, v); } catch { /* a convenience */ } } };
  let P = emptyProject(), fileProblems = [], tabId = TABS.includes(store.get('tab')) ? store.get('tab') : 'req', treeId = store.get('tree', ''), typedName = String(store.get('who', '') || ''), compare = null, last = {}, wide = null, dead = false;
  const folded = new Set(Array.isArray(store.get('folded')) ? store.get('folded') : []);
  const status = el('p', { className: 'sf-note', role: 'status', 'data-sf-status': '' });
  const say = (text, cls = '') => { status.textContent = text || ''; status.className = 'sf-note ' + cls; };
  const who = () => host.signedIn || typedName.trim();
  const box = el('div', { className: 'sf-panel', 'data-sf-root': '' });
  root.append(box);

  function load(silent) {
    let raw = null; try { raw = host.file.load(); } catch (e) { fileProblems = [String((e && e.message) || e)]; }
    if (!raw && !host.file.kept) raw = store.get('project', null);
    const r = cleanProject(raw); P = r.project; if (raw) fileProblems = r.problems;
    if (!P.trees.some((x) => x.id === treeId)) treeId = P.trees[0] ? P.trees[0].id : '';
    if (!silent) render();
  }
  let saving = false;
  function persist(label) {
    saving = true;
    try { if (host.file.kept) host.file.save(JSON.parse(projectText(P)), label); else store.set('project', JSON.parse(projectText(P))); }
    finally { saving = false; }
  }
  /** One change: fn(project) edits it; what and detail go in the history; the host keeps the file. → true when it was made. */
  function edit(what, detail, fn) {
    const before = projectText(P), kept = P;
    try { fn(P); } catch (e) { P = cleanProject(JSON.parse(before)).project; say(String((e && e.message) || e), 'sf-err'); later(); return false; }   // the rows on the page are bound to the old object: draw them again
    const hist = P.history; P = cleanProject(P).project; P.history = hist;   // cleaning never touches the history
    const { history: _h1, ...a } = JSON.parse(before), { history: _h2, ...b } = JSON.parse(projectText(P));
    if (JSON.stringify(a) === JSON.stringify(b)) { P = kept; return false; }   // nothing changed: keep the object the rows on the page are bound to, or the next edit would land on a copy
    record(P, who(), what, detail);
    try { persist(t('safety.undo', { what })); say(''); } catch (e) { say(t('safety.save.failed', { reason: String((e && e.message) || e) }), 'sf-err'); }
    later();
    return true;
  }
  // re-render after the focus has moved (a change fires before the next field has it), then give the focus back by its key
  let pending = false;
  function later() { if (pending) return; pending = true; setTimeout(() => { pending = false; if (!dead) render(); }, 0); }

  // ---------------------------------------------------------------- small parts
  const tip = (node, text) => { node.setAttribute('data-bs-toggle', 'tooltip'); node.setAttribute('data-bs-title', text); node.setAttribute('aria-label', text); return node; };
  const btn = (label, ico, onclick, attrs = {}) => el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', onclick, ...attrs }, ico ? icon(ico) : null, ico ? ' ' : null, label);
  const table = (head, rows, attrs = {}) => el('div', { className: 'sf-scroll' }, el('table', { className: 'sf-table', ...attrs }, head ? el('thead', {}, el('tr', {}, head.map((h) => el('th', { scope: 'col' }, h)))) : null, el('tbody', {}, rows.map((r) => el('tr', { className: r.cls || '' }, r.cells.map((c) => el('td', { className: typeof c === 'string' && c.length > 40 ? 'sf-wrap' : '' }, c ?? '')))))));
  const section = (id, title, count, ...body) => {
    const open = !folded.has(id), head = el('button', { type: 'button', className: 'sf-head', 'aria-expanded': open ? 'true' : 'false', 'data-sf-fold': id,
      onclick: () => { if (folded.has(id)) folded.delete(id); else folded.add(id); store.set('folded', [...folded]); render(); } },
      el('span', { className: 'sf-title' }, title), count !== null && count !== undefined ? el('span', { className: 'sf-count' }, String(count)) : null, icon(open ? 'chevron-down' : 'chevron-right'));
    return el('section', { className: 'sf-sec', 'data-sf-sec': id }, head, open ? el('div', { className: 'sf-body' }, body) : null);
  };
  const problemsList = (list, max = 60) => {
    if (!list.length) return el('p', { className: 'sf-note sf-ok' }, icon('check2'), ' ', t('safety.none'));
    const order = { error: 0, warning: 1, info: 2 }, sorted = [...list].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3));
    return el('ul', { className: 'sf-probs' }, sorted.slice(0, max).map((p) => el('li', { className: p.severity === 'error' ? 'sf-err' : p.severity === 'warning' ? 'sf-warn' : '' }, typeof p === 'string' ? p : p.text)), sorted.length > max ? el('li', {}, t('safety.more', { n: sorted.length - max })) : null);
  };
  const field = (label, input) => el('label', { className: 'sf-field' }, el('span', {}, label), input);
  const input = (key, value, onchange, { type = 'text', cls = 'sf-w-m', ph = '', max = 2000 } = {}) => {
    const n = el('input', { type: type === 'num' ? 'text' : type, className: 'form-control form-control-sm ' + cls, 'data-sf': key, maxlength: max, placeholder: ph || null, inputmode: type === 'num' ? 'decimal' : null, spellcheck: type === 'num' ? 'false' : null });
    n.value = value === null || value === undefined ? '' : String(value);
    n.onchange = () => onchange(n.value.trim());
    return n;
  };
  const select = (key, value, options, onchange, cls = '') => {
    const n = el('select', { className: 'form-select form-select-sm ' + cls, 'data-sf': key }, options.map(([v, l]) => el('option', { value: v }, l)));
    n.value = value === null || value === undefined ? '' : String(value);
    n.onchange = () => onchange(n.value);
    return n;
  };
  const check = (key, value, onchange, label) => { const n = el('input', { type: 'checkbox', 'data-sf': key, 'aria-label': label }); n.checked = !!value; n.onchange = () => onchange(n.checked); return n; };
  const numOrNull = (s) => { if (s === '') return null; const x = Number(String(s).replace(',', '.')); return Number.isFinite(x) ? x : NaN; };
  /**
   * A table people type in. cols: [{ k, label, type: 'text' | 'num' | 'select' | 'check' | 'ro', cls, options, get?(row), ro?(row) → node }]
   * change(row, k, value) is called inside edit(); remove(row) likewise (absent = no x).
   */
  function grid(id, rows, cols, { rowId = (r) => r.id, change, remove, removeTip, rowCls, extra } = {}) {
    const head = [...cols.map((c) => c.label), remove || extra ? '' : null].filter((x) => x !== null);
    const body = rows.map((r, i) => {
      const rid = rowId(r, i), cells = cols.map((c) => {
        const key = id + '|' + rid + '|' + c.k, v = c.get ? c.get(r) : r[c.k];
        if (c.type === 'ro') return c.ro ? c.ro(r) : (v ?? '');
        const done = (val) => edit(t('safety.h.' + id), rid + ': ' + c.label + ' = ' + String(val).slice(0, 80), () => change(r, c.k, val));
        if (c.type === 'select') return select(key, v, typeof c.options === 'function' ? c.options(r) : c.options, done, c.cls || '');
        if (c.type === 'check') return check(key, v, done, c.label);
        if (c.type === 'num') return input(key, v, (s) => { const x = numOrNull(s); if (Number.isNaN(x)) { say(t('safety.notnumber', { text: s.slice(0, 30) }), 'sf-err'); later(); return; } done(x); }, { type: 'num', cls: c.cls || 'sf-w-s' });
        return input(key, v, done, { cls: c.cls || 'sf-w-m', max: c.max || 2000 });
      });
      if (remove || extra) cells.push(el('span', { className: 'sf-row' }, extra ? extra(r) : null, remove ? tip(el('button', { type: 'button', className: 'sf-x', 'data-sf-x': id + '|' + rid, onclick: () => edit(t('safety.h.' + id + '.remove'), String(rid), () => remove(r, i)) }, icon('x')), removeTip || t('safety.remove')) : null));
      return { cells, cls: rowCls ? rowCls(r) : '' };
    });
    return table(head, body, { 'data-sf-grid': id });
  }
  const addBtn = (id, label, fn) => btn(label, 'plus', () => edit(t('safety.h.' + id + '.add'), '', fn), { 'data-sf-add': id });
  const pick = (accept, done) => { const f = el('input', { type: 'file', accept, hidden: true }); f.onchange = () => { const file = f.files && f.files[0]; f.remove(); if (!file) return; if (file.size > 20_000_000) { say(t('safety.file.large'), 'sf-err'); return; } file.text().then(done, (e) => say(String(e), 'sf-err')); }; box.append(f); f.click(); };
  const stem = () => String(P.name || 'safety').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'safety';
  const save = (name, text, type) => { host.download(name, text, type); say(t('safety.saved', { name })); };

  // ---------------------------------------------------------------- requirements
  function tabReq() {
    const S = P.spec, spec = Spec.fromJSON(S), cov = veeCoverage(spec), ids = S.items.map((i) => i.id);
    last.vee = cov; last.spec = spec;
    const opt = (list) => [['', ''], ...list.map((x) => [x, x])];
    const kinds = ['requirement', 'design', 'implementation', 'test', 'document', 'hazard', 'element', 'other'].filter((k) => KINDS.includes(k)).map((k) => [k, t('safety.kind.' + k)]);
    const items = grid('item', S.items, [
      { k: 'id', label: t('safety.c.id'), type: 'ro' },
      { k: 'kind', label: t('safety.c.kind'), type: 'select', options: kinds },
      { k: 'title', label: t('safety.c.title'), cls: 'sf-w-l', max: 300 },
      { k: 'text', label: t('safety.c.text'), cls: 'sf-w-l' },
      { k: 'status', label: t('safety.c.status'), type: 'select', options: STATUSES.map((s) => [s, t('safety.status.' + s)]) },
      { k: 'parent', label: t('safety.c.parent'), type: 'select', get: (r) => r.parent || '', options: (r) => opt(S.items.filter((i) => i.kind === 'requirement' && i.id !== r.id).map((i) => i.id)) },
    ], { change: (r, k, v) => { r[k] = k === 'parent' ? v || null : v; }, rowCls: (r) => (r.retired ? 'sf-retired' : ''),
      extra: (r) => tip(el('button', { type: 'button', className: 'sf-x', 'data-sf-x': 'item|' + r.id, onclick: () => edit(t(r.retired ? 'safety.h.item.restore' : 'safety.h.item.retire'), r.id, () => { if (r.retired) delete r.retired; else r.retired = true; }) }, icon(r.retired ? 'arrow-counterclockwise' : 'x')), t(r.retired ? 'safety.restore' : 'safety.retire')) });
    const add = (kind, prefix) => addBtn('item', t('safety.add.' + kind), (p) => { p.spec.items.push({ id: nextId(p.spec.items.map((i) => i.id), prefix), kind, title: '', text: '', status: 'draft', parent: null, attrs: {} }); });
    const links = grid('link', S.links, [
      { k: 'from', label: t('safety.c.from'), type: 'select', options: opt(ids) },
      { k: 'type', label: t('safety.c.linktype'), type: 'select', options: LINK_TYPES.map((x) => [x, t('safety.link.' + x)]) },
      { k: 'to', label: t('safety.c.to'), type: 'select', options: opt(ids) },
    ], { rowId: (r, i) => String(i + 1), change: (r, k, v) => { r[k] = v; }, remove: (r, i) => { P.spec.links.splice(i, 1); } });
    const tests = S.items.filter((i) => i.kind === 'test' && !i.retired).map((i) => i.id);
    const results = table([t('safety.c.test'), t('safety.c.outcome'), t('safety.c.when'), t('safety.c.who'), t('safety.c.note')], S.results.slice(-200).map((r) => ({ cells: [r.test, t('safety.outcome.' + r.outcome), when(r.at), r.by, r.note] })), { 'data-sf-grid': 'result' });
    const rTest = select('newresult|test', tests[0] || '', tests.map((x) => [x, x]), () => {}), rOut = select('newresult|outcome', 'pass', OUTCOMES.map((o) => [o, t('safety.outcome.' + o)]), () => {}), rNote = el('input', { type: 'text', className: 'form-control form-control-sm sf-w-m', 'data-sf': 'newresult|note', maxlength: 300, placeholder: t('safety.c.note') });
    const vee = table([t('safety.c.requirement'), t('safety.stage.design'), t('safety.stage.implementation'), t('safety.stage.test'), t('safety.stage.result'), t('safety.c.complete')],
      cov.rows.map((r) => ({ cells: [r.id + (r.title ? ' ' + r.title : ''), r.designs.join(', ') || (r.has.design ? t('safety.viachildren') : '–'), r.implementations.join(', ') || (r.has.implementation ? t('safety.viachildren') : '–'), r.tests.map((x) => x.id).join(', ') || (r.has.test ? t('safety.viachildren') : '–'),
        r.tests.length ? r.tests.map((x) => x.id + ': ' + t('safety.outcome.' + x.outcome)).join(', ') : (r.has.result ? t('safety.viachildren') : '–'), el('span', { className: r.complete ? 'sf-ok' : r.failed ? 'sf-err' : 'sf-warn' }, icon(r.complete ? 'check-circle' : r.failed ? 'x-circle' : 'dash-circle'), ' ', t(r.complete ? 'safety.yes' : 'safety.no'))] })), { 'data-sf-grid': 'vee' });
    const meter = el('div', { className: 'sf-meter', 'data-sf-cover': '' }, [['requirements', String(cov.requirements)], ...['design', 'implementation', 'test', 'result', 'passed'].map((s) => [s, pct(cov.stages[s].share, 0)]), ['complete', pct(cov.complete.share, 0)]].map(([k, v]) => el('div', { 'data-sf-cov': k }, el('b', {}, v), t('safety.cov.' + k))));
    const other = traceCheck(spec, { requireSatisfy: false }).filter((p) => ['trace.dangling', 'trace.orphan', 'trace.cycle', 'trace.status'].includes(p.code));
    last.reqProblems = [...cov.gaps, ...other];
    return [
      section('req.cover', t('safety.s.cover'), null, meter, el('p', { className: 'sf-note' }, TRACE_NOTE_T())),
      section('req.items', t('safety.s.items'), S.items.filter((i) => !i.retired).length, items, el('div', { className: 'sf-row' }, add('requirement', 'R-'), add('design', 'D-'), add('implementation', 'I-'), add('test', 'T-'), add('document', 'DOC-'))),
      section('req.links', t('safety.s.links'), S.links.length, el('p', { className: 'sf-note' }, t('safety.links.how')), links, el('div', { className: 'sf-row' }, addBtn('link', t('safety.add.link'), (p) => { p.spec.links.push({ from: ids[0] || '', to: ids[1] || ids[0] || '', type: 'satisfies' }); }))),
      section('req.results', t('safety.s.results'), S.results.length, results, tests.length ? el('div', { className: 'sf-row' }, rTest, rOut, rNote, btn(t('safety.add.result'), 'plus', () => edit(t('safety.h.result.add'), rTest.value + ': ' + rOut.value, (p) => { p.spec.results.push({ test: rTest.value, outcome: rOut.value, at: new Date().toISOString(), by: who(), note: rNote.value, evidence: '' }); }), { 'data-sf-add': 'result' })) : el('p', { className: 'sf-note' }, t('safety.results.notests'))),
      section('req.vee', t('safety.s.vee'), cov.rows.length, vee),
      section('req.gaps', t('safety.s.gaps'), last.reqProblems.length, problemsList(last.reqProblems)),
      el('div', { className: 'sf-row' },
        btn(t('safety.act.reqif.open'), 'folder2-open', () => pick('.reqif,.xml,application/xml,text/xml', (text) => { const r = readReqif(text); if (!r.spec.items.size) { say(r.problems[0] ? r.problems[0].text : t('safety.reqif.empty'), 'sf-err'); return; } const n = r.spec.items.size; if (edit(t('safety.h.reqif'), t('safety.reqif.read', { n }), (p) => { const cur = Spec.fromJSON(p.spec); for (const i of r.spec.items.values()) cur.add(i); for (const l of r.spec.links) cur.link(l.from, l.to, l.type); p.spec = cur.toJSON(); })) say(t('safety.reqif.read', { n }) + (r.problems.length ? ' ' + t('safety.reqif.notes', { n: r.problems.length }) : '')); else say(t('safety.reqif.same')); }), { 'data-sf-act': 'reqif-open' }),
        btn(t('safety.act.reqif.save'), 'download', () => save(stem() + '.reqif', writeReqif(spec, { title: P.name || t('safety.name'), author: who() }), 'application/xml'), { 'data-sf-act': 'reqif-save' }),
        btn(t('safety.act.vee.csv'), 'filetype-csv', () => save(stem() + '-traceability.csv', veeCsv(spec), 'text/csv'), { 'data-sf-act': 'vee-csv' }),
        btn(t('safety.act.matrix.csv'), 'filetype-csv', () => save(stem() + '-verification.csv', matrixCsv(spec), 'text/csv'), { 'data-sf-act': 'matrix-csv' })),
    ];
  }
  const TRACE_NOTE_T = () => (t('safety.trace.note') === 'safety.trace.note' ? TRACE_NOTE : t('safety.trace.note'));

  // ---------------------------------------------------------------- FMEA
  function tabFmea() {
    const F = P.fmea, r = fmea(F.rows, { rpnLimit: F.rpnLimit, severityLimit: F.severityLimit }), by = new Map(r.rows.map((x) => [x.id, x]));
    last.fmea = r;
    const rating = (k) => ({ k, label: k, type: 'num', cls: 'sf-w-s' });
    const g = grid('fmea', F.rows, [
      { k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'item', label: t('safety.c.item') }, { k: 'mode', label: t('safety.c.mode'), cls: 'sf-w-l' }, { k: 'effect', label: t('safety.c.effect'), cls: 'sf-w-l' }, { k: 'cause', label: t('safety.c.cause'), cls: 'sf-w-l' }, { k: 'control', label: t('safety.c.control'), cls: 'sf-w-l' },
      rating('S'), rating('O'), rating('D'),
      { k: 'rpn', label: t('safety.c.rpn'), type: 'ro', ro: (x) => { const v = by.get(x.id); return el('span', { className: v && v.flags.length ? 'sf-err' : '', 'data-sf-rpn': x.id }, v && v.rpn !== null ? String(v.rpn) : '–', v && v.flags.length ? ' ' : null, v && v.flags.length ? el('span', { className: 'sf-tag' }, v.flags.map((f) => t('safety.flag.' + f)).join(', ')) : null); } },
      { k: 'action', label: t('safety.c.action'), cls: 'sf-w-l' },
    ], { change: (x, k, v) => { x[k] = v; }, remove: (x, i) => { P.fmea.rows.splice(i, 1); } });
    return [
      el('div', { className: 'sf-row' }, field(t('safety.f.rpnlimit'), input('fmea|rpnLimit', F.rpnLimit, (s) => edit(t('safety.h.fmea.limits'), 'RPN ' + s, (p) => { p.fmea.rpnLimit = s === '' ? null : Number(s); }), { type: 'num', cls: 'sf-w-s' })),
        field(t('safety.f.sevlimit'), input('fmea|severityLimit', F.severityLimit, (s) => edit(t('safety.h.fmea.limits'), 'S ' + s, (p) => { p.fmea.severityLimit = s === '' ? null : Number(s); }), { type: 'num', cls: 'sf-w-s' }))),
      el('p', { className: 'sf-note' }, t('safety.fmea.how')),
      section('fmea.rows', t('safety.s.fmea'), F.rows.length, g, el('div', { className: 'sf-row' }, addBtn('fmea', t('safety.add.fmea'), (p) => { p.fmea.rows.push({ id: nextId(p.fmea.rows.map((x) => x.id), 'F-'), item: '', mode: '', effect: '', cause: '', control: '', S: null, O: null, D: null, action: '' }); }))),
      section('fmea.rank', t('safety.s.rank'), r.ranked.length, table([t('safety.c.rank'), t('safety.c.id'), t('safety.c.item'), t('safety.c.mode'), t('safety.c.rpn'), t('safety.c.cumulative')], r.ranked.slice(0, 25).map((x) => ({ cells: [String(x.rank), x.id, x.item, x.mode, String(x.rpn), pct(x.cumulative, 0)] })), { 'data-sf-grid': 'fmea-rank' })),
      section('fmea.probs', t('safety.s.checks'), r.problems.length, problemsList(r.problems.filter((p) => p.code !== 'rating' || F.rows.some((x) => p.about[0] && p.about[0].id === x.id && (x.S !== null || x.O !== null || x.D !== null))))),
      el('p', { className: 'sf-note' }, t('safety.method', { name: r.method.name, ref: r.method.ref })),
      el('div', { className: 'sf-row' }, btn(t('safety.act.csv'), 'filetype-csv', () => save(stem() + '-fmea.csv', fmeaCsv(r), 'text/csv'), { 'data-sf-act': 'fmea-csv' })),
    ];
  }

  // ---------------------------------------------------------------- fault trees
  const curTree = () => P.trees.find((x) => x.id === treeId) || P.trees[0] || null;
  function solveTree(T) {
    const L = treeLogic(T); let res = null;
    if (L.tree) { try { res = faultTree(L.tree, L.events); } catch (e) { L.problems.push(String((e && e.message) || e)); } }
    if (res && res.ok && res.top !== null) { try { res.fvCutSets = fussellVeselyCutSets(res.cutSets, L.events, res.top); } catch { res.fvCutSets = {}; } }
    return { logic: L, res };
  }
  function tabTree() {
    const T = curTree(), head = el('div', { className: 'sf-row' },
      P.trees.length ? field(t('safety.f.tree'), select('tree|pick', T ? T.id : '', P.trees.map((x) => [x.id, x.id + (x.name ? ' ' + x.name : '')]), (v) => { treeId = v; store.set('tree', v); render(); })) : null,
      btn(t('safety.add.tree'), 'plus', () => { let id = ''; edit(t('safety.h.tree.add'), '', (p) => { id = nextId(p.trees.map((x) => x.id), 'FT-'); p.trees.push({ id, name: '', nodes: [{ id: 'G1', parent: null, type: 'or', k: null, event: '', text: t('safety.tree.top') }], events: [] }); }); if (id) { treeId = id; store.set('tree', id); } }, { 'data-sf-add': 'tree' }),
      ...EXAMPLE_TREES.map((ex) => btn(t('safety.add.example', { name: ex.short }), 'journal-text', () => { let id = ''; edit(t('safety.h.tree.example'), ex.short, (p) => { id = nextId(p.trees.map((x) => x.id), 'FT-'); p.trees.push({ id, name: ex.name, nodes: JSON.parse(JSON.stringify(ex.nodes)), events: JSON.parse(JSON.stringify(ex.events)) }); }); if (id) { treeId = id; store.set('tree', id); } }, { 'data-sf-example': ex.id })));
    if (!T) return [head, el('p', { className: 'sf-note' }, t('safety.tree.none'))];
    const { logic, res } = solveTree(T); last.tree = res; last.treeLogic = logic;
    const gates = T.nodes.filter((n) => n.type !== 'event').map((n) => n.id), evs = T.events.map((e) => e.id);
    const nodes = grid('node', T.nodes, [
      { k: 'id', label: t('safety.c.id'), type: 'ro' },
      { k: 'parent', label: t('safety.c.under'), type: 'select', get: (n) => n.parent || '', options: (n) => [['', t('safety.tree.topmark')], ...gates.filter((g) => g !== n.id).map((g) => [g, g])] },
      { k: 'type', label: t('safety.c.type'), type: 'select', options: GATES.map((g) => [g, t('safety.gate.' + g)]) },
      { k: 'k', label: 'k', type: 'num', get: (n) => (n.type === 'koon' ? n.k : '') },
      { k: 'event', label: t('safety.c.event'), type: 'select', get: (n) => (n.type === 'event' ? n.event : ''), options: [['', ''], ...evs.map((e) => [e, e])] },
      { k: 'text', label: t('safety.c.text'), cls: 'sf-w-l', max: 300 },
    ], { change: (n, k, v) => { n[k] = k === 'parent' ? v || null : v; }, remove: (n) => { const tr = P.trees.find((x) => x.id === T.id); tr.nodes = tr.nodes.filter((x) => x.id !== n.id).map((x) => (x.parent === n.id ? { ...x, parent: n.parent } : x)); } });
    const events = grid('event', T.events, [
      { k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'text', label: t('safety.c.text'), cls: 'sf-w-l', max: 300 },
      { k: 'p', label: t('safety.c.p'), type: 'num', cls: 'sf-w-m' }, { k: 'lambda', label: t('safety.c.lambda'), type: 'num', cls: 'sf-w-m' }, { k: 't', label: t('safety.c.t'), type: 'num' }, { k: 'tau', label: t('safety.c.tau'), type: 'num' },
    ], { change: (e, k, v) => { e[k] = v; }, remove: (e) => { const tr = P.trees.find((x) => x.id === T.id); tr.events = tr.events.filter((x) => x.id !== e.id); for (const n of tr.nodes) if (n.event === e.id) n.event = ''; } });
    const tree = () => P.trees.find((x) => x.id === T.id);
    const values = {};
    if (res && res.ok) { for (const [id, v] of Object.entries(res.importance || {})) values[id] = 'p ' + fx(v.p, 3); const root = logic.root; if (root && res.top !== null) values[root] = 'P ' + fx(res.top, 4); }
    const drawn = drawTree(T, { values }); last.drawing = drawn;
    const out = [];
    if (res && res.ok) {
      out.push(el('div', { className: 'sf-meter', 'data-sf-top': '' }, el('div', { 'data-sf-res': 'top' }, el('b', {}, fx(res.top, 6)), t('safety.r.top')), el('div', { 'data-sf-res': 'rare' }, el('b', {}, fx(res.rareEvent, 6)), t('safety.r.rare')), el('div', { 'data-sf-res': 'mcub' }, el('b', {}, fx(res.minCutUpperBound, 6)), t('safety.r.mcub')), el('div', { 'data-sf-res': 'ncut' }, el('b', {}, String(res.cutSets.length)), t('safety.r.ncut'))));
      out.push(section('tree.cuts', t('safety.s.cuts'), res.cutSets.length, table([t('safety.c.cutset'), t('safety.c.order'), t('safety.c.p')], res.cutSets.slice(0, 200).map((s, i) => ({ cells: [s.join(' · '), String(s.length), fx(res.cutSetProbabilities[i], 4)] })), { 'data-sf-grid': 'cuts' })));
      out.push(section('tree.imp', t('safety.s.importance'), Object.keys(res.importance).length, table([t('safety.c.event'), t('safety.c.p'), t('safety.c.birnbaum'), t('safety.c.criticality'), t('safety.c.fv'), t('safety.c.raw'), t('safety.c.rrw')], Object.entries(res.importance).sort((a, b) => b[1].criticality - a[1].criticality).map(([id, v]) => ({ cells: [id, fx(v.p, 4), fx(v.birnbaum, 4), fx(v.criticality, 4), fx((res.fvCutSets || {})[id], 4), fx(v.raw, 4), v.rrw === null ? '∞' : fx(v.rrw, 4)] })), { 'data-sf-grid': 'importance' })));
    }
    const probs = [...logic.problems.map((x) => ({ severity: 'error', text: x })), ...(res ? res.problems : [])];
    last.treeProblems = probs;
    return [head,
      el('div', { className: 'sf-row' }, field(t('safety.f.treename'), input('tree|name', T.name, (v) => edit(t('safety.h.tree.name'), T.id + ': ' + v, () => { tree().name = v; }), { cls: 'sf-w-l', max: 200 })),
        tip(el('button', { type: 'button', className: 'sf-x', 'data-sf-x': 'tree|' + T.id, onclick: () => edit(t('safety.h.tree.remove'), T.id, (p) => { p.trees = p.trees.filter((x) => x.id !== T.id); treeId = ''; }) }, icon('x')), t('safety.tree.remove'))),
      section('tree.pic', t('safety.s.picture'), null, drawn.ents.length ? picture(drawn.ents) : el('p', { className: 'sf-note' }, t('safety.tree.empty'))),
      ...out,
      section('tree.nodes', t('safety.s.nodes'), T.nodes.length, el('p', { className: 'sf-note' }, t('safety.tree.how')), nodes, el('div', { className: 'sf-row' },
        addBtn('node', t('safety.add.gate'), () => { const tr = tree(); tr.nodes.push({ id: nextId(tr.nodes.map((n) => n.id), 'G'), parent: gates[0] || null, type: 'or', k: null, event: '', text: '' }); }),
        addBtn('node', t('safety.add.eventnode'), () => { const tr = tree(); tr.nodes.push({ id: nextId(tr.nodes.map((n) => n.id), 'N'), parent: gates[gates.length - 1] || null, type: 'event', k: null, event: evs[0] || '', text: '' }); }))),
      section('tree.events', t('safety.s.events'), T.events.length, el('p', { className: 'sf-note' }, t('safety.events.how')), events, el('div', { className: 'sf-row' }, addBtn('event', t('safety.add.event'), () => { const tr = tree(); tr.events.push({ id: nextId(tr.events.map((e) => e.id), 'E'), text: '', p: null, lambda: null, t: null, tau: null }); }))),
      section('tree.probs', t('safety.s.checks'), probs.length, problemsList(probs)),
      res ? el('p', { className: 'sf-note' }, t('safety.method', { name: res.method.name, ref: res.method.ref })) : null,
      el('div', { className: 'sf-row' }, ...hostActions('tree'),
        btn(t('safety.act.svg'), 'filetype-svg', () => { const svg = picture(drawn.ents); svg.setAttribute('style', 'color:#111;background:#fff'); save(stem() + '-' + T.id + '.svg', '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg), 'image/svg+xml'); }, { 'data-sf-act': 'tree-svg' }),
        res && res.ok ? btn(t('safety.act.csv'), 'filetype-csv', () => save(stem() + '-' + T.id + '-cut-sets.csv', cutSetsCsv(T, res), 'text/csv'), { 'data-sf-act': 'tree-csv' }) : null),
    ];
  }

  // ---------------------------------------------------------------- FMEDA
  const fmedaRun = () => fmeda(P.fmeda.rows.map((r) => ({ id: r.id, part: r.part, rate: r.rate, mode: r.mode, share: r.share === null ? null : r.share / 100, safety: r.safety, violates: r.violates, dcResidual: (r.dcResidual || 0) / 100, multipoint: r.multipoint, dcLatent: (r.dcLatent || 0) / 100 })), { unit: P.fmeda.unit, lifetime: P.fmeda.lifetime, proofTest: P.fmeda.proofTest, mttr: P.fmeda.mttr });
  function tabFmeda() {
    const D = P.fmeda, r = fmedaRun(), u = perHour(1, D.unit), unitWord = t('safety.unit.' + D.unit), inUnit = (v) => (v === null || v === undefined ? '–' : fx(v / u, 5));
    last.fmeda = r;
    const setting = (k, label, cls = 'sf-w-s') => field(label, input('fmeda|' + k, D[k], (s) => { const x = numOrNull(s); if (Number.isNaN(x)) { say(t('safety.notnumber', { text: s }), 'sf-err'); later(); return; } edit(t('safety.h.fmeda.settings'), label + ' = ' + s, (p) => { p.fmeda[k] = x; }); }, { type: 'num', cls }));
    const target = (k, label) => field(label, input('fmeda|target|' + k, D.targets[k], (s) => { const x = numOrNull(s); if (Number.isNaN(x)) { say(t('safety.notnumber', { text: s }), 'sf-err'); later(); return; } edit(t('safety.h.fmeda.targets'), label + ' = ' + s, (p) => { p.fmeda.targets[k] = x; }); }, { type: 'num', cls: 'sf-w-s' }));
    const g = grid('fmeda', D.rows, [
      { k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'part', label: t('safety.c.part') }, { k: 'rate', label: t('safety.c.rate') + ' (' + unitWord + ')', type: 'num' }, { k: 'mode', label: t('safety.c.mode') },
      { k: 'share', label: t('safety.c.share'), type: 'num' }, { k: 'safety', label: t('safety.c.safetyrel'), type: 'check' }, { k: 'violates', label: t('safety.c.violates'), type: 'check' }, { k: 'dcResidual', label: t('safety.c.dcres'), type: 'num' },
      { k: 'multipoint', label: t('safety.c.multipoint'), type: 'check' }, { k: 'dcLatent', label: t('safety.c.dclat'), type: 'num' },
    ], { change: (x, k, v) => { x[k] = v; }, remove: (x, i) => { P.fmeda.rows.splice(i, 1); } });
    const ref = (k) => { const f = FMEDA_REFS[k]; return f ? f.standard + ' ' + f.clause + (f.checked ? '' : ' · ' + t('safety.notchecked')) : ''; };
    const judge = (value, tg, higherIsBetter) => (tg === null || value === null || value === undefined ? '' : el('span', { className: (higherIsBetter ? value >= tg : value <= tg) ? 'sf-ok' : 'sf-err' }, icon((higherIsBetter ? value >= tg : value <= tg) ? 'check-circle' : 'x-circle'), ' ', t((higherIsBetter ? value >= tg : value <= tg) ? 'safety.target.met' : 'safety.target.missed')));
    const rows = r.ok ? [
      { cells: [t('safety.m.spfm'), el('b', { 'data-sf-res': 'spfm' }, pct(r.iso.spfm)), judge(r.iso.spfm === null ? null : r.iso.spfm * 100, D.targets.spfm, true), ref('spfm')] },
      { cells: [t('safety.m.lfm'), el('b', { 'data-sf-res': 'lfm' }, pct(r.iso.lfm)), judge(r.iso.lfm === null ? null : r.iso.lfm * 100, D.targets.lfm, true), ref('lfm')] },
      { cells: [t('safety.m.pmhf') + ' (' + t('safety.unit.fit') + ')', el('b', { 'data-sf-res': 'pmhf' }, r.iso.pmhf === null ? '–' : fx(r.iso.pmhf / FIT, 5)), judge(r.iso.pmhf === null ? null : r.iso.pmhf / FIT, D.targets.pmhf, false), ref('pmhf')] },
      { cells: [t('safety.m.sff'), el('b', { 'data-sf-res': 'sff' }, pct(r.iec.sff)), judge(r.iec.sff === null ? null : r.iec.sff * 100, D.targets.sff, true), ref('sff')] },
      { cells: [t('safety.m.pfd'), el('b', { 'data-sf-res': 'pfd' }, r.iec.pfdAvg === null ? t('safety.m.needs.proof') : fx(r.iec.pfdAvg, 4)), judge(r.iec.pfdAvg, D.targets.pfd, false), ref('pfd')] },
      { cells: [t('safety.m.pfh'), el('b', { 'data-sf-res': 'pfh' }, fx(r.iec.pfh, 4)), '', ref('pfh')] },
    ] : [];
    const sums = r.ok ? [['total', r.totals.lambda], ['spfrf', r.totals.spfRf], ['latent', r.totals.mpfLatent], ['safe', r.totals.safe], ['dd', r.totals.dd], ['du', r.totals.du]].map(([k, v]) => ({ cells: [t('safety.sum.' + k), el('span', { 'data-sf-sum': k }, inUnit(v))] })) : [];
    return [
      el('div', { className: 'sf-row' }, field(t('safety.f.unit'), select('fmeda|unit', D.unit, RATE_UNITS.filter((x) => x !== 'mtbf-h').map((x) => [x, t('safety.unit.' + x)]), (v) => edit(t('safety.h.fmeda.settings'), t('safety.f.unit') + ' = ' + v, (p) => { p.fmeda.unit = v; }))),
        setting('lifetime', t('safety.f.lifetime'), 'sf-w-s'), setting('proofTest', t('safety.f.prooftest'), 'sf-w-s'), setting('mttr', t('safety.f.mttr'), 'sf-w-s')),
      el('p', { className: 'sf-note' }, t('safety.fmeda.how')),
      section('fmeda.rows', t('safety.s.fmeda'), D.rows.length, g, el('div', { className: 'sf-row' }, addBtn('fmeda', t('safety.add.fmeda'), (p) => { p.fmeda.rows.push({ id: nextId(p.fmeda.rows.map((x) => x.id), 'M-'), part: '', rate: null, mode: '', share: 100, safety: true, violates: false, dcResidual: null, multipoint: false, dcLatent: null }); }),
        P.parts.rows.length ? btn(t('safety.act.fromparts'), 'box-arrow-in-down', () => edit(t('safety.h.fmeda.fromparts'), String(P.parts.rows.length), (p) => { const have = new Set(p.fmeda.rows.map((x) => x.part)), k = perHour(1, p.fmeda.unit); for (const row of p.parts.rows) { if (have.has(row.ref)) continue; const lam = perHour(row.rate, row.unit || p.parts.unit); p.fmeda.rows.push({ id: nextId(p.fmeda.rows.map((x) => x.id), 'M-'), part: row.ref, rate: Number.isFinite(lam) ? Number((lam * (row.qty || 1) / k).toPrecision(12)) : null, mode: '', share: 100, safety: true, violates: false, dcResidual: null, multipoint: false, dcLatent: null }); } }), { 'data-sf-act': 'fmeda-fromparts' }) : null)),
      section('fmeda.targets', t('safety.s.targets'), null, el('p', { className: 'sf-note' }, t('safety.targets.how')), el('div', { className: 'sf-row' }, target('spfm', t('safety.m.spfm') + ' (%)'), target('lfm', t('safety.m.lfm') + ' (%)'), target('pmhf', t('safety.m.pmhf') + ' (' + t('safety.unit.fit') + ')'), target('sff', t('safety.m.sff') + ' (%)'), target('pfd', t('safety.m.pfd')))),
      section('fmeda.result', t('safety.s.metrics'), null, r.ok ? table([t('safety.c.metric'), t('safety.c.value'), t('safety.c.target'), t('safety.c.source')], rows, { 'data-sf-grid': 'metrics' }) : null, r.ok ? table([t('safety.c.sum'), unitWord], sums, { 'data-sf-grid': 'sums' }) : null,
        el('p', { className: 'sf-note sf-warn' }, t('safety.fmeda.notchecked'))),
      section('fmeda.probs', t('safety.s.checks'), r.problems.length, problemsList(r.problems)),
      el('p', { className: 'sf-note' }, t('safety.method', { name: r.method.name, ref: r.method.ref })),
      el('div', { className: 'sf-row' }, btn(t('safety.act.csv'), 'filetype-csv', () => save(stem() + '-fmeda.csv', fmedaCsv(r, D), 'text/csv'), { 'data-sf-act': 'fmeda-csv' })),
    ];
  }

  // ---------------------------------------------------------------- failure rates
  function tabParts() {
    const L = P.parts, r = rollup(L.rows, { unit: L.unit, mission: L.mission }); last.parts = r;
    const by = new Map(r.rows.map((x, i) => [i, x]));
    const g = grid('part', L.rows, [
      { k: 'ref', label: t('safety.c.ref') }, { k: 'part', label: t('safety.c.part'), cls: 'sf-w-l' }, { k: 'qty', label: t('safety.c.qty'), type: 'num' }, { k: 'rate', label: t('safety.c.rate'), type: 'num' },
      { k: 'unit', label: t('safety.f.unit'), type: 'select', get: (x) => x.unit || '', options: [['', t('safety.unit.same')], ...RATE_UNITS.map((x) => [x, t('safety.unit.' + x)])] }, { k: 'duty', label: t('safety.c.duty'), type: 'num' }, { k: 'group', label: t('safety.c.group') },
      { k: 'fit', label: t('safety.unit.fit'), type: 'ro', ro: (x) => { const i = L.rows.indexOf(x), v = by.get(i); return v && v.lambda !== null ? fx(v.lambda / FIT, 5) + ' (' + pct(v.share, 1) + ')' : el('span', { className: 'sf-warn' }, t('safety.norate')); } },
    ], { rowId: (x, i) => String(i + 1), change: (x, k, v) => { x[k] = k === 'qty' && v === null ? 1 : k === 'duty' && v === null ? 1 : v; }, remove: (x, i) => { P.parts.rows.splice(i, 1); } });
    return [
      el('div', { className: 'sf-row' }, field(t('safety.f.unit'), select('parts|unit', L.unit, RATE_UNITS.map((x) => [x, t('safety.unit.' + x)]), (v) => edit(t('safety.h.parts.settings'), t('safety.f.unit') + ' = ' + v, (p) => { p.parts.unit = v; }))),
        field(t('safety.f.mission'), input('parts|mission', L.mission, (s) => { const x = numOrNull(s); if (Number.isNaN(x)) { say(t('safety.notnumber', { text: s }), 'sf-err'); later(); return; } edit(t('safety.h.parts.settings'), t('safety.f.mission') + ' = ' + s, (p) => { p.parts.mission = x; }); }, { type: 'num', cls: 'sf-w-s' }))),
      el('p', { className: 'sf-note' }, t('safety.parts.how')),
      el('div', { className: 'sf-meter', 'data-sf-roll': '' }, el('div', { 'data-sf-res': 'fit' }, el('b', {}, fx(r.fit, 6)), t('safety.r.fit')), el('div', { 'data-sf-res': 'lambda' }, el('b', {}, fx(r.lambda, 4)), t('safety.r.lambda')), el('div', { 'data-sf-res': 'mtbf' }, el('b', {}, r.mtbf === null ? '–' : fx(r.mtbf, 5)), t('safety.r.mtbf')), el('div', { 'data-sf-res': 'rel' }, el('b', {}, r.reliability === null ? '–' : fx(r.reliability, 6)), t('safety.r.rel')), el('div', { 'data-sf-res': 'rated' }, el('b', {}, r.rated + ' / ' + r.parts), t('safety.r.rated'))),
      section('parts.rows', t('safety.s.parts'), L.rows.length, g, el('div', { className: 'sf-row' }, addBtn('part', t('safety.add.part'), (p) => { p.parts.rows.push({ ref: '', part: '', qty: 1, rate: null, unit: '', duty: 1, group: '' }); }),
        btn(t('safety.act.parts.open'), 'folder2-open', () => pick('.csv,.txt,.tsv,text/csv', (text) => { const rd = readPartsCsv(text, { unit: L.unit }); if (!rd.rows.length) { say(rd.problems[0] ? rd.problems[0].text : t('safety.parts.empty'), 'sf-err'); return; } edit(t('safety.h.parts.read'), String(rd.rows.length), (p) => { p.parts.rows = rd.rows.map((x) => ({ ...x, unit: x.unit === p.parts.unit ? '' : x.unit })); }); say(t('safety.parts.read', { n: rd.rows.length }) + (rd.problems.length ? ' ' + rd.problems[0].text : '')); }), { 'data-sf-act': 'parts-open' }))),
      section('parts.groups', t('safety.s.groups'), r.groups.length, table([t('safety.c.group'), t('safety.c.parts'), t('safety.unit.fit'), t('safety.c.shareof')], r.groups.map((x) => ({ cells: [x.group || t('safety.nogroup'), String(x.parts), fx(x.fit, 5), pct(x.share, 1)] })), { 'data-sf-grid': 'groups' })),
      section('parts.217', t('safety.s.mil217'), P.mil217.rows.length, ...mil217Block()),
      section('parts.probs', t('safety.s.checks'), r.problems.length, problemsList(r.problems)),
      el('p', { className: 'sf-note' }, t('safety.method', { name: r.method.name, ref: r.method.ref })),
      el('div', { className: 'sf-row' }, btn(t('safety.act.csv'), 'filetype-csv', () => save(stem() + '-failure-rates.csv', partsCsv(r), 'text/csv'), { 'data-sf-act': 'parts-csv' })),
    ];
  }

  // ---------------------------------------------------------------- threats
  function tabTara() {
    const A = P.tara, S = A.scales, r = tara(A, { treatFrom: A.treatFrom ?? undefined }); last.tara = r;
    const opt = (rows) => [['', ''], ...rows.map((x) => [x.id, x.id])], lvl = (names) => [['', ''], ...names.map((n, i) => [String(i), n])];
    const by = new Map(r.threats.map((x) => [x.id, x]));
    const namesIn = (k, label) => field(label, input('scale|' + k, S[k].join(', '), (s) => edit(t('safety.h.scales'), label + ' = ' + s, (p) => { const list = s.split(',').map((x) => x.trim()).filter(Boolean); const old = p.tara.scales; const next = { ...old, [k]: list, starter: false }; next.matrix = next.impact.map((_, i) => next.feasibility.map((__, f) => old.matrix?.[i]?.[f] ?? 0)); p.tara.scales = next; }), { cls: 'sf-w-l' }));
    const matrix = table(['', ...S.feasibility], S.impact.map((name, i) => ({ cells: [name, ...S.feasibility.map((_, f) => input('matrix|' + i + '|' + f, S.matrix[i][f], (s) => { const x = numOrNull(s); if (x === null || Number.isNaN(x)) { say(t('safety.notnumber', { text: s }), 'sf-err'); later(); return; } edit(t('safety.h.scales'), name + ' / ' + S.feasibility[f] + ' = ' + s, (p) => { p.tara.scales.matrix[i][f] = x; p.tara.scales.starter = false; }); }, { type: 'num', cls: 'sf-w-s' }))] })), { 'data-sf-grid': 'matrix' });
    const assets = grid('asset', A.assets, [{ k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'name', label: t('safety.c.asset'), cls: 'sf-w-l' }, { k: 'properties', label: t('safety.c.properties'), cls: 'sf-w-l' }], { change: (x, k, v) => { x[k] = v; }, remove: (x, i) => { P.tara.assets.splice(i, 1); } });
    const damages = grid('damage', A.damages, [{ k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'text', label: t('safety.c.damage'), cls: 'sf-w-l' }, { k: 'asset', label: t('safety.c.asset'), type: 'select', options: opt(A.assets) },
      ...S.categories.map((c) => ({ k: 'impact:' + c, label: c, type: 'select', get: (x) => (x.impacts[c] === undefined ? '' : String(x.impacts[c])), options: lvl(S.impact) }))],
    { change: (x, k, v) => { if (k.startsWith('impact:')) { const c = k.slice(7); if (v === '') delete x.impacts[c]; else x.impacts[c] = Number(v); } else x[k] = v; }, remove: (x, i) => { P.tara.damages.splice(i, 1); } });
    const threats = grid('threat', A.threats, [{ k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'text', label: t('safety.c.threat'), cls: 'sf-w-l' }, { k: 'damage', label: t('safety.c.damage'), type: 'select', options: opt(A.damages) },
      { k: 'impact', label: t('safety.c.impact'), type: 'ro', ro: (x) => { const v = by.get(x.id); return v && v.impact !== null ? S.impact[v.impact] : '–'; } },
      { k: 'feas', label: t('safety.c.feasibility'), type: 'ro', ro: (x) => { const v = by.get(x.id); return v && v.feasibility !== null ? S.feasibility[v.feasibility] : '–'; } },
      { k: 'risk', label: t('safety.c.risk'), type: 'ro', ro: (x) => { const v = by.get(x.id); return el('b', { 'data-sf-risk': x.id }, v && v.risk !== null ? String(v.risk) : '–'); } },
      { k: 'treatment', label: t('safety.c.treatment'), type: 'select', options: [['', ''], ...TREATMENTS.map((x) => [x, t('safety.treat.' + x)])] }, { k: 'goal', label: t('safety.c.goal'), cls: 'sf-w-l', max: 600 }, { k: 'claim', label: t('safety.c.claim'), cls: 'sf-w-l', max: 600 }],
    { change: (x, k, v) => { x[k] = v; }, remove: (x, i) => { P.tara.threats.splice(i, 1); } });
    const paths = grid('path', A.paths, [{ k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'threat', label: t('safety.c.threat'), type: 'select', options: opt(A.threats) }, { k: 'text', label: t('safety.c.path'), cls: 'sf-w-l' },
      { k: 'feasibility', label: t('safety.c.feasibility'), type: 'select', get: (x) => (x.feasibility === null ? '' : String(x.feasibility)), options: lvl(S.feasibility) }],
    { change: (x, k, v) => { x[k] = k === 'feasibility' ? (v === '' ? null : Number(v)) : v; }, remove: (x, i) => { P.tara.paths.splice(i, 1); } });
    const addRow = (key, id, prefix, row) => addBtn(id, t('safety.add.' + id), (p) => { p.tara[key].push({ id: nextId(p.tara[key].map((x) => x.id), prefix), ...row }); });
    const counts = Object.entries(r.counts || {}).sort((a, b) => Number(b[0]) - Number(a[0]));
    return [
      el('p', { className: 'sf-note' }, t('safety.tara.how')),
      section('tara.scales', t('safety.s.scales'), null, S.starter ? el('p', { className: 'sf-note sf-warn', 'data-sf-starter': '' }, icon('exclamation-triangle'), ' ', t('safety.scales.starter')) : null, el('p', { className: 'sf-note' }, t('safety.scales.how')),
        el('div', { className: 'sf-row' }, namesIn('categories', t('safety.f.categories')), namesIn('impact', t('safety.f.impactlevels')), namesIn('feasibility', t('safety.f.feaslevels'))), el('p', { className: 'sf-note' }, t('safety.matrix.how')), matrix,
        field(t('safety.f.treatfrom'), input('tara|treatFrom', A.treatFrom, (s) => { const x = numOrNull(s); if (Number.isNaN(x)) { say(t('safety.notnumber', { text: s }), 'sf-err'); later(); return; } edit(t('safety.h.scales'), t('safety.f.treatfrom') + ' = ' + s, (p) => { p.tara.treatFrom = x; }); }, { type: 'num', cls: 'sf-w-s' }))),
      section('tara.assets', t('safety.s.assets'), A.assets.length, assets, el('div', { className: 'sf-row' }, addRow('assets', 'asset', 'A-', { name: '', properties: '' }))),
      section('tara.damages', t('safety.s.damages'), A.damages.length, damages, el('div', { className: 'sf-row' }, addRow('damages', 'damage', 'DS-', { text: '', asset: A.assets[0] ? A.assets[0].id : '', impacts: {} }))),
      section('tara.threats', t('safety.s.threats'), A.threats.length, threats, el('div', { className: 'sf-row' }, addRow('threats', 'threat', 'TS-', { text: '', damage: A.damages[0] ? A.damages[0].id : '', treatment: '', goal: '', claim: '' }))),
      section('tara.paths', t('safety.s.paths'), A.paths.length, paths, el('div', { className: 'sf-row' }, addRow('paths', 'path', 'AP-', { threat: A.threats[0] ? A.threats[0].id : '', text: '', feasibility: null }))),
      section('tara.result', t('safety.s.risks'), r.threats.length, counts.length ? table([t('safety.c.risk'), t('safety.c.count')], counts.map(([k, n]) => ({ cells: [k, String(n)] })), { 'data-sf-grid': 'risk-counts' }) : null,
        (r.goals || []).length ? table([t('safety.c.threat'), t('safety.c.goal')], r.goals.map((x) => ({ cells: [x.threat, x.text] })), { 'data-sf-grid': 'goals' }) : null,
        (r.claims || []).length ? table([t('safety.c.threat'), t('safety.c.claim')], r.claims.map((x) => ({ cells: [x.threat, x.text] })), { 'data-sf-grid': 'claims' }) : null),
      section('tara.probs', t('safety.s.checks'), r.problems.length, problemsList(r.problems)),
      el('p', { className: 'sf-note' }, t('safety.method', { name: r.method.name, ref: r.method.ref })),
      el('p', { className: 'sf-note sf-warn' }, t('safety.tara.notchecked', { clauses: TARA_STEPS.map((x) => x.clause).join(', ') })),
      el('div', { className: 'sf-row' }, btn(t('safety.act.csv'), 'filetype-csv', () => save(stem() + '-threats.csv', taraCsv(r, S), 'text/csv'), { 'data-sf-act': 'tara-csv' })),
    ];
  }

  // ---------------------------------------------------------------- handbook parts count (EC.22.2)
  const rawNum = (s, done) => { const x = numOrNull(s); if (Number.isNaN(x)) { say(t('safety.notnumber', { text: s.slice(0, 30) }), 'sf-err'); later(); return; } done(x); };
  function mil217Block() {
    const M = P.mil217, r = partsCount(M.rows, M.env); last.mil217 = r;
    const g = grid('m217', M.rows, [
      { k: 'ref', label: t('safety.c.ref') },
      { k: 'cls', label: t('safety.c.class'), type: 'select', cls: 'sf-w-l', options: [['', t('safety.m217.own')], ...PART_CLASSES.map((c) => [c.id, c.name])] },
      { k: 'qty', label: t('safety.c.qty'), type: 'num' },
      { k: 'quality', label: t('safety.c.quality'), type: 'select', options: (x) => [['', t('safety.m217.noq')], ...qualityLevels(classById(x.cls)).map((q) => [q, q])] },
      { k: 'rate', label: t('safety.c.rate217'), type: 'num' }, { k: 'piQ', label: t('safety.c.piq'), type: 'num' },
      { k: 'lam', label: t('safety.c.used217'), type: 'ro', ro: (x) => { const v = r.rows[M.rows.indexOf(x)]; return v && v.lambda !== null ? fx(v.lambda, 5) + ' (' + pct(v.share, 1) + ')' + (v.notCompared ? ' *' : '') : el('span', { className: 'sf-warn' }, t('safety.norate')); } },
    ], { rowId: (x, i) => String(i + 1), change: (x, k, v) => { x[k] = k === 'qty' && v === null ? 1 : v; if (k === 'cls') { x.quality = ''; } }, remove: (x, i) => { P.mil217.rows.splice(i, 1); } });
    return [
      el('p', { className: 'sf-note' }, t('safety.m217.how')),
      el('p', { className: 'sf-note' }, icon('book'), ' ', t('safety.m217.source', { source: MIL217_SOURCE })),
      el('div', { className: 'sf-row' }, field(t('safety.f.env'), select('m217|env', M.env, ENVIRONMENTS.map((e) => [e.id, e.id + ' · ' + e.name]), (v) => edit(t('safety.h.m217.settings'), t('safety.f.env') + ' = ' + v, (p) => { p.mil217.env = v; })))),
      el('div', { className: 'sf-meter', 'data-sf-m217': '' }, el('div', { 'data-sf-res': 'm217-total' }, el('b', {}, fx(r.total, 6)), t('safety.r.permil')), el('div', { 'data-sf-res': 'm217-fit' }, el('b', {}, fx(r.fit, 6)), t('safety.r.fit')), el('div', { 'data-sf-res': 'm217-mtbf' }, el('b', {}, r.mtbf === null ? '–' : fx(r.mtbf, 5)), t('safety.r.mtbf')), el('div', {}, el('b', {}, String(r.parts)), t('safety.c.parts'))),
      g,
      el('div', { className: 'sf-row' }, addBtn('m217', t('safety.add.m217'), (p) => { p.mil217.rows.push({ ref: '', cls: '', qty: 1, quality: '', rate: null, piQ: null }); }),
        btn(t('safety.act.csv'), 'filetype-csv', () => save(stem() + '-handbook-parts-count.csv', mil217Csv(r), 'text/csv'), { 'data-sf-act': 'm217-csv' })),
      r.rows.some((x) => x.notCompared) ? el('p', { className: 'sf-note' }, '* ', t('safety.m217.notices')) : null,
      problemsList(r.problems.filter((p) => p.severity !== 'info')),
      el('p', { className: 'sf-note' }, t('safety.m217.limits')),
    ];
  }

  // ---------------------------------------------------------------- process packs (EC.22.2)
  let packSel = store.get('pack', 'automotive');
  const nowIso = () => new Date().toISOString();
  function tabProcess() {
    if (!PACKS.some((x) => x.id === packSel)) packSel = PACKS[0].id;
    const st = packStatus(P, packSel, currentSignoff(P, currentDigests(P))); last.pack = st;
    const adopted = P.packs.adopted.includes(packSel);
    const g = grid('pack', st.items, [
      { k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'phase', label: t('safety.c.phase'), type: 'ro', ro: (x) => t('safety.phase.' + x.phase) },
      { k: 'title', label: t('safety.c.product'), type: 'ro', ro: (x) => el('span', {}, el('b', {}, x.title), el('br'), el('span', { className: 'sf-note' }, x.text)) },
      { k: 'ev', label: t('safety.c.evidence'), type: 'ro', ro: (x) => (x.evidenceNow ? el('span', { className: x.evidenceNow.met ? 'sf-ok' : 'sf-warn', 'data-sf-ev': x.id + ':' + (x.evidenceNow.met ? 'met' : 'notmet') }, icon(x.evidenceNow.met ? 'check2' : 'dash'), ' ', t(x.evidenceNow.met ? 'safety.ev.met' : 'safety.ev.notmet'), ': ', x.evidenceNow.text) : el('span', { className: 'sf-note' }, t('safety.ev.none'))) },
      { k: 'state', label: t('safety.c.mark'), type: 'select', options: [['open', t('safety.mark.open')], ['done', t('safety.mark.done')], ['na', t('safety.mark.na')]] },
      { k: 'note', label: t('safety.c.note'), cls: 'sf-w-m' },
    ], { rowId: (x) => x.id, change: (x, k, v) => {
      const key = packSel + '/' + x.id, cur = P.packs.marks[key] || { state: 'open', note: '', by: '', at: '' }, m = { ...cur, [k]: v, by: who(), at: nowIso() };
      if (m.state === 'open' && !m.note) delete P.packs.marks[key]; else P.packs.marks[key] = m;
      if (!P.packs.adopted.includes(packSel)) P.packs.adopted.push(packSel);
    } });
    return [
      el('div', { className: 'sf-row' }, field(t('safety.f.pack'), select('pack|sel', packSel, PACKS.map((x) => [x.id, x.name]), (v) => { packSel = v; store.set('pack', v); render(); }))),
      el('p', { className: 'sf-note' }, st.pack.basis), el('p', { className: 'sf-note sf-warn', 'data-sf-packnote': '' }, icon('exclamation-triangle'), ' ', t('safety.pack.note')),
      el('div', { className: 'sf-meter', 'data-sf-pack': packSel }, el('div', { 'data-sf-res': 'pack-done' }, el('b', {}, String(st.done)), t('safety.pack.done')), el('div', { 'data-sf-res': 'pack-na' }, el('b', {}, String(st.na)), t('safety.pack.na')), el('div', { 'data-sf-res': 'pack-open' }, el('b', {}, String(st.open)), t('safety.pack.open')), el('div', { 'data-sf-res': 'pack-share' }, el('b', {}, pct(st.share, 0)), t('safety.pack.share'))),
      section('pack.phases', t('safety.s.phases'), st.phases.length, table([t('safety.c.phase'), t('safety.pack.items'), t('safety.pack.done'), t('safety.pack.na')], st.phases.map((x) => ({ cells: [t('safety.phase.' + x.phase), String(x.total), String(x.done), String(x.na)] })), { 'data-sf-grid': 'pack-phases' })),
      st.doneNoEvidence.length ? el('p', { className: 'sf-note sf-warn', 'data-sf-donenoev': '' }, icon('exclamation-triangle'), ' ', t('safety.pack.donenoev', { ids: st.doneNoEvidence.map((x) => x.id).join(', ') })) : null,
      st.metNotDone.length ? el('p', { className: 'sf-note', 'data-sf-metnotdone': '' }, t('safety.pack.metnotdone', { ids: st.metNotDone.map((x) => x.id).join(', ') })) : null,
      section('pack.items', t('safety.s.workproducts'), st.total, g),
      el('p', { className: 'sf-note' }, t('safety.pack.how')),
      el('div', { className: 'sf-row' }, btn(t('safety.act.csv'), 'filetype-csv', () => save(stem() + '-' + packSel + '-checklist.csv', packCsv(st), 'text/csv'), { 'data-sf-act': 'pack-csv' })),
    ];
  }

  // ---------------------------------------------------------------- reviews and sign-off as files (EC.22.2)
  let incoming = null;
  const revWords = { approved: 'safety.dec.approved', rejected: 'safety.dec.rejected', changes: 'safety.dec.changes' };
  const parsePeople = (s) => String(s).split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [w, ...rest] = x.split(':'); const optional = /\?\s*$/.test(x); return { who: w.replace(/\?\s*$/, '').trim(), role: rest.join(':').replace(/\?\s*$/, '').trim(), required: !optional }; });
  function tabReview() {
    const today = currentDigests(P), sts = P.reviews.map((r) => reviewStatus(r, P.baselines, today)); last.reviews = sts;
    const nameIn = el('input', { type: 'text', className: 'form-control form-control-sm sf-w-m', 'data-sf': 'review|name', maxlength: 200, placeholder: t('safety.f.reviewname') });
    const peopleIn = el('input', { type: 'text', className: 'form-control form-control-sm sf-w-l', 'data-sf': 'review|people', maxlength: 600, placeholder: t('safety.f.reviewers.ph') });
    const scopeSel = select('review|scope', P.baselines.length ? P.baselines[P.baselines.length - 1].id : '', P.baselines.map((b) => [b.id, b.id + ' · ' + b.name]), () => {});
    const whoLine = host.signedIn ? el('p', { className: 'sf-note' }, icon('person-check'), ' ', t('safety.who.signed', { name: host.signedIn }))
      : el('div', { className: 'sf-row' }, field(t('safety.who.typed'), input('who', typedName, (v) => { typedName = v.slice(0, 120); store.set('who', typedName); render(); }, { max: 120 })), who() ? null : el('span', { className: 'sf-note sf-warn' }, t('safety.who.empty')));
    const blocks = P.reviews.map((r, ri) => {
      const s = sts[ri], tag = s.current ? 'current' : s.stale ? 'stale' : s.state;
      const decSel = select('review|' + r.id + '|state', 'approved', DECISIONS.map((d) => [d, t(revWords[d])]), () => {});
      const comIn = el('input', { type: 'text', className: 'form-control form-control-sm sf-w-l', 'data-sf': 'review|' + r.id + '|comment', maxlength: 2000, placeholder: t('safety.f.comment') });
      const people = table([t('safety.c.who'), t('safety.c.role'), t('safety.c.required'), t('safety.c.decision'), t('safety.c.comment'), t('safety.c.when')], s.people.map((x) => ({ cells: [x.who, x.role, x.required ? t('safety.yes') : t('safety.no'), x.latest ? t(revWords[x.latest.state]) + (x.intact ? '' : ' · ' + t('safety.rev.edited')) : t('safety.dec.pending'), x.latest ? x.latest.comment : '', x.latest ? when(x.latest.at) : ''] })), { 'data-sf-grid': 'review-' + r.id });
      return el('div', { className: 'sf-review', 'data-sf-review': r.id },
        el('div', { className: 'sf-row' }, el('b', {}, r.id + ' · ' + r.name), el('span', { className: 'sf-tag ' + (tag === 'current' ? 'sf-ok' : tag === 'rejected' ? 'sf-err' : 'sf-warn'), 'data-sf-rstate': tag }, t('safety.rstate.' + tag)),
          tip(el('button', { type: 'button', className: 'sf-x', 'data-sf-x': 'review|' + r.id, onclick: () => edit(t('safety.h.review.remove'), r.id, (p) => { p.reviews.splice(p.reviews.findIndex((q) => q.id === r.id), 1); }) }, icon('x')), t('safety.remove'))),
        el('p', { className: 'sf-note' }, t('safety.rev.scope', { id: r.scope, digest: r.digest.slice(0, 12) }) + (s.scope.found ? '' : ' · ' + t('safety.rev.noscope')) + (s.scope.found && !s.scope.intact ? ' · ' + t('safety.rev.scopebroken') : '') + (s.stale || (s.scope.moved && s.state !== 'approved') ? ' · ' + t('safety.rev.moved', { n: s.scope.moved }) : '')),
        s.broken.length ? el('p', { className: 'sf-note sf-err' }, t('safety.rev.broken', { n: s.broken.length })) : null,
        people,
        el('div', { className: 'sf-row' }, field(t('safety.c.decision'), decSel), field(t('safety.c.comment'), comIn),
          btn(t('safety.act.signoff'), 'patch-check', () => {
            if (!who()) { say(t('safety.who.empty'), 'sf-err'); return; }
            const known = r.reviewers.find((x) => x.who.toLowerCase() === who().toLowerCase()), d = makeDecision(r, { who: who(), role: known ? known.role : '', state: decSel.value, comment: comIn.value });
            if (d.error) { say(t('safety.rev.err.' + d.error), 'sf-err'); return; }
            edit(t('safety.h.review.decide'), r.id + ': ' + d.who + ' ' + d.state, (p) => { addDecision(p.reviews.find((q) => q.id === r.id), d); });
          }, { 'data-sf-act': 'review-signoff|' + r.id }),
          btn(t('safety.act.review.save'), 'download', () => { const rec = exportRecord(P, r.id); if (!rec) { say(t('safety.rev.noscope'), 'sf-err'); return; } save(stem() + '-' + r.id + '.review.json', JSON.stringify(rec, null, 1), 'application/json'); }, { 'data-sf-act': 'review-save|' + r.id })));
    });
    const inc = incoming ? (() => {
      const rec = incoming, decSel = select('review|in|state', 'approved', DECISIONS.map((d) => [d, t(revWords[d])]), () => {}), comIn = el('input', { type: 'text', className: 'form-control form-control-sm sf-w-l', 'data-sf': 'review|in|comment', maxlength: 2000, placeholder: t('safety.f.comment') });
      return el('div', { className: 'sf-review', 'data-sf-incoming': rec.review.id },
        el('b', {}, t('safety.rev.incoming', { id: rec.review.id, name: rec.review.name })),
        el('p', { className: 'sf-note' }, t('safety.rev.incoming.for', { project: rec.project || '–', baseline: rec.baseline.name || rec.baseline.id, digest: (rec.baseline.digest || rec.review.digest).slice(0, 12), n: rec.review.decisions.length })),
        el('div', { className: 'sf-row' }, field(t('safety.c.decision'), decSel), field(t('safety.c.comment'), comIn),
          btn(t('safety.act.review.mine'), 'pencil-square', () => {
            if (!who()) { say(t('safety.who.empty'), 'sf-err'); return; }
            const known = rec.review.reviewers.find((x) => x.who.toLowerCase() === who().toLowerCase()), res = signRecord(rec, { who: who(), role: known ? known.role : '', state: decSel.value, comment: comIn.value });
            if (res.error) { say(t('safety.rev.err.' + res.error), 'sf-err'); return; }
            incoming = res.record; save(stem() + '-' + rec.review.id + '-' + who().replace(/[^\w.-]+/g, '-').slice(0, 30) + '.review.json', JSON.stringify(res.record, null, 1), 'application/json'); render();
          }, { 'data-sf-act': 'review-mine' })));
    })() : null;
    return [
      whoLine, el('p', { className: 'sf-note' }, t('safety.rev.how')), el('p', { className: 'sf-note sf-warn', 'data-sf-revnote': '' }, icon('exclamation-triangle'), ' ', t('safety.rev.note')),
      section('rev.new', t('safety.s.askreview'), null, P.baselines.length ? el('div', { className: 'sf-row' }, field(t('safety.f.scope'), scopeSel), nameIn, peopleIn,
        btn(t('safety.act.review.new'), 'plus', () => {
          const r = newReview(P, { name: nameIn.value, scope: scopeSel.value, reviewers: parsePeople(peopleIn.value), by: who() });
          if (r.error) { say(t('safety.rev.err.' + r.error), 'sf-err'); return; }
          edit(t('safety.h.review.new'), r.review.id + ': ' + r.review.name, (p) => { p.reviews.push(r.review); });
        }, { 'data-sf-act': 'review-new' })) : el('p', { className: 'sf-note' }, t('safety.rev.nobaseline'))),
      section('rev.list', t('safety.s.reviews'), P.reviews.length, P.reviews.length ? el('div', { className: 'sf-two', style: 'grid-template-columns:minmax(0,1fr)' }, blocks) : el('p', { className: 'sf-note' }, t('safety.rev.none'))),
      section('rev.in', t('safety.s.returned'), null, el('p', { className: 'sf-note' }, t('safety.rev.in.how')),
        el('div', { className: 'sf-row' }, btn(t('safety.act.review.open'), 'folder2-open', () => pick('.json,application/json', (text) => {
          const rd = readRecord(text); if (rd.error) { say(t('safety.rev.rderr.' + rd.error), 'sf-err'); return; }
          incoming = rd.record;
          const mine = P.reviews.find((q) => q.id === rd.record.review.id);
          if (mine && mine.digest === rd.record.review.digest) {
            let m; const ok = edit(t('safety.h.review.merge'), rd.record.review.id, (p) => { m = mergeRecord(p, rd.record); if (m.error) throw new Error(t('safety.rev.err.' + m.error)); });
            if (m && !m.error) say(t('safety.rev.merged', { n: m.added.length, skipped: m.skipped.length }), m.added.length ? 'sf-ok' : '');
          } else say(t('safety.rev.notmine'));
          render();
        }), { 'data-sf-act': 'review-open' })), inc),
    ];
  }

  // ---------------------------------------------------------------- zones and conduits (EC.22.2)
  const levelsText = (o) => FRS.map((f) => (o[f] === null || o[f] === undefined ? '-' : o[f])).join(' ');
  function parseLevels(s) {
    const parts = String(s).trim().split(/[\s,;]+/).filter(Boolean);
    if (parts.length > FRS.length) throw new Error(t('safety.zone.levelbad'));
    const o = {};
    for (let i = 0; i < FRS.length; i++) { const x = parts[i]; if (x === undefined || x === '-' || x === '') { o[FRS[i]] = null; continue; } if (!/^[0-4]$/.test(x)) throw new Error(t('safety.zone.levelbad')); o[FRS[i]] = Number(x); }
    return o;
  }
  function zonePicture(Z, A) {
    const L = zoneLayout(Z), svg = sv('svg', { viewBox: `0 0 ${L.w} ${L.h}`, class: 'sf-zpic', role: 'img', 'data-sf-zpic': '', xmlns: NS, style: 'display:block;width:100%;max-width:34rem;height:15rem', preserveAspectRatio: 'xMidYMid meet' });
    const bad = new Set(A.conduits.filter((c) => c.weaker.length).map((c) => c.id));
    for (const e of L.edges) { svg.append(sv('line', { x1: e.a.x, y1: e.a.y, x2: e.b.x, y2: e.b.y, stroke: bad.has(e.id) ? '#b45309' : 'currentColor', 'stroke-width': 2, 'stroke-dasharray': bad.has(e.id) ? '5 4' : '' })); const m = sv('text', { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 - 4, 'font-size': 11, 'text-anchor': 'middle', fill: 'currentColor' }); m.textContent = e.id; svg.append(m); }
    const gapZ = new Set(A.zones.filter((q) => q.gaps.length).map((q) => q.id));
    for (const n of L.nodes) { svg.append(sv('circle', { cx: n.x, cy: n.y, r: n.r, fill: 'rgba(37,99,235,.12)', stroke: gapZ.has(n.id) ? '#b45309' : '#2563eb', 'stroke-width': 2 })); const q = A.zones.find((x) => x.id === n.id); const a = sv('text', { x: n.x, y: n.y - 2, 'font-size': 12, 'text-anchor': 'middle', fill: 'currentColor', 'font-weight': 600 }); a.textContent = n.id; svg.append(a); const b = sv('text', { x: n.x, y: n.y + 12, 'font-size': 10, 'text-anchor': 'middle', fill: 'currentColor' }); b.textContent = (q ? q.assets : 0) + ' · ' + (q && q.target >= 0 ? 'SL ' + q.target : '–'); svg.append(b); }
    return svg;
  }
  function tabSecure() {
    const Z = P.zones, A = zoneAnalysis(Z); last.zones = A;
    const zoneIds = Z.zones.map((q) => [q.id, q.id]);
    const sub = (k, o, label) => ({ k, label, get: (x) => levelsText(x[o]), cls: 'sf-w-m' });
    const gz = grid('zone', Z.zones, [{ k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'name', label: t('safety.c.name') }, sub('target', 'target', t('safety.c.target')), sub('achieved', 'achieved', t('safety.c.achieved')), { k: 'note', label: t('safety.c.note') },
      { k: 'gap', label: t('safety.c.gaps'), type: 'ro', ro: (x) => { const q = A.zones.find((y) => y.id === x.id); return q && q.gaps.length ? el('span', { className: 'sf-warn' }, q.gaps.map((y) => y.fr + ' ' + y.achieved + '/' + y.target).join(', ')) : '–'; } }],
      { change: (x, k, v) => { x[k] = k === 'target' || k === 'achieved' ? parseLevels(v) : v; }, remove: (x) => { const i = P.zones.zones.indexOf(x); P.zones.zones.splice(i, 1); } });
    const ga = grid('zasset', Z.assets, [{ k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'name', label: t('safety.c.name') }, { k: 'zone', label: t('safety.c.zone'), type: 'select', options: [['', t('safety.zone.none')], ...zoneIds] },
      { k: 'kind', label: t('safety.c.kind'), type: 'select', options: ASSET_KINDS.map((x) => [x, t('safety.akind.' + x)]) }, { k: 'critical', label: t('safety.c.critical'), type: 'check' }],
      { change: (x, k, v) => { x[k] = v; }, remove: (x) => { P.zones.assets.splice(P.zones.assets.indexOf(x), 1); } });
    const gc = grid('conduit', Z.conduits, [{ k: 'id', label: t('safety.c.id'), type: 'ro' }, { k: 'name', label: t('safety.c.name') }, { k: 'from', label: t('safety.c.from'), type: 'select', options: [['', t('safety.zone.none')], ...zoneIds] }, { k: 'to', label: t('safety.c.to'), type: 'select', options: [['', t('safety.zone.none')], ...zoneIds] },
      sub('capability', 'capability', t('safety.c.capability')), { k: 'protocols', label: t('safety.c.protocols') },
      { k: 'weak', label: t('safety.c.weak'), type: 'ro', ro: (x) => { const q = A.conduits.find((y) => y.id === x.id); return q && q.weaker.length ? el('span', { className: 'sf-warn' }, q.weaker.map((y) => y.fr + ' ' + y.capability + '/' + y.needed).join(', ')) : '–'; } }],
      { change: (x, k, v) => { x[k] = k === 'capability' ? parseLevels(v) : v; }, remove: (x) => { P.zones.conduits.splice(P.zones.conduits.indexOf(x), 1); } });
    const blank = () => Object.fromEntries(FRS.map((f) => [f, null]));
    return [
      el('p', { className: 'sf-note' }, t('safety.zone.how')), el('p', { className: 'sf-note sf-warn', 'data-sf-zonenote': '' }, icon('exclamation-triangle'), ' ', t('safety.zonep.note')),
      el('p', { className: 'sf-note' }, t('safety.zone.frs', { list: FRS.map((f) => f + ' ' + t('safety.fr.' + f)).join('; ') })),
      el('div', { className: 'sf-meter', 'data-sf-zones': '' }, el('div', { 'data-sf-res': 'z-zones' }, el('b', {}, String(Z.zones.length)), t('safety.zone.zones')), el('div', { 'data-sf-res': 'z-conduits' }, el('b', {}, String(Z.conduits.length)), t('safety.zone.conduits')), el('div', { 'data-sf-res': 'z-assets' }, el('b', {}, String(Z.assets.length)), t('safety.zone.assets')), el('div', { 'data-sf-res': 'z-gaps' }, el('b', {}, String(A.gapCount)), t('safety.zone.gaps')), el('div', { 'data-sf-res': 'z-weak' }, el('b', {}, String(A.weakCount)), t('safety.zone.weak'))),
      Z.zones.length ? el('div', { style: 'min-height:15rem' }, zonePicture(Z, A)) : null,
      section('zone.zones', t('safety.s.zones'), Z.zones.length, gz, el('p', { className: 'sf-note' }, t('safety.zone.levels')),
        el('div', { className: 'sf-row' }, addBtn('zone', t('safety.add.zone'), (p) => { p.zones.zones.push({ id: nextId(p.zones.zones.map((x) => x.id), 'Z-'), name: '', note: '', target: blank(), achieved: blank() }); }))),
      section('zone.assets', t('safety.s.zassets'), Z.assets.length, ga, el('div', { className: 'sf-row' }, addBtn('zasset', t('safety.add.zasset'), (p) => { p.zones.assets.push({ id: nextId(p.zones.assets.map((x) => x.id), 'A-'), name: '', zone: p.zones.zones[0] ? p.zones.zones[0].id : '', kind: 'other', critical: false }); }))),
      section('zone.conduits', t('safety.s.conduits'), Z.conduits.length, gc, el('div', { className: 'sf-row' }, addBtn('conduit', t('safety.add.conduit'), (p) => { p.zones.conduits.push({ id: nextId(p.zones.conduits.map((x) => x.id), 'C-'), name: '', from: p.zones.zones[0] ? p.zones.zones[0].id : '', to: p.zones.zones[1] ? p.zones.zones[1].id : '', capability: blank(), protocols: '', note: '' }); }))),
      section('zone.checks', t('safety.s.checks'), A.problems.length, problemsList(A.problems)),
      el('div', { className: 'sf-row' }, btn(t('safety.act.csv'), 'filetype-csv', () => save(stem() + '-zones-conduits.csv', zonesCsv(Z), 'text/csv'), { 'data-sf-act': 'zones-csv' })),
    ];
  }

  // ---------------------------------------------------------------- history
  function tabHist() {
    const st = historyState(P); last.history = st;
    const nameIn = el('input', { type: 'text', className: 'form-control form-control-sm sf-w-m', 'data-sf': 'baseline|name', maxlength: 120, placeholder: t('safety.f.baseline') });
    const whoRow = host.signedIn ? el('p', { className: 'sf-note', 'data-sf-who': '' }, icon('person-check'), ' ', t('safety.who.signed', { name: host.signedIn }))
      : el('div', { className: 'sf-row' }, field(t('safety.who.typed'), input('who', typedName, (v) => { typedName = v.slice(0, 120); store.set('who', typedName); render(); }, { max: 120 })), who() ? null : el('span', { className: 'sf-note sf-warn' }, t('safety.who.empty')));
    const chain = el('p', { className: 'sf-note ' + (st.ok ? 'sf-ok' : 'sf-err'), 'data-sf-chain': st.ok ? 'ok' : 'broken' }, icon(st.ok ? 'link-45deg' : 'exclamation-octagon'), ' ', st.ok ? t('safety.chain.ok', { n: st.entries, head: st.head.slice(0, 12) }) : t('safety.chain.bad.' + st.reason, { n: st.firstBad }));
    const cmp = compare ? sinceBaseline(P, compare) : null, cmpB = compare ? P.baselines.find((b) => b.id === compare) : null;
    const baselines = table([t('safety.c.id'), t('safety.c.name'), t('safety.c.when'), t('safety.c.who'), t('safety.c.digest'), ''], P.baselines.map((b) => { const s = sinceBaseline(P, b.id), moved = s.added.length + s.removed.length + s.changed.length; return { cells: [b.id, b.name, when(b.at), b.who, b.digest.slice(0, 12) + (s.intact ? '' : ' · ' + t('safety.baseline.edited')), btn(moved ? t('safety.baseline.changes', { n: moved }) : t('safety.baseline.nochange'), 'arrow-left-right', () => { compare = compare === b.id ? null : b.id; render(); }, { 'data-sf-compare': b.id })] }; }), { 'data-sf-grid': 'baselines' });
    const hist = table(['#', t('safety.c.when'), t('safety.c.who'), t('safety.c.what'), t('safety.c.detail'), t('safety.c.hash')], P.history.slice(-200).reverse().map((e, i) => ({ cls: !st.ok && e.n >= st.firstBad ? 'sf-err' : '', cells: [String(e.n), when(e.at), e.who || t('safety.who.none'), e.what, e.detail, e.hash.slice(0, 10)] })), { 'data-sf-grid': 'history' });
    return [
      whoRow, chain, el('p', { className: 'sf-note' }, t('safety.chain.how')),
      section('hist.baselines', t('safety.s.baselines'), P.baselines.length, P.baselines.length ? baselines : el('p', { className: 'sf-note' }, t('safety.baseline.none')),
        cmp && cmpB ? el('div', { 'data-sf-diff': cmpB.id }, el('p', { className: 'sf-note' }, t('safety.baseline.since', { name: cmpB.name, same: cmp.same })), table([t('safety.c.change'), t('safety.c.things')], [['added', cmp.added], ['changed', cmp.changed], ['removed', cmp.removed]].map(([k, v]) => ({ cells: [t('safety.diff.' + k) + ' (' + v.length + ')', v.slice(0, 80).join(', ') || '–'] })))) : null,
        el('div', { className: 'sf-row' }, nameIn, btn(t('safety.act.baseline'), 'bookmark-plus', () => { const nm = nameIn.value.trim(); if (!nm) { say(t('safety.baseline.needname'), 'sf-err'); return; } const b = takeBaseline(P, who(), nm); if (!b) { say(t('safety.baseline.needname'), 'sf-err'); return; } try { persist(t('safety.undo', { what: t('safety.act.baseline') })); say(t('safety.baseline.taken', { name: nm, digest: b.digest.slice(0, 12) })); } catch (e) { say(String((e && e.message) || e), 'sf-err'); } render(); }, { 'data-sf-act': 'baseline' }))),
      section('hist.entries', t('safety.s.history'), P.history.length, P.history.length > 200 ? el('p', { className: 'sf-note' }, t('safety.history.last', { n: 200 })) : null, hist),
      el('div', { className: 'sf-row' }, btn(t('safety.act.history.csv'), 'filetype-csv', () => save(stem() + '-history.csv', historyCsv(P), 'text/csv'), { 'data-sf-act': 'history-csv' }),
        btn(t('safety.act.report'), 'file-earmark-text', () => save(stem() + '-safety-report.md', reportMd(P, results(), t), 'text/markdown'), { 'data-sf-act': 'report' }),
        btn(t('safety.act.file.save'), 'download', () => save(stem() + '.safety.json', JSON.stringify(JSON.parse(projectText(P)), null, 1), 'application/json'), { 'data-sf-act': 'file-save' }),
        btn(t('safety.act.file.open'), 'folder2-open', () => pick('.json,application/json', (text) => { const r = readProjectText(text); if (r.problems.length && !r.project.spec.items.length && !r.project.history.length) { say(r.problems[0], 'sf-err'); return; } const keep = P.history; P = r.project; fileProblems = r.problems; record(P, who(), t('safety.h.file.open'), t('safety.h.file.open.detail', { n: keep.length })); try { persist(t('safety.undo', { what: t('safety.h.file.open') })); say(t('safety.file.opened')); } catch (e) { say(String((e && e.message) || e), 'sf-err'); } render(); }), { 'data-sf-act': 'file-open' })),
    ];
  }

  // ---------------------------------------------------------------- frame
  const hostActions = (tab) => (host.actions || []).filter((a) => a.tab === tab).map((a) => btn(a.label, a.icon || 'pencil', async () => { try { say(await a.run(ctx()) || ''); } catch (e) { say(String((e && e.message) || e), 'sf-err'); } }, { 'data-sf-act': a.id }));
  const ctx = () => ({ project: P, tree: curTree(), drawing: last.drawing || null, results: last });
  const BUILD = { req: tabReq, fmea: tabFmea, tree: tabTree, fmeda: tabFmeda, parts: tabParts, tara: tabTara, process: tabProcess, review: tabReview, secure: tabSecure, hist: tabHist };
  function results() {
    const spec = Spec.fromJSON(P.spec);
    return { vee: veeCoverage(spec), fmea: fmea(P.fmea.rows, { rpnLimit: P.fmea.rpnLimit, severityLimit: P.fmea.severityLimit }), trees: P.trees.map((T) => ({ id: T.id, name: T.name, ...solveTree(T) })), fmeda: fmedaRun(), parts: rollup(P.parts.rows, { unit: P.parts.unit, mission: P.parts.mission }), tara: tara(P.tara, { treatFrom: P.tara.treatFrom ?? undefined }), history: historyState(P),
      mil217: partsCount(P.mil217.rows, P.mil217.env), zones: zoneAnalysis(P.zones), reviews: P.reviews.map((r) => ({ id: r.id, ...reviewStatus(r, P.baselines, currentDigests(P)) })), packs: P.packs.adopted.map((id) => packStatus(P, id, currentSignoff(P, currentDigests(P)))) };
  }
  function pushProblems() {
    if (!host.problems || typeof host.problems.set !== 'function') return;
    try {
      const r = results(), list = [...r.vee.gaps, ...r.fmea.problems.filter((p) => p.code !== 'rating'), ...r.trees.flatMap((x) => (x.res ? x.res.problems.filter((p) => p.severity !== 'info') : [])), ...r.fmeda.problems, ...r.parts.problems.filter((p) => p.code !== 'rollup-empty'), ...r.mil217.problems.filter((p) => p.severity === 'error'), ...r.zones.problems.filter((p) => p.severity !== 'info'), ...r.tara.problems.filter((p) => p.severity !== 'info')];
      if (!r.history.ok) list.push({ id: 'safety:history', code: 'safety.history', severity: 'error', text: t('safety.chain.bad.' + r.history.reason, { n: r.history.firstBad }), about: [] });
      host.problems.set(list.slice(0, 300).map((p, i) => ({ id: 'safety:' + i + ':' + (p.id || p.code), code: 'safety.' + String(p.code).replace(/^trace\./, ''), severity: p.severity, text: p.text, about: [] })));
    } catch { /* Problems is a convenience */ }
  }
  function render() {
    const active = doc.activeElement, key = active && box.contains(active) ? active.getAttribute('data-sf') : null, scroll = box.scrollTop;
    let body; try { body = BUILD[tabId](); } catch (e) { body = [el('p', { className: 'sf-err' }, String((e && e.stack) || e))]; }
    const tabs = el('div', { className: 'sf-tabs', role: 'tablist' }, TABS.map((id) => el('button', { type: 'button', role: 'tab', 'aria-selected': id === tabId ? 'true' : 'false', className: 'btn btn-sm ' + (id === tabId ? 'btn-primary' : 'btn-outline-secondary'), 'data-sf-tab': id, onclick: () => { tabId = id; store.set('tab', id); render(); } }, icon(TAB_ICON[id]), ' ', t('safety.tab.' + id))));
    const top = el('div', { className: 'sf-row' }, field(t('safety.f.name'), input('name', P.name, (v) => edit(t('safety.h.name'), v, (p) => { p.name = v; }), { cls: 'sf-w-l', max: 200 })),
      tip(el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', 'data-sf-wide': '', onclick: toggleWide }, icon(wide ? 'arrows-angle-contract' : 'arrows-angle-expand')), t(wide ? 'safety.wide.close' : 'safety.wide.open')),
      !P.history.length && !P.spec.items.length ? btn(t('safety.act.sample'), 'journal-plus', () => { const s = sampleProject(t); const hist = P.history; P = cleanProject(s).project; P.history = hist; record(P, who(), t('safety.h.sample'), ''); try { persist(t('safety.undo', { what: t('safety.h.sample') })); } catch (e) { say(String((e && e.message) || e), 'sf-err'); } treeId = P.trees[0] ? P.trees[0].id : ''; render(); }, { 'data-sf-act': 'sample' }) : null);
    box.replaceChildren(...[top, el('p', { className: 'sf-note', 'data-sf-where': '' }, icon(host.file.kept ? 'file-earmark-check' : 'exclamation-triangle'), ' ', host.file.where), ...(host.notes || []).map((n) => el('p', { className: 'sf-note' }, n)),
      fileProblems.length ? el('p', { className: 'sf-note sf-warn' }, fileProblems.slice(0, 3).join(' ')) : null, tabs, ...body, status, el('p', { className: 'sf-note', 'data-sf-aid': '' }, t('safety.aid'))].filter(Boolean));   // replaceChildren(null) would print the word
    if (key) { const again = [...box.querySelectorAll('[data-sf]')].find((n) => n.getAttribute('data-sf') === key); if (again) { try { again.focus({ preventScroll: true }); } catch { /* gone */ } } }
    box.scrollTop = scroll;
    pushProblems();
  }
  function toggleWide() {
    if (wide) { wide.mark.replaceWith(box); wide.back.remove(); wide = null; }
    else { const mark = doc.createComment('safety'), back = el('div', { className: 'sf-backdrop', 'data-sf-backdrop': '' }); box.replaceWith(mark); back.append(box); doc.body.append(back); back.onmousedown = (e) => { if (e.target === back) toggleWide(); }; wide = { mark, back }; }
    render();
  }
  const off = host.file.onChange ? host.file.onChange(() => { if (saving || dead) return; let raw = null; try { raw = host.file.load(); } catch { return; } const next = cleanProject(raw).project; if (projectText(next) !== projectText(P)) { P = next; if (!P.trees.some((x) => x.id === treeId)) treeId = P.trees[0] ? P.trees[0].id : ''; later(); } }) : null;
  load(true); render();
  return {
    project: () => JSON.parse(projectText(P)), tab: (id) => { if (TABS.includes(id)) { tabId = id; store.set('tab', id); render(); } return tabId; }, tree: (id) => { if (P.trees.some((x) => x.id === id)) { treeId = id; render(); } return treeId; },
    edit: (what, detail, fn) => { const ok = edit(what, detail, fn); render(); return ok; }, results, reload: () => load(false), who,
    unmount() { dead = true; for (const set of [setSafetyWords, setTraceWords, setRiskWords]) set(null); if (wide) toggleWide(); if (typeof off === 'function') off(); if (host.problems && host.problems.set) { try { host.problems.set([]); } catch { /* gone */ } } box.remove(); },
  };
}
