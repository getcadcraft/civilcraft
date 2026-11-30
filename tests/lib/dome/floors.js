/* SPDX-License-Identifier: Apache-2.0 */
/**
 * floors.js — floors inside the dome (0.12 DOME.7, lane shapes-rev). Host-free; millimetres.
 *
 * A dome's own floor is level 0. `floors: [{ n, level, thickness, load, hole }]` are further slabs: `level` is the height of the floor's TOP above the
 * dome's floor, `thickness` the slab, `load` a floor load in kPa, `hole` an optional rectangular stair hole { width (across), length (along the
 * direction az), az (degrees from +x, counter-clockwise), offset (distance of the hole's centre from the axis along az) }.
 *
 * Each floor is one element (IfcSlab, predefined FLOOR, with `level` set). Its edge follows the INSIDE face of the concrete at that height:
 *   - no hole: a revolved profile whose edge runs along the inside face between the slab's underside and top (exact, touching the concrete);
 *   - with a hole: an extruded prism (`{ ext: true, outline, holes, z0, z1 }`, the contract's piece for floors of any plan) with a vertical edge at the
 *     smaller of the two radii the inside face has at the slab's underside and top, so that it never enters the concrete.
 * A torus floor is a ring: its edge follows the inside face of the outer half of the tube and its inner edge the inside face of the inner half.
 *
 * Per floor (see `floorRows`): area (the top, less the hole), area with headroom (the part of the floor where the ceiling over it is at least
 * `headroom` above the floor, less the hole), clear height at the centre (up to the underside of the floor above, or to the inside of the shell), concrete volume,
 * weight and load, and remarks: above the shell, closer than the headroom to the crown, cutting through an opening, clashing with another floor,
 * the hole not fitting, too little clear height between two floors.
 *
 * `floorSupport`: 'own' = the floor stands on its own walls or columns: nothing goes onto the shell. 'shell' = it hangs on the shell as a RING LOAD at
 * its level (weight of the slab with its density, plus the floor load, on the area the floor covers less the hole), shared out round the floor's edge:
 * `ringLoads()`. membrane.js adds it to every parallel BELOW the level; bending.js puts it on the solver's pieces at that level.
 * The floor's weight uses the dome's concrete density; the floor load is counted with the dead load (same factor): this engine has no live-load
 * factor, so a spec's own factor for imposed loads is not applied to it.
 */
import { revolvedVolume } from './geometry.js';
import { MAX_FLOORS } from './model.js';
import { joistLayout, FRAMED_START } from './joists.js';   // 0.12 DOME.30

const TAU = 2 * Math.PI;
const COLOR = '#c4c4bc';
/** A ceiling's starting thickness, mm: a figure of ours, not from a standard (BimCraft's own Ceiling tool starts at the same 12.7). */
export const CEILING_THICKNESS = 12.7;

/** Area of a circle of radius r (centred on the axis) cut by the hole's rectangle, mm². Simpson over the hole's length, 1,000 strips. */
export function holeInDisk(hole, r) {
  if (!hole || !(r > 0)) return 0;
  const u0 = hole.offset - hole.length / 2, u1 = hole.offset + hole.length / 2, hw = hole.width / 2;
  const f = (u) => (Math.abs(u) >= r ? 0 : 2 * Math.min(hw, Math.sqrt(r * r - u * u)));
  const a = Math.max(u0, -r), b = Math.min(u1, r);
  if (!(b > a)) return 0;
  const n = 1000, h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}
const holeArea = (hole) => (hole ? hole.width * hole.length : 0);
/** The hole's rectangle as a clockwise polygon in plan (it is a hole in a counter-clockwise outline). */
function holePoly(hole) {
  const az = (hole.az * Math.PI) / 180, c = Math.cos(az), s = Math.sin(az), L = hole.length / 2, W = hole.width / 2;
  const at = (u, v) => [hole.offset * c + u * c - v * s, hole.offset * s + u * s + v * c];
  return [at(-L, W), at(L, W), at(L, -W), at(-L, -W)];   // from (-L, +W) to (+L, +W) to (+L, -W): clockwise when az = 0
}
const circle = (r, n = 240, cw = false) => Array.from({ length: n }, (_, i) => { const t = ((cw ? -i : i) * TAU) / n; return [r * Math.cos(t), r * Math.sin(t)]; });

/** The remarks about one floor in the engine's terms: [{ code, vars }], numbers in mm. */
/**
 * c = what the dome gives: { hs, crown (the inside face's height at the crown, mm above the floor), edge(z) → [r_lo, r_hi] the floor's radii at level z,
 *   span(z) → [r_lo, r_hi] the radii where the ceiling is at least at level z, or null above the crown, hiEdge(z0, z1) / loEdge(z0, z1) → [[r, z]…] along the
 *   inside face(s), kept (the openings that fit), torus (bool), unit(mm) → text in the person's units }.
 * → { elements, rows, problems, ring }.
 */
export function buildFloors(d, c, makeElement) {
  const list = (d.floors || []).map((f) => ({ ...f }));
  const elements = [], rows = [], problems = [];
  const topCeiling = d.topCeiling === 'ceiling';   // 0.12 DOME.28: a ceiling over the top floor (the dome's own floor when there is no other)
  if (!list.length && !topCeiling) return { elements, rows, problems, ring: [], groundClear: 0 };
  const gamma = (d.density * 9.80665) / 1000;   // kN/m³
  const U = c.text;
  for (const f of list) {
    const L = f.level, t = f.thickness, z0 = L - t, row = { n: f.n, level: L, thickness: t, load: f.load, hole: f.hole, used: false, remarks: [], area: 0, headroomArea: 0, volume: 0, weight: 0, loadKN: 0, clear: 0, clearTo: 'shell', radius: 0 };
    rows.push(row);
    if (L >= c.crown - 1e-6 || z0 < 0) { row.remarks.push('floor.above'); problems.push({ code: 'floor.above', vars: { n: f.n, level: U(L), crown: U(c.crown) } }); continue; }
    const [loT, hiT] = c.edge(L), [loB, hiB] = c.edge(z0);
    const hiMin = Math.min(hiT, hiB), loMax = Math.max(loT, loB);
    if (!(hiMin - loMax > 200)) { row.remarks.push('floor.above'); problems.push({ code: 'floor.above', vars: { n: f.n, level: U(L), crown: U(c.crown) } }); continue; }
    let hole = f.hole;
    if (hole) {
      const far = Math.hypot(hole.offset + hole.length / 2, hole.width / 2), near = Math.max(0, hole.offset - hole.length / 2);
      if (far > hiMin - 1e-6 || (c.torus && near < loMax + 1e-6) || (!c.torus && hole.offset + hole.length / 2 > hiMin) || (c.part && !c.part.holeOk(holePoly(hole), hiMin, loMax))) {
        hole = null; row.remarks.push('floor.hole'); problems.push({ code: 'floor.hole', vars: { n: f.n } });
      }
    }
    row.hole = hole; row.used = true; row.radius = hiT; row.loRadius = loT;
    const framed = f.construction === 'framed', fs = FRAMED_START(d.units), spacing = f.joistSpacing > 0 ? f.joistSpacing : fs.spacing;
    const e = makeElement('floor' + f.n, 'floors', 'IFCSLAB', 'Floor ' + f.n, framed ? 'timber' : 'concrete', COLOR, { predefined: 'FLOOR', props: { LevelMm: L, ThicknessMm: t, LoadKpa: f.load, Support: d.floorSupport, ...(framed ? { Construction: 'framed', JoistSpacingMm: spacing } : {}), ...(hole ? { HoleWidthMm: hole.width, HoleLengthMm: hole.length } : {}) } });
    e.level = L;
    if (!hole) {
      // revolved profile: the edge follows the inside face; a ring floor also has its inner edge following the inner half's inside face
      const hi = c.hiEdge(z0, L), lo = c.torus ? c.loEdge(z0, L) : [[0, z0], [0, L]];
      if (c.part) {   // 0.12.1 (partial ring): the swept part and the end half domes, from partring.js
        row.volume = 0;
        for (const x of c.part.revPieces(hi, lo, z0, L)) { e.pieces.push(x.piece); row.volume += x.volume; }
        row.area = c.part.area(hiT, loT);
      } else {
      const prof = [...hi, ...lo.slice().reverse()];
      e.pieces.push({ rev: true, profile: prof, a0: 0, a1: TAU });
      row.volume = revolvedVolume(prof);
      row.area = Math.PI * (hiT * hiT - loT * loT);
      }
    } else {
      const outer = c.part ? c.part.outline(hiMin, loMax) : circle(hiMin), holes = [holePoly(hole)];
      if (c.torus && loMax > 0 && !c.part) holes.unshift(circle(loMax, 240, true));
      e.pieces.push({ ext: true, outline: outer, holes, z0, z1: L });
      row.volume = ((c.part ? c.part.area(hiMin, loMax) : Math.PI * (hiMin * hiMin - loMax * loMax)) - holeArea(hole)) * t;
      row.area = (c.part ? c.part.area(hiT, loT) : Math.PI * (hiT * hiT - loT * loT)) - holeArea(hole);
    }
    row.construction = framed ? 'framed' : 'concrete';
    if (framed) {
      // 0.12 DOME.30: a framed floor is sheathing on joists. The figures are the joists' count and length (centre lines, one direction, cut at the edge and at the hole); the
      // volume is timber, not concrete, and the engine holds NO self-weight for it: type the whole floor's load (kPa), its own weight included.
      const outline = c.part ? c.part.outline(hiMin, loMax) : circle(hiMin), hs = [...(hole ? [holePoly(hole)] : []), ...(c.torus && loMax > 0 && !c.part ? [circle(loMax, 240, true)] : [])];
      const J = joistLayout(outline, hs, { spacing, width: fs.width, direction: 0 }), sheath = Math.min(fs.sheathing, t * 0.5);
      row.joists = { count: J.count, length: J.length, spacing, capped: J.capped };
      row.volume = J.length * fs.width * (t - sheath) + row.area * sheath;
      e.frame = { construction: 'framed', spacing, direction: 0, sheathing: sheath, width: fs.width, joists3d: false };
      e.framed = true;
      e.props.JoistCount = J.count; e.props.JoistLengthMm = Math.round(J.length);
      e.qty.joists = J.count; e.qty.joistLength = J.length;
    }
    e.qty.volume = row.volume; e.qty.area = row.area;
    row.weight = framed ? 0 : (row.volume / 1e9) * gamma;
    row.loadKN = (f.load * row.area) / 1e6;
    // the part of the floor with headroom: the ceiling over it at least d.headroom above the floor
    const sp = c.span(L + d.headroom);
    if (sp) {
      const lo = Math.max(loT, sp[0]), hi = Math.min(hiT, sp[1]);
      if (hi > lo) row.headroomArea = (c.part ? c.part.area(hi, lo) : Math.PI * (hi * hi - lo * lo)) - (hole ? holeInDisk(hole, hi) - holeInDisk(hole, lo) : 0);
    }
    elements.push(e);
    // openings the slab cuts through (the slab's span in height meets an opening's sill to head)
    for (const o of c.kept) if (o.sill < L && o.head > z0) { row.remarks.push('floor.opening'); problems.push({ code: 'floor.opening', vars: { n: f.n, opening: o.n } }); }
    if (c.crown - L < d.headroom) { row.remarks.push('floor.low'); problems.push({ code: 'floor.low', vars: { n: f.n, clear: U(c.crown - L), headroom: U(d.headroom) } }); }
  }
  // 0.12 DOME.28: the ceiling over the top floor, when asked ("Ceiling"); the default is "open to the dome" and nothing is made
  let ceiling = null;
  if (topCeiling) {
    const usedFloors = rows.filter((r) => r.used), base = usedFloors.length ? Math.max(...usedFloors.map((r) => r.level)) : 0, zc = base + d.ceilingHeight, th = CEILING_THICKNESS;
    ceiling = { level: base, height: d.ceilingHeight, z: zc, thickness: th, used: false, area: 0, volume: 0 };
    const [loB, hiB] = zc < c.crown ? c.edge(zc) : [0, 0], [loT, hiT] = zc + th < c.crown ? c.edge(zc + th) : [0, 0];
    const hiMin = Math.min(hiB, hiT), loMax = Math.max(loB, loT);
    if (!(zc + th < c.crown - 1e-6) || !(hiMin - loMax > 200)) problems.push({ code: 'ceiling.above', vars: { z: U(zc), crown: U(c.crown) } });
    else {
      const e = makeElement('ceiling', 'floors', 'IFCCOVERING', 'Ceiling', 'gypsum', COLOR, { predefined: 'CEILING', props: { LevelMm: base, HeightMm: d.ceilingHeight, ThicknessMm: th } });
      e.level = base;
      const outline = c.part ? c.part.outline(hiMin, loMax) : circle(hiMin), holes = c.torus && loMax > 0 && !c.part ? [circle(loMax, 240, true)] : [];
      e.pieces.push({ ext: true, outline, holes, z0: zc, z1: zc + th });
      ceiling.area = c.part ? c.part.area(hiMin, loMax) : Math.PI * (hiMin * hiMin - loMax * loMax);
      ceiling.volume = ceiling.area * th;
      e.qty.area = ceiling.area; e.qty.volume = ceiling.volume; e.ceiling = true;
      ceiling.used = true; ceiling.radius = hiMin;
      elements.push(e);
    }
  }
  // clear height at the centre, clashes and tight gaps: the used floors in order of level
  const used = rows.filter((r) => r.used).sort((p, q) => p.level - q.level);
  used.forEach((r, i) => {
    const up = used[i + 1];
    if (up) { r.clear = up.level - up.thickness - r.level; r.clearTo = 'floor'; if (up.level - up.thickness < r.level) { r.remarks.push('floor.clash'); problems.push({ code: 'floor.clash', vars: { n: r.n, other: up.n } }); } else if (r.clear < d.headroom) { r.remarks.push('floor.between'); problems.push({ code: 'floor.between', vars: { n: r.n, clear: U(r.clear), headroom: U(d.headroom) } }); } }
    else r.clear = c.crown - r.level;
  });
  // the ground floor's own ceiling: the clear height at the center from the dome's floor up to the underside of the lowest floor (0 = no floor)
  const groundClear = used.length ? used[0].level - used[0].thickness : 0;
  // the ring loads (dome shapes with the floors on the shell; a torus's floors stand on their own: said)
  const ring = [];
  if (d.floorSupport === 'shell') {
    if (c.torus) problems.push({ code: 'floor.torus', vars: {} });
    else for (const r of used) ring.push({ n: r.n, level: r.level, z: r.level / 1000, radius: r.radius, weight: r.weight, load: r.loadKN, area: r.area });
  }
  return { elements, rows, problems, ring, groundClear, ceiling };
}

/** The ring loads of a built design as the shell's solvers want them: [{ n, level (mm), z (m), radius (mm), weight (kN), load (kN) }]. */
export const ringLoads = (built) => (built && built.layout && built.layout.ring) || [];

/** A starting slab thickness for a floor the quick fill makes (mm): not from any standard; the person edits each floor. Same figure as the panel's "Add a floor". */
export const FLOOR_START_THICKNESS = 150;

/** The height of the crown's inside face above the dome's floor, mm, as build.js finds it: stem + rise less the foam and the shell; the highest dome of a joined design. */
export function crownOf(d) {
  const tf = Number(d.foam) || 0, sh = Number(d.shell) || 0, one = (stem, h) => (Number(stem) || 0) + (Number(h) || 0) - tf - sh;
  let c = one(d.stem, d.height);
  for (const j of Array.isArray(d.joined) ? d.joined : []) c = Math.max(c, one(j.stem === undefined || j.stem === null ? d.stem : j.stem, j.height === undefined || j.height === null ? d.height : j.height));
  return c;
}

/**
 * "Floors every": a floor list with a floor at every `storey` mm of height (the top of the first floor at `storey`, the next at 2 x storey ...) as far as the
 * dome's headroom allows: a floor stays in while the room left above its top, up to the inside of the crown, is at least `d.headroom` (what buildFloors
 * remarks as floor.low otherwise), and at most MAX_FLOORS. Each floor is a plain row the person edits: { level, thickness, load: 0 }.
 *   d: the resolved design (needs headroom, stem, height, foam, shell, joined); opt.crown overrides crownOf(d); opt.thickness (default FLOOR_START_THICKNESS).
 * → { floors, crown, storey, limit: 'headroom' | 'max' | 'storey' | 'none', next } where `limit` says why the list stops (`next` = the level the next floor would have),
 *   or 'storey' when the box has no usable storey height (empty, zero, negative, or no more than the slab itself: the lowest slab's underside would be below the floor).
 */
export function floorsEvery(d, storey, opt = {}) {
  const crown = Number.isFinite(opt.crown) ? opt.crown : crownOf(d), headroom = Number(d.headroom) || 0;
  const thickness = Number.isFinite(opt.thickness) && opt.thickness > 0 ? opt.thickness : FLOOR_START_THICKNESS;
  const out = { floors: [], crown, storey: Number(storey), limit: 'none', next: null };
  if (!(Number(storey) > thickness + 1e-9) || !Number.isFinite(Number(storey))) { out.limit = 'storey'; return out; }
  for (let k = 1; ; k++) {
    const level = k * storey;
    if (out.floors.length >= MAX_FLOORS) { out.limit = 'max'; out.next = level; break; }
    if (crown - level < headroom - 1e-9) { out.limit = 'headroom'; out.next = level; break; }
    out.floors.push({ level, thickness, load: 0, construction: 'framed' });   // 0.12 DOME.30: a new floor starts framed
  }
  return out;
}

/**
 * 0.12 DOME.11 (ramps, contract change in docs/0.12-DOME7-SPEC.md): cut general outline holes in a built floor element. holes = [[[x, y]…]…] (clockwise, each
 * inside one of the floor's outlines); `outline` = the floor's plan outline [[x, y]…] (counter-clockwise), used only to turn a revolved floor (`rev`) into an
 * extruded prism first (an `ext` floor takes the hole in the loop that holds it). Updates row.area / row.volume / row.weight and the element's qty.
 * → the area cut, mm² (0 when nothing could be cut: a hole outside every outline is refused).
 */
export function punchFloor(e, row, holes, outline = null) {
  const sh = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2; };
  const inside = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  let converted = false;
  // 0.12.1: a floor of several revolved pieces (a ring with an opening: the swept part and two half discs) becomes ONE prism on the outline given, not one copy per piece
  const pcs = e.pieces.map((pc) => { if (pc.rev && outline) { if (converted) return null; converted = true; return { ext: true, outline: outline.map((p) => [p[0], p[1]]), holes: [], z0: row.level - row.thickness, z1: row.level }; } return pc; }).filter(Boolean);
  const was = row.volume;
  let cut = 0;
  for (const h of holes) {
    if (!h || h.length < 3 || !h.every((q) => pcs.some((pc) => pc.ext && inside(pc.outline, q[0], q[1])))) continue;
    const pc = pcs.find((q) => q.ext && inside(q.outline, h[0][0], h[0][1]));
    pc.holes = [...(pc.holes || []), h.slice()]; cut += Math.abs(sh(h));
  }
  if (!(cut > 0)) return 0;
  e.pieces = pcs;
  row.area = Math.max(0, row.area - cut);
  row.volume = converted ? Math.max(0, (Math.abs(sh(outline)) - cut) * row.thickness) : Math.max(0, row.volume - cut * row.thickness);
  if (was > 0) row.weight *= row.volume / was;
  row.loadKN = (row.load * row.area) / 1e6;
  e.qty.volume = row.volume; e.qty.area = row.area;
  return cut;
}

/**
 * 0.12 DOME.11 (ramps): give a built floor a new plan outline (counter-clockwise), for a notch along the wall that a ramp needs: a single simple polygon, with no
 * hole, which every kernel extrudes the same way. `old` = the outline the floor has now (the piece's own array; for a revolved floor pass the circle it would have,
 * and the floor is first turned into an extruded prism on it). Updates row.area / row.volume / row.weight and the element's qty.
 * → the area taken away, mm² (0 when the new outline is not smaller or the floor has no such outline).
 */
export function reshapeFloor(e, row, old, next) {
  const A = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(s / 2); };
  let converted = false;
  const pcs = e.pieces.map((pc) => { if (pc.rev) { converted = true; return { ext: true, outline: old, holes: [], z0: row.level - row.thickness, z1: row.level }; } return pc; });
  const target = pcs.find((q) => q.ext && q.outline === old);
  const cut = A(old) - A(next);
  if (!target || !(cut > 0)) return 0;
  const was = row.volume;
  target.outline = next; e.pieces = pcs;
  const holesA = (target.holes || []).reduce((t, h) => t + A(h), 0);
  row.area = Math.max(0, row.area - cut);
  row.volume = converted ? Math.max(0, (A(next) - holesA) * row.thickness) : Math.max(0, row.volume - cut * row.thickness);
  if (was > 0) row.weight *= row.volume / was;
  row.loadKN = (row.load * row.area) / 1e6;
  e.qty.volume = row.volume; e.qty.area = row.area;
  return cut;
}
