/* SPDX-License-Identifier: Apache-2.0 */
/**
 * frame-analytical-panel.js — the "Analytical model" block of the frame analysis panel (0.14 MW.388): show the model the
 * analysis would use before a run, lock a node where you put it, leave a member out, save the model as JSON. Shown when the
 * host passes `analytical`. Imports only lib/frame; el, words and undo come from frame-panel.js through `ui`.
 *
 *   analyticalPanel(ui) → { blocks() → [nodes], modelChanged(), clear() }
 *   host.analytical = { build() → frame (no solve; { model, moves, leftOut, locks, notes }), show(view), hide(), ifc?: { origin } }
 *   settings kept with the analysis: locks [{ from, at }] (where the model made the node, where it is held), leave [GlobalId]
 */
import { analyticalView, analyticalJson, analyticalText, lockAt, LOCK_TOL } from './frame-analytical.js';

export function analyticalPanel(ui) {
  const { el, t, C, host } = ui;
  const A = host.analytical;
  const L = host.len || null;
  let on = false;
  const form = { node: '', x: '', y: '', z: '' };
  const lenText = (mm) => (L ? L.num(mm) : String(Math.round(mm * 100) / 100));
  const lenParse = (s) => (L ? L.parse(s) : Number(String(s).replace(',', '.')));
  const unit = () => (L ? L.mark() : 'mm');   // i18n-ignore: unit symbol
  const frame = () => { try { return A.build(); } catch { return null; } };

  function draw() {
    if (!on) { A.hide(); return; }
    const f = frame();
    if (!f || !f.model.members.length) { A.hide(); return; }
    A.show(analyticalView(f));
  }
  function setOn(v) { on = v; draw(); ui.rerender(); }

  const edit = (label, fn) => ui.change(label, (x) => { x.locks = x.locks || []; x.leave = x.leave || []; fn(x); });
  /** Hold the node the model makes at `from` at `at` (a lock already on that spot is replaced). */
  function lock(from, at) {
    edit(t('frame.ui.am-undo-lock'), (x) => { x.locks = x.locks.filter((l) => Math.hypot(l.from[0] - from[0], l.from[1] - from[1], l.from[2] - from[2]) > LOCK_TOL); x.locks.push({ from, at }); });
  }
  function free(l) { edit(t('frame.ui.am-undo-free'), (x) => { x.locks = x.locks.filter((q) => q.from.some((v, k) => v !== l.from[k])); }); }
  const pAt = (n) => [n.x, n.y, n.z];

  function nodeForm(f) {
    const nodes = f.model.nodes;
    const cur = nodes.find((n) => n.id === form.node) || nodes[0];
    if (!cur) return null;
    if (form.node !== cur.id) { form.node = cur.id; form.x = lenText(cur.x); form.y = lenText(cur.y); form.z = lenText(cur.z); }
    const fill = () => { const n = nodes.find((q) => q.id === form.node); if (n) { form.x = lenText(n.x); form.y = lenText(n.y); form.z = lenText(n.z); } };
    const inp = (k, label) => ui.field(label + ' (' + unit() + ')', el('input', { type: 'text', inputMode: 'decimal', className: C.input + ' fa-factor', value: form[k], 'data-fa-am-pos': k, onchange: (e) => { form[k] = e.target.value; } }));
    return el('div', { className: 'fa-row' },
      ui.field(t('frame.ui.am-node'), ui.sel(form.node, nodes.slice(0, 5000).map((n) => [n.id, n.id]), (v) => { form.node = v; fill(); ui.rerender(); }, { 'data-fa-am-node': '' })),
      inp('x', 'X'), inp('y', 'Y'), inp('z', 'Z'),
      ui.btn(t('frame.ui.am-lock'), () => {
        const n = nodes.find((q) => q.id === form.node);
        const at = [lenParse(form.x), lenParse(form.y), lenParse(form.z)];
        if (!n || at.some((v) => !Number.isFinite(v))) { host.print(t('frame.ui.load-bad-value')); return; }
        const held = lockAt((f.locks || []).map((l) => ({ from: l.at, at: l.at, orig: l.from })), pAt(n));
        lock(held ? held.orig : pAt(n), at);
      }, { 'data-fa-am-lock': '' }));
  }

  function blocks() {
    const f = frame();
    const out = [ui.head(t('frame.ui.am-h'))];
    out.push(ui.note(t('frame.ui.am-about')));
    out.push(el('label', { className: 'fa-field' }, el('input', { type: 'checkbox', checked: on, 'data-fa-am-show': '', onchange: (e) => setOn(e.target.checked) }), el('span', {}, t('frame.ui.am-show'))));
    if (!f) { out.push(ui.note(t('frame.ui.am-none'))); return [el('section', { className: C.block, 'data-fa-am': '' }, ...out)]; }
    const v = analyticalView(f);
    out.push(ui.note(t('frame.ui.am-counts', { nodes: v.counts.nodes, members: v.counts.members, supports: v.counts.supports, moved: v.counts.moved, locked: v.counts.locked, left: v.counts.leftOut }), { 'data-fa-am-counts': '' }));
    if (f.fromFile) out.push(ui.note(t('frame.ui.am-from-file', { members: v.counts.members, supports: v.counts.supports }), { 'data-fa-am-fromfile': '' }));
    if (v.counts.members && !f.fromFile) out.push(nodeForm(f));
    const ifc = A.ifc ? A.ifc.info() : null;
    if (A.ifc && ifc) {
      if (ifc.has) out.push(ui.note(t('frame.ui.am-in-file', { nodes: ifc.nodes, members: ifc.members, supports: ifc.supports, plates: ifc.plates || 0, cases: ifc.cases || 0, combos: ifc.combos || 0, loads: ifc.loads || 0 }), { 'data-fa-am-infile': '' }));
      if (ifc.has && ifc.leftOut) out.push(ui.note(t('frame.ui.am-file-left-out', { n: ifc.leftOut }), { 'data-fa-am-file-leftout': '' }));
      out.push(el('div', { className: 'fa-row' },
        ui.btn(ifc.has ? t('frame.ui.am-ifc-again') : t('frame.ui.am-ifc'), () => { if (A.ifc.write()) host.print(t('frame.ui.am-ifc-done')); }, { disabled: !v.counts.members || !!f.fromFile, 'data-fa-am-ifc': '' }),
        ifc.has ? ui.btn(t('frame.ui.am-ifc-remove'), () => A.ifc.remove(), { 'data-fa-am-ifc-remove': '' }) : null));
      out.push(ui.note(t('frame.ui.am-ifc-about')));
    }
    const locks = f.locks || [];
    if (locks.length) {
      out.push(ui.table([t('frame.ui.am-col-from'), t('frame.ui.am-col-at'), ''], [], locks.map((l) => el('tr', { 'data-fa-am-lockrow': '' },
        ui.td(l.from.map(lenText).join(', ')), ui.td(l.at.map(lenText).join(', ')),
        el('td', {}, ui.link(t('frame.ui.am-free'), () => free(l), { 'data-fa-am-free': '' }))))));
      out.push(ui.btn(t('frame.ui.am-free-all'), () => edit(t('frame.ui.am-undo-free'), (x) => { x.locks = []; }), { 'data-fa-am-free-all': '' }));
    }
    if (v.moves.length) {
      out.push(ui.table([t('frame.ui.col-member'), t('frame.ui.am-col-end'), t('frame.ui.am-col-moved', { u: unit() })], [3], v.moves.slice(0, 300).map((m) => el('tr', {},
        el('td', {}, ui.link(host.member(m.gid)?.label || m.gid, () => host.select(m.gid))), ui.td(t('frame.ui.am-end-' + m.end)), ui.td(lenText(m.d), true))), { 'data-fa-am-moves': '' }));
    }
    const ids = host.selection();
    out.push(el('div', { className: 'fa-row' },
      ui.btn(t('frame.ui.am-leave'), () => edit(t('frame.ui.am-undo-leave'), (x) => { x.leave = [...new Set([...x.leave, ...ids])]; }), { disabled: !ids.length, 'data-fa-am-leave': '' }),
      ui.btn(t('frame.ui.am-save'), () => {
        if (!v.counts.members) { host.print(t('frame.ui.am-none')); return; }
        host.download(host.fileName() + '-analytical.json', analyticalText(analyticalJson(f, { app: host.analytical.app || '', name: host.fileName() })), 'application/json');
      }, { disabled: !v.counts.members, 'data-fa-am-save': '' })));
    if (v.leftOut.length) {
      out.push(ui.note(t('frame.ui.am-left-out')));
      out.push(ui.table([t('frame.ui.col-member'), ''], [], v.leftOut.map((m) => el('tr', { 'data-fa-am-leftrow': '' },
        el('td', {}, ui.link(m.name, () => host.select(m.gid))),
        el('td', {}, ui.link(t('frame.ui.am-bring-back'), () => edit(t('frame.ui.am-undo-leave'), (x) => { x.leave = x.leave.filter((g) => g !== m.gid); }), { 'data-fa-am-back': '' }))))));
    }
    return [el('section', { className: C.block, 'data-fa-am': '' }, ...out)];
  }
  return { blocks, modelChanged() { if (on) draw(); }, clear() { A.hide(); } };
}
