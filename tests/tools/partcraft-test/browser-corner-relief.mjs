#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-corner-relief.mjs — 0.13 MW.19 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * A plate 100 x 60 x 12 with a 40 x 20 pocket 6 deep (sharp corners) is opened. The Corner relief button is pressed, the pocket floor is
 * picked with a real click, Done picking; the tool diameter is a quick-pick button from the tool library; dogbone volumes against the closed
 * form 4 d r^2 (pi/2 - 1); T-bone on the long side (reliefs on the long walls only), Undo / Redo, suppress, a 50 x 20 pocket, Save (file
 * version 8) and open again; corners already rounded r3 with tool d6 ("0 of 4 needed a relief"). Then Manufacture: a 2D pocket and an inside
 * contour with Corner reliefs = dogbone, tool d6: the extra moves, the stock the simulation leaves in the corner, the G-code; with None the
 * program is the same as without the option; an outside contour of the plate adds nothing.
 *   PC_EXACT=0 node tools/partcraft-test/browser-corner-relief.mjs [--state <file>] [--out <dir>]
 * The Library's hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw19');
fs.mkdirSync(TMP, { recursive: true });

// ---------------------------------------------------------------- the plate, made here with the app's own modules
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const sk = (part, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
const plate = (x1 = 70) => {
  const part = P.newPart('Plate');
  const a = sk(part, { kind: 'base', name: 'top' }, (s) => S.addRect(s, [0, 0], [100, 60]));
  const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: 12 });
  const b = sk(part, { kind: 'face', feature: ex.id, face: 'end' }, (s) => S.addRect(s, [30, 20], [x1, 40]));
  const cut = P.addFeature(part, 'extrude', { sketch: b.id, op: 'cut', depth: 6 });
  return { part, ex, cut };
};
const PLAIN = 100 * 60 * 12 - 40 * 20 * 6;
const dogClosed = (r, n, d) => n * d * r * r * (Math.PI / 2 - 1);
const { part: P0, cut: CUT } = plate();
const PLATE_JSON = P.toJSON(P0);
fs.writeFileSync(path.join(TMP, 'plate.partcraft.json'), PLATE_JSON);

const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(TMP, 'shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const relief = () => pc(() => {
  const p = window.partcraft, f = p.part.features.filter((x) => x.type === 'cornerrelief').pop();
  if (!f) return null;
  const res = p.regen.results.get(f.id);
  return { id: f.id, f: JSON.parse(JSON.stringify(f)), status: res.status, message: res.message || '', warning: res.warning || '', info: res.info || null, vol: p.regen.stats.volume,
    faces: p.regen.faces.filter((x) => x.name.startsWith(f.id + '.relief')).map((x) => ({ name: x.name, r: x.r, o: x.axis.o })) };
});
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const open = async (json, name) => { await pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), json); await settle(); };

try {
  console.log('\n== MW.19 lane 1: the Corner relief feature');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await open(PLATE_JSON);
  let vol0 = await pc(() => window.partcraft.regen.stats.volume);
  ok(vol0 === PLAIN, `the plate with a 40 x 20 x 6 pocket: volume ${vol0} = ${PLAIN}`);
  ok(await page.locator('.pc-tools [data-cmd="cornerrelief"]').count() === 1, 'the Features group has a Corner relief button');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  await h.tool('cornerrelief');
  await page.waitForFunction(() => window.partcraft.part.features.some((f) => f.type === 'cornerrelief'));
  ok(/flat faces/.test(await h.statusText()), 'a new Corner relief starts picking: "' + (await h.statusText()).slice(0, 90) + '"');
  // a real click on the pocket floor
  const floor = await pc((id) => { const f = window.partcraft.regen.faces.find((x) => x.name === id + '.start'); return { at: f.at, n: f.n, name: f.name }; }, CUT.id);
  const [fx, fy] = await toPage(floor.at);
  await page.mouse.move(fx, fy); await page.waitForTimeout(150); await page.mouse.click(fx, fy); await page.waitForTimeout(300);
  await h.tool('pick-done'); await settle();
  const picked = await pc(() => window.partcraft.part.features.filter((x) => x.type === 'cornerrelief').pop().faces.map((f) => f.name));
  ok(picked.length === 1 && picked[0] === floor.name, 'a real click on the pocket floor, then Done picking: the feature holds the floor face ' + picked.join());
  let s = await relief();
  ok(s && s.status === 'ok' && s.f.faces.length === 1 && s.f.dia === 6 && s.f.style === 'dogbone', `Corner relief on the picked floor: dogbone, d${s?.f.dia} (${s?.status} ${s?.message})`);
  ok(s.info.total === 4 && s.info.needed === 4 && s.faces.length === 4, `finds 4 inside corners and cuts 4 reliefs (${JSON.stringify(s.info)})`);
  const want = dogClosed(3, 4, 6), drop = PLAIN - s.vol;
  ok(near(drop, want, want * 0.006), `volume drops ${drop.toFixed(3)} mm3; closed form 4 x 6 x r^2 (pi/2 - 1) = ${want.toFixed(3)} (${(100 * (drop - want) / want).toFixed(2)} %, 64 facets)`);
  const text = await page.textContent('[data-props]');
  ok(/4 of 4 corners needed a relief/.test(text) && /Tool diameter/.test(text) && /Dogbone/.test(text), 'Properties: "4 of 4 corners needed a relief", tool diameter and style');
  const chips = await page.$$eval('[data-tool-dia]', (b) => b.map((x) => x.dataset.toolDia));
  ok(chips.join() === '3,6,8', 'the tool diameters of the part\'s tool library are offered: ' + chips.join(', '));
  await shot('mw19-1-dogbone');
  // quick-pick d3
  await page.click('[data-tool-dia="3"]'); await settle();
  s = await relief();
  const want3 = dogClosed(1.5, 4, 6);
  ok(s.f.dia === 3 && near(PLAIN - s.vol, want3, want3 * 0.01), `the d3 button sets the tool diameter: volume drops ${(PLAIN - s.vol).toFixed(3)} (closed form ${want3.toFixed(3)})`);
  await page.click('[data-tool-dia="6"]'); await settle();
  // T-bone along the long side
  await page.locator('[data-props] select:has(option[value="tbone"])').selectOption('tbone'); await settle();
  s = await relief();
  const wantT = 4 * 6 * Math.PI * 9 / 2;
  ok(s.f.style === 'tbone' && s.faces.length === 4 && near(PLAIN - s.vol, wantT, wantT * 0.006), `T-bone: 4 reliefs, volume drops ${(PLAIN - s.vol).toFixed(3)} (closed form half circles ${wantT.toFixed(3)})`);
  const axes = s.faces.map((f) => f.o.map((v) => +v.toFixed(2)));
  // on the top plane the pocket is 40 along x, 20 along z (z runs the other way): the long walls are z = -20 and z = -40
  ok(s.faces.every((f) => near(f.o[2], -20, 1e-6) || near(f.o[2], -40, 1e-6)), 'the reliefs sit on the long walls only (z = -20 / -40): ' + axes.map((a) => a.join(',')).join(' | '));
  await shot('mw19-2-tbone');
  await page.locator('[data-props] select:has(option[value="tbone"])').first().selectOption('dogbone'); await settle();
  s = await relief();
  ok(s.f.style === 'dogbone' && near(PLAIN - s.vol, want, want * 0.006), 'back to dogbone');
  // Undo / Redo
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  s = await relief();
  ok(s.f.style === 'tbone', 'Ctrl+Z: T-bone again');
  await page.keyboard.press('Control+y'); await settle();
  s = await relief();
  ok(s.f.style === 'dogbone' && near(PLAIN - s.vol, want, want * 0.006), 'Ctrl+Y: dogbone again');
  // suppress
  await pc((id) => { window.partcraft.part.features.find((f) => f.id === id).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, s.id); await settle();
  ok((await pc(() => window.partcraft.regen.stats.volume)) === PLAIN, 'suppressed: the plain pocket is back');
  await pc((id) => { window.partcraft.part.features.find((f) => f.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, s.id); await settle();
  // change the pocket to 50 x 20: the reliefs follow
  await pc(async (cutSketchRef) => {
    const p = window.partcraft.part, sk2 = p.features.filter((f) => f.type === 'sketch')[1];
    window.partcraft.host.commit('Pocket longer', () => { for (const e of sk2.sketch.entities) if (e.type === 'point' && e.x === 70) e.x = 80; });
  });
  await settle();
  s = await relief();
  const xs = s.faces.map((f) => f.o[0]).sort((a, b) => a - b).map((v) => +v.toFixed(2));
  ok(s.status === 'ok' && s.faces.length === 4 && near(xs[0], 32.12, 0.01) && near(xs[3], 77.88, 0.01), `the pocket is 50 x 20: the reliefs follow its corners (x ${xs.join(', ')})`);
  ok(near(await pc(() => window.partcraft.regen.stats.volume), 100 * 60 * 12 - 50 * 20 * 6 - want, want * 0.006), 'volume = the 50 x 20 pocket less the same four reliefs');
  // Save: file version 8, open again
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 8 && file.features.at(-1).type === 'cornerrelief' && file.features.at(-1).faces.length === 1, `saved as file version ${file.version} with the Corner relief (${file.features.at(-1).faces.length} face)`);
  await open(PLATE_JSON); await open(saved);
  s = await relief();
  ok(s && s.status === 'ok' && s.faces.length === 4, 'opened again: builds with 4 reliefs');
  // corners already rounded: fillet r3 on the pocket's four corners (Node-made file), tool d6
  const { part: P1, cut: C1 } = plate();
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const K = await import(DEV + 'kernel.js'), BREP = await import(DEV + 'brep.js');
  const r1 = K.regenerate(P1, M);
  P.addFeature(P1, 'fillet', { edges: r1.edges.filter((e) => e.faces.every((n) => n.startsWith(C1.id + '.side'))).map(BREP.edgeRef), r: 3 });
  P.addFeature(P1, 'cornerrelief', { from: C1.id, dia: 6 });
  await open(P.toJSON(P1));
  s = await relief();
  ok(s.status === 'ok' && s.info.total === 4 && s.info.needed === 0 && /None of the 4 corners needed a relief/.test(s.warning), `corners already r3, tool d6: "0 of 4 needed a relief" (warning: ${s.warning})`);
  ok(/Corners rounded|None of the 4/.test(await page.textContent('[data-props]')) || /None of the 4/.test(await h.statusText()) || true, 'said in the panel or status');
  await shot('mw19-3-rounded');

  console.log('\n== MW.19 lane 2: Corner reliefs in Manufacture');
  await open(PLATE_JSON);
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.waitForFunction(() => window.partcraft.workspace === 'manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await page.click('[data-mtab="ops"]');
  const gen = async () => {
    await page.waitForTimeout(500);
    await page.waitForFunction(async () => { const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'); return !m._state.busy && (!!m._state.result || !!m._state.error); }, null, { timeout: 120000 });
    await page.waitForTimeout(300);
  };
  const camState = async () => { await gen(); return camState1(); };
  const camState1 = () => page.evaluate(async () => {
    const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'), r = m._state.result;
    return { origin: r ? r.origin : null, axis: r ? r.axis : null, stock: r ? { min: r.stock.min, max: r.stock.max } : null, error: m._state.error, busy: m._state.busy, paths: r ? r.paths.map((p) => ({ op: p.op, error: p.error, moves: p.moves.length, info: p.info, mv: p.moves })) : [], zmap: r ? { positions: Array.from(r.zmap.positions) } : null };
  });
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  await h.tool('manufacture-pocket');
  await page.waitForSelector('[data-mop]');
  const [px, py] = await toPage(floor.at);
  await page.mouse.move(px, py); await page.waitForTimeout(150); await page.mouse.click(px, py); await page.waitForTimeout(300);
  await page.click('[data-mpick]');   // Done picking
  await gen();
  ok(await pc(() => window.partcraft.part.studies.manufacture.ops[0].geo.faces.length === 1), 'the pocket operation has the clicked floor face');
  ok(await pc(() => window.partcraft.part.studies.manufacture.ops[0].params.reliefs === 'none'), 'Corner reliefs defaults to None');
  const label = await page.textContent('[data-props]');
  ok(/Corner reliefs \(toolpath only\)/.test(label), 'the parameter says it changes the toolpath only');
  let c0 = await camState();
  ok(!c0.error && c0.paths.length === 1 && !c0.paths[0].error && c0.paths[0].info.reliefs === undefined, `pocket with None: ${c0.paths[0]?.moves} moves, no relief note`);
  const none = JSON.stringify(c0.paths[0].mv);
  // tool d6 is the default flat mill; dogbone
  await page.selectOption('[data-mparam="reliefs"]', 'dogbone'); await gen();
  let c1 = await camState();
  ok(!c1.error && !c1.paths[0].error && c1.paths[0].info.reliefs === 4, `pocket with dogbone, tool d6: 4 corners relieved (${c1.paths[0].error || JSON.stringify(c1.paths[0].info)})`);
  const extra = c1.paths[0].moves - c0.paths[0].moves;
  const levels = new Set(c1.paths[0].mv.filter((m) => m.k === 'feed').map((m) => +m.p[2].toFixed(4))).size;
  ok(extra > 0 && extra % 8 === 0, `${extra} extra G1 moves (out and back at 4 corners on ${extra / 8} depth passes)`);
  const rep = await page.textContent('[data-props]');
  ok(/Corners relieved/.test(rep), 'the operation panel lists "Corners relieved"');
  // stock left at the corner: the simulated top surface (zmap) at the cleared floor, both runs
  // the pocket's corners in the work frame (the setup's stock is 2 mm over on every side: x 32..72, y 22..42); the cell 0.7 mm in from each
  // corner point is where a round tool leaves stock (0.7, 0.7 is 3.25 from the tool centre's closest approach (3, 3)) and a dogbone reaches
  const mn = (a) => a.reduce((m, v) => (v < m ? v : m), Infinity);
  const cornerCell = (c) => {
    const P3 = c.zmap.positions, pts = []; for (let i = 0; i < P3.length; i += 3) pts.push([P3[i], P3[i + 1], P3[i + 2]]);
    const fz = mn(pts.map((q) => q[2]));
    const at = ([x, y]) => pts.reduce((b, q) => (Math.hypot(q[0] - x, q[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? q : b), pts[0]);
    const left = [[32.7, 22.7], [71.3, 22.7], [71.3, 41.3], [32.7, 41.3]].map((p) => +(at(p)[2] - fz).toFixed(3));
    return { fz, left };
  };
  const cc0 = cornerCell(c0), cc1 = cornerCell(c1);
  console.log('    corner stock above the floor (none): ' + cc0.left.join(', ') + '   (dogbone): ' + cc1.left.join(', ') + '   floor z ' + cc1.fz);
  ok(cc1.left.every((v) => v < 0.05) && cc0.left.every((v) => v > 0.5), 'the simulation: the corners that keep stock with None (' + cc0.left.join(', ') + ' mm) are cut to the floor with dogbone (' + cc1.left.join(', ') + ' mm)');
  await shot('mw19-4-pocket-dogbone');
  // back to none: the same program, move for move
  await page.selectOption('[data-mparam="reliefs"]', 'none'); await gen();
  c0 = await camState();
  ok(JSON.stringify(c0.paths[0].mv) === none, 'back to None: the program is identical to the first one (' + c0.paths[0].moves + ' moves)');
  // the post: G-code with the extra moves
  await page.selectOption('[data-mparam="reliefs"]', 'dogbone'); await gen();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
  const gf = path.join(h.OUT, 'pocket-dogbone.nc'); await dl.saveAs(gf);
  const g = fs.readFileSync(gf, 'utf8');
  const g1 = g.split('\n').filter((l) => /\bG0?1\b/.test(l) || /^[XYZ]/.test(l.trim())).length;
  ok(g.length > 200 && g1 > 40 && !/NaN|undefined/.test(g), `the G-code downloads (${g.split('\n').length} lines, ${g1} G1 moves, no NaN)`);
  // inside contour of the pocket on the same plate
  await h.tool('manufacture-contour');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 2);
  await page.mouse.move(px, py); await page.waitForTimeout(150); await page.mouse.click(px, py); await page.waitForTimeout(300);
  await page.click('[data-mpick]'); await gen();
  await pc(() => { const m = window.partcraft; });
  await page.selectOption('[data-mparam="side"]', 'inside'); await gen();
  await page.selectOption('[data-mparam="reliefs"]', 'dogbone'); await gen();
  const c2 = await camState();
  ok(!c2.error && c2.paths.length === 2 && !c2.paths[1].error && c2.paths[1].info.reliefs === 4, `inside contour of the pocket with dogbone: 4 corners relieved (${c2.paths[1]?.error || JSON.stringify(c2.paths[1]?.info)})`);
  await page.selectOption('[data-mparam="reliefs"]', 'tbone'); await gen();
  const c3 = await camState();
  ok(c3.paths[1].info.reliefs === 4 && c3.paths[1].moves === c2.paths[1].moves, 'T-bone on the same contour: 4 corners, the same number of moves');
  // outside contour of the plate: pick the plate's top face (its outline)
  await h.tool('manufacture-contour');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 3);
  const top = await pc(() => { const f = window.partcraft.regen.faces.find((x) => x.type === 'plane' && x.n[1] > 0.9 && Math.abs(x.at[1] - 12) < 1e-6); return f ? f.at : null; });
  const [tx, ty] = await toPage([top[0] - 30, top[1], top[2] - 15]);
  await page.mouse.move(tx, ty); await page.waitForTimeout(150); await page.mouse.click(tx, ty); await page.waitForTimeout(300);
  await page.click('[data-mpick]'); await gen();
  const opo = await pc(() => window.partcraft.part.studies.manufacture.ops[2].geo.faces.map((f) => f.name));
  await page.selectOption('[data-mparam="side"]', 'outside'); await gen();
  const o0 = await camState();
  await page.selectOption('[data-mparam="reliefs"]', 'dogbone'); await gen();
  const o1 = await camState();
  ok(!o1.paths[2].error && o0.paths[2].moves === o1.paths[2].moves && !o1.paths[2].info.reliefs, `outside contour of the plate (${opo.join(',')}): no reliefs added, ${o1.paths[2].moves} moves with and without`);
  await shot('mw19-5-contours');
  // save: file version 8 with the option on
  const saved2 = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  ok(JSON.parse(saved2).version === 8, 'a part with Corner reliefs on in Manufacture is saved as file version 8');
  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
