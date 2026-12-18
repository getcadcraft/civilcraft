#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-params-measure.mjs — MW.899 on the lab page (/lab/partcraft): Measure two slot walls with real clicks, Make
 * parameter, a boss that uses it, the sketch dimension changed; the table (mark, no box, Show, Stop measuring), a circle's
 * diameter, the angle of two faces, the refusals, the three-pass stop, a deleted slot, save and open again, one-step undo.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw899 --lab -- tools/partcraft-test/browser-params-measure.mjs
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1900, height: 1000 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = async () => { await pc(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pc(() => window.partcraft.built()); await page.waitForTimeout(300); await pc(() => window.partcraft.built()); };
const status = () => page.textContent('[data-status]');
const params = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.params || null)));
const value = async (n) => Number((await params())?.vars.find((v) => v.name === n)?.expr);
const boss = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.id === window.__boss.sketch); const p = Object.fromEntries(f.sketch.entities.filter((e) => e.type === 'point').map((e) => [e.id, e])); const xs = Object.values(p).map((e) => e.x); return Math.max(...xs) - Math.min(...xs); });
const openText = async (t) => { await pc((t) => window.partcraft.openText(t, 'M.partcraft.json'), t); await built(); await pc(() => { const v = window.partcraft.view; v.view('iso'); v.fit(); v.camera.zoom *= 0.6; v.camera.updateProjectionMatrix(); v.render(); }); await page.waitForTimeout(400); };
/** Look at the part from direction `dir` with the point `at` in the middle, at the view's own distance (its near and far planes stay right). */
const look = async (dir, at = [0, 10, 0]) => { await pc(([dir, at]) => { const v = window.partcraft.view, c = v.camera, n = Math.hypot(...dir), far = c.position.distanceTo(v.controls.target); v.controls.target.set(...at); c.up.set(0, 1, 0); c.position.set(at[0] + dir[0] / n * far, at[1] + dir[1] / n * far, at[2] + dir[2] / n * far); c.lookAt(...at); c.updateProjectionMatrix(); v.controls.update(); v.render(); }, [dir, at]); await page.waitForTimeout(150); };
/** A real click on the model point p. */
const clickAt = async (p) => {
  const s = await pc((p) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), c = v.camera; c.updateMatrixWorld(); const q = c.position.clone().set(...p).project(c); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  await page.mouse.move(s[0], s[1]); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(250);
};
const card = () => page.locator('[data-measure]').innerText();
const measureOn = async () => { if (!(await page.locator('[data-measure]').count())) { await pc(() => document.activeElement?.blur()); await page.keyboard.press('m'); await page.waitForTimeout(200); } };
const measureOff = async () => { if (await page.locator('[data-measure]').count()) await page.click('[data-measure-close]'); };
const keep = async (name, kind) => {
  await page.click('[data-measure-keep]');
  if (kind) { const i = await pc((k) => [...document.querySelector('[data-measure-which]').options].findIndex((o) => o.textContent.startsWith(k)), kind); await page.selectOption('[data-measure-which]', String(i)); }
  await page.fill('[data-measure-name]', name); await page.press('[data-measure-name]', 'Enter'); await built();
};
/** A 60 × 40 × 20 box, a slot through its top whose width is the dimension 12, and a bore beside it. */
const partText = () => pc(() => {
  const { P, S } = window.partcraft, part = P.newPart('M'), top = { kind: 'base', name: 'top' };
  const rect = (a, b, depth, more = {}, dim = null) => { const sk = S.newSketch(); S.addRect(sk, a, b); if (dim) { const line = sk.entities.find((e) => e.type === 'line'); S.addConstraint(sk, 'distance', [line.id], dim); } const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk }); return { sketch: s.id, extrude: P.addFeature(part, 'extrude', { sketch: s.id, depth, ...more }).id }; };
  rect([-30, -20], [30, 20], 20);
  const slot = rect([-6, -25], [6, 25], 30, { op: 'cut', reverse: true }, 12);
  const sk = S.newSketch(); S.addCircle(sk, [20, 0], 4); const c = P.addFeature(part, 'sketch', { plane: top, sketch: sk }); P.addFeature(part, 'extrude', { sketch: c.id, depth: 28 });
  return { text: P.toJSON(part), slot };
});
const setSlot = async (w) => {
  await page.click(`.pc-tree [data-id="${slot.sketch}"]`); await page.click('#pc-tab-props');
  const box = page.locator(`[data-props] [data-param-key^="${slot.sketch}."]`).first();
  await box.fill(String(w)); await box.press('Enter'); await built();
};
let slot;
try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  const made = await partText(); slot = made.slot;
  await openText(made.text);

  console.log('\n== 1: the slot walls, Make parameter, a boss that uses it, the dimension changed');
  await measureOn();
  await look([-1, 1.1, 0.25]); await clickAt([6, 15, 6]);
  await look([1, 1.1, 0.25]); await clickAt([-6, 15, 6]);
  let text = await card();
  ok(/Between the faces\s*12 mm/.test(text), 'Measure reads 12 between the two walls: ' + text.replace(/\s+/g, ' ').slice(0, 220));
  const undo0 = await pc(() => window.partcraft.undoDepth);
  await keep('slotw', 'distance');
  ok(await value('slotw') === 12 && await pc(() => window.partcraft.undoDepth) === undo0 + 1, `Make parameter: slotw = ${await value('slotw')}, one undo step; "${await status()}"`);
  await pc(() => window.partcraft.view.renderNow()); await page.screenshot({ path: 'tmp/mw899-made.png' });
  await page.keyboard.press('Control+z'); await built();
  ok(!(await params())?.vars?.length, 'one Undo takes it away');
  await page.keyboard.press('Control+y'); await built();
  ok(await value('slotw') === 12, 'Redo brings it back');
  await measureOff();
  // the boss: a sketch dimension "=slotw - 0.4"
  const bt = await pc(() => { const { P, S, part } = window.partcraft; const sk = S.newSketch(); S.addRect(sk, [-27, -5], [-17, 5]); const line = sk.entities.find((e) => e.type === 'line'); S.addConstraint(sk, 'distance', [line.id], 10); const q = JSON.parse(P.toJSON(part)); const p2 = P.readPart(JSON.stringify(q)); const s = P.addFeature(p2, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p2, 'extrude', { sketch: s.id, depth: 26 }); window.__boss = { sketch: s.id }; return P.toJSON(p2); });
  await openText(bt);
  await page.click(`.pc-tree [data-id="${await pc(() => window.__boss.sketch)}"]`); await page.click('#pc-tab-props');
  const bbox = page.locator(`[data-props] [data-param-key^="${await pc(() => window.__boss.sketch)}."]`).first();
  await bbox.fill('=slotw - 0.4'); await bbox.press('Enter'); await built();
  ok(near(await boss(), 11.6), `the boss is ${await boss()} wide`);
  const u1 = await pc(() => window.partcraft.undoDepth);
  await setSlot(15);
  ok(await value('slotw') === 15 && near(await boss(), 14.6), `sketch dimension 15: slotw ${await value('slotw')}, boss ${await boss()}, with nothing else done`);
  ok(await pc(() => window.partcraft.undoDepth) === u1 + 1, 'one undo step for the change, none for the measuring');
  await page.keyboard.press('Control+z'); await built();
  ok(await value('slotw') === 12 && near(await boss(), 11.6), `Undo: slotw ${await value('slotw')}, boss ${await boss()}`);
  await page.keyboard.press('Control+y'); await built();
  ok(await value('slotw') === 15 && near(await boss(), 14.6), `Redo: slotw ${await value('slotw')}, boss ${await boss()}`);

  console.log('\n== 2: the table');
  await page.click('#pc-tab-params'); await page.waitForTimeout(200);
  const row = await pc(() => { const tr = document.querySelector('tr[data-var="slotw"]'); return { inputs: tr.querySelectorAll('input').length, mark: tr.querySelector('[data-measured-mark]')?.textContent.trim(), tip: tr.querySelector('[data-measured-mark]')?.title, val: tr.querySelector('[data-measured-value]')?.textContent, line: tr.nextElementSibling.textContent, source: !!document.querySelector('[data-source-kind="slotw"]') }; });
  ok(row.mark === 'measured on the part' && row.val === '15' && row.inputs <= 2 && !row.source && /Measures the distance between a face and a face/.test(row.line), `marked, no value box: ${JSON.stringify(row)}`);
  await page.click('[data-measured-show="slotw"]'); await page.waitForTimeout(200);
  ok(await pc(() => window.partcraft.view.overlays.has('measured-show')), 'Show highlights the two faces');
  await look([1, 1.4, 0.8]); await pc(() => window.partcraft.view.renderNow()); await page.screenshot({ path: 'tmp/mw899-show.png' });
  await page.click('[data-measured-show="slotw"]');
  ok(!(await pc(() => window.partcraft.view.overlays.has('measured-show'))), 'Show again puts it away');
  const refused = await pc(async () => { const PR = await import('/assets/apps/partcraft/dev/params.js'); const p = PR.cloneParams(window.partcraft.part.params); return [PR.driveVar(p, 'slotw', 20).error, PR.readDesignTable('name,slotw\nbig,20\n', p).error]; });
  ok(refused.every((e) => /measured on the part; change what it measures/.test(e || '')), 'typed value and design table refused: ' + refused[0]);

  console.log('\n== 3: a bore from its rim, the angle of two faces');
  await measureOn();
  await look([0.15, 1, 0.3], [20, 28, 0]); await clickAt([20, 28, 4]);
  text = await card();
  await keep('bore', 'diameter');
  ok(near(await value('bore'), 8), `bore = ${await value('bore')} (${text.replace(/\s+/g, ' ').slice(0, 120)})`);
  await measureOn(); await page.click('[data-measure-clear]').catch(() => {});
  await look([1, 1.1, 0.25]); await clickAt([-7.5, 15, 6]); await clickAt([-20, 20, 12]);
  text = await card();
  await keep('lean', 'angle');
  ok(near(await value('lean'), 90), `lean = ${await value('lean')} (${text.replace(/\s+/g, ' ').slice(0, 160)})`);
  await measureOn(); await page.click('[data-measure-clear]').catch(() => {});
  await look([0.3, 1, 0.3]); await clickAt([-20, 20, 12]);
  const why = await page.locator('[data-measure-keep-why]').textContent().catch(() => '');
  ok(await page.locator('[data-measure-keep]').isDisabled().catch(() => false) && /spot on a face is not kept/.test(why), 'one spot on a flat face: greyed, "' + why + '"');
  await page.screenshot({ path: 'tmp/mw899-greyed.png' });
  await measureOff();

  console.log('\n== 4: save and open again');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openText(saved);
  ok(await value('slotw') === 15 && near(await value('bore'), 8) && await pc(() => window.partcraft.undoDepth) === 0, `same values, no undo step, file version ${JSON.parse(saved).version}`);
  ok((await pc(() => window.partcraft.P.toJSON(window.partcraft.part))) === saved, 'the opened part saves byte for byte the same');

  console.log('\n== 5: the slot goes');
  await openText(await pc(([t, id]) => { const j = JSON.parse(t); j.features = j.features.filter((f) => f.id !== id); return JSON.stringify(j); }, [saved, slot.extrude]));
  await page.waitForFunction(() => window.ccProblems.store.list().some((p) => p.code === 'param.measured.gone'), null, { timeout: 15000 }).catch(() => {});
  const gone = await pc(() => window.ccProblems.store.list().filter((p) => p.code === 'param.measured.gone').map((p) => p.about.map((a) => a.id).join()));
  ok(await value('slotw') === 15 && gone.join(',').split(',').sort().join() === 'lean,slotw', `slotw keeps ${await value('slotw')}; Problems: what was measured is gone (${gone.join()})`);

  console.log('\n== 6: the slot depends on what it measures');
  await openText(saved);
  await page.click(`.pc-tree [data-id="${slot.sketch}"]`); await page.click('#pc-tab-props');
  const sbox = page.locator(`[data-props] [data-param-key^="${slot.sketch}."]`).first();
  await sbox.fill('=slotw + 2'); await sbox.press('Enter'); await built(); await page.waitForTimeout(500);
  const after = await value('slotw'), stuck = await status(), solid = await pc(() => window.partcraft.regen.stats.volume);
  const listed = await pc(() => window.ccProblems.store.list().some((p) => p.code === 'param.measured.unsettled'));
  ok(listed && /does not settle/.test(stuck) && after > 15 && after <= 23 && solid > 0, `stops: slotw ${after}, volume ${Math.round(solid)}; "${stuck}"`);
  await page.waitForTimeout(800);
  ok(await value('slotw') === after, 'and stays stopped');
  await page.screenshot({ path: 'tmp/mw899-stuck.png' });

  console.log('\n== 7: Stop measuring');
  await openText(saved);
  await page.click('#pc-tab-params'); await page.click('[data-measured-stop="slotw"]'); await built();
  const v = (await params()).vars.find((x) => x.name === 'slotw');
  ok(!v.measure && v.expr === '15' && await page.locator('tr[data-var="slotw"] [data-measured-mark]').count() === 0 && await page.locator('tr[data-var="slotw"] td:nth-child(2) input').count() === 1, 'a typed parameter with its last value');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await page.screenshot({ path: 'tmp/mw899-failure.png' }).catch(() => {}); }
ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
