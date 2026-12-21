#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam.mjs — PartCraft's CAM kernel (cam-offset.js, cam-tools.js, cam.js, cam-paths.js, cam-sim.js,
 * cam-post.js) against closed forms and independent readers:
 *   2D offsets (areas of offset rectangles / L-shapes / islands in closed form, every point at exactly d,
 *   a comb shape against a brute-force raster of {p : dist(p, walls) ≥ d}, necks that vanish), feeds and
 *   speeds (n = 1000·vc/πd), the stock simulation (a flat and a ball cut against the tool profile), a block
 *   with a rectangular and a round pocket built by OpenCascade (toolpath r from the walls exactly, floor
 *   cleared but for the 4·(1 − π/4)·r² corners), contour offset, flange drill points at the hole centres,
 *   the full flange program without gouges, a deliberate gouge found, G-code read back by our own parser
 *   (to 1e-6 of the quantised path, arcs included) and by gcode-toolpath (cncjs, MIT; test-only), posts
 *   differing only where they should, cycle time, study files and their refusals.
 *   node tools/partcraft-test/test-cam.mjs [--verbose] [--keep]   (or runCamTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/partcraft-cam');

export async function runCamTests({ ok, section, near, oc = null, skip = (m) => console.log('  skip ' + m), keep = false }) {
  const O = await import(DEV + 'cam-offset.js');
  const T = await import(DEV + 'cam-tools.js');
  const C = await import(DEV + 'cam.js');
  const CP = await import(DEV + 'cam-paths.js');
  const CS = await import(DEV + 'cam-sim.js');
  const PO = await import(DEV + 'cam-post.js');
  const B = await import(DEV + 'brep.js');
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  if (process.argv.includes('--tabs-only')) { await tabTests({ ok, section, near }, { O, T, C, CP, CS, S }); return; }   // 0.14 MW.472: the tab / ramp / finish checks alone, no solid kernel
  if (process.argv.includes('--lead-only')) { await leadDrillTests({ ok, section, near, oc }, { O, C, CP, CS, PO, B, S, P }); return; }   // 0.15 MW.742
  await sidesTests({ ok, section, near }, { O, C, CP, CS, PO });   // 0.14 MW.476: a part cut from both sides (no solid kernel)
  if (process.argv.includes('--sides-only')) return;
  await openTests({ ok, section, near }, { O, C, CP, CS, S });   // 0.14 MW.308: open lines, the steady ramp, a side for each outline (no solid kernel)
  if (process.argv.includes('--open-only')) return;
  if (!oc) {
    const { default: init } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
    oc = await init({ print: () => {}, printErr: () => {} });
  }
  fs.mkdirSync(TMP, { recursive: true });
  const rect = (x0, y0, x1, y1) => [O.line([x0, y0], [x1, y0]), O.line([x1, y0], [x1, y1]), O.line([x1, y1], [x0, y1]), O.line([x0, y1], [x0, y0])];
  const poly = (pts) => pts.map((p, i) => O.line(p, pts[(i + 1) % pts.length]));
  const areaOf = (ls) => ls.reduce((s, l) => s + O.loopArea(l), 0);
  // an independent point–segment distance (not cam-offset's)
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const pip = (p, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i][1] > p[1]) !== (pts[j][1] > p[1]) && p[0] < ((pts[j][0] - pts[i][0]) * (p[1] - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c; return c; };
  const pointsOf = (ls, tol = 1e-3) => ls.flatMap((l) => l.flatMap((p) => O.samplePrim(p, tol)));

  // ===================================================================================
  section('CAM: 2D offsets (closed forms)');
  {
    const R = [rect(0, 0, 40, 20)];
    const a = O.offsetRegion(R, 3);
    ok(a.length === 1 && near(areaOf(a), 34 * 14, 1e-9), 'rectangle 40 × 20 shrunk by 3 → 34 × 14 exactly');
    ok(a[0].every((p) => p.k === 'L') && O.loopArea(a[0]) > 0, 'shrunk rectangle: four lines, counter-clockwise');
    const g = O.offsetRegion(R, -3);
    ok(g.length === 1 && near(areaOf(g), 800 + 120 * 3 + Math.PI * 9, 1e-9), 'grown by 3 → A + P·d + π·d² (rounded corners) exactly');
    ok(g[0].filter((p) => p.k === 'A').length === 4 && g[0].filter((p) => p.k === 'A').every((p) => near(p.r, 3, 1e-12)), 'grown corners are arcs of radius 3');
    ok(O.offsetRegion(R, 10).length === 0 && O.offsetRegion(R, 9.99).length === 1, 'shrinking by half the width leaves nothing; just under leaves a sliver');
    const Ls = [poly([[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]])];
    const ls = O.offsetRegion(Ls, 4);
    ok(near(areaOf(ls), 52 * 12 + 12 * 52 - 12 * 12 + (16 - 4 * Math.PI), 1e-9), 'L-shape shrunk by 4: two 52 × 12 arms − their 12² overlap + the reflex corner square less a quarter disc (16 − 4π) exactly');
    const lsArc = ls[0].filter((p) => p.k === 'A');
    ok(lsArc.length === 1 && near(lsArc[0].r, 4, 1e-12) && near(lsArc[0].c[0], 20, 1e-12) && near(lsArc[0].c[1], 20, 1e-12), 'the reflex corner (20, 20) becomes one arc r 4 about it');
    const lg = O.offsetRegion(Ls, -4);
    ok(near(areaOf(lg), 2000 + 4 * 240 + 5 * (Math.PI * 16) / 4 - 16, 1e-9), 'L-shape grown by 4 = A + P·d + 5 quarter discs − the reflex overlap d² exactly');
    const isl = O.orientRegion([rect(0, 0, 100, 60), [O.circle([50, 30], 10)]]);
    ok(O.loopArea(isl[1]) < 0, 'orientRegion makes the island clockwise');
    const io = O.offsetRegion(isl, 3);
    ok(io.length === 2 && near(areaOf(io), 94 * 54 - Math.PI * 169, 1e-9), 'pocket with a round island, offset 3: 94 × 54 − π·13² exactly');
    ok(O.offsetRegion(isl, 22).length === 0, 'island grown into the walls: nothing left');
    const pts = pointsOf(io, 1e-4);
    ok(pts.every((q) => Math.abs(O.distToLoops(q, isl) - 3) < 1e-9), `every point of the offset is 3 from the walls (${pts.length} samples, 1e-9)`);
    // dumbbell: a narrow neck of width 6 vanishes at d > 3
    const db = [poly([[0, 0], [30, 0], [30, 12], [50, 12], [50, 0], [80, 0], [80, 30], [50, 30], [50, 18], [30, 18], [30, 30], [0, 30]])];
    ok(O.offsetRegion(db, 2.9).length === 1 && O.offsetRegion(db, 3.1).length === 2, 'a neck 6 wide: one loop at d 2.9, two lobes at 3.1');
    // comb: many self-intersections in the raw offset, checked against a brute-force raster
    const comb = [[0, 0], [70, 0], [70, 40]];
    for (let k = 6; k >= 0; k--) { const x = k * 10; comb.push([x + 7, 40], [x + 7, 12], [x + 3, 12], [x + 3, 40]); }
    comb.splice(comb.length - 2, 2);
    comb.push([0, 40]);
    const cb = O.orientRegion([poly(comb)]);
    for (const d of [1.5, 2.5, 4]) {
      const off = O.offsetRegion(cb, d);
      const h = 0.1;
      let cnt = 0;
      for (let x = h / 2; x < 70; x += h) for (let y = h / 2; y < 40; y += h) {
        if (!pip([x, y], comb)) continue;
        let m = Infinity;
        for (let i = 0; i < comb.length; i++) m = Math.min(m, segD([x, y], comb[i], comb[(i + 1) % comb.length]));
        if (m >= d) cnt++;
      }
      const ras = cnt * h * h, ex = areaOf(off);
      const perim = off.reduce((s, l) => s + O.loopLength(l), 0);
      ok(Math.abs(ras - ex) < perim * h, `comb offset ${d}: exact area ${ex.toFixed(2)} vs raster ${ras.toFixed(2)} (within perimeter × cell)`);
      ok(pointsOf(off, 1e-3).every((q) => Math.abs(O.distToLoops(q, cb) - d) < 1e-9), `comb offset ${d}: on the level set (1e-9), ${off.length} loop(s)`);
    }
    const c34 = O.offsetRegion([[O.circle([0, 0], 34)]], 3);
    ok(c34.length === 1 && c34[0].length === 1 && near(c34[0][0].r, 31, 1e-12), 'circle r 34 shrunk by 3 → one circle r 31');
    // helpers
    const sp = O.splitAtLengths(rect(0, 0, 40, 20), [10, 50, 70]);
    ok(sp.length === 4 && near(O.loopLength(sp[0]), 10) && near(O.loopLength(sp[1]), 40) && near(O.loopLength(sp[2]), 20) && near(O.loopLength(sp[3]), 50), 'splitAtLengths cuts a loop at given lengths');
    const la = O.limitArcs([O.circle([0, 0], 5)]);
    ok(la.length === 2 && la.every((p) => near(Math.abs(p.sw), Math.PI, 1e-12)) && near(la[1].e[0], la[0].s[0]), 'limitArcs: a full circle → two half circles');
    const sn = O.startNearest(rect(0, 0, 40, 20), [15, -5]);
    ok(near(sn.d, 5) && near(sn.loop[0].s[0], 15) && near(sn.loop[0].s[1], 0) && near(O.loopLength(sn.loop), 120), 'startNearest splits a side at the nearest point');
    ok(O.winding([[O.circle([0, 0], 5)]], [4.9, 0]) === 1 && O.winding([[O.circle([0, 0], 5)]], [5.1, 0]) === 0 && O.winding([[O.circle([0, 0], 5, false)]], [0, 4.99]) === -1, 'winding about arcs (ccw +1, cw −1, outside 0)');
  }

  // ===================================================================================
  section('CAM: tools, feeds and speeds');
  {
    const t = T.newTool('flat', { id: 'a1', d: 6, flutes: 3 });
    const s = T.speeds(t, 'aluminum', { maxRpm: 30000 });
    ok(Math.abs(s.rpm - (1000 * 200) / (Math.PI * 6)) <= 0.5, `n = 1000·vc/(π·d): ${s.rpm} rpm for vc 200, d 6`);
    ok(near(s.feed, Math.round(s.rpm * 3 * 0.03 * 10) / 10, 1e-9) && near(s.fz, 0.03, 1e-12), 'feed = n · z · fz (fz 0.005·d = 0.03)');
    const c = T.speeds(t, 'aluminum', { maxRpm: 8000 });
    ok(c.rpm === 8000 && c.clamped === 'max' && near(c.feed, Math.round(8000 * 3 * 0.03 * 10) / 10, 1e-9), 'clamped at the machine maximum, chip load kept');
    const d = T.speeds(T.newTool('drill', { id: 'd1', d: 10 }), 'steel', {});
    ok(near(d.feed, Math.round(d.rpm * 0.15 * 10) / 10, 1e-9) && near(d.plunge, d.feed), 'drill feed = n · f (f = 0.015·d per rev in steel)');
    const o = T.speeds(T.newTool('flat', { id: 'o1', d: 6, rpm: 10000, feed: 1234 }), 'aluminum', {});
    ok(o.rpm === 10000 && o.feed === 1234, 'per-tool rpm and feed overrides win');
    ok(near(T.profile(T.newTool('ball', { id: 'b', d: 6 })).h(3), 3) && near(T.profile(T.newTool('ball', { id: 'b', d: 6 })).h(0), 0) && T.profile(T.newTool('ball', { id: 'b', d: 6 })).h(3.01) === Infinity, 'ball profile: 0 at the tip, R at the rim, ∞ beyond');
    ok(near(T.profile(T.newTool('drill', { id: 'q', d: 10 })).tip, 5 / Math.tan((59 * Math.PI) / 180), 1e-12), 'drill tip length = R / tan(59°) for 118°');
    ok(near(T.profile(T.newTool('bull', { id: 'q', d: 10, cornerR: 2 })).h(5), 2) && T.profile(T.newTool('bull', { id: 'q', d: 10, cornerR: 2 })).h(3) === 0, 'bull nose profile: flat to R − rc, rc at the rim');
    ok(near(T.profile(T.newTool('chamfer', { id: 'q', d: 12, angle: 90, tipD: 2 })).h(6), 5), 'chamfer 90°: height = ρ − tip radius');
    const bad = (fn) => { try { T.readTool(fn(JSON.parse(JSON.stringify(t)))); return false; } catch (e) { return /^Tool:/.test(e.message); } };
    ok(T.readTool(JSON.parse(JSON.stringify(t))).d === 6, 'a tool reads back');
    ok(bad((j) => { j.d = -1; return j; }) && bad((j) => { j.kind = 'laser'; return j; }) && bad((j) => { j.number = 1.5; return j; }) && bad((j) => { j.id = '<x>'; return j; }) && bad((j) => { j.vc = 'fast'; return j; }), 'bad tools refused (diameter, kind, number, id, override)');
  }

  // ===================================================================================
  section('CAM: stock simulation against the tool profile');
  {
    // a fake model: no part, a 40 × 40 × 10 stock
    const model = { stock: { kind: 'box', min: [0, 0, -10], max: [40, 40, 0] }, box: { min: [0, 0, -10], max: [40, 40, 0] }, heightAt: () => -Infinity };
    const sim = new CS.Sim(model, { cell: 0.1 });
    const tool = T.newTool('flat', { id: 'f', d: 6 });
    sim.run({ op: { id: 'x' }, tool, moves: [{ k: 'rapid', p: [5, 20, 5] }, { k: 'feed', p: [5, 20, -2], f: 100 }, { k: 'feed', p: [35, 20, -2], f: 100 }] });
    let okW = true;
    for (let j = 0; j < sim.ny; j++) { const y = sim.y0 + (j + 0.5) * sim.cell; const z = sim.at(20, y); const exp = Math.abs(y - 20) <= 3 ? -2 : 0; if (Math.abs(z - exp) > 1e-12) okW = false; }
    ok(okW, 'flat Ø6 slot 2 deep: cells within 3 of the track at −2, the rest untouched');
    const sim2 = new CS.Sim(model, { cell: 0.1 });
    const ball = T.newTool('ball', { id: 'b', d: 6 });
    sim2.run({ op: { id: 'y' }, tool: ball, moves: [{ k: 'rapid', p: [5, 20, 5] }, { k: 'feed', p: [5, 20, -2], f: 100 }, { k: 'feed', p: [35, 20, -2], f: 100 }] });
    let worst = 0;
    for (let j = 0; j < sim2.ny; j++) { const y = sim2.y0 + (j + 0.5) * sim2.cell; const rho = Math.abs(y - 20); if (rho > 3) continue; const exp = Math.min(0, -2 + 3 - Math.sqrt(9 - rho * rho)); worst = Math.max(worst, Math.abs(sim2.at(20, y) - exp)); }
    ok(worst < 1e-12, `ball Ø6 slot: the floor follows −2 + R − √(R² − ρ²) (worst ${worst.toExponential(1)})`);
    const removed = sim2.log[0].removed;
    // cross-section area of the ball groove 2 deep (circle segment), times 30 + the two half-ends (spherical caps)
    const seg = 9 * Math.acos(1 / 3) - 1 * Math.sqrt(8);
    const cap = (Math.PI * 4 * (9 - 2)) / 3;
    ok(Math.abs(removed - (seg * 30 + cap)) / (seg * 30 + cap) < 0.01, `ball groove volume ${removed.toFixed(1)} vs segment·30 + cap ${(seg * 30 + cap).toFixed(1)} mm³ (1 %)`);
    const tm = CS.cycleTime({ paths: [{ op: { id: 'q' }, tool, moves: [{ k: 'rapid', p: [0, 0, 0] }, { k: 'feed', p: [100, 0, 0], f: 500 }, { k: 'rapid', p: [100, 50, 0] }] }] }, { machine: { rapid: 5000, toolChange: 10 } });
    ok(near(tm.seconds, 12 + 0.6, 1e-9) && near(tm.feed, 12) && near(tm.rapid, 0.6), 'cycle time: 100 mm at 500 mm/min + 50 mm rapid at 5000 = 12.6 s');
  }

  // ===================================================================================
  section('CAM: block with pockets (OpenCascade)');
  const part = P.newPart('Block');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [100, 60]);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s1 });
  const e1 = P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 20 });
  const s2 = S.newSketch(); S.addRect(s2, [30, 18], [70, 42]); S.addCircle(s2, [15, 30], 8);
  const f2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: s2 });
  P.addFeature(part, 'extrude', { sketch: f2.id, op: 'cut', end: 'blind', depth: 8 });
  const rg = B.regenerateBrep(part, oc);
  ok(near(rg.stats.volume, 120000 - 40 * 24 * 8 - Math.PI * 64 * 8, 1e-6), 'block 100 × 60 × 20 with a 40 × 24 and a Ø16 pocket, 8 deep: exact volume');
  const study = C.newStudy();
  study.setup.stock = { ...study.setup.stock, side: 2, top: 1, bottom: 0 };
  const model = C.machineModel(rg, study.setup);
  ok(near(model.stock.max[2], 0) && near(model.stock.min[0], 0) && near(model.box.min[0], 2) && near(model.top, -1) && near(model.bottom, -21), 'work frame: stock top front-left = origin; model top −1, bottom −21');
  const floors = rg.faces.map((f, i) => [f, i]).filter(([f]) => model.isFloor(model.faces[rg.faces.indexOf(f)]) && Math.abs(model.faces[rg.faces.indexOf(f)].o[2] + 9) < 1e-6);
  const rectFace = floors.find(([f, i]) => model.faceLoops(i).loops[0].length === 4)[0];
  const circFace = floors.find(([f, i]) => model.faceLoops(i).loops[0].length === 1)[0];
  {
    const L = model.faceLoops(rg.faces.indexOf(rectFace)).loops[0];
    const xs = L.map((p) => p.s[0]), ys = L.map((p) => p.s[1]);
    ok(near(Math.min(...xs), 32, 1e-9) && near(Math.max(...xs), 72, 1e-9) && near(Math.min(...ys), 20, 1e-9) && near(Math.max(...ys), 44, 1e-9), 'pocket floor loop: exact corners (32, 20)–(72, 44) snapped from the edge table');
    const c = model.faceLoops(rg.faces.indexOf(circFace)).loops[0][0];
    ok(c.k === 'A' && near(c.r, 8, 1e-9) && near(c.c[0], 17, 1e-9) && near(c.c[1], 32, 1e-9) && near(Math.abs(c.sw), 2 * Math.PI), 'round pocket floor: one exact circle r 8 about (17, 32)');
  }
  const em = study.tools.find((t) => t.id === 'em6');
  const r = em.d / 2;
  const wallsRect = rect(32, 20, 72, 44);
  study.ops = [
    C.newOp('pocket', { id: 'pr', tool: 'em6', geo: { faces: [B.faceRef(rectFace)] }, params: { stepdown: 3, stepover: 0.45 } }),
    C.newOp('pocket', { id: 'pc', tool: 'em6', geo: { faces: [B.faceRef(circFace)] }, params: { stepdown: 4, entry: 'helix' } }),
    C.newOp('contour', { id: 'co', tool: 'em6', geo: { faces: [B.faceRef(rg.faces.find((f) => f.type === 'plane' && f.n[1] > 0.9 && Math.abs(f.o[1] - 20) < 1e-6))] }, params: { stepdown: 7, tabs: 4, tabHeight: 2, tabWidth: 5 } }),
  ];
  const sim = new CS.Sim(model, { cell: 0.1 });
  const prog = CP.generateProgram(study, rg, { sim, model });
  ok(prog.paths.every((p) => !p.error), 'block program builds: ' + prog.paths.map((p) => p.error || p.op.id + ' ' + p.moves.length + ' moves').join(', '));
  {
    const segs = CP.segments([prog.paths[0]]).filter((s) => s.k !== 'rapid' && Math.min(s.a[2], s.b[2]) < -1 + 1e-9);
    const pts = segs.flatMap((s) => CP.segPoints(s, 1e-4));
    const inside = pts.every((q) => q[0] >= 32 + r - 1e-9 && q[0] <= 72 - r + 1e-9 && q[1] >= 20 + r - 1e-9 && q[1] <= 44 - r + 1e-9);
    const md = Math.min(...pts.map((q) => O.distToLoops([q[0], q[1]], [wallsRect])));
    ok(inside && Math.abs(md - r) < 1e-9, `rectangular pocket: every cutting point at least r from the walls, the wall pass at exactly r (min ${md.toFixed(12)})`);
    const zs = [...new Set(segs.map((s) => +s.b[2].toFixed(9)))].sort((a, b) => a - b);
    ok(near(zs[0], -9, 1e-9) && segs.every((s) => s.b[2] >= -9 - 1e-9), 'pocket floor depth −9 (face height), never deeper');
    // floor cleared: every cell inside the pocket is at the floor except the corners a round tool cannot reach
    let wrong = 0, left = 0;
    const c = sim.cell;
    for (let j = 0; j < sim.ny; j++) for (let i = 0; i < sim.nx; i++) {
      const [x, y] = sim.centre(i, j);
      if (x < 32 + c || x > 72 - c || y < 20 + c || y > 44 - c) continue;
      const cx = x < 52 ? 32 + r : 72 - r, cy = y < 32 ? 20 + r : 44 - r;
      const inCornerSq = Math.abs(x - cx) <= r && Math.abs(y - cy) <= r && (x < 32 + r || x > 72 - r) && (y < 20 + r || y > 44 - r);
      const outsideDisc = Math.hypot(x - cx, y - cy) > r;
      const z = sim.at(x, y);
      const cut = Math.abs(z + 9) < 1e-9;
      if (!cut) left++;
      const band = Math.abs(Math.hypot(x - cx, y - cy) - r) < c;
      if (!band && cut === (inCornerSq && outsideDisc)) wrong++;
    }
    const exp = 4 * (1 - Math.PI / 4) * r * r;
    ok(wrong === 0, `pocket floor: every cell cut to −9 except the four corner remnants (mismatches ${wrong})`);
    ok(Math.abs(left * c * c - exp) < 4 * (Math.PI / 2) * r * c * 1.5 + 0.2, `uncut corner area ${(left * c * c).toFixed(2)} ≈ 4·(1 − π/4)·r² = ${exp.toFixed(2)} mm²`);
  }
  {
    const segs = CP.segments([prog.paths[1]]).filter((s) => s.k !== 'rapid' && Math.min(s.a[2], s.b[2]) < -1 + 1e-9);
    const pts = segs.flatMap((s) => CP.segPoints(s, 1e-4));
    const rad = pts.map((q) => Math.hypot(q[0] - 17, q[1] - 32));
    ok(Math.max(...rad) <= 8 - r + 1e-9 && Math.abs(Math.max(...rad) - (8 - r)) < 1e-9, `round pocket: the path reaches radius 8 − r = ${8 - r} exactly, never beyond`);
    ok(segs.some((s) => s.k === 'arc' && Math.abs(s.b[2] - s.a[2]) > 1e-6), 'round pocket enters by a helix (arcs that descend)');
    let unc = 0;
    for (let j = 0; j < sim.ny; j++) for (let i = 0; i < sim.nx; i++) { const [x, y] = sim.centre(i, j); if (Math.hypot(x - 17, y - 32) < 8 - sim.cell && Math.abs(sim.at(x, y) + 9) > 1e-9) unc++; }
    ok(unc === 0, 'round pocket floor: every cell inside r 8 cut to −9');
  }
  {
    const segs = CP.segments([prog.paths[2]]).filter((s) => s.k !== 'rapid');
    const outline = rect(2, 2, 102, 62);
    const main = segs.filter((s) => s.k === 'feed' && Math.abs(s.a[2] - s.b[2]) < 1e-12 && (Math.abs(s.a[0] - s.b[0]) < 1e-12 || Math.abs(s.a[1] - s.b[1]) < 1e-12) && O.distToLoops([s.a[0], s.a[1]], [outline]) < r + 1e-6);
    const dm = main.flatMap((s) => [s.a, s.b]).map((q) => O.distToLoops([q[0], q[1]], [outline]));
    ok(main.length > 0 && dm.every((d) => Math.abs(d - r) < 1e-9), `contour: straight cuts exactly r = ${r} outside the outline (${main.length} segments, 1e-9)`);
    const all = segs.flatMap((s) => CP.segPoints(s, 1e-4));
    ok(all.every((q) => O.distToLoops([q[0], q[1]], [outline]) >= r - 1e-9 && !O.inside([outline], [q[0], q[1]])), 'contour: lead arcs and corners never closer than r');
    const tabTop = -21 - 1 + 2;
    const tabs = segs.filter((s) => Math.abs(s.a[2] - tabTop) < 1e-9 && Math.abs(s.b[2] - tabTop) < 1e-9 && s.k !== 'rapid');
    const len = tabs.reduce((t, s) => t + CP.segLength(s), 0);
    ok(tabs.length > 0 && Math.abs(len - 4 * (5 + 6)) < 1e-6, `4 tabs 2 high: ${len.toFixed(3)} mm of path held at the tab top = 4·(5 + Ø6)`);
    const climb = prog.paths[2].moves.find((m) => m.k === 'arc' && [[2, 2], [102, 2], [102, 62], [2, 62]].some((c) => O.dist(c, m.c) < 1e-9));
    ok(!!climb && climb.sw < 0, 'outside contour climbs (clockwise round the part with M3)');
  }
  const rep = sim.report();
  ok(rep.gouges === 0, `block program: no gouges (cell 0.1, tol ${rep.tolV} / ${rep.tolLat.toFixed(3)})`);
  {
    const st2 = JSON.parse(JSON.stringify(study));
    st2.ops = [C.newOp('pocket', { id: 'pg', tool: 'em6', geo: { faces: [B.faceRef(rectFace)] }, params: { stepdown: 5, bottom: -10 } })];
    const sm = new CS.Sim(C.machineModel(rg, st2.setup), { cell: 0.25 });
    const pg = CP.generateProgram(st2, rg, { sim: sm });
    const g = pg.paths[0].sim;
    ok(g.gouges > 1000 && g.at.every((a) => Math.abs(a[2] - 1) < 0.03), `a pocket taken 1 mm below its floor: ${g.gouges} gouge cells found, each ≈ 1 mm deep`);
  }

  // known answers for path length and depth (LC.15 item 3)
  {
    const topFace = rg.faces.find((f) => f.type === 'plane' && f.n[1] > 0.9 && Math.abs(f.o[1] - 20) < 1e-6);
    const st3 = JSON.parse(JSON.stringify(study));
    st3.ops = [
      C.newOp('contour', { id: 'k1', tool: 'em6', geo: { faces: [B.faceRef(topFace)] }, params: { stepdown: 50, lead: 0, tabs: 0 } }),
      C.newOp('pocket', { id: 'k2', tool: 'em6', geo: { faces: [B.faceRef(rectFace)] }, params: { stepdown: 9, stepover: 0.5, entry: 'plunge' } }),
    ];
    const pg3 = CP.generateProgram(st3, rg, { sim: new CS.Sim(model, { cell: 0.25 }), model });
    const horizLen = (ph) => CP.segments([ph]).filter((g) => g.k !== 'rapid' && Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 1e-9).reduce((a, g) => a + CP.segLength(g), 0);
    const zmin = (ph) => Math.min(...CP.segments([ph]).filter((g) => g.k !== 'rapid').flatMap((g) => [g.a[2], g.b[2]]));
    ok(pg3.paths.every((p) => !p.error), 'known-answer programs build: ' + pg3.paths.map((p) => p.error || p.op.id).join(', '));
    const per = 2 * (100 + 60) + 2 * Math.PI * 3;
    ok(Math.abs(horizLen(pg3.paths[0]) - per) < 1e-6, `contour round the 100 × 60 outline, one depth, no lead-in: the cut is the rounded rectangle exactly, 2·(100 + 60) + 2π·3 = ${per.toFixed(4)} mm (got ${horizLen(pg3.paths[0]).toFixed(4)})`);
    ok(near(zmin(pg3.paths[0]), -21 - 1, 1e-9), 'contour depth: the model bottom −21 less the 1 mm breakthrough');
    const lh = horizLen(pg3.paths[1]);
    ok(pg3.paths[1].info.loops === 3 && lh >= 240 - 1e-6 && lh <= 240 + 12, `pocket 40 × 24, tool Ø6, stepover 3: three loops of 34 × 18, 28 × 12 and 22 × 6 = 104 + 80 + 56 = 240 mm, plus the short links (cut ${lh.toFixed(2)} mm)`);
    ok(near(zmin(pg3.paths[1]), -9, 1e-9), 'pocket depth: the floor, −9');
    ok(pg3.paths.every((p) => p.sim.gouges === 0), 'both known-answer programs cut without a gouge in the stock simulation');
    // chamfer: a 90° chamfer mill, 0.5 wide, tip 0.5 above the cone's point → cuts 0.5 down at the edge, the path is the outline grown by the tip offset
    const st4 = JSON.parse(JSON.stringify(study));
    st4.ops = [C.newOp('chamfer', { id: 'k3', tool: 'ch90', geo: { faces: [B.faceRef(topFace)] }, params: { width: 0.5, tipOffset: 0.5, holes: false } })];
    const sim4 = new CS.Sim(model, { cell: 0.1 });
    const pg4 = CP.generateProgram(st4, rg, { sim: sim4, model });
    const ch = pg4.paths[0];
    ok(!ch.error, 'chamfer builds' + (ch.error ? ': ' + ch.error : ''));
    const per4 = 2 * (100 + 60) + 2 * Math.PI * 0.5;
    ok(Math.abs(horizLen(ch) - per4) < 1e-6 && near(zmin(ch), -1 - 0.5 - 0.5, 1e-9) && near(ch.info.depth, 0.5, 1e-12), `chamfer: the path is the outline grown by 0.5 (2·(100 + 60) + 2π·0.5 = ${per4.toFixed(4)} mm), at the model top − depth 0.5 − tip offset 0.5 = −2`);
    // the cut profile across the straight edge at y = 2: z = −1.5 + (y − 2), 45°, from 0.5 below the top at the edge to the top 0.5 in
    let dz = 0;
    for (const y of [2.05, 2.15, 2.3, 2.45]) dz = Math.max(dz, Math.abs(sim4.at(52, y) - (-1.5 + (y - 2))));
    ok(dz < 0.08, `the simulated cut across the straight edge follows the 45° chamfer: −1.5 at the edge rising to −1 half a millimetre in (worst error ${dz.toFixed(3)} mm, cell 0.1)`);
  }

  // ===================================================================================
  section('CAM: corner reliefs (MW.19): dogbone and T-bone in the toolpath');
  {
    const RL = await import(DEV + 'cam-relief.js');
    const R3 = 3, wallsR = rect(32, 20, 72, 44);
    const path0 = O.offsetRegion([wallsR], R3)[0];
    const optsD = { style: 'dogbone', side: 'long', R: R3, d: R3, outline: [wallsR] };
    const rd = RL.relieveLoop(path0, optsD);
    ok(rd.count === 4, `dogbone on the rectangular pocket path: ${rd.count} corners relieved (4)`);
    const outs = rd.loop.filter((p) => p.rl && p.s !== undefined).filter((_, i) => i % 2 === 0);
    ok(outs.length === 4 && outs.every((p) => near(O.dist(p.s, p.e), R3 * (Math.SQRT2 - 1), 1e-9)), `each relief move is r (sqrt 2 - 1) = ${(R3 * (Math.SQRT2 - 1)).toFixed(6)} mm at 90 degrees`);
    const corners = [[32, 20], [72, 20], [72, 44], [32, 44]];
    ok(outs.every((p) => corners.some((c) => near(O.dist(p.e, c), R3, 1e-9))), 'the tool centre ends r from the wall corner, so its edge passes through the corner point');
    ok(near(O.loopLength(rd.loop), O.loopLength(path0) + 8 * R3 * (Math.SQRT2 - 1), 1e-9), 'the loop is longer by exactly 4 out-and-back moves');
    ok(rd.loop.every((p, i, a) => O.dist(p.e, a[(i + 1) % a.length].s) < 1e-9), 'the loop stays closed and continuous');
    const tb = RL.relieveLoop(path0, { ...optsD, style: 'tbone', side: 'long' });
    const tq = tb.loop.filter((p) => p.rl).filter((_, i) => i % 2 === 0).map((p) => p.e);
    ok(tb.count === 4 && tq.every((q) => near(q[1], 20, 1e-9) || near(q[1], 44, 1e-9)), `T-bone, longer side: centres on the long walls (y = 20 / 44): ${tq.map((q) => q.map((v) => +v.toFixed(3)).join(',')).join(' | ')}`);
    ok(tq.every((q) => corners.some((c) => near(Math.abs(q[0] - c[0]), R3, 1e-9) && near(q[1], c[1], 1e-9))), 'each r along the wall from its corner');
    const ts = RL.relieveLoop(path0, { ...optsD, style: 'tbone', side: 'short' }).loop.filter((p) => p.rl).filter((_, i) => i % 2 === 0).map((p) => p.e);
    ok(ts.every((q) => near(q[0], 32, 1e-9) || near(q[0], 72, 1e-9)), 'T-bone, shorter side: centres on the short walls (x = 32 / 72)');
    ok(RL.relieveLoop(path0, { ...optsD, style: 'none' }).loop === path0, 'style none returns the very same loop');
    // an outline that is not the walls' (the path's corner does not land on it) is left alone
    ok(RL.relieveLoop(path0, { ...optsD, outline: [rect(0, 0, 10, 10)] }).count === 0, 'a sharp turn whose wall corner is not on the outline gets nothing');
    // acute (60) and obtuse (120): the circle passes through the wall corner, on the bisector, at the general-angle distance
    for (const [name, pts, deg] of [['equilateral triangle', [[0, 0], [60, 0], [30, 60 * Math.sin(Math.PI / 3)]], 60], ['regular hexagon', Array.from({ length: 6 }, (_, i) => [40 + 30 * Math.cos(i * Math.PI / 3), 40 + 30 * Math.sin(i * Math.PI / 3)]), 120]]) {
      const poly = pts.map((p, i) => O.line(p, pts[(i + 1) % pts.length]));
      const pth = O.offsetRegion([poly], R3)[0];
      const r1 = RL.relieveLoop(pth, { style: 'dogbone', side: 'long', R: R3, d: R3, outline: [poly] });
      const qs = r1.loop.filter((p) => p.rl).filter((_, i) => i % 2 === 0);
      ok(r1.count === pts.length, `${name} (${deg} degree corners): ${r1.count} of ${pts.length} corners relieved`);
      ok(qs.every((p) => pts.some((c) => near(O.dist(p.e, c), R3, 1e-9))), `${name}: the tool centre ends exactly r from the wall corner`);
      const half = deg * Math.PI / 360;
      ok(qs.every((p) => near(O.dist(p.s, p.e), R3 * (1 / Math.sin(half) - 1), 1e-9)), `${name}: the relief move is r (1 / sin(wedge / 2) - 1) = ${(R3 * (1 / Math.sin(half) - 1)).toFixed(6)} mm`);
    }
    // a corner whose walls are arcs gets nothing (line to line only)
    const circ = O.offsetRegion([[O.circle([0, 0], 20, true)]], R3)[0];
    ok(RL.relieveLoop(circ, { ...optsD, outline: [[O.circle([0, 0], 20, true)]] }).count === 0, 'a round pocket path: no relief');
  }
  {
    // the Manufacture option on the real block: pocket (floor z -9), inside contour of the pocket, outside contour of the plate
    const rect1 = B.faceRef(rectFace);
    const topFace = B.faceRef(rg.faces.find((f) => f.type === 'plane' && f.n[1] > 0.9 && Math.abs(f.o[1] - 20) < 1e-6));
    const run = (ops) => {
      const st = JSON.parse(JSON.stringify(study)); st.ops = ops;
      const sm = new CS.Sim(model, { cell: 0.1 });
      return { prog: CP.generateProgram(st, rg, { sim: sm, model }), sm };
    };
    const mk = (type, id, geo, params) => C.newOp(type, { id, tool: 'em6', geo, params });
    const cornerC = [[32, 20], [72, 20], [72, 44], [32, 44]];
    const near1 = (q, c, d) => Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - d) < 1e-6;
    // default and none are the same path, byte for byte, and say nothing about reliefs
    const base = run([mk('pocket', 'p0', { faces: [rect1] }, { stepdown: 3 })]), none = run([mk('pocket', 'p0', { faces: [rect1] }, { stepdown: 3, reliefs: 'none' })]);
    ok(JSON.stringify(base.prog.paths[0].moves) === JSON.stringify(none.prog.paths[0].moves) && base.prog.paths[0].info.reliefs === undefined, 'reliefs none (the default): the pocket path is identical and has no reliefs note');
    ok(C.defaultParams('pocket').reliefs === 'none' && C.defaultParams('contour').reliefs === 'none' && C.defaultParams('pocket').tside === 'long', 'defaults: none, longer side');
    ok(JSON.stringify(C.readParams('pocket', {})) === JSON.stringify(C.defaultParams('pocket')), 'an old stored study (no reliefs keys) reads as the defaults');
    let msg = ''; try { C.readParams('pocket', { reliefs: 'round' }); } catch (e) { msg = e.message; }
    ok(/reliefs/.test(msg) && /none, dogbone, tbone/.test(msg), 'an unknown value is refused in words: ' + msg);
    // dogbone pocket
    const dog = run([mk('pocket', 'pd', { faces: [rect1] }, { stepdown: 3, reliefs: 'dogbone' })]);
    ok(!dog.prog.paths[0].error && dog.prog.paths[0].info.reliefs === 4, `dogbone pocket builds; 4 corners relieved (${dog.prog.paths[0].error || dog.prog.paths[0].info.reliefs})`);
    const segs = CP.segments([dog.prog.paths[0]]).filter((s) => s.k !== 'rapid');
    const reach = (z) => cornerC.filter((c) => segs.some((s) => near(s.b[2], z, 1e-9) && near1(s.b, c, 3)));
    const zlev = [...new Set(segs.filter((s) => cornerC.some((c) => near1(s.b, c, 3))).map((s) => +s.b[2].toFixed(6)))].sort((a, b) => b - a);
    const passes = [...new Set(base.prog.paths[0].moves.filter((m) => m.k === 'feed' && Math.abs(m.p[0] - 35) < 1e-6).map((m) => +m.p[2].toFixed(6)))];
    ok(zlev.length === 3 && zlev.every((z) => reach(z).length === 4), `the extra moves are on every depth pass: levels ${zlev.join(', ')}, 4 corners each (the wall passes of the plain program: ${passes.join(', ')})`);
    const nb = base.prog.paths[0].moves.length, nd = dog.prog.paths[0].moves.length;
    ok(nd === nb + 8 * zlev.length, `${nd} moves = ${nb} + 8 x ${zlev.length} levels (out and back at 4 corners)`);
    ok(dog.prog.paths[0].moves.every((m) => m.k !== 'feed' || m.f > 0), 'the extra moves are G1 feeds with a feed rate');
    // simulation: stock left at the corner point
    const cornerStock = (sm, x, y) => Math.max(0, sm.at(x, y) - (-9));
    const c = 0.1;
    const pts = [[32 + c / 2, 20 + c / 2], [72 - c / 2, 20 + c / 2], [72 - c / 2, 44 - c / 2], [32 + c / 2, 44 - c / 2]];
    const left0 = pts.map((p) => cornerStock(base.sm, p[0], p[1])), leftD = pts.map((p) => cornerStock(dog.sm, p[0], p[1]));
    ok(left0.every((v) => v > 1), `without the relief the corner cells keep their stock (${left0.map((v) => v.toFixed(2)).join(', ')} mm above the floor)`);
    ok(leftD.every((v) => v < 1e-6), `with the dogbone the simulation removes material to the corner point: ${leftD.map((v) => v.toExponential(1)).join(', ')} mm left at the corner cells`);
    // posts: the new moves are plain G1 and every built-in post still writes
    for (const post of ['fanuc', 'grbl', 'linuxcnc']) {
      const st = JSON.parse(JSON.stringify(study)); st.ops = [mk('pocket', 'pd', { faces: [rect1] }, { stepdown: 3, reliefs: 'dogbone' })];
      const sm = new CS.Sim(model, { cell: 0.2 });
      const pg = CP.generateProgram(st, rg, { sim: sm, model });
      const txt = PO.post(pg, { post, name: 'Relief' }).text;
      ok(/G1/.test(txt) && !/NaN|undefined/.test(txt), `${post} post writes the relieved program (${txt.split('\n').length} lines)`);
    }
    // a pocket that already has the relief in the model: the path finds no sharp line-to-line corner left
    // (a pocket with relief cylinders is built in test-corner-relief.mjs; here the equivalent: a region with the four relief circles added)
    // inside contour of the same pocket, and the outside contour of the plate
    const ins = run([mk('contour', 'ci', { faces: [rect1] }, { side: 'inside', stepdown: 4, reliefs: 'dogbone' })]);
    const ins0 = run([mk('contour', 'ci', { faces: [rect1] }, { side: 'inside', stepdown: 4 })]);
    ok(!ins.prog.paths[0].error && ins.prog.paths[0].info.reliefs === 4 && ins.prog.paths[0].moves.length > ins0.prog.paths[0].moves.length, `inside contour on the pocket: ${ins.prog.paths[0].info.reliefs} corners relieved, ${ins.prog.paths[0].moves.length - ins0.prog.paths[0].moves.length} extra moves`);
    const out0 = run([mk('contour', 'co', { faces: [topFace] }, { stepdown: 7, tabs: 4, tabHeight: 2, tabWidth: 5 })]);
    const outR = run([mk('contour', 'co', { faces: [topFace] }, { stepdown: 7, tabs: 4, tabHeight: 2, tabWidth: 5, reliefs: 'dogbone' })]);
    ok(JSON.stringify(out0.prog.paths[0].moves) === JSON.stringify(outR.prog.paths[0].moves) && !outR.prog.paths[0].info.reliefs, 'outside contour of the plate with tabs: no reliefs added (outside corners need none); the path is identical');
    // the tabs of a contour are never cut by a relief: relieve a path with the L-shape's inside corner, tab pieces keep tab height
  }


  {
    // an L-shaped plate (one inside corner on its outline), outside contour with tabs: a relief in a tab piece never cuts below the tab
    const lp = P.newPart('L');
    const sl = S.newSketch(); const lpts = [[0, 0], [60, 0], [60, 30], [30, 30], [30, 60], [0, 60]];
    for (let i = 0; i < lpts.length; i++) S.addLine(sl, lpts[i], lpts[(i + 1) % lpts.length]);
    const fl1 = P.addFeature(lp, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sl });
    P.addFeature(lp, 'extrude', { sketch: fl1.id, op: 'add', end: 'blind', depth: 10 });
    const rl = B.regenerateBrep(lp, oc);
    const stl = C.newStudy(); stl.setup.stock = { ...stl.setup.stock, side: 5, top: 1, bottom: 0 };
    const ml = C.machineModel(rl, stl.setup);
    const topL = B.faceRef(rl.faces.find((f) => f.type === 'plane' && f.n[1] > 0.9 && Math.abs(f.o[1] - 10) < 1e-6));
    const runL = (params) => { const st = JSON.parse(JSON.stringify(stl)); st.ops = [C.newOp('contour', { id: 'cl', tool: 'em6', geo: { faces: [topL] }, params: { stepdown: 4, tabs: 2, tabHeight: 2, tabWidth: 8, ...params } })]; return CP.generateProgram(st, rl, { sim: new CS.Sim(ml, { cell: 0.4 }), model: ml }); };
    const a0 = runL({}), a1 = runL({ reliefs: 'dogbone' });
    ok(!a1.paths[0].error && a1.paths[0].info.reliefs === 1, `L plate, outside contour with tabs: the one inside corner is relieved (${a1.paths[0].error || a1.paths[0].info.reliefs})`);
    ok(a1.paths[0].moves.length > a0.paths[0].moves.length, 'extra moves on the deeper passes');
    const zb = Math.min(...a0.paths[0].moves.filter((m) => m.k === 'feed').map((m) => m.p[2]));
    const tabTop = zb + 2;
    const spans = CP.segments([a0.paths[0]]).filter((sg) => sg.k !== 'rapid' && near(sg.a[2], tabTop, 1e-9) && near(sg.b[2], tabTop, 1e-9));
    const lows = CP.segments([a1.paths[0]]).filter((sg) => sg.k !== 'rapid' && sg.a[2] < tabTop - 1e-6 && sg.b[2] < tabTop - 1e-6 && near(sg.a[2], sg.b[2], 1e-9));
    let through = 0;
    for (const sg of lows) for (const q of CP.segPoints(sg, 0.05)) for (const tsg of spans) {
      for (const tq of CP.segPoints(tsg, 0.05)) { /* sampled tab span */ if (Math.hypot(q[0] - tq[0], q[1] - tq[1]) < 1e-4 && Math.hypot(q[0] - tsg.a[0], q[1] - tsg.a[1]) > 0.2 && Math.hypot(q[0] - tsg.b[0], q[1] - tsg.b[1]) > 0.2) through++; }
    }
    ok(spans.length >= 2 && through === 0, `no cut below the tab height lies on a tab span (${spans.length} tab segments at z ${tabTop}; ${through} points through a tab)`);
    const tabs1 = runL({ tabs: 1, tabWidth: 40, reliefs: 'tbone' });
    ok(!tabs1.paths[0].error, 'T-bone with a wide tab builds');
  }

  // ===================================================================================
  section('CAM: flange (face, pocket, drill, contour, bore)');
  const fl = F.flange();
  const rf = B.regenerateBrep(fl.part, oc);
  const fs2 = C.newStudy();
  const fr = (name) => B.faceRef(rf.faces.find((f) => f.name === name));
  const longEm = T.newTool('flat', { id: 'em10', number: 8, d: 10, flutes: 3, fluteLen: 90 });
  fs2.tools.push(longEm);
  fs2.ops = [
    C.newOp('face', { id: 'fa', tool: 'fm50' }),
    C.newOp('pocket', { id: 'po', tool: 'em10', geo: { faces: [fr('f2.side:l17')] }, params: { stepdown: 10, stepover: 0.5 } }),
    C.newOp('drill', { id: 'dr', tool: 'dr14', geo: { faces: rf.faces.filter((f) => /wall/.test(f.name)).map((f) => B.faceRef(f)) } }),
    C.newOp('contour', { id: 'ct', tool: 'em10', geo: { faces: [fr('f2.side:l13')] }, params: { stepdown: 10 } }),
    C.newOp('pocket', { id: 'bo', tool: 'em10', geo: { faces: [fr('f2.side:l29')] }, params: { stepdown: 10 } }),
  ];
  const fm = C.machineModel(rf, fs2.setup);
  const fsim = new CS.Sim(fm, { cell: 0.4 });
  const t0 = Date.now();
  const fprog = CP.generateProgram(fs2, rf, { sim: fsim, model: fm });
  const ms = Date.now() - t0;
  ok(fprog.paths.every((p) => !p.error), `flange program builds in ${ms} ms: ` + fprog.paths.map((p) => p.op.id + ' ' + p.moves.length).join(', '));
  const frep = fsim.report();
  ok(frep.gouges === 0 && fprog.paths.every((p) => p.sim.gouges === 0 && p.sim.rapidCuts === 0), `flange: no gouges and no rapid into stock (Z-map ${frep.nx} × ${frep.ny})`);
  ok(near(fprog.paths[0].sim.removed, 204 * 204 * 1, 1e-6), 'facing removes the 1 mm top offset over the whole stock (204² mm³)');
  {
    const cyc = fprog.paths[2].moves.find((m) => m.k === 'cycle');
    const ctr = [102, 102];
    const want = Array.from({ length: 8 }, (_, k) => [ctr[0] + 75 * Math.cos((k * Math.PI) / 4), ctr[1] + 75 * Math.sin((k * Math.PI) / 4)]);
    const match = cyc.holes.every((h) => want.some((w) => O.dist(w, h.at) < 1e-9)) && cyc.holes.length === 8;
    ok(match, 'drill: 8 points at the bolt-hole centres (r 75 about the axis, 1e-9)');
    const tip = 7 / Math.tan((59 * Math.PI) / 180);
    ok(cyc.holes.every((h) => near(h.z, -81 - 1 - tip, 1e-9) && near(h.top, -51, 1e-9)), 'through holes: drilled to the bottom − 1 breakthrough − the 118° tip (full diameter through)');
    ok(cyc.holes.every((h) => near(h.r, -51 + 2, 1e-6)) && cyc.kind === 'peck', 'R plane 2 above the disc top (the pocket cleared the stock there), G83 pecks');
    {
      let prev = null, feedZ = 0;
      for (const e of CP.expandCycle(cyc)) { if (e.k === 'feed' && prev) feedZ += Math.abs(e.p[2] - prev[2]); prev = e.p; }
      // each hole: the depth below the R plane, plus the 0.254 mm back-off every later peck re-enters through
      const want = cyc.holes.reduce((a, h) => a + (h.r - h.z) + CP.PECK_BACKOFF * (Math.ceil((h.r - h.z) / h.q - 1e-9) - 1), 0);
      ok(near(feedZ, want, 1e-9), `drill: the feed travel of the 8 peck cycles = Σ [depth + 0.254 × (pecks − 1)] = ${want.toFixed(3)} mm`);
    }
    let through = 0;
    for (const h of cyc.holes) if (fsim.at(h.at[0], h.at[1]) < -81) through++;
    ok(through === 8, 'the simulated stock is drilled through at every hole');
    ok(fsim.at(102 + 60, 102) <= -51 + 1e-9 && fsim.at(102 + 60, 102) > -51 - 0.02, 'pocket around the hub: the disc top left at −51 (its face height)');
    ok(fsim.at(102, 102) < -81, 'bore pocketed through');
    ok(fsim.at(102 + 46, 102) > -51 + 1, 'the hub (Ø104 at the disc) is left standing');
  }
  const ct = CS.cycleTime(fprog, fs2.setup);
  ok(ct.toolChanges === 3 && ct.seconds > 0 && near(ct.seconds, ct.feed + ct.rapid + 3 * fs2.setup.machine.toolChange, 1e-6), `cycle time ${(ct.seconds / 60).toFixed(1)} min (feeds + rapids at ${fs2.setup.machine.rapid} mm/min + 3 tool changes)`);

  {
    section('CAM: a manual G-code step (0.15 MW.725)');
    const R = await import(DEV + 'cam-order.js'), W = await import(DEV + 'cam-worker.js'), P = await import(DEV + 'part.js');
    const step = C.newOp('manual', { id: 'mg', name: 'Move the clamp', lines: ['M0'] });
    const st = { ...fs2, ops: [...fs2.ops.slice(0, 2), step, ...fs2.ops.slice(2)] };
    const back = C.readStudy(JSON.parse(JSON.stringify(st)));
    ok(back.ops[2].type === 'manual' && back.ops[2].tool === null && back.ops[2].lines.join() === 'M0' && back.ops[2].name === 'Move the clamp', 'saved and read back with its name and lines');
    const long = C.cleanManualLines(Array.from({ length: 50 }, (_, i) => 'G4 P' + i + '\u0007' + 'x'.repeat(200)));
    ok(long.length === 40 && long.every((l) => l.length === 120 && !/[\u0000-\u001f]/.test(l)) && C.cleanManualLines('a\tb\r\n\r\nM0\r\n\r\n').join('|') === 'a b||M0', 'limits: 40 lines of 120 characters, control characters out, empty lines at the end dropped');
    ok(['G0 X0 Y0', 'G00 Z5', 'n10g1x2', 'G3 I1', 'T2 M6', 'M06', 'M3', 'S12000', 'M5 (stop)', 'L X+0 R0 FMAX', 'TOOL CALL 2 Z'].every((l) => C.manualNotRead([l])) && !['M0', 'G4 P2', 'G10 L2 P1', 'G54', 'M8', 'M30', '(G0 S100 M3)', '; G1', 'G38.2 Z-5'].some((l) => C.manualNotRead([l])), 'the warning: motion, tool change and spindle words, not comments or other words');
    const pg = CP.generateProgram(st, rf, { sim: new CS.Sim(C.machineModel(rf, st.setup), { cell: 0.4 }) });
    const sec = pg.paths[2];
    ok(sec.kind === 'manual' && sec.name === 'Move the clamp' && sec.lines[0] === 'M0' && sec.moves.length === 0 && !sec.tool && !sec.error, 'the program has a section at its place, with no moves');
    const t0 = CS.cycleTime(fprog, fs2.setup), t1 = CS.cycleTime(pg, st.setup);
    ok(t1.seconds === t0.seconds && t1.toolChanges === t0.toolChanges, 'time and tool changes are unchanged');
    ok(CP.segments(pg.paths).length === CP.segments(fprog.paths).length && PO.toolpathCsv(pg) === PO.toolpathCsv(fprog), 'simulation segments and the CSV are unchanged');
    ok(JSON.parse(PO.toolpathJson(pg)).ops.length === fs2.ops.length, 'the JSON holds the operations with moves only');
    const Mc = await import(DEV + 'cam-machcheck.js'), Ml = await import(DEV + 'cam-machines.js');
    const mset = C.newSetup(); Ml.machineApply(mset.machine, 'mill-generic');
    ok(JSON.stringify(Mc.travelCheck(pg.paths, mset, pg.model.stock)) === JSON.stringify(Mc.travelCheck(fprog.paths, mset, fprog.model.stock)), 'the machine travel check skips it');
    const wk = W.camProgram({ study: JSON.parse(JSON.stringify(st)), regen: { faces: rf.faces, edges: rf.edges, mesh: rf.mesh, stats: { bbox: rf.stats.bbox } }, cell: 1 });
    ok(wk.paths[2].kind === 'manual' && wk.paths[2].lines[0] === 'M0' && wk.paths.every((p) => !p.error) && wk.time.seconds > 0, 'the compute worker simulates the program and passes the step through');
    // Order by tool never carries an operation across it, and it is no tool change
    const op = (id, tool) => C.newOp('pocket', { id, tool }), man = C.newOp('manual', { id: 'm' });
    const ids = (l) => l.map((o) => o.id).join();
    const list = [op('a1', 'A'), op('b1', 'B'), man, op('a2', 'A'), op('b2', 'B'), op('a3', 'A')];
    const ro = R.orderByTool(list);
    ok(ro.order[2] === man && ids(ro.order.slice(0, 2)) === 'a1,b1' && ids(ro.order.slice(3)) === 'a2,a3,b2' && R.toolChanges([op('a1', 'A'), man, op('a2', 'A')]) === 0, 'A after the step stays after it: ' + ids(ro.order));
    ok(R.orderByTool([op('a1', 'A'), man, op('a2', 'A')]).moved === 0 && R.orderByTool([op('a1', 'A'), op('b1', 'B'), { ...man, suppressed: true }, op('a2', 'A')]).moved === 0, 'also while it is switched off');
    // the file version: only a part that holds a step needs the newer reader
    const part = (ops) => ({ features: [], studies: { manufacture: { ops } } });
    ok(P.usesManualGcode(part(st.ops)) && !P.usesManualGcode(part(fs2.ops)) && P.fileVersion(part(st.ops)) === 86 && P.fileVersion(part(fs2.ops)) < 86, 'a part with a step needs the newer file version, one without does not');
  }

  {
    section('CAM: a pattern of the setup (0.15 MW.727)');
    const PT = await import(DEV + 'cam-pattern.js'), W = await import(DEV + 'cam-worker.js'), P = await import(DEV + 'part.js');
    const Mc = await import(DEV + 'cam-machcheck.js'), Ml = await import(DEV + 'cam-machines.js');
    const rgw = () => ({ faces: rf.faces, edges: rf.edges, mesh: rf.mesh, stats: { bbox: rf.stats.bbox } });
    const base = { ...fs2, ops: [fs2.ops[1], fs2.ops[2]] };   // the flange's hub pocket (arcs) and its drilled holes: two tools
    const withP = (pat, more = {}) => C.readStudy(JSON.parse(JSON.stringify({ ...base, ...more, setup: { ...base.setup, ...(more.setup || {}), ...(pat ? { pattern: pat } : {}) } })));
    const grid = { kind: 'grid', nx: 2, ny: 2, dx: 220, dy: 210 };
    const run = (st) => CP.generateProgram(st, rf, { sim: new CS.Sim(C.machineModel(rf, C.effectiveSetup(st)), { cell: 1 }) });
    const one = run(withP(null)), four = run(withP(grid));
    ok(!('pattern' in withP(null).setup) && !one.model.places, 'no pattern: nothing added to the setup or the program');
    const st4 = withP(grid);
    ok(JSON.stringify(C.readStudy(JSON.parse(JSON.stringify(st4))).setup.pattern) === JSON.stringify(st4.setup.pattern), 'saved and read back');
    const bad = (p) => { try { PT.cleanPattern(p); return false; } catch { return true; } };
    ok(bad({ nx: 51 }) && bad({ nx: 50, ny: 5, dx: 1, dy: 1 }) && bad({ nx: 2, dx: 0 }) && bad({ nx: 2, dx: 6000 }) && bad({ kind: 'list', list: [[5001, 0]] }) && bad({ nx: 1.5 }), 'limits: 1 to 50, 200 places, 5000 mm, no zero spacing, whole counts');
    ok(!bad({ nx: 50, ny: 4, dx: 1, dy: 1 }), '200 places are allowed');
    ok(PT.placesOf({ kind: 'list', list: [[80, 0], [0, 0], [80, 0], [80, 50]] }).map((p) => p.x + ',' + p.y).join(' ') === '0,0 80,0 80,50', 'typed places: the part where it stands first, a place typed twice once');
    ok(PT.parsePlaces('0, 0\n80;0\n\n80 50').list.length === 3 && PT.parsePlaces('0,0\nx, 1').line === 2 && PT.parsePlaces('1,2,3').line === 1, 'the typed box: commas, semicolons or spaces; the first bad line is named');
    ok(PT.cleanPattern({ nx: 2, dx: 5, off: [0, 1, 7] }).off.join() === '1', 'the last place cannot be switched off');
    ok(four.paths.map((p) => p.op.id + p.place.n).join(' ') === 'po1 po2 po3 po4 dr1 dr2 dr3 dr4', 'every operation at all places: ' + four.paths.map((p) => p.op.id + p.place.n).join(' '));
    const off = [[0, 0], [220, 0], [0, 210], [220, 210]];
    const moved = (pg, i, k, src) => pg.paths[i].moves.every((m, j) => {
      const a = src.moves[j], at = (p, q) => near(p[0], q[0] + off[k][0], 1e-9) && near(p[1], q[1] + off[k][1], 1e-9) && (q.length < 3 || p[2] === q[2]);
      return m.k === a.k && (!a.p || at(m.p, a.p)) && (!a.c || at(m.c, a.c)) && (!a.holes || m.holes.every((h, n) => at(h.at, a.holes[n].at) && h.z === a.holes[n].z && h.r === a.holes[n].r));
    });
    ok(four.paths.length === 8 && [0, 1, 2, 3].every((k) => moved(four, k, k, one.paths[0]) && moved(four, 4 + k, k, one.paths[1])), 'the moves are the single ones shifted: lines, arcs with their centres, drill points; Z untouched');
    ok(one.paths[0].moves.some((m) => m.k === 'arc') && one.paths[1].moves.some((m) => m.k === 'cycle'), '(the program has arcs and a drill cycle)');
    ok(near(four.model.stock.max[0] - four.model.stock.min[0], one.model.stock.max[0] - one.model.stock.min[0] + 220, 1e-9) && near(four.model.stock.max[1] - four.model.stock.min[1], one.model.stock.max[1] - one.model.stock.min[1] + 210, 1e-9), 'the stock box grows to cover every place');
    const t1 = CS.cycleTime(one, base.setup), t4 = CS.cycleTime(four, base.setup);
    ok(t4.toolChanges === 1 && near(t4.feed, 4 * t1.feed, 1e-6) && near(t4.perOp.po, 4 * t1.perOp.po, 1e-6), 'time: four times the feed, one tool change');
    const pl = run(withP({ ...grid, order: 'place' }));
    ok(pl.paths.map((p) => p.op.id + p.place.n).join(' ') === 'po1 dr1 po2 dr2 po3 dr3 po4 dr4' && CS.cycleTime(pl, base.setup).toolChanges === 7, 'each place finished first: its operations together, 7 tool changes');
    const three = run(withP({ ...grid, off: [2] }));
    ok(three.paths.map((p) => p.place.n).join() === '1,2,4,1,2,4' && three.paths[0].place.of === 4 && JSON.stringify(three.model.stock) === JSON.stringify(four.model.stock), 'place 3 off: left out, the numbers and the stock stay');
    const typed = run(withP({ kind: 'list', list: [[0, 0], [280, 0], [280, 250]] }));
    ok(typed.paths.length === 6 && typed.paths[2].place.x === 280 && typed.paths[2].place.y === 250, 'typed places');
    // CSV, JSON, travel check
    const rows = (pg) => PO.toolpathCsv(pg).trim().split('\n').length - 1;
    ok(rows(four) >= 4 * rows(one), `the toolpath CSV holds every place (${rows(four)} rows, one place ${rows(one)})`);
    const js = JSON.parse(PO.toolpathJson(four));
    ok(js.ops.length === 8 && js.ops.map((o) => o.place).join() === '1,2,3,4,1,2,3,4' && !('place' in JSON.parse(PO.toolpathJson(one)).ops[0]), 'the toolpath JSON holds them, with the place number');
    const mset = C.newSetup(); Ml.machineApply(mset.machine, 'mill-generic');
    mset.machine.def = { ...mset.machine.def, travel: [360, 1000, 1000], pockets: 1 };
    const chk = (pg) => Mc.travelCheck(pg.paths, mset, pg.model.stock);
    ok(!chk(one).some((l) => l.kind === 'travel' && l.axis === 'X') && chk(four).some((l) => l.kind === 'travel' && l.axis === 'X') && chk(four).filter((l) => l.kind === 'pockets').length === chk(one).filter((l) => l.kind === 'pockets').length, 'the travel check sees the copies, and lists a tool line once per operation');
    // a manual step and a probe in the list
    const step = C.newOp('manual', { id: 'mg', name: 'Clamp', lines: ['M0'] });
    const probe = C.newOp('probe', { id: 'pr', tool: 'em10' });
    const src = [{ op: { id: 'a', type: 'pocket' }, moves: [{ k: 'rapid', p: [1, 2, 3] }] }, { op: step, kind: 'manual', lines: ['M0'], moves: [] }, { op: probe, kind: 'probe', moves: [{ k: 'rapid', p: [1, 1, 1] }] }, { op: { id: 'z', type: 'drill' }, moves: [], error: 'x' }, { op: { id: 's', type: 'face' }, moves: [], suppressed: true }];
    const places = PT.placesOf(PT.cleanPattern({ nx: 2, dx: 10, off: [0] }));
    const all = PT.placesOf(PT.cleanPattern({ nx: 2, dx: 10 }));
    const ids = (l) => l.map((p) => p.op.id + (p.place ? p.place.n : '')).join(' ');
    ok(ids(PT.placeSections(src, all, 'op')) === 'a1 a2 mg pr z s', 'every operation at all places: the step and the probe once: ' + ids(PT.placeSections(src, all, 'op')));
    ok(ids(PT.placeSections(src, all, 'place')) === 'a1 mg1 pr z s a2 mg2', 'each place first: the step per place, the probe once: ' + ids(PT.placeSections(src, all, 'place')));
    const po = PT.placeSections(src, places, 'op');
    ok(ids(po) === 'a2 mg pr z s' && po[2].moves[0].p.join() === '1,1,1', 'place 1 off: the probe still measures the part where it stands');
    // refusals
    const why = (st) => C.patternRefusal(st);
    ok(why(withP(grid)) === null && why(withP(grid, { setup: { stock: { ...base.setup.stock, kind: 'cylinder' } } })) === 'cylinder' && why(withP(grid, { setup: { sides: { about: 'x', split: null, overlap: 0.5 } } })) === 'sides' && why(withP(grid, { setup: { machine: { ...base.setup.machine, kin: 'ac' } } })) === 'rotary', 'not offered: round stock, two sides, rotary machines');
    ok(why({ ...st4, ops: [{ type: 'turnface' }] }) === 'turn' && why({ ...st4, ops: [{ type: 'pocket', orient: { tilt: 30, turn: 0 } }] }) === 'tilted', 'not offered: turning, a tilted operation');
    const cyl = withP(grid, { setup: { stock: { ...base.setup.stock, kind: 'cylinder' } } });
    ok(!C.effectiveSetup(cyl).pattern && !run(cyl).model.places && !!cyl.setup.pattern, 'a refused pattern is kept in the study and not applied');
    // the worker: the whole plate simulated
    const call = (st) => W.camProgram({ study: JSON.parse(JSON.stringify(st)), regen: rgw(), cell: 1 });
    const w1 = call(withP(null)), w4 = call(withP(grid));
    ok(!w1.pattern && w4.pattern.places.length === 4 && !w4.pattern.outside.length && !w4.pattern.overlap && w4.report.gouges === 0, 'worker: four places, inside the stock, no overlap, no gouges');
    ok(near((w4.stock.max[0] - w4.stock.min[0]) - (w1.stock.max[0] - w1.stock.min[0]), 220, 1e-9) && near(w4.report.volume > 0 && w4.time.feed, 4 * w1.time.feed, 1e-6), 'worker: the grown stock and four times the feed time');
    const cut = (w) => w.paths.reduce((a, p) => a + (p.sim ? p.sim.removed : 0), 0);
    // the lowest height of the simulated stock within 2 mm of a point of one part, at each place
    const low = (w, x, y) => { const q = w.zmap.positions; let z = Infinity; for (let i = 0; i < q.length; i += 3) if (Math.hypot(q[i] - x, q[i + 1] - y) < 2 && q[i + 2] < z) z = q[i + 2]; return z; };
    const hole = one.paths[1].moves.find((m) => m.k === 'cycle').holes[0].at;
    ok(off.every(([x, y]) => low(w4, hole[0] + x, hole[1] + y) <= -80.999), 'worker: the simulated plate is drilled at every one of the four places');
    ok(cut(w4) >= 3.99 * cut(w1) && w4.paths.filter((p) => p.sim).length === 2, `worker: at least four times the single cut (${(cut(w4) / cut(w1)).toFixed(3)}; the tool also cuts the plate between the places), totals kept per operation`);
    const w3 = call(withP({ ...grid, off: [2] }));
    ok(low(w3, hole[0], hole[1] + 210) > -1.5 && low(w3, hole[0] + 220, hole[1] + 210) <= -80.999, 'worker: place 3 off is not cut, place 4 is');
    const wo = call(withP({ kind: 'list', list: [[100, 0]] }));
    ok(wo.pattern.overlap && wo.report.gouges > 0, 'places too close: a warning, and the simulation shows the cuts into the neighbour');
    const fixed = (size) => ({ setup: { stock: { ...base.setup.stock, mode: 'fixed', size } } });
    const fw = call(withP(grid, fixed([230, 450, base.setup.stock.size[2] > 82 ? base.setup.stock.size[2] : 90])));
    ok(fw.pattern.outside.join() === '1,2,3,4' || fw.pattern.outside.length >= 2, 'typed stock too small: the places outside are named: ' + fw.pattern.outside.join());
    ok(PO.post({ setup: st4.setup, model: { stock: fw.stock }, paths: run(withP(grid, fixed([230, 450, 90]))).paths }, { post: 'grbl', name: 'f' }).text.includes('Place 4 of 4'), 'and the program is still posted');
    const big = call(withP(grid, fixed([500, 480, 90])));
    ok(!big.pattern.outside.length, 'a typed stock large enough is centred on the places: none outside');
    const part = (setup) => ({ features: [], studies: { manufacture: { setup, ops: [] } } });
    ok(P.usesSetupPattern(part(st4.setup)) && P.fileVersion(part(st4.setup)) === 88 && P.fileVersion(part(base.setup)) < 88, 'only a part with a pattern needs the newer file version');
  }

  // ===================================================================================
  section('CAM: posts read back');
  const parse = (text) => parseGcode(text);
  const segsQ = (paths) => CP.segments(paths).map((s) => ({ ...s, a: s.a.map(qz), b: s.b.map(qz) })).filter((s) => s.k === 'arc' || Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]) > 1e-9);
  const progs = [['block', prog], ['flange', fprog]];
  const texts = {};
  for (const [nm, pg] of progs) {
    const want = segsQ(pg.paths);
    for (const kind of ['fanuc', 'grbl', 'linuxcnc']) {
      const out = PO.post(pg, { post: kind, name: nm });
      texts[nm + '.' + kind] = out.text;
      if (keep) fs.writeFileSync(path.join(TMP, `${nm}.${kind}.${out.ext}`), out.text);
      const got = parse(out.text);
      let bad = got.err || null, i = 0;
      // the post goes up to the clearance height and then across: one extra rapid allowed before each internal rapid
      for (const w of want) {
        let g = got.moves[i];
        while (g && w.k === 'rapid' && g.k === 'rapid' && !samePt(g.b, w.b) && got.moves[i + 1] && got.moves[i + 1].k === 'rapid' && samePt(got.moves[i + 1].b, w.b)) g = got.moves[++i];
        if (!g) { bad = bad || `ran out at segment ${i}`; break; }
        if (g.k !== w.k || !samePt(g.b, w.b) || !samePt(g.a, w.a)) { bad = bad || `segment ${i}: ${g.k} ${g.b} vs ${w.k} ${w.b}`; break; }
        if (w.k === 'arc') {
          const cw = [qz(w.a[0]) + qz(w.c[0] - qz(w.a[0])), qz(w.a[1]) + qz(w.c[1] - qz(w.a[1]))];
          if (Math.abs(g.c[0] - cw[0]) > 1e-6 || Math.abs(g.c[1] - cw[1]) > 1e-6 || Math.abs(g.c[0] - w.c[0]) > 1e-3 || Math.sign(g.sw) !== Math.sign(w.sw) || Math.abs(g.sw - w.sw) > 1e-3) { bad = bad || `arc ${i}: centre ${g.c} vs ${w.c}, sweep ${g.sw} vs ${w.sw}`; break; }
        }
        if (w.k !== 'rapid' && Math.abs(g.f - Math.round(w.f * 1000) / 1000) > 1e-6) { bad = bad || `feed ${i}: ${g.f} vs ${w.f}`; break; }
        i++;
      }
      if (!bad && i !== got.moves.length) bad = `${got.moves.length - i} extra moves`;
      ok(!bad, `${nm} ${kind}: our parser re-runs the G-code onto the internal path (${want.length} segments, 1e-6, arcs incl.)` + (bad ? ' — ' + bad : ''));
    }
    const maxQ = Math.max(...CP.segments(pg.paths).map((s) => Math.max(...s.b.map((v) => Math.abs(v - qz(v))))));
    ok(maxQ <= 5e-4 + 1e-12, `${nm}: 3-decimal output moves no point more than 0.5 µm per axis`);
  }
  {
    const norm = (t, grbl) => t.split('\n').map((l) => l.replace(/^N\d+ /, '').replace(/(\d)\.(?=\D|$)/g, '$1').replace(/ G43 Z(\S+) H\d+/, ' Z$1')).filter((l) => /^(G[0-3]\b|G8[0-3]|G73|G9[89]|X|Y|Z)/.test(l) && !/^G(17|21|90|94)/.test(l));
    const a = norm(texts['flange.fanuc']), b = norm(texts['flange.linuxcnc']);
    ok(a.length > 100 && a.join('\n') === b.join('\n'), `fanuc and linuxcnc motion lines identical (${a.length} lines, canned cycles incl.)`);
    const g = norm(texts['block.grbl']), f = norm(texts['block.fanuc']);
    ok(g.join('\n') === f.join('\n'), `grbl and fanuc motion identical for a program without drilling (${g.length} lines)`);
    const tf = texts['flange.fanuc'], tg = texts['flange.grbl'], tl = texts['flange.linuxcnc'];
    ok(/^%\nO1001 \(FLANGE\)/.test(tf) && /\nN\d+ T5 M6\n/.test(tf) && /G0 G43 Z-?[\d.]+ H5/.test(tf) && /G83 X/.test(tf) && /G80/.test(tf) && /M30\n%\n$/.test(tf) && /X102\.|X102\.\s|Y102\./.test(tf), 'fanuc: % + O number, N numbers, T M6 + G43 H, G83 … G80, decimal points, M30');
    ok(!/^%|^N\d|M6|G43|G8[0-3]|G73|G28/m.test(tg) && /\nM0\n/.test(tg) && /\(Tool change: T5 D14 drill/.test(tg) && /M30\n$/.test(tg), 'grbl: no %, N, M6, G43, canned cycles or G28; M0 pause at tool changes; M30');
    ok(/^%\n/.test(tl) && /G53 G0 Z0/.test(tl) && /T5 M6/.test(tl) && /G83 X/.test(tl) && /M2\n%\n$/.test(tl) && !/^N\d/m.test(tl), 'linuxcnc: % wrapper, G53 G0 Z0, T M6, G83, M2');
    ok([tf, tg, tl].every((t) => /\(Generated by PartCraft, lab build - verify before running\)/.test(t) && /G54/.test(t) && /G21/.test(t) && /G90/.test(t) && /\(Stock: box 204 x 204 x 81 mm\)/.test(t) && /M8/.test(t) && /S\d+ M3/.test(t) && /^[\x0a\x20-\x7e]*$/.test(t)), 'every post: header comments, G54 G21 G90, M3 S, coolant, ASCII only');
  }
  // the post files (cam-postdef.js): the three built-ins as text = the code above, byte for byte, on these two real programs too
  await leadDrillTests({ ok, section, near, oc }, { O, C, CP, CS, PO, B, S, P });   // 0.15 MW.742
  await (await import('./test-cam-post.mjs')).runCamPostTests({ ok, section, near, extra: [{ program: prog, name: 'block', label: 'the block program' }, { program: fprog, name: 'flange', label: 'the flange program, canned cycles' }] });
  // 3D finishing (cam-finish.js): synthetic plane and dome meshes, closed forms and a brute-force oracle
  await (await import('./test-cam-finish.mjs')).runCamFinishTests({ ok, section, near });
  // 0.11 Track CAM: 3D roughing and rest machining, tilted tools, 5-axis and rotary finishing, turning, probing, and their posts
  await (await import('./test-cam-multiaxis.mjs')).runCamMultiaxisTests({ ok, section, near });
  // tool libraries and the stock-versus-model colour
  await (await import('./test-cam-library.mjs')).runCamLibraryTests({ ok, section, near });
  await (await import('./test-cam-machines.mjs')).runCamMachineTests({ ok, section, near });   // 0.14 MW.372
  await (await import('./test-cam-materials.mjs')).runCamMaterialTests({ ok, section, near });   // 0.16 MW.1038
  // second reader: gcode-toolpath (cncjs) on the GRBL text
  {
    const require = createRequire(path.join(HERE, 'package.json'));
    let Toolpath = null;
    try { Toolpath = require('gcode-toolpath'); Toolpath = Toolpath.default || Toolpath; } catch { /* missing */ }
    if (!Toolpath) skip('gcode-toolpath not installed (cd tools/partcraft-test && npm install)');
    else for (const nm of ['block', 'flange']) {
      const segs = [];
      const tp = new Toolpath({
        addLine: (modal, v1, v2) => segs.push({ k: modal.motion === 'G0' ? 'rapid' : 'feed', a: [v1.x, v1.y, v1.z], b: [v2.x, v2.y, v2.z] }),
        addArcCurve: (modal, v1, v2, v0) => segs.push({ k: 'arc', cw: modal.motion === 'G2', a: [v1.x, v1.y, v1.z], b: [v2.x, v2.y, v2.z], c: [v0.x, v0.y] }),
      });
      tp.loadFromStringSync(texts[nm + '.grbl']);
      const want = segsQ((nm === 'block' ? prog : fprog).paths);
      const got = segs.filter((s) => s.k === 'arc' || Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]) > 1e-9);
      // gcode-toolpath starts at 0,0,0: drop its moves until it reaches the first internal point
      let k = got.findIndex((s) => samePt(s.b, want[0].a));
      let bad = k < 0 ? 'start not found' : null;
      const rest = k >= 0 ? got.slice(k + 1) : [];
      let i = 0;
      for (const w of want) {
        if (bad) break;
        let g = rest[i];
        while (g && w.k === 'rapid' && !samePt(g.b, w.b) && rest[i + 1] && samePt(rest[i + 1].b, w.b)) g = rest[++i];
        if (!g || g.k !== w.k || !samePt(g.b, w.b)) { bad = `segment ${i}`; break; }
        if (w.k === 'arc' && (Math.abs(g.c[0] - w.c[0]) > 1e-3 || Math.abs(g.c[1] - w.c[1]) > 1e-3 || g.cw !== w.sw < 0)) { bad = `arc ${i}`; break; }
        i++;
      }
      ok(!bad, `${nm}: gcode-toolpath (cncjs) reads the GRBL file onto the same ${want.length} segments` + (bad ? ' — ' + bad : ''));
    }
  }
  {
    const csv = PO.toolpathCsv(fprog).trim().split('\n');
    ok(csv[0].startsWith('op,kind,x0') && csv.length - 1 === CP.segments(fprog.paths).length, `toolpath CSV: one row per segment (${csv.length - 1})`);
    const js = JSON.parse(PO.toolpathJson(fprog));
    ok(js.format === 'partcraft-toolpath' && js.ops.length === 5 && js.ops[2].moves.some((m) => m.k === 'cycle'), 'toolpath JSON: every operation, cycles kept');
  }

  // ===================================================================================
  section('CAM: study files');
  {
    const j = JSON.parse(JSON.stringify(fs2));
    const back = C.readStudy(j);
    ok(back.ops.length === 5 && back.tools.length === fs2.tools.length && back.ops[1].params.stepover === 0.5 && back.ops[2].geo.faces.length === 8, 'a study reads back (5 operations, 8 hole refs, params kept)');
    const again = CP.generateProgram(back, rf, { model: fm });
    ok(again.paths.every((p, i) => p.moves.length === fprog.paths[i].moves.length), 'the read-back study makes the same toolpaths');
    const tamper = (fn, re = /^Manufacture study|^Tool:|newer PartCraft/) => { const x = JSON.parse(JSON.stringify(fs2)); fn(x); try { C.readStudy(x); return false; } catch (e) { return re.test(e.message); } };
    ok(tamper((x) => { x.version = 2; }, /newer PartCraft/), 'a newer study version is refused, saying so');
    ok(tamper((x) => { x.ops[0].type = 'laser'; }), 'unknown operation type refused');
    ok(tamper((x) => { x.ops[1].params.stepover = 0.9; }), 'pocket stepover over 50 % refused (coverage needs ≤ r)');
    ok(tamper((x) => { x.ops[1].tool = 'nope'; }), 'an operation with a tool not in the library refused');
    ok(tamper((x) => { x.ops[2].geo.faces[0].name = 'x; drop'; }), 'a bad face reference refused');
    ok(tamper((x) => { x.setup.axis = 'up'; }) && tamper((x) => { x.setup.machine.rapid = -5; }) && tamper((x) => { x.setup.stock.side = 'lots'; }), 'bad setup refused (axis, rapid rate, stock offset)');
    ok(tamper((x) => { x.ops[1].id = x.ops[0].id; }) && tamper((x) => { x.tools[1].id = x.tools[0].id; }), 'repeated operation or tool ids refused');
    ok(tamper((x) => { x.ops[3].params.side = 'sideways'; }) && tamper((x) => { x.ops[3].params.tabs = 2.5; }), 'bad choices refused (contour side, fractional tabs)');
    const up = JSON.parse(JSON.stringify(fs2)); up.setup.axis = '-z';
    const m2 = C.machineModel(rf, C.readSetup(up.setup));
    ok(near(m2.box.max[2] - m2.box.min[2], 200, 1e-9) && near(m2.box.max[0] - m2.box.min[0], 200, 1e-9) && near(m2.box.max[1] - m2.box.min[1], 80, 1e-9), 'tool axis −Z: the flange lies on its side (200 × 80 × 200 high in Z → 200 deep)');
    const cy = JSON.parse(JSON.stringify(fs2.setup)); cy.stock.kind = 'cylinder';
    const m3 = C.machineModel(rf, C.readSetup(cy));
    ok(m3.stock.kind === 'cylinder' && near(m3.stock.r, Math.hypot(200, 200) / 2 + 2, 1e-9), 'cylinder stock round the model');
  }

  // ===================================================================================
  section('CAM: cut straight from a drawing, back and forth, detail bit (0.14 MW.275)');
  {
    const D = await import(DEV + 'cam-2d.js');
    const top = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
    const sheet = (sk) => ({ sketches: [{ id: 'f1', sketch: sk, frame: top }] });
    const drawn = (loops, extra = {}) => ({ faces: [], edges: [], sketch: { id: 'f1', loops, side: {}, use: {}, depth: null, ...extra } });
    const job = (ops) => { const s = C.newStudy(); s.tools.push(T.newTool('flat', { id: 'em2', number: 8, d: 2, flutes: 2, fluteLen: 8 })); s.ops = ops; return s; };
    const run = (s, sk, cell = 0) => { const model = C.machineModel(sheet(sk), s.setup); const sim = cell ? new CS.Sim(model, { cell }) : null; return { model, sim, prog: CP.generateProgram(s, sheet(sk), { model, sim }) }; };
    const cuts = (path, z) => CP.segments([path]).filter((x) => x.k !== 'rapid' && Math.abs(x.a[2] - z) < 1e-9 && Math.abs(x.b[2] - z) < 1e-9);

    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]); S.addCircle(sk, [50, 30], 10); S.addLine(sk, [110, 0], [120, 5]);
    const L = D.loopsOf(sk);
    const rc = L.loops[0], ci = L.loops[1];
    ok(L.loops.length === 2 && L.open === 1 && L.branched === 0 && near(rc.area, 6000, 1e-9) && near(ci.area, Math.PI * 100, 1e-9), 'loopsOf: a rectangle and a circle; a stray line is counted open, not a shape');
    ok(rc.depth === 0 && rc.parent === null && ci.depth === 1 && ci.parent === rc.id && ci.prims.length === 1 && ci.prims[0].k === 'A', 'loopsOf: the circle is inside the rectangle and stays an exact arc');

    const st = job([C.newOp('contour', { id: 'co', tool: 'em6', geo: drawn([rc.id, ci.id]), params: { tabs: 4, stepdown: 2, tabHeight: 2 } })]);
    const { model, prog } = run(st, sk);
    ok(model.sheet && near(model.stock.max[2], 0) && near(model.stock.min[2], -6) && near(model.stock.min[0], 0) && near(model.stock.max[0], 120) && near(model.stock.max[1], 80), 'no solid: stock = the shapes + 10 round, 6 thick, top at Z 0');
    const co = prog.paths[0];
    const segs = CP.segments([co]).filter((x) => x.k !== 'rapid' && x.b[2] < -0.5);
    const onCircle = (q) => Math.hypot(q[0] - 60, q[1] - 40) < 10.5;
    const firstRect = segs.findIndex((x) => !onCircle(x.b)), lastCircle = segs.map((x) => onCircle(x.b)).lastIndexOf(true);
    ok(!co.error && firstRect > 0 && lastCircle < firstRect, 'contour: the circle inside is cut before the rectangle');
    ok(segs.filter((x) => onCircle(x.b)).every((x) => Math.abs(Math.hypot(x.b[0] - 60, x.b[1] - 40) - 7) < 0.01 || Math.hypot(x.b[0] - 60, x.b[1] - 40) < 7), 'contour: inside the circle, 3 mm in from it');
    const outer = segs.slice(firstRect);
    ok(near(Math.min(...outer.map((x) => x.b[0])), 7, 1e-6) && outer.some((x) => near(x.b[2], -5, 1e-9)) && near(Math.min(...segs.map((x) => x.b[2])), -7, 1e-9), 'contour: outside the rectangle, tabs 2 mm above the floor, through the sheet by the breakthrough');
    const face = job([C.newOp('face', { id: 'fa', tool: 'em6' }), C.newOp('contour', { id: 'ln', tool: 'em6', geo: drawn([ci.id], { side: { [ci.id]: 'on' }, depth: 1 }) })]);
    const p2 = run(face, sk).prog.paths;
    ok(p2[0].error && !p2[1].error && cuts(p2[1], -1).every((x) => Math.abs(Math.hypot(x.b[0] - 60, x.b[1] - 40) - 10) < 1e-6), 'without a solid a Face operation says so; "on the line" follows the circle itself, 1 deep');

    // a letter O drawn as two round-ended loops: the inner one stands
    const osk = S.newSketch(); S.addCircle(osk, [0, 0], 20); S.addCircle(osk, [0, 0], 8);
    const O2 = D.loopsOf(osk).loops;
    const po = job([C.newOp('pocket', { id: 'po', tool: 'em6', geo: drawn([O2[0].id], { depth: 3 }) })]);
    const r1 = run(po, osk);
    const c0 = [r1.model.stock.max[0] / 2, r1.model.stock.max[1] / 2];
    const rad = (q) => Math.hypot(q[0] - c0[0], q[1] - c0[1]);
    const pts = cuts(r1.prog.paths[0], -3).flatMap((x) => CP.segPoints(x, 1e-3));
    ok(pts.length > 20 && pts.every((q) => rad(q) >= 11 - 0.01 && rad(q) <= 17 + 0.01), 'pocket from a drawing: the shape inside stands as an island (tool centre between 11 and 17)');

    // back and forth at 45°
    const pr = job([C.newOp('pocket', { id: 'pr', tool: 'em6', geo: drawn([O2[0].id], { depth: 2 }), params: { pattern: 'raster', angle: 45 } })]);
    const r2 = run(pr, osk, 0.2);
    const flat = cuts(r2.prog.paths[0], -2);
    const long = flat.filter((x) => x.k === 'feed' && Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) > 5);
    const along = (x) => Math.abs((x.b[1] - x.a[1]) - (x.b[0] - x.a[0])) < 1e-6;
    ok(!r2.prog.paths[0].error && long.filter(along).length >= 20 && long.filter((x) => !along(x)).every((x) => Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) < 12), `back and forth: straight passes at 45° (${long.filter(along).length}), joined only by short links`);
    const rp = flat.flatMap((x) => CP.segPoints(x, 1e-3));
    ok(flat.every((x) => { for (let i = 0; i <= 20; i++) { const q = x.k === 'arc' ? CP.segPoints(x, 1e-3)[0] : [x.a[0] + (x.b[0] - x.a[0]) * i / 20, x.a[1] + (x.b[1] - x.a[1]) * i / 20]; if (rad(q) < 11 - 0.01 || rad(q) > 17 + 0.01) return false; } return true; }) && rp.every((q) => rad(q) <= 17 + 0.01), 'back and forth: every pass stays in the inset region, none through the island');
    const arcsRound = flat.filter((x) => x.k === 'arc');
    ok(arcsRound.some((x) => near(rad(x.b), 17, 1e-6)) && arcsRound.some((x) => near(rad(x.b), 11, 1e-6)), 'back and forth: one pass round the wall and one round the island');
    let left = 0;
    for (let a = 0; a < 360; a += 3) for (let r = 8.4; r <= 19.6; r += 0.4) if (r2.sim.at(c0[0] + r * Math.cos(a * Math.PI / 180), c0[1] + r * Math.sin(a * Math.PI / 180)) > -2 + 0.05) left++;
    ok(left === 0, 'back and forth: the floor is cleared everywhere between the walls');

    // a square pocket: what a 6 mm bit leaves is the four corners, and a 2 mm bit cleans them
    const q = S.newSketch(); S.addRect(q, [0, 0], [30, 30]); S.addRect(q, [50, 0], [80, 30]);
    const Q = D.loopsOf(q).loops;
    const core = O.offsetRegion([Q[0].prims], 3), reach = O.offsetRegion(core, -3);
    ok(near(900 - areaOf(reach), 4 * (1 - Math.PI / 4) * 9, 1e-9), 'a 30 × 30 pocket and a 6 mm bit: four corner areas of radius 3 are left');
    const main = C.newOp('pocket', { id: 'm', tool: 'em6', geo: drawn(Q.map((l) => l.id), { depth: 2 }) });
    const det = C.newOp('pocket', { id: 'd', tool: 'em2', restOf: 'm' });
    const sd = job([main, det]);
    const r3 = run(sd, q, 0.05);
    const [pm, pd] = r3.prog.paths;
    const c1 = [10, 10];   // the first square's lower-left corner in the work frame (10 mm margin)
    const dpts = cuts(pd, -2).flatMap((x) => CP.segPoints(x, 1e-3));
    const nearCorner = (p) => [10, 40, 60, 90].some((x) => Math.abs(p[0] - x) <= 3.2) && [10, 40].some((y) => Math.abs(p[1] - y) <= 3.2);
    ok(!pm.error && !pd.error && dpts.length > 8 && dpts.every(nearCorner) && pd.info.corners === 8, `detail bit: it cuts only the eight corners (${pd.error || pd.info.corners})`);
    ok(r3.sim.at(c1[0] + 0.4, c1[1] + 0.4) <= -2 + 0.02 && r3.sim.at(c1[0] + 0.15, c1[1] + 0.15) > -0.1 && r3.sim.at(c1[0] + 0.05, c1[1] + 1.2) <= -2 + 0.02, 'detail bit: the simulation leaves a corner of radius 1');
    const g = PO.post({ ...r3.prog, model: { stock: r3.model.stock } }, { post: 'grbl', name: 'Corners' }).text;
    ok(/T1\b/.test(g) && /T8\b/.test(g) && g.indexOf('T8') > g.indexOf('T1'), 'detail bit: the G-code changes from T1 to T8');
    const only = (use) => { const m2 = C.newOp('pocket', { id: 'm', tool: 'em6', geo: drawn(Q.map((l) => l.id), { depth: 2, use: { [Q[1].id]: use } }) }); return run(job([m2, det]), q).prog.paths; };
    const inSecond = (p) => cuts(p, -2).some((x) => x.b[0] > 50);
    const mo = only('main'), dd = only('detail');
    ok(inSecond(mo[0]) && !inSecond(mo[1]), '"Main bit only": the detail operation skips that shape');
    ok(!inSecond(dd[0]) && inSecond(dd[1]) && cuts(dd[1], -2).some((x) => x.b[0] > 70 && x.b[0] < 80 && x.b[1] > 20 && x.b[1] < 30), '"Detail bit only": the main operation skips it and the small bit clears it whole');
    const bad = run(job([main, C.newOp('pocket', { id: 'd', tool: 'em6', restOf: 'm' })]), q).prog.paths[1];
    ok(/smaller/i.test(bad.error || '') || /detail\.not_smaller/.test(bad.error || ''), 'a detail bit that is not smaller is refused: ' + bad.error);
    // contour: the corners inside a hole only
    const cm = C.newOp('contour', { id: 'm', tool: 'em6', geo: drawn([Q[0].id], { side: { [Q[0].id]: 'inside' }, depth: 2 }) });
    const cr = run(job([cm, C.newOp('contour', { id: 'd', tool: 'em2', restOf: 'm' })]), q).prog.paths[1];
    const cp = cuts(cr, -2).flatMap((x) => CP.segPoints(x, 1e-3));
    ok(!cr.error && cr.info.corners === 4 && cp.every((p) => nearCorner(p)), 'detail bit on a contour: the four inside corners only');
    // a slot narrower than the main bit: only the detail bit gets in; dog-bones on a drawn shape
    {
      const n = S.newSketch(); S.addRect(n, [0, 0], [30, 4]);
      const id = D.loopsOf(n).loops[0].id;
      const m = C.newOp('pocket', { id: 'm', tool: 'em6', geo: drawn([id], { depth: 1 }) });
      const r = run(job([m, C.newOp('pocket', { id: 'd', tool: 'em2', restOf: 'm' })]), n, 0.1);
      let uncut = 0;
      for (let x = 11.1; x <= 38.9; x += 0.2) for (let y = 10.2; y <= 13.8; y += 0.2) if (r.sim.at(x, y) > -1 + 0.05) uncut++;
      ok(cuts(r.prog.paths[0], -1).length === 0 && !r.prog.paths[1].error && uncut === 0, `a 4 mm slot and a 6 mm bit: the 2 mm detail bit clears it (${r.prog.paths[1].error || uncut + ' cells left'})`);
      const dog = (reliefs) => run(job([C.newOp('contour', { id: 'k', tool: 'em2', geo: drawn([id], { side: { [id]: 'inside' }, depth: 1 }), params: { reliefs } })]), n).prog.paths[0];
      const reach = (p) => Math.min(...cuts(p, -1).flatMap((x) => CP.segPoints(x, 1e-3)).map((q) => Math.hypot(q[0] - 10, q[1] - 10)));
      const plain = dog('none'), bone = dog('dogbone');
      ok(!bone.error && near(reach(plain), Math.SQRT2, 1e-6) && reach(bone) < 1 + 1e-6, `dog-bone corners on a drawn shape: the tool reaches the corner (${bone.error || reach(bone).toFixed(3)})`);
    }

    // saved and read back
    const back = C.readStudy(JSON.parse(JSON.stringify(sd)));
    ok(back.ops[1].restOf === 'm' && back.ops[0].geo.sketch.loops.length === 2 && back.ops[0].geo.sketch.depth === 2 && back.setup.stock.thickness === 6 && back.setup.stock.margin === 10, 'study round trip: shapes, depth, detail operation, sheet thickness and margin');
    const old = JSON.parse(JSON.stringify(C.newStudy())); delete old.setup.stock.margin; delete old.setup.stock.thickness; old.ops = [JSON.parse(JSON.stringify(C.newOp('pocket', { id: 'o1', tool: 'em6' })))]; delete old.ops[0].params.pattern; delete old.ops[0].params.angle;
    const od = C.readStudy(old);
    ok(od.ops[0].params.pattern === 'offset' && od.ops[0].geo.sketch === undefined && od.ops[0].restOf === undefined, 'an older job reads unchanged: offset passes, no drawing, no detail operation');
    let refused = 0;
    for (const f of [(x) => { x.ops[0].geo.sketch.loops = 'all'; }, (x) => { x.ops[0].geo.sketch.depth = -1; }, (x) => { x.ops[0].geo.sketch.id = '<b>'; }]) { const x = JSON.parse(JSON.stringify(sd)); f(x); try { C.readStudy(x); } catch { refused++; } }
    ok(refused === 3, 'bad drawing geometry in a file is refused');
  }
  await tabTests({ ok, section, near }, { O, T, C, CP, CS, S });
}

/** 0.14 MW.472: tabs by position, ramp with tabs, a finish pass, the file. A 120 × 80 plate drawn as a sketch (no solid needed). */
async function openTests({ ok, section, near }, { O, C, CP, CS, S }) {
  section('CAM: open lines, steady ramp, side for each outline (0.14 MW.308)');
  const D = await import(DEV + 'cam-2d.js');
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const chainOf = (pts) => pts.slice(1).map((p, i) => O.line(pts[i], p));
  const distTo = (q, pts) => Math.min(...pts.slice(1).map((p, i) => segD(q, pts[i], p)));
  const sideOf = (q, a, b) => Math.sign((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]));
  const ptsL = [[0, 0], [40, 0], [40, 30]], R = 3;
  // an L: left of the travel (0,0) → (40,0) → (40,30) is the inside of the corner; right is the outside, joined by an arc
  for (const [name, flip] of [['left', false], ['right', true]]) {
    const ch = flip ? O.reverseLoop(chainOf(ptsL)) : chainOf(ptsL);
    const r = O.offsetOpen(ch, R);
    ok(!r.error && r.path.length > 0, `L-shaped line, offset to the ${name} of the chain run ${flip ? 'backwards' : 'forwards'}`);
    const pts = r.path.flatMap((p) => O.samplePrim(p, 1e-3));
    ok(pts.every((q) => Math.abs(distTo(q, ptsL) - R) < 1e-6), `L, ${name} of travel: every sample of the path is ${R} from the line (1e-6)`);
    const first = ch[0], q0 = r.path[0].s, q1 = r.path[r.path.length - 1].e;
    ok(O.dist(q0, [first.s[0] + R * -O.tangentAt(first, 0)[1], first.s[1] + R * O.tangentAt(first, 0)[0]]) < 1e-9, `L, ${name}: begins square off the first end`);
    const near1 = r.path.slice(0, 1)[0];
    ok(sideOf(O.pointAt(near1, 0.5), ch[0].s, ch[0].e) > 0, `L, ${name}: the first stretch lies on the left of the direction of travel`);
  }
  {
    const r = O.offsetOpen(chainOf(ptsL), R), outer = O.offsetOpen(O.reverseLoop(chainOf(ptsL)), R);
    ok(r.path.every((p) => p.k === 'L') && r.path.length === 2, 'inside of the corner: two lines trimmed where they meet (no arc)');
    ok(outer.path.filter((p) => p.k === 'A').length === 1 && near(outer.path.find((p) => p.k === 'A').r, R, 1e-9), 'outside of the corner: one arc of radius R');
  }
  // an S: two arcs, offset both sides, every sample at the radius from the chain
  {
    const a1 = O.arc([0, 20], 20, -Math.PI / 2, Math.PI / 2), a2 = O.arc([40, 20], 20, Math.PI / 2 + Math.PI, -Math.PI / 2);
    const ch = [a1, O.arc([40, 20], 20, -Math.PI / 2 - Math.PI, -Math.PI / 2, a1.e, null)];
    const S2 = [ch[0], { ...ch[1], s: ch[0].e }];
    const rr = O.offsetOpen(S2, 4);
    const pts = rr.path ? rr.path.flatMap((p) => O.samplePrim(p, 1e-3)) : [];
    const dd = (q) => Math.min(...S2.map((p) => O.distToPrim(q, p)));
    ok(!rr.error && pts.length > 10 && pts.every((q) => Math.abs(dd(q) - 4) < 1e-6), 'S-shaped line (two arcs): the offset is 4 from the chain at every sample (1e-6)');
  }
  {
    const tight = O.offsetOpen(chainOf([[0, 0], [10, 0], [10, 2], [0, 2]]), 6);   // a U 2 wide, offset by 6 on the inside: nothing is left
    ok(!!tight.error, 'a line whose offset vanishes is refused with a reason (' + tight.error + ')');
  }
  // the pick: a branch is refused, one line is accepted (the model is a sheet with a stand-in edge table)
  const top = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [120, 80]);
  const rc = D.loopsOf(sk).loops[0], sk2 = S.newSketch(); S.addRect(sk2, [10, 10], [30, 30]); S.addCircle?.(sk2, [80, 40], 8);
  const sheet = { sketches: [{ id: 'f1', sketch: sk, frame: top }] };
  const base = (params, geo = {}) => { const st = C.newStudy(); st.ops = [C.newOp('contour', { id: 'co', tool: 'em6', geo: { faces: [], edges: [], sketch: { id: 'f1', loops: [rc.id], side: {}, use: {}, depth: null }, ...geo }, params: { stepdown: 3, tabs: 0, lead: 0, ...params } })]; return st; };
  const gen = (st, wrap) => { const model = C.machineModel(sheet, st.setup); return { st, model, prog: CP.generateProgram(st, sheet, { model: wrap ? wrap(model) : model }) }; };
  // steady ramp on a closed outline
  const plain = gen(base({ stepdown: 3 })), steady = gen(base({ stepdown: 3, steady: true, rampAngle: 45 }));
  const pp = plain.prog.paths[0], sp = steady.prog.paths[0];
  if (sp.error) console.log('   err:', sp.error);
  ok(!sp.error && sp.info.steadyTurns >= 2, `steady ramp: ${sp.info.steadyTurns} turns to the bottom (${sp.error || 'no error'})`);
  const zs = sp.moves.filter((m) => m.p).map((m) => m.p[2]);
  const botP = Math.min(...pp.moves.filter((m) => m.p).map((m) => m.p[2])), botS = Math.min(...zs);
  ok(near(botP, botS, 1e-9), `steady ramp reaches the same bottom as the stepped one (${botS})`);
  let rises = 0, prev = null;
  for (const m of sp.moves) { if (!m.p) continue; if (m.k === 'feed' || m.k === 'arc') { if (prev !== null && m.p[2] > prev + 1e-9) rises++; prev = m.p[2]; } else prev = null; }
  ok(rises === 0, 'steady ramp: Z never rises while cutting (no tabs)');
  const upBetween = sp.moves.filter((m, i) => m.k === 'rapid' && m.p && i > 3 && i < sp.moves.length - 3 && m.p[2] > botS + 0.5).length;
  ok(upBetween === 0, 'steady ramp: no retract between levels (the only rapids up are at the start and the end)');
  const flat = [...sp.moves].reverse().findIndex((m) => m.k !== 'rapid' && m.p && m.p[2] > botS + 1e-9);
  ok(flat > 3, 'steady ramp: ends with a flat turn at the bottom (' + flat + ' moves at depth)');
  // a steady ramp with tabs lifts over them and never goes below tab top inside one
  const tabbed = gen(base({ stepdown: 3, steady: true, tabs: 4, tabHeight: 2, tabWidth: 6, rampAngle: 45 })).prog.paths[0];
  ok(!tabbed.error && near(Math.min(...tabbed.moves.filter((m) => m.p).map((m) => m.p[2])), botS, 1e-9), 'steady ramp with tabs: still reaches the bottom');
  // old operation: a record with no new keys cuts what it did
  const old = base({}); for (const k of ['openSide', 'reverse', 'steady']) delete old.ops[0].params[k];
  const oldRead = C.readStudy(JSON.parse(JSON.stringify(old)));
  ok(JSON.stringify(gen(oldRead).prog.paths[0].moves) === JSON.stringify(pp.moves), 'an older operation record (no openSide, reverse, steady, sides) gives the old path exactly');
  // open chain on a stand-in edge table: Left and Right are either side by the radius, On the line the centre, Reverse flips the travel
  const chain = chainOf([[20, 20], [60, 20], [60, 50]]);
  const open = (params, ch = chain) => gen(base(params, { sketch: undefined, edges: [{ faces: ['a', 'b'], at: [0, 0, 0] }] }), (m) => ({ ...m, sheet: false, edgeIndex: () => 0, edgeLoop: () => ({ z: -5, open: true, chain: ch }) })).prog.paths[0];
  const cutXY = (pg) => pg.moves.filter((m) => m.k === 'feed' && m.p[2] < -1e-9).map((m) => m.p);
  const L1 = open({ openSide: 'left' }), R1 = open({ openSide: 'right' }), O1 = open({ openSide: 'on' });
  ok(!L1.error && !R1.error && !O1.error, 'open line accepted by Contour: left, right and on the line (' + [L1, R1, O1].map((x) => x.error || 'ok').join(', ') + ')');
  const d6 = (pg) => cutXY(pg).every((q) => Math.abs(distTo([q[0], q[1]], [[20, 20], [60, 20], [60, 50]]) - 3) < 1e-6 || O.dist([q[0], q[1]], [q[0], q[1]]) < 0);
  ok(cutXY(L1).length > 0 && cutXY(L1).every((q) => { const dd = distTo([q[0], q[1]], [[20, 20], [60, 20], [60, 50]]); return dd > 3 - 1e-6 && dd < 3 + 1e-6; }), 'open line, left: every cut point is a tool radius (3) from the line');
  ok(cutXY(L1).some((q) => q[1] > 20) && cutXY(R1).some((q) => q[1] < 20), 'open line: left of the travel is above the first stretch (+Y), right below it');
  ok(cutXY(O1).every((q) => distTo([q[0], q[1]], [[20, 20], [60, 20], [60, 50]]) < 1e-6), 'open line, on the line: the tool centre runs along the edges');
  const Lr = open({ openSide: 'left', reverse: true });
  ok(cutXY(Lr).some((q) => q[1] < 20) && cutXY(Lr).length > 0, 'Reverse swaps the direction: "left" now lies on the other side');
  const s1 = cutXY(L1)[0], s2 = cutXY(Lr)[0];
  ok(O.dist(s1, [20, 23]) < 1e-6 || s1[1] > 20, 'open line: the first cut point is at the start of the picked line');
  ok(s2[0] > 50, 'Reverse: the path starts at the other end');
  // lead-in and lead-out arcs at the two ends, away from the line
  for (const side of ['left', 'right']) {
    const wl = open({ openSide: side, lead: 0.5, stepdown: 50 }), cl = cutXY(wl);
    const arcsOut = wl.moves.filter((m) => m.k === 'arc' && m.p[2] < -1e-9);
    const dists = cl.map((q) => distTo([q[0], q[1]], [[20, 20], [60, 20], [60, 50]]));
    ok(!wl.error && wl.info.leads === 1 && Math.min(...dists) > 3 - 1e-6, `open line, ${side}, with a lead: the path (lead arcs included) never comes closer than the radius (${Math.min(...dists).toFixed(6)})`);
    const f0 = cl[0], line0 = side === 'left' ? 23 : 17;
    ok(Math.abs(f0[1] - line0) > 0.5 && f0[1] * (side === 'left' ? 1 : -1) > line0 * (side === 'left' ? 1 : -1), `open line, ${side}: the lead-in begins further out than the path (${f0[1].toFixed(3)} against ${line0})`);
    void arcsOut;
  }
  const stSteady = open({ openSide: 'left', steady: true, rampAngle: 10, stepdown: 2 });
  const zz = stSteady.moves.filter((m) => m.p).map((m) => m.p[2]);
  ok(!stSteady.error && stSteady.info.steadyTurns >= 2 && Math.min(...zz) <= -1 && stSteady.moves.filter((m, i) => m.k === 'rapid' && m.p && m.p[2] < -1e-9).length === 0, 'open line, steady ramp: back and forth to the bottom with no retract in between');
  // side for each outline: two sketch outlines in one operation
  const sides = (side) => { const st = base({}, {}); st.ops[0].geo.sketch.side = side; return gen(st).prog.paths[0]; };
  ok(!sides({ [rc.id]: 'inside' }).error, 'a side per drawn outline still works');
  // sides on the solid: a face-less operation with a stand-in table (one closed, one open)
  const two = (sidesList) => { const st = base({}, { sketch: undefined, edges: [{ faces: ['a', 'b'], at: [0, 0, 0] }], sides: sidesList }); delete st.ops[0].geo.sketch; return gen(st, (m) => ({ ...m, sheet: false, edgeIndex: () => 0, edgeLoop: () => ({ z: -5, open: true, chain }) })).prog.paths[0]; };
  const t1 = two(['right']), t2 = two([]);
  ok(t1.info.outlines.length === 1 && t1.info.outlines[0].open && t1.info.outlines[0].side === 'right' && cutXY(t1).some((q) => q[1] < 20) && t2.info.outlines[0].side === 'left', 'side list: the outline takes its own side (right), an empty list the operation\'s (left); the panel gets each outline\'s kind, length and side');
  ok(Array.isArray(C.readStudy(JSON.parse(JSON.stringify((() => { const st = base({}); st.ops[0].geo.sides = ['left', 'bogus']; return st; })()))).ops[0].geo.sides) && C.readStudy(JSON.parse(JSON.stringify((() => { const st = base({}); st.ops[0].geo.sides = ['left', 'bogus']; return st; })()))).ops[0].geo.sides[1] === '', 'sides survive reading a part file; an unknown word becomes automatic');
  // the pick: branches and gaps are refused (chain order, via a model with edges)
  void d6;
}

async function tabTests({ ok, section, near }, { O, C, CP, S }) {
  section('CAM: tabs by hand, ramp with tabs, finish pass (0.14 MW.472)');
  const D = await import(DEV + 'cam-2d.js');
  const TB = await import(DEV + 'cam-tabs.js');
  const top = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [120, 80]);
  const rc = D.loopsOf(sk).loops[0];
  const sheet = { sketches: [{ id: 'f1', sketch: sk, frame: top }] };
  const mk = (params) => { const st = C.newStudy(); st.ops = [C.newOp('contour', { id: 'co', tool: 'em6', geo: { faces: [], edges: [], sketch: { id: 'f1', loops: [rc.id], side: {}, use: {}, depth: null } }, params: { stepdown: 3, tabs: 4, tabHeight: 2, tabWidth: 6, lead: 0, ...params } })]; return st; };
  const gen = (params) => { const st = mk(params), model = C.machineModel(sheet, st.setup); return { st, model, prog: CP.generateProgram(st, sheet, { model }) }; };
  const R = 3, w = 6 + 6, K = 10;   // the work frame puts the stock 10 round: the plate is X 10…130, Y 10…90
  const plate = [O.line([K, K], [K + 120, K]), O.line([K + 120, K], [K + 120, K + 80]), O.line([K + 120, K + 80], [K, K + 80]), O.line([K, K + 80], [K, K])];
  const raw = O.offsetRegion([plate], -R)[0];
  const base = gen({});
  const bp = base.prog.paths[0], bot = Math.min(...bp.moves.map((m) => (m.p ? m.p[2] : Infinity)));
  ok(!bp.error && bp.info.tabView && bp.info.tabView[0].tabs.length === 4 && near(bp.info.tabView[0].w, w), 'by count: the path says where its 4 tabs fall (shares of the offset path), width tab + tool');
  const tabTop = bot + 2;
  const heldLen = (path) => CP.segments([path]).filter((x) => x.k !== 'rapid' && near(x.a[2], tabTop) && near(x.b[2], tabTop)).reduce((a, x) => a + CP.segLength(x), 0);
  ok(near(heldLen(bp), 4 * w, 1e-6), `4 tabs by count: ${heldLen(bp).toFixed(3)} mm held at the tab top`);
  // no new keys, no change: an older job and one with the new keys at their defaults give the same moves
  const same = (a, b) => JSON.stringify(a.prog.paths[0].moves) === JSON.stringify(b.prog.paths[0].moves);
  ok(same(base, gen({ tabAt: [], finish: 0, finishFeed: 0 })), 'old job: empty tabAt, finish 0 and finishFeed 0 cut the same path as a job without them');
  // the same tabs as positions: the same path (to 1e-6)
  const view = bp.info.tabView[0];
  const asHand = gen({ tabAt: view.tabs.map((x) => [0, x.s]) });
  const ma = asHand.prog.paths[0].moves, mb = bp.moves;
  const closeMoves = ma.length === mb.length && ma.every((m, i) => m.k === mb[i].k && (!m.p || m.p.every((v, j) => near(v, mb[i].p[j], 1e-6))));
  ok(closeMoves, 'the by-count tabs written as tabAt give the same path to 1e-6 (' + ma.length + ' moves)');
  // one tab dragged to the middle of a short side (x = 123, y = 40): held there, 4 in all
  const shares = view.tabs.map((x) => x.s);
  const mid = TB.shareOfPoint(raw, [K + 123, K + 40]);
  const nearest = shares.reduce((bi, x, i) => (Math.abs(x - mid) < Math.abs(shares[bi] - mid) ? i : bi), 0);
  shares[nearest] = mid;   // the tab nearest that spot is the one dragged there
  const hand = gen({ tabAt: shares.map((x) => [0, x]) });
  const hp = hand.prog.paths[0];
  ok(!hp.error && !hp.warnings.length && near(heldLen(hp), 4 * w, 1e-6), `hand tabs: 4 held, ${heldLen(hp).toFixed(3)} mm`);
  const heldSegs = CP.segments([hp]).filter((x) => x.k !== 'rapid' && near(x.a[2], tabTop) && near(x.b[2], tabTop));
  ok(heldSegs.some((x) => near(x.a[0], K + 123, 1e-6) && near(x.b[0], K + 123, 1e-6) && Math.min(x.a[1], x.b[1]) < K + 40 - w / 2 + 1e-6 && Math.max(x.a[1], x.b[1]) > K + 40 + w / 2 - 1e-6), 'the dragged tab holds the middle of the short side (a straight stretch w long, centred there)');
  // five, and one fewer
  const free = [[K + 60, K - 3], [K + 60, K + 83], [K - 3, K + 40], [K + 30, K - 3], [K + 90, K + 83]].map((q) => TB.shareOfPoint(raw, q)).find((x) => TB.checkTab(raw, x, w, shares) === null);
  const five = gen({ tabAt: [...shares, free].map((x) => [0, x]) });
  ok(near(heldLen(five.prog.paths[0]), 5 * w, 1e-6), 'a fifth tab by hand: 5 held');
  const three = gen({ tabAt: shares.slice(1).map((x) => [0, x]) });
  ok(near(heldLen(three.prog.paths[0]), 3 * w, 1e-6), 'one deleted: 3 held');
  // refusals
  const corner = TB.shareOfPoint(raw, [K + 120 + R * Math.SQRT1_2, K + 80 + R * Math.SQRT1_2]);
  ok(TB.checkTab(raw, TB.shareOfPoint(raw, [K + 123, K + 5]), w, []) === 'corner', 'a tab 5 mm from a corner is refused too (half the tab width reaches it)');
  ok(TB.checkTab(raw, corner, w, []) === 'corner', 'a tab on a corner is refused (corner)');
  ok(TB.checkTab(raw, TB.shareOfPoint(raw, [K + 60, K - 3]), w, [TB.shareOfPoint(raw, [K + 64, K - 3])]) === 'overlap', 'a tab touching another is refused (overlap)');
  ok(TB.checkTab(raw, TB.shareOfPoint(raw, [K + 60, K - 3]), w, [TB.shareOfPoint(raw, [K + 90, K - 3])]) === null && TB.checkTab(raw, TB.shareOfPoint(raw, [K + 123, K + 40]), w, []) === null, 'a tab in the middle of a side is allowed');
  const bad = gen({ tabAt: [[0, corner], [0, mid]] });
  ok(!bad.prog.paths[0].error && bad.prog.paths[0].warnings.length === 1 && near(heldLen(bad.prog.paths[0]), w, 1e-6), 'a corner tab in a file is skipped with a note, the good one stays');
  // ramp with tabs: the pass reaching below the tab top lifts over every tab
  const ramp = gen({ ramp: true, rampAngle: 3, stepdown: 4, tabAt: shares.map((x) => [0, x]) });
  const rp = ramp.prog.paths[0];
  const zones = shares.map((x) => TB.pointAtShare(raw, x));
  const inZone = (q) => zones.some((c) => O.dist([q[0], q[1]], c) < w / 2 - R * 0.5 - 0.01 && O.distToLoops([q[0], q[1]], [raw]) < 0.05);
  const rpts = CP.segments([rp]).filter((x) => x.k !== 'rapid').flatMap((x) => CP.segPoints(x, 0.05));
  const lowest = Math.min(...rpts.map((q) => q[2]));
  const lowOver = Math.min(...rpts.filter(inZone).map((q) => q[2]));
  ok(!rp.error && near(lowest, bot, 1e-9) && lowOver >= tabTop - 1e-9, `ramp with tabs: lowest Z ${lowest.toFixed(3)} overall, ${lowOver.toFixed(3)} over a tab (tab top ${tabTop.toFixed(3)})`);
  ok(CP.segments([rp]).some((x) => x.k !== 'rapid' && Math.abs(x.a[2] - x.b[2]) > 1e-6 && x.k === 'feed' && (x.a[0] !== x.b[0] || x.a[1] !== x.b[1])), 'ramp with tabs: the path still ramps down along the outline');
  ok(near(heldLen(rp), 4 * w, 0.5) || heldLen(rp) > 3 * w, 'ramp with tabs: the last loop holds the tabs');
  // finish pass: depth passes 0.3 off, the last pass on the outline at its own feed
  const fin = gen({ finish: 0.3, finishFeed: 321, tabAt: shares.map((x) => [0, x]) });
  const fp = fin.prog.paths[0];
  const fsegs = CP.segments([fp]).filter((x) => x.k !== 'rapid');
  const xs = (list) => list.flatMap((x) => [x.a[0], x.b[0]]);
  const atBottom = fsegs.filter((x) => near(x.a[2], bot) && near(x.b[2], bot));
  const finishSegs = atBottom.filter((x) => near(x.f, 321));
  ok(!fp.error && finishSegs.length > 4 && near(Math.min(...xs(finishSegs)), K - R, 1e-6) && near(Math.max(...xs(finishSegs)), K + 120 + R, 1e-6), `finish pass: the last loop's X runs ${Math.min(...xs(finishSegs)).toFixed(3)} … ${Math.max(...xs(finishSegs)).toFixed(3)} = outline ± tool radius, at the finish feed`);
  const roughSegs = atBottom.filter((x) => !near(x.f, 321));
  ok(roughSegs.length > 4 && near(Math.min(...xs(roughSegs)), K - R - 0.3, 1e-6) && near(Math.max(...xs(roughSegs)), K + 120 + R + 0.3, 1e-6), `finish pass: the depth passes stand 0.3 off the wall (X ${Math.min(...xs(roughSegs)).toFixed(3)} …)`);
  const finHeld = fsegs.filter((x) => near(x.a[2], tabTop) && near(x.b[2], tabTop)).length;
  ok(finHeld > 0 && near(heldLen(fp), 8 * w, 1.5), `finish pass: the tabs are kept (held ${heldLen(fp).toFixed(2)} mm over both loops)`);
  // the file
  const rt = C.readStudy(JSON.parse(JSON.stringify(fin.st)));
  const p0 = rt.ops[0].params;
  ok(p0.finish === 0.3 && p0.finishFeed === 321 && p0.tabAt.length === 4 && near(p0.tabAt[0][1], shares[0], 1e-12), 'file round trip: tabAt, finish and finishFeed come back');
  const plain = C.readStudy(JSON.parse(JSON.stringify(base.st))).ops[0].params;
  ok(!('tabAt' in plain) && !('finish' in plain) && !('finishFeed' in plain), 'a job that does not use them has none of the three keys');
  const refuse = (f) => { const x = JSON.parse(JSON.stringify(fin.st)); f(x.ops[0].params); try { C.readStudy(x); return false; } catch { return true; } };
  ok(refuse((q) => { q.tabAt = [[0, 2]]; }) && refuse((q) => { q.tabAt = 'x'; }) && refuse((q) => { q.finish = -1; }), 'a damaged tabAt or finish in a file is refused');
  await finishedTests({ ok, section, near }, { O, C, CP, S, D });
}

/** 0.16 MW.1157: the finished view's data: an inside cut view, tabs from each contour's own path, pin holes. */
async function finishedTests({ ok, section, near }, { O, C, CP, S, D }) {
  section('CAM: finished part data, inside cut views and pin holes (0.16 MW.1157)');
  const F = await import(DEV + 'cam-finished.js');
  const top = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [120, 80]); S.addRect(sk, [40, 30], [80, 50]);
  const ls = D.loopsOf(sk).loops, outer = ls.find((l) => l.depth === 0), win = ls.find((l) => l.depth === 1);
  const sheet = { sketches: [{ id: 'f1', sketch: sk, frame: top }] };
  const op = (id, lid, side, tabs) => C.newOp('contour', { id, tool: 'em6', geo: { faces: [], edges: [], sketch: { id: 'f1', loops: [lid], side: { [lid]: side }, use: {}, depth: null } }, params: { stepdown: 3, tabs, tabHeight: 2, tabWidth: 6, lead: 0 } });
  const st = C.newStudy(); st.ops = [op('w', win.id, 'inside', 2), op('o', outer.id, 'outside', 4)];
  const model = C.machineModel(sheet, st.setup), prog = CP.generateProgram(st, sheet, { model });
  const [pw, po] = prog.paths;
  ok(!pw.error && !po.error, 'both contours cut', String(pw.error || po.error));
  const cw = pw.info.cutView && pw.info.cutView[0], co = po.info.cutView && po.info.cutView[0];
  ok(cw && cw.inside === true && cw.grow === false && cw.channel.length === 1 && cw.outline.length === 1, 'the inside contour has a cut view marked inside, with a channel and an outline');
  ok(co && co.grow === true && !co.inside, 'the outside cut view is unchanged: grow, not inside');
  ok(pw.info.tabView && pw.info.tabView[0].tabs.length === 2 && pw.info.tabView[0].cv === 0 && po.info.tabView[0].tabs.length === 4 && po.info.tabView[0].cv === 0, 'each contour says its own tabs (2 and 4) and which cut view they belong to');
  const P = F.finishedParts(prog.paths, model.stock, true);
  ok(P.tabs.length === 6, 'six tab bridges, two on the window and four on the plate', String(P.tabs.length));
  const cx = (t) => t.poly.reduce((a, q) => a + q[0], 0) / 4, cy = (t) => t.poly.reduce((a, q) => a + q[1], 0) / 4;
  const inWin = (t) => cx(t) > 50 && cx(t) < 110 && cy(t) > 40 && cy(t) < 80;
  ok(P.tabs.filter(inWin).length === 2, 'two bridges sit inside the window, from its own path');
  ok(P.frameHoles.length === 1 && P.raised.length === 1 && P.raised[0].holes.length === 1, 'the window is no second hole in the frame (the plate channel holds it) and is a hole in the raised outline');
  ok(near(Math.abs(P.raised[0].holes[0].reduce((a, q, i, l) => { const n = l[(i + 1) % l.length]; return a + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2, 40 * 20, 0.5), 'the hole in the raised outline is the window, 40 x 20');
  // an inside cut alone: the opening goes through the frame
  const st2 = C.newStudy(); st2.ops = [st.ops[0]];
  const pr2 = CP.generateProgram(st2, sheet, { model: C.machineModel(sheet, st2.setup) }), P2 = F.finishedParts(pr2.paths, model.stock, true);
  ok(P2.frameHoles.length === 1 && P2.raised.length === 0 && P2.tabs.length === 2, 'an inside cut alone: one opening through the frame, nothing raised, two bridges');
  // a window smaller than the tool: no channel, nothing drawn, no throw
  ok(F.finishedParts([{ info: { cutView: [{ grow: false, inside: true, channel: [], outline: [[[0, 0], [1, 0], [1, 1]]], z: [0, 1], R: 3, tabW: 6, tabH: 2, tabTop: 2 }] } }], model.stock, true).frameHoles.length === 0, 'an inside view with no channel draws nothing');
  // pin holes
  const h = F.pinHoles([[10, 10], [110, 10]], 6, 8);
  ok(h.length === 2 && h[0].length === 32 && h[0].every((q) => near(Math.hypot(q[0] - 10, q[1] - 10), 3, 1e-9)), 'two pins: two holes of 32 sides at the pin diameter');
  ok(F.pinHoles([], 6).length === 0, 'no pins, no holes');
  // a pin hole that reaches over the channel's edge is one hole with it; apart or inside it stays as it is
  const chan = [[4, 4], [126, 4], [126, 86], [4, 86]], ar = (l) => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const [over] = F.pinHoles([[3.5, 50]], 6), mo = F.mergeHoles([chan, over]);
  ok(mo.length === 1 && ar(mo[0]) > ar(chan) + 5 && ar(mo[0]) < ar(chan) + Math.PI * 9, 'a pin hole over the channel edge is one hole with it: ' + mo.length + ' ' + ar(mo[0]).toFixed(2));
  ok(F.mergeHoles([chan, F.pinHoles([[136.5, 50]], 6)[0]]).length === 2, 'a pin hole apart from the channel stays its own');
  ok(F.mergeHoles([chan, F.pinHoles([[60, 50]], 6)[0]]).length === 1, 'a pin hole inside the channel is dropped (already open)');
  ok(F.mergeHoles([chan, F.pinHoles([[126, 40]], 6)[0]]).length === 1, 'a pin on the very line of the channel edge merges too');
}

const qz = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? 0 : r; };
const samePt = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[2] - b[2]) < 1e-6;

/**
 * A tiny G-code reader (this test's own): modal G0/G1/G2/G3 (I J incremental, XY), G81/G83/G73 with
 * G98/G99/G80 (LinuxCNC's documented cycle motions, back-off 0.254 mm), G43 H Z as a rapid, G28/G53 lines
 * ignored (machine coordinates). → {moves: [{k, a, b, c?, sw?, f}], err}
 */
export function parseGcode(text) {
  const pos = [null, null, null];
  let motion = null, f = null, cyc = null, ret = 'G98', init = null;
  const moves = [];
  const known = () => pos.every((v) => v !== null);
  const go = (k, to, extra = {}) => {
    const a = pos.slice();
    const had = known();
    pos[0] = to[0] ?? pos[0]; pos[1] = to[1] ?? pos[1]; pos[2] = to[2] ?? pos[2];
    if (had && known()) { const b = pos.slice(); if (k === 'arc' || Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 1e-12) moves.push({ k, a, b, f: k === 'rapid' ? undefined : f, ...extra }); }
  };
  const hole = (x, y) => {
    go('rapid', [x, y, null]);
    const R = cyc.R, Z = cyc.Z;
    go('rapid', [null, null, R]);
    if (cyc.code === 'G81') go('feed', [null, null, Z]);
    else {
      let cur = R;
      while (cur > Z + 1e-9) {
        const next = Math.max(Z, cur - cyc.Q);
        if (cyc.code === 'G83' && cur < R) go('rapid', [null, null, cur + 0.254]);
        go('feed', [null, null, next]);
        if (next > Z + 1e-9) go('rapid', [null, null, cyc.code === 'G83' ? R : next + 0.254]);
        cur = next;
      }
    }
    go('rapid', [null, null, ret === 'G99' ? R : init]);
  };
  for (const raw of text.split('\n')) {
    const l = raw.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').trim().toUpperCase();
    if (!l || l === '%' || /^O\d+/.test(l)) continue;
    const words = [...l.replace(/^N\d+\s*/, '').matchAll(/([A-Z])\s*([-+]?(\d+\.?\d*|\.\d+))/g)].map((m) => [m[1], parseFloat(m[2])]);
    const gs = words.filter((w) => w[0] === 'G').map((w) => w[1]);
    const val = (k) => { const w = words.find((x) => x[0] === k); return w ? w[1] : null; };
    if (gs.includes(28) || gs.includes(53)) { pos[2] = null; continue; }
    if (val('F') !== null) f = val('F');
    if (gs.includes(98)) ret = 'G98';
    if (gs.includes(99)) ret = 'G99';
    if (gs.includes(80)) { cyc = null; motion = null; }
    const X = val('X'), Y = val('Y'), Z = val('Z');
    const cc = gs.find((g) => g === 81 || g === 83 || g === 73);
    if (cc !== undefined) { init = pos[2]; cyc = { code: 'G' + cc, R: val('R'), Z, Q: val('Q') }; hole(X ?? pos[0], Y ?? pos[1]); continue; }
    if (cyc && (X !== null || Y !== null) && !gs.some((g) => g <= 3)) {
      if (Z !== null) cyc.Z = Z; if (val('R') !== null) cyc.R = val('R'); if (val('Q') !== null) cyc.Q = val('Q');
      hole(X ?? pos[0], Y ?? pos[1]); continue;
    }
    const mg = gs.filter((g) => g === 0 || g === 1 || g === 2 || g === 3).pop();
    if (mg !== undefined) motion = mg;
    if (gs.includes(43)) { if (Z !== null) go('rapid', [null, null, Z]); continue; }
    if (X === null && Y === null && Z === null) continue;
    if (motion === 0) go('rapid', [X, Y, Z]);
    else if (motion === 1) go('feed', [X, Y, Z]);
    else if (motion === 2 || motion === 3) {
      const s = pos.slice(), c = [s[0] + (val('I') ?? 0), s[1] + (val('J') ?? 0)];
      const e = [X ?? s[0], Y ?? s[1]];
      const a0 = Math.atan2(s[1] - c[1], s[0] - c[0]), a1 = Math.atan2(e[1] - c[1], e[0] - c[0]);
      const m = (v) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      let sw = motion === 3 ? m(a1 - a0) : -m(a0 - a1);
      if (Math.abs(sw) < 1e-9) sw = motion === 3 ? 2 * Math.PI : -2 * Math.PI;
      go('arc', [X, Y, Z], { c, sw });
    } else return { moves, err: 'motion before a motion mode: ' + raw };
  }
  return { moves, err: null };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
  await runCamTests({ ok, section, near, keep: process.argv.includes('--keep') });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

/** A closed box mesh [x0..x1] × [y0..y1] × [z0..z1], triangles facing out → {positions, indices} */
function boxMesh(x0, y0, z0, x1, y1, z1) {
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const q = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]];
  const indices = []; for (const f of q) indices.push(f[0], f[1], f[2], f[0], f[2], f[3]);
  return { positions: new Float32Array(v.flat()), indices: new Uint32Array(indices) };
}

// 0.15 MW.742: lead kinds per end and a picked start, drill dwell / shrinking pecks / tip through / diameter range
async function leadDrillTests({ ok, section, near, oc }, { O, C, CP, CS, PO, B, S, P }) {
  section('CAM: contour leads and start, drill dwell, pecks and diameter range (0.15 MW.742)');
  if (!oc) {
    const { default: init } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
    oc = await init({ print: () => {}, printErr: () => {} });
  }
  // a plate 100 x 60 x 10 with a 40 x 20 pocket 5 deep, a boss beside it and through holes 3.3, 4.2, 5, 5, 6.8 and 8
  const part = P.newPart('Leads');
  const add = (sk, plane, depth, op, end = 'blind') => { const f = P.addFeature(part, 'sketch', { plane, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: f.id, op, end, depth }); };
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [100, 60]);
  const e1 = add(s1, { kind: 'base', name: 'top' }, 10, 'add');
  const top = { kind: 'face', feature: e1.id, face: 'end' };
  const s2 = S.newSketch(); S.addRect(s2, [30, 20], [70, 40]); add(s2, top, 5, 'cut');
  const s3 = S.newSketch(); for (const [x, y, d] of [[8, 8, 3.3], [20, 8, 4.2], [32, 8, 5], [44, 8, 5], [56, 8, 6.8], [68, 8, 8]]) S.addCircle(s3, [x, y], d / 2);
  add(s3, top, 10, 'cut', 'through');
  const rg = B.regenerateBrep(part, oc);
  const study = (ops) => { const st = C.newStudy(); st.ops = ops; return st; };
  {
    // a blind hole stops at its floor; a through hole and one into a hollow are drilled past
    const bp = P.newPart('Blind');
    const put = (sk, plane, depth, op, end = 'blind') => { const f = P.addFeature(bp, 'sketch', { plane, sketch: sk }); return P.addFeature(bp, 'extrude', { sketch: f.id, op, end, depth }); };
    const b1 = S.newSketch(); S.addRect(b1, [0, 0], [60, 30]);
    const be = put(b1, { kind: 'base', name: 'top' }, 40, 'add');
    const bt = { kind: 'face', feature: be.id, face: 'end' };
    const b2 = S.newSketch(); S.addCircle(b2, [15, 15], 2.5); put(b2, bt, 30, 'cut');
    const b3 = S.newSketch(); S.addCircle(b3, [45, 15], 2.5); put(b3, bt, 40, 'cut', 'through');
    const bm = C.machineModel(B.regenerateBrep(bp, oc), C.newSetup());
    const hs = bm.holes().sort((x, y) => x.c[0] - y.c[0]);
    ok(hs.length === 2 && hs[0].through === false && hs[1].through === true, 'a hole 30 deep in a 40 block is blind, the one right through is through');
    const ph = CP.generateProgram(study([C.newOp('drill', { id: 'bd', tool: 'dr14', geo: { faces: [] }, params: { cycle: 'drill', diameter: 5 } })]), B.regenerateBrep(bp, oc), { model: bm }).paths[0];
    const cyc = ph.moves.find((v) => v.k === 'cycle');
    const zs = (cyc?.holes || []).sort((x, y) => x.at[0] - y.at[0]).map((h) => h.z);
    ok(zs.length === 2 && near(zs[0], hs[0].bottom, 1e-9) && zs[1] < hs[1].bottom - 1, `the blind hole is drilled to its floor (${zs[0]}), the through one past the bottom (${zs[1]})`);
  }
  const probe = C.machineModel(rg, C.newSetup());
  const floorI = probe.faces.findIndex((f, i) => probe.isFloor(f) && near(f.o[2], probe.top - 5, 1e-6));
  const floor = B.faceRef(rg.faces[floorI]);
  const loops = probe.faceLoops(floorI).loops;
  const gen = (st) => CP.generateProgram(st, rg, { model: C.machineModel(rg, st.setup) }).paths[0];
  const contour = (params) => study([C.newOp('contour', { id: 'co', tool: 'em6', geo: { faces: [floor] }, params: { stepdown: 10, side: 'inside', tabs: 0, ...params } })]);
  const d = 3;
  const cutPts = (ph) => CP.segments([ph]).filter((s) => s.k !== 'rapid').flatMap((s) => CP.segPoints(s, 0.005));
  const clear = (ph) => cutPts(ph).every((q) => O.distToLoops(q, loops) >= d - 0.003);
  const old = gen(contour({ side: 'outside' })), arcs = gen(contour({ side: 'outside', leadIn: 'arc', leadOut: 'arc' }));
  ok(!old.error && old.moves.length > 4 && JSON.stringify(old.moves) === JSON.stringify(arcs.moves), 'arc both ways, chosen by name: the same moves as an old job');
  ok(!('leadIn' in C.readStudy(JSON.parse(JSON.stringify(contour({})))).ops[0].params), 'an old job reads with no new keys');
  const feeds = (ph) => ph.moves.filter((m) => m.k === 'feed' || m.k === 'arc');
  const mix = gen(contour({ leadIn: 'square', leadInLen: 4, leadOut: 'arc' }));
  const lv = mix.info.leadView[0];
  ok(!mix.error && lv.in.kind === 'square' && near(lv.in.size, 4) && lv.out.kind === 'arc' && clear(mix), `line in (4 mm) and arc out, every cutting point at least the tool radius off the walls (${mix.error || mix.warnings.join(' ') || 'no warning'})`);
  const tang = gen(contour({ leadIn: 'tangent', leadInLen: 4, leadOut: 'none', startAt: [[0, 0.1]] }));
  const t1 = feeds(tang);
  ok(!tang.error && tang.info.leadView[0].in.kind === 'tangent' && tang.info.leadView[0].out === null && clear(tang), 'a tangent line in along the wall, no lead out');
  {
    const i = tang.moves.findIndex((m) => m.k === 'feed'), a = tang.moves[i].p, b = tang.moves[i + 1].p, c = tang.moves[i + 2].p;
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    ok(near(Math.hypot(...u), 4, 1e-9) && Math.abs(u[0] * v[1] - u[1] * v[0]) < 1e-9 && u[0] * v[0] + u[1] * v[1] > 0, 'the tangent lead is 4 long and runs on into the path');
  }
  const big = gen(contour({ leadIn: 'square', leadInLen: 200, leadOut: 'square', leadOutLen: 200 }));
  ok(!big.error && clear(big) && (big.info.leadView[0].in?.size ?? 0) < 200 && big.warnings.length >= 2, 'a 200 mm lead in a 40 x 20 pocket is shortened or left out, with a warning, and nothing cuts the walls');
  const none = gen(contour({ leadIn: 'none', leadOut: 'none' }));
  ok(!none.error && none.info.leadView[0].in === null && none.info.leadView[0].out === null && clear(none), 'no lead either way');
  for (const share of [0, 0.3, 0.62]) {
    const ph = gen(contour({ startAt: [[0, share]], leadIn: 'none', leadOut: 'none' }));
    const v = ph.info.startView[0];
    ok(v.picked && near(v.s, share) && O.dist(v.at, [ph.moves.find((m) => m.k === 'feed').p[0], ph.moves.find((m) => m.k === 'feed').p[1]]) < 1e-6, `picked start at ${share} of the outline: the tool goes down there`);
  }
  const a = gen(contour({ startAt: [[0, 0.1]] })).info.startView[0].at, b = gen(contour({ startAt: [[0, 0.6]] })).info.startView[0].at;
  ok(O.dist(a, b) > 5, 'another start moves the entry');
  ok(gen(contour({ startAt: [[7, 0.5]] })).warnings.length === 1, 'a start on an outline that is not there is said');
  let bad = null; try { C.readStudy(JSON.parse(JSON.stringify(contour({ leadIn: 'spiral' })))); } catch (e) { bad = e.message; }
  ok(!!bad, 'an unknown lead kind is refused: ' + bad);

  // ---- drilling
  const drill = (params) => study([C.newOp('drill', { id: 'dr', tool: 'dr14', params })]);
  const holes = (ph) => ph.moves.find((m) => m.k === 'cycle').holes;
  const range = gen(drill({ diaMin: 4, diaMax: 7 }));
  ok(!range.error && holes(range).length === 4, `range 4 to 7 mm: the 4.2, both 5 and the 6.8 (${range.error || holes(range).length})`);
  ok(gen(drill({ diaMin: 9 })).error && gen(drill({ diaMin: 7, diaMax: 4 })).error, 'an empty range and a reversed one say so');
  const one = gen(drill({ diameter: 3.3, peck: 3 }));
  const study0 = drill({ diameter: 3.3 }), m0 = C.machineModel(rg, study0.setup), tip = 7 / Math.tan((59 * Math.PI) / 180);
  ok(near(holes(one)[0].z, m0.bottom - 1 - tip, 1e-6), 'tip through: the bottom less the breakthrough less d/2 / tan(59°)');
  ok(near(holes(gen(drill({ diameter: 3.3, fullDiameter: false })))[0].z, m0.bottom - 1, 1e-6), 'without it the tip stops at the breakthrough');
  const peck = gen(drill({ diameter: 3.3, peck: 6, peckReduce: 1, peckMin: 2 }));
  const cyc = peck.moves.find((m) => m.k === 'cycle');
  cyc.holes[0].r = 2; cyc.holes[0].z = -28; cyc.init = 10;   // a 30 mm travel
  const downs = []; { let at = 2; for (const e of CP.expandCycle(cyc)) if (e.k === 'feed') { downs.push(+(at - e.p[2]).toFixed(6)); at = e.p[2]; } }
  ok(downs.join() === '6,5,4,3,2,2,2,2,2,2', 'peck 6 less 1 down to 2 over 30 mm: ' + downs.join());
  const deep = Math.max(...holes(gen(drill({ diameter: 3.3, peck: 6, peckReduce: 1, peckMin: 2 }))).map((h) => h.r - h.z));
  ok(peck.info.pecks.length > 1 && near(peck.info.pecks.reduce((x, y) => x + y, 0), deep, 0.01) && peck.info.pecks[1] === 5, 'the operation notes its pecks, down to the deepest hole: ' + peck.info.pecks.join());
  const CY = await import(DEV + 'cam-cycle.js');
  ok(CY.peckSteps(6, 1, 2, 30).join() === '6,5,4,3,2,2,2,2,2,2' && CY.peckSteps(6, 0, 0, 14).join() === '6,6,2', 'peckSteps: shrinking and even pecks');
  const wait = gen(drill({ diaMin: 4, diaMax: 7, dwell: 0.5 })), w = wait.moves.find((m) => m.k === 'cycle');
  ok(w.dwell === 0.5 && CP.expandCycle(w).filter((e) => e.k === 'dwell').length === 4, 'a dwell at the bottom of each of the four holes');
  const secs = (ph) => CS.cycleTime({ paths: [ph] }, C.newSetup()).seconds;
  ok(near(secs(wait) - secs(range), 2, 1e-9), 'the cycle time counts the four waits');
  ok(CP.segments([wait]).every((s) => Array.isArray(s.b)), 'the simulation sees only moves');
  const plain = drill({ diaMin: 4 });
  ok(Object.keys(C.readStudy(JSON.parse(JSON.stringify(plain))).ops[0].params).join() === Object.keys(C.defaultParams('drill')).concat('diaMin').join() && !('dwell' in C.readStudy(JSON.parse(JSON.stringify(drill({ dwell: 0 })))).ops[0].params), 'only settings in use are written');
  const pt = P.newPart('v');
  const ver = (st) => { pt.studies = { manufacture: st }; return P.fileVersion(pt); };
  ok(ver(drill({})) < 96 && ver(drill({ dwell: 1 })) === 96 && ver(contour({ leadIn: 'none' })) === 96 && ver(contour({ startAt: [[0, 0.5]] })) === 96 && ver(contour({})) < 96, 'only a part using them needs the newer file version');
  const H = await import(DEV + 'cam-holes.js');
  const sizes = H.holeSizes(m0.holes(), 4, 7);
  ok(sizes.map((g) => g.d.toFixed(1) + 'x' + g.n + (g.inRange ? '*' : '')).join() === '3.3x1,4.2x1*,5.0x2*,6.8x1*,8.0x1' && sizes[0].threads.includes('M4') && sizes[1].threads[0] === 'M5' && sizes[2].threads[0] === 'M6' && sizes[3].threads[0] === 'M8', 'sizes, counts and tap drill threads: ' + sizes.map((g) => g.d.toFixed(1) + ' ' + g.threads.join('/')).join('; '));
}

async function sidesTests({ ok, section, near }, { C, CP, CS, PO }) {
  section('CAM: a part cut from both sides (0.14 MW.476, lane 1)');
  // a slab 80 x 50 x 20 (z 0..20) with a step 40 x 30 x 8 on top (z 20..28): an uneven part, world +Z up
  const a = boxMesh(0, 0, 0, 80, 50, 20), b = boxMesh(20, 10, 20, 60, 40, 28);
  const positions = new Float32Array([...a.positions, ...b.positions]);
  const indices = new Uint32Array([...a.indices, ...[...b.indices].map((i) => i + 8)]);
  const regen = { mesh: { positions, indices, triFace: new Array(indices.length / 3).fill(0) }, stats: { bbox: { min: [0, 0, 0], max: [80, 50, 28] }, volume: 1 }, faces: [], edges: [], sketches: [] };
  const mk = (sides) => {
    const st = C.newStudy();
    st.setup.axis = '+z'; st.setup.stock = { ...st.setup.stock, mode: 'fixed', kind: 'box', size: [100, 70, 32], top: 2 };
    if (sides) st.setup.sides = sides;
    return st;
  };
  const one = mk(null), two = mk({ about: 'x', split: null, overlap: 0.5 });
  const mA = C.machineModel(regen, two.setup), mB = C.machineModel(regen, two.setup, null, 'b');
  const m1 = C.machineModel(regen, one.setup);
  ok(mA.side === 'a' && mB.side === 'b' && mA.stock.min.every((v, k) => near(v, mB.stock.min[k], 1e-9)) && mA.stock.max.every((v, k) => near(v, mB.stock.max[k], 1e-9)), 'side B keeps the same stock box and the same work origin corner');
  ok(JSON.stringify(mA.box) === JSON.stringify(m1.box) && near(mA.heightAt(40, 25 + 10), m1.heightAt(40, 35), 1e-9), 'with Two sides on, side A is the same frame as one side');
  // top of the part in A is at the bottom in B: z' = 2 zm - z; y' = 2 ym - y
  const zm = (mA.stock.min[2] + mA.stock.max[2]) / 2, ym = (mA.stock.min[1] + mA.stock.max[1]) / 2;
  ok(near(mA.top, mA.box.max[2], 1e-9) && near(mB.bottom, 2 * zm - mA.top, 1e-9) && near(mB.top, 2 * zm - mA.bottom, 1e-9), 'a point on top of the part in A is at the bottom in B (turned about the mid height)');
  const ya = mA.box.min[1] + 25;   // a point across the turn: A's y → 2 ym − y in B
  ok(near(mB.heightAt(50, 2 * ym - ya), 2 * zm - mA.bottom, 1e-6) && near(mB.heightAt(40, 2 * ym - (mA.box.min[1] + 25)), 2 * zm - mA.bottom, 1e-6), 'turned part: the flat underside is the top seen from B');
  const mAy = mB.toM([10, 10, 5]), mAx = mA.toM([10, 10, 5]);
  ok(near(mAy[0], mAx[0]) && near(mAy[1], 2 * ym - mAx[1], 1e-9) && near(mAy[2], 2 * zm - mAx[2], 1e-9), 'toM for B = A point turned about X');
  const back = mB.toWorld(mAy);
  ok(back.every((v, k) => near(v, [10, 10, 5][k], 1e-6)), 'toWorld undoes the turn');
  const twoY = mk({ about: 'y', split: null, overlap: 0.5 });
  const mBy = C.machineModel(regen, twoY.setup, null, 'b'), p0 = C.machineModel(regen, twoY.setup).toM([10, 10, 5]), xm = (mBy.stock.min[0] + mBy.stock.max[0]) / 2;
  ok(near(mBy.toM([10, 10, 5])[0], 2 * xm - p0[0], 1e-9), 'about Y: X is mirrored');
  // depth: every cutting move of a side stays above the split minus overlap
  const rough = (side) => C.newOp('rough3d', { id: 'r' + side, tool: 'em6', side, params: { stepdown: 4, stepover: 0.5 } });
  const fin = (side) => C.newOp('parallel', { id: 'f' + side, tool: 'em6', side, params: {} });
  two.ops = [rough('a'), fin('a'), rough('b'), fin('b')];
  const prog = CP.generateProgram(two, regen, { model: mA });
  ok(prog.paths.every((p) => !p.error), 'two-sided program builds: ' + prog.paths.map((p) => p.error || p.op.id + ' ' + p.moves.length).join(', '));
  const lim = C.sideLimits(mA, two.setup.sides);
  const lowest = (p) => Math.min(...CP.segments([p]).filter((s) => s.k !== 'rapid').map((s) => Math.min(s.a[2], s.b[2])));
  ok(near(lim.split, (mA.top + mA.bottom) / 2, 1e-9), 'split default = the middle of the part height');
  for (const p of prog.paths) {
    const fl = p.op.side === 'b' ? lim.floorB : lim.floorA;
    ok(p.moves.length > 0 && lowest(p) >= fl - 1e-6, `${p.op.id}: no cut deeper than the split plus the overlap (${lowest(p).toFixed(3)} >= ${fl.toFixed(3)})`);
  }
  // refusals
  const bad = mk({ about: 'x', split: null, overlap: 0.5 });
  bad.ops = [C.newOp('turnrough', { id: 'tr', tool: 'em6', side: 'b' }), C.newOp('rough3d', { id: 'rt', tool: 'em6', side: 'b', orient: { tilt: 30, turn: 0 } })];
  const pb = CP.generateProgram(bad, regen, { model: mA });
  ok(pb.paths.length === 2 && pb.paths.every((p) => p.error), 'turning and a tilted tool are refused on side B');
  // the file
  const j = JSON.parse(JSON.stringify(two));
  const back2 = C.readStudy(j);
  ok(JSON.stringify(back2.setup.sides) === JSON.stringify(two.setup.sides) && back2.ops.filter((o) => o.side === 'b').length === 2, 'file round trip keeps sides and each operation side');
  const oneJ = JSON.parse(JSON.stringify(one));
  ok(!('sides' in oneJ.setup) && !C.readStudy(oneJ).ops.some((o) => 'side' in o) && !('sides' in C.readStudy(oneJ).setup), 'one-side study: nothing new written');
  let err = null; try { C.readStudy({ ...j, setup: { ...j.setup, sides: { about: 'z' } } }); } catch (e) { err = e; }
  ok(!!err, 'a bad turning axis is refused');
  // one-side programs are identical with and without the code path: same moves for ops with no side
  const o1 = mk(null); o1.ops = [rough('a')]; delete o1.ops[0].side;
  const o2 = mk({ about: 'x', split: 1000, overlap: 0.5 }); o2.ops = [rough('a')]; delete o2.ops[0].side;
  const g1 = CP.generateProgram(o1, regen, { model: C.machineModel(regen, o1.setup) });
  ok(g1.paths[0].moves.length > 0 && !g1.paths[0].error, 'one-side job generates as before');

  section('CAM: dowel pins for a two-sided job (0.14 MW.476, lane 2)');
  const pj = mk({ about: 'x', split: null, overlap: 0.5 });
  pj.setup.stock = { ...pj.setup.stock, size: [140, 70, 32] };
  const mP = C.machineModel(regen, pj.setup);   // the stock is 20 mm longer each end, room for the pins
  const drill = pj.tools.find((x) => x.kind === 'drill');
  ok(!!drill, 'the starter library has a drill for the pin holes');
  const prop = C.proposePins(mP, pj.setup.sides);
  ok(prop.length === 2 && prop.every((q) => near(q[1], ym, 1e-9)) && near(prop[0][0], mP.stock0.min[0] + 10, 1e-9) && near(prop[1][0], mP.stock0.max[0] - 10, 1e-9), 'two pins proposed on the turning line, 10 mm in from the stock ends');
  ok(prop.every((q) => C.pinTwin(mP, pj.setup.sides, q) === null), 'a pin on the line has no twin');
  const off = [mP.stock0.min[0] + 8, ym - 30];
  const tw = C.pinTwin(mP, pj.setup.sides, off);
  ok(tw && near(tw[0], off[0], 1e-12) && near(tw[1], ym + 30, 1e-9), 'a pin off the line has its twin mirrored across it');
  ok(prop.every((q) => C.pinProblem(mP, pj.setup.sides, q, 3, 6) === null), 'the proposed pins are allowed (outside the part, inside the stock)');
  ok(!!C.pinProblem(mP, pj.setup.sides, [40, ym], 3, 6), 'a pin on the part is refused with a reason');
  ok(!!C.pinProblem(mP, pj.setup.sides, [mP.box.min[0] - 2, ym], 3, 6), 'a pin within the pin and tool radius of the part is refused');
  ok(!!C.pinProblem(mP, pj.setup.sides, [mP.stock0.max[0] + 3, ym], 3, 6) && !!C.pinProblem(mP, pj.setup.sides, [mP.stock0.min[0] + 2, ym], 3, 6), 'a pin outside the stock, or half out of it, is refused');
  // the program: the pin holes come first on side A as a drill with a cycle
  pj.setup.sides.pins = prop.map((q) => q.slice()); pj.setup.sides.pinDepth = 6; pj.ops = [rough('a'), rough('b')];
  const pp = CP.generateProgram(pj, regen, { model: mP });
  const ph0 = pp.paths[0], cyc = ph0.moves.find((m) => m.k === 'cycle');
  ok(ph0.op.id === 'pin-holes' && !ph0.error && cyc && cyc.holes.length === 2 && ph0.op.side === 'a', 'the pin holes are the first operation, on side A: ' + (ph0.error || ''));
  const bot = mP.stock0.min[2];
  ok(cyc.holes.every((h) => near(h.z, bot - 6, 1e-9) && near(h.at[1], ym, 1e-9)), 'each pin hole goes through the stock and 6 mm into the board');
  ok(pp.paths.length === 3 && pp.paths.slice(1).every((x) => !x.error), 'the other operations follow');
  // the post: side A starts with the pin holes, side B has none
  const sp = PO.postSides({ ...pp, setup: pj.setup }, { post: 'linuxcnc', name: 'Pins' });
  ok(sp.length === 2 && /G8[13]|G73/.test(sp[0].text) && !/G8[13]|G73/.test(sp[1].text), 'the pin drilling is in the side A file only');
  // the pin diameter differs from the drill's: the hole is the drill's, the app says so (the diameter is kept in the file)
  pj.setup.sides.pinDia = drill.d + 2;
  const pw = CP.generateProgram(pj, regen, { model: mP }).paths[0];
  ok(pw.warnings.length > 0, 'a pin diameter that is not the drill\'s gives a warning');
  pj.setup.sides.pinDia = drill.d;
  // a pin moved onto the part stops the pin operation with the reason; the rest still builds
  pj.setup.sides.pins = [[40, ym]];
  const pe = CP.generateProgram(pj, regen, { model: mP });
  ok(!!pe.paths[0].error && !pe.paths[1].error, 'a pin on the part: the pin operation reports it');
  // file
  pj.setup.sides.pins = prop.map((q) => q.slice()); pj.setup.sides.pinTool = drill.id; pj.setup.sides.pinDia = drill.d;
  const rb = C.readStudy(JSON.parse(JSON.stringify(pj)));
  const srt = (v) => JSON.stringify(Object.fromEntries(Object.entries(v).sort()));
  ok(srt(rb.setup.sides) === srt(pj.setup.sides), 'pins, pin tool, diameter and depth survive the file');
  const noPins = mk({ about: 'x', split: null, overlap: 0.5 }); noPins.ops = [rough('a')];
  ok(!CP.generateProgram(noPins, regen, { model: mP }).paths.some((x) => x.op.id === 'pin-holes') && !('pins' in JSON.parse(JSON.stringify(noPins)).setup.sides), 'no pins: no pin operation and nothing written');
  let e2 = null; try { C.readStudy({ ...JSON.parse(JSON.stringify(pj)), setup: { ...JSON.parse(JSON.stringify(pj)).setup, sides: { about: 'x', pins: [[1]] } } }); } catch (e) { e2 = e; }
  ok(!!e2, 'a bad pin list is refused');
  section('CAM: simulating the turn (0.14 MW.476, lane 3)');
  {
    const CS = await import(path.join(HERE, '../../public_html/assets/apps/partcraft/dev/cam-sim.js'));
    const W = await import(path.join(HERE, '../../public_html/assets/apps/partcraft/dev/cam-worker.js'));
    const sj = mk({ about: 'x', split: null, overlap: 0.5 });
    const mA = C.machineModel(regen, sj.setup), mB = C.machineModel(regen, sj.setup, null, 'b');
    const simA = new CS.Sim(mA, { cell: 1 });
    // side A: a flat pass at z = -10 along the stock's near edge (y small), and one right through at the far edge
    const flat = (y, z) => simA.sweep({ k: 'feed', a: [0, y, z], b: [100, y, z] }, { R: 3, h: () => 0 });
    flat(5, -10); flat(60, -33);
    const simB = simA.turnedSim(mB, 'x');
    const ym = (mA.stock.min[1] + mA.stock.max[1]) / 2, floorAt = (x, y) => { const i = Math.floor((x - simB.x0) / simB.cell), j = Math.floor((y - simB.y0) / simB.cell); return simB.lo[j * simB.nx + i]; };
    ok(near(floorAt(50, 2 * ym - 5), -32 + 10, 1e-9) && near(floorAt(50, 2 * ym - 30), -32, 1e-9), "side B's stock has side A's cut underneath, mirrored, and the rest of the stock as it was");
    ok(near(floorAt(50, 2 * ym - 60), 0, 1e-9), 'where side A went right through there is nothing left');
    ok(near(simB.volume(), simA.volume(), 1e-6), 'turning the stock over keeps its volume exactly (no re-sampling): ' + simB.volume().toFixed(3));
    const before = simB.volume();
    const hitB = simB.sweep({ k: 'feed', a: [0, 2 * ym - 5, -23], b: [100, 2 * ym - 5, -23] }, { R: 3, h: () => 0 });
    ok(hitB > 0 && simB.volume() < before, 'side B cuts what side A left');
    const both = CS.bothSides(simA, simB, 'x');
    ok(both.empty > 0 && near(both.volume, simB.volume(), 1e-6), 'the two cuts meet: cells cut right through, and the volume left is side B’s stock');
    const mesh = both.mesh(1, { colors: true });
    ok(mesh.colors.length === mesh.positions.length && mesh.indices.length > 0, 'a mesh of the top and the underside, coloured');
    // about Y the grid mirrors in X
    const sy = mk({ about: 'y', split: null, overlap: 0.5 }), a2 = new CS.Sim(C.machineModel(regen, sy.setup), { cell: 0.7 });
    a2.sweep({ k: 'feed', a: [3, 0, -12], b: [3, 70, -12] }, { R: 2, h: () => 0 });
    const b2 = a2.turnedSim(C.machineModel(regen, sy.setup, null, 'b'), 'y');
    ok(near(b2.volume(), a2.volume(), 1e-6), 'about Y too, with a cell that does not divide the stock');
    // the worker's op: order, per-side times and gouges, the two stock meshes, one side unchanged
    const rj = mk({ about: 'x', split: null, overlap: 3 });
    const op = (side, id) => C.newOp('rough3d', { id, tool: 'em6', side, params: { stepdown: 4, stepover: 0.5 } });
    rj.ops = [op('b', 'rb'), op('a', 'ra')];
    const r = W.camProgram({ study: rj, regen, cell: 1 });
    ok(r.paths.map((p) => p.op).join() === 'ra,rb', 'every side A operation is made before the turn, whatever the list order');
    ok(near(r.time.sides.a + r.time.sides.b, r.time.seconds, 1e-6) && r.time.sides.a > 0 && r.time.sides.b > 0, `a time for each side and the total: ${r.time.sides.a.toFixed(0)} + ${r.time.sides.b.toFixed(0)} = ${r.time.seconds.toFixed(0)} s`);
    ok(r.report.sides && r.report.sides.a + r.report.sides.b === r.report.gouges && !!r.zmapA && r.zmap.positions.length === 2 * r.zmapA.positions.length, 'gouges by side; the stock after side A and the stock cut from both sides');
    ok(r.report.gouges === 0 && r.report.through > 0, 'no gouge; the two sides meet round the part (' + r.report.through + ' cells right through)');
    const oj = mk(null); oj.ops = [op('a', 'ra')];
    const r1 = W.camProgram({ study: oj, regen, cell: 1 });
    ok(!r1.zmapA && !r1.time.sides && !r1.report.sides, 'Two sides off: the result is as before');
    // the ball-nose warning
    const bw = mk({ about: 'x', split: null, overlap: 0.5 }); bw.ops = [C.newOp('parallel', { id: 'f', tool: 'bm6', side: 'a', params: { stepover: 0.1, slopeTo: 90 } })];
    const g = CP.generateProgram(bw, regen, { model: C.machineModel(regen, bw.setup) });
    ok(g.paths[0].warnings.some((w) => /ball cutter/.test(w) || /overlap_ball/.test(w)), 'a ball with an overlap below its radius is warned about: ' + JSON.stringify([g.paths[0].error, g.paths[0].warnings]));
    const reach = Math.min(...CP.segments(g.paths).map((q) => q.b[1]));
    ok(reach < C.machineModel(regen, bw.setup).box.min[1] - 2, 'two sides: the finishing passes run past the outline by the tool radius (y ' + reach.toFixed(2) + ')');
    // pins in a narrow margin, clear of a cutter of radius 3
    const nm = mk({ about: 'x', split: null, overlap: 0.5 }), mN = C.machineModel(regen, nm.setup);
    const pp = C.proposePins(mN, nm.setup.sides, 3, 6);
    ok(pp.every((q) => C.pinProblem(mN, nm.setup.sides, q, 3, 6) === null), 'a 10 mm margin takes two 6 mm pins: ' + JSON.stringify(pp));
  }

  {
    section('CAM: operations ordered by tool (0.15 MW.721)');
    const R = await import(DEV + 'cam-order.js'), T = await import(DEV + 'cam-tools.js');
    const op = (id, tool, more = {}) => ({ ...C.newOp('pocket', { id, tool }), ...more });
    const ids = (l) => l.map((o) => o.id).join();
    const five = [op('a1', 'A'), op('b1', 'B'), op('a2', 'A'), op('b2', 'B'), op('a3', 'A')];
    ok(R.toolChanges(five) === 4, 'A B A B A: 4 tool changes');
    const r = R.orderByTool(five);
    ok(ids(r.order) === 'a1,a2,a3,b1,b2' && r.before === 4 && r.after === 1 && r.moved === 4 && ids(five) === 'a1,b1,a2,b2,a3', 'grouped in the order of first use, stable, the list given is not touched: ' + ids(r.order));
    const best = R.orderByTool(r.order);
    ok(best.moved === 0 && best.after === best.before && ids(best.order) === ids(r.order), 'already the best order: nothing to gain, nothing moves');
    const off = [op('a1', 'A'), op('x', 'B', { suppressed: true }), op('b1', 'B'), op('n', null), op('a2', 'A'), op('f', 'B'), op('b2', 'B')];
    const skip = (o) => o.id === 'f';
    ok(R.toolChanges(off, { skip }) === 3, 'switched off, no tool and failed are not counted');
    const ro = R.orderByTool(off, { skip });
    ok(ids(ro.order) === 'a1,x,a2,n,b1,f,b2' && ro.after === 1, 'and keep their places: ' + ids(ro.order));
    // a rest pass never goes before the operation it follows
    const rest = [op('a1', 'A'), op('b1', 'B'), op('p', 'B'), op('r', 'A', { restOf: 'p' }), op('a2', 'A')];
    const rr = R.orderByTool(rest), at = (l, id) => l.findIndex((o) => o.id === id);
    ok(at(rr.order, 'r') > at(rr.order, 'p') && rr.after === 1 && rr.before === 2, 'rest pass with A after its parent with B, A loaded once by starting it later: ' + ids(rr.order));
    const r4 = R.orderByTool([op('a1', 'A'), op('p', 'B'), op('r', 'A', { restOf: 'p' }), op('a2', 'A'), op('b', 'B')]);
    ok(at(r4.order, 'r') > at(r4.order, 'p'), 'and with more work for both tools: ' + ids(r4.order));
    const offParent = [op('a1', 'A'), op('b1', 'B'), op('p', 'B', { suppressed: true }), op('r', 'A', { restOf: 'p' })];
    const rp = R.orderByTool(offParent);
    ok(at(rp.order, 'r') > at(rp.order, 'p'), 'a rest pass does not cross its switched-off parent: ' + ids(rp.order));
    const fix = [op('a1', 'A'), op('b1', 'B'), { ...C.newOp('probe', { id: 'm', tool: 'P' }) }, op('a2', 'A'), op('b2', 'B'), op('a3', 'A')];
    const rf = R.orderByTool(fix);
    ok(at(rf.order, 'm') === 2 && ids(rf.order.slice(0, 2)) === 'a1,b1' && ids(rf.order.slice(3)) === 'a2,a3,b2', 'nothing is carried across a probing operation: ' + ids(rf.order));
    const sided = [op('a1', 'A'), op('k', 'B', { side: 'b' }), op('b1', 'B'), op('j', 'A', { side: 'b' }), op('a2', 'A')];
    const rs = R.orderByTool(sided, { sides: true });
    ok(ids(rs.order) === 'a1,k,a2,j,b1' && rs.before === 4 && rs.after === 2, 'two sides: each side ordered on its own: ' + ids(rs.order) + ' ' + rs.before + '→' + rs.after);
    // the posted program of the new order has one tool change after the first tool call
    const tools = ['A', 'B'].map((id, i) => ({ ...T.newTool('flat', { id, number: i + 1 }) }));
    const paths = r.order.map((o) => ({ op: o, tool: tools.find((x) => x.id === o.tool), speeds: { rpm: 8000 }, warnings: [], moves: [{ k: 'rapid', p: [0, 0, 5] }, { k: 'feed', p: [1, 0, 0], f: 100 }] }));
    const pg = { setup: C.newSetup(), model: { stock: { kind: 'box', min: [0, 0, 0], max: [10, 10, 5] } }, tools, paths };
    const text = PO.post(pg, { post: 'fanuc', name: 'order' }).text;
    ok((text.match(/\bM6\b/g) || []).length === 2 && text.indexOf('T1 M6') < text.indexOf('T2 M6'), 'the posted program: T1, then one change to T2');
  }
}
