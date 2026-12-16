/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-panel.js — the Laser panel (0.7 SU.772, session `make-07`): drawing layers → cut / score / engrave / fill / picture with
 * power, speed and passes, a preview of the head's moves, GRBL laser-mode G-code to save, and (Web Serial, after a click) framing
 * the job and sending it. Imports only the other lib/laser modules; the page's DOM helper, words and drawing come from the app
 * (`host`), so the copy in each app is byte-identical (tools/laser/sync.mjs).
 *
 *   laserPanel(host) → { panel() → [nodes], plan() → plan | null, refresh(), link, dispose() }
 *   host = {
 *     el(tag, props, …children), t(key, fills)                 the app's DOM helper and i18n
 *     cls: { block, note, head, table, btn, primary, link, select, input, error }
 *     job() → saved settings (any shape; cleanJob is applied) · setJob(label, next)     one undo step, saved with the project
 *     layers() → [name]                                        the drawing's layers that have something to send
 *     input() → { shapes, pictures }                           what to burn (laser-plan.js input), read fresh each time
 *     version() → number                                       changes whenever the drawing changes (the preview goes stale)
 *     download(name, data, type), print(text), fileName()      saving and the status line
 *     confirm(text) → Promise<boolean>                          the app's yes / no dialog
 *     presets() → [preset] · setPresets(list)                  optional (MW.28): the person's own named settings, kept in this browser
 *                                                              (laser-presets.js); a host with neither shows no "My settings"
 *     (the "Test grid…" block, MW.29, needs nothing more from the host: it is a job of its own, planned, previewed, saved, framed and
 *     sent through the same code, and never touches host.job() or the drawing)
 *     (the "Cut check" block, MW.143, laser-check.js: the person's rule sets are kept in this browser, localStorage "cc-laser-rules"; the block
 *     draws the found place itself)
 *     mark({ box, places } | null)                             optional (MW.143): zoom the app's own drawing to a found place and mark it
 *                                                              (millimetres, as input()); null takes the mark away
 *     serial → navigator.serial (optional; absent = no Connect button)
 *     (the "Line up with a print" block, MW.104, needs nothing more: the two marks are picked on the preview from input().shapes or typed in drawing units (input().mmPer, else mm);
 *     optional (MW.104): drawMarks(points [[x, y] mm], size mm, inside(layerName)) → layerName: draws a cross at each point on a layer of its own, one undo step with whatever `inside` changes; without it no button
 *     the marks are job.register, the places on the machine are kept by the panel until the next load and never saved)
 *     (the "Bed photo" block, MW.125, needs nothing more: the picture is read here and never goes into the job; the four corners are kept in
 *     this browser, localStorage "cc-laser-bedphoto"; the job's placing is job.place, set by dragging in the preview or typing)
 *     (MW.383, variable text; all optional) texts() → [{ layer, words, … }] the drawn texts that can be burned · textShapes(entry, words) →
 *     [{ layer, loops, closed }] in the same millimetres as input().shapes, or null while the letters load (the host calls rerender()
 *     when they are there) · textSources() → [{ id, label }] and textSource() → the one in use, when the person picks where the texts come
 *     from (job.vtext.source) · listKey() → an object that stands for the open drawing, for a host that makes a new panel each time
 *     (without it the loaded CSV list is dropped on refresh())
 *     rerender()                                                ask the app to call panel() again
 *   }
 * Safety, by construction: nothing connects or sends until a button is clicked; "Send job" stays off until the job has been
 * framed (the head traced the box with the laser off) since the last change; sending asks the person to confirm.
 * Words: keys laser.* (tools/laser/lang.mjs is the one table; tools/laser/sync.mjs writes it into each app's language files).
 */
import { newLayer, MODES, MORE_MODES, MAX_MORE, LEADS, DITHER_NAMES, KERF_SIDES, TAB_LENGTH, cleanJob, jobFor, DEFAULTS, layerOps, setLayerOps, burnOrder, moveInOrder, settingsOf, pasteSettings, sentState, turnAllOff, putBack, onlyThis } from './laser-model.js';
import { SCREENS, SCREEN_MIN_ROWS } from './laser-image.js';
import { plan as makePlan, placer, unplacer, START_TOL } from './laser-plan.js';
import { markPoints, nearestPoint, markPlaces } from './laser-register.js';
import { cornersOrder, quadProblem, homography, bedCorners, rectify } from './laser-bedphoto.js';
import { flatten, nearestOnLoop, startTangent, rotateTo, orient } from './laser-geom.js';
import { gcode, gcodeLines, frameLines } from './laser-gcode.js';
import { GrblLink } from './laser-serial.js';
import { CONTROLLERS, FORMS, formOf, canDo, topPower } from './laser-controllers.js';   // MW.425
import { cleanGrid, gridJob } from './laser-testgrid.js';
import { mmPerTurnFromTest } from './laser-rotary.js';
import { plasmaProblems, plasmaBlocks } from './laser-plasma.js';
import { LIMITS, cutCheck, cutLayers, cleanRules, limitMm, rulesToFile, rulesFromFile, toCsv } from './laser-check.js';
import { fullVtext, sentTexts, makeBatch, planBatch, parseCsv, namesIn, serialText, formatDate, formatTime, DATE_FORMATS, TIME_FORMATS, CAPS } from './laser-vartext.js';   // MW.383
import { PLASMA_STARTS, cleanPresets, presetOf, applyPreset, toFile, fromFile, findName, addPreset, mergeImport, conflicts } from './laser-presets.js';

const MODE_COLORS = { image: '#6a4c93', fill: '#8a6d1a', offsetfill: '#8a6d1a', engrave: '#2a7f62', score: '#2f6fb5', cut: '#c0392b' };
// MW.383: a loaded CSV list lives in this page only (never in the drawing); a host that makes a new panel each time names its drawing with listKey()
const keptLists = new WeakMap();
let copied = null;               // MW.180: the layer settings last copied, { from, settings }; kept while the page is open, so they can go to another drawing

export function laserPanel(host) {
  const { el, t } = host;
  const C = host.cls;
  let cache = null;            // { key, plan }
  let framedKey = '';          // the plan the head last traced the box of
  const serial = host.serial || null;                    // absent = no Connect button (never the browser's own by default)
  const link = new GrblLink({ serial, onLine: (l) => log(l), onState: () => host.rerender?.(), onProgress: () => host.rerender?.() });
  const lines = [];
  const log = (l) => { lines.push(l); if (lines.length > 40) lines.shift(); };
  let progress = null;
  // ---- my settings (MW.28): the person's named settings; kept by the host, never in the drawing ----
  const hasPresets = typeof host.presets === 'function' && typeof host.setPresets === 'function';
  const mine = () => (hasPresets ? cleanPresets(host.presets()) : []);
  const ps = { saveFor: null, name: '', note: '', manage: false, msg: '', pending: null, edit: {} };   // pending = incoming list waiting for a choice on same names
  const again = () => host.rerender?.();

  const plasmaOn = () => cleanJob(host.job()).machine.kind === 'plasma';       // MW.99
  // ---- MW.383: variable text ----
  const hasTexts = typeof host.texts === 'function' && typeof host.textShapes === 'function';
  const textsNow = () => (hasTexts ? host.texts() : []);
  let ownList = null, listRev = 0, piece = 0;          // piece = the copy the preview's arrows are on
  let vtMsg = '', vtErr = '';
  const listNow = () => { const k = host.listKey?.(); return (k ? keptLists.get(k) : ownList) || null; };
  const setList = (list) => { const k = host.listKey?.(); if (k) { if (list) keptLists.set(k, list); else keptLists.delete(k); } else ownList = list; listRev++; };
  const batchNow = (job) => (job.machine.kind === 'plasma' ? null : makeBatch(job.vtext, textsNow(), listNow(), new Date()));
  const current = () => {                               // the layers of the texts that are sent get a row too
    const job = cleanJob(host.job()), names = host.layers();
    if (!hasTexts) return jobFor(job, names);
    const extra = sentTexts(job.vtext, textsNow()).map((q) => q.t.layer);
    return jobFor(job, [...new Set([...names, ...extra])]);
  };
  const keyOf = (job) => host.version() + '|' + JSON.stringify(job);
  // ---- test grid (MW.29): a job of its own, in place of the drawing's job while the block is open ----
  const tg = { on: false, kind: 'material', f: {}, srow: '', scol: '', sname: '', msg: '' };
  const gridSpec = () => cleanGrid({ ...tg.f, kind: tg.kind });
  const gridNow = () => gridJob(gridSpec(), cleanJob(host.job()).machine);
  function planNow() {
    if (tg.on) {
      const g = gridNow(), key = 'grid|' + JSON.stringify(gridSpec()) + JSON.stringify(g.job.machine);
      if (!cache || cache.key !== key) cache = { key, fkey: key, job: g.job, plan: makePlan(g.job, g.input), grid: g };
      return cache;
    }
    const job = current(), places = job.register ? placesNow() : null, batch = batchNow(job);
    // the frame key leaves the date and time out: a clock that ticks between framing and sending does not undo the framing
    const fkey = keyOf(job) + (places ? JSON.stringify(places) : '') + JSON.stringify([...bigFill]) + (batch ? '|' + listRev : '');
    const key = fkey + (batch ? JSON.stringify(batch.values) : '');
    if (!cache || cache.key !== key) {
      const input = { ...host.input(), ...(places ? { register: places } : {}), ...(bigFill.size ? { bigFill: [...bigFill] } : {}) };
      if (!batch) cache = { key, fkey, job, plan: makePlan(job, input) };
      else {
        const r = planBatch(job, input, batch, (q, words) => host.textShapes(q, words), makePlan);
        if (r.pending) return { key: '', fkey: '', job, batch, plan: { ...makePlan(job, input), ops: [], bounds: null, warnings: [{ code: 'vt-loading', stop: true }] } };   // not kept: asked again when the letters are here
        const live = new Set(job.layers.filter((l) => l.mode !== 'off').map((l) => l.name));
        r.plan.warnings.push(...batch.errors.filter((e) => !e.layer || live.has(e.layer)).map((e) => ({ ...e, stop: true })));
        cache = { key, fkey, job, plan: r.plan, batch, beds: r.beds, cells: r.cells };
      }
    }
    return cache;
  }
  const bigFill = new Set();                             // MW.186: layers whose large offset fill the person said to make (this panel only, never saved)
  let depthView = 0;                                    // MW.50: 0 = every depth step in the preview, k = only step k
  let opNote = {}, opNoteNext = null;                   // MW.38: layer name → why its extra operations were taken off, shown until the next change
  const ticked = new Set();                              // MW.180: layers ticked to paste settings on
  let pasteMsg = [], pasteNext = null;                   // MW.180: what the last paste did, shown until the next change
  let sentMem = null;                                    // MW.559: the layers that were sent before "all off" / "only this layer" (name → layer); this panel only, never saved
  let drag = '';                                         // MW.180: the layer being dragged in the burn order
  function change(label, fn) { opNote = opNoteNext || {}; opNoteNext = null; pasteMsg = pasteNext || []; pasteNext = null; const next = JSON.parse(JSON.stringify(current())); fn(next); return host.setJob(label, cleanJob(next)); }

  const sel = (value, options, onchange, attrs = {}) => el('select', { className: C.select, onchange: (e) => onchange(e.target.value), ...attrs }, ...options.map(([v, label]) => el('option', { value: v, selected: v === value }, label)));
  const btn = (label, onclick, attrs = {}) => el('button', { type: 'button', className: C.btn, onclick, ...attrs }, label);
  const field = (label, control) => el('label', { className: 'lp-field' }, el('span', {}, label), control);
  const num = (value, onchange, attrs = {}) => el('input', { type: 'text', inputMode: 'decimal', className: C.input + ' lp-num', value: String(value), onchange: (e) => { const v = Number(String(e.target.value).replace(',', '.')); if (Number.isFinite(v)) onchange(v); else host.rerender?.(); }, ...attrs });
  const check = (label, value, onchange, attrs = {}) => el('label', { className: 'lp-check' }, el('input', { type: 'checkbox', checked: !!value, onchange: (e) => onchange(e.target.checked), ...attrs }), el('span', {}, label));
  const note = (text, attrs = {}) => el('p', { className: C.note, ...attrs }, text);
  const head = (text, ...extra) => el('div', { className: C.head }, el('h3', {}, text), ...extra);
  const td = (v, n) => el('td', { className: n ? 'n' : '' }, v);

  // ---- layers ----
  function layersBlock() {
    const job = current(), pl = job.machine.kind === 'plasma';
    const rows = job.layers.map((l, i) => {
      const set = (label, k, v) => change(label, (x) => { x.layers[i][k] = v; });
      const label = t('laser.undo-layer');
      const more = !pl && (l.mode === 'fill' || l.mode === 'image');
      const modes = pl ? ['off', 'cut'].concat(l.mode === 'off' || l.mode === 'cut' ? [] : [l.mode]) : MODES;
      return [
        el('tr', { 'data-lp-layer': l.name, oncontextmenu: (e) => { if (e.target.closest?.('input[type=text],select')) return; e.preventDefault(); openLayerMenu(l.name, e.clientX, e.clientY); } },
          el('td', {}, el('div', { className: 'lp-name' },
            el('input', { type: 'checkbox', checked: ticked.has(l.name), 'data-lp': 'tick', 'aria-label': t('laser.tick', { layer: l.name }), onchange: (e) => { if (e.target.checked) ticked.add(l.name); else ticked.delete(l.name); again(); } }),
            el('span', {}, l.name),
            el('button', { type: 'button', className: C.btn + ' lp-dots', 'data-lp': 'layer-menu', 'aria-haspopup': 'menu', 'aria-label': t('laser.layer-menu', { layer: l.name }), onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); openLayerMenu(l.name, r.left, r.bottom); } }, '⋯'))),
          el('td', {}, sel(l.mode, modes.map((m) => [m, t('laser.mode-' + m)]), (v) => { if (l.more && (v === 'off' || v === 'image')) opNoteNext = { [l.name]: true }; change(label, (x) => { const d = DEFAULTS[v]; const keep = x.layers[i]; x.layers[i] = { name: keep.name, mode: v, ...d, power: keep.mode === 'off' ? d.power : keep.power, speed: keep.mode === 'off' ? d.speed : keep.speed, passes: keep.passes, ...(keep.more ? { more: keep.more, together: keep.together } : {}) }; }); }, { 'data-lp': 'mode', 'aria-label': t('laser.col-mode') })),
          l.mode === 'off' ? el('td', { colSpan: 3 }, note(t('laser.not-sent'))) : [
            pl ? td('–', true) : el('td', {}, num(l.power, (v) => set(label, 'power', v), { 'data-lp': 'power', 'aria-label': t('laser.col-power') })),
            el('td', {}, num(l.speed, (v) => set(label, 'speed', v), { 'data-lp': 'speed', 'aria-label': t('laser.col-speed') })),
            el('td', {}, num(l.passes, (v) => set(label, 'passes', v), { 'data-lp': 'passes', 'aria-label': t('laser.col-passes') }))]),
        !pl && l.mode === 'offsetfill' ? el('tr', { className: 'lp-more lp-ofill', 'data-lp-ofill': l.name }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' },
          field(t('laser.f-interval'), num(l.interval, (v) => set(label, 'interval', v), { 'data-lp': 'interval' }))),
          note(t('laser.offsetfill-note')))) : null,
        more ? el('tr', { className: 'lp-more' }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' },
          field(t('laser.f-interval'), num(l.interval, (v) => set(label, 'interval', v), { 'data-lp': 'interval' })),
          field(t('laser.f-angle'), num(l.angle, (v) => set(label, 'angle', v), { 'data-lp': 'angle' })),
          field(t('laser.f-overscan'), num(l.overscan, (v) => set(label, 'overscan', v), { 'data-lp': 'overscan' })),
          check(t('laser.f-bidi'), l.bidirectional, (v) => set(label, 'bidirectional', v), { 'data-lp': 'bidirectional' }),
          l.mode === 'fill' ? check(t('laser.f-cross'), l.crosshatch, (v) => set(label, 'crosshatch', v), { 'data-lp': 'crosshatch' }) : null,
          l.mode === 'image' ? [
            field(t('laser.f-dither'), sel(l.dither, DITHER_NAMES.map((d) => [d, t('laser.dither-' + d)]), (v) => change(label, (x) => { x.layers[i].dither = v; delete x.layers[i].lpi; delete x.layers[i].screenAngle; delete x.layers[i].spot; }), { 'data-lp': 'dither' })),
            l.dither === 'threshold' ? field(t('laser.f-threshold'), num(l.threshold, (v) => set(label, 'threshold', v), { 'data-lp': 'threshold' })) : null,
            l.dither === 'gray' ? [field(t('laser.f-levels'), num(l.levels, (v) => set(label, 'levels', v), { 'data-lp': 'levels' })), field(t('laser.f-minpower'), num(l.minPower, (v) => set(label, 'minPower', v), { 'data-lp': 'minpower' }))] : null,
            SCREENS[l.dither] ? screenFields(l, i) : null,
            field(t('laser.f-gamma'), num(l.gamma, (v) => set(label, 'gamma', v), { 'data-lp': 'gamma' })),
            check(t('laser.f-invert'), l.invert, (v) => set(label, 'invert', v), { 'data-lp': 'invert' }),
            SCREENS[l.dither] ? screenNote(l) : null] : null))) : null,
        !pl && l.mode === 'image' ? el('tr', { className: 'lp-more lp-mask', 'data-lp-mask': l.name }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' },
          field(t('laser.f-mask'), sel(l.mask ? l.mask.layer : '', [['', t('laser.mask-none')], ...job.layers.filter((q) => q.name !== l.name).map((q) => [q.name, q.name])], (v) => change(label, (x) => { if (v) x.layers[i].mask = { side: 'inside', feather: 0, ...(x.layers[i].mask || {}), layer: v }; else delete x.layers[i].mask; }), { 'data-lp': 'mask' })),
          l.mask ? [
            field(t('laser.f-mask-side'), sel(l.mask.side, [['inside', t('laser.mask-inside')], ['outside', t('laser.mask-outside')]], (v) => change(label, (x) => { x.layers[i].mask.side = v; }), { 'data-lp': 'mask-side' })),
            field(t('laser.f-mask-feather'), num(l.mask.feather, (v) => change(label, (x) => { x.layers[i].mask.feather = v; }), { 'data-lp': 'mask-feather' }))] : null),
          l.mask ? note(t('laser.mask-note'), { 'data-lp-masknote': '' }) : null)) : null,
        !pl && l.mode === 'image' ? el('tr', { className: 'lp-more lp-depth', 'data-lp-depth': l.name }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' },
          field(t('laser.f-depth'), num(l.depth ? l.depth.steps : 0, (v) => change(label, (x) => { if (v >= 2) x.layers[i].depth = { deep: 'dark', power0: x.layers[i].power, power1: x.layers[i].power, pause: 0, ...(x.layers[i].depth || {}), steps: v }; else delete x.layers[i].depth; }), { 'data-lp': 'depth-steps' })),
          l.depth ? [
            field(t('laser.f-depth-deep'), sel(l.depth.deep, [['dark', t('laser.depth-dark')], ['light', t('laser.depth-light')]], (v) => change(label, (x) => { x.layers[i].depth.deep = v; }), { 'data-lp': 'depth-deep' })),
            field(t('laser.f-depth-p0'), num(l.depth.power0, (v) => change(label, (x) => { x.layers[i].depth.power0 = v; }), { 'data-lp': 'depth-p0' })),
            field(t('laser.f-depth-p1'), num(l.depth.power1, (v) => change(label, (x) => { x.layers[i].depth.power1 = v; }), { 'data-lp': 'depth-p1' })),
            field(t('laser.f-depth-pause'), num(l.depth.pause, (v) => change(label, (x) => { x.layers[i].depth.pause = v; }), { 'data-lp': 'depth-pause' }))] : null),
          l.depth ? note(t('laser.depth-note'), { 'data-lp-depthnote': '' }) : null)) : null,
        l.mode === 'cut' || l.mode === 'score' ? el('tr', { className: 'lp-more lp-ends', 'data-lp-ends': l.name }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' }, el('strong', {}, t('laser.h-ends')), ...(pl ? endsFields(l, i).slice(0, 2) : endsFields(l, i))))) : null,
        l.mode === 'cut' ? el('tr', { className: 'lp-more lp-kerf', 'data-lp-kerf': l.name }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' }, ...cutFields(l, i, null, pl)), pl ? null : note(t('laser.kerf-note')))) : null,
        !pl && l.mode !== 'off' && current().machine.zAxis ? zRow(l, i) : null,
        hasPresets && !pl ? presetRow(l, i) : null,
        ...(pl ? [] : opsRows(l, i)),
      ];
    }).flat().filter(Boolean);
    return el('div', { className: C.block },
      head(t('laser.h-layers')),
      job.layers.length ? el('div', { className: 'lp-wrap' }, el('table', { className: C.table, 'data-lp-layers': '' },
        el('thead', {}, el('tr', {}, ...[t('laser.col-layer'), t('laser.col-mode'), t('laser.col-power'), t('laser.col-speed'), t('laser.col-passes')].map((h, i) => el('th', { scope: 'col', className: i > 1 ? 'n' : '' }, h)))),
        el('tbody', {}, ...rows))) : note(t('laser.no-layers')),
      sentSwitch(job),
      pasteBar(job),
      orderList(job),
      hasPresets && !pl ? presetsBlock() : null,
      job.layers.some((l) => l.mode === 'cut' || l.mode === 'score') ? note(t('laser.ends-note'), { 'data-lp-endsnote': '' }) : null,
      job.tabAt && job.tabAt.length ? el('div', { className: 'lp-row' }, btn(t('laser.reset-tabs'), () => change(t('laser.undo-tabs'), (x) => { delete x.tabAt; }), { 'data-lp': 'reset-tabs' })) : null,
      job.starts && job.starts.length ? el('div', { className: 'lp-row' }, btn(t('laser.reset-starts'), () => change(t('laser.undo-starts'), (x) => { delete x.starts; }), { 'data-lp': 'reset-starts' })) : null,
      note(t('laser.start-values')));
  }

  // ---- halftone and newsprint screens (MW.180) ----
  function screenFields(l, i) {
    const label = t('laser.undo-layer'), set = (k, v) => change(label, (x) => { x.layers[i][k] = v; });
    return [
      field(t('laser.f-lpi'), num(l.lpi, (v) => set('lpi', v), { 'data-lp': 'lpi' })),
      field(t('laser.f-screen-angle'), num(l.screenAngle, (v) => set('screenAngle', v), { 'data-lp': 'screen-angle' })),
      l.dither === 'newsprint' ? field(t('laser.f-spot'), sel(l.spot, SCREENS.newsprint.spots.map((s) => [s, t('laser.spot-' + s)]), (v) => set('spot', v), { 'data-lp': 'spot' })) : null];
  }
  function screenNote(l) {
    const rows = 25.4 / l.lpi / l.interval;
    if (rows >= SCREEN_MIN_ROWS - 1e-9) return null;
    const best = Math.floor(25.4 / (SCREEN_MIN_ROWS * l.interval)), spacing = Math.floor(25.4 / l.lpi / SCREEN_MIN_ROWS * 1000) / 1000;
    const text = best >= SCREENS[l.dither].min ? t('laser.screen-coarse', { rows: String(Math.round(rows * 10) / 10), lpi: best, spacing: String(spacing) })
      : t('laser.screen-coarse-spacing', { rows: String(Math.round(rows * 10) / 10), spacing: String(spacing) });
    return note(text, { className: C.note + ' lp-warn', 'data-lp-screennote': '' });
  }

  // ---- the order the layers burn in (MW.180) ----
  function orderList(job) {
    const shown = burnOrder(job);
    if (shown.length < 2 && !job.order) return null;
    const move = (name, to) => {
      const was = shown.indexOf(name), at = Math.max(0, Math.min(shown.length - 1, to));
      if (was < 0 || at === was) return;
      change(t('laser.undo-order'), (x) => { x.order = moveInOrder(x, shown, name, at); });
      // the panel is drawn again after a change: the keyboard stays on the row that moved
      setTimeout(() => [...document.querySelectorAll('[data-lp-orderrow]')].find((n) => n.dataset.lpOrderrow === name)?.querySelector('[data-lp="order-handle"]')?.focus(), 80);
    };
    const mark = (e, on) => e.currentTarget.classList.toggle('lp-dragover', on);
    const items = shown.map((name, k) => {
      const l = job.layers.find((q) => q.name === name);
      return el('li', { className: 'lp-orderrow', 'data-lp-orderrow': name,
        ondragover: (e) => { if (!drag) return; e.preventDefault(); mark(e, true); }, ondragleave: (e) => mark(e, false),
        ondrop: (e) => { e.preventDefault(); mark(e, false); const from = drag; drag = ''; if (from) move(from, k); },
        onkeydown: (e) => { if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return; e.preventDefault(); e.stopPropagation(); move(name, k + (e.key === 'ArrowUp' ? -1 : 1)); } },
        el('button', { type: 'button', className: C.btn + ' lp-handle', draggable: 'true', 'data-lp': 'order-handle', 'aria-label': t('laser.order-handle', { layer: name }), 'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown',
          ondragstart: (e) => { drag = name; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name); }, ondragend: () => { drag = ''; } }, '≡'),
        el('span', { className: 'lp-ordername' }, (k + 1) + '. ' + name),
        el('span', { className: 'lp-ordermode' }, layerOps(l).map((o) => t('laser.mode-' + o.mode)).join(' + ')),
        btn(t('laser.op-up'), () => move(name, k - 1), { 'data-lp': 'order-up', disabled: k === 0, 'aria-label': t('laser.op-up') + ': ' + name }),
        btn(t('laser.op-down'), () => move(name, k + 1), { 'data-lp': 'order-down', disabled: k === shown.length - 1, 'aria-label': t('laser.op-down') + ': ' + name }));
    });
    return el('div', { className: 'lp-order', 'data-lp-order': job.order ? 'own' : 'usual' },
      el('div', { className: 'lp-row' }, el('strong', {}, t('laser.h-order')),
        job.order ? btn(t('laser.order-reset'), () => change(t('laser.undo-order-reset'), (x) => { delete x.order; }), { 'data-lp': 'order-reset' }) : null),
      note(job.order ? t('laser.order-own') : t('laser.order-usual')),
      el('ol', { className: 'lp-orderlist' }, ...items));
  }

  // ---- MW.559: one switch for the output of every layer, and Only this layer ----
  function switchAll() {
    change(t('laser.undo-sent-all'), (x) => {
      if (sentState(x) === 'none') { putBack(x, sentMem, !!x.register); sentMem = null; }
      else sentMem = turnAllOff(x);
    });
  }
  function sentOnly(name) {
    const only = current().layers.filter((l) => l.mode !== 'off');
    change(t('laser.undo-sent-only'), (x) => {
      if (only.length === 1 && only[0].name === name && sentMem) { putBack(x, sentMem, true); sentMem = null; }
      else sentMem = onlyThis(x, name, sentMem);
    });
  }
  function sentSwitch(job) {
    if (!job.layers.length) return null;
    const st = sentState(job);
    const box = el('input', { type: 'checkbox', checked: st === 'all', onchange: () => switchAll(), 'data-lp': 'send-all', 'data-lp-state': st, 'aria-label': t('laser.send-all') });
    box.indeterminate = st === 'some';
    return el('div', { className: 'lp-row' }, el('label', { className: 'lp-check' }, box, el('span', {}, t('laser.send-all') + ' — ' + t(st === 'all' ? 'laser.send-all-state' : 'laser.send-' + st))), note(t('laser.send-all-note')));
  }

  // ---- copy and paste a layer's settings (MW.180) ----
  function copyFrom(name) {
    const settings = settingsOf(current().layers.find((l) => l.name === name));
    if (!settings) return;
    copied = { from: name, settings };
    host.print?.(t('laser.copied', { layer: name }));
    again();
  }
  function pasteOn(names) {
    if (!copied || !names.length) return;
    const probe = JSON.parse(JSON.stringify(current())), r = pasteSettings(probe, copied.settings, names);
    const msg = [];
    if (r.done.length) msg.push(t('laser.pasted', { from: copied.from, names: r.done.join(', ') }));
    if (r.noOps.length) msg.push(t('laser.paste-noops', { names: r.noOps.join(', ') }));
    if (r.off.length) msg.push(t('laser.paste-off', { names: r.off.join(', ') }));
    if (r.done.length) { pasteNext = msg; change(t('laser.undo-paste'), (x) => { pasteSettings(x, copied.settings, names); }); }
    else { pasteMsg = msg; again(); }
    host.print?.(msg.join(' '));
  }
  function pasteBar(job) {
    const names = job.layers.filter((l) => ticked.has(l.name)).map((l) => l.name);
    if (!names.length && !pasteMsg.length) return null;
    return el('div', { 'data-lp-pastebar': '' },
      names.length ? el('div', { className: 'lp-row' },
        btn(t('laser.paste-ticked', { n: names.length }), () => pasteOn(names), { 'data-lp': 'paste-ticked', disabled: !copied }),
        btn(t('laser.untick'), () => { ticked.clear(); again(); }, { 'data-lp': 'untick' }),
        copied ? null : note(t('laser.paste-nothing'))) : null,
      pasteMsg.length ? note(pasteMsg.join(' '), { role: 'status', 'data-lp-pastemsg': '' }) : null);
  }
  function openLayerMenu(name, x, y) {
    closeMenu();
    menu = { x, y, layer: name };
    again();
    setTimeout(() => document.querySelector('[data-lp-menunode] button:not([disabled])')?.focus(), 80);
  }

  // ---- more than one operation on a layer (MW.38) ----
  function opsRows(l, i) {
    const rows = [], more = l.more || [], can = l.mode !== 'off' && l.mode !== 'image';
    const total = more.length + 1;
    const lab = t('laser.undo-layer');
    more.forEach((o, k) => {
      const set = (key, v) => change(lab, (x) => { x.layers[i].more[k][key] = v; });
      const aria = t('laser.op-aria', { n: k + 2, layer: l.name });
      const first = o.mode === 'fill', ends = o.mode === 'cut' || o.mode === 'score';
      rows.push(el('tr', { className: 'lp-op', 'data-lp-op': l.name + '#' + (k + 1) },
        el('td', { className: 'lp-opname' }, '↳ ' + t('laser.op-title', { n: k + 2, total })),
        el('td', {}, sel(o.mode, MORE_MODES.map((m) => [m, t('laser.mode-' + m)]), (v) => change(lab, (x) => { const d = DEFAULTS[v], keep = x.layers[i].more[k]; x.layers[i].more[k] = { mode: v, ...d, power: keep.power, speed: keep.speed, passes: keep.passes }; }), { 'data-lp': 'op-mode', 'aria-label': aria + ': ' + t('laser.col-mode') })),
        el('td', {}, num(o.power, (v) => set('power', v), { 'data-lp': 'op-power', 'aria-label': aria + ': ' + t('laser.col-power') })),
        el('td', {}, num(o.speed, (v) => set('speed', v), { 'data-lp': 'op-speed', 'aria-label': aria + ': ' + t('laser.col-speed') })),
        el('td', {}, num(o.passes, (v) => set('passes', v), { 'data-lp': 'op-passes', 'aria-label': aria + ': ' + t('laser.col-passes') }))));
      rows.push(el('tr', { className: 'lp-more lp-opmore', 'data-lp-opmore': l.name + '#' + (k + 1) }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' },
        first ? [
          field(t('laser.f-interval'), num(o.interval, (v) => set('interval', v), { 'data-lp': 'op-interval' })),
          field(t('laser.f-angle'), num(o.angle, (v) => set('angle', v), { 'data-lp': 'op-angle' })),
          field(t('laser.f-overscan'), num(o.overscan, (v) => set('overscan', v), { 'data-lp': 'op-overscan' })),
          check(t('laser.f-bidi'), o.bidirectional, (v) => set('bidirectional', v), { 'data-lp': 'op-bidirectional' }),
          check(t('laser.f-cross'), o.crosshatch, (v) => set('crosshatch', v), { 'data-lp': 'op-crosshatch' })] : null,
        o.mode === 'offsetfill' ? field(t('laser.f-interval'), num(o.interval, (v) => set('interval', v), { 'data-lp': 'op-interval' })) : null,
        ends ? [el('strong', {}, t('laser.h-ends')), ...endsFields(o, i, k)] : null,
        o.mode === 'cut' ? cutFields(o, i, k) : null,
        btn(t('laser.op-up'), () => moveOp(i, k + 1, -1), { 'data-lp': 'op-up', 'aria-label': t('laser.op-up') + ': ' + aria }),
        btn(t('laser.op-down'), () => moveOp(i, k + 1, 1), { 'data-lp': 'op-down', disabled: k + 2 >= total, 'aria-label': t('laser.op-down') + ': ' + aria }),
        btn(t('laser.op-remove'), () => change(t('laser.undo-op-remove'), (x) => { x.layers[i].more.splice(k, 1); if (!x.layers[i].more.length) { delete x.layers[i].more; delete x.layers[i].together; } }), { 'data-lp': 'op-remove', 'aria-label': t('laser.op-remove') + ': ' + aria }),
        hasPresets ? presetPick(o, (p) => change(t('laser.undo-preset', { name: p.name }), (x) => { const { name, ...v } = applyPreset({ name: 'x', ...x.layers[i].more[k] }, p); x.layers[i].more[k] = v; }), aria) : null))));
      if (current().machine.zAxis) rows.push(zRow(o, i, k));
    });
    const full = more.length >= MAX_MORE;
    rows.push(el('tr', { className: 'lp-more lp-opadd', 'data-lp-opadd': l.name }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' },
      btn(t('laser.op-add'), () => change(t('laser.undo-op-add'), (x) => {
        const ly = x.layers[i]; if (!ly.more) ly.more = [];
        if (ly.more.length < MAX_MORE) ly.more.push({ mode: 'cut', ...DEFAULTS.cut });
      }), { 'data-lp': 'op-add', disabled: !can || full }),
      more.length ? check(t('laser.op-together'), l.together, (v) => change(t('laser.undo-op-together'), (x) => { if (v) x.layers[i].together = true; else delete x.layers[i].together; }), { 'data-lp': 'op-together' }) : null,
      !can ? note(t('laser.op-unavailable')) : full ? note(t('laser.op-max'), { 'data-lp': 'op-max' }) : null,
      opNote[l.name] && !more.length && !can ? note(t('laser.op-gone'), { className: C.note + ' lp-warn', 'data-lp': 'op-gone' }) : null,
      more.length ? note(t('laser.op-together-note')) : null))));
    return rows;
  }
  function moveOp(i, at, by) {         // swap operation `at` (0 = the layer's own) with its neighbour; the settings swap, the layer keeps its name
    change(t('laser.undo-op-move'), (x) => {
      const ops = layerOps(x.layers[i]), to = at + by;
      if (to < 0 || to >= ops.length) return;
      [ops[at], ops[to]] = [ops[to], ops[at]];
      x.layers[i] = setLayerOps(x.layers[i], ops);
    });
  }
  // ---- Z: focus offset and step down (MW.98), only on a machine with a Z axis ----
  function zRow(l, i, k = null) {
    const at = (x) => (k === null ? x.layers[i] : x.layers[i].more[k]);
    const label = t('laser.undo-layer');
    const one = (key, word, attr) => field(t('laser.f-' + word), num(l[key] || 0, (n) => change(label, (x) => { if (n !== 0) at(x)[key] = n; else delete at(x)[key]; }), { 'data-lp': attr }));
    const list = (planNow().plan.ops.find((o) => o.layer === l.name && o.zs && (k === null ? !o.opNo || o.opNo === 1 : o.opNo === k + 2)) || {}).zs;
    return el('tr', { className: 'lp-more lp-z', 'data-lp-z': l.name + (k === null ? '' : '#' + (k + 1)) }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' },
      one('zOffset', 'zoffset', k === null ? 'zoffset' : 'op-zoffset'), one('zStep', 'zstep', k === null ? 'zstep' : 'op-zstep'),
      list ? el('span', { className: 'lp-zlist', 'data-lp-zlist': '' }, t('laser.z-list', { list: list.map((z) => mm(z)).join(', ') })) : null)));
  }
  // ---- starts and ends (MW.34) ----
  function endsFields(l, i, k = null) {
    const at = (x) => (k === null ? x.layers[i] : x.layers[i].more[k]);
    const label = t('laser.undo-layer');
    const lead = (k, word) => {
      const v = l[k] || { kind: 'none', length: 0 };
      return [
        field(t('laser.f-' + word), sel(v.kind, LEADS.map((q) => [q, t('laser.lead-' + q)]), (kind) => change(label, (x) => { if (kind === 'none') delete at(x)[k]; else at(x)[k] = { kind, length: v.length > 0 ? v.length : 3 }; }), { 'data-lp': word })),
        field(t('laser.f-' + word + '-len'), num(v.kind === 'none' ? '' : v.length, (n) => change(label, (x) => { if (at(x)[k]) at(x)[k].length = n; }), { 'data-lp': word + '-len', disabled: v.kind === 'none' }))];
    };
    const one = (k, word, attr) => field(t('laser.f-' + word), num(l[k] || '', (n) => change(label, (x) => { if (n > 0) at(x)[k] = n; else delete at(x)[k]; }), { 'data-lp': attr }));
    const perf = (k, word, attr) => field(t('laser.f-' + word), num(l.perf ? l.perf[k] : '', (n) => change(label, (x) => { const q = at(x).perf || { cut: 0, skip: 0 }; q[k] = n; at(x).perf = q; if (!(q.cut > 0) && !(q.skip > 0)) delete at(x).perf; }), { 'data-lp': attr }));
    return [lead('leadIn', 'leadin'), lead('leadOut', 'leadout'), one('pierce', 'pierce', 'pierce'), one('overcut', 'overcut', 'overcut'), perf('cut', 'perf-cut', 'perf-cut'), perf('skip', 'perf-skip', 'perf-skip')];
  }
  // ---- kerf and tabs (MW.186), cut operations ----
  function cutFields(l, i, k = null, plasma = false) {
    const at = (x) => (k === null ? x.layers[i] : x.layers[i].more[k]);
    const label = t('laser.undo-layer'), op = k === null ? '' : 'op-';
    const tabs = l.tabs || { count: 0, length: TAB_LENGTH };
    const setTabs = (key, v) => change(label, (x) => { at(x).tabs = { count: 0, length: TAB_LENGTH, ...(at(x).tabs || {}), [key]: v }; });
    return [
      field(t('laser.f-kerf'), num(l.kerf || 0, (n) => change(label, (x) => { at(x).kerf = n; }), { 'data-lp': op + 'kerf' })),
      field(t('laser.f-kerfside'), sel(l.kerfSide || 'auto', KERF_SIDES.map((q) => [q, t('laser.kerf-' + q)]), (v) => change(label, (x) => { at(x).kerfSide = v; }), { 'data-lp': op + 'kerfside' })),
      plasma ? null : field(t('laser.f-tabs'), num(tabs.count, (n) => setTabs('count', n), { 'data-lp': op + 'tabs' })),
      plasma ? null : field(t('laser.f-tablen'), num(tabs.length, (n) => setTabs('length', n), { 'data-lp': op + 'tablen' }))];
  }
  // MW.186: a press on a tab takes it away; a press on a cut outline puts one there
  function clickTab(e, cv, p, X, Y) {
    const r = cv.getBoundingClientRect(), px = (e.clientX - r.left - cv.clientLeft) * cv.width / cv.clientWidth, py = (e.clientY - r.top - cv.clientTop) * cv.height / cv.clientHeight;
    let hit = null;
    for (const op of p.ops) for (const tb of op.tabs || []) { const d = Math.hypot(X(tb.x) - px, Y(tb.y) - py); if (d <= 7 && (!hit || d < hit.d)) hit = { d, tb, layer: op.layer }; }
    if (hit) {
      change(t('laser.undo-tabs'), (x) => {
        x.tabAt = x.tabAt || [];
        if (hit.tb.placed >= 0) x.tabAt.splice(hit.tb.placed, 1); else x.tabAt.push({ layer: hit.layer, at: hit.tb.at, off: true });
        if (!x.tabAt.length) delete x.tabAt;
      });
      again();
      return;
    }
    const job = current(), at = drawnAt(e, cv);
    let best = null;
    for (const o of outlines(job, ['cut'])) { const n = nearestOnLoop(o.pts, at); if (!best || n.dist < best.n.dist) best = { o, n }; }
    if (!best || best.n.dist * view.sc > 8) return;
    change(t('laser.undo-tabs'), (x) => {
      x.tabAt = x.tabAt || [];
      const back = x.tabAt.findIndex((q) => q.off && q.layer === best.o.layer && Math.hypot(q.at[0] - best.n.x, q.at[1] - best.n.y) * view.sc <= 8);
      if (back >= 0) x.tabAt.splice(back, 1); else x.tabAt.push({ layer: best.o.layer, at: [best.n.x, best.n.y] });
      if (!x.tabAt.length) delete x.tabAt;
    });
    again();
  }
  // the closed outlines of cut and score layers, in drawing millimetres, for picking in the preview
  function outlines(job, modes = ['cut', 'score']) {
    const out = [];
    for (const sh of host.input().shapes || []) {
      const l = job.layers.find((q) => q.name === sh.layer);
      if (!l || !layerOps(l).some((o) => modes.includes(o.mode)) || sh.closed === false) continue;
      for (const lp of sh.loops || []) if (Array.isArray(lp) && lp.length >= 2) out.push({ layer: l.name, pts: flatten(lp, true, job.machine.tol) });
    }
    return out;
  }
  const startOf = (job, o) => (job.starts || []).findIndex((s) => s.layer === o.layer && nearestOnLoop(o.pts, { x: s.at[0], y: s.at[1] }).dist <= START_TOL);
  let menuOn = false;          // the outside-click listener is set
  let menu = null;             // { x, y (client px), o: outline, at: { x, y } }
  let view = null;             // the preview's mapping: machine mm ↔ canvas px
  function chooseStart(what) {
    const m = menu; closeMenu();
    if (!m) return;
    change(t('laser.undo-starts'), (x) => {
      x.starts = x.starts || [];
      const k = x.starts.findIndex((s) => s.layer === m.o.layer && nearestOnLoop(m.o.pts, { x: s.at[0], y: s.at[1] }).dist <= START_TOL);
      const e = k >= 0 ? x.starts[k] : null;
      const here = nearestOnLoop(m.o.pts, m.at);
      if (what === 'reset') { if (k >= 0) x.starts.splice(k, 1); }
      else if (what === 'start') { if (e) { e.at = [here.x, here.y]; delete e.free; } else x.starts.push({ layer: m.o.layer, at: [here.x, here.y], dir: 'drawn' }); }
      else if (e) { e.dir = what; if (what === 'drawn' && e.free) x.starts.splice(k, 1); }
      else if (what !== 'drawn') x.starts.push({ layer: m.o.layer, at: [here.x, here.y], dir: what, free: true });
      if (!x.starts.length) delete x.starts;
    });
    again();
  }
  function onContext(e, cv) {
    e.preventDefault();
    if (!view) return;
    const at = drawnAt(e, cv);
    let best = null;
    for (const o of outlines(current())) { const n = nearestOnLoop(o.pts, at); if (!best || n.dist < best.d) best = { o, d: n.dist }; }
    if (!best || best.d * view.sc > 10) { closeMenu(); again(); return; }
    closeMenu();
    menu = { x: e.clientX, y: e.clientY, o: best.o, at };
    again();
  }
  /** A press on the preview → the drawing point (mm) under it. */
  function drawnAt(e, cv) {
    const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * cv.width / r.width, py = (e.clientY - r.top) * cv.height / r.height;
    let m = { x: (px - 10) / view.sc + view.x0, y: (view.H - 10 - py) / view.sc + view.y0 };
    if (view.fit) return view.fit.unmap(m);                       // MW.104: a lined-up job
    if (view.place) m = unplacer(view.place)(m.x, m.y);           // MW.125: back to where the job was drawn
    return { x: m.x + view.ox, y: m.y + view.oy };
  }
  // closing the menu never re-renders the panel on a pointer press: a button pressed outside it must still get its click
  const closeMenu = () => { menu = null; menuOn = false; document.removeEventListener('pointerdown', outside, true); document.querySelector('[data-lp-menunode]')?.remove(); };
  function outside(ev) { if (!ev.target.closest?.('[data-lp-menunode]')) closeMenu(); }
  function menuNode() {
    if (!menu) return null;
    const item = (what, word) => el('button', { type: 'button', role: 'menuitem', className: C.btn + ' lp-menuitem', 'data-lp-menu': what, onclick: () => chooseStart(what) }, t('laser.menu-' + word));
    if (!menuOn) { menuOn = true; setTimeout(() => { if (menuOn) document.addEventListener('pointerdown', outside, true); }, 0); }
    if (menu.layer !== undefined) {                       // MW.180: a layer row's menu
      const name = menu.layer, mine = ticked.has(name) ? current().layers.filter((l) => ticked.has(l.name)).map((l) => l.name) : [name];
      const act = (what, label, fn, disabled) => el('button', { type: 'button', role: 'menuitem', className: C.btn + ' lp-menuitem', 'data-lp-menu': what, disabled, onclick: () => { closeMenu(); fn(); } }, label);
      return el('div', { className: 'lp-menu', role: 'menu', 'aria-label': t('laser.layer-menu', { layer: name }), 'data-lp-menunode': '', style: 'left:' + Math.round(menu.x) + 'px;top:' + Math.round(menu.y) + 'px',
        onkeydown: (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); closeMenu(); again(); } } },
        act('only', current().layers.filter((l) => l.mode !== 'off').length === 1 && current().layers.find((l) => l.mode !== 'off').name === name && sentMem ? t('laser.only-back') : t('laser.only-this'), () => sentOnly(name), false),
        act('copy', t('laser.copy'), () => { copyFrom(name); }, !settingsOf(current().layers.find((l) => l.name === name))),
        act('paste', mine.length > 1 ? t('laser.paste-ticked', { n: mine.length }) : t('laser.paste'), () => pasteOn(mine), !copied));
    }
    return el('div', { className: 'lp-menu', role: 'menu', 'aria-label': t('laser.menu-label'), 'data-lp-menunode': '', style: 'left:' + Math.round(menu.x) + 'px;top:' + Math.round(menu.y) + 'px',
      onkeydown: (ev) => { if (ev.key === 'Escape') { closeMenu(); again(); } } },
      item('start', 'start'), item('cw', 'cw'), item('ccw', 'ccw'), item('drawn', 'drawn'), item('reset', 'reset'));
  }

  // ---- test grid block ----
  const TG_FIELDS = {
    material: [['rows', 'tg-rows'], ['cols', 'tg-cols'], ['axis'], ['powerMin', 'tg-power-min'], ['powerMax', 'tg-power-max'], ['@speed'], ['cellMode'], ['@interval'], ['size', 'tg-size'], ['gap', 'tg-gap']],
    interval: [['cols', 'tg-count'], ['intervalMin', 'tg-int-min'], ['intervalMax', 'tg-int-max'], ['power', 'tg-power'], ['speed', 'tg-speed'], ['size', 'tg-size'], ['gap', 'tg-gap']],
    kerf: [['cols', 'tg-slots'], ['nominal', 'tg-nominal'], ['step', 'tg-step'], ['height', 'tg-height'], ['power', 'tg-power'], ['speed', 'tg-speed']],
    focus: [['cols', 'tg-lines'], ['length', 'tg-length'], ['pitch', 'tg-pitch'], ['power', 'tg-power'], ['speed', 'tg-speed'], ['@zby']],
  };
  const TG_WORD = { rows: 'tg-rows', cols: 'tg-cols', powerMin: 'tg-power-min', powerMax: 'tg-power-max', speedMin: 'tg-speed-min', speedMax: 'tg-speed-max', passesMin: 'tg-passes-min', passesMax: 'tg-passes-max', speed: 'tg-speed', power: 'tg-power', intervalMin: 'tg-int-min', intervalMax: 'tg-int-max', nominal: 'tg-nominal', step: 'tg-step', size: 'tg-size', gap: 'tg-gap', height: 'tg-height', length: 'tg-length', pitch: 'tg-pitch', labelPower: 'tg-lpower', labelSpeed: 'tg-lspeed', interval: 'tg-interval' };
  function gridBlock() {
    const { grid: g } = planNow();
    const spec = gridSpec(), m = g.job.machine;
    const tx = (k, label) => field(label, el('input', { type: 'text', inputMode: 'decimal', className: C.input + ' lp-num', value: String(tg.f[k] ?? ''), 'data-lp-tg': k, 'aria-label': typeof label === 'string' ? label : k, onchange: (e) => { tg.f[k] = e.target.value; tg.msg = ''; again(); } }));
    const cols = tg.kind === 'material' && spec.colAxis === 'passes'
      ? [['passesMin', 'tg-passes-min'], ['passesMax', 'tg-passes-max'], ['speed', 'tg-speed']] : [['speedMin', 'tg-speed-min'], ['speedMax', 'tg-speed-max']];
    const fields = [];
    for (const [k, w] of TG_FIELDS[tg.kind]) {
      if (k === 'axis') fields.push(field(t('laser.tg-axis'), sel(spec.colAxis, [['speed', t('laser.tg-axis-speed')], ['passes', t('laser.tg-axis-passes')]], (v) => { tg.f.colAxis = v; again(); }, { 'data-lp-tg': 'colAxis' })));
      else if (k === '@speed') for (const [kk, ww] of cols) fields.push(tx(kk, t('laser.' + ww)));
      else if (k === 'cellMode') fields.push(field(t('laser.tg-cellmode'), sel(spec.cellMode, ['cut', 'score', 'fill'].map((x) => [x, t('laser.mode-' + x)]), (v) => { tg.f.cellMode = v; again(); }, { 'data-lp-tg': 'cellMode' })));
      else if (k === '@zby') { if (m.zAxis) { fields.push(check(t('laser.tg-zby'), spec.zBy, (v) => { tg.f.zBy = v; again(); }, { 'data-lp-tg': 'zBy' })); if (spec.zBy) fields.push(tx('zStep', t('laser.tg-zstep'))); } }
      else if (k === '@interval') { if (spec.cellMode === 'fill') fields.push(tx('interval', t('laser.tg-interval'))); }
      else fields.push(tx(k, t('laser.' + w)));
    }
    const out = [head(t('laser.tg-title'), btn(t('laser.tg-close'), () => { tg.on = false; tg.msg = ''; cache = null; again(); }, { 'data-lp-tg-close': '' })),
      note(t('laser.tg-intro')),
      el('div', { className: 'lp-row' }, field(t('laser.tg-kind'), sel(tg.kind, ['material', 'interval', 'kerf', 'focus'].map((k) => [k, t('laser.tg-kind-' + k)]), (v) => { tg.kind = v; tg.msg = ''; again(); }, { 'data-lp-tg': 'kind' }))),
      el('div', { className: 'lp-row' }, ...fields),
      el('div', { className: 'lp-row' }, check(t('laser.tg-labels'), spec.labels, (v) => { tg.f.labels = v; again(); }, { 'data-lp-tg': 'labels' }),
        spec.labels ? [tx('labelPower', t('laser.tg-lpower')), tx('labelSpeed', t('laser.tg-lspeed'))] : null)];
    if (g.info.missing.length) out.push(note(t('laser.tg-missing', { names: g.info.missing.map((k) => t('laser.' + TG_WORD[k])).join(', ') }), { 'data-lp-tg-missing': '' }));
    if (g.info.clamped.length) out.push(note(t('laser.tg-clamped', { names: g.info.clamped.map((k) => t('laser.' + (TG_WORD[k] || 'tg-' + k))).join(', ') }), { 'data-lp-tg-clamped': '', className: C.note + ' lp-warn' }));
    if (g.info.w > 0) out.push(note(t('laser.tg-size-note', { w: mm(g.info.w), h: mm(g.info.h), n: g.info.cells }), { 'data-lp-tg-size': '' }));
    if (g.info.w > 0 && ((m.bedW > 0 && g.info.w > m.bedW + 1e-6) || (m.bedH > 0 && g.info.h > m.bedH + 1e-6))) out.push(note(t('laser.tg-toobig', { bw: mm(m.bedW), bh: mm(m.bedH) }), { 'data-lp-tg-toobig': '', className: C.note + ' lp-warn' }));
    if (tg.kind === 'kerf' && g.info.values.length) out.push(note(t('laser.tg-widths', { n: g.info.values.length, list: g.info.values.join(', ') }), { 'data-lp-tg-widths': '' }), note(t('laser.tg-kerf-note')));
    if (tg.kind === 'focus') out.push(note(spec.zBy && m.zAxis ? t('laser.tg-focus-z-note') : t('laser.tg-focus-note')));
    if (tg.kind === 'interval') out.push(note(t('laser.tg-interval-note')));
    if (tg.kind === 'material') {
      out.push(note(t('laser.tg-material-note')));
      if (hasPresets && !g.info.missing.length) out.push(el('div', { className: 'lp-row', 'data-lp-tg-save': '' },
        el('strong', {}, t('laser.tg-save')),
        field(t('laser.tg-srow'), el('input', { type: 'text', inputMode: 'numeric', className: C.input + ' lp-num', value: tg.srow, 'data-lp-tg': 'srow', onchange: (e) => { tg.srow = e.target.value; } })),
        field(t('laser.tg-scol'), el('input', { type: 'text', inputMode: 'numeric', className: C.input + ' lp-num', value: tg.scol, 'data-lp-tg': 'scol', onchange: (e) => { tg.scol = e.target.value; } })),
        field(t('laser.tg-sname'), el('input', { type: 'text', className: C.input, maxLength: 80, value: tg.sname, 'data-lp-tg': 'sname', oninput: (e) => { tg.sname = e.target.value; }, onchange: (e) => { tg.sname = e.target.value; } })),
        btn(t('laser.tg-save-go'), saveSquare, { 'data-lp-tg': 'save-go' })));
      if (tg.msg) out.push(note(tg.msg, { 'data-lp-tg-msg': '', role: 'status' }));
    }
    return el('div', { className: C.block, 'data-lp-testgrid': '' }, ...out);
  }
  async function saveSquare() {
    const g = gridNow(), r = Math.round(Number(tg.srow)), c = Math.round(Number(tg.scol));
    const layer = g.job.layers.find((l) => l.name === 'T r' + r + ' c' + c);
    const p = layer ? presetOf(layer, tg.sname, '') : null;
    if (!p) { tg.msg = t('laser.tg-save-bad'); again(); return; }
    const list = mine();
    if (findName(list, p.name) >= 0 && !(await host.confirm(t('laser.p-replace', { name: p.name })))) return;
    host.setPresets(addPreset(list, p).list);
    tg.msg = t('laser.tg-saved', { name: p.name });
    host.print?.(tg.msg);
    again();
  }

  // ---- my settings ----
  function presetPick(o, apply, who) {
    const list = mine();
    const fits = list.filter((p) => p.mode === o.mode), rest = list.filter((p) => p.mode !== o.mode);
    const opt = (p) => el('option', { value: p.name, title: p.note || '' }, p.name + ' (' + t('laser.mode-' + p.mode) + ', ' + p.power + ' %, ' + p.speed + ', ×' + p.passes + ')');
    const choose = (e) => {
      const p = list[findName(list, e.target.value)];
      e.target.value = '';
      if (p) apply(p);
    };
    return el('select', { className: C.select, onchange: choose, 'data-lp': 'preset', disabled: !list.length, 'aria-label': t('laser.my-settings') + ': ' + who },
      el('option', { value: '' }, list.length ? t('laser.my-settings') : t('laser.my-none')),
      fits.length ? el('optgroup', { label: t('laser.fits-mode') }, ...fits.map(opt)) : null,
      rest.length ? el('optgroup', { label: t('laser.other-modes') }, ...rest.map(opt)) : null);
  }
  function presetRow(l, i) {
    const pick = presetPick(l, (p) => change(t('laser.undo-preset', { name: p.name }), (x) => { const k = x.layers[i]; x.layers[i] = { ...applyPreset(k, p), ...(k.more ? { more: k.more, ...(k.together ? { together: true } : {}) } : {}) }; }), l.name);
    const saving = ps.saveFor === l.name;
    return el('tr', { className: 'lp-presetrow', 'data-lp-presetrow': l.name }, el('td', { colSpan: 5 }, el('div', { className: 'lp-row' },
      pick,
      l.mode !== 'off' && !saving ? btn(t('laser.save-as'), () => { ps.saveFor = l.name; ps.name = ''; ps.note = ''; ps.msg = ''; again(); }, { 'data-lp': 'save-as' }) : null,
      saving ? [
        field(t('laser.f-pname'), el('input', { type: 'text', className: C.input, maxLength: 80, value: ps.name, oninput: (e) => { ps.name = e.target.value; }, 'data-lp': 'pname' })),
        field(t('laser.f-pnote'), el('input', { type: 'text', className: C.input, maxLength: 200, value: ps.note, oninput: (e) => { ps.note = e.target.value; }, 'data-lp': 'pnote' })),
        btn(t('laser.save-it'), () => saveOne(l), { 'data-lp': 'save-it' }),
        btn(t('laser.cancel'), () => { ps.saveFor = null; again(); }, { 'data-lp': 'save-cancel' })] : null)));
  }
  async function saveOne(l) {
    const p = presetOf(current().layers.find((x) => x.name === l.name) || l, ps.name, ps.note);
    if (!p) { ps.msg = t('laser.p-need-name'); again(); return; }
    const list = mine();
    if (findName(list, p.name) >= 0 && !(await host.confirm(t('laser.p-replace', { name: p.name })))) return;
    host.setPresets(addPreset(list, p).list);
    ps.saveFor = null; ps.msg = t('laser.p-saved', { name: p.name });
    host.print?.(ps.msg);
    again();
  }
  function presetsBlock() {
    const list = mine();
    const set = (l) => { host.setPresets(l); again(); };
    const rows = list.map((p) => {
      const ed = ps.edit[p.name] || {};
      return el('tr', { 'data-lp-preset': p.name },
        el('td', {}, el('input', { type: 'text', className: C.input, maxLength: 80, value: p.name, 'aria-label': t('laser.f-pname'), 'data-lp': 'p-name', onchange: (e) => {
          const nn = e.target.value.trim();
          if (!nn || (findName(list, nn) >= 0 && findName(list, nn) !== findName(list, p.name))) { ps.msg = t('laser.p-name-taken'); again(); return; }
          set(list.map((q) => (q === p ? { ...q, name: nn } : q))); } })),
        el('td', {}, el('input', { type: 'text', className: C.input, maxLength: 200, value: p.note, 'aria-label': t('laser.f-pnote'), 'data-lp': 'p-note', onchange: (e) => set(list.map((q) => (q === p ? { ...q, note: e.target.value } : q))) })),
        el('td', {}, t('laser.p-summary', { mode: t('laser.mode-' + p.mode), power: p.power, speed: p.speed, passes: p.passes })),
        el('td', {}, btn(t('laser.p-delete'), () => set(list.filter((q) => q !== p)), { 'data-lp': 'p-delete', 'aria-label': t('laser.p-delete') + ': ' + p.name })));
    });
    const fileIn = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-lp': 'p-file', onchange: async (e) => {
      const f = e.target.files?.[0]; e.target.value = '';
      if (!f) return;
      let text = '';
      try { text = await f.text(); } catch { text = ''; }
      importText(text);
    } });
    return el('details', { className: C.block + ' lp-presets', 'data-lp-presets': '', open: ps.manage || undefined, ontoggle: (e) => { ps.manage = e.target.open; } },
      el('summary', {}, t('laser.my-settings-btn')),
      list.length ? el('table', { className: C.table }, el('thead', {}, el('tr', {}, ...[t('laser.f-pname'), t('laser.f-pnote'), t('laser.p-values'), ''].map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...rows)) : note(t('laser.my-empty'), { 'data-lp-pempty': '' }),
      el('div', { className: 'lp-row' },
        btn(t('laser.p-export'), () => { host.download('laser-settings.json', toFile(list), 'application/json'); host.print?.(t('laser.p-exported', { n: list.length })); }, { 'data-lp': 'p-export', disabled: !list.length }),
        btn(t('laser.p-import'), () => fileIn.click(), { 'data-lp': 'p-import' }), fileIn),
      ps.pending ? el('div', { className: 'lp-row', 'data-lp-pconflict': '' },
        note(t('laser.p-conflict', { names: conflicts(list, ps.pending).join(', ') })),
        btn(t('laser.p-both'), () => finishImport('both'), { 'data-lp': 'p-both' }),
        btn(t('laser.p-replacewith'), () => finishImport('replace'), { 'data-lp': 'p-replace' }),
        btn(t('laser.cancel'), () => { ps.pending = null; ps.msg = ''; again(); }, { 'data-lp': 'p-cancel' })) : null,
      ps.msg ? note(ps.msg, { 'data-lp-pmsg': '', role: 'status' }) : null,
      note(t('laser.p-where')));
  }
  function importText(text) {
    const r = fromFile(text);
    if (!r.ok) { ps.msg = t('laser.p-err-' + r.error); again(); return; }
    ps.manage = true;
    if (conflicts(mine(), r.list).length) { ps.pending = r.list; ps.msg = ''; again(); return; }
    ps.pending = r.list; finishImport('both');
  }
  function finishImport(how) {
    const m = mergeImport(mine(), ps.pending || [], how);
    host.setPresets(m.list);
    ps.pending = null;
    ps.msg = t('laser.p-imported', { added: m.added, replaced: m.replaced, renamed: m.renamed });
    host.print?.(ps.msg);
    again();
  }

  // ---- rotary attachment (MW.103) ----
  const rh = { sent: '100', deg: '90' };               // the "Work it out" helper's two numbers
  function rotaryBlock(m) {
    const r = m.rotary;
    const setR = (k, v) => change(t('laser.undo-rotary'), (x) => { x.machine.rotary[k] = v; });
    const rows = [el('div', { className: 'lp-row' },
      check(t('laser.f-rotary'), !!r, (v) => change(t('laser.undo-rotary'), (x) => { if (v) x.machine.rotary = { kind: 'roller', axis: 'y', mmPerTurn: 360, rollerDia: 30, objectDia: 80 }; else delete x.machine.rotary; }), { 'data-lp': 'rotary' }))];
    if (!r) return rows;
    const chuck = r.kind === 'chuck';
    rows.push(el('div', { className: 'lp-row', 'data-lp-rotaryrow': '' },
      field(t('laser.f-rotary-kind'), sel(r.kind, [['roller', t('laser.rotary-roller')], ['chuck', t('laser.rotary-chuck')]], (v) => setR('kind', v), { 'data-lp': 'rotary-kind' })),
      field(t('laser.f-rotary-axis'), sel(r.axis, [['y', t('laser.rotary-axis-y')], ['x', t('laser.rotary-axis-x')]], (v) => setR('axis', v), { 'data-lp': 'rotary-axis' })),
      field(t('laser.f-rotary-mpt'), num(r.mmPerTurn, (v) => setR('mmPerTurn', v), { 'data-lp': 'rotary-mpt' })),
      chuck ? field(t('laser.f-rotary-odia'), num(r.objectDia, (v) => setR('objectDia', v), { 'data-lp': 'rotary-odia' }))
        : field(t('laser.f-rotary-rdia'), num(r.rollerDia, (v) => setR('rollerDia', v), { 'data-lp': 'rotary-rdia' })),
      chuck ? null : field(t('laser.f-rotary-odia-opt'), num(r.objectDia, (v) => setR('objectDia', v), { 'data-lp': 'rotary-odia' }))));
    const calc = () => { const v = mmPerTurnFromTest(Number(String(rh.sent).replace(',', '.')), Number(String(rh.deg).replace(',', '.'))); if (v > 0 && Number.isFinite(v)) { setR('mmPerTurn', Math.round(v * 1e6) / 1e6); host.print?.(t('laser.rotary-help-done', { v: String(Math.round(v * 1e3) / 1e3) })); } };
    rows.push(el('div', { className: 'lp-row', 'data-lp-rotaryhelp': '' },
      field(t('laser.rotary-help-sent'), num(rh.sent, (v) => { rh.sent = String(v); again(); }, { 'data-lp': 'rotary-sent' })),
      field(t('laser.rotary-help-deg'), num(rh.deg, (v) => { rh.deg = String(v); again(); }, { 'data-lp': 'rotary-deg' })),
      btn(t('laser.rotary-help-btn'), calc, { 'data-lp-rotary-calc': '' })));
    rows.push(note(t('laser.rotary-note'), { 'data-lp-rotarynote': '' }));
    return rows;
  }

  // ---- machine ----
  function machineBlock() {
    const m = current().machine;
    const set = (k, v) => change(t('laser.undo-machine'), (x) => { x.machine[k] = v; });
    const kindRow = el('div', { className: 'lp-row' }, field(t('laser.f-kind'), sel(m.kind === 'plasma' ? 'plasma' : 'laser', [['laser', t('laser.kind-laser')], ['plasma', t('laser.kind-plasma')]], (v) => change(t('laser.undo-machine'), (x) => { if (v === 'plasma') x.machine.kind = 'plasma'; else delete x.machine.kind; }), { 'data-lp': 'kind' })));
    if (m.kind === 'plasma') {
      return el('details', { className: C.block + ' lp-machine', 'data-lp-machine': '' }, el('summary', {}, t('laser.h-machine')), kindRow,
        el('div', { className: 'lp-row' },
          field(t('laser.f-rapid'), num(m.rapid, (v) => set('rapid', v), { 'data-lp': 'rapid' })),
          field(t('laser.f-bedw'), num(m.bedW, (v) => set('bedW', v), { 'data-lp': 'bedw' })),
          field(t('laser.f-bedh'), num(m.bedH, (v) => set('bedH', v), { 'data-lp': 'bedh' })),
          field(t('laser.f-zfeed'), num(m.zFeed, (v) => set('zFeed', v), { 'data-lp': 'zfeed' })),
          field(t('laser.f-zmin'), num(m.zMin, (v) => set('zMin', v), { 'data-lp': 'zmin' })),
          field(t('laser.f-zmax'), num(m.zMax, (v) => set('zMax', v), { 'data-lp': 'zmax' })),
          field(t('laser.f-origin'), sel(current().origin, [['job', t('laser.origin-job')], ['drawing', t('laser.origin-drawing')]], (v) => change(t('laser.undo-machine'), (x) => { x.origin = v; }), { 'data-lp': 'origin' }))),
        el('div', { className: 'lp-row' }, check(t('laser.f-air'), m.air, (v) => set('air', v), { 'data-lp': 'air' })));
    }
    const form = formOf(m), top = topPower(m);
    const whyNot = (feature) => { const code = canDo(m, feature); return code ? t('laser.' + code) : ''; };
    const gray = (feature) => { const why = whyNot(feature); return why ? { disabled: true, title: why, 'aria-describedby': 'lp-why-' + feature } : {}; };
    const why = (feature) => (whyNot(feature) ? el('span', { className: C.note + ' lp-why', id: 'lp-why-' + feature, 'data-lp-why': feature }, whyNot(feature)) : null);
    const pickForm = (v) => change(t('laser.undo-machine'), (x) => { if (v === 'grbl') delete x.machine.controller; else x.machine.controller = v; x.machine.sMax = FORMS[v].sMax; });
    const ctlRow = el('div', { className: 'lp-row', 'data-lp-ctlrow': '' },
      field(t('laser.f-controller'), sel(form.id, CONTROLLERS.map((c) => [c, t('laser.ctl-' + c)]), pickForm, { 'data-lp': 'controller' })),
      el('span', { className: C.note, 'data-lp': 'ctl-max' }, t('laser.ctl-max', { v: top.word, range: top.range })));
    const linesRow = el('div', { className: 'lp-row', 'data-lp-linesrow': '' },
      field(t('laser.f-startlines'), el('textarea', { className: C.input, rows: 2, spellcheck: false, maxLength: 800, onchange: (e) => set('startLines', e.target.value), 'data-lp': 'startlines' }, m.startLines || '')),
      field(t('laser.f-endlines'), el('textarea', { className: C.input, rows: 2, spellcheck: false, maxLength: 800, onchange: (e) => set('endLines', e.target.value), 'data-lp': 'endlines' }, m.endLines || '')));
    return el('details', { className: C.block + ' lp-machine', 'data-lp-machine': '' }, el('summary', {}, t('laser.h-machine')), kindRow, ctlRow,
      el('div', { className: 'lp-row' },
        field(form.id === 'grbl' ? t('laser.f-smax') : t('laser.f-smax-form'), num(form.editable ? m.sMax : 1, (v) => set('sMax', v), { 'data-lp': 'smax', disabled: !form.editable })),
        field(t('laser.f-rapid'), num(m.rapid, (v) => set('rapid', v), { 'data-lp': 'rapid' })),
        field(t('laser.f-bedw'), num(m.bedW, (v) => set('bedW', v), { 'data-lp': 'bedw' })),
        field(t('laser.f-bedh'), num(m.bedH, (v) => set('bedH', v), { 'data-lp': 'bedh' })),
        field(t('laser.f-framepower'), num(m.framePower, (v) => set('framePower', v), { 'data-lp': 'framepower', ...gray('frame') })),
        field(t('laser.f-origin'), sel(current().origin, [['job', t('laser.origin-job')], ['drawing', t('laser.origin-drawing')]], (v) => change(t('laser.undo-machine'), (x) => { x.origin = v; }), { 'data-lp': 'origin' }))),
      el('div', { className: 'lp-row' },
        check(t('laser.f-dynamic'), m.dynamic && !whyNot('dynamic'), (v) => set('dynamic', v), { 'data-lp': 'dynamic', ...gray('dynamic') }),
        check(t('laser.f-lasermode'), m.setLaserMode && !whyNot('lasermode'), (v) => set('setLaserMode', v), { 'data-lp': 'lasermode', ...gray('lasermode') }),
        check(t('laser.f-air'), m.air, (v) => set('air', v), { 'data-lp': 'air' }),
        check(t('laser.f-zaxis'), m.zAxis, (v) => change(t('laser.undo-machine'), (x) => { if (v) x.machine.zAxis = true; else delete x.machine.zAxis; }), { 'data-lp': 'zaxis' })),
      el('div', { className: 'lp-row' }, why('dynamic'), why('lasermode'), why('frame')),
      linesRow,
      m.zAxis ? el('div', { className: 'lp-row', 'data-lp-zrow': '' },
        field(t('laser.f-zfeed'), num(m.zFeed ?? 300, (v) => set('zFeed', v), { 'data-lp': 'zfeed' })),
        field(t('laser.f-zmin'), num(m.zMin ?? -50, (v) => set('zMin', v), { 'data-lp': 'zmin' })),
        field(t('laser.f-zmax'), num(m.zMax ?? 50, (v) => set('zMax', v), { 'data-lp': 'zmax' }))) : null,
      m.zAxis ? note(t('laser.z-note'), { 'data-lp-znote': '' }) : null,
      ...rotaryBlock(m),
      note(t(form.id === 'grbl' ? 'laser.machine-note' : 'laser.machine-note-' + form.id), { 'data-lp': 'machine-note' }));
  }

  // ---- plasma cutter (MW.99): heights, times, touch-off, a side view, starting values by sheet thickness ----
  function plasmaSketch(m) {
    const W = 260, H = 130;
    const cv = el('canvas', { width: W, height: H, className: 'lp-canvas lp-sketch', 'data-lp-sketch': '', role: 'img', 'aria-label': t('laser.plasma-sketch') });
    const ctx = cv.getContext?.('2d');
    if (!ctx) return cv;
    const hi = Math.max(m.travelZ, m.pierceZ, m.cutZ, 1), lo = Math.min(0, m.cutZ, m.pierceZ, m.travelZ);
    const Y = (z) => 14 + (hi - z) / Math.max(hi - lo, 1e-6) * (H - 40);
    ctx.clearRect(0, 0, W, H); ctx.font = '11px sans-serif'; ctx.lineWidth = 1;
    ctx.fillStyle = '#8a8f98'; ctx.fillRect(10, Y(0), W - 20, 8);
    for (const [z, name, col] of [[m.travelZ, 'travel', '#2f6fb5'], [m.pierceZ, 'pierce', '#c0392b'], [m.cutZ, 'cut', '#1b7f3b']]) {
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(60, Y(z)); ctx.lineTo(W - 10, Y(z)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillText(t('laser.sk-' + name) + ' ' + mm(z), 6, Y(z) - 3);
    }
    ctx.fillStyle = '#333'; ctx.beginPath(); ctx.moveTo(170, Y(m.cutZ)); ctx.lineTo(160, Y(m.cutZ) - 18); ctx.lineTo(180, Y(m.cutZ) - 18); ctx.closePath(); ctx.fill();
    return cv;
  }
  function plasmaBlock() {
    const m = current().machine;
    const set = (k, v) => change(t('laser.undo-machine'), (x) => { x.machine[k] = v; });
    const to = m.touchOff;
    const setTo = (k, v) => change(t('laser.undo-machine'), (x) => { x.machine.touchOff[k] = v; });
    const startVal = (v) => {
      const q = PLASMA_STARTS.find((r) => String(r.t) === v);
      if (!q) return;
      change(t('laser.undo-plasma'), (x) => { Object.assign(x.machine, { pierceZ: q.pierceZ, cutZ: q.cutZ, pierceTime: q.pierceTime }); for (const l of x.layers) if (l.mode === 'cut') l.speed = q.feed; });
      host.print(t('laser.plasma-start-done', { t: q.t }));
    };
    return el('div', { className: C.block, 'data-lp-plasma': '' }, head(t('laser.h-plasma')),
      el('div', { className: 'lp-row' },
        field(t('laser.f-travelz'), num(m.travelZ, (v) => set('travelZ', v), { 'data-lp': 'travelz' })),
        field(t('laser.f-piercez'), num(m.pierceZ, (v) => set('pierceZ', v), { 'data-lp': 'pierceheight' })),
        field(t('laser.f-cutz'), num(m.cutZ, (v) => set('cutZ', v), { 'data-lp': 'cutheight' })),
        field(t('laser.f-pierce-time'), num(m.pierceTime, (v) => set('pierceTime', v), { 'data-lp': 'piercetime' })),
        field(t('laser.f-endpause'), num(m.endPause, (v) => set('endPause', v), { 'data-lp': 'endpause' }))),
      el('div', { className: 'lp-row' },
        check(t('laser.f-touch'), to.on, (v) => setTo('on', v), { 'data-lp': 'touchoff' }),
        to.on ? [field(t('laser.f-touch-dist'), num(to.distance, (v) => setTo('distance', v), { 'data-lp': 'touch-distance' })),
          field(t('laser.f-touch-feed'), num(to.feed, (v) => setTo('feed', v), { 'data-lp': 'touch-feed' })),
          field(t('laser.f-touch-offset'), num(to.offset, (v) => setTo('offset', v), { 'data-lp': 'touch-offset' }))] : null),
      el('div', { className: 'lp-row' }, field(t('laser.plasma-start'), sel('', [['', t('laser.plasma-start-pick')], ...PLASMA_STARTS.map((r) => [String(r.t), t('laser.plasma-start-n', { t: r.t })])], startVal, { 'data-lp': 'plasma-start' }))),
      plasmaSketch(m),
      note(t('laser.plasma-note'), { 'data-lp-plasmanote': '' }),
      to.on ? note(t('laser.plasma-touch-note'), { 'data-lp-touchnote': '' }) : null);
  }

  // ---- bed photo (MW.125): a picture of the bed, straightened from four clicked corners, under the preview; the job is placed on it ----
  const BED_KEY = 'cc-laser-bedphoto';
  const MAX_PHOTO = 4000;                                 // a camera picture is read at most this large (the straightened one is ≤ 2000)
  const bp = { img: null, pw: 0, ph: 0, data: null, clicks: [], corners: null, kept: false, on: true, strength: 60, msg: '', flat: null, load: 0 };
  const readCorners = () => { try { const v = JSON.parse(globalThis.localStorage?.getItem(BED_KEY) || 'null'); return v && Array.isArray(v.pts) ? v : null; } catch { return null; } };
  const keepCorners = () => { try { globalThis.localStorage?.setItem(BED_KEY, JSON.stringify({ v: 1, pw: bp.pw, ph: bp.ph, pts: bp.corners })); } catch { /* private window: they last while the panel does */ } };
  const bedSize = (job) => (job.machine.bedW > 0 && job.machine.bedH > 0 ? [job.machine.bedW, job.machine.bedH] : null);
  const inPicture = (shares) => shares.map(([x, y]) => [x * bp.pw, y * bp.ph]);
  async function loadPhoto(file) {
    const turn = ++bp.load;                               // only the last chosen picture counts
    let bmp = null;
    try { bmp = await createImageBitmap(file); } catch { /* not a picture */ }
    if (turn !== bp.load) return;
    if (!bmp || !(bmp.width > 1) || !(bmp.height > 1)) { bp.msg = t('laser.bed-err-file'); again(); return; }
    const k = Math.min(1, MAX_PHOTO / Math.max(bmp.width, bmp.height));
    const img = el('canvas', { width: Math.max(1, Math.round(bmp.width * k)), height: Math.max(1, Math.round(bmp.height * k)) });
    img.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, img.width, img.height);
    Object.assign(bp, { img, pw: bmp.width, ph: bmp.height, data: null, clicks: [], corners: null, kept: false, on: true, msg: '', flat: null });
    bmp.close?.();
    const was = readCorners();
    if (was && was.pw === bp.pw && was.ph === bp.ph && was.pts.length === 4 && was.pts.every((q) => Array.isArray(q) && q.every((v) => v >= 0 && v <= 1)) && !quadProblem(inPicture(was.pts))) { bp.corners = was.pts; bp.kept = true; }
    again();
  }
  function clickCorner(x, y) {                            // shares of the picture's width and height
    if (!bp.img || bp.corners) return;
    bp.msg = '';
    bp.clicks.push([Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]);
    if (bp.clicks.length === 4) {
      const r = cornersOrder(inPicture(bp.clicks));
      if (!r.ok) bp.msg = t('laser.bed-err-' + (r.error === 'crossed' ? 'crossed' : 'line'));
      else { bp.corners = r.pts.map(([px, py]) => [px / bp.pw, py / bp.ph]); bp.kept = false; keepCorners(); }
      bp.clicks = [];
    }
    again();
  }
  /** The straightened picture of this bed (a canvas), or null while there is none. */
  function flatPhoto(job) {
    const bed = bedSize(job);
    if (!bp.img || !bp.corners || !bed || job.machine.rotary) return null;
    const key = JSON.stringify([bp.corners, bed]);
    if (bp.flat?.key !== key) {
      if (!bp.data) bp.data = bp.img.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, bp.img.width, bp.img.height);
      const h = homography(bp.corners.map(([x, y]) => [x * bp.img.width, y * bp.img.height]), bedCorners(bed[0], bed[1]));
      const r = h.ok ? rectify(bp.data, h.H, bed[0], bed[1], 4) : null;
      let cv = null;
      if (r) { cv = el('canvas', { width: r.width, height: r.height }); const x = cv.getContext('2d'), d = x.createImageData(r.width, r.height); d.data.set(r.data); x.putImageData(d, 0, 0); }
      bp.flat = { key, cv };
    }
    return bp.flat.cv;
  }
  function cornerCanvas() {
    const W = 640, H = Math.max(1, Math.round(W * bp.ph / bp.pw));
    const cv = el('canvas', { width: W, height: H, className: 'lp-bedcanvas' + (bp.corners ? '' : ' lp-pick'), 'data-lp-bedpic': '', role: 'img', 'aria-label': t('laser.bed-photo-label') });
    const ctx = cv.getContext?.('2d');
    if (ctx) {
      ctx.drawImage(bp.img, 0, 0, W, H);
      const dots = bp.corners || bp.clicks;
      ctx.lineWidth = 2; ctx.font = 'bold 15px sans-serif';
      if (bp.corners) {
        ctx.strokeStyle = '#ffd400'; ctx.beginPath();
        dots.forEach(([x, y], i) => { if (i) ctx.lineTo(x * W, y * H); else ctx.moveTo(x * W, y * H); });
        ctx.closePath(); ctx.stroke();
      }
      dots.forEach(([x, y], i) => {
        ctx.fillStyle = '#ffd400'; ctx.strokeStyle = '#000';
        ctx.beginPath(); ctx.arc(x * W, y * H, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (bp.corners && i === 0) {                      // the origin
          const tx = Math.min(W - 16, Math.max(4, x * W + 8)), ty = Math.min(H - 4, Math.max(16, y * H - 8));
          ctx.lineWidth = 4; ctx.strokeText('O', tx, ty); ctx.fillText('O', tx, ty); ctx.lineWidth = 2;
        }
      });
    }
    cv.addEventListener('click', (e) => { const r = cv.getBoundingClientRect(); if (r.width > 0) clickCorner((e.clientX - r.left - cv.clientLeft) / cv.clientWidth, (e.clientY - r.top - cv.clientTop) / cv.clientHeight); });
    return cv;
  }
  const setPlace = (next) => change(t('laser.undo-place'), (x) => { if (next) x.place = next; else delete x.place; });
  const placeOf = (job) => job.place || { dx: 0, dy: 0, turn: 0 };
  function placeRows(job) {
    const at = placeOf(job);
    const one = (k, word, attr) => field(t('laser.f-' + word), num(at[k], (v) => setPlace({ ...at, [k]: k === 'turn' ? v % 360 : v }), { 'data-lp': attr }));
    return el('div', { className: 'lp-row', 'data-lp-place': '' },
      one('dx', 'place-dx', 'place-dx'), one('dy', 'place-dy', 'place-dy'), one('turn', 'place-turn', 'place-turn'),
      btn(t('laser.place-reset'), () => setPlace(null), { 'data-lp': 'place-reset', disabled: !job.place }));
  }
  function bedBlock() {
    const { job } = planNow();
    const rot = !!job.machine.rotary, bed = bedSize(job);
    if (tg.on || (rot && !job.place)) return null;
    const out = [head(t('laser.h-bed'))];
    if (!rot) {
      const fileIn = el('input', { type: 'file', accept: 'image/*', hidden: true, 'data-lp': 'bed-file', onchange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadPhoto(f); } });
      out.push(note(t('laser.bed-intro')),
        el('div', { className: 'lp-row' }, btn(t('laser.bed-choose'), () => fileIn.click(), { 'data-lp': 'bed-choose' }), fileIn,
          bp.img ? btn(t('laser.bed-remove'), () => { bp.load++; Object.assign(bp, { img: null, data: null, flat: null, corners: null, clicks: [], msg: '' }); again(); }, { 'data-lp': 'bed-remove' }) : null),
        note(t('laser.bed-private'), { 'data-lp-bedprivate': '' }),
        note(t('laser.bed-honest'), { 'data-lp-bedhonest': '' }));
      if (bp.msg) out.push(note(bp.msg, { className: C.note + ' lp-warn', role: 'status', 'data-lp-bedmsg': '' }));
      if (bp.img) {
        if (!bp.corners) out.push(note(t('laser.bed-click', { n: bp.clicks.length }), { role: 'status', 'data-lp-bedclick': '' }));
        out.push(cornerCanvas());
        if (bp.corners) {
          if (bp.kept) out.push(note(t('laser.bed-kept'), { 'data-lp-bedkept': '' }));
          out.push(note(t('laser.bed-origin'), { 'data-lp-bedorigin': '' }),
            el('div', { className: 'lp-row' },
              btn(t('laser.bed-next-origin'), () => { bp.corners = [...bp.corners.slice(1), bp.corners[0]]; keepCorners(); again(); }, { 'data-lp': 'bed-next-origin' }),
              btn(t('laser.bed-again'), () => { bp.corners = null; bp.clicks = []; bp.kept = false; again(); }, { 'data-lp': 'bed-again' })));
          if (!bed) out.push(note(t('laser.bed-need-size'), { className: C.note + ' lp-warn', 'data-lp-bedsize': '' }));
          else out.push(el('div', { className: 'lp-row' },
            check(t('laser.bed-show'), bp.on, (v) => { bp.on = v; again(); }, { 'data-lp': 'bed-on' }),
            field(t('laser.bed-strength'), el('input', { type: 'range', min: 5, max: 100, step: 5, value: String(bp.strength), 'data-lp': 'bed-strength', oninput: (e) => { bp.strength = Number(e.target.value); redraw?.(); } }))),
            bp.on ? note(t('laser.bed-drag'), { 'data-lp-beddrag': '' }) : null);
        }
      }
    }
    if (job.place || (bp.on && flatPhoto(job))) out.push(placeRows(job));
    if (job.place) out.push(note(t('laser.place-note'), { 'data-lp-placenote': '' }));
    return el('div', { className: C.block, 'data-lp-bed': '' }, ...out.filter(Boolean));
  }
  const offBed = (p) => p.warnings.some((w) => w.code === 'out-of-bed' && w.placed);        // MW.125: a job placed off the bed stops save, frame and send

  // ---- cut check (MW.143): the cut layers against limits the person types; rule sets stay in this browser, nothing is fetched ----
  const RULES_KEY = 'cc-laser-rules';
  const ck = { found: null, stats: null, key: '', sel: -1, msg: '', mem: null };
  function ruleStore() {
    let v = null;
    try { v = JSON.parse(globalThis.localStorage?.getItem(RULES_KEY) || 'null'); } catch { v = null; }
    v = v || ck.mem;
    const sets = Array.isArray(v?.sets) ? v.sets.map(cleanRules).filter((q) => q.name) : [];
    return { sets, chosen: sets.some((q) => q.name === v?.chosen) ? v.chosen : sets[0]?.name || '' };
  }
  function keepRules(sets, chosen) {
    ck.mem = { v: 1, sets, chosen };
    try { globalThis.localStorage?.setItem(RULES_KEY, JSON.stringify(ck.mem)); } catch { /* private window: they last while the panel does */ }
  }
  const setNow = () => { const r = ruleStore(); return r.sets.find((q) => q.name === r.chosen) || null; };
  const checkKey = () => keyOf(current()) + '|' + JSON.stringify(setNow());
  function dropFindings() {
    if (ck.found) host.mark?.(null);
    ck.found = null; ck.stats = null; ck.sel = -1; ck.msg = '';
  }
  const freeName = (sets, base) => { let name = base; for (let n = 2; sets.some((q) => q.name === name); n++) name = base.slice(0, 74) + ' (' + n + ')'; return name; };
  const mm3 = (v) => String(Math.round(v * 1000) / 1000);
  const kindRow = (f) => [t('laser.ck-kind-' + f.code), f.value === null || f.code === 'nested-deep' ? '–' : mm3(f.value), f.limit === null ? '–' : mm3(f.limit), f.layer];
  function runCheck() {
    dropFindings();
    const set = setNow(), job = current();
    if (!set) { ck.msg = t('laser.ck-need-set'); ck.key = checkKey(); again(); return; }
    if (!cutLayers(job.layers).size) { ck.msg = t('laser.ck-no-cut'); ck.key = checkKey(); again(); return; }
    const r = cutCheck(host.input(), set, { layers: job.layers });
    ck.found = r.findings; ck.stats = r.stats; ck.key = checkKey();
    host.print?.(r.findings.length ? t('laser.ck-found', { n: r.findings.length + r.stats.more }) : t('laser.ck-clear', { n: r.stats.outlines }));
    again();
  }
  function saveCsv() {
    if (!ck.found?.length) return;
    const rows = [[t('laser.ck-col-kind'), t('laser.ck-col-value'), t('laser.ck-col-limit'), t('laser.col-layer'), t('laser.ck-col-x'), t('laser.ck-col-y')], ...ck.found.map((f) => [...kindRow(f), mm3(f.at[0]), mm3(f.at[1])])];
    host.download(host.fileName() + '-cut-check.csv', '﻿' + toCsv(rows), 'text/csv');
    host.print?.(t('laser.ck-csv-saved', { n: ck.found.length }));
  }
  function loadRules(text) {
    const r = rulesFromFile(text);
    if (!r.ok) { dropFindings(); ck.msg = t('laser.ck-err-' + r.error); ck.key = checkKey(); again(); return; }
    const { sets } = ruleStore();
    let last = '';
    for (const q of r.sets) { last = freeName(sets, q.name); sets.push({ ...q, name: last }); }
    keepRules(sets, last);
    dropFindings(); ck.msg = t('laser.ck-loaded', { name: last }); ck.key = checkKey();
    again();
  }
  /** The found place close up: the cut outlines, a red box round it and a ring at each spot. */
  function checkView() {
    const W = 640, H = 360;
    const cv = el('canvas', { width: W, height: H, className: 'lp-canvas', 'data-lp-ckview': '', role: 'img', 'aria-label': t('laser.ck-view') });
    const ctx = cv.getContext?.('2d');
    if (!ctx) return cv;
    const job = current(), cut = cutLayers(job.layers);
    const lines = [];
    let all = null;
    for (const sh of host.input().shapes || []) {
      if (!cut.has(sh.layer)) continue;
      for (const lp of sh.loops || []) {
        if (!Array.isArray(lp) || lp.length < 2) continue;
        const closed = sh.closed !== false, pts = flatten(lp, closed, 0.01);
        lines.push({ pts, closed });
        for (const p of pts) all = all ? { x0: Math.min(all.x0, p.x), y0: Math.min(all.y0, p.y), x1: Math.max(all.x1, p.x), y1: Math.max(all.y1, p.y) } : { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      }
    }
    const f = ck.found[ck.sel] || null;
    let b = all;
    if (f) {
      const pad = Math.max((f.box.x1 - f.box.x0) * 0.4, (f.box.y1 - f.box.y0) * 0.4, (f.limit || 0) * 3, 3);
      b = { x0: f.box.x0 - pad, y0: f.box.y0 - pad, x1: f.box.x1 + pad, y1: f.box.y1 + pad };
    }
    if (!b) return cv;
    const sc = Math.min((W - 20) / Math.max(b.x1 - b.x0, 1e-6), (H - 20) / Math.max(b.y1 - b.y0, 1e-6));
    const X = (x) => W / 2 + (x - (b.x0 + b.x1) / 2) * sc, Y = (y) => H / 2 - (y - (b.y0 + b.y1) / 2) * sc;
    ctx.strokeStyle = '#7a808a'; ctx.lineWidth = 1.5;
    for (const l of lines) { ctx.beginPath(); l.pts.forEach((p, i) => { if (i) ctx.lineTo(X(p.x), Y(p.y)); else ctx.moveTo(X(p.x), Y(p.y)); }); if (l.closed) ctx.closePath(); ctx.stroke(); }
    ctx.strokeStyle = '#d40000'; ctx.lineWidth = 2;
    for (const g of f ? [f] : ck.found) {
      if (f) { ctx.setLineDash([6, 4]); ctx.strokeRect(X(g.box.x0) - 5, Y(g.box.y1) - 5, (g.box.x1 - g.box.x0) * sc + 10, (g.box.y1 - g.box.y0) * sc + 10); ctx.setLineDash([]); }
      for (const [x, y] of g.places) { ctx.beginPath(); ctx.arc(X(x), Y(y), f ? 11 : 7, 0, Math.PI * 2); ctx.stroke(); }
    }
    return cv;
  }
  function checkResults() {
    const out = [];
    if (ck.msg) out.push(note(ck.msg, { role: 'status', 'data-lp-ckmsg': '' }));
    if (!ck.found) return out;
    const st = ck.stats, set = setNow();
    out.push(note(ck.found.length ? t('laser.ck-found', { n: ck.found.length + st.more }) : t('laser.ck-clear', { n: st.outlines }), { role: 'status', 'data-lp-cksummary': '' }));
    if (set && !LIMITS.some((k) => set[k] !== undefined)) out.push(note(t('laser.ck-no-limits'), { className: C.note + ' lp-warn', 'data-lp-cknolimits': '' }));
    if (st.skipped.length) out.push(note(t('laser.ck-skipped', { names: st.skipped.map((k) => t('laser.ck-f-' + k)).join(', ') }), { className: C.note + ' lp-warn', 'data-lp-ckskipped': '' }));
    if (st.more) out.push(note(t('laser.ck-more', { n: st.more }), { className: C.note + ' lp-warn' }));
    if (!ck.found.length) return out;
    const choose = (i) => { ck.sel = i; host.mark?.({ box: ck.found[i].box, places: ck.found[i].places }); again(); };
    out.push(el('div', { className: 'lp-wrap lp-ck-list' }, el('table', { className: C.table, 'data-lp-cklist': '' },
      el('thead', {}, el('tr', {}, ...[t('laser.ck-col-kind'), t('laser.ck-col-value'), t('laser.ck-col-limit'), t('laser.col-layer')].map((h, i) => el('th', { scope: 'col', className: i === 1 || i === 2 ? 'n' : '' }, h)))),
      el('tbody', {}, ...ck.found.map((f, i) => {
        const [kind, value, limit, layer] = kindRow(f);
        return el('tr', { className: i === ck.sel ? 'lp-ck-sel' : '', 'data-lp-finding': f.code, onclick: () => choose(i) },
          el('td', {}, el('button', { type: 'button', className: 'lp-ck-go btn-link-cc', 'data-lp': 'ck-row-' + i, 'aria-pressed': String(i === ck.sel) }, kind)),
          td(value, true), td(limit, true), td(layer));
      })))), checkView());
    return out;
  }
  function checkBlock() {
    if (ck.key && ck.key !== checkKey()) { const had = !!ck.found; dropFindings(); ck.key = ''; if (had) ck.msg = t('laser.ck-stale'); }
    const { sets, chosen } = ruleStore();
    const set = sets.find((q) => q.name === chosen) || null;
    const results = el('div', { 'data-lp-ckresults': '' }, ...checkResults());
    const csv = btn(t('laser.ck-csv'), saveCsv, { 'data-lp': 'ck-csv', disabled: !ck.found?.length });
    // typing a limit must not redraw the panel: the button pressed next has to get its click
    const edit = (change) => {
      const r = ruleStore(), i = r.sets.findIndex((q) => q.name === r.chosen);
      if (i < 0) return;
      const next = { ...r.sets[i] };
      change(next, r.sets);
      r.sets[i] = cleanRules(next);
      keepRules(r.sets, r.sets[i].name);
      dropFindings(); ck.key = ''; results.replaceChildren(); csv.disabled = true;
    };
    const text = (value, key, onchange, attrs = {}) => el('input', { type: 'text', className: C.input, value, 'data-lp': 'ck-' + key, onchange: (e) => onchange(e.target), ...attrs });
    const fileIn = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-lp': 'ck-file', onchange: async (e) => {
      const f = e.target.files?.[0]; e.target.value = '';
      if (!f) return;
      let body = '';
      try { body = await f.text(); } catch { body = ''; }
      loadRules(body);
    } });
    const out = [head(t('laser.ck-title')), note(t('laser.ck-intro')),
      el('div', { className: 'lp-row' },
        sets.length ? field(t('laser.ck-set'), sel(chosen, sets.map((q) => [q.name, q.name]), (v) => { keepRules(ruleStore().sets, v); dropFindings(); ck.key = ''; again(); }, { 'data-lp': 'ck-set' })) : null,
        btn(t('laser.ck-new'), () => { const r = ruleStore(), name = freeName(r.sets, t('laser.ck-new-name')); keepRules([...r.sets, { name }], name); dropFindings(); ck.key = ''; again(); }, { 'data-lp': 'ck-new' }),
        set ? btn(t('laser.ck-delete'), async () => { if (!(await host.confirm(t('laser.ck-delete-ask', { name: set.name })))) return; keepRules(ruleStore().sets.filter((q) => q.name !== set.name), ''); dropFindings(); ck.key = ''; again(); }, { 'data-lp': 'ck-delete' }) : null,
        set ? btn(t('laser.ck-save-file'), () => host.download((set.name.replace(/[\\/:*?"<>|]+/g, '-') || 'cut') + '-cut-rules.json', rulesToFile([setNow()]), 'application/json'), { 'data-lp': 'ck-save' }) : null,
        btn(t('laser.ck-load-file'), () => fileIn.click(), { 'data-lp': 'ck-load' }), fileIn)];
    if (set) {
      const shown = (v) => (v === undefined ? '' : String(typeof v === 'object' ? v.xT : v));
      const read = (input) => { const s = input.value.trim().replace(',', '.'); if (!s) return null; const n = Number(s); return Number.isFinite(n) && n > 0 ? n : NaN; };
      const hints = {};
      const hint = () => { const q = setNow(); for (const k of LIMITS) { const v = limitMm(q, k); hints[k].textContent = q && typeof q[k] === 'object' ? (v === null ? t('laser.ck-need-thickness') : t('laser.ck-is', { v: mm3(v) })) : ''; } };
      const number = (value, key, put) => text(value, key, (input) => {
        const n = read(input);
        if (Number.isNaN(n)) { input.value = shown(setNow()?.[key]); return; }
        edit((q) => put(q, n)); hint();
      }, { inputMode: 'decimal', className: C.input + ' lp-num' });
      const rows = LIMITS.map((k) => {
        const times = el('input', { type: 'checkbox', checked: typeof set[k] === 'object', 'data-lp': 'ck-xt-' + k, 'aria-label': t('laser.ck-f-' + k) + ': ' + t('laser.ck-xt'), onchange: (e) => {
          edit((q) => { const n = Number(shown(q[k])); if (n > 0) q[k] = e.target.checked ? { xT: n } : n; });
          hint();
        } });
        hints[k] = el('span', { className: 'lp-ck-hint', 'data-lp-ckhint': k });
        return el('div', { className: 'lp-row lp-ck-limit' },
          field(t('laser.ck-f-' + k), number(shown(set[k]), k, (q, n) => { if (n === null) delete q[k]; else q[k] = times.checked ? { xT: n } : n; })),
          el('label', { className: 'lp-check' }, times, el('span', {}, t('laser.ck-xt'))),
          hints[k]);
      });
      out.push(el('div', { className: 'lp-row' },
        field(t('laser.ck-name'), text(set.name, 'name', (input) => {
          const name = input.value.trim().slice(0, 80), r = ruleStore();
          if (!name || r.sets.some((q) => q.name === name && q.name !== r.chosen)) { input.value = r.chosen; host.print?.(t('laser.p-name-taken')); return; }
          edit((q) => { q.name = name; });
          const o = input.closest('[data-lp-check]')?.querySelector('[data-lp="ck-set"]')?.selectedOptions[0];
          if (o) { o.value = name; o.textContent = name; }
        }, { maxLength: 80 })),
        field(t('laser.ck-thickness'), number(set.thickness === undefined ? '' : String(set.thickness), 'thickness', (q, n) => { if (n === null) delete q.thickness; else q.thickness = n; }))),
        el('div', { className: 'lp-ck-limits' }, ...rows), note(t('laser.ck-blank')));
      hint();
    }
    out.push(el('div', { className: 'lp-row' },
      el('button', { type: 'button', className: C.primary, onclick: runCheck, 'data-lp': 'ck-run' }, t('laser.ck-run')),
      csv), results);
    return el('div', { className: C.block, 'data-lp-check': '' }, ...out.filter(Boolean));
  }

  // ---- line up with a print (MW.104): two marks of the drawing and where they lie on the machine ----
  const PICK_PX = 8;                                      // how near a press on the preview must be to a point of the drawing
  const noMarks = () => [[null, null], [null, null]];
  const rg = { a: noMarks(), b: [['', ''], ['', '']], scale: false, had: false, pick: -1, msg: '', open: null };
  const forgetMarks = () => Object.assign(rg, { a: noMarks(), b: [['', ''], ['', '']], scale: false, had: false, pick: -1, msg: '', open: null });
  const readNum = (v) => { const s = String(v).trim().replace(',', '.'); const n = Number(s); return s !== '' && Number.isFinite(n) ? n : null; };
  const placesNow = () => { const v = rg.b.map((q) => q.map(readNum)); return v.every((q) => q.every((n) => n !== null)) ? { b1: v[0], b2: v[1] } : null; };
  const unitMm = () => host.input().mmPer || 1;           // millimetres per drawing unit
  const drawnShown = (v) => (v === null ? '' : String(Math.round(v / unitMm() * 1e9) / 1e9));
  const markComplete = (q) => q[0] !== null && q[1] !== null;
  function syncMarks(job) {                               // the job is the truth: an undo or a load changes the fields too
    if (job.register) { rg.a = [job.register.a1.slice(), job.register.a2.slice()]; rg.scale = job.register.scale; rg.had = true; }
    else if (rg.had) { rg.a = noMarks(); rg.had = false; }
  }
  function setDrawn(i, x, y) {
    syncMarks(current());
    const next = rg.a.map((q) => q.slice());
    next[i] = [x, y];
    rg.a = next; rg.msg = '';
    if (next.every(markComplete)) change(t('laser.undo-register'), (j) => { j.register = { a1: next[0], a2: next[1], scale: rg.scale }; });
    else if (current().register) { rg.had = false; change(t('laser.undo-register'), (j) => { delete j.register; }); }
    again();
  }
  /** A drawing point → where the preview has it (machine mm). */
  const shownAt = (p) => (q) => (p.register ? p.register.map(q) : p.place ? placer(p.place)(q.x - p.origin.x, q.y - p.origin.y) : { x: q.x - p.origin.x, y: q.y - p.origin.y });
  function pickMark(e, cv) {
    if (rg.pick < 0 || !view) return;
    const at = drawnAt(e, cv), found = nearestPoint(markPoints(host.input().shapes), at, PICK_PX * (cv.width / (cv.getBoundingClientRect().width || cv.width)) / view.sc / (view.fit ? view.fit.s : 1));
    if (!found) { rg.msg = t('laser.reg-nothing'); again(); return; }
    const i = rg.pick;
    rg.pick = -1;
    setDrawn(i, found.x, found.y);
  }
  async function readPlace(i) {
    const r = await link.readWork();
    if (r.ok) { rg.b[i] = [String(Math.round(r.x * 1000) / 1000), String(Math.round(r.y * 1000) / 1000)]; rg.msg = ''; }
    else rg.msg = t('laser.reg-err-' + r.error);
    again();
  }
  /** MW.104 (hosts with drawMarks only): two crosses outside opposite corners of the job, on a layer that is not sent; they become marks 1 and 2, all one undo step. */
  function addMarks() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const sent = new Set(planNow().job.layers.filter((l) => l.mode !== 'off').map((l) => l.name));      // the job's box: the layers that are sent (the marks' own layer is not)
    for (const sh of (host.input().shapes || []).filter((q) => sent.has(q.layer))) for (const path of sh.loops || []) for (const q of path) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    if (!(x1 >= x0)) { rg.msg = t('laser.reg-add-none'); again(); return; }
    const at = markPlaces({ x0, y0, x1, y1 });
    syncMarks(current());
    rg.a = at.map((q) => q.slice()); rg.msg = '';
    host.drawMarks(at, 6, (layer) => change(t('laser.undo-register'), (j) => {
      const l = j.layers.find((q) => q.name === layer);
      if (l) l.mode = 'off'; else j.layers.push(newLayer(layer, 'off'));
      j.register = { a1: at[0], a2: at[1], scale: rg.scale };
      rg.msg = t('laser.reg-added', { layer });
    }));
    again();
  }
  function registerBlock() {
    if (tg.on) return null;
    const { job, plan: p } = planNow();
    syncMarks(job);
    const rot = !!job.machine.rotary;
    const clear = btn(t('laser.reg-clear'), () => { const had = !!current().register; forgetMarks(); rg.open = true; if (had) change(t('laser.undo-register'), (j) => { delete j.register; }); again(); }, { 'data-lp': 'reg-clear' });
    const out = [el('summary', {}, t('laser.h-register'))];
    if (rot) out.push(note(t('laser.reg-no-rotary'), { 'data-lp-regrotary': '' }), job.register ? el('div', { className: 'lp-row' }, clear) : null);
    else {
      out.push(note(t('laser.reg-intro')));
      const input = (value, key, label, onchange) => field(label, el('input', { type: 'text', inputMode: 'decimal', className: C.input + ' lp-num', value, 'data-lp': key, onchange: (e) => onchange(e.target.value) }));
      for (let i = 0; i < 2; i++) {
        const n = i + 1, a = rg.a[i];
        const drawn = (k, axis) => input(drawnShown(a[k]), 'reg-a' + n + axis, t('laser.reg-drawn-' + axis, { n }), (v) => {
          const typed = readNum(v), next = rg.a[i].slice();
          next[k] = typed === null ? null : typed * unitMm();
          setDrawn(i, next[0], next[1]);
        });
        const place = (k, axis) => input(rg.b[i][k], 'reg-b' + n + axis, t('laser.reg-place-' + axis, { n }), (v) => { rg.b[i][k] = readNum(v) === null ? '' : v.trim(); rg.msg = ''; again(); });
        out.push(el('div', { className: 'lp-regmark', 'data-lp-regmark': String(n) }, el('div', { className: 'lp-row' },
          btn(t('laser.reg-pick', { n }), () => { rg.pick = rg.pick === i ? -1 : i; rg.msg = ''; again(); }, { 'data-lp': 'reg-pick' + n, 'aria-pressed': String(rg.pick === i), className: rg.pick === i ? C.primary : C.btn }),
          drawn(0, 'x'), drawn(1, 'y')), el('div', { className: 'lp-row' }, place(0, 'x'), place(1, 'y'),
          btn(t('laser.reg-read'), () => readPlace(i), { 'data-lp': 'reg-read' + n, disabled: !link.state.connected || link.state.running, 'aria-label': t('laser.reg-read') + ': ' + t('laser.reg-pick', { n }) }))));
      }
      if (rg.pick >= 0) out.push(note(t(p.ops.length ? 'laser.reg-click' : 'laser.reg-no-preview', { n: rg.pick + 1 }), { role: 'status', 'data-lp-regclick': '' }));
      if (rg.msg) out.push(note(rg.msg, { className: C.note + ' lp-warn', role: 'status', 'data-lp-regmsg': '' }));
      const f = p.register;
      if (f) {
        const two = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
        out.push(note(t('laser.reg-result', { angle: two(f.angle), drawn: two(f.drawn), measured: two(f.measured), percent: (f.percent > 0.005 ? '+' : '') + two(f.percent) }), { role: 'status', 'data-lp-regresult': '' }));
      }
      out.push(el('div', { className: 'lp-row' },
        check(t('laser.reg-scale'), rg.scale, (v) => { rg.scale = v; if (current().register) change(t('laser.undo-register'), (j) => { j.register.scale = v; }); again(); }, { 'data-lp': 'reg-scale' }),
        host.drawMarks ? btn(t('laser.reg-add'), addMarks, { 'data-lp': 'reg-add' }) : null,
        clear));
      if (f) out.push(note(t('laser.reg-overrides'), { 'data-lp-regover': '' }));
      out.push(note(t('laser.reg-zero'), { 'data-lp-regzero': '' }));
    }
    return el('details', { className: C.block + ' lp-register', 'data-lp-register': '', open: (rg.open ?? !!job.register) || undefined, ontoggle: (e) => { if (e.target.isConnected) rg.open = e.target.open; } }, ...out.filter(Boolean));
  }
  /** The drawing behind the job (marks may lie on a layer that is not burnt) and the two marks on top. */
  function drawMarks(ctx, p, X, Y) {
    const at = shownAt(p);
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(138,143,152,0.7)';
    for (const sh of host.input().shapes || []) for (const lp of sh.loops || []) {
      if (!Array.isArray(lp) || lp.length < 2) continue;
      ctx.beginPath();
      flatten(lp, sh.closed !== false, 0.1).forEach((q, i) => { const m = at(q); if (i) ctx.lineTo(X(m.x), Y(m.y)); else ctx.moveTo(X(m.x), Y(m.y)); });
      if (sh.closed !== false) ctx.closePath();
      ctx.stroke();
    }
  }
  function drawMarkSigns(ctx, p, X, Y) {
    const at = shownAt(p);
    ctx.strokeStyle = '#d40000'; ctx.fillStyle = '#d40000'; ctx.lineWidth = 1.5; ctx.font = 'bold 13px sans-serif';
    rg.a.forEach((a, i) => {
      if (!markComplete(a)) return;
      const m = at({ x: a[0], y: a[1] }), x = X(m.x), y = Y(m.y);
      ctx.beginPath(); ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y); ctx.moveTo(x, y - 8); ctx.lineTo(x, y + 8); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.stroke();
      ctx.fillText(String(i + 1), Math.min(x + 6, 628), Math.max(y - 6, 12));
    });
  }
  const lineBad = (p) => p.warnings.some((w) => w.stop);           // MW.104: marks and places that cannot be lined up stop save, frame and send
  const whyStopped = (p) => (p.warnings.some((w) => w.stop && w.code.startsWith('offsetfill')) ? 'laser.fill-refused' : p.warnings.some((w) => w.stop && w.code.startsWith('vt-')) ? 'laser.vt-refused' : p.warnings.some((w) => w.stop && w.code === 'copies-bed') ? 'laser.copies-refused' : 'laser.reg-refused');   // MW.186: a fill left out stops them too
  const bigButton = (w) => el('div', { className: 'lp-row' }, btn(t('laser.fill-anyway', { layer: w.layer }), () => { bigFill.add(w.layer); again(); }, { 'data-lp': 'fill-anyway' }));

  // ---- preview ----
  let redraw = null;                                    // draws the preview again (the strength slider, a drag) without a new panel
  function previewCanvas(p, job, cell = null, copies = false) {
    const W = 640, H = 360;
    const cv = el('canvas', { width: W, height: H, className: 'lp-canvas', 'data-lp-canvas': '', role: 'img', 'aria-label': t('laser.preview-label') });
    cv.addEventListener('contextmenu', (e) => onContext(e, cv));
    const ctx = cv.getContext?.('2d');
    if (!ctx || !p.bounds) return cv;
    const bw = job.machine.bedW, bh = job.machine.bedH;
    let x0 = Math.min(0, p.bounds.x0), y0 = Math.min(0, p.bounds.y0);
    let x1 = Math.max(p.bounds.x1, bw || 0), y1 = Math.max(p.bounds.y1, bh || 0);
    const marking = !tg.on && !job.machine.rotary && (rg.pick >= 0 || rg.a.some(markComplete));       // MW.104
    if (marking) {                                        // marks outside the job's box stay in sight
      const at = shownAt(p);
      for (const q of [...markPoints(host.input().shapes), ...rg.a.filter(markComplete).map(([x, y]) => ({ x, y }))]) { const m = at(q); x0 = Math.min(x0, m.x); y0 = Math.min(y0, m.y); x1 = Math.max(x1, m.x); y1 = Math.max(y1, m.y); }
      cv.addEventListener('click', (e) => pickMark(e, cv));
      if (rg.pick >= 0) cv.classList.add('lp-pick');
    }
    const sc = Math.min((W - 20) / Math.max(x1 - x0, 1e-6), (H - 20) / Math.max(y1 - y0, 1e-6));
    const X = (x) => 10 + (x - x0) * sc, Y = (y) => H - 10 - (y - y0) * sc;
    view = { sc, x0, y0, H, ox: p.origin.x, oy: p.origin.y, place: p.place || null, fit: p.register || null };
    const photo = !tg.on && bp.on ? flatPhoto(job) : null;
    redraw = (ddx = 0, ddy = 0) => {
    ctx.clearRect(0, 0, W, H);
    if (photo) { ctx.globalAlpha = bp.strength / 100; ctx.drawImage(photo, X(0), Y(bh), bw * sc, bh * sc); ctx.globalAlpha = 1; }
    if (bw > 0 && bh > 0) { ctx.strokeStyle = '#8a8f98'; ctx.setLineDash([4, 3]); ctx.strokeRect(X(0), Y(bh), bw * sc, bh * sc); ctx.setLineDash([]); }
    ctx.save();
    ctx.translate(ddx * sc, -ddy * sc);                  // MW.125: the job while it is dragged (the bed and photo stay)
    if (marking) drawMarks(ctx, p, X, Y);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#8a8f98'; ctx.setLineDash([3, 3]);        // MW.186: the outlines as drawn, beside the paths a kerf moved
    for (const op of p.ops) for (const pl of op.drawn || []) { ctx.beginPath(); pl.forEach((q, i) => (i ? ctx.lineTo(X(q.x), Y(q.y)) : ctx.moveTo(X(q.x), Y(q.y)))); ctx.stroke(); }
    ctx.setLineDash([]);
    for (const op of p.ops) {
      let px = 0, py = 0;
      for (const m of op.moves) {
        if (m.pass === 'rest') continue;                         // a later pass's own start: the first pass is drawn
        const fast = (m.start && !m.link) || m.rapid;
        if (m.dwell || m.note) continue;
        if (depthView > 0 && m.step && m.step !== depthView) { px = m.x; py = m.y; continue; }
        if (m.s > 0) { ctx.strokeStyle = m.lead ? '#5b6270' : MODE_COLORS[op.mode] || '#c0392b'; ctx.beginPath(); ctx.moveTo(X(px), Y(py)); ctx.lineTo(X(m.x), Y(m.y)); ctx.stroke(); }
        else if (fast) { ctx.strokeStyle = 'rgba(138,143,152,0.35)'; ctx.beginPath(); ctx.moveTo(X(px), Y(py)); ctx.lineTo(X(m.x), Y(m.y)); ctx.stroke(); }
        px = m.x; py = m.y;
      }
    }
    // where each cut or score path starts, and which way it runs (MW.34)
    ctx.strokeStyle = '#6a1b9a'; ctx.fillStyle = '#6a1b9a'; ctx.lineWidth = 1.5;
    for (const op of p.ops) {
      if (op.mode !== 'cut' && op.mode !== 'score') continue;
      let at = null;
      const anyJoin = op.moves.some((q) => q.join);
      for (const m of op.moves) {
        if (m.pass === 'rest') continue;
        if (m.start) at = m.join || !anyJoin ? m : null;
        if (m.join) at = m;
        if (at && at !== m && m.s > 0 && !m.lead && !m.dwell) {
          const dx = m.x - at.x, dy = m.y - at.y, l = Math.hypot(dx, dy);
          if (l > 1e-9) {
            const ux = dx / l, uy = -dy / l, x = X(at.x), y = Y(at.y), L = 9;
            ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * L, y + uy * L); ctx.lineTo(x + ux * L - ux * 4 - uy * 3, y + uy * L - uy * 4 + ux * 3); ctx.moveTo(x + ux * L, y + uy * L); ctx.lineTo(x + ux * L - ux * 4 + uy * 3, y + uy * L - uy * 4 - ux * 3); ctx.stroke();
          }
          at = null;
        }
      }
    }
    ctx.strokeStyle = '#00695c'; ctx.lineWidth = 2;               // MW.186: a mark across the path at each tab
    for (const op of p.ops) for (const tb of op.tabs || []) {
      const dx = X(tb.b.x) - X(tb.a.x), dy = Y(tb.b.y) - Y(tb.a.y), l = Math.hypot(dx, dy) || 1, nx = -dy / l * 6, ny = dx / l * 6;
      ctx.beginPath(); ctx.moveTo(X(tb.x) - nx, Y(tb.y) - ny); ctx.lineTo(X(tb.x) + nx, Y(tb.y) + ny); ctx.stroke();
    }
    if (job.machine.kind === 'plasma') {                         // MW.99: a dot at each pierce point
      ctx.fillStyle = '#e67e00';
      for (const b of plasmaBlocks(p)) { ctx.beginPath(); ctx.arc(X(b.start.x), Y(b.start.y), 4, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#1b7f3b'; ctx.setLineDash([6, 4]); ctx.strokeRect(X(p.bounds.x0), Y(p.bounds.y1), (p.bounds.x1 - p.bounds.x0) * sc, (p.bounds.y1 - p.bounds.y0) * sc); ctx.setLineDash([]);
    if (marking) drawMarkSigns(ctx, p, X, Y);
    if (cell) { ctx.strokeStyle = '#e67e00'; ctx.lineWidth = 2; ctx.strokeRect(X(cell.x0 - p.origin.x), Y(cell.y1 - p.origin.y), (cell.x1 - cell.x0) * sc, (cell.y1 - cell.y0) * sc); ctx.lineWidth = 1; }   // MW.383: the copy the arrows are on
    ctx.restore();
    };
    redraw();
    if (!copies && !marking && !tg.on && job.machine.kind !== 'plasma' && job.layers.some((l) => layerOps(l).some((o) => o.mode === 'cut'))) {
      let down = null;
      cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
      cv.addEventListener('click', (e) => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) <= 3) clickTab(e, cv, p, X, Y); });     // a drag of the job is not a press
    }
    if (photo && !copies && rg.pick < 0 && !p.register) dragJob(cv, p, job, { X, Y, sc });       // a lined-up job is where the marks put it
    return cv;
  }
  /* MW.125: with the photo on, the job is dragged by its box; one undo step when it is let go. Offsets are set in 0.1 mm steps. */
  function dragJob(cv, p, job, { X, Y, sc }) {
    cv.classList.add('lp-drag');
    const SLACK = 8;
    const px = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - cv.clientLeft) * cv.width / cv.clientWidth, (e.clientY - r.top - cv.clientTop) * cv.height / cv.clientHeight]; };
    const step = (v) => Math.round(v * 10) / 10;
    let from = null;
    const by = (e) => { const [x, y] = px(e); return [(x - from[0]) / sc, -(y - from[1]) / sc]; };
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const [x, y] = px(e);
      if (x < X(p.bounds.x0) - SLACK || x > X(p.bounds.x1) + SLACK || y < Y(p.bounds.y1) - SLACK || y > Y(p.bounds.y0) + SLACK) return;
      e.preventDefault(); e.stopPropagation();
      from = [x, y];
      try { cv.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
    });
    cv.addEventListener('pointermove', (e) => { if (from) redraw(...by(e)); });
    cv.addEventListener('pointercancel', () => { if (from) { from = null; redraw(); } });
    cv.addEventListener('pointerup', (e) => {
      if (!from) return;
      const [x, y] = px(e), moved = Math.hypot(x - from[0], y - from[1]) > 2, [dx, dy] = by(e);
      from = null;
      if (!moved) { redraw(); return; }
      const at = placeOf(job);
      setPlace({ dx: step(at.dx + dx), dy: step(at.dy + dy), turn: at.turn });
    });
  }
  const mm = (v) => String(Math.round(v * 10) / 10);
  const dur = (s) => (s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min' : s >= 60 ? Math.round(s / 60) + ' min' : Math.max(1, Math.round(s)) + ' s');

  function previewBlock() {
    const now = planNow(), { plan: p, job, batch } = now;
    const out = [head(t('laser.h-preview'), btn(t('laser.save'), saveGcode, { 'data-lp-save': '', disabled: !p.ops.length || offBed(p) || lineBad(p) }))];
    if (!p.ops.length) { out.push(note(t('laser.nothing'), { 'data-lp-nothing': '' })); if (job.machine.kind === 'plasma') for (const w of plasmaProblems(job, p).stops) out.push(note(t('laser.warn-' + w.code, plasmaWords(w)), { className: C.note + ' lp-warn', 'data-lp-warn': w.code })); for (const w of p.warnings) { out.push(note(t('laser.warn-' + w.code, { layer: w.layer || '', name: w.name || '', w: mm(w.w || 0), h: mm(w.h || 0), n: w.n || 0, pass: w.pass || 0, z: mm(w.z || 0), text: w.text || '' }), { className: C.note + ' lp-warn', 'data-lp-warn': w.code })); if (w.code === 'offsetfill-big') out.push(bigButton(w)); } return el('div', { className: C.block }, ...out); }
    const nSteps = Math.max(0, ...job.layers.map((q) => (q.mode === 'image' && q.depth ? q.depth.steps : 0)));
    if (nSteps < 2) depthView = 0;
    else {
      if (depthView > nSteps) depthView = 0;
      out.push(el('div', { className: 'lp-row' }, field(t('laser.f-depth-view'), sel(String(depthView), [['0', t('laser.depth-all')], ...Array.from({ length: nSteps }, (_, k) => [String(k + 1), String(k + 1)])], (v) => { depthView = Number(v); again(); }, { 'data-lp': 'depth-view' }))));
    }
    let shown = p;                                        // MW.383: with several beds the canvas shows the bed of the piece the arrows are on
    if (batch && now.beds && batch.pieces) {
      piece = Math.max(0, Math.min(piece, batch.pieces - 1));
      const per = batch.cols * batch.rows, bed = Math.floor(piece / per);
      shown = now.beds[bed] || p;
      out.push(note(batchWords(batch), { 'data-lp-batch': '' }));
      const step = (d) => { piece = (piece + d + batch.pieces) % batch.pieces; again(); };
      out.push(el('div', { className: 'lp-row lp-pieces' },
        btn('‹', () => step(-1), { 'data-lp': 'piece-prev', 'aria-label': t('laser.vt-prev') }),
        el('span', { 'data-lp-piece': '', role: 'status' }, t('laser.vt-piece', { i: piece + 1, n: batch.pieces, bed: bed + 1 }) + (batch.values[piece].words.length ? ': ' + batch.values[piece].words.map((w) => w.replace(/\n/g, ' ')).join(' · ') : '')),
        btn('›', () => step(1), { 'data-lp': 'piece-next', 'aria-label': t('laser.vt-next') })));
    }
    out.push(previewCanvas(shown, job, batch && now.cells?.length && !shown.place && !shown.register ? now.cells[piece % (batch.cols * batch.rows)] : null, !!(batch && batch.cols * batch.rows > 1)));
    out.push(note(t('laser.stats', { w: mm(p.bounds.x1 - p.bounds.x0), h: mm(p.bounds.y1 - p.bounds.y0), burn: mm(p.stats.burn), time: dur(p.stats.time), ops: p.ops.length }), { 'data-lp-stats': '' }));
    if (job.machine.rotary && p.stats.rotary) { const q = p.stats.rotary; out.push(note(t('laser.rotary-stats', { k: String(Math.round(q.k * 1e4) / 1e4), c: mm(q.circumference), v: mm(q.covered), d: mm(q.degrees) }), { 'data-lp-rotarystats': '' })); }
    if (job.machine.zAxis) out.push(note(t('laser.z-stats', { lo: mm(p.stats.zLow), hi: mm(p.stats.zHigh) }), { 'data-lp-zstats': '' }));
    out.push(note(t('laser.est-note')));
    if (p.ops.some((o) => o.mode === 'cut' || o.mode === 'score')) out.push(note(t('laser.preview-tip'), { 'data-lp-tip': '' }));
    if (job.machine.kind !== 'plasma' && !tg.on && job.layers.some((l) => layerOps(l).some((o) => o.mode === 'cut'))) out.push(note(t('laser.tab-tip'), { 'data-lp-tabtip': '' }));
    for (const w of p.warnings) { out.push(note(t('laser.warn-' + w.code, { layer: w.layer || '', name: w.name || '', w: mm(w.w || 0), h: mm(w.h || 0), n: w.n || 0, pass: w.pass || 0, z: mm(w.z || 0), text: w.text || '' }), { className: C.note + ' lp-warn', 'data-lp-warn': w.code })); if (w.code === 'offsetfill-big') out.push(bigButton(w)); }
    if (offBed(p)) out.push(note(t('laser.place-off'), { className: C.note + ' lp-warn', role: 'status', 'data-lp-placeoff': '' }));
    if (job.machine.kind === 'plasma') {
      out.push(note(t('laser.plasma-pierce-legend'), { 'data-lp-legend': '' }));
      const pp = plasmaProblems(job, p);
      for (const w of [...pp.stops, ...pp.notes]) out.push(note(t('laser.warn-' + w.code, plasmaWords(w)), { className: C.note + ' lp-warn', 'data-lp-warn': w.code }));
    }
    return el('div', { className: C.block }, ...out);
  }
  const plasmaWords = (w) => ({ layer: w.layer || '', name: w.mode ? t('laser.mode-' + w.mode) : w.which ? t('laser.which-' + w.which) : '', z: mm(w.z || 0), n: w.n || 0 });
  const stopped = (p) => p.warnings.some((w) => w.code === 'z-limit');           // MW.98: a Z outside the limits stops save, frame and send
  function saveGcode() {
    const { plan: p, job } = planNow();
    if (!p.ops.length) { host.print(t('laser.nothing')); return; }
    if (stopped(p)) { host.print(t('laser.z-refused')); return; }
    if (offBed(p)) { host.print(t('laser.place-refused')); return; }
    if (lineBad(p)) { host.print(t(whyStopped(p))); return; }
    if (job.machine.kind === 'plasma' && plasmaProblems(job, p).stops.length) { host.print(t('laser.plasma-refused')); return; }
    host.download(host.fileName() + (tg.on ? '-testgrid' : '') + '.gcode', gcode(job, p), 'text/plain');
    const said = t(p.register ? 'laser.saved-lined' : job.place ? 'laser.saved-placed' : 'laser.saved', { n: gcodeLines(job, p).length });
    const moved = advanceSerial(tg.on ? null : p.batch);
    host.print(moved ? said + ' ' + moved : said);
  }

  // ---- MW.383: variable text, the list and the copies ----
  const batchWords = (b) => t('laser.vt-summary', { n: b.pieces, beds: b.beds }) + (b.usesSerial && b.pieces ? ', ' + t('laser.vt-summary-serial', { first: b.first, last: b.last }) : '');
  /** After a job is saved or sent: the next number is kept with the drawing. Returns what to tell the person, or ''. */
  function advanceSerial(b) {
    if (!b || b.next === undefined) return '';
    const v = fullVtext(current().vtext);
    if (Math.abs(b.next) > CAPS.serial) return '';
    change(t('laser.vt-undo'), (x) => { x.vtext = { ...v, serial: { ...v.serial, start: b.next } }; });
    vtMsg = t('laser.vt-advanced', { first: b.first, last: b.last, next: serialText({ ...v.serial, start: b.next }, 0) });
    again();
    return vtMsg;
  }
  const vtSet = (fn) => { vtMsg = ''; change(t('laser.vt-undo'), (x) => { const v = fullVtext(x.vtext); fn(v); x.vtext = v; }); again(); };
  const words = (value, onchange, attrs = {}) => el('input', { type: 'text', className: C.input, value, maxLength: 40, onchange: (e) => onchange(e.target.value), ...attrs });
  async function loadList(file) {
    vtErr = '';
    let r;
    try { r = file.size > CAPS.bytes ? { error: 'big' } : parseCsv(await file.text()); } catch { r = { error: 'empty' }; }
    if (r.error || !r.rows.length) vtErr = t(r.error === 'big' ? 'laser.vt-csv-big' : 'laser.vt-csv-empty');
    else { setList({ ...r, name: file.name, off: new Set() }); piece = 0; vtMsg = ''; if (r.dropped) vtErr = t('laser.vt-csv-capped', { n: CAPS.rows, more: r.dropped }); }
    again();
  }
  function listBlock() {
    const list = listNow();
    const file = el('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv', hidden: true, 'data-lp-csvfile': '', onchange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) loadList(f); } });
    const out = [el('div', { className: 'lp-row' }, btn(t('laser.vt-load'), () => file.click(), { 'data-lp': 'csv-load' }), file,
      list ? btn(t('laser.vt-unload'), () => { setList(null); vtErr = ''; again(); }, { 'data-lp': 'csv-remove' }) : null)];
    if (vtErr) out.push(note(vtErr, { className: C.note + ' lp-warn', role: 'status', 'data-lp-csverr': '' }));
    if (!list) return out;
    const SHOW = 200;
    out.push(note(t('laser.vt-list', { name: list.name, n: list.rows.length, used: list.rows.length - list.off.size }), { 'data-lp-listnote': '' }));
    out.push(el('div', { className: 'lp-wrap lp-csv' }, el('table', { className: C.table, 'data-lp-csv': '' },
      el('thead', {}, el('tr', {}, el('th', {}, t('laser.vt-use')), ...list.headers.map((h) => el('th', {}, h)))),
      el('tbody', {}, ...list.rows.slice(0, SHOW).map((r, i) => el('tr', {},
        el('td', {}, el('input', { type: 'checkbox', checked: !list.off.has(i), 'data-lp': 'csv-row', 'aria-label': t('laser.vt-row', { n: i + 1 }), onchange: (e) => { if (e.target.checked) list.off.delete(i); else list.off.add(i); listRev++; again(); } })),
        ...r.map((c) => el('td', {}, c))))))));
    if (list.rows.length > SHOW) out.push(note(t('laser.vt-list-more', { n: list.rows.length - SHOW })));
    return out;
  }
  function textsBlock(v, batch) {
    const texts = textsNow(), list = listNow();
    if (!texts.length) return note(t('laser.vt-none'), { 'data-lp-notexts': '' });
    const marks = new Map(v.marks.map((m) => [m.layer + '\n' + m.text, m]));
    const mark = (q, as, column) => vtSet((x) => {
      x.marks = x.marks.filter((m) => !(m.layer === q.layer && m.text === q.words));
      if (as !== 'auto') x.marks.push({ layer: q.layer, text: q.words, as, ...(as === 'column' ? { column: column ?? list?.headers[0] ?? '' } : {}) });
    });
    const seen = new Set(), rows = [];
    const sentNow = new Set((batch?.sent || []).map((q) => q.t));
    for (const q of [...texts.filter((x) => sentNow.has(x)), ...texts.filter((x) => !sentNow.has(x))].slice(0, 300)) {   // the burned ones first
      const id = q.layer + '\n' + q.words;
      if (seen.has(id)) continue;                         // texts with the same words on one layer share their mark
      seen.add(id);
      const m = marks.get(id), as = m?.as || 'auto', braces = namesIn(q.words).length > 0, label = q.words.replace(/\n/g, ' ');
      const options = [['auto', t(braces ? 'laser.vt-as-fill' : 'laser.vt-as-none')], braces ? null : ['fixed', t('laser.vt-as-fixed')], braces ? ['skip', t('laser.vt-as-none')] : null,
        ['serial', t('laser.vt-as-serial')], ['date', t('laser.vt-as-date')], ['time', t('laser.vt-as-time')], ['column', t('laser.vt-as-column')]].filter(Boolean);
      const columns = [...new Set([...(list?.headers || []), ...(m?.column ? [m.column] : [])])];
      rows.push(el('tr', { 'data-lp-text': q.words },
        el('td', {}, el('div', {}, label), el('div', { className: 'lp-ck-hint' }, q.layer)),
        el('td', {}, el('div', { className: 'lp-row' }, sel(as, options, (x) => mark(q, x), { 'data-lp': 'vt-as', 'aria-label': t('laser.vt-as-label', { text: label }) }),
          as === 'column' ? sel(m.column, columns.length ? columns.map((h) => [h, h]) : [['', t('laser.vt-no-list')]], (x) => mark(q, 'column', x), { 'data-lp': 'vt-column', 'aria-label': t('laser.vt-column-label', { text: label }) }) : null))));
      for (const e of batch?.errors || []) if (e.text === q.words.slice(0, 80) && e.layer === q.layer) rows.push(el('tr', {}, el('td', { colSpan: 2 }, note(t('laser.warn-' + e.code, { text: label, name: e.name }), { className: C.note + ' lp-warn', role: 'alert', 'data-lp-vterr': e.code }))));
    }
    return el('div', { className: 'lp-wrap lp-texts' }, el('table', { className: C.table, 'data-lp-texts': '' }, el('tbody', {}, ...rows)));
  }
  function vtBlock() {
    const job = current(), v = fullVtext(job.vtext), batch = batchNow(job), list = listNow();
    const sources = host.textSources?.() || [];
    const uses = (name) => !!batch && batch.sent.some((q) => q.as === name || ((q.as === 'auto' || q.as === 'fixed') && namesIn(q.t.words).some((n) => n.trim().toLowerCase() === name)));
    const out = [head(t('laser.vt-head'))];
    if (hasTexts) {
      if (sources.length) out.push(el('div', { className: 'lp-row' }, field(t('laser.vt-source'), sel(v.source || host.textSource?.() || '', [['-', t('laser.vt-source-none')], ...sources.map((q) => [q.id, q.label])], (x) => vtSet((y) => { y.source = x; }), { 'data-lp': 'vt-source' }))));
      out.push(textsBlock(v, batch));
      out.push(note(t('laser.vt-help'), { 'data-lp-vthelp': '' }));
    }
    if (batch?.usesSerial) {
      const set = (k, x) => vtSet((y) => { y.serial[k] = x; });
      out.push(el('div', { className: 'lp-row', 'data-lp-serial': '' },
        field(t('laser.vt-next-number'), num(v.serial.start, (x) => set('start', x), { 'data-lp': 'serial-start' })),
        field(t('laser.vt-step'), num(v.serial.step, (x) => set('step', x), { 'data-lp': 'serial-step' })),
        field(t('laser.vt-digits'), num(v.serial.digits, (x) => set('digits', x), { 'data-lp': 'serial-digits' })),
        field(t('laser.vt-before'), words(v.serial.before, (x) => set('before', x), { 'data-lp': 'serial-before' })),
        field(t('laser.vt-after'), words(v.serial.after, (x) => set('after', x), { 'data-lp': 'serial-after' }))));
      out.push(note(t('laser.vt-serial-note'), { 'data-lp-serialnote': '' }));
    }
    const sample = new Date();
    if (uses('date') || uses('time')) out.push(el('div', { className: 'lp-row' },
      uses('date') ? field(t('laser.vt-date-format'), sel(v.date, DATE_FORMATS.map((f) => [f, formatDate(sample, f) + '  (' + f + ')']), (x) => vtSet((y) => { y.date = x; }), { 'data-lp': 'date-format' })) : null,
      uses('time') ? field(t('laser.vt-time-format'), sel(v.time, TIME_FORMATS.map((f) => [f, formatTime(sample, f) + '  (' + f + ')']), (x) => vtSet((y) => { y.time = x; }), { 'data-lp': 'time-format' })) : null));
    if (hasTexts) out.push(...listBlock());
    const c = (k, x) => vtSet((y) => { y.copies[k] = x; });
    out.push(el('div', { className: 'lp-row', 'data-lp-copies': '' },
      field(t('laser.vt-cols'), num(v.copies.cols, (x) => c('cols', x), { 'data-lp': 'copies-cols' })),
      field(t('laser.vt-rows'), num(v.copies.rows, (x) => c('rows', x), { 'data-lp': 'copies-rows' })),
      field(t('laser.vt-gapx'), num(v.copies.gapX, (x) => c('gapX', x), { 'data-lp': 'copies-gapx' })),
      field(t('laser.vt-gapy'), num(v.copies.gapY, (x) => c('gapY', x), { 'data-lp': 'copies-gapy' })),
      list ? null : field(t('laser.vt-count'), num(v.count, (x) => vtSet((y) => { y.count = x; }), { 'data-lp': 'copies-count' }))));
    if (batch) out.push(note(batchWords(batch), { 'data-lp-summary': '' }));
    if (batch && batch.beds > 1) out.push(note(t('laser.vt-beds-note'), { 'data-lp-bedsnote': '' }));
    if (vtMsg) out.push(note(vtMsg, { role: 'status', 'data-lp-vtmsg': '' }));
    return el('div', { className: C.block, 'data-lp-vartext': '' }, ...out);
  }

  // ---- the machine connection ----
  async function connect() { const r = await link.connect(); if (!r.ok) host.print(t('laser.err-' + r.error)); else host.print(t('laser.connected')); host.rerender?.(); }
  async function frame() {
    const { plan: p, job, fkey: key } = planNow();
    if (!p.ops.length) return;
    if (stopped(p)) { host.print(t('laser.z-refused')); return; }
    if (offBed(p)) { host.print(t('laser.place-refused')); return; }
    if (lineBad(p)) { host.print(t(whyStopped(p))); return; }
    const text = frameLines(job, p);
    if (!link.state.connected) { host.download(host.fileName() + '-frame.gcode', text.join('\n') + '\n', 'text/plain'); host.print(t('laser.frame-saved')); return; }
    const ok = await host.confirm(t('laser.confirm-frame'));
    if (!ok) return;
    const r = await link.sendLines(text, { confirmed: true });
    if (r.ok) { framedKey = key; host.print(t('laser.framed')); } else host.print(t('laser.err-send', { why: r.error }));
    host.rerender?.();
  }
  async function send() {
    const { plan: p, job, fkey: key } = planNow();
    if (!p.ops.length || framedKey !== key) return;
    if (stopped(p)) { host.print(t('laser.z-refused')); return; }
    if (offBed(p)) { host.print(t('laser.place-refused')); return; }
    if (lineBad(p)) { host.print(t(whyStopped(p))); return; }
    const ok = await host.confirm(t('laser.confirm-send'));
    if (!ok) return;
    progress = { done: 0, total: 0 };
    host.print(t('laser.sending'));
    const r = await link.sendLines(gcodeLines(job, p, { comments: false }), { confirmed: true, onProgress: (q) => { progress = q; host.rerender?.(); } });
    progress = null;
    const moved = r.ok && !tg.on ? advanceSerial(p.batch) : '';
    host.print(r.ok ? t('laser.sent', { n: r.sent }) + (moved ? ' ' + moved : '') : t('laser.err-send', { why: r.error }));
    host.rerender?.();
  }
  function machineLinkBlock() {
    const s = link.state, { fkey: key } = planNow();
    const framed = framedKey === key;
    const isGrblForm = formOf(planNow().job.machine).id === 'grbl';
    const out = [head(t('laser.h-send'))];
    if (planNow().job.machine.kind === 'plasma') { out.push(note(t('laser.plasma-file'), { 'data-lp-plasmafile': '' })); return el('div', { className: C.block }, ...out); }
    if (!isGrblForm) { out.push(note(t('laser.send-other'), { 'data-lp-sendother': '' })); return el('div', { className: C.block }, ...out); }
    if (!GrblLink.supported(serial)) { out.push(note(t('laser.no-serial'), { 'data-lp-noserial': '' })); return el('div', { className: C.block }, ...out); }
    out.push(note(t('laser.send-note')));
    out.push(el('div', { className: 'lp-row' },
      s.connected ? btn(t('laser.disconnect'), async () => { await link.disconnect(); host.rerender?.(); }, { 'data-lp-disconnect': '' }) : el('button', { type: 'button', className: C.primary, onclick: connect, 'data-lp-connect': '' }, t('laser.connect')),
      btn(t('laser.frame'), frame, { 'data-lp-frame': '', disabled: s.running }),
      el('button', { type: 'button', className: C.primary, onclick: send, 'data-lp-send': '', disabled: !s.connected || !framed || s.running }, t('laser.send')),
      btn(s.hold || s.atStop ? t('laser.resume') : t('laser.pause'), () => (link.state.hold || link.state.atStop ? link.resume() : link.hold()), { 'data-lp-pause': '', disabled: !s.running }),
      el('button', { type: 'button', className: C.btn + ' lp-stop btn-danger', onclick: () => link.stop().then(() => host.print(t('laser.stopped'))), 'data-lp-stop': '', disabled: !s.connected }, t('laser.stop'))));
    out.push(note(s.connected ? t('laser.state', { state: s.state || '…' }) + (framed ? ' ' + t('laser.is-framed') : ' ' + t('laser.frame-first')) : t('laser.not-connected'), { 'data-lp-state': '' }));
    if (s.running && s.atStop) out.push(note(t('laser.vt-at-stop'), { className: C.note + ' lp-warn', role: 'status', 'data-lp-atstop': '' }));
    if (progress && progress.total) out.push(el('progress', { value: progress.done, max: progress.total, className: 'lp-progress' }));
    if (lines.length) out.push(el('pre', { className: 'lp-log', 'data-lp-log': '' }, lines.slice(-8).join('\n')));
    return el('div', { className: C.block }, ...out);
  }

  return {
    panel() {
      const aid = el('p', { className: 'lp-aid', 'data-lp-aid': '' }, t('laser.aid'));
      const pl = plasmaOn();
      if (pl) tg.on = false;
      const top = tg.on ? gridBlock() : el('div', {}, layersBlock(), pl ? plasmaBlock() : null, pl ? null : el('div', { className: 'lp-row' }, btn(t('laser.tg-btn'), () => { tg.on = true; tg.msg = ''; cache = null; again(); }, { 'data-lp-testgrid-open': '' })));
      redraw = null;
      const marksPart = registerBlock();                   // before the preview: it reads the job's marks into the fields the preview draws
      return [aid, top, tg.on || pl ? null : vtBlock(), marksPart, previewBlock(), tg.on ? null : checkBlock(), bedBlock(), menuNode(), machineLinkBlock(), machineBlock()].filter(Boolean);
    },
    plan() { return planNow().plan; },
    textsSent: () => (plasmaOn() ? 0 : sentTexts(cleanJob(host.job()).vtext, textsNow()).length),   // MW.383: how many texts are burned (for the host's "not sent" note)
    refresh() { cache = null; if (!host.listKey) setList(null); piece = 0; vtMsg = ''; vtErr = ''; dropFindings(); ck.key = ''; forgetMarks(); },
    importText,                                            // for tests and hosts: text of a settings file → the same path as the Import button
    get link() { return link; },
    dispose() { closeMenu(); link.disconnect(); },
  };
}
