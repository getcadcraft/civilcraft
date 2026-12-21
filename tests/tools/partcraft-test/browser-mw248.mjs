#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw248.mjs — MW.248 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, Exact Solids add-on):
 * a box and a cylinder as two bodies; the cylinder marked as a reference body; STL with the question (and "include this time"), mass
 * properties, the print check, Combine cut, save and open, unmark, the right-click menu and a drawing view.
 *   PC_EXACT=0 flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-mw248.mjs
 */
import fs from 'node:fs';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, statusText } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const partPanel = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await wait(80); } };
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'MW248.partcraft.json'), text); await built(); await wait(400); };
const readStl = (file) => {
  const b = fs.readFileSync(file), n = b.readUInt32LE(80), lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
  for (let k = 0; k < n; k++) for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) { const v = b.readFloatLE(84 + 50 * k + 12 + 12 * j + 4 * a); lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); }
  return { n, size: [0, 1, 2].map((a) => +(hi[a] - lo[a]).toFixed(3)) };
};
/** Export STL through the app's command; answer the reference-body question when it comes. → { asked, words, stl } */
const exportStl = async (include = false) => {
  const dl = page.waitForEvent('download', { timeout: 20000 });
  pc(() => { window.partcraft.run('export-stl'); });
  await wait(600);
  const q = page.locator('[data-ref-ask]');
  let asked = null, words = '';
  if (await q.count()) {
    asked = await q.getAttribute('data-ref-ask'); words = (await q.innerText()).replace(/\s+/g, ' ');
    if (include) await page.locator('[data-ref-include]').check();
    await shot(include ? 'mw248-2-ask-include' : 'mw248-1-ask');
    await page.locator('dialog[open] button', { hasText: /^Export$/ }).click();
  }
  const d = await dl;
  return { asked, words, stl: readStl(await d.path()), status: await statusText() };
};

try {
  await pc(() => {}).catch(() => {});
  await h.ctx.addInitScript(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids, null, { timeout: 40000 }).catch(() => {});
  ok(await pc(() => !!window.ccExactSolids), 'Exact Solids is on');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Case and cell');
    const add = (draw, depth, extra = {}) => { const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, depth, ...extra }); };
    const a = add((sk) => S.addRect(sk, [0, 0], [100, 60]), 20);
    const b = add((sk) => S.addCircle(sk, [30, 30], 10), 40, { op: 'new' });
    part.bodyInfo = { [a.id]: { name: 'Case' }, [b.id]: { name: 'Cell' } };
    part.material = { name: 'ABS', density: 1.04 };
    return JSON.stringify(part);
  });
  await open(json);
  const [A, B] = await pc(() => window.partcraft.regen.bodies.map((b) => b.id));
  ok(!!B, 'two bodies built');
  await pc(() => window.partcraft.run('view-iso')); await partPanel();

  console.log('\n== 0. nothing marked');
  const plain = await exportStl();
  ok(plain.asked === null && plain.stl.size.join() === '100,40,60', `no question; both bodies in the STL (${plain.stl.n} triangles, ${plain.stl.size})`);
  const allTris = plain.stl.n;

  console.log('\n== 1. mark the cylinder');
  await partPanel();
  await page.locator(`[data-props] [data-body-ref="${B}"]`).check(); await wait(500);
  const look = await pc(() => (window.partcraft.view.clearParts || []).map((m) => ({ o: m.userData.seeThrough, tint: m.userData.tint || null, colour: '#' + m.material.color.getHexString() })));
  ok(look.length === 1 && look[0].o === 0.35 && !!look[0].tint, `the cylinder is see-through and tinted (${JSON.stringify(look)})`);
  ok(await page.locator(`[data-props] [data-body-ref-tag="${B}"]`).count() === 1, 'its row carries the tag');
  await shot('mw248-0-marked');
  const one = await exportStl();
  ok(one.asked === '1' && /1 reference body is left out/.test(one.words), `the window said one body is left out ("${one.words}")`);
  ok(one.stl.n === 12 && one.stl.size.join() === '100,20,60', `STL: the box only (${one.stl.n} triangles, ${one.stl.size})`);
  ok(/1 reference body was left out/.test(one.status), `status: ${one.status}`);

  console.log('\n== 2. include this time');
  const two = await exportStl(true);
  ok(two.stl.n === allTris && two.stl.size.join() === '100,40,60', `both bodies in the file (${two.stl.n} triangles, ${two.stl.size})`);

  console.log('\n== 3. mass and print check');
  await partPanel();
  await pc(() => window.partcraft.run('view-mass')); await wait(1200);
  const card = (await page.locator('.pc-measure').innerText()).replace(/\s+/g, ' ');
  ok(/1 reference body not counted/.test(card) && /124[.,]8\s*g/.test(card), `mass: 124.8 g with the note (${card.slice(0, 260)})`);
  await shot('mw248-3-mass');
  await page.locator('[data-measure-close]').click(); await wait();
  pc(() => { window.partcraft.run('export-print'); });
  await page.locator('[data-print-reference]').waitFor({ timeout: 30000 });
  await wait(1500);
  const check = (await page.locator('dialog[open]').innerText()).replace(/\s+/g, ' ');
  ok(/1 reference body was left out/.test(check) && /100 × 20 × 60 mm/.test(check) && /\b12\b[^.]{0,20}triangles|triangles[^.]{0,5}\b12\b/i.test(check), `print check lists the box only (${check.slice(0, 330)})`);
  await shot('mw248-3-printcheck');
  await page.locator('dialog[open] button', { hasText: /^Cancel$/ }).click(); await wait(500);

  console.log('\n== 4. cut the box with the cylinder');
  await partPanel();
  await pc(() => window.partcraft.run('combine')); await built(); await wait(500);
  await page.locator('[data-props] select', { has: page.locator('option[value="intersect"]') }).selectOption('cut'); await built(); await wait(500);
  if (await page.locator('[data-combine-apply]').count()) { await page.click('[data-combine-apply]'); await built(); }   // 0.16 MW.1152: Combine waits for Apply
  const cut = await pc(() => { const w = window.partcraft, f = w.part.features.at(-1); return { op: f.op, keep: f.keep, target: f.target, tools: f.tools, bodies: w.regen.bodies.map((b) => [b.id, b.volume]), status: w.regen.results.get(f.id).status }; });
  const hole = 100 * 60 * 20 - Math.PI * 100 * 20;
  ok(cut.status === 'ok' && cut.op === 'cut' && cut.keep === true && cut.target === A && cut.tools.join() === B, `Combine cut, Keep ticked by itself (${JSON.stringify(cut)})`);
  ok(cut.bodies.length === 2 && Math.abs(cut.bodies.find((b) => b[0] === A)[1] - hole) < 0.01, `the hole is there (${cut.bodies.find((b) => b[0] === A)[1].toFixed(2)} mm³)`);
  await partPanel();
  ok(await page.locator(`[data-props] [data-body-ref="${B}"]`).isChecked(), 'the cylinder stays a reference body');
  await shot('mw248-4-cut');
  const holed = await exportStl();
  ok(holed.asked === '1' && holed.stl.n > 12 && holed.stl.size.join() === '100,20,60', `STL: the box with its hole only (${holed.stl.n} triangles, ${holed.stl.size})`);

  console.log('\n== 5. save, reload, unmark');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 35 && JSON.parse(saved).bodyInfo[B].ref === true, 'the file says version 35 and keeps the mark');
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids, null, { timeout: 40000 }).catch(() => {});
  await open(saved); await partPanel();
  ok(await page.locator(`[data-props] [data-body-ref="${B}"]`).isChecked(), 'after a reload the mark is kept');
  await page.locator(`[data-props] [data-body-ref="${B}"]`).uncheck(); await wait(500);
  const again = await exportStl();
  ok(again.asked === null && again.stl.size.join() === '100,40,60', `unmarked: it exports again, no question (${again.stl.size})`);

  console.log('\n== 6. right-click menu and a drawing view');
  await partPanel();
  await pc(() => window.partcraft.run('view-front')); await wait(600);
  const at = await pc(() => { const v = window.partcraft.view, c = v.camera, q = c.position.clone().set(30, 30, 40).project(c), r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; });
  await page.mouse.click(at[0], at[1], { button: 'right' }); await wait(800);
  const menu = page.locator(`[data-body-menu="${B}"] [role="menuitem"]`).filter({ hasText: 'Reference body' });   // the menu also has Name this spot (MW.270)
  ok(await menu.count() === 1, 'a right click on the cylinder opens its menu with the Reference body item');
  await shot('mw248-6-menu');
  if (await menu.count()) await menu.click();
  await wait(500);
  ok(await pc((b) => window.partcraft.part.bodyInfo?.[b]?.ref === true, B), 'the menu marked it');
  await pc(() => window.partcraft.run('drawing'));
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await wait(600);
  const view = await pc(() => { const d = window.partcraft.drawing.data; return { references: !!d.references, front: d.views.front?.reference?.length || 0, box: d.views.top?.box, pen: !!window.partcraft.drawing.sheet.strokes.find((k) => k.tangent) }; });
  ok(view.references && view.front > 0 && Math.abs(view.box.v1 - view.box.v0 - 20) < 0.01 && !view.pen, `the views are of the box only (top view 20 deep), the reference edges apart, none drawn yet (${JSON.stringify(view)})`);
  await page.click('[data-props] [data-view-row="front"] button'); await wait(500);
  const sw = page.locator('[data-props] [data-view-reference="front"] input');
  ok(await sw.count() === 1, 'the front view has the switch "Reference bodies as phantom lines"');
  await sw.check(); await wait(900);
  const pen = await page.evaluate(() => { const p = document.querySelector('[data-sheet] svg path[data-pen="tangent"]'); return p ? { dash: p.getAttribute('stroke-dasharray'), w: p.getAttribute('stroke-width') } : null; });
  ok(!!pen && /^8[ ,]+1\.5/.test(pen.dash || ''), `ticked: the cylinder is drawn in the front view as a phantom line (${JSON.stringify(pen)})`);
  await shot('mw248-6-drawing');
  await page.locator('[data-props] button', { hasText: /^Done$/ }).click(); await wait(500);
  await page.click('[data-props] [data-view-row="top"] button'); await wait(500);
  await page.locator('[data-props] [data-view-reference="top"] input').check(); await wait(900);
  await shot('mw248-6-drawing-top');
  const bad = h.problems.filter((x) => !/Failed to load resource/.test(x));
  ok(!bad.length, `no page errors (${bad.slice(0, 3).join(' | ')})`);
} catch (e) {
  ok(false, 'the run stopped: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
  await shot('mw248-stopped').catch(() => {});
}
await h.finish();
