#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-panels.mjs — 0.14 MW.427: Panels from a body on the Exact Solids add-on, in the page as it ships:
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the OpenCascade oracle OFF: PC_EXACT=0).
 *   PC_EXACT=0 node tools/partcraft-test/browser-panels.mjs [--state <file>] [--out <dir>]
 * A box 600 × 400 × 720: More › Panels from a body, thickness 18, the side buttons left, right, top, bottom, back (five bodies,
 * sizes), a click on a face of the view adds a step, drag top above left, the back's set-back 10, the box 800 wide, the cut list
 * (equal sides one row, count 2) and its CSV, Save and open again, Undo walks back each step.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0: this check is of Exact Solids WITHOUT the OpenCascade oracle.');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  const bodies = () => pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, volume: b.volume, box: [...b.bbox.min, ...b.bbox.max] })));
  const feat = () => pc(() => window.partcraft.part.features.find((x) => x.type === 'panels') || null);
  const sizes = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'panels'); const r = window.partcraft.regen.results.get(f.id); return (r.boards || []).map((b) => [b.len, b.wid, b.t].map((v) => +v.toFixed(4)).join('x')); });
  const problems = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.status + ' ' + (r.message || '')).join('; '));
  const add = async (k) => { await page.click(`[data-panel-add="${k}"]`); await built(); };
  const cutRows = () => page.$$eval('[data-panel-cut] tbody tr', (rs) => rs.map((r) => [...r.children].map((c) => c.textContent)));
  await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Cabinet');
    const a = S.newSketch(); S.addRect(a, [0, 0], [600, 400]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 720 });
    window.partcraft.openText(JSON.stringify(part), 'Cabinet.partcraft.json');
  });
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });

  console.log('\n== 1. five boards from the buttons');
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="panels"]'); await built();
  let f = await feat();
  ok(f && f.t === 18 && f.steps.length === 0 && !!f.body, `Panels from a body is added with thickness 18 and the box chosen (${f && f.body})`);
  ok((await page.textContent('[data-props]')).includes('No steps yet'), 'the panel says there is no step yet, in words');
  for (const k of ['left', 'right', 'top', 'bottom', 'back']) await add(k);
  let bs = await bodies();
  ok(bs.length === 5, `five boards appear as five bodies (${bs.map((b) => b.id).join(', ')}; ${await problems() || 'built'})`);
  let sz = await sizes();
  ok(sz.join() === '720x400x18,720x400x18,564x400x18,564x400x18,684x564x18', `sizes: sides 400 x 720, top and bottom 564 x 400, back 564 x 684 x 18 (${sz.join(' ')})`);
  await shot('panels-five');
  const sumV = (bs.reduce((a, b) => a + b.volume, 0));
  ok(Math.abs(sumV - (2 * 18 * 400 * 720 + 2 * 564 * 400 * 18 + 564 * 684 * 18)) < 1e-3, `the boards' volumes add up (${sumV})`);

  console.log('\n== cut list');
  let rows = await cutRows();
  ok(rows.length === 3 && rows.some((r) => r[4] === '2' && r[1] === '720' && r[2] === '400' && r[3] === '18') && rows.some((r) => r[4] === '2' && r[1] === '564' && r[2] === '400') && rows.some((r) => r[4] === '1' && r[1] === '684' && r[2] === '564'), `equal boards are one row each: sides count 2, top and bottom count 2, the back 1 (${JSON.stringify(rows)})`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.click('[data-panel-csv]')]);
  if (dl) { const txt = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8'); ok(/Name,Length,Width,Thickness,Count,Total area/.test(txt) && /720,400,18,2,/.test(txt), `the CSV has the heads and the merged row (${JSON.stringify(txt.split('\r\n').slice(0, 3))})`); }
  else ok(false, 'the CSV button gave no download');

  console.log('\n== a click on a face of the view adds a step');
  await page.click('[data-panel-add="left"]'); await built();
  const n0 = (await feat()).steps.length;
  await page.click('[data-bslot]:has-text("Click a face")').catch(async () => { await page.getByRole('button', { name: 'Click a face' }).click(); });
  const [px, py] = await pc(() => {
    const r = window.partcraft.regen, v = window.partcraft.view, cam = v.camera;
    let i = -1; r.faces.forEach((fc, k) => { if (fc.type === 'plane' && fc.n && fc.n[2] > 0.99 && fc.at[2] > 700 && (i < 0 || fc.area > r.faces[i].area)) i = k; });
    const p = r.faces[i].at, q = cam.position.clone().set(p[0], p[1], p[2]).project(cam), c = v.canvas.getBoundingClientRect();
    return [c.left + (q.x + 1) / 2 * c.width, c.top + (1 - q.y) / 2 * c.height];
  });
  const armed = await pc(() => document.querySelector('[data-bslot]')?.textContent + ' | ' + (document.querySelector('[data-status], .pc-status')?.textContent || ''));
  await page.mouse.click(px, py); await built();
  console.log('    (clicked at', Math.round(px), Math.round(py), '; before:', armed, '; status after:', await pc(() => document.querySelector('[data-status], .pc-status')?.textContent), ')');
  f = await feat();
  ok(f.steps.length === n0 + 1 && f.steps.at(-1).dir.join() === '0,0,1' && Math.abs(f.steps.at(-1).d - 720) < 1e-6, `clicking the top face adds a step with direction +Z and position 720 (${JSON.stringify(f.steps.at(-1))})`);
  await page.keyboard.press('Escape');
  await pc(() => { const w = window.partcraft; w.commit('x', () => { const g = w.part.features.find((x) => x.type === 'panels'); g.steps = g.steps.slice(0, 5); }); });
  await built();
  f = await feat();
  ok(f.steps.length === 5, 'back to the five steps');

  console.log('\n== 2. drag top above left');
  await page.dragAndDrop(`[data-panel-handle="${f.steps[2].n}"]`, `[data-panel-handle="${f.steps[0].n}"]`);
  await built();
  f = await feat();
  sz = await sizes();
  ok(f.steps[0].dir.join() === '0,0,1' && sz.includes('600x400x18') && sz.filter((s) => s === '702x400x18').length === 2, `after the drag the top is 600 x 400 and the sides 400 x 702 (${sz.join(' ')}; order ${f.steps.map((s) => s.dir.join('/')).join(' ')})`);
  await shot('panels-top-first');

  console.log('\n== 3. set-back 10 on the back');
  const before = await bodies();
  const backNo = f.steps.find((s) => s.dir.join() === '0,1,0').n;
  const sbox = page.locator(`[data-panel-step="${backNo}"] label`, { hasText: 'Set-back' }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::input[1]');
  await sbox.fill('10'); await sbox.press('Tab'); await built();
  const after = await bodies();
  const bk = after.find((b) => b.id.endsWith('#' + backNo)), bk0 = before.find((b) => b.id.endsWith('#' + backNo));
  const others = after.filter((b) => !b.id.endsWith('#' + backNo)).every((b) => { const o = before.find((x) => x.id === b.id); return o && o.box.every((v, i) => Math.abs(v - b.box[i]) < 1e-6); });
  ok(Math.abs(bk0.box[4] - 400) < 1e-6 && Math.abs(bk.box[4] - 390) < 1e-6 && Math.abs(bk.box[1] - 372) < 1e-6 && others, `the back moves 10 in from the rear (y ${bk0.box[1]}..${bk0.box[4]} to ${bk.box[1]}..${bk.box[4]}) and the other boards stay`);

  console.log('\n== 4. the box 800 wide');
  await pc(() => window.partcraft.commit('width', () => { const S = window.partcraft.S, k = S.newSketch(); S.addRect(k, [0, 0], [800, 400]); window.partcraft.part.features.find((x) => x.type === 'sketch').sketch = k; }));
  await built();
  sz = await sizes();
  ok((await bodies()).length === 5 && sz.includes('800x400x18') && sz.filter((x) => x === '702x400x18').length === 2 && !(await problems()), `boards rebuild: the top is 800 x 400 here (it came first), the bottom 764, the sides 702 (${sz.join(' ')}; ${await problems() || 'built'})`);
  await page.keyboard.press('Control+z'); await built();
  sz = await sizes();
  ok(sz.includes('600x400x18'), `Undo of the width brings the 600 boards back (${sz.join(' ')})`);

  console.log('\n== 5. skip, delete, Save and open again, Undo');
  const skipBox = page.locator(`[data-panel-step="${f.steps[1].n}"] label`, { hasText: 'Skip' }).first().locator('input');
  await skipBox.check(); await built();
  ok((await bodies()).length === 4, 'Skip leaves that board out (four bodies)');
  await skipBox.uncheck(); await built();
  const nm = page.locator(`[data-panel-step="${f.steps[1].n}"] input[aria-label="Name"]`);
  await nm.fill('Right side'); await nm.press('Tab'); await built();
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Cabinet2.partcraft.json'), text);
  await built();
  f = await feat();
  await pc((id) => window.partcraft.selectFeature(id), f.id);
  ok(f && f.steps.length === 5 && f.steps[1].name === 'Right side' && (await bodies()).length === 5, 'saved and opened again: the feature, five steps and the name are kept');
  ok((await page.evaluate(() => document.body.innerText.includes('Right side'))), 'the new name shows in the panel');
  const nStepsBefore = (await feat()).steps.length;
  await pc((id) => window.partcraft.selectFeature(id), f.id);
  await page.click(`[data-panel-step="${f.steps[4].n}"] button:has-text("Remove")`).catch(() => {}); await built();
  ok((await feat()).steps.length === nStepsBefore - 1 && (await bodies()).length === 4, 'Remove deletes a step and its board');
  await pc(() => document.activeElement?.blur?.());
  await page.keyboard.press('Control+z'); await built();
  ok((await feat()).steps.length === nStepsBefore && (await bodies()).length === 5, 'Undo brings the step back');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
