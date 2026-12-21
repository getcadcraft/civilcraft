#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1140-projecting-styles.mjs: MW.1140 in the real /lab page: the sill board of a projecting window and its named styles
 * (save, use, cut to fit, update with and without the others, rename, delete, save and reopen). Real picks, typing and clicks.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1140 --lab --timeout 600 -- tools/bimcraft-test/browser-mw1140-projecting-styles.mjs [--shots <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const problems = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { if (e.message !== 'Unexpected end of input') problems.push('pageerror: ' + e.message); });
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const E = '/assets/apps/bimcraft/dev/';
const wins = () => page.evaluate(async (E) => {
  const { readOpenings } = await import(E + 'model-openings.js'); const { ModelWriter } = await import(E + 'model-write.js');
  const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid);
  return readOpenings(w).filter((o) => o.kind === 'window').sort((a, b) => b.width - a.width).map((o) => ({ id: o.id, guid: o.guid, width: Math.round(o.width), name: o.name, project: o.project, bodyItems: w.bodyItemsOf(o.id).length }));
}, E);
const pstyles = () => page.evaluate(async (E) => {
  const { readPStyles } = await import(E + 'projecting-styles.js'); const { ModelWriter } = await import(E + 'model-write.js');
  const ed = window.bimcraftPicture.ext.ed(); return readPStyles(new ModelWriter(ed.W, ed.api, ed.mid));
}, E);
const pick = async (guid) => { await page.evaluate((g) => { const A = window.bimcraftPicture.ext; const o = A.S.data.openings.find((x) => x.guid === g); A.host.select([A.kb() + o.id]); }, guid); await page.waitForTimeout(500); };
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const status = () => txt('[data-status]');
const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await settled(); await page.waitForTimeout(500); };
const set = async (sel, v) => { await page.selectOption(sel, v); await settled(); await page.waitForTimeout(700); };
const planSym = (guid) => page.evaluate((g) => { const s = window.bimcraftPlan.view.scene.symbols.find((x) => x.guid === g); return s ? { lines: s.lines.length, thin: s.thin.length, minY: Math.min(...s.lines.slice(2).flatMap((l) => [l[1], l[3]])) } : null; }, guid);
/** A click in the small dialog the panel opens. */
const dlg = async (key, text) => { await page.waitForSelector('[data-mp-pstyle-ask]'); if (text !== undefined) await page.fill('[data-mp-pstyle-name]', text); await page.click('[data-mp-pstyle-btn="' + key + '"]'); await settled(); await page.waitForTimeout(700); };
const optNames = () => page.$$eval('[data-mp-pstyle] option', (o) => o.map((x) => x.textContent));
const t0 = Date.now();
try {
  await page.addInitScript(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Styles'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Styles/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  console.log('== 1. a wall 300 thick, a window 1800 x 1400, a bay 600 at 45 with a sill 40 / 30');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 300), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext, D = A.S.data;
    const s = D.walls.find((w) => w.a[1] === 0 && w.b[1] === 0), n = D.walls.find((w) => w.a[1] === 4000 && w.b[1] === 4000);
    A.commit(OPS.placeOpening({ wall: s.guid, typeKey: 'win-fixed', offset: 800, width: 1800, height: 1400, sill: 800, face: 'right' }), { label: 'Window', verb: 'Placed' });
    A.commit(OPS.placeOpening({ wall: s.guid, typeKey: 'win-fixed', offset: 3500, width: 1500, height: 1400, sill: 800, face: 'right' }), { label: 'Window', verb: 'Placed' });
    A.commit(OPS.placeOpening({ wall: n.guid, typeKey: 'win-fixed', offset: 2500, width: 700, height: 1400, sill: 800, face: 'right' }), { label: 'Window', verb: 'Placed' });
  }, E);
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  let W = await wins();
  ok(W.length === 3 && W.every((w) => w.project === null), 'three flat windows 1800, 1500, 700');
  const g1 = W.find((w) => w.width === 1800).guid, g2 = W.find((w) => w.width === 1500).guid, g3 = W.find((w) => w.width === 700).guid;
  const me = async (g) => (await wins()).find((w) => w.guid === g);
  await pick(g1);
  await set('[data-mp-proj-kind]', 'bay'); await pick(g1);
  let a = await me(g1);
  ok(a.project?.kind === 'bay' && a.project.out === 600 && a.project.angle === 45 && !a.project.sill && a.bodyItems === 15, 'bay 600 at 45, no sill: the old 15 solids', JSON.stringify(a));
  ok(await page.locator('[data-mp-proj-sill]').count() === 1 && await page.locator('[data-mp-proj-sillout]').count() === 1, 'the two sill boxes are in the Projecting part');
  const flat = await planSym(g1);
  await typeIn('[data-mp-proj-sill]', '40'); await pick(g1);
  a = await me(g1);
  ok(a.project.sill === 40 && a.project.sillOut === 30 && a.bodyItems === 16, 'sill 40, 30 past the frame by default: one more solid', JSON.stringify(a.project));
  let s = await planSym(g1);
  ok(s.lines === flat.lines + 3, 'plan: the sill outline line is drawn outside the frame line', JSON.stringify([flat, s]));
  await typeIn('[data-mp-proj-sillout]', '30'); await pick(g1);
  await typeIn('[data-mp-proj-sill]', '5');
  ok(/10/.test(await status() || '') && (await me(g1)).project.sill === 40, 'a sill of 5 is refused in words, nothing changed', await status());
  await shot('1-plan-sill');
  await typeIn('[data-mp-proj-sill]', '0'); await pick(g1);
  a = await me(g1);
  ok(!a.project.sill && a.bodyItems === 15, 'sill 0: exactly today\'s window again', JSON.stringify(a.project));
  await typeIn('[data-mp-proj-sill]', '40'); await pick(g1);

  console.log('== 2. 3D and elevation look at the board');
  await page.click('[data-model-toggle]'); await page.waitForTimeout(1500);
  await page.evaluate((g) => {
    const A = window.bimcraftPicture.ext, v = window.bimcraftPicture.viewer(), o = A.S.data.openings.find((x) => x.guid === g);
    A.host.select([]);
    const b = v.keyBounds([A.kb() + o.id]), mid = (q) => q.min.map((n, i) => (n + q.max[i]) / 2), c = mid(b);
    v.controls.target.set(c[0], c[1] - 0.3, c[2]); v.camera.position.set(c[0] + 1.2, c[1] - 0.2, c[2] - 3); v.camera.near = 0.05; v.camera.updateProjectionMatrix(); v.controls.update(); v.render();
  }, g1);
  await page.waitForTimeout(800); await shot('2-3d-sill');
  await page.click('[data-model-toggle]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled(); await page.waitForTimeout(800);
  await page.evaluate(() => { window.bimcraftPicture.ext.host.select([]); window.bimcraftElevEdit.open('elevation:south'); });
  await page.waitForSelector('[data-ev-svg]'); await page.waitForTimeout(2500);
  const ev = page.locator('[data-ev-svg]'); await ev.scrollIntoViewIfNeeded();
  if (SHOTS) await ev.screenshot({ path: path.join(SHOTS, '2-elevation-sill.png') });
  ok(await page.evaluate(() => document.querySelectorAll('[data-ev-svg] polygon, [data-ev-svg] path, [data-ev-svg] line, [data-ev-svg] polyline').length) >= 5, 'the south elevation draws');
  await page.evaluate(() => window.bimcraftElevEdit.close?.());
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();

  console.log('== 3. Save as a style: Bay 600');
  await pick(g1);
  ok(await page.locator('[data-mp-pstyle]').count() === 1 && (await optNames()).join() === 'None', 'the Style row lists None only');
  await page.click('[data-mp-pstyle-save]'); await dlg('ok', 'Bay 600');
  let ps = await pstyles();
  ok(ps.length === 1 && ps[0].name === 'Bay 600' && ps[0].figures.sill === 40 && ps[0].figures.out === 600, 'the style is kept in the project', JSON.stringify(ps));
  await pick(g1);
  ok((await optNames()).join() === 'None,Bay 600' && await page.inputValue('[data-mp-pstyle]') === ps[0].id, 'the list shows Bay 600 and the window is on it');
  await shot('3-style-saved');

  console.log('== 4. A second window 1500 wide takes the style; a third, 700 wide, is cut or refused in words');
  await pick(g2);
  await set('[data-mp-pstyle]', ps[0].id);
  a = await me(g2);
  ok(a.project?.kind === 'bay' && a.project.out === 600 && a.project.angle === 45 && a.project.sill === 40 && a.project.style === ps[0].id && a.bodyItems === 16, 'the 1500 window is the same bay with the sill, on the style', JSON.stringify(a.project));
  await pick(g3);
  await set('[data-mp-pstyle]', ps[0].id);
  const sd = await status(), c3 = await me(g3);
  ok((c3.project === null && /does not fit/.test(sd || '')) || (c3.project?.style === ps[0].id && c3.project.out < 600 && /out cut from 600/.test(sd || '')), 'the 700 window: the status says what was cut or why not', sd + ' ' + JSON.stringify(c3.project));
  if (c3.project) { await pick(g3); await set('[data-mp-pstyle]', ''); await set('[data-mp-proj-kind]', 'none'); }

  console.log('== 5. Update the style from the first window, also the other: one Undo step');
  await pick(g1);
  await typeIn('[data-mp-proj-out]', '450'); await pick(g1);
  await page.click('[data-mp-pstyle-update]');
  await page.waitForSelector('[data-mp-pstyle-ask]');
  ok(/1 other window/.test(await txt('[data-mp-pstyle-ask] p') || ''), 'asked: also the 1 other window that uses it', await txt('[data-mp-pstyle-ask]'));
  await dlg('yes');
  ps = await pstyles();
  ok(ps[0].figures.out === 450 && (await me(g1)).project.out === 450 && (await me(g2)).project.out === 450, 'the style and both windows are at 450');
  await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(900);
  ps = await pstyles();
  ok(ps[0].figures.out === 600 && (await me(g1)).project.out === 450 && (await me(g2)).project.out === 600, 'one Undo: the style and the other window are back, the first keeps its typed 450 (a separate step)', JSON.stringify([ps[0].figures.out, (await me(g1)).project.out, (await me(g2)).project.out]));
  await pick(g1);
  await page.click('[data-mp-pstyle-update]'); await dlg('yes');
  ok((await pstyles())[0].figures.out === 450 && (await me(g2)).project.out === 450, 'updated again');
  await shot('5-updated');

  console.log('== 6. Rename and Delete');
  await pick(g1);
  await page.click('[data-mp-pstyle-rename]'); await dlg('ok', 'Bay small');
  ps = await pstyles();
  ok(ps[0].name === 'Bay small', 'renamed to Bay small');
  await pick(g1);
  await page.click('[data-mp-pstyle-delete]'); await dlg('ok');
  a = await me(g2);
  ok((await pstyles()).length === 0 && a.project.out === 450 && a.project.sill === 40 && !a.project.style && !(await me(g1)).project.style, 'deleted: both windows keep their figures and follow none');
  await pick(g2);
  ok(await page.inputValue('[data-mp-pstyle]') === '', 'the Style row reads None');
  await pick(g1);
  await page.click('[data-mp-pstyle-save]'); await dlg('ok', 'Bay 450');
  await pick(g2); await set('[data-mp-pstyle]', (await pstyles())[0].id);

  console.log('== 7. Save the project, reopen');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join('/tmp', 'mw1140-' + process.pid + '.ifc');
  await dl.saveAs(file);
  const raw = fs.readFileSync(file, 'latin1');
  ok(/CadCraft_ProjectingStyles/.test(raw) && /SillThickness/.test(raw) && /SillPast/.test(raw), 'the file carries the styles and the sill figures in the property set');
  await page.setInputFiles('[data-file]', file);
  await page.waitForTimeout(2500);
  await page.waitForFunction(() => window.bimcraftPicture?.ext?.S?.data?.openings?.length === 3, null, { timeout: 60000 }).catch(() => {});
  await settled(); await page.waitForTimeout(1200);
  fs.rmSync(file, { force: true });
  ps = await pstyles(); a = await me(g2);
  ok(ps.length === 1 && ps[0].name === 'Bay 450' && a.project.style === ps[0].id && a.project.sill === 40 && a.bodyItems === 16 && (await me(g1)).project.sill === 40, 'reopened: the style, the windows\' style names and the sills are there', JSON.stringify([ps.map((x) => x.name), a.project]));
  await pick(g2);
  ok((await page.inputValue('[data-mp-pstyle]')) === ps[0].id, 'the panel shows the style after reopening');
  await shot('7-reopened');
} catch (e) {
  fail++; console.log('  FAIL script: ' + (e.stack || e));
  await shot('zz-error').catch(() => {});
}
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|429)/.test(p));
ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(`${pass} ok, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(fail ? 1 : 0);
