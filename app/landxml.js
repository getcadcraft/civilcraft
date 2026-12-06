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
import { cubicParamFor, buildAlignment, spiralAt } from './alignment.js';   // 0.7.1 71.26: rail transitions in and out; CV.1: the curves' stations for a Cant read back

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
    const rad = (k) => (Math.abs(k) < 1e-12 ? 'INF' : num(1 / Math.abs(k)));
    const ux = Math.cos(a.dir), uy = Math.sin(a.dir), vx = Math.cos(b.dir), vy = Math.sin(b.dir), den = ux * vy - uy * vx, dx = b.x - a.x, dy = b.y - a.y;
    const t1 = Math.abs(den) > 1e-12 ? (dx * vy - dy * vx) / den : Math.hypot(dx, dy) / 2, pi = { x: a.x + ux * t1, y: a.y + uy * t1 }, t2 = Math.hypot(b.x - pi.x, b.y - pi.y);
    const lx = dx * ux + dy * uy, ly = -(dx * uy - dy * ux) * sgn;
    const c = Math.abs(kb - ka) > 1e-15 ? Math.sqrt(Math.abs((s1 - s0) / (kb - ka))) : 0;
    return `        <Spiral rot="${sgn > 0 ? 'ccw' : 'cw'}" spiType="clothoid" length="${num(s1 - s0)}" radiusStart="${rad(ka)}" radiusEnd="${rad(kb)}" staStart="${num(e.sta + s0)}" theta="${num(Math.abs(turn) * 180 / Math.PI, 8)}" totalX="${num(lx)}" totalY="${num(ly)}" tanLong="${num(Math.max(t1, t2))}" tanShort="${num(Math.min(t1, t2))}"${c > 0 ? ` constant="${num(c)}"` : ''}>` +
      `<Start>${ne(a)}</Start><PI>${ne(pi)}</PI><End>${ne(b)}</End></Spiral>`;
  });
}
const AN = (x) => { x %= 2 * Math.PI; if (x <= -Math.PI) x += 2 * Math.PI; if (x > Math.PI) x -= 2 * Math.PI; return x; };
const ne = (p, d) => num(p.y, d) + ' ' + num(p.x, d);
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
      L.push(`    <Alignment name="${esc(a.name)}" length="${num(al.length)}" staStart="${num(al.start)}">`);
      L.push('      <CoordGeom>');
      for (const e of al.elements) {
        if (e.type === 'line') {
          L.push(`        <Line staStart="${num(e.sta)}" length="${num(e.len)}"><Start>${ne(e.p0)}</Start><End>${ne(e.p1)}</End></Line>`);
        } else if (e.type === 'spiral' && e.io === 'cs') {
          // 0.11 SU.1944: a spiral between two curves. Same way: ONE Spiral with both radii. Reverse: LandXML's Spiral has one rotation, so it
          // is written as two (radius → INF, INF → radius) cut where the curvature is zero; the two lengths add up to the spiral's.
          for (const x of csSpirals(e)) L.push(x);
        } else if (e.type === 'spiral') {
          // 0.7 D7.35: a clothoid. Radius INF at the straight end; theta in decimal degrees like Curve's delta; PI = where the end tangents meet
          const inn = e.io === 'in';
          L.push(`        <Spiral rot="${e.ccw ? 'ccw' : 'cw'}" spiType="${SPI_TYPES[e.tr] || 'clothoid'}" length="${num(e.len)}" radiusStart="${inn ? 'INF' : num(e.r)}" radiusEnd="${inn ? num(e.r) : 'INF'}" staStart="${num(e.sta)}" theta="${num(e.theta * 180 / Math.PI, 8)}" totalX="${num(e.Xc)}" totalY="${num(e.Yc)}" tanLong="${num(e.tanLong)}" tanShort="${num(e.tanShort)}"${!e.tr || e.tr === 'clothoid' ? ` constant="${num(Math.sqrt(e.r * e.Ls))}"` : ''}>` +
            `<Start>${ne(e.p0)}</Start><PI>${ne(e.pi)}</PI><End>${ne(e.p1)}</End></Spiral>`);
        } else {
          L.push(`        <Curve rot="${e.ccw ? 'ccw' : 'cw'}" crvType="arc" radius="${num(e.r)}" length="${num(e.len)}" staStart="${num(e.sta)}" chord="${num(e.chord)}" delta="${num(e.delta * 180 / Math.PI, 8)}" tangent="${num(e.T)}" external="${num(e.E)}" midOrd="${num(e.M)}">` +
            `<Start>${ne(e.p0)}</Start><Center>${ne(e.c)}</Center><End>${ne(e.p1)}</End><PI>${ne(e.pi)}</PI></Curve>`);
        }
      }
      L.push('      </CoordGeom>');
      if (a.cant?.plan) { const cx = cantXml({ name: a.name, plan: a.cant.plan, rail: a.cant.rail, units, speed: a.cant.speed, alignment: al }); if (cx) L.push(cx); }   // CV.1 2026-11-12: a railway's cant (the schema's place: after CoordGeom)
      const eg = a.eg, fg = a.profile;
      if ((eg && eg.pts?.length) || fg?.profile?.pvis?.length) {
        L.push(`      <Profile name="${esc(a.name)}">`);
        if (eg && eg.pts?.length) {
          // runs of stations with elevations (gaps where the alignment leaves the surface start a new list)
          const runs = [];
          let cur = [];
          for (const p of eg.pts) { if (p.z === null) { if (cur.length) runs.push(cur); cur = []; } else cur.push(p); }
          if (cur.length) runs.push(cur);
          for (const r of runs) if (r.length >= 2) L.push(`        <ProfSurf name="${esc(eg.name)}"><PntList2D>${r.map((p) => num(p.sta, 4) + ' ' + num(p.z, 4)).join(' ')}</PntList2D></ProfSurf>`);
        }
        if (fg?.profile?.pvis?.length) {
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
      for (const f of faces) L.push(`          <F>${f[0] + 1} ${f[1] + 1} ${f[2] + 1}</F>`);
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
  const notes = [];
  const note = (m) => { if (!notes.includes(m)) notes.push(m); };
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
      const at = (k) => { if (pend.length) ensureMap(); return id.has(k) ? id.get(k) : -1; };
      for (const fs of kids(def, 'Faces')) {
        const b = blockOf(fs);
        if (b && b.resolved && only && !others && cut.blocks[b.against] === only) { hidden += b.hidden; const r = b.resolved; for (let k = 0; k < r.length; k += 3) rec.faces.push([r[k], r[k + 1], r[k + 2]]); continue; }
        if (b) { hidden += b.hidden; const w = b.faces; for (let k = 0; k < w.length; k += 3) rec.faces.push([at(w[k]), at(w[k + 1]), at(w[k + 2])]); continue; }
        for (const f of kids(fs, 'F')) {
          if (f.attrs.i === '1') { hidden++; continue; }
          const ids = textOf(f).split(/\s+/);
          if (ids.length < 3) continue;
          rec.faces.push(ids.slice(0, 3).map(at));
        }
      }
      if (hidden) note(t('lx.faces.hidden', { n: hidden }));
    }
    if (!rec.faces.length && !rec.breaklines.length) { note(t('lx.surf.nofaces', { name: rec.name })); continue; }
    out.surfaces.push(rec);
  }

  // alignments
  for (const as of kids(root, 'Alignments')) for (const a of kids(as, 'Alignment')) {
    const name = a.attrs.name || t('scene.al.default');
    const cg = kid(a, 'CoordGeom');
    if (!cg) { note(t('lx.al.nogeom', { name })); continue; }
    const els = cg.children.filter((c) => ['Line', 'Curve', 'Spiral', 'IrregularLine', 'Chain'].includes(c.name));
    if (els.some((e) => e.name !== 'Line' && e.name !== 'Curve' && e.name !== 'Spiral')) { note(t('lx.al.spirals', { name })); continue; }
    const odd = els.find((e) => e.name === 'Spiral' && !SPI_READ[String(e.attrs.spiType || 'clothoid').toLowerCase()]);   // 0.7.1 71.26: rail kinds read too
    if (odd) { note(t('lx.al.spitype', { name, type: odd.attrs.spiType })); continue; }
    const pt = (el, tag) => { const v = nums(textOf(kid(el, tag))); return v.length >= 2 ? { x: v[1], y: v[0] } : null; };
    // 0.13 GH.26: an element must start where the one before it ends. The PI list below is built from the end points, so a gap would be closed
    // silently and the alignment would change shape. A gap over 0.02 m (twice what a file written to the centimetre can disagree by) refuses the alignment, says where,
    // and the other alignments of the file still come in.
    const gap = coordGeomGap(els, pt, 0.02 / (METRES_PER[out.linearUnit] > 0 ? METRES_PER[out.linearUnit] : (out.units === 'ft' ? 0.3048 : 1)));
    if (gap) { note(t('lx.al.gap', { name, n: gap.n, at: gap.at.x.toFixed(3) + ', ' + gap.at.y.toFixed(3), gap: gap.d.toFixed(3), unit: out.units === 'm' ? 'm' : 'ft' })); continue; }
    const pis = readCoordGeom(els, pt);
    if (!pis || pis.length < 2) { note(t('lx.al.unread', { name })); continue; }
    const start = Number(a.attrs.staStart) || 0;
    const rec = { name, start, pis, profiles: [], surfProfiles: [] };
    // CV.1 2026-11-12: a railway's <Cant>: the gauge (→ mm), the pivot, the speed, and each curve's applied cant (the largest CantStation on it) on its PI
    const cantEl = kid(a, 'Cant');
    if (cantEl) {
      const metric = out.units !== 'ft', g = Number(cantEl.attrs.gauge), gmm = Number.isFinite(g) && g > 0 ? Math.round((metric ? g : g * (1200 / 3937)) * 1000) : null;
      const sp = kids(cantEl, 'SpeedStation').map((x) => Number(x.attrs.speed)).filter((v) => v > 0);
      rec.cant = { gauge: gmm, pivot: String(cantEl.attrs.rotationPoint || '').toLowerCase() === 'center' ? 'centre' : 'low', speed: sp.length ? Math.max(...sp) : null, speedUnit: metric ? 'km/h' : 'mph' };
      const stations = kids(cantEl, 'CantStation').map((x) => ({ sta: Number(x.attrs.station), e: Number(x.attrs.appliedCant) * (metric ? 1 : 25.4) * (String(x.attrs.adverse) === 'true' ? -1 : 1) })).filter((x) => Number.isFinite(x.sta) && Number.isFinite(x.e));
      const built = buildAlignment({ pis, start });
      if (built.ok) for (const c of built.curves) {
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

/**
 * 0.7 D7.35: the PIs of a CoordGeom's elements (Line, Curve, Spiral). A curve with a spiral either side (or one side) becomes one
 * PI with a radius and ls1 / ls2: tangent - spiral - curve - spiral - tangent, the PI being where the first and last tangents meet.
 * null for what is not that shape (a spiral between two curves, a spiral that does not start or end in a straight).
 */
function readCoordGeom(els, pt) {
  const inf = (v) => String(v).trim().toUpperCase() === 'INF' || !Number.isFinite(Number(v)) || Number(v) === 0;
  const isIn = (e) => e.name === 'Spiral' && inf(e.attrs.radiusStart) && !inf(e.attrs.radiusEnd);
  const isOut = (e) => e.name === 'Spiral' && !inf(e.attrs.radiusStart) && inf(e.attrs.radiusEnd);
  const tangent = (p, c, rot) => { const vx = p.x - c.x, vy = p.y - c.y; return rot === 'cw' ? { x: vy, y: -vx } : { x: -vy, y: vx }; };
  const meet = (p1, d1, p2, d2) => {
    const den = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(den) < 1e-12 * Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y)) return null;
    const a = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den;
    return { x: p1.x + d1.x * a, y: p1.y + d1.y * a };
  };
  const s0 = pt(els[0], 'Start');
  if (!s0) return null;
  const pis = [{ x: s0.x, y: s0.y, r: 0 }];
  let i = 0;
  while (i < els.length) {
    const e = els[i];
    if (e.name === 'Line') {
      const en = pt(e, 'End');
      if (!en) return null;
      if (els[i + 1]?.name === 'Line') pis.push({ x: en.x, y: en.y, r: 0 });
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
    } else {
      const c = cv ? pt(cv, 'Center') : null, rot = cv ? cv.attrs.rot : null;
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
    i = j;
  }
  const last = pt(els[els.length - 1], 'End');
  if (!last) return null;
  pis.push({ x: last.x, y: last.y, r: 0 });
  return pis;
}
/** GH.26: the first element whose Start is further than `tol` (file units) from the End of the element before it: { n (1-based), d (the gap), at (the earlier End: x east, y north) } | null. */
function coordGeomGap(els, pt, tol) {
  for (let k = 1; k < els.length; k++) {
    const e = pt(els[k - 1], 'End'), s = pt(els[k], 'Start');
    if (!e || !s) continue;
    const d = Math.hypot(s.x - e.x, s.y - e.y);
    if (d > tol) return { n: k + 1, d, at: e };
  }
  return null;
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
