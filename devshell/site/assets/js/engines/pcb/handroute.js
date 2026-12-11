/* SPDX-License-Identifier: Apache-2.0 */
/**
 * handroute.js — tracks drawn by hand (0.14 MW.207). DOM-free. The panel's Draw track tool is the pointer; everything it decides is here.
 *
 *   startAt(board, point, layer, { tol })          → { ok, net, at, layer, layers, kind, id } or { ok: false, why: 'nothing' | 'nonet' }
 *                                                    the pad, via or track end under the point (layer = the one asked for where the thing has it)
 *   endAt(board, point, net, layer, { tol })       → the pad, via or track of the SAME net under the point ({ at, kind, id, layers, onLayer }) or null
 *   dogleg(from, to, free)                         → points: a straight run and a 45° run, the longer first (free: one straight piece)
 *   segment(board, from, to, { net, layer, width, free, pending }) → { pts, pieces, problems, ok }
 *   viaCheck(board, at, { net, pending })          → { via, problems, ok, needed }   (needed false: a hole of the net already joins the layers there)
 *   commit(board, { net, pieces, vias })           → { tracks, vias } added, each marked hand: true
 *   removeTrack(board, index) / removeVia(board, index) / pickAt(board, point, { tol }) / openNets(board)
 *
 * There is ONE clearance rule: the new copper is put on a copy of the board and drc() is asked about it (opts.involving), so what the tool refuses is
 * exactly what the rule check would report. Points are [x, y] in millimetres.
 */
import { dist, pointPrimDist, pointSegDist } from './geom.js';
import { drc, connectivity } from './drc.js';

const EPS = 1e-9;
const RULES = ['clearance', 'short', 'edge', 'track-width', 'drill', 'annular', 'hole-to-hole'];

/** Names of the nets whose pads copper does not join yet. */
export const openNets = (board) => connectivity(board).unconnected.map((u) => u.net);

const onSegment = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0; return [a[0] + t * dx, a[1] + t * dy]; };

/** Pads, vias and track ends within tol of the point, nearest first; things on `layer` before things on other layers. */
function endsNear(board, point, layer, tol) {
  const out = [];
  for (const it of board.items()) {
    if (it.kind === 'pad') { const d = pointPrimDist(point, it.prim); if (d <= tol) out.push({ kind: 'pad', id: it.id, net: it.net, layers: it.layers, at: [it.pad.x, it.pad.y], d, rank: 0 }); }
    else if (it.kind === 'via') { const d = pointPrimDist(point, it.prim); if (d <= tol) out.push({ kind: 'via', id: it.id, net: it.net, layers: it.layers, at: it.prim.a.slice(), d, rank: 1 }); }
  }
  board.tracks.forEach((t, ti) => { for (const p of [t.pts[0], t.pts[t.pts.length - 1]]) { const d = Math.max(0, dist(point, p) - t.width / 2); if (d <= tol) out.push({ kind: 'end', id: 'track' + ti, net: t.net, layers: [t.layer], at: p.slice(), d, rank: 2 }); } });
  const off = (e) => (e.layers.includes(layer) ? 0 : 1);
  return out.sort((a, b) => off(a) - off(b) || a.d - b.d || a.rank - b.rank || dist(point, a.at) - dist(point, b.at));
}

export function startAt(board, point, layer = board.layers[0], { tol = 0.3 } = {}) {
  const hit = endsNear(board, point, layer, tol)[0];
  if (!hit) return { ok: false, why: 'nothing' };
  if (!hit.net) return { ok: false, why: 'nonet', id: hit.id };
  return { ok: true, net: hit.net, at: hit.at, kind: hit.kind, id: hit.id, layers: hit.layers, layer: hit.layers.includes(layer) ? layer : hit.layers[0] };
}

/** Copper of `net` under the point: a pad, via or track end first, else the nearest place on a track of the net. onLayer says whether it is reachable on `layer`. */
export function endAt(board, point, net, layer, { tol = 0.3 } = {}) {
  const end = endsNear(board, point, layer, tol).find((e) => e.net === net);
  if (end && end.layers.includes(layer)) return { ...end, onLayer: true };
  let best = null;
  board.tracks.forEach((t, ti) => {
    if (t.net !== net || t.layer !== layer) return;
    for (let i = 1; i < t.pts.length; i++) { const d = Math.max(0, pointSegDist(point, t.pts[i - 1], t.pts[i]) - t.width / 2); if (d <= tol && (!best || d < best.d)) best = { kind: 'track', id: 'track' + ti, net, layers: [t.layer], at: onSegment(point, t.pts[i - 1], t.pts[i]), d, onLayer: true }; }
  });
  return best || (end ? { ...end, onLayer: false } : null);
}

/** The corner path from one point to another: one straight and one 45° run, the longer first; `free` (or a path that is already straight) is one piece. */
export function dogleg(from, to, free = false) {
  const dx = to[0] - from[0], dy = to[1] - from[1], ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.hypot(dx, dy) <= 1e-6) return [from.slice()];
  const diag = Math.min(ax, ay), run = Math.max(ax, ay) - diag;
  if (free || diag <= 1e-6 || run <= 1e-6) return [from.slice(), to.slice()];
  const sx = Math.sign(dx), sy = Math.sign(dy), d = [sx * diag, sy * diag], s = ax > ay ? [sx * run, 0] : [0, sy * run];
  const first = run >= diag * Math.SQRT2 ? s : d;
  return [from.slice(), [from[0] + first[0], from[1] + first[1]], to.slice()];
}

/** The rule check's findings about extra copper that is not on the board yet. `pending` = vias of the track being drawn (same net). */
function trial(board, { tracks = [], vias = [] }, pending = []) {
  const t = Object.create(Object.getPrototypeOf(board));
  Object.assign(t, board, { tracks: [...board.tracks, ...tracks], vias: [...board.vias, ...pending, ...vias] });
  const involving = new Set();
  tracks.forEach((tr, i) => tr.pts.slice(1).forEach((_, k) => involving.add('track' + (board.tracks.length + i) + '.' + k)));
  vias.forEach((_, i) => involving.add('via' + (board.vias.length + pending.length + i)));
  return involving.size ? drc(t, { only: RULES, involving }).problems : [];
}

export function segment(board, from, to, { net, layer, width = board.rules.trackWidth, free = false, pending = [] } = {}) {
  const pts = dogleg(from, to, free);
  const pieces = pts.slice(1).map((b, i) => ({ a: pts[i].slice(), b: b.slice(), layer, width }));
  const problems = pieces.length ? trial(board, { tracks: [{ net, layer, width, pts }] }, pending) : [];
  return { pts, pieces, problems, ok: !problems.length };
}

export function viaCheck(board, at, { net, pending = [] } = {}) {
  const R = board.rules;
  const joined = [...board.vias, ...pending].some((v) => v.net === net && dist([v.x, v.y], at) <= 1e-6)
    || board.items().some((it) => it.kind === 'pad' && it.net === net && it.pad.drill > 0 && it.pad.plated && dist([it.pad.x, it.pad.y], at) <= it.pad.drill / 2);
  if (joined) return { via: null, problems: [], ok: true, needed: false };
  const via = { net, x: at[0], y: at[1], drill: R.viaDrill, dia: R.viaDia };
  const problems = trial(board, { vias: [via] }, pending);
  return { via, problems, ok: !problems.length, needed: true };
}

/** Put a finished track on the board: pieces that follow each other on one layer at one width become one track. */
export function commit(board, { net, pieces = [], vias = [] }) {
  const runs = [];
  for (const p of pieces) {
    const last = runs[runs.length - 1];
    if (last && last.layer === p.layer && last.width === p.width && dist(last.pts[last.pts.length - 1], p.a) <= EPS) last.pts.push(p.b.slice());
    else runs.push({ layer: p.layer, width: p.width, pts: [p.a.slice(), p.b.slice()] });
  }
  for (const r of runs) { board.addTrack(net, r.layer, r.width, r.pts); board.tracks[board.tracks.length - 1].hand = true; }
  for (const v of vias) { board.addVia(net, v.x, v.y, v.drill, v.dia); board.vias[board.vias.length - 1].hand = true; }
  return { tracks: runs.length, vias: vias.length };
}

export const removeTrack = (board, i) => (board.tracks[i] ? board.tracks.splice(i, 1)[0] : null);
export const removeVia = (board, i) => (board.vias[i] ? board.vias.splice(i, 1)[0] : null);

/** The via or track under the point (a via first, then the nearest track), for selecting. */
export function pickAt(board, point, { tol = 0.3 } = {}) {
  let best = null;
  board.vias.forEach((v, i) => { const d = Math.max(0, dist(point, [v.x, v.y]) - v.dia / 2); if (d <= tol && (!best || d < best.d)) best = { kind: 'via', index: i, net: v.net, d }; });
  if (best && best.d === 0) return best;
  board.tracks.forEach((t, ti) => { for (let i = 1; i < t.pts.length; i++) { const d = Math.max(0, pointSegDist(point, t.pts[i - 1], t.pts[i]) - t.width / 2); if (d <= tol && (!best || d < best.d)) best = { kind: 'track', index: ti, net: t.net, d }; } });
  return best;
}
