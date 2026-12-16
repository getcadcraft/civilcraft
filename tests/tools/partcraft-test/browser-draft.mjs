#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-draft.mjs — draft analysis (0.4 P21), headless Chromium: Views › Draft analysis on the flange; the legend's three
 * shares add to 100 %; the part takes vertex colours; Reverse swaps positive and negative; a picked flat face sets the pull;
 * a rebuild keeps the colours; Esc removes them; Symmetry check (MW.729); zebra stripes (move with the view) and curvature in the same card (0.4 P22);
 * not offered outside Design. No console errors.
 *   node tools/partcraft-test/browser-draft.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== draft analysis');
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(h.F.flange().part));
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const views = async (cmd) => { await page.click('details:has([data-cmd="view-section"]) > summary'); await page.click(`[data-cmd="${cmd}"]`); await page.waitForTimeout(150); };
  const shares = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-draft-pct]')].map((e) => [e.dataset.draftPct, parseFloat(e.textContent)])));
  const tinted = () => pc(() => !!window.partcraft.view.mesh?.material.vertexColors);
  await views('view-draft');
  await page.waitForSelector('[data-draft]');
  let s = await shares();
  ok(Math.abs(s.positive + s.needs + s.negative - 100) < 0.2 && s.positive > 0 && s.negative > 0 && s.needs > 0 && (await tinted()) && (await page.getAttribute('[data-cmd="view-draft"]', 'aria-checked')) === 'true', `Views › Draft analysis, pull +Y: the part is coloured; positive ${s.positive} %, needs draft ${s.needs} %, negative ${s.negative} % (adds to 100)`);
  await shot('draft-analysis');
  await page.click('[data-draft-reverse]');
  const r = await shares();
  ok(Math.abs(r.positive - s.negative) < 0.11 && Math.abs(r.negative - s.positive) < 0.11 && Math.abs(r.needs - s.needs) < 0.11, 'Reverse the pull: positive and negative swap, the walls that need draft stay');
  await page.click('[data-draft-reverse]');
  await page.fill('[data-draft-min]', '0'); await page.press('[data-draft-min]', 'Enter'); await page.waitForTimeout(100);
  const z = await shares();
  ok(z.needs < s.needs, `minimum 0°: fewer faces need draft (${z.needs} % < ${s.needs} %)`);
  // pick the disc's flat bottom face: the pull runs square to it
  await page.click('[data-draft-pick]');
  await pc(() => window.partcraft.view.view('bottom'));
  await page.waitForTimeout(100);
  const r0 = await page.locator('.pc-stage canvas').first().boundingBox();
  await page.mouse.click(r0.x + r0.width / 2 + r0.width * 0.12, r0.y + r0.height / 2);
  await page.waitForTimeout(150);
  ok((await page.inputValue('[data-draft-pull]')) === 'face', 'Pick a face, then click the flat bottom face: the pull is square to it');
  await pc(() => window.partcraft.view.view('iso'));
  // a rebuild keeps the analysis on
  await pc(() => window.partcraft.commit('Hub', () => { const f = window.partcraft.part.features.find((x) => x.type === 'revolve'); f.angle = 359; }));
  await built(); await page.waitForTimeout(150);
  ok((await tinted()) && (await page.$('[data-draft]')), 'after a rebuild the part is coloured again');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  ok(!(await page.$('[data-draft]')) && !(await tinted()), 'Esc closes it and the part takes its own colour again');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built();
  // 0.4 P22: zebra stripes and curvature from the same card
  const colorsSum = () => pc(() => { const c = window.partcraft.view.mesh?.geometry.getAttribute('color'); if (!c) return null; let s = 0; for (let i = 0; i < c.array.length; i += 7) s += c.array[i] * (i % 13 + 1); return s; });
  await views('view-zebra');
  await page.waitForSelector('[data-draft][data-analysis="zebra"]');
  const z0 = await colorsSum();
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(250);
  const z1 = await colorsSum();
  ok((await tinted()) && z0 !== null && z1 !== null && z0 !== z1 && (await page.getAttribute('[data-cmd="view-zebra"]', 'aria-checked')) === 'true', 'Views › Zebra stripes: the part is striped, and the stripes move when the view turns');
  await shot('zebra');
  await views('view-curvature');
  await page.waitForSelector('[data-draft][data-analysis="curvature"]');
  const lim = await page.getAttribute('[data-curv-limit]', 'data-curv-limit');
  ok((await tinted()) && Number(lim) > 0 && (await page.getAttribute('[data-cmd="view-zebra"]', 'aria-checked')) === 'false' && (await page.getAttribute('[data-cmd="view-curvature"]', 'aria-checked')) === 'true', `Views › Curvature switches the card to mean curvature (full colour at ±${lim} 1/mm)`);
  await shot('curvature');
  await page.selectOption('[data-analysis-mode]', 'draft'); await page.waitForTimeout(150);
  ok(await page.$('[data-draft-pull]') !== null, 'Show › Draft angle in the card goes back to the draft analysis');
  await views('view-draft'); await page.waitForTimeout(100);
  ok(!(await page.$('[data-draft]')) && !(await tinted()), 'choosing the open mode again in the menu closes it');
  await page.selectOption('[data-workspace]', 'simulation'); await page.waitForTimeout(300);
  await views('view-draft');
  ok(!(await page.$('[data-draft]')) && /Design workspace/.test(await h.statusText()), 'in another workspace it says it works on the part in Design');
  await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300);
  await symmetry(h, views, tinted);
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

/** 0.15 MW.729: Views › Symmetry check. */
async function symmetry(h, views, tinted) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== symmetry check');
  const DEV = '../../public_html/assets/apps/partcraft/dev/';
  const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const plate = (holes = []) => {
    const part = P.newPart('Plate'), sk = S.newSketch();
    S.addRect(sk, [-30, -20], [30, 20]); for (const c of holes) S.addCircle(sk, c, 4);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: f.id, depth: 20 });
    P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 30 });
    return part;
  };
  const open = async (part) => { await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), P.toJSON(part)); await built(); await page.waitForTimeout(150); await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); };
  const card = async () => { if (!(await page.$('[data-draft][data-analysis="symmetry"]'))) await views('view-symmetry'); await page.waitForSelector('[data-draft][data-analysis="symmetry"]'); };
  const counts = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-sym-class]')].map((e) => [e.dataset.symClass, Number(e.querySelector('[data-sym-count]').dataset.symCount)])));
  const is = async (twin, self, none, what) => { const c = await counts(); ok(c.twin === twin && c.self === self && c.none === none, `${what}: ${c.twin} twin, ${c.self} itself, ${c.none} nothing (want ${twin}, ${self}, ${none})`); };
  const picked = () => pc(() => (window.partcraft.multi || []).length);
  await open(plate()); await card();
  await is(2, 4, 0, 'a box, plane YZ');
  ok((await tinted()) && (await page.inputValue('[data-sym-plane]')) === 'yz' && (await page.getAttribute('[data-cmd="view-symmetry"]', 'aria-checked')) === 'true', 'the part is colored and the menu entry is checked');
  await shot('symmetry-box');
  const solid = (draw, depth) => { const part = P.newPart('A'), sk = S.newSketch(); draw(sk); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: f.id, depth }); return part; };
  await open(solid((sk) => {   // corner rounds of 2 and 3 mm
    S.addLine(sk, [-30, -20], [30, -20]); S.addLine(sk, [30, -20], [30, 17]); S.addArc(sk, [27, 17], [30, 17], [27, 20]);
    S.addLine(sk, [27, 20], [-28, 20]); S.addArc(sk, [-28, 18], [-28, 20], [-30, 18]); S.addLine(sk, [-30, 18], [-30, -20]);
  }, 20)); await card();
  await is(0, 1, 7, 'rounds of 2 and 3 mm: both rounds and their neighbors have no twin');
  await shot('symmetry-rounds');
  await open(solid((sk) => S.addCircle(sk, [0, 0], 10), 30)); await card();
  await is(0, 3, 0, 'a cylinder across the plane');
  await open(solid((sk) => { S.addCircle(sk, [-20, 0], 6); S.addCircle(sk, [20, 0], 6); }, 10)); await card();
  await is(6, 0, 0, 'two equal bosses left and right');
  await open(plate([[15, 0]])); await card();
  await is(2, 2, 3, 'a hole on one side only');
  await shot('symmetry-hole');
  await page.click('[data-sym-select="none"]');
  ok((await picked()) === 3 && /3/.test(await h.statusText()), `the Nothing row selects its faces (${await picked()}; ${await h.statusText()})`);
  await open(plate([[15, 0], [-15, 0]])); await card();
  await is(4, 4, 0, 'the hole mirrored');
  // a click on a face in the view: from the right, the +X end
  await pc(() => { window.partcraft.view.view('right'); window.partcraft.view.fit(); });
  await page.waitForTimeout(150);
  const box = await page.locator('.pc-stage canvas').first().boundingBox();
  const click = async () => { await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(150); };
  await click();
  ok((await picked()) === 2 && /twin/.test(await h.statusText()), `a click on an end face selects it and its twin (${await picked()}; ${await h.statusText()})`);
  // the picked face as the plane, then a reference plane
  await page.click('[data-draft-pick]');
  await click();
  ok((await page.inputValue('[data-sym-plane]')) === 'face', 'Pick a face, then the end face: it is the plane');
  await is(0, 1, 7, 'across the end face');
  const refId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'plane').id);
  await page.selectOption('[data-sym-plane]', 'yz');
  await is(4, 4, 0, 'back on YZ');
  await page.selectOption('[data-sym-plane]', 'ref:' + refId);
  await is(0, 1, 7, 'across a reference plane at x = 30');
  await page.selectOption('[data-sym-plane]', 'zx');
  await is(2, 6, 0, 'across ZX: top and bottom are twins, the holes on the plane are themselves');
  await page.selectOption('[data-sym-plane]', 'yz');
  await page.fill('[data-sym-tol]', '0.05'); await page.press('[data-sym-tol]', 'Enter'); await page.waitForTimeout(100);
  await page.selectOption('[data-sym-plane]', 'ref:' + refId);
  // saved, reloaded, opened again
  const text = await pc(() => JSON.stringify(window.partcraft.part));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), P.toJSON(P.readPart(JSON.parse(text)))); await built(); await card();
  ok((await page.inputValue('[data-sym-plane]')) === 'ref:' + refId && (await page.inputValue('[data-sym-tol]')) === '0.05', 'after a reload the check shows the same plane and tolerance');
  // an edit runs it again
  await pc(() => window.partcraft.commit('Depth', () => { window.partcraft.part.features.find((f) => f.type === 'extrude').depth = 25; }));
  await built(); await page.waitForTimeout(150);
  ok((await tinted()) && (await counts()).self === 1, 'after an edit the check is made again');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  ok(!(await page.$('[data-draft]')) && !(await tinted()), 'closing the card gives the part its own color back');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-draft');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
