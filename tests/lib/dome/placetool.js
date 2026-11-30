/* SPDX-License-Identifier: Apache-2.0 */
/**
 * placetool.js — entries and awnings put on the shell by pointing (0.12.1 DOME.19). Host-free, no DOM. Millimetres, in the DOME'S OWN axes (x, y on
 * plan, its axis at the origin of the main dome's centre; a host subtracts the place the dome stands at before it asks).
 *
 * Three picks: 1 the point on the shell (its direction from the centre), 2 the width (twice the pointer's distance from that direction's line),
 * 3 how far it stands out from the shell (the pointer's distance along that line, less the form's own radius there: at the sill for an entry, at the
 * head for an awning). Each figure can be typed instead. The heights are boxes.
 *
 * The result is an ORDINARY OPENING of the design's own list (one source of truth): an entry is { kind: 'door', entry }, an awning is
 * { kind: 'door' | 'window', hood }. It is edited and removed in that list like any other.
 *
 * STARTING FIGURES (the heights a new one begins with) are ours: NOT FROM ANY STANDARD.
 */
import { rayRoot, frameOf, profile, outlinePath, archFor, ARCH_FRAME_START } from './openings.js';
import { cleanDome, DEFAULT_OPENINGS, MAX_OPENINGS, OPENING_HEADS } from './model.js';
import { unitsOf } from './freebuild.js';
import { design } from './index.js';

export const PLACE_KINDS = ['entry', 'awning'];
export const PLACE_START = { entry: { height: 2400, sill: 0, head: 'arch' }, awning: { height: 2100, sill: 0, head: 'arch' } };
/** The figures the three picks give, in the order they are asked. */
export const PICKS = ['az', 'width', 'out'];
/** [least, most] of what can be typed or picked (as the design's own boxes allow). */
export const PLACE_LIMITS = { az: [0, 360], width: [300, 12000], out: { entry: [1, 6000], awning: [1, 3000] }, height: [300, 12000], sill: [0, 20000] };

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** The main dome's own surface (the one openings are cut on). */
export function mainUnit(result) {
  const L = result.built.layout;
  return L.main || (L.infos && L.infos[0] && L.infos[0].unit) || unitsOf(result.design)[0];
}
/** Why the tool cannot be used on this design: null, 'ring' (a ring makes neither an entry nor a hood), or 'many' (the list is full). */
export function placeRefusal(result) {
  if (result.design.shape === 'torus') return 'ring';
  if (result.dome.openings.length >= MAX_OPENINGS) return 'many';
  return null;
}
/** A new placement: nothing picked yet. The height starts at ours, lowered for a small dome so that there is something to see. */
export function newPlacement(kind, result, level = 0) {
  const d = result.design, lv = Math.round(Number(level)) > 0 && (d.floors || [])[Math.round(Number(level)) - 1] ? Math.round(Number(level)) : 0, base = lv ? d.floors[lv - 1].level : 0;
  // 0.12 DOME.26: on a floor there is no ground for an entry's front wall to stand on (floors do not reach out past the shell): an awning is what is placed there
  const k = lv > 0 ? 'awning' : PLACE_KINDS.includes(kind) ? kind : 'entry', s = PLACE_START[k], room = d.stem + d.height - d.foam - d.shell - 400 - base;
  return { kind: k, level: lv, base, asked: PLACE_KINDS.includes(kind) ? kind : 'entry', az: null, width: null, out: null, height: Math.max(PLACE_LIMITS.height[0], Math.min(s.height, Math.floor(room / 100) * 100)), sill: s.sill, head: s.head, hover: null };
}
/** The pick being asked: 0 the point, 1 the width, 2 how far out, 3 all three are set. */
export const stepOf = (st) => { const i = PICKS.findIndex((k) => st[k] === null); return i < 0 ? 3 : i; };

const rad = (az) => (az * Math.PI) / 180;
/** The frame of a direction: the main dome's centre, e along it, n across it. */
const frameAt = (unit, az) => frameOf(unit, { az, rRef: 0 });
/** The sill an opening of these figures has: an entry stands on the floor. */
export const sillOf = (st) => (st.kind === 'entry' ? 0 : st.sill);
/** 0.12 DOME.26: the height above the dome's floor an opening's sill is at: the top of the floor it stands on (`st.base`, 0 on the ground) plus its own sill. */
export const zSill = (st) => (st.base || 0) + sillOf(st);
/** The height at which "how far it stands out" is measured: the sill for an entry (its flat front is measured from the form there), the head for an awning (its hood at the crown of the head). */
export const outHeight = (st) => (st.kind === 'entry' ? 0 : zSill(st) + st.height);
/** The form's radius along a direction at a height (mm), or null above the crown. */
export function radiusOn(result, az, z) {
  const u = mainUnit(result);
  return rayRoot(u, frameAt(u, az), 0, Math.max(0, z), 0);
}
/** A typed or picked figure held to what can be. `width` is also held to what the dome can take at its sill. */
export function holdFigure(result, st, key, v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  if (key === 'az') return Math.round((((n % 360) + 360) % 360) * 10) / 10;
  if (key === 'head') return null;
  const [lo, hi] = key === 'out' ? PLACE_LIMITS.out[st.kind] : PLACE_LIMITS[key];
  let top = hi;
  if (key === 'width' && st.az !== null) { const r = radiusOn(result, st.az, zSill(st)); if (r) top = Math.max(lo, Math.min(hi, Math.floor(r * 1.78))); }
  return clamp(n, lo, top);
}
/** Pointer figures come in whole steps: 50 mm, or 1 inch in feet and inches (typed figures are never rounded). */
const rounded = (result, v) => { const s = result.design.units === 'imperial' ? 25.4 : 50; return Math.round(v / s) * s; };

/**
 * What a pointer at plan point p (dome axes) means for the pick being asked: { key, value, ok, why? } or null when all are set. ok false: the pointer
 * is somewhere that gives nothing yet (why 'inside': still inside the shell when asking how far out; 'centre': on the dome's axis).
 */
export function pointFigure(result, st, p) {
  const i = stepOf(st), u = mainUnit(result);
  if (i > 2) return null;
  const dx = p[0] - u.cx, dy = p[1] - u.cy;
  if (i === 0) {
    const r = Math.hypot(dx, dy);
    if (r < 200) return { key: 'az', value: 0, ok: false, why: 'centre' };
    const az = (Math.atan2(dy, dx) * 180) / Math.PI, value = Math.round(((az % 360) + 360) % 360);   // whole degrees by pointer
    // the first pick is a point ON THE SHELL: well inside it, or well clear of it (another dome, empty ground), gives nothing
    const wall = radiusOn(result, value, 0);
    if (wall && (r > wall + 2500 || r < wall * 0.3)) return { key: 'az', value, ok: false, why: 'miss' };
    return { key: 'az', value, ok: true };
  }
  const f = frameAt(u, st.az);
  if (i === 1) {
    const w = 2 * Math.abs(dx * f.nx + dy * f.ny);
    return { key: 'width', value: holdFigure(result, st, 'width', rounded(result, w)), ok: true };
  }
  const l = dx * f.ex + dy * f.ey, r = radiusOn(result, st.az, outHeight(st));
  if (r === null) return { key: 'out', value: 0, ok: false, why: 'high' };
  const out = rounded(result, l - r);
  if (!(out > 0)) return { key: 'out', value: 0, ok: false, why: 'inside' };
  return { key: 'out', value: holdFigure(result, st, 'out', out), ok: true };
}
/** The pointer moved: the figure it would give now is kept apart (the live outline) until a click takes it. */
export function movePointer(result, st, p) { const f = p ? pointFigure(result, st, p) : null; return { ...st, hover: f }; }
/** A click: the figure under the pointer is taken, when it gives one. */
export function clickPoint(result, st, p) {
  const f = pointFigure(result, st, p);
  if (!f || !f.ok) return { ...st, hover: f };
  return { ...st, [f.key]: f.value, hover: null };
}
/** A typed figure (millimetres; degrees for az). An empty one unsets a pick. */
export function typeFigure(result, st, key, v) {
  if (key === 'head') return OPENING_HEADS.includes(v) ? { ...st, head: v } : st;
  if (v === null || v === '') return PICKS.includes(key) ? { ...st, [key]: null, hover: null } : st;
  const n = holdFigure(result, st, key, v);
  return n === null ? st : { ...st, [key]: n, hover: null };
}
/** The figures as they stand with the pointer's own on top. */
export const liveValues = (st) => (st.hover && st.hover.ok ? { ...st, [st.hover.key]: st.hover.value } : st);

/** The profile (outline in (t, z)) the opening of these figures has, read through the model's own cleaning so that an arch is held to its height as the design will hold it. */
export function profileOf(st, width) {
  const o = cleanDome({ openings: [{ kind: zSill(st) > 0 ? 'window' : 'door', az: 0, width, height: st.height, sill: zSill(st), head: st.head }] }).dome.openings[0];
  if (!o) return null;
  return profile({ width: o.width, sill: o.sill, head: o.sill + o.height, headKind: o.head || 'flat', rise: o.rise });
}

/**
 * The live outline: polylines on plan [[x, y]…] and in space [[x, y, z]…] for what is known so far. → { plan: [{ pts, closed, dashed }], space: [{ pts, closed }], at: the point to put the
 * figures by, or null }.
 */
export function placeOutline(result, st) {
  const v = liveValues(st), plan = [], space = [], u = mainUnit(result);
  if (v.az === null) return { plan, space, at: null };
  const f = frameAt(u, v.az), P = (t, l) => [f.cx + l * f.ex + t * f.nx, f.cy + l * f.ey + t * f.ny], P3 = (t, l, z) => [...P(t, l), z];
  const base = radiusOn(result, v.az, zSill(v));
  if (base === null) return { plan, space, at: null };
  // the direction picked: a line through the shell
  plan.push({ pts: [P(0, Math.max(0, base - 900)), P(0, base + 900)], closed: false, dashed: true });
  space.push({ pts: [P3(0, base, zSill(v)), P3(0, base + 900, zSill(v))], closed: false });
  let at = P(0, base + 900);
  if (v.width === null) {   // the point picked: the line up the shell to the height of the head
    const up = [];
    for (let i = 0; i <= 16; i++) { const z = zSill(v) + (v.height * i) / 16, r = radiusOn(result, v.az, z); if (r !== null) up.push(P3(0, r, z)); }
    space.push({ pts: up, closed: false });
    return { plan, space, at };
  }
  const pr = profileOf(v, v.width);
  if (!pr) return { plan, space, at };
  const hw = pr.hw, root = (t, z) => rayRoot(u, f, t, z, 0);
  // the opening on the shell's own face
  const face = [];
  for (const [t, z] of [[-hw, pr.sill], ...pr.headPath(32, 0), [hw, pr.sill]]) { const r = root(t, Math.max(0, z)); if (r !== null) face.push(P3(t, r, z)); }
  space.push({ pts: face, closed: pr.sill > 0 });
  const edge = [-hw, hw].map((t) => root(t, zSill(v)));
  if (edge.some((r) => r === null)) return { plan, space, at };
  if (v.out === null || v.kind === 'plain') {   // (FX.576: an opening with neither entry nor hood has just its two sides)
    for (const [i, t] of [-hw, hw].entries()) plan.push({ pts: [P(t, edge[i] - 500), P(t, edge[i] + 500)], closed: false });
    plan.push({ pts: [P(-hw, edge[0]), P(hw, edge[1])], closed: false, dashed: true });
    return { plan, space, at: P(hw, edge[1] + 500) };
  }
  if (v.kind === 'entry') {
    const front = base + v.out;
    plan.push({ pts: [P(-hw, edge[0]), P(-hw, front), P(hw, front), P(hw, edge[1])], closed: false });
    const arc = pr.arched ? outlinePath(pr, 0).path : [[-hw, 0], [-hw, pr.head], [hw, pr.head], [hw, 0]];
    space.push({ pts: arc.map(([t, z]) => P3(t, front, z)), closed: false });
    for (const [t, z] of [[-hw, 0], [-hw, pr.zs], [0, pr.head], [hw, pr.zs], [hw, 0]]) { const r = root(t, z); if (r !== null) space.push({ pts: [P3(t, r, z), P3(t, front, z)], closed: false }); }
    return { plan, space, at: P(0, front) };
  }
  // the hood: back on the form along the head, front standing out by sin(pi tau) as the engine makes it
  const N = 32, back = [], lip = [], back3 = [], lip3 = [];
  pr.headPath(N, 0).forEach(([t, z], i) => { const r = root(t, z); if (r === null) return; const l = r + v.out * Math.sin((Math.PI * i) / N); back.push(P(t, r)); lip.push(P(t, l)); back3.push(P3(t, r, z)); lip3.push(P3(t, l, z)); });
  if (lip.length > 2) { plan.push({ pts: [...back, ...lip.slice().reverse()], closed: true }); space.push({ pts: lip3, closed: false }, { pts: back3, closed: false }); }
  for (const [i, t] of [-hw, hw].entries()) plan.push({ pts: [P(t, edge[i] - 400), P(t, edge[i])], closed: false });
  return { plan, space, at: lip.length ? lip[lip.length >> 1] : at };
}

/** The ordinary opening of the design's list these figures are, or null while a pick is missing. */
export function openingOf(st) {
  if (stepOf(st) < 3) return null;
  const sill = sillOf(st), o = { kind: sill > 0 ? 'window' : 'door', az: st.az, width: st.width, height: st.height, sill };
  if (st.level > 0) o.level = st.level;   // 0.12 DOME.26: its sill is measured from that floor's top
  if (st.head === 'arch') Object.assign(o, archFor(st.width, st.height));
  else if (st.head === 'segment') o.head = 'segment';
  if (st.kind === 'entry') Object.assign(o, { entry: st.out, sides: 'parallel' }); else o.hood = st.out;
  return o;
}

/**
 * The design's saved input with the opening added at the end of its list. A design whose list was never touched keeps its starting door; an arched
 * opening brings the starting frame figures (ours) when the design has none, as "Add an opening" does. → the patch { openings, frameWidth?, frameExtra? }.
 */
export function openingPatch(raw, o) {
  const list = (Array.isArray(raw.openings) ? raw.openings : DEFAULT_OPENINGS).map((x) => ({ ...x }));
  const patch = { openings: [...list, o] };
  if (o.head && !(Number(raw.frameWidth) > 0 && Number(raw.frameExtra) > 0)) Object.assign(patch, ARCH_FRAME_START);
  return patch;
}

/**
 * Would the engine really make it? Builds the design with the opening added (coarse grid) and looks for it. → { ok, patch, n (its number in the list), problem: { code, vars } | null (why
 * not, or a remark on one that is made: its footing left out) }.
 */
export function verifyPlacement(raw, spec, st) {
  const o = openingOf(st);
  if (!o) return { ok: false, patch: null, n: 0, problem: null };
  const patch = openingPatch(raw, o), n = patch.openings.length;
  const r = design({ ...raw, ...patch }, spec, { grid: 'coarse' });
  const bad = r.inputProblems.find((p) => p.field === 'openings' && p.n === n);
  const mine = r.design.openings.length;   // the engine numbers the openings it cuts; ones kept for later are not among them, and the new one is last
  const kept = (r.built.layout.kept || []).find((k) => k.n === mine && Math.abs(k.az - (o.az % 360)) < 1e-6);
  const row = (r.built.layout.openRows || []).find((x) => x.n === mine);
  const made = !!kept && !!row && !!(st.kind === 'entry' ? row.entry : row.hood);
  const said = r.problems.find((p) => p.vars && p.vars.n === mine && /^(opening|entry|hood)\./.test(p.code)) || null;
  if (made && !(bad && bad.why !== 'arch')) return { ok: true, patch, n, problem: said, result: r };
  return { ok: false, patch: null, n, problem: said || (bad ? { code: 'input', vars: { n: mine, part: bad.part } } : null) };
}


// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// 0.12.1 FX.576: an opening already in the list, picked up again. The same figures, the same live outline and the same checks as placing it; the pointer now MOVES it round the
// shell (its angle) and the grips at its two sides change its width. The result is the same list with that one opening changed, every other key it had (fill, frame, later…) kept.

/** The design's opening list as the panel holds it (a design never touched has its one starting door). */
export const listOf = (raw) => (Array.isArray(raw.openings) ? raw.openings : DEFAULT_OPENINGS);
/** The kind an existing opening is edited as: an entry, an awning (it has a hood) or a plain opening. */
export const editKind = (o) => (Number(o.entry) > 0 ? 'entry' : Number(o.hood) > 0 ? 'awning' : 'plain');
/** Opening `index` of the list as a placement in edit mode (az, width and the rest as they are), or null. */
export function placementFrom(result, raw, index) {
  const o = listOf(raw)[index];
  if (!o || typeof o !== 'object') return null;
  const d = result.design, lv = Math.round(Number(o.level)) > 0 && (d.floors || [])[Math.round(Number(o.level)) - 1] ? Math.round(Number(o.level)) : 0, k = editKind(o);
  const num = (v, dflt) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : dflt);
  const head = o.head === 'arch' || o.head === 'segment' ? o.head : 'flat';
  return { kind: k, level: lv, base: lv ? d.floors[lv - 1].level : 0, asked: k === 'plain' ? 'entry' : k, edit: { index, kind: o.kind === 'window' ? 'window' : 'door' }, az: num(o.az, 0) % 360, width: num(o.width, 1000),
    out: k === 'entry' ? num(o.entry, 0) : k === 'awning' ? num(o.hood, 0) : 0, height: num(o.height, 2100), sill: k === 'entry' || o.kind === 'door' ? 0 : num(o.sill, 0), head, hover: null };
}
/** The plan points of the opening's footprint: [t (across), l (along, from the dome's centre)] → the centre, its two shell-face ends, and how far it stands out. */
function footprint(result, st) {
  const u = mainUnit(result), f = frameAt(u, st.az), r = radiusOn(result, st.az, zSill(st));
  return r === null ? null : { u, f, r, out: st.kind === 'plain' ? 0 : st.out || 0 };
}
/** The openings of the list whose footprint on the plan is at p (dome axes), nearest first: [index…]. tol = how far outside the drawn lines still counts (mm). */
export function openingHits(result, raw, p, tol = 250) {
  const u = mainUnit(result), hits = [];
  listOf(raw).forEach((o, i) => {
    const st = placementFrom(result, raw, i);
    if (!st) return;
    const f = frameAt(u, st.az), r = radiusOn(result, st.az, zSill(st));
    if (r === null) return;
    const dx = p[0] - u.cx, dy = p[1] - u.cy, t = dx * f.nx + dy * f.ny, l = dx * f.ex + dy * f.ey, out = st.kind === 'plain' ? 0 : st.out;
    if (Math.abs(t) <= st.width / 2 + tol && l >= r - 500 - tol && l <= r + out + tol) hits.push({ i, score: Math.abs(t) + Math.abs(l - (r + out / 2)) * 0.5 });
  });
  return hits.sort((a, b) => a.score - b.score || a.i - b.i).map((h) => h.i);
}
/** Which side's grip is at p: -1 or 1 (the sign of t, across the opening), or 0 for none. */
export function gripAt(result, st, p, tol = 250) {
  const fp = footprint(result, st);
  if (!fp) return 0;
  const hw = st.width / 2, dx = p[0] - fp.u.cx, dy = p[1] - fp.u.cy, t = dx * fp.f.nx + dy * fp.f.ny, l = dx * fp.f.ex + dy * fp.f.ey;
  for (const sg of [-1, 1]) { const r = rayRoot(fp.u, fp.f, sg * hw, zSill(st), 0); if (r !== null && Math.hypot(t - sg * hw, l - r) <= tol) return sg; }
  return 0;
}
/** The two grips' places on the plan [[x, y], [x, y]] in the dome's axes (at the shell face), or []. */
export function gripPoints(result, st) {
  const fp = footprint(result, st);
  if (!fp) return [];
  const hw = st.width / 2, out = [];
  for (const sg of [-1, 1]) { const r = rayRoot(fp.u, fp.f, sg * hw, zSill(st), 0); if (r !== null) out.push([fp.f.cx + r * fp.f.ex + sg * hw * fp.f.nx, fp.f.cy + r * fp.f.ey + sg * hw * fp.f.ny]); }
  return out;
}
/** What the pointer at p means for a moved opening: its new angle (whole degrees by pointer), or why not. */
export function editFigure(result, st, p) {
  const u = mainUnit(result), dx = p[0] - u.cx, dy = p[1] - u.cy, r = Math.hypot(dx, dy);
  if (r < 200) return { key: 'az', value: st.az, ok: false, why: 'centre' };
  const value = Math.round(((((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360);
  return { key: 'az', value, ok: true };
}
/** The pointer moved an opening picked up: its live outline is where the pointer says (nothing is taken yet). */
export const editMove = (result, st, p) => ({ ...st, hover: p ? editFigure(result, st, p) : null });
/** A grip dragged: the width is twice the pointer's distance from the opening's own line, held as the tool holds it. */
export function widthFigure(result, st, p) {
  const u = mainUnit(result), f = frameAt(u, st.az), w = 2 * Math.abs((p[0] - u.cx) * f.nx + (p[1] - u.cy) * f.ny);
  return { key: 'width', value: holdFigure(result, st, 'width', rounded(result, w)), ok: true };
}
/** The saved opening this edit makes: the old one with the figures changed (an arched head keeps its half-round arch at the new width). */
export function editedOpening(raw, st) {
  const was = listOf(raw)[st.edit.index], v = liveValues(st), o = { ...was, az: v.az, width: v.width, height: v.height };
  if (st.level > 0) o.level = st.level; else delete o.level;   // DOME.26
  if (st.kind === 'entry') o.entry = v.out; else if (st.kind === 'awning') o.hood = v.out;
  if (st.kind !== 'entry' && was.kind === 'window') o.sill = v.sill;
  if (v.head === 'arch') { delete o.rise; Object.assign(o, archFor(v.width, v.height)); }
  else if (v.head === 'segment') { o.head = 'segment'; if (Number(was.rise) > 0) o.rise = Math.min(Number(was.rise), v.width / 2); }
  else delete o.head, delete o.rise;
  return o;
}
/**
 * Would the engine still make it? As verifyPlacement: the design built (coarse) with the opening changed. → { ok, patch ({ openings }), n, problem | null }.
 * An opening kept for later is not cut: only the input boxes can refuse it.
 */
export function verifyEdit(raw, spec, st) {
  const list = listOf(raw).map((x) => ({ ...x })), i = st.edit.index, o = editedOpening(raw, st);
  list[i] = o;
  const patch = { openings: list };
  const r = design({ ...raw, ...patch }, spec, { grid: 'coarse' }), r0 = design(raw, spec, { grid: 'coarse' });
  const n = o.later ? null : 1 + list.slice(0, i).filter((x) => !x.later).length;
  const OPEN = /^opening\.(overlap|wide|high|narrow|nofloor|partend)/;
  const key = (p) => p.code + ':' + (p.vars && p.vars.n);
  const before = new Set(r0.problems.filter((p) => OPEN.test(p.code)).map(key));
  // a refusal is any remark of the "left out" kind that was not there before the change, on ANY opening (dropped onto a neighbour, the neighbour may be the one the engine leaves out)
  const fresh = r.problems.filter((p) => OPEN.test(p.code) && !before.has(key(p)));
  const bad = r.inputProblems.find((p) => p.field === 'openings' && p.n === i + 1 && p.why !== 'arch');
  const said = fresh[0] || (n === null ? null : r.problems.find((p) => p.vars && p.vars.n === n && /^(opening|entry|hood)\./.test(p.code))) || null;
  const lost = (r.built.layout.kept || []).length < (r0.built.layout.kept || []).length;
  const kept = n === null ? true : (r.built.layout.kept || []).some((k) => k.n === n && Math.abs(k.az - (o.az % 360)) < 1e-6);
  if (!bad && !fresh.length && !lost && kept) return { ok: true, patch, n: i + 1, problem: said };
  return { ok: false, patch: null, n: i + 1, problem: fresh[0] || said || (bad ? { code: 'input', vars: { n: i + 1, part: bad.part } } : null) };
}
/** Make the placement stand on another floor (the Floor box, or the plan being worked on changing): the base moves, an entry becomes an awning there and back. */
export function setLevel(result, st, level) {
  const n = newPlacement(st.asked || st.kind, result, level);
  if (st.edit) return { ...st, level: n.level, base: n.base, hover: null };
  const changed = n.kind !== st.kind;
  return { ...st, level: n.level, base: n.base, kind: n.kind, height: Math.min(st.height, n.height), hover: null, ...(changed ? { out: null, sill: n.sill } : {}) };
}
