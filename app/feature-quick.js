/* SPDX-License-Identifier: Apache-2.0 */
/**
 * feature-quick.js — two time savers for grading (0.17, s-3311). No DOM; the Node test drives it (bin/test-civilcraft-feature-quick.mjs).
 *
 *   outsideBoundary(p, ids) → { status, loop, names, gaps: [{x,y,d}], sticking: [name], out: [name], loose: [{x,y,d}] }
 *        the outline round the outside of the picked elements (feature lines, alignments, offset alignments, curve returns).
 *        status 'ok'    a closed outline from the lines as they are
 *               'gaps'  closed only by joining small gaps (up to 3 ft / 1 m): every join is listed; the caller asks before it makes it
 *               'open'  no closed outline: `loose` says where (the nearest pairs of loose ends), `out` which elements are left outside
 *   quickTemplate(p, sourceId, controlIds, tplId) → { ft, ranges, noHit: [name] } | { problem, names? }
 *        a feature template along the source, its outermost top point controlled by each control element over that element's own extent
 *        (where the section, square to the source, reaches it). Where two elements on one side overlap, the nearer one governs. Sections
 *        land exactly at every control limit (feature-templates.js).
 */
import { outerLoop } from './intersection-corridor.js';
import { sectionHit } from './corridor.js';
import { cleanFeatureTemplate, MAX_RANGES } from './feature-templates.js';
import { pointInPoly } from './tin.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const metric = (p) => p.state.units === 'm';

export function elementName(p, id) {
  const s = p.state;
  return ([...(s.features || []), ...(s.offsetAlignments || []), ...(s.curveReturns || []), ...s.alignments].find((x) => x.id === id) || {}).name || '?';
}
/** An element as a 3D polyline ([] = gone, or it has no elevations). */
export const elementPoints = (p, id) => p.refPoints(id) || [];

function distToLoop(q, loop) {
  let best = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length], dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(q.x - a.x - dx * u, q.y - a.y - dy * u));
  }
  return best;
}
const area = (R) => Math.abs((R || []).reduce((s, a, i) => { const b = R[(i + 1) % R.length]; return s + (a.x - R[0].x) * (b.y - R[0].y) - (b.x - R[0].x) * (a.y - R[0].y); }, 0)) / 2;
/** The share of a line's length that lies outside the outline. */
function outsideShare(pts, loop, tol) {
  let all = 0, outer = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.min(200, Math.ceil(len / (tol * 20))));
    for (let k = 0; k < n; k++) {
      const q = { x: a.x + ((b.x - a.x) * (k + 0.5)) / n, y: a.y + ((b.y - a.y) * (k + 0.5)) / n };
      all += len / n;
      if (!pointInPoly(q.x, q.y, loop) && distToLoop(q, loop) > tol) outer += len / n;
    }
  }
  return all ? outer / all : 0;
}
/** The nearest pairs of loose ends: where an outline is open. */
function pairs(loose, most = 5) {
  const L = loose.slice(0, 400), all = [], used = new Set(), out = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) all.push([Math.hypot(L[i].x - L[j].x, L[i].y - L[j].y), i, j]);
  for (const [d, i, j] of all.sort((a, b) => a[0] - b[0])) {
    if (used.has(i) || used.has(j) || out.length >= most) continue;
    used.add(i); used.add(j); out.push({ d, x: (L[i].x + L[j].x) / 2, y: (L[i].y + L[j].y) / 2 });
  }
  return out;
}

export function outsideBoundary(p, ids) {
  const lines = [], names = [], out = { status: 'open', loop: null, names, gaps: [], sticking: [], out: [], loose: [] };
  for (const id of ids) {
    const pts = elementPoints(p, id);
    if (pts.length < 2) continue;
    lines.push(pts); names.push(elementName(p, id));
  }
  if (!lines.length) return out;
  const tol = metric(p) ? 0.015 : 0.05, join = metric(p) ? 1 : 3, plain = { gaps: [], loose: [] }, joined = { gaps: [], loose: [] };
  const exact = outerLoop(lines, 0.005, 0, plain), near = outerLoop(lines, 0.005, join, joined);
  const byJoin = !!near && joined.gaps.length > 0 && (!exact || area(near) > area(exact) * 1.001);
  const loop = byJoin ? near : exact;
  out.loose = pairs(plain.loose);
  if (!loop) return out;
  lines.forEach((L, i) => { const share = outsideShare(L, loop, byJoin ? join : tol); if (share > 0.5) out.out.push(names[i]); else if (share > 0.001) out.sticking.push(names[i]); });
  if (out.out.length) return out;
  out.loop = loop;
  out.status = byJoin ? 'gaps' : 'ok';
  if (byJoin) out.gaps = joined.gaps.map((q) => ({ x: q.x, y: q.y, d: q.d }));
  return out;
}

/** The point of a template a point control can place at its outer edge: the last top point that is not a tie to the ground. */
export function outermostTop(tpl) {
  const top = (tpl?.points || []).filter((q) => q.top && (q.kind === 'slope' || q.kind === 'delta' || q.kind === 'vertical'));
  return top.length ? top[top.length - 1].code : null;
}

export function quickTemplate(p, sourceId, controlIds, tplId) {
  const tpl = (p.state.templates || []).find((x) => x.id === tplId);
  if (!tpl || !['pavement', 'site'].includes(tpl.kind)) return { problem: 'tpl' };
  const code = outermostTop(tpl);
  if (!code) return { problem: 'tpl' };
  const probe = cleanFeatureTemplate({ id: 'ft999999999', name: 'probe', line: sourceId, tpl: tplId, side: 'both' });
  if (!probe) return { problem: 'source' };
  const rig = p.featureTemplateRig(probe);
  if (!rig.ok) return { problem: 'rig', names: rig.problems };
  const al = rig.al, far = metric(p) ? 150 : 500;
  const ctl = controlIds.filter((id) => id !== sourceId).map((id) => ({ id, pts: elementPoints(p, id), name: elementName(p, id) }));
  if (!ctl.length || ctl.some((c) => c.pts.length < 2)) return { problem: 'control', names: ctl.filter((c) => c.pts.length < 2).map((c) => c.name) };
  const len = al.end - al.start, n = Math.max(1, Math.min(4000, Math.ceil(len / (metric(p) ? 0.15 : 0.5))));
  const hit = (c, side, s) => {
    const q = al.pointAt(s), sx = side === 'L' ? -1 : 1, h = sectionHit(q, Math.sin(q.dir) * sx, -Math.cos(q.dir) * sx, c.pts);
    return h && h.t <= far ? h.t : null;
  };
  const S = Array.from({ length: n + 1 }, (_, i) => al.start + (len * i) / n);
  // each element's own side: the one it covers more of
  for (const c of ctl) {
    const cov = Object.fromEntries(['L', 'R'].map((side) => [side, S.reduce((m, s) => m + (hit(c, side, s) !== null ? 1 : 0), 0)]));
    c.side = cov.L === 0 && cov.R === 0 ? null : cov.L >= cov.R ? 'L' : 'R';
  }
  const noHit = ctl.filter((c) => !c.side).map((c) => c.name);
  if (noHit.length === ctl.length) return { problem: 'nohit', names: noHit };
  const ranges = [];
  for (const side of ['L', 'R']) {
    const group = ctl.filter((c) => c.side === side);
    if (!group.length) continue;
    const owner = (s) => { let best = null, d = Infinity; for (const c of group) { const t = hit(c, side, s); if (t !== null && t < d - 1e-9) { d = t; best = c; } } return best; };
    /** The last station from a (owner is `who` there) towards b where it still is. */
    const edge = (a, b, who) => { let lo = a, hi = b; for (let i = 0; i < 44; i++) { const m = (lo + hi) / 2; if (owner(m) === who) lo = m; else hi = m; } return lo; };
    let cur = null, from = 0, prev = S[0];
    const close = (to) => { if (cur && to - from > (metric(p) ? 0.15 : 0.5)) ranges.push({ code, from, to, src: cur.id, z: true, side }); };
    for (const s of S) {
      const o = owner(s);
      if (o !== cur) {
        if (cur) close(edge(prev, s, cur));
        if (o) from = prev === s ? s : edge(s, prev, o);
        cur = o;
      }
      prev = s;
    }
    if (cur) close(S[S.length - 1]);
  }
  if (!ranges.length) return { problem: 'nohit', names: ctl.map((c) => c.name) };
  // a construction line's heights are only where it was drawn: the point follows it in plan and keeps the template's own slope
  for (const r of ranges) { const f = (p.state.features || []).find((x) => x.id === r.src); if (f?.construction) delete r.z; }
  const sides = new Set(ranges.map((r) => r.side));
  const ft = cleanFeatureTemplate({
    id: 'ft1', name: 'probe', line: sourceId, tpl: tplId, side: sides.size === 2 ? 'both' : [...sides][0], on: true, noEnd: true,
    from: Math.min(...ranges.map((r) => r.from)), to: Math.max(...ranges.map((r) => r.to)),
    ctl: ranges.sort((a, b) => a.from - b.from).slice(0, MAX_RANGES).map(({ side, ...r }) => r),
  });
  delete ft.id;
  return { ft, ranges: ft.ctl, noHit };
}
