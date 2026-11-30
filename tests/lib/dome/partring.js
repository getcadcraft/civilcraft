/* SPDX-License-Identifier: Apache-2.0 */
/**
 * partring.js: a PARTIAL ring-shaped dome (0.12.1 DOME.13, lane partial-torus). Host-free; millimetres.
 *
 * A ring (torus, geometry.js) whose tube sweeps only part of a turn: `torusOpen` degrees are left open, the middle of the opening points along `torusOpenAz`.
 * The tube runs counter-clockwise from t0 = az + open / 2 to t1 = t0 + sweep (sweep = 360 deg - open). Its layers are the full ring's pieces turned through the swept part
 * only (revolved pieces with a0 = t0 and a1 = t1). The two ends are closed by `torusEnds`:
 *   'dome'  half a dome of the tube's own section: the tube's half arch (crown circle to springline, in the tube's own coordinates r' = r - R0) is a meridian; it is turned
 *           180 degrees about the vertical axis through the end of the centre line (`at`), facing along the tube's tangent. The shell is smooth where the tube meets it
 *           (both are the same half ellipse, the end's axis is the crown circle's own point).
 *   'wall'  a flat end wall, thickness = the shell's base thickness T, with foam and membrane plates outside it (group `entries`, as an entry's front wall has). The wall is
 *           one of BimCraft's own straight walls (`native: 'wall'`): a rectangle up to a height, with the rest of the section (the arch above it and any slivers beside it) as
 *           meshes. Metrics treat the wall by turning the tube's inside through T / R0 less at each end, which is exact: the inside of the tube is symmetric about its centre
 *           line so the wedge of angle T / R0 has the volume T x section area (Pappus).
 *   'open'  nothing: a covered walkway.
 * Openings are on the outer face or, with `face: 'inner'`, on the courtyard face (radial sides, flat heads: the revolved path's own openings). A full ring (torusOpen 0) with
 * an inner opening comes through here too, with no ends; a full ring with outer openings only keeps build.js constructTorus, bit for bit.
 * The end domes' half sections are the SAME curves as the tube's outer half, so every closed form follows from the full ring's: tube = sweep x the ring's figure, the two ends =
 * one whole body of revolution about the end axis (tests in bin/test-dome-partring.mjs).
 */
import { meridian, thicknessAt, offsetCurve, revolvedVolume, revolvedArea, clipZ, radiusAt } from './geometry.js';
import { buildFloors } from './floors.js';
import { atLevel } from './model.js';
import { lengthText } from './units.js';
import { profile, prismMesh, fillerElement, FILL_START } from './openings.js';   // 0.12 DOME.34: a door or window in an end wall
import { archFill, isArch, archRelief, frameBand } from './ringarch.js';   // 0.12 DOME.34 (ring2): arched heads on a ring's openings
import { porchAsked, porchFigures, endArches, archStations, loftArch, archFaceArea, wallProfile } from './porch.js';   // 0.12 DOME.16: the covered porch

const TAU = 2 * Math.PI, FINE = 512;
const FRAMING = '#c9a06a';   // 0.12 DOME.16: a porch's framed wall is not concrete, and is drawn in its own colour
const lift = (pts, dz) => pts.map(([r, z]) => [r, z + dz]);
const mod = (x, m) => ((x % m) + m) % m;
const polyArea = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(s) / 2; };

const meshVolume = (mm) => {
  const P = mm.positions, I = mm.indices;
  let v = 0;
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i], I[i + 1], I[i + 2]].map((q) => [P[3 * q], P[3 * q + 1], P[3 * q + 2]]);
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return Math.abs(v);
};

/** The angles of a partial ring: { t0, t1, sweep } in radians (a full ring: 0, TAU, TAU). */
export function partAngles(d) {
  if (!(d.torusOpen > 0)) return { t0: 0, t1: TAU, sweep: TAU };
  const t0 = ((d.torusOpenAz + d.torusOpen / 2) * Math.PI) / 180, sweep = TAU - (d.torusOpen * Math.PI) / 180;
  return { t0, t1: t0 + sweep, sweep };
}

/** The sectors of one face between the angles lo and hi, the openings (absolute angles inside lo..hi) in order with the solid wall between them. */
function rangeSectors(kept, lo, hi) {
  const list = kept.slice().sort((p, q) => p.a0 - q.a0), out = [];
  let pos = lo;
  for (const o of list) {
    if (o.a0 > pos + 1e-9) out.push({ a0: pos, a1: o.a0, opening: null, frame: null });
    out.push({ a0: o.a0, a1: o.a1, opening: o, frame: null });
    pos = o.a1;
  }
  if (hi > pos + 1e-9) out.push({ a0: pos, a1: hi, opening: null, frame: null });
  return out;
}

/** A closed mesh of a convex 2D section [[u, z]…] pushed from plane L0 to L1 along the end's outward tangent e; u runs along n. Outward wound. */
function convexPrism(poly, L0, L1, f) {
  const k = poly.length, positions = [], indices = [];
  for (const L of [L0, L1]) for (const [u, z] of poly) positions.push(f.cx + u * f.nx + L * f.ex, f.cy + u * f.ny + L * f.ey, z);
  const tri = (a, b, c) => indices.push(a, b, c);
  for (let i = 1; i + 1 < k; i++) { tri(0, i, i + 1); tri(k, k + i + 1, k + i); }
  for (let i = 0; i < k; i++) { const j = (i + 1) % k; tri(j, i, k + i); tri(j, k + i, k + j); }
  let vol = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]].map((q) => [positions[3 * q], positions[3 * q + 1], positions[3 * q + 2]]);
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  if (vol < 0) for (let i = 0; i < indices.length; i += 3) { const t = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = t; }
  return { positions, indices, volume: Math.abs(vol) };
}

/**
 * The openings of a partial ring (or of a full ring with openings on its courtyard face) that fit, each with its angles and its face: { kept, problems }. In a partial ring the angles are
 * absolute and lie between the tube's two ends (t0 and t1); an opening across the opening of the ring, or closer to an end than the end allows (a flat wall takes 1.5 x its thickness), is left out.
 */
export function placePartOpenings(d, m, porches = []) {
  const a = d.diameter / 2, R0 = m.rcirc, hs = d.stem, tf = d.foam, T = d.shell + d.thicken, problems = [];
  const part = d.torusOpen > 0, ends = part ? d.torusEnds : 'none', { t0, sweep } = partAngles(d);
  const full = offsetCurve(m, 0, FINE), formO = lift(full.slice(0, FINE / 2 + 1), hs), top = hs + d.height - tf - d.shell - 100;
  const fit = [], marg = ends === 'wall' ? (1.5 * T) / R0 : 0;
  d.openings.forEach((o0, i) => {
    if (o0.end === 1 || o0.end === 2) return;   // 0.12 DOME.34: an opening in an end wall, built with the wall (constructPartRing)
    const lev = atLevel(d, o0, i + 1); problems.push(...lev.problems);   // 0.12 DOME.26: on a floor
    const o = lev.o; if (!o) return;
    const inner = o.face === 'inner', head = o.sill + o.height, rO = o.sill < hs ? a : radiusAt(formO, o.sill), rRef = inner ? 2 * R0 - rO : rO;
    if (head > top) { problems.push({ code: 'opening.high', vars: { n: i + 1, head: Math.round(head), top: Math.round(top) } }); return; }
    if (o.width / 2 > rRef * 0.9) { problems.push({ code: 'opening.wide', vars: { n: i + 1 } }); return; }
    const half = Math.asin(o.width / 2 / rRef);
    let c = (o.az * Math.PI) / 180;
    if (part) {
      const dl = mod(c - t0, TAU);
      if (dl - half < marg + 1e-9 || dl + half > sweep - marg - 1e-9) { problems.push({ code: 'opening.partend', vars: { n: i + 1 } }); return; }
      // 0.12 DOME.16: nothing is cut where a porch's framed wall meets the tube wall
      if (porches.some((q) => { const x = q.side === 'start' ? dl : sweep - dl; return x + half > q.wallFrom - 1e-9 && x - half < q.wallTo + 1e-9; })) { problems.push({ code: 'opening.porchwall', vars: { n: i + 1 } }); return; }
      c = t0 + dl;
    }
    fit.push({ ...o, n: i + 1, half, a0: c - half, a1: c + half, head, rRef, face: inner ? 'inner' : 'outer', ...(typeof o.head === 'string' ? { headKind: o.head } : {}) });
  });
  fit.sort((p, q) => p.a0 - q.a0);
  const kept = [];
  for (const o of fit) {
    const hit = kept.some((k) => k.face === o.face && Math.abs((((o.a0 + o.a1) / 2 - (k.a0 + k.a1) / 2) % TAU + TAU + Math.PI) % TAU - Math.PI) < o.half + k.half + 1e-9);
    if (hit) problems.push({ code: 'opening.overlap', vars: { n: o.n } }); else kept.push(o);
  }
  return { kept, problems };
}

export function constructPartRing(d, n, H) {
  const { el, rect, between, sectors, COLORS } = H;
  const m = meridian(d), a = d.diameter / 2, A = m.A, R0 = m.rcirc, hs = d.stem, tf = d.foam, tm = d.membrane, tb = d.shell + d.thicken, h = n / 2, ai = a - 2 * A;
  const part = d.torusOpen > 0, ends = part ? d.torusEnds : 'none';
  const { t0, t1, sweep } = partAngles(d);
  const T = tb, dW = ends === 'wall' ? T / R0 : 0, sw = sweep - 2 * dW;   // sw = the sweep of the inside (the wall takes T at each end)
  const tAt = (z) => thicknessAt(d, z);
  const form = offsetCurve(m, 0, n), concOut = offsetCurve(m, tf, n), concIn = offsetCurve(m, (z) => tf + tAt(z), n), mem = offsetCurve(m, -tm, n);
  const outerOf = (c) => c.slice(0, h + 1), innerOf = (c) => c.slice(h);
  const band = (outer, inner) => lift(clipZ([...outer, ...inner.slice().reverse()], 0, 'above'), hs);
  const problems = [];
  const frw = d.frameExtra > 0 && d.frameWidth > 0 ? d.frameWidth : 0, fe = frw > 0 ? d.frameExtra : 0;   // 0.12 DOME.34 (ring2): frames on the openings
  const concThick = fe > 0 ? offsetCurve(m, (z) => tf + tAt(z) + fe, n) : null;
  // ---- 0.12 DOME.16: the porches asked for, with their figures (porch.js); an end whose porch does not fit stays an interior end and says why
  const asked = porchAsked(d), nAsked = asked.filter(Boolean).length;
  const pFig = nAsked ? porchFigures(d, { A, R0, sweep, crownIn: hs + d.height - tf - d.shell, n: nAsked }) : null;
  if (pFig) problems.push(...pFig.problems);
  const porchOn = pFig && pFig.ok ? asked : [false, false];
  const porchSpans = porchOn.map((on, i) => (on ? { side: i ? 'end' : 'start', wallFrom: pFig.back / R0, wallTo: (pFig.back + pFig.wall) / R0 } : null)).filter(Boolean);
  // ---- the openings, each on its face
  const pk = placePartOpenings(d, m, porchSpans); problems.push(...pk.problems);
  const kept = pk.kept;
  const keptO = kept.filter((o) => o.face === 'outer'), keptI = kept.filter((o) => o.face === 'inner');
  const secsO = part ? rangeSectors(keptO, t0, t1) : sectors(keptO, 0), secsI = part ? rangeSectors(keptI, t0, t1) : sectors(keptI, 0);

  const E = [];
  // where the concrete meets the floor, at the outer wall and at the inner wall (as constructTorus)
  const rOut = hs > 0 ? a - tf : concOut[0][0], rIn = hs > 0 ? a - tf - tb : concIn[0][0], rc = (rOut + rIn) / 2;
  const rOut2 = hs > 0 ? ai + tf : concOut[n][0], rIn2 = hs > 0 ? ai + tf + tb : concIn[n][0], rc2 = (rOut2 + rIn2) / 2;
  const fw = d.footingWidth, f0 = Math.max(0, rc - fw / 2), f1 = rc + fw / 2, g0 = Math.max(0, rc2 - fw / 2), g1 = rc2 + fw / 2;
  const x0 = rIn - R0;   // the half width of the inside at the floor
  const shiftP = (p) => p.map(([r, z]) => [Math.abs(r - R0) < 1e-6 ? 0 : r - R0, z]);   // a profile of the tube's outer half in the end's own coordinates
  const endFrames = !part || ends === 'open' ? [] : [
    { at: [R0 * Math.cos(t0), R0 * Math.sin(t0)], a0: t0 - Math.PI, a1: t0, outer: [t0 - Math.PI / 2, t0], inner: [t0 - Math.PI, t0 - Math.PI / 2], theta: t0, side: 'start' },
    { at: [R0 * Math.cos(t1), R0 * Math.sin(t1)], a0: t1, a1: t1 + Math.PI, outer: [t1, t1 + Math.PI / 2], inner: [t1 + Math.PI / 2, t1 + Math.PI], theta: t1, side: 'end' }];
  const domeEnds = ends === 'dome' ? endFrames : [], wallEnds = ends === 'wall' ? endFrames : [];
  endFrames.forEach((fr, i) => { if (porchOn[i]) { fr.porch = true; fr.arches = endArches(fr, pFig); } });
  // the floor INSIDE: how much of the sweep each end takes from it (a flat end wall's thickness, or a porch and its framed wall), and which ends keep their rounded floor inside
  const inCut = [0, 1].map((i) => (porchOn[i] ? (pFig.back + pFig.wall) / R0 : dW)), caps = [0, 1].map((i) => ends === 'dome' && !porchOn[i]);
  const nCap = caps.filter(Boolean).length, capEnds = domeEnds.filter((fr) => !fr.porch), swIn = sweep - inCut[0] - inCut[1];

  /** One layer: parts = [{ prof, secs }] for the tube, endProfs = [prof] (in the tube's outer-half coordinates) for each dome end. */
  const layer = (e, parts, endProfs = [], archCuts = null) => {
    let volume = 0, frameV = 0;
    for (const { prof, secs, thick } of parts) {
      if (prof.length < 3) continue;
      for (const s of secs) {
        const cuts = !s.opening ? [prof] : [s.opening.sill > 0 ? clipZ(prof, s.opening.sill, 'below') : [], clipZ(prof, s.opening.head, 'above')];
        for (const p of cuts) {
          if (p.length < 3) continue;
          const v = revolvedVolume(p, s.a1 - s.a0);
          if (v > 1e-3) { e.pieces.push({ rev: true, profile: p, a0: s.a0, a1: s.a1 }); volume += v; }
        }
        // 0.12 DOME.34 (ring2): an arched or segmental head: the spandrels the flat cut took (ringarch.js)
        if (s.opening && isArch(s.opening)) { const af = archFill(prof, s.opening); if (af) { for (const pc of af.pieces) e.pieces.push(pc); volume += af.volume; } }
        if (frw > 0 && thick && s.opening) { const fb = frameBand(prof, thick, s.opening, frw); if (fb) { for (const pc of fb.pieces) e.pieces.push(pc); volume += fb.volume; frameV += fb.volume; } }
      }
    }
    for (const fr of domeEnds) endProfs.forEach((prof, k) => {
      const p = shiftP(prof);
      if (!fr.porch || !archCuts || !archCuts[k]) { const v = revolvedVolume(p, Math.PI); if (v > 1e-3) { e.pieces.push({ rev: true, profile: p, a0: fr.a0, a1: fr.a1, at: fr.at }); volume += v; } return; }
      // 0.12 DOME.16: the rounded end of a porch: whole pieces between the two arches, and over each arch one closed mesh of what is left above its head
      let pos = fr.a0;
      const whole = (a0, a1) => { if (a1 - a0 < 1e-6) return; const v = revolvedVolume(p, a1 - a0); if (v > 1e-3) { e.pieces.push({ rev: true, profile: p, a0, a1, at: fr.at }); volume += v; } };
      for (const arch of fr.arches) {
        whole(pos, arch.a0);
        const mm = loftArch(fr.at, archCuts[k].outer, archCuts[k].inner, archStations(arch, pFig, A));
        if (mm) { const v = meshVolume(mm); if (v > 1e-3) { e.pieces.push({ mesh: true, positions: mm.positions, indices: mm.indices }); volume += v; } }
        pos = arch.a1;
      }
      whole(pos, fr.a1);
    });
    e.qty.volume = volume;
    if (frameV > 0) e.qty.frame = frameV;
    E.push(e);
    return e;
  };
  const strip = (key, name, lo, hi, c, quarters, extra = [], innerSide = false) => {
    const e = el(key, 'base', 'IFCFOOTING', name, 'concrete', COLORS.footing, { predefined: 'STRIP_FOOTING', props: { WidthMm: fw, DepthMm: d.footingDepth, CentreRadiusMm: c } });
    const prof = rect(lo, hi, -d.footingDepth, 0);
    e.pieces.push({ rev: true, profile: prof, a0: t0, a1: t1 });
    let v = revolvedVolume(prof, sweep);
    const lo2 = innerSide ? Math.max(0, R0 - hi) : Math.max(0, lo - R0), hi2 = innerSide ? R0 - lo : hi - R0, qp = rect(lo2, hi2, -d.footingDepth, 0);   // the inner strip's section, mirrored about the centre line
    for (const q of quarters) { e.pieces.push({ rev: true, profile: qp, a0: q[0], a1: q[1], at: q[2] }); v += revolvedVolume(qp, Math.PI / 2); }
    for (const x of extra) { e.pieces.push(x.piece); v += x.volume; }
    e.qty.volume = v; E.push(e);
  };
  // footings: outer and inner strips over the swept part; a dome end runs the strip round (a quarter turn each side); a wall end has a cross strip under the wall
  const qOut = [], qIn = [], cross = [];
  for (const fr of domeEnds) { qOut.push([fr.outer[0], fr.outer[1], fr.at]); qIn.push([fr.inner[0], fr.inner[1], fr.at]); }
  if (ends === 'wall' && f0 > g1) {
    const cp = rect(g1, f0, -d.footingDepth, 0), ang = Math.min(fw / R0, sweep / 2);
    for (const [x0a, x1a] of [[t0, t0 + ang], [t1 - ang, t1]]) cross.push({ piece: { rev: true, profile: cp, a0: x0a, a1: x1a }, volume: revolvedVolume(cp, ang) });
  }
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  strip('footing', 'Ring beam footing, outer', f0, f1, rc, qOut, cross);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  strip('footingInner', 'Ring beam footing, inner', g0, g1, rc2, qIn, [], true);
  let slabArea = 0;
  if (d.slab > 0 && f0 > g1) {
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const slab = el('slab', 'base', 'IFCSLAB', 'Floor slab', 'concrete', COLORS.slab, { predefined: 'BASESLAB', props: { ThicknessMm: d.slab } });
    const sp = rect(g1, f0, -d.slab, 0);
    slab.pieces.push({ rev: true, profile: sp, a0: t0, a1: t1 });
    let v = revolvedVolume(sp, sweep); slabArea = (sweep / 2) * (f0 * f0 - g1 * g1);
    const dp = rect(0, f0 - R0, -d.slab, 0);
    for (const fr of domeEnds) { slab.pieces.push({ rev: true, profile: dp, a0: fr.a0, a1: fr.a1, at: fr.at }); v += revolvedVolume(dp, Math.PI); slabArea += (Math.PI * (f0 - R0) ** 2) / 2; }
    slab.qty.volume = v; slab.qty.area = slabArea; E.push(slab);
  }
  // 0.12 DOME.16: each layer of a porch's end as two rising chains [[r, z]…] about the end's own axis (the outer and the inner face of that layer)
  const rising = (c) => { const q = shiftP(lift(outerOf(c), hs)); const up = []; for (let i = 0; i < q.length; i++) { const [r, z] = q[i]; if (z < -1e-9) continue; if (!up.length && i > 0) { const [r0, z0] = q[i - 1]; up.push([r0 + ((0 - z0) / (z - z0)) * (r - r0), 0]); } up.push([r, z]); } return up; };
  const flat = (r) => [[r - R0, 0], [r - R0, hs]];
  // stem, shell, foam, membrane: the tube's pieces over its sweep (with the openings of each face), the outer half's section again for each dome end
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (hs > 0) layer(el('stem', 'shell', 'IFCWALL', 'Stem wall', 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: tb, HeightMm: hs } }),
    [{ prof: rect(a - tf - tb, a - tf, 0, hs), secs: secsO, thick: fe > 0 ? rect(Math.max(0, a - tf - tb - fe), a - tf, 0, hs) : null }, { prof: rect(ai + tf, ai + tf + tb, 0, hs), secs: secsI, thick: fe > 0 ? rect(ai + tf, ai + tf + tb + fe, 0, hs) : null }], [rect(a - tf - tb, a - tf, 0, hs)], [{ outer: flat(a - tf), inner: flat(a - tf - tb) }]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  layer(el('shell', 'shell', 'IFCROOF', 'Dome shell', 'concrete', COLORS.concrete, { predefined: 'DOME_ROOF', props: { CrownThicknessMm: d.shell, BaseThicknessMm: tb, Shape: d.shape, TorusWidthMm: d.torusWidth } }),
    [{ prof: band(outerOf(concOut), outerOf(concIn)), secs: secsO, thick: fe > 0 ? band(outerOf(concOut), outerOf(concThick)) : null }, { prof: band(innerOf(concOut), innerOf(concIn)), secs: secsI, thick: fe > 0 ? band(innerOf(concOut), innerOf(concThick)) : null }], [band(outerOf(concOut), outerOf(concIn))], [{ outer: rising(concOut), inner: rising(concIn) }]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (tf > 0) layer(el('foam', 'skin', 'IFCCOVERING', 'Foam insulation', 'foam', COLORS.foam, { predefined: 'INSULATION', props: { ThicknessMm: tf } }),
    [{ prof: band(outerOf(form), outerOf(concOut)), secs: secsO }, { prof: band(innerOf(form), innerOf(concOut)), secs: secsI }, ...(hs > 0 ? [{ prof: rect(a - tf, a, 0, hs), secs: secsO }, { prof: rect(ai, ai + tf, 0, hs), secs: secsI }] : [])],
    [band(outerOf(form), outerOf(concOut)), ...(hs > 0 ? [rect(a - tf, a, 0, hs)] : [])], [{ outer: rising(form), inner: rising(concOut) }, ...(hs > 0 ? [{ outer: flat(a), inner: flat(a - tf) }] : [])]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (tm > 0) layer(el('membrane', 'skin', 'IFCCOVERING', 'Form membrane', 'membrane', COLORS.membrane, { predefined: 'MEMBRANE', props: { ThicknessMm: tm } }),
    [{ prof: band(outerOf(mem), outerOf(form)), secs: secsO }, { prof: band(innerOf(mem), innerOf(form)), secs: secsI }, ...(hs > 0 ? [{ prof: rect(a, a + tm, 0, hs), secs: secsO }, { prof: rect(ai - tm, ai, 0, hs), secs: secsI }] : [])],
    [band(outerOf(mem), outerOf(form)), ...(hs > 0 ? [rect(a, a + tm, 0, hs)] : [])], [{ outer: rising(mem), inner: rising(form) }, ...(hs > 0 ? [{ outer: flat(a + tm), inner: flat(a) }] : [])]);

  // ---- curves for areas, the inside and the floors
  const formO2 = lift(outerOf(form), hs), formI2 = lift(innerOf(form).slice().reverse(), hs);
  const innerLine = [[rIn, hs], ...lift(concIn.filter((p) => p[1] > 0), hs), [rIn2, hs]];
  const outerIn = [[rIn, hs], ...lift(outerOf(concIn).filter((p) => p[1] > 0), hs)];
  const innerIn = [[rIn2, hs], ...lift(innerOf(concIn).filter((p) => p[1] > 0).reverse(), hs)];
  const crown = hs + d.height - tf - d.shell;
  // the section of a layer's curve as a closed polygon in the end's plane: [[u, z]…], u across the tube from the tube's centre line
  const section = (c) => {
    const pts = c.map(([r, z]) => [r - R0, z + hs]);
    const out = hs > 0 ? [[pts[0][0], 0], ...pts, [pts[pts.length - 1][0], 0]] : pts.slice();
    return out.filter((p, i) => { const q = out[(i + out.length - 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-7; });
  };
  const secIn = section(concIn), secForm = section(form), secMem = section(mem);

  // ---- the end walls
  const wallRows = [], endRows = [], wallFrames = [];   // wallFrames (0.12 DOME.34 ring2): what the bar layout needs of each flat end wall, plain data
  const rectVol = (q) => polyArea(q) * T;
  wallEnds.forEach((fr, wi) => {
    const nth = wi + 1, ex = Math.cos(fr.theta + (fr.side === 'start' ? -Math.PI / 2 : Math.PI / 2)), ey = Math.sin(fr.theta + (fr.side === 'start' ? -Math.PI / 2 : Math.PI / 2));
    const f = { cx: fr.at[0], cy: fr.at[1], ex, ey, nx: Math.cos(fr.theta), ny: Math.sin(fr.theta) };
    // the rectangle BimCraft's own wall carries: as tall as a door wants (not below the stem), as wide as the inside is at that height
    const zr = Math.min(Math.max(hs, Math.min(2400, 0.7 * crown)), crown - 100), wr = (zr <= hs ? x0 : radiusAt(outerIn, zr) - R0) - 1;
    const rectPoly = [[-wr, 0], [wr, 0], [wr, zr], [-wr, zr]];
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const wallE = el('endWall' + nth, 'entries', 'IFCWALLSTANDARDCASE', 'End wall ' + nth, 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: T, HeightMm: zr, LengthMm: 2 * wr, End: nth } });
    // 0.12 DOME.34: a door or window in this end wall (opening `end: n`): the wall's rectangle is cut in strips round the box, an arched head's two spandrels are infill meshes, and the
    // door or window is the frame-and-leaf element of the shell's openings (openings.js fillerElement) hosted on this wall, as an entry's front wall does it
    const eo = (d.openings || []).map((o, i) => ({ ...o, n: i + 1 })).filter((o) => o.end === nth);
    let rm, cutV = 0, endRow = null;
    if (eo.length) {
      const o = eo[0], off = Number(o.endOff) || 0, kind = o.kind === 'window' ? 'window' : 'door', sill = kind === 'door' ? 0 : Math.max(0, o.sill || 0);
      const arch = typeof o.head === 'string' && o.head !== 'flat';
      const pr = profile({ width: o.width, sill, head: sill + o.height, headKind: arch ? o.head : 'flat', rise: arch ? o.rise : 0 });
      if (eo.length > 1) problems.push({ code: 'opening.endmany', vars: { end: nth } });
      if (sill + o.height > zr - 100) problems.push({ code: 'opening.endhigh', vars: { n: o.n, head: lengthText(sill + o.height, d.units), top: lengthText(zr - 100, d.units) } });
      else if (Math.abs(off) + o.width / 2 > wr - 150) problems.push({ code: 'opening.endwide', vars: { n: o.n, half: lengthText(wr - 150, d.units), edge: lengthText(Math.abs(off) + o.width / 2 - (wr - 150), d.units) } });
      else endRow = { o, off, kind, sill, pr };
    }
    const wallPieces = [];
    if (endRow) {
      const { off, pr, sill } = endRow, tL = off - pr.hw, tR = off + pr.hw, top = pr.head;
      const strips = [[[-wr, 0], [tL, 0], [tL, zr], [-wr, zr]], [[tR, 0], [wr, 0], [wr, zr], [tR, zr]], [[tL, top], [tR, top], [tR, zr], [tL, zr]]];
      if (sill > 0) strips.push([[tL, 0], [tR, 0], [tR, sill], [tL, sill]]);
      for (const q of strips) { if (polyArea(q) < 1) continue; const mm = convexPrism(q, -T, 0, f); wallPieces.push(mm); cutV += mm.volume; }
      rm = { volume: cutV, positions: [], indices: [] };
    } else { rm = convexPrism(rectPoly, -T, 0, f); wallPieces.push(rm); }
    for (const mm of wallPieces) wallE.pieces.push({ mesh: true, positions: mm.positions, indices: mm.indices });
    wallE.qty.volume = rm.volume; wallE.qty.area = 2 * wr * zr - (endRow ? endRow.pr.area() : 0);
    wallE.native = 'wall'; wallE.wall = { a: [f.cx - wr * f.nx - (T / 2) * ex, f.cy - wr * f.ny - (T / 2) * ey], b: [f.cx + wr * f.nx - (T / 2) * ex, f.cy + wr * f.ny - (T / 2) * ey], height: zr, thickness: T };
    E.push(wallE);
    // the rest of the section (the arch above the rectangle, and slivers beside it below it) as infill meshes
    const swap = (p) => p.map(([u, z]) => [z, u]);
    const pieces = [clipZ(secIn, zr, 'above'), swap(clipZ(swap(clipZ(secIn, zr, 'below')), -wr, 'below')), swap(clipZ(swap(clipZ(secIn, zr, 'below')), wr, 'above'))].filter((p) => p.length >= 3 && polyArea(p) > 1);
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const infill = el('endWall' + nth + 'infill', 'entries', 'IFCWALL', 'End wall ' + nth + ', arch part', 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: T, End: nth } });
    let iv = 0;
    for (const p of pieces) { const mm = convexPrism(p, -T, 0, f); infill.pieces.push({ mesh: true, positions: mm.positions, indices: mm.indices }); iv += mm.volume; }
    infill.qty.volume = iv;
    if (iv > 0) E.push(infill);
    if (endRow) {
      const { pr, off, kind, sill, o } = endRow, f2 = { ...f, cx: f.cx + off * f.nx, cy: f.cy + off * f.ny };
      let spanV = 0;
      if (pr.arched && pr.rise > 1) {   // the wall between the box and the arch: two spandrels of the wall's thickness
        const hp = pr.headPath(48), half = hp.length >> 1;
        for (const [lo, hi, nm] of [[0, half, 'a'], [half, hp.length - 1, 'b']]) {
          const arc = hp.slice(lo, hi + 1), chord = arc.map(([t]) => [t, pr.head]), m = prismMesh(f2, arc, chord, arc.map(() => -T), arc.map(() => 0));
          if (!m.indices.length) continue;
          // i18n-ignore: an element name or object type stored in the model and written into the IFC file
          const e = el('endWall' + nth + 'spandrel' + nm, 'entries', 'IFCWALL', 'End wall ' + nth + ', spandrel ' + nm, 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: T, End: nth, Opening: o.n } });
          e.pieces.push({ mesh: true, positions: m.positions, indices: m.indices }); e.qty.volume = meshVolume(m); spanV += e.qty.volume; E.push(e);
        }
      }
      const fe = fillerElement(d, { n: o.n, fill: kind }, f2, pr, { l0: -T, l1: 0, hw: pr.hw, sill, high: o.height, host: wallE.key, arched: pr.arched, pf: pr }, T);
      if (fe) { E.push(fe.element); endRow.filler = fe.row; }
      endRow.area = pr.area(); endRow.concreteBefore = rectVol(rectPoly); endRow.spandrel = spanV;
      endRows.push({ n: o.n, end: nth, kind, width: o.width, height: o.height, sill, head: o.head || 'flat', off, area: pr.area(), spandrelVolume: spanV, fill: endRow.filler || null });
    }
    let fv = 0, mv = 0;
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    if (tf > 0) { const mm = convexPrism(secForm, 0, tf, f), fe = el('endWall' + nth + 'foam', 'entries', 'IFCCOVERING', 'End wall ' + nth + ' foam', 'foam', COLORS.foam, { predefined: 'INSULATION', props: { ThicknessMm: tf, End: nth } }); fe.pieces.push({ mesh: true, positions: mm.positions, indices: mm.indices }); fe.qty.volume = mm.volume; fv = mm.volume; E.push(fe); }
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    if (tm > 0) { const mm = convexPrism(secMem, tf, tf + tm, f), me = el('endWall' + nth + 'membrane', 'entries', 'IFCCOVERING', 'End wall ' + nth + ' membrane', 'membrane', COLORS.membrane, { predefined: 'MEMBRANE', props: { ThicknessMm: tm, End: nth } }); me.pieces.push({ mesh: true, positions: mm.positions, indices: mm.indices }); me.qty.volume = mm.volume; mv = mm.volume; E.push(me); }
    wallFrames.push({ n: nth, f, T, sec: secIn.map((q) => [q[0], q[1]]), zr, wr, opening: endRow ? { n: endRow.o.n, off: endRow.off, kind: endRow.kind, sill: endRow.sill, width: endRow.o.width, height: endRow.o.height, head: endRow.pr.head, headKind: endRow.pr.arched ? (typeof endRow.o.head === 'string' ? endRow.o.head : 'arch') : 'flat', rise: endRow.pr.rise } : null });
    wallRows.push({ n: nth, at: fr.at, theta: fr.theta, wallHeight: zr, wallWidth: 2 * wr, concrete: rm.volume + iv + (endRow ? endRow.spandrel : 0), opening: endRow ? endRow.o.n : null, foam: fv, membrane: mv });
  });

  // ---- 0.12 DOME.16: the framed walls of the porches: one partition across the tube each, a wall of the host's own with the tube's section as its top outline
  const porchRows = [];
  let archForm = 0, archInner = 0;
  endFrames.forEach((fr, i) => {
    if (!fr.porch) return;
    const nth = i + 1, w = pFig.wall, sg = fr.side === 'start' ? 1 : -1, theta = fr.theta + (sg * (pFig.back + w / 2)) / R0, out = theta - (sg * Math.PI) / 2;
    const f = { cx: R0 * Math.cos(theta), cy: R0 * Math.sin(theta), ex: Math.cos(out), ey: Math.sin(out), nx: Math.cos(theta), ny: Math.sin(theta) };
    const face = clipZ(secIn, 0, 'above'), prof = wallProfile(face), mm = convexPrism(face, -w / 2, w / 2, f), area = polyArea(face);
    const high = Math.max(...prof.top.map((q) => q[1]));
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const pw = el('porchWall' + nth, 'entries', 'IFCWALLSTANDARDCASE', 'Porch wall ' + nth + ' (framed)', 'framing', FRAMING, { predefined: 'PARTITIONING', props: { ThicknessMm: w, HeightMm: high, LengthMm: 2 * prof.half, End: nth, Framed: 'yes' } });
    pw.pieces.push({ mesh: true, positions: mm.positions, indices: mm.indices }); pw.qty.volume = mm.volume; pw.qty.area = area;
    pw.native = 'wall';
    pw.wall = { a: [f.cx - prof.half * f.nx, f.cy - prof.half * f.ny], b: [f.cx + prof.half * f.nx, f.cy + prof.half * f.ny], height: high, thickness: w, top: prof.top, framed: true };
    E.push(pw);
    const faceO = archFaceArea(fr.arches, pFig, A, rising(form), a - R0, hs), faceI = archFaceArea(fr.arches, pFig, A, rising(concIn), rIn - R0, hs);
    archForm += faceO; archInner += faceI;
    porchRows.push({
      n: nth, side: fr.side, at: fr.at, theta: fr.theta, wallAngle: theta, frame: f, half: prof.half, depth: pFig.depth, back: pFig.back, wallThickness: w, wallArea: area, wallHeight: high,
      floorArea: (pFig.back / R0 / 2) * (rIn * rIn - rIn2 * rIn2) + (Math.PI * x0 * x0) / 2,
      archWidth: pFig.archWidth, archHeight: pFig.archHeight, archRise: pFig.rise, archHead: pFig.headKind, arches: fr.arches.map((q) => ({ az: q.az, a0: q.a0, a1: q.a1 })), archArea: faceO,
    });
    problems.push({ code: 'porch.notanalysed', vars: { n: nth } });
  });

  // ---- areas, the inside, the openings
  const sectionArea = (c) => polyArea(section(c));
  const formArea = revolvedArea(form, sweep) + sweep * (a + ai) * hs
    + (ends === 'dome' ? 2 * revolvedArea(shiftP(formO2), Math.PI) + 2 * Math.PI * A * hs : 0) + (ends === 'wall' ? 2 * sectionArea(form) : 0);
  const innerArea = revolvedArea(innerLine, sw) + sw * (rIn + rIn2) * hs
    + (ends === 'dome' ? 2 * revolvedArea(shiftP(outerIn), Math.PI) + 2 * Math.PI * x0 * hs : 0) + (ends === 'wall' ? 2 * polyArea(secIn) : 0);
  let openForm = archForm, openInner = archInner;
  for (const o of kept) {
    const ang = o.a1 - o.a0, s0 = Math.min(o.sill, hs), s1 = Math.min(o.head, hs);
    if (o.face === 'outer') {
      openForm += ang * a * (s1 - s0) + revolvedArea(between(formO2, Math.max(o.sill, hs), o.head), ang);
      openInner += ang * rIn * (s1 - s0) + revolvedArea(between(outerIn, Math.max(o.sill, hs), o.head), ang);
      if (isArch(o)) { openForm -= archRelief([[a, 0], ...formO2], o); openInner -= archRelief([[rIn, 0], ...outerIn], o); }   // 0.12 DOME.34 (ring2)
    } else {
      openForm += ang * ai * (s1 - s0) + revolvedArea(between(formI2, Math.max(o.sill, hs), o.head), ang);
      openInner += ang * rIn2 * (s1 - s0) + revolvedArea(between(innerIn, Math.max(o.sill, hs), o.head), ang);
      if (isArch(o)) { openForm -= archRelief([[ai, 0], ...formI2], o); openInner -= archRelief([[rIn2, 0], ...innerIn], o); }   // 0.12 DOME.34 (ring2)
    }
  }
  // INSIDE (floor, volume, headroom): a porch is outdoors and so is its framed wall's own thickness; the surfaces above (formArea, innerArea) stay the whole shell, porch included
  const sector = (hi, lo) => (swIn / 2) * (hi * hi - lo * lo);
  const floorArea = sector(rIn, rIn2) + (nCap * Math.PI * x0 * x0) / 2;
  const insideTube = revolvedVolume(innerLine, swIn) + sector(rIn, rIn2) * hs;
  const insideEnds = nCap * (revolvedVolume([[0, hs], ...shiftP(outerIn)], Math.PI) + (Math.PI * x0 * x0 * hs) / 2);
  let headHi = rIn, headLo = rIn2;
  if (d.headroom > hs) { headHi = Math.min(rIn, radiusAt(outerIn, d.headroom)); headLo = Math.max(rIn2, radiusAt(innerIn, d.headroom)); }
  const headArea = d.headroom >= crown ? 0 : Math.max(0, sector(headHi, headLo) + (nCap * Math.PI * ((headHi - headLo) / 2) ** 2) / 2);

  // ---- floors by the same outline
  const arcPts = (r, ta, tb2, k) => Array.from({ length: k + 1 }, (_, i) => { const g = ta + ((tb2 - ta) * i) / k; return [r * Math.cos(g), r * Math.sin(g)]; });
  const cap = (centre, x, g0, g1, k) => Array.from({ length: k + 1 }, (_, i) => { const g = g0 + ((g1 - g0) * i) / k; return [centre[0] + x * Math.cos(g), centre[1] + x * Math.sin(g)]; });
  const tI0 = t0 + inCut[0], tI1 = t1 - inCut[1];
  const partFloor = {
    sweep: swIn, ends, t0: tI0, t1: tI1, R0,
    area: (hi, lo) => sector(hi, lo) + (nCap * Math.PI * ((hi - lo) / 2) ** 2) / 2,
    outline: (hi, lo) => {
      const k = Math.max(24, Math.ceil((sw * 180) / Math.PI / 3)), x = (hi - lo) / 2, c0 = [R0 * Math.cos(tI0), R0 * Math.sin(tI0)], c1 = [R0 * Math.cos(tI1), R0 * Math.sin(tI1)];
      return [...arcPts(hi, tI0, tI1, k), ...(caps[1] ? cap(c1, x, tI1, tI1 + Math.PI, 36).slice(1, -1) : []), ...arcPts(lo, tI1, tI0, k), ...(caps[0] ? cap(c0, x, tI0 - Math.PI, tI0, 36).slice(1, -1) : [])];
    },
    revPieces: (hi, lo, z0, L) => {
      const prof = [...hi, ...lo.slice().reverse()], out = [{ piece: { rev: true, profile: prof, a0: tI0, a1: tI1 }, volume: revolvedVolume(prof, swIn) }];
      if (ends === 'dome') { const ep = [[0, z0], ...shiftP(hi), [0, L]]; for (const fr of capEnds) out.push({ piece: { rev: true, profile: ep, a0: fr.a0, a1: fr.a1, at: fr.at }, volume: revolvedVolume(ep, Math.PI) }); }
      return out;
    },
    holeOk: (poly, hi, lo) => {
      const ol = partFloor.outline(hi, lo);
      return poly.every(([px, py]) => { let c = false; for (let i = 0, j = ol.length - 1; i < ol.length; j = i++) { const p = ol[i], q = ol[j]; if ((p[1] > py) !== (q[1] > py) && px < ((q[0] - p[0]) * (py - p[1])) / (q[1] - p[1]) + p[0]) c = !c; } return c; });
    },
  };
  const fl = buildFloors(d, { hs, crown, kept: keptO, torus: true, part: partFloor, text: (mm) => lengthText(mm, d.units),
    edge: (z) => [radiusAt(innerIn, z), radiusAt(outerIn, z)], span: (z) => (z >= crown ? null : [radiusAt(innerIn, z), radiusAt(outerIn, z)]),
    hiEdge: (z0, z1) => between(outerIn, z0, z1), loEdge: (z0, z1) => between(innerIn, z0, z1) }, el);
  E.push(...fl.elements); problems.push(...fl.problems);
  const arcO = a * sweep, arcI = ai * sweep, outline = arcO + arcI + (ends === 'dome' ? 2 * Math.PI * A : ends === 'wall' ? 4 * A : 0);
  const footVol = E.filter((e) => e.key === 'footing' || e.key === 'footingInner').reduce((t, e) => t + e.qty.volume, 0);
  const info = { open: d.torusOpen || 0, openAz: d.torusOpenAz || 0, ends, t0, t1, sweep, wallSweep: dW, insideSweep: swIn, floorCut0: inCut[0], floorCut1: inCut[1], caps, porches: porchRows, porchFigures: pFig, R0, A, x0, outerArc: arcO, innerArc: arcI, outline, courtyardArea: Math.PI * ai * ai, endFrames, walls: wallRows, wallFrames, endOpenings: endRows, full: !part };
  Object.defineProperty(info, 'floorOutline', { value: (hi, lo) => partFloor.outline(hi, lo), enumerable: false });   // for ramps: the counter-clockwise outline of a floor whose edges are at radii hi and lo
  const metrics = {
    formArea, openForm, innerArea, openInner, floorArea, floorRadius: rIn, insideVolume: insideTube + insideEnds - E.reduce((t, e) => t + (e.qty.frame || 0), 0),
    clearHeight: crown, headroomArea: headArea, headroomRadius: headHi, headroomInner: headLo,
    baseCircumference: outline, sphereRadius: null, rOut, rIn, rc, footing: [f0, f1], footingInner: [g0, g1],
    torus: { width: d.torusWidth, courtyard: ai, tubeCentre: m.rcirc, innerSpring: ai, inner: { rOut: rOut2, rIn: rIn2, rc: rc2 }, floorInner: rIn2, part: info },
    trench: footVol, frameVolume: E.reduce((t, e) => t + (e.qty.frame || 0), 0), widestDiameter: d.diameter, widestHeight: hs, floors: fl.rows, groundClear: fl.groundClear,
  };
  return { elements: E, layout: { meridian: m, form, concOut, concIn, kept, sectors: secsO, sectorsInner: secsI, a, rOut, rIn, rc, footing: [f0, f1], torus: { inner: { rOut: rOut2, rIn: rIn2, rc: rc2, footing: [g0, g1], form: ai }, outerIn, innerIn, part: info }, ring: fl.ring, floors: fl.rows }, metrics, problems };
}
