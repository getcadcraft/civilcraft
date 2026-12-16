/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ents.js — what Blueprint Racer puts INTO the drawing, as ordinary CadCraft entities (polylines, lines, circles, text on layers of its
 * own), so it saves, plots and exports like anything else:
 *   - the demo circuits (RACEMAP): the centerline on RACE-LINE, the road edges on RACE-EDGE, a start line
 *   - the line you drove (RACEPATH): your best lap (or the whole drive) in three colors of speed, a ring at each braking point, lap times
 *   - your race on a NEW SHEET (RACESHEET): the plan with every car's line, numbered corners, the results, your lap times and a speed trace
 * No DOM.
 */
import { LAYERS, buildTrack, edges, corners, pointAt } from './track.js';
import { fmt } from './race.js';

export const LAYER_STYLE = {
  [LAYERS.line]: { color: 5 }, [LAYERS.edge]: { color: 7 }, [LAYERS.path]: { color: 3 },
  [LAYERS.sheet]: { color: 7 }, [LAYERS.sheetPlan]: { color: 7 }, [LAYERS.sheetPaths]: { color: 5 }, [LAYERS.sheetMarks]: { color: 1 },
};
export function ensureLayers(doc) { for (const [name, style] of Object.entries(LAYER_STYLE)) if (!doc.layers.has(name)) doc.addLayer({ name, ...style }); }

// ---- the demo circuits: closed outlines in metres (the corners are rounded when the circuit is read) ---------------------------------------
export const TRACKS = {
  // a fast, flowing circuit: a long back straight, a sweeping bend, a chicane and a tight final corner
  flow: [[150, 30], [300, 30], [385, 55], [410, 120], [385, 175], [330, 190], [300, 215], [260, 250], [200, 265], [150, 240], [140, 200], [105, 185], [70, 205], [25, 175], [20, 95], [55, 45]],
  // a short stadium-style circuit: tight corners, a hairpin and an infield loop
  stadium: [[110, 25], [240, 25], [330, 30], [370, 70], [355, 120], [300, 140], [270, 175], [300, 215], [255, 245], [190, 230], [160, 190], [120, 195], [95, 240], [45, 245], [20, 200], [40, 140], [20, 90], [45, 40]],
  // a long straight, two hairpins and a sweeping return
  hairpins: [[60, 30], [200, 30], [330, 30], [395, 55], [405, 100], [370, 130], [280, 135], [190, 140], [160, 175], [190, 210], [290, 215], [370, 235], [380, 270], [330, 295], [220, 290], [120, 285], [50, 270], [20, 225], [30, 165], [55, 120], [20, 75]],
  // a fast oval with a kink on the back straight
  oval: [[110, 40], [210, 52], [310, 40], [385, 80], [402, 150], [385, 220], [310, 262], [210, 250], [110, 262], [35, 220], [18, 150], [35, 80]],
  // a rectilinear loop of long straights and square corners, with a narrow dog-leg through the middle
  blocks: [[40, 40], [380, 40], [380, 140], [250, 140], [250, 100], [170, 100], [170, 200], [380, 200], [380, 290], [40, 290], [40, 195], [105, 195], [105, 120], [40, 120]],
  // a sprawling, sinuous circuit that doubles back on itself without crossing
  meander: [[90, 40], [200, 25], [310, 50], [390, 45], [410, 100], [370, 130], [290, 115], [200, 140], [120, 125], [100, 165], [150, 200], [240, 185], [330, 215], [400, 200], [410, 260], [350, 290], [260, 275], [170, 295], [90, 280], [30, 250], [25, 150], [30, 90]],
  // a mountain road: it climbs through hairpins to a summit and comes back down (the third number is the height in metres)
  summit: [[60, 40, 0], [200, 35, 2], [330, 45, 6], [395, 90, 14], [360, 140, 24], [250, 150, 30], [150, 140, 38], [90, 175, 46], [130, 215, 52], [240, 225, 48], [340, 215, 40], [395, 255, 30], [330, 292, 20], [200, 287, 12], [90, 292, 6], [30, 240, 3], [30, 140, 1]],
};
// the same long straight and hairpins over hills: the third number of a point is its height in metres (CivilCraft draws circuits like this from an alignment)
TRACKS.hills = TRACKS.hairpins.map(([x, y], i, a) => [x, y, Math.round(11 + 11 * Math.sin((i / a.length) * Math.PI * 4 + 0.6) + 4 * Math.sin((i / a.length) * Math.PI * 10))]);
export const TRACK_NAMES = Object.keys(TRACKS);

const scaleE = (e, s) => { const o = { ...e }; if (o.pts) o.pts = o.pts.map((p) => ({ ...p, x: s(p.x), y: s(p.y) })); for (const k of ['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r']) if (typeof o[k] === 'number') o[k] = s(o[k]); return o; };

/** A demo circuit as entity specs in drawing units (`upm` drawing units per metre). Its centerline, its road edges, its start line. */
export function demoEntities(upm = 1, name = 'flow', width = 12) {
  const pts = (TRACKS[name] || TRACKS.flow).map(([x, y, z]) => (z === undefined ? { x: x * upm, y: y * upm } : { x: x * upm, y: y * upm, z: z * upm }));
  const line = { type: 'poly', layer: LAYERS.line, closed: true, pts };
  const tr = buildTrack([line], { width });
  const out = [line];
  const ed = edges(tr);
  for (const side of [ed.left, ed.right]) out.push({ type: 'poly', layer: LAYERS.edge, closed: true, pts: side.map((p, i) => { const d = tr.toDrawing(p.x, p.y); return tr.hasZ ? { x: d.x, y: d.y, z: tr.z[i] * tr.unit } : { x: d.x, y: d.y }; }) });
  const a = tr.toDrawing(ed.left[0].x, ed.left[0].y), b = tr.toDrawing(ed.right[0].x, ed.right[0].y);
  out.push({ type: 'line', layer: LAYERS.edge, x1: a.x, y1: a.y, x2: b.x, y2: b.y, color: 1 });
  const lab = tr.toDrawing(tr.x[0] + tr.nx[0] * (tr.hw + 6), tr.y[0] + tr.ny[0] * (tr.hw + 6));
  out.push({ type: 'text', layer: LAYERS.edge, x: lab.x, y: lab.y, h: 6 * upm, rot: 0, s: 'START', ha: 'center', va: 'baseline' });
  return out;
}

/** Draw a demo circuit into the open drawing as one undo step. Returns how many objects were added. */
export function drawDemo(doc, upm = 1, name = 'flow', width = 12) {
  const ents = demoEntities(upm, name, width);
  doc.change('RACEMAP', () => { ensureLayers(doc); for (const e of ents) doc.add({ ...e }); });
  return ents.length;
}

// ---- the line you drove ---------------------------------------------------------------------------------------------------------------

/** Speed to a colour band: slow red, medium yellow, fast green (index colors). */
export const band = (v, top = 52) => (v < top * 0.45 ? 1 : v < top * 0.75 ? 2 : 3);

/** The samples of the line worth drawing: the player's best lap when there is one, otherwise everything driven. */
export function drivenLine(race) {
  const lg = race.log.paths[race.player.id] || [];
  const p = race.player;
  if (p.best !== null) {
    // the lap whose time is the best one: its end is where its time was logged
    const rec = race.log.laps.filter((l) => l.id === p.id && l.best).pop();
    if (rec) {
      const endT = rec.t === undefined ? null : rec.t;
      void endT;
    }
  }
  return { pts: race.bestLapPath && race.bestLapPath.length > 3 ? race.bestLapPath : lg, best: !!(race.bestLapPath && race.bestLapPath.length > 3) };
}

/** Split a line into runs of one speed band. → [{ band, pts: [{x, y}] }] */
export function runs(samples, top) {
  const out = []; let cur = null;
  for (const s of samples) {
    const bd = band(s.v, top);
    if (!cur || cur.band !== bd) { const prev = cur && cur.pts[cur.pts.length - 1]; cur = { band: bd, pts: prev ? [prev] : [] }; out.push(cur); }
    cur.pts.push({ x: s.x, y: s.y });
  }
  return out.filter((r) => r.pts.length > 1);
}

/** Where you started braking: the first sample of each braking stretch that follows 0.5 s of not braking. */
export function brakePoints(samples) {
  const out = []; let was = false, last = -9;
  for (const s of samples) { if (s.b && !was && s.t - last > 0.8 && s.v > 15) out.push(s); if (s.b) last = s.t; was = s.b; }
  return out;
}

/** Your driving line as entities in the model. */
export function pathEntities(race, tr) {
  const { pts, best } = drivenLine(race), out = [], u = tr.unit;
  for (const r of runs(pts, 52)) out.push({ type: 'poly', layer: LAYERS.path, closed: false, pts: r.pts.map((p) => { const d = tr.toDrawing(p.x, p.y); return { x: d.x, y: d.y }; }), color: r.band });
  for (const b of brakePoints(pts)) { const d = tr.toDrawing(b.x, b.y); out.push({ type: 'circle', layer: LAYERS.path, cx: d.x, cy: d.y, r: 1.6 * u, color: 1 }); }
  const lab = tr.toDrawing(tr.width / 2, -6), p = race.player;
  out.push({ type: 'text', layer: LAYERS.path, x: lab.x, y: lab.y, h: 5 * u, rot: 0, s: `${best ? 'BEST LAP' : 'DRIVE'} ${best ? fmt(p.best) : ''}`.trim(), ha: 'center', va: 'baseline' });
  return out;
}

/** Draw your driving line into the model as one undo step. Returns how many objects were added. */
export function drawPath(doc, race, tr) {
  const ents = pathEntities(race, tr);
  doc.change('RACEPATH', () => { ensureLayers(doc); for (const e of ents) doc.add({ ...e }); });
  return ents.length;
}

// ---- your race on a new sheet ---------------------------------------------------------------------------------------------------------

const PAPER = { key: 'iso-a3', unit: 'mm', w: 420, h: 297, x0: 0, y0: 0 };
const CAR_COLORS = [3, 1, 4, 5, 6, 30, 140, 190];

/** The sheet's entities in millimetres on an A3 landscape sheet. `meta` = { name, when, trackName, t }. */
export function sheetEntities(race, tr, meta = {}) {
  const out = [], T = meta.t || ((k) => k), p = race.player;
  const S = LAYERS;
  const text = (x, y, h, s, ha = 'left', layer = S.sheet, color) => out.push({ type: 'text', layer, x, y, h, rot: 0, s: String(s), ha, va: 'baseline', ...(color !== undefined ? { color } : {}) });
  const ln = (x1, y1, x2, y2, layer = S.sheet, color) => out.push({ type: 'line', layer, x1, y1, x2, y2, ...(color !== undefined ? { color } : {}) });
  const poly = (pts, layer, color, closed = false) => out.push({ type: 'poly', layer, closed, pts: pts.map((q) => ({ x: q.x, y: q.y })), ...(color !== undefined ? { color } : {}) });
  const m = 10;
  poly([{ x: m, y: m }, { x: PAPER.w - m, y: m }, { x: PAPER.w - m, y: PAPER.h - m }, { x: m, y: PAPER.h - m }], S.sheet, undefined, true);
  // title block
  const tbx = 300; ln(tbx, m, tbx, m + 32); ln(tbx, m + 32, PAPER.w - m, m + 32); ln(tbx, m + 16, PAPER.w - m, m + 16);
  text(tbx + 3, m + 24, 5, T('sheet.title')); text(tbx + 3, m + 19, 2.6, meta.name || T('sheet.track-default'));
  text(tbx + 3, m + 11, 3, p.finished ? T('sheet.result', { place: p.place, of: race.cars.length }) : T('sheet.unfinished')); text(tbx + 3, m + 4.5, 2.4, meta.when || '');
  // the plan
  const ax0 = m + 8, ay0 = m + 14, aw = 270, ah = PAPER.h - 2 * m - 28;
  const k = Math.min(aw / tr.width, ah / tr.height), ox = ax0 + (aw - tr.width * k) / 2, oy = ay0 + (ah - tr.height * k) / 2;
  const X = (x) => ox + x * k, Y = (y) => oy + y * k, pt = (q) => ({ x: X(q.x), y: Y(q.y) });
  text(ax0, PAPER.h - m - 8, 4, T('sheet.plan-of', { track: meta.trackName || T('sheet.track-default') })); text(ax0, PAPER.h - m - 13, 2.4, T('sheet.scale', { mm: k.toFixed(2) }));
  const ed = edges(tr);
  poly(ed.left.map(pt), S.sheetPlan, 7, true); poly(ed.right.map(pt), S.sheetPlan, 7, true);
  ln(X(ed.left[0].x), Y(ed.left[0].y), X(ed.right[0].x), Y(ed.right[0].y), S.sheetMarks, 1);
  // everybody's line (the bots' as they drove the race), then yours in three colors of speed
  race.cars.forEach((c, i) => { if (c === p) return; const lg = race.log.paths[c.id] || []; if (lg.length > 1) poly(lg.map(pt), S.sheetPaths, CAR_COLORS[(i + 1) % CAR_COLORS.length]); });
  const dl = drivenLine(race);
  for (const r of runs(dl.pts, 52)) poly(r.pts.map(pt), S.sheetPaths, r.band);
  for (const b of brakePoints(dl.pts)) out.push({ type: 'circle', layer: S.sheetMarks, cx: X(b.x), cy: Y(b.y), r: 1.1, color: 1 });
  // numbered corners
  corners(tr).forEach((c, i) => {
    const o = tr.hw + 12, cx = c.x - Math.sin(tr.a[Math.round(c.s / tr.ds) % tr.n]) * Math.sign(c.k) * -o, cy = c.y + Math.cos(tr.a[Math.round(c.s / tr.ds) % tr.n]) * Math.sign(c.k) * -o;
    out.push({ type: 'circle', layer: S.sheetMarks, cx: X(cx), cy: Y(cy), r: 2.4 }); text(X(cx), Y(cy) - 0.9, 2.2, i + 1, 'center', S.sheetMarks);
  });
  // the right column: results, your laps, the speed trace
  const rx = 300, rw = PAPER.w - m - rx;
  let y = PAPER.h - m - 10;
  text(rx + 3, y, 4, T('sheet.results')); y -= 7;
  text(rx + 3, y, 2.4, T('sheet.col-pos')); text(rx + 14, y, 2.4, T('sheet.col-name')); text(rx + 62, y, 2.4, T('sheet.col-best'), 'right'); text(rx + rw - 3, y, 2.4, T('sheet.col-total'), 'right'); y -= 2; ln(rx + 3, y, rx + rw - 3, y); y -= 4.2;
  for (const c of (race.order || race.cars).slice(0, 8)) { text(rx + 3, y, 2.4, c.place); text(rx + 14, y, 2.4, c === p ? T('sheet.you') : c.name, 'left', S.sheet, c === p ? 3 : undefined); text(rx + 62, y, 2.4, fmt(c.best), 'right'); text(rx + rw - 3, y, 2.4, c.finished ? fmt(c.finishTime) : '–', 'right'); y -= 4.2; }
  y -= 4; text(rx + 3, y, 4, T('sheet.laps')); y -= 6;
  p.lapTimes.slice(0, 10).forEach((l, i) => { text(rx + 3, y, 2.4, T('sheet.lap', { n: i + 1 })); text(rx + 40, y, 2.4, fmt(l), 'right', S.sheet, l === p.best ? 3 : undefined); y -= 4.2; });
  // the speed trace of the line drawn on the plan: speed against distance
  const gx = rx + 3, gw = rw - 6, gh = 34, gy = m + 62;
  text(gx, gy + gh + 5, 3, T('sheet.speed-trace')); poly([{ x: gx, y: gy }, { x: gx + gw, y: gy }, { x: gx + gw, y: gy + gh }, { x: gx, y: gy + gh }], S.sheet, undefined, true);
  const sp = dl.pts.filter((q) => q.s !== undefined);
  if (sp.length > 2) {
    const trace = []; let sIdx = sp[0].s, off = 0, prevS = sp[0].s;
    for (const q of sp) { if (q.s < prevS - tr.length / 2) off += tr.length; prevS = q.s; trace.push({ d: q.s + off - sIdx, v: q.v }); }
    const dmax = Math.max(1, trace[trace.length - 1].d), pts = trace.map((q) => ({ x: gx + (q.d / dmax) * gw, y: gy + Math.min(1, q.v / 60) * gh }));
    poly(pts, S.sheetPaths, 3);
    for (const v of [100, 200]) { const yy = gy + (v / 3.6 / 60) * gh; ln(gx, yy, gx + gw, yy, S.sheetMarks, 8); text(gx + 1, yy + 0.8, 1.8, v, 'left', S.sheetMarks); }
  }
  const ly = m + 54;
  text(rx + 3, ly + 3, 2.4, T('sheet.legend')); ln(rx + 3, ly - 1, rx + 13, ly - 1, S.sheetPaths, 3); text(rx + 16, ly - 2, 2.2, T('sheet.legend-fast')); ln(rx + 3, ly - 5, rx + 13, ly - 5, S.sheetPaths, 2); text(rx + 16, ly - 6, 2.2, T('sheet.legend-mid'));
  ln(rx + 3, ly - 9, rx + 13, ly - 9, S.sheetPaths, 1); text(rx + 16, ly - 10, 2.2, T('sheet.legend-slow')); out.push({ type: 'circle', layer: S.sheetMarks, cx: rx + 8, cy: ly - 13, r: 1.1, color: 1 }); text(rx + 16, ly - 14, 2.2, T('sheet.legend-brake'));
  return out;
}

/** Put your race on a NEW sheet (an A3 landscape layout): one undo step takes it away. Returns { name, count, layout }. */
export function drawSheet(doc, race, tr, meta = {}) {
  const T = meta.t || ((k) => k);
  let n = 1; while (doc.layouts.some((l) => l.name === T('sheet.layout-name', { n }))) n++;
  const name = T('sheet.layout-name', { n });
  const ents = sheetEntities(race, tr, { ...meta, name });
  const layout = { name, paper: { ...PAPER }, entities: new Map() };
  doc.change('RACESHEET', () => { ensureLayers(doc); doc.setLayouts([...doc.layouts, layout]); for (const e of ents) doc.add({ ...e }, layout.entities); });
  return { name, count: ents.length, layout };
}
