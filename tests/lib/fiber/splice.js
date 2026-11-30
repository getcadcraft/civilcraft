/* SPDX-License-Identifier: Apache-2.0 */
/**
 * splice.js — a fiber splice plan: cables, buffer tubes, fibers and the closures they are joined in (0.12 EC.3). DOM-free.
 *
 * plan = { cables:   [{ id, name, tubes, perTube, scheme ('tia598' | 'din'), lengthM }],
 *          closures: [{ id, name, splices: [{ a: { cable, fiber }, b: { cable, fiber }, type ('fusion' | 'mechanical' | 'express'), tray }] }] }
 * A fiber is numbered 1 … tubes × perTube through the whole cable: fiber n lies in tube ceil(n / perTube) at place ((n − 1) mod perTube) + 1.
 * Its colours follow the cable's colour scheme by place; places 13 to 24 are the same twelve colours with a tracer.
 * "express" = the fiber passes through the closure uncut (it still joins the two cable ends in the plan, with no splice loss).
 *
 *   fiberOf(cable, n) → { n, tube, place, tubeColor, color, tracer, tubeTracer, label } | null
 *   straight(cableA, cableB, { from, count, toFrom, perTray, type }) → [splice]      fibers joined number to number
 *   check(plan) → [{ code, closure, … }]      a fiber used twice in a closure, a fiber the cable does not have, an unknown cable, a fiber spliced to itself
 *   matrix(plan, closureId) → { rows: [{ tray, type, a: fiberOf + cable name, b }], counts: { fusion, mechanical, express, dark: { cableId: n } } }
 *   trace(plan, cableId, fiber) → { path: [{ cable, fiber, lengthM }], joints: [{ closure, type }], lengthM, fusion, mechanical, express, loop }
 */
import { COLORS } from './data.js';

const int = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : NaN);
export const fiberCount = (c) => (c && int(c.tubes) > 0 && int(c.perTube) > 0 ? int(c.tubes) * int(c.perTube) : 0);

export function fiberOf(cable, n) {
  const k = int(n), per = int(cable?.perTube);
  if (!(k >= 1) || k > fiberCount(cable)) return null;
  const tube = Math.ceil(k / per), place = ((k - 1) % per) + 1;
  const list = COLORS[cable.scheme] || COLORS.tia598;
  return { n: k, tube, place, color: list[(place - 1) % 12], tracer: Math.floor((place - 1) / 12), tubeColor: list[(tube - 1) % 12], tubeTracer: Math.floor((tube - 1) / 12), label: 'T' + tube + '-F' + place };
}

export function straight(a, b, { from = 1, count = null, toFrom = null, perTray = 12, type = 'fusion', tray = 1 } = {}) {
  const f0 = Math.max(1, int(from) || 1), t0 = Math.max(1, int(toFrom) || f0);
  const max = Math.min(fiberCount(a) - f0 + 1, fiberCount(b) - t0 + 1);
  const n = Math.max(0, Math.min(max, count === null || count === '' || !Number.isFinite(Number(count)) ? max : int(count)));
  const per = Math.max(1, int(perTray) || 12), out = [];
  for (let i = 0; i < n; i++) out.push({ a: { cable: a.id, fiber: f0 + i }, b: { cable: b.id, fiber: t0 + i }, type, tray: (int(tray) || 1) + Math.floor(i / per) });
  return out;
}

export function check(plan) {
  const out = [], cables = new Map((plan.cables || []).map((c) => [c.id, c]));
  const ids = new Set();
  for (const c of plan.cables || []) { if (ids.has(c.id)) out.push({ code: 'cable.twice', cable: c.id }); ids.add(c.id); if (!fiberCount(c)) out.push({ code: 'cable.empty', cable: c.name || c.id }); }
  for (const cl of plan.closures || []) {
    const used = new Map();
    (cl.splices || []).forEach((s, i) => {
      for (const end of [s.a, s.b]) {
        const c = cables.get(end?.cable);
        if (!c) { out.push({ code: 'cable.unknown', closure: cl.name || cl.id, row: i + 1 }); continue; }
        if (!fiberOf(c, end.fiber)) { out.push({ code: 'fiber.range', closure: cl.name || cl.id, row: i + 1, cable: c.name || c.id, fiber: end.fiber, max: fiberCount(c) }); continue; }
        const key = end.cable + '/' + int(end.fiber);
        if (used.has(key)) out.push({ code: 'fiber.twice', closure: cl.name || cl.id, row: i + 1, other: used.get(key), cable: c.name || c.id, fiber: int(end.fiber) }); else used.set(key, i + 1);
      }
      if (s.a && s.b && s.a.cable === s.b.cable && int(s.a.fiber) === int(s.b.fiber)) out.push({ code: 'self', closure: cl.name || cl.id, row: i + 1 });
    });
  }
  return out;
}

export function matrix(plan, closureId) {
  const cl = (plan.closures || []).find((c) => c.id === closureId), cables = new Map((plan.cables || []).map((c) => [c.id, c]));
  if (!cl) return { rows: [], counts: { fusion: 0, mechanical: 0, express: 0, dark: {} } };
  const counts = { fusion: 0, mechanical: 0, express: 0, dark: {} }, used = new Map();
  const rows = [];
  for (const s of cl.splices || []) {
    const ca = cables.get(s.a?.cable), cb = cables.get(s.b?.cable), fa = ca && fiberOf(ca, s.a.fiber), fb = cb && fiberOf(cb, s.b.fiber);
    if (!fa || !fb) continue;
    const type = ['fusion', 'mechanical', 'express'].includes(s.type) ? s.type : 'fusion';
    counts[type]++;
    for (const [c, f] of [[ca, fa], [cb, fb]]) (used.get(c.id) || used.set(c.id, new Set()).get(c.id)).add(f.n);
    rows.push({ tray: int(s.tray) || 1, type, a: { ...fa, cable: ca.id, name: ca.name || ca.id }, b: { ...fb, cable: cb.id, name: cb.name || cb.id } });
  }
  rows.sort((x, y) => x.tray - y.tray || String(x.a.name).localeCompare(String(y.a.name), 'en', { numeric: true }) || x.a.n - y.a.n);
  for (const [id, set] of used) counts.dark[id] = fiberCount(cables.get(id)) - set.size;
  return { rows, counts, closure: cl };
}

/** Follow one fiber from a cable end through every closure it is joined in. */
export function trace(plan, cableId, fiber) {
  const cables = new Map((plan.cables || []).map((c) => [c.id, c]));
  const start = cables.get(cableId);
  if (!start || !fiberOf(start, fiber)) return null;
  // every joint of a fiber, by "cable/fiber"
  const joints = new Map();
  for (const cl of plan.closures || []) for (const s of cl.splices || []) {
    if (!s.a || !s.b || !cables.has(s.a.cable) || !cables.has(s.b.cable)) continue;
    const ka = s.a.cable + '/' + int(s.a.fiber), kb = s.b.cable + '/' + int(s.b.fiber);
    const j = { closure: cl.id, name: cl.name || cl.id, type: ['mechanical', 'express'].includes(s.type) ? s.type : 'fusion' };
    (joints.get(ka) || joints.set(ka, []).get(ka)).push({ ...j, to: s.b });
    (joints.get(kb) || joints.set(kb, []).get(kb)).push({ ...j, to: s.a });
  }
  // a fiber has at most two joints, one at each end of its cable: walk one way until there is no further joint (that is an end of the link) …
  const key = (e) => e.cable + '/' + int(e.fiber);
  let at = { cable: cableId, fiber: int(fiber) }, from = null;
  const seen = new Set();
  for (;;) {
    seen.add(key(at));
    const j = (joints.get(key(at)) || []).find((x) => x.closure !== from);
    if (!j || seen.has(key(j.to))) break;
    from = j.closure; at = { cable: j.to.cable, fiber: int(j.to.fiber) };
  }
  // … then the whole way back from there
  const path = [], list = [];
  let cur = at, came = null, loop = false;
  const done = new Set();
  for (;;) {
    if (done.has(key(cur))) { loop = true; break; }
    done.add(key(cur));
    const c = cables.get(cur.cable);
    path.push({ cable: cur.cable, name: c.name || c.id, fiber: cur.fiber, lengthM: Number(c.lengthM) > 0 ? Number(c.lengthM) : 0 });
    const next = (joints.get(key(cur)) || []).find((j) => j.closure !== came);
    if (!next) break;
    list.push({ closure: next.closure, name: next.name, type: next.type });
    came = next.closure; cur = { cable: next.to.cable, fiber: int(next.to.fiber) };
  }
  const n = (t) => list.filter((j) => j.type === t).length;
  return { path, joints: list, lengthM: path.reduce((s, p) => s + p.lengthM, 0), fusion: n('fusion'), mechanical: n('mechanical'), express: n('express'), loop };
}
