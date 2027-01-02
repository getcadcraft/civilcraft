/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-ifc is a standalone library; its problem texts are English (an app passes its own `t` to translate what it shows). */
/**
 * align-read.js — IFC alignments into a neutral model, on cc-ifc's IfcFile (shared by every app; CivilCraft's ifc-civil-read.js is a client).
 * DOM-free; imports only cc-ifc files. Moved out of CivilCraft's ifc-civil-read.js (2026-11); CivilCraft's result is unchanged.
 *
 * THE NEUTRAL ALIGNMENT MODEL (what align-write.js writes and this file reads; it is CivilCraft's, unchanged). Lengths in the model's
 * units (metres, or feet), absolute project coordinates, angles in radians, stations in the alignment's own stationing:
 *   {
 *     name, id?, start (start station), end, length,
 *     pis:  [{ x, y, r (0 = angle point), ls1?, ls2? (spiral lengths), tr? (transition kind), cant? (mm) }]     the design the person edits
 *     pvis: [{ sta, z, L (vertical curve length, 0 = none) }]
 *     h:    [{ type 'LINE'|'CIRCULARARC'|'CLOTHOID'|'CUBIC'|'BLOSSCURVE'|'HELMERTCURVE'|'COSINECURVE'|'SINECURVE', x, y, dir (rad), dir1? (rad at the end),
 *              r0, r1 (signed radii, + turns left, 0 = straight), len (along the curve), sta (absolute), kind? (alignment.js kind), Lp? (cubic: length
 *              along its tangent), cs? (a spiral between two curves) }]          the derived horizontal layout (IfcAlignmentHorizontal)
 *     v:    [{ type 'CONSTANTGRADIENT'|'PARABOLICARC', sta (absolute), len, z0, g0, g1 }] | null                  (IfcAlignmentVertical)
 *     poly: [{ x, y, z|null, sta }]    (only the IFC4 / IFC2x3 polyline stand-in needs it)
 *     superEvents: [{ sta, L, R }]     (superelevation transition stations; fall-away slopes, corridor.js sign)
 *     design: { speed, unit 'km/h'|'mph', cls } | null
 *     rail: { … } | null, cant: { base (mm), segments: [...], curves: [...] } | null     (a railway; rail.js cantPlan's shape)
 *     al: { pointAt(sta) → { x, y, dir } } and prof: { ok, elevationAt(sta) }    (optional: align-write.js derives them from h / v when absent)
 *   }
 * Only `name`, `start` and `h` are needed to write a 4.3 alignment (v for a profile; pis / pvis for the CadCraft_Alignment tables).
 *
 *   readFrame(file, units?, foot?) → { f, g, P, N, raw, geo, rot, sc, k, LEN, fileUnit, pu, toProject }   the file's coordinate frame (GeoCtx, property sets, nests)
 *     foot: what the units' 'ft' is: 'ft' = the international foot (0.3048 m), 'file' = the foot the file is in (a file in feet of either kind keeps its
 *       numbers: for a new project, which has no foot of its own), else the US survey foot (1200/3937 m)
 *   readAlignments(file, { units, foot, t, layout, frame, hooks }) → { alignments, notes, used (ids read), frame }
 *     alignments: [{ name, start, pis, pvis, from 'layout'|'layout-4x1'|'pset', notes, design, gid, rail?, layout?: { h, v, cant } }]
 *     t(key, vars) → text (default: the English ones below); hooks.cant({ pis, start, cant, own, pu, name }) → rail | null (rail settings of a railway, and
 *     it may set pis[i].cant), hooks.rail(raw, pu) → cleaned rail settings; without hooks a railway's cant is left out and said in the notes.
 *     layout: true adds each entry's raw layout ({ h, v (d0 relative), cant }) so modelFromLayout can turn it into the model above.
 *   modelFromLayout({ name, start, h, v, pis?, pvis?, design? }, { fileUnit?: 1 }) → the neutral model (h gets dir1 / sta / kind / Lp, v gets absolute sta)
 *   layoutToPis(h, t?) → { pis, notes } · layoutToPvis(v, start, t?) → { pvis, notes } · segEnd(s) · segPoint(s, l) · KIND_OF · cubicParamFor(R, len)
 *
 * Where alignments come from, best first: IFC 4.3 IfcAlignment > IfcAlignmentHorizontal / Vertical / Cant segments (the start station from the
 * IfcReferent with Pset_Stationing at distance 0); IFC 4x1 IfcAlignmentCurve (line, circular arc, clothoid; vertical line / parabolic / circular);
 * CivilCraft's own IFC4 / IFC2x3 files: the PI and PVI tables of pset CadCraft_Alignment. A layout the PI model cannot hold (compound curves,
 * spirals between two arcs, an alignment that starts or ends in a curve) is not made into pis; it is said in the notes (and `layout: true` still
 * gives its h / v). The transition arithmetic (cubicParamFor, the spiral shapes) is a copy of CivilCraft's alignment.js; bin/test-ifc-align.mjs
 * checks the copy against it.
 */

import { GeoCtx } from './geo-ctx.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const M_PER = { m: 1, ft: 1200 / 3937 }, INTL_FT = 0.3048;

/** English texts of the notes (the keys are CivilCraft's; an app passes its own t). */
const EN = {
  'ifc.in.al.name': 'Alignment {n}',
  'ifc.in.al.empty': 'it has no horizontal segments.',
  'ifc.in.al.endcurve': "it starts or ends in a curve, and CivilCraft's alignments start and end on a tangent.",
  'ifc.in.al.compound': "its curves are compound or run spiral to spiral, which CivilCraft's PI alignments cannot hold.",
  'ifc.in.al.skip': 'Alignment {name} was not imported: {why}',
  'ifc.in.al.child': 'Alignment {name} only adds a profile to another alignment; it was not imported.',
  'ifc.in.al.cant': 'The cant of alignment {name} was not imported.',
  'ifc.in.al.vcircle': 'A circular vertical curve was taken as a parabola of the same length and grades.',
  'ifc.in.al.vclothoid': 'A clothoid vertical curve was taken as a parabola of the same length and grades.',
  'ifc.in.al.mixedtr': 'A curve has a different transition kind at each end; CivilCraft keeps one kind per curve and took the first.',
  'ifc.in.al.rail': "Alignment {name} is a railway: its cant and rail head distance came in; the other track settings are CivilCraft's defaults — check them in the Railway block.",
};
export const enT = (key, vars) => String(EN[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));

// ---------------------------------------------------------------------------- transition arithmetic (a copy of alignment.js's)

// 8-point Gauss–Legendre nodes and weights on [−1, 1]
const GX = [-0.9602898564975363, -0.7966664774136267, -0.5255324099163290, -0.1834346424956498, 0.1834346424956498, 0.5255324099163290, 0.7966664774136267, 0.9602898564975363];
const GW = [0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.3626837833783620, 0.3626837833783620, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];
function gauss(f, a, b, panels = 8) {
  let s = 0;
  const h = (b - a) / panels;
  for (let p = 0; p < panels; p++) { const m = a + h * (p + 0.5); for (let k = 0; k < 8; k++) s += GW[k] * f(m + (h / 2) * GX[k]); }
  return (s * h) / 2;
}
const cubicArc = (x, R, Ls) => gauss((v) => Math.hypot(1, (v * v) / (2 * R * Ls)), 0, x, 4);
/** The cubic parabola's Ls (length along the tangent) whose curve is `len` long. */
export function cubicParamFor(R, len) {
  let L = len;
  for (let i = 0; i < 30; i++) { const d = cubicArc(L, R, L) - len; if (Math.abs(d) < 1e-12 * Math.max(1, len)) break; L -= d / Math.hypot(1, L / (2 * R)); }
  return L;
}
/** The cubic parabola y = x³ / 6RLs at distance l along the curve: { x, y, th }. */
function cubicAt(l, R, Ls) {
  let x = l;
  for (let i = 0; i < 30; i++) { const d = cubicArc(x, R, Ls) - l; if (Math.abs(d) < 1e-13 * Math.max(1, l)) break; x -= d / Math.hypot(1, (x * x) / (2 * R * Ls)); }
  return { x, y: (x ** 3) / (6 * R * Ls), th: Math.atan((x * x) / (2 * R * Ls)) };
}
/** Curvature shape's integral F(u) (θ = Ls·F / R) of each integrated kind; the clothoid (default) F = u² / 2. */
const SHAPES = {
  bloss: { F: (u) => u ** 3 - u ** 4 / 2 },
  helmert: { F: (u) => (u <= 0.5 ? (2 * u ** 3) / 3 : u - 0.5 + (2 / 3) * (1 - u) ** 3) },
  sinehalf: { F: (u) => u / 2 - Math.sin(Math.PI * u) / (2 * Math.PI) },
  sine: { F: (u) => (u * u) / 2 + (Math.cos(2 * Math.PI * u) - 1) / (4 * Math.PI * Math.PI) },
};
export const transitionShape = (kind) => SHAPES[kind] || { F: (u) => (u * u) / 2 };

// ---------------------------------------------------------------------------- layouts → PIs / PVIs

/** IFC 4.3 horizontal transition types → alignment.js kinds (the rail builder's TRANSITIONS). */
export const KIND_OF = { CLOTHOID: 'clothoid', CUBIC: 'cubic', BLOSSCURVE: 'bloss', HELMERTCURVE: 'helmert', COSINECURVE: 'sinehalf', SINECURVE: 'sine' };

/** Where a horizontal segment is `l` along it (default: its end): { x, y, dir }. r0 / r1 signed (+ = turns left), 0 = straight.
 *  (A cubic parabola out of a curve is only exact at its end; part-way it is the clothoid's shape, within a millimetre for rail-sized curves.) */
export function segPoint(s, l = s.len) {
  const k0 = s.r0 ? 1 / s.r0 : 0, k1 = s.r1 ? 1 / s.r1 : 0, full = l === s.len;
  if (s.type === 'LINE' || (!k0 && !k1)) return { x: s.x + Math.cos(s.dir) * l, y: s.y + Math.sin(s.dir) * l, dir: s.dir };
  if (s.type === 'CIRCULARARC' || Math.abs(k0 - k1) < 1e-15) {
    const sg = Math.sign(k0), r = Math.abs(1 / k0), cx = s.x - sg * Math.sin(s.dir) * r, cy = s.y + sg * Math.cos(s.dir) * r, turn = l * k0;
    const a0 = Math.atan2(s.y - cy, s.x - cx);
    return { x: cx + Math.cos(a0 + turn) * r, y: cy + Math.sin(a0 + turn) * r, dir: s.dir + turn };
  }
  const kind = KIND_OF[s.type] || 'clothoid';
  if (kind === 'cubic' && full) {
    // the cubic parabola y = x³ / 6RLp along its tangent (Lp from the length along the curve); out of a curve: walked back from its end
    const R = 1 / Math.max(Math.abs(k0), Math.abs(k1)), Lp = cubicParamFor(R, s.len), q = cubicAt(s.len, R, Lp);
    const rot = (a, u, v) => [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)];
    if (!k0) { const sg = Math.sign(k1), [dx, dy] = rot(s.dir, q.x, sg * q.y); return { x: s.x + dx, y: s.y + dy, dir: s.dir + sg * q.th }; }
    const sg = Math.sign(k0), d1 = s.dir + sg * q.th, [dx, dy] = rot(d1 + Math.PI, q.x, -sg * q.y);
    return { x: s.x - dx, y: s.y - dy, dir: d1 };
  }
  // a transition: curvature k0 + (k1 − k0)·f(u) (alignment.js shapes; the clothoid f(u) = u), heading dir + L·(k0·u + (k1 − k0)·F(u)); Simpson's rule
  const F = transitionShape(kind === 'cubic' ? 'clothoid' : kind).F, n = 400, hs = l / n, th = (u) => s.dir + s.len * (k0 * (u / s.len) + (k1 - k0) * F(Math.min(1, u / s.len)));
  let x = 0, y = 0;
  for (let i = 0; i <= n; i++) { const wgt = i === 0 || i === n ? 1 : i % 2 ? 4 : 2, a = th(i * hs); x += wgt * Math.cos(a); y += wgt * Math.sin(a); }
  return { x: s.x + (x * hs) / 3, y: s.y + (y * hs) / 3, dir: th(l) };
}
/** Where a horizontal segment ends: { x, y, dir }. */
export const segEnd = (s) => segPoint(s, s.len);

function cross(p, d1, q, d2) {
  const ux = Math.cos(d1), uy = Math.sin(d1), vx = Math.cos(d2), vy = Math.sin(d2), den = ux * vy - uy * vx;
  if (Math.abs(den) < 1e-12) return null;
  const s = ((q.x - p.x) * vy - (q.y - p.y) * vx) / den;
  return { x: p.x + ux * s, y: p.y + uy * s };
}
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function layoutToPis(h0, t = enT) {
  const h = (h0 || []).filter((s) => s.len > 1e-9);
  const notes = [];
  if (!h.length) return { pis: null, notes: [t('ifc.in.al.empty')] };
  const straight = (s) => s.type === 'LINE' || (!s.r0 && !s.r1);
  if (!straight(h[0]) || !straight(h[h.length - 1])) return { pis: null, notes: [t('ifc.in.al.endcurve')] };
  const pis = [{ x: h[0].x, y: h[0].y, r: 0 }];
  let i = 0;
  while (i < h.length) {
    const s = h[i];
    if (straight(s)) {
      const nx = h[i + 1];
      if (nx && straight(nx) && Math.abs(angDiff(nx.dir, s.dir)) > 1e-9) { const e = segEnd(s); pis.push({ x: e.x, y: e.y, r: 0 }); }   // an angle point
      i++;
      continue;
    }
    // a curve group: [clothoid 0 → R] [arc R] [clothoid R → 0], between two straights
    const before = h[i - 1], group = [];
    while (i < h.length && !straight(h[i])) group.push(h[i++]);
    const after = h[i];
    const types = group.map((g) => g.type).join(',');
    const TR = '(?:' + Object.keys(KIND_OF).join('|') + ')';
    const ok = new RegExp('^(' + TR + ',)?(CIRCULARARC)?(,' + TR + ')?$').test(types.replace(/^,|,$/g, ''));
    let R = 0, ls1 = 0, ls2 = 0, bad = !ok || !before || !after, kind = null;
    const lenOf = (g, r) => (KIND_OF[g.type] === 'cubic' ? cubicParamFor(r, g.len) : g.len);   // the cubic's PI length is along its tangent
    for (const g of group) {
      if (g.type === 'CIRCULARARC') { if (R && Math.abs(Math.abs(g.r0) - R) > 1e-6) bad = true; R = Math.abs(g.r0); }
      else if (KIND_OF[g.type]) {
        if (kind && kind !== KIND_OF[g.type]) notes.push(t('ifc.in.al.mixedtr'));
        kind = kind || KIND_OF[g.type];
        if (!g.r0 && g.r1) { if (ls1 || group.indexOf(g) !== 0) bad = true; R = R || Math.abs(g.r1); ls1 = lenOf(g, R); if (Math.abs(Math.abs(g.r1) - R) > 1e-6) bad = true; }
        else if (g.r0 && !g.r1) { if (group.indexOf(g) !== group.length - 1) bad = true; R = R || Math.abs(g.r0); ls2 = lenOf(g, R); if (Math.abs(Math.abs(g.r0) - R) > 1e-6) bad = true; }
        else bad = true;   // a spiral between two curves
      } else bad = true;
    }
    if (bad || !(R > 0)) return { pis: null, notes: [t('ifc.in.al.compound')] };
    const last = group[group.length - 1], e = segEnd(last);
    const pi = cross({ x: group[0].x, y: group[0].y }, group[0].dir, { x: e.x, y: e.y }, e.dir);
    if (!pi) return { pis: null, notes: [t('ifc.in.al.compound')] };
    pis.push({ x: pi.x, y: pi.y, r: R, ...(ls1 ? { ls1 } : {}), ...(ls2 ? { ls2 } : {}), ...(kind && kind !== 'clothoid' ? { tr: kind } : {}) });
  }
  const e = segEnd(h[h.length - 1]);
  pis.push({ x: e.x, y: e.y, r: 0 });
  return { pis, notes };
}

export function layoutToPvis(v0, start = 0, t = enT) {
  const v = (v0 || []).filter((s) => s.len > 1e-9).sort((a, b) => a.d0 - b.d0);
  const notes = [];
  if (!v.length) return { pvis: [], notes };
  const pvis = [{ sta: start + v[0].d0, z: v[0].z0, L: 0 }];
  v.forEach((s, i) => {
    if (s.type === 'CIRCULARARC') notes.push(t('ifc.in.al.vcircle'));
    if (s.type === 'CLOTHOID') notes.push(t('ifc.in.al.vclothoid'));
    if (s.type !== 'CONSTANTGRADIENT') { pvis.push({ sta: start + s.d0 + s.len / 2, z: s.z0 + (s.g0 * s.len) / 2, L: s.len }); return; }
    const nx = v[i + 1];
    if (nx && nx.type === 'CONSTANTGRADIENT' && Math.abs(nx.g0 - s.g0) > 1e-12) pvis.push({ sta: start + s.d0 + s.len, z: s.z0 + s.g0 * s.len, L: 0 });
  });
  const l = v[v.length - 1], zEnd = l.type === 'CONSTANTGRADIENT' ? l.z0 + l.g0 * l.len : l.z0 + ((l.g0 + l.g1) / 2) * l.len;
  pvis.push({ sta: start + l.d0 + l.len, z: zEnd, L: 0 });
  return { pvis, notes: [...new Set(notes)] };
}

// ---------------------------------------------------------------------------- reading

function props(f, g) {
  // object id → { psetName: { prop: value } }
  const out = new Map();
  for (const rel of f.ofType('IFCRELDEFINESBYPROPERTIES')) {
    const def = g.ref(g.a(rel, 'RelatingPropertyDefinition'));
    if (def === null || g.t(def) !== 'IFCPROPERTYSET') continue;
    const name = g.str(g.a(def, 'Name')) || '', vals = {};
    for (const p of g.refs(g.a(def, 'HasProperties'))) if (g.t(p) === 'IFCPROPERTYSINGLEVALUE') { const v = g.a(p, 'NominalValue'); vals[g.str(g.a(p, 'Name'))] = v && typeof v === 'object' && 'typed' in v ? (typeof v.value === 'object' && v.value && 'enum' in v.value ? v.value.enum === 'T' : v.value) : null; }
    for (const o of g.refs(g.a(rel, 'RelatedObjects'))) { if (!out.has(o)) out.set(o, {}); out.get(o)[name] = vals; }
  }
  return out;
}
function nests(f, g) {
  const out = new Map();
  for (const rel of f.ofType('IFCRELNESTS')) { const o = g.ref(g.a(rel, 'RelatingObject')); if (o === null) continue; if (!out.has(o)) out.set(o, []); out.get(o).push(...g.refs(g.a(rel, 'RelatedObjects'))); }
  return out;
}

/** The file's coordinate frame: its GeoCtx, property sets and nests, the unit factor to the project's units, and file → project coordinates. */
export function readFrame(f, units = null, foot = 'ftUS') {
  const g = new GeoCtx(f);
  const fileUnit = g.lengthUnit, pu = units || (Math.abs(fileUnit - 1) < 1e-9 ? 'm' : 'ft');
  const own = foot === 'file' && pu === 'ft' && Math.abs(fileUnit - INTL_FT) < 2e-6;   // either foot, also as other programs round it (0.3048006, 0.304801)
  const k = own ? 1 : fileUnit / (pu === 'ft' && foot === 'ft' ? INTL_FT : M_PER[pu]);   // file units → project units
  const P = props(f, g), N = nests(f, g), raw = String(f.fileSchema || '').toUpperCase();
  // the file's local coordinates → project coordinates
  const geo = g.georef();
  let toProject, rot = 0, sc = 1;
  if (geo) {
    rot = geo.rotation; sc = geo.scale || 1;
    const M = geo.matrix;
    toProject = (x, y, z = 0) => [(M[0] * x + M[4] * y + M[8] * z + M[12]) * k, (M[1] * x + M[5] * y + M[9] * z + M[13]) * k, (M[2] * x + M[6] * y + M[10] * z + M[14]) * k];
  } else {
    const site = f.ofType('IFCSITE')[0], cc = site !== undefined ? P.get(site)?.CadCraft_Site : null;
    const ox = fin(cc?.OriginEasting) ? cc.OriginEasting : 0, oy = fin(cc?.OriginNorthing) ? cc.OriginNorthing : 0;
    toProject = (x, y, z = 0) => [(x + ox) * k, (y + oy) * k, z * k];
  }
  return { f, g, P, N, raw, geo, rot, sc, k, LEN: sc * k, fileUnit, pu, toProject };
}

export function readAlignments(f, { units = null, foot = 'ftUS', t = enT, layout = false, frame = null, hooks = {} } = {}) {
  const fr = frame || readFrame(f, units, foot);
  const { g, P, N, raw, geo, rot, sc, k, LEN, fileUnit, pu, toProject } = fr;
  const notes = [], used = new Set();   // used: products read as alignments (not repeated as reference elements)
  const out = { alignments: [] };
  // 0.7.1 71.24: the design speed and class CivilCraft wrote (CadCraft_Alignment)
  const designOf = (id) => {
    const c = P.get(id)?.CadCraft_Alignment;
    if (!c) return null;
    const speed = fin(c.DesignSpeedValue) ? c.DesignSpeedValue : null, unit = c.DesignSpeedUnit === 'mph' ? 'mph' : 'km/h', cls = typeof c.DesignClass === 'string' ? c.DesignClass : '';
    return speed !== null || cls ? { ...(speed !== null ? { speed } : {}), unit, ...(cls ? { cls } : {}) } : null;
  };
  const fromSegs = (name, h, v, start, from, id, cant = null) => {
    const r = layoutToPis(h, t);
    const lay = layout ? { layout: { h, v, cant } } : {};
    if (!r.pis) {
      notes.push(t('ifc.in.al.skip', { name, why: r.notes.join(' ') }));
      if (layout) { out.alignments.push({ name, start, pis: [], pvis: [], from, notes: r.notes, design: designOf(id), gid: g.str(g.a(id, 'GlobalId')), ...lay }); used.add(id); }
      return;
    }
    const pv = layoutToPvis(v, start, t);
    // 0.7.1 71.26 / B: a railway — each curve's applied cant from the constant cant over its middle (the outer rail's height over the
    // inner one, mm), the rail settings CivilCraft wrote (CadCraft_Alignment.RailSettings), else the defaults with the file's rail head distance
    // (the rail arithmetic is the host's: hooks.cant; without it the cant is not imported)
    let rail = null;
    if (cant && !hooks.cant) notes.push(t('ifc.in.al.cant', { name }));
    else if (cant) {
      let own = null;
      try { own = JSON.parse(P.get(id)?.CadCraft_Alignment?.RailSettings || 'null'); } catch { own = null; }
      rail = hooks.cant({ pis: r.pis, start, cant, own, pu, name }) || null;
      if (!own) notes.push(t('ifc.in.al.rail', { name }));
    }
    out.alignments.push({ name, start, pis: r.pis, pvis: pv.pvis.length >= 2 ? pv.pvis : [], from, notes: [...r.notes, ...pv.notes], design: designOf(id), gid: g.str(g.a(id, 'GlobalId')), ...(rail ? { rail } : {}), ...lay });
    used.add(id);
  };

  // ---- IFC 4.3: layouts
  if (f.schemaName === 'IFC4X3') for (const al of f.ofType('IFCALIGNMENT')) {
    const name = g.str(g.a(al, 'Name')) || t('ifc.in.al.name', { n: out.alignments.length + 1 });
    const kids = N.get(al) || [];
    if (!kids.some((x) => g.t(x) === 'IFCALIGNMENTHORIZONTAL')) {   // a child alignment (its own vertical) or an empty one
      if (kids.some((x) => g.t(x) === 'IFCALIGNMENTVERTICAL')) notes.push(t('ifc.in.al.child', { name }));
      continue;
    }
    const segsOf = (layout) => (N.get(layout) || []).map((s) => g.ref(g.a(s, 'DesignParameters'))).filter((x) => x !== null);
    let start = 0;
    for (const r of kids.filter((x) => g.t(x) === 'IFCREFERENT')) {
      const ps = P.get(r)?.Pset_Stationing, d = (() => { const lp = g.ref(g.a(r, 'ObjectPlacement')); const rp = lp !== null ? g.ref(g.a(lp, 'RelativePlacement')) : null; const loc = rp !== null ? g.ref(g.a(rp, 'Location')) : null; return loc !== null ? g.num(g.a(loc, 'DistanceAlong'), null) : null; })();
      if (ps && fin(ps.Station) && (d === null || Math.abs(d) < 1e-9)) { start = ps.Station * k; break; }
    }
    const h = [], v = [];
    let cant = null;
    for (const lay of kids) {
      if (g.t(lay) === 'IFCALIGNMENTHORIZONTAL') for (const dp of segsOf(lay)) {
        const sp = g.point(g.ref(g.a(dp, 'StartPoint'))), [x, y] = toProject(sp[0], sp[1], 0);
        const rr = (a) => { const r = g.num(g.a(dp, a), 0); return r * LEN; };
        h.push({ type: g.enm(g.a(dp, 'PredefinedType')), x, y, dir: g.num(g.a(dp, 'StartDirection'), 0) * g.angleUnit + rot, r0: rr('StartRadiusOfCurvature'), r1: rr('EndRadiusOfCurvature'), len: g.num(g.a(dp, 'SegmentLength'), 0) * LEN });
      }
      if (g.t(lay) === 'IFCALIGNMENTVERTICAL') for (const dp of segsOf(lay)) {
        v.push({ type: g.enm(g.a(dp, 'PredefinedType')), d0: g.num(g.a(dp, 'StartDistAlong'), 0) * LEN, len: g.num(g.a(dp, 'HorizontalLength'), 0) * LEN, z0: (g.num(g.a(dp, 'StartHeight'), 0) * sc + (geo?.height || 0)) * k, g0: g.num(g.a(dp, 'StartGradient'), 0), g1: g.num(g.a(dp, 'EndGradient'), 0) });
      }
      if (g.t(lay) === 'IFCALIGNMENTCANT') {
        // 0.7.1 71.26 / B: the cant layout (rails' heights in the file's unit → mm) and the rail head distance (rail.js base, mm)
        const mm = fileUnit * 1000;
        cant = { base: g.num(g.a(lay, 'RailHeadDistance'), 0) * mm, segs: segsOf(lay).map((dp) => ({ type: g.enm(g.a(dp, 'PredefinedType')), d0: g.num(g.a(dp, 'StartDistAlong'), 0) * LEN, len: g.num(g.a(dp, 'HorizontalLength'), 0) * LEN,
          sl: g.num(g.a(dp, 'StartCantLeft'), 0) * mm, sr: g.num(g.a(dp, 'StartCantRight'), 0) * mm, el: g.num(g.a(dp, 'EndCantLeft'), g.num(g.a(dp, 'StartCantLeft'), 0)) * mm, er: g.num(g.a(dp, 'EndCantRight'), g.num(g.a(dp, 'StartCantRight'), 0)) * mm })) };
      }
    }
    fromSegs(name, h, v, start, 'layout', al, cant);
  }

  // ---- IFC 4x1: IfcAlignmentCurve (read by position: cc-ifc has no 4x1 table)
  if (raw.startsWith('IFC4X1')) for (const al of f.ofType('IFCALIGNMENT')) {
    const pa = f.params(al), name = (typeof pa[2] === 'string' && pa[2]) || t('ifc.in.al.name', { n: out.alignments.length + 1 });
    const curve = g.ref(pa[7]);
    if (curve === null || f.type(curve) !== 'IFCALIGNMENTCURVE') continue;
    const pc = f.params(curve), hz = g.ref(pc[0]), vt = g.ref(pc[1]);
    if (hz === null) continue;
    const ph = f.params(hz), start = (g.num(ph[0], 0) || 0) * k, h = [], v = [];
    for (const segId of g.refs(ph[1])) {
      const geomId = g.ref(f.params(segId)[3]), tp = f.type(geomId), q = f.params(geomId);
      const sp = g.point(g.ref(q[0])), [x, y] = toProject(sp[0], sp[1], 0), dir = g.num(q[1], 0) * g.angleUnit + rot, len = g.num(q[2], 0) * LEN;
      if (tp === 'IFCLINESEGMENT2D') h.push({ type: 'LINE', x, y, dir, r0: 0, r1: 0, len });
      else if (tp === 'IFCCIRCULARARCSEGMENT2D') { const r = g.num(q[3], 0) * LEN * (g.bool(q[4], true) ? 1 : -1); h.push({ type: 'CIRCULARARC', x, y, dir, r0: r, r1: r, len }); }
      else if (tp === 'IFCTRANSITIONCURVESEGMENT2D') {
        const kind = g.enm(q[7]), r0 = q[3] == null ? 0 : g.num(q[3], 0) * LEN * (g.bool(q[5], true) ? 1 : -1), r1 = q[4] == null ? 0 : g.num(q[4], 0) * LEN * (g.bool(q[6], true) ? 1 : -1);
        h.push({ type: kind === 'CLOTHOIDCURVE' ? 'CLOTHOID' : 'OTHER', x, y, dir, r0, r1, len });
      }
    }
    if (vt !== null) for (const segId of g.refs(f.params(vt)[0])) {
      const tp = f.type(segId), q = f.params(segId);
      const d0 = g.num(q[3], 0) * LEN - start, len = g.num(q[4], 0) * LEN, z0 = (g.num(q[5], 0) * sc + (geo?.height || 0)) * k, g0 = g.num(q[6], 0);
      if (tp === 'IFCALIGNMENT2DVERSEGLINE') v.push({ type: 'CONSTANTGRADIENT', d0, len, z0, g0, g1: g0 });
      else { const conv = g.bool(q[8], false), Rv = g.num(q[7], 1) * LEN; v.push({ type: tp === 'IFCALIGNMENT2DVERSEGPARABOLICARC' ? 'PARABOLICARC' : 'CIRCULARARC', d0, len, z0, g0, g1: g0 + (conv ? -1 : 1) * (len / Rv) }); }
    }
    fromSegs(name, h, v, start, 'layout-4x1', al);
  }

  // ---- CivilCraft's own IFC4 / IFC2x3: the PI / PVI tables
  for (const [id, sets] of P) {
    const c = sets.CadCraft_Alignment;
    if (!c || typeof c.PIs !== 'string' || used.has(id) || f.schemaName === 'IFC4X3') continue;
    const num = (s) => s.split(',').map(Number);
    const pis = c.PIs.split(';').filter(Boolean).map((row) => row.split(',')).map(([x, y, r, a, b, tr, ca]) => ({ x: +x * k, y: +y * k, r: (+r || 0) * k, ...(+a ? { ls1: +a * k } : {}), ...(+b ? { ls2: +b * k } : {}), ...(tr && tr !== 'clothoid' ? { tr } : {}), ...(+ca ? { cant: +ca } : {}) }));   // tr, cant: 71.26 / B
    const pvis = (c.PVIs || '').split(';').filter(Boolean).map(num).map(([sta, z, L]) => ({ sta: sta * k, z: z * k, L: (L || 0) * k }));
    if (pis.length < 2 || pis.some((p) => !fin(p.x) || !fin(p.y))) continue;
    let rail = null;
    try { rail = c.RailSettings && hooks.rail ? hooks.rail(JSON.parse(c.RailSettings), pu) : null; } catch { rail = null; }
    out.alignments.push({ name: g.str(g.a(id, 'Name')) || t('ifc.in.al.name', { n: out.alignments.length + 1 }), start: (fin(c.StartStation) ? c.StartStation : 0) * k, pis, pvis: pvis.length >= 2 ? pvis : [], from: 'pset', notes: [], design: designOf(id), ...(rail ? { rail } : {}) });
    used.add(id);
  }
  return { alignments: out.alignments, notes, used, frame: fr };
}

// ---------------------------------------------------------------------------- a read layout → the neutral model

/** A layout as readAlignments gives it (`layout: true`: h with no sta / dir1, v with d0 relative to the start), or a partly filled model, → the
 *  complete neutral model align-write.js writes (fields already there are kept). pis / pvis / design / name / start come from the entry; a circular
 *  or clothoid vertical curve is taken as a parabola. A new object; the input is not changed. */
export function modelFromLayout(a) {
  const start = a.start || 0, src = (a.layout?.h || a.h || []).filter((s) => s.len > 1e-9), vs = a.layout?.v || a.v || null;
  let sta = start;
  const h = src.map((s) => {
    const kind = KIND_OF[s.type] || null, out = { ...s, dir1: s.dir1 ?? segEnd(s).dir, sta: s.sta ?? sta };
    if (kind && out.kind === undefined) {
      out.kind = kind; out.Lp = kind === 'cubic' ? cubicParamFor(Math.abs(s.r0 || s.r1), s.len) : s.len;
      if (s.r0 && s.r1 && s.r0 !== s.r1) out.cs = true;
    }
    sta = out.sta + s.len;
    return out;
  });
  const v = vs ? vs.filter((s) => s.len > 1e-9).sort((p, q) => (p.sta ?? p.d0) - (q.sta ?? q.d0)).map((s) => ({ type: s.type === 'CONSTANTGRADIENT' ? 'CONSTANTGRADIENT' : 'PARABOLICARC', sta: s.sta !== undefined ? s.sta : start + s.d0, len: s.len, z0: s.z0, g0: s.g0, g1: s.g1 })) : null;
  const end = h.length ? h[h.length - 1].sta + h[h.length - 1].len : start;
  let poly = a.poly;
  if (!poly) {
    poly = [];
    const n = Math.max(2, Math.min(400, Math.ceil((end - start) / 5)));
    for (let i = 0; i <= n && h.length; i++) {
      const at = start + ((end - start) * i) / n, s = h.find((q) => at <= q.sta + q.len + 1e-9) || h[h.length - 1];
      const p = segPoint(s, Math.max(0, Math.min(s.len, at - s.sta)));
      poly.push({ x: p.x, y: p.y, sta: at, z: v?.length ? elevationOn(v, at) : null });
    }
  }
  return { ...a, layout: undefined, id: a.id, name: a.name, start, end: a.end ?? end, length: a.length ?? end - start, h, v: v?.length ? v : null, pis: a.pis || [], pvis: a.pvis || [], poly, superEvents: a.superEvents || [], design: a.design || null, rail: a.rail || null, cant: a.cant || null };
}

/** The design elevation at station `sta` from vertical segments [{ type, sta, len, z0, g0, g1 }] (null outside them). */
export function elevationOn(v, sta) {
  const s = v.find((q) => sta >= q.sta - 1e-9 && sta <= q.sta + q.len + 1e-9);
  if (!s) return null;
  const d = sta - s.sta;
  return s.type === 'CONSTANTGRADIENT' || !(s.len > 0) ? s.z0 + s.g0 * d : s.z0 + s.g0 * d + ((s.g1 - s.g0) / (2 * s.len)) * d * d;
}
