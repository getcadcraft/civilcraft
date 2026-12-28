/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — tool descriptions, results for an assistant and protocol words; the view page's words are in chat-viewer.js. */
/**
 * views.mjs — a floor plan or a drawing shown inside an AI chat as a viewer (MW.1614; MCP Apps, protocol 2026-01-26,
 * extension io.modelcontextprotocol/ui), and a building model shown in 3D (MW.1650: model_show, page chat-viewer-3d.js).
 *
 *   mountViews(dispatcher, env) → { resources: { list, read }, sawClient(capabilities) }
 *
 * Adds the tools plan_show (IFC), model_show (IFC, in 3D), drawing_show (DWG / DXF) and view_data (app only: another level or the
 * next part of a view's data, by an id) and the three ui:// pages. A client that says it shows views gets compact drawing data in structuredContent and
 * the view named in _meta; every client gets the same content (a text summary and a PNG). No path ever comes from the view: a
 * token names one file that plan_show or drawing_show already opened, and ends with the server process.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { toolResult, ToolError, MAX_RESULT_BYTES, UNTRUSTED_NOTE } from './core.mjs';

export const UI_EXTENSION = 'io.modelcontextprotocol/ui';
export const VIEW_MIME = 'text/html;profile=mcp-app';
export const PLAN_URI = 'ui://cadcraft/plan-viewer.html';
export const DRAWING_URI = 'ui://cadcraft/drawing-viewer.html';
export const MODEL_URI = 'ui://cadcraft/model-viewer.html';
/** The protocol's `_meta.ui` of both pages: no outside address at all. */
export const VIEW_META = { ui: { csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] }, prefersBorder: true } };
const DATA_BUDGET = MAX_RESULT_BYTES - 4096;   // structuredContent stays under the server's result limit
const MAX_TILES = 64, MAX_TOKENS = 16, MAX_FILE = 200 * 1048576, PLAN_Q = 2;   // plan coordinates are half millimetres

const bytesOf = (v) => Buffer.byteLength(JSON.stringify(v));

/** Spreads items (in order) over parts that each stay under `budget` bytes of JSON. → [[{ key, item }]] */
function pack(entries, budget, firstBudget) {
  const parts = [[]];
  let size = 0;
  for (const e of entries) {
    const n = bytesOf(e.item) + 1;
    const cap = parts.length === 1 ? firstBudget : budget;
    if (size + n > cap && (parts.length > 1 ? parts[parts.length - 1].length : true)) { parts.push([]); size = 0; }
    parts[parts.length - 1].push(e); size += n;
  }
  return parts;
}
/** Interleaves x and y bits, so primitives that are near each other on the sheet fall into the same tile. */
function morton(x, y) {
  let m = 0;
  for (let i = 9; i >= 0; i--) m = m * 4 + (((x >> i) & 1) << 1 | ((y >> i) & 1));
  return m;
}
/** [x, y, x, y …] as first point then steps. */
function delta(pts) {
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length; i += 2) out.push(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return out;
}

/**
 * Cuts the data into the first answer and further tiles. `head` goes in the first answer whole; `prims` (with a centre and an
 * extent) and `objects` are spread. Primitives smaller than a line's width at the fitted size are left out; when the data still
 * needs more than MAX_TILES tiles, the smallest further ones are left out and counted.
 */
function tiled(head, prims, objects, box) {
  const span = Math.max(box[2] - box[0], box[3] - box[1], 1);
  const cell = (v, o) => Math.max(0, Math.min(1023, Math.floor(((v - o) / span) * 1023)));
  let kept = prims.filter((p) => p.size >= span / 2000 || p.keep);
  let dropped = prims.length - kept.length;
  const room = () => DATA_BUDGET - bytesOf(head) - 256;
  if (room() < 2000) throw new ToolError('result_too_large', 'This file has more names than the view can list.');
  for (;;) {
    const sorted = kept.slice().sort((a, b) => morton(cell(a.c[0], box[0]), cell(a.c[1], box[1])) - morton(cell(b.c[0], box[0]), cell(b.c[1], box[1])));
    const entries = [...objects.map((o) => ({ key: 'o', item: o })), ...sorted.map((p) => ({ key: 'g', item: p.a }))];
    const parts = pack(entries, DATA_BUDGET - 512, room());
    if (parts.length <= MAX_TILES || kept.length < 100) {
      const tiles = parts.slice(0, MAX_TILES).map((part) => ({ g: part.filter((e) => e.key === 'g').map((e) => e.item), o: part.filter((e) => e.key === 'o').map((e) => e.item) }));
      return { first: { ...head, tiles: tiles.length, ...(dropped ? { leftOut: dropped } : {}), g: tiles[0].g, o: tiles[0].o }, tiles };
    }
    const keepN = Math.floor(kept.length * (MAX_TILES / parts.length) * 0.95);
    const before = kept.length;
    kept = kept.slice().sort((a, b) => b.size - a.size).slice(0, keepN);
    dropped += before - kept.length;
  }
}

function primitive(layer, type, pts, extra = []) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
  return { a: [layer, type, delta(pts), ...extra], c: [(x0 + x1) / 2, (y0 + y1) / 2], size: Math.hypot(x1 - x0, y1 - y0) };
}
/** A polyline as primitives of at most 400 points each (one very long one would not fit a tile). */
function lines(out, layer, pts, closed) {
  if (pts.length < 4) return;
  if (pts.length <= 800) { out.push(primitive(layer, closed ? 1 : 0, pts)); return; }
  const all = closed ? [...pts, pts[0], pts[1]] : pts;
  for (let i = 0; i + 2 < all.length; i += 798) out.push(primitive(layer, 0, all.slice(i, i + 800)));
}

// ------------------------------------------------------------------ the plan of an IFC model

async function planModel(bytes, real) {
  const [{ IfcSession }, { load }] = await Promise.all([import('../cli/headless/ifc.mjs'), import('../cli/headless/apps.mjs')]);
  const s = await IfcSession.open(bytes, real);
  const ed = await s.editor();
  const [ops, pe, rooms, cols, stairs, mw, raster] = await Promise.all([load('bimcraft', 'model-ops.js'), load('bimcraft', 'plan-export.js'), load('bimcraft', 'model-rooms.js'), load('bimcraft', 'model-columns.js'), load('bimcraft', 'res-stair.js'), load('bimcraft', 'model-write.js'), import('../cli/headless/ifc-raster.mjs')]);
  const snap = ops.snapshotModel(ed);
  if (!snap.levels.length) throw new ToolError('unsupported', 'The model has no levels (IfcBuildingStorey), so there is no plan to draw.');
  const levels = snap.levels.slice().sort((a, b) => a.elevation - b.elevation);
  const writer = new mw.ModelWriter(ed.W, ed.api, ed.mid);
  const roomsOfLevel = (lv) => {
    const spaces = snap.derived.spaces.filter((x) => x.storey === lv.id);
    if (!spaces.length) return [];
    const loops = ops.loopsOf(ed, lv.id).rooms;
    return spaces.map((sp) => {
      const loop = loops.find((l) => rooms.inPoly(sp.seed[0], sp.seed[1], l.poly) && !(l.holes || []).some((h) => rooms.inPoly(sp.seed[0], sp.seed[1], h)));
      return loop ? { number: String(sp.number || ''), name: String(sp.name || ''), area: Math.round(loop.area / 1e3) / 1e3, poly: loop.poly, at: rooms.labelPoint(loop.poly) } : null;
    }).filter(Boolean).sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true }));
  };
  return { s, ed, snap, levels, writer, roomsOfLevel, pe, cols, stairs, raster, name: path.basename(real) };
}

function pickLevel(M, ref) {
  const { levels, snap } = M;
  if (ref === undefined || ref === null || ref === '') {
    return levels.find((l) => snap.derived.spaces.some((x) => x.storey === l.id)) || levels.find((l) => snap.walls.some((w) => w.storey === l.id)) || levels[0];
  }
  const s = String(ref).trim().toLowerCase();
  const lv = levels.find((l) => String(l.name).toLowerCase() === s) || levels.find((l) => l.guid === String(ref)) || (/^\d{1,3}$/.test(s) ? levels[Number(s) - 1] : null);
  if (!lv) throw new ToolError('not_found', 'No level "' + ref + '". Levels: ' + levels.map((l, i) => (i + 1) + ' ' + l.name).join(', ') + '.');
  return lv;
}

const PLAN_LAYERS = ['Walls', 'Doors', 'Windows', 'Stairs', 'Columns', 'Rooms'];

function planData(M, lv, off) {
  const { snap, pe, writer } = M;
  const X = (x) => Math.round(x * PLAN_Q), Y = (y) => Math.round(-y * PLAN_Q) || 0;
  const flat = (poly) => poly.flatMap((p) => [X(p[0]), Y(p[1])]);
  const prims = [], objects = [];
  const mm = (v) => Math.round(v);
  const obj = (k, l, name, poly, facts, ask) => objects.push({ k, l, n: String(name || '').slice(0, 120), p: delta(flat(poly)), f: facts, ask });
  const scene = pe.planSceneOf(snap, lv.id, { cutZ: 1200 });
  const walls = snap.walls.filter((w) => w.storey === lv.id), wallBy = new Map(walls.map((w) => [w.guid, w]));
  for (const w of scene.walls) {
    for (const piece of w.pieces || []) if (piece.length > 2) prims.push(primitive(0, 2, flat(piece)));
    const src = wallBy.get(w.guid);
    if (src && w.poly.length > 2) obj('wall', 0, src.typeName, w.poly, [['Length', mm(src.len) + ' mm'], ['Thickness', mm(src.t) + ' mm']], 'the wall ' + (src.typeName || '') + ', ' + mm(src.len) + ' mm long');
  }
  for (const e of (scene.wallEdges && scene.wallEdges.length ? scene.wallEdges : scene.walls.map((w) => w.poly))) lines(prims, 0, flat(e), true);
  const opBy = new Map(snap.openings.map((o) => [o.guid, o]));
  const counts = { door: 0, window: 0 };
  for (const sym of scene.symbols) {
    const o = opBy.get(sym.guid);
    const door = o && o.kind === 'door', l = door ? 1 : 2;
    if (o && (o.kind === 'door' || o.kind === 'window')) counts[o.kind]++;
    for (const seg of [...(sym.lines || []), ...(sym.thin || []), ...(sym.dashed || [])]) for (let i = 0; i + 3 < seg.length; i += 4) lines(prims, l, [X(seg[i]), Y(seg[i + 1]), X(seg[i + 2]), Y(seg[i + 3])], false);
    for (const a of sym.arcs || []) {
      const r = Math.round(a.r * PLAN_Q), cx = X(a.c[0]), cy = Y(a.c[1]);
      let a0 = a.a0, sweep = a.a1 - a.a0;
      prims.push({ a: [l, 3, [cx, cy, r, Math.round(a0 * 1800 / Math.PI), Math.round(sweep * 1800 / Math.PI)]], c: [cx, cy], size: 2 * r });
    }
    if (o && sym.poly) {
      const what = o.kind === 'door' ? 'Door' : o.kind === 'window' ? 'Window' : 'Opening';
      obj(o.kind, l, (o.mark ? o.mark + ' ' : '') + (o.name || o.typeName || what), sym.poly, [['Width', mm(o.width) + ' mm'], ['Height', mm(o.height) + ' mm'], ...(o.kind === 'window' ? [['Sill', mm(o.sill || 0) + ' mm']] : [])], 'the ' + what.toLowerCase() + ' ' + (o.mark ? o.mark + ' ' : '') + (o.name || '') + ', ' + mm(o.width) + ' x ' + mm(o.height) + ' mm');
    }
  }
  let stairList = [];
  try { stairList = M.stairs.readStairs(writer).filter((x) => x.storey === lv.id); } catch { stairList = []; }
  for (const st of stairList) {
    try {
      const L = M.stairs.stairLayout({ ...st, height: M.stairs.stairHeight(writer, st).height });
      for (const pc of L.pieces || []) for (const e of pc.kind === 'landing' ? [pc] : pc.treads || []) if (e.poly && e.poly.length > 2) lines(prims, 3, flat(e.poly), true);
      if (L.outline && L.outline.length > 2) { lines(prims, 3, flat(L.outline), true); obj('stair', 3, 'Stair', L.outline, [['Width', mm(st.width) + ' mm']], 'the stair, ' + mm(st.width) + ' mm wide'); }
    } catch { /* a stair this build cannot lay out is left out */ }
  }
  let columns = [];
  try { columns = M.cols.readColumns(writer, lv.id); } catch { columns = []; }
  for (const c of columns) {
    const hw = c.width / 2, hd = (c.shape === 'round' ? c.width : c.depth) / 2;
    const base = c.shape === 'round' ? Array.from({ length: 24 }, (_, i) => [hw * Math.cos(i / 24 * Math.PI * 2), hw * Math.sin(i / 24 * Math.PI * 2)]) : [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    const a = (c.angle || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
    const poly = base.map(([x, y]) => [c.at[0] + x * co - y * si, c.at[1] + x * si + y * co]);
    prims.push(primitive(4, 2, flat(poly))); lines(prims, 4, flat(poly), true);
    obj('column', 4, c.typeName || 'Column', poly, [['Width', mm(c.width) + ' mm'], ['Depth', mm(c.depth) + ' mm'], ['Height', mm(c.h || c.height) + ' mm']], 'the column ' + (c.typeName || '') + ', ' + mm(c.width) + ' x ' + mm(c.depth) + ' mm');
  }
  const roomList = M.roomsOfLevel(lv);
  for (const r of roomList) {
    const label = [r.number, r.name].filter(Boolean).join(' ');
    lines(prims, 5, flat(r.poly), true);
    obj('room', 5, label, r.poly, [['Number', r.number], ['Name', r.name], ['Area', r.area.toFixed(1) + ' m²']], 'room ' + label + ', ' + r.area.toFixed(1) + ' m²');
  }
  for (const p of prims) p.keep = false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of [...scene.walls.map((w) => w.poly), ...roomList.map((r) => r.poly), ...stairList.map((st) => [st.start])]) for (const q of p) { const x = X(q[0]), y = Y(q[1]); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (!(x1 >= x0)) { x0 = y0 = 0; x1 = y1 = 2000; }
  const head = {
    v: 1, kind: 'plan', name: M.name, units: 'mm', perUnit: PLAN_Q, level: lv.name,
    levels: M.levels.map((l) => ({ name: l.name, elevation: Math.round(l.elevation), height: Math.round(l.height || 0) })),
    layers: PLAN_LAYERS, off, box: [x0, y0, x1, y1],
    rooms: roomList.map((r) => ({ number: r.number, name: r.name, area: r.area, at: [X(r.at[0]), Y(r.at[1])] })),
  };
  return { ...tiled(head, prims, objects, head.box), rooms: roomList, counts };
}

function planPicture(M, lv) {
  const r = M.pe.planFile(M.ed, { level: lv.guid, format: 'svg', paper: 'a3', name: M.name.replace(/\.[^.]+$/, '') });
  return M.raster.svgToPng(new TextDecoder().decode(r.bytes), { pxPerMm: 3 }).bytes;
}

// ------------------------------------------------------------------ a DWG / DXF drawing

async function drawingModel(bytes, real, layout) {
  const [{ CadSession, cadModules }, { load }] = await Promise.all([import('../cli/headless/cad.mjs'), import('../cli/headless/apps.mjs')]);
  const s = await CadSession.open(bytes, real);
  await cadModules();
  const [P, H, G, A] = await Promise.all([load('cadcraft', 'plot.js'), load('cadcraft', 'htmlpage.js'), load('cadcraft', 'geom.js'), load('cadcraft', 'agents.js')]);
  const o = { layout: layout || null, area: 'extents', paper: 'iso-a3', scale: 'fit', mono: true };
  const { list } = A.plotList(s.doc, o);
  const sheet = o.layout ? P.layoutSheet(s.doc, (s.doc.layouts || []).find((l) => l.name.toLowerCase() === String(layout).toLowerCase())) : P.modelSheet(s.doc, { area: P.extentsOf(s.doc), paper: 'iso-a3', portrait: false, n: null });
  return { s, P, G, list: P.flatList(list), scale: H.drawingScale(s.doc, sheet), name: path.basename(real), o };
}

function drawingData(M, off) {
  const { list, G } = M;
  const k = 1000000 / Math.max(list.w, list.h, 1);
  const X = (x) => Math.round(x * k), Y = (y) => Math.round((list.h - y) * k);
  const layers = [], at = new Map();
  const lay = (n) => { n = String(n ?? '0'); let i = at.get(n); if (i === undefined) { i = layers.length; at.set(n, i); layers.push(n); } return i; };
  const prims = [], clips = [];
  let pictures = 0;
  for (const v of list.views) {
    let ci = 0;
    if (v.clip && v.clip.length >= 3) { clips.push(delta(v.clip.flatMap((p) => [X(p.x), Y(p.y)]))); ci = clips.length; }
    const T = (t) => t + 8 * ci;
    const add = (l, type, pts) => { if (type === 0 || type === 1) { const n = prims.length; lines(prims, l, pts, type === 1); for (let i = n; i < prims.length; i++) prims[i].a[1] = T(prims[i].a[1]); } };
    pictures += (v.pictures || []).length;
    for (const f of v.fills) {
      const loops = f.loops.map((q) => { const pts = []; for (let i = 0; i + 1 < q.length; i += 2) pts.push(X(q[i]), Y(q[i + 1])); return pts; }).filter((q) => q.length >= 6);
      if (!loops.length) continue;
      const p = primitive(lay(f.layer), T(2), loops[0]);
      p.a.push(...loops.slice(1).map(delta));
      if (bytesOf(p.a) < DATA_BUDGET / 2) prims.push(p); else for (const q of loops) add(lay(f.layer), 1, q);
    }
    for (const stroke of v.strokes) {
      const l = lay(stroke.layer);
      let run = [];
      const flush = () => { if (run.length >= 4) add(l, 0, run); run = []; };
      const to = (ax, ay, bx, by) => {
        const n = run.length;
        if (!n || run[n - 2] !== ax || run[n - 1] !== ay) { flush(); run = [ax, ay]; }
        run.push(bx, by);
      };
      for (const q of stroke.prims) {
        if (q.k === 'L') to(X(q.x1), Y(q.y1), X(q.x2), Y(q.y2));
        else if (q.k === 'B') {
          let px = q.x1, py = q.y1;
          for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t, x = u * u * u * q.x1 + 3 * u * u * t * q.c1x + 3 * u * t * t * q.c2x + t * t * t * q.x2, y = u * u * u * q.y1 + 3 * u * u * t * q.c1y + 3 * u * t * t * q.c2y + t * t * t * q.y2; to(X(px), Y(py), X(x), Y(y)); px = x; py = y; }
        } else {
          flush();
          const from = q.rev ? q.a1 : q.a0, end = q.rev ? q.a0 : q.a1, r = Math.round(q.r * k), cx = X(q.cx), cy = Y(q.cy);
          prims.push({ a: [l, T(3), [cx, cy, r, Math.round(from * 1800 / Math.PI), Math.round((end - from) * 1800 / Math.PI)]], c: [cx, cy], size: 2 * r });
        }
      }
      flush();
    }
    for (const p of v.points) { const x = X(p.x), y = Y(p.y); prims.push({ a: [lay(p.layer), T(0), [x, y, 0, 0]], c: [x, y], size: 0, keep: true }); }
    for (const t of v.texts) {
      const e = t.e, lo = G.textLayout(e), fs = e.h * G.FONT_EM, rot = e.rot || 0;
      lo.lines.forEach((line, i) => {
        if (!line) return;
        const b = lo.baselines[i], x = X(e.x - Math.sin(rot) * b), y = Y(e.y + Math.cos(rot) * b), h = Math.round(fs * k);
        const anchor = e.ha === 'center' ? 1 : e.ha === 'right' ? 2 : 0;
        prims.push({ a: [lay(t.layer), T(4), [x, y, h, Math.round(rot * 1800 / Math.PI), anchor], String(line).slice(0, 400)], c: [x, y], size: h });
      });
    }
  }
  const u = String(M.s.doc.meta?.units || 'units');
  const e = M.s.extents();
  const off2 = layers.map((n, i) => (off && !off.has(n.toLowerCase()) ? i : -1)).filter((i) => i >= 0);
  const mmPerUnit = M.scale.mmPerUnit > 0 ? M.scale.mmPerUnit : 1;
  const head = {
    v: 1, kind: 'drawing', name: M.name, units: u === 'units' || u === 'unitless' ? 'units' : u, perUnit: k * mmPerUnit, scale: M.scale.label, ...(M.scale.mixed ? { mixed: true } : {}),
    layout: M.o.layout || 'Model', layouts: ['Model', ...(M.s.doc.layouts || []).map((l) => l.name)], layers, off: off2, box: [0, 0, X(list.w), Math.round(list.h * k)], clips,
    ...(e ? { extents: { width: +(e.maxX - e.minX).toFixed(4), height: +(e.maxY - e.minY).toFixed(4) } } : {}), ...(pictures ? { picturesLeftOut: pictures } : {}),
  };
  return tiled(head, prims, [], head.box);
}

async function drawingPicture(M) {
  const r = await M.s.plotPng({ ...M.o, dpi: 110 });
  return r.bytes;
}

// ------------------------------------------------------------------ an IFC model in 3D (MW.1650)

export const MODEL_KINDS = ['Walls', 'Floors', 'Roofs', 'Doors', 'Windows', 'Stairs', 'Columns', 'Beams', 'Other'];
const MODEL_VIEWS = ['iso', 'top', 'front', 'back', 'left', 'right'];
const GROUND_CLASS = /^Ifc(GeographicElement|Site|CivilElement|Earthworks\w*)$/i;   // the land around a building: not framed by Fit

/** Which of the nine kinds an element is, by its IFC class (and a slab's predefined type). */
function modelKind(cls, predefined) {
  const c = String(cls || '').replace(/(StandardCase|ElementedCase)$/i, '');
  if (/^IfcRoof$/i.test(c) || (/^IfcSlab$/i.test(c) && /^ROOF$/i.test(String(predefined || '')))) return 'Roofs';
  if (/^Ifc(Wall|CurtainWall)$/i.test(c)) return 'Walls';
  if (/^IfcSlab$/i.test(c)) return 'Floors';
  if (/^IfcDoor$/i.test(c)) return 'Doors';
  if (/^IfcWindow$/i.test(c)) return 'Windows';
  if (/^Ifc(Stair|StairFlight|Ramp|RampFlight)$/i.test(c)) return 'Stairs';
  if (/^IfcColumn$/i.test(c)) return 'Columns';
  if (/^IfcBeam$/i.test(c)) return 'Beams';
  return 'Other';
}

/** meshModel's result as one entry per element and color: [{ id, cls, storey, rgba, tri: number[] (metres) }]. Spaces and openings are left out. */
export function modelElements(m, palette = []) {
  const out = [];
  const by = new Map();
  for (const b of m.M.batches) {
    const given = b.color.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255));
    const unpainted = given[0] > 252 && given[1] > 252 && given[2] > 252;   // no color in the file: the pictures' colors by class
    const E = b.elems;
    for (let k = 0; k < E.ids.length; k++) {
      const id = E.ids[k], cls = m.M.classOf.get(id) || 'IfcBuildingElementProxy';
      if (/^Ifc(Space|OpeningElement)$/i.test(cls)) continue;
      const byClass = unpainted && palette.find(([re]) => re.test(cls));
      const rgba = byClass ? [...byClass[1].map((v) => Math.round(v * 255)), given[3]] : given;
      const key = id + ':' + rgba.join();
      let e = by.get(key);
      if (!e) { by.set(key, e = { id, cls, storey: m.M.storeyOf.get(id) || null, rgba, tri: [] }); out.push(e); }
      for (let i = E.t0[k] * 3, end = (E.t0[k] + E.tn[k]) * 3; i < end; i++) { const v = b.indices[i] * 3; e.tri.push(b.positions[v], b.positions[v + 1], b.positions[v + 2]); }
    }
  }
  return out;
}

/** Corners as whole millimetres from `origin` (metres), shared ones once: { p: [x, y, z …], t: [i, j, k …] }. */
function indexed(tri, origin, from = 0, to = tri.length) {
  const p = [], t = [], at = new Map();
  for (let i = from; i < to; i += 9) {
    const face = [];
    for (let c = 0; c < 9; c += 3) {
      const x = Math.round((tri[i + c] - origin[0]) * 1000), y = Math.round((tri[i + c + 1] - origin[1]) * 1000), z = Math.round((tri[i + c + 2] - origin[2]) * 1000);
      const key = x + ',' + y + ',' + z;
      let n = at.get(key);
      if (n === undefined) { n = p.length / 3; at.set(key, n); p.push(x, y, z); }
      face.push(n);
    }
    if (face[0] !== face[1] && face[1] !== face[2] && face[0] !== face[2]) t.push(...face);
  }
  return { p, t };
}

/**
 * The data of the 3D view. `head` goes whole in the first answer; one record per element and color, grouped by level then kind, is
 * spread over at most `maxTiles` parts. When the full triangles do not fit, the elements with the most triangles are sent first as
 * their boxes (b: [x0, y0, z0, x1, y1, z1]) until the rest fits; head.simplified counts those elements. No element is left out.
 * → { first, tiles, simplified } or { tooLarge: true } when even boxes do not fit.
 */
export function modelParts(head, elements, origin, { maxTiles = MAX_TILES, budget = DATA_BUDGET } = {}) {
  const room = budget - bytesOf(head) - 512;
  if (room < 2000) return { tooLarge: true };
  const chunk = Math.max(3000, Math.min(room, budget - 512) / 2);
  const byElement = new Map();
  for (const e of elements) {
    let g = byElement.get(e.id);
    if (!g) byElement.set(e.id, g = { id: e.id, l: e.l, k: e.k, n: e.n, c: e.c, colors: [], triangles: 0 });
    g.colors.push(e); g.triangles += e.tri.length / 9;
  }
  const recordOf = (g, rgba, geometry) => ({ i: g.id, l: g.l, k: g.k, n: g.n, c: g.c, r: rgba, ...geometry });
  const full = (g) => {
    const out = [];
    for (const col of g.colors) {
      // one very detailed element is cut into pieces that each fit a part (about 40 bytes of JSON a triangle)
      let per = Math.max(1, Math.floor(chunk / 60)) * 9;
      for (let from = 0; from < col.tri.length; from += per) out.push(recordOf(g, col.rgba, indexed(col.tri, origin, from, Math.min(col.tri.length, from + per))));
    }
    return out;
  };
  const boxed = (g) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let main = g.colors[0];
    for (const col of g.colors) {
      if (col.tri.length > main.tri.length) main = col;
      for (let i = 0; i < col.tri.length; i++) { const v = Math.round((col.tri[i] - origin[i % 3]) * 1000); if (v < lo[i % 3]) lo[i % 3] = v; if (v > hi[i % 3]) hi[i % 3] = v; }
    }
    return [recordOf(g, main.rgba, { b: [...lo, ...hi] })];
  };
  const groups = [...byElement.values()];
  const sizeOf = (recs) => recs.reduce((n, r) => n + bytesOf(r) + 1, 0);
  for (const g of groups) { g.records = full(g); g.size = sizeOf(g.records); }
  const sorted = () => groups.slice().sort((a, b) => a.l - b.l || a.k - b.k || a.id - b.id);
  const cut = () => pack(sorted().flatMap((g) => g.records.map((item) => ({ key: 'g', item }))), budget - 512, room);
  const order = groups.slice().sort((a, b) => b.triangles - a.triangles || a.id - b.id);
  let total = groups.reduce((n, g) => n + g.size, 0), next = 0, simplified = 0;
  const simplify = () => {
    while (next < order.length) {
      const g = order[next++], recs = boxed(g), size = sizeOf(recs);
      if (size >= g.size) continue;
      total -= g.size - size; g.records = recs; g.size = size; simplified++;
      return true;
    }
    return false;
  };
  const capacity = maxTiles * (budget - 512) - (budget - room);
  while (total > capacity && simplify()) { /* until the bytes could fit */ }
  let parts = cut();
  while (parts.length > maxTiles) {
    if (!simplify()) return { tooLarge: true };
    for (let i = 0; i < order.length / 100 && total > capacity * 0.9; i++) if (!simplify()) break;
    parts = cut();
  }
  const tiles = parts.map((part) => ({ g: part.map((e) => e.item) }));
  return { first: { ...head, tiles: tiles.length, simplified, g: tiles[0].g }, tiles, simplified };
}

/** `ref` items are names or numbers from 1; → the indexes in `names`, or all of them. */
function pickNames(refs, names, what) {
  if (!Array.isArray(refs) || !refs.length) return names.map((n, i) => i);
  return [...new Set(refs.map((ref) => {
    const s = String(ref).trim().toLowerCase();
    let i = names.findIndex((n) => n.toLowerCase() === s);
    if (i < 0 && /^\d{1,3}$/.test(s) && what === 'level') i = Number(s) - 1;
    if (i < 0 || i >= names.length) throw new ToolError('not_found', 'No ' + what + ' "' + ref + '". ' + (what === 'level' ? 'Levels' : 'Kinds') + ': ' + names.join(', ') + '.');
    return i;
  }))];
}

async function model3d(bytes, real, a, { maxTiles } = {}) {
  const [{ IfcSession }, { meshModel }, raster] = await Promise.all([import('../cli/headless/ifc.mjs'), import('../cli/headless/ifc-mesh.mjs'), import('../cli/headless/ifc-raster.mjs')]);
  const s = await IfcSession.open(bytes, real);
  const m = await meshModel(s);
  const elements = modelElements(m, raster.PALETTE);
  if (!elements.length) throw new ToolError('unsupported', 'The model has no geometry the engine could mesh, so there is nothing to show.');
  const clip = (v) => String(v || '').slice(0, 120);
  // levels: the model's storeys from the lowest; elements the file puts on none get a last entry with an empty name
  const storeys = m.M.storeys;
  const levelAt = new Map(storeys.map((l, i) => [l.id, i]));
  const loose = elements.some((e) => !levelAt.has(e.storey));
  const levelNames = storeys.map((l) => clip(l.name));
  const meta = new Map();
  for (const e of elements) {
    let x = meta.get(e.id);
    if (!x) meta.set(e.id, x = { n: clip(s.attrText(e.id, 'Name')), k: MODEL_KINDS.indexOf(modelKind(e.cls, s.attrText(e.id, 'PredefinedType'))), ground: GROUND_CLASS.test(e.cls) });
    e.n = x.n; e.k = x.k; e.c = e.cls;
    e.l = levelAt.has(e.storey) ? levelAt.get(e.storey) : storeys.length;
  }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const e of elements) for (let i = 0; i < e.tri.length; i++) { const v = e.tri[i]; if (v < lo[i % 3]) lo[i % 3] = v; if (v > hi[i % 3]) hi[i % 3] = v; }
  const ids = [...meta.keys()];
  const counts = MODEL_KINDS.map((n, i) => ({ name: n, count: ids.filter((id) => meta.get(id).k === i).length }));
  const startKinds = pickNames(a.kinds, MODEL_KINDS, 'kind');
  const startLevels = a.levels && a.levels.length ? pickNames(a.levels, levelNames, 'level') : levelNames.map((n, i) => i).concat(loose ? [storeys.length] : []);
  const size = hi.map((v, i) => Math.round((v - lo[i]) * 1000) / 1000);
  const view = a.view || 'iso';
  const head = {
    v: 1, kind: 'model', name: path.basename(real), units: 'mm', up: 'y', origin: lo,   // corners: whole mm from origin (metres), Y up
    box: size.map((v) => Math.round(v * 1000)),
    levels: [...storeys.map((l, i) => ({ name: levelNames[i], elevation: Math.round((l.elevation / 1000 - lo[1]) * 1000) })), ...(loose ? [{ name: '' }] : [])],
    kinds: MODEL_KINDS, ground: ids.filter((id) => meta.get(id).ground), startLevels, startKinds, start: view, elements: ids.length,
  };
  const made = modelParts(head, elements, lo, { maxTiles });
  const inView = m.triangles.filter((t) => !GROUND_CLASS.test(t.cls));
  const png = raster.renderPng(inView.length ? inView : m.triangles, { view }).bytes;
  const groundLeft = inView.length && inView.length < m.triangles.length;
  const sum = [
    head.name + ': ' + levelNames.length + ' level' + (levelNames.length === 1 ? '' : 's') + (levelNames.length ? ' (' + levelNames.join(', ') + ')' : '') + '.',
    'Elements: ' + counts.filter((c) => c.count).map((c) => c.name + ' ' + c.count).join(', ') + ' (' + ids.length + ' in all).',
    'Size: ' + size[0].toFixed(2) + ' x ' + size[2].toFixed(2) + ' m in plan, ' + size[1].toFixed(2) + ' m high.',
    ...(made.tooLarge ? ['The model is too large for the 3D view: even with its ' + ids.length + ' elements drawn as boxes the data does not fit, so only this summary and the picture are given.'] : []),
    ...(made.simplified ? ['Large model: ' + made.simplified + ' of ' + ids.length + ' elements are shown as boxes.'] : []),
    ...(groundLeft ? ['The picture leaves out the land around the building.'] : []),
  ].join('\n');
  const info = { kind: 'model', name: head.name, levels: levelNames, elements: ids.length, kinds: counts.filter((c) => c.count), size: { width: size[0], depth: size[2], height: size[1] }, ...(made.simplified ? { simplified: made.simplified } : {}), ...(made.tooLarge ? { tooLarge: true } : {}) };
  return { sum, png, info, made };
}

// ------------------------------------------------------------------ the mount

export function mountViews(d, env, { pageSource } = {}) {
  const tokens = new Map();
  let shows = false;   // what the client said at initialize (a stdio server has one client)
  const keep = (entry) => {
    const t = crypto.randomBytes(16).toString('hex');
    tokens.set(t, entry);
    while (tokens.size > MAX_TOKENS) tokens.delete(tokens.keys().next().value);
    return t;
  };
  const read = (p) => {
    const real = env.roots.read(p);
    if (fs.statSync(real).size > MAX_FILE) throw new ToolError('too_large', path.basename(real) + ' is over ' + MAX_FILE / 1048576 + ' MB.');
    return { real, bytes: new Uint8Array(fs.readFileSync(real)) };
  };
  const result = (text, png, structured, uri) => toolResult(
    [{ type: 'text', text: text + '\n' + UNTRUSTED_NOTE }, { type: 'image', data: Buffer.from(png).toString('base64'), mimeType: 'image/png' }],
    structured,
    shows ? { ui: { resourceUri: uri }, 'com.getcadcraft/untrusted': true } : { 'com.getcadcraft/untrusted': true });
  const layerSet = (l) => (Array.isArray(l) && l.length ? new Set(l.map((x) => String(x).toLowerCase())) : null);
  const uiMeta = (uri) => ({ ui: { resourceUri: uri }, 'ui/resourceUri': uri });
  const str = (description, max = 255) => ({ type: 'string', maxLength: max, description });
  const layerArg = { type: 'array', maxItems: 300, items: { type: 'string', maxLength: 255 }, description: 'The layers that start ticked (default: all).' };

  d.tool({
    name: 'plan_show', group: 'read', title: 'Show a floor plan', _meta: uiMeta(PLAN_URI),
    description: 'Show the floor plan of one level of an IFC model in the chat: a viewer to pan, zoom, switch levels and layers and measure, in a chat app that shows tool views, and in every app a summary (rooms with areas, doors, windows) and a picture of the plan. Walls, doors and windows drawn with BimCraft\'s tools, their stairs, columns and rooms.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['file'], properties: { file: { type: 'string', minLength: 1, maxLength: 4096, description: 'An IFC model in a folder you may use.' }, level: { type: ['string', 'integer'], description: 'A level by name, or its number from the lowest (1). Default: the lowest with rooms.' }, layers: layerArg } },
    run: async (a) => {
      const { real, bytes } = read(a.file);
      const M = await planModel(bytes, real);
      const lv = pickLevel(M, a.level);
      const want = layerSet(a.layers);
      const off = want ? PLAN_LAYERS.map((n, i) => (want.has(n.toLowerCase()) ? -1 : i)).filter((i) => i >= 0) : [];
      const made = planData(M, lv, off);
      const sum = [
        M.name + ': level ' + lv.name + ' (' + M.levels.length + ' level' + (M.levels.length === 1 ? '' : 's') + ': ' + M.levels.map((l) => l.name).join(', ') + ').',
        made.rooms.length ? 'Rooms: ' + made.rooms.map((r) => [r.number, r.name].filter(Boolean).join(' ') + ' ' + r.area.toFixed(2) + ' m²').join('; ') + '.' : 'No rooms on this level.',
        'Doors: ' + made.counts.door + '. Windows: ' + made.counts.window + '.',
      ].join('\n');
      const info = { kind: 'plan', name: M.name, level: lv.name, levels: made.first.levels, rooms: made.first.rooms.map(({ at, ...r }) => r), doors: made.counts.door, windows: made.counts.window };
      const structured = shows ? { ...made.first, view: keep({ kind: 'plan', M, off, cache: new Map([[lv.id, made]]) }) } : info;
      return result(sum, planPicture(M, lv), structured, PLAN_URI);
    },
  });

  d.tool({
    name: 'drawing_show', group: 'read', title: 'Show a drawing', _meta: uiMeta(DRAWING_URI),
    description: 'Show a DWG or DXF drawing in the chat: a viewer to pan, zoom, switch layers and measure, in a chat app that shows tool views, and in every app a summary (layouts, layers, size, units) and a picture of the drawing as plotted (black on white).',
    inputSchema: { type: 'object', additionalProperties: false, required: ['file'], properties: { file: { type: 'string', minLength: 1, maxLength: 4096, description: 'A .dwg or .dxf file in a folder you may use.' }, layout: str('A sheet by name (default: the model).'), layers: layerArg } },
    run: async (a) => {
      const { real, bytes } = read(a.file);
      const M = await drawingModel(bytes, real, a.layout && String(a.layout).toLowerCase() !== 'model' ? a.layout : null);
      const made = drawingData(M, layerSet(a.layers));
      const h = made.first;
      const sum = [
        h.name + ': ' + (h.layout === 'Model' ? 'model space' : 'sheet ' + h.layout) + ', units ' + h.units + (h.extents ? ', extents ' + h.extents.width + ' x ' + h.extents.height : '') + '.',
        'Layouts: ' + h.layouts.join(', ') + '.',
        'Layers: ' + h.layers.join(', ') + '.',
      ].join('\n');
      const info = { kind: 'drawing', name: h.name, layout: h.layout, layouts: h.layouts, layers: h.layers, units: h.units, ...(h.extents ? { extents: h.extents } : {}) };
      const structured = shows ? { ...h, view: keep({ kind: 'drawing', made }) } : info;
      return result(sum, await drawingPicture(M), structured, DRAWING_URI);
    },
  });

  d.tool({
    name: 'model_show', group: 'read', title: 'Show a model in 3D', _meta: uiMeta(MODEL_URI),
    description: 'Show an IFC building model in 3D in the chat: a viewer to turn, move and zoom, show and hide levels and kinds (walls, floors, roofs, doors, windows, stairs, columns, beams, other), cut by a level plane and click an element, in a chat app that shows tool views, and in every app a summary (levels, element counts, size) and a picture.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['file'], properties: {
      file: { type: 'string', minLength: 1, maxLength: 4096, description: 'An IFC model in a folder you may use.' },
      levels: { type: 'array', maxItems: 300, items: { type: ['string', 'integer'], maxLength: 255 }, description: 'The levels that start shown, by name or number from the lowest (1). Default: all.' },
      kinds: { type: 'array', maxItems: 20, items: { type: 'string', maxLength: 40 }, description: 'The kinds that start shown: ' + MODEL_KINDS.join(', ') + '. Default: all.' },
      view: { type: 'string', enum: MODEL_VIEWS, description: 'The view it starts in and the picture is drawn from (default iso).' },
    } },
    run: async (a) => {
      const { real, bytes } = read(a.file);
      const { sum, png, info, made } = await model3d(bytes, real, a);
      if (made.tooLarge) return toolResult([{ type: 'text', text: sum + '\n' + UNTRUSTED_NOTE }, { type: 'image', data: Buffer.from(png).toString('base64'), mimeType: 'image/png' }], info, { 'com.getcadcraft/untrusted': true });
      const structured = shows ? { ...made.first, view: keep({ kind: 'model', made }) } : info;
      return result(sum, png, structured, MODEL_URI);
    },
  });

  d.tool({
    name: 'view_data', group: 'read', title: 'More data for a shown plan or drawing', _meta: { ui: { visibility: ['app'] } },
    description: 'Used by the viewer itself, not by the assistant: another level of a plan shown with plan_show, or the next part of a large plan, drawing or 3D model. The token is the view value of that answer.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['token', 'what'], properties: { token: { type: 'string', pattern: '^[0-9a-f]{32}$' }, what: { type: 'object', additionalProperties: false, properties: { level: { type: 'string', maxLength: 255 }, tile: { type: 'integer', minimum: 0, maximum: MAX_TILES - 1 } } } } },
    run: async (a) => {
      const t = tokens.get(a.token);
      if (!t) throw new ToolError('not_found', 'That view is no longer known to this server. Show the plan, drawing or model again.');
      let made = t.made, lv = null;
      if (t.kind === 'plan') {
        lv = pickLevel(t.M, a.what.level);
        made = t.cache.get(lv.id);
        if (!made) { made = planData(t.M, lv, t.off); t.cache.set(lv.id, made); }
      }
      const i = a.what.tile;
      const data = i === undefined ? { ...made.first, view: a.token } : made.tiles[i];
      if (!data) throw new ToolError('not_found', 'There is no part ' + i + '.');
      return toolResult([{ type: 'text', text: 'View data.' }], data);
    },
  });

  const PAGES = [
    { uri: PLAN_URI, kind: 'plan', name: 'plan-viewer', title: 'Floor plan viewer', description: 'Pan, zoom, levels, layers, rooms and measuring for plan_show.' },
    { uri: DRAWING_URI, kind: 'drawing', name: 'drawing-viewer', title: 'Drawing viewer', description: 'Pan, zoom, layers and measuring for drawing_show.' },
    { uri: MODEL_URI, kind: 'model', name: 'model-viewer', title: '3D model viewer', description: 'Turn, zoom, levels, kinds, cut and pick for model_show.' },
  ];
  return {
    /** Called with the client's capabilities (initialize, or a stateless request's _meta). */
    sawClient(caps) {
      const e = caps && caps.extensions && caps.extensions[UI_EXTENSION];
      shows = !!(e && Array.isArray(e.mimeTypes) && e.mimeTypes.includes(VIEW_MIME));
    },
    resources: {
      list: () => PAGES.map(({ kind, ...p }) => ({ ...p, mimeType: VIEW_MIME, _meta: VIEW_META })),
      read: async (uri) => {
        const p = PAGES.find((x) => x.uri === uri);
        if (!p) return null;
        const { load } = await import('../cli/headless/apps.mjs');
        const text = p.kind === 'model' ? (await load('cadcraft', 'chat-viewer-3d.js')).chat3dPage() : (await load('cadcraft', 'chat-viewer.js')).chatPage(p.kind);
        return { uri, mimeType: VIEW_MIME, text, _meta: VIEW_META };
      },
    },
  };
}
