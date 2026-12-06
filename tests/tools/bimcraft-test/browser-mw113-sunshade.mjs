#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw113-sunshade.mjs — MW.113 (sunshades on windows) in the real /lab page, headless. A 5 x 4 m room, a window in the wall
 * whose outside looks south, a canopy worked out at latitude 40, then -34, louvres, fins, moving / resizing the window, the schedule,
 * save as IFC and reopen. Walls and windows are placed with the model's own operations; everything about the sunshade is done
 * through the Properties part with real clicks and typing.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-mw113-sunshade.mjs [--shots <dir>]     (as root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw113'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const problems = [], notMine = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { if (e.message === 'Unexpected end of input') { notMine.push(e.message); return; } problems.push('pageerror: ' + e.message); });
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const E = '/assets/apps/bimcraft/dev/';
const wins = () => page.evaluate(async (E) => {
  const { readOpenings } = await import(E + 'model-openings.js'); const { ModelWriter } = await import(E + 'model-write.js');
  const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid);
  return readOpenings(w).filter((o) => o.kind === 'window').sort((a, b) => a.offset - b.offset || a.wall - b.wall).map((o) => ({ id: o.id, guid: o.guid, wall: o.wall, offset: Math.round(o.offset), width: Math.round(o.width), shade: o.shade, bodyItems: w.bodyItemsOf(o.id).length }));
}, E);
const pick = async (guid) => { await page.evaluate((g) => { const A = window.bimcraftPicture.ext; const o = A.S.data.openings.find((x) => x.guid === g); A.host.select([A.kb() + o.id]); }, guid); await page.waitForTimeout(500); };
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await settled(); await page.waitForTimeout(500); };
const planSym = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.dashed?.length).map((s) => s.dashed.length));
const t0 = Date.now();
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Shade'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Shade/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();

  console.log('== 1. a 5 x 4 m room, a 1200 x 1200 window in the wall whose outside looks south');
  const walls = await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [5000, 0] }, { a: [5000, 0], b: [5000, 4000] }, { a: [5000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
    return null;
  }, E);
  await settled();
  const info = await page.evaluate(() => window.bimcraftPicture.ext.S.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b })));
  const sw = info.find((w) => w.a[1] === 0 && w.b[1] === 0), nw = info.find((w) => w.a[1] === 4000 && w.b[1] === 4000);
  ok(info.length === 4 && sw && nw, 'four walls', JSON.stringify(info));
  await page.evaluate(async ([E, s, n]) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.placeOpening({ wall: s, typeKey: 'win-fixed', offset: 1900, width: 1200, height: 1200, sill: 900, face: 'right' }), { label: 'Window', verb: 'Placed' });
    A.commit(OPS.placeOpening({ wall: n, typeKey: 'win-fixed', offset: 1900, width: 1200, height: 1200, sill: 900, face: 'right' }), { label: 'Window', verb: 'Placed' });
  }, [E, sw.guid, nw.guid]);
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  let W = await wins();
  ok(W.length === 2 && W.every((w) => w.shade === null), 'two windows, no sunshade');
  const south = W.find((w) => w.wall === W[0].wall && w.guid) && W.find((w) => { return true; });
  const gS = (await page.evaluate(() => { const D = window.bimcraftPicture.ext.S.data; const w = D.walls.find((x) => x.a[1] === 0 && x.b[1] === 0); return D.openings.find((o) => o.wall === w.id).guid; }));
  const gN = (await page.evaluate(() => { const D = window.bimcraftPicture.ext.S.data; const w = D.walls.find((x) => x.a[1] === 4000 && x.b[1] === 4000); return D.openings.find((o) => o.wall === w.id).guid; }));
  await pick(gS);
  ok(await page.locator('[data-mp-shade-kind]').count() === 1, 'Properties has a Sunshade part');
  ok(await page.inputValue('[data-mp-shade-kind]') === 'none', 'Sunshade: None');
  const sym0 = (await planSym()).reduce((a, b) => a + b, 0);
  await shot('1-window-none');

  console.log('== 2. Canopy: a slab in 3D, dashed in plan; Work out; type 200');
  await page.selectOption('[data-mp-shade-kind]', 'canopy'); await settled(); await page.waitForTimeout(700);
  await pick(gS);
  W = await wins();
  const wS = W.find((w) => w.guid === gS);
  ok(wS.shade?.kind === 'canopy' && wS.bodyItems >= 1, 'a canopy is on the window and in its body', JSON.stringify(wS));
  const symA = (await planSym()).reduce((a, b) => a + b, 0);
  ok(symA === sym0 + 4, 'plan: four dashed lines more outside the wall', symA - sym0);
  const ys = await page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.dashed?.length).flatMap((s) => s.dashed.map((l) => [l[1], l[3]])).flat());
  ok(ys.some((y) => y < -150), 'the outline is south of the wall (y < 0)', JSON.stringify(ys.slice(0, 8)));
  ok(/type a latitude/i.test(await txt('[data-mp-shade-out="nolat"]') || ''), 'no place in a new project: asks for a latitude');
  await typeIn('[data-mp-shade-lat]', '40'); await pick(gS);
  ok(/Noon sun on 21 June: 73\.\d° high/.test(await txt('[data-mp-shade-out="sun"]') || ''), 'read-out: noon sun on 21 June, 73.x degrees high', await txt('[data-mp-shade-out="sun"]'));
  ok(/Shaded: yes/i.test(await txt('[data-mp-shade-out="shaded"]') || ''), '600 projection: Shaded yes', await txt('[data-mp-shade-out="shaded"]'));
  await page.click('[data-mp-shade-work]'); await settled(); await page.waitForTimeout(700); await pick(gS);
  W = await wins();
  ok(near(W.find((w) => w.guid === gS).shade.projection, 390, 10), 'Work out: projection 390 (within 10)', String(W.find((w) => w.guid === gS).shade.projection));
  ok(/Needed for full shade: 390/.test(await txt('[data-mp-shade-out="need"]') || ''), 'Needed for full shade: 390', await txt('[data-mp-shade-out="need"]'));
  ok(/Shaded: yes/i.test(await txt('[data-mp-shade-out="shaded"]') || ''), 'Shaded yes');
  await shot('2-canopy-worked-out');
  await typeIn('[data-mp-shade-projection]', '200'); await pick(gS);
  ok(/Shaded: no/i.test(await txt('[data-mp-shade-out="shaded"]') || ''), 'type 200: Shaded no', await txt('[data-mp-shade-out="shaded"]'));
  ok(/energy or daylight/.test(await txt('[data-mp-shade-note]') || ''), 'the sentence about solar noon / not an energy or daylight calculation is in the part');

  console.log('== 3. Latitude -34: 21 December; the south wall is not in the sun, the north wall works out');
  await typeIn('[data-mp-shade-lat]', '-34'); await pick(gS);
  ok(/21 December/.test(await txt('[data-mp-shade-out="sun"]') || ''), 'read-out says 21 December', await txt('[data-mp-shade-out="sun"]'));
  ok(/not in the sun at noon on 21 December/.test(await txt('[data-mp-shade-out="notlit"]') || ''), 'the south window: not in the sun at noon on that day', await txt('[data-mp-shade-out="notlit"]'));
  ok(await page.locator('[data-mp-shade-work]').count() === 0, 'and no Work out button for it');
  await pick(gN);
  await page.selectOption('[data-mp-shade-kind]', 'canopy'); await settled(); await page.waitForTimeout(700); await pick(gN);
  await typeIn('[data-mp-shade-lat]', '-34'); await pick(gN);
  await page.click('[data-mp-shade-work]'); await settled(); await page.waitForTimeout(700); await pick(gN);
  W = await wins();
  const pN = W.find((w) => w.guid === gN).shade.projection;
  ok(pN > 100 && pN < 300 && /Noon sun on 21 December/.test(await txt('[data-mp-shade-out="sun"]') || ''), 'the north window works out (projection ' + pN + ' at 79.5 degrees)', await txt('[data-mp-shade-out="need"]'));
  await shot('3-north-window');

  console.log('== 4. Louvres and fins');
  await pick(gS);
  await typeIn('[data-mp-shade-lat]', '40'); await pick(gS);
  await page.selectOption('[data-mp-shade-kind]', 'louvres'); await settled(); await page.waitForTimeout(700); await pick(gS);
  W = await wins();
  const b0 = W.find((w) => w.guid === gS);
  ok(b0.shade.kind === 'louvres' && b0.bodyItems >= 8, 'louvres: blades over the window (body items ' + b0.bodyItems + ')');
  await page.click('[data-mp-shade-work]'); await settled(); await page.waitForTimeout(700); await pick(gS);
  W = await wins();
  ok(near(W.find((w) => w.guid === gS).shade.blade, 50, 1), 'Work out fills the blade depth for the 150 spacing: 50 (45 rounded up)', String(W.find((w) => w.guid === gS).shade.blade));
  await shot('4-louvres');
  await page.selectOption('[data-mp-shade-kind]', 'fins'); await settled(); await page.waitForTimeout(700); await pick(gS);
  W = await wins();
  ok(W.find((w) => w.guid === gS).shade.kind === 'fins' && W.find((w) => w.guid === gS).bodyItems >= 2, 'fins: two plates in the body');
  ok(/Fins are not worked out/.test(await txt('[data-mp-shade-out="fins"]') || ''), 'the sentence that fins are not worked out');
  await shot('4-fins');

  console.log('== 5. Move, resize, delete — one Undo each');
  await page.selectOption('[data-mp-shade-kind]', 'canopy'); await settled(); await page.waitForTimeout(700); await pick(gS);
  const body = (await wins()).find((w) => w.guid === gS).bodyItems;
  const before = (await planSym()).join(',');
  await typeIn('[data-mp-ostart]', '1000'); await pick(gS);
  W = await wins();
  ok(near(W.find((w) => w.guid === gS).offset, 1000 + 100 - 100, 400) && W.find((w) => w.guid === gS).shade?.kind === 'canopy' && W.find((w) => w.guid === gS).bodyItems === body, 'moved along the wall: the canopy is still there', JSON.stringify(W.find((w) => w.guid === gS)));
  const xs = await page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.dashed?.length).flatMap((s) => s.dashed.map((l) => Math.min(l[0], l[2]))));
  ok(xs.some((x) => x < 1000), 'the dashed outline moved with it', JSON.stringify(xs.slice(0, 6)));
  await typeIn('[data-mp-ow]', '1800'); await pick(gS);
  ok(near((await wins()).find((w) => w.guid === gS).width, 1800) && (await wins()).find((w) => w.guid === gS).shade?.kind === 'canopy', 'width 1800: the canopy stays');
  await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(700);
  ok(near((await wins()).find((w) => w.guid === gS).width, 1200), 'one Undo: the width is back, the canopy stays');
  await pick(gS);
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(700);
  W = await wins();
  ok(!W.some((w) => w.guid === gS), 'Delete: the window and its sunshade go together', String(W.length));
  await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(700);
  W = await wins();
  ok(W.some((w) => w.guid === gS && w.shade?.kind === 'canopy'), 'one Undo: both are back');

  console.log('== 6. The schedule');
  await page.evaluate(() => { const A = window.bimcraftPicture.ext; A.host.select([]); });
  const hasOpt = await page.evaluate(() => !!document.querySelector('[data-msched-kind] option[value="sunshades"]'));
  ok(hasOpt, 'Schedules has Sunshades');
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); s.value = 'sunshades'; s.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(800);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-msched] tbody tr')].map((r) => [...r.children].map((c) => c.textContent)));
  console.log('   rows:', JSON.stringify(rows));
  ok(rows.length >= 2 && rows.some((r) => r.includes('Canopy')) , 'it lists the windows that have a sunshade, with the figures');
  ok(rows.some((r) => r.some((c) => /^7\d\.\d°$|^79\.\d°$|^73\.\d°$/.test(c.trim()))), 'a sun height is in the rows');
  const note = await page.evaluate(() => document.querySelector('[data-msched]')?.textContent || '');
  ok(/energy or daylight/.test(note), 'the schedule carries the not-an-energy-calculation note');
  await shot('6-schedule');
  const [csvDl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-msched-csv]')]);
  const csvFile = path.join('/tmp', 'mw113-' + process.pid + '.csv'); await csvDl.saveAs(csvFile);
  const csvText = fs.readFileSync(csvFile, 'utf8'); fs.rmSync(csvFile, { force: true });
  ok(/Canopy/.test(csvText) && /W1/.test(csvText), 'CSV saves with the sunshade rows', csvText.slice(0, 160));

  console.log('== 7. Save as IFC, reload');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join('/tmp', 'mw113-' + process.pid + '.ifc');
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'latin1');
  ok(/CadCraft_Sunshade/.test(text) && /'Latitude'/.test(text), 'the saved file carries CadCraft_Sunshade with Latitude');
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => window.bimcraftPicture?.ext?.S?.data?.openings?.length === 2, null, { timeout: 60000 }).catch(() => {});
  await settled(); await page.waitForTimeout(800);
  W = await wins();
  const back = W.find((w) => w.guid === gS);
  ok(back?.shade?.kind === 'canopy' && back.shade.latitude === 40 && near(back.shade.projection, 600, 1) && back.bodyItems >= 1, 'reopened: kind, size and latitude are back and the canopy is in the body', JSON.stringify(back));
  ok(W.find((w) => w.guid === gN)?.shade?.latitude === -34, 'the north window keeps its own latitude -34');
  await shot('7-reopened');
  fs.rmSync(file, { force: true });
} catch (e) {
  fail++; console.log('  FAIL script: ' + (e.stack || e));
  await shot('zz-error').catch(() => {});
}
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|429)/.test(p));
ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(`${pass} ok, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s` + (notMine.length ? ' (page noise not from this lane: ' + notMine.length + ')' : ''));
process.exit(fail ? 1 : 0);
