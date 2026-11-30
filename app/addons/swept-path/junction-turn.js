/* SPDX-License-Identifier: Apache-2.0 */
/**
 * junction-turn.js — the junction hook (0.12 SW.4, EG.10): drive a vehicle round the curb returns of a CivilCraft junction and check it against
 * the curb. CivilCraft's Junctions block (junction-ui.js) asks for it through window.civilcraft.mounts.junctionCheck; the add-on registers it.
 * Right-hand traffic, a nominal lane (12 ft, 3.6 m): the lane's centre line is concentric with the curb return, one lane half-width further
 * out than the curb, so the turn is the one that uses that corner (the right turn into it). No signals, no dynamics: a planning aid.
 *
 *   cornerTurn(corner, { lane, far, swing }) → { path, curb, from, to, radius } | null     corner = junction-corner.js junctionCorners() record:
 *       { C, T1 (on the side road's edge), T2 (on the through road's edge), centre, radius, arc, bearing, minorLeg, majorLeg }
 *       path = the front axle's path: far units back along the entering leg's lane, the arc at radius + lane/2, far units out along the leaving leg
 *       curb = [T1 + m·far, T1, …arc…, T2, T2 + M·far]   from = 'minor' | 'major' (the leg it enters from)
 *   checkJunction(ctx, j, vehicle) → { ok, error?, rows: [{ corner, bearing, from, radius, steer, limit, conflict, distance, s, problems, bad }], worst, lane, units }
 */
const D2R = Math.PI / 180;
const hyp = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (a, b) => { const l = hyp(a, b); return l > 1e-9 ? { x: (b.x - a.x) / l, y: (b.y - a.y) / l } : null; };
export const LANE = { m: 3.6, ft: 12 }, FAR = { m: 40, ft: 130 };

export function cornerTurn(corner, { lane = 3.6, far = 40, swing = 0 } = {}) {
  if (!corner || !(corner.radius > 0) || !corner.centre || !corner.T1 || !corner.T2 || !Array.isArray(corner.arc) || corner.arc.length < 3) return null;
  const { C, T1, T2, centre } = corner, m = unit(C, T1), M = unit(C, T2), u1 = unit(centre, T1), u2 = unit(centre, T2);
  if (!m || !M || !u1 || !u2) return null;
  // the right turn through this corner: in along -m and out along M, or in along -M and out along m: the one whose turn is clockwise
  const minorIn = (-m.x * M.y + m.y * M.x) < 0;
  const uIn = minorIn ? u1 : u2, uOut = minorIn ? u2 : u1, back = minorIn ? m : M, ahead = minorIn ? M : m;
  const R = corner.radius + lane / 2 + swing;   // swing: the vehicle steered this much further out than the lane's centre
  const a0 = Math.atan2(uIn.y, uIn.x);
  let d = Math.atan2(uOut.y, uOut.x) - a0; d = Math.atan2(Math.sin(d), Math.cos(d));   // the short way round
  const n = Math.max(6, Math.ceil(Math.abs(d) / (3 * D2R)));
  const Qin = { x: centre.x + R * uIn.x, y: centre.y + R * uIn.y }, Qout = { x: centre.x + R * uOut.x, y: centre.y + R * uOut.y };
  const path = [{ x: Qin.x + back.x * far, y: Qin.y + back.y * far }];
  for (let i = 0; i <= n; i++) { const a = a0 + (d * i) / n; path.push({ x: centre.x + R * Math.cos(a), y: centre.y + R * Math.sin(a) }); }
  path.push({ x: Qout.x + ahead.x * far, y: Qout.y + ahead.y * far });
  const curb = [{ x: T1.x + m.x * far, y: T1.y + m.y * far }, ...corner.arc.map((p) => ({ x: p.x, y: p.y })), { x: T2.x + M.x * far, y: T2.y + M.y * far }];
  return { path, curb, from: minorIn ? 'minor' : 'major', radius: corner.radius, turn: Math.abs(d) };
}

/** Every curb return of the junction `j` (junction-corner.js: j.corners), the vehicle driven round each, the curb as the obstacle. */
export function checkJunction(ctx, j, vehicle) {
  const { SP } = ctx, units = ctx.units(), lane = LANE[units === 'm' ? 'm' : 'ft'], far = FAR[units === 'm' ? 'm' : 'ft'];
  if (!vehicle) return { ok: false, error: 'novehicle', rows: [] };
  if (vehicle.kind !== 'road') return { ok: false, error: 'roadonly', rows: [] };
  const rows = [];
  let worst = null;
  for (const k of j?.corners || []) {
    const turn = cornerTurn(k, { lane, far });
    if (!turn) continue;
    const res = SP.run(vehicle, turn.path, { units, mode: 'forward', envelope: false });
    if (!res.ok) { rows.push({ corner: k.key, bearing: k.bearing, from: turn.from, radius: k.radius, bad: true, failed: res.error || true, problems: [] }); continue; }
    const c = SP.check(res, [{ id: 'curb-' + k.key, name: 'curb ' + k.key, pts: turn.curb, closed: false }], { margin: 0 });
    const hit = c.conflicts[0] || null, closest = c.clear[0]?.closest ?? hit?.distance ?? null;
    // a turn that touches the curb or runs out of steering: how far out of the lane's centre the front axle must swing for it to clear (0.1 steps, up to three lanes)
    let swing = 0;
    if (hit || res.problems.length) {
      swing = null;
      for (let e = 0.1; e <= 3 * lane + 1e-9; e += 0.1) {
        const T2 = cornerTurn(k, { lane, far, swing: e }), r2 = T2 && SP.run(vehicle, T2.path, { units, mode: 'forward', envelope: false });
        if (r2?.ok && !r2.problems.length && SP.check(r2, [{ id: 'curb', name: 'curb', pts: T2.curb, closed: false }], { margin: 0 }).ok) { swing = Math.round(e * 10) / 10; break; }
      }
    }
    const row = { corner: k.key, bearing: k.bearing, from: turn.from, radius: k.radius, steer: res.maxSteer, limit: res.limit?.steer ?? null, conflict: !!hit, distance: closest, s: hit ? hit.s : null, at: hit ? hit.at : null,
      swing, problems: res.problems, bad: !!hit || res.problems.length > 0, res, path: turn.path, curb: turn.curb, check: c };
    rows.push(row);
    if (!worst || (row.bad && !worst.bad) || (row.bad === worst.bad && (row.distance ?? 1e9) < (worst.distance ?? 1e9))) worst = row;
  }
  return { ok: rows.length > 0, error: rows.length ? null : 'none', rows, worst, lane, units };
}

const fx = (v, d = 1) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
/**
 * What CivilCraft's Junctions block shows: junctionReport(ctx, j) → { ok, error?, lines: [{ text, bad }], note } in the add-on's own words. The vehicle is
 * the one picked in the tab (ctx.vehicle()), else the first road vehicle of the packs. The worst turn is put on the plan (ctx.adoptRun) and the turns that
 * do not clear are sent to Problems (ctx.problemsSource); a junction checked later replaces the earlier one there.
 */
export function junctionReport(ctx, j) {
  const { t } = ctx, units = ctx.units(), u = units === 'm' ? 'm' : 'ft';
  const v = (ctx.vehicle && ctx.vehicle()) || ctx.packs.flatMap((p) => p.vehicles).find((x) => x.kind === 'road') || null;
  const r = checkJunction(ctx, j, v);
  if (!r.ok) return { ok: false, error: t('sp.jn.err.' + r.error), lines: [], note: '' };
  const lines = r.rows.map((x) => {
    const deg = fx(x.bearing, 0), base = { deg, r: fx(x.radius, 1), u, v: v.name, lane: fx(r.lane, 1) };
    if (x.failed) return { text: t('sp.jn.failed', base), bad: true };
    if (!x.bad) return { text: t('sp.jn.ok', { ...base, steer: fx(x.steer, 1), limit: fx(x.limit, 0) }), bad: false };
    return { text: x.swing === null ? t('sp.jn.noclear', { ...base, w: fx(3 * r.lane, 1) }) : t('sp.jn.swing', { ...base, swing: fx(x.swing, 1) }), bad: true };
  });
  try {
    ctx.problemsSource.set(r.rows.filter((x) => x.bad && !x.failed).map((x) => ({ code: 'swept.junction', part: 'jn:' + (j.id || '') + ':' + x.corner, severity: 'warning',
      msg: { key: 'sp.jn.issue', vars: { v: v.name, deg: fx(x.bearing, 0), r: fx(x.radius, 1), u } }, text: t('sp.jn.issue', { v: v.name, deg: fx(x.bearing, 0), r: fx(x.radius, 1), u }), about: [],
      ...(x.at ? { where: { space: '2d', at: [x.at.x, x.at.y] } } : {}) })));
  } catch { /* a build without Problems */ }
  const w = r.worst;
  if (w && w.res && ctx.adoptRun) ctx.adoptRun({ v, res: w.res, path: w.path, units, mode: 'forward', obstacles: [{ id: 'curb', name: 'curb', pts: w.curb, closed: false }], clear: w.check, margin: 0, srcId: null });
  return { ok: true, lines, note: t('sp.jn.note', { lane: fx(r.lane, 1), u }) };
}
