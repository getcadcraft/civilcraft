/* SPDX-License-Identifier: Apache-2.0 */
/**
 * laser-plan.js — from a job's settings and the drawing's shapes and pictures to the head's moves (0.7 SU.772, session `make-07`).
 * DOM-free; imports laser-model.js, laser-geom.js, laser-image.js. The G-code (laser-gcode.js) and the preview both read this
 * plan, so what is previewed is what is sent.
 *
 *   plan(job, input) → { ops, bounds, origin, stats, warnings }
 *     input = { shapes: [{ layer, loops: [path…], closed = true }], pictures: [{ layer, x, y, w, h, pw, ph, gray }] }
 *       path = [{ x, y, b? }] (bulge arcs, see laser-geom.js); a picture is grey values (0 black … 255 white, row 0 on top) laid on
 *       the rectangle x, y (lower left), w × h (mm)
 *     MW.38: a layer's extra operations (`more`) are planned on its shapes as if each were a layer of its own, after the main one; an op of a layer with extras also carries `opNo`, `opCount`
 *       (1-based); with `together` the layer's operations run one after another before the next layer's (the group stands where its earliest mode would)
 *     ops: [{ layer, mode, speed, power, passes, moves, pause? }] in the order the laser runs them: pictures, fills, line engraving, scores,
 *       then cuts (layers of one mode in the job's order); within an operation the paths run inside-first (a loop inside another
 *       goes before it) and, at one depth, by nearest neighbour from where the head is
 *     move: { x, y, s, start?, link?, rapid?, dwell?, lead?, join?, pass? } in machine coordinates (the job's lower left corner is 0, 0 unless origin is
 *       'drawing'); s is the S value the laser burns at when it gets there (0 = laser off); `start` begins a path: a rapid (G0)
 *       to it, or, with `link`, a feed move with the laser off; a move with `rapid` crosses blank space fast with the laser off
 *       MW.34: `dwell` (s) stands at x, y with the laser on at s; `lead` marks a lead-in or lead-out, `join` the move that reaches the outline's own start; `pass: 'first'` runs on the first pass only,
 *       `pass: 'rest'` on the later passes only
 *     bounds: the box of everything that burns (overscan not counted), machine coordinates · origin: the drawing point that is 0, 0
 *     MW.98: with machine.zAxis an op carries `zs` (the Z of each pass, mm; a picture with depth steps puts `z` on its step notes instead) and stats gain zLow, zHigh; a Z outside zMin…zMax is the warning 'z-limit' { layer, pass, z }
 *     MW.99: for machine.kind 'plasma' the same plan is read by laser-plasma.js (dwell moves and perforation are ignored, Z is its own); a zero power is no warning there
 *     MW.103: with machine.rotary the bed check ignores the turning axis; warnings 'rotary-wraps' { w: covered mm, h: way round mm } and 'rotary-scan' { layer } (a fill or picture whose scan lines run along the turning axis); stats.rotary = rotaryStats
 *     stats: { burn, travel (mm), time (s, without acceleration), paths, moves, passes }
 *     warnings: [{ code, layer?, … }] 'no-geometry' 'open-fill' 'zero-power' 'shape-skipped' 'picture-skipped' 'out-of-bed' 'empty-layer' 'lead-skipped' (n shapes) 'start-dropped' (n starts) 'mask-missing' (picture burns whole) 'mask-open' (n open shapes ignored)
 */
import { ORDER, sValue, layerOps } from './laser-model.js';
import { flatten, bounds as boxOf, depths, hatch, unrotate, orderPaths, area, nearestOnLoop, rotateTo, orient, walkLoop, smoothStartTangent, holders, scrapNormal, leadPoints, crossesLoops } from './laser-geom.js';
import { rotaryStats } from './laser-rotary.js';
import { resample, dither, runs, coverage, maskLevels, depthSteps } from './laser-image.js';

const RAPID_GAP = 5;
export const START_TOL = 0.25;        // mm: how near a chosen start point must lie to an outline to belong to it (MW.34)           // mm of blank in a line crossed by a rapid instead of a feed move

export function plan(job, input = {}) {
  const warnings = [];
  const machine = job.machine, tol = machine.tol;
  const shapes = (input.shapes || []).filter((s) => s && Array.isArray(s.loops));
  const pictures = (input.pictures || []).filter((p) => p && p.w > 0 && p.h > 0 && p.pw > 0 && p.ph > 0 && p.gray);
  const layerOf = new Map(job.layers.map((l, i) => [l.name, { ...l, index: i }]));
  const active = (name) => { const l = layerOf.get(name); return l && l.mode !== 'off' ? l : null; };

  // the geometry of every active layer, flattened once; bounds of everything that burns
  const items = [];                                   // { layer, loops: [{ pts, closed }] }
  let box = null;
  const grow = (b) => { box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : { ...b }; };
  for (const s of shapes) {
    const l = active(s.layer);
    if (!l) continue;
    if (l.mode === 'image') { warnings.push({ code: 'shape-skipped', layer: l.name }); continue; }
    const closed = s.closed !== false;
    if (l.mode === 'fill' && !closed && !l.more) { warnings.push({ code: 'open-fill', layer: l.name }); continue; }
    const loops = s.loops.filter((p) => Array.isArray(p) && p.length >= 2).map((p) => ({ pts: flatten(p, closed, tol), closed }));
    if (!loops.length) continue;
    for (const lp of loops) grow(boxOf(lp.pts));
    items.push({ layer: l, loops });
  }
  const pics = [];
  const maskLoops = new Map();                       // MW.42: mask layer name → { closed: [pts], open: n }, from the input whatever the layer's own mode
  for (const p of pictures) {
    const l = active(p.layer);
    if (!l) continue;
    if (l.mode !== 'image') { warnings.push({ code: 'picture-skipped', layer: l.name }); continue; }
    const mk = l.mask && l.mask.layer;
    if (mk && !maskLoops.has(mk)) {
      const m = { closed: [], open: 0, seen: false };
      for (const s of shapes) {
        if (s.layer !== mk) continue;
        m.seen = true;
        const closed = s.closed !== false;
        for (const q of s.loops) if (Array.isArray(q) && q.length >= 2) { if (closed) m.closed.push(flatten(q, true, tol)); else m.open++; }
      }
      maskLoops.set(mk, m);
      if (m.open) warnings.push({ code: 'mask-open', layer: mk, n: m.open });
    }
    grow({ x0: p.x, y0: p.y, x1: p.x + p.w, y1: p.y + p.h });
    pics.push({ layer: l, pic: p });
  }
  if (!box) return { ops: [], bounds: null, origin: { x: 0, y: 0 }, stats: { burn: 0, travel: 0, time: 0, paths: 0, moves: 0, passes: 0 }, warnings: [...warnings, { code: 'no-geometry' }] };

  const origin = job.origin === 'drawing' ? { x: 0, y: 0 } : { x: box.x0, y: box.y0 };
  const M = (x, y, s, extra = {}) => ({ x: x - origin.x, y: y - origin.y, s, ...extra });
  const head0 = { x: box.x0, y: box.y0 };

  const ops = [];
  // one unit per operation: a layer's own, then each extra (MW.38); an extra is planned as a layer of its own with that mode
  const units = [], groupRank = new Map();
  for (const l of layerOf.values()) {
    if (l.mode === 'off') continue;
    const list = layerOps(l), tg = l.together === true && list.length > 1;
    list.forEach((o, k) => {
      units.push({ ...(k === 0 ? l : { ...o, name: l.name, index: l.index }), ...(list.length > 1 ? { opNo: k + 1, opCount: list.length } : {}), tg });
      if (tg) groupRank.set(l.name, Math.min(groupRank.get(l.name) ?? 99, ORDER[o.mode]));
    });
  }
  const rankOf = (u) => (u.tg ? groupRank.get(u.name) : ORDER[u.mode]);
  const modeLayers = units.sort((a, b) => rankOf(a) - rankOf(b) || a.index - b.index || (a.opNo || 1) - (b.opNo || 1));
  const zPlan = (l, moves) => {
    const zo = l.zOffset || 0, zs = l.zStep || 0;
    if (l.mode === 'image' && l.depth) {
      let k = 0;
      for (const mv of moves) if (mv.note && mv.step && !/skipped/.test(mv.note)) mv.z = zo - (k++) * zs;
      return null;
    }
    return Array.from({ length: l.passes }, (_, k) => zo - k * zs);
  };
  let head = head0;
  for (const l of modeLayers) {
    const plasma = machine.kind === 'plasma';
    const S = plasma ? 1 : sValue(machine, l.power);          // MW.99: no power word for plasma; s > 0 only marks a cutting move
    if (!plasma && l.power <= 0 && l.mode !== 'off') warnings.push({ code: 'zero-power', layer: l.name });
    const moves = [];
    const mine = items.filter((it) => it.layer.name === l.name);
    const myPics = pics.filter((q) => q.layer.name === l.name);
    if (!mine.length && !myPics.length) { if (!(l.opNo > 1)) warnings.push({ code: 'empty-layer', layer: l.name }); continue; }

    if (l.mode === 'cut' || l.mode === 'score' || l.mode === 'engrave') {
      const paths = [];
      for (const it of mine) for (const lp of it.loops) paths.push({ pts: lp.pts, closed: lp.closed });
      const closedIdx = paths.map((p, i) => (p.closed ? i : -1)).filter((i) => i >= 0);
      const d = depths(closedIdx.map((i) => paths[i].pts));
      closedIdx.forEach((i, k) => { paths[i].depth = d[k]; });
      for (const p of paths) if (!p.closed) p.depth = 0;
      const perfOn = machine.kind !== 'plasma' && l.perf && l.perf.cut > 0 && l.perf.skip > 0;
      const fancy = l.mode !== 'engrave' && (l.leadIn || l.leadOut || l.pierce || l.overcut || perfOn);
      // MW.34: chosen starts and directions (closed outlines of this layer, matched by the nearest point)
      const mine_s = l.mode === 'engrave' ? [] : (job.starts || []).filter((q) => q.layer === l.name);
      let dropped = 0;
      for (const st of mine_s) {
        let best = null;
        for (const p of paths) { if (!p.closed) continue; const nr = nearestOnLoop(p.pts, { x: st.at[0], y: st.at[1] }); if (!best || nr.dist < best.nr.dist) best = { p, nr }; }
        if (!best || best.nr.dist > START_TOL) { dropped++; continue; }
        if (best.p.chosen) continue;
        best.p.chosen = true;
        if (!st.free) { best.p.pts = rotateTo(best.p.pts, best.nr); best.p.fixed = true; }
        best.p.pts = orient(best.p.pts, st.dir);
      }
      if (dropped) warnings.push({ code: 'start-dropped', layer: l.name, n: dropped });
      // inside first: deepest group first; open paths run with the outermost
      const levels = [...new Set(paths.map((p) => p.depth))].sort((a, b) => b - a);
      const everyLoop = fancy ? items.flatMap((it) => it.loops) : null;
      let leadsOff = 0;
      for (const dep of levels) {
        for (const p of orderPaths(paths.filter((q) => q.depth === dep), head)) {
          const pts = p.pts;
          if (!fancy) {
            moves.push(M(pts[0].x, pts[0].y, 0, { start: true }));
            for (let i = 1; i < pts.length; i++) moves.push(M(pts[i].x, pts[i].y, S));
            if (p.closed) moves.push(M(pts[0].x, pts[0].y, S));
            head = p.closed ? pts[0] : pts[pts.length - 1];
            continue;
          }
          const r = fancyPath(p, { ...l, perf: perfOn ? l.perf : null }, S, M, tol, everyLoop);
          if (r.skipped) leadsOff++;
          moves.push(...r.moves);
          head = r.head;
        }
      }
      if (leadsOff) warnings.push({ code: 'lead-skipped', layer: l.name, n: leadsOff });
    } else if (l.mode === 'fill') {
      const angles = l.crosshatch ? [l.angle, l.angle + 90] : [l.angle];
      const closedOnes = l.more || l.opNo > 1 ? mine.filter((it) => it.loops[0].closed) : mine;      // a layer with a fill and other operations keeps its open lines for the others
      if (closedOnes.length < mine.length) warnings.push({ code: 'open-fill', layer: l.name });
      for (const ang of angles) {
        for (const it of orderShapes(closedOnes, head)) {
          const lines = hatch(it.loops.map((lp) => lp.pts), { interval: l.interval, angle: ang });
          head = scanMoves(moves, lines, ang, l, S, M, head);
        }
      }
    } else if (l.mode === 'image') {
      for (const { pic } of myPics) {
        let mask = null;
        if (l.mask) {
          const m = maskLoops.get(l.mask.layer);
          if (m && m.closed.length) mask = { loops: m.closed, side: l.mask.side, feather: l.mask.feather };
          else warnings.push({ code: 'mask-missing', layer: l.name, name: l.mask.layer });       // no closed shape to mask with: the picture burns whole
        }
        head = imageMoves(moves, pic, l, machine, M, head, mask, warnings);
      }
    }
    const zOp = machine.zAxis && machine.kind !== 'plasma' ? zPlan(l, moves) : null;
    if (moves.length) ops.push({ layer: l.name, mode: l.mode, speed: l.speed, power: l.power, passes: l.mode === 'image' && l.depth ? 1 : l.passes, moves, ...(zOp ? { zs: zOp } : {}), ...(l.opNo ? { opNo: l.opNo, opCount: l.opCount } : {}), ...(l.pause ? { pause: true } : {}) });
  }

  // machine-coordinate bounds, the bed, and the time
  const bounds = { x0: box.x0 - origin.x, y0: box.y0 - origin.y, x1: box.x1 - origin.x, y1: box.y1 - origin.y };
  const rotAxis = machine.rotary ? machine.rotary.axis : null;          // MW.103: the turning axis has no bed length to run out of
  const outX = rotAxis !== 'x' && ((machine.bedW > 0 && bounds.x1 > machine.bedW + 1e-6) || bounds.x0 < -1e-6);
  const outY = rotAxis !== 'y' && ((machine.bedH > 0 && bounds.y1 > machine.bedH + 1e-6) || bounds.y0 < -1e-6);
  if (outX || outY) {
    if (machine.bedW > 0 || machine.bedH > 0) warnings.push({ code: 'out-of-bed', w: bounds.x1 - Math.min(0, bounds.x0), h: bounds.y1 - Math.min(0, bounds.y0) });
  }
  const stats = { burn: 0, travel: 0, time: 0, paths: 0, moves: 0, passes: 0 };
  if (machine.rotary) {
    stats.rotary = rotaryStats(machine, bounds);
    if (stats.rotary.wraps) warnings.push({ code: 'rotary-wraps', w: stats.rotary.covered, h: stats.rotary.circumference });
    const alongTurn = (ang) => { const a = ((Number(ang) || 0) % 180 + 180) % 180; return rotAxis === 'y' ? Math.abs(a - 90) < 1e-9 : a < 1e-9 || Math.abs(a - 180) < 1e-9; };
    for (const l of layerOf.values()) {
      if (l.mode === 'off') continue;
      const hit = layerOps(l).some((o) => (o.mode === 'fill' || o.mode === 'image') && (alongTurn(o.angle) || (o.crosshatch && alongTurn((o.angle || 0) + 90))));
      if (hit && (items.some((it) => it.layer.name === l.name) || pics.some((q) => q.layer.name === l.name))) warnings.push({ code: 'rotary-scan', layer: l.name });
    }
  }
  if (machine.zAxis && machine.kind !== 'plasma') {      // MW.98: the lowest and highest Z used; a Z outside the machine's limits is a problem that stops save and send
    let lo = 0, hi = 0;
    for (const op of ops) {
      const zs = op.zs ? op.zs.map((z, k) => [z, k + 1]) : op.moves.filter((m) => m.z !== undefined).map((m, k) => [m.z, k + 1]);
      for (const [z, k] of zs) {
        lo = Math.min(lo, z); hi = Math.max(hi, z);
        if (z < machine.zMin - 1e-9 || z > machine.zMax + 1e-9) warnings.push({ code: 'z-limit', layer: op.layer, pass: k, z, n: z });
      }
    }
    stats.zLow = lo; stats.zHigh = hi;
  }
  for (const op of ops) {
    const tagged = op.moves.some((m) => m.pass);
    for (let pass = 0; pass < (tagged ? op.passes : 1); pass++) {
      const k = tagged ? 1 : op.passes;
      let px = 0, py = 0;
      for (const m of op.moves) {
        if (m.pass === 'first' && pass > 0) continue;
        if (m.pass === 'rest' && pass === 0) continue;
        if (m.note) continue;
        const d = Math.hypot(m.x - px, m.y - py);
        const fast = (m.start && !m.link) || m.rapid;
        if (m.dwell) stats.time += m.dwell * k;
        else if (m.s > 0) { stats.burn += d * k; stats.time += d / op.speed * 60 * k; }
        else if (fast) { stats.travel += d * k; stats.time += d / machine.rapid * 60 * k; }
        else { stats.travel += d * k; stats.time += d / op.speed * 60 * k; }
        if (m.start) stats.paths += k;
        stats.moves += k;
        px = m.x; py = m.y;
      }
    }
    stats.passes += op.passes;
  }
  return { ops, bounds, origin, stats, warnings };
}

/**
 * MW.34: one cut or score path with the layer's starts and ends: rapid to the lead start, pierce dwell (laser on, standing), lead-in,
 * the outline (perforated when perf is set), overcut, lead-out. Leads are tagged `lead` and, with several passes, `pass: 'first'` (the
 * later passes start on the outline: `pass: 'rest'` is their rapid). Open paths take pierce and perforation only; a perforated outline
 * takes no leads or overcut. A lead that would cross any outline of the job is left off (skipped: true).
 */
function fancyPath(p, l, S, M, tol, everyLoop) {
  const pts = p.pts, moves = [], multi = l.passes > 1;
  const seq = p.closed ? pts.concat([pts[0]]) : pts;
  let skipped = false, lin = [], lout = [], over = [];
  if (p.closed && !l.perf) {
    const t0 = smoothStartTangent(pts), sgn = Math.sign(area(pts)) || 1, depth = p.depth || 0;
    const n0 = scrapNormal(t0, sgn, depth);
    const ocLen = l.overcut > 0 ? walkLoop(pts, l.overcut) : null;
    if (ocLen) over = ocLen.pts;
    const endAt = ocLen && ocLen.pts.length ? ocLen.pts[ocLen.pts.length - 1] : pts[0];
    const t1 = ocLen && ocLen.tangent ? ocLen.tangent : t0;
    const n1 = scrapNormal(t1, sgn, depth);
    const others = everyLoop;
    // a tangent arc grazes the outline near the join (the outline is chords, sag up to tol): that stretch and the outline's own two edges there are not a crossing
    const graze = (ld) => (ld.kind === 'arc' ? 4 * Math.sqrt(tol * ld.length) : 0) + 1e-6;
    // every lead point must lie in the same region as the spot just beside the join on the scrap side (a gentle arc in a small hole would run into the part)
    const regionOk = (c, at, nn) => { const base = holders({ x: at.x + nn.x * 1e-3, y: at.y + nn.y * 1e-3 }, others); return c.every((q) => holders(q, others) === base); };
    if (l.leadIn) {
      const c = leadPoints(pts[0], t0, n0, l.leadIn.kind, l.leadIn.length, false, tol);
      if (c.length && (!regionOk(c, pts[0], n0) || crossesLoops(c.concat([pts[0]]), others, pts[0], graze(l.leadIn), l.leadIn.kind === 'arc'))) skipped = true; else lin = c;
    }
    if (l.leadOut) {
      const c = leadPoints(endAt, t1, n1, l.leadOut.kind, l.leadOut.length, true, tol);
      if (c.length && (!regionOk(c, endAt, n1) || crossesLoops([endAt].concat(c), others, endAt, graze(l.leadOut), l.leadOut.kind === 'arc'))) skipped = true; else lout = c;
    }
  }
  const tag = (m, kind) => (multi ? { ...m, pass: kind } : m);
  const first = lin.length ? lin[0] : pts[0];
  moves.push(lin.length ? tag(M(first.x, first.y, 0, { start: true }), 'first') : M(first.x, first.y, 0, { start: true }));
  if (multi && lin.length) moves.push(M(pts[0].x, pts[0].y, 0, { start: true, pass: 'rest' }));
  if (!lin.length) moves[0].join = true;
  if (l.pierce > 0) moves.push(tag(M(first.x, first.y, S, { dwell: l.pierce }), 'first'));
  for (const q of lin.slice(1)) moves.push(tag(M(q.x, q.y, S, { lead: true }), 'first'));
  if (lin.length) moves.push(tag(M(pts[0].x, pts[0].y, S, { lead: true, join: true }), 'first'));
  if (l.perf) {
    let on = true, left = l.perf.cut;
    for (let i = 0; i + 1 < seq.length; i++) {
      const a = seq[i], b = seq[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y);
      let at = 0;
      while (len - at > 1e-9) {
        const step = Math.min(left, len - at);
        at += step; left -= step;
        const f = at / len;
        moves.push(M(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, on ? S : 0));
        if (left <= 1e-9) { on = !on; left = on ? l.perf.cut : l.perf.skip; }
      }
    }
  } else {
    for (let i = 1; i < seq.length; i++) moves.push(M(seq[i].x, seq[i].y, S));
    for (const q of over) moves.push(M(q.x, q.y, S));
  }
  for (const q of lout) moves.push(tag(M(q.x, q.y, S, { lead: true }), 'first'));
  const endPt = lout.length ? lout[lout.length - 1] : over.length ? over[over.length - 1] : p.closed ? pts[0] : pts[pts.length - 1];
  return { moves, head: { x: endPt.x, y: endPt.y }, skipped };
}

/** Shapes of a fill layer in nearest-neighbour order of their bounding boxes' lower left corners. */
function orderShapes(items, head) {
  const left = items.slice(), out = [];
  let h = head;
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((it, i) => { const b = boxOf(it.loops[0].pts); const d = Math.hypot(b.x0 - h.x, b.y0 - h.y); if (d < bd) { bd = d; bi = i; } });
    const it = left.splice(bi, 1)[0];
    out.push(it);
    const b = boxOf(it.loops[0].pts);
    h = { x: b.x0, y: b.y0 };
  }
  return out;
}

/** Scan lines (rotated frame) → moves in drawing coordinates, boustrophedon when bidirectional. Returns the new head position. */
function scanMoves(moves, lines, angle, l, S, M, head) {
  let dir = 1, prev = null;
  const os = l.overscan;
  for (const line of lines) {
    const spans = dir > 0 ? line.spans : line.spans.slice().reverse().map(([a, b]) => [b, a]);
    const first = spans[0][0], last = spans[spans.length - 1][1];
    const P = (x) => unrotate({ x, y: line.y }, angle);
    const a = P(first - dir * os), a2 = P(first);
    const link = !!(l.bidirectional && prev && Math.hypot(a.x - prev.x, a.y - prev.y) <= RAPID_GAP);
    moves.push(M(a.x, a.y, 0, { start: true, ...(link ? { link: true } : {}) }));
    if (os > 0) moves.push(M(a2.x, a2.y, 0));
    for (let i = 0; i < spans.length; i++) {
      const [xa, xb] = spans[i], pa = P(xa), pb = P(xb);
      if (i > 0) { const pg = P(spans[i - 1][1]); if (Math.hypot(pa.x - pg.x, pa.y - pg.y) >= RAPID_GAP) moves.push(M(pa.x, pa.y, 0, { rapid: true })); else moves.push(M(pa.x, pa.y, 0)); }
      moves.push(M(pb.x, pb.y, S));
    }
    const e = P(last + dir * os);
    if (os > 0) moves.push(M(e.x, e.y, 0));
    prev = os > 0 ? e : P(last);
    head = prev;
    if (l.bidirectional) dir = -dir;
  }
  return head;
}

function imageMoves(moves, pic, l, machine, M, head, mask, warnings) {
  const cols = Math.max(1, Math.round(pic.w / l.interval)), rows = Math.max(1, Math.round(pic.h / l.interval));
  const vals = resample(pic.gray, pic.pw, pic.ph, cols, rows);
  let cov = null;
  if (mask) cov = coverage(mask.loops, { x0: pic.x, y0: pic.y, x1: pic.x + pic.w, y1: pic.y + pic.h }, cols, rows, mask);
  // MW.42: a soft edge is applied BEFORE dither (the grey fades toward "no burn", so the fade dithers into a thinning dot pattern); a hard edge AFTER dither (the dither is not disturbed at the cut line)
  if (cov && mask.feather > 0) { const nb = l.invert ? 0 : 255; for (let i = 0; i < vals.length; i++) vals[i] = nb + (vals[i] - nb) * cov[i]; }
  const dx = pic.w / cols, dy = pic.h / rows;
  const edge = cov ? (mask.feather > 0 ? cov.map((v) => (v > 0 ? 1 : 0)) : cov) : null;
  if (l.depth) {
    // MW.50: depth passes: one threshold burn per step, each at its own power; the layer's passes repeat each step; a mask applies to every step
    const n = l.depth.steps, masks = depthSteps(vals, cols, rows, { steps: n, deep: l.depth.deep, gamma: l.gamma, invert: l.invert });
    let skipped = 0, burnt = 0;
    for (let k = 1; k <= n; k++) {
      let lev = masks[k - 1];
      for (let i = 0; i < lev.length; i++) lev[i] = lev[i] ? 255 : 0;
      if (edge) lev = maskLevels(lev, cols, rows, edge);
      if (!lev.some((v) => v > 0)) { skipped++; moves.push(M(head.x, head.y, 0, { note: 'depth step ' + k + ' of ' + n + ' skipped: nothing to burn', step: k })); continue; }   // i18n-ignore: note text carried into the G-code comments
      const pct = n > 1 ? l.depth.power0 + (l.depth.power1 - l.depth.power0) * (k - 1) / (n - 1) : l.depth.power0;
      for (let pass = 0; pass < l.passes; pass++) {
        if (burnt > 0 && pass === 0 && l.depth.pause > 0) moves.push(M(head.x, head.y, 0, { dwell: l.depth.pause, step: k }));      // laser off: s 0
        moves.push(M(head.x, head.y, 0, { note: 'depth step ' + k + ' of ' + n + (l.passes > 1 ? ', pass ' + (pass + 1) : ''), step: k }));   // i18n-ignore: note text carried into the G-code comments
        head = burnLevels(moves, pic, l, lev, cols, rows, dx, dy, () => sValue(machine, pct), M, head, k);
      }
      burnt++;
    }
    if (skipped) warnings.push({ code: 'depth-step-empty', layer: l.name, n: skipped });
    return head;
  }
  let lev = dither(vals, cols, rows, { method: l.dither, threshold: l.threshold, gamma: l.gamma, invert: l.invert, levels: l.levels });
  if (edge) lev = maskLevels(lev, cols, rows, edge);      // soft: still zero outside the region
  return burnLevels(moves, pic, l, lev, cols, rows, dx, dy, (level) => sValue(machine, l.minPower + (l.power - l.minPower) * level / 255), M, head, 0);
}

/** The rows of burn levels as moves (boustrophedon when bidirectional); `step` > 0 tags each move with its depth step (MW.50, for the preview). */
function burnLevels(moves, pic, l, lev, cols, rows, dx, dy, sOf, M, head, step) {
  const X = step ? { step } : {};
  let dir = 1, prev = null;
  for (let r = 0; r < rows; r++) {
    const burn = runs(lev, cols, rows, r).filter((q) => q[2] > 0);
    if (!burn.length) continue;
    const y = pic.y + pic.h - (r + 0.5) * dy;
    const list = dir > 0 ? burn : burn.slice().reverse();
    const seg = (q) => (dir > 0 ? [pic.x + q[0] * dx, pic.x + q[1] * dx] : [pic.x + q[1] * dx, pic.x + q[0] * dx]);
    const [f0] = seg(list[0]), [, l1] = seg(list[list.length - 1]);
    const os = l.overscan;
    const link = !!(l.bidirectional && prev && Math.hypot(f0 - dir * os - prev.x, y - prev.y) <= RAPID_GAP);
    moves.push(M(f0 - dir * os, y, 0, { start: true, ...(link ? { link: true } : {}), ...X }));
    if (os > 0) moves.push(M(f0, y, 0, X));
    let at = f0;
    for (const q of list) {
      const [xa, xb] = seg(q);
      if (Math.abs(xa - at) > 1e-9) moves.push(M(xa, y, 0, Math.abs(xa - at) >= l.skipGap && l.skipGap > 0 ? { rapid: true, ...X } : X));
      moves.push(M(xb, y, sOf(q[2]), X));
      at = xb;
    }
    if (os > 0) moves.push(M(l1 + dir * os, y, 0, X));
    prev = { x: l1 + dir * os, y };
    head = { x: prev.x, y };
    if (l.bidirectional) dir = -dir;
  }
  return head;
}
