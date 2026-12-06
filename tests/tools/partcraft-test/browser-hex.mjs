#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hex.mjs — the Simulation workspace on the curved hexahedral mesh (MW.15) in headless Chromium against the lab build:
 * a 100 × 10 × 10 steel cantilever set up by clicks, Mesh: Hexahedra (curved, hex-dominant), solved in the compute worker (op
 * hexSolve): the panel equals hexSolve run in Node on the same job and PL³/3EI within 1 %; the hex plot, the mesh overlay and the
 * "Hex mesh quality" row; then a plate with a hole and a thick tube (curved faces: the plain grid, then the tet-split method) with
 * their supports and loads in the saved study, solved by Solve; the textbook numbers within a few percent; a modal study falls back
 * to tets; the study and the file version (8) survive saving; no console errors.
 *   PC_EXACT=0 node tools/partcraft-test/browser-hex.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cantileverPart, helpers } from './browser-simulation.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const { facePoint, viewAs, choose, setNum } = helpers(h);
  const near = (a, b, r) => Math.abs(a - b) <= r * Math.abs(b);
  const SIM = await import(DEV + 'sim.js'), B = await import(DEV + 'brep.js'), P = await import(DEV + 'part.js'), HW = await import(DEV + 'hex-worker.js'), S = await import(DEV + 'sketch.js');
  const { default: init } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await init({ print: () => {}, printErr: () => {} });

  console.log('\n== hex: a cantilever on the hexahedral mesh, by clicks');
  await pc(() => window.partcraft.exactReady && window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'HexCantilever.partcraft.json'), JSON.stringify(await cantileverPart()));
  await built();
  await choose('simulation');
  await page.click('[data-sim-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.simulation);
  await page.selectOption('[data-sim-mesher]', 'hex');
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.mesher === 'hex');
  await page.selectOption('[data-sim-material]', 'steel');
  await setNum('[data-sim-size]', 5);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.h === 5 && window.partcraft.part.studies.simulation.material === 'steel');
  const est = Number(await page.getAttribute('[data-sim-estimate]', 'data-sim-estimate'));
  const optionTexts = await page.evaluate(() => [...document.querySelectorAll('[data-sim-mesher] option')].map((o) => o.textContent));
  ok(est === Math.round(2 * 10000 / 125) && /hexahedra of 20 nodes/.test(await page.textContent('[data-sim-estimate]')) && /20-node quadratic hexahedron/.test(await page.textContent('body')) && !(await page.$('[data-sim-refine-curved]')), `Mesh: Hexahedra; element size 5 mm: about ${est} hexahedra, the element line says 20-node quadratic hexahedron, no tet-only options`);
  ok(optionTexts.some((t) => /Hexahedra \(curved/.test(t)) && optionTexts.some((t) => /Tetrahedral/.test(t)) && optionTexts.some((t) => /Voxel/.test(t)), `the Mesh box offers ${optionTexts.join(' | ')}`);
  await viewAs('left');
  await tool('simulation-fixed');
  const left = await facePoint([-1, 0, 0]);
  await page.mouse.click(left.x, left.y);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.constraints[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  await viewAs('right');
  await tool('simulation-force');
  const right = await facePoint([1, 0, 0]);
  await page.mouse.click(right.x, right.y);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.loads[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  await page.selectOption('[data-sim-dir]', '-y');
  await setNum('[data-sim-force]', 100);
  await page.waitForFunction(() => { const l = window.partcraft.part.studies.simulation.loads[0]; return l.total === 100 && Array.isArray(l.dir) && l.dir[1] === -1; });
  await viewAs('iso');

  console.log('\n== hex: solve in the worker, results, plots');
  await tool('simulation-solve');
  await page.waitForSelector('[data-sim-max-disp]', { timeout: 180000 });
  const got = await page.evaluate(() => ({ d: Number(document.querySelector('[data-sim-max-disp]').dataset.simMaxDisp), vm: Number(document.querySelector('[data-sim-max-vm]').dataset.simMaxVm), r: document.querySelector('[data-sim-reaction]').dataset.simReaction.split(',').map(Number), table: document.querySelector('[data-sim-table]').textContent, hq: Number(document.querySelector('[data-sim-hex-quality]')?.dataset.simHexQuality), hm: document.querySelector('[data-sim-hex-quality]')?.dataset.simHexMethod }));
  await import(DEV + 'ws-simulation.js');
  const saved = P.readPart(await pc(() => window.partcraft.host.P.toJSON(window.partcraft.part)));
  const rg = B.regenerateBrep(saved, oc);
  const ref = HW.hexSolve(SIM.simJob(saved.studies.simulation, rg).job);
  ok(near(got.d, ref.maxDisp.value, 1e-6) && near(got.vm, ref.maxVm.value, 1e-6), `the panel's max displacement ${got.d.toFixed(6)} mm and von Mises ${got.vm.toFixed(3)} MPa equal hexSolve in Node (${ref.maxDisp.value.toFixed(6)}, ${ref.maxVm.value.toFixed(3)})`);
  const eb = 100 * 1e6 / (3 * 200000 * (1e4 / 12));
  ok(near(got.d, eb, 0.01), `max displacement within 1 % of PL³/3EI = ${eb.toFixed(5)} (${((got.d / eb - 1) * 100).toFixed(2)} %)`);
  ok(Math.abs(got.r[1] - 100) < 1e-4 && Math.abs(got.r[0]) < 1e-4, `reactions ${got.r.map((v) => v.toFixed(4)).join(', ')} N = the load`);
  ok(/quadratic hexahedra/.test(got.table) && /Hex mesh quality/.test(got.table) && got.hm === 'grid' && got.hq > 0.99 && /grid with boundary projection/.test(got.table) && /Principal stress range/.test(got.table), `the table: mesh in hexahedra, "Hex mesh quality" (method ${got.hm}, scaled Jacobian ${got.hq.toFixed(3)}), principal stresses`);
  if (await page.isChecked('[data-sim-deformed]')) { await page.click('[data-sim-deformed]'); await page.waitForFunction(() => window.partcraft.view.overlays.get('simulation-plot')?.userData.simPlot === 'plot'); }
  const pl = await pc(() => { const o = window.partcraft.view.overlays.get('simulation-plot'); return o ? { kind: o.userData.simPlot, tris: o.geometry.index.count / 3, col: !!o.geometry.getAttribute('color') } : null; });
  ok(pl && pl.kind === 'plot' && pl.col && pl.tris === ref.plotMesh.indices.length / 3, `the plot is the hex mesh's own boundary (${pl && pl.tris} triangles: each 8-node face as 6), coloured`);
  await page.click('[data-sim-show-mesh]');
  const ml = await pc(() => { const o = window.partcraft.view.overlays.get('simulation-mesh'); return o && o.isLineSegments ? o.geometry.index.count / 2 : 0; });
  ok(ml === ref.plotMesh.lines.length / 2, `Show mesh draws the element edges over the plot (${ml} segments)`);
  await shot('hex-cantilever-mesh');
  await page.click('[data-sim-show-mesh]');
  await page.click('[data-sim-deformed]');
  await page.waitForFunction(() => window.partcraft.view.overlays.get('simulation-plot')?.userData.simPlot === 'deformed');
  await shot('hex-cantilever-deformed');
  await page.click('[data-sim-deformed]');

  // curved parts: the study is in the file (the supports and loads on named faces), the page solves it
  const refOf = (rg2, fi) => ({ name: rg2.faces[fi].name, at: rg2.faces[fi].at.slice() });
  const planeIx = (rg2, n, at = null) => { let best = -1, bd = Infinity; rg2.faces.forEach((f, i) => { if (f.type !== 'plane' || f.n[0] * n[0] + f.n[1] * n[1] + f.n[2] * n[2] < 0.999) return; const d = at ? Math.hypot(...f.at.map((v, k) => v - at[k])) : 0; if (d < bd) { bd = d; best = i; } }); return best; };
  const partWith = (name, draw, depth) => { const part = P.newPart(name), sk = S.newSketch(); draw(sk); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth }); return part; };
  const solveInPage = async (part, label) => {
    await pc((a) => window.partcraft.openText(a.t, a.n), { t: JSON.stringify(part), n: label + '.partcraft.json' });
    await built();
    await choose('simulation');
    await page.waitForSelector('[data-sim-solve]');
    await tool('simulation-solve');
    await page.waitForSelector('[data-sim-max-vm]', { timeout: 240000 });
    return page.evaluate(() => ({ vm: Number(document.querySelector('[data-sim-max-vm]').dataset.simMaxVm), r: document.querySelector('[data-sim-reaction]').dataset.simReaction.split(',').map(Number), table: document.querySelector('[data-sim-table]').textContent, hm: document.querySelector('[data-sim-hex-quality]')?.dataset.simHexMethod, hq: Number(document.querySelector('[data-sim-hex-quality]')?.dataset.simHexQuality), mesh: document.querySelector('[data-sim-table] dd')?.textContent }));
  };

  console.log('\n== hex: a plate with a hole (curved wall, Heywood Kt), solved in the page');
  const hp = partWith('HexPlateHole', (sk) => { const l1 = S.addLine(sk, [0, 0], [95, 0]), l2 = S.addLine(sk, [105, 0], [200, 0]); S.addArc(sk, [100, 0], l2.p1, l1.p2); const l3 = S.addLine(sk, l2.p2, [200, 25]), l4 = S.addLine(sk, l3.p2, [0, 25]); S.addLine(sk, l4.p2, l1.p1); }, 2);
  const rgP = B.regenerateBrep(hp, oc);
  const sigP = 10, ktP = (2 + 0.8 ** 3) / 0.8 * sigP;
  hp.studies = { simulation: { v: 1, kind: 'static', material: 'steel', h: 2, elem: 'h8i', mesher: 'hex', modes: 4, seq: 4, constraints: [{ id: 'c1', type: 'frictionless', faces: [refOf(rgP, planeIx(rgP, [-1, 0, 0])), refOf(rgP, planeIx(rgP, [0, -1, 0], [50, 0, 1])), refOf(rgP, planeIx(rgP, [0, -1, 0], [150, 0, 1])), refOf(rgP, planeIx(rgP, [0, 0, -1]))] }], loads: [{ id: 'l1', type: 'pressure', faces: [refOf(rgP, planeIx(rgP, [1, 0, 0]))], p: -sigP }] } };
  const rp = await solveInPage(hp, 'HexPlateHole');
  ok(near(rp.vm, ktP, 0.05) && Math.abs(rp.r[0] + sigP * 50) < 1e-3 && rp.hm === 'grid' && /Hex mesh quality/.test(rp.table), `plate with a hole: max von Mises ${rp.vm.toFixed(3)} MPa within 5 % of Heywood's Kt·σ = ${ktP.toFixed(3)} (${((rp.vm / ktP - 1) * 100).toFixed(2)} %), reaction ${rp.r[0].toFixed(2)} N (= -500), the grid method (scaled Jacobian ${rp.hq.toFixed(2)})`);
  await shot('hex-plate-hole');
  await page.click('[data-sim-show-mesh]');
  const holeLines = await pc(() => { const o = window.partcraft.view.overlays.get('simulation-mesh'); return o && o.isLineSegments ? o.geometry.index.count / 2 : 0; });
  ok(holeLines > 1000, `the mesh overlay of the plate shows ${holeLines} element-edge segments`);
  await shot('hex-plate-hole-mesh');

  console.log('\n== hex: a thick tube under pressure (Lamé), solved in the page');
  const tp = partWith('HexTube', (sk) => { const l1 = S.addLine(sk, [10, 0], [20, 0]), ar = S.addArc(sk, [0, 0], l1.p2, [0, 20]), l2 = S.addLine(sk, ar.e, [0, 10]); S.addArc(sk, [0, 0], l1.p1, l2.p2); }, 10);
  const rgT = B.regenerateBrep(tp, oc);
  const cylIx = rgT.faces.findIndex((f) => f.type === 'cylinder' && Math.abs(f.r - 10) < 1e-6);
  tp.studies = { simulation: { v: 1, kind: 'static', material: 'steel', h: 7, elem: 'h8i', mesher: 'hex', modes: 4, seq: 5, constraints: [{ id: 'c1', type: 'frictionless', faces: [refOf(rgT, planeIx(rgT, [-1, 0, 0])), refOf(rgT, planeIx(rgT, [0, -1, 0])), refOf(rgT, planeIx(rgT, [0, 0, -1])), refOf(rgT, planeIx(rgT, [0, 0, 1]))] }], loads: [{ id: 'l1', type: 'pressure', faces: [refOf(rgT, cylIx)], p: 10 }] } };
  const rt = await solveInPage(tp, 'HexTube');
  const vmL = Math.sqrt(0.5 * ((16.6667 + 10) ** 2 + (-10 - 0.26 * (16.6667 - 10)) ** 2 + (0.26 * (16.6667 - 10) - 16.6667) ** 2));
  ok(near(rt.vm, vmL, 0.05) && rt.hm === 'split' && /tetrahedra cut into hexahedra/.test(rt.table), `thick tube: max von Mises ${rt.vm.toFixed(3)} MPa within 5 % of the exact bore value ${vmL.toFixed(3)} (${((rt.vm / vmL - 1) * 100).toFixed(2)} %); the grid could not make clean elements here, so the tet-split method was used (and the table says so)`);
  await shot('hex-tube');

  console.log('\n== hex: other study kinds, saving');
  await pc((t) => window.partcraft.openText(t, 'HexCantilever2.partcraft.json'), JSON.stringify(await cantileverPart()));
  await built();
  await choose('simulation');
  await page.click('[data-sim-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.simulation);
  await page.selectOption('[data-sim-mesher]', 'hex');
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.mesher === 'hex');
  await page.selectOption('[data-sim-kind]', 'modal');
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.kind === 'modal');
  const modalOpts = await page.evaluate(() => ({ v: document.querySelector('[data-sim-mesher]').value, opts: [...document.querySelectorAll('[data-sim-mesher] option')].map((o) => o.value) }));
  ok(modalOpts.v === 'tet' && !modalOpts.opts.includes('hex'), 'a natural-frequency study shows Mesh: Tetrahedral and does not offer hexahedra (they solve static studies)');
  await page.selectOption('[data-sim-kind]', 'static');
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.kind === 'static');
  ok((await page.inputValue('[data-sim-mesher]')) === 'hex', 'back to a static study: the hexahedra choice is still there');
  const back = await pc(() => { const t = window.partcraft.host.P.toJSON(window.partcraft.part); const p2 = window.partcraft.host.P.readPart(t); return { mesher: p2.studies.simulation.mesher, version: JSON.parse(typeof t === 'string' ? t : JSON.stringify(t)).version ?? JSON.parse(typeof t === 'string' ? t : JSON.stringify(t)).v }; });
  ok(back.mesher === 'hex' && back.version === 8, `the study is saved with Mesh: hex and reads back; the file says version ${back.version} (the released reader refuses it instead of dropping the choice)`);
  await choose('design');
  ok(await pc(() => window.partcraft.view.partVisible && !window.partcraft.view.overlays.size), 'back in Design: plain part, no overlays');
  const errs = h.problems.filter((m) => !/status of 429/.test(m));   // the Library's rate-limit lines are not ours
  ok(errs.length === 0, 'hex: no console errors' + (errs.length ? ':\n    ' + errs.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
