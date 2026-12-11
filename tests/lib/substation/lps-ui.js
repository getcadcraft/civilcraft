/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lps-ui.js — the "Draw the system on the roof" section of the panel (MW.278). Shown only where the host can draw (host.lps: BimCraft).
 * The list lives in the model (host.lps.load / save), never in the panel: every change reads it, changes it and writes it back.
 *
 *   makeLps(ctx) → { build(body), refresh(), scene() → { model, terms, ground, data } | null, mark(contacts), csv() }
 *   ctx = { t, lps (host.lps), el, fill, tip, button, table, say, get, put, download, cls() → class id, check() (roll the sphere over the drawing) }
 */
import * as LPS from './lps.js';
import { CLASSES } from './standards.js';
import { cell } from './report.js';

const DEFAULTS = { rodHeight: 1, raise: 0.1, mesh: '', foot: true, jointHeight: 0.5, electrode: 2.5, count: 4, spacing: '', ringOffset: 1, ringDepth: 0.5, marks: true, use: true };
const fx = (v, dp = 2) => (Number.isFinite(v) ? Number(v).toFixed(dp) : '–');

export function makeLps(ctx) {
  const { t, lps, el, fill, tip, button, table, say, get, put, download } = ctx;
  const opt = { ...DEFAULTS, ...(get('lps-opts', {}) || {}) };
  const keep = () => put('lps-opts', opt);
  const n = (v, d) => (v === '' || v === null || !Number.isFinite(Number(v)) ? d : Number(v));
  let box = null, tool = null, chain = Promise.resolve(), level = '';

  /** The list, the level it is drawn on and the ground (mm). null with no model. */
  function state() {
    if (!lps.open()) return null;
    const data = lps.load(), levels = lps.levels();
    if (!levels.length) return null;
    if (!levels.some((l) => l.guid === data.level)) data.level = levels.some((l) => l.guid === level) ? level : levels[levels.length - 1].guid;
    const ground = data.ground ?? levels[0].z;
    return { data, levels, ground };
  }
  const roof = () => { const m = lps.scene(); return m ? { model: m, S: LPS.surfaces(m) } : null; };

  /** One change to the list: read, change, write. Changes wait for one another. fn(data, ground) → false = nothing to write. */
  function change(label, fn, done) {
    chain = chain.then(async () => {
      const s = state();
      if (!s) { say(t('substation.lps.nomodel'), 'ss-warn'); return; }
      if (fn(s.data, s.ground) === false) return;
      say(t('substation.status.running'));
      await lps.save(s.data, label);
      await lps.touches(s.data, []);   // the crosses of an earlier check no longer say anything about this drawing
      refresh();
      say(done || t('substation.lps.drawn'));
    }).catch((e) => say(String(e && e.message || e), 'ss-err'));
    return chain;
  }

  // ------------------------------------------------------------------ picking on the plan
  function stop() { if (tool && tool.handle) tool.handle.stop(); tool = null; }
  function start(kind) {
    stop();
    const s = state();
    if (!s) { say(t('substation.lps.nomodel'), 'ss-warn'); return; }
    level = s.data.level;   // the level chosen in the section: the top one until the person picks another
    const r = roof();
    if (!r) { say(t('substation.lps.noroof'), 'ss-warn'); return; }
    const me = { kind, pts: [], handle: null };
    const finishRun = () => { const pts = me.pts.splice(0); if (pts.length >= 2) change(t('substation.lps.step.roofc'), (data) => { data.level = level; LPS.add(data, { kind: 'roofc', pts }); }); };
    me.finish = finishRun;
    me.handle = lps.pick({
      level,
      status: () => t('substation.lps.how.' + kind),
      lines: (at) => (kind === 'roofc' && me.pts.length ? [[...me.pts, ...(at ? [at] : [])].map((p) => [p[0], p[1]])] : []),
      cancel: () => { if (kind === 'roofc') finishRun(); if (tool === me) tool = null; },
      click: (p) => {
        const here = roof();   // read again: the model may have changed since the tool was started
        if (!here) return;
        if (kind === 'mesh') {
          const face = LPS.faceAt(here.S, p[0], p[1]);
          if (!face) { say(t('substation.lps.noroof'), 'ss-warn'); return; }
          const size = n(opt.mesh, CLASSES[ctx.cls()].mesh) * 1000, runs = LPS.meshOver(here.S, face.loop, size, n(opt.raise, 0.1) * 1000);
          if (!runs.length) { say(t('substation.lps.badmesh'), 'ss-warn'); return; }
          stop();
          change(t('substation.lps.step.mesh'), (data) => { data.level = level; for (const pts of runs) LPS.add(data, { kind: 'roofc', pts }); });
          return;
        }
        const hit = LPS.snap(here.S, p[0], p[1], kind === 'down' ? 600 : 300);
        if (!hit) { say(t('substation.lps.noroof'), 'ss-warn'); return; }
        if (kind === 'rod') {
          const height = n(opt.rodHeight, 1) * 1000;
          if (!(height > 0)) { say(t('substation.lps.badheight'), 'ss-warn'); return; }
          change(t('substation.lps.step.rod'), (data) => { data.level = level; return !!LPS.add(data, { kind: 'rod', pts: [hit.p], height }); });
        } else if (kind === 'down') {
          if (hit.on === 'face') { say(t('substation.lps.atedge'), 'ss-warn'); return; }
          change(t('substation.lps.step.down'), (data, ground) => { data.level = level; return !!LPS.addDown(data, hit.p, ground, footOf()); });
        } else {
          const v = [hit.p[0], hit.p[1], hit.p[2] + n(opt.raise, 0.1) * 1000], last = me.pts[me.pts.length - 1];
          if (last && Math.hypot(v[0] - last[0], v[1] - last[1]) < 150) { finishRun(); return; }
          me.pts.push(v);
        }
      },
    });
    if (!me.handle) { say(t('substation.lps.noplan'), 'ss-warn'); return; }
    tool = me;
  }
  const footOf = () => ({ foot: !!opt.foot, jointHeight: n(opt.jointHeight, 0.5) * 1000, electrode: Math.max(100, n(opt.electrode, 2.5) * 1000) });

  /** The commands that need no pick: they work from the outline of the roof. */
  function round(label, fn) {
    stop();
    const s = state(), r = s && roof();
    const loop = r && LPS.outline(r.S, s.ground);
    if (!loop) { say(t(s ? 'substation.lps.noroof' : 'substation.lps.nomodel'), 'ss-warn'); return; }
    change(label, (data, ground) => fn(data, ground, loop));
  }
  const spaceEvenly = () => round(t('substation.lps.step.down'), (data, ground, loop) => {
    const spacing = n(opt.spacing, 0), count = spacing > 0 ? LPS.countFor(loop, spacing * 1000) : Math.round(n(opt.count, 0));
    if (!(count >= 1 && count <= 100)) { say(t('substation.lps.badcount'), 'ss-warn'); return false; }
    for (const d of data.items.filter((x) => x.kind === 'down')) LPS.remove(data, d.id);
    for (const p of LPS.alongOutline(loop, count)) LPS.addDown(data, p, ground, footOf());
    return true;
  });
  const ring = () => round(t('substation.lps.step.ring'), (data, ground, loop) => {
    data.items = data.items.filter((x) => x.kind !== 'ring');
    return !!LPS.add(data, { kind: 'ring', pts: LPS.ringRound(loop, n(opt.ringOffset, 1) * 1000, ground - n(opt.ringDepth, 0.5) * 1000) });
  });

  // ------------------------------------------------------------------ the sphere
  /** What the sphere is rolled over when the drawn parts are the air terminals: metres, z above the ground. null = use the typed list. */
  function scene() {
    const s = opt.use && state();
    if (!s || !s.data.items.some((x) => x.kind === 'rod' || x.kind === 'roofc')) return null;
    const m = lps.scene(true);
    if (!m) return null;
    const positions = m.positions.map((v, i) => (i % 3 === 2 ? (v - s.ground) / 1000 : v / 1000));
    return { model: { positions, indices: m.indices, name: m.name }, terms: LPS.terminals(s.data, s.ground), data: s.data };
  }
  /** After a check: crosses on the plan (when the person leaves that switch on). */
  function mark(data, contacts) {
    chain = chain.then(() => lps.touches(data, opt.marks ? contacts.map((p) => [p[0] * 1000, p[1] * 1000]) : [])).catch((e) => say(String(e && e.message || e), 'ss-err'));
    return chain;
  }

  // ------------------------------------------------------------------ the table
  function csv() {
    const s = state();
    if (!s) return '';
    const rows = [[t('substation.lps.title')], [t('substation.aid')], [], [t('substation.lps.col.kind'), t('substation.lps.col.count'), t('substation.lps.col.total')]];
    for (const r of LPS.totals(s.data)) rows.push([t('substation.lps.kind.' + r.kind), r.count, r.kind === 'joint' ? '' : r.length.toFixed(3)]);
    rows.push([], [t('substation.lps.col.label'), t('substation.lps.col.kind'), t('substation.col.x'), t('substation.col.y'), t('substation.lps.col.z'), t('substation.lps.col.len')]);
    for (const it of s.data.items) rows.push([it.label, t('substation.lps.kind.' + it.kind), (it.pts[0][0] / 1000).toFixed(3), (it.pts[0][1] / 1000).toFixed(3), (it.pts[0][2] / 1000).toFixed(3), it.kind === 'joint' ? '' : LPS.lengthOf(it).toFixed(3)]);
    return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  // ------------------------------------------------------------------ the section
  const field = (k, kind = 'number') => {
    const path = 'lps.' + k;
    if (kind === 'check') {
      const c = el('input', { type: 'checkbox', className: 'form-check-input', 'data-ss': path, checked: !!opt[k], onchange: (e) => { opt[k] = e.target.checked; keep(); } });
      return tip(el('label', { className: 'ss-check' }, c, el('span', {}, t('substation.f.' + path))), t('substation.tip.' + path));
    }
    return tip(el('label', { className: 'ss-field' }, el('span', {}, t('substation.f.' + path)), el('input', { type: 'number', step: 'any', className: 'form-control form-control-sm', 'data-ss': path, value: opt[k], onchange: (e) => { const v = e.target.value.trim(); opt[k] = v === '' ? '' : Number(v); keep(); } })), t('substation.tip.' + path));
  };
  const cellInput = (name, value, set) => el('input', { type: 'number', step: 'any', className: 'form-control form-control-sm', 'data-ss': name, 'aria-label': name, value: Math.round(value) / 1000, onchange: (e) => { const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(v)) set(v * 1000); } });

  function list(s) {
    if (!s.data.items.length) return el('p', { className: 'ss-note', 'data-ss-lps-empty': '' }, t('substation.lps.empty'));
    const rows = s.data.items.map((it) => {
      const at = (axis) => (it.of ? fx(it.pts[0][axis] / 1000, 2) : cellInput(it.label + (axis ? '.y' : '.x'), it.pts[0][axis], (v) => change(t('substation.lps.step.move'), (data) => LPS.move(data, it.id, axis ? 0 : v - it.pts[0][0], axis ? v - it.pts[0][1] : 0) > 0)));
      const size = it.kind === 'rod' || it.kind === 'electrode'
        ? cellInput(it.label + '.size', it.kind === 'rod' ? it.height : it.length, (v) => change(t('substation.lps.step.move'), (data) => { const x = data.items.find((q) => q.id === it.id); if (!x || !(v > 0)) return false; if (x.kind === 'rod') x.height = v; else x.length = v; return true; }))
        : it.kind === 'joint' ? '' : fx(LPS.lengthOf(it), 2);
      const x = tip(el('button', { type: 'button', className: 'ss-x', 'data-ss-remove': 'lps.' + it.label, onclick: () => change(t('substation.lps.step.remove'), (data) => LPS.remove(data, it.id) > 0) }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' })), t('substation.row.remove'));
      return el('tr', {}, el('td', {}, it.label), el('td', {}, at(0)), el('td', {}, at(1)), el('td', {}, size), el('td', {}, x));
    });
    return el('div', { className: 'ss-scroll' }, el('table', { className: 'ss-table ss-edit', 'data-ss-table': 'lps' },
      el('thead', {}, el('tr', {}, [t('substation.lps.col.label'), t('substation.col.x'), t('substation.col.y'), t('substation.lps.col.len'), ''].map((h) => el('th', {}, h)))), el('tbody', {}, rows)));
  }

  function refresh() {
    if (!box || !box.isConnected || box.hidden) return;
    const s = state();
    const out = box.querySelector('[data-ss-lps-out]');
    if (!out) return;
    if (!s) { fill(out, el('p', { className: 'ss-note ss-warn' }, t('substation.lps.nomodel'))); return; }
    const levelSel = el('select', { className: 'form-select form-select-sm', 'data-ss': 'lps.level', onchange: (e) => { level = e.target.value; if (s.data.items.length) change(t('substation.lps.step.level'), (data) => { data.level = level; }); else refresh(); } }, s.levels.map((l) => el('option', { value: l.guid }, l.name)));
    levelSel.value = s.data.level;
    const ground = el('input', { type: 'number', step: 'any', className: 'form-control form-control-sm', 'data-ss': 'lps.ground', value: Math.round(s.ground) / 1000, onchange: (e) => { const v = e.target.value.trim(); change(t('substation.lps.step.level'), (data) => { data.ground = v === '' || !Number.isFinite(Number(v)) ? null : Number(v) * 1000; }); } });
    const kids = [el('div', { className: 'ss-grid' },
      tip(el('label', { className: 'ss-field' }, el('span', {}, t('substation.f.lps.level')), levelSel), t('substation.tip.lps.level')),
      tip(el('label', { className: 'ss-field' }, el('span', {}, t('substation.f.lps.ground')), ground), t('substation.tip.lps.ground'))), list(s)];
    const totals = LPS.totals(s.data);
    if (totals.length) kids.push(el('h4', {}, t('substation.lps.totals')), el('div', { 'data-ss-lps-totals': '' }, table([t('substation.lps.col.kind'), t('substation.lps.col.count'), t('substation.lps.col.total')], totals.map((r) => [t('substation.lps.kind.' + r.kind), String(r.count), r.kind === 'joint' ? '' : fx(r.length, 2)]))));
    if (s.data.items.some((x) => x.kind === 'down')) {
      const r = roof(), c = r && LPS.downCheck(s.data, LPS.outline(r.S, s.ground), ctx.cls());
      if (c) {
        kids.push(el('p', { className: 'ss-note ' + (c.ok ? 'ss-ok' : 'ss-warn'), 'data-ss-downcheck': c.ok ? 'ok' : 'short' }, t(c.ok ? 'substation.lps.down.ok' : 'substation.lps.down.short', { n: c.n, need: c.need, cls: ctx.cls(), per: fx(c.perimeter, 1), dist: c.dist, gap: fx(c.largest, 1), add: c.add })));
        if (c.long.length) kids.push(el('ul', {}, c.long.slice(0, 12).map((g) => el('li', { className: 'ss-note' }, t('substation.lps.down.gap', { from: g.from, to: g.to, d: fx(g.d, 1), dist: c.dist })))));
        kids.push(el('p', { className: 'ss-note ss-warn' }, t('substation.mark.downMin')));
      }
    }
    fill(out, ...kids);
  }

  function build(body) {
    box = body;
    fill(body, el('p', { className: 'ss-note' }, t('substation.lps.lede')), el('p', { className: 'ss-note ss-warn', 'data-ss-lps-writes': '' }, t('substation.lps.writes')),
      el('h4', {}, t('substation.l.rods')), el('div', { className: 'ss-grid' }, field('rodHeight')),
      el('div', { className: 'ss-row' }, button('lps-rod', t('substation.lps.rod'), 'broadcast-pin', () => start('rod'))),
      el('h4', {}, t('substation.l.conductors')), el('div', { className: 'ss-grid' }, field('raise'), field('mesh')),
      el('div', { className: 'ss-row' }, button('lps-roofc', t('substation.lps.roofc'), 'bezier2', () => start('roofc')),
        button('lps-finish', t('substation.lps.finish'), 'check-lg', () => { if (tool && tool.kind === 'roofc') tool.finish(); stop(); }),
        button('lps-mesh', t('substation.lps.meshbtn'), 'grid-3x3', () => start('mesh'))),
      el('h4', {}, t('substation.lps.downTitle')), field('foot', 'check'), el('div', { className: 'ss-grid' }, field('jointHeight'), field('electrode'), field('count'), field('spacing')),
      el('div', { className: 'ss-row' }, button('lps-down', t('substation.lps.down'), 'arrow-down', () => start('down')), button('lps-space', t('substation.lps.space'), 'distribute-horizontal', spaceEvenly)),
      el('div', { className: 'ss-grid' }, field('ringOffset'), field('ringDepth')),
      el('div', { className: 'ss-row' }, button('lps-ring', t('substation.lps.ring'), 'bounding-box', ring)),
      el('h4', {}, t('substation.lps.checkTitle')), field('use', 'check'), field('marks', 'check'),
      el('div', { className: 'ss-row' }, button('lps-check', t('substation.lps.check'), 'lightning-charge', () => { stop(); chain.then(() => { if (!state()?.data.items.some((x) => x.kind === 'rod' || x.kind === 'roofc')) { say(t('substation.lps.noterm'), 'ss-warn'); return; } opt.use = true; keep(); const c = box.querySelector('[data-ss="lps.use"]'); if (c) c.checked = true; ctx.check(); }); }, 'btn-plot'),
        button('lps-csv', t('substation.file.csv'), 'filetype-csv', () => { const text = csv(); if (!text) { say(t('substation.lps.nomodel'), 'ss-warn'); return; } download('lightning-parts.csv', text, 'text/csv'); say(t('substation.file.reported')); }),
        button('lps-clear', t('substation.lps.clear'), 'eraser', () => { stop(); change(t('substation.lps.step.remove'), (data) => { if (!data.items.length) return false; data.items = []; return true; }); }, 'btn-line btn-danger')),
      el('div', { 'data-ss-lps-out': '' }));
    refresh();
  }
  return { build, refresh, scene, mark, csv, idle: () => chain };
}
