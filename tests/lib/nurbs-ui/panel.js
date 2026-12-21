/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: every word comes from the host's t() (keys nurbs.ui.*, nurbs.cmd.*, nurbs.panel.*, nurbs.err.*). */
/**
 * panel.js — cc-nurbs-ui (0.8 round 3, model_PART_3; SU.747b mount): the Surfaces panel, one for every host (ModelCraft first, then
 * PartCraft and SuperCad Studio). Commands, what each still needs, its options, the curves and surfaces (pick, hide, rename, delete),
 * the continuity table, the view mode and STEP / IGES / .ccnurbs in and out. The host hands over very little; the geometry is cc-nurbs'.
 *
 *   mountSurfacesPanel(box, host) → { refresh(), dispose() }
 *   host = {
 *     t(key, vars),                         the app's words
 *     session,                              a session.js Session (the patch set and its history)
 *     view: { mode, cvs, comb, iso }, setView(v),   how the display draws (shaded | zebra | curvature; control nets; the curvature comb;
 *                                           n isocurves each way, 0 = off). A host that keeps only mode and cvs just has no comb or isocurves.
 *     combReport() → { items, kMax, rMin } | null   the numbers of the comb shown (optional; the panel prints them under the view row)
 *     collecting(on),                       a command is waiting for picks: the host turns 3D picking on (optional)
 *     pickPoints() → Promise<[[x,y,z] mm]>  points clicked in the view (optional; typed points always work)
 *     save(name, text, type),               a download / save dialog
 *     open(exts) → Promise<{ name, text }>  a file chosen by the person (optional)
 *     base() → the file's base name,  print(text) → the status line,  range() → the curvature range shown (optional)
 *     manifold() → Promise<the mesh engine (manifold-3d)>   for the solid Booleans (0.9 DC.54); loaded on the first Boolean (optional:
 *                                           without it the Boolean buttons say the engine is missing)
 *     scan: { get() → { positions (mm), indices } | null }    the scan mesh to fit surfaces to (0.9 SU.1082): optional; the Scan group shows with it
 *     edges: { picks() → [label], remove(i), get() → env.edges (tools.js § curve.edges) | null, done() }   edges and faces picked on the host's
 *                                           bodies for Curve from edges (MW.259): optional; without it the command takes surfaces' borders
 *     bake: { label, run(solidId) }         a host's own step for a solid (PartCraft: Bake into the part) — optional
 *     groups: [[labelKey, [command id]]] | () => the same     more button groups, after the panel's own (0.12): for commands the
 *                                           host put in the command table it hands the session (a command that is not in the table
 *                                           gets no button; a group with none is not drawn). Read at every draw, so a host may
 *                                           return different groups as its own state changes. Optional.
 *   }
 * Every change goes through the session (one history step); the host listens to session.onChange to redraw and save.
 */
const GROUPS = [
  ['nurbs.ui.g.curves', ['curve.points', 'curve.path', 'curve.arc3', 'curve.line', 'curve.cvs', 'curve.formula', 'curve.join', 'curve.split', 'curve.insertKnot', 'curve.removeKnot', 'curve.elevate', 'curve.reduce', 'curve.rebuild', 'curve.match', 'curve.blend', 'curve.tween', 'curve.edges', 'curve.project', 'curve.pull']],
  ['nurbs.ui.g.surfaces', ['surface.loft', 'surface.planar', 'surface.ruled', 'surface.extrude', 'surface.revolve', 'surface.sweep1', 'surface.sweep2', 'surface.network', 'surface.coons', 'surface.offset', 'surface.extend', 'surface.rebuild', 'surface.insertKnot', 'surface.elevate', 'surface.reverseNormal', 'surface.fair', 'surface.isocurve', 'surface.unroll']],
  ['nurbs.ui.g.match', ['surface.match', 'surface.blend']],
  ['nurbs.ui.g.trim', ['surface.trimRect', 'surface.trimCircle', 'surface.trimCurve', 'surface.untrim']],
  ['nurbs.ui.g.solids', ['solid.box', 'solid.cylinder', 'solid.sphere', 'solid.make', 'solid.union', 'solid.subtract', 'solid.intersect', 'solid.fillet', 'solid.fillet_edges', 'solid.thicken']],
];
const SCAN_GROUP = ['nurbs.ui.g.scan', ['scan.fit', 'scan.solid']];
const CAGE_GROUP = ['nurbs.ui.g.cage', ['cage.surfaces']];   // 0.9 D9.8: a host with polygon meshes offers it
const ON_GROUP = ['nurbs.ui.g.on_surface', ['curve.onSurface', 'curve.offsetSurface']];   // 0.15 MW.755: a host where a surface can be clicked offers it (host.onSurface)
const fmt = (v, d = 4) => (Number.isFinite(v) ? String(Math.round(v * 10 ** d) / 10 ** d) : '—');

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'data') for (const [dk, dv] of Object.entries(v)) e.dataset[dk] = dv;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}

/** MW.947: what came of a .3dm's exact curves and surfaces (nurbs/from3dm.js's report), in words. */
export function report3dm(t, r, file) {
  if (!r.surfaces && !r.curves) return t('nurbs.ui.3dm.none', { file });
  const more = [['open', r.openBodies + r.unstitched], ['meshes', r.meshes], ['failed', r.failed], ['other', r.other], ['hidden', r.hidden], ['mitered', r.mitered], ['truncated', r.truncated ? 1 : 0]]
    .filter(([, n]) => n).map(([k, n]) => t('nurbs.ui.3dm.' + k, { n }));
  return [t('nurbs.ui.3dm.report', { file, surfaces: r.surfaces, trimmed: r.trimmed, curves: r.curves, solids: r.solids }), ...more].join(' ');
}

/** MW.1210: the status line for an IGES or STEP file read with exact surfaces (convert/exact.js exactFromEngine's answer): solids, faces, what was left out. */
export function exactLeft(t, r) {
  const kindWord = (k) => String(k).replace(/[^a-z0-9_]/g, '').replace(/_/g, ' ').slice(0, 40);
  return [...(r.left || []).map((x) => (x.kind === 'unread' ? t('nurbs.ui.exact.left_unread', { n: x.n }) : x.kind === 'limit_items' || x.kind === 'limit_solid' ? t('nurbs.ui.exact.left_' + x.kind, { n: x.n }) : t('nurbs.ui.exact.left_kind', { n: x.n, kind: kindWord(x.kind) }))),
    ...(r.open ? [t('nurbs.ui.exact.left_open', { n: r.open })] : [])];
}
export function exactLine(t, r, file) {
  const n = (k, c) => t('nurbs.ui.exact.' + k + (c === 1 ? '_one' : '_other'), { n: c });
  const left = exactLeft(t, r);
  return t('nurbs.ui.exact.report', { file, solids: n('solids', r.solids), faces: n('faces', r.faces), left: left.length ? left.join('; ') : t('nurbs.ui.exact.left_none') });
}

/** MW.1210: true when an IGES file's directory lists entities our own reader does not take: a plane (108), surfaces of revolution or ruled (118, 120, 122, 114) or the analytic surfaces (190 to 198). */
export const igesHoldsMore = (text) => {
  const OTHER = new Set([108, 114, 118, 120, 122, 190, 192, 194, 196, 198]);
  for (const l of String(text).split(/\r?\n/)) {
    if (l.length < 73 || l[72] !== 'D') continue;
    const seq = parseInt(l.slice(73, 80), 10);
    if (seq % 2 === 1 && OTHER.has(parseInt(l.slice(0, 8), 10))) return true;   // the first line of each directory entry begins with its entity type
  }
  return false;
};

export function mountSurfacesPanel(box, host) {
  const { t, session: S } = host;
  S.external = () => (host.edges && S.cmd === 'curve.join' ? host.edges.picks().length : 0);   // MW.739
  const N = S.N;
  const errText = (e) => (e ? t(e.key, e.vars || {}) : '');
  let error = null, note = '', busy = false, lastScan = null, devOn = true, lastUnroll = null, paper = 'A4';
  const root = h('div', { class: 'nui', data: { nurbsPanel: '' } });
  box.replaceChildren(root);

  /** The host's own button groups (host.groups), read at every draw: only well-formed ones, only commands the table has. */
  const extraGroups = () => {
    let list;
    try { list = typeof host.groups === 'function' ? host.groups() : host.groups; } catch { list = null; }
    if (!Array.isArray(list)) return [];
    return list.filter((g) => Array.isArray(g) && typeof g[0] === 'string' && Array.isArray(g[1])).map(([g, ids]) => [g, ids.filter((id) => typeof id === 'string' && N.tools.COMMANDS[id])]).filter(([, ids]) => ids.length);
  };
  const say = (text) => { note = text; host.print?.(text); render(); };   // shown at once (a run has already redrawn before its line is known)
  const runIt = async () => {
    const cmd = S.cmd, def = N.tools.COMMANDS[cmd];
    if (def.engine === 'manifold' && !S.env.manifold) {   // the mesh engine is loaded on the first Boolean only
      if (!host.manifold) { error = { key: 'nurbs.err.bool_engine' }; render(); return; }
      busy = true; say(t('nurbs.ui.solid.loading')); render();
      try { S.env.manifold = await host.manifold(); } catch { error = { key: 'nurbs.err.bool_engine' }; busy = false; render(); return; } finally { busy = false; }
      if (S.cmd !== cmd) { render(); return; }
    }
    if (def.cage) { const m = host.cage && host.cage.get(); if (!m) { error = { key: 'nurbs.ui.cage.none' }; render(); return; } S.env.cage = m; }
    if (cmd === 'curve.edges') {   // MW.259: the host's picked body edges, and the words the new curves are named with
      const names = Object.fromEntries(['line', 'arc', 'circle', 'fit', 'side', 'joined', 'border'].map((k) => [k, t('nurbs.ui.edges.name.' + k)]));
      let got = null;
      try { got = host.edges ? host.edges.get() : null; } catch (e) { error = { key: e && e.code ? e.code : 'nurbs.ui.err.failed', vars: (e && e.vars) || { error: String(e?.message || e) } }; render(); return; }
      S.env.edges = { ...(got || {}), names };
    }
    if (cmd === 'curve.project' || cmd === 'curve.pull') {   // MW.409: the view's direction (host.viewDir(), optional) and the words a new curve is named with
      S.env.names = { on: t('nurbs.ui.project.on') };
      if (cmd === 'curve.project') { let vd = null; try { vd = host.viewDir ? host.viewDir() : null; } catch { vd = null; } S.env.view = vd; }
    }
    if (cmd === 'curve.onSurface' || cmd === 'curve.offsetSurface') S.env.names = { curve: t('nurbs.ui.onsurf.name'), offset: t('nurbs.ui.onsurf.offset_name') };   // MW.755
    if (def.scan) { const m = host.scan && host.scan.get(); if (!m) { error = { key: 'nurbs.ui.scan.none' }; render(); return; } S.env.scan = m; }
    if (cmd === 'curve.join') {   // MW.739: the host's picked body edges and sketch curves join the same curve
      let got = null;
      try { got = host.edges ? host.edges.get() : null; } catch (e) { error = { key: e && e.code ? e.code : 'nurbs.ui.err.failed', vars: (e && e.vars) || { error: String(e?.message || e) } }; render(); return; }
      S.env.join = { ...(got || {}), names: Object.fromEntries(['line', 'arc', 'circle', 'fit'].map((k) => [k, t('nurbs.ui.edges.name.' + k)])) };
    }
    const r = S.run(t(def.label));
    delete S.env.join; delete S.env.scan; delete S.env.cage; delete S.env.edges; delete S.env.names; delete S.env.view;
    if (!r.ok) { error = r.error; render(); return; }
    error = null;
    const rep = r.report || {};
    if (rep.arc3) {   // MW.1089
      const q = rep.arc3, c = q.center.map((v) => fmt(v, 4)).join(', ');
      say(t(q.whole ? 'nurbs.ui.arc3.whole' : 'nurbs.ui.arc3.done', { r: fmt(q.radius, 6), c, angle: fmt(q.angle * 180 / Math.PI, 4), len: fmt(q.length, 4) }));
      return;
    }
    if (rep.line) { say(t('nurbs.ui.line.done', { len: fmt(rep.line.length, 4) })); return; }
    if (rep.path) {   // MW.739: what the path is made of; the radius is read off the arcs themselves
      const p = rep.path;
      say(t(p.arcs ? 'nurbs.ui.path.done' : 'nurbs.ui.path.sharp', { lines: p.lines, arcs: p.arcs, r: fmt(p.radius, 6), len: fmt(p.length, 4) }) + (p.closed ? ' ' + t('nurbs.ui.path.closed') : ''));
      return;
    }
    if (rep.join) {   // MW.739: how many went into one curve; with Smooth, how far the corners moved (rounded up, never under)
      const j = rep.join;
      host.edges?.done?.();
      say(t('nurbs.ui.join.done', { n: j.count }) + (j.closed ? ' ' + t('nurbs.ui.join.closed') : '')
        + (j.fitted ? ' ' + t('nurbs.ui.join.fitted', { mm: fmt(Math.ceil(j.fitted * 1e6) / 1e6, 6) }) : '')
        + (!j.smooth ? '' : ' ' + t(j.rounded ? 'nurbs.ui.join.smoothed' : 'nurbs.ui.join.no_corners', { n: j.rounded, mm: fmt(Math.min(Math.ceil(j.moved * 1e4) / 1e4, j.tol), 4) }))
        + (j.kept ? ' ' + t('nurbs.ui.join.kept', { n: j.kept }) : ''));
      return;
    }
    if (rep.onSurface) {   // MW.755: the curve's length and the greatest measured distance from the surface (rounded up)
      const o = rep.onSurface;
      say(t('nurbs.ui.onsurf.done', { n: o.points, len: fmt(o.length, 3), mm: fmt(Math.max(Math.ceil(o.deviation * 1e6) / 1e6, 1e-6), 6), tol: o.tol }) + (o.closed ? ' ' + t('nurbs.ui.onsurf.closed') : '') + (o.face ? ' ' + t('nurbs.ui.onsurf.face_added') : '')
        + (o.joints || []).map((j) => ' ' + (j.straight ? t('nurbs.ui.onsurf.joint_straight', { side: t('nurbs.ui.sub.' + j.side) })
          : t('nurbs.ui.onsurf.joint', { side: t('nurbs.ui.sub.' + j.side), k: fmt(j.mine, 6), r: fmt(1 / j.mine, 3), pct: fmt(Math.max(Math.ceil(j.percent * 1e3) / 1e3, 0.001), 3) }))).join(''));   // MW.810
      return;
    }
    if (rep.surfaceOffset) {
      const o = rep.surfaceOffset;
      say(t('nurbs.ui.onsurf.offset_done', { d: fmt(o.mm, 4), len: fmt(o.length, 3), mm: fmt(Math.max(Math.ceil(o.deviation * 1e6) / 1e6, 1e-6), 6), tol: o.tol }));
      return;
    }
    if (rep.scan) {   // a scan fit: what was measured, in words (mesh-to-surface only)
      lastScan = rep.scan;
      const sc = rep.scan;
      if (host.cloud) host.cloud(devOn && sc.map ? sc.map : null, sc.tol);   // the deviation map, drawn in the view
      say(t('nurbs.ui.scan.done', { n: sc.patches, tris: sc.triangles, covered: fmt(sc.covered * 100, 1), rms: fmt(sc.rms, 4), max: fmt(sc.max, 4), tol: sc.tol, within: fmt(sc.within * 100, 1) })
        + (sc.fillets && sc.fillets.length ? ' ' + t('nurbs.ui.scan.fillets', { n: sc.fillets.length }) : '')
        + (sc.pieces && sc.pieces.length ? ' ' + t('nurbs.ui.scan.unfitted', { n: sc.pieces.length }) : ''));
      return;
    }
    if (rep.cage) {   // a SubD cage: how many quads became exact surfaces and why the others did not
      const c = rep.cage;
      say(t('nurbs.ui.cage.done', { n: c.patches, quads: c.quads }) + (c.boundary ? ' ' + t('nurbs.ui.cage.boundary', { n: c.boundary }) : '') + (c.valence ? ' ' + t('nurbs.ui.cage.valence', { n: c.valence }) : '') + (c.open ? ' ' + t('nurbs.ui.cage.open', { n: c.open }) : ''));
      return;
    }
    if (rep.op) {   // a Boolean: what was measured, in words
      say((rep.method === 'exact' ? t('nurbs.ui.solid.bool_exact', { what: t(def.label), faces: rep.faces, volume: fmt(rep.volume, 2) })   // KRN.1: no triangles went into it
        : t('nurbs.ui.solid.bool_done', { what: t(def.label), faces: rep.faces, volume: fmt(rep.volume, 2), dev: fmt(rep.deviation, 4), res: fmt(Math.max(1e-6, Math.ceil(rep.residual * 1e6) / 1e6), 6), tol: rep.tol }))
        + ' ' + t(rep.closedAgain ? 'nurbs.ui.solid.closes' : 'nurbs.ui.solid.open_again', { n: rep.openAgain ?? 0, volume: fmt(rep.volumeAgain, 2) })
        + (rep.fillet ? ' ' + t(rep.fillet.radius2 !== rep.fillet.radius ? 'nurbs.ui.solid.fillet_var' : 'nurbs.ui.solid.fillet_done', { r: fmt(rep.fillet.radius, 3), r2: fmt(rep.fillet.radius2, 3), dev: fmt(Math.max(...(rep.fillets || [rep.fillet]).map((x) => x.deviation), 1e-6), 6), angle: fmt(Math.max(...(rep.fillets || [rep.fillet]).map((x) => x.tangent)), 4), n: rep.fillet.stations }) : '')
        + (rep.fillet && rep.fillet.section ? ' ' + t('nurbs.ui.solid.fillet_section', { section: t('nurbs.ui.opt.section.' + rep.fillet.section).toLowerCase(), rho: rep.fillet.rho != null ? ' ' + t('nurbs.ui.solid.fillet_rho', { rho: fmt(rep.fillet.rho, 3) }) : '', two: rep.fillet.distance2 ? ' ' + t('nurbs.ui.solid.fillet_two', { d1: fmt(rep.fillet.radius, 3), d2: fmt(rep.fillet.distance2, 3) }) : '', curv: fmt(Math.max(...(rep.fillets || [rep.fillet]).map((x) => x.curvature ?? 0)), 4) }) : '')
        + (rep.fillet && rep.fillet.law ? ' ' + (rep.fillet.law.points
          ? t('nurbs.ui.solid.fillet_law', { law: t('nurbs.ui.opt.law.' + rep.fillet.law.law).toLowerCase(), radii: rep.fillet.law.points.map((q) => fmt(q.measured, 3)).join(', ') }) + (rep.fillet.law.taper ? ' ' + t('nurbs.ui.solid.fillet_taper', { mm: fmt(rep.fillet.law.taper, 2) }) : '')
          : t('nurbs.ui.solid.fillet_width', { w: fmt(rep.fillet.law.width, 3), min: fmt(rep.fillet.law.minChord, 4), max: fmt(rep.fillet.law.maxChord, 4) })) : '')
        + (rep.chain ? ' ' + t('nurbs.ui.solid.chain', { n: rep.chain.edges, length: fmt(rep.chain.length, 2), closed: rep.chain.closed ? t('nurbs.ui.solid.chain_closed') : '', points: rep.chain.points.length ? t('nurbs.ui.solid.chain_points', { list: rep.chain.points.map((q) => fmt(q.t * 100, 1) + ' %: ' + fmt(q.radius, 3) + ' → ' + (q.measured == null ? '–' : fmt(q.measured, 3))).join('; ') }) : '', dev: fmt(Math.max(rep.chain.worstDeviation, 1e-6), 6), jump: fmt(rep.chain.worstJump, 4), joints: rep.chain.joints.length }) : '')
        + (rep.fillets && rep.fillets.length > 1 ? ' ' + t('nurbs.ui.solid.fillet_edges', { n: rep.fillets.length, corners: rep.corners && rep.corners.length ? t('nurbs.ui.solid.fillet_corners', { sphere: rep.corners.filter((c) => c.kind === 'sphere').length, mitre: rep.corners.filter((c) => c.kind === 'mitre').length }) : '' }) : ''));
      return;
    }
    if (rep.rebuildSurface) {   // MW.1035: the new size, degree and spans, the size before, and the greatest distance (rounded up, never under)
      const r = rep.rebuildSurface, up = Math.ceil(r.deviation * 1e6) / 1e6;
      say(t('nurbs.ui.rebuild_surface.done', { nu: r.nu, nv: r.nv, du: r.du, dv: r.dv, su: r.spansU, sv: r.spansV, wnu: r.was.nu, wnv: r.was.nv, wdu: r.was.du, wdv: r.was.dv, mm: fmt(up, 6) })
        + (r.tol != null ? ' ' + t('nurbs.ui.rebuild_surface.within', { tol: fmt(r.tol, 6) }) : ''));
      return;
    }
    if (rep.rebuild) {   // MW.259: the control points kept and the greatest distance from the curve as it was (rounded up, never under)
      const r = rep.rebuild, up = Math.ceil(r.deviation * 1e6) / 1e6;
      say(t('nurbs.ui.rebuild.done', { n: r.points, was: r.was, mm: fmt(r.tol != null ? Math.min(up, r.tol) : up, 6) }));
      return;
    }
    if (rep.edges) {   // MW.259: how many curves, which are exact, which were fitted and how closely
      const e = rep.edges;
      host.edges?.done?.();
      say(t('nurbs.ui.edges.done', { n: e.count, closed: e.closed })
        + (e.radii.length ? ' ' + t('nurbs.ui.edges.radii', { r: e.radii.map((x) => fmt(x, 4)).join(', ') }) : '')
        + (e.fitted ? ' ' + t('nurbs.ui.edges.fitted', { n: e.fitted, mm: fmt(Math.ceil(e.maxDeviation * 1e6) / 1e6, 6) }) : '')
        + (e.holesLeft ? ' ' + t('nurbs.ui.edges.holes_left', { n: e.holesLeft }) : ''));
      return;
    }
    if (rep.patch) {   // MW.348: Patch: what each of the four edges was asked for and what was measured
      say(t('nurbs.ui.done', { what: t(def.label) }) + ' ' + rep.patch.map((e) => (e.note === 'no_neighbour'
        ? t('nurbs.ui.patch.none', { n: e.index, want: t('nurbs.ui.opt.continuity.' + e.want) })
        : e.neighbour ? t('nurbs.ui.patch.edge', { n: e.index, want: t('nurbs.ui.opt.continuity.' + e.want), got: e.got === 'none' ? '—' : e.got, gap: fmt(e.gap, 5), angle: fmt(e.angle, 4), dk: fmt(e.dk, 6) }) + (e.note === 'short' ? ' ' + t('nurbs.ui.patch.short') : '')
        : t('nurbs.ui.patch.g0', { n: e.index }))).join(' '));
      return;
    }
    if (rep.planar) {   // 0.13 MW.41: how many faces, their areas, how flat the curves were
      const P = rep.planar;
      say(t('nurbs.ui.planar.done', { n: P.faces, area: P.areas.map((x) => fmt(x, 2)).join(' + '), flat: fmt(P.flatness, 4) }));
      return;
    }
    if (rep.start && rep.end && rep.start.cls !== undefined && rep.want !== undefined) {   // MW.421: a blend curve: what each end reached, measured
      const side = (e) => t('nurbs.ui.blend.end', { got: e.cls === 'none' ? '—' : e.cls, gap: fmt(e.gap, 5), angle: fmt(e.angle, 4), dk: fmt(e.dk, 6) })
        + (e.dk1 !== undefined ? ' ' + t('nurbs.ui.blend.rates', { r1: fmt(e.dk1, 6), r2: fmt(e.dk2, 6) }) : '');
      say(t('nurbs.ui.done', { what: t(def.label) }) + ' ' + t('nurbs.ui.blend.first') + ' ' + side(rep.start) + ' ' + t('nurbs.ui.blend.second') + ' ' + side(rep.end)
        + (rep.bulgeClamped ? ' ' + t('nurbs.ui.blend.clamped', { lo: N.match.BLEND_HI_BULGE.min, hi: N.match.BLEND_HI_BULGE.max }) : ''));
      return;
    }
    if (rep.start && rep.end && (rep.start.kind !== 'free' || rep.end.kind !== 'free')) {   // 0.14 MW.408: how the loft leaves its ends, with what was measured
      const lines = [];
      for (const side of ['start', 'end']) {
        const e = rep[side];
        if (e.kind === 'free') continue;
        const v = { side: t('nurbs.ui.loft.side.' + side), s: fmt(e.strength, 3), x: e.dir ? fmt(e.dir[0], 3) : '', y: e.dir ? fmt(e.dir[1], 3) : '', z: e.dir ? fmt(e.dir[2], 3) : '',
          angle: fmt(e.angle, 4), gap: fmt(e.gap, 5), dk: fmt(e.dk, 6) };
        lines.push(t('nurbs.ui.loft.' + e.kind, v));
      }
      say(t('nurbs.ui.done', { what: t(def.label) }) + ' ' + lines.join(' '));
      return;
    }
    if (rep.unroll) {   // 0.14 MW.285: the numbers, in words, and the card that saves the flat piece
      const u = rep.unroll, un = u.unit;
      lastUnroll = u;
      say(t('nurbs.ui.unroll.done', { w: fmt(u.width, 2) + ' ' + un, h: fmt(u.height, 2) + ' ' + un, flat: fmt(u.areaFlat, 1), surf: fmt(u.areaSurface, 1), stretch: fmt(u.stretch * 100, 2) })
        + (u.folds ? ' ' + t('nurbs.ui.unroll.folds', { n: u.folds }) : '') + (u.carried ? ' ' + t('nurbs.ui.unroll.carried', { n: u.carried }) : '')
        + (u.offSurface > 0.05 ? ' ' + t('nurbs.ui.unroll.off', { mm: fmt(u.offSurface, 3) + ' ' + un }) : '') + (u.trimmed ? ' ' + t('nurbs.ui.unroll.trimmed') : '')
        + (u.seam ? ' ' + t('nurbs.ui.unroll.seam') : '') + (u.approx ? ' ' + t('nurbs.ui.unroll.approx') : ''));
      return;
    }
    if (rep.wrapBack) { say(t('nurbs.ui.wrap.done', { n: rep.wrapBack.count, mm: fmt(Math.max(rep.wrapBack.deviation, 1e-6), 6) })); return; }
    if (rep.fair) {   // 0.15 ORS4.37: what the fairing moved and how rough it was before and after (measured numbers only)
      const f = rep.fair;
      say(t(f.passes ? 'nurbs.ui.fair.done' : 'nurbs.ui.fair.none', { n: f.passes, moved: fmt(f.moved, 4), tol: fmt(f.tol, 4), before: fmt(f.before, 3), after: fmt(f.after, 3), pct: fmt(f.reduced * 100, 1) }) + ' ' + t('nurbs.ui.fair.stop.' + f.stopped));
      return;
    }
    if (rep.isocurve) {   // 0.13 MW.118: how many curves, and that a trim is not followed
      say(t('nurbs.ui.iso.done', { n: rep.isocurve.count }) + (rep.isocurve.trimmed ? ' ' + t('nurbs.ui.iso.trimmed') : ''));
      return;
    }
    if (rep.project) {   // MW.409: pieces, the greatest measured distance from the surface, what was left out and why
      const p = rep.project;
      say(t('nurbs.ui.project.done', { what: t(def.label), n: p.pieces, mm: fmt(Math.max(p.deviation, 1e-6), 6), tol: p.tol }) + (p.silhouette ? ' ' + t('nurbs.ui.project.silhouette') : '') + (p.missed ? ' ' + t('nurbs.ui.project.missed', { n: p.missed }) : ''));
      return;
    }
    if (rep.formula) {   // MW.424: samples, control points, the measured error; sweeps made earlier are not rebuilt
      const f = rep.formula;
      say(t('nurbs.ui.formula.done', { n: f.points, cvs: f.cvs, err: fmt(f.error, 5), tol: f.tol, closed: f.closed ? t('nurbs.ui.formula.closed') : '' }));
      return;
    }
    if (rep.tween) {   // DC.131: how many curves, matched how
      const w = rep.tween;
      say(t('nurbs.ui.tween.done', { n: w.count, how: t('nurbs.ui.opt.match.' + w.match).toLowerCase() }) + (w.reversed ? ' ' + t('nurbs.ui.tween.turned') : '') + (w.deviation > 0 ? ' ' + t('nurbs.ui.tween.dev', { mm: fmt(w.deviation) }) : ''));
      return;
    }
    if (rep.thickness !== undefined && rep.sides) { say(t('nurbs.ui.solid.thicken_done_two', { what: t(def.label), a: fmt(rep.sides[0], 3), b: fmt(rep.sides[1], 3), volume: fmt(rep.volume, 2), off: fmt(Math.max(rep.offset, 1e-6), 6), tol: rep.tol })); return; }   // MW.771
    if (rep.thickness !== undefined) { say(t('nurbs.ui.solid.thicken_done', { what: t(def.label), t: fmt(rep.thickness, 3), volume: fmt(rep.volume, 2), off: fmt(Math.max(rep.offset, 1e-6), 6), tol: rep.tol })); return; }
    if (rep.closed !== undefined && rep.volume !== undefined) { say(t('nurbs.ui.solid.made', { what: t(def.label), volume: fmt(rep.volume, 2), area: fmt(rep.area, 2), tol: rep.tol })); return; }
    const dev = rep.deviation ?? rep.maxDeviation ?? rep.error;
    say(t('nurbs.ui.done', { what: t(def.label) }) + (Number.isFinite(dev) ? ' ' + t('nurbs.ui.deviation', { mm: fmt(dev) }) : ''));
  };
  const needText = (n) => t('nurbs.ui.need.' + n.kind, { n: n.n, have: n.have });

  // MW.424: Curve from formulas: the preview line (samples, control points, the distance to the formulas), recomputed 300 ms after typing stops
  let previewTimer = 0;
  const previewLine = () => {
    const o = S.opts;
    try {
      const r = N.formula.curveFromFormulas({ x: o.x, y: o.y, z: o.z, t0: o.t0, t1: o.t1, names: o.names, tol: Number(o.tol) }).report.formula;
      return { ok: true, text: t('nurbs.ui.formula.ok', { n: r.points, cvs: r.cvs, err: fmt(r.error, 5), tol: r.tol, closed: r.closed ? t('nurbs.ui.formula.closed') : '' }) };
    } catch (e) { return { ok: false, text: t(e && e.code ? e.code : 'nurbs.ui.err.failed', (e && e.vars) || { error: String(e?.message || e) }) }; }
  };
  const showPreview = () => { const el = root.querySelector('[data-nurbs-preview]'); if (!el) return; const p = previewLine(); el.textContent = p.text; el.dataset.nurbsPreview = p.ok ? 'ok' : 'error'; };
  function previewSoon(name, text) {
    if (name) { const v = Number(String(text).replace(',', '.')); if (Number.isFinite(v)) S.opts[name] = v; }
    clearTimeout(previewTimer); previewTimer = setTimeout(showPreview, 300);
  }
  /** MW.739: the host's reference points and sketch points, added to the point list from a list (a click in the view snaps to them too). */
  function refSelect() {
    if (!(S.cmd === 'curve.path' || S.cmd === 'curve.points' || S.cmd === 'curve.arc3' || S.cmd === 'curve.line') || !host.refPoints) return null;
    const list = host.refPoints();
    if (!list.length) return null;
    return h('select', { class: 'select-cc', data: { nurbsRefPoint: '' }, 'aria-label': t('nurbs.ui.points.ref_add'),
      onchange: (e) => { if (e.target.value !== '') S.setPoints([...(S.points || []), list[Number(e.target.value)].p]); } },
      h('option', { value: '', text: t('nurbs.ui.points.ref_add') }), ...list.map((q, i) => h('option', { value: String(i), text: q.label })));
  }
  function commandCard() {
    if (!S.cmd) return null;
    const cmd = N.tools.COMMANDS[S.cmd], n = S.need();
    const fields = S.fields().map((f) => {
      const id = 'nui-opt-' + f.name;
      let input;
      const set = (text) => { const e = S.setOption(f.name, text); error = e; if (e) render(); };
      if (f.kind === 'endpick' || f.kind === 'endmatch') {   // MW.755: an end of another curve, and how closely to follow it
        const self = S.opts.curve;
        const list = f.kind === 'endmatch' ? ['G0', 'G1', 'G2'].map((o) => [o, t('nurbs.ui.onsurf.match.' + o)])
          : [['', t('nurbs.ui.onsurf.free')], ...S.doc.items.filter((i) => i.kind === 'curve' && i.id !== self).flatMap((i) => ['start', 'end'].map((e) => [i.id + '.' + e, (i.name || i.id) + ' · ' + t('nurbs.ui.sub.' + e)]))];
        input = h('select', { id, class: 'select-cc', data: { nurbsOpt: f.name }, onchange: (e) => set(e.target.value) }, ...list.map(([v, text]) => h('option', { value: v, selected: v === f.value, text })));
      } else if (f.kind === 'continuity' || f.kind === 'along' || f.kind === 'frame' || f.kind === 'dir' || f.kind === 'match' || f.kind === 'method' || f.kind === 'sizeby' || f.kind === 'endkind' || f.kind === 'section' || f.kind === 'size' || f.kind === 'law') {
        const iso = S.cmd === 'surface.isocurve';
        const opts = f.kind === 'continuity' ? S.continuityChoices(f.name) : f.kind === 'frame' ? ['rmf', 'fixed'] : f.kind === 'match' ? ['param', 'length'] : f.kind === 'method' ? ['count', 'tolerance'] : f.kind === 'sizeby' ? ['points', 'spans'] : f.kind === 'section' ? ['circular', 'conic', 'curvature'] : f.kind === 'size' ? ['radius', 'points', 'width'] : f.kind === 'law' ? ['smooth', 'linear'] : f.kind === 'endkind' ? ['free', 'normal', 'direction', 'tangent', 'curvature'] : f.kind === 'along' ? ['x', 'y', 'z', '-x', '-y', '-z', 'view', 'typed'] : iso ? ['u', 'v', 'both'] : ['u', 'v'];
        const patchEdge = /^continuity[1-4]$/.test(f.name);   // MW.348: Patch: Position / Tangent / Curvature, the edge's curve highlighted while the box has focus
        input = h('select', { id, class: 'select-cc', data: { nurbsOpt: f.name }, onchange: (e) => set(e.target.value), onfocus: patchEdge ? () => S.setFocus(f.name) : undefined, onblur: patchEdge ? () => S.setFocus(null) : undefined },
          ...opts.map((o) => h('option', { value: o, selected: o === f.value, disabled: f.kind === 'section' && o === 'circular' && S.opts.distance2 > 0, title: f.kind === 'section' && o === 'circular' && S.opts.distance2 > 0 ? t('nurbs.ui.err.section_two') : undefined, text: f.kind === 'continuity' ? (o === 'same' ? t('nurbs.ui.opt.continuity.same') : patchEdge ? t('nurbs.ui.opt.continuity.' + o) : o) : t(iso ? 'nurbs.ui.iso.dir.' + o : 'nurbs.ui.opt.' + f.kind + '.' + o) })));
      } else if (f.kind === 'bool') input = h('input', { id, type: 'checkbox', checked: !!f.value, data: { nurbsOpt: f.name }, onchange: (e) => set(e.target.checked ? 'true' : 'false') });
      else input = h('input', { id, class: 'nui-input', type: 'text', inputmode: f.kind === 'vec3' || f.kind === 'pair' || f.kind === 'text' ? 'text' : 'decimal', value: Array.isArray(f.value) ? f.value.join(', ') : String(f.value), data: { nurbsOpt: f.name }, oninput: S.cmd === 'curve.formula' ? (e) => { S.opts[f.name] = f.kind === 'text' ? e.target.value : S.opts[f.name]; previewSoon(f.kind === 'text' ? null : f.name, e.target.value); } : undefined, onchange: (e) => set(e.target.value), onfocus: f.name === 'radius' || f.name === 'distance2' ? () => S.setFocus(f.name) : undefined, onblur: f.name === 'radius' || f.name === 'distance2' ? () => S.setFocus(null) : undefined });
      return h('div', { class: 'nui-field' }, h('label', { for: id, text: t(S.cmd === 'surface.rebuild' && (f.name === 'by' || f.name === 'method' || ((f.name === 'nu' || f.name === 'nv') && S.opts.by === 'spans')) ? 'nurbs.ui.opt.rs_' + f.name + (f.name === 'nu' || f.name === 'nv' ? '_spans' : '') : (S.cmd === 'surface.isocurve' ? 'nurbs.ui.iso.opt.' : 'nurbs.ui.opt.') + f.name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())) }), input);
    });
    // MW.413: Fillet › Radius at points: a row for each place along the edge (percent, radius) with add and remove; they are drawn on the edge
    const pointList = S.opts.size === 'points' && Array.isArray(S.opts.points) ? h('div', { class: 'nui-pointrows', data: { nurbsPointRows: '' } },
      h('p', { class: 'nui-need', text: t('nurbs.ui.fp.hint') }),
      ...S.opts.points.map((q, i) => h('div', { class: 'nui-field', data: { nurbsPointRow: String(i) } },
        h('label', { for: 'nui-fp-t' + i, text: Number.isInteger(q.joint) ? t('nurbs.ui.chain.joint_at', { n: q.joint }) : t('nurbs.ui.fp.at') }),
        h('input', { id: 'nui-fp-t' + i, class: 'nui-input', type: 'text', inputmode: 'decimal', value: String(Math.round(q.t * 1e6) / 1e4), data: { nurbsPointAt: String(i) }, onchange: (e) => { error = S.setPoint(i, 'percent', e.target.value); if (error) render(); } }),
        h('label', { for: 'nui-fp-r' + i, text: t('nurbs.ui.fp.radius') }),
        h('input', { id: 'nui-fp-r' + i, class: 'nui-input', type: 'text', inputmode: 'decimal', value: String(q.radius), data: { nurbsPointRadius: String(i) }, onchange: (e) => { error = S.setPoint(i, 'radius', e.target.value); if (error) render(); } }),
        h('button', { type: 'button', class: 'nui-icon', 'aria-label': t('nurbs.ui.fp.remove'), title: t('nurbs.ui.fp.remove'), data: { nurbsPointRemove: String(i) }, onclick: () => S.removePoint(i) }, h('i', { class: 'bi bi-x', 'aria-hidden': 'true' })))),
      h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsPointAdd: '' }, onclick: () => { error = S.addPoint(); if (error) render(); } }, t('nurbs.ui.fp.add'))) : null;
    // MW.1137: a run of edges that flow into each other: the tick One setting along the chain, and a radius at each joint
    const runSt = S.cmd === 'solid.fillet_edges' ? S.runState() : { run: false };
    const chainBox = runSt.run ? h('div', { class: 'nui-chain', data: { nurbsChain: '' } },
      h('label', { class: 'nui-check' }, h('input', { type: 'checkbox', checked: S.chainTick(), data: { nurbsChainTick: '' }, onchange: (e) => S.setChain(e.target.checked) }), ' ', t('nurbs.ui.chain.tick')),
      h('p', { class: 'nui-need', text: t(S.chainTick() ? 'nurbs.ui.chain.on' : 'nurbs.ui.chain.off', { n: runSt.edges, length: fmt(runSt.length, 2), deg: N.blend.CHAIN_DEGREES }) }),
      S.chainTick() ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsJointRows: '' }, title: t('nurbs.ui.chain.joints.tip'), onclick: () => { error = S.jointRows(); render(); } }, t('nurbs.ui.chain.joints')) : null) : null;
    // MW.545: Swap sides (a round with two distances): the radius box and the second distance trade numbers; the picked faces keep their order
    const swapBtn = 'distance2' in S.opts ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsSwapSides: '' }, disabled: !(S.opts.distance2 > 0), title: t('nurbs.ui.swap_sides.tip'),
      onclick: () => { error = S.swapSides(); if (error) render(); } }, h('i', { class: 'bi bi-arrow-left-right', 'aria-hidden': 'true' }), ' ', t('nurbs.ui.swap_sides')) : null;
    const onSurf = S.cmd === 'curve.onSurface';   // MW.755: its points are clicked on the surface, never typed in space
    const wantsPoints = !onSurf && cmd.needs.some((x) => x.kind === 'points');
    const pts = wantsPoints ? h('div', { class: 'nui-points' },
      h('label', { for: 'nui-pts', text: t('nurbs.ui.points.label') }),
      h('textarea', { id: 'nui-pts', class: 'nui-input', rows: 3, data: { nurbsPoints: '' }, value: (S.points || []).map((p) => p.join(', ')).join('\n'), placeholder: '0, 0, 0\n50, 0, 10\n100, 0, 0',
        onchange: (e) => {
          const rows = e.target.value.split(/\n|;/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(/[\s,]+/).map(Number));
          if (rows.some((r) => r.length < 2 || r.length > 3 || r.some((v) => !Number.isFinite(v)))) { error = { key: 'nurbs.ui.err.points' }; render(); return; }
          S.setPoints(rows.map((r) => (r.length === 2 ? [r[0], r[1], 0] : r)));
        } }),
      refSelect(),
      host.pickPoints ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsPickPoints: '' }, disabled: busy,
        onclick: async () => { busy = true; render(); try { const p = await host.pickPoints(); if (p && p.length) S.setPoints(p); } finally { busy = false; render(); } } }, t('nurbs.ui.points.pick')) : null) : null;
    // MW.739: the host's sketch curves, to add to Join from a list as well as by a click
    const sketchSel = () => {
      const list = S.cmd === 'curve.join' && host.edges && host.edges.sketchCurves ? host.edges.sketchCurves() : [];
      return list.length ? h('select', { class: 'select-cc', data: { nurbsSketchCurve: '' }, 'aria-label': t('nurbs.ui.join.sketch_add'), onchange: (e) => { const i = e.target.value; if (i !== '') host.edges.addSketchCurve(list[Number(i)].key); } },
        h('option', { value: '', text: t('nurbs.ui.join.sketch_add') }), ...list.map((c, i) => h('option', { value: String(i), text: c.label }))) : null;
    };
    // a textarea takes its text from the property, not the attribute: points picked or added from the list show in the box
    const area = pts && pts.querySelector('textarea');
    if (area) area.value = (S.points || []).map((p) => p.join(', ')).join('\n');
    const picks = S.picks.length ? h('ol', { class: 'nui-picks', data: { nurbsPicks: '' } }, ...S.picks.map((p) => h('li', { text: (N.doc.item(S.doc, p.id)?.name || p.id) + (p.sub ? ' · ' + t('nurbs.ui.sub.' + p.sub) : '') }))) : null;
    // MW.259: Curve from edges also lists what is picked on the host's bodies
    const isEdges = S.cmd === 'curve.edges';
    const bodyPicks = (isEdges || S.cmd === 'curve.join') && host.edges ? host.edges.picks() : [];
    const edgeList = bodyPicks.length ? h('ol', { class: 'nui-picks', data: { nurbsEdgePicks: '' } }, ...bodyPicks.map((label, i) => h('li', {}, label + ' ',
      h('button', { type: 'button', class: 'nui-icon', 'aria-label': t('nurbs.ui.edges.drop'), title: t('nurbs.ui.edges.drop'), data: { nurbsEdgeDrop: String(i) }, onclick: () => host.edges.remove(i) }, h('i', { class: 'bi bi-x', 'aria-hidden': 'true' }))))) : null;
    const nothing = isEdges && !S.picks.length && !bodyPicks.length;
    const needLine = isEdges ? t(host.edges ? 'nurbs.ui.edges.need_body' : 'nurbs.ui.edges.need', { have: S.picks.length + bodyPicks.length })
      : onSurf ? t(n ? 'nurbs.ui.need.on_surface' : 'nurbs.ui.onsurf.ready', { have: (S.points || []).length })
      : n ? needText(n) : S.extra() ? t('nurbs.ui.need.more_' + S.extra(), { have: S.picks.length + (S.cmd === 'curve.join' ? bodyPicks.length : 0) }) : t('nurbs.ui.ready');
    return h('div', { class: 'nui-card', data: { nurbsCmd: S.cmd } },
      h('h3', { class: 'nui-h', text: t(cmd.label) }),
      h('p', { class: 'nui-need', data: { nurbsNeed: nothing ? 'edges' : n ? n.kind : 'ready' }, text: needLine }),
      S.cmd === 'curve.formula' ? h('p', { class: 'nui-note', text: t('nurbs.ui.formula.hint') }) : null,
      S.cmd === 'curve.join' && host.edges ? h('p', { class: 'nui-note', text: t('nurbs.ui.join.hint') }) : null,
      onSurf ? h('p', { class: 'nui-note', text: t('nurbs.ui.onsurf.hint') }) : null,
      S.cmd === 'curve.offsetSurface' ? h('p', { class: 'nui-note', text: t('nurbs.ui.onsurf.offset_hint') }) : null,
      onSurf && (S.points || []).length ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsOnDrop: '' }, onclick: () => host.onSurface.drop() }, t('nurbs.ui.onsurf.drop')) : null,
      picks, edgeList, sketchSel(), pts, fields.length ? h('div', { class: 'nui-fields' }, ...fields) : null, chainBox, swapBtn, pointList,
      S.cmd === 'curve.formula' ? h('p', { class: 'nui-note', data: { nurbsPreview: 'ok' }, text: previewLine().text }) : null,
      h('div', { class: 'nui-row' },
        h('button', { type: 'button', class: 'btn-plot btn-sm-cc', data: { nurbsRun: '' }, disabled: !!n || busy || nothing, onclick: runIt }, t('nurbs.ui.run')),
        S.picks.length ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: () => S.unpick() }, t('nurbs.ui.back')) : null,
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsCancel: '' }, onclick: () => { error = null; S.cancel(); } }, t('nurbs.ui.cancel'))));
  }

  /** 0.14 MW.285: the last unrolled piece: save it (DXF, SVG, tiled PDF at 1:1) or carry curves drawn on it back. */
  function unrollCard() {
    if (!lastUnroll) return null;
    const u = lastUnroll, g = u.geometry, base = host.base() + '-flat';
    const save = (kind) => {
      try {
        if (kind === 'pdf') {
          const r = N.unrollOut.toPdfTiled(g, { unit: u.unit, paper });
          host.save(base + '.pdf', r.text, 'application/pdf');
          say(t('nurbs.ui.unroll.pages', { file: base + '.pdf', n: r.pages, paper: r.paper }));
        } else {
          host.save(base + '.' + kind, kind === 'dxf' ? N.unrollOut.toDxf(g, { unit: u.unit }) : N.unrollOut.toSvg(g, { unit: u.unit }), kind === 'dxf' ? 'image/vnd.dxf' : 'image/svg+xml');
          say(t('nurbs.ui.unroll.saved', { file: base + '.' + kind, w: fmt(u.width, 2), h: fmt(u.height, 2), unit: u.unit }));
        }
      } catch (e) { error = { key: 'nurbs.ui.err.failed', vars: { error: String(e?.message || e) } }; render(); }
    };
    return h('div', { class: 'nui-card', data: { nurbsUnroll: '' } },
      h('h3', { class: 'nui-h', text: t('nurbs.ui.unroll.save') }),
      h('p', { class: 'nui-note', data: { nurbsUnrollNumbers: '' }, text: t('nurbs.ui.unroll.done', { w: fmt(u.width, 2) + ' ' + u.unit, h: fmt(u.height, 2) + ' ' + u.unit, flat: fmt(u.areaFlat, 1), surf: fmt(u.areaSurface, 1), stretch: fmt(u.stretch * 100, 2) }) }),
      h('div', { class: 'nui-row' },
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsUnrollSave: 'dxf' }, onclick: () => save('dxf') }, t('nurbs.ui.unroll.dxf')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsUnrollSave: 'svg' }, onclick: () => save('svg') }, t('nurbs.ui.unroll.svg')),
        h('select', { class: 'select-cc', data: { nurbsUnrollPaper: '' }, 'aria-label': t('nurbs.ui.unroll.pdf'), onchange: (e) => { paper = e.target.value; } },
          ...Object.keys(N.unrollOut.PAPERS).map((p) => h('option', { value: p, selected: p === paper, text: p }))),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsUnrollSave: 'pdf' }, onclick: () => save('pdf') }, t('nurbs.ui.unroll.pdf'))),
      h('div', { class: 'nui-row' },
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsUnrollWrap: '' }, title: t('nurbs.ui.unroll.wrap_hint'), onclick: () => { error = null; S.start('surface.wrapBack'); } }, t('nurbs.ui.unroll.wrap'))));
  }

  // MW.772: Move points: pick on the net (the view), then drag an arrow or type a distance
  const move = { dir: 'n', dist: '10' };
  const upTo = (x) => fmt(Math.ceil(x * 1e6) / 1e6, 6);   // the furthest the surface moved: rounded up, never under
  const poleLine = (r) => t('nurbs.ui.poles.done', { n: r.moved, d: fmt(r.distance, 6), dir: r.dir.toUpperCase(), max: upTo(r.max) });
  function runMove() {
    const d = Number(String(move.dist).trim().replace(',', '.'));
    if (!String(move.dist).trim() || !Number.isFinite(d)) { error = { key: 'nurbs.err.pole_value' }; render(); return; }
    const r = S.movePoles(move.dir, d, t('nurbs.cmd.move_poles'));
    if (!r.ok) { error = r.error; render(); return; }
    error = null; say(poleLine(r.report));
  }
  function poleSection(it) {
    if (!host.poles) return null;
    const p = S.poles && S.poles.id === it.id ? S.poles : null;
    const head = h('h4', { class: 'nui-h', text: t('nurbs.ui.poles.title') });
    if (!netOn(it.id) && !host.view.cvs) return h('div', { data: { nurbsPoles: 'off' } }, head, h('p', { class: 'nui-note', text: t('nurbs.ui.poles.show') }));
    return h('div', { class: 'nui-points', data: { nurbsPoles: String(p ? p.list.length : 0) } }, head,
      h('p', { class: 'nui-note', text: t(p ? 'nurbs.ui.poles.picked' : 'nurbs.ui.poles.hint', { n: p ? p.list.length : 0 }) }),
      p ? h('table', { class: 'nui-edges', data: { nurbsPoleTable: '' } },
        h('thead', {}, h('tr', {}, ...[t('nurbs.ui.poles.row'), t('nurbs.ui.poles.col'), 'x', 'y', 'z', t('nurbs.ui.poles.weight')].map((x) => h('th', { scope: 'col', text: x })))),
        h('tbody', {}, ...p.list.map(([i, j]) => h('tr', { data: { nurbsPole: i + ',' + j } },
          ...[i, j, ...it.surface.cvs[i][j].map((x) => fmt(x, 6)), fmt(it.surface.w ? it.surface.w[i][j] : 1, 6)].map((x) => h('td', { class: 'tabular', text: String(x) })))))) : null,
      p ? h('div', { class: 'nui-fields' },
        h('label', { for: 'nui-move-dir', text: t('nurbs.ui.poles.dir') }),
        h('select', { id: 'nui-move-dir', class: 'select-cc', data: { nurbsMoveDir: '' }, onchange: (e) => { move.dir = e.target.value; } },
          ...N.tools.POLE_DIRS.map((d) => h('option', { value: d, selected: d === move.dir, text: d.toUpperCase() }))),
        h('label', { for: 'nui-move-dist', text: t('nurbs.ui.poles.dist') }),
        h('input', { id: 'nui-move-dist', class: 'nui-input', type: 'text', inputmode: 'decimal', value: move.dist, data: { nurbsMoveDist: '' }, oninput: (e) => { move.dist = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); move.dist = e.target.value; runMove(); } } })) : null,
      p ? h('div', { class: 'nui-row' },
        h('button', { type: 'button', class: 'btn-plot btn-sm-cc', data: { nurbsMove: '' }, onclick: runMove }, t('nurbs.ui.poles.move')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsMoveClear: '' }, onclick: () => S.clearPoles() }, t('nurbs.ui.poles.clear'))) : null);
  }

  // 0.14 MW.349: Control net. The ticks and the Show all box live in the view (host.view.net), the numbers and the check here.
  const net = { sel: null, tol: 0.001, check: null };
  const netView = (patch) => host.setView({ ...host.view, net: { on: [], all: false, ...(host.view.net || {}), tol: net.tol, ...patch } });
  const netOn = (id) => !!(host.view.net && (host.view.net.all || (host.view.net.on || []).includes(id)));
  function netCsv(sf) {
    const c = N.analysis.controlNet(sf);
    return ['row,column,weight,x,y,z', ...c.points.map((p) => [p.i, p.j, p.w, p.x, p.y, p.z].join(','))].join('\n') + '\n';
  }
  function netLine(label, ref) {
    return h('li', { class: 'nui-net-line', data: { nurbsNetLine: ref.kind } }, h('button', { type: 'button', class: 'btn-line btn-sm-cc', onclick: () => { netView({ focus: ref }); host.zoomTo?.(netBox(ref)); } }, label));
  }
  function netBox(ref) {   // the points a fault is made of, for a host that can zoom to them (mm)
    const it = N.doc.item(S.doc, ref.id); if (!it) return null;
    const c = it.surface.cvs;
    if (ref.kind === 'doubled') return [c[ref.a.i][ref.a.j], c[ref.b.i][ref.b.j]];
    if (ref.kind === 'crease') return ref.dir === 'u' ? c[ref.index] : c.map((r) => r[ref.index]);
    return N.curve.tessellate(N.surface.isoCurve(it.surface, ref.dir === 'u' ? 'u' : 'v', ref.knot), { tol: 0.5 }).points;
  }
  function netCard() {
    const list = S.doc.items.filter((i) => i.kind === 'surface');
    if (!list.length) return null;
    if (S.poles && S.poles.id !== net.picked) net.sel = S.poles.id;   // MW.772: the card follows a point picked in the view
    net.picked = S.poles ? S.poles.id : null;
    if (!net.sel || !list.some((i) => i.id === net.sel)) net.sel = list[0].id;
    const it = N.doc.item(S.doc, net.sel), c = N.analysis.controlNet(it.surface);
    const chk = net.check && net.check.id === it.id && net.check.geom === it.surface ? net.check.r : null;
    const nm = (id) => N.doc.item(S.doc, id)?.name || id;
    const dirName = (d) => t('nurbs.ui.net.dir_' + d);
    const lists = chk ? [
      h('p', { class: 'nui-note', data: { nurbsNetSummary: '' }, text: t('nurbs.ui.net.summary', { d: chk.doubled.length, c: chk.creases.length, k: chk.spareKnots.length, tol: chk.tol }) }),
      chk.poles.length ? h('p', { class: 'nui-note', text: t('nurbs.ui.net.poles', { n: chk.poles.length }) }) : null,
      chk.doubled.length ? h('div', {}, h('h4', { class: 'nui-h', text: t('nurbs.ui.net.doubled') }), h('ul', { class: 'nui-list', data: { nurbsNetDoubled: '' } }, ...chk.doubled.map((d) => netLine(t('nurbs.ui.net.doubled_line', { a: d.a.i + ',' + d.a.j, b: d.b.i + ',' + d.b.j, mm: fmt(d.dist, 6) }), { id: it.id, kind: 'doubled', a: d.a, b: d.b })))) : null,
      chk.creases.length ? h('div', {}, h('h4', { class: 'nui-h', text: t('nurbs.ui.net.creases') }), h('ul', { class: 'nui-list', data: { nurbsNetCreases: '' } }, ...chk.creases.map((k) => netLine(t('nurbs.ui.net.crease_line', { dir: dirName(k.dir), n: k.index, deg: fmt(k.angle, 1) }), { id: it.id, kind: 'crease', dir: k.dir, index: k.index })))) : null,
      chk.spareKnots.length ? h('div', {}, h('h4', { class: 'nui-h', text: t('nurbs.ui.net.spare') }), h('ul', { class: 'nui-list', data: { nurbsNetSpare: '' } }, ...chk.spareKnots.map((k) => netLine(t('nurbs.ui.net.spare_line', { dir: dirName(k.dir), at: fmt(k.knot, 5), mm: fmt(k.error, 7) }), { id: it.id, kind: 'knot', dir: k.dir, knot: k.knot })))) : null,
    ] : [];
    return h('div', { class: 'nui-card', data: { nurbsNet: '' } },
      h('h3', { class: 'nui-h', text: t('nurbs.ui.net.title') }),
      h('div', { class: 'nui-row' },
        h('label', { class: 'nui-inline' }, h('input', { type: 'checkbox', checked: netOn(it.id), disabled: !!(host.view.net && host.view.net.all), data: { nurbsNetTick: it.id },
          onchange: (e) => { const on = new Set((host.view.net && host.view.net.on) || []); if (e.target.checked) on.add(it.id); else on.delete(it.id); netView({ on: [...on] }); } }), ' ', t('nurbs.ui.net.show')),
        h('label', { class: 'nui-inline' }, h('input', { type: 'checkbox', checked: !!(host.view.net && host.view.net.all), data: { nurbsNetAll: '' }, onchange: (e) => netView({ all: e.target.checked }) }), ' ', t('nurbs.ui.net.all')),
        list.length > 1 ? h('select', { class: 'select-cc', data: { nurbsNetSel: '' }, 'aria-label': t('nurbs.ui.net.surface'), onchange: (e) => { net.sel = e.target.value; render(); } }, ...list.map((s) => h('option', { value: s.id, selected: s.id === net.sel, text: s.name || s.id }))) : null),
      h('p', { class: 'nui-meta', data: { nurbsNetNumbers: '' }, text: t('nurbs.ui.net.numbers', { name: nm(it.id), du: c.degreeU, dv: c.degreeV, nu: c.countU, nv: c.countV, n: c.points.length }) + (c.rational ? ' · ' + t('nurbs.panel.rational') : '') }),
      h('p', { class: 'nui-meta', data: { nurbsNetKnots: '' }, text: t('nurbs.ui.net.knots', { ku: c.knotsU.map((x) => fmt(x, 4)).join(' '), kv: c.knotsV.map((x) => fmt(x, 4)).join(' ') }) }),
      it.trim ? h('p', { class: 'nui-note', text: t('nurbs.ui.net.untrimmed') }) : null,
      h('div', { class: 'nui-fields' },
        h('label', { for: 'nui-net-tol', text: t('nurbs.ui.net.tol') }),
        h('input', { id: 'nui-net-tol', class: 'nui-input', type: 'text', inputmode: 'decimal', value: String(net.tol), data: { nurbsNetTol: '' },
          onchange: (e) => { const v = Number(e.target.value); if (v > 0 && v < 1e6) { net.tol = v; error = null; } else error = { key: 'nurbs.err.net_option' }; render(); } })),
      h('div', { class: 'nui-row' },
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsNetCheck: '' }, onclick: () => {
          try { net.check = { id: it.id, geom: it.surface, r: N.tools.run(S.doc, 'surface.net_check', { surface: it.id, tol: net.tol }).report.netCheck }; error = null; netView({}); }
          catch (e) { error = { key: e && e.code ? e.code : 'nurbs.ui.err.failed', vars: (e && e.vars) || { error: String(e?.message || e) } }; render(); }
        } }, t('nurbs.ui.net.check')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsNetRemove: '' }, disabled: !!S.cmd, onclick: () => {
          try {
            if (!N.tools.run(S.doc, 'surface.net_check', { surface: it.id, tol: net.tol }).report.netCheck.spareKnots.length) { error = null; say(t('nurbs.ui.net.none_spare')); return; }
            S.start('surface.remove_spare_knots'); S.opts.tol = net.tol; S.pick({ id: it.id });
            const r = S.run(t('nurbs.ui.net.remove'));
            if (!r.ok) { error = r.error; S.cancel(); render(); return; }
            error = null; net.check = null;
            say(t('nurbs.ui.net.removed', { n: r.report.spareKnots.removed, mm: fmt(Math.max(r.report.spareKnots.maxMovement, 1e-9), 9), tol: net.tol }));
          } catch (e) { error = { key: e && e.code ? e.code : 'nurbs.ui.err.failed', vars: (e && e.vars) || { error: String(e?.message || e) } }; render(); }
        } }, t('nurbs.ui.net.remove')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsNetCsv: '' }, onclick: () => { host.save((host.base() || 'surface') + '-' + (it.name || it.id) + '-net.csv', netCsv(it.surface), 'text/csv'); say(t('nurbs.ui.net.saved', { n: c.points.length })); } }, t('nurbs.ui.net.csv'))),
      poleSection(it),
      ...lists);
  }

  function itemRows() {
    if (!S.doc.items.length) return h('p', { class: 'nui-note', data: { nurbsEmpty: '' }, text: t('nurbs.ui.empty') });
    const n = S.cmd ? S.need() : null;
    const want = n && n.kind !== 'points' ? n.kind : (S.cmd && !n ? (S.extra() || (S.cmd === 'curve.project' || S.cmd === 'curve.pull' ? 'any' : null)) : null);   // curve | surface | edge | end (solid: the Solids list)
    return h('ul', { class: 'nui-list nui-items', data: { nurbsItems: '' } }, ...S.doc.items.map((it) => {
      const row = N.tools.panel({ ...S.doc, items: [it], links: [] }).items[0];
      const deg = Array.isArray(row.degree) ? row.degree.join(' × ') : row.degree, cvs = Array.isArray(row.cvs) ? row.cvs.join(' × ') : row.cvs;
      const pickBtns = [];
      if (want === 'edge' && it.kind === 'surface') for (const e of N.surface.EDGES) pickBtns.push(h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsPick: it.id + '.' + e }, onclick: () => S.pick({ id: it.id, sub: e }) }, t('nurbs.ui.sub.' + e)));
      else if (want === 'end' && it.kind === 'curve') for (const e of ['start', 'end']) pickBtns.push(h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsPick: it.id + '.' + e }, onclick: () => S.pick({ id: it.id, sub: e }) }, t('nurbs.ui.sub.' + e)));
      else if (want && (want === it.kind || (want === 'any' && (it.kind === 'curve' || it.kind === 'surface')))) pickBtns.push(h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsPick: it.id }, disabled: S.picks.some((p) => p.id === it.id) && !(S.cmd === 'solid.fillet_edges' && !(S.picks.length % 2 === 1 && S.picks.at(-1).id === it.id)), onclick: () => S.pick({ id: it.id }) }, t('nurbs.ui.pick')));   // Fillet several edges: a face may be in several pairs
      return h('li', { class: 'nui-item', data: { nurbsItem: it.id, kind: it.kind }, ondblclick: it.formula ? () => { error = null; S.editFormula(it.id); } : undefined, title: it.formula ? t('nurbs.ui.formula.edit') : undefined },
        h('span', { class: 'nui-name', text: it.name || it.id, title: it.id }),
        h('span', { class: 'nui-meta', text: t('nurbs.ui.kind.' + it.kind) + ' · ' + t('nurbs.panel.degree') + ' ' + deg + ' · ' + t('nurbs.panel.cvs') + ' ' + cvs + (row.rational ? ' · ' + t('nurbs.panel.rational') : '') + (it.formula ? ' · ' + t('nurbs.ui.formula.from') : '') + (it.trim ? ' · ' + t('nurbs.ui.trimmed', { holes: it.trim.holes.length }) : '') + (N.solid.solidOf(S.doc, it.id) ? ' · ' + t('nurbs.ui.solid.face_of', { name: N.solid.solidOf(S.doc, it.id).name || N.solid.solidOf(S.doc, it.id).id }) : '') }),
        h('span', { class: 'nui-acts' }, ...pickBtns,
          it.formula ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsFormulaEdit: it.id }, onclick: () => { error = null; S.editFormula(it.id); } }, t('nurbs.ui.formula.edit')) : null,
          h('button', { type: 'button', class: 'nui-icon', title: t(it.hidden ? 'nurbs.ui.show' : 'nurbs.ui.hide'), 'aria-label': t(it.hidden ? 'nurbs.ui.show' : 'nurbs.ui.hide'), data: { nurbsHide: it.id }, onclick: () => S.setHidden(it.id, !it.hidden, t('nurbs.ui.hide')) }, h('i', { class: 'bi ' + (it.hidden ? 'bi-eye-slash' : 'bi-eye'), 'aria-hidden': 'true' })),
          h('button', { type: 'button', class: 'nui-icon', title: t('nurbs.ui.rename'), 'aria-label': t('nurbs.ui.rename'), onclick: () => { const v = window.prompt(t('nurbs.ui.rename'), it.name || ''); if (v != null) S.rename(it.id, v, t('nurbs.ui.rename')); } }, h('i', { class: 'bi bi-pencil', 'aria-hidden': 'true' })),
          h('button', { type: 'button', class: 'nui-icon', title: t('nurbs.ui.delete'), 'aria-label': t('nurbs.ui.delete'), data: { nurbsDelete: it.id }, onclick: () => S.remove(it.id, t('nurbs.ui.delete')) }, h('i', { class: 'bi bi-trash', 'aria-hidden': 'true' }))));
    }));
  }

  /** The solids: each a group of faces that closes. Pick one for a Boolean; Ungroup keeps the faces; Delete removes them too. */
  function solidRows() {
    const list = N.solid.solids(S.doc);
    if (!list.length) return h('p', { class: 'nui-note', data: { nurbsNoSolids: '' }, text: t('nurbs.ui.solid.none') });
    const n = S.cmd ? S.need() : null, want = n && n.kind === 'solid';
    return h('ul', { class: 'nui-list nui-items', data: { nurbsSolids: '' } }, ...list.map((b) => h('li', { class: 'nui-item', data: { nurbsSolid: b.id } },
      h('span', { class: 'nui-name', text: b.name || b.id, title: b.id }),
      h('span', { class: 'nui-meta', text: t('nurbs.ui.solid.faces', { n: b.faces.length }) }),
      h('span', { class: 'nui-acts' },
        want ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsPick: b.id }, disabled: S.picks.some((p) => p.id === b.id), onclick: () => S.pick({ id: b.id }) }, t('nurbs.ui.pick')) : null,
        host.bake ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsBake: b.id }, disabled: busy, onclick: () => host.bake.run(b.id) }, host.bake.label) : null,
        h('button', { type: 'button', class: 'nui-icon', title: t('nurbs.ui.solid.ungroup'), 'aria-label': t('nurbs.ui.solid.ungroup'), data: { nurbsUngroup: b.id }, onclick: () => S.removeSolid(b.id, {}, t('nurbs.ui.solid.ungroup')) }, h('i', { class: 'bi bi-box-arrow-up', 'aria-hidden': 'true' })),
        h('button', { type: 'button', class: 'nui-icon', title: t('nurbs.ui.solid.delete'), 'aria-label': t('nurbs.ui.solid.delete'), data: { nurbsSolidDelete: b.id }, onclick: () => S.removeSolid(b.id, { faces: true }, t('nurbs.ui.solid.delete')) }, h('i', { class: 'bi bi-trash', 'aria-hidden': 'true' }))))));
  }

  /** The last scan fit: one row per face, the fit error measured against the scan (mesh to surface). */
  function scanTable() {
    if (!lastScan || !lastScan.list || !lastScan.list.length) return null;
    return h('div', { class: 'nui-scan', data: { nurbsScan: '' } },
      h('h3', { class: 'nui-h', text: t('nurbs.ui.scan.title') }),
      h('table', { class: 'nui-edges', data: { nurbsScanTable: '' } },
        h('thead', {}, h('tr', {}, ...['nurbs.ui.scan.face', 'nurbs.ui.scan.kind', 'nurbs.ui.scan.tris', 'nurbs.ui.scan.rms', 'nurbs.ui.scan.max', 'nurbs.ui.scan.within'].map((k) => h('th', { scope: 'col', text: t(k) })))),
        h('tbody', {}, ...lastScan.list.map((p) => h('tr', { data: { nurbsScanRow: p.id, ok: p.max <= lastScan.tol ? '1' : '0' } },
          h('td', { text: p.name }), h('td', { text: t('nurbs.ui.scan.k.' + p.kind)
            + (p.blend ? ' · ' + (p.blend.from != null ? t('nurbs.ui.scan.blendvar', { a: fmt(p.blend.from, 3), b: fmt(p.blend.to, 3) }) : t('nurbs.ui.scan.blend', { r: fmt(p.blend.radius, 3) })) + ' (' + p.blend.between.join(', ') + ')' : p.radius != null && p.kind !== 'freeform' ? ' · ' + t('nurbs.ui.scan.radius', { r: fmt(p.radius, 3) }) : '')
            + (p.ring != null ? ' · ' + t('nurbs.ui.scan.ring', { R: fmt(p.ring, 3) }) : '')
            + (p.halfAngle != null ? ' · ' + t('nurbs.ui.scan.halfangle', { a: fmt(p.halfAngle, 2) }) : '')
            + (p.trimmed ? ' · ' + t('nurbs.ui.scan.trimmed') : '') }), h('td', { class: 'tabular', text: String(p.tris) }),
          h('td', { class: 'tabular', text: fmt(p.rms, 4) }), h('td', { class: 'tabular', text: fmt(p.max, 4) }), h('td', { class: 'tabular', text: fmt(p.within * 100, 1) + ' %' }))))),
      host.cloud && lastScan.map && lastScan.map.length ? h('label', { class: 'nui-inline' }, h('input', { type: 'checkbox', checked: devOn, data: { nurbsDevmap: '' }, onchange: (e) => { devOn = e.target.checked; host.cloud(devOn ? lastScan.map : null, lastScan.tol); render(); } }), ' ', t('nurbs.ui.scan.devmap')) : null,
      host.cloud && devOn && lastScan.map && lastScan.map.length ? h('p', { class: 'nui-note', data: { nurbsDevlegend: '' }, text: t('nurbs.ui.scan.devlegend', { tol: lastScan.tol }) }) : null,
      lastScan.pieces && lastScan.pieces.length ? h('p', { class: 'nui-note', text: t('nurbs.ui.scan.unfitted_list', { list: lastScan.pieces.map((u) => t('nurbs.ui.scan.u.' + u.reason, { tris: u.tris })).join('; ') }) }) : null,
      h('p', { class: 'nui-note', text: t('nurbs.ui.scan.note', { ign: fmt((lastScan.ignored || 0) * 100, 1) }) }));
  }

  function edgeTable() {
    const p = N.tools.panel(S.doc);
    if (!p.edges.length) return h('p', { class: 'nui-note', text: t('nurbs.panel.none') });
    const name = (id) => N.doc.item(S.doc, id)?.name || id;
    return h('table', { class: 'nui-edges', data: { nurbsEdges: '' } },
      h('thead', {}, h('tr', {}, ...['nurbs.ui.edge', 'nurbs.panel.want', 'nurbs.panel.got', 'nurbs.panel.gap', 'nurbs.panel.angle', 'nurbs.panel.dk'].map((k) => h('th', { scope: 'col', text: t(k) })))),
      h('tbody', {}, ...p.edges.map((e) => h('tr', { data: { nurbsEdge: e.a + '.' + e.edgeA + '|' + e.b + '.' + e.edgeB, ok: rank(e.got) >= rank(e.want) ? '1' : '0' } },
        h('td', { text: name(e.a) + ' ' + e.edgeA + ' · ' + name(e.b) + ' ' + e.edgeB }), h('td', { text: e.want }), h('td', { text: e.got === 'none' ? '—' : e.got }),
        h('td', { class: 'tabular', text: fmt(e.gap) }), h('td', { class: 'tabular', text: fmt(e.angle, 3) }), h('td', { class: 'tabular', text: fmt(e.dk, 5) })))));
  }
  const rank = (c) => ({ none: -1, G0: 0, G1: 1, G2: 2 }[c] ?? -1);

  async function importFile() {
    if (!host.open) return;
    const f = await host.open(['.step', '.stp', '.igs', '.iges', '.ccnurbs', ...(host.threedm ? ['.3dm'] : [])]);
    if (!f) return;
    try {
      const ext = (f.name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();   // MW.948: ".3dm" has a digit
      let exact = null;   // MW.947: a .3dm's curves and surfaces as they are (the host reads the file)
      if (ext === '3dm') { say(t('nurbs.ui.3dm.reading', { file: f.name })); render(); await new Promise((done) => setTimeout(done, 30)); exact = await host.threedm(f.file); }
      if (exact && !exact.doc.items.length) { error = null; say(report3dm(t, exact.report, f.name)); render(); return; }
      const isIges = ext === 'igs' || ext === 'iges', isStep = ext === 'step' || ext === 'stp';
      let doc = exact ? exact.doc : null, eng = null;   // eng: MW.1210, the host's exact reader (the conversion engine) took the file
      const viaHost = async () => { say(t('nurbs.ui.exact.reading', { file: f.name })); render(); await new Promise((done) => setTimeout(done, 30)); eng = await host.exact(f.file || f); doc = eng.doc; };
      if (!doc) {
        try { doc = isIges ? N.iges.readIges(f.text) : ext === 'ccnurbs' ? N.doc.fromJSON(f.text) : N.step.readStep(f.text); } catch (e) {
          if (!(host.exact && (isIges || isStep))) throw e;   // our reader refused it (an IGES of analytic surfaces answers iges_empty or iges_pointer): the host's exact reader may take it
          try { await viaHost(); } catch (e2) { throw e2 && e2.code && e2.code.startsWith('nurbs.ui.exact.') ? e2 : e; }
        }
        if (!eng && host.exact && isIges && igesHoldsMore(f.text)) { const own = doc; try { await viaHost(); } catch { doc = own; eng = null; } }   // entities of ours-not-read: the exact reader reads the whole file
        if (!eng && host.exact && isStep && !doc.items.length) await viaHost();
      }
      const r = S.importDoc(doc, t('nurbs.ui.import'));
      if (!r.ok) { error = r.error; render(); return; }
      error = null; say(eng ? exactLine(t, eng, f.name) : exact ? report3dm(t, exact.report, f.name) : t('nurbs.ui.imported', { n: r.n, file: f.name }));
    } catch (e) { error = e && e.code ? { key: e.code, vars: e.vars } : { key: 'nurbs.ui.err.failed', vars: { error: String(e?.message || e) } }; render(); }
  }
  /** MW.948: the curves, surfaces, holes and solids as a .3dm (nurbs/to3dm.js; the host writes the file). */
  async function export3dm() {
    const file = host.base() + '.3dm';
    try {
      const { objects, report } = N.to3dm.to3dm(S.doc);
      host.save(file, await host.threedmOut(objects), 'application/octet-stream');
      say(t('nurbs.ui.3dm.saved', { file, surfaces: report.surfaces + report.breps - report.solids, curves: report.curves, solids: report.solids }));
    } catch (e) { error = { key: 'nurbs.ui.err.failed', vars: { error: String(e?.message || e) } }; render(); }
  }
  function exportAs(kind) {
    if (!S.doc.items.length) { error = { key: 'nurbs.ui.err.export_empty' }; render(); return; }
    if (kind === '3dm') { export3dm(); return; }
    const name = host.base();
    const sr = kind === 'step' ? N.step.writeStepReport(S.doc, { name }) : kind === 'iges' ? N.iges.writeIgesReport(S.doc, { name }) : null;   // solids as closed shells (STEP 0.9 SU.747c; IGES entity 186 the same day)
    const out = kind === 'step' ? [sr.text, name + '.step', 'model/step']
      : kind === 'iges' ? [sr.text, name + '.igs', 'model/iges'] : [N.doc.toJSON(S.doc), name + '.ccnurbs', 'application/json'];
    host.save(out[1], out[0], out[2]);
    const shells = sr ? sr.solids.filter((x) => x.closed).length : 0, open = sr ? sr.solids.length - shells : 0;
    say(t('nurbs.ui.exported', { file: out[1] }) + (sr && sr.solids.length ? ' ' + t('nurbs.ui.exported_shells', { n: shells, open }) : ''));   // IGES carries trimmed faces as entity 144 since 0.9 (DC.54)
  }

  // a render can remove the focused field, whose blur fires its change, which renders again: never nest, render once more after
  let rendering = false, again = false;
  /** 0.16 MW.945: the whole body (the mesh the Scan group reads) unfolded into flat pieces (unfold.js, loaded on first use). */
  async function unfoldBody() {
    error = null;
    const mesh = host.scan.get();
    if (!mesh) { error = { key: 'nurbs.err.net_empty' }; render(); return; }
    const { openUnfold } = await import('./unfold.js');
    openUnfold({ N, t, mesh, save: (name, text, type) => host.save(name, text, type), say: (text) => host.print?.(text), fmt });
  }
  function render() {
    if (rendering) { again = true; return; }
    rendering = true;
    try { draw(); } finally { rendering = false; }
    if (again) { again = false; queueMicrotask(render); }
  }
  function draw() {
    const v = host.view;
    const kr = v.mode === 'curvature' && host.range ? host.range() : null;
    const cr = v.comb && host.combReport ? host.combReport() : null;
    const combNote = !v.comb ? '' : cr && cr.kMax > 0 ? t('nurbs.ui.comb_note', { n: cr.items, k: fmt(cr.kMax, 6), r: fmt(cr.rMin, 4) }) : cr ? t('nurbs.ui.comb_flat', { n: cr.items }) : '';
    root.replaceChildren(...[   // null entries are left out: replaceChildren(null) would write the word "null"
      h('div', { class: 'nui-row nui-top' },
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsUndo: '' }, disabled: !S.canUndo, onclick: () => { const l = S.undo(); if (l) say(t('nurbs.ui.undid', { what: l })); } }, h('i', { class: 'bi bi-arrow-counterclockwise', 'aria-hidden': 'true' }), ' ', t('nurbs.ui.undo')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsRedo: '' }, disabled: !S.canRedo, onclick: () => { const l = S.redo(); if (l) say(t('nurbs.ui.redid', { what: l })); } }, h('i', { class: 'bi bi-arrow-clockwise', 'aria-hidden': 'true' }), ' ', t('nurbs.ui.redo')),
        h('label', { class: 'nui-inline' }, t('nurbs.ui.view') + ' ',
          h('select', { class: 'select-cc', data: { nurbsMode: '' }, onchange: (e) => host.setView({ ...host.view, mode: e.target.value }) },
            ...['shaded', 'zebra', 'curvature'].map((m) => h('option', { value: m, selected: v.mode === m, text: t('nurbs.ui.mode.' + m) })))),
        h('label', { class: 'nui-inline' }, h('input', { type: 'checkbox', checked: !!v.cvs, data: { nurbsCvs: '' }, onchange: (e) => host.setView({ ...host.view, cvs: e.target.checked }) }), ' ', t('nurbs.ui.cvs')),
        h('label', { class: 'nui-inline' }, h('input', { type: 'checkbox', checked: !!v.comb, data: { nurbsComb: '' }, onchange: (e) => host.setView({ ...host.view, comb: e.target.checked }) }), ' ', t('nurbs.ui.comb')),
        h('label', { class: 'nui-inline' }, t('nurbs.ui.iso') + ' ',
          h('select', { class: 'select-cc', data: { nurbsIso: '' }, onchange: (e) => host.setView({ ...host.view, iso: Number(e.target.value) }) },
            ...[0, 4, 8, 16, 32].map((n) => h('option', { value: String(n), selected: (v.iso || 0) === n, text: n ? String(n) : t('nurbs.ui.iso_off') }))))),
      v.comb && v.len !== undefined ? h('div', { class: 'nui-row', data: { nurbsCombSet: '' } },   // 0.14 MW.535: tooth length and density (a host that keeps neither shows no sliders)
        ...[['len', 0.02, 0.5, 0.01, (x) => Math.round(x * 100) + ' %', 'nurbs.ui.comb_len'], ['dens', 8, 256, 1, (x) => String(Math.round(x)), 'nurbs.ui.comb_dens']].map(([k, lo, hi, st, show, lab]) => {
          const out = h('output', { text: show(v[k]) });
          return h('label', { class: 'nui-inline' }, t(lab) + ' ', h('input', { type: 'range', min: String(lo), max: String(hi), step: String(st), value: String(v[k]), data: { nurbsComb: k },
            oninput: (e) => { out.textContent = show(Number(e.target.value)); host.setView({ ...host.view, [k]: Number(e.target.value), live: true }); } }), ' ', out);
        })) : null,
      v.comb && combNote ? h('p', { class: 'nui-note', data: { nurbsCombNote: '' }, text: combNote }) : null,
      kr ? h('p', { class: 'nui-note', data: { nurbsRange: '' }, text: t('nurbs.ui.krange', { min: fmt(kr.min, 6), max: fmt(kr.max, 6) }) }) : null,
      ...[...GROUPS, ...(host.onSurface ? [ON_GROUP] : []), ...(host.scan ? [SCAN_GROUP] : []), ...(host.cage ? [CAGE_GROUP] : []), ...extraGroups()].map(([g, ids]) => h('div', { class: 'nui-group', data: { nurbsGroup: g } }, h('h3', { class: 'nui-h', text: t(g) }),
        h('div', { class: 'nui-cmds' }, ...ids.map((id) => h('button', { type: 'button', class: 'btn-line btn-sm-cc' + (S.cmd === id ? ' is-on' : ''), 'aria-pressed': String(S.cmd === id), data: { nurbsStart: id },
          onclick: () => { error = null; if (S.cmd === id) S.cancel(); else S.start(id); } }, t(N.tools.COMMANDS[id].label))),
          g === 'nurbs.ui.g.surfaces' && host.scan ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsUnfold: '' }, title: t('nurbs.ui.unfold.tip'), onclick: unfoldBody }, t('nurbs.ui.unfold.title')) : null))),
      commandCard(),
      netCard(),
      error ? h('p', { class: 'nui-error', role: 'alert', data: { nurbsError: error.key }, text: errText(error) }) : null,
      note && !error ? h('p', { class: 'nui-note', 'aria-live': 'polite', text: note }) : null,
      scanTable(), unrollCard(),
      h('h3', { class: 'nui-h', text: t('nurbs.ui.items') }), itemRows(),
      h('h3', { class: 'nui-h', text: t('nurbs.ui.solids') }), solidRows(),
      h('h3', { class: 'nui-h', text: t('nurbs.panel.edges') }), edgeTable(), h('p', { class: 'nui-note', text: t('nurbs.panel.note') }),
      h('div', { class: 'nui-row' },
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsExport: 'step' }, onclick: () => exportAs('step') }, t('nurbs.ui.export.step')),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsExport: 'iges' }, onclick: () => exportAs('iges') }, t('nurbs.ui.export.iges')),
        host.threedmOut ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsExport: '3dm' }, onclick: () => exportAs('3dm') }, t('nurbs.ui.export.3dm')) : null,
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsExport: 'ccnurbs' }, onclick: () => exportAs('ccnurbs') }, t('nurbs.ui.export.ccnurbs')),
        host.open ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', data: { nurbsImport: '' }, onclick: importFile }, t('nurbs.ui.import')) : null)].filter((x) => x != null));
    const need = S.cmd ? S.need() : null;
    host.collecting?.(!!(S.cmd && ((need && need.kind !== 'points') || (!need && S.extra()))));
  }
  render();
  /** MW.772: an arrow was dragged in the view: the result line (or why it did not move). */
  const poleMoved = (r) => { if (r.error) { error = r.error; host.print?.(errText(r.error)); render(); } else { error = null; say(poleLine(r.report)); } };
  return { refresh: render, poleMoved, dispose: () => { host.collecting?.(false); host.cloud?.(null); root.remove(); } };
}
