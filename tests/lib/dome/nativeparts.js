/* SPDX-License-Identifier: Apache-2.0 */
/**
 * nativeparts.js — which parts of a dome a host may write as ITS OWN objects, and what to call every part (0.12.1 DOME.13, lane bimnative). Host-free; millimetres.
 *
 * BimCraft draws floors by outline, ramps and stairs with its own tools; a person selects those, drags their grips, changes them in Properties and moves them. The generator's
 * floors, raised areas, straight ways down and flights of steps are exactly such objects, so with the host's choice "Floors, raised areas and ramps as BimCraft objects" the
 * BimCraft host writes them through BimCraft's own functions instead of as bare solids. This file decides, per element, WHAT each becomes and with which figures:
 *
 *   native: 'floor'  { outline, holes, level, offset, thickness }   an upper floor or a raised area   → BimCraft's Floor by outline (IfcSlab, CadCraft_DrawnFloor)
 *   native: 'ramp'   { start (the foot), angle, width, rise, slope, landing, maxRise, thickness }   a straight way down  → BimCraft's Ramp "up a rise" (CadCraft_Ramp)
 *   native: 'stair'  { start (the foot), angle, width, rise, riserMax, tread }   a flight of steps    → BimCraft's Stair "up a rise" (CadCraft_Stair)
 *
 * What stays the generator's own mesh, and why (`info.kept`): the perimeter ramp that follows the shell (its outer edge follows the dome and its width may vary: BimCraft's Ramp tool
 * draws a straight rectangle or a circle arc of constant width), a way down that turns a quarter, a ring (torus) floor, a floor that is not a prism, and a raised area that stands out
 * through an entry (two prisms).
 *
 * `nativeParts(result)` → { elements, info }: the element list with each native part's container and children replaced by ONE element carrying `native`, `spec`, `covers` (the keys it
 * replaces). `displayNames(elements)` → Map(key → readable name) for every element: "Floor 1", "Raised area 1", "Steps 1", "Ramp 1", "Perimeter ramp 1" (a flight or landing:
 * "Ramp 1 flight 1"). `hashOf(values)` is the short hash a host stores with what it wrote, so a later placement can tell an edited object from an untouched one.
 */
const TAU = 2 * Math.PI;
export const CIRCLE_POINTS = 48;   // a circular floor is a 48-sided polygon inside the circle (its vertices are the grips): 0.4 % less area, never into the concrete

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rnd = (v, dp = 2) => Math.round(v * 10 ** dp) / 10 ** dp;

/** A polygon that is a circle about a centre (all its points within 0.1 % of one radius) as the 48-point polygon inside it; any other polygon as it is. Keeps the winding. */
export function simplifyCircle(poly, n = CIRCLE_POINTS) {
  if (!Array.isArray(poly) || poly.length < 12) return poly;
  let sx = 0, sy = 0;
  for (const p of poly) { sx += p[0]; sy += p[1]; }
  const c = [sx / poly.length, sy / poly.length], rs = poly.map((p) => dist(p, c)), r = Math.min(...rs);
  if (!(r > 0) || Math.max(...rs) - r > 1e-3 * r) return poly;
  let area = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; }
  const sg = area < 0 ? -1 : 1, a0 = Math.atan2(poly[0][1] - c[1], poly[0][0] - c[0]);
  return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(a0 + (sg * i * TAU) / n), c[1] + r * Math.sin(a0 + (sg * i * TAU) / n)]);
}

/** The outline of a floor-like element as { outline, holes, z0, z1 }, or { why } when a BimCraft floor cannot describe it. */
function prism(e) {
  const pcs = (e.pieces || []).filter(Boolean);
  if (pcs.length !== 1) return { why: pcs.length ? 'pieces' : 'empty' };
  const pc = pcs[0];
  if (pc.ext) return { outline: simplifyCircle(pc.outline), holes: (pc.holes || []).map((h) => simplifyCircle(h)), z0: pc.z0, z1: pc.z1 };
  if (pc.rev && Array.isArray(pc.profile)) {
    const P = pc.profile, ys = P.map((p) => p[1]), z0 = Math.min(...ys), z1 = Math.max(...ys);
    if (P.some((p) => p[0] > 0.5 && p[0] < 1e-6 + Math.min(...P.filter((q) => q[0] > 0.5).map((q) => q[0])) && false)) return { why: 'ring' };
    if (Math.min(...P.map((p) => p[0])) > 0.5) return { why: 'ring' };   // a ring floor (torus): its inner edge is not on the axis
    const at = (z) => Math.max(0, ...P.filter((p) => Math.abs(p[1] - z) < 1e-6).map((p) => p[0]));
    const r = Math.min(at(z0), at(z1));   // the smaller of the two radii: the slab never enters the concrete
    if (!(r > 100)) return { why: 'empty' };
    const [cx, cy] = pc.at || [0, 0];
    return { outline: Array.from({ length: CIRCLE_POINTS }, (_, i) => [cx + r * Math.cos((i * TAU) / CIRCLE_POINTS), cy + r * Math.sin((i * TAU) / CIRCLE_POINTS)]), holes: [], z0, z1 };
  }
  return { why: 'pieces' };
}

const sum = (list, f) => list.reduce((t, x) => t + (f(x) || 0), 0);
const unit = (v) => { const h = Math.hypot(v[0], v[1]) || 1; return [v[0] / h, v[1] / h]; };

/**
 * → { elements, info: { floors, raised, ramps, steps, replaced (the design's elements that became one of those), kept: [{ key, name, why }] } }.
 * `why` is one of: perimeter, turned, ring, pieces, entry, none (no layout to read).
 */
export function nativeParts(result) {
  const els = (result.built && result.built.elements) || [], rows = result.ramps || null;
  const names = displayNames(els);
  const info = { floors: 0, raised: 0, ramps: 0, steps: 0, replaced: 0, kept: [] };
  const swap = new Map();   // first replaced element key → the native element; the other keys it covers are dropped
  const drop = new Set();
  const keep = (e, why) => info.kept.push({ key: e.key, name: names.get(e.key) || e.name, why });
  // floors and raised areas
  for (const e of els) {
    const isFloor = /^floor\d+$/.test(e.key) && e.ifc === 'IFCSLAB', isRaised = /^platform\d+$/.test(e.key) && e.ifc === 'IFCSLAB';
    if (!isFloor && !isRaised) continue;
    const p = prism(e);
    if (p.why) { keep(e, isRaised && (e.pieces || []).length > 1 ? 'entry' : p.why); continue; }
    const level = Number.isFinite(e.level) && e.level > 0 ? e.level : 0, thickness = p.z1 - p.z0;
    if (!(thickness >= 10)) { keep(e, 'pieces'); continue; }
    swap.set(e.key, { ...e, native: 'floor', name: names.get(e.key) || e.name, objectType: names.get(e.key) || e.name, pieces: [], covers: [e.key],
      spec: { outline: p.outline, holes: p.holes, level, offset: rnd(p.z1 - level, 4), thickness: rnd(thickness, 4), frame: e.frame || null } });   // frame (0.12 DOME.30): a framed floor
    if (isFloor) info.floors++; else info.raised++;
  }
  // 0.12 DOME.28: the ceiling over the top floor: BimCraft's own ceiling drawn by outline (a ring's ceiling has a hole: it stays the generator's own)
  for (const e of els) {
    if (!(e.ceiling && e.key === 'ceiling' && e.ifc === 'IFCCOVERING')) continue;
    const p = prism(e);
    if (p.why || (p.holes || []).length) { keep(e, p.why || 'ring'); continue; }
    const level = Number.isFinite(e.level) && e.level > 0 ? e.level : 0;
    swap.set(e.key, { ...e, native: 'ceiling', name: names.get(e.key) || e.name, objectType: names.get(e.key) || e.name, pieces: [], covers: [e.key],
      spec: { outline: p.outline, level, height: rnd(p.z0 - level, 4), thickness: rnd(p.z1 - p.z0, 4) } });
    info.ceilings = (info.ceilings || 0) + 1;
  }
  // straight ways down from the raised areas
  const isBody = (k) => k.ifc === 'IFCRAMPFLIGHT' || k.ifc === 'IFCSLAB' || k.ifc === 'IFCSTAIRFLIGHT';
  const kidsOf = (key) => els.filter((x) => x.parent === key && isBody(x));   // a rail or anything else that hangs on a ramp is not part of its body: it stays an element of its own
  for (const pl of (rows && rows.platforms) || []) {
    for (const dn of pl.downs || []) {
      const key = 'plat' + pl.n + (dn.kind === 'steps' ? 'steps' : 'ramp') + dn.n, parent = els.find((x) => x.key === key);
      if (!parent) continue;   // one step or none: the engine wrote nothing
      const kids = kidsOf(key), covers = [key, ...kids.map((k) => k.key)];
      const level = Number.isFinite(parent.level) && parent.level > 0 ? parent.level : 0;
      if (dn.kind === 'steps') {
        const pts = dn.guide && dn.guide.pts;
        if (!pts || pts.length < 2 || !(dn.risers >= 2)) { keep(parent, 'none'); continue; }
        const up = unit([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]]);
        swap.set(key, { ...parent, native: 'stair', name: names.get(key) || parent.name, objectType: names.get(key) || parent.name, pieces: [], covers, props: { ...(parent.props || {}) },
          qty: { volume: sum(kids, (k) => k.qty && k.qty.volume), area: sum(kids, (k) => k.qty && k.qty.area) },
          spec: { level, start: [pts[0][0], pts[0][1]], angle: rnd((Math.atan2(up[1], up[0]) * 180) / Math.PI, 6), width: dn.width, rise: pl.height, riserMax: dn.maxRiser, tread: dn.going } });
        info.steps++;
      } else {
        if (dn.kind === 'curved') {   // 0.12.1 DOME.35: a curved way down is BimCraft's own CURVED Ramp (same helix: centre line, landings along it, slope on the centre line)
          const pts = dn.guide && dn.guide.pts, R = dn.radius, hwc = dn.width / 2;
          if (!pts || pts.length < 2 || !dn.centre || !(R - hwc > 0) || dn.radiusBad || !(dn.slope * (R - hwc) / R >= 4 - 1e-9) || !(dn.sweepDeg > 0) || dn.sweepDeg > 4 * 360) { keep(parent, 'none'); continue; }
          const C = dn.centre, F = pts[0], inp2 = result.ramps.input && result.ramps.input.platforms && result.ramps.input.platforms.find((x) => x.n === pl.n), din2 = inp2 && (inp2.downs || []).find((x) => x.n === dn.n);
          swap.set(key, { ...parent, native: 'ramp', name: names.get(key) || parent.name, objectType: names.get(key) || parent.name, pieces: [], covers, props: { ...(parent.props || {}) },
            qty: { volume: sum(kids, (k) => k.qty && k.qty.volume), area: sum(kids, (k) => k.qty && k.qty.area) },
            spec: { level, start: [C[0], C[1]], angle: rnd((Math.atan2(F[1] - C[1], F[0] - C[0]) * 180) / Math.PI, 6), width: dn.width, rise: pl.height, slope: dn.slope, landing: dn.landing,
              maxRise: (din2 && din2.landingEvery > 0 ? din2.landingEvery : pl.height / Math.max(1, dn.flights)), thickness: dn.thickness, shape: 'curved', radius: R, dir: dn.sgn === 1 ? 'cw' : 'ccw' } });
          info.ramps++; info.curved = (info.curved || 0) + 1;
          continue;
        }
        if (dn.turned) { keep(parent, 'turned'); continue; }
        const poly = dn.guide && dn.guide.polys && dn.guide.polys[0];
        if (!poly || poly.length < 4 || !(dn.run > 0)) { keep(parent, 'none'); continue; }
        const M = [(poly[0][0] + poly[3][0]) / 2, (poly[0][1] + poly[3][1]) / 2], w = unit([poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]]);
        const inp = result.ramps.input && result.ramps.input.platforms && result.ramps.input.platforms.find((x) => x.n === pl.n), din = inp && (inp.downs || []).find((x) => x.n === dn.n);
        swap.set(key, { ...parent, native: 'ramp', name: names.get(key) || parent.name, objectType: names.get(key) || parent.name, pieces: [], covers, props: { ...(parent.props || {}) },
          qty: { volume: sum(kids, (k) => k.qty && k.qty.volume), area: sum(kids, (k) => k.qty && k.qty.area) },
          spec: { level, start: [M[0] + w[0] * dn.run, M[1] + w[1] * dn.run], angle: rnd((Math.atan2(-w[1], -w[0]) * 180) / Math.PI, 6), width: dn.width, rise: pl.height, slope: dn.slope, landing: dn.landing,
            maxRise: (din && din.landingEvery > 0 ? din.landingEvery : pl.height / Math.max(1, dn.flights)), thickness: dn.thickness } });
        info.ramps++;
      }
    }
  }
  for (const e of els) if (/^pramp\d+$/.test(e.key) && e.container) keep(e, 'perimeter');
  // a container the generator keeps (the perimeter ramp, a ramp that turns): ONE element with all its flights and landings as its own body, so a click selects it whole, it has one name,
  // one row in the Model list and one set of dome properties (an aggregate with no body of its own is only ever picked part by part)
  for (const e of els) {
    if (!e.container || swap.has(e.key) || !/^(plat\d+ramp\d+|pramp\d+)$/.test(e.key)) continue;
    const kids = kidsOf(e.key);
    if (!kids.length) continue;
    swap.set(e.key, { ...e, container: false, pieces: kids.flatMap((k) => k.pieces || []), covers: [e.key, ...kids.map((k) => k.key)], merged: kids.length, props: { ...(e.props || {}), Parts: kids.length },
      qty: { ...(e.qty || {}), volume: sum(kids, (k) => k.qty && k.qty.volume) || (e.qty && e.qty.volume) || 0, area: sum(kids, (k) => k.qty && k.qty.area) || (e.qty && e.qty.area) || 0 } });
    info.merged = (info.merged || 0) + 1;
  }
  const covered = new Set();
  for (const s of swap.values()) for (const k of s.covers) covered.add(k);
  const out = [];
  for (const e of els) {
    if (swap.has(e.key)) { out.push(swap.get(e.key)); continue; }
    if (covered.has(e.key)) continue;
    out.push(e.parent && swap.has(e.parent) && swap.get(e.parent).native ? { ...e, parent: undefined } : e);   // what hung on a replaced ramp or steps is contained in the storey now
  }
  for (const s of swap.values()) info.replaced += s.covers.length;
  info.merged = info.merged || 0;
  return { elements: out, info };
}

/** The readable name of every element: floors "Floor 1", raised areas "Raised area 1", flights of steps "Steps 1", ramps down "Ramp 1", the ramp round the shell "Perimeter ramp 1"; a flight or landing "<ramp> flight 1" / "landing 1". */
export function displayNames(elements) {
  const out = new Map();
  let steps = 0, ramps = 0;
  for (const e of elements) {
    let m;
    if ((m = /^floor(\d+)$/.exec(e.key)) && e.ifc === 'IFCSLAB') out.set(e.key, 'Floor ' + m[1]);
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    else if ((m = /^platform(\d+)$/.exec(e.key))) out.set(e.key, 'Raised area ' + m[1]);
    else if (/^plat\d+steps\d+$/.test(e.key) && (e.container || e.merged)) out.set(e.key, 'Steps ' + (++steps));
    else if (/^plat\d+ramp\d+$/.test(e.key) && (e.container || e.merged)) out.set(e.key, 'Ramp ' + (++ramps));
    // i18n-ignore: an element name or object type stored in the model and written into the IFC file
    else if (/^pramp(\d+)$/.test(e.key) && (e.container || e.merged)) out.set(e.key, 'Perimeter ramp ' + /^pramp(\d+)$/.exec(e.key)[1]);
  }
  for (const e of elements) {
    if (out.has(e.key) || !e.parent || !out.has(e.parent)) continue;
    const kind = /(flight|landing)/i.exec(e.name || ''), last = /(\d+)\s*$/.exec(e.name || '');
    out.set(e.key, out.get(e.parent) + (e.ifc === 'IFCSTAIRFLIGHT' ? ' flight' : kind ? ' ' + kind[1].toLowerCase() + (last ? ' ' + last[1] : '') : ''));
  }
  return out;
}

/** A short hash (53 bits, as 14 hex digits) of any plain value: numbers in it are rounded by the CALLER (a host rounds what it read back to 0.01 mm). */
export function hashOf(value) {
  const s = JSON.stringify(value);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}
export const roundTo = (v, dp = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** dp) / 10 ** dp : v);
