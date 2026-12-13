/* SPDX-License-Identifier: Apache-2.0 */
/**
 * merge-ui.js — Merge and clip (0.12, suggestion #2167): the order that says which design object is on top where two overlap,
 * and the clip boundaries that cut objects to a shape. The rules and numbers are surface-merge.js (bin/test-civilcraft-merge.mjs);
 * this file is the panel.
 *
 *   createMerge(ctx) → { command(c) → handled, block() → nodes (the project's Properties), objectBlock(id) → nodes (a pad's,
 *                        a corridor's or a closed design feature line's Properties), objects(), shapes() }
 *   ctx = { root, el, project: () => Project, units: () => 'ft'|'m'|…, numInput, say(msg), refresh(), showProject(), select({ kind, id }) }
 *
 * Surface › More › Merge and clip… (command `surface-merge`, typed MERGE or CLIP) shows the project's Properties and focuses the
 * block `[data-mg-block]`: the objects from the bottom up (`[data-mg-order=<id>]`, `[data-mg-top=<id>]`, `[data-mg-bottom=<id>]`)
 * and the clip boundaries (`[data-mg-clip=<id>]` with `[data-mg-name|shape|mode|target|remove=<id>]`, `[data-mg-result=<id>]`,
 * `[data-mg-problem]`; `[data-mg-add]`). An object's own block: `[data-mg-own=<id>]` with `[data-mg-order=<id>]`, `[data-mg-add-for=<id>]`.
 */

import { t } from './i18n.js';
import { fixed } from './units.js';
import { orderOf, AREA_METHODS } from './surface-merge.js';
import { pointInPolygon } from './geom2d.js';
import { polyArea } from './tin.js';
import * as AD from './apply-draft.js';   // 0.15 FX.1070: drafts and pending changes
import { applyBar } from './apply-draft-ui.js';
import { shapeField } from './shape-pick-ui.js';   // 0.15 FX.1071: pick a shape in the drawing or type its name

export function createMerge(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const areaU = () => (ctx.units() === 'm' ? 'm²' : 'sq ft');   // i18n-ignore: unit abbreviations as the app writes them
  const btn = (text, onclick, data = {}, extra = {}) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick, ...Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])), ...extra }, text);
  const icon = (ic, title, onclick, data = {}, disabled = false) => el('button', { type: 'button', className: 'cv-x btn-icon-cc', 'aria-label': title, title, disabled, onclick, ...Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])) }, el('i', { className: 'bi ' + ic, 'aria-hidden': 'true' }));

  /** The design objects that take an order and a clip: pads, corridors, closed design feature lines; in the order they are graded now. */
  function objects() {
    const s = P().state, out = [];
    for (const e of P().corridorEntries()) out.push({ id: e.key, kind: 'corridor', name: e.main ? e.a.name : e.a.name + ' · ' + (e.c.name || e.key), sel: { kind: 'alignment', id: e.a.id } });
    for (const f of s.features || []) if (f.closed && f.use === 'design') out.push({ id: f.id, kind: 'feature', name: f.name, sel: { kind: 'feature', id: f.id } });
    for (const p of s.pads) if (p.pts.length >= 3) out.push({ id: p.id, kind: 'pad', name: p.name, sel: { kind: 'pad', id: p.id } });
    for (const g of s.featureGroups || []) out.push({ id: g.id, kind: 'group', name: g.name, sel: { kind: 'group', id: g.id } });   // 0.13 FX.777: a feature group is ordered and clipped like a pad
    const at = new Map(out.map((x, i) => [x.id, i]));
    return out.sort((a, b) => orderOf(s.merge, a.id) - orderOf(s.merge, b.id) || at.get(a.id) - at.get(b.id));
  }
  /** The closed outlines a clip can take its shape from. */
  function shapes() {
    const s = P().state;
    return [...(s.features || []).filter((f) => f.closed).map((f) => ({ v: 'feature:' + f.id, name: f.name, label: t('mg.shape.feature', { name: f.name }) })),
      ...(s.parcels || []).map((x) => ({ v: 'parcel:' + x.id, name: x.name, label: t('mg.shape.parcel', { name: x.name }) })),
      ...s.pads.map((x) => ({ v: 'pad:' + x.id, name: x.name, label: t('mg.shape.pad', { name: x.name }) })),
      ...(s.featureGroups || []).map((x) => ({ v: 'group:' + x.id, name: x.name, label: t('mg.shape.group', { name: x.name }) }))];   // 0.13 FX.777
  }
  /** Pass 163 (#2167): do two outlines share any ground? (a vertex of one inside the other, or edges that cross) */
  function ringsTouch(a, b) {
    if (!a || !b || a.length < 3 || b.length < 3) return false;
    if (a.some((q) => pointInPolygon(q.x, q.y, b)) || b.some((q) => pointInPolygon(q.x, q.y, a))) return true;
    const cr = (o, p, q) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
      const p1 = a[i], p2 = a[(i + 1) % a.length], p3 = b[j], p4 = b[(j + 1) % b.length];
      if (cr(p1, p2, p3) * cr(p1, p2, p4) < 0 && cr(p3, p4, p1) * cr(p3, p4, p2) < 0) return true;
    }
    return false;
  }
  /** The outline of a pad or closed design feature line (a corridor has none: null). */
  const ringOfObject = (o) => (o.kind === 'corridor' ? null : P().mergeShape({ kind: o.kind === 'pad' ? 'pad' : o.kind === 'group' ? 'group' : 'feature', id: o.id }));
  /** The shapes a clip for this one object can use (never the object itself), the ones that touch it first. */
  function shapesFor(o) {
    const ring = ringOfObject(o);
    return shapes().filter((x) => x.v !== 'pad:' + o.id && x.v !== 'feature:' + o.id && x.v !== 'group:' + o.id)
      .map((x) => { const [k, i] = x.v.split(':'); const touch = ring ? ringsTouch(ring, P().mergeShape({ kind: k, id: i })) : null; return { ...x, touch }; })
      .sort((a, b) => (b.touch === true) - (a.touch === true));
  }
  let chooser = null;   // { id, shape, mode }: the per-object "Add a clip boundary for this object" chooser that is open
  const tidy = (st) => { const m = st.merge; if (m && !Object.keys(m.order || {}).length && !(m.clips || []).length) delete st.merge; };
  const edit = (label, fn) => P().change(label, (st) => { st.merge ||= { order: {}, clips: [] }; st.merge.order ||= {}; st.merge.clips ||= []; fn(st.merge, st); tidy(st); });
  const setOrder = (id, n) => edit(t('mg.undo.order'), (m) => { if (n === 0) delete m.order[id]; else m.order[id] = n; });

  function orderInput(o) {
    const cur = orderOf(P().state.merge, o.id);
    const inp = ctx.numInput(String(cur), (v) => { const n = Number(v); if (String(v).trim() === '' || !Number.isFinite(n) || Math.abs(n) > 1e6) return false; if (n !== cur) setOrder(o.id, Math.round(n * 1000) / 1000); }, { label: t('mg.order.of', { name: o.name }), width: '4.5rem' });
    inp.dataset.mgOrder = o.id;
    return inp;
  }
  function addClip(target, pick = null) {
    const sh = shapes().filter((x) => !target || x.v !== 'pad:' + target && x.v !== 'feature:' + target && x.v !== 'group:' + target);
    if (!sh.length) { ctx.say(t('mg.clip.noshape')); return; }
    const id = P().nextId('cl');
    chooser = null;
    if (!pick?.shape && !ctx.autoApply?.()) {   // 0.15 FX.1070: a new clip boundary is a draft: no shape taken, nothing cut or computed, until Apply
      edit(t('mg.undo.clip.add'), (m) => { m.clips.push({ id, name: t('mg.clip.default', { n: m.clips.length + 1 }), draft: true, mode: pick?.mode === 'ground' ? 'ground' : 'out', targets: target ? [target] : null, ...(pick?.mode === 'ground' ? { grid: { method: 'idw' } } : {}) }); });
      ctx.say(t('ap.clip.drafted'));
      return;
    }
    const [kind, sid] = (pick?.shape || sh[0].v).split(':');
    edit(t('mg.undo.clip.add'), (m) => { m.clips.push({ id, name: t('mg.clip.default', { n: m.clips.length + 1 }), shape: { kind, id: sid }, mode: pick?.mode === 'in' ? 'in' : pick?.mode === 'ground' ? 'ground' : 'out', targets: target ? [target] : null, ...(pick?.mode === 'ground' ? { grid: { method: 'idw' } } : {}) }); });
    const it = target ? (P().graded().items || []).find((x) => x.id === target) : null;
    ctx.say(target && it && !it.clip?.by?.includes(id) ? t('mg.own.miss') : t('mg.clip.added'));
  }
  /** Pass 163 (#2167): the per-object action asks which shape and what it does, then adds the clip and says what it did. */
  function chooserBox(o) {
    const sh = shapesFor(o);
    if (!sh.length) return el('p', { className: 'cv-report is-error', 'data-mg-choose-none': o.id }, t('mg.clip.noshape'));
    if (!chooser || chooser.id !== o.id || !sh.some((x) => x.v === chooser.shape)) chooser = { id: o.id, shape: sh[0].v, mode: 'out' };
    const shape = el('select', { className: 'cv-select', 'aria-label': t('mg.choose.shape', { name: o.name }), 'data-mg-choose-shape': o.id },
      ...sh.map((x) => el('option', { value: x.v, selected: x.v === chooser.shape }, x.label + (x.touch === true ? ' ' + t('mg.choose.touch') : x.touch === false ? ' ' + t('mg.choose.apart') : ''))));
    shape.addEventListener('change', () => { chooser.shape = shape.value; ctx.refresh(); });
    const mode = el('select', { className: 'cv-select', 'aria-label': t('mg.clip.mode.of', { name: o.name }), 'data-mg-choose-mode': o.id },
      el('option', { value: 'out', selected: chooser.mode !== 'in' }, t('mg.mode.out')), el('option', { value: 'in', selected: chooser.mode === 'in' }, t('mg.mode.in')));
    mode.addEventListener('change', () => { chooser.mode = mode.value; });
    const cur = sh.find((x) => x.v === chooser.shape);
    return el('div', { className: 'cv-tpl-region', 'data-mg-choose': o.id },
      el('p', { className: 'cv-note' }, t('mg.choose.lede', { name: o.name })),
      el('div', { className: 'cv-props' }, el('span', { className: 'k' }, t('mg.clip.l.shape')), shape, el('span', { className: 'k' }, t('mg.clip.l.mode')), mode),
      cur?.touch === false ? el('p', { className: 'cv-note is-warn', 'data-mg-choose-apart': o.id }, t('mg.choose.apart.note')) : '',
      el('div', { className: 'cv-actions' }, btn(t('mg.choose.ok'), () => { chooser.mode = mode.value; chooser.shape = shape.value; addClip(o.id, { ...chooser }); }, { 'mg-choose-ok': o.id }),
        btn(t('mg.choose.cancel'), () => { chooser = null; ctx.refresh(); }, { 'mg-choose-cancel': o.id })));
  }

  /** 0.15 FX.1070: Apply: every draft and pending change that is complete is made in ONE undo step (one rebuild). */
  function applyClips() {
    const ready = (P().state.merge?.clips || []).filter((c) => (c.draft || c.pend) && AD.working(c).shape);
    if (!ready.length) return;
    const ids = new Set(ready.map((c) => c.id)), names = ready.map((c) => AD.working(c).name);
    edit(t('ap.undo.clip'), (m) => { for (const c of m.clips) if (ids.has(c.id)) AD.commit(c); });
    ctx.say(t('ap.applied', { names: names.join(', ') }));
  }
  function discardClips() {
    edit(t('ap.undo.discard'), (m) => { for (const c of m.clips) AD.drop(c); });
    ctx.say(t('ap.discarded'));
  }

  function clipBox(c, i, objs, sh) {
    const upd = (label, fn) => edit(label, (m, st) => { const x = m.clips.find((y) => y.id === c.id); if (x) AD.edit(x, fn, { auto: !!ctx.autoApply?.(), st }); });   // 0.15 FX.1070: a draft in place, a change to an applied one waits on a pending copy
    const raw = c; c = AD.working(c);   // what the panel shows: the pending copy over the applied clip
    const nm = el('input', { type: 'text', className: 'cv-input', value: c.name, maxLength: 80, 'aria-label': t('mg.clip.name', { n: i + 1 }), 'data-mg-name': c.id });
    nm.addEventListener('change', () => edit(t('mg.undo.clip'), (m) => { const x = m.clips.find((y) => y.id === c.id); if (x) { x.name = nm.value.trim().slice(0, 80) || t('mg.clip.default', { n: i + 1 }); if (x.pend) x.pend.name = x.name; } }));   // a new name is never held back
    const cur = c.shape ? c.shape.kind + ':' + c.shape.id : '', gone = !!cur && !sh.some((x) => x.v === cur);
    // 0.15 FX.1071: the list (long lists fill when opened, with a filter box), the crosshair Pick button and a typed name
    const field = shapeField({ el, say: ctx.say, armPick: ctx.armPick, tol: ctx.tol }, { options: gone ? [{ v: cur, name: '', label: t('mg.clip.gone') }, ...sh] : sh, value: cur, aria: t('mg.clip.shape.of', { name: c.name }), key: c.id,
      noneLabel: t('sp.choose'), hit: (v, w) => { const [k, id] = v.split(':'), poly = P().mergeShape({ kind: k, id }); return poly && poly.length >= 3 && pointInPolygon(w.x, w.y, poly) ? Math.abs(polyArea(poly)) : null; },
      onChoose: (v) => upd(t('mg.undo.clip'), (x) => { const [k, id] = v.split(':'); x.shape = { kind: k, id }; }) });
    const shape = field.select; shape.dataset.mgShape = c.id;
    const mode = el('select', { className: 'cv-select', 'aria-label': t('mg.clip.mode.of', { name: c.name }), 'data-mg-mode': c.id },
      el('option', { value: 'out', selected: c.mode !== 'in' && c.mode !== 'ground' }, t('mg.mode.out')), el('option', { value: 'in', selected: c.mode === 'in' }, t('mg.mode.in')),
      el('option', { value: 'ground', selected: c.mode === 'ground' }, t('mg.mode.ground')));
    mode.addEventListener('change', () => upd(t('mg.undo.clip'), (x) => { x.mode = mode.value === 'in' ? 'in' : mode.value === 'ground' ? 'ground' : 'out'; }));
    // 0.13 D9.6: the ground inside this shape built by a method of its own
    const g = c.grid || null, gm = g?.method || '';
    const gsel = el('select', { className: 'cv-select', 'aria-label': t('mg.grid.of', { name: c.name }), 'data-mg-grid': c.id },
      el('option', { value: '', selected: !gm }, t('mg.grid.same')), ...AREA_METHODS.map((k) => el('option', { value: k, selected: k === gm }, t('cv.grid.m.' + k))));
    gsel.addEventListener('change', () => upd(t('mg.undo.grid'), (x) => { if (!gsel.value) delete x.grid; else x.grid = { method: gsel.value }; }));
    const gnum = (key, label, lo, hi, attr) => ctx.numInput(g && Number.isFinite(g[key]) ? String(g[key]) : '', (v) => { const n = Number(v); if (String(v).trim() === '') { upd(t('mg.undo.grid'), (x) => { if (x.grid) delete x.grid[key]; }); return; } if (!Number.isFinite(n) || n < lo || n > hi) return false; upd(t('mg.undo.grid'), (x) => { if (x.grid) x.grid[key] = n; }); }, { label, width: '4.5rem', id: 'cv-mg-' + attr + '-' + c.id });
    const tcur = c.targets?.length === 1 ? c.targets[0] : c.targets ? '*' : '';
    const target = el('select', { className: 'cv-select', 'aria-label': t('mg.clip.target.of', { name: c.name }), 'data-mg-target': c.id },
      el('option', { value: '', selected: tcur === '' }, t('mg.target.all')), ...(tcur === '*' ? [el('option', { value: '*', selected: true }, t('mg.target.some', { n: c.targets.length }))] : []),
      ...objs.map((o) => el('option', { value: o.id, selected: o.id === tcur }, o.name)));
    target.addEventListener('change', () => { if (target.value === '*') return; upd(t('mg.undo.clip'), (x) => { x.targets = target.value ? [target.value] : null; }); });
    const box = el('div', { className: 'cv-tpl-region', 'data-mg-clip': c.id },
      el('div', { className: 'cv-row' }, nm, icon('bi-trash3', t('mg.clip.remove', { name: c.name }), () => edit(t('mg.undo.clip.remove'), (m) => { m.clips = m.clips.filter((y) => y.id !== c.id); }), { 'mg-remove': c.id })),
      el('div', { className: 'cv-sp-block' }, el('span', { className: 'k' }, t('mg.clip.l.shape')), field.node),   // 0.15 FX.1071: the shape control has the full width of the panel
      el('div', { className: 'cv-props' }, el('span', { className: 'k' }, t('mg.clip.l.mode')), mode, el('span', { className: 'k' }, t('mg.clip.l.target')), target,
        el('span', { className: 'k' }, t('mg.clip.l.grid')), gsel,
        ...(gm === 'idw' || gm === 'polyreg' ? [el('span', { className: 'k' }, t('ui.grid.power')), (() => { const i = gnum('power', t('ui.grid.power'), 1, 10, 'power'); i.dataset.mgGridPower = c.id; return i; })()] : []),
        ...(gm === 'abos' ? [el('span', { className: 'k' }, t('ui.grid.q')), (() => { const i = gnum('q', t('ui.grid.q'), 0.01, 100, 'q'); i.dataset.mgGridQ = c.id; return i; })(), el('span', { className: 'k' }, t('ui.grid.acc')), (() => { const i = gnum('acc', t('ui.grid.acc'), 0, 100, 'acc'); i.dataset.mgGridAcc = c.id; return i; })()] : [])));
    if (gm) box.append(el('p', { className: 'cv-note', 'data-mg-grid-note': c.id }, t(P().state.surface.tin ? 'mg.grid.notin' : 'mg.grid.note')));
    const shown = raw.draft ? null : raw;   // what the model computes: the applied clip (a draft has none; a pending change is not in it yet)
    if (!c.shape) return box;   // a draft with no shape yet: the Apply bar says what is missing
    if (gone || !P().mergeShape(c.shape)) box.append(el('p', { className: 'cv-report is-error', 'data-mg-problem': 'noshape' }, t('mg.clip.prob.noshape')));
    else if (shown) {
      if (shown.mode === 'ground') { box.append(el('p', { className: 'cv-note', 'data-mg-result': c.id }, t('mg.mode.ground.note'))); return box; }
      const hit = (P().graded().items || []).filter((it) => it.clip?.by?.includes(c.id));
      const txt = hit.length ? hit.map((it) => (it.clip.after > 0 ? t('mg.clip.res.item', { name: it.name, a: fixed(it.clip.before - it.clip.after, 1), left: fixed(it.clip.after, 1), u: areaU() }) : t('mg.clip.res.all', { name: it.name }))).join(' ') : t('mg.clip.res.none');
      box.append(el('p', { className: 'cv-note', 'data-mg-result': c.id }, txt));
    }
    return box;
  }

  /** The project's Properties: every object's order and every clip boundary. */
  function block() {
    const s = P().state, objs = objects(), clips = s.merge?.clips || [];
    if (!objs.length && !clips.length && !shapes().length) return [];   // 0.13 D9.6: a ground area needs only a shape
    const out = [el('h3', { className: 'cv-h3', id: 'cv-mg-head', tabIndex: -1, 'data-mg-block': '' }, t('mg.head')), el('p', { className: 'cv-note' }, t('mg.lede'))];
    if (objs.length) {
      const hi = Math.max(0, ...objs.map((o) => orderOf(s.merge, o.id))), lo = Math.min(0, ...objs.map((o) => orderOf(s.merge, o.id)));
      out.push(el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-mg-orders': '' },
        el('thead', {}, el('tr', {}, ...['mg.col.object', 'mg.col.kind', 'mg.col.order', ''].map((k) => el('th', { scope: 'col' }, k ? t(k) : '')))),
        el('tbody', {}, ...objs.map((o, i) => el('tr', { 'data-mg-row': o.id },
          el('td', {}, el('button', { type: 'button', className: 'cv-linkbtn', onclick: () => ctx.select(o.sel) }, o.name), i === objs.length - 1 && objs.length > 1 ? el('span', { className: 'cv-unit' }, ' ' + t('mg.ontop')) : ''),
          el('td', {}, t('mg.kind.' + o.kind)), el('td', {}, orderInput(o)),
          el('td', { className: 'cv-rowbtns' },
            icon('bi-chevron-bar-up', t('mg.top', { name: o.name }), () => setOrder(o.id, hi + 1), { 'mg-top': o.id }, i === objs.length - 1),
            icon('bi-chevron-bar-down', t('mg.bottom', { name: o.name }), () => setOrder(o.id, lo - 1), { 'mg-bottom': o.id }, i === 0))))))));
      out.push(el('p', { className: 'cv-note' }, t('mg.order.note')));
    }
    out.push(el('h4', { className: 'cv-h4' }, t('mg.clips.head')));
    if (!clips.length) out.push(el('p', { className: 'cv-note', 'data-mg-none': '' }, t('mg.clips.none')));
    const sh = shapes();
    clips.forEach((c, i) => out.push(clipBox(c, i, objs, sh)));
    out.push(...applyBar({ el, autoApply: ctx.autoApply || (() => false) }, { items: clips, key: 'clips', missing: (c) => (AD.working(c).shape ? [] : [t('ap.miss.shape')]), apply: applyClips, discard: discardClips }));   // 0.15 FX.1070: Apply sits above Add a clip boundary
    out.push(el('div', { className: 'cv-actions' }, btn(t('mg.clip.add'), () => addClip(null), { 'mg-add': '' }), btn(t('mg.area.add'), () => addClip(null, { mode: 'ground' }), { 'mg-add-area': '' })));
    return out;
  }

  /** One object's Properties: its order and the clip boundaries that cut it. */
  function objectBlock(id) {
    const s = P().state, o = objects().find((x) => x.id === id);
    if (!o) return [];
    const mine = (P().mergeApplied()?.clips || []).filter((c) => !c.targets || c.targets.includes(id));   // 0.15 FX.1070: a draft cuts nothing
    const it = (P().graded().items || []).find((x) => x.id === id);
    const out = [el('h3', { className: 'cv-h3', 'data-mg-own': id }, t('mg.head')),
      el('div', { className: 'cv-props' }, el('span', { className: 'k' }, t('mg.col.order')), el('div', { className: 'cv-row' }, orderInput(o), el('span', { className: 'cv-unit' }, t('mg.order.hint'))))];
    if (it?.shown && !it.clip) out.push(el('p', { className: 'cv-note', 'data-mg-under': '' }, t('mg.own.under')));
    if (mine.length) out.push(el('p', { className: 'cv-note', 'data-mg-own-clips': '' }, t('mg.own.clips', { names: mine.map((c) => c.name).join(', ') }) + (it?.clip ? ' ' + (it.clip.after > 0 ? t('mg.own.left', { a: fixed(it.clip.before - it.clip.after, 1), left: fixed(it.clip.after, 1), u: areaU() }) : t('mg.own.gone')) : '')));
    if (chooser?.id === id) out.push(chooserBox(o));
    const tb = ctx.terrainBlock?.(o.kind, o.id) || [];   // 0.13 FX.778: make a terrain from this object / its terrain
    out.push(el('div', { className: 'cv-actions' }, btn(t('mg.own.add'), () => { if (chooser?.id === id) chooser = null; else chooser = { id, shape: null, mode: 'out' }; ctx.refresh(); }, { 'mg-add-for': id }, { 'aria-expanded': String(chooser?.id === id) }), btn(t('mg.own.all'), () => command('surface-merge'), { 'mg-open': '' })));
    out.push(...tb);
    return out;
  }

  function command(c) {
    if (c !== 'surface-merge') return false;
    ctx.showProject();
    requestAnimationFrame(() => { const h = ctx.root.querySelector('[data-mg-block]'); if (h) { h.scrollIntoView({ block: 'start' }); h.focus(); } else ctx.say(t('mg.none')); });
    return true;
  }
  return { command, block, objectBlock, objects, shapes };
}
