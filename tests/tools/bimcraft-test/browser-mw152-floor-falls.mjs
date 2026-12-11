#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw152-floor-falls.mjs — MW.152 (falls to drains) in the real /lab page, headless. A floor by outline 2400 x 1800 drawn
 * with the model's own operation; the drains are added with the Properties buttons and real clicks on the plan, the fall and limit
 * typed; a corner dragged by its grip; delete and undo; 3D, a section, the schedule and its CSV; save as IFC and reopen.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-mw152-floor-falls.mjs [--shots <dir>]     (as root)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw152'], { encoding: 'utf8' }));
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
const model = () => page.evaluate(async (E) => {
  const F = await import(E + 'model-floors.js'), FM = await import(E + 'floor-falls-model.js'), { ModelWriter } = await import(E + 'model-write.js');
  const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid);
  const floors = F.readDrawnFloors(w), falls = FM.readFalls(w);
  return { floors: floors.map((f) => ({ id: f.id, guid: f.guid, points: f.points.map((p) => p.map(Math.round)) })), falls: falls.map((x) => ({ id: x.id, fall: x.falls.fall, limit: x.falls.limit, drains: x.falls.drains, stats: FM.fallsOf(floors.find((f) => f.guid === x.host), x.falls).stats })) };
}, E);
const wait = async () => { await settled(); await page.waitForTimeout(700); };
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const at = async (mm) => page.evaluate((p) => { const v = window.bimcraftPlan.view, r = v.canvas.getBoundingClientRect(), s = v.toScreen(p); return { x: r.left + s.x, y: r.top + s.y }; }, mm);
const clickAt = async (mm) => { const c = await at(mm); await page.mouse.move(c.x, c.y); await page.mouse.click(c.x, c.y); await page.waitForTimeout(300); };
const pickFloor = async () => { await page.evaluate(() => { const A = window.bimcraftPicture.ext, f = window.bimcraftFloors.state.floors[0]; A.setTool('select'); A.host.select([A.kb() + f.id]); }); await page.waitForTimeout(600); };
/** What the plan draws for the falls: the arrow labels and the line counts. */
const plan = () => page.evaluate(() => { const sc = window.bimcraftPlan.view.scene, s = sc.symbols.find((x) => x.falls); return { labels: (sc.rooms || []).filter((r) => /^1:/.test(r.label?.[0] || '')).map((r) => r.label[0]), lines: s ? s.lines.length : 0, thin: s ? s.thin.length : 0 }; });
const addDrain = async (kind, pts) => { await pickFloor(); await page.click('[data-mp-falls' + kind + ']'); for (const p of pts) await clickAt(p); await wait(); };
const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await wait(); await pickFloor(); };
const undo = async () => { await page.click('[data-act="undo"]'); await wait(); };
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
  await page.fill('[data-new-name]', 'Wet room'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Wet room/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();

  console.log('== 1. a floor 2400 x 1800; Falls with no drain; one drain in the middle');
  await page.evaluate(async (E) => {
    const F = await import(E + 'model-floors.js'), A = window.bimcraftPicture.ext;
    A.commit(F.placeDrawnFloor({ storey: A.S.data.levels[0].guid, points: [[0, 0], [2400, 0], [2400, 1800], [0, 1800]], kind: 'concrete', thickness: 150 }), { label: 'Floor', verb: 'Drew' });
  }, E);
  await wait();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  await page.waitForTimeout(600);
  await clickAt([600, 0]);   // a real click on the floor's outline picks it
  await page.waitForTimeout(600);
  ok(await page.locator('[data-mp-fallspoint]').count() === 1 && /No drain yet/.test(await txt('[data-mp-falls]') || ''), 'a click on the floor: Properties has Falls with no drain', await txt('[data-mp-falls]'));
  await page.click('[data-mp-fallspoint]');
  ok(/where the drain is/i.test(await txt('[data-model-hint]') || ''), 'the hint asks for the drain', await txt('[data-model-hint]'));
  await clickAt([1200, 900]); await wait();
  let M = await model();
  ok(M.falls.length === 1 && M.falls[0].drains.length === 1 && Math.hypot(M.falls[0].drains[0].at[0] - 1200, M.falls[0].drains[0].at[1] - 900) < 60, 'one click placed the drain in the middle', JSON.stringify(M.falls[0]?.drains));
  let P = await plan();
  ok(P.labels.length === 4 && P.labels.every((l) => l === '1:80') && P.lines >= 18, 'plan: the drain and four arrows labelled 1:80', JSON.stringify(P));
  await pickFloor();
  ok((await txt('[data-mp-fallsat]'))?.startsWith('20') && /^3[89]/.test(await txt('[data-mp-fallsthick]') || ''), 'read-outs: 20 at the drain, about 39 thickest', (await txt('[data-mp-fallsat]')) + ' / ' + (await txt('[data-mp-fallsthick]')));
  ok(/drainage calculation/.test(await txt('[data-mp-fallsnote]') || '') && /1\.25 %/.test(await txt('[data-mp-fallpct]') || ''), 'the note, and the fall shown both ways');
  console.log('   volume', await txt('[data-mp-fallsvol]'), '| highest', await txt('[data-mp-fallshigh]'));
  await page.locator('[data-mp-fallsnote]').scrollIntoViewIfNeeded();
  await shot('1-one-drain');

  console.log('== 2. 3D, and a cut through the drain');
  await page.evaluate(() => { const A = window.bimcraftPicture.ext; A.host.select([]); A.host.viewer(); });
  await page.evaluate(() => window.bimcraftPicture.ext.setTool('select'));
  const three = await page.evaluate(async () => {
    const b = [...document.querySelectorAll('[data-mlayout], [data-model-layout] button, [data-layout]')].find((x) => /^(3D|model)$/i.test(x.dataset.mlayout || x.dataset.layout || x.textContent.trim()));
    b?.click();
    return !!b;
  });
  await page.waitForTimeout(1500);
  const v3 = await page.evaluate(() => { const v = window.bimcraftPicture.ext.host.viewer(); if (!v) return null; v.view('front'); return { keys: v.allKeys().size, hasFinish: v.allKeys().has(window.bimcraftPicture.ext.kb() + window.bimcraftFloors.state.falls[0].id) }; });
  ok(v3?.hasFinish, '3D holds the finish as an element', JSON.stringify(v3));
  await shot('2-3d-front');
  await page.evaluate(() => { const v = window.bimcraftPicture.ext.host.viewer(); const d = v.box.max.z - v.box.min.z; v.setSection({ axis: 'front', offset: d / 2, flip: false }); v.view('front'); });
  await page.waitForTimeout(1200);
  await shot('2-section-through-drain');
  await page.evaluate(() => { const v = window.bimcraftPicture.ext.host.viewer(); v.view('iso'); v.setSection(null); });
  await page.waitForTimeout(800);
  await shot('2-3d-iso');
  console.log('   (3D layout button found: ' + three + ')');
  await page.evaluate(() => window.bimcraftPicture.ext.ensurePlan?.());

  console.log('== 3. a second drain: a ridge, each side to its own');
  await pickFloor();
  const thin1 = (await plan()).thin;
  await page.click('[data-mp-fallsdel]'); await wait();
  M = await model();
  ok(M.falls.length === 0, 'Remove the only drain: the finish goes');
  await addDrain('point', [[600, 900]]);
  await addDrain('point', [[1800, 900]]);
  M = await model(); P = await plan();
  ok(M.falls[0]?.drains.length === 2 && P.labels.length === 8 && P.thin > thin1 + 8, 'two drains: eight arrows and a dash-dot ridge between', JSON.stringify([M.falls[0]?.drains, P]));
  await page.evaluate(() => window.bimcraftPicture.ext.host.select([]));
  await page.waitForTimeout(500);
  await shot('3-two-drains');

  console.log('== 4. a channel drain along one short side instead');
  await pickFloor();
  await page.click('[data-mp-fallsdel] >> nth=0'); await wait(); await pickFloor();
  await page.click('[data-mp-fallsdel] >> nth=0'); await wait();
  await addDrain('channel', [[0, 0], [0, 1800]]);
  M = await model(); P = await plan();
  ok(M.falls[0]?.drains.length === 1 && M.falls[0].drains[0].kind === 'channel', 'two clicks placed the channel', JSON.stringify(M.falls[0]?.drains));
  ok(P.labels.length === 1 && Math.abs(M.falls[0].stats.thickest - 50) < 0.5, 'one arrow; one plane, 50 thickest (20 + 2400 / 80)', JSON.stringify([P, M.falls[0]?.stats.thickest]));
  await page.evaluate(() => window.bimcraftPicture.ext.host.select([]));
  await page.waitForTimeout(500);
  await shot('4-channel');

  console.log('== 5. fall 2 %, then a limit below the thickest');
  await pickFloor();
  await typeIn('[data-mp-fall]', '2 %');
  M = await model(); P = await plan();
  ok(Math.abs(M.falls[0].fall - 0.02) < 1e-9 && P.labels[0] === '1:50' && /^68/.test(await txt('[data-mp-fallsthick]') || ''), 'typed 2 %: label 1:50, thickest 68', JSON.stringify([P.labels, await txt('[data-mp-fallsthick]')]));
  ok(await page.locator('[data-mp-fallswarn]').count() === 0, 'under the limit of 100: no warning');
  await typeIn('[data-mp-fallslimit]', '40');
  ok(/Thicker than the limit of 40/.test(await txt('[data-mp-fallswarn]') || ''), 'limit 40: the warning', await txt('[data-mp-fallswarn]'));
  await page.locator('[data-mp-fallsnote]').scrollIntoViewIfNeeded();
  await shot('5-warning');
  await page.fill('[data-mp-fall]', '80'); await page.press('[data-mp-fall]', 'Enter'); await page.waitForTimeout(500);
  ok(/1:80 or 1\.25 %/.test(await txt('[data-status]') || '') && Math.abs((await model()).falls[0].fall - 0.02) < 1e-9, 'a bare number is refused with a message', await txt('[data-status]'));

  console.log('== 6. a corner dragged by its grip; delete; one Undo each');
  await pickFloor();
  const from = await at([2400, 1800]), to = await at([3000, 1800]);
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, from.y, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up(); await wait();
  M = await model();
  ok(M.floors[0].points.some((p) => p[0] > 2900) && Math.abs(M.falls[0].stats.thickest - 80) < 1.5, 'the corner moved to 3000: the finish follows (thickest 80)', JSON.stringify([M.floors[0].points, M.falls[0].stats.thickest]));
  await shot('6-corner-moved');
  await undo(); M = await model();
  ok(!M.floors[0].points.some((p) => p[0] > 2900) && Math.abs(M.falls[0].stats.thickest - 68) < 0.5, 'one Undo: floor and finish back');
  await pickFloor();
  await page.mouse.move((await at([1200, 900])).x, (await at([1200, 900])).y);
  await page.keyboard.press('Delete'); await wait();
  M = await model();
  ok(M.floors.length === 0 && M.falls.length === 0 && (await plan()).labels.length === 0, 'Delete the floor: the finish goes too', JSON.stringify(M));
  await undo(); M = await model();
  ok(M.floors.length === 1 && M.falls.length === 1, 'one Undo: both back');

  console.log('== 6b. a reshape that leaves the channel off the floor; Delete on the finish alone');
  await page.evaluate(async (E) => { const ME = await import(E + 'model-floor-edit.js'), A = window.bimcraftPicture.ext; A.commit(ME.reshapeDrawnFloor(window.bimcraftFloors.state.floors[0].guid, [[500, 0], [2400, 0], [2400, 1800], [500, 1800]]), { label: 'Floor', verb: 'Changed' }); }, E);
  await wait(); await page.waitForTimeout(800);
  ok((await model()).falls.length === 0 && /1 drain was no longer on the floor/.test(await txt('[data-status]') || ''), 'the drain is dropped and the status line says so', await txt('[data-status]'));
  await undo();
  ok((await model()).falls.length === 1, 'one Undo: the finish is back');
  await page.evaluate(() => { const A = window.bimcraftPicture.ext; A.setTool('select'); A.host.select([A.kb() + window.bimcraftFloors.state.falls[0].id]); });
  await page.waitForTimeout(700);
  ok(await page.locator('[data-mp-fallspoint]').count() === 1 && await page.locator('[data-mp-flthick]').count() === 0, 'the finish picked on its own shows the Falls part');
  await page.mouse.move((await at([1200, 900])).x, (await at([1200, 900])).y);
  await page.keyboard.press('Delete'); await wait();
  M = await model();
  ok(M.floors.length === 1 && M.falls.length === 0, 'Delete on the finish takes the falls off; the floor stays', JSON.stringify([M.floors.length, M.falls.length]));
  await undo();
  ok((await model()).falls.length === 1, 'one Undo: the finish is back');

  console.log('== 7. the schedule Floor falls and its CSV');
  await page.evaluate(() => window.bimcraftPicture.ext.host.select([]));
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); s.value = 'floorfalls'; s.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(800);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-msched] tbody tr')].map((r) => [...r.children].map((c) => c.textContent)));
  console.log('   rows:', JSON.stringify(rows));
  ok(rows.some((r) => r.includes('1 channel') && r.includes('1:50')), 'it lists the floor with its drains, fall and figures');
  ok(/drainage calculation/.test(await txt('[data-msched]') || ''), 'the schedule carries the note');
  await page.evaluate(() => document.querySelector('[data-msched]')?.scrollIntoView());
  await shot('7-schedule');
  const [csvDl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate(() => document.querySelector('[data-msched-csv]').click())]);
  const csvFile = path.join('/tmp', 'mw152-' + process.pid + '.csv'); await csvDl.saveAs(csvFile);
  const csvText = fs.readFileSync(csvFile, 'utf8'); fs.rmSync(csvFile, { force: true });
  ok(/1:50/.test(csvText) && /1 channel/.test(csvText), 'CSV saves with the row', csvText.slice(0, 200));

  console.log('== 8. save as IFC, reopen');
  const was = (await model()).falls[0];
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join('/tmp', 'mw152-' + process.pid + '.ifc');
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'latin1');
  ok(/CadCraft_FloorFalls/.test(text) && /IFCTRIANGULATEDFACESET/.test(text), 'the saved file carries the covering and its set');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => window.bimcraftFloors?.state?.falls?.length === 1, null, { timeout: 60000 }).catch(() => {});
  await wait();
  const back = (await model()).falls[0];
  ok(back && Math.abs(back.fall - was.fall) < 1e-9 && back.drains[0].kind === 'channel' && Math.abs(back.stats.thickest - was.stats.thickest) < 0.01, 'reopened: drains, fall and the sloped top are back', JSON.stringify(back));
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
