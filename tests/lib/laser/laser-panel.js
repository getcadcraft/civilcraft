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
 *     serial → navigator.serial (optional; absent = no Connect button)
 *     rerender()                                                ask the app to call panel() again
 *   }
 * Safety, by construction: nothing connects or sends until a button is clicked; "Send job" stays off until the job has been
 * framed (the head traced the box with the laser off) since the last change; sending asks the person to confirm.
 * Words: keys laser.* (tools/laser/lang.mjs is the one table; tools/laser/sync.mjs writes it into each app's language files).
 */
import { MODES, MORE_MODES, MAX_MORE, LEADS, DITHER_NAMES, cleanJob, jobFor, DEFAULTS, layerOps, setLayerOps } from './laser-model.js';
import { plan as makePlan, START_TOL } from './laser-plan.js';
import { flatten, nearestOnLoop, startTangent, rotateTo, orient } from './laser-geom.js';
import { gcode, gcodeLines, frameLines } from './laser-gcode.js';
import { GrblLink } from './laser-serial.js';
import { cleanGrid, gridJob } from './laser-testgrid.js';
import { mmPerTurnFromTest } from './laser-rotary.js';
import { plasmaProblems, plasmaBlocks } from './laser-plasma.js';
import { PLASMA_STARTS, cleanPresets, presetOf, applyPreset, toFile, fromFile, findName, addPreset, mergeImport, conflicts } from './laser-presets.js';

const MODE_COLORS = { image: '#6a4c93', fill: '#8a6d1a', engrave: '#2a7f62', score: '#2f6fb5', cut: '#c0392b' };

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
  const current = () => jobFor(cleanJob(host.job()), host.layers());
  const keyOf = (job) => host.version() + '|' + JSON.stringify(job);
  // ---- test grid (MW.29): a job of its own, in place of the drawing's job while the block is open ----
  const tg = { on: false, kind: 'material', f: {}, srow: '', scol: '', sname: '', msg: '' };
  const gridSpec = () => cleanGrid({ ...tg.f, kind: tg.kind });
  const gridNow = () => gridJob(gridSpec(), cleanJob(host.job()).machine);
  function planNow() {
    if (tg.on) {
      const g = gridNow(), key = 'grid|' + JSON.stringify(gridSpec()) + JSON.stringify(g.job.machine);
      if (!cache || cache.key !== key) cache = { key, job: g.job, plan: makePlan(g.job, g.input), grid: g };
      return cache;
    }
    const job = current(), key = keyOf(job);
    if (!cache || cache.key !== key) cache = { key, job, plan: makePlan(job, host.input()) };
    return cache;
  }
  let depthView = 0;                                    // MW.50: 0 = every depth step in the preview, k = only step k
  let opNote = {}, opNoteNext = null;                   // MW.38: layer name → why its extra operations were taken off, shown until the next change
  function change(label, fn) { opNote = opNoteNext || {}; opNoteNext = null; const next = JSON.parse(JSON.stringify(current())); fn(next); return host.setJob(label, cleanJob(next)); }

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
        el('tr', { 'data-lp-layer': l.name },
          td(l.name),
          el('td', {}, sel(l.mode, modes.map((m) => [m, t('laser.mode-' + m)]), (v) => { if (l.more && (v === 'off' || v === 'image')) opNoteNext = { [l.name]: true }; change(label, (x) => { const d = DEFAULTS[v]; const keep = x.layers[i]; x.layers[i] = { name: keep.name, mode: v, ...d, power: keep.mode === 'off' ? d.power : keep.power, speed: keep.mode === 'off' ? d.speed : keep.speed, passes: keep.passes, ...(keep.more ? { more: keep.more, together: keep.together } : {}) }; }); }, { 'data-lp': 'mode', 'aria-label': t('laser.col-mode') })),
          l.mode === 'off' ? el('td', { colSpan: 3 }, note(t('laser.not-sent'))) : [
            pl ? td('–', true) : el('td', {}, num(l.power, (v) => set(label, 'power', v), { 'data-lp': 'power', 'aria-label': t('laser.col-power') })),
            el('td', {}, num(l.speed, (v) => set(label, 'speed', v), { 'data-lp': 'speed', 'aria-label': t('laser.col-speed') })),
            el('td', {}, num(l.passes, (v) => set(label, 'passes', v), { 'data-lp': 'passes', 'aria-label': t('laser.col-passes') }))]),
        more ? el('tr', { className: 'lp-more' }, el('td', { colSpan: 6 }, el('div', { className: 'lp-row' },
          field(t('laser.f-interval'), num(l.interval, (v) => set(label, 'interval', v), { 'data-lp': 'interval' })),
          field(t('laser.f-angle'), num(l.angle, (v) => set(label, 'angle', v), { 'data-lp': 'angle' })),
          field(t('laser.f-overscan'), num(l.overscan, (v) => set(label, 'overscan', v), { 'data-lp': 'overscan' })),
          check(t('laser.f-bidi'), l.bidirectional, (v) => set(label, 'bidirectional', v), { 'data-lp': 'bidirectional' }),
          l.mode === 'fill' ? check(t('laser.f-cross'), l.crosshatch, (v) => set(label, 'crosshatch', v), { 'data-lp': 'crosshatch' }) : null,
          l.mode === 'image' ? [
            field(t('laser.f-dither'), sel(l.dither, DITHER_NAMES.map((d) => [d, t('laser.dither-' + d)]), (v) => set(label, 'dither', v), { 'data-lp': 'dither' })),
            l.dither === 'threshold' ? field(t('laser.f-threshold'), num(l.threshold, (v) => set(label, 'threshold', v), { 'data-lp': 'threshold' })) : null,
            l.dither === 'gray' ? [field(t('laser.f-levels'), num(l.levels, (v) => set(label, 'levels', v), { 'data-lp': 'levels' })), field(t('laser.f-minpower'), num(l.minPower, (v) => set(label, 'minPower', v), { 'data-lp': 'minpower' }))] : null,
            field(t('laser.f-gamma'), num(l.gamma, (v) => set(label, 'gamma', v), { 'data-lp': 'gamma' })),
            check(t('laser.f-invert'), l.invert, (v) => set(label, 'invert', v), { 'data-lp': 'invert' })] : null))) : null,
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
      hasPresets && !pl ? presetsBlock() : null,
      job.layers.some((l) => l.mode === 'cut' || l.mode === 'score') ? note(t('laser.ends-note'), { 'data-lp-endsnote': '' }) : null,
      job.starts && job.starts.length ? el('div', { className: 'lp-row' }, btn(t('laser.reset-starts'), () => change(t('laser.undo-starts'), (x) => { delete x.starts; }), { 'data-lp': 'reset-starts' })) : null,
      note(t('laser.start-values')));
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
        ends ? [el('strong', {}, t('laser.h-ends')), ...endsFields(o, i, k)] : null,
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
  // the closed outlines of cut and score layers, in drawing millimetres, for picking in the preview
  function outlines(job) {
    const out = [];
    for (const sh of host.input().shapes || []) {
      const l = job.layers.find((q) => q.name === sh.layer);
      if (!l || !layerOps(l).some((o) => o.mode === 'cut' || o.mode === 'score') || sh.closed === false) continue;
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
    const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * cv.width / r.width, py = (e.clientY - r.top) * cv.height / r.height;
    const at = { x: (px - 10) / view.sc + view.x0 + view.ox, y: (view.H - 10 - py) / view.sc + view.y0 + view.oy };
    let best = null;
    for (const o of outlines(current())) { const n = nearestOnLoop(o.pts, at); if (!best || n.dist < best.d) best = { o, d: n.dist }; }
    if (!best || best.d * view.sc > 10) { closeMenu(); again(); return; }
    closeMenu();
    menu = { x: e.clientX, y: e.clientY, o: best.o, at };
    again();
  }
  // closing the menu never re-renders the panel on a pointer press: a button pressed outside it must still get its click
  const closeMenu = () => { menu = null; menuOn = false; document.removeEventListener('pointerdown', outside, true); document.querySelector('[data-lp-menunode]')?.remove(); };
  function outside(ev) { if (!ev.target.closest?.('[data-lp-menunode]')) closeMenu(); }
  function menuNode() {
    if (!menu) return null;
    const item = (what, word) => el('button', { type: 'button', role: 'menuitem', className: C.btn + ' lp-menuitem', 'data-lp-menu': what, onclick: () => chooseStart(what) }, t('laser.menu-' + word));
    if (!menuOn) { menuOn = true; setTimeout(() => { if (menuOn) document.addEventListener('pointerdown', outside, true); }, 0); }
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
    return el('details', { className: C.block + ' lp-machine', 'data-lp-machine': '' }, el('summary', {}, t('laser.h-machine')), kindRow,
      el('div', { className: 'lp-row' },
        field(t('laser.f-smax'), num(m.sMax, (v) => set('sMax', v), { 'data-lp': 'smax' })),
        field(t('laser.f-rapid'), num(m.rapid, (v) => set('rapid', v), { 'data-lp': 'rapid' })),
        field(t('laser.f-bedw'), num(m.bedW, (v) => set('bedW', v), { 'data-lp': 'bedw' })),
        field(t('laser.f-bedh'), num(m.bedH, (v) => set('bedH', v), { 'data-lp': 'bedh' })),
        field(t('laser.f-framepower'), num(m.framePower, (v) => set('framePower', v), { 'data-lp': 'framepower' })),
        field(t('laser.f-origin'), sel(current().origin, [['job', t('laser.origin-job')], ['drawing', t('laser.origin-drawing')]], (v) => change(t('laser.undo-machine'), (x) => { x.origin = v; }), { 'data-lp': 'origin' }))),
      el('div', { className: 'lp-row' },
        check(t('laser.f-dynamic'), m.dynamic, (v) => set('dynamic', v), { 'data-lp': 'dynamic' }),
        check(t('laser.f-lasermode'), m.setLaserMode, (v) => set('setLaserMode', v), { 'data-lp': 'lasermode' }),
        check(t('laser.f-air'), m.air, (v) => set('air', v), { 'data-lp': 'air' }),
        check(t('laser.f-zaxis'), m.zAxis, (v) => change(t('laser.undo-machine'), (x) => { if (v) x.machine.zAxis = true; else delete x.machine.zAxis; }), { 'data-lp': 'zaxis' })),
      m.zAxis ? el('div', { className: 'lp-row', 'data-lp-zrow': '' },
        field(t('laser.f-zfeed'), num(m.zFeed ?? 300, (v) => set('zFeed', v), { 'data-lp': 'zfeed' })),
        field(t('laser.f-zmin'), num(m.zMin ?? -50, (v) => set('zMin', v), { 'data-lp': 'zmin' })),
        field(t('laser.f-zmax'), num(m.zMax ?? 50, (v) => set('zMax', v), { 'data-lp': 'zmax' }))) : null,
      m.zAxis ? note(t('laser.z-note'), { 'data-lp-znote': '' }) : null,
      ...rotaryBlock(m),
      note(t('laser.machine-note')));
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

  // ---- preview ----
  function previewCanvas(p, job) {
    const W = 640, H = 360;
    const cv = el('canvas', { width: W, height: H, className: 'lp-canvas', 'data-lp-canvas': '', role: 'img', 'aria-label': t('laser.preview-label') });
    cv.addEventListener('contextmenu', (e) => onContext(e, cv));
    const ctx = cv.getContext?.('2d');
    if (!ctx || !p.bounds) return cv;
    const bw = job.machine.bedW, bh = job.machine.bedH;
    const x0 = Math.min(0, p.bounds.x0), y0 = Math.min(0, p.bounds.y0);
    const x1 = Math.max(p.bounds.x1, bw || 0), y1 = Math.max(p.bounds.y1, bh || 0);
    const sc = Math.min((W - 20) / Math.max(x1 - x0, 1e-6), (H - 20) / Math.max(y1 - y0, 1e-6));
    const X = (x) => 10 + (x - x0) * sc, Y = (y) => H - 10 - (y - y0) * sc;
    view = { sc, x0, y0, H, ox: p.origin.x, oy: p.origin.y };
    ctx.clearRect(0, 0, W, H);
    if (bw > 0 && bh > 0) { ctx.strokeStyle = '#8a8f98'; ctx.setLineDash([4, 3]); ctx.strokeRect(X(0), Y(bh), bw * sc, bh * sc); ctx.setLineDash([]); }
    ctx.lineWidth = 1;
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
    if (job.machine.kind === 'plasma') {                         // MW.99: a dot at each pierce point
      ctx.fillStyle = '#e67e00';
      for (const b of plasmaBlocks(p)) { ctx.beginPath(); ctx.arc(X(b.start.x), Y(b.start.y), 4, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#1b7f3b'; ctx.setLineDash([6, 4]); ctx.strokeRect(X(p.bounds.x0), Y(p.bounds.y1), (p.bounds.x1 - p.bounds.x0) * sc, (p.bounds.y1 - p.bounds.y0) * sc); ctx.setLineDash([]);
    return cv;
  }
  const mm = (v) => String(Math.round(v * 10) / 10);
  const dur = (s) => (s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min' : s >= 60 ? Math.round(s / 60) + ' min' : Math.max(1, Math.round(s)) + ' s');

  function previewBlock() {
    const { plan: p, job } = planNow();
    const out = [head(t('laser.h-preview'), btn(t('laser.save'), saveGcode, { 'data-lp-save': '', disabled: !p.ops.length }))];
    if (!p.ops.length) { out.push(note(t('laser.nothing'), { 'data-lp-nothing': '' })); if (job.machine.kind === 'plasma') for (const w of plasmaProblems(job, p).stops) out.push(note(t('laser.warn-' + w.code, plasmaWords(w)), { className: C.note + ' lp-warn', 'data-lp-warn': w.code })); for (const w of p.warnings) out.push(note(t('laser.warn-' + w.code, { layer: w.layer || '', name: w.name || '', w: mm(w.w || 0), h: mm(w.h || 0), n: w.n || 0, pass: w.pass || 0, z: mm(w.z || 0) }), { className: C.note + ' lp-warn' })); return el('div', { className: C.block }, ...out); }
    const nSteps = Math.max(0, ...job.layers.map((q) => (q.mode === 'image' && q.depth ? q.depth.steps : 0)));
    if (nSteps < 2) depthView = 0;
    else {
      if (depthView > nSteps) depthView = 0;
      out.push(el('div', { className: 'lp-row' }, field(t('laser.f-depth-view'), sel(String(depthView), [['0', t('laser.depth-all')], ...Array.from({ length: nSteps }, (_, k) => [String(k + 1), String(k + 1)])], (v) => { depthView = Number(v); again(); }, { 'data-lp': 'depth-view' }))));
    }
    out.push(previewCanvas(p, job));
    out.push(note(t('laser.stats', { w: mm(p.bounds.x1 - p.bounds.x0), h: mm(p.bounds.y1 - p.bounds.y0), burn: mm(p.stats.burn), time: dur(p.stats.time), ops: p.ops.length }), { 'data-lp-stats': '' }));
    if (job.machine.rotary && p.stats.rotary) { const q = p.stats.rotary; out.push(note(t('laser.rotary-stats', { k: String(Math.round(q.k * 1e4) / 1e4), c: mm(q.circumference), v: mm(q.covered), d: mm(q.degrees) }), { 'data-lp-rotarystats': '' })); }
    if (job.machine.zAxis) out.push(note(t('laser.z-stats', { lo: mm(p.stats.zLow), hi: mm(p.stats.zHigh) }), { 'data-lp-zstats': '' }));
    out.push(note(t('laser.est-note')));
    if (p.ops.some((o) => o.mode === 'cut' || o.mode === 'score')) out.push(note(t('laser.preview-tip'), { 'data-lp-tip': '' }));
    for (const w of p.warnings) out.push(note(t('laser.warn-' + w.code, { layer: w.layer || '', name: w.name || '', w: mm(w.w || 0), h: mm(w.h || 0), n: w.n || 0, pass: w.pass || 0, z: mm(w.z || 0) }), { className: C.note + ' lp-warn', 'data-lp-warn': w.code }));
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
    if (job.machine.kind === 'plasma' && plasmaProblems(job, p).stops.length) { host.print(t('laser.plasma-refused')); return; }
    host.download(host.fileName() + (tg.on ? '-testgrid' : '') + '.gcode', gcode(job, p), 'text/plain');
    host.print(t('laser.saved', { n: gcodeLines(job, p).length }));
  }

  // ---- the machine connection ----
  async function connect() { const r = await link.connect(); if (!r.ok) host.print(t('laser.err-' + r.error)); else host.print(t('laser.connected')); host.rerender?.(); }
  async function frame() {
    const { plan: p, job, key } = planNow();
    if (!p.ops.length) return;
    if (stopped(p)) { host.print(t('laser.z-refused')); return; }
    const text = frameLines(job, p);
    if (!link.state.connected) { host.download(host.fileName() + '-frame.gcode', text.join('\n') + '\n', 'text/plain'); host.print(t('laser.frame-saved')); return; }
    const ok = await host.confirm(t('laser.confirm-frame'));
    if (!ok) return;
    const r = await link.sendLines(text, { confirmed: true });
    if (r.ok) { framedKey = key; host.print(t('laser.framed')); } else host.print(t('laser.err-send', { why: r.error }));
    host.rerender?.();
  }
  async function send() {
    const { plan: p, job, key } = planNow();
    if (!p.ops.length || framedKey !== key) return;
    if (stopped(p)) { host.print(t('laser.z-refused')); return; }
    const ok = await host.confirm(t('laser.confirm-send'));
    if (!ok) return;
    progress = { done: 0, total: 0 };
    host.print(t('laser.sending'));
    const r = await link.sendLines(gcodeLines(job, p, { comments: false }), { confirmed: true, onProgress: (q) => { progress = q; host.rerender?.(); } });
    progress = null;
    host.print(r.ok ? t('laser.sent', { n: r.sent }) : t('laser.err-send', { why: r.error }));
    host.rerender?.();
  }
  function machineLinkBlock() {
    const s = link.state, { key } = planNow();
    const framed = framedKey === key;
    const out = [head(t('laser.h-send'))];
    if (planNow().job.machine.kind === 'plasma') { out.push(note(t('laser.plasma-file'), { 'data-lp-plasmafile': '' })); return el('div', { className: C.block }, ...out); }
    if (!GrblLink.supported(serial)) { out.push(note(t('laser.no-serial'), { 'data-lp-noserial': '' })); return el('div', { className: C.block }, ...out); }
    out.push(note(t('laser.send-note')));
    out.push(el('div', { className: 'lp-row' },
      s.connected ? btn(t('laser.disconnect'), async () => { await link.disconnect(); host.rerender?.(); }, { 'data-lp-disconnect': '' }) : el('button', { type: 'button', className: C.primary, onclick: connect, 'data-lp-connect': '' }, t('laser.connect')),
      btn(t('laser.frame'), frame, { 'data-lp-frame': '', disabled: s.running }),
      el('button', { type: 'button', className: C.primary, onclick: send, 'data-lp-send': '', disabled: !s.connected || !framed || s.running }, t('laser.send')),
      btn(s.hold ? t('laser.resume') : t('laser.pause'), () => (s.hold ? link.resume() : link.hold()), { 'data-lp-pause': '', disabled: !s.running }),
      el('button', { type: 'button', className: C.btn + ' lp-stop', onclick: () => link.stop().then(() => host.print(t('laser.stopped'))), 'data-lp-stop': '', disabled: !s.connected }, t('laser.stop'))));
    out.push(note(s.connected ? t('laser.state', { state: s.state || '…' }) + (framed ? ' ' + t('laser.is-framed') : ' ' + t('laser.frame-first')) : t('laser.not-connected'), { 'data-lp-state': '' }));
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
      return [aid, top, previewBlock(), menuNode(), machineLinkBlock(), machineBlock()].filter(Boolean);
    },
    plan() { return planNow().plan; },
    refresh() { cache = null; },
    importText,                                            // for tests and hosts: text of a settings file → the same path as the Import button
    get link() { return link; },
    dispose() { closeMenu(); link.disconnect(); },
  };
}
