/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine; messages are keys the host words */
/**
 * refrigerant.js — split, multi-split and VRF refrigerant pipes on the MEP.1 router (0.10 MEP.4, suggestion #1559). DOM-free, app-free.
 * The liquid and gas lines are routed as ONE path (routeNetwork with a bundle as wide as both tubes and the gap between them), then drawn
 * as two parallel pipes: each corner of the path turns the offset the same way the path turns (parallel transport), so the pair never
 * crosses. Where an indoor unit's branch leaves the trunk, each line gets a BRANCH KIT (a refnet joint, not a tee): the trunk is CUT there
 * (it ends on the kit's inlet and starts again on its straight outlet, at the size for what it still carries), and the branch pair starts on
 * the kit's side outlet, `offset` mm out of the plane of the two lines, so it passes over (or beside) the other line. Every line ends exactly
 * on its own port: gas to gas, liquid to liquid. Condensate drains are MEP.2's gravity rule (gravity.js, called by the host). NO product
 * data: tube sizes come from the person's own line-set table (`rules.lineSet`) or from the units' ports; the limits (length, height
 * difference) and equivalent lengths are typed by the person; a limit left out is not checked.
 *
 *   planRefrigerant({ outdoor: { p, out, liquid, gas, ports? }, indoors: [{ id, p, out, capacity?, liquid?, gas?, ports? }], obstacles?, rules, limits?, clearance? })
 *     liquid / gas  { key, od } (mm) the unit's own port sizes
 *     ports  { liquid: [x,y,z], gas: [x,y,z] } the real port points
 *     rules  { lineSet(capacity) → { liquid: {key, od}, gas: {key, od} } | null (the person's table, by what a pipe carries), gap (mm between the tubes, default 25),
 *              minLeg (mm, the shortest leg the host's bends allow; or minLegOf(od)), kitLength (mm, 200), kitOffset (mm, the side outlet's least offset, 80),
 *              kitLead (mm straight out of the side outlet, 150), equivalent(kind 'bend'|'kit', line, sizeKey) → mm (the MAKER'S values, typed: none is shipped) }
 *     limits { maxTotal, maxLongest, maxOutdoorAbove, maxOutdoorBelow, maxIndoorIndoor } mm, any left out = not checked (the maker's, typed)
 *   → { ok, runs: [{ role: 'trunk'|'branch', line: 'liquid'|'gas', points, size, od, capacity, terminal, from, to }],
 *       kits: [{ at, branch, capacity, through, length, offset, f, o, parts: [{ line, at, in: {key, od}, a: {…}, b: {…} }] }],
 *       checks: [{ key, id?, value, limit, ok }], lengths: { total, longest, perUnit: { id → mm } } (the gas line as drawn, the kits' length included),
 *       equivalent: the same with the typed values added | null, heights: { id → indoor − outdoor (mm) }, failed, notes, clash }
 *     from / to  what an end stands on: { outdoor: true } | { unit: id } | { kit: index, port: 'inlet'|'branch-a'|'branch-b' } | null (left short of its port)
 *     kit.f / kit.o  unit vectors: the way the trunk runs through the kit, and the way its side outlet is offset; parts[].at = the middle of the
 *       kit on that line (inlet at −f·length/2, straight outlet at +f·length/2, side outlet at +f·length/2 + o·offset)
 *     errors: route.js's and network.js's, 'no-kit' (no straight length of the trunk takes the joint), 'limit-…'
 *     notes: 'port-offset' (an end could not be carried on to its port), 'size-mismatch' (the trunk's size is not the outdoor unit's connection size), 'pair-clash' (two lines touch: move a unit or draw it by hand), 'clash', 'limits-not-set', 'equivalent-lengths'
 *   offsetPath(points, lateral, off) → the polyline moved `off` mm to the side, by parallel transport · lateralAt(points, lateral, s) · portLateral(points, ports)
 */
import { routeNetwork, sliceLine, lineLength, sectionMax } from './network.js';
import { legsOf, lengthOf, hitsObstacle } from './route.js';
import { arcOf } from './gravity.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (v) => { const L = Math.hypot(...v) || 1; return v.map((x) => x / L); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dirs = (pts) => pts.slice(1).map((p, i) => norm(sub(p, pts[i])));
/** The side vector of a first leg: horizontal and across it (a vertical leg: along X). */
export function lateral0(points) {
  const d = dirs(points)[0];
  if (!d) return [1, 0, 0];
  const l = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : norm(cross(d, [0, 0, 1]));
  return l;
}
/** 0.13 MEP.4: the side vector a pair needs to meet two ports that stand one above the other (the liquid port higher: up; lower: down) when its first leg is level;
 *  null when the ports are side by side (or unknown) and the usual side vector does. */
export function stackedLateral(points, ports) {
  if (!ports?.gas || !ports?.liquid) return null;
  const v = sub(ports.liquid, ports.gas), h = Math.hypot(v[0], v[1]);
  if (!(Math.abs(v[2]) > 1 && Math.abs(v[2]) > 2 * h)) return null;
  const d = dirs(points)[0];
  if (!d || Math.abs(d[2]) > 0.1) return null;
  return [0, 0, v[2] > 0 ? 1 : -1];
}
/** The side vector on every leg: carried round each corner by the same turn the path makes (so a pair stays a pair). */
function laterals(points, L0) {
  const d = dirs(points), out = [L0];
  for (let i = 1; i < d.length; i++) {
    const a = d[i - 1], b = d[i], n = cross(a, b), L = out[i - 1];
    // rotation about n taking a to b (90°): a→b, b→−a, n→n
    const la = dot(L, a), lb = dot(L, b), ln = dot(L, norm(n));
    const nn = norm(n);
    out.push(norm([0, 1, 2].map((k) => la * b[k] - lb * a[k] + ln * nn[k])));
  }
  return out;
}
export function offsetPath(points, L0, off) {
  const d = dirs(points), Ls = laterals(points, L0), out = [];
  out.push(points[0].map((v, k) => v + Ls[0][k] * off));
  // a corner of the offset line: both offset lines meet at p + off (L − (L·b) a), L the side vector before the corner, a and b the legs
  for (let i = 1; i < points.length - 1; i++) { const a = d[i - 1], b = d[i], L = Ls[i - 1], lb = dot(L, b); out.push(points[i].map((v, k) => v + off * (L[k] - lb * a[k]))); }
  out.push(points[points.length - 1].map((v, k) => v + Ls[Ls.length - 1][k] * off));
  return out;
}
export function lateralAt(points, L0, s) {
  const Ls = laterals(points, L0);
  let acc = 0;
  for (let i = 1; i < points.length; i++) { acc += Math.hypot(...sub(points[i], points[i - 1])); if (acc > s + 1e-6) return Ls[i - 1]; }
  return Ls[Ls.length - 1];
}

/** The side vector the pair needs at the outdoor unit: from its gas port to its liquid port, square to the first leg; null when they do not say. */
export function portLateral(points, ports) {
  if (!ports?.gas || !ports?.liquid) return null;
  const d = dirs(points)[0];
  if (!d) return null;
  const v = sub(ports.liquid, ports.gas), w = v.map((x, k) => x - dot(v, d) * d[k]);
  const k = [0, 1, 2].reduce((a, b) => (Math.abs(w[b]) > Math.abs(w[a]) ? b : a), 0), rest = Math.hypot(...w.filter((x, i) => i !== k));
  if (!(Math.abs(w[k]) > 1 && Math.abs(w[k]) > 2 * rest)) return null;
  return [0, 1, 2].map((i) => (i === k ? Math.sign(w[k]) : 0));
}
const axisOfLeg = (a, b) => [0, 1, 2].reduce((m, k) => (Math.abs(b[k] - a[k]) > Math.abs(b[m] - a[m]) ? k : m), 0);
/** Same points and straight-through corners dropped. */
function tidy(pts) {
  const out = [];
  for (const p of pts) if (!out.length || Math.hypot(...sub(p, out[out.length - 1])) > 0.05) out.push(p.slice());
  for (let i = out.length - 2; i >= 1; i--) if (dot(norm(sub(out[i], out[i - 1])), norm(sub(out[i + 1], out[i]))) > 1 - 1e-9) out.splice(i, 1);
  return out;
}
/** The head of a path moved by v: on each axis the points move up to the first leg along that axis, which takes it up (longer or shorter). null: that leg gets too short. */
function shiftHead(points, v, minLeg) {
  const out = points.map((p) => p.slice());
  for (let k = 0; k < 3; k++) {
    if (Math.abs(v[k]) < 1e-6) continue;
    for (let i = 0; i < out.length; i++) {
      out[i][k] += v[k];
      if (i + 1 < out.length && axisOfLeg(points[i], points[i + 1]) === k) {
        const was = points[i + 1][k] - points[i][k], now = out[i + 1][k] - out[i][k];
        if (was * now <= 0 || Math.abs(now) < minLeg - 1e-9) return null;
        break;
      }
    }
  }
  return out;
}
/** The end of a path carried to `target` (the first point stays): a leg along the axis takes it up, else a jog is put into a long leg. null: no room. */
function snapTail(points, target, minLeg, jog = []) {
  let pts = points.map((p) => p.slice());
  for (let k = 0; k < 3; k++) {
    const d = target[k] - pts[pts.length - 1][k];
    if (Math.abs(d) < 0.05) continue;
    const next = pts.map((p) => p.slice());
    let done = false;
    if (!jog.includes(k)) for (let i = next.length - 1; i >= 1; i--) {
      next[i][k] += d;
      if (axisOfLeg(pts[i - 1], pts[i]) !== k) continue;
      const was = pts[i][k] - pts[i - 1][k], now = next[i][k] - next[i - 1][k];
      done = was * now > 0 && Math.abs(now) >= minLeg - 1e-9;
      break;
    }
    if (done) { pts = next; continue; }
    if (Math.abs(d) < minLeg - 1e-9) return null;
    let j = -1;
    for (let i = pts.length - 1; i >= 1; i--) if (axisOfLeg(pts[i - 1], pts[i]) !== k && Math.hypot(...sub(pts[i], pts[i - 1])) >= 2 * minLeg + 2) { j = i; break; }
    if (j < 0) return null;
    // near the far end of that leg (by the unit), clear of its corner
    const a = pts[j - 1], b = pts[j], L = Math.hypot(...sub(b, a)), back = Math.min(L / 2, Math.max(150, minLeg + 40)), m = b.map((v, i) => v + (a[i] - v) * back / L), m2 = m.slice();
    m2[k] += d;
    pts = [...pts.slice(0, j), m, m2, ...pts.slice(j).map((p) => p.map((v, i) => (i === k ? v + d : v)))];
  }
  pts[pts.length - 1] = target.slice();
  return pts;
}
/** Both lines of a pair carried to their ports (`to` = { gas, liquid }, a missing one stays): where taking the difference up in an earlier leg would lay one
 *  line on the other, it is taken up by a jog near the end instead. → { gas, liquid } paths, null for a line that cannot get there. */
function snapPair(pts, to, minLeg) {
  let first = null;
  for (const jog of [[], [2], [1], [0], [0, 1, 2]]) {
    const out = {};
    for (const line of ['gas', 'liquid']) out[line] = to[line] ? snapTail(pts[line], to[line], minLeg[line], jog) : pts[line];
    if (!out.gas || !out.liquid) { first ||= out; continue; }
    if (!linesTouch([{ points: out.gas, od: minLeg.od.gas }, { points: out.liquid, od: minLeg.od.liquid }])) return out;
    if (!first?.gas || !first?.liquid) first = out;
  }
  const over = to.gas && to.liquid && hop(pts, to, minLeg);
  return over && !linesTouch([{ points: over.gas, od: minLeg.od.gas }, { points: over.liquid, od: minLeg.od.liquid }]) ? over : first;
}
/** The pair arrives the wrong way round for the two ports: on the last leg the liquid line steps up, both move across (the gas under it), the liquid steps down. */
function hop(pts, to, minLeg) {
  const u = axisOfLeg(...pts.gas.slice(-2));
  if (axisOfLeg(...pts.liquid.slice(-2)) !== u) return null;
  const diff = (line) => to[line].map((v, k) => v - pts[line][pts[line].length - 1][k]);
  const dg = diff('gas'), dl = diff('liquid');
  const s = [0, 1, 2].filter((k) => k !== u).sort((a, b) => Math.abs(dg[b]) - Math.abs(dg[a]))[0], n = 3 - u - s;
  if (Math.abs(dg[n]) > 0.05 || Math.abs(dl[n]) > 0.05) return null;
  const h = (minLeg.od.gas + minLeg.od.liquid) / 2 + 25, step = Math.max(minLeg.gas, minLeg.liquid, h) + 10;
  if (Math.abs(dg[s]) < minLeg.gas || Math.abs(dl[s]) < minLeg.liquid) return null;
  const build = (line, make) => {
    const p = pts[line], a = p[p.length - 2], end = to[line], dir = Math.sign(end[u] - a[u]);
    if (!dir || Math.abs(end[u] - a[u]) < 4 * step) return null;
    // a point on the last leg, `back` short of the port, moved `up` and (across = 1) over to the port's line
    const at = (back, across, up) => a.map((v, k) => (k === u ? end[u] - dir * back : k === s ? (across ? end[s] : v) : k === n ? v + up : v));
    return tidy([...p.slice(0, -1), ...make(at), end.slice()]);
  };
  const gas = build('gas', (at) => [at(2 * step, 0, 0), at(2 * step, 1, 0)]);
  const liquid = build('liquid', (at) => [at(3 * step, 0, 0), at(3 * step, 0, h), at(3 * step, 1, h), at(step, 1, h), at(step, 1, 0)]);
  return gas && liquid ? { gas, liquid } : null;
}
/** Do two drawn lines run into each other? (orthogonal legs as boxes of their tube) */
function linesTouch(runs) {
  const boxes = runs.map((r) => legsOf(r.points).map((l) => { const k = axisOfLeg(l.a, l.b); return [0, 1, 2].map((i) => [Math.min(l.a[i], l.b[i]) - (i === k ? 0 : r.od / 2), Math.max(l.a[i], l.b[i]) + (i === k ? 0 : r.od / 2)]); }));
  for (let a = 0; a < runs.length; a++) for (let b = a + 1; b < runs.length; b++) for (const x of boxes[a]) for (const y of boxes[b]) if ([0, 1, 2].every((i) => Math.min(x[i][1], y[i][1]) - Math.max(x[i][0], y[i][0]) > 0.5)) return true;
  return false;
}

export function planRefrigerant(opt) {
  const R = opt.rules || {}, gap = R.gap ?? 25, failed = [], notes = [];
  const empty = (f) => ({ ok: false, runs: [], kits: [], checks: [], failed: f, notes, lengths: null, equivalent: null, heights: {} });
  const units = (opt.indoors || []).filter((u) => u && u.p);
  if (!units.length) return empty([{ id: null, error: 'no-terminals' }]);
  const pair = (cap, u) => {
    const t = R.lineSet && cap > 0 ? R.lineSet(cap) : null;
    const liquid = t?.liquid || u?.liquid || opt.outdoor.liquid, gas = t?.gas || u?.gas || opt.outdoor.gas;
    return { liquid, gas, w: liquid.od + gas.od + gap };
  };
  const secOf = (cap, u) => { const q = pair(cap, u); return { shape: 'round', w: q.w, h: Math.max(q.liquid.od, q.gas.od), key: q.gas.key + '/' + q.liquid.key, pair: q }; };
  const total = units.reduce((n, u) => n + (u.capacity || 1), 0);
  const net = routeNetwork({
    source: { p: opt.outdoor.p, out: opt.outdoor.out, section: secOf(total, null) }, pipe: true, clearance: opt.clearance ?? 25, obstacles: opt.obstacles || [], zones: opt.zones && opt.zones.length ? opt.zones : undefined,
    terminals: units.map((u) => ({ id: u.id, p: u.p, out: u.out, flow: u.capacity || 1, section: secOf(u.capacity || 1, u) })), sizeFor: (c) => secOf(c, null),
  });
  if (!net.ok) return empty(net.failed);
  for (const f of net.failed) failed.push(f);
  const main = net.paths[0], d0 = dirs(main.points)[0], op = opt.outdoor.ports;
  const pl = portLateral(main.points, op), L0 = pl || lateral0(main.points);
  const big = pair(total, null), odMax = Math.max(big.liquid.od, big.gas.od);
  // one spacing for the whole network, so a kit's three ends and the pair on both sides of it line up; the outdoor unit's own port spacing when it is wider
  const portGap = pl ? Math.abs(dot(sub(op.liquid, op.gas), pl)) : 0;
  const sep = Math.max((big.liquid.od + big.gas.od) / 2 + gap, portGap);
  const minLegOf = (od) => (R.minLegOf ? R.minLegOf(od) : R.minLeg ?? 0);
  const minLeg = minLegOf(odMax);
  const legs = legsOf(main.points), start = []; { let a = 0; for (const l of legs) { start.push(a); a += l.len; } }
  const mainLen = lengthOf(main.points);
  const at = (s) => { let i = 0; while (i < legs.length - 1 && s > start[i] + legs[i].len) i++; const d = norm(sub(legs[i].b, legs[i].a)); return legs[i].a.map((v, k) => v + d[k] * (s - start[i])); };
  // ---- the joints: where each one sits on a straight leg of the trunk, and the branch that leaves its side outlet ----
  const room = sep / 2 + 2 * odMax + 10, offset = Math.max(R.kitOffset ?? 80, 3 * big.gas.od), lead = Math.max(R.kitLead ?? 150, sep / 2 + minLeg + 10);
  const joints = [];
  let after = 0;
  for (const t of net.tees.map((t) => ({ ...t, s: arcOf(main.points, t.at) })).sort((a, b) => a.s - b.s)) {
    const br = net.runs.find((x) => x.role === 'branch' && x.path === t.branch);
    if (!br) continue;
    const u = units.find((x) => x.id === br.terminal), i = t.leg, f = norm(sub(legs[i].b, legs[i].a));
    const lo = Math.max(start[i] + (i === 0 ? 50 : room), after + 50), hi = start[i] + legs[i].len - (i === legs.length - 1 ? 50 : room);
    const length = [R.kitLength ?? 200, 150, 120].find((x) => lo + x <= hi + 1e-9);
    let made = null;
    if (length) {
      const Lat = lateralAt(main.points, L0, t.s - 1e-3), c = norm(cross(f, Lat)).map((v) => Math.round(v));
      const db = norm(sub(br.points[1], br.points[0])), to = sub(u.p, t.at);
      const score = (o) => 1e9 * dot(o, db) + dot(o, to) + 0.5 * o[2];
      const so = Math.max(lo + length, Math.min(hi, t.s - lead));
      for (const o of [c, c.map((v) => -v || 0)].sort((a, b) => score(b) - score(a))) {
        if (dot(o, db) < -0.5) continue;
        const shift = [0, 1, 2].map((k) => f[k] * (so + lead - t.s) + o[k] * offset);
        const moved = shiftHead(br.points, shift, minLeg);
        if (!moved) continue;
        const centre = tidy([at(so).map((v, k) => v + o[k] * offset), ...moved]);
        made = { s0: so - length, s1: so, length, f, o, Lat, centre, unit: u, flow: br.flow };
        break;
      }
    }
    if (!made) { failed.push({ id: br.terminal, error: 'no-kit' }); continue; }
    joints.push(made); after = made.s1;
  }
  // ---- the trunk: each line drawn whole from the outdoor port to the farthest unit's port, then cut at the joints ----
  const last = units.find((x) => x.id === main.terminal);
  const runs = [], kits = [];
  const short = () => { if (!notes.includes('port-offset')) notes.push('port-offset'); };
  const limits = (q) => ({ gas: minLegOf(q.gas.od), liquid: minLegOf(q.liquid.od), od: { gas: q.gas.od, liquid: q.liquid.od } });
  const ends = { gas: { from: { outdoor: true }, to: { unit: last.id } }, liquid: { from: { outdoor: true }, to: { unit: last.id } } };
  const start0 = {};
  for (const [line, side] of [['gas', -1], ['liquid', 1]]) {
    let pts = offsetPath(main.points, L0, side * sep / 2);
    if (op?.[line]) { const p = snapTail(pts.slice().reverse(), op[line], minLegOf(big[line].od)); if (p) pts = p.reverse(); else { ends[line].from = null; short(); } }
    start0[line] = pts;
  }
  const whole = snapPair(start0, { gas: last.ports?.gas, liquid: last.ports?.liquid }, limits(big));
  for (const line of ['gas', 'liquid']) if (!whole[line]) { whole[line] = start0[line]; ends[line].to = null; short(); }
  /** Where a station of the centre line lies on one of the lines: the leg that runs the same way and holds that coordinate, nearest the centre. */
  const cutAt = (pts, st, f) => {
    const c = at(st), k = [0, 1, 2].find((i) => Math.abs(f[i]) > 0.5);
    let best = null;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (axisOfLeg(a, b) !== k || (b[k] - a[k]) * f[k] <= 0 || c[k] < Math.min(a[k], b[k]) || c[k] > Math.max(a[k], b[k])) continue;
      const p = a.map((v, n) => (n === k ? c[k] : v)), off = Math.hypot(...sub(p, c));
      if (!best || off < best.off) best = { i, p, off };
    }
    return best;
  };
  // a unit's own pipes take its connection sizes; between the joints the table sizes the trunk by what it still carries
  const own = (u, cap) => (u.liquid && u.gas ? { liquid: u.liquid, gas: u.gas } : pair(cap, u));
  let carried = (last.capacity || 1) + joints.reduce((n, j) => n + j.flow, 0);
  const rest = { gas: whole.gas, liquid: whole.liquid }, from = { gas: ends.gas.from, liquid: ends.liquid.from };
  for (const j of joints) {
    const cuts = {};
    for (const line of ['gas', 'liquid']) { const c0 = cutAt(rest[line], j.s0, j.f), c1 = cutAt(rest[line], j.s1, j.f); if (c0 && c1 && c0.i === c1.i) cuts[line] = { c0, c1 }; }
    if (!cuts.gas || !cuts.liquid) { failed.push({ id: j.unit.id, error: 'no-kit' }); continue; }
    const n = kits.length, q = pair(carried, null), through = carried - j.flow;
    const qa = j === joints[joints.length - 1] ? own(last, through) : pair(through, null), qb = own(j.unit, j.flow);
    const parts = [], outlet = {};
    for (const line of ['gas', 'liquid']) {
      const { c0, c1 } = cuts[line];
      runs.push({ role: 'trunk', line, points: tidy([...rest[line].slice(0, c0.i), c0.p]), size: q[line].key, od: q[line].od, capacity: carried, terminal: null, from: from[line], to: { kit: n, port: 'inlet' } });
      rest[line] = [c1.p, ...rest[line].slice(c1.i)]; from[line] = { kit: n, port: 'branch-a' };
      const mid = c0.p.map((v, k) => (v + c1.p[k]) / 2);
      parts.push({ line, at: mid, in: q[line], a: qa[line], b: qb[line] });
      outlet[line] = c1.p.map((v, k) => v + j.o[k] * offset);
    }
    const at0 = parts[0].at.map((v, k) => (v + parts[1].at[k]) / 2);
    kits.push({ at: at0, branch: j.unit.id, capacity: j.flow, through, length: j.length, offset, f: j.f, o: j.o, parts });
    // the branch pair starts on the two side outlets, as far apart as the joints stand
    const apart = sub(outlet.liquid, outlet.gas), width = Math.hypot(...apart), Lat = apart.map((v) => v / width);
    const centre = [outlet.gas.map((v, k) => (v + outlet.liquid[k]) / 2), ...j.centre.slice(1)];
    // (the centre path was planned between the two lines as first drawn: its first corner is brought level with the joints' real middle)
    const level = [0, 1, 2].map((k) => (Math.abs(j.f[k]) > 0.5 ? 0 : centre[0][k] - j.centre[0][k]));
    const body = shiftHead(j.centre, level, 0) || j.centre;
    const drawn = {};
    for (const [line, side] of [['gas', -1], ['liquid', 1]]) { drawn[line] = offsetPath(tidy([centre[0], ...body.slice(1)]), Lat, side * width / 2); drawn[line][0] = outlet[line]; }
    const snapped = snapPair(drawn, { gas: j.unit.ports?.gas, liquid: j.unit.ports?.liquid }, limits(qb));
    for (const line of ['gas', 'liquid']) {
      let to = { unit: j.unit.id };
      if (!snapped[line]) { to = null; short(); }
      runs.push({ role: 'branch', line, points: tidy(snapped[line] || drawn[line]), size: qb[line].key, od: qb[line].od, capacity: j.flow, terminal: j.unit.id, from: { kit: n, port: 'branch-b' }, to });
    }
    carried = through;
  }
  const qe = own(last, carried);
  for (const line of ['gas', 'liquid']) runs.push({ role: 'trunk', line, points: tidy(rest[line]), size: qe[line].key, od: qe[line].od, capacity: carried, terminal: last.id, from: from[line], to: ends[line].to });
  if (op) for (const r of runs.filter((r) => r.from?.outdoor)) { const o0 = opt.outdoor[r.line]; if (o0 && o0.key !== r.size && !notes.includes('size-mismatch')) notes.push('size-mismatch'); }
  // ---- lengths (the gas line as drawn) and heights against the person's limits ----
  const eq = R.equivalent ? (kind, key) => Number(R.equivalent(kind, 'gas', key)) || 0 : null;
  const gas = runs.filter((r) => r.line === 'gas'), trunk = gas.filter((r) => r.role === 'trunk');
  const bends = (r) => Math.max(0, r.points.length - 2) * (eq ? eq('bend', r.size) : 0);
  const per = {}, eqPer = {}, heights = {}, checks = [];
  let straight = 0, extra = 0, before = 0, beforeEq = 0;
  trunk.forEach((r, n) => {
    const L = lengthOf(r.points);
    before += L; beforeEq += bends(r); straight += L; extra += bends(r);
    const k = kits[n];
    if (!k) { per[r.terminal] = before; eqPer[r.terminal] = before + beforeEq; return; }
    before += k.length; straight += k.length;
    const b = gas.find((x) => x.role === 'branch' && x.terminal === k.branch), bl = lengthOf(b.points), own = bends(b) + (eq ? eq('kit', b.size) : 0);
    per[k.branch] = before + bl; eqPer[k.branch] = before + bl + beforeEq + own;
    straight += bl; extra += own;
  });
  const reached = units.filter((u) => per[u.id] !== undefined);
  for (const u of reached) heights[u.id] = u.p[2] - opt.outdoor.p[2];
  if (eq) notes.push('equivalent-lengths');
  const totalLen = straight + (eq ? extra : 0), longest = Math.max(...Object.values(eq ? eqPer : per)), Lim = opt.limits || {};
  const chk = (key, value, limit, id) => { if (Number.isFinite(limit)) { const row = { key, id, value, limit, ok: value <= limit + 1e-9 }; checks.push(row); if (!row.ok) failed.push({ id: id ?? 'limits', error: 'limit-' + key, over: Math.round((value - limit) * 10) / 10 }); } };
  chk('maxTotal', totalLen, Lim.maxTotal);
  chk('maxLongest', longest, Lim.maxLongest);
  for (const u of reached) { chk('maxOutdoorAbove', -heights[u.id], Lim.maxOutdoorAbove, u.id); chk('maxOutdoorBelow', heights[u.id], Lim.maxOutdoorBelow, u.id); }
  const hs = Object.values(heights);
  chk('maxIndoorIndoor', Math.max(...hs) - Math.min(...hs), Lim.maxIndoorIndoor);
  if (!checks.length) notes.push('limits-not-set');
  if (linesTouch(runs)) notes.push('pair-clash');
  // a box one of a line's own ends sits in (the unit it starts or ends on) is not a clash
  const clash = runs.some((r) => {
    const c = r.od / 2 + (opt.clearance ?? 25) - 1, ends = [r.points[0], r.points[r.points.length - 1]];
    return hitsObstacle(r.points, (opt.obstacles || []).filter((o) => !ends.some((q) => q.every((v, k) => v >= o.min[k] - 2 * c && v <= o.max[k] + 2 * c))), c);
  });
  if (clash) notes.push('clash');
  return { ok: !failed.length, runs, kits, checks, lengths: { total: straight, longest: Math.max(...Object.values(per)), perUnit: per }, equivalent: eq ? { total: totalLen, longest, perUnit: eqPer } : null, heights, failed, notes, clash, net };
}
