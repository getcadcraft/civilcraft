#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-edge-profile.mjs — the Edge profile on the lab page (0.15 MW.335): a board's four top edges picked in the view, the shaded
 * preview, Round-over 6, Ogee, half depth, a rabbet on a bottom edge, a router bit of one's own added in the Manufacture tool
 * library and chosen in the feature, the board made longer, undo, save and open again.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw335 --lab -- tools/partcraft-test/browser-edge-profile.mjs
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, remote, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mw335');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ off: { print3d: 'user' } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
let limited = 0;
page.on('console', (m) => { if (m.type() === 'error') { if (/429|Too Many Requests/.test(m.text())) limited++; else problems.push('console: ' + m.text()); } });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const status = () => page.textContent('[data-status]');

async function tool(cmd) {
  const item = page.locator(`.pc-tools [data-cmd="${cmd}"]`).first();
  if (await item.isVisible()) return item.click();
  const toggle = await item.evaluateHandle((n) => n.closest('.dropdown, .btn-group, details')?.querySelector('[data-bs-toggle="dropdown"], summary'));
  if (toggle.asElement()) await toggle.asElement().click();
  if (await item.isVisible()) return item.click();
  console.log('  note: ' + cmd + ' clicked without its menu shown');
  return item.evaluate((n) => n.click());
}
const project = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const volume = async () => { await built(); return pc(() => window.partcraft.regen.stats.volume); };
const feature = (i = -1) => pc((i) => { const f = window.partcraft.part.features.at(i); const r = window.partcraft.regen.results.get(f.id); return { id: f.id, type: f.type, edges: f.edges?.length, bit: f.bit, depth: f.depth, status: r?.status, message: r?.message }; }, i);
const select = (id) => page.click(`.pc-tree [data-id="${id}"]`);
const done = () => page.click('.pc-right button:has-text("Done picking")');

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  console.log('machine: ' + await machine(page));

  const board = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Board'), sk = S.newSketch();
    const ids = [[0, 0], [200, 0], [200, 100], [0, 100]].map(([x, y]) => S.addPoint(sk, x, y));
    ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % 4]));
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 18 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Board.partcraft.json'), board);
  const V0 = await volume();
  ok(near(V0, 360000, 1e-3), 'a 200 × 100 × 18 board: ' + V0);

  console.log('== acceptance 1: four top edges, Round-over 6');
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(150);
  await tool('edgeprofile');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  ok(true, 'Edge profile with nothing picked asks for edges: ' + (await status()).trim());
  const tops = await pc(() => window.partcraft.regen.edges.filter((e) => e.type === 'line' && Math.abs(e.a[1] - 18) < 1e-4 && Math.abs(e.b[1] - 18) < 1e-4).map((e) => e.at));
  for (const at of tops) { const [x, y] = await project(at); await page.mouse.click(x, y); await built(); await page.waitForTimeout(60); }
  let f = await feature();
  ok(f.type === 'edgeprofile' && f.edges === 4, 'the four top edges clicked: ' + f.edges + ' edges');
  const preview = await pc(() => window.partcraft.view.overlays.get('edgeprofile-preview')?.userData.epTris || 0);
  ok(preview > 20 && near(await volume(), V0, 1e-3), `preview: the cut is shaded (${preview} triangles) and the board is not cut yet`);
  const bitText = await pc(() => document.querySelector('[data-ep-bit]')?.selectedOptions[0]?.textContent);
  ok(bitText === 'Round-over 6', 'the bit is ' + bitText);
  await shot('1a-preview');
  await done();
  let v = await volume();
  f = await feature();
  const quarter = 36 - Math.PI * 9;
  ok(f.status === 'ok' && near(V0 - v, quarter * 600 - 8 * quarter * 1.34, 40), `Done: cut ${(V0 - v).toFixed(1)} mm³ (${f.message || 'ok'})`);
  const rounds = await pc(() => window.partcraft.regen.faces.filter((x) => /\.blend:/.test(x.name)).map((x) => [x.type, x.r]));
  ok(rounds.length === 4 && rounds.every(([t, r]) => t === 'cylinder' && near(r, 6, 1e-6)), 'four round faces of radius 6: ' + rounds.length);
  ok(await pc(() => window.partcraft.view.overlays.has('edgeprofile-preview') === false), 'the preview is gone after Done');
  await shot('1b-roundover');
  await pc(() => window.partcraft.view.view('top'));
  await shot('1c-top-miters');

  console.log('== acceptance 2: change to Ogee, look at the section');
  const epId = f.id;
  await select(epId);
  await page.selectOption('[data-ep-bit]', 'std-og4');
  const vOgee = await volume();
  f = await feature();
  ok(f.status === 'ok' && f.bit.kind === 'ogee' && Math.abs(vOgee - v) > 100, `Ogee: the edge changes (${(V0 - vOgee).toFixed(1)} mm³ cut)`);
  ok(await pc(() => document.querySelector('[data-ep-section]')?.dataset.epSection === 'ogee'), 'the panel draws the S outline');
  await pc(() => window.partcraft.view.view('iso'));
  await tool('view-section');
  await page.waitForTimeout(500);
  await shot('2-ogee-section');
  await pc(() => window.partcraft.view.view('front'));
  await shot('2b-ogee-section-front');
  await tool('view-section');

  console.log('== acceptance 3: half depth');
  await select(epId);
  await page.selectOption('[data-ep-bit]', 'std-ro6');
  await built();
  const depth = page.locator('.pc-right [data-ep-depth], .pc-right [data-param-key$=".depth"]').first();
  await depth.fill('3'); await depth.press('Enter');
  const vHalf = await volume();
  f = await feature();
  const sideArea = await pc(() => Math.max(...window.partcraft.regen.faces.filter((x) => x.type === 'plane' && Math.abs(x.n[2] - 1) < 1e-6).map((x) => x.area)));
  ok(f.status === 'ok' && f.depth === 3 && vHalf > v && near(sideArea, 200 * 15, 40), `depth 3: less is cut (${(V0 - vHalf).toFixed(1)} mm³) and the long side is flat up to 3 under the top (${sideArea.toFixed(1)} mm²)`);
  await pc(() => window.partcraft.view.view('iso'));
  await shot('3-half-depth');

  console.log('== acceptance 4: rabbet 10 × 6 on a bottom edge');
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.view.view('front'));
  await page.waitForTimeout(150);
  await tool('edgeprofile');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  await built();
  const bottom = await pc(() => window.partcraft.regen.edges.filter((e) => e.type === 'line' && Math.abs(e.a[1]) < 1e-4 && Math.abs(e.b[1]) < 1e-4 && Math.abs(e.at[2]) < 1e-4).map((e) => e.at)[0]);
  const [bx, by] = await project(bottom);
  await page.mouse.click(bx, by);
  await built();
  await page.selectOption('[data-ep-bit]', 'std-rb10');
  await built();
  await done();
  const vRab = await volume();
  f = await feature();
  ok(f.status === 'ok' && f.edges === 1 && near(vHalf - vRab, 10 * 6 * 200, 1), `rabbet 10 × 6: ${(vHalf - vRab).toFixed(1)} mm³ more cut (${f.message || 'ok'})`);
  await pc(() => window.partcraft.view.view('right'));
  await shot('4-rabbet-end');
  const rabId = f.id;

  console.log('== acceptance 5: a bit of one’s own in the tool library');
  await page.selectOption('[data-workspace]', 'manufacture');
  // the Manufacture panel loads when first asked for: wait for it, then make the setup its tabs need
  await page.locator('.pc-right [data-mtab="tools"], .pc-right button:has-text("New setup")').first().waitFor();
  if (await page.locator('.pc-right button:has-text("New setup")').count()) await page.click('.pc-right button:has-text("New setup")');
  await page.click('[data-mtab="tools"]');
  await page.locator('[data-ep-lib-add]').waitFor();
  const listed = await page.locator('[data-ep-lib]').allTextContents();
  ok(listed.length >= 10 && listed.some((s) => s.startsWith('Round-over 6')) && listed.some((s) => s.startsWith('Rabbet 10 × 6')), `the router bits are listed: ${listed.length}`);
  await page.click('[data-ep-lib-add]');
  let size = page.locator('[data-ep-lib-size="r"]');
  await size.fill('8'); await size.press('Enter');
  const name = page.locator('[data-ep-lib-name]');
  await name.fill('My 8 round'); await name.press('Enter');
  ok((await page.locator('[data-ep-lib]').allTextContents()).some((s) => s.startsWith('My 8 round')), 'added: My 8 round, radius 8');
  await page.waitForTimeout(300);   // the panel draws itself again after the name
  await page.locator('[data-ep-library]').scrollIntoViewIfNeeded().catch(() => {});   // only for the picture
  await shot('5a-library');
  await page.selectOption('[data-workspace]', 'design');
  await built();
  await select(epId);
  const own = await pc(() => [...document.querySelector('[data-ep-bit]').options].find((o) => o.textContent === 'My 8 round')?.value);
  ok(!!own, 'the new bit can be chosen in the feature');
  if (own) await page.selectOption('[data-ep-bit]', own);
  const vOwn = await volume();
  f = await pc((id) => { const g = window.partcraft.part.features.find((x) => x.id === id); return { bit: g.bit, status: window.partcraft.regen.results.get(id).status }; }, epId);
  ok(f.status === 'ok' && f.bit.r === 8 && f.bit.name === 'My 8 round' && vOwn < vRab, `the part keeps its own copy, radius 8: ${(vRab - vOwn).toFixed(1)} mm³ more cut`);
  await shot('5b-own-bit');

  console.log('== acceptance 6: longer board, undo, save, reload, open');
  // the board's length: the two points at x = 200 of its sketch move to 300
  const longer = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js');
    const j = JSON.parse(P.toJSON(window.partcraft.part));
    for (const e of j.features[0].sketch.entities) if (e.type === 'point' && Math.abs(e.x - 200) < 1e-9) e.x = 300;
    return JSON.stringify(j);
  });
  await pc((t) => window.partcraft.openText(t, 'Board.partcraft.json'), longer);
  const vLong = await volume();
  const all = await pc(() => window.partcraft.part.features.filter((x) => x.type === 'edgeprofile').map((x) => window.partcraft.regen.results.get(x.id).status));
  ok(all.length === 2 && all.every((s) => s === 'ok') && vLong > vOwn + 100000, `length 200 → 300: both profiles follow (${vLong.toFixed(1)} mm³)`);
  await pc(() => window.partcraft.view.view('iso'));
  await shot('6a-longer');
  // flipping a rabbet turns the same 10 × 6 section on its side: the volume stays, the front face (beside the picked edge) does not
  const front = async () => { await built(); return pc(() => Math.max(...window.partcraft.regen.faces.filter((x) => x.type === 'plane' && x.n[2] > 0.999999).map((x) => x.area))); };
  await select(rabId);
  const flip = page.locator('.pc-right label:has-text("Base rides on the other face") input');
  const a0 = await front();
  await flip.check();
  const a1 = await front(), vFlip = await volume();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  const a2 = await front(), vUndo = await volume();
  ok(Math.abs(a1 - a0) > 100 && near(vFlip, vLong, 1), `the other face: the front face changes ${a0.toFixed(1)} → ${a1.toFixed(1)} mm², the volume stays`);
  ok(near(a2, a0, 1e-6) && near(vUndo, vLong, 1e-6), 'undo takes the last change back');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  await pc((t) => window.partcraft.openText(t, 'Board.partcraft.json'), saved);
  const vBack = await volume();
  ok(near(vBack, vLong, 1e-6), `saved, page reloaded, opened again: ${vBack.toFixed(1)} mm³`);
  await shot('6b-reopened');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {});
}
if (problems.length) console.log('page problems:\n  ' + problems.slice(0, 20).join('\n  '));
console.log('rate-limit (429) console lines set aside: ' + limited);
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
