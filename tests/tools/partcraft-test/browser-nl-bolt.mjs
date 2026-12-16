#!/usr/bin/env node
// gpu-with: public_html/assets/apps/partcraft/dev
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-nl-bolt.mjs — MW.420 bolt preload in PartCraft's real page (/lab/partcraft): two 20 × 20 × 8 plates with one hole,
 * 0.001 mm apart. Simulation › contact study, the pair and a support handed over as a file would; Bolt preload added with the Add
 * list, its two faces picked by clicking in the view; Solve: 5000 N tension, no shear, the joint closed. Then 1000 N and 8000 N
 * pulling the plates apart; the CalculiX deck; save the part and open the saved file again. No console errors (429 lines apart).
 *   node tools/partcraft-test/browser-nl-bolt.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== MW.420 bolt preload in the page');
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
  const part = P.newPart('Bolted plates');
  for (const start of [0, 8.001]) {
    const sk = S.newSketch(); S.addRect(sk, [-10, -10], [10, 10]); S.addCircle(sk, [0, 0], 4.2);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 8, ...(start ? { start: 'offset', startOffset: start } : {}) });
  }
  await pc((t) => window.partcraft.openText(t, 'Bolted plates.partcraft.json'), P.toJSON(part));
  await built();
  await page.selectOption('[data-workspace]', 'simulation');
  await page.waitForFunction(() => window.partcraft.workspace === 'simulation');
  await page.click('[data-sim-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.simulation);
  await page.selectOption('[data-sim-kind]', 'contact');
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.kind === 'contact');
  const handed = await pc(() => {
    const w = window.partcraft, rg = w.regen, ref = (f) => ({ name: f.name, at: f.at.map((v) => +v.toFixed(6)) });
    const plane = (n, test) => rg.faces.filter((f) => f.type === 'plane' && f.n.every((v, k) => Math.abs(v - n[k]) < 1e-9) && test(f)).map(ref);
    const st = JSON.parse(JSON.stringify(w.part.studies.simulation));
    st.material = { name: 'Test steel', E: 200000, nu: 0.3, density: 7850, yield: 1e5 }; st.h = 7; st.nonlinear.steps = 2;
    // the lower plate rests on its underside and two sides (sliding supports); the upper one is held by the bolt alone
    st.constraints = [{ id: 'c1', type: 'frictionless', faces: plane([0, -1, 0], (f) => Math.abs(f.o[1]) < 1e-4) },
      { id: 'c3', type: 'frictionless', faces: plane([-1, 0, 0], (f) => f.at[1] < 8) },
      { id: 'c4', type: 'frictionless', faces: plane([0, 0, -1], (f) => f.at[1] < 8) }];
    st.contacts = [{ id: 'p2', type: 'frictionless', faces: plane([0, -1, 0], (f) => Math.abs(f.o[1] - 8.001) < 1e-4), master: plane([0, 1, 0], (f) => Math.abs(f.o[1] - 8) < 1e-4), factor: 20 }];
    st.seq = 4;
    w.host.setStudy('simulation', st, 'Set up the joint');
    return [st.constraints.map((c) => c.faces.length).join(''), st.contacts[0].faces.length, st.contacts[0].master.length];
  });
  ok(handed.join() === '111,1,1', 'the supports and the contact pair across the joint are set: ' + handed);

  // the bolt, as a person adds it
  const adds = await page.$$eval('[data-sim-add-type] option', (o) => o.map((x) => [x.value, x.textContent]));
  ok(adds.some(([v, l]) => v === 'bolt' && l === 'Bolt preload'), 'Add offers Bolt preload');
  await page.selectOption('[data-sim-add-type]', 'bolt');
  await page.click('[data-sim-add]');
  await page.waitForSelector('[data-nl-preload]');
  /** Look from a side and click the view where the model point p is drawn. */
  const clickAt = async (side, p) => {
    await pc((s) => window.partcraft.view.view(s), side);
    await page.waitForTimeout(800);
    const xy = await pc((q) => {
      const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), x = v.camera.position.clone().set(q[0], q[1], q[2]).project(v.camera);
      return [r.left + (x.x + 1) / 2 * r.width, r.top + (1 - x.y) / 2 * r.height];
    }, p);
    await page.mouse.move(xy[0], xy[1]);
    await page.mouse.click(xy[0], xy[1]);
    await page.waitForTimeout(500);
  };
  const bolt = () => pc(() => window.partcraft.part.studies.simulation.bolts[0]);
  await clickAt('top', [7, 16.001, 0]);
  let b = await bolt();
  ok(b.faces.length === 1 && b.near && Math.abs(b.near[1] - 16.001) < 0.01, `a click on the upper plate's top takes the face under the head (clicked at ${b.near})`);
  await page.click('[data-nl-pick-nut]');
  await clickAt('bottom', [7, 0, 0]);
  b = await bolt();
  ok(b.faces.length === 1 && b.nut.length === 1 && b.total === 5000 && b.d === null, 'Pick faces under the nut: the lower plate\'s underside; 5000 N, diameter from the hole');
  await page.click('[data-sim-pick]').catch(() => {});
  await pc(() => window.partcraft.view.view('iso'));
  await shot('mw420-1-bolt-set');

  const solve = async () => {
    await page.waitForTimeout(300);
    if (await page.isDisabled('[data-sim-solve]')) throw new Error('Solve is off: ' + await pc(() => document.body.innerText.slice(0, 2000)));
    const t0 = Date.now();
    await page.click('[data-sim-solve]');
    await page.waitForSelector('[data-sim-progress]', { timeout: 15000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector('[data-nl-bolts]') && !document.querySelector('[data-sim-progress]'), null, { timeout: 900000 });
    const r = await pc(() => {
      const tr = document.querySelector('[data-nl-bolt]'), j = document.querySelector('[data-nl-joint]');
      return { converged: document.querySelector('[data-nl-converged]').dataset.nlConverged, T: Number(tr.dataset.nlTension), V: Number(tr.dataset.nlShear), dT: Number(tr.dataset.nlChange), joint: j.dataset.nlJoint, force: Number(j.dataset.nlJointForce), table: document.querySelector('[data-nl-bolts]').innerText.replace(/\s+/g, ' ') };
    });
    console.log(`  (solved in ${((Date.now() - t0) / 1000).toFixed(0)} s) ${r.table}`);
    return r;
  };
  let r = await solve();
  ok(r.converged === 'true' && Math.abs(r.T - 5000) < 100 && r.V < 25 && r.joint === 'closed', `preload alone: tension ${r.T.toFixed(1)} N, shear ${r.V.toExponential(1)} N, joint ${r.joint} (${r.force.toFixed(0)} N across)`);
  await page.locator('[data-nl-bolts]').scrollIntoViewIfNeeded();
  await shot('mw420-2-preload');
  const pull = async (total) => {
    await pc((total) => {
      const w = window.partcraft, rg = w.regen, st = JSON.parse(JSON.stringify(w.part.studies.simulation));
      const top = rg.faces.filter((f) => f.type === 'plane' && f.n[1] > 0.999 && Math.abs(f.o[1] - 16.001) < 1e-4).map((f) => ({ name: f.name, at: f.at }));
      st.loads = [{ id: 'l5', type: 'force', faces: top, total, dir: [0, 1, 0] }]; st.seq = Math.max(st.seq, 5);
      w.host.setStudy('simulation', st, 'Pull the plates apart');
    }, total);
    return solve();
  };
  r = await pull(1000);
  ok(r.converged === 'true' && r.T > 5005 && r.T < 5600 && r.joint === 'closed', `1000 N apart: tension ${r.T.toFixed(1)} N (change ${r.dT.toFixed(1)} N), joint ${r.joint}`);
  r = await pull(8000);
  ok(r.converged === 'true' && Math.abs(r.T - 8000) < 80 && r.joint === 'open' && /OPEN/.test(r.table), `8000 N apart: tension ${r.T.toFixed(1)} N, the table says the joint is ${r.joint}`);
  await shot('mw420-3-open');

  // the deck: a friction pair from a file and the preload
  await pc(() => { const w = window.partcraft, st = JSON.parse(JSON.stringify(w.part.studies.simulation)); st.contacts[0].type = 'friction'; st.contacts[0].mu = 0.3; w.host.setStudy('simulation', st, 'A friction pair, as a file would hold it'); });
  await page.click('[data-export-menu] summary');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-export-menu] [data-cmd="export-ccx"]')]);
  const deck = fs.readFileSync(await dl.path(), 'utf8');
  ok((deck.match(/^\*STEP$/gm) || []).length === 2 && /\*SPRING, ELSET=BOLT1_1/.test(deck) && /\*CLOAD\n \d+, 1, 5\.0000000000e\+3\n/.test(deck) && /\*FRICTION\n 3\.0000000000e-1/.test(deck), `the CalculiX deck: two steps, the bolt's springs, 5000 N on the tightening node, friction 0.3 (${dl.suggestedFilename()})`);
  await pc(() => { const w = window.partcraft, st = JSON.parse(JSON.stringify(w.part.studies.simulation)); st.contacts[0].type = 'frictionless'; delete st.contacts[0].mu; w.host.setStudy('simulation', st, 'Frictionless again'); });

  // save and open the saved file again
  const before = await pc(() => JSON.stringify(window.partcraft.part.studies.simulation));
  const [save] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.keyboard.press('Control+s')]);
  const saved = fs.readFileSync(await save.path(), 'utf8');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), saved);
  await built();
  const after = await pc(() => JSON.stringify(window.partcraft.part.studies.simulation));
  ok(after === before && JSON.parse(after).bolts[0].total === 5000, 'saved and opened again: the study is as it was, with the bolt');
  const problems = h.problems.filter((p) => !/\b429\b/.test(p));
  ok(problems.length === 0, `no console errors (${h.problems.length - problems.length} lines with status 429 set aside)` + (problems.length ? ': ' + problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-nl-bolt');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
