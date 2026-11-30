/* SPDX-License-Identifier: Apache-2.0 */
/**
 * build.js — a resolved dome design turned into solid elements (0.11 DOME.1). Host-free; millimetres.
 *
 * Axes: the dome's axis is the vertical through (0, 0); z = 0 is the finished floor; the springline (where the curve starts) is at z = stem.
 * Angles round the dome are measured from +x, counter-clockwise seen from above.
 *
 * An element = { key, group, ifc (class), predefined, objectType, name, material, color, alpha, pieces, props, qty }. A piece is a closed profile
 * [[r, z]…] in the half-plane through the axis, turned about the axis from the angle a0 to a1 (radians): { rev: true, profile, a0, a1 }. Every host
 * draws the same list: BimCraft as elements in the model, the IFC writer (ifcout.js) as a file, the drawings (drawings.js) as plan and section.
 *
 * Layers, from the outside in: the form's membrane, the foam sprayed on its inside, the concrete sprayed on the foam (thicker toward the base),
 * on a ring beam with a floor slab inside it. An opening is cut between two radial planes from its sill to its head: its width is true on the
 * form's face at the sill and narrows a little above, as the dome does. An opening can have a frame: a band of thicker concrete (extra thickness,
 * inward) a frame's width wide at each side, over its head and under its sill.
 *
 * The solids use 48 straight pieces along the curve; the quantities are taken from the same construction with 512, so a volume is within a few
 * parts in a million of the true curved solid (the tests compare both with the closed forms for a sphere and an ellipsoid).
 */
import { meridian, thicknessAt, offsetCurve, revolvedVolume, revolvedArea, clipZ, radiusAt, radiusAtUpper } from './geometry.js';
import { buildFloors } from './floors.js';
import { atLevel } from './model.js';
import { archFill, isArch, archRelief, frameBand } from './ringarch.js';
import { constructPartRing } from './partring.js';
import { lengthText } from './units.js';

export const COLORS = { concrete: '#b8b8b0', footing: '#9c9c94', slab: '#c4c4bc', foam: '#e8d98a', membrane: '#f4f1e8' };
export const SEGMENTS = 48, FINE = 512;
const TAU = 2 * Math.PI;

export const el = (key, group, ifc, name, material, color, extra = {}) => ({ key, group, ifc, predefined: null, objectType: null, name, material, color, alpha: 1, pieces: [], props: {}, qty: {}, ...extra });
export const rect = (r0, r1, z0, z1) => [[r0, z0], [r1, z0], [r1, z1], [r0, z1]];
export const lift = (pts, dz) => pts.map(([r, z]) => [r, z + dz]);
/** The part of a base-to-crown curve between two levels, as a line. */
export function between(curve, z0, z1) {
  if (z1 <= z0) return [];
  const out = [[radiusAt(curve, z0), z0]];
  for (const p of curve) if (p[1] > z0 && p[1] < z1) out.push(p);
  out.push([radiusAt(curve, z1), z1]);
  return out;
}

/**
 * The openings that fit, each with its angles, and the remarks about those that do not. → { kept: [{ …opening, n (its number in the list),
 * half (radians), a0, a1, head }], problems }.
 */
export function placeOpenings(d, m = meridian(d)) {
  const full = offsetCurve(m, 0, FINE), form = lift(m.torus ? full.slice(0, FINE / 2 + 1) : full, d.stem), a = d.diameter / 2, problems = [], fit = [];   // a torus: openings are on the OUTER face (the outer half of the tube) only
  const top = d.stem + d.height - d.foam - d.shell - 100;
  d.openings.forEach((o0, i) => {
    const lev = atLevel(d, o0, i + 1); problems.push(...lev.problems);   // 0.12 DOME.26: on a floor
    const o = lev.o; if (!o) return;
    const head = o.sill + o.height, rRef = o.sill < d.stem ? a : radiusAt(form, o.sill);
    if (head > top) { problems.push({ code: 'opening.high', vars: { n: i + 1, head: Math.round(head), top: Math.round(top) } }); return; }
    if (o.width / 2 > rRef * 0.9) { problems.push({ code: 'opening.wide', vars: { n: i + 1 } }); return; }
    const half = Math.asin(o.width / 2 / rRef), c = (o.az * Math.PI) / 180;
    fit.push({ ...o, n: i + 1, half, a0: c - half, a1: c + half, head, rRef, ...(typeof o.head === 'string' ? { headKind: o.head } : {}) });
  });
  fit.sort((p, q) => p.a0 - q.a0);
  const kept = [];
  for (const o of fit) {
    // two openings clash when their angle ranges meet (also across 0°)
    const hit = kept.some((k) => { const dc = Math.abs((((o.a0 + o.a1) / 2 - (k.a0 + k.a1) / 2) % TAU + TAU + Math.PI) % TAU - Math.PI); return dc < o.half + k.half + 1e-9; });
    if (hit) problems.push({ code: 'opening.overlap', vars: { n: o.n } }); else kept.push(o);
  }
  return { kept, problems };
}

/**
 * The dome cut into sectors round the axis: [{ a0, a1, opening | null, frame: { z0, z1 } | null }], the openings in order with the solid wall between
 * them. With a frame (width fw > 0), each opening gets a jamb sector either side, and the sectors of an opening and its jambs carry the levels
 * between which the concrete is thickened: from a frame's width under the sill to a frame's width over the head. A jamb never takes more than
 * 45 % of the wall to the next opening.
 */
export function sectors(kept, fw = 0) {
  if (!kept.length) return [{ a0: 0, a1: TAU, opening: null, frame: null }];
  const out = [], n = kept.length;
  const gap = (i) => (i + 1 < n ? kept[i + 1].a0 : kept[0].a0 + TAU) - kept[i].a1;   // the wall after opening i
  const jamb = (i, g) => (fw > 0 ? Math.min(fw / kept[i].rRef, 0.45 * g) : 0);
  kept.forEach((o, i) => {
    const before = gap((i + n - 1) % n), after = gap(i), next = kept[(i + 1) % n];
    const jl = jamb(i, before), jr = jamb(i, after), frame = fw > 0 ? { z0: Math.max(0, o.sill - fw), z1: o.head + fw } : null;
    if (jl > 1e-9) out.push({ a0: o.a0 - jl, a1: o.a0, opening: null, frame });
    out.push({ a0: o.a0, a1: o.a1, opening: o, frame });
    if (jr > 1e-9) out.push({ a0: o.a1, a1: o.a1 + jr, opening: null, frame });
    const nl = jamb((i + 1) % n, after), end = (i + 1 < n ? next.a0 : next.a0 + TAU) - nl;
    if (end - (o.a1 + jr) > 1e-9) out.push({ a0: o.a1 + jr, a1: end, opening: null, frame: null });
  });
  return out;
}

/**
 * One layer cut by the openings: layer(e, profiles) fills the element e (pieces and volume) and adds it to E. profiles = [[plain, thick?, whole?]…]: a
 * dome profile and, with a stem wall, a rectangle; `thick` is the same profile with the opening frame's extra concrete, used between a frame sector's two
 * levels; `whole` (a torus's inner half) = turned the whole way round, never cut by an opening.
 */
export function makeLayer(E, secs, ringFrame = 0) {
  return (e, profiles) => {
    let volume = 0, frame = 0;
    for (const [prof, thick, whole] of profiles) {
      if (prof.length < 3) continue;
      if (whole) { const v = revolvedVolume(prof, TAU); if (v > 1e-3) { e.pieces.push({ rev: true, profile: prof, a0: 0, a1: TAU }); volume += v; } continue; }
      for (const s of secs) {
        // the frame first: plain below and above its levels, thick between them
        const bands = s.frame && thick ? [clipZ(prof, s.frame.z0, 'below'), clipZ(clipZ(thick, s.frame.z0, 'above'), s.frame.z1, 'below'), clipZ(prof, s.frame.z1, 'above')] : [prof];
        for (const band of bands) {
          if (band.length < 3) continue;
          const parts = !s.opening ? [band] : [s.opening.sill > 0 ? clipZ(band, s.opening.sill, 'below') : [], clipZ(band, s.opening.head, 'above')];
          for (const p of parts) {
            if (p.length < 3) continue;
            const v = revolvedVolume(p, s.a1 - s.a0);
            if (v > 1e-3) { e.pieces.push({ rev: true, profile: p, a0: s.a0, a1: s.a1 }); volume += v; }
          }
        }
        // 0.12 DOME.34 (ring2): an arched or segmental head: the flat cut above took the spandrels too, ringarch.js gives them back as meshes
        if (s.opening && isArch(s.opening)) { const af = archFill(prof, s.opening); if (af) { for (const pc of af.pieces) e.pieces.push(pc); volume += af.volume; } }
        // 0.12 DOME.34 (ring2): a ring's opening frame (the concrete thickened on the inside face round the opening) as meshes that follow the head (ringarch.js frameBand)
        if (ringFrame > 0 && thick && s.opening) { const fb = frameBand(prof, thick, s.opening, ringFrame); if (fb) { for (const pc of fb.pieces) e.pieces.push(pc); volume += fb.volume; frame += fb.volume; } }
        if (s.frame && thick) {
          const cut = (q) => (!s.opening ? [q] : [s.opening.sill > 0 ? clipZ(q, s.opening.sill, 'below') : [], clipZ(q, s.opening.head, 'above')]);
          const mid = (q) => clipZ(clipZ(q, s.frame.z0, 'above'), s.frame.z1, 'below'), vol = (q) => cut(mid(q)).reduce((t, x) => t + (x.length >= 3 ? revolvedVolume(x, s.a1 - s.a0) : 0), 0);
          frame += vol(thick) - vol(prof);
        }
      }
    }
    e.qty.volume = volume;
    if (frame > 0) e.qty.frame = frame;
    E.push(e);
    return e;
  };
}

function construct(d, n) {
  // 0.12.1 (partial ring): a ring with an opening, or with an opening on its courtyard face, is built in partring.js; every other ring is exactly what it was
  if (d.shape === 'torus' && (d.torusOpen > 0 || d.openings.some((o) => o.face === 'inner'))) return constructPartRing(d, n, { el, rect, lift, between, sectors, COLORS });
  if (d.shape === 'torus') return constructTorus(d, n);
  const m = meridian(d), a = d.diameter / 2, hs = d.stem, tf = d.foam, tm = d.membrane, tb = d.shell + d.thicken;
  const tAt = (z) => thicknessAt(d, z);
  const form = offsetCurve(m, 0, n), concOut = offsetCurve(m, tf, n), concIn = offsetCurve(m, (z) => tf + tAt(z), n);
  const band = (outer, inner) => lift(clipZ([...outer, ...inner.slice().reverse()], 0, 'above'), hs);
  const { kept, problems } = placeOpenings(d, m);
  const frw = d.frameExtra > 0 ? d.frameWidth : 0, secs = sectors(kept, frw);
  const E = [];
  const layer = makeLayer(E, secs);
  // where the concrete meets the floor
  const rOut = hs > 0 ? a - tf : radiusAt(concOut, 0), rIn = hs > 0 ? a - tf - tb : radiusAt(concIn, 0), rc = (rOut + rIn) / 2;
  const fw = d.footingWidth, f0 = Math.max(0, rc - fw / 2), f1 = rc + fw / 2;

  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  const footing = el('footing', 'base', 'IFCFOOTING', 'Ring beam footing', 'concrete', COLORS.footing, { predefined: 'STRIP_FOOTING', props: { WidthMm: fw, DepthMm: d.footingDepth, CentreRadiusMm: rc } });
  footing.pieces.push({ rev: true, profile: rect(f0, f1, -d.footingDepth, 0), a0: 0, a1: TAU });
  footing.qty.volume = revolvedVolume(footing.pieces[0].profile); E.push(footing);
  if (d.slab > 0 && f0 > 0) {
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const slab = el('slab', 'base', 'IFCSLAB', 'Floor slab', 'concrete', COLORS.slab, { predefined: 'BASESLAB', props: { ThicknessMm: d.slab } });
    slab.pieces.push({ rev: true, profile: rect(0, f0, -d.slab, 0), a0: 0, a1: TAU });
    slab.qty.volume = revolvedVolume(slab.pieces[0].profile); slab.qty.area = Math.PI * f0 * f0; E.push(slab);
  }
  const fe = frw > 0 ? d.frameExtra : 0, concThick = fe > 0 ? offsetCurve(m, (z) => tf + tAt(z) + fe, n) : null;
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (hs > 0) layer(el('stem', 'shell', 'IFCWALL', 'Stem wall', 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: tb, HeightMm: hs } }), [[rect(a - tf - tb, a - tf, 0, hs), fe > 0 ? rect(Math.max(0, a - tf - tb - fe), a - tf, 0, hs) : null]]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  layer(el('shell', 'shell', 'IFCROOF', 'Dome shell', 'concrete', COLORS.concrete, { predefined: 'DOME_ROOF', props: { CrownThicknessMm: d.shell, BaseThicknessMm: tb, Shape: d.shape, ...(fe > 0 ? { OpeningFrameWidthMm: frw, OpeningFrameExtraMm: fe } : {}) } }), [[band(concOut, concIn), fe > 0 ? band(concOut, concThick) : null]]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (tf > 0) layer(el('foam', 'skin', 'IFCCOVERING', 'Foam insulation', 'foam', COLORS.foam, { predefined: 'INSULATION', props: { ThicknessMm: tf } }), [[band(form, concOut)], ...(hs > 0 ? [[rect(a - tf, a, 0, hs)]] : [])]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (tm > 0) layer(el('membrane', 'skin', 'IFCCOVERING', 'Form membrane', 'membrane', COLORS.membrane, { predefined: 'MEMBRANE', props: { ThicknessMm: tm } }), [[band(offsetCurve(m, -tm, n), form)], ...(hs > 0 ? [[rect(a, a + tm, 0, hs)]] : [])]);


  // ---- areas, the inside, the openings
  const formW = lift(form, hs);
  const innerLine = [[rIn, hs], ...lift(concIn.filter((p) => p[1] > 0), hs)];
  const formArea = revolvedArea(form) + TAU * a * hs;
  const innerArea = revolvedArea(innerLine) + TAU * (a - tf - tb) * hs;
  let openForm = 0, openInner = 0;
  for (const o of kept) {
    const ang = o.a1 - o.a0, s0 = Math.min(o.sill, hs), s1 = Math.min(o.head, hs);
    openForm += ang * a * (s1 - s0) + revolvedArea(between(formW, Math.max(o.sill, hs), o.head), ang);
    openInner += ang * (a - tf - tb) * (s1 - s0) + revolvedArea(between(innerLine, Math.max(o.sill, hs), o.head), ang);
  }
  const floorR = hs > 0 ? a - tf - tb : rIn;
  const inside = revolvedVolume([[0, hs], ...innerLine, [0, innerLine[innerLine.length - 1][1]]]) + Math.PI * floorR * floorR * hs;
  const headR = d.headroom <= hs ? floorR : Math.min(floorR, m.tall ? radiusAtUpper(innerLine, d.headroom) : radiusAt(innerLine, d.headroom));
  // ---- floors inside the dome (floors.js)
  const crown = hs + d.height - tf - d.shell;
  const fl = buildFloors(d, { hs, crown, kept, torus: false, text: (mm) => lengthText(mm, d.units), edge: (z) => [0, radiusAt(innerLine, z)], span: (z) => (z >= crown ? null : [0, m.tall ? radiusAtUpper(innerLine, z) : radiusAt(innerLine, z)]),
    hiEdge: (z0, z1) => between(innerLine, z0, z1) }, el);
  E.push(...fl.elements); problems.push(...fl.problems);
  const metrics = {
    formArea, openForm, innerArea, openInner, floorArea: Math.PI * floorR * floorR, floorRadius: floorR, insideVolume: inside - E.reduce((t, e) => t + (e.qty.frame || 0), 0),   // 0.12 DOME.13: less the frames' bumps on the inside face (the general builder does the same)
    clearHeight: hs + d.height - tf - d.shell, headroomArea: Math.PI * headR * headR, headroomRadius: headR,
    baseCircumference: TAU * a, sphereRadius: m.R, rOut, rIn, rc, footing: [f0, f1], trench: revolvedVolume(rect(f0, f1, -d.footingDepth, 0)),
    frameVolume: E.reduce((t, e) => t + (e.qty.frame || 0), 0),
    widestDiameter: m.tall ? m.widest.diameter : d.diameter, widestHeight: hs + (m.tall ? m.widest.z : 0), floors: fl.rows, groundClear: fl.groundClear, ceiling: fl.ceiling,
  };
  return { elements: E, layout: { meridian: m, form, concOut, concIn, kept, sectors: secs, a, rOut, rIn, rc, footing: [f0, f1], ring: fl.ring, floors: fl.rows }, metrics, problems };
}

/**
 * A torus: a ring-shaped dome with a courtyard (0.12 DOME.7). The meridian is half an ellipse (half-width torusWidth / 2, rise `height`) on the circle of
 * radius diameter / 2 - torusWidth / 2; the layers are the same as a dome's, the arch turned the whole way round. Two footings (outer and inner ring), a ring
 * floor slab between them, a stem wall on each side when `stem` is set. Openings are cut in the OUTER face (the outer half of the tube) only; opening
 * frames are not made on a torus. The curves have n + 1 points from the outer springline (0) over the crown (n / 2) to the inner springline (n).
 */
function constructTorus(d, n) {
  const m = meridian(d), a = d.diameter / 2, A = m.A, hs = d.stem, tf = d.foam, tm = d.membrane, tb = d.shell + d.thicken, h = n / 2, ai = a - 2 * A;   // ai = the inner springline radius
  const tAt = (z) => thicknessAt(d, z);
  const form = offsetCurve(m, 0, n), concOut = offsetCurve(m, tf, n), concIn = offsetCurve(m, (z) => tf + tAt(z), n), mem = offsetCurve(m, -tm, n);
  const outerOf = (c) => c.slice(0, h + 1), innerOf = (c) => c.slice(h);
  const band = (outer, inner) => lift(clipZ([...outer, ...inner.slice().reverse()], 0, 'above'), hs);
  const { kept, problems } = placeOpenings(d, m);
  const frw = d.frameExtra > 0 && d.frameWidth > 0 ? d.frameWidth : 0, fe = frw > 0 ? d.frameExtra : 0;   // 0.12 DOME.34 (ring2): frames on a ring's openings
  const concThick = fe > 0 ? offsetCurve(m, (z) => tf + tAt(z) + fe, n) : null;
  const secs = sectors(kept, 0), E = [], layer = makeLayer(E, secs, frw);
  // where the concrete meets the floor, at the outer wall and at the inner wall
  const rOut = hs > 0 ? a - tf : concOut[0][0], rIn = hs > 0 ? a - tf - tb : concIn[0][0], rc = (rOut + rIn) / 2;
  const rOut2 = hs > 0 ? ai + tf : concOut[n][0], rIn2 = hs > 0 ? ai + tf + tb : concIn[n][0], rc2 = (rOut2 + rIn2) / 2;
  const fw = d.footingWidth, f0 = Math.max(0, rc - fw / 2), f1 = rc + fw / 2, g0 = Math.max(0, rc2 - fw / 2), g1 = rc2 + fw / 2;
  const foot = (key, name, lo, hi, c) => {
    const e = el(key, 'base', 'IFCFOOTING', name, 'concrete', COLORS.footing, { predefined: 'STRIP_FOOTING', props: { WidthMm: fw, DepthMm: d.footingDepth, CentreRadiusMm: c } });
    e.pieces.push({ rev: true, profile: rect(lo, hi, -d.footingDepth, 0), a0: 0, a1: TAU });
    e.qty.volume = revolvedVolume(e.pieces[0].profile); E.push(e);
  };
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  foot('footing', 'Ring beam footing, outer', f0, f1, rc);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  foot('footingInner', 'Ring beam footing, inner', g0, g1, rc2);
  if (d.slab > 0 && f0 > g1) {
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    const slab = el('slab', 'base', 'IFCSLAB', 'Floor slab', 'concrete', COLORS.slab, { predefined: 'BASESLAB', props: { ThicknessMm: d.slab } });
    slab.pieces.push({ rev: true, profile: rect(g1, f0, -d.slab, 0), a0: 0, a1: TAU });
    slab.qty.volume = revolvedVolume(slab.pieces[0].profile); slab.qty.area = Math.PI * (f0 * f0 - g1 * g1); E.push(slab);
  }
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (hs > 0) layer(el('stem', 'shell', 'IFCWALL', 'Stem wall', 'concrete', COLORS.concrete, { predefined: 'SOLIDWALL', props: { ThicknessMm: tb, HeightMm: hs } }),
    [[rect(a - tf - tb, a - tf, 0, hs), fe > 0 ? rect(Math.max(0, a - tf - tb - fe), a - tf, 0, hs) : null], [rect(ai + tf, ai + tf + tb, 0, hs), null, true]]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  layer(el('shell', 'shell', 'IFCROOF', 'Dome shell', 'concrete', COLORS.concrete, { predefined: 'DOME_ROOF', props: { CrownThicknessMm: d.shell, BaseThicknessMm: tb, Shape: d.shape, TorusWidthMm: d.torusWidth } }),
    [[band(outerOf(concOut), outerOf(concIn)), fe > 0 ? band(outerOf(concOut), outerOf(concThick)) : null], [band(innerOf(concOut), innerOf(concIn)), null, true]]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (tf > 0) layer(el('foam', 'skin', 'IFCCOVERING', 'Foam insulation', 'foam', COLORS.foam, { predefined: 'INSULATION', props: { ThicknessMm: tf } }),
    [[band(outerOf(form), outerOf(concOut))], [band(innerOf(form), innerOf(concOut)), null, true], ...(hs > 0 ? [[rect(a - tf, a, 0, hs)], [rect(ai, ai + tf, 0, hs), null, true]] : [])]);
  // i18n-ignore: an element name or object type stored in the model and written into the IFC file
  if (tm > 0) layer(el('membrane', 'skin', 'IFCCOVERING', 'Form membrane', 'membrane', COLORS.membrane, { predefined: 'MEMBRANE', props: { ThicknessMm: tm } }),
    [[band(outerOf(mem), outerOf(form))], [band(innerOf(mem), innerOf(form)), null, true], ...(hs > 0 ? [[rect(a, a + tm, 0, hs)], [rect(ai - tm, ai, 0, hs), null, true]] : [])]);

  // ---- areas, the inside, the openings
  const formW = lift(form, hs), formO = lift(outerOf(form), hs);
  const innerLine = [[rIn, hs], ...lift(concIn.filter((p) => p[1] > 0), hs), [rIn2, hs]];
  const outerIn = [[rIn, hs], ...lift(outerOf(concIn).filter((p) => p[1] > 0), hs)];
  const innerIn = [[rIn2, hs], ...lift(innerOf(concIn).filter((p) => p[1] > 0).reverse(), hs)];   // from the inner springline up to the crown
  const formArea = revolvedArea(form) + TAU * (a + ai) * hs;
  const innerArea = revolvedArea(innerLine) + TAU * (rIn + rIn2) * hs;
  let openForm = 0, openInner = 0;
  for (const o of kept) {
    const ang = o.a1 - o.a0, s0 = Math.min(o.sill, hs), s1 = Math.min(o.head, hs);
    openForm += ang * a * (s1 - s0) + revolvedArea(between(formO, Math.max(o.sill, hs), o.head), ang);
    openInner += ang * rIn * (s1 - s0) + revolvedArea(between(outerIn, Math.max(o.sill, hs), o.head), ang);
    if (isArch(o)) { openForm -= archRelief([[a, 0], ...formO], o); openInner -= archRelief([[rIn, 0], ...outerIn], o); }   // 0.12 DOME.34 (ring2): the spandrels an arched head gives back
  }
  const floorArea = Math.PI * (rIn * rIn - rIn2 * rIn2);
  const inside = revolvedVolume(innerLine) + floorArea * hs;
  const crown = hs + d.height - tf - d.shell;
  let headHi = rIn, headLo = rIn2;
  if (d.headroom > hs) { headHi = Math.min(rIn, radiusAt(outerIn, d.headroom)); headLo = Math.max(rIn2, radiusAt(innerIn, d.headroom)); }
  const headArea = d.headroom >= crown ? 0 : Math.max(0, Math.PI * (headHi * headHi - headLo * headLo));
  const fl = buildFloors(d, { hs, crown, kept, torus: true, text: (mm) => lengthText(mm, d.units),
    edge: (z) => [radiusAt(innerIn, z), radiusAt(outerIn, z)], span: (z) => (z >= crown ? null : [radiusAt(innerIn, z), radiusAt(outerIn, z)]),
    hiEdge: (z0, z1) => between(outerIn, z0, z1), loEdge: (z0, z1) => between(innerIn, z0, z1) }, el);
  E.push(...fl.elements); problems.push(...fl.problems);
  const metrics = {
    formArea, openForm, innerArea, openInner, floorArea, floorRadius: rIn, insideVolume: inside - E.reduce((t, e) => t + (e.qty.frame || 0), 0),   // less the frames' bumps on the inside face
    clearHeight: crown, headroomArea: headArea, headroomRadius: headHi, headroomInner: headLo,
    baseCircumference: TAU * a, sphereRadius: null, rOut, rIn, rc, footing: [f0, f1], footingInner: [g0, g1],
    torus: { width: d.torusWidth, courtyard: ai, tubeCentre: m.rcirc, innerSpring: ai, inner: { rOut: rOut2, rIn: rIn2, rc: rc2 }, floorInner: rIn2 },
    trench: revolvedVolume(rect(f0, f1, -d.footingDepth, 0)) + revolvedVolume(rect(g0, g1, -d.footingDepth, 0)),
    frameVolume: E.reduce((t, e) => t + (e.qty.frame || 0), 0), widestDiameter: d.diameter, widestHeight: hs, floors: fl.rows, groundClear: fl.groundClear, ceiling: fl.ceiling,
  };
  return { elements: E, layout: { meridian: m, form, concOut, concIn, kept, sectors: secs, a, rOut, rIn, rc, footing: [f0, f1], torus: { inner: { rOut: rOut2, rIn: rIn2, rc: rc2, footing: [g0, g1], form: ai }, outerIn, innerIn }, ring: fl.ring, floors: fl.rows }, metrics, problems };
}

/**
 * Build everything. d = a resolved design (model.js resolve). → { elements, layout (curves at 48 pieces: form, concOut, concIn as [r, z above the
 * springline]; kept openings; sectors), metrics (areas mm², volumes mm³, lengths mm, from the 512-piece construction), problems }.
 */
export function build(d) {
  const coarse = construct(d, SEGMENTS), fine = construct(d, FINE);
  const byKey = new Map(fine.elements.map((e) => [e.key, e]));
  for (const e of coarse.elements) { const f = byKey.get(e.key); if (f) e.qty = { ...f.qty }; }
  return { elements: coarse.elements, layout: coarse.layout, metrics: fine.metrics, problems: coarse.problems };
}

/** [x0, y0, z0, x1, y1, z1] of an element list: revolved pieces (with `at`), extruded prisms, closed meshes and bars. */
export function bounds(elements) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const add = (x, y, z) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); };
  for (const e of elements) for (const pc of e.pieces) {
    if (pc.rev) {
      const [cx, cy] = pc.at || [0, 0];
      let r = 0; for (const [pr, pz] of pc.profile) { r = Math.max(r, pr); add(cx, cy, pz); }
      add(cx - r, cy - r, z0 === Infinity ? 0 : z0); add(cx + r, cy + r, z1 === -Infinity ? 0 : z1);
    } else if (pc.ext) { for (const [x, y] of pc.outline) { add(x, y, pc.z0); add(x, y, pc.z1); } }
    else if (pc.mesh) { for (let i = 0; i + 2 < pc.positions.length; i += 3) add(pc.positions[i], pc.positions[i + 1], pc.positions[i + 2]); }
    else if (pc.bar) { const r = (pc.dia || 0) / 2; for (const [x, y, z] of pc.path) { add(x - r, y - r, z - r); add(x + r, y + r, z + r); } }
  }
  if (x0 === Infinity) return [0, 0, 0, 0, 0, 0];
  return [x0, y0, z0, x1, y1, z1];
}
