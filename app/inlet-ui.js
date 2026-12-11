/* SPDX-License-Identifier: Apache-2.0 */
/**
 * inlet-ui.js — street inlets on the structures of a storm network (0.14, MW.430): the Properties block of a structure (kind, on grade or in a sag, sizes, gutter,
 * clogging, where the bypass goes), its results, the inlet table with the spread limit, and the plan marks. The numbers come from inlet.js and hydro.js.
 *
 *   createInlets(ctx, { results, project, units }) → { structureBlock(x), table(n, r), overlay(c2d, S, C, r, n) }
 */
import { t } from './i18n.js';
import { fixed } from './units.js';
import { INLET_DEFAULTS, KINDS, cleanInlet, bypassLoop } from './inlet.js';
import { cleanHydro } from './hydro.js';

export function createInlets(ctx, { results, project: P, units: U }) {
  const { el } = ctx;
  const N = () => P().state.network;
  const lU = () => (U() === 'm' ? 'm' : 'ft'), qU = () => (U() === 'm' ? 'm³/s' : 'cfs');
  const edit = (label, id, fn) => P().change(label, (st) => { const s = st.network.structures.find((q) => q.id === id); if (s) fn(s, st); });
  const set = (id, patch, label) => edit(label || t('in.undo.edit'), id, (s, st) => { s.inlet = cleanInlet({ ...s.inlet, ...patch, gutter: { ...s.inlet.gutter, ...(patch.gutter || {}) } }, st.units); });
  const num = (v, dec, id, fn, ok = (x) => x > 0) => ctx.numInput(fixed(v, dec).replace(/,/g, ''), (s) => { const x = Number(s); if (s === '' || !Number.isFinite(x) || !ok(x)) return false; fn(x); return true; }, { id, width: '5rem' });
  const sel = (id, opts, value, fn) => { const e = el('select', { className: 'cv-select', id }, ...opts.map(([v, w]) => el('option', { value: v }, w))); e.value = value; e.addEventListener('change', () => fn(e.value)); return e; };
  const kindWord = (k) => t('in.kind.' + k);

  function structureBlock(x) {
    const n = N();
    if (!n || n.type === 'sanitary') return [];
    const out = [el('h3', { className: 'cv-h3', 'data-in-head': '' }, t('in.head'))];
    const i = x.inlet;
    out.push(el('div', { className: 'cv-props', 'data-in-kind': '' }, ...ctx.row(t('in.kind'), sel('cv-in-kind', [['', t('in.kind.none')], ...KINDS.map((k) => [k, kindWord(k)])], i ? i.kind : '', (v) => {
      if (!v) { edit(t('in.undo.remove'), x.id, (s) => { delete s.inlet; }); ctx.refresh(); return; }
      edit(t('in.undo.set'), x.id, (s, st) => { s.inlet = cleanInlet({ ...(s.inlet || INLET_DEFAULTS(st.units)), kind: v }, st.units); }); ctx.refresh();
    }), 'cv-in-kind')));
    if (!i) { out.push(el('p', { className: 'cv-note' }, t('in.none.note'))); return out; }
    const g = i.gutter, pct = (v) => fixed(v * 100, 2).replace(/,/g, '');
    const L = (k, label, dec = 2, ok) => ctx.row(label + ' (' + lU() + ')', num(i[k], dec, 'cv-in-' + k, (v) => { set(x.id, { [k]: v }); ctx.refresh(); }, ok), 'cv-in-' + k);
    const rows = [
      ...ctx.row(t('in.loc'), sel('cv-in-loc', [['grade', t('in.loc.grade')], ['sag', t('in.loc.sag')]], i.location, (v) => { set(x.id, { location: v }); ctx.refresh(); }), 'cv-in-loc'),
      ...L('L', t('in.len')),
      ...(i.kind === 'grate' || i.kind === 'combined' ? L('W', t('in.wid')) : []),
      ...(i.kind === 'combined' ? L('Lc', t('in.curblen')) : []),
      ...(i.kind === 'grate' || i.kind === 'combined' ? L('Vo', t('in.vo', { u: lU() }), 2, (v) => v >= 0) : []),
      ...(i.location === 'sag' && (i.kind === 'grate' || i.kind === 'combined') ? ctx.row(t('in.open'), num(i.open, 2, 'cv-in-open', (v) => { set(x.id, { open: v }); ctx.refresh(); }, (v) => v > 0 && v <= 1), 'cv-in-open') : []),
      ...(i.location === 'sag' && i.kind !== 'grate' ? L('h', t('in.height'), 3) : []),
      ...ctx.row(t('in.clog'), num(i.clog * 100, 1, 'cv-in-clog', (v) => { set(x.id, { clog: v / 100 }); ctx.refresh(); }, (v) => v >= 0 && v < 100), 'cv-in-clog'),
      ...ctx.row(t('in.sx'), num(g.Sx * 100, 2, 'cv-in-sx', (v) => { set(x.id, { gutter: { Sx: v / 100 } }); ctx.refresh(); }, (v) => v > 0 && v <= 100), 'cv-in-sx'),
      ...(i.location === 'grade' ? ctx.row(t('in.sl'), num(g.SL * 100, 2, 'cv-in-sl', (v) => { set(x.id, { gutter: { SL: v / 100 } }); ctx.refresh(); }, (v) => v >= 0 && v <= 100), 'cv-in-sl') : []),
      ...ctx.row(t('in.n'), num(g.n, 3, 'cv-in-n', (v) => { set(x.id, { gutter: { n: v } }); ctx.refresh(); }, (v) => v > 0 && v < 0.5), 'cv-in-n'),
      ...ctx.row(t('in.dw') + ' (' + lU() + ')', num(g.W, 2, 'cv-in-dw', (v) => { set(x.id, { gutter: { W: v, a: g.a || (U() === 'm' ? 0.04 : 0.125) } }); ctx.refresh(); }, (v) => v >= 0), 'cv-in-dw'),
      ...ctx.row(t('in.da') + ' (' + lU() + ')', num(g.a, 3, 'cv-in-da', (v) => { set(x.id, { gutter: { a: v, W: g.W || (U() === 'm' ? 0.6 : 2) } }); ctx.refresh(); }, (v) => v >= 0), 'cv-in-da'),
    ];
    const to = sel('cv-in-to', [['', t('in.to.none')], ...n.structures.filter((s) => s.id !== x.id).map((s) => [s.id, s.name])], i.to || '', (v) => {
      const trial = n.structures.map((s) => (s.id === x.id ? { ...s, inlet: { ...s.inlet, to: v || null } } : s));
      if (v && bypassLoop(trial)) { to.value = i.to || ''; ctx.say(t('in.loop.refused', { name: n.structures.find((s) => s.id === v).name })); return; }
      set(x.id, { to: v || null }, t('in.undo.to')); ctx.refresh();
    });
    if (i.location === 'sag') rows.push(...ctx.row(t('in.to'), el('span', {}, t('in.to.sag')), 'cv-in-to-na'));
    else rows.push(...ctx.row(t('in.to'), to, 'cv-in-to'));
    out.push(el('div', { className: 'cv-props', 'data-in-inputs': '' }, ...rows));
    const r = results()?.flows.inlets?.get(x.id);
    if (r) {
      const ru = lU(), q = (v) => fixed(v, 3) + ' ' + qU();
      out.push(el('div', { className: 'cv-props', 'data-in-results': '' },
        ...ctx.row(t('in.r.arr'), q(r.arriving)),
        ...ctx.row(t('in.r.spread'), fixed(r.T, 2) + ' ' + ru), ...ctx.row(t('in.r.depth'), fixed(r.d, 3) + ' ' + ru),
        ...ctx.row(t('in.r.cap'), q(r.captured)), ...ctx.row(t('in.r.byp'), q(r.bypass)), ...ctx.row(t('in.r.eff'), fixed(r.E * 100, 1) + ' %'),
        ...ctx.row(t('in.r.form'), t('in.form.' + r.form.replace('+', '')))));
      if (r.over) out.push(el('div', { className: 'cv-report is-error', 'data-in-over': '' }, t('in.over', { name: x.name })));
    } else if (!(results()?.flows.inlets)) out.push(el('p', { className: 'cv-note' }, t('in.need.catch')));
    out.push(el('p', { className: 'cv-note' }, t('in.method')));
    return out;
  }

  /** The inlet table for the network's results block, with the spread limit. */
  function table(n, r) {
    const list = (n.structures || []).filter((s) => s.inlet);
    if (!list.length) return [];
    const h = cleanHydro(n.hydro, U());
    const lim = ctx.numInput(h.spreadLimit ? fixed(h.spreadLimit, 2).replace(/,/g, '') : '', (s) => {
      const v = String(s).trim(), x = v === '' ? null : Number(v);
      if (x !== null && !(Number.isFinite(x) && x > 0 && x < 1000)) return false;
      P().change(t('in.undo.limit'), (st) => { if (!st.network.hydro) st.network.hydro = cleanHydro(null, st.units); if (x === null) delete st.network.hydro.spreadLimit; else st.network.hydro.spreadLimit = x; });
      ctx.refresh(); return true;
    }, { id: 'cv-in-limit', text: true, width: '6rem' });
    lim.placeholder = t('in.limit.none');
    const res = r?.flows.inlets;
    const out = [el('h3', { className: 'cv-h3', 'data-in-table-head': '' }, t('in.table')),
      el('div', { className: 'cv-props' }, ...ctx.row(t('in.limit') + ' (' + lU() + ')', lim, 'cv-in-limit'))];
    out.push(el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-in-table': '' },
      el('thead', {}, el('tr', {}, ...[t('in.t.struct'), t('in.t.kind'), t('in.r.arr') + ' (' + qU() + ')', t('in.r.spread') + ' (' + lU() + ')', t('in.r.depth') + ' (' + lU() + ')', t('in.r.cap'), t('in.r.byp'), t('in.r.eff'), t('in.t.state')].map((x) => el('th', { scope: 'col' }, x)))),
      el('tbody', {}, ...list.map((s) => {
        const f = res?.get(s.id);
        return el('tr', { className: f?.over ? 'is-warn' : '', 'data-in-row': s.id },
          el('td', {}, el('button', { type: 'button', className: 'cv-linkbtn', onclick: () => ctx.select({ kind: 'structure', id: s.id }) }, s.name)),
          el('td', {}, kindWord(s.inlet.kind) + ', ' + t('in.loc.' + s.inlet.location)),
          ...(f ? [fixed(f.arriving, 3), fixed(f.T, 2), fixed(f.d, 3), fixed(f.captured, 3), fixed(f.bypass, 3), fixed(f.E * 100, 1) + ' %'].map((v) => el('td', { className: 'num' }, v)) : Array(6).fill(0).map(() => el('td', { className: 'num cv-dash' }, '—'))),
          el('td', {}, !f ? '—' : f.over ? t('in.t.over') : t('in.t.ok')));
      })))));
    return out;
  }

  /** Plan marks: an inlet over the spread limit gets a ring and its spread (no kerb line is drawn, so a symbol, not a band). */
  function overlay(c2d, S, C, r, n) {
    const res = r?.flows.inlets;
    if (!res) return;
    for (const [id, f] of res) {
      if (!f.over) continue;
      const s = n.structures.find((x) => x.id === id), q = S(s.x, s.y);
      c2d.save(); c2d.strokeStyle = C.red; c2d.fillStyle = C.red; c2d.lineWidth = 2.5; c2d.setLineDash([5, 3]);
      c2d.beginPath(); c2d.arc(q.x, q.y, 20, 0, Math.PI * 2); c2d.stroke(); c2d.setLineDash([]);
      c2d.font = '600 12px Helvetica, Arial, sans-serif'; c2d.textAlign = 'center'; c2d.fillText('T ' + fixed(f.T, 1) + ' ' + lU(), q.x, q.y - 28);
      c2d.restore();
    }
  }
  return { structureBlock, table, overlay };
}
