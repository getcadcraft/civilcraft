/* SPDX-License-Identifier: Apache-2.0 */
/**
 * testaccess.js — can the finished board be tested? Probe access and flying-probe coverage (0.12 EC.1.2). DOM-free.
 *
 * Two electrical tests of a bare or loaded board, in the usual terms of the trade:
 *   continuity (opens)   a net is proved whole by touching two of its points, so it needs at least two reachable points;
 *   isolation (shorts)   a net is proved apart from the others by touching one of its points and measuring to the rest, so it needs at least one.
 * A point is a pad (surface-mount or through-hole) or a via that is not covered, on a side the tester can reach, big enough for the probe tip, away from the board
 * edge and from tall parts that would block the probe. The limits belong to the person's tester; EXAMPLE_PROBE holds round example numbers so the check can run.
 * They are not any maker's figures.
 *
 * Two modes: 'flying' (probes move; every reachable point counts, two points may be as close as the tip allows) and 'fixture' (a bed of needles: one needle per
 * point, so the chosen points must keep `needleSpacing` apart; points are picked greedily, nets with fewest options first, and a net that loses all its points
 * to the spacing rule is named). The result is the point list, per-net status, the coverage figures and the nets that cannot be tested, and a CSV of the points.
 * A coverage figure says what a tester COULD reach; it does not say the tester's program will test it, and it is not a certificate.
 */
import { pointPolyDist, pointInPoly, dist, polyEdges, pointSegDist } from './geom.js';
import { problem } from './board.js';
import { partHeight } from './enclosure.js';
import { msg as say } from './messages.js';

export const EXAMPLE_PROBE = { sides: 'both', minTarget: 0.5, edgeClearance: 1.0, tallPart: 3.0, tallDistance: 1.0, needleSpacing: 1.27, tentedVias: true, example: true };
export const PROBE_KEYS = ['minTarget', 'edgeClearance', 'tallPart', 'tallDistance', 'needleSpacing'];
export function cleanProbe(raw = {}) {
  const p = { ...EXAMPLE_PROBE }, problems = []; let own = 0;
  for (const k of PROBE_KEYS) { if (raw[k] === undefined || raw[k] === '' || raw[k] === null) continue; const v = Number(raw[k]); if (Number.isFinite(v) && v >= 0 && v <= 1000) { p[k] = v; own++; } else problems.push({ code: 'probe.value', key: k }); }
  if (['top', 'bottom', 'both'].includes(raw.sides)) { p.sides = raw.sides; own++; }
  if (typeof raw.tentedVias === 'boolean') { p.tentedVias = raw.tentedVias; own++; }
  p.mode = raw.mode === 'fixture' ? 'fixture' : 'flying'; p.example = own < PROBE_KEYS.length; return { probe: p, problems };
}

const edgeDist = (board, pt) => { let m = Infinity; for (const [a, b] of polyEdges(board.outline)) m = Math.min(m, pointSegDist(pt, a, b)); return pointInPoly(pt, board.outline) ? m : -m; };

/**
 * → { points: [{ id, net, x, y, side, kind, ref, pad, size }], rejected: [{ id, net, reason }], nets: [{ net, pins, points, status: 'full' | 'short-only' | 'none', picked }],
 *     coverage: { nets, full, shortOnly, none, pct: { continuity, isolation }, pins, pinsReachable }, problems, probe }.
 * Nets with a single pad have nothing to open: they count for isolation only and never as 'none' for continuity (status 'single').
 */
export function testAccess(board, rawProbe = {}) {
  const { probe } = cleanProbe(rawProbe), problems = [], items = board.items(), rejected = [], cand = [];
  const sidesOk = (s) => probe.sides === 'both' || probe.sides === s;
  const top = board.layers[0], bot = board.layers[board.layers.length - 1];
  // taller parts on each side (their courtyard + the distance the probe needs)
  const tall = board.parts.filter((p) => partHeight(p).h >= probe.tallPart).map((p) => ({ p, cy: board.courtyardWorld(p) }));
  const covered = (pt, side, ownRef) => tall.find((t) => t.p.ref !== ownRef && (t.p.side === 'bottom' ? 'bottom' : 'top') === side && pointPolyDist(pt, t.cy) < probe.tallDistance - 1e-9) || null;
  const pinsByNet = new Map(); let pins = 0;
  for (const it of items) {
    if (it.kind !== 'pad' && it.kind !== 'via') continue;
    if (it.kind === 'pad') { pins++; }
    const net = it.net || ''; if (!net) continue;
    pinsByNet.set(net, (pinsByNet.get(net) || 0) + (it.kind === 'pad' ? 1 : 0));
    const sides = it.kind === 'via' ? ['top', 'bottom'] : it.layers.length > 1 ? ['top', 'bottom'] : [it.layers[0] === top ? 'top' : 'bottom'];
    const c = it.kind === 'via' ? it.prim.a : [it.pad.x, it.pad.y], size = it.kind === 'via' ? it.prim.r * 2 : Math.min(it.pad.w, it.pad.h);
    for (const side of sides) {
      const id = it.id + (sides.length > 1 ? '@' + side : '');
      let why = null;
      if (!sidesOk(side)) why = 'side'; else if (it.kind === 'via' && probe.tentedVias) why = 'tented'; else if (size < probe.minTarget - 1e-9) why = 'small';
      else if (edgeDist(board, c) < probe.edgeClearance - 1e-9) why = 'edge';
      else { const t = covered(c, side, it.ref); if (t) why = 'tall:' + t.p.ref; }
      if (why) { rejected.push({ id, net, reason: why }); continue; }
      cand.push({ id, net, x: c[0], y: c[1], side, kind: it.kind, ref: it.ref || '', pad: it.num || '', size });
    }
  }
  let points = cand;
  if (probe.mode === 'fixture') {
    // greedy: nets with the fewest candidate points choose first; a point is dropped when it is nearer than the spacing to one already chosen on the same side
    const byNet = new Map(); for (const c of cand) { if (!byNet.has(c.net)) byNet.set(c.net, []); byNet.get(c.net).push(c); }
    const chosen = [], order = [...byNet.entries()].sort((a, b) => a[1].length - b[1].length || (a[0] < b[0] ? -1 : 1));
    const near = (c) => chosen.some((q) => q.side === c.side && dist([q.x, q.y], [c.x, c.y]) < probe.needleSpacing - 1e-9);
    for (const [, list] of order) { let got = 0; for (const c of list.sort((a, b) => b.size - a.size)) { if (got >= 2) break; if (!near(c)) { chosen.push(c); got++; } else rejected.push({ id: c.id, net: c.net, reason: 'spacing' }); } }
    points = chosen;
  }
  const nets = [...board.nets].sort().map((net) => {
    const pts = points.filter((p) => p.net === net), distinct = new Set(pts.map((p) => p.ref ? p.ref + '.' + p.pad : p.id.split('@')[0])).size, npads = pinsByNet.get(net) || 0;
    const status = distinct >= 2 ? 'full' : distinct === 1 ? (npads <= 1 ? 'single' : 'short-only') : 'none';
    return { net, pins: npads, points: distinct, status };
  });
  const count = (s) => nets.filter((n) => n.status === s).length, full = count('full'), single = count('single'), shortOnly = count('short-only'), none = count('none'), n = nets.length || 1;
  const reachablePins = new Set(points.filter((p) => p.kind === 'pad').map((p) => p.ref + '.' + p.pad)).size;
  for (const nn of nets) {
    if (nn.status === 'none') problems.push({ ...problem('access.none', say('boardlink.m.testaccess.net_has_no_point_a', { net: nn.net }), { severity: 'warning', net: nn.net }), rule: 'none', net: nn.net });
    else if (nn.status === 'short-only') problems.push({ ...problem('access.one', say('boardlink.m.testaccess.net_has_one_reachable_point', { net: nn.net }), { severity: 'info', net: nn.net }), rule: 'one', net: nn.net });
  }
  return { points, rejected, nets, probe, problems, coverage: { nets: nets.length, full, single, shortOnly, none, pct: { continuity: 100 * (full + single) / n, isolation: 100 * (full + single + shortOnly) / n }, pins, pinsReachable: reachablePins } };
}

/** The point list as CSV (net, x, y, side, kind, ref, pad). Formula-looking cells get a leading apostrophe. */
export function accessCsv(points, head = ['net', 'x', 'y', 'side', 'kind', 'ref', 'pad']) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [head.map(cell).join(','), ...points.map((p) => [p.net, p.x.toFixed(4), p.y.toFixed(4), p.side, p.kind, p.ref, p.pad].map(cell).join(','))].join('\r\n') + '\r\n';
}
