#!/usr/bin/env node
// gpu-with: public_html/assets/apps/partcraft/dev
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-nl-friction.mjs — MW.420 friction in a contact study, in PartCraft's real page (/lab/partcraft). Two plates 20 x 5 x 20 mm, 0.001 mm apart,
 * the lower one fixed on its far face. Simulation, Contact between pieces: the pair's Type offers "With friction" and a Coefficient box appears (typed 0.3);
 * 1000 N pressing down and 200 N sideways on the upper plate: it sticks (sideways pull in the pair about 200 N, no slip); 400 N sideways is more than
 * mu x N = 300 N: it slides, and the status line says so. The Contact state plot is offered. Save and open again keeps the coefficient.
 *   PC_EXACT=0 node tools/partcraft-test/browser-nl-friction.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== MW.420 friction in the page');
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
  const part = P.newPart('Friction plates'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [20, 5]); S.addRect(sk, [0, 5.001], [20, 10.001]);
  const f0 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: f0.id, op: 'add', end: 'blind', depth: 20 });
  await pc((t) => window.partcraft.openText(t, 'Friction plates.partcraft.json'), P.toJSON(part));
  await built();
  await page.selectOption('[data-workspace]', 'simulation');
  await page.waitForFunction(() => window.partcraft.workspace === 'simulation');
  await page.click('[data-sim-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.simulation);
  await page.selectOption('[data-sim-kind]', 'contact');
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.kind === 'contact');
  const handed = await pc(() => {
    const w = window.partcraft, rg = w.regen, ref = (f) => ({ name: f.name, at: f.at.map((v) => +v.toFixed(6)) });
    const one = (n, test) => rg.faces.filter((f) => f.type === 'plane' && f.n.every((v, k) => Math.abs(v - n[k]) < 1e-9) && test(f)).map(ref);
    const st = JSON.parse(JSON.stringify(w.part.studies.simulation));
    st.material = { name: 'Test steel', E: 200000, nu: 0.3, density: 7850, yield: 1e5 }; st.h = 6;
    st.constraints = [{ id: 'c1', type: 'fixed', faces: one([0, 0, 1], (f) => Math.abs(f.o[2]) < 1e-3) }];
    const upTop = one([0, 0, -1], (f) => Math.abs(f.o[2] + 10.001) < 1e-3);
    st.loads = [{ id: 'l1', type: 'force', faces: upTop, total: 1000, dir: [0, 0, 1] }, { id: 'l2', type: 'force', faces: upTop, total: 200, dir: [1, 0, 0] }];
    st.contacts = [{ id: 'p1', type: 'frictionless', faces: one([0, 0, 1], (f) => Math.abs(f.o[2] + 5.001) < 1e-3), master: one([0, 0, -1], (f) => Math.abs(f.o[2] + 5) < 1e-3), factor: 20 }];
    st.seq = 5;
    w.host.setStudy('simulation', st, 'Set up the plates');
    return [st.constraints[0].faces.length, upTop.length, st.contacts[0].faces.length, st.contacts[0].master.length];
  });
  ok(handed.join() === '1,1,1,1', 'the support, the loads and the pair are set: ' + handed);

  // the pair's Type, through the panel: select the pair's row first
  await page.click('[data-sim-item="p1"]');
  await page.waitForSelector('[data-nl-pair-type]');
  const opts = await page.$$eval('[data-nl-pair-type] option', (o) => o.map((x) => [x.value, x.textContent]));
  ok(opts.some(([v]) => v === 'friction') && opts.length === 3, 'the pair Type offers Frictionless, Bonded and With friction: ' + opts.map((x) => x[1]).join(' / '));
  await page.selectOption('[data-nl-pair-type]', 'friction');
  await page.waitForSelector('[data-nl-mu]');
  const mu0 = await page.inputValue('[data-nl-mu]');
  ok(mu0 === '0.2', 'the Coefficient box appears with 0.2: ' + mu0);
  await page.fill('[data-nl-mu]', '0.3'); await page.press('[data-nl-mu]', 'Tab');
  await page.waitForTimeout(400);
  ok((await pc(() => window.partcraft.part.studies.simulation.contacts[0])).mu === 0.3, 'the coefficient 0.3 is in the study');
  await shot('mw420-f1-pair');

  const solve = async () => {
    await page.waitForTimeout(300);
    if (await page.isDisabled('[data-sim-solve]')) throw new Error('Solve is off: ' + await pc(() => document.body.innerText.slice(0, 1500)));
    const t0 = Date.now();
    await page.click('[data-sim-solve]');
    await page.waitForSelector('[data-sim-progress]', { timeout: 15000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector('[data-nl-converged]') && !document.querySelector('[data-sim-progress]'), null, { timeout: 600000 });
    const r = await pc(() => {
      const row = document.querySelector('[data-nl-friction-slide]');
      return { converged: document.querySelector('[data-nl-converged]').dataset.nlConverged, slide: row ? row.dataset.nlFrictionSlide : null, slip: row ? Number(row.dataset.nlFrictionSlip) : null, row: row ? row.innerText.replace(/\s+/g, ' ') : '', status: (document.querySelector('[data-status]') || {}).textContent || '' };
    });
    console.log(`  (solved in ${((Date.now() - t0) / 1000).toFixed(0)} s) ${r.row} | ${r.status.slice(0, 140)}`);
    return r;
  };
  let r = await solve();
  ok(r.converged === 'true' && r.slip < 1e-3 && Number((/sticking (\d+) %/.exec(r.row) || [0, 0])[1]) >= 90,   // a few edge points sit at their limit and slide a hair (2e-7 mm), as in the Node hand case
     `200 N sideways under 1000 N, coefficient 0.3: sticks (${r.row})`);
  const plots = await page.$$eval('[data-sim-plot] option', (o) => o.map((x) => x.value));
  ok(plots.includes('state'), 'the Show list offers Contact state: ' + plots.join(','));
  await page.selectOption('[data-sim-plot]', 'state'); await page.waitForTimeout(600);
  await shot('mw420-f2-stick-state');
  await pc(() => { const w = window.partcraft, st = JSON.parse(JSON.stringify(w.part.studies.simulation)); st.loads[1].total = 400; w.host.setStudy('simulation', st, 'Pull sideways harder'); });
  r = await solve();
  ok(r.converged === 'false' && r.slide === 'true' && /slid/i.test(r.row + ' ' + r.status), `400 N sideways is more than 300 N: it slides, and says so (${r.status.slice(0, 120)})`);
  await shot('mw420-f3-slide');
  // save and open again
  const before = await pc(() => JSON.stringify(window.partcraft.part.studies.simulation.contacts));
  const [save] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.keyboard.press('Control+s')]);
  const saved = fs.readFileSync(await save.path(), 'utf8');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), saved);
  await built();
  const after = await pc(() => JSON.stringify(window.partcraft.part.studies.simulation.contacts));
  ok(after === before && JSON.parse(after)[0].type === 'friction' && JSON.parse(after)[0].mu === 0.3, 'saved and opened again: the pair is With friction, coefficient 0.3');
  const problems = h.problems.filter((p) => !/\b429\b/.test(p));
  ok(problems.length === 0, `no console errors (${h.problems.length - problems.length} lines with status 429 set aside)` + (problems.length ? ': ' + problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-nl-friction');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
