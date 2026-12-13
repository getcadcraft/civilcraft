/* SPDX-License-Identifier: Apache-2.0 */
/**
 * main.js — the Router carving add-on (0.9 SU.886, session `carve-09`): V-carving, engraving and relief carving from a depth map, as G-code for a
 * router or a laser-class machine, through a post-processor you can edit, with a check of the program. One add-on for every host: the engine is
 * lib/ (DOM-free), the only things that touch an app are this panel and the host adapter (host.js, here hosts/cad.js for CadCraft).
 *
 *   activate(api) on add-on API 1.1+: api.t, api.storage, api.ui.panelTab, api.files.exporter, api.onDeactivate, api.log
 *   The host (detect(api, { t })) provides shapes() → { closed, open, layers, skipped }, draw(ops), erase(), count(), selectionSize(), units(), start(app).
 *   app (handed to host.start): run() → { ok, message, summary }, draw() → { n }, download().
 *
 * Panel: Shapes (selection or drawing, layers) → Operation (V-carve | Engrave | Relief | Inlay) → Cutting (feeds, speeds, heights) → Post (a dialect and its
 * text, which you can change) → Make toolpaths → preview of the cut block, the numbers, what to watch for → Draw / Download / Check.
 */
import { vcarve, relief, engrave, texture, PATTERNS, inlay, gcode, cleanPost, cleanJob, POSTS, checkProgram, simulate, bounds, viewQuads, paintQuads, stepFor, exagFor, clampView, VIEW_DEFAULTS, tilePlan, zipStore, heightField, depthSamples, layerMasks, pngGreyAsync, readPng16, readModel, modelMap, modelShade, adjustMap, VIEWS, QUALITY, qualityOf, packSettings, unpackSettings, makeRecord, checksum, packPicture, unpackPicture, keepOrder, CUT_KINDS, CUT_MAX, CUT_KEYS, cleanShapes, idsSpec, shapeQuery, newCut, cutDepth, cutBit, moveCut, cutRecord, cutsFromKept, isCutRecord } from './lib/index.js';
import * as hostMod from './host.js';

const DEFAULTS = {
  mode: 'vcarve', selection: false, layers: null,
  angle: 60, maxDepth: 3, clear: 'endmill', clearDia: 6, clearStep: 60, ridgeTol: 0.15,
  engDepth: 1, engPass: 0.5, engTool: 'v',
  relWidth: 100, relDepth: 3, relInvert: false, relTool: 'ball', relDia: 3, relAngle: 60, relStep: 12, relDir: 'x', relRough: true, relRoughDia: 6, relStepdown: 1.5, relLeave: 0.3, relX: 0, relY: 0,
  mapKind: '16',   // MW.126: what Save depth map writes: '16' | '8' | 'masks'
  relSource: 'picture', relModelName: '', relDrawing: 'all', relView: 'top', relRx: 0, relRy: 0, relRz: 0, relBlack: 0, relWhite: 100, relGamma: 1, relSmooth: 0,   // MW.234: a model as the source (its name and turn are kept, never its triangles) and the map's adjustments
  txPattern: 'waves', txTool: 'ball', txDia: 6, txVAngle: 60, txDepth: 1, txSpacing: 8, txAngle: 0, txIrr: 30, txSeed: 1, txCenter: true, txCx: 0, txCy: 0,   // MW.426: Texture
  inlayPocket: 3, inlayStart: 2.5, inlayGlue: 0.5, inlayMargin: 10, inlayView: 'pocket',
  feed: 1000, plunge: 300, rpm: 12000, safeZ: 10, clearZ: 2, unit: 'mm', bedW: 0, bedH: 0,
  tiles: false, tileMargin: 10, tileOverlap: 0, tileHoles: false, tileHoleSpacing: 100, tileHoleDepth: 2,
  post: 'grbl', postEdit: null,
  bcPark: false, bcParkX: 0, bcParkY: 0, bcPause: false, bcProbe: false, bcPlate: 19.05, bcProbeFeed: 100, bcProbeDist: 25, bcSkipFirst: true,   // MW.109
};

const RELIEF_KEYS = Object.keys(DEFAULTS).filter((k) => k.startsWith('rel'));   // MW.96: what a relief keeps in the drawing
const TEXTURE_KEYS = Object.keys(DEFAULTS).filter((k) => k.startsWith('tx'));   // MW.426: what a texture keeps in the drawing (with its seed)
const isTexture = (rec) => !!rec && !!rec.settings && typeof rec.settings.txPattern === 'string';

export function activate(api) {
  const t = (k, v) => api.t(k, v);
  const host = typeof hostMod.detect === 'function' ? hostMod.detect(api, { t }) : null;
  const S = { ...DEFAULTS, ...(safe(() => api.storage.get('settings')) || {}) };
  const MAX_DRAWING_TRIANGLES = 3e6;
  const R = { tiles: null, tileSel: null, plan: null, program: null, check: null, plans: null, ext: null, shapes: null, image: null, imageName: '', model: null, shade: null, busy: false, message: '', error: '', view3d: false, cam: { ...VIEW_DEFAULTS }, step3d: 1, cuts: null, jobId: '', cutView: null, addSrc: 'sel', cutNote: '', editing: null, picNote: '', picWarn: '', picAsk: null, listed: [] };   // MW.96: editing = { id, name, pic } while a kept relief is open
  let pane = null, styleEl = null;
  const save = () => { const { ...keep } = S; safe(() => api.storage.set('settings', keep)); };
  function safe(fn) { try { return fn(); } catch { return null; } }

  // ------------------------------------------------------------------------------------------------ the work
  const postOf = () => cleanPost({ ...(POSTS[S.post] || POSTS.grbl), ...(S.postEdit && S.postEdit.base === S.post ? S.postEdit.fields : {}), id: S.post });
  // MW.109: the bit-change block is only in the job when a tick is on (and the dialect has touch-plate lines for the plate tick), so a job without it is the program it always was
  const probeOk = () => postOf().probe.length > 0;
  const bitChangeOf = () => (S.bcPark || S.bcPause || (S.bcProbe && probeOk()) ? { park: !!S.bcPark, parkX: S.bcParkX, parkY: S.bcParkY, pause: !!S.bcPause, probe: !!S.bcProbe && probeOk(), plate: S.bcPlate, probeFeed: S.bcProbeFeed, probeDist: S.bcProbeDist, skipFirst: !!S.bcSkipFirst } : undefined);
  const jobOf = () => cleanJob({ unit: S.unit, safeZ: S.safeZ, clearZ: S.clearZ, feed: S.feed, plunge: S.plunge, rpm: S.rpm, name: t('job.name'), bitChange: bitChangeOf() });
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const say = (m) => { try { api.print(m); } catch { /* no history */ } };

  function readShapes() {
    if (!host) return { closed: [], open: [], layers: [], skipped: {} };
    R.shapes = host.shapes({ selection: S.selection, layers: S.layers ? new Set(S.layers) : null });
    return R.shapes;
  }
  const NAMES = { vcarve: () => t('tool.v', { a: S.angle }), clear: () => t('tool.flat', { d: S.clearDia }), engrave: () => (S.engTool === 'v' ? t('tool.v', { a: S.angle }) : t('tool.ball', { d: S.relDia })), rough: () => t('tool.flat', { d: S.relRoughDia }), texture: () => (S.txTool === 'v' ? t('tool.v', { a: S.txVAngle }) : t('tool.ball', { d: S.txDia })), finish: () => (S.relTool === 'v' ? t('tool.v', { a: S.relAngle }) : t(S.relTool === 'flat' ? 'tool.flat' : 'tool.ball', { d: S.relDia })) };

  /** Names the ops, makes the program through the post and checks it: { plan, program, check } (an inlay makes two of these). */
  function finish(plan, jobName) {
    for (const op of plan.ops) if (!op.name) op.name = (NAMES[op.id] ? NAMES[op.id]() : op.id);   // MW.506: a cut names its own ops
    const job = { ...jobOf(), name: jobName };
    const g = gcode(plan.ops, job, postOf());
    const bed = num(S.bedW, 0) > 0 && num(S.bedH, 0) > 0 ? { x0: 0, y0: 0, x1: num(S.bedW, 0), y1: num(S.bedH, 0) } : null;
    return { plan, program: g, check: checkProgram(g.parts, { bed, maxDepth: plan.depth + 0.01 }) };   // perf-finish-11 (PERF.26): the parts, so a program past one string is checked too
  }
  // ---- MW.506: a job of several cuts
  const usesCuts = () => !!(R.cuts && R.cuts.length && CUT_KINDS.includes(S.mode));
  const toolName = (kind, C) => (kind === 'engrave' ? (C.engTool === 'v' ? t('tool.v', { a: C.angle }) : t('tool.ball', { d: C.relDia })) : kind === 'texture' ? (C.txTool === 'v' ? t('tool.v', { a: C.txVAngle }) : t('tool.ball', { d: C.txDia })) : t('tool.v', { a: C.angle }));
  const shapesOf = (spec) => { R.shapes = null; return host.shapes({ selection: false, layers: null, ...shapeQuery(spec) }); };
  /** One cut → { ops, stats, bounds, warnings, depth } with its ops named. Throws an error with a `key` (its cut's name in `params`). */
  function planOfCut(cut) {
    const C = { ...S, ...cut.settings }, sh = shapesOf(cut.shapes);
    if (!sh.closed.length && !(cut.kind === 'engrave' && sh.open.length)) throw Object.assign(new Error('cuts.err.noshape'), { key: 'cuts.err.noshape', params: { name: cut.name } });
    let r, plan;
    if (cut.kind === 'vcarve') {
      const loops = sh.closed.map((c) => c.pts);
      r = vcarve(loops, { angle: num(C.angle, 60), maxDepth: num(C.maxDepth, 3), clear: { mode: C.clear, dia: num(C.clearDia, 6), stepover: num(C.clearStep, 60) / 100 }, ridgeTol: num(C.ridgeTol, 0.15) });
      plan = { ops: r.ops, stats: r.stats, bounds: r.stats.bounds, warnings: r.stats.warnings || [], depth: num(C.maxDepth, 3) };
    } else if (cut.kind === 'engrave') {
      const paths = [...sh.open.map((p) => ({ pts: p.pts, closed: false })), ...sh.closed.map((p) => ({ pts: p.pts, closed: true }))];
      r = engrave(paths, { depth: num(C.engDepth, 1), passDepth: num(C.engPass, 0.5), tool: C.engTool === 'v' ? { type: 'v', angle: num(C.angle, 60) } : { type: 'ball', dia: num(C.relDia, 3) } });
      plan = { ops: r.ops, stats: r.stats, bounds: bounds(paths.map((p) => p.pts)), warnings: [], depth: num(C.engDepth, 1) };
    } else {
      const loops = sh.closed.map((c) => c.pts);
      r = texture(loops, { pattern: C.txPattern, depth: num(C.txDepth, 1), spacing: num(C.txSpacing, 8), angle: num(C.txAngle, 0), irregularity: num(C.txIrr, 30), seed: num(C.txSeed, 1), tool: C.txTool === 'v' ? { type: 'v', angle: num(C.txVAngle, 60) } : { type: 'ball', dia: num(C.txDia, 6) }, center: C.txCenter ? null : [num(C.txCx, 0), num(C.txCy, 0)] });
      plan = { ops: r.ops, stats: r.stats, bounds: bounds(loops), warnings: r.warn || [], depth: num(C.txDepth, 1) };
    }
    for (const op of plan.ops) op.name = op.id === 'clear' ? t('tool.flat', { d: C.clearDia }) : toolName(cut.kind, C);
    return plan;
  }
  /** Every cut of the list into one plan: ops in list order, one bounds, the deepest depth; plan.perCut keeps each cut's own ops for the view. */
  function cutsPlan() {
    if (S.tiles && R.cuts.length > 1) throw Object.assign(new Error('cuts.err.tiles'), { key: 'cuts.err.tiles' });
    const per = R.cuts.map((cut) => ({ cut, plan: planOfCut(cut) }));
    const b = per.reduce((a, { plan }) => ({ x0: Math.min(a.x0, plan.bounds.x0), y0: Math.min(a.y0, plan.bounds.y0), x1: Math.max(a.x1, plan.bounds.x1), y1: Math.max(a.y1, plan.bounds.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const warnings = per.flatMap(({ plan }) => plan.warnings || []);
    const stats = { cuts: per.length, length: per.reduce((n, { plan }) => n + (plan.stats.length || 0), 0) };
    return { mode: per.length === 1 ? per[0].cut.kind : 'cuts', ops: per.flatMap(({ plan }) => plan.ops), stats: per.length === 1 ? per[0].plan.stats : stats, bounds: b, warnings, depth: Math.max(...per.map(({ plan }) => plan.depth)), perCut: per.map(({ cut, plan }) => ({ name: cut.name, ops: plan.ops, depth: plan.depth })) };
  }
  function make() {
    R.error = ''; R.message = ''; R.plan = null; R.program = null; R.check = null; R.plans = null; R.tiles = null; R.tileSel = null;
    const sh = readShapes();
    let plan;
    try {
      if (usesCuts()) plan = cutsPlan();   // MW.506: the list of cuts, run into one block and one program
      else if (S.mode === 'vcarve') {
        if (!sh.closed.length) throw Object.assign(new Error('carve.err.noshape'), { key: 'carve.err.noshape' });
        const loops = sh.closed.map((c) => c.pts);
        const r = vcarve(loops, { angle: num(S.angle, 60), maxDepth: num(S.maxDepth, 3), clear: { mode: S.clear, dia: num(S.clearDia, 6), stepover: num(S.clearStep, 60) / 100 }, ridgeTol: num(S.ridgeTol, 0.15) });
        plan = { mode: 'vcarve', ops: r.ops, stats: r.stats, bounds: r.stats.bounds, warnings: r.stats.warnings, depth: num(S.maxDepth, 3) };
      } else if (S.mode === 'inlay') {
        if (!sh.closed.length) throw Object.assign(new Error('carve.err.noshape'), { key: 'carve.err.noshape' });
        const r = inlay(sh.closed.map((c) => c.pts), { angle: num(S.angle, 60), pocketDepth: num(S.inlayPocket, 3), startDepth: num(S.inlayStart, 2.5), glueGap: num(S.inlayGlue, 0.5), margin: num(S.inlayMargin, 10), clear: { mode: S.clear, dia: num(S.clearDia, 6), stepover: num(S.clearStep, 60) / 100 } });
        const pd = num(S.inlayPocket, 3);
        const mk = (part, depth) => ({ mode: 'inlay', ops: part.ops, stats: part.stats, bounds: part.stats.bounds, warnings: r.fit.warnings, depth, fit: r.fit });
        const built = { pocket: finish(mk(r.pocket, pd), t('job.name.pocket')), plug: finish(mk(r.plug, r.fit.plugDepth), t('job.name.plug')) };
        R.plans = built;
        const view = S.inlayView === 'plug' ? 'plug' : 'pocket';
        R.plan = built[view].plan; R.program = built[view].program; R.check = built[view].check;
        const g = R.program.stats;
        render();
        return { ok: true, summary: { ops: R.plan.ops.length, lines: R.program.lines, minutes: Math.max(1, Math.round(g.minutes)), length: Math.round(g.length / 10) / 100 }, message: '' };
      } else if (S.mode === 'texture') {
        if (!sh.closed.length) throw Object.assign(new Error('carve.err.noshape'), { key: 'carve.err.noshape' });
        const loops = sh.closed.map((c) => c.pts);
        const r = texture(loops, { pattern: S.txPattern, depth: num(S.txDepth, 1), spacing: num(S.txSpacing, 8), angle: num(S.txAngle, 0), irregularity: num(S.txIrr, 30), seed: num(S.txSeed, 1), tool: S.txTool === 'v' ? { type: 'v', angle: num(S.txVAngle, 60) } : { type: 'ball', dia: num(S.txDia, 6) }, center: S.txCenter ? null : [num(S.txCx, 0), num(S.txCy, 0)] });
        plan = { mode: 'texture', ops: r.ops, stats: r.stats, bounds: bounds(loops), warnings: r.warn, depth: num(S.txDepth, 1) };
      } else if (S.mode === 'engrave') {
        const paths = [...sh.open.map((p) => ({ pts: p.pts, closed: false })), ...sh.closed.map((p) => ({ pts: p.pts, closed: true }))];
        const r = engrave(paths, { depth: num(S.engDepth, 1), passDepth: num(S.engPass, 0.5), tool: S.engTool === 'v' ? { type: 'v', angle: num(S.angle, 60) } : { type: 'ball', dia: num(S.relDia, 3) } });
        plan = { mode: 'engrave', ops: r.ops, stats: r.stats, bounds: bounds(paths.map((p) => p.pts)), warnings: [], depth: num(S.engDepth, 1) };
      } else {
        if (!R.image) throw Object.assign(new Error('carve.err.nosource'), { key: 'carve.err.nosource' });
        const m = carveMap();
        const tool = S.relTool === 'v' ? { type: 'v', angle: num(S.relAngle, 60) } : { type: S.relTool, dia: num(S.relDia, 3) };
        const r = relief(m.image, { width: num(S.relWidth, 100), depth: num(S.relDepth, 3), invert: m.invert, tool, stepover: tool.type === 'v' ? 0 : num(S.relStep, 12) / 100, direction: S.relDir, rough: S.relRough ? { tool: { type: 'flat', dia: num(S.relRoughDia, 6) }, stepdown: num(S.relStepdown, 1.5), stepover: 0.5, leave: num(S.relLeave, 0.3) } : null });
        const dx = num(S.relX, 0), dy = num(S.relY, 0);
        for (const op of r.ops) op.paths = op.paths.map((p) => p.map((q) => [q[0] + dx, q[1] + dy, q[2]]));
        plan = { mode: 'relief', ops: r.ops, stats: r.stats, bounds: { x0: dx, y0: dy, x1: dx + r.stats.width, y1: dy + r.stats.height }, warnings: [], depth: num(S.relDepth, 3) };
      }
    } catch (e) { R.error = e && e.key ? t(e.key, { count: e.count, ...(e.params || {}) }) : String((e && e.message) || e); render(); return { ok: false, message: R.error }; }
    const done = finish(plan, t('job.name'));
    const g = done.program;
    R.plan = plan; R.program = g; R.check = done.check;
    const summary = { ops: plan.ops.length, lines: g.lines, minutes: Math.max(1, Math.round(g.stats.minutes)), length: Math.round(g.stats.length / 10) / 100 };
    if (S.tiles && plan.mode !== 'inlay') {
      try { R.tiles = buildTiles(plan, t('job.name')); } catch (e) { R.error = e && e.key ? t(e.key, { count: e.count, ...(e.params || {}), w: e.w, max: e.max }) : String((e && e.message) || e); render(); return { ok: false, message: R.error }; }
      summary.tiles = R.tiles.items.length - R.tiles.empty; summary.empty = R.tiles.empty; summary.lines = R.tiles.items.reduce((n, i) => n + (i.program ? i.program.lines : 0), 0); summary.minutes = Math.max(1, R.tiles.items.reduce((n, i) => n + (i.program ? Math.round(i.program.stats.minutes) : 0), 0));
    }
    render();
    return { ok: true, summary, message: '' };
  }
  /** MW.97: a job larger than the table as one program per tile: { grid, items: [{ id, tile, empty, program, check }], empty }. Throws an error with a `key`. */
  function buildTiles(plan, jobName) {
    const bedW = num(S.bedW, 0), bedH = num(S.bedH, 0);
    const tp = tilePlan(plan.ops, { bedW, bedH, margin: num(S.tileMargin, 0), overlap: num(S.tileOverlap, 0), holes: !!S.tileHoles, holeSpacing: num(S.tileHoleSpacing, 100), holeDepth: num(S.tileHoleDepth, 2), drillName: t('tiles.holes.name') });
    const bed = { x0: 0, y0: 0, x1: bedW, y1: bedH };
    const items = tp.tiles.map((tile) => {
      if (tile.empty) return { id: tile.id, tile, empty: true, program: null, check: null };
      const program = gcode(tile.ops, { ...jobOf(), name: jobName + ' ' + tile.id }, postOf());
      return { id: tile.id, tile, empty: false, program, check: checkProgram(program.parts, { bed, maxDepth: plan.depth + 0.01 }) };
    });
    return { grid: tp.grid, items, empty: tp.empty, depth: plan.depth };
  }
  const ext = () => (S.post === 'fanuc' ? 'nc' : 'gcode');
  const bytesOf = (parts) => { const enc = new TextEncoder(), a = parts.map((p) => enc.encode(p)); const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
  const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
  const scallopOf = (dia, step) => { const r = num(dia, 3) / 2; return r - Math.sqrt(Math.max(0, r * r - (step / 2) ** 2)); };
  /** What tiles.txt says: the grid, the order to cut in, where each tile's zero is (from the job's lower left), the overlap. */
  function tilesText() {
    const T = R.tiles, g = T.grid, nm = (id) => fileName() + '-' + id + '.' + ext(), L = [];
    L.push(t('tiles.txt.title', { name: t('job.name') }), '');
    L.push(t('tiles.txt.table', { w: f2(num(S.bedW, 0)), h: f2(num(S.bedH, 0)), margin: f2(g.margin) }));
    L.push(t('tiles.txt.grid', { cols: g.cols, rows: g.rows, n: T.items.length - T.empty, empty: T.empty }));
    L.push(t('tiles.txt.overlap', { overlap: f2(g.overlap) }));
    L.push(t('tiles.txt.job', { x: f2(g.bounds.x0), y: f2(g.bounds.y0), w: f2(g.bounds.x1 - g.bounds.x0), h: f2(g.bounds.y1 - g.bounds.y0) }));
    if (S.tileHoles) L.push(t('tiles.txt.holes', { spacing: f2(num(S.tileHoleSpacing, 100)), depth: f2(num(S.tileHoleDepth, 2)) }));
    L.push('', t('tiles.txt.order'));
    for (const i of T.items) {
      if (i.empty) { L.push(t('tiles.txt.empty', { id: i.id })); continue; }
      const tl = i.tile;
      L.push(t('tiles.txt.row', { id: i.id, file: nm(i.id), zx: f2(tl.zx - g.bounds.x0), zy: f2(tl.zy - g.bounds.y0), w: f2(tl.x1 - tl.x0), h: f2(tl.y1 - tl.y0), lines: i.program.lines, minutes: Math.max(1, Math.round(i.program.stats.minutes)) }));
    }
    return L.join('\n') + '\n';
  }
  /** The zip of every tile that has something to cut, with tiles.txt: Uint8Array. */
  function tilesZip() {
    const files = R.tiles.items.filter((i) => !i.empty).map((i) => ({ name: fileName() + '-' + i.id + '.' + ext(), bytes: bytesOf(i.program.parts) }));
    files.push({ name: 'tiles.txt', text: tilesText() });
    return zipStore(files);
  }
  const saveFile = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  function downloadTiles(id) {
    if (!R.tiles) return;
    if (id) { const i = R.tiles.items.find((x) => x.id === id); if (i && i.program) saveFile(new Blob(i.program.parts, { type: 'text/plain' }), fileName() + '-' + id + '.' + ext()); return; }
    saveFile(new Blob([tilesZip()], { type: 'application/zip' }), fileName() + '-tiles.zip');
  }
  // MW.234: the map that is carved: the picture or the model's depth map, with the adjustments
  function carveMap() {
    return adjustMap(R.image, { invert: !!S.relInvert, black: num(S.relBlack, 0), white: num(S.relWhite, 100), gamma: num(S.relGamma, 1), smooth: num(S.relSmooth, 0), cell: num(S.relWidth, 100) / R.image.w });
  }
  const words = (e) => (e && e.key ? t(e.key, e.params || {}) : String((e && e.message) || e));
  const turn = () => ({ view: S.relView, rx: num(S.relRx, 0), ry: num(S.relRy, 0), rz: num(S.relRz, 0), width: num(S.relWidth, 100), cell: 0.075 });   // 0.075: the 20, 10 and 5 % stepovers of a 3 or 6 mm bit are whole cells (up to 90 mm wide)
  /** The depth map of the loaded model as it is turned now; false (with the reason in R.error) when there is none. */
  function rebuildMap() {
    if (!R.model) return true;
    try { R.image = modelMap(R.model, turn()); R.shade = modelShade(R.model, turn()); R.error = ''; return true; } catch (e) { R.image = null; R.shade = null; R.error = words(e); return false; }
  }
  const dropPlan = () => { R.plan = R.program = R.check = R.plans = R.tiles = null; R.tileSel = null; };
  /** A setting of the relief changed: the map, and toolpaths already made, follow. After the browser has moved the focus, which is kept. */
  function reliefChanged(rebuild) {
    setTimeout(() => {
      const el = document.activeElement, key = pane && el && pane.contains(el) ? el.getAttribute('data-cv') : null;
      const good = rebuild ? rebuildMap() : true;
      if (good && R.plan && R.plan.mode === 'relief') make(); else { if (!good) dropPlan(); else R.error = ''; render(); }
      const back = key && pane && pane.querySelector('[data-cv="' + key + '"]');
      if (back) { back.focus({ preventScroll: true }); if (back.type === 'number') back.select(); }
    }, 0);
  }
  async function loadModel(file) {
    if (!file) return;
    dropPlan(); R.message = '';
    try {
      if (file.size > 200 * 1048576) throw Object.assign(new Error('carve.err.model.big'), { key: 'carve.err.model.big' });
      R.model = readModel(file.name, new Uint8Array(await file.arrayBuffer()));
      R.imageName = String(file.name || '').slice(0, 60);
      S.relSource = 'model'; S.relModelName = R.imageName; save();
      rebuildMap();
    } catch (e) { R.model = null; R.shade = null; R.image = null; R.error = words(e); }
    render();
  }
  /** MW.639: the 3D solids of the open drawing as the model (all of them, or the ones picked on the 3D tab); the same map, turn and adjustments as a file. */
  async function readDrawing() {
    if (!host || typeof host.mesh !== 'function') return;
    dropPlan(); R.message = '';
    try {
      const m = await host.mesh({ picked: S.relDrawing === 'picked' });
      if (!m || !m.n) throw Object.assign(new Error('carve.err.drawing.none'), { key: S.relDrawing === 'picked' ? 'carve.err.drawing.nopick' : 'carve.err.drawing.none' });
      if (m.n > MAX_DRAWING_TRIANGLES) throw Object.assign(new Error('carve.err.model.many'), { key: 'carve.err.model.many', params: { max: MAX_DRAWING_TRIANGLES } });
      R.model = m;
      R.imageName = t(S.relDrawing === 'picked' ? 'drawing.name.picked' : 'drawing.name.all');
      S.relSource = 'drawing'; S.relModelName = ''; save();
      rebuildMap();
    } catch (e) { R.model = null; R.shade = null; R.image = null; R.error = words(e); }
    render();
  }
  const isModel = (file) => !!file && /\.(stl|obj)$/i.test(file.name || '');
  function dropFile(e) {
    const file = e.dataTransfer && [...e.dataTransfer.files].find((f) => isModel(f) || /^image\//.test(f.type));
    if (!file) return;
    e.preventDefault(); e.stopPropagation();
    if (S.mode !== 'relief') { S.mode = 'relief'; R.error = ''; dropPlan(); save(); }
    if (isModel(file)) loadModel(file); else loadImage(file);
  }
  /** A gray canvas of the map as it will be carved (white = the top), or null while there is nothing to show. */
  function mapThumb() {
    if (!R.image) return null;
    let m;
    try { m = carveMap(); } catch (e) { return h('p', { class: 'cv-err', role: 'alert' }, words(e)); }
    const { w, h: hh, data } = m.image;
    const cv = h('canvas', { width: w, height: hh, class: 'cv-thumb', 'data-cv-map': '', role: 'img', 'aria-label': t('map.alt') }), ctx = cv.getContext('2d'), img = ctx.createImageData(w, hh);
    for (let i = 0; i < w * hh; i++) { const v = Math.round(255 * Math.max(0, Math.min(1, m.invert ? 1 - data[i] : data[i]))); img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = v; img.data[4 * i + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    return cv;
  }
  function shadeThumb() {
    if (!R.shade) return null;
    const cv = h('canvas', { width: R.shade.w, height: R.shade.h, class: 'cv-thumb', 'data-cv-shade': '', role: 'img', 'aria-label': t('model.alt') }), ctx = cv.getContext('2d');
    ctx.putImageData(new ImageData(R.shade.rgba, R.shade.w, R.shade.h), 0, 0);
    return cv;
  }
  /** MW.96: the reliefs of this drawing (name, width × depth, Edit, Erase), Edit relief for the selection, and what is open now. */
  function keptPanel() {
    if (!host || typeof host.kept !== 'function') return [];
    const tex = S.mode === 'texture', all = (R.listed = host.kept()), list = all.filter((k) => !isCutRecord(k) && isTexture(k) === tex), sel = (() => { const id = host.reliefOfSelection(); return id && list.some((k) => k.relief === id) ? id : null; })(), out = [];
    out.push(h('h4', {}, t(tex ? 'texture.list' : 'relief.list')));
    out.push(h('div', { 'data-cv-reliefs': '' }, list.length ? h('table', {}, list.map((k) => h('tr', { 'data-cv-relief': k.relief, class: R.editing && R.editing.id === k.relief ? 'cv-sel' : null },
      h('td', {}, k.name), h('td', { class: 'cv-note' }, tex ? t('texture.size', { s: String(k.settings.txSpacing ?? ''), d: String(k.settings.txDepth ?? ''), seed: String(k.settings.txSeed ?? '') }) : t('relief.size', { w: String(k.settings.relWidth ?? ''), d: String(k.settings.relDepth ?? '') })),
      h('td', {}, h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv-relief-edit': k.relief, onclick: () => editRelief(k.relief) }, t('relief.edit')), ' ',
        h('button', { type: 'button', class: 'btn-line btn-danger btn-sm-cc', 'data-cv-relief-erase': k.relief, onclick: () => eraseRelief(k.relief) }, t('relief.erase')))))) : h('p', { class: 'cv-note', 'data-cv-reliefs-none': '' }, t(tex ? 'texture.none' : 'relief.none'))));
    out.push(h('div', { class: 'cv-row' }, h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'edit-selected', disabled: !sel, onclick: () => editRelief(sel) }, t(tex ? 'texture.editsel' : 'relief.editsel')),
      R.editing ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'new-relief', onclick: () => newRelief() }, t(tex ? 'texture.new' : 'relief.new')) : null));
    if (R.editing) out.push(h('p', { 'data-cv-editing': R.editing.id }, t(tex ? 'texture.editing' : 'relief.editing', { name: R.editing.name })));
    if (R.picAsk) out.push(h('p', { class: 'cv-warn', 'data-cv-pic-ask': '' }, t('relief.pic.ask', { name: R.picAsk.name, w: R.picAsk.w, h: R.picAsk.h })));
    if (R.picNote) out.push(h('p', { class: 'cv-note', 'data-cv-pic-note': '' }, R.picNote));
    if (R.picWarn) out.push(h('p', { class: 'cv-warn', role: 'alert', 'data-cv-pic-warn': '' }, R.picWarn));
    return out;
  }
  /** The rows of the Relief step above the cutter: the source, the turn of a model, the two small pictures, size and adjustments. */
  function reliefSource() {
    const out = [], after = () => reliefChanged(false), again = () => reliefChanged(true);
    const pick = h('input', { type: 'file', accept: '.stl,.obj', 'data-cv': 'model', style: 'display:none', onchange: (e) => loadModel(e.target.files && e.target.files[0]) });
    out.push(h('div', { class: 'cv-row' }, h('label', {}, t('f.image'), h('input', { type: 'file', accept: 'image/*', 'data-cv': 'image', onchange: (e) => loadImage(e.target.files && e.target.files[0]) })),
      h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'openmodel', onclick: () => pick.click() }, t('model.open')), pick));
    if (host && typeof host.mesh === 'function') {
      const has = typeof host.has3d === 'function' ? host.has3d() : false;
      out.push(h('div', { class: 'cv-row', 'data-cv-drawing': '' },
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'fromdrawing', disabled: !has, onclick: () => readDrawing() }, t(R.model && R.model.format === 'drawing' ? 'drawing.again' : 'drawing.read')),
        h('select', { class: 'field-cc', 'data-cv': 'relDrawing', disabled: !has, 'aria-label': t('drawing.which'), onchange: (e) => { S.relDrawing = e.target.value; save(); } },
          ['all', 'picked'].map((v) => h('option', { value: v, selected: S.relDrawing === v }, t('drawing.which.' + v))))));
      out.push(h('p', { class: 'cv-note', 'data-cv-drawing-note': '' }, t(has ? 'drawing.note' : 'drawing.none')));
    }
    out.push(h('p', { class: 'cv-note' }, t('model.note')));
    const loaded = R.model ? t(R.model.format === 'drawing' ? 'drawing.loaded' : 'model.loaded', { name: R.imageName, n: R.model.n, w: R.image ? R.image.w : 0, h: R.image ? R.image.h : 0 })
      : R.image ? t('image.loaded', { name: R.imageName, w: R.image.w, h: R.image.h })
        : S.relSource === 'drawing' ? t('drawing.last') : S.relSource === 'model' && S.relModelName ? t('model.again', { name: S.relModelName }) : t('source.none');
    out.push(h('p', { class: 'cv-note', 'data-cv-image': '' }, loaded));
    if (R.model) {
      out.push(h('div', { class: 'cv-row', 'data-cv-turn': '' },
        h('label', {}, t('f.view'), h('select', { class: 'field-cc',  'data-cv': 'relView', onchange: (e) => { S.relView = e.target.value; save(); again(); } }, Object.keys(VIEWS).map((v) => h('option', { value: v, selected: S.relView === v }, t('view.' + v))))),
        ['x', 'y', 'z'].map((a) => field('relR' + a, t('f.turn' + a), { unit: '°', after: again }))));
      if (R.image) {
        const s = R.image.size, deep = (s.z * num(S.relWidth, 100)) / s.x;
        out.push(h('p', { class: 'cv-note', 'data-cv-proportion': '' }, t('model.proportion', { w: String(num(S.relWidth, 100)), d: String(Number(deep.toFixed(2))) })));
      }
    }
    if (R.image) out.push(h('div', { class: 'cv-row cv-thumbs' }, shadeThumb(), mapThumb()));
    out.push(h('div', { class: 'cv-row' }, field('relWidth', t('f.width'), { unit: 'mm', min: 1, after: again }), field('relDepth', t('f.depth'), { unit: 'mm', min: 0.1, after }),
      h('label', {}, h('input', { type: 'checkbox', checked: !!S.relInvert, 'data-cv': 'relInvert', onchange: (e) => { S.relInvert = e.target.checked; save(); after(); } }), t('f.invert')),
      field('relX', t('f.x'), { unit: 'mm' }), field('relY', t('f.y'), { unit: 'mm' })));
    const plain = num(S.relBlack, 0) === 0 && num(S.relWhite, 100) === 100 && num(S.relGamma, 1) === 1 && num(S.relSmooth, 0) === 0;
    out.push(h('div', { class: 'cv-row', 'data-cv-adjust': '' }, field('relBlack', t('f.black'), { unit: '%', min: 0, after }), field('relWhite', t('f.white'), { unit: '%', min: 0, after }),
      field('relGamma', t('f.gamma'), { min: 0.1, step: 0.1, after }), field('relSmooth', t('f.smooth'), { unit: 'mm', min: 0, step: 0.1, after }),
      plain ? null : h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'adjust-reset', onclick: () => { S.relBlack = 0; S.relWhite = 100; S.relGamma = 1; S.relSmooth = 0; save(); after(); } }, t('adjust.reset'))));
    out.push(h('p', { class: 'cv-note' }, t('adjust.note')));
    return out;
  }
  /** Draft, Normal, Fine set the stepover; a typed one that is none of them reads Custom. */
  const qualityRow = () => h('div', { class: 'cv-row' }, h('label', {}, t('f.quality'), h('select', { class: 'field-cc',  'data-cv': 'relQuality', onchange: (e) => { if (QUALITY[e.target.value]) { S.relStep = QUALITY[e.target.value]; save(); reliefChanged(false); } } },
    [...Object.keys(QUALITY), 'custom'].map((q) => h('option', { value: q, selected: qualityOf(S.relStep) === q }, q === 'custom' ? t('quality.custom') : t('quality.' + q, { p: QUALITY[q] }))))),
  h('span', { class: 'cv-note' }, t('quality.note')));

  // MW.126: the depth map as the add-on carves it (width, depth and turned over as set; the picture already resampled), as a PNG or one mask per layer
  /** What stands beside the choice of a single PNG: its size, and what white means. */
  function mapLine() {
    const w = R.image ? R.image.w : 0, width = num(S.relWidth, 100), depth = num(S.relDepth, 3);
    return w && width > 0 && depth > 0 ? t('dm.line', { w, h: R.image.h, p: String(Number((width / w).toFixed(4))), d: String(depth) }) : '';
  }
  async function saveDepthMap() {
    if (!R.image) return;
    R.error = ''; R.message = '';
    try {
      const width = num(S.relWidth, 100), depth = num(S.relDepth, 3);
      if (!(width > 0) || !(depth > 0)) throw Object.assign(new Error('carve.err.dm.size'), { key: 'carve.err.dm.size' });
      const m0 = carveMap();
      const field = heightField(m0.image, { width, depth, invert: m0.invert });
      if (S.mapKind === 'masks') {
        const m = layerMasks(field, num(S.relStepdown, 1.5)), mm = (v) => v.toFixed(2), files = [];
        const txt = [t('dm.txt.title', { name: R.imageName }), t('dm.txt.size', { w: m.w, h: m.h, p: String(Number(field.p.toFixed(4))), width: f2(field.width), height: f2(field.height) }),
          t('dm.txt.depth', { d: String(depth), step: String(Math.max(0.1, num(S.relStepdown, 1.5) || 1.5)), n: m.layers.length }), t('dm.txt.white'), ''];
        for (const l of m.layers) {
          const name = 'layer-' + String(l.k).padStart(2, '0') + '-z' + mm(l.z) + '.png';
          files.push({ name, bytes: await pngGreyAsync(m.w, m.h, l.samples, 8) });
          txt.push(t('dm.txt.layer', { file: name, from: mm(l.top), to: mm(l.z), n: l.count }));
        }
        files.push({ name: 'masks.txt', text: txt.join('\n') + '\n' });
        saveFile(new Blob([zipStore(files)], { type: 'application/zip' }), fileName() + '-masks.zip');
      } else {
        const bits = S.mapKind === '8' ? 8 : 16;
        saveFile(new Blob([await pngGreyAsync(field.w, field.h, depthSamples(field, depth, bits), bits)], { type: 'image/png' }), fileName() + '-depth' + bits + '.png');
      }
    } catch (e) { R.error = e && e.key ? t(e.key, e.params || {}) : String((e && e.message) || e); }
    render();
  }
  function download(which) {
    if (S.tiles && R.tiles && !which) { downloadTiles(); return; }
    const prog = which && R.plans ? R.plans[which].program : R.program;
    if (!prog) return;
    const blob = new Blob(prog.parts, { type: 'text/plain' });   // perf-finish-11 (PERF.26): the parts, never one joined string (same bytes)
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = fileName() + (which ? '-' + which : '') + '.' + (S.post === 'fanuc' ? 'nc' : 'gcode'); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  // perf-finish-11 (PERF.26): what an export hands the host: the text as before while it is up to 300 M characters, a Blob of the parts past that
  const programData = () => { const p = R.program.parts; let n = 0; for (const x of p) n += x.length; return n > 300 * 1048576 ? new Blob(p, { type: 'text/plain' }) : R.program.text; };
  const fileName = () => String(t('job.name')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'carving';
  function setView(v) {
    S.inlayView = v === 'plug' ? 'plug' : 'pocket'; save();
    if (R.plans) { const b = R.plans[S.inlayView]; R.plan = b.plan; R.program = b.program; R.check = b.check; }
    render();
  }
  // ---- MW.96: a relief kept in the drawing: settings with the lines, the picture on this computer
  const picKey = (sum) => 'pic:' + sum;
  /** The picture, reduced, in this add-on's storage under pic:<sum>; the oldest of eight goes. A storage error only means the picture is asked for again. → true when kept */
  function keepPicture(sum, image) {
    try {
      const order = keepOrder(api.storage.get('pics'), sum);
      api.storage.set(picKey(sum), packPicture(image));
      for (const old of order.drop) api.storage.remove(picKey(old));
      api.storage.set('pics', order.list);
      return true;
    } catch { return false; }
  }
  const takenName = (name, id) => { const have = new Set(((host && host.kept && host.kept()) || []).filter((k) => k.relief !== id).map((k) => k.name)); let n = name, i = 2; while (have.has(n)) n = name + ' ' + i++; return n; };
  /** Draws the toolpaths: a relief as a kept relief (a new one, or the one being edited, replaced in place), anything else as before. */
  function draw() {
    if (!host || !R.plan) return { n: 0 };
    if (R.plan.perCut || (usesCuts() && R.cuts.length === 1 && typeof host.drawCuts === 'function')) {   // MW.506: every cut as a kept record of this drawing's job
      if (!R.jobId) R.jobId = 'j' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
      const per = R.plan.perCut || [{ ops: R.plan.ops }];
      const r = host.drawCuts(per.map((p, k) => ({ ops: p.ops, relief: cutRecord(R.jobId, R.cuts, k) })), R.jobId);
      return r;
    }
    if (R.plan.mode === 'texture' && typeof host.kept === 'function') {   // MW.426: a texture is kept like a relief: its settings, with the seed, travel with the drawing
      const id = R.editing ? R.editing.id : 't' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
      const name = takenName(R.editing ? R.editing.name : t('texture.name.' + S.txPattern), id);
      const record = makeRecord({ id, name, settings: packSettings(S, TEXTURE_KEYS), pic: null });
      const r = host.draw(R.plan.ops, { relief: { id, record } });
      R.editing = R.editing ? { id, name, pic: null } : null;
      return r;
    }
    if (R.plan.mode !== 'relief' || typeof host.kept !== 'function') return host.draw(R.plan.ops);
    const id = R.editing ? R.editing.id : 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    const name = takenName(R.editing ? R.editing.name : (R.imageName || t('relief.unnamed')).replace(/\.[A-Za-z0-9]{1,5}$/, '') || t('relief.unnamed'), id);
    let pic = R.editing && R.editing.pic ? R.editing.pic : null;
    if (S.relSource === 'model' || S.relSource === 'drawing') pic = null;
    else if (R.image && R.picSum) pic = { name: R.imageName, w: R.image.w, h: R.image.h, sum: R.picSum };
    else if (R.image) { const sum = checksum(R.image); pic = { name: R.imageName, w: R.image.w, h: R.image.h, sum }; R.picSum = sum; }
    if (pic && R.image && !R.coarse) keepPicture(pic.sum, R.image);
    const record = makeRecord({ id, name, settings: packSettings(S, RELIEF_KEYS), pic });
    const r = host.draw(R.plan.ops, { relief: { id, record } });
    R.editing = R.editing ? { id, name, pic } : null;
    return r;
  }
  /** Opens a relief of this drawing: its settings come back, its picture from this computer when it is here. */
  function editRelief(id) {
    const rec = host && host.kept ? host.kept().find((k) => k.relief === id) : null;
    if (!rec) return;
    const tx = isTexture(rec);
    Object.assign(S, unpackSettings(rec.settings, DEFAULTS, tx ? TEXTURE_KEYS : RELIEF_KEYS), { mode: tx ? 'texture' : 'relief' }); save();
    dropPlan(); R.model = null; R.shade = null; R.image = null; R.imageName = ''; R.picSum = ''; R.coarse = false; R.error = ''; R.message = ''; R.picNote = ''; R.picWarn = ''; R.picAsk = null;
    R.editing = { id, name: rec.name, pic: rec.pic };
    if (!tx && S.relSource === 'picture' && rec.pic) {
      let got = null;
      try { got = unpackPicture(api.storage.get(picKey(rec.pic.sum))); } catch { got = null; }
      if (got) { R.image = got; R.imageName = rec.pic.name; R.picSum = rec.pic.sum; R.coarse = got.w < rec.pic.w || got.h < rec.pic.h; if (R.coarse) R.picNote = t('relief.pic.coarse', { w: got.w, h: got.h, ow: rec.pic.w, oh: rec.pic.h }); }
      else R.picAsk = rec.pic;
    }
    render();
  }
  function newRelief() { R.editing = null; R.picAsk = null; R.picWarn = ''; R.picNote = ''; render(); }
  function eraseRelief(id) {
    const n = host.eraseRelief(id);
    if (R.editing && R.editing.id === id) newRelief();
    R.message = t('cad.erase.done', { n }); render();
  }
  /** A picture was chosen: while a relief is open, say plainly when it is not the picture that relief was made from. */
  function afterPicture() {
    R.picSum = ''; R.coarse = false; R.picNote = ''; R.picWarn = '';
    if (!R.image || !R.editing || !R.editing.pic) { R.picAsk = null; return; }
    const sum = checksum(R.image);
    R.picSum = sum;
    if (sum !== R.editing.pic.sum) R.picWarn = t('relief.pic.other', { name: R.editing.pic.name, w: R.editing.pic.w, h: R.editing.pic.h });
    else keepPicture(sum, R.image);
    R.picAsk = null;
  }
  const app = { run: () => make(), draw, download, view: (v) => setView(v), editRelief, eraseRelief, newRelief };

  // ------------------------------------------------------------------------------------------------ the panel
  const CSS = `.cv { font-size: .85rem; padding: .25rem .1rem; } .cv h4 { font-size: .8rem; margin: .8rem 0 .3rem; text-transform: none; font-weight: 600; }
.cv .cv-row { display: flex; flex-wrap: wrap; gap: .4rem .8rem; align-items: center; margin: .25rem 0; } .cv label { display: inline-flex; flex-wrap: wrap; gap: .3rem; align-items: center; max-width: 100%; }
.cv input[type=number] { width: 5.2rem; } .cv input[type=text], .cv select { max-width: 100%; min-width: 0; text-overflow: ellipsis; } .cv textarea { width: 100%; font-family: monospace; font-size: .75rem; min-height: 3.6rem; }
.cv .cv-tabs button[aria-pressed="true"] { background: var(--action, #2563eb); color: var(--sheet, #fff); } .cv .cv-note { opacity: .75; } .cv .cv-err { color: #b91c1c; font-weight: 600; }
.cv .cv-warn { color: #92400e; } .cv canvas.cv-3d { cursor: grab; touch-action: none; image-rendering: auto; } .cv canvas { width: 100%; max-width: 28rem; border: 1px solid var(--line, #888); image-rendering: pixelated; background: #fff; } .cv table { border-collapse: collapse; } .cv td { padding: 0 .6rem 0 0; }
.cv .cv-thumbs { align-items: flex-start; } .cv canvas.cv-thumb { width: auto; max-width: 47%; max-height: 12rem; image-rendering: auto; } .cv canvas[data-cv-shade] { background: transparent; }
.cv .cv-issues li { margin: .1rem 0; } .cv .cv-sel td { background: rgba(37, 99, 235, .12); }`;
  const h = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else if (k === 'checked' || k === 'selected' || k === 'disabled') n[k] = !!v; else n.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
    return n;
  };
  const field = (key, label, o = {}) => h('label', {}, label, h('input', { class: 'field-cc',  type: 'number', value: S[key], step: o.step ?? 'any', min: o.min, 'data-cv': key, onchange: (e) => { S[key] = Number(e.target.value); save(); if (o.after) o.after(); } }), o.unit ? h('span', { class: 'cv-note' }, o.unit) : null);
  const choice = (key, label, opts) => h('label', {}, label, h('select', { class: 'field-cc',  'data-cv': key, onchange: (e) => { S[key] = e.target.value; save(); render(); } }, opts.map(([v, text]) => h('option', { value: v, selected: S[key] === v }, text))));
  const check = (key, label) => h('label', {}, h('input', { type: 'checkbox', checked: !!S[key], 'data-cv': key, onchange: (e) => { S[key] = e.target.checked; save(); render(); } }), label);

  /** MW.426: a small drawing of each pattern, for the picker. */
  function patternIcon(id) {
    const ns = 'http://www.w3.org/2000/svg', el = (tag, a) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); return n; };
    const svg = el('svg', { viewBox: '0 0 40 28', width: 40, height: 28, 'aria-hidden': 'true' });
    const add = (tag, a) => svg.append(el(tag, { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, ...a }));
    if (id === 'waves') for (const y of [7, 14, 21]) add('path', { d: 'M2 ' + y + ' Q8 ' + (y - 5) + ' 14 ' + y + ' T26 ' + y + ' T38 ' + y });
    else if (id === 'scallops') for (const [row, x0] of [[8, 4], [16, 10], [24, 4]]) for (let k = 0; k < 3; k++) add('path', { d: 'M' + (x0 + 11 * k) + ' ' + row + ' q5 7 10 0' });
    else if (id === 'hammered') for (const [x, y] of [[8, 7], [20, 5], [32, 9], [13, 16], [27, 18], [6, 23], [36, 23], [20, 25]]) add('circle', { cx: x, cy: y, r: 2.4 });
    else if (id === 'crosshatch') { for (let k = -2; k < 5; k++) { add('path', { d: 'M' + (k * 10) + ' 28 L' + (k * 10 + 28) + ' 0' }); add('path', { d: 'M' + (k * 10 + 28) + ' 28 L' + (k * 10) + ' 0' }); } }
    else for (const r of [3, 7, 11, 15]) add('circle', { cx: 20, cy: 14, r });
    return svg;
  }
  function texturePanel() {
    const out = [], again = () => { if (R.plan && R.plan.mode === 'texture') make(); else render(); };
    out.push(h('div', { class: 'cv-row cv-patterns', 'data-cv-patterns': '', role: 'group', 'aria-label': t('texture.pattern') }, PATTERNS.map((p) => h('button', { type: 'button', class: 'btn-line btn-sm-cc cv-pat', 'data-cv-pattern': p, 'aria-pressed': S.txPattern === p ? 'true' : 'false', onclick: () => { S.txPattern = p; save(); R.plan = R.program = R.check = R.plans = R.tiles = null; R.error = ''; render(); } }, patternIcon(p), h('span', {}, t('texture.p.' + p))))));
    out.push(h('p', { class: 'cv-note' }, t('texture.p.' + S.txPattern + '.note')));
    out.push(h('div', { class: 'cv-row' }, choice('txTool', t('f.tool'), [['ball', t('tool.ballname')], ['v', t('tool.vname')]]), S.txTool === 'v' ? field('txVAngle', t('f.angle'), { unit: '°', min: 10 }) : field('txDia', t('f.dia'), { unit: 'mm', min: 0.1 }), field('txDepth', t('f.depth'), { unit: 'mm', min: 0.05 }), field('txSpacing', t('f.spacing'), { unit: 'mm', min: 0.2 })));
    const p = S.txPattern;
    out.push(h('div', { class: 'cv-row' }, p !== 'hammered' && p !== 'ripples' ? field('txAngle', t('f.angle'), { unit: '°' }) : null, field('txIrr', t('f.irregularity'), { unit: '%', min: 0 }), field('txSeed', t('f.seed'), { step: 1 }),
      h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'newseed', onclick: () => { S.txSeed = (Math.imul(Math.floor(num(S.txSeed, 1)) | 0, 1103515245) + 12345 >>> 0) % 99991 + 1; save(); again(); } }, t('texture.newseed'))));   // the next seed follows from the last by whole-number maths, so no clock or random call is needed
    if (p === 'ripples') out.push(h('div', { class: 'cv-row' }, check('txCenter', t('texture.center')), S.txCenter ? null : [field('txCx', t('texture.cx'), { unit: 'mm' }), field('txCy', t('texture.cy'), { unit: 'mm' })]));
    out.push(h('p', { class: 'cv-note' }, t('texture.note')));
    return out;
  }
  /** MW.506: the cut block as a lit surface you can turn (drag), zoom (wheel) and reset; drawn at a reduced step for a large field. */
  /** MW.506: the list of cuts above What to cut: add (from the panel's settings), rename, reorder, remove, load into the panel, update from it, and which one the view shows. */
  function loadCuts() {
    if (R.cuts) return;
    R.cuts = []; R.jobId = '';
    const j = host && typeof host.kept === 'function' ? cutsFromKept(host.kept()) : null;
    if (j) { R.cuts = j.cuts; R.jobId = j.jobId; }
  }
  const cutsChanged = () => { dropPlan(); R.cutView = null; R.error = ''; R.message = ''; render(); };
  const shapeLabel = (spec) => { const s2 = cleanShapes(spec); return s2.startsWith('layer:') ? t('cuts.shapes.layer', { name: s2.slice(6) }) : s2.startsWith('ids:') ? t('cuts.shapes.ids', { n: s2.slice(4).split(',').length }) : t('cuts.shapes.all'); };
  const bitLabel = (c) => { const b = cutBit(c); return (b.type === 'v' ? t('tool.v', { a: b.angle }) : t('tool.ball', { d: b.dia })) + (b.clear ? ' + ' + t('tool.flat', { d: b.clear }) : ''); };
  function addCut() {
    R.cutNote = '';
    if (!CUT_KINDS.includes(S.mode)) return;
    if ((R.cuts || []).length >= CUT_MAX) { R.cutNote = t('cuts.err.max', { n: CUT_MAX }); render(); return; }
    let spec = 'all';
    if (R.addSrc === 'sel') { spec = idsSpec(api.selection ? api.selection() : []); if (!spec) { R.cutNote = t('cuts.err.sel'); render(); return; } }
    else if (R.addSrc.startsWith('layer:')) spec = R.addSrc;
    R.cuts.push(newCut(S, t('cuts.name', { n: R.cuts.length + 1, kind: t('mode.' + S.mode) }), spec));
    cutsChanged();
  }
  function cutsPanel() {
    loadCuts();
    const out = [], list = R.cuts, sh = R.shapes || readShapes();
    out.push(h('h4', {}, t('cuts.sec')));
    out.push(h('p', { class: 'cv-note' }, t('cuts.note')));
    if (list.length) out.push(h('table', { 'data-cv-cuts': '' }, list.map((c, k) => h('tr', { 'data-cv-cut': k },
      h('td', {}, h('input', { type: 'text', class: 'field-cc', value: c.name, 'data-cv-cut-name': k, 'aria-label': t('cuts.rename'), onchange: (e) => { c.name = String(e.target.value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 80) || c.name; dropPlan(); render(); } })),
      h('td', { class: 'cv-note' }, t('mode.' + c.kind) + ' · ' + bitLabel(c) + ' · ' + t('cuts.depth', { d: cutDepth(c) }) + ' · ' + shapeLabel(c.shapes)),
      h('td', {}, h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv-cut-up': k, disabled: k === 0, 'aria-label': t('cuts.up'), onclick: () => { R.cuts = moveCut(list, k, -1); cutsChanged(); } }, '↑'), ' ',
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv-cut-down': k, disabled: k === list.length - 1, 'aria-label': t('cuts.down'), onclick: () => { R.cuts = moveCut(list, k, 1); cutsChanged(); } }, '↓'), ' ',
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv-cut-load': k, onclick: () => { Object.assign(S, c.settings, { mode: c.kind }); save(); dropPlan(); R.cutView = null; render(); } }, t('cuts.load')), ' ',
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv-cut-update': k, disabled: !CUT_KINDS.includes(S.mode), onclick: () => { R.cuts[k] = { ...newCut(S, c.name, c.shapes) }; cutsChanged(); } }, t('cuts.update')), ' ',
        h('button', { type: 'button', class: 'btn-line btn-danger btn-sm-cc', 'data-cv-cut-remove': k, onclick: () => { R.cuts = list.filter((_, i) => i !== k); cutsChanged(); } }, t('cuts.remove')))))));
    else out.push(h('p', { class: 'cv-note', 'data-cv-cuts-none': '' }, t('cuts.none')));
    const sel = api.selection ? api.selection().length : 0;
    out.push(h('div', { class: 'cv-row', 'data-cv-cuts-add': '' }, h('label', {}, t('cuts.shapesfor'), h('select', { class: 'field-cc', 'data-cv': 'addSrc', onchange: (e) => { R.addSrc = e.target.value; render(); } },
      h('option', { value: 'sel', selected: R.addSrc === 'sel' }, t('cuts.src.sel', { n: sel })), h('option', { value: 'all', selected: R.addSrc === 'all' }, t('cuts.src.all')), sh.layers.map((l) => h('option', { value: 'layer:' + l.name, selected: R.addSrc === 'layer:' + l.name }, t('cuts.src.layer', { name: l.name }))))),
    h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'addcut', disabled: !CUT_KINDS.includes(S.mode) || !host, onclick: () => addCut() }, t('cuts.add'))));
    if (R.cutNote) out.push(h('p', { class: 'cv-warn', role: 'alert', 'data-cv-cut-note': '' }, R.cutNote));
    if (list.length && S.tiles) out.push(h('p', { class: 'cv-warn', 'data-cv-cuts-tiles': '' }, t('cuts.tiles')));
    if (list.length && !CUT_KINDS.includes(S.mode)) out.push(h('p', { class: 'cv-note', 'data-cv-cuts-other': '' }, t('cuts.other')));
    return out;
  }
  function preview3d(S2, depth) {
    const W3 = 480, H3 = 360, step = stepFor(S2, 9000), exag = exagFor(S2, depth);
    R.step3d = step; R.exag3d = Math.round(exag * 10) / 10;
    const cv = h('canvas', { width: W3, height: H3, class: 'cv-3d', 'data-cv-3d': '', tabindex: 0, role: 'img', 'aria-label': t('view3d.alt') });
    const ctx = cv.getContext('2d');
    const paint = () => { try { paintQuads(ctx, viewQuads(S2, { ...R.cam, width: W3, height: H3, step, exag, depth }), W3, H3); } catch { /* no canvas */ } };
    let drag = null;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic */ } });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; R.cam = clampView({ ...R.cam, yaw: R.cam.yaw + (e.clientX - drag.x) * 0.01, pitch: R.cam.pitch + (e.clientY - drag.y) * 0.01 }); drag = { x: e.clientX, y: e.clientY }; paint(); });
    const end = () => { drag = null; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); R.cam = clampView({ ...R.cam, zoom: R.cam.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1) }); paint(); }, { passive: false });
    cv.dataset.cvCam = ''; paint();
    Object.defineProperty(cv, 'cvCam', { get: () => R.cam });
    return cv;
  }
  function preview() {
    if (!R.plan || !R.plan.bounds || !Number.isFinite(R.plan.bounds.x0)) return null;
    const one = R.tiles && R.tileSel ? R.tiles.items.find((i) => i.id === R.tileSel && !i.empty) : null;   // MW.97: one tile alone, on its own table
    const ops = one ? one.tile.ops : R.plan.perCut && R.cutView !== null && R.plan.perCut[R.cutView] ? R.plan.perCut[R.cutView].ops : R.plan.ops;   // MW.506: the block after all cuts, or after the one chosen
    const b = one ? { x0: 0, y0: 0, x1: num(S.bedW, 0), y1: num(S.bedH, 0) } : R.plan.bounds, pad = 3, W = b.x1 - b.x0 + 2 * pad, Hh = b.y1 - b.y0 + 2 * pad;
    const res = Math.max(W, Hh) / 360;
    let S2;
    try { S2 = simulate(ops, { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x0 - pad + W, y1: b.y0 - pad + Hh, res }); } catch { return null; }
    if (R.view3d && !R.tiles) return preview3d(S2, R.plan.depth || 1);   // MW.506
    const cv = h('canvas', { width: S2.w, height: S2.h, 'data-cv-preview': '', role: 'img', 'aria-label': t('preview.alt') });
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(S2.w, S2.h);
    const depth = R.plan.depth || 1;
    for (let j = 0; j < S2.h; j++) for (let i = 0; i < S2.w; i++) {
      const z = S2.z[j * S2.w + i], v = Math.round(255 - 215 * Math.min(1, -z / depth)), o = ((S2.h - 1 - j) * S2.w + i) * 4;   // deeper = darker
      img.data[o] = v; img.data[o + 1] = v; img.data[o + 2] = Math.min(255, v + (z < 0 ? 12 : 0)); img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    if (R.tiles && !one) {   // the grid and each tile's name, over the whole job
      const px = (X) => (X - (b.x0 - pad)) / res, py = (Y) => S2.h - 1 - (Y - (b.y0 - pad)) / res;
      ctx.lineWidth = 1.5; ctx.font = 'bold ' + Math.max(12, Math.round(S2.h / 14)) + 'px sans-serif'; ctx.textBaseline = 'top';
      for (const i of R.tiles.items) {
        const tl = i.tile;
        ctx.strokeStyle = i.empty ? '#9ca3af' : '#dc2626'; ctx.setLineDash(i.empty ? [4, 4] : []);
        ctx.strokeRect(px(tl.x0), py(tl.y1), (tl.x1 - tl.x0) / res, (tl.y1 - tl.y0) / res);
        ctx.fillStyle = i.empty ? '#6b7280' : '#b91c1c'; ctx.fillText(i.id, px(tl.x0) + 4, py(tl.y1) + 3);
      }
      ctx.setLineDash([]);
    }
    return cv;
  }

  function render() {
    if (!pane) return;
    const sh = R.shapes || readShapes();
    const kids = [];
    kids.push(h('p', { class: 'cv-note' }, t('intro')));
    // shapes
    kids.push(h('h4', {}, t('sec.shapes')));
    if (!host) kids.push(h('p', { class: 'cv-err' }, t('host.none')));
    else {
      kids.push(h('div', { class: 'cv-row' },
        h('label', {}, h('input', { type: 'radio', name: 'cv-src', checked: !S.selection, 'data-cv': 'src-all', onchange: () => { S.selection = false; save(); R.shapes = null; render(); } }), t('src.all')),
        h('label', {}, h('input', { type: 'radio', name: 'cv-src', checked: !!S.selection, 'data-cv': 'src-sel', onchange: () => { S.selection = true; save(); R.shapes = null; render(); } }), t('src.sel', { n: host.selectionSize() })),
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'reread', onclick: () => { R.shapes = null; render(); } }, t('shapes.reread'))));
      kids.push(h('p', { 'data-cv-shapes': '' }, t('shapes.count', { closed: sh.closed.length, open: sh.open.length }), Object.keys(sh.skipped || {}).length ? ' ' + t('shapes.skipped', { what: Object.entries(sh.skipped).map(([k, n]) => k + ' ' + n).join(', ') }) : ''));
      if (sh.layers.length > 1) kids.push(h('div', { class: 'cv-row', 'data-cv': 'layers' }, t('layers.use'), sh.layers.map((l) => h('label', {}, h('input', { type: 'checkbox', checked: !S.layers || S.layers.includes(l.name), onchange: (e) => { const all = sh.layers.map((x) => x.name); const cur = new Set(S.layers || all); if (e.target.checked) cur.add(l.name); else cur.delete(l.name); S.layers = cur.size === all.length ? null : [...cur]; save(); R.shapes = null; render(); } }), l.name + ' (' + (l.closed + l.open) + ')'))));
    }
    if (host) kids.push(...cutsPanel());   // MW.506
    // operation
    kids.push(h('h4', {}, t('sec.op')));
    kids.push(h('div', { class: 'cv-row cv-tabs' }, ['vcarve', 'engrave', 'relief', 'texture', 'inlay'].map((m) => h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'aria-pressed': S.mode === m ? 'true' : 'false', 'data-cv-mode': m, onclick: () => { S.mode = m; R.plan = R.program = R.check = R.plans = R.tiles = null; R.tileSel = null; R.error = R.message = ''; R.editing = null; R.picAsk = null; save(); render(); } }, t('mode.' + m)))));
    kids.push(h('p', { class: 'cv-note' }, t('mode.' + S.mode + '.note')));
    if (S.mode === 'vcarve') {
      kids.push(h('div', { class: 'cv-row' }, field('angle', t('f.angle'), { unit: '°', min: 10 }), field('maxDepth', t('f.maxdepth'), { unit: 'mm', min: 0.1 })));
      kids.push(h('div', { class: 'cv-row' }, choice('clear', t('f.clear'), [['endmill', t('clear.endmill')], ['vbit', t('clear.vbit')], ['none', t('clear.none')]]),
        S.clear === 'endmill' ? [field('clearDia', t('f.cleardia'), { unit: 'mm', min: 0.5 }), field('clearStep', t('f.clearstep'), { unit: '%', min: 10 })] : null, S.clear !== 'none' ? field('ridgeTol', t('f.ridge'), { unit: 'mm', min: 0.02 }) : null));
    } else if (S.mode === 'inlay') {
      kids.push(h('div', { class: 'cv-row' }, field('angle', t('f.angle'), { unit: '°', min: 10 }), field('inlayPocket', t('f.pocketdepth'), { unit: 'mm', min: 0.1 }), field('inlayStart', t('f.startdepth'), { unit: 'mm', min: 0.1 }), field('inlayGlue', t('f.gluegap'), { unit: 'mm', min: 0 }), field('inlayMargin', t('f.margin'), { unit: 'mm', min: 1 })));
      kids.push(h('div', { class: 'cv-row' }, choice('clear', t('f.clear'), [['endmill', t('clear.endmill')], ['vbit', t('clear.vbit')], ['none', t('clear.none')]]),
        S.clear === 'endmill' ? [field('clearDia', t('f.cleardia'), { unit: 'mm', min: 0.5 }), field('clearStep', t('f.clearstep'), { unit: '%', min: 10 })] : null));
    } else if (S.mode === 'engrave') {
      kids.push(h('div', { class: 'cv-row' }, choice('engTool', t('f.tool'), [['v', t('tool.vname')], ['ball', t('tool.ballname')]]), S.engTool === 'v' ? field('angle', t('f.angle'), { unit: '°', min: 10 }) : field('relDia', t('f.dia'), { unit: 'mm', min: 0.1 }), field('engDepth', t('f.depth'), { unit: 'mm', min: 0.05 }), field('engPass', t('f.pass'), { unit: 'mm', min: 0.05 })));
    } else if (S.mode === 'texture') {
      kids.push(...keptPanel());
      kids.push(...texturePanel());
    } else {
      kids.push(...keptPanel());
      kids.push(...reliefSource());
      kids.push(h('div', { class: 'cv-row' }, choice('relTool', t('f.tool'), [['ball', t('tool.ballname')], ['flat', t('tool.flatname')], ['v', t('tool.vname')]]), S.relTool === 'v' ? field('relAngle', t('f.angle'), { unit: '°', min: 10 }) : field('relDia', t('f.dia'), { unit: 'mm', min: 0.1 }), S.relTool !== 'v' ? field('relStep', t('f.stepover'), { unit: '%', min: 1, after: () => reliefChanged(false) }) : null, choice('relDir', t('f.dir'), [['x', t('dir.x')], ['y', t('dir.y')]])));
      if (S.relTool !== 'v') kids.push(qualityRow());
      kids.push(h('div', { class: 'cv-row' }, check('relRough', t('f.rough')), S.relRough ? [field('relRoughDia', t('f.roughdia'), { unit: 'mm', min: 0.5 }), field('relStepdown', t('f.stepdown'), { unit: 'mm', min: 0.1 }), field('relLeave', t('f.leave'), { unit: 'mm', min: 0 })] : null));
      // MW.126: save the depth map (the step down is asked here when roughing, which has the field, is off)
      kids.push(h('div', { class: 'cv-row', 'data-cv-depthmap': '' }, choice('mapKind', t('dm.as'), [['16', t('dm.png16')], ['8', t('dm.png8')], ['masks', t('dm.masks')]]),
        S.mapKind === 'masks' && !S.relRough ? field('relStepdown', t('f.stepdown'), { unit: 'mm', min: 0.1 }) : null,
        h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'depthmap', disabled: !R.image, onclick: () => saveDepthMap() }, t('dm.save')),
        S.mapKind === 'masks' ? h('span', { class: 'cv-note' }, t('dm.masks.note')) : h('span', { class: 'cv-note', 'data-cv-mapline': '' }, mapLine())));
    }
    // cutting
    kids.push(h('h4', {}, t('sec.cut')));
    kids.push(h('div', { class: 'cv-row' }, field('feed', t('f.feed'), { unit: 'mm/min', min: 1 }), field('plunge', t('f.plunge'), { unit: 'mm/min', min: 1 }), field('rpm', t('f.rpm'), { min: 100 }), field('safeZ', t('f.safez'), { unit: 'mm', min: 1 }), field('clearZ', t('f.clearz'), { unit: 'mm', min: 0 })));
    kids.push(h('div', { class: 'cv-row' }, choice('unit', t('f.unit'), [['mm', t('unit.mm')], ['in', t('unit.in')]]), field('bedW', t('f.bedw'), { unit: 'mm', min: 0 }), field('bedH', t('f.bedh'), { unit: 'mm', min: 0 })));
    // MW.97: tiles
    const inl = S.mode === 'inlay';
    kids.push(h('div', { class: 'cv-row', 'data-cv-tilesrow': '' }, h('label', {}, h('input', { type: 'checkbox', checked: !!S.tiles && !inl, disabled: inl, 'data-cv': 'tiles', onchange: (e) => { S.tiles = e.target.checked; R.tiles = null; R.tileSel = null; save(); render(); } }), t('f.tiles')),
      S.tiles && !inl ? [field('tileMargin', t('f.tilemargin'), { unit: 'mm', min: 0 }), field('tileOverlap', t('f.tileoverlap'), { unit: 'mm', min: 0 }), check('tileHoles', t('f.tileholes')), S.tileHoles ? [field('tileHoleSpacing', t('f.holespacing'), { unit: 'mm', min: 5 }), field('tileHoleDepth', t('f.holedepth'), { unit: 'mm', min: 0.1 })] : null] : null));
    kids.push(h('p', { class: 'cv-note' }, inl ? t('tiles.inlay') : t('tiles.note')));
    // post
    const post = postOf();
    kids.push(h('h4', {}, t('sec.post')));
    kids.push(h('div', { class: 'cv-row' }, choice('post', t('f.post'), Object.values(POSTS).map((p) => [p.id, t('post.name.' + p.id)])), h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'post-reset', onclick: () => { S.postEdit = null; save(); render(); } }, t('post.reset'))));
    // MW.109: bit change
    const bcOn = !!bitChangeOf(), probeBlocked = !probeOk();
    kids.push(h('h4', {}, t('bc.sec')));
    kids.push(h('p', { class: 'cv-note' }, t('bc.note')));
    kids.push(h('div', { class: 'cv-row', 'data-cv-bc': '' }, check('bcPark', t('bc.park')), S.bcPark ? [field('bcParkX', t('bc.parkx'), { unit: 'mm' }), field('bcParkY', t('bc.parky'), { unit: 'mm' })] : null, check('bcPause', t('bc.pause')),
      h('label', {}, h('input', { type: 'checkbox', checked: !!S.bcProbe && !probeBlocked, disabled: probeBlocked, 'data-cv': 'bcProbe', onchange: (e) => { S.bcProbe = e.target.checked; save(); render(); } }), t('bc.probe')),
      bcOn || S.bcSkipFirst === false ? check('bcSkipFirst', t('bc.skipfirst')) : null));
    if (probeBlocked) kids.push(h('p', { class: 'cv-note', 'data-cv-bc-noprobe': '' }, t('bc.noprobe')));
    else if (S.bcProbe) kids.push(h('div', { class: 'cv-row' }, field('bcPlate', t('bc.plate'), { unit: 'mm', min: 0.1 }), field('bcProbeFeed', t('bc.probefeed'), { unit: 'mm/min', min: 1 }), field('bcProbeDist', t('bc.probedist'), { unit: 'mm', min: 0.1 })));
    if (bcOn) kids.push(h('p', { class: 'cv-note' }, t('bc.risk') + (S.bcProbe && !probeBlocked && /G92(?![.\d])/.test(postOf().probe.join(' ')) ? ' ' + t('bc.g92') : '')));
    const lines = (key, label) => h('label', { style: 'display:block' }, label, h('textarea', { class: 'field-cc',  'data-cv-post': key, onchange: (e) => { const f = { ...((S.postEdit && S.postEdit.base === S.post && S.postEdit.fields) || {}) }; f[key] = key === 'spindleOn' || key === 'spindleOff' ? e.target.value : e.target.value.split('\n'); S.postEdit = { base: S.post, fields: f }; save(); } }, Array.isArray(post[key]) ? post[key].join('\n') : post[key]));
    kids.push(h('details', {}, h('summary', {}, t('post.edit')), h('p', { class: 'cv-note' }, t('post.note')), lines('header', t('post.header')), lines('toolChange', t('post.toolchange')), lines('spindleOn', t('post.spindleon')), lines('spindleOff', t('post.spindleoff')), lines('footer', t('post.footer')), lines('probe', t('post.probe')),
      h('div', { class: 'cv-row' }, h('label', {}, h('input', { type: 'checkbox', checked: post.lineNumbers, 'data-cv-post': 'lineNumbers', onchange: (e) => { const f = { ...((S.postEdit && S.postEdit.base === S.post && S.postEdit.fields) || {}) }; f.lineNumbers = e.target.checked; S.postEdit = { base: S.post, fields: f }; save(); } }), t('post.numbers')))));
    // actions
    kids.push(h('div', { class: 'cv-row', style: 'margin-top:.8rem' }, h('button', { type: 'button', class: 'btn-plot btn-sm-cc', 'data-cv': 'make', onclick: () => { make(); } }, t('act.make')),
      h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'draw', disabled: (!R.plan && !(R.editing && R.image && S.mode === 'relief')) || !host, onclick: () => { if (!R.plan) { const m = make(); if (!m.ok) return; } const r = app.draw(); R.message = t('cad.draw.done', { n: r.n }); say(R.message); render(); } }, R.editing && (S.mode === 'relief' || S.mode === 'texture') ? t('act.update') : t('act.draw')),
      h('button', { type: 'button', class: 'btn-line btn-danger btn-sm-cc', 'data-cv': 'erase', disabled: !host || !(host.count() || R.jobId), onclick: () => { let n = host.erase(); if (R.jobId && typeof host.eraseRelief === 'function') for (let k = 0; k < (R.cuts || []).length + 12; k++) n += host.eraseRelief(R.jobId + '.' + k); R.message = t('cad.erase.done', { n }); render(); } }, t('act.erase')),
      S.mode === 'inlay' ? [h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'download-pocket', disabled: !R.plans, onclick: () => download('pocket') }, t('inlay.dl.pocket')), h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'download-plug', disabled: !R.plans, onclick: () => download('plug') }, t('inlay.dl.plug'))]
        : h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'download', disabled: !R.program, onclick: () => download() }, t('act.download'))));
    kids.push(h('div', { class: 'cv-row' }, h('label', {}, t('check.file'), h('input', { type: 'file', accept: '.gcode,.nc,.ngc,.tap,.txt,.cnc,text/plain', 'data-cv': 'checkfile', onchange: (e) => checkFile(e.target.files && e.target.files[0]) }))));
    if (R.ext) kids.push(R.ext.result.ok ? h('p', { 'data-cv-ext': 'ok' }, t('check.file.ok', { name: R.ext.name, cuts: R.ext.result.stats.cuts })) : h('div', { 'data-cv-ext': 'issues' }, h('p', { class: 'cv-warn' }, t('check.file.found', { name: R.ext.name, n: R.ext.result.issues.length })), h('ul', { class: 'cv-issues cv-warn' }, R.ext.result.issues.slice(0, 12).map((i) => h('li', {}, t('check.' + i.key) + (i.line ? ' (' + t('check.line', { n: i.line }) + ')' : ''))))));
    if (R.error) kids.push(h('p', { class: 'cv-err', role: 'alert', 'data-cv-error': '' }, R.error));
    if (R.message) kids.push(h('p', { 'data-cv-message': '' }, R.message));
    // result
    if (R.plan) {
      const st = R.plan.stats, g = R.program.stats;
      kids.push(h('h4', {}, t('sec.result')));
      const rows = [[t('r.ops'), R.plan.ops.map((o) => o.name + ' (' + o.paths.length + ')').join(', ')], [t('r.length'), t('r.lengthv', { cut: Math.round(g.cut), rapid: Math.round(g.rapid) })], [t('r.time'), t('r.timev', { m: Math.max(1, Math.round(g.minutes)) })], [t('r.lines'), g.lines]];
      if (bitChangeOf()) rows.push([t('bc.sec'), h('span', { 'data-cv-changes': String(g.changes) }, g.tools < 2 && !g.changes ? t('bc.onebit') : g.changes === 1 ? t('r.changes.one') : t('r.changes.n', { n: g.changes }))]);   // MW.109
      if (R.plan.mode === 'inlay') kids.push(h('div', { class: 'cv-row', 'data-cv-view': '' }, t('inlay.view'), ['pocket', 'plug'].map((v) => h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'aria-pressed': S.inlayView === v ? 'true' : 'false', 'data-cv-inlay-view': v, onclick: () => setView(v) }, t('inlay.' + v)))));
      if (R.plan.mode === 'inlay') rows.push([t('inlay.fit'), h('span', { 'data-cv-fit': '' }, t('inlay.fit.glue', { glue: R.plan.fit.gapGlue }) + ' ' + t('inlay.fit.saw', { saw: R.plan.fit.gapSaw }))]);
      if (R.plan.mode === 'vcarve') rows.push([t('r.flat'), st.wide ? t('r.flatyes', { d: (2 * st.dflat).toFixed(2), z: st.maxDepth }) : t('r.flatno')]);
      if (R.plan.mode === 'engrave') rows.push([t('r.width'), t('r.widthv', { w: st.width.toFixed(2) })]);
      if (R.plan.mode === 'texture') rows.push([t('r.texture'), h('span', { 'data-cv-texture-stats': '' }, t('r.texturev', { n: st.paths, w: f2(st.margin), seed: st.seed }))]);
      if (R.plan.mode === 'relief') rows.push([t('r.cell'), t(R.model ? 'r.cellv.model' : 'r.cellv', { p: st.cell.toFixed(2), step: st.spacing.toFixed(2) }) + (st.scallop !== null && S.relTool === 'ball' ? ' ' + t('r.scallop', { s: scallopOf(S.relDia, st.spacing).toFixed(3) }) : '')]);
      kids.push(h('table', { 'data-cv-result': '' }, rows.map(([a, b]) => h('tr', {}, h('td', { class: 'cv-note' }, a), h('td', {}, b)))));
      const warns = (R.plan.warnings || []).map((k) => (typeof k === 'object' ? t(k.key, k) : t(k)));
      if (R.plan.mode === 'inlay') warns.push(t('inlay.fit.depth', { plug: R.plan.fit.plugDepth, pocket: num(S.inlayPocket, 3) }), t('inlay.fit.mirror'), t('inlay.fit.note'));
      if (warns.length) kids.push(h('ul', { class: 'cv-warn' }, warns.map((w) => h('li', {}, w))));
      if (R.plan.perCut && R.plan.perCut.length > 1) kids.push(h('div', { class: 'cv-row', 'data-cv-cutview': '' }, h('label', {}, t('cuts.view'), h('select', { class: 'field-cc', 'data-cv': 'cutView', onchange: (e) => { R.cutView = e.target.value === '' ? null : Number(e.target.value); render(); } }, h('option', { value: '', selected: R.cutView === null }, t('cuts.view.all')), R.plan.perCut.map((p, k) => h('option', { value: k, selected: R.cutView === k }, p.name))))));
      const pv = preview();
      const is3 = !!(pv && pv.hasAttribute && pv.hasAttribute('data-cv-3d'));   // (a dataset name does not camel-case a dash before a digit)
      if (pv && !R.tiles) kids.push(h('div', { class: 'cv-row', 'data-cv-viewswitch': '' }, t('view3d.switch'), ['flat', '3d'].map((v) => h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'aria-pressed': (v === '3d') === is3 ? 'true' : 'false', 'data-cv-view3d': v, onclick: () => { R.view3d = v === '3d'; render(); } }, t('view3d.' + v))), is3 ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv-reset3d': '', onclick: () => { R.cam = { ...VIEW_DEFAULTS }; render(); } }, t('view3d.reset')) : null));
      if (pv) kids.push(h('div', {}, h('p', { class: 'cv-note' }, is3 ? t('view3d.note', { step: R.step3d, exag: R.exag3d }) : t(R.tiles ? 'tiles.preview.note' : 'preview.note')), pv));
      if (R.tiles) {
        const T = R.tiles;
        kids.push(h('h4', {}, t('tiles.sec')));
        kids.push(h('p', { 'data-cv-tiles-count': '' }, t('tiles.count', { n: T.items.length - T.empty, empty: T.empty, cols: T.grid.cols, rows: T.grid.rows })));
        kids.push(h('table', { 'data-cv-tiles': '' }, T.items.map((i) => h('tr', { 'data-cv-tile': i.id, class: R.tileSel === i.id ? 'cv-sel' : null },
          h('td', {}, h('button', { type: 'button', class: 'btn-line btn-sm-cc', disabled: i.empty, 'aria-pressed': R.tileSel === i.id ? 'true' : 'false', 'data-cv-tile-show': i.id, onclick: () => { R.tileSel = R.tileSel === i.id ? null : i.id; render(); } }, i.id)),
          i.empty ? h('td', { colspan: 4, class: 'cv-note' }, t('tiles.nothing'))
            : [h('td', {}, t('tiles.size', { w: f2(i.tile.x1 - i.tile.x0), h: f2(i.tile.y1 - i.tile.y0) })), h('td', {}, t('tiles.lines', { n: i.program.lines })), h('td', {}, t('r.timev', { m: Math.max(1, Math.round(i.program.stats.minutes)) })),
              h('td', {}, h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv-tile-dl': i.id, onclick: () => downloadTiles(i.id) }, t('tiles.dl.one')))]))));
        kids.push(h('div', { class: 'cv-row' }, h('button', { type: 'button', class: 'btn-plot btn-sm-cc', 'data-cv': 'download-tiles', onclick: () => downloadTiles() }, t('tiles.dl.all')), R.tileSel ? h('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-cv': 'tiles-all', onclick: () => { R.tileSel = null; render(); } }, t('tiles.showall')) : null));
      }
      // the check
      kids.push(h('h4', {}, t('sec.check')));
      kids.push(R.check.ok ? h('p', { 'data-cv-check': 'ok' }, t('check.ok', { cuts: R.check.stats.cuts })) : h('ul', { class: 'cv-issues cv-warn', 'data-cv-check': 'issues' }, R.check.issues.map((i) => h('li', {}, t('check.' + i.key) + (i.line ? ' (' + t('check.line', { n: i.line }) + ')' : '')))));
      if (!R.check.ok && R.check.issues.some((i) => i.key === 'outsidebed') && !S.tiles && R.plan.mode !== 'inlay') kids.push(h('p', { class: 'cv-warn', 'data-cv-tiles-hint': '' }, t('tiles.hint')));   // MW.97
      if (R.tiles) { const bad = R.tiles.items.filter((i) => i.check && !i.check.ok).length; kids.push(h('p', { 'data-cv-tiles-check': bad ? 'issues' : 'ok' }, bad ? t('tiles.check.bad', { n: bad }) : t('tiles.check.ok'))); }
      kids.push(h('p', { class: 'cv-note' }, t('check.note')));
    }
    pane.replaceChildren(h('div', { class: 'cv', 'data-cv-root': '' }, kids));
    if (!pane.dataset.cvWatch) { pane.dataset.cvWatch = '1'; pane.addEventListener('pointerenter', refreshShapes); pane.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); } }); pane.addEventListener('drop', dropFile); }
  }
  /** The drawing may have changed since the panel was drawn: read the shapes again (not while a field has focus) and redraw if they differ. */
  function refreshShapes() {
    if (!host || !pane || pane.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    const key = (s) => JSON.stringify([s.closed.length, s.open.length, s.layers.map((l) => [l.name, l.closed, l.open]), (S.mode === 'relief' || S.mode === 'texture') && host.kept ? [host.kept().map((k) => k.relief + ':' + k.n), host.reliefOfSelection()] : 0]);
    const was = R.shapes ? key(R.shapes) : '';
    R.shapes = null;
    const now = readShapes();
    if (key(now) !== was) render();
  }

  async function checkFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const bed = num(S.bedW, 0) > 0 && num(S.bedH, 0) > 0 ? { x0: 0, y0: 0, x1: num(S.bedW, 0), y1: num(S.bedH, 0) } : null;
      R.ext = { name: String(file.name || '').slice(0, 60), result: checkProgram(text.slice(0, 20e6), { bed, maxDepth: R.plan ? R.plan.depth + 0.01 : null }) };
    } catch (e) { R.ext = null; R.error = t('carve.err.file'); }
    render();
  }
  async function loadImage(file) {
    if (!file) return;
    dropPlan(); R.model = null; R.shade = null; R.message = '';
    try {
      const deep = /\.png$/i.test(file.name || '') ? await readDeepPng(file) : null;   // MW.234: a 16-bit PNG keeps all its levels
      if (deep) { R.image = deep; R.imageName = String(file.name || '').slice(0, 60); S.relSource = 'picture'; save(); R.error = ''; afterPicture(); render(); return; }
      const bm = await createImageBitmap(file);
      const k = Math.min(1, 1200 / Math.max(bm.width, bm.height)), w = Math.max(2, Math.round(bm.width * k)), hgt = Math.max(2, Math.round(bm.height * k));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hgt); ctx.drawImage(bm, 0, 0, w, hgt);
      const px = ctx.getImageData(0, 0, w, hgt).data, data = new Float32Array(w * hgt);
      for (let i = 0; i < data.length; i++) data[i] = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
      R.image = { w, h: hgt, data }; R.imageName = String(file.name || '').slice(0, 60);
      S.relSource = 'picture'; save();
      R.error = ''; afterPicture();
    } catch (e) { R.image = null; R.error = t('carve.err.image'); }
    render();
  }

  /** A 16-bit PNG with all its levels, reduced to at most 1200 on the long side by whole blocks; null when the browser should read the file. */
  async function readDeepPng(file) {
    let png = null;
    try { png = await readPng16(new Uint8Array(await file.arrayBuffer())); } catch { return null; }
    if (!png) return null;
    const k = Math.max(1, Math.ceil(Math.max(png.w, png.h) / 1200)), w = Math.floor(png.w / k), hh = Math.floor(png.h / k);
    if (w < 2 || hh < 2) return null;
    if (k === 1) return png;
    const data = new Float32Array(w * hh);
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) { let s = 0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) s += png.data[(j * k + b) * png.w + i * k + a]; data[j * w + i] = s / (k * k); }
    return { w, h: hh, data };
  }

  // ------------------------------------------------------------------------------------------------ mounting
  styleEl = document.createElement('style'); styleEl.textContent = CSS; document.head.append(styleEl);
  api.ui.panelTab({ id: 'carving', title: t('tab'), render: (el) => { pane = el; render(); } });
  api.files.exporter({ id: 'gcode', label: t('export.gcode'), extension: 'gcode', mime: 'text/plain', write: async () => { const r = make(); if (!r.ok) throw new Error(r.message); return programData(); } });
  if (host && typeof host.start === 'function') { try { host.start(app); } catch (e) { api.log('host start failed', e); /* i18n-ignore */ } }
  api.onDeactivate(() => { pane = null; try { styleEl.remove(); } catch { /* no page */ } });
  window.ccCarving = { state: S, result: R, make, download, render, host };   // for the tests and the console
  api.log('Router carving ready');   // i18n-ignore (developer log)
}
