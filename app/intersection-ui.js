/* SPDX-License-Identifier: Apache-2.0 */
/**
 * intersection-ui.js — the Intersection grading panel (0.17 round 2: new gradings are plain feature groups marked ixg, of feature lines only;
 * corridors made before stay as they are, marked ix), curve returns in the plan, Properties and profile, and the Curve return tool (0.17, s-3311).
 * The objects are curve-return.js and intersection-corridor.js; every change here is one undo step through project.change. What builds an
 * intersection from two roads is the Intersections add-on: this panel works on what is in the drawing, with or without it.
 *
 *   createIntersections(ctx) → { command(c) → handled ('intersection-corridors', 'curve-return'), open(id?), close(), adopt({ oaUi, fgUi }),
 *                                sceneAlignments(), pick(w, tol) → sel | null, grip(sel) → grip | null, overlay(c2d, toScreen, C, sel) }
 *   ctx = { root, el, project, units, say, select, command, fit, refocus, planEl, relayout, selection(), armPick(label, cb, extra), endPick, tol(),
 *           makeTerrain(kind, id), addTemplate(g) , showProfile(on, id), featureBlock(f), numInput? }
 *   adopt: a curve return is selected as { kind: 'offalign', id: 'rt…' }, like an offset alignment, so Properties, Delete, the profile view and the Project
 *   browser need no second set of rules; an intersection corridor's row in the Feature groups list opens this panel.
 *
 * Panel `[data-ix-panel]`: one `<details data-ix="<id>">` per corridor: `[data-ix-name]`, `[data-ix-on]`, members `[data-ix-member]`, `[data-ix-add]`,
 * `[data-ix-hole]`, `[data-ix-template]`, `[data-ix-clip]`, `[data-ix-terrain]`, `[data-ix-zoom]`, `[data-ix-del]`; `[data-ix-new]`, `[data-ix-curve]`.
 */
import { cleanFeature } from './featureline.js';
import { t } from './i18n.js';
import { fixed, formatStation, parseStation } from './units.js';
import { floatPanel } from './float-panel.js';
import { styleControls } from './element-styles-ui.js';
import { buildCurveReturn, cleanCurveReturn, legOf, withProfilePoint } from './curve-return.js';

export function createIntersections(ctx) {
  const { el } = ctx, P = () => ctx.project(), U = () => (P().state.units === 'm' ? 'm' : 'ft');
  let dlg = null, fp = null, off = null, heard = null;
  const openIds = new Set();
  const groups = () => (P().state.featureGroups || []).filter((g) => g.ix || g.ixg);   // ix: an intersection corridor of an earlier build; ixg: a feature group graded here
  const groupOf = (id) => groups().find((g) => g.id === id) || null;
  const find = (id) => (P().state.curveReturns || []).find((r) => r.id === id) || null;
  const edit = (id, label, fn) => P().change(label, (s) => { const g = (s.featureGroups || []).find((x) => x.id === id); if (g) fn(g, s); });
  const editRt = (id, fn) => P().change(t('cret.undo.edit'), (s) => { const r = (s.curveReturns || []).find((x) => x.id === id); if (r) fn(r, s); });
  const btn = (label, run, data = {}, icon = '', cls = '') => { const b = el('button', { type: 'button', className: 'btn-line btn-xs-cc' + (cls ? ' ' + cls : ''), onclick: run }, icon ? el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }) : '', icon ? ' ' : '', label); for (const [k, v] of Object.entries(data)) b.setAttribute('data-' + k, v); return b; };
  const lineName = (id) => { const s = P().state; return ([...(s.offsetAlignments || []), ...(s.curveReturns || []), ...s.alignments, ...(s.features || [])].find((x) => x.id === id) || {}).name || '?'; };
  const boundsOf = (pts) => { const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y), pad = Math.max(1, (Math.max(...xs) - Math.min(...xs)) * 0.1); return { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad }; };
  const num = (label, value, set, data = {}) => {
    const i = el('input', { type: 'text', className: 'cv-input', inputMode: 'decimal', value: String(Math.round(value * 1e4) / 1e4), 'aria-label': label });
    for (const [k, v] of Object.entries(data)) i.setAttribute('data-' + k, v);
    i.addEventListener('change', () => { const v = Number(String(i.value).replace(',', '.')); if (!i.value.trim() || !Number.isFinite(v)) { i.setAttribute('aria-invalid', 'true'); ctx.say(t('cret.err.number', { what: label })); return; } i.removeAttribute('aria-invalid'); set(v); });
    return i;
  };
  const row = (label, node) => el('label', { className: 'cv-props' }, el('span', { className: 'k' }, label), node);

  // ------------------------------------------------------------------ curve returns
  const usable = () => { const s = P().state; return [...(s.offsetAlignments || []).filter((o) => o.on !== false), ...s.alignments]; };
  function nearest(w, tol, skip = null) {
    let best = null, d = tol;
    for (const o of usable()) { if (o.id === skip) continue; const r = P().lineRef(o.id), k = r?.ok && r.al.stationOffset(w.x, w.y); if (k && Math.abs(k.off) < d) { d = Math.abs(k.off); best = o.id; } }
    return best;
  }
  /** A return between two lines, in the corner the two clicks are in. */
  function makeReturn(a, wa, b, wb, r) {
    const A = P().lineRef(a, { full: true }), B = P().lineRef(b, { full: true }), side = (L, w) => ((L.al.stationOffset(w.x, w.y)?.off ?? 0) < 0 ? 'L' : 'R');
    const rec = cleanCurveReturn({ name: t('cret.name.n', { n: (P().state.curveReturns || []).length + 1 }), a, sa: side(A, wb), b, sb: side(B, wa), kind: 1, r: [r], near: { x: (wa.x + wb.x) / 2, y: (wa.y + wb.y) / 2 } });
    const c = rec && buildCurveReturn(rec, legOf(A), legOf(B));
    if (!c?.ok) { ctx.say(c ? c.errors[0] : t('cret.err.line')); return null; }
    let id = null;
    P().change(t('cret.undo.add'), (s) => { id = P().nextId('rt'); (s.curveReturns ||= []).push({ ...rec, id }); });
    ctx.select({ kind: 'offalign', id });
    ctx.say(t('cret.added', { name: rec.name }));
    return id;
  }
  function startReturn() {
    if (usable().length < 2) { ctx.say(t('cret.need')); return true; }
    ctx.armPick(t('cret.pick.a'), (w) => {
      const a = nearest(w, ctx.tol());
      if (!a) { ctx.say(t('cret.pick.none')); return; }
      setTimeout(() => ctx.armPick(t('cret.pick.b', { name: lineName(a) }), (q) => { const b = nearest(q, ctx.tol(), a); if (!b) { ctx.say(t('cret.pick.none')); return; } makeReturn(a, w, b, q, U() === 'm' ? 8 : 25); }), 0);
    });
    return true;
  }
  /** A line across, ruled at both ends: two clicks, each on an offset alignment, a curve return or an alignment. It keeps those stations when the lines move.
   *  A line with no elevation at the click is refused by name, as Create longitudinal feature refuses it: that end would stand at 0. An intersection
   *  that is horizontal only (plan) takes it: it has no surface, and its lines get their elevations when its roads have profiles. */
  function startAcross(gid) {
    const level = (e) => { if (groupOf(gid)?.plan || P().pointOn(e.on, e.at).z !== null) return true; ctx.say(t('ix.across.noz', { name: lineName(e.on) })); return false; };
    const spot = (w, skip) => {
      let best = null, d = ctx.tol();
      for (const o of [...usable(), ...(P().state.curveReturns || [])]) { if (o.id === skip) continue; const q = P().lineRef(o.id), k = q?.ok && q.al.stationOffset(w.x, w.y); if (k && Math.abs(k.off) < d) { d = Math.abs(k.off); best = { on: o.id, at: { sta: k.sta } }; } }
      return best && P().pointOn(best.on, best.at) ? best : null;
    };
    ctx.armPick(t('ix.across.a'), (w) => {
      const a = spot(w, null);
      if (!a) { ctx.say(t('cret.pick.none')); return; }
      if (!level(a)) return;
      setTimeout(() => ctx.armPick(t('ix.across.b', { name: lineName(a.on) }), (v) => {
        const b = spot(v, a.on);
        if (!b) { ctx.say(t('cret.pick.none')); return; }
        if (![a, b].every(level)) return;   // the first one again: its profile can be undone between the clicks
        const pts = [a, b].map((e) => { const q = P().pointOn(e.on, e.at); return { x: q.x, y: q.y, z: q.z ?? 0 }; }); let id = null;
        P().change(t('ix.across.undo'), (s) => {
          id = P().nextId('f'); const g = s.featureGroups.find((x) => x.id === gid);
          s.features.push(cleanFeature({ id, name: t('ix.across.name', { n: s.features.filter((f) => f.ruled).length + 1 }), closed: false, use: 'off', construction: true, ruled: { a, b }, pts }));
          g?.members.push({ kind: 'line', id });
        });
        ctx.select({ kind: 'feature', id }); ctx.say(t('ix.across.added', { name: lineName(id) }));
      }), 0);
    });
  }
  function removeReturn(id) {
    P().change(t('cret.undo.del'), (s) => {
      s.curveReturns = (s.curveReturns || []).filter((r) => r.id !== id); if (!s.curveReturns.length) delete s.curveReturns;
      for (const g of s.featureGroups || []) if (g.ix) g.members = g.members.filter((m) => m.id !== id);
      if (s.featureTemplates) s.featureTemplates = s.featureTemplates.filter((f) => f.line !== id);
    });
  }
  function zoomLine(id) { const r = P().lineRef(id); if (r?.al) ctx.fit(boundsOf(r.al.polyline(Infinity, Math.PI / 60))); }
  function profileData(id) {
    const rec = find(id), c = rec && P().curveReturn(rec);
    if (!c?.ok) return null;
    return { rec, o: { ...c, elevationAt: c.z, parentStationOf: (s) => s, slopeAtParent: () => null }, al: c.al, profile: c.profile, pvis: c.pvis };   // read as an offset alignment is (profile-ui.js)
  }
  const corridorLinks = (id) => { const L = groups().filter((g) => g.members.some((m) => m.id === id)); return L.length ? [el('div', { className: 'cv-actions' }, ...L.map((g) => btn(t('ix.open.named', { name: g.name }), () => open(g.id), { 'ix-open': g.id }, 'bi-list-nested')))] : []; };
  function props(sel) {
    const rec = find(sel.id);
    if (!rec) return null;
    const c = P().curveReturn(rec), u = U(), kinds = el('select', { className: 'cv-select', 'data-rt-kind': rec.id }, ...[1, 2, 3].map((k) => el('option', { value: String(k), selected: rec.kind === k }, t('cret.kind.' + k))));
    kinds.addEventListener('change', () => editRt(rec.id, (r) => {
      const k = Number(kinds.value), R = r.kind === 1 ? r.r[0] : r.r[1], F = r.kind === 1 ? R * 3 : r.r[0], o = r.o?.[0] ?? (u === 'm' ? 1 : 3);
      r.kind = k; r.r = k === 1 ? [R] : k === 2 ? [F, R] : [F, R, r.r[2] ?? F]; if (k === 1) delete r.o; else r.o = k === 2 ? [o] : [o, r.o?.[1] ?? o];
    }));
    const free = rec.kind === 0;   // a path of its own: its shape and profile come from the tool that drew it
    const names = free ? [] : rec.kind === 1 ? ['cret.r'] : rec.kind === 2 ? ['cret.r.flat', 'cret.r'] : ['cret.r.first', 'cret.r', 'cret.r.last'];
    const nm = el('input', { type: 'text', className: 'cv-input', value: rec.name, maxLength: 120 });
    nm.addEventListener('change', () => editRt(rec.id, (r) => { r.name = nm.value.trim().slice(0, 120) || r.name; }));
    const out = [el('p', { className: 'cv-note', 'data-rt-props': rec.id }, free ? t('cret.path') : t('cret.between', { a: lineName(rec.a), b: lineName(rec.b) })), row(t('cret.name'), nm), free ? '' : row(t('cret.kind'), kinds),
      ...names.map((k, i) => row(t(k), num(t(k), rec.r[i], (v) => editRt(rec.id, (r) => { if (v > 0) r.r[i] = v; }), { 'rt-r': String(i) }))),
      ...(rec.o || []).map((v, i) => row(t(rec.kind === 2 ? 'cret.o' : 'cret.o.' + i), num(t('cret.o'), v, (x) => editRt(rec.id, (r) => { if (x > 0) r.o[i] = x; }), { 'rt-o': String(i) })))];
    if (!c.ok) out.push(el('p', { className: 'cv-warn', role: 'alert', 'data-rt-problem': '' }, c.errors[0]));
    if (c.al) {   // also when only its profile does not fit: its points stay here to be put right
      out.push(el('p', { className: 'cv-note', 'data-rt-facts': '' }, t('cret.facts', { len: fixed(c.length, u === 'm' ? 3 : 2), u, turn: fixed((c.facts.turn * 180) / Math.PI, 2), z0: c.ends.a.z === null ? '-' : fixed(c.ends.a.z, u === 'm' ? 3 : 2), z1: c.ends.b.z === null ? '-' : fixed(c.ends.b.z, u === 'm' ? 3 : 2) })));
      out.push(...c.notes.map((n) => el('p', { className: 'cv-note' }, n)));
      if ((c.profile || !c.ok) && !free) {   // the profile: automatic until the person enters points; the ends stay on the two lines
        const own = (rec.vt || []).length > 0, inner = c.pvis.slice(1, -1);
        out.push(el('h3', { className: 'cv-h3' }, t('cret.profile')), el('p', { className: 'cv-note' }, t(own ? 'cret.profile.own' : 'cret.profile.auto')));
        const write = (fn) => editRt(rec.id, (r) => { const v = r.vt?.length ? r.vt.map((q) => ({ ...q })) : inner.map((q) => ({ sta: q.sta, z: q.z, ...(q.L ? { L: Math.floor(q.L * 1000) / 1000 } : {}) })); fn(v); r.vt = v.sort((a, b) => a.sta - b.sta); if (!r.vt.length) delete r.vt; });
        const rows = own ? rec.vt : inner;
        if (rows.length) out.push(el('table', { className: 'cv-table', 'data-rt-vt': '' }, el('thead', {}, el('tr', {}, ...['cret.vt.sta', 'cret.vt.z', 'cret.vt.L', ''].map((k) => el('th', {}, k ? t(k) : '')))),
          el('tbody', {}, ...rows.map((q, i) => { const s = el('input', { type: 'text', className: 'cv-input', value: formatStation(q.sta, u), 'aria-label': t('cret.vt.sta') }); s.addEventListener('change', () => { const v = parseStation(s.value, u); if (v !== null) write((L) => { L[i].sta = v; }); });
            return el('tr', {}, el('td', {}, s), el('td', {}, num(t('cret.vt.z'), q.z, (v) => write((L) => { L[i].z = v; }))), el('td', {}, num(t('cret.vt.L'), q.L || 0, (v) => write((L) => { if (v > 0) L[i].L = v; else delete L[i].L; }))), el('td', {}, el('button', { type: 'button', className: 'btn-icon-cc', 'aria-label': t('cret.vt.del'), onclick: () => write((L) => { L.splice(i, 1); }) }, el('i', { className: 'bi bi-trash3', 'aria-hidden': 'true' })))); }))));
        out.push(el('div', { className: 'cv-actions' }, btn(t('cret.vt.add'), () => write((L) => { L.splice(0, L.length, ...withProfilePoint(L, c)); }), { 'rt-vt-add': '' }), ...(own ? [btn(t('cret.vt.auto'), () => editRt(rec.id, (r) => { delete r.vt; }), { 'rt-vt-auto': '' })] : [])));
      }
    }
    out.push(row(t('oa.stroke', { u }), (() => { const i = el('input', { type: 'text', className: 'cv-input', inputMode: 'decimal', value: rec.stroke ? String(rec.stroke) : '', 'aria-label': t('oa.stroke', { u }), 'data-rt-stroke': rec.id });
      i.addEventListener('change', () => { const v = Number(String(i.value).replace(',', '.')); editRt(rec.id, (r) => { if (i.value.trim() && v >= 0.05) r.stroke = v; else delete r.stroke; }); }); return i; })()), el('p', { className: 'cv-note' }, t('oa.stroke.note')));
    const st = el('input', { type: 'checkbox', checked: rec.stn === true }); st.addEventListener('change', () => editRt(rec.id, (r) => { if (st.checked) r.stn = true; else delete r.stn; }));
    out.push(el('label', { className: 'cv-check' }, st, ' ', t('cret.stn')), styleControls(el, P().state, rec, [{ key: 'es', label: t('es.field'), types: ['Curve returns'] }], (label, fn) => P().change(label, (s) => { const r = s.curveReturns.find((x) => x.id === rec.id); if (r) fn(r); }), 'rt-es'));
    out.push(el('div', { className: 'cv-actions' }, btn(t('oa.profile.open'), () => ctx.showProfile?.(true, rec.id), { 'rt-profile': '' }, 'bi-graph-up'), btn(t('oa.zoom'), () => zoomLine(rec.id), {}, 'bi-zoom-in'), btn(t('oa.delete', { name: rec.name }), () => { removeReturn(rec.id); ctx.select(null); }, { 'rt-del': '' }, 'bi-trash3')));
    out.push(...corridorLinks(rec.id));
    const f = P().lineAsFeature(rec.id); if (f && ctx.featureBlock) out.push(...ctx.featureBlock(f));
    return out.flat().filter(Boolean);
  }
  /** The middle of the tight curve is a grip: it sets the radius so that the curve passes under the pointer. */
  function grip(sel) {
    const rec = sel?.kind === 'offalign' && /^rt/.test(sel.id) ? find(sel.id) : null, c = rec && P().curveReturn(rec);
    if (!c?.ok || rec.kind === 0) return null;
    const i = rec.kind === 1 ? 0 : 1, e = c.al.elements[i], m = c.al.pointAt(e.sta + e.len / 2);
    return { list: [{ x: m.x, y: m.y }], label: t('cret.undo.radius'), get: () => null, apply: (_, x, y) => {
      const a = P().lineRef(rec.a, { full: true }), b = P().lineRef(rec.b, { full: true }), A = legOf(a), B = legOf(b), R0 = rec.r[i];
      const at = (r) => { const q = { ...rec, r: rec.r.map((v, j) => (j === i ? r : Math.max(v, r * 1.01))) }, k = buildCurveReturn(q, A, B); if (!k.ok) return null; const g = k.al.elements[i], p = k.al.pointAt(g.sta + g.len / 2); return { q, d: Math.hypot(p.x - x, p.y - y) }; };
      let best = null;
      const look = (r) => { const v = r > 0 ? at(r) : null; if (v && (!best || v.d < best.d)) best = { ...v, r }; };
      for (let k = -40; k <= 40; k++) look(R0 * 1.12 ** k);
      if (!best) { ctx.say(t('cret.err.radius', { r: R0 })); return; }
      for (let step = best.r * 0.06; step > 1e-3; step /= 2) { look(best.r - step); look(best.r + step); }
      const r = Math.max(0.01, Math.round(best.r * (U() === 'm' ? 20 : 4)) / (U() === 'm' ? 20 : 4));   // 0.05 m or a quarter foot
      P().change(t('cret.undo.radius'), (s) => { const z = s.curveReturns.find((q) => q.id === rec.id); if (z) z.r = z.r.map((v, j) => (j === i ? r : Math.max(v, r * 1.01))); });
      ctx.say(t('cret.radius.now', { r, u: U() }));
    } };
  }
  const sceneAlignments = () => P().curveReturns().filter((x) => x.rec.on !== false && x.cr.al).map((x) => ({ name: x.rec.name, alignment: x.cr.al, pis: [], id: x.rec.id, offset: true, curve: true, stations: x.rec.stn === true, quiet: groups().some((g) => g.members.some((m) => m.id === x.rec.id)), st: { name: x.rec.es || '', existing: !!x.rec.existing } }));
  function pick(w, tol) {
    let best = null, d = tol;
    const near = (id, al) => { const k = al.stationOffset(w.x, w.y); if (!k) return; const q = al.pointAt(Math.min(al.end, Math.max(al.start, k.sta))), v = Math.hypot(q.x - w.x, q.y - w.y); if (v < d) { d = v; best = { kind: 'offalign', id }; } };
    for (const { rec, cr } of P().curveReturns()) if (rec.on !== false && cr.al) near(rec.id, cr.al);
    for (const o of P().state.offsetAlignments || []) if (o.on !== false) { const r = P().lineRef(o.id); if (r?.ok) near(o.id, r.al); }
    return best;
  }
  /** While the panel is open, each corridor opened in it shows its edge and triangles as they stand (as a feature group does). */
  function drawOpen(c2d, toScreen, C) {
    for (const g of groups()) {
      if (!openIds.has(g.id) || g.plan) continue;
      const B = P().groupBuilt(g);
      if (!B.surface || B.stats.triangles > 20000) continue;
      c2d.save(); c2d.strokeStyle = C.action; c2d.globalAlpha = 0.28; c2d.lineWidth = 1; c2d.beginPath();
      for (const tr of B.surface.triangles()) { const a = toScreen(tr[0], tr[1]), b = toScreen(tr[3], tr[4]), c = toScreen(tr[6], tr[7]); c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); c2d.lineTo(c.x, c.y); c2d.lineTo(a.x, a.y); }
      c2d.stroke(); c2d.globalAlpha = 1;
      if (B.outer) { c2d.lineWidth = 2.5; c2d.beginPath(); B.outer.forEach((p, i) => { const q = toScreen(p.x, p.y); if (i) c2d.lineTo(q.x, q.y); else c2d.moveTo(q.x, q.y); }); c2d.closePath(); c2d.stroke(); }
      c2d.restore();
    }
  }
  function overlay(c2d, toScreen, C, sel) {
    if (dlg && heard !== P()) { listen(); render(); }
    if (dlg) drawOpen(c2d, toScreen, C);
    const id = sel?.kind === 'offalign' ? sel.id : null, r = id && P().lineRef(id);
    if (!r?.al) return;
    c2d.save(); c2d.strokeStyle = C.action; c2d.lineWidth = 2.5; c2d.globalAlpha = 0.75; c2d.beginPath();
    r.al.polyline(Infinity, Math.PI / 90).forEach((p, i) => { const q = toScreen(p.x, p.y); if (i) c2d.lineTo(q.x, q.y); else c2d.moveTo(q.x, q.y); }); c2d.stroke();
    const g = grip(sel); if (g) { const q = toScreen(g.list[0].x, g.list[0].y); c2d.globalAlpha = 1; c2d.fillStyle = C.action; c2d.fillRect(q.x - 4, q.y - 4, 8, 8); }
    c2d.restore();
  }

  // ------------------------------------------------------------------ the panel
  function create() {
    let id = null;
    P().change(t('ix.undo.new'), (s) => { id = P().nextId('fg'); (s.featureGroups ||= []).push({ id, name: t('ix.name.n', { n: groups().length + 1 }), on: true, ixg: true, members: [], boundary: null }); });
    openIds.add(id); render(); return id;
  }
  function remove(g) {
    P().change(t('ix.undo.del'), (s) => {
      s.featureGroups = s.featureGroups.filter((x) => x.id !== g.id); if (!s.featureGroups.length) delete s.featureGroups;
      if (s.merge?.clips) s.merge.clips = s.merge.clips.filter((c) => !(c.shape?.kind === 'group' && c.shape.id === g.id));
      if (s.terrainTemplates) s.terrainTemplates = s.terrainTemplates.filter((x) => !(x.clip?.kind === 'group' && x.clip.id === g.id));
    });
    ctx.say(t('ix.deleted', { name: g.name }));
  }
  function clipRoads(g) {
    const s = P().state, lines = new Set(g.members.map((m) => m.id)), made = (id) => (s.features || []).find((f) => f.id === id)?.src?.id;
    for (const id of [...lines]) { let from = made(id); if (from && /^rt/.test(from)) { const rt = (s.curveReturns || []).find((r) => r.id === from); if (rt) { lines.add(rt.a); lines.add(rt.b); } } else if (from) lines.add(from); }   // a made line knows its source: that is its road
    const roads = new Set([...lines].map((id) => (/^oa/.test(id) ? (s.offsetAlignments || []).find((o) => o.id === id)?.parent : id)));
    const targets = s.alignments.filter((a) => roads.has(a.id)).flatMap((a) => [...(a.corridor?.on ? [a.id] : []), ...(a.corridors || []).filter((c) => c.on !== false && c.id).map((c) => c.id)]);
    if (!targets.length) { ctx.say(t('ix.clip.none')); return; }
    P().change(t('ix.undo.clip'), (st) => { const m = (st.merge ||= { order: {}, clips: [] }), have = (m.clips ||= []).find((c) => c.shape?.kind === 'group' && c.shape.id === g.id && c.mode === 'out' && c.targets); if (have) have.targets = [...new Set([...have.targets, ...targets])]; else m.clips.push({ id: P().nextId('cl'), name: g.name, shape: { kind: 'group', id: g.id }, mode: 'out', targets }); });
    ctx.say(t('ix.clip.done', { n: targets.length }));
  }
  function zoom(g) { const X = P().ixParts(g), pts = X.extra.flatMap((f) => f.pts); if (pts.length) ctx.fit(boundsOf(pts)); }
  function node(g) {
    const s = P().state, B = P().groupBuilt(g), made = g.def ? new Set(Object.values(g.def.made || {})) : new Set();
    const nm = el('input', { type: 'text', className: 'cv-input', value: g.name, maxLength: 120, 'data-ix-name': g.id, 'aria-label': t('ix.name') });
    nm.addEventListener('change', () => edit(g.id, t('ix.undo.name'), (x) => { x.name = nm.value.trim().slice(0, 120) || x.name; }));
    const on = el('input', { type: 'checkbox', checked: g.on !== false, disabled: g.plan === true, 'data-ix-on': g.id }); on.addEventListener('change', () => edit(g.id, t('ix.undo.on'), (x) => { x.on = on.checked; }));
    const have = new Set(g.members.map((m) => m.id)), opt = (kind, x) => el('option', { value: kind + ':' + x.id }, x.name);
    // s-3311 round 2: alignments and offset alignments stay out of feature groups; only a corridor made by an earlier build keeps taking them
    const lists = [...(g.ix ? [['ix.kind.offset', 'offset', s.offsetAlignments || []], ['ix.kind.align', 'offset', s.alignments], ['ix.kind.curve', 'curve', s.curveReturns || []]] : []), ['ix.kind.line', 'line', s.features || []]].map(([k, kind, L]) => [k, L.filter((x) => !have.has(x.id)).slice(0, 500).map((x) => opt(kind, x))]).filter((q) => q[1].length);
    const add = el('select', { className: 'cv-select', 'data-ix-add': g.id, 'aria-label': t('ix.add') }, el('option', { value: '' }, t(g.ix ? 'ix.add' : 'ix.add.line')), ...lists.map(([k, o]) => el('optgroup', { label: t(k) }, ...o)));
    add.addEventListener('change', () => { const [kind, id] = add.value.split(':'); if (id) edit(g.id, t('ix.undo.member'), (x) => { x.members.push({ kind, id }); }); });
    const closed = (s.features || []).filter((f) => f.closed && !(g.holes || []).includes(f.id)).slice(0, 500);
    const hole = el('select', { className: 'cv-select', 'data-ix-hole': g.id, 'aria-label': t('ix.hole') }, el('option', { value: '' }, t('ix.hole')), ...closed.map((f) => el('option', { value: f.id }, f.name)));
    hole.addEventListener('change', () => { if (hole.value) edit(g.id, t('ix.undo.member'), (x) => { x.holes = [...(x.holes || []), hole.value]; }); });
    const edge = el('select', { className: 'cv-select', 'data-ix-edge': g.id }, el('option', { value: '' }, t('ix.edge.auto')), ...(s.features || []).filter((f) => f.closed).slice(0, 500).map((f) => el('option', { value: f.id, selected: g.boundary === f.id }, f.name)));
    edge.addEventListener('change', () => edit(g.id, t('ix.undo.edge'), (x) => { x.boundary = edge.value || null; }));
    const drop = (label, run) => el('button', { type: 'button', className: 'btn-icon-cc', 'aria-label': label, title: label, onclick: run }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const li = (m) => el('li', { 'data-ix-member': m.id }, el('button', { type: 'button', className: 'btn-link-cc', onclick: () => { ctx.select(m.kind === 'line' ? { kind: 'feature', id: m.id } : /^a\d/.test(m.id) ? { kind: 'alignment', id: m.id } : { kind: 'offalign', id: m.id }); } }, lineName(m.id)), ' ', made.has(m.id) ? '' : drop(t('ix.member.drop', { name: lineName(m.id) }), () => edit(g.id, t('ix.undo.member'), (x) => { x.members = x.members.filter((q) => q.id !== m.id); })));
    const part = (title, L) => (L.length ? el('details', { className: 'cv-tn' }, el('summary', {}, title + ' (' + L.length + ')'), el('ul', { className: 'cv-plainlist' }, ...L.map(li))) : '');
    const u = U(), area = B.stats ? t('ix.stats', { a: fixed(B.stats.area2d, 0), u, n: B.stats.triangles }) : '', hasT = (s.terrainTemplates || []).some((x) => x.clip?.kind === 'group' && x.clip.id === g.id);
    const d = el('details', { className: 'cv-tn', 'data-ix': g.id, open: openIds.has(g.id) }, el('summary', { className: 'cv-tn-sum' }, g.name),
      g.def ? el('p', { className: 'cv-note', 'data-ix-def': g.def.by }, t('ix.def')) : '', row(t('ix.name'), nm), el('label', { className: 'cv-check' }, on, ' ', t('ix.on')),
      ...(g.plan ? [el('p', { className: 'cv-note' }, t('ix.note.plan'))] : [...B.problems, ...B.notes].map((n) => el('p', { className: B.problems.includes(n) ? 'cv-warn' : 'cv-note', 'data-ix-note': '' }, n))), area ? el('p', { className: 'cv-note', 'data-ix-stats': '' }, area) : '',
      part(t('ix.part.model'), g.members.filter((m) => !m.plan)), part(t('ix.part.plan'), g.members.filter((m) => m.plan)), add, row(t('ix.edge'), edge),
      (g.holes || []).length ? el('ul', { className: 'cv-plainlist' }, ...g.holes.map((id) => el('li', { 'data-ix-island': id }, t('ix.island', { name: lineName(id) }), ' ', drop(t('ix.member.drop', { name: lineName(id) }), () => edit(g.id, t('ix.undo.member'), (x) => { x.holes = x.holes.filter((q) => q !== id); if (!x.holes.length) delete x.holes; }))))) : '', closed.length ? hole : '',
      el('div', { className: 'cv-actions' }, btn(t('ix.long'), () => ctx.longInto?.(g.id), { 'ix-long': g.id }, 'bi-bezier2'), btn(t(hasT ? 'ix.template.open' : 'ix.template'), () => ctx.addTemplate(g), { 'ix-template': g.id }, 'bi-layers-half'), btn(t('ix.across'), () => startAcross(g.id), { 'ix-across': g.id }, 'bi-slash-lg'), btn(t('ix.clip'), () => clipRoads(g), { 'ix-clip': g.id }, 'bi-intersect'), btn(t('ix.terrain'), () => ctx.makeTerrain('group', g.id), { 'ix-terrain': g.id }, 'bi-layers'), btn(t('ix.order'), () => ctx.command('surface-merge'), {}, 'bi-sort-down'), btn(t('oa.zoom'), () => zoom(g), { 'ix-zoom': g.id }, 'bi-zoom-in'),
        btn(t('ix.empty'), () => edit(g.id, t('ix.undo.member'), (x) => { x.members = x.members.filter((m) => made.has(m.id)); }), { 'ix-empty': g.id }), btn(t('ix.delete'), () => remove(g), { 'ix-del': g.id }, 'bi-trash3', 'btn-danger')));
    d.addEventListener('toggle', () => { if (d.open) openIds.add(g.id); else openIds.delete(g.id); ctx.relayout?.(); });
    return d;
  }
  function render() {
    if (!dlg) return;
    const body = dlg.querySelector('[data-ix-body]'), G = groups(), top = body.scrollTop;
    body.replaceChildren(el('p', { className: 'cv-note' }, t('ix.lead')), el('div', { className: 'cv-actions' }, btn(t('ix.new'), create, { 'ix-new': '' }, 'bi-plus-lg'), btn(t('cret.tb'), startReturn, { 'ix-curve': '' }, 'bi-bezier2')), ...(G.length ? G.map(node) : [el('p', { className: 'cv-note' }, t('ix.none'))]));
    body.scrollTop = top;
  }
  function listen() { off?.(); heard = P(); off = heard.on((k) => { if (k !== 'display') queueMicrotask(render); }); }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; ctx.refocus?.(); ctx.relayout?.(); }
  function open(id = null) {
    if (id) openIds.add(id); else if (groups().length === 1) openIds.add(groups()[0].id);
    if (dlg) { render(); return true; }
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('ix.close'), 'data-ix-close': '', onclick: shut }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'cv-ix-h', 'data-ix-panel': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: 'cv-ix-h' }, t('ix.title')), close), el('div', { className: 'cv-dlg-body', 'data-ix-body': '' }),
        el('div', { className: 'cv-dlg-foot' }, el('a', { className: 'btn-line btn-xs-cc', href: '#', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('intersection-corridor'); } }, t('oa.help')), btn(t('oa.undo'), () => P().undo()), btn(t('oa.redo'), () => P().redo()))));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    listen(); ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-ix-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('oa.dock.left'), right: t('oa.dock.right'), float: t('oa.dock.float') } });
    render(); return true;
  }
  function command(c) { if (c === 'intersection-corridors') { open(); return true; } if (c === 'curve-return') return startReturn(); return false; }
  function browserActions(id) {
    return [{ label: t('cv.ws.pb.select'), icon: 'bi-cursor', run: () => ctx.select({ kind: 'offalign', id }) }, { label: t('cv.ws.pb.zoom'), icon: 'bi-zoom-in', run: () => zoomLine(id) }, { label: t('oa.profile.open'), icon: 'bi-graph-up', run: () => { ctx.select({ kind: 'offalign', id }); ctx.showProfile?.(true, id); } }];
  }
  function adopt({ oaUi, fgUi }) {
    const isRt = (id) => /^rt\d/.test(String(id)), take = (o, name, test, mine) => { const was = o[name]; o[name] = (...a) => (test(a[0]) ? mine(...a) : was(...a)); };
    take(oaUi, 'find', isRt, find); take(oaUi, 'remove', isRt, removeReturn); take(oaUi, 'profileData', isRt, profileData); take(oaUi, 'browserActions', isRt, browserActions); take(oaUi, 'props', (s) => isRt(s?.id), props);
    { const was = oaUi.props; oaUi.props = (sel) => { let nodes = was(sel); if (nodes && !isRt(sel?.id)) nodes = [...nodes, ...corridorLinks(sel.id)]; const f = nodes && !isRt(sel?.id) && ctx.featureBlock ? P().lineAsFeature(sel.id) : null; return f ? [...nodes, ...[ctx.featureBlock(f)].flat().filter(Boolean)] : nodes; }; }   // feature templates run along an offset alignment too
    const isIx = (id) => !!groupOf(id);
    take(fgUi, 'open', isIx, open); take(fgUi, 'focus', isIx, (id, o = {}) => { open(id); if (o.zoom) zoom(groupOf(id)); return true; });
    take(fgUi, 'browserActions', isIx, (id) => [{ label: t('fg.m.zoom'), icon: 'bi-zoom-in', run: () => zoom(groupOf(id)) }, { label: t('ix.pb.open'), icon: 'bi-list-nested', run: () => open(id) }, { label: t('fg.m.order'), icon: 'bi-intersect', run: () => ctx.command('surface-merge') }, { label: t('ix.terrain'), icon: 'bi-layers', run: () => ctx.makeTerrain('group', id) }, { label: t('ix.delete'), icon: 'bi-trash3', run: () => remove(groupOf(id)) }]);
  }
  return { command, open, close: shut, adopt, sceneAlignments, pick, grip, overlay, create, makeReturn, find, props, profileData };
}
