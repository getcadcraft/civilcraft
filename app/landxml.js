/* SPDX-License-Identifier: Apache-2.0 */
/**
 * landxml.js — LandXML 1.2 in and out. No DOM.
 *
 *   writeLandXml({ name, units, points, surfaces, alignments, date }) → string
 *     points      [{ n, x, y, z, d }]                          → CgPoints/CgPoint (name, desc, code)
 *     surfaces    [{ name, desc, surface, breaklines, boundary }] → Surface: SourceData (Breaklines, Boundaries)
 *                                                                  + Definition surfType="TIN" (Pnts/P, Faces/F)
 *     alignments  [{ name, alignment, eg: {name, pts:[{sta,z}]}, profile: {name, profile} }]
 *                   → Alignment/CoordGeom (Line, Curve crvType="arc", Spiral clothoid) + Profile (ProfSurf, ProfAlign PVI/ParaCurve)
 *     networks    [{ name, type, structures, pipes }] (pipes.js shape; structures may carry rimShown/sump to write) → PipeNetworks
 *     features    [feature line (featureline.js)] (0.6 WL.24) → PlanFeatures/PlanFeature/CoordGeom: Line and Curve
 *                   (crvType="arc") with 3D Start/End ("N E Z"), the arc's Center 2D, + Feature code="CivilCraft" with
 *                   Property use / closed. An arc's ends may sit at different elevations (z along the arc, one grade).
 *     crs         state.crs (GIS) → <CoordinateSystem name epsgCode (when it has one) ogcWktCode (a .prj's WKT, no code)
 *                   desc (ground/local coordinates: the scale and base, so a reader knows they are not grid)>
 *   readLandXml(text, { fast = true }) → { units, linearUnit, name, points, surfaces, alignments, networks, coordinateSystem, notes }
 *     coordinateSystem  null | { name, epsgCode (number | null), ogcWktCode (text | null), desc } (GIS: offered as the
 *                       project's system when opened)
 *     surfaces    [{ name, desc, pts:[{x,y,z}|null], faces:[[i,j,k]], breaklines:[{name,pts}], boundary:[{x,y}]|null }]
 *     alignments  [{ name, start, pis:[{x,y,r,ls1?,ls2?}], profiles:[{name, pvis:[{sta,z,L}]}], surfProfiles:[{name, pts}] }]
 *     features    [{ name, pts:[{x,y,z,b?}], closed, use|null }] (0.6 WL.24) from PlanFeatures (Line, Curve, IrregularLine
 *                 PntList3D; Start/Center/End, rot); use from our Feature/Property, else null (the app decides)
 *   scaleImport(data, k)   multiplies every length/elevation/station (unit conversion)
 *
 * LandXML writes coordinates northing first ("N E Z"); here x = easting, y = northing. Anything the
 * reader does not handle yet (spirals, grid surfaces, point references, parcels…) is named in
 * `notes`, never guessed.
 */

import { t } from "./i18n.js";
import { parseXml, kids, kid, textOf, esc } from './xml.js';
import { cutLists } from './landxml-lists.js';   // 0.11 PERF.33: the TIN's <Pnts> / <Faces> read as a stream, no element tree
import { TextChunks } from './chunks.js';   // PERF.26: lib/textout/chunks.js, copied by tools/textout/sync.mjs
import { METRES_PER } from './units.js';
import { groupKey } from './points.js';
import { cubicParamFor, buildAlignment, spiralAt, spiralConstants } from './alignment.js';   // 0.7.1 71.26: rail transitions in and out; CV.1: the curves' stations for a Cant read back

/** 0.7.1 71.26: LandXML spiType ↔ alignment.js transition kinds (other spiral types are named and skipped on reading). */
export const SPI_TYPES = { clothoid: 'clothoid', cubic: 'cubicParabola', bloss: 'bloss', helmert: 'biquadratic', sinehalf: 'cosine', sine: 'sinusoid' };
const SPI_READ = Object.fromEntries(Object.entries(SPI_TYPES).map(([k, v]) => [v.toLowerCase(), k]));

const NS = 'http://www.landxml.org/schema/LandXML-1.2';
const num = (v, d = 6) => {
  if (!Number.isFinite(v)) return '0';
  const s = (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
};
/** The <Spiral> element(s) of a spiral between two curves (alignment.js io 'cs'): see the writer. */
function csSpirals(e) {
  const pieces = e.k1 * e.k2 < 0 ? [[0, e.k1 / (e.k1 - e.k2)], [e.k1 / (e.k1 - e.k2), 1]] : [[0, 1]];
  return pieces.map(([f0, f1]) => {
    const s0 = e.len * f0, s1 = e.len * f1, a = spiralAt(e, s0), b = spiralAt(e, s1), ka = e.k1 + ((e.k2 - e.k1) * s0) / e.len, kb = e.k1 + ((e.k2 - e.k1) * s1) / e.len;
    const turn = AN((b.dir - a.dir)), sgn = (Math.abs(ka) > Math.abs(kb) ? ka : kb) > 0 ? 1 : -1;
    const rad = (k) => (Math.abs(k) < 1e-12 ? 'INF' : alignmentNum(1 / Math.abs(k)));
    const ux = Math.cos(a.dir), uy = Math.sin(a.dir), vx = Math.cos(b.dir), vy = Math.sin(b.dir), den = ux * vy - uy * vx, dx = b.x - a.x, dy = b.y - a.y;
    const t1 = Math.abs(den) > 1e-12 ? (dx * vy - dy * vx) / den : Math.hypot(dx, dy) / 2, pi = { x: a.x + ux * t1, y: a.y + uy * t1 }, t2 = Math.hypot(b.x - pi.x, b.y - pi.y);
    const lx = dx * ux + dy * uy, ly = -(dx * uy - dy * ux) * sgn;
    const c = Math.abs(kb - ka) > 1e-15 ? Math.sqrt(Math.abs((s1 - s0) / (kb - ka))) : 0;
    return `        <Spiral rot="${sgn > 0 ? 'ccw' : 'cw'}" spiType="clothoid" length="${alignmentNum(s1 - s0)}" radiusStart="${rad(ka)}" radiusEnd="${rad(kb)}" staStart="${alignmentNum(e.sta + s0)}" theta="${num(Math.abs(turn) * 180 / Math.PI, 8)}" totalX="${alignmentNum(lx)}" totalY="${alignmentNum(ly)}" tanLong="${alignmentNum(Math.max(t1, t2))}" tanShort="${alignmentNum(Math.min(t1, t2))}"${c > 0 ? ` constant="${alignmentNum(c)}"` : ''}>` +
      `<Start>${alignmentNE(a)}</Start><PI>${alignmentNE(pi)}</PI><End>${alignmentNE(b)}</End></Spiral>`;
  });
}
const AN = (x) => { x %= 2 * Math.PI; if (x <= -Math.PI) x += 2 * Math.PI; if (x > Math.PI) x -= 2 * Math.PI; return x; };
const ne = (p, d) => num(p.y, d) + ' ' + num(p.x, d);
// Keep the printed coordinates and curve model consistent for shallow, endpoint-constrained alignments.
const ALIGNMENT_DECIMALS = 10;
const alignmentNum = (v) => num(v, ALIGNMENT_DECIMALS);
const alignmentNE = (p) => ne(p, ALIGNMENT_DECIMALS);
const nez = (p, d) => ne(p, d) + ' ' + num(p.z, d);

/**
 * CV.1 2026-11-12: a railway alignment's cant as LandXML 1.2 <Cant> (rail.js cantPlan). Metric files carry the cant in mm and the gauge in
 * metres, imperial ones inches and feet (the schema's words). One CantStation where each cant ramp starts and ends: applied cant, the
 * curve's direction, the transition's type when the ramp lies on one, and on the curve itself the equilibrium cant and the deficiency.
 * rotationPoint: the low / inner rail → insideRail, the centre → center. '' when no curve has cant.
 */
export function cantXml({ name = '', plan, rail, units = 'm', speed = null, speedUnit = null, alignment = null }) {
  const cs = (plan?.curves || []).filter((c) => c.cant && c.rampIn && c.rampOut);
  if (!cs.length || !rail) return '';
  const m = units === 'm', mm = (v) => num(m ? v : v / 25.4, 3), gauge = m ? rail.gauge / 1000 : rail.gauge / 1000 / (1200 / 3937);
  const lo = alignment?.start ?? -Infinity, hi = alignment?.end ?? Infinity, L = [];
  L.push(`      <Cant name="${esc(name)}" gauge="${num(gauge, 4)}" rotationPoint="${rail.pivot === 'centre' ? 'center' : 'insideRail'}">`);
  if (speed > 0) L.push(`        <SpeedStation station="${num(Number.isFinite(lo) ? lo : cs[0].rampIn.from)}" speed="${num(m || speedUnit === 'km/h' ? speed : speed / 1.609344, 2)}"/>`);
  for (const c of cs) {
    const rot = c.dir === 'left' ? 'ccw' : 'cw', adverse = c.cant < 0 ? ' adverse="true"' : '';
    const st = (sta, e, ramp, full) => {
      if (sta < lo - 1e-9 || sta > hi + 1e-9) return;
      const tt = ramp?.onTransition && SPI_TYPES[c.tr] ? ` transitionType="${SPI_TYPES[c.tr]}"` : '';
      const eq = full && c.eq !== null ? ` equilibriumCant="${mm(c.eq)}" cantDeficiency="${mm(c.deficiency)}"${c.excess !== null ? ` cantExcess="${mm(c.excess)}"` : ''}` : '';
      const grad = full && ramp && Number.isFinite(ramp.gradient) ? ` rateOfChangeOfAppliedCantOverLength="${num(m ? ramp.gradient : (ramp.gradient / 25.4) * (1200 / 3937), 4)}"${ramp.rate !== null ? ` rateOfChangeOfAppliedCantOverTime="${mm(ramp.rate)}"` : ''}` : '';
      L.push(`        <CantStation station="${num(sta)}" appliedCant="${mm(Math.abs(e))}"${eq}${grad}${tt} curvature="${rot}"${adverse}/>`);
    };
    st(c.rampIn.from, 0, c.rampIn, false); st(c.rampIn.to, c.cant, c.rampIn, true); st(c.rampOut.from, c.cant, c.rampOut, true); st(c.rampOut.to, 0, c.rampOut, false);
  }
  L.push('      </Cant>');
  return L.join('\n');
}

/** `marked` = a TIN read from a file ({ pts, edges: [[i, j]] }) → face (indexes into `pts`) → its LandXML b mask. Sides are matched by
 *  plan position, so they follow the surface through a rebuild or a triangle edit; a side that no longer exists is not written. */
function edgeMasker(marked, pts) {
  if (!marked?.edges?.length) return () => 0;
  const at = (p) => Math.round(p.x * 1e4) + ' ' + Math.round(p.y * 1e4);
  const side = (p, q) => { const a = at(p), b = at(q); return a < b ? a + '|' + b : b + '|' + a; };
  const set = new Set();
  for (const [i, j] of marked.edges) if (marked.pts[i] && marked.pts[j]) set.add(side(marked.pts[i], marked.pts[j]));
  return (f) => { let m = 0; for (let k = 0; k < 3; k++) if (set.has(side(pts[f[k]], pts[f[(k + 1) % 3]]))) m |= 1 << k; return m; };
}

// i18n-ignore: the default <Project name> written into the file (file content)
export function writeLandXml(o) { return writeLandXmlChunks(o).string(); }

/** writeLandXml as TextChunks (PERF.26): the same lines, kept as parts so a file past V8's 512 MB string limit can be written: `.blob(type)`, `.pipe(write)`, `.parts`. */
export function writeLandXmlChunks({ name = 'CivilCraft project', units = 'ft', points = [], surfaces = [], alignments = [], networks = [], features = [], date = new Date(), crs = null }) {
  const L = new TextChunks('\n');
  const pad = (x) => String(x).padStart(2, '0');
  const ds = date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  const ts = pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  L.push('<?xml version="1.0" encoding="UTF-8"?>');
  L.push(`<LandXML xmlns="${NS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${NS} http://www.landxml.org/schema/LandXML-1.2/LandXML-1.2.xsd" version="1.2" date="${ds}" time="${ts}">`);
  L.push('  <Units>');
  if (units === 'm') L.push('    <Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars" diameterUnit="millimeter" angularUnit="decimal degrees" directionUnit="decimal degrees"/>');
  else L.push('    <Imperial areaUnit="squareFoot" linearUnit="USSurveyFoot" volumeUnit="cubicYard" temperatureUnit="fahrenheit" pressureUnit="inHG" diameterUnit="inch" angularUnit="decimal degrees" directionUnit="decimal degrees"/>');
  L.push('  </Units>');
  if (crs && crs.name) {   // GIS: the project's coordinate system (docs/GIS-SPEC.md §2)
    const l = crs.local;
    // i18n-ignore: LandXML desc attribute (file content)
    const desc = l ? `Coordinates are ${l.rotation ? 'local (assumed)' : 'ground'} coordinates, not grid: grid = (${num(l.to[0], 4)}, ${num(l.to[1], 4)}) + ${num(l.scale, 10)} × rotate ${num(l.rotation, 8)}° × (point − (${num(l.from[0], 4)}, ${num(l.from[1], 4)}))` : '';
    const wkt = crs.code == null && /^(PROJCS|GEOGCS)\[/i.test(crs.proj4 || '') ? crs.proj4 : '';
    L.push(`  <CoordinateSystem name="${esc(crs.name)}"` + (crs.code ? ` epsgCode="${esc(String(crs.code))}"` : '') + (wkt ? ` ogcWktCode="${esc(wkt)}"` : '') + (desc ? ` desc="${esc(desc)}"` : '') + '/>');
  }
  L.push(`  <Project name="${esc(name)}"/>`);
  L.push('  <Application name="CivilCraft" manufacturer="CadCraft" version="lab" manufacturerURL="https://getcadcraft.com"/>');

  if (points.length) {
    L.push('  <CgPoints>');
    for (const p of points) {
      const code = groupKey(p.d);
      const attrs = `name="${esc(p.n)}"` + (p.d ? ` desc="${esc(p.d)}" code="${esc(code)}"` : '');
      L.push(`    <CgPoint ${attrs}>${p.z === null || p.z === undefined ? ne(p) : nez(p)}</CgPoint>`);
    }
    L.push('  </CgPoints>');
  }

  if (alignments.length) {
    L.push(`  <Alignments name="${esc(name)}">`);
    for (const a of alignments) {
      const al = a.alignment;
      if (!al?.ok) continue;
      L.push(`    <Alignment name="${esc(a.name)}" length="${alignmentNum(al.length)}" staStart="${alignmentNum(al.start)}">`);
      L.push('      <CoordGeom>');
      for (const [i, e] of al.elements.entries()) {
        // The model can omit an end tangent below its numerical floor. Write the design anchors.
        const p0 = i === 0 ? (al.pis?.[0] ?? e.p0) : e.p0;
        const p1 = i + 1 === al.elements.length ? (al.pis?.at(-1) ?? e.p1) : e.p1;
        if (e.type === 'line') {
          L.push(`        <Line staStart="${alignmentNum(e.sta)}" length="${alignmentNum(e.len)}"><Start>${alignmentNE(p0)}</Start><End>${alignmentNE(p1)}</End></Line>`);
        } else if (e.type === 'spiral' && e.io === 'cs') {
          // 0.11 SU.1944: a spiral between two curves. Same way: ONE Spiral with both radii. Reverse: LandXML's Spiral has one rotation, so it
          // is written as two (radius → INF, INF → radius) cut where the curvature is zero; the two lengths add up to the spiral's.
          for (const x of csSpirals(e)) L.push(x);
        } else if (e.type === 'spiral') {
          // 0.7 D7.35: a clothoid. Radius INF at the straight end; theta in decimal degrees like Curve's delta; PI = where the end tangents meet
          const inn = e.io === 'in';
          L.push(`        <Spiral rot="${e.ccw ? 'ccw' : 'cw'}" spiType="${SPI_TYPES[e.tr] || 'clothoid'}" length="${alignmentNum(e.len)}" radiusStart="${inn ? 'INF' : alignmentNum(e.r)}" radiusEnd="${inn ? alignmentNum(e.r) : 'INF'}" staStart="${alignmentNum(e.sta)}" theta="${num(e.theta * 180 / Math.PI, 8)}" totalX="${alignmentNum(e.Xc)}" totalY="${alignmentNum(e.Yc)}" tanLong="${alignmentNum(e.tanLong)}" tanShort="${alignmentNum(e.tanShort)}"${!e.tr || e.tr === 'clothoid' ? ` constant="${alignmentNum(Math.sqrt(e.r * e.Ls))}"` : ''}>` +
            `<Start>${alignmentNE(p0)}</Start><PI>${alignmentNE(e.pi)}</PI><End>${alignmentNE(p1)}</End></Spiral>`);
        } else {
          L.push(`        <Curve rot="${e.ccw ? 'ccw' : 'cw'}" crvType="arc" radius="${alignmentNum(e.r)}" length="${alignmentNum(e.len)}" staStart="${alignmentNum(e.sta)}" chord="${alignmentNum(e.chord)}" delta="${num(e.delta * 180 / Math.PI, 8)}" tangent="${alignmentNum(e.T)}" external="${alignmentNum(e.E)}" midOrd="${alignmentNum(e.M)}">` +
            `<Start>${alignmentNE(p0)}</Start><Center>${alignmentNE(e.c)}</Center><End>${alignmentNE(p1)}</End><PI>${alignmentNE(e.pi)}</PI></Curve>`);
        }
      }
      L.push('      </CoordGeom>');
      if (a.cant?.plan) { const cx = cantXml({ name: a.name, plan: a.cant.plan, rail: a.cant.rail, units, speed: a.cant.speed, alignment: al }); if (cx) L.push(cx); }   // CV.1 2026-11-12: a railway's cant (the schema's place: after CoordGeom)
      const eg = a.eg, fg0 = a.profile;
      if ((eg && eg.pts?.length) || fg0?.profile?.pvis?.length || (a.profiles || []).some((q) => q.profile?.pvis?.length)) {
        L.push(`      <Profile name="${esc(a.name)}">`);
        if (eg && eg.pts?.length) {
          // runs of stations with elevations (gaps where the alignment leaves the surface start a new list)
          const runs = [];
          let cur = [];
          for (const p of eg.pts) { if (p.z === null) { if (cur.length) runs.push(cur); cur = []; } else cur.push(p); }
          if (cur.length) runs.push(cur);
          for (const r of runs) if (r.length >= 2) L.push(`        <ProfSurf name="${esc(eg.name)}"><PntList2D>${r.map((p) => num(p.sta, 4) + ' ' + num(p.z, 4)).join(' ')}</PntList2D></ProfSurf>`);
        }
        for (const fg of (a.profiles && a.profiles.length ? a.profiles : fg0 ? [fg0] : [])) if (fg?.profile?.pvis?.length) {   // 0.13 FX.846: every profile of the alignment, the active one first
          L.push(`        <ProfAlign name="${esc(fg.name)}">`);
          const circAt = new Map();   // 0.11 PERF.76: the first true-circle curve at each PVI, found once
          for (const q of fg.profile.curves || []) if (q.circ && !circAt.has(q.i)) circAt.set(q.i, q);
          fg.profile.pvis.forEach((v, i) => {
            const curve = i > 0 && i < fg.profile.pvis.length - 1 && v.L > 0;
            const cc = v.R > 0 ? circAt.get(i) || null : null;   // 0.11 FX.366: a true circle is a CircCurve (its length = the arc, R·|Δθ|)
            if (cc && curve) { L.push(`          <CircCurve length="${num(cc.R * Math.abs(Math.atan(cc.g2) - Math.atan(cc.g1)))}" radius="${num(cc.R)}">${num(v.sta)} ${num(v.z)}</CircCurve>`); return; }
            L.push(curve ? `          <ParaCurve length="${num(v.L)}">${num(v.sta)} ${num(v.z)}</ParaCurve>` : `          <PVI>${num(v.sta)} ${num(v.z)}</PVI>`);
          });
          L.push('        </ProfAlign>');
        }
        L.push('      </Profile>');
      }
      L.push('    </Alignment>');
    }
    L.push('  </Alignments>');
  }

  if (surfaces.length) {
    L.push(`  <Surfaces name="${esc(name)}">`);
    for (const s of surfaces) {
      const sf = s.surface;
      if (!sf) continue;
      const st = sf.stats();
      L.push(`    <Surface name="${esc(s.name)}"${s.desc ? ` desc="${esc(s.desc)}"` : ''}>`);
      const bls = (s.breaklines || []).filter((b) => b.pts.length >= 2);
      const bnd = s.boundary && s.boundary.length >= 3 ? s.boundary : null;
      if (bls.length || bnd) {
        L.push('      <SourceData>');
        if (bls.length) {
          L.push('        <Breaklines>');
          for (const b of bls) L.push(`          <Breakline brkType="standard" name="${esc(b.name)}"><PntList3D>${b.pts.map((p) => nez(p)).join(' ')}</PntList3D></Breakline>`);
          L.push('        </Breaklines>');
        }
        if (bnd) {
          L.push('        <Boundaries>');
          L.push(`          <Boundary name="Outer" bndType="outer" edgeTrim="true"><PntList2D>${[...bnd, bnd[0]].map((p) => ne(p)).join(' ')}</PntList2D></Boundary>`);
          L.push('        </Boundaries>');
        }
        L.push('      </SourceData>');
      }
      const { pts, faces } = sf.toFaces();
      L.push(`      <Definition surfType="TIN" area2DSurf="${num(st.area2d, 4)}" area3DSurf="${num(st.area3d, 4)}" elevMax="${num(st.maxZ)}" elevMin="${num(st.minZ)}">`);
      L.push('        <Pnts>');
      pts.forEach((p, i) => L.push(`          <P id="${i + 1}">${nez(p)}</P>`));
      L.push('        </Pnts>');
      L.push('        <Faces>');
      const mask = edgeMasker(s.marked, pts);   // the breakline sides a read file marked, on the triangles that still have them
      for (const f of faces) { const b = mask(f); L.push(`          <F${b ? ` b="${b}"` : ''}>${f[0] + 1} ${f[1] + 1} ${f[2] + 1}</F>`); }
      L.push('        </Faces>');
      L.push('      </Definition>');
      L.push('    </Surface>');
    }
    L.push('  </Surfaces>');
  }
  for (const n of networks) {
    // a structure needs at least one pipe (LandXML wants an Invert in each); a network needs two structures
    const used = new Set(n.pipes.flatMap((p) => [p.from, p.to]));
    const structs = n.structures.filter((x) => used.has(x.id));
    const pipes = n.pipes.filter((p) => Number.isFinite(p.invUp) && Number.isFinite(p.invDn));
    if (structs.length < 2 || !pipes.length) continue;
    const sName = new Map(structs.map((x) => [x.id, x.name]));
    L.push(`  <PipeNetworks name="${esc(name)}">`);
    L.push(`    <PipeNetwork name="${esc(n.name)}" pipeNetType="${n.type === 'sanitary' ? 'sanitary' : n.type === 'water' ? 'water' : 'storm'}">`);
    L.push('      <Structs>');
    // 0.11 PERF.76: each structure's inverts, its pipes in file order (out before in for one pipe), from one pass over the pipes
    const invOf = new Map(), structAt = new Map(), typeAt = new Map();
    const addInv = (id, s) => { const l = invOf.get(id); if (l) l.push(s); else invOf.set(id, [s]); };
    for (const p of pipes) {
      addInv(p.from, `<Invert elev="${num(p.invUp)}" flowDir="out" refPipe="${esc(p.name)}"/>`);
      addInv(p.to, `<Invert elev="${num(p.invDn)}" flowDir="in" refPipe="${esc(p.name)}"/>`);
    }
    for (const x of structs) if (!structAt.has(x.id)) structAt.set(x.id, x);
    for (const q of n.types || []) if (!typeAt.has(q.id)) typeAt.set(q.id, q);
    for (const x of structs) {
      const inv = (invOf.get(x.id) || []).slice();
      if (!inv.length) inv.push(`<Invert elev="${num(x.sump ?? 0)}" flowDir="both" refPipe=""/>`);
      const rim = Number.isFinite(x.rimShown) ? ` elevRim="${num(x.rimShown)}"` : '';
      const sump = Number.isFinite(x.sump) ? ` elevSump="${num(x.sump)}"` : '';
      // 0.6 WL.27: a structure of a type writes its inside size, wall thickness and type name; a rectangular type RectStruct
      const k = x.type ? typeAt.get(x.type) || null : null;
      const shapeEl = !k ? `<CircStruct diameter="${num(x.dia)}"/>`
        : k.shape === 'rect' ? `<RectStruct length="${num(k.l)}" width="${num(k.w)}" thickness="${num(k.wall || 0)}" desc="${esc(k.name)}"/>`
        : `<CircStruct diameter="${num(k.dia)}" thickness="${num(k.wall || 0)}" desc="${esc(k.name)}"/>`;
      L.push(`        <Struct name="${esc(x.name)}"${x.desc ? ` desc="${esc(x.desc)}"` : ''}${rim}${sump}><Center>${ne(x)}</Center>${shapeEl}${inv.join('')}</Struct>`);
    }
    L.push('      </Structs>');
    L.push('      <Pipes>');
    for (const p of pipes) {
      const a = structAt.get(p.from), b = structAt.get(p.to);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      L.push(`        <Pipe name="${esc(p.name)}" refStart="${esc(sName.get(p.from))}" refEnd="${esc(sName.get(p.to))}" length="${num(len)}" slope="${num(len ? (p.invUp - p.invDn) / len : 0, 8)}"><CircPipe diameter="${num(p.dia)}"/></Pipe>`);
    }
    L.push('      </Pipes>');
    L.push('    </PipeNetwork>');
    L.push('  </PipeNetworks>');
  }
  // 0.6 WL.24: feature lines, arcs and all
  const fls = features.filter((f) => f?.pts?.length >= 2);
  if (fls.length) {
    L.push(`  <PlanFeatures name="${esc(name)}">`);
    for (const f of fls) {
      L.push(`    <PlanFeature name="${esc(f.name)}">`);
      L.push('      <CoordGeom>');
      const n = f.pts.length, m = f.closed ? n : n - 1;
      for (let i = 0; i < m; i++) {
        const a = f.pts[i], b = f.pts[(i + 1) % n], A = arcGeom(a, b);
        if (!A) { L.push(`        <Line length="${num(Math.hypot(b.x - a.x, b.y - a.y))}"><Start>${nez(a)}</Start><End>${nez(b)}</End></Line>`); continue; }
        L.push(`        <Curve rot="${A.sweep > 0 ? 'ccw' : 'cw'}" crvType="arc" radius="${num(A.r)}" length="${num(A.L)}" chord="${num(Math.hypot(b.x - a.x, b.y - a.y))}" delta="${num(Math.abs(A.sweep) * 180 / Math.PI, 8)}">` +
          `<Start>${nez(a)}</Start><Center>${ne({ x: A.cx, y: A.cy })}</Center><End>${nez(b)}</End></Curve>`);
      }
      L.push('      </CoordGeom>');
      L.push(`      <Feature code="CivilCraft"><Property label="use" value="${esc(f.use || 'eg')}"/><Property label="closed" value="${f.closed ? 1 : 0}"/></Feature>`);
      L.push('    </PlanFeature>');
    }
    L.push('  </PlanFeatures>');
  }
  L.push('</LandXML>');
  return L.finish(true);
}

// ---------------------------------------------------------------------------

const nums = (s) => { const t = String(s || '').trim(); return t ? t.split(/[\s,]+/).map(Number) : []; };

export function readLandXml(text, { fast = true, cut: given = null } = {}) {
  // `given`: the lists already read (open-async.js readLandXmlListsAsync, in the Worker) and `text` the rest of the file as it gave it
  const cut = given || (fast ? cutLists(text) : null);   // null: no plain list in the file, or something odd: the tree reads everything, as before
  const root = parseXml(cut ? cut.rest : text);
  const blockOf = (el) => { const a = cut && el.attrs.ccfast; if (!a) return null; const c = a.lastIndexOf(':'); return a.slice(0, c) === cut.tag ? cut.blocks[Number(a.slice(c + 1))] || null : null; };
  if (root.name !== 'LandXML') throw new Error(t('lx.err.root', { tag: '<' + root.name + '>' }));
  const notes = [], noted = new Set();
  const note = (m) => {
    if (noted.has(m)) return;
    noted.add(m);
    notes.push(m);
  };
  const out = { units: null, linearUnit: null, name: '', points: [], surfaces: [], alignments: [], notes };

  const U = kid(root, 'Units');
  const unitEl = U && (kid(U, 'Imperial') || kid(U, 'Metric'));
  if (unitEl) {
    out.linearUnit = unitEl.attrs.linearUnit || (unitEl.name === 'Metric' ? 'meter' : 'foot');
    out.units = METRES_PER[out.linearUnit] !== undefined && METRES_PER[out.linearUnit] > 0.5 ? 'm' : 'ft';
    if (!(out.linearUnit in METRES_PER)) note(t(out.units === 'm' ? 'lx.unit.m' : 'lx.unit.ft', { unit: out.linearUnit }));
  }
  out.name = kid(root, 'Project')?.attrs.name || '';
  // GIS: <CoordinateSystem> (untrusted; the page offers it as the project's system, docs/GIS-SPEC.md §2)
  const csEl = kid(root, 'CoordinateSystem');
  out.coordinateSystem = null;
  if (csEl) {
    const a = csEl.attrs, code = String(a.epsgCode || '').match(/^\s*(?:EPSG:)?(\d{3,6})\s*$/i);
    const wkt = String(a.ogcWktCode || '').trim();
    out.coordinateSystem = { name: String(a.name || a.projectedCoordinateSystemName || a.horizontalCoordinateSystemName || '').slice(0, 200), epsgCode: code ? Number(code[1]) : null, ogcWktCode: wkt && wkt.length <= 20000 ? wkt : null, desc: String(a.desc || '').slice(0, 500) };
    if (!out.coordinateSystem.epsgCode && !out.coordinateSystem.ogcWktCode && !out.coordinateSystem.name) out.coordinateSystem = null;
  }

  // points (CgPoints can nest)
  const seen = new Set();
  const walkPts = (el) => {
    for (const c of el.children) {
      if (c.name === 'CgPoints') walkPts(c);
      else if (c.name === 'CgPoint') {
        if (c.attrs.pntRef && !textOf(c)) { note(t('lx.pntref')); continue; }
        const v = nums(textOf(c));
        if (v.length < 2 || v.some((x) => !Number.isFinite(x))) { note(t('lx.pts.bad')); continue; }
        let n = c.attrs.name || c.attrs.oID || String(out.points.length + 1);
        if (seen.has(n)) { note(t('lx.pts.twice')); continue; }
        seen.add(n);
        out.points.push({ n, x: v[1], y: v[0], z: v.length >= 3 ? v[2] : null, d: (c.attrs.desc || c.attrs.code || '').slice(0, 200) });
      }
    }
  };
  for (const c of kids(root, 'CgPoints')) walkPts(c);

  // surfaces
  for (const ss of kids(root, 'Surfaces')) for (const s of kids(ss, 'Surface')) {
    const def = kid(s, 'Definition');
    const rec = { name: s.attrs.name || t('lx.def.surface'), desc: s.attrs.desc || '', pts: [], faces: [], breaklines: [], boundary: null };
    if (def && def.attrs.surfType && def.attrs.surfType !== 'TIN') { note(t('lx.surf.type', { name: rec.name, type: def.attrs.surfType })); continue; }
    const src = kid(s, 'SourceData');
    for (const bs of kids(src, 'Breaklines')) for (const b of kids(bs, 'Breakline')) {
      const l3 = kid(b, 'PntList3D');
      if (!l3) { note(t('lx.bl.no3d')); continue; }
      const v = nums(textOf(l3)), pts = [];
      for (let i = 0; i + 2 < v.length; i += 3) pts.push({ x: v[i + 1], y: v[i], z: v[i + 2] });
      if (pts.length >= 2) rec.breaklines.push({ name: b.attrs.name || b.attrs.desc || t('lx.def.breakline'), pts });
    }
    for (const bs of kids(src, 'Boundaries')) for (const b of kids(bs, 'Boundary')) {
      if ((b.attrs.bndType || 'outer') !== 'outer') { note(t('lx.bndy.outer')); continue; }
      const l2 = kid(b, 'PntList2D'), l3 = kid(b, 'PntList3D');
      const v = nums(textOf(l2 || l3)), k = l2 ? 2 : 3, pts = [];
      for (let i = 0; i + k - 1 < v.length; i += k) pts.push({ x: v[i + 1], y: v[i] });
      if (pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-9) pts.pop();
      if (pts.length >= 3) rec.boundary = pts;
    }
    if (def) {
      const id = new Map();
      const pend = [];   // blocks whose ids are not in the map yet: put in, in file order, only when a face needs the map (the Worker's resolved faces do not)
      const ensureMap = () => { for (const [b, at0] of pend) for (let k = 0; k < b.ids.length; k++) id.set(b.ids[k], at0 + k); pend.length = 0; };
      let only = null, others = 0;   // the one block the id map was made from (a Worker's Faces block may come resolved against it)
      for (const pnts of kids(def, 'Pnts')) {
        const b = blockOf(pnts);
        if (b) { if (!rec.pts.length && !others && !only) only = b; else others++; pend.push([b, rec.pts.length]); for (let k = 0; k < b.pts.length; k++) rec.pts.push(b.pts[k]); continue; }
        others++; ensureMap();
        for (const p of kids(pnts, 'P')) {
          const v = nums(textOf(p));
          if (v.length < 3 || v.some((x) => !Number.isFinite(x))) continue;
          id.set(p.attrs.id, rec.pts.length);
          rec.pts.push({ x: v[1], y: v[0], z: v[2] });
        }
      }
      let hidden = 0;
      // <F b="…">: which of a face's sides lie on a breakline (1: corner 1-2, 2: corner 2-3, 4: corner 3-1). Kept as point pairs beside the
      // triangles, never joined into polylines (the file does not say which sides make one line).
      const marked = new Set();
      const mark = (face, mask) => {
        if (!face || !(mask > 0 && mask <= 7 && Number.isInteger(mask))) return;
        for (let k = 0; k < 3; k++) {
          const a = face[k], b = face[(k + 1) % 3];
          if (mask & (1 << k) && a >= 0 && b >= 0 && a !== b) marked.add(a < b ? a + ',' + b : b + ',' + a);
        }
      };
      const at = (k) => { if (pend.length) ensureMap(); return id.has(k) ? id.get(k) : -1; };
      for (const fs of kids(def, 'Faces')) {
        const b = blockOf(fs);
        const first = rec.faces.length, markBlock = () => { const g = b.flags || []; for (let k = 0; k < g.length; k += 2) mark(rec.faces[first + g[k]], g[k + 1]); };
        if (b && b.resolved && only && !others && cut.blocks[b.against] === only) { hidden += b.hidden; const r = b.resolved; for (let k = 0; k < r.length; k += 3) rec.faces.push([r[k], r[k + 1], r[k + 2]]); markBlock(); continue; }
        if (b) { hidden += b.hidden; const w = b.faces; for (let k = 0; k < w.length; k += 3) rec.faces.push([at(w[k]), at(w[k + 1]), at(w[k + 2])]); markBlock(); continue; }
        for (const f of kids(fs, 'F')) {
          if (f.attrs.i === '1') { hidden++; continue; }
          const ids = textOf(f).split(/\s+/);
          if (ids.length < 3) continue;
          rec.faces.push(ids.slice(0, 3).map(at));
          if (f.attrs.b !== undefined) mark(rec.faces[rec.faces.length - 1], Number(f.attrs.b));
        }
      }
      if (hidden) note(t('lx.faces.hidden', { n: hidden }));
      if (marked.size) {
        rec.edges = Array.from(marked, (k) => k.split(',').map(Number));
        note(t('lx.faces.edges', { name: rec.name, n: rec.edges.length }));
      }
    }
    if (!rec.faces.length && !rec.breaklines.length) { note(t('lx.surf.nofaces', { name: rec.name })); continue; }
    out.surfaces.push(rec);
  }

  // alignments
  const angularUnit = (unitEl?.attrs.angularUnit ?? 'radians').trim().toLowerCase();
  const metresPerSourceUnit = Object.hasOwn(METRES_PER, out.linearUnit) ? METRES_PER[out.linearUnit] : Infinity;
  // Extend refinement through a written hundredth of a source unit, capped at 25 mm on the ground.
  const refinementLimit = Math.max(3e-6, 0.025 / Math.max(1, metresPerSourceUnit) + ALIGNMENT_FIT_EPSILON);
  const declarationStep = 0.1 / (Number.isFinite(metresPerSourceUnit) ? Math.max(1, metresPerSourceUnit) : 1);
  // At most the diagonal of a decimetre cell on the ground, independent of the PI fitting tolerance.
  const materialLimit = Number.isFinite(metresPerSourceUnit) ? Math.hypot(0.1, 0.1) / metresPerSourceUnit : Infinity;
  for (const as of kids(root, 'Alignments')) for (const a of kids(as, 'Alignment')) {
    const name = a.attrs.name || t('scene.al.default');
    const cg = kid(a, 'CoordGeom');
    if (!cg) { note(t('lx.al.nogeom', { name })); continue; }
    const els = cg.children.filter((c) => ['Line', 'Curve', 'Spiral', 'IrregularLine', 'Chain'].includes(c.name));
    if (els.some((e) => e.name !== 'Line' && e.name !== 'Curve' && e.name !== 'Spiral')) { note(t('lx.al.spirals', { name })); continue; }
    const odd = els.find((e) => e.name === 'Spiral' && !SPI_READ[String(e.attrs.spiType || 'clothoid').toLowerCase()]);   // 0.7.1 71.26: rail kinds read too
    if (odd) { note(t('lx.al.spitype', { name, type: odd.attrs.spiType })); continue; }
    if (badCoordGeomMeasure(a) || els.some(badCoordGeomMeasure)) { note(t('lx.al.precision', { name })); continue; }
    const printedPoint = (el, tag) => {
      const v = nums(textOf(kid(el, tag)));
      return Number.isFinite(v[0]) && Number.isFinite(v[1]) ? { x: v[1], y: v[0] } : null;
    };
    const sourceBound = coordGeomBound(els);
    const bound = Math.min(sourceBound, materialLimit) + ALIGNMENT_FIT_EPSILON;
    const decimetre = sourceBound > materialLimit && sourceBound <= 2.5 * declarationStep + ALIGNMENT_FIT_EPSILON;
    // Limit the additional straight-line join repair to 20 mm on the ground.
    const repairLimit = Number.isFinite(metresPerSourceUnit) ? 0.02 / metresPerSourceUnit + ALIGNMENT_FIT_EPSILON : bound;
    const { gap, joined, sharedLineRepair } = coordGeomJoins(els, printedPoint, bound, declarationStep, repairLimit);
    if (gap) {
      const knownUnit = Number.isFinite(metresPerSourceUnit);
      const unit = knownUnit ? out.units : out.linearUnit;
      const distance = knownUnit ? gap.d * (metresPerSourceUnit / METRES_PER[unit]) : gap.d;
      const at = gap.at.x.toFixed(3) + ', ' + gap.at.y.toFixed(3);
      note(t('lx.al.gap', { name, n: gap.n, at, gap: distance < 0.001 ? num(distance, ALIGNMENT_DECIMALS) : distance.toFixed(3), unit }));
      continue;
    }
    const pt = (el, tag) => joined.get(el)?.[tag] ?? printedPoint(el, tag);
    const alternatives = new Map(), standalone = standaloneCurveIndex(els, pt);
    const lineJoinPIs = sharedLineRepair ? new Map() : null;
    let pis = readCoordGeom(els, pt, alternatives, standalone, lineJoinPIs);
    if (!pis || pis.length < 2) { note(t('lx.al.unread', { name })); continue; }
    if (!coordGeomDeclarationsAgree(a.attrs, els, declarationStep, angularUnit)) { note(t('lx.al.precision', { name })); continue; }
    const length = a.attrs.length;
    if (!coordGeomTotalReachesEndpoints(length, els, declarationStep)) {
      note(t(sharedLineRepair ? 'lx.al.joinFit' : 'lx.al.precision', { name }));
      continue;
    }
    const start = coordGeomMeasure(a.attrs.staStart) ?? 0;
    let geo = buildAlignment({ pis, start }), residual = coordGeomResidual(els, geo, pt, length, bound, standalone);
    if (residual > ALIGNMENT_FIT_FLOOR && alternatives.size) {
      for (const kind of [0, 1, 2]) {
        if (kind && residual <= bound) break; // Try the extra arc-based fits only when the usual reconstruction does not fit.
        const trial = pis.map((p, i) => alternatives.get(i)?.[kind] || p);
        if (trial.every((p, i) => p === pis[i])) continue;
        const fitted = buildAlignment({ pis: trial, start });
        const error = coordGeomResidual(els, fitted, pt, length, bound, standalone);
        if (error <= bound && error < residual) { pis = trial; geo = fitted; residual = error; }
      }
    }
    if (residual > bound && bound <= refinementLimit && alternatives.size > 0 && alternatives.size <= 4) {
      const assess = (trial) => {
        const fitted = buildAlignment({ pis: trial, start });
        const observations = [];
        const error = coordGeomResidual(els, fitted, pt, length, bound, standalone, observations);
        return { pis: trial, geo: fitted, residual: error, observations };
      };
      const result = refineCoordGeom(pis, alternatives, assess, bound);
      if (result.residual <= bound) ({ pis, geo, residual } = result);
    }
    const canFit = alternatives.size <= 4 && Number.isFinite(metresPerSourceUnit);
    // Check a common source fit for decimetre curves within the bounded solver's scope.
    const needsSourceFit = canFit && decimetre && alternatives.size > 0 && residual > ALIGNMENT_FIT_FLOOR;
    const tryRoundedFit = canFit && (needsSourceFit || (!(residual <= bound) && bound <= refinementLimit));
    const rounded = (sharedLineRepair || tryRoundedFit)
      ? fitRoundedCoordGeom(els, a.attrs, {
        pis, start, alternatives, pt, bound, standalone, lineJoinPIs,
        maxStep: sharedLineRepair || decimetre ? declarationStep : declarationStep / 10,
        physicalLimit: decimetre ? materialLimit : 0.025 / metresPerSourceUnit,
      })
      : null;
    if (rounded) ({ pis, geo } = rounded);
    if (sharedLineRepair && !rounded) { note(t('lx.al.joinFit', { name })); continue; }
    if (!geo.ok) { note(t('lx.al.unread', { name })); continue; }
    if (rounded) note(t(sharedLineRepair ? 'lx.al.adjusted' : 'lx.al.rounded', { name }));
    else if (needsSourceFit || !(residual <= bound)) { note(t('lx.al.precision', { name })); continue; }
    else if (residual > ALIGNMENT_FIT_FLOOR) note(t('lx.al.adjusted', { name }));
    // Station equations change displayed stations, not the geometry or the starting station.
    if (kid(a, 'StaEquation')) note(t('lx.al.equations', { name }));
    const rec = { name, start, pis, profiles: [], surfProfiles: [] };
    // CV.1 2026-11-12: a railway's <Cant>: the gauge (→ mm), the pivot, the speed, and each curve's applied cant (the largest CantStation on it) on its PI
    const cantEl = kid(a, 'Cant');
    if (cantEl) {
      const metric = out.units !== 'ft', g = Number(cantEl.attrs.gauge), gmm = Number.isFinite(g) && g > 0 ? Math.round((metric ? g : g * (1200 / 3937)) * 1000) : null;
      const sp = kids(cantEl, 'SpeedStation').map((x) => Number(x.attrs.speed)).filter((v) => v > 0);
      rec.cant = { gauge: gmm, pivot: String(cantEl.attrs.rotationPoint || '').toLowerCase() === 'center' ? 'centre' : 'low', speed: sp.length ? Math.max(...sp) : null, speedUnit: metric ? 'km/h' : 'mph' };
      const stations = kids(cantEl, 'CantStation').map((x) => ({ sta: Number(x.attrs.station), e: Number(x.attrs.appliedCant) * (metric ? 1 : 25.4) * (String(x.attrs.adverse) === 'true' ? -1 : 1) })).filter((x) => Number.isFinite(x.sta) && Number.isFinite(x.e));
      for (const c of geo.curves) {
        let best = 0; for (const q of stations) if (q.sta >= c.ts - 1e-3 && q.sta <= c.st + 1e-3 && Math.abs(q.e) > Math.abs(best)) best = q.e;
        if (best && Math.abs(best) <= 300) pis[c.piIndex].cant = Math.round(best * 1000) / 1000;
      }
    }
    for (const pr of kids(a, 'Profile')) {
      for (const pa of kids(pr, 'ProfAlign')) {
        const pvis = [];
        for (const c of pa.children) {
          const v = nums(textOf(c));
          if (c.name === 'PVI' && v.length >= 2) pvis.push({ sta: v[0], z: v[1], L: 0 });
          else if (c.name === 'ParaCurve' && v.length >= 2) pvis.push({ sta: v[0], z: v[1], L: Number(c.attrs.length) || 0 });
          else if (c.name === 'CircCurve' && v.length >= 2 && Number(c.attrs.radius) > 0) pvis.push({ sta: v[0], z: v[1], L: 0, R: Number(c.attrs.radius) });   // 0.11 FX.366
          else if (c.name === 'CircCurve' || c.name === 'UnsymParaCurve') note(t('lx.vc.other')), v.length >= 2 && pvis.push({ sta: v[0], z: v[1], L: 0 });
        }
        if (pvis.length >= 2) rec.profiles.push({ name: pa.attrs.name || t('lx.def.profile'), pvis });
      }
      for (const ps of kids(pr, 'ProfSurf')) {
        const v = nums(textOf(kid(ps, 'PntList2D'))), pts = [];
        for (let i = 0; i + 1 < v.length; i += 2) pts.push({ sta: v[i], z: v[i + 1] });
        if (pts.length) rec.surfProfiles.push({ name: ps.attrs.name || t('lx.def.surface'), pts });
      }
    }
    out.alignments.push(rec);
  }
  out.networks = [];
  for (const pns of kids(root, 'PipeNetworks')) for (const pn of kids(pns, 'PipeNetwork')) {
    const net = { name: pn.attrs.name || t('lx.def.network'), type: pn.attrs.pipeNetType === 'sanitary' ? 'sanitary' : pn.attrs.pipeNetType === 'water' ? 'water' : 'storm', structures: [], pipes: [] };   // 0.8 LC.16 rest: a water network is read as water mains
    if (!['storm', 'sanitary', 'water'].includes(pn.attrs.pipeNetType)) note(pn.attrs.pipeNetType ? t('lx.net.type', { name: net.name, type: pn.attrs.pipeNetType }) : t('lx.net.untyped', { name: net.name }));
    const byName = new Map(), inv = new Map();
    let k = 0;
    for (const sts of kids(pn, 'Structs')) for (const st of kids(sts, 'Struct')) {
      const c = nums(textOf(kid(st, 'Center')));
      if (c.length < 2) { note(t('lx.st.nocentre')); continue; }
      const shape = kid(st, 'CircStruct') || kid(st, 'RectStruct') || kid(st, 'InletStruct') || kid(st, 'OutletStruct');
      const rec = { id: 's' + ++k, name: st.attrs.name || 'S' + k, x: c[1], y: c[0], rim: Number.isFinite(Number(st.attrs.elevRim)) && st.attrs.elevRim !== undefined ? Number(st.attrs.elevRim) : null, sumpElev: st.attrs.elevSump !== undefined ? Number(st.attrs.elevSump) : null, dia: Number(shape?.attrs.diameter) || 0, sumpDepth: 0 };
      // 0.6 WL.27: a rectangular structure, or one with a wall thickness, is read as a structure type (the app makes them)
      const thick = Number(shape?.attrs.thickness);
      if (shape?.name === 'RectStruct' && Number(shape.attrs.length) > 0 && Number(shape.attrs.width) > 0) {
        rec.shapeIn = { shape: 'rect', l: Number(shape.attrs.length), w: Number(shape.attrs.width), wall: thick >= 0 ? thick : 0, name: shape.attrs.desc || '' };
        rec.dia = rec.shapeIn.w;
      } else if (shape?.name === 'CircStruct' && rec.dia > 0 && Number.isFinite(thick) && shape.attrs.thickness !== undefined) rec.shapeIn = { shape: 'round', dia: rec.dia, wall: thick >= 0 ? thick : 0, name: shape.attrs.desc || '' };
      else if (shape && shape.name !== 'CircStruct') note(t('lx.st.round'));
      byName.set(rec.name, rec); net.structures.push(rec);
      for (const iv of kids(st, 'Invert')) inv.set(rec.name + '|' + iv.attrs.refPipe + '|' + iv.attrs.flowDir, Number(iv.attrs.elev));
    }
    let q = 0;
    for (const ps of kids(pn, 'Pipes')) for (const p of kids(ps, 'Pipe')) {
      const a = byName.get(p.attrs.refStart), b = byName.get(p.attrs.refEnd);
      if (!a || !b) { note(t('lx.pipe.missing')); continue; }
      const circ = kid(p, 'CircPipe');
      if (!circ) note(t('lx.pipe.round'));
      const name = p.attrs.name || 'P' + (q + 1);
      const up = inv.get(a.name + '|' + name + '|out') ?? inv.get(a.name + '|' + name + '|both');
      const dn = inv.get(b.name + '|' + name + '|in') ?? inv.get(b.name + '|' + name + '|both');
      net.pipes.push({ id: 'q' + ++q, name, from: a.id, to: b.id, dia: Number(circ?.attrs.diameter) || 0, invUp: Number.isFinite(up) ? up : null, invDn: Number.isFinite(dn) ? dn : null });
    }
    for (const st of net.structures) {
      const v = [];
      for (const p of net.pipes) { if (p.from === st.id && Number.isFinite(p.invUp)) v.push(p.invUp); if (p.to === st.id && Number.isFinite(p.invDn)) v.push(p.invDn); }
      if (Number.isFinite(st.sumpElev) && v.length) st.sumpDepth = Math.max(0, Math.min(...v) - st.sumpElev);
      delete st.sumpElev;
    }
    if (net.pipes.length) out.networks.push(net);
  }
  // 0.6 WL.24: feature lines (PlanFeatures): consecutive Line / Curve / IrregularLine pieces joined into one line
  out.features = [];
  for (const pfs of kids(root, 'PlanFeatures')) for (const pf of kids(pfs, 'PlanFeature')) {
    const pts = [];
    let gaps = 0, noZ = false;
    const P = (el) => { const v = nums(textOf(el)); if (v.length < 2 || !v.every(Number.isFinite)) return null; if (v.length < 3) noZ = true; return { x: v[1], y: v[0], z: v.length >= 3 ? v[2] : 0 }; };
    const join = (a) => {
      const last = pts[pts.length - 1];
      if (!last) { pts.push(a); return pts[0]; }
      if (Math.hypot(a.x - last.x, a.y - last.y) > 1e-6) { gaps++; pts.push(a); }
      return pts[pts.length - 1];
    };
    for (const cg of kids(pf, 'CoordGeom')) for (const c of cg.children) {
      if (c.name === 'Line' || c.name === 'Curve') {
        const a = P(kid(c, 'Start')), b = P(kid(c, 'End'));
        if (!a || !b) { note(t('lx.fl.bad', { name: pf.attrs.name || '' })); continue; }
        const from = join(a);
        if (c.name === 'Curve') {
          const cc = P(kid(c, 'Center'));
          const bulge = cc ? curveBulge(from, cc, b, c.attrs.rot) : 0;
          if (bulge) from.b = bulge; else note(t('lx.fl.bad', { name: pf.attrs.name || '' }));
        }
        pts.push(b);
      } else if (c.name === 'IrregularLine') {
        const v = nums(kid(c, 'PntList3D') ? textOf(kid(c, 'PntList3D')) : textOf(kid(c, 'PntList2D')));
        const three = !!kid(c, 'PntList3D'), k = three ? 3 : 2;
        if (!three) noZ = true;
        for (let i = 0; i + k - 1 < v.length; i += k) { const q = { x: v[i + 1], y: v[i], z: three ? v[i + 2] : 0 }; if (i === 0) join(q); else pts.push(q); }
      } else if (c.name === 'Spiral') note(t('lx.fl.spiral'));
    }
    if (pts.length < 2) continue;
    const props = {};
    for (const ft of kids(pf, 'Feature')) if (ft.attrs.code === 'CivilCraft') for (const pr of kids(ft, 'Property')) props[pr.attrs.label] = pr.attrs.value;
    const first = pts[0], last = pts[pts.length - 1];
    let closed = props.closed === '1';
    if (pts.length >= 3 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) {   // ends where it began: a closed line
      pts.pop(); closed = true;
    }
    if (gaps) note(t('lx.fl.gaps', { name: pf.attrs.name || '', n: gaps }));
    if (noZ) note(t('lx.fl.noz', { name: pf.attrs.name || '' }));
    out.features.push({ name: pf.attrs.name || '', pts, closed, use: ['eg', 'design', 'off'].includes(props.use) ? props.use : null });
  }
  for (const k of ['Parcels', 'Roadways', 'GradeModel', 'Survey']) if (kid(root, k)) note(t('lx.notyet', { what: k }));
  return out;
}

/** The arc from a to b with bulge a.b (+ = left), or null (featureline.js arcOf, kept here so this module stands alone). */
function arcGeom(a, b) {
  const bb = Number.isFinite(a.b) && a.b !== 0 && Math.abs(a.b) < 100 ? a.b : 0, dx = b.x - a.x, dy = b.y - a.y, c = Math.hypot(dx, dy);
  if (!bb || !(c > 1e-12)) return null;
  const k = (1 - bb * bb) / (4 * bb), r = (c * (1 + bb * bb)) / (4 * Math.abs(bb)), sweep = 4 * Math.atan(bb);
  return { cx: (a.x + b.x) / 2 - k * dy, cy: (a.y + b.y) / 2 + k * dx, r, sweep, L: r * Math.abs(sweep) };
}

// In source units. This floor covers floating-point reconstruction without scaling with the coordinate origin.
const ALIGNMENT_FIT_FLOOR = 1e-7;
const ALIGNMENT_FIT_EPSILON = 1e-9;   // Equality at the nominal limit after floating-point subtraction.
const COORD_GEOM_NUMBER = /^[+-]?(?:\d+(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i;
const coordGeomMeasure = (v) => COORD_GEOM_NUMBER.test(v?.trim()) && Number.isFinite(Number(v)) ? Number(v) : undefined;
function coordGeomStep(token) {
  const m = token?.trim().match(COORD_GEOM_NUMBER);
  return m ? 10 ** (Number(m[3] || 0) - (m[1] || m[2] || '').length) : Infinity;
}

// Distances and stations can be written independently of E/N, including when a writer trims trailing zeros.
// Cap their last-place rounding at half a millionth; it cannot relax any horizontal coordinate check.
function roundedCoordGeomMeasure(token) {
  const value = coordGeomMeasure(token);
  const step = coordGeomStep(token);
  return value === undefined ? null : { value, rounding: Number.isFinite(step) ? Math.min(step, 1e-6) / 2 : 0 };
}

// Use the precision written for each field, including coarser decimal steps. Whole units can
// be trimmed writer output, so keep the six-place allowance when a usable step is unavailable.
function writtenCoordGeomMeasure(token, maxStep) {
  const value = coordGeomMeasure(token);
  if (value === undefined) return null;
  const step = coordGeomStep(token);
  const rounding = (step > 0 && step <= maxStep * (1 + ALIGNMENT_FIT_EPSILON) ? step : Math.min(step, 1e-6)) / 2;
  return { value, rounding: rounding + ALIGNMENT_FIT_FLOOR, step };
}

// Check the printed join on each axis. A straight-to-straight join whose cells overlap can retain the finer coordinate.
function coordGeomJoins(els, pt, bound, maxStep, repairLimit) {
  const joined = new Map();
  let sharedLineRepair = false;
  const measure = (token) => writtenCoordGeomMeasure(token, maxStep);
  const disjoint = (a, b, delta) => Math.abs(delta) > (a?.rounding ?? 0) + (b?.rounding ?? 0) + ALIGNMENT_FIT_EPSILON;
  const shared = (a, b, delta) => {
    if (!a || !b) return null;
    if (!delta) return a.value;
    const [fine, other] = a.step <= b.step ? [a, b] : [b, a];
    // Use the written decimals here. Integer formatting and the arithmetic floor give no extra room to move a join.
    if (!(fine.step > 0 && other.step <= maxStep * (1 + ALIGNMENT_FIT_EPSILON))
      || Math.abs(delta) > (a.step + b.step) / 2 + ALIGNMENT_FIT_EPSILON) return null;
    return Math.min(other.value + other.step / 2, Math.max(other.value - other.step / 2, fine.value));
  };
  for (let i = 1; i < els.length; i++) {
    const previous = els[i - 1], next = els[i];
    const end = pt(previous, 'End'), start = pt(next, 'Start');
    if (!end || !start) continue;
    const dx = end.x - start.x, dy = end.y - start.y, d = Math.hypot(dx, dy);
    if (!d) continue;
    const conflict = { gap: { n: i + 1, d, at: end }, joined };
    const lineJoin = previous.name === 'Line' && next.name === 'Line';
    if (d > bound && (d > repairLimit || !lineJoin)) return conflict;
    const a = coordGeomPointCells(previous, 'End', measure), b = coordGeomPointCells(next, 'Start', measure);
    if (disjoint(a?.x, b?.x, dx) || disjoint(a?.y, b?.y, dy)) return conflict;
    // The general fit also snaps a straight join to one point, even without a coordinate override.
    if (lineJoin) sharedLineRepair = true;
    if (d <= bound) continue;
    const x = shared(a?.x, b?.x, dx), y = shared(a?.y, b?.y, dy);
    if (x === null || y === null) return conflict;
    // Reconcile just this interior point. The raw measurements still bound segment lengths and stations.
    const point = { x, y };
    joined.set(previous, { ...joined.get(previous), End: point });
    joined.set(next, { ...joined.get(next), Start: point });
  }
  return { gap: null, joined, sharedLineRepair };
}

function coordGeomPointCells(el, tag, measure) {
  const text = textOf(kid(el, tag));
  if (!text) return null;
  const [north, east] = text.split(/[\s,]+/);
  return { x: measure(east), y: measure(north) };
}

// Intersect the cells relative to one coordinate to avoid subtracting large projected bounds.
function intersectCoordGeomAxis(a, b) {
  const delta = b.value - a.value;
  const low = Math.max(-a.rounding, delta - b.rounding), high = Math.min(a.rounding, delta + b.rounding);
  if (low - high > ALIGNMENT_FIT_EPSILON) return null;
  return { value: a.value + (low + high) / 2, rounding: Math.max(0, (high - low) / 2) };
}

// Near and far separations on each axis bound the distance between the two printed points.
function coordGeomDistanceRange(start, end) {
  if (!start?.x || !start.y || !end?.x || !end.y) return null;
  const axis = (a, b) => {
    const distance = Math.abs(a.value - b.value), allowance = a.rounding + b.rounding;
    return [Math.max(0, distance - allowance), distance + allowance];
  };
  const [nearX, farX] = axis(start.x, end.x), [nearY, farY] = axis(start.y, end.y);
  return [Math.hypot(nearX, nearY), Math.hypot(farX, farY)];
}

// An alignment's total cannot be shorter than the straight distance between its outer points.
function coordGeomTotalReachesEndpoints(length, els, maxStep) {
  const measure = (token) => writtenCoordGeomMeasure(token, maxStep);
  const total = measure(length);
  if (!total) return true;
  const start = coordGeomPointCells(els[0], 'Start', measure), end = coordGeomPointCells(els.at(-1), 'End', measure);
  const minChord = coordGeomDistanceRange(start, end)?.[0] ?? 0;
  return total.value + total.rounding + ALIGNMENT_FIT_EPSILON >= minChord;
}

// i18n-ignore: LandXML angularUnit values, file-format tokens
const RADIANS_PER_LANDXML_ANGLE = {
  radians: 1, grads: Math.PI / 200, 'decimal degrees': Math.PI / 180, 'decimal dd.mm.ss': Math.PI / 180, // i18n-ignore: LandXML file tokens
};

// LandXML rot controls direction. The numeric delta supplies the sweep magnitude.
function arcSweepRange(token, angularUnit) {
  const angle = coordGeomMeasure(token), step = coordGeomStep(token);
  if (angle === undefined || !Number.isFinite(step)) return null;
  let magnitude = Math.abs(angle), quantum = step;
  // i18n-ignore: LandXML angularUnit value, a file-format token
  if (angularUnit === 'decimal dd.mm.ss') {
    if (magnitude > 360) return null;
    const digits = Math.min(100, Math.max(0, -Math.round(Math.log10(step))));
    const [degrees, fraction = ''] = magnitude.toFixed(digits).split('.');
    const minutes = Number(fraction.slice(0, 2).padEnd(2, '0'));
    const seconds = Number(fraction.slice(2, 4).padEnd(2, '0') + '.' + fraction.slice(4));
    if (minutes > 60 || seconds > 60) return null;
    magnitude = Number(degrees) + minutes / 60 + seconds / 3600;
    quantum = [1, 10 / 60, 1 / 60][digits] ?? 10 ** (4 - digits) / 3600;
  }
  if (!Object.hasOwn(RADIANS_PER_LANDXML_ANGLE, angularUnit)) return null;
  const factor = RADIANS_PER_LANDXML_ANGLE[angularUnit];
  magnitude *= factor;
  const rounding = quantum * factor / 2 + Number.EPSILON * Math.max(1, magnitude);
  const low = Math.max(0, magnitude - rounding), high = Math.min(2 * Math.PI, magnitude + rounding);
  return low <= high ? [low, high] : null;
}

function sourceLengthRange(el, start, end, measure, angularUnit) {
  if (el.name === 'Line') return coordGeomDistanceRange(start, end);
  const { crvType, radius, delta } = el.attrs;
  if (el.name !== 'Curve' || (crvType !== undefined && crvType.trim().toLowerCase() !== 'arc')) return null;
  const sweep = delta === undefined ? null : arcSweepRange(delta, angularUnit);
  if (delta !== undefined && !sweep) return false;
  const r = measure(radius);
  if (r?.value > 0) return sweep ? [Math.max(0, r.value - r.rounding) * sweep[0], (r.value + r.rounding) * sweep[1]] : null;

  // An omitted radius (or the reader's zero sentinel) must fit both endpoint-to-center distances.
  const center = coordGeomPointCells(el, 'Center', measure);
  const startRadius = coordGeomDistanceRange(start, center), endRadius = coordGeomDistanceRange(end, center);
  if (!startRadius || !endRadius) return null;
  const low = Math.max(startRadius[0], endRadius[0]), high = Math.min(startRadius[1], endRadius[1]);
  if (low - high > ALIGNMENT_FIT_EPSILON) return false;
  return sweep ? [Math.min(low, high) * sweep[0], high * sweep[1]] : null;
}

// Track the possible starting and current stations through explicit station and length intervals.
// The total length must also overlap the range allowed by all redundant declarations.
function coordGeomDeclarationsAgree(attrs, els, maxStep, angularUnit) {
  const measure = (token) => writtenCoordGeomMeasure(token, maxStep);
  const origin = measure(attrs.staStart);
  let startMin = origin ? origin.value - origin.rounding : -Infinity;
  let startMax = origin ? origin.value + origin.rounding : Infinity;
  let stationMin = startMin, stationMax = startMax;
  let lengthMin = 0, lengthMax = 0;
  let start = coordGeomPointCells(els[0], 'Start', measure);
  for (const [i, el] of els.entries()) {
    const station = measure(el.attrs.staStart);
    if (station) {
      const low = station.value - station.rounding, high = station.value + station.rounding;
      stationMin = Math.max(stationMin, low);
      stationMax = Math.min(stationMax, high);
      startMin = Math.max(startMin, low - lengthMax);
      startMax = Math.min(startMax, high - lengthMin);
      if (stationMin - stationMax > ALIGNMENT_FIT_EPSILON || startMin - startMax > ALIGNMENT_FIT_EPSILON) return false;
    }
    const length = measure(el.attrs.length);
    let end = coordGeomPointCells(el, 'End', measure), next = coordGeomPointCells(els[i + 1], 'Start', measure);
    // Both segments must use the same position at their join, even when the printed values coincide.
    if (end?.x && end.y && next?.x && next.y) {
      const x = intersectCoordGeomAxis(end.x, next.x), y = intersectCoordGeomAxis(end.y, next.y);
      if (!x || !y) return false;
      end = next = { x, y };
    }
    const geometry = sourceLengthRange(el, start, end, measure, angularUnit);
    start = next;
    if (geometry === false) return false;
    const low = Math.max(length ? length.value - length.rounding : 0, geometry?.[0] ?? 0);
    const high = Math.min(length ? length.value + length.rounding : Infinity, geometry?.[1] ?? Infinity);
    if (low - high > ALIGNMENT_FIT_EPSILON) return false;
    lengthMin += low;
    lengthMax += high;
    stationMin += low;
    stationMax += high;
  }
  const total = measure(attrs.length);
  if (!total) return true;
  return total.value + total.rounding + ALIGNMENT_FIT_EPSILON >= Math.max(lengthMin, stationMin - startMax)
    && total.value - total.rounding - ALIGNMENT_FIT_EPSILON <= Math.min(lengthMax, stationMax - startMin);
}

function badCoordGeomMeasure({ name, attrs }) {
  // Optional measurements may be absent. A supplied malformed value is a conflict, even if the rest fits.
  const badRadius = (v) => v !== undefined && !(coordGeomMeasure(v) >= 0) && !(name === 'Spiral' && /^inf$/i.test(v.trim()));
  return (attrs.staStart !== undefined && coordGeomMeasure(attrs.staStart) === undefined)
    || (attrs.length !== undefined && !(coordGeomMeasure(attrs.length) >= 0))
    || (name === 'Curve' && badRadius(attrs.radius))
    || (name === 'Spiral' && (badRadius(attrs.radiusStart) || badRadius(attrs.radiusEnd)));
}

/** LandXML has no precision attribute here. Read the finest lexical step of the centreline's horizontal coordinates.
 *  Whole units are not a usable step. Coarser fractions must appear at distinct points and distinct coordinate values
 *  before they can relax the bound. Repeated copies of the same join do not corroborate a coarse step.
 */
function coordGeomBound(els) {
  let step = Infinity;
  const points = new Set(), values = new Set();
  for (const e of els) for (const tag of ['Start', 'End']) {
    const fields = textOf(kid(e, tag)).split(/[\s,]+/).slice(0, 2);
    if (fields.length !== 2 || fields.some((field) => coordGeomMeasure(field) === undefined)) continue;
    const pair = fields.map(Number);
    for (const [i, field] of fields.entries()) {
      const quantum = coordGeomStep(field);
      if (!(quantum > 0 && quantum < 1 && quantum <= step)) continue;
      if (quantum < step) { step = quantum; points.clear(); values.clear(); }
      points.add(pair.join(' '));
      values.add(pair[i]);
    }
  }
  if (step > 0.01 && (points.size < 2 || values.size < 2)) return ALIGNMENT_FIT_FLOOR;
  // A join combines rounded coordinates from adjacent elements and reconstruction propagates that rounding.
  return Math.max(ALIGNMENT_FIT_FLOOR, 2.5 * step);
}

// A standalone arc may carry a numerical end tangent. Keep the printed anchor and join;
// a positive declared length must also agree with that short chord.
function standaloneCurveIndex(els, pt) {
  const i = els[0]?.name === 'Curve' ? 0 : 1, cv = els[i];
  if (cv?.name !== 'Curve' || els.length > i + 2) return -1;
  const roundingLine = (line, outer, join, arcJoin) => {
    const length = roundedCoordGeomMeasure(line.attrs.length);
    if (line.name !== 'Line' || !length || length.value > ALIGNMENT_FIT_FLOOR) return false;
    const a = pt(line, outer), b = pt(line, join), c = pt(cv, arcJoin);
    if (!a || !b || !c || b.x !== c.x || b.y !== c.y) return false;
    const span = Math.hypot(a.x - b.x, a.y - b.y);
    return span <= ALIGNMENT_FIT_FLOOR
      && (length.value === 0 || Math.abs(length.value - span) <= length.rounding + ALIGNMENT_FIT_EPSILON);
  };
  if (i === 1 && !roundingLine(els[0], 'Start', 'End', 'Start')) return -1;
  if (els[i + 1] && !roundingLine(els[i + 1], 'End', 'Start', 'End')) return -1;
  return i;
}

const COORD_GEOM_KINDS = { Line: 'line', Curve: 'arc', Spiral: 'spiral' };

/** Compare rebuilt boundaries, curve centres and rotation, and lengths on measured (internal) stationing. */
function coordGeomResidual(els, geo, pt, declaredLength, bound, standalone, observations, measure = roundedCoordGeomMeasure) {
  if (!geo.ok || !Number.isFinite(geo.end)) return Infinity;
  const distance = (a, b) => {
    if (!a || !b) return 0;
    const dx = a.x - b.x, dy = a.y - b.y;
    observations?.push(dx, dy);
    return Math.hypot(dx, dy);
  };
  const tangentDistance = (p, at, heading) => {
    const d = (p.x - at.x) * Math.sin(heading) - (p.y - at.y) * Math.cos(heading);
    observations?.push(d);
    return Math.abs(d);
  };
  const measured = (m, actual) => {
    if (!m) return 0;
    const d = m.value - actual;
    observations?.push(d);
    return Math.max(0, Math.abs(d) - m.rounding);
  };
  const smallTangent = (built, supplied) => built?.type === 'line' && supplied?.name !== 'Line' && built.len <= bound;
  const builtElements = geo.elements;
  const checked = standalone >= 0 ? [els[standalone]] : els;
  // Quantized outer anchors can leave a microscopic tangent before or after a source end curve.
  const first = builtElements.length > checked.length && smallTangent(builtElements[0], checked[0]) ? 1 : 0;
  const last = builtElements.length - (builtElements.length - first > checked.length && smallTangent(builtElements.at(-1), checked.at(-1)) ? 1 : 0);
  if (last - first !== checked.length) return Infinity;
  let residual = measured(measure(declaredLength), geo.length);
  // A lone arc's microscopic source lines can disappear in the model, but still constrain the endpoints and stationing.
  if (standalone === 1) residual = Math.max(residual, distance(pt(els[0], 'Start'), builtElements[0].p0),
    measured(measure(els[0].attrs.staStart), geo.start));
  if (standalone >= 0 && standalone + 1 < els.length) {
    const end = els.at(-1);
    residual = Math.max(residual, distance(pt(end, 'End'), builtElements.at(-1).p1), measured(measure(end.attrs.staStart), geo.end));
  }
  let priorEnd = null, nextStation = { value: geo.start, rounding: 0 };
  for (const [i, e] of checked.entries()) {
    const built = builtElements[i + first], start = pt(e, 'Start'), end = pt(e, 'End');
    if (COORD_GEOM_KINDS[e.name] !== built.type) return Infinity;
    if (built.type !== 'line') {
      const rot = e.attrs.rot?.trim().toLowerCase();
      if ((rot === 'cw' && built.ccw) || (rot === 'ccw' && !built.ccw)) return Infinity;
    }
    if (built.type === 'arc') {
      residual = Math.max(residual, distance(pt(e, 'Center'), built.c));
      const pi = pt(e, 'PI');
      // Check the PI on both tangents. Intersecting near-parallel tangents can amplify source rounding.
      if (pi) residual = Math.max(residual, tangentDistance(pi, built.p0, built.dirIn), tangentDistance(pi, built.p1, built.dirOut));
    }
    if (built.type === 'spiral') {
      const radius = measure(e.attrs[built.io === 'in' ? 'radiusEnd' : 'radiusStart']);
      residual = Math.max(residual, measured(radius, built.r));
    }
    residual = Math.max(residual, distance(start, built.p0), distance(end, built.p1), distance(priorEnd, start));
    const station = measure(e.attrs.staStart) ?? nextStation;
    const length = measure(e.attrs.length);
    residual = Math.max(residual, measured(station, built.sta), measured(length, built.len));
    nextStation = station && length ? { value: station.value + length.value, rounding: station.rounding + length.rounding } : null;
    // Where the next element carries a station, it is compared directly. Otherwise the sum gives a station interval.
    if (checked[i + 1]?.attrs.staStart === undefined) {
      residual = Math.max(residual, measured(nextStation, built.sta + built.len));
    }
    priorEnd = end;
  }
  return residual;
}

// Linearize the existing residuals around the nearest analytic fit. Only the interior curve PIs move,
// and only at the scale of coordinate rounding. The complete, original acceptance checks still decide.
function refineCoordGeom(pis, alternatives, assess, bound, searchScale = bound) {
  let best = assess(pis);
  for (let kind = 0; kind < 3; kind++) {
    const trial = pis.map((p, i) => alternatives.get(i)?.[kind] || p);
    const fit = assess(trial);
    if (fit.residual < best.residual) best = fit;
  }
  if (!(best.residual <= 24 * searchScale)) return best;
  const step = 1e-4; // Sample the derivative above coordinate arithmetic noise.
  const seed = best.pis;
  const variables = [...alternatives.keys()].flatMap((i) => ['x', 'y'].map((axis) => [i, axis]));
  for (const power of [0, 4, 8]) {
    if (best.residual <= bound) break;
    const { pis, observations } = best;
    const derivatives = variables.map(([i, axis]) => {
      const trial = pis.slice();
      trial[i] = { ...pis[i], [axis]: pis[i][axis] + step };
      return assess(trial).observations.map((v, j) => (v - observations[j]) / step);
    });
    if (derivatives.some((col) => col.length !== observations.length)) break;
    const weights = observations.map((v) => Math.max(0.01, (Math.abs(v) / (best.residual + 0.0000005)) ** power));
    const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i] * weights[i], 0);
    const system = derivatives.map((col) => [...derivatives.map((other) => dot(col, other)), -dot(col, observations)]);
    if (!solveCoordGeomFit(system)) return best;
    for (const fraction of [1, .5, .25]) {
      const trial = pis.map((p) => ({ ...p }));
      variables.forEach(([i, axis], j) => { trial[i][axis] += fraction * system[j].at(-1); });
      if (trial.some((p, i) => Math.hypot(p.x - seed[i].x, p.y - seed[i].y) > 32 * searchScale)) continue;
      const fit = assess(trial);
      if (fit.residual < best.residual) best = fit;
    }
  }
  return best;
}

// Find a single model that fits the independently printed positions and dimensions. The outer
// anchors may vary within their written rounding during this check only. This catches the
// amplified error that fixing rounded endpoints can introduce on shallow curves.
function fitRoundedCoordGeom(els, { staStart, length }, { pis, start, alternatives, pt, bound, standalone,
  lineJoinPIs, maxStep, physicalLimit }) {
  const measure = (token) => writtenCoordGeomMeasure(token, maxStep);
  const sharedLineRepair = Boolean(lineJoinPIs);
  // Keep the small adjustments resolvable even when the source has large projected coordinates.
  const anchor = pis[0];
  const localPis = pis.map((p) => ({ ...p, x: p.x - anchor.x, y: p.y - anchor.y }));
  const point = (el, tag) => {
    const position = coordGeomPointCells(el, tag, measure);
    if (!position) return null;
    const { x, y } = position;
    if (x) x.value -= anchor.x;
    if (y) y.value -= anchor.y;
    return { x, y };
  };
  const source = els.map((el) => ({
    kind: COORD_GEOM_KINDS[el.name], rot: el.attrs.rot?.trim().toLowerCase(),
    start: point(el, 'Start'), end: point(el, 'End'), center: point(el, 'Center'), pi: point(el, 'PI'),
    length: measure(el.attrs.length), station: measure(el.attrs.staStart),
    radii: [el.attrs.radius, el.attrs.radiusStart, el.attrs.radiusEnd].map(measure).filter((m) => m && m.value > 0),
  }));
  if (source.some((e) => !e.start || !e.end || [e.start, e.end, e.center, e.pi].some((p) => p && (!p.x || !p.y)))) return null;
  const origin = measure(staStart), total = measure(length);
  const shifts = new Map();
  for (const [piIndex, sourceIndex] of lineJoinPIs ?? []) {
    const a = source[sourceIndex].end, b = source[sourceIndex + 1].start;
    if (a.x.value === b.x.value && a.y.value === b.y.value) continue;
    const x = intersectCoordGeomAxis(a.x, b.x), y = intersectCoordGeomAxis(a.y, b.y);
    if (x && y) shifts.set(piIndex, { x: x.value - localPis[piIndex].x, y: y.value - localPis[piIndex].y });
  }
  const variables = sharedLineRepair ? [...shifts.keys()].flatMap((i) => [[i, 'x'], [i, 'y']])
    : [...alternatives.keys()].flatMap((i) =>
      ['x', 'y', 'r', 'ls1', 'ls2'].filter((key) => key === 'x' || key === 'y' || pis[i][key] > 0).map((key) => [i, key]));
  // A repaired pair may need to move its common point for the proof. For longer or mixed
  // alignments, check the original reconstruction and the shared cell centers directly.
  const searchJoin = sharedLineRepair && els.length === 2;
  const last = pis.length - 1;
  variables.push([0, 'x'], [0, 'y'], [last, 'x'], [last, 'y']);
  const stationIndex = variables.length;
  const build = (offsets) => {
    const trial = localPis.map((p) => ({ ...p }));
    variables.forEach(([i, key], k) => { trial[i][key] += offsets[k]; });
    const station = start + (offsets[stationIndex] ?? 0);
    return { pis: trial, geo: buildAlignment({ pis: trial, start: station }) };
  };
  const assessSource = (offsets) => {
    const { geo } = build(offsets);
    if (!geo.ok || !Number.isFinite(geo.end) || geo.elements.length !== source.length) return { score: Infinity, offsets };
    const deltas = [];
    const record = (m, v) => { if (m) deltas.push((v - m.value) / m.rounding); };
    const xy = (p, q) => { if (p) { record(p.x, q?.x); record(p.y, q?.y); } };
    record(origin, geo.start);
    record(total, geo.length);
    for (const [i, e] of source.entries()) {
      const g = geo.elements[i];
      if (e.kind !== g.type || (g.type !== 'line' && e.rot && e.rot !== (g.ccw ? 'ccw' : 'cw'))) return { score: Infinity, offsets };
      xy(e.start, g.p0); xy(e.end, g.p1); xy(e.center, g.c); xy(e.pi, g.pi);
      record(e.station, g.sta); record(e.length, g.len);
      for (const radius of e.radii) record(radius, g.r);
    }
    const score = deltas.reduce((worst, error) => Math.max(worst, Math.abs(error)), 0);
    return { score: Number.isFinite(score) ? score : Infinity, deltas, offsets };
  };
  const assessSeed = (offsets) => {
    if (origin) offsets.push(0);
    return assessSource(offsets);
  };
  const seeds = (sharedLineRepair ? [-1] : [-1, 0, 1, 2]).map((kind) => {
    const offsets = variables.map(([i, key]) => {
      const guide = (key === 'x' || key === 'y') && alternatives.get(i)?.[kind];
      return guide ? guide[key] - pis[i][key] : 0;
    });
    return assessSeed(offsets);
  });
  if (shifts.size) seeds.push(assessSeed(variables.map(([i, axis]) => shifts.get(i)?.[axis] ?? 0)));
  // Translation preserves both lengths when the cells touch at their rounding limits.
  const translation = searchJoin && shifts.get(1);
  if (translation) seeds.push(assessSeed(variables.map(([, axis]) => translation[axis])));
  const seed = seeds.reduce((a, b) => a.score < b.score ? a : b);
  const sourceFit = sharedLineRepair && !searchJoin ? seed : refineSourceCells(assessSource, seed);
  if (!(sourceFit.score <= 1)) return null;

  if (sharedLineRepair) {
    // The witness validates the declarations. Save the original bounded snap and printed anchors.
    const geo = buildAlignment({ pis, start });
    return coordGeomResidual(els, geo, pt, length, bound, standalone) <= bound ? { pis, geo } : null;
  }

  // Restore the printed anchors while retaining the validated radii and spiral lengths.
  const witness = build(sourceFit.offsets);
  const fittedPis = witness.pis.map((p) => ({ ...p, x: p.x + anchor.x, y: p.y + anchor.y }));
  const anchored = [pis[0], ...fittedPis.slice(1, last), pis[last]];
  const endpointShift = Math.max(...[0, last].map((i) => Math.hypot(fittedPis[i].x - pis[i].x, fittedPis[i].y - pis[i].y)));
  const fittedGeo = buildAlignment({ pis: fittedPis, start: witness.geo.start });
  const sourceError = coordGeomResidual(els, fittedGeo, pt, length, bound, standalone, undefined, measure);
  if (!Number.isFinite(sourceError)) return null;
  const fitScale = Math.max(bound, sourceError, endpointShift);
  const guides = new Map([...alternatives].map(([i, fits]) => [i, fits.map((p) => p && { ...anchored[i], x: p.x, y: p.y })]));
  const assessAnchors = (trial) => {
    const geo = buildAlignment({ pis: trial, start: witness.geo.start });
    const observations = [];
    const residual = coordGeomResidual(els, geo, pt, length, bound, standalone, observations, measure);
    return { pis: trial, geo, residual, observations };
  };
  // A shallow curve can amplify the anchor shift. Rebuild the proven shape with just the
  // anchors replaced to measure that effect, then minimize it within the physical ceiling.
  const direct = assessAnchors(anchored);
  const anchorEffect = Number.isFinite(direct.residual) ? direct.residual : 0;
  const searchScale = Math.max(fitScale, Math.min(anchorEffect, physicalLimit));
  const result = guides.size ? refineCoordGeom(anchored, guides, assessAnchors, fitScale, searchScale) : direct;
  if (!(result.residual <= Math.min(Math.max(8 * fitScale, anchorEffect), physicalLimit))) return null;
  const geo = buildAlignment({ pis: result.pis, start });
  return geo.ok && Number.isFinite(geo.end) ? { pis: result.pis, geo } : null;
}

// Linearize the normalized field errors, then project onto the most violated rounding-cell
// constraint. Only a subsequent rebuild with every observed field inside its cell can succeed.
function refineSourceCells(assess, best) {
  if (!Number.isFinite(best.score) || !best.offsets.length) return best;
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const step = 1e-4;
  for (let pass = 0; pass < 4 && best.score > 1; pass++) {
    const { offsets, deltas } = best;
    const columns = offsets.map((_, i) => {
      const plus = offsets.slice(), minus = offsets.slice();
      plus[i] += step; minus[i] -= step;
      const a = assess(plus).deltas, b = assess(minus).deltas;
      return a && b ? a.map((v, j) => (v - b[j]) / (2 * step)) : [];
    });
    if (columns.some((col) => col.length !== deltas.length || col.some((v) => !Number.isFinite(v)))) break;
    const size = columns.length;
    const system = columns.map((col, i) => [...columns.map((other) => dot(col, other)),
      ...columns.map((_, j) => Number(i === j)), -dot(col, deltas)]);
    if (!solveCoordGeomFit(system)) break;
    if (pass === 0) {
      for (const fraction of [1, .5, .25, .125]) {
        const trial = assess(offsets.map((v, i) => v + fraction * system[i].at(-1)));
        if (trial.score < best.score) best = trial;
      }
      continue;
    }

    // Scale projection directions with the least-squares metric so that constraints
    // on near-parallel tangents and radii can make progress together.
    const inverse = system.map((row) => row.slice(size, 2 * size));
    const rows = deltas.map((_, i) => columns.map((col) => col[i]));
    const directions = rows.map((row) => {
      const vector = inverse.map((col) => dot(col, row));
      const scale = dot(row, vector);
      return scale > 0 ? vector.map((v) => v / scale) : null;
    });
    const change = offsets.map(() => 0), linear = deltas.slice();
    for (let sweep = 0; sweep < 450; sweep++) {
      const index = linear.reduce((worst, v, i) => Math.abs(v) > Math.abs(linear[worst]) ? i : worst, 0);
      const error = linear[index], direction = directions[index];
      if (Math.abs(error) <= .997 || !direction) break;
      // Over-relax the projection to converge on shallow curves, then check the real model.
      const amount = 1.6 * (Math.sign(error) * .996 - error);
      direction.forEach((v, i) => { change[i] += amount * v; });
      rows.forEach((row, i) => { linear[i] += amount * dot(row, direction); });
    }
    const trial = assess(offsets.map((v, i) => v + change[i]));
    if (!(trial.score < best.score)) break;
    best = trial;
  }
  return best;
}

function solveCoordGeomFit(system) {
  for (let i = 0; i < system.length; i++) {
    let pivot = i;
    for (let j = i + 1; j < system.length; j++) if (Math.abs(system[j][i]) > Math.abs(system[pivot][i])) pivot = j;
    [system[i], system[pivot]] = [system[pivot], system[i]];
    const row = system[i], scale = row[i];
    if (!(Math.abs(scale) > 1e-12)) return false;
    for (let k = i; k < row.length; k++) row[k] /= scale;
    for (const [j, target] of system.entries()) if (j !== i) {
      const factor = target[i];
      for (let k = i; k < target.length; k++) target[k] -= factor * row[k];
    }
  }
  return true;
}

/** Derive alternative PIs for a supported arc flanked by straight lines. The outer source endpoints stay fixed. */
function coordGeomFits(cv, rec, left, right, pt, meet) {
  if (!cv || left?.name !== 'Line' || right?.name !== 'Line') return [];
  const a = pt(left, 'Start'), b = pt(left, 'End'), c = pt(right, 'Start'), d = pt(right, 'End');
  if (!a || !b || !c || !d || (a.x === b.x && a.y === b.y) || (c.x === d.x && c.y === d.y)) return [];
  const angle = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
  const direction = (h) => ({ x: Math.cos(h), y: Math.sin(h) });
  const fit = (entry, exit) => meet(a, direction(entry), d, direction(exit));
  const fits = [fit(angle(a, b), angle(c, d))];

  const center = pt(cv, 'Center'), rot = cv.attrs.rot?.trim().toLowerCase();
  if (!center || !(rec.r > 0) || (rot !== 'cw' && rot !== 'ccw')) return fits;
  const sign = rot === 'cw' ? -1 : 1;
  const r = rec.r, entry = spiralConstants(r, rec.ls1, rec.tr), exit = spiralConstants(r, rec.ls2, rec.tr);
  const arcStart = pt(cv, 'Start'), arcEnd = pt(cv, 'End');
  // The arc radii give the headings at its joins. Unwind the adjacent spiral turns for the outer tangents.
  fits.push(arcStart && arcEnd ? fit(angle(center, arcStart) + sign * (Math.PI / 2 - entry.th),
    angle(center, arcEnd) + sign * (Math.PI / 2 + exit.th)) : null);

  const length = coordGeomMeasure(cv.attrs.length);
  const turn = sign * (length / r + entry.th + exit.th);
  if (!(length > 0 && Math.abs(turn) < Math.PI)) return fits;
  // The arc centre is a radius plus spiral shift from each tangent. Weight the two heading estimates by
  // their squared lever arms, keeping the total turn implied by the declared arc length and the spirals.
  const tangent = (p, offset, back) => {
    const dist = Math.hypot(center.x - p.x, center.y - p.y);
    const along = Math.sqrt((dist - Math.abs(offset)) * (dist + Math.abs(offset)));
    return { heading: angle(p, center) - Math.atan2(offset, back ? -along : along), weight: along ** 2 };
  };
  const inTangent = tangent(a, sign * (r + entry.p), false);
  const outTangent = tangent(d, sign * (r + exit.p), true);
  const correction = outTangent.heading - turn - inTangent.heading;
  const wrap = Math.atan2(Math.sin(correction), Math.cos(correction));
  const heading = inTangent.heading + wrap * outTangent.weight / (inTangent.weight + outTangent.weight);
  fits.push(fit(heading, heading + turn));
  return fits;
}

/**
 * 0.7 D7.35: the PIs of a CoordGeom's elements (Line, Curve, Spiral). A curve with a spiral either side (or one side) becomes one
 * PI with a radius and ls1 / ls2: tangent - spiral - curve - spiral - tangent, the PI being where the first and last tangents meet.
 * null for what is not that shape (a spiral between two curves, a spiral that does not start or end in a straight).
 */
function readCoordGeom(els, pt, alternatives, standalone, lineJoinPIs) {
  const inf = (v) => String(v).trim().toUpperCase() === 'INF' || !Number.isFinite(Number(v)) || Number(v) === 0;
  const isIn = (e) => e.name === 'Spiral' && inf(e.attrs.radiusStart) && !inf(e.attrs.radiusEnd);
  const isOut = (e) => e.name === 'Spiral' && !inf(e.attrs.radiusStart) && inf(e.attrs.radiusEnd);
  const tangent = (p, c, rot) => { const vx = p.x - c.x, vy = p.y - c.y; return rot === 'cw' ? { x: vy, y: -vx } : { x: -vy, y: vx }; };
  const meet = (p1, d1, p2, d2) => {
    const den = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(den) <= 1e-12 * Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y)) return null;
    const a = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den;
    return { x: p1.x + d1.x * a, y: p1.y + d1.y * a };
  };
  if (!els.length) return null;
  const s0 = pt(els[0], 'Start'), last = pt(els.at(-1), 'End');
  if (!s0 || !last) return null;
  const pis = [{ x: s0.x, y: s0.y, r: 0 }];
  let i = 0;
  while (i < els.length) {
    const e = els[i];
    if (e.name === 'Line') {
      const en = pt(e, 'End');
      if (!en) return null;
      if (els[i + 1]?.name === 'Line') {
        lineJoinPIs?.set(pis.length, i);
        pis.push({ x: en.x, y: en.y, r: 0 });
      }
      i++; continue;
    }
    let j = i, sIn = null, cv = null, sOut = null;
    if (e.name === 'Spiral') { if (!isIn(e)) return null; sIn = e; j++; }
    if (els[j]?.name === 'Curve') { cv = els[j]; j++; }
    if (els[j] && isOut(els[j])) { sOut = els[j]; j++; }
    if (!cv && !(sIn && sOut)) return null;   // a lone spiral, or a spiral that does not end in a curve or another spiral
    if (!sIn && !sOut) {
      // a plain curve: its own PI, or where the tangents at its ends meet
      const s = pt(cv, 'Start'), en = pt(cv, 'End'), c = pt(cv, 'Center');
      if (!s || !en) return null;
      let pi = pt(cv, 'PI');
      const r = Number(cv.attrs.radius) || (c ? Math.hypot(s.x - c.x, s.y - c.y) : 0);
      if (!pi && c) pi = tangentsMeet(s, en, c);
      if (!pi || !s || !en) return null;
      pis.push({ x: pi.x, y: pi.y, r });
      if (standalone === i && c && Number(cv.attrs.radius) > 0 && Number.isFinite(r)) {
        // A rounded PI can make the tangent longer than its leg. Fit the minor arc through the fixed ends.
        const rot = cv.attrs.rot?.trim().toLowerCase();
        const dx = last.x - s0.x, dy = last.y - s0.y, chord = Math.hypot(dx, dy);
        if ((rot === 'ccw' || rot === 'cw') && chord > 0 && chord / 2 < r) {
          // Intersect the tangents in the chord frame. A rounded projected centre can move the PI off the arc.
          const half = chord / 2, height = Math.sqrt((r - half) * (r + half));
          const normal = (half / height) / 2, sign = rot === 'ccw' ? 1 : -1;
          const fitAt = (offset) => ({ x: s0.x + (dx / 2 + sign * offset * dy), y: s0.y + (dy / 2 - sign * offset * dx), r });
          const fit = fitAt(normal);
          if (Number.isFinite(fit.x) && Number.isFinite(fit.y)) {
            // A rounded PI can overrun a tangent by a coordinate-scale rounding step. Try just inside the chord fit.
            const scale = Math.max(Math.abs(s0.x), Math.abs(s0.y), Math.abs(last.x), Math.abs(last.y));
            const inward = fitAt(Math.max(0, normal - Number.EPSILON * scale / chord));
            alternatives.set(pis.length - 1, [fit, inward]);
          }
        }
      }
    } else {
      const c = cv ? pt(cv, 'Center') : null, rot = cv?.attrs.rot?.trim().toLowerCase();
      let p1, d1, p2, d2;
      if (sIn) { const s = pt(sIn, 'Start'), pi = pt(sIn, 'PI'); if (!s || !pi) return null; p1 = s; d1 = { x: pi.x - s.x, y: pi.y - s.y }; }
      else { const s = pt(cv, 'Start'); if (!s || !c) return null; p1 = s; d1 = tangent(s, c, rot); }
      if (sOut) { const en = pt(sOut, 'End'), pi = pt(sOut, 'PI'); if (!en || !pi) return null; p2 = en; d2 = { x: en.x - pi.x, y: en.y - pi.y }; }
      else { const en = pt(cv, 'End'); if (!en || !c) return null; p2 = en; d2 = tangent(en, c, rot); }
      const pi = meet(p1, d1, p2, d2);
      const r = Number(cv?.attrs.radius) || Number((sIn || sOut).attrs.radiusEnd) || Number(sOut?.attrs.radiusStart);
      if (!pi || !(r > 0)) return null;
      const rec = { x: pi.x, y: pi.y, r };
      // 0.7.1 71.26: the kind (the first spiral's when the two differ: one PI has one kind); a cubic parabola's length is its curve's
      const tr = SPI_READ[String((sIn || sOut).attrs.spiType || 'clothoid').toLowerCase()] || 'clothoid';
      const lsOf = (e) => { const v = Number(e.attrs.length) || 0; return tr === 'cubic' && v > 0 ? cubicParamFor(r, v) : v; };
      if (sIn) rec.ls1 = lsOf(sIn);
      if (sOut) rec.ls2 = lsOf(sOut);
      if (tr !== 'clothoid') rec.tr = tr;
      pis.push(rec);
    }
    const rec = pis.at(-1);
    const fits = coordGeomFits(cv, rec, els[i - 1], els[j], pt, meet)
      .map((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { ...rec, ...p } : null);
    if (fits.some(Boolean)) alternatives.set(pis.length - 1, fits);
    i = j;
  }
  pis.push({ x: last.x, y: last.y, r: 0 });
  return pis;
}
/** A LandXML Curve (Start, Center, End, rot cw|ccw) → the bulge of the segment from start to end (0 = not an arc). */
function curveBulge(s, c, e, rot) {
  const a0 = Math.atan2(s.y - c.y, s.x - c.x), a1 = Math.atan2(e.y - c.y, e.x - c.x), ccw = rot !== 'cw';
  let sw = ccw ? a1 - a0 : a0 - a1;
  sw = ((sw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  if (sw < 1e-12) return 0;
  return (ccw ? 1 : -1) * Math.tan(sw / 4);
}

/** The point where the tangents at a curve's start and end meet (from its centre). */
function tangentsMeet(s, e, c) {
  const a = { x: -(s.y - c.y), y: s.x - c.x }, b = { x: -(e.y - c.y), y: e.x - c.x };
  const den = a.x * b.y - a.y * b.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((e.x - s.x) * b.y - (e.y - s.y) * b.x) / den;
  return { x: s.x + a.x * t, y: s.y + a.y * t };
}

export function scaleImport(d, k) {
  if (k === 1) return d;
  const p = (q) => (q ? { ...q, x: q.x * k, y: q.y * k, ...(q.z !== undefined && q.z !== null ? { z: q.z * k } : {}) } : q);
  d.points = d.points.map(p);
  for (const s of d.surfaces) { s.pts = s.pts.map(p); s.breaklines = s.breaklines.map((b) => ({ ...b, pts: b.pts.map(p) })); s.boundary = s.boundary && s.boundary.map(p); }
  for (const a of d.alignments) {
    a.start *= k; a.pis = a.pis.map((q) => ({ ...p(q), r: q.r * k, ...(q.ls1 ? { ls1: q.ls1 * k } : {}), ...(q.ls2 ? { ls2: q.ls2 * k } : {}), ...(q.tr ? { tr: q.tr } : {}) }));
    for (const pr of a.profiles) pr.pvis = pr.pvis.map((v) => ({ sta: v.sta * k, z: v.z * k, L: v.L * k }));
    for (const ps of a.surfProfiles) ps.pts = ps.pts.map((v) => ({ sta: v.sta * k, z: v.z * k }));
  }
  for (const f of d.features || []) f.pts = f.pts.map(p);   // bulges are ratios: they stay
  for (const n of d.networks || []) {
    n.structures = n.structures.map((x) => ({ ...x, x: x.x * k, y: x.y * k, rim: x.rim === null ? null : x.rim * k, sumpDepth: x.sumpDepth * k }));
    n.pipes = n.pipes.map((p) => ({ ...p, invUp: p.invUp === null ? null : p.invUp * k, invDn: p.invDn === null ? null : p.invDn * k }));
  }
  return d;
}
