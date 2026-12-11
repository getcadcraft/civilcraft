#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw153-projecting-window.mjs — MW.153 (projecting windows: box, bay, bow) in the real /lab page, headless. A 5 x 4 m
 * room, a 2400 x 1200 window; everything about the projection is done through the Properties part with real picks and typing.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-mw153-projecting-window.mjs [--shots <dir>]     (as root)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw153'], { encoding: 'utf8' }));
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
  return readOpenings(w).filter((o) => o.kind === 'window').sort((a, b) => b.width - a.width).map((o) => ({ id: o.id, guid: o.guid, offset: Math.round(o.offset), width: Math.round(o.width), project: o.project, shade: o.shade, bodyItems: w.bodyItemsOf(o.id).length }));
}, E);
const pick = async (guid) => { await page.evaluate((g) => { const A = window.bimcraftPicture.ext; const o = A.S.data.openings.find((x) => x.guid === g); A.host.select([A.kb() + o.id]); }, guid); await page.waitForTimeout(500); };
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await settled(); await page.waitForTimeout(500); };
/** The plan symbol of one window: line counts, the lengths of the outline's sides, how far south it reaches. */
const planSym = (guid) => page.evaluate((g) => {
  const s = window.bimcraftPlan.view.scene.symbols.find((x) => x.guid === g);
  if (!s) return null;
  const out = s.lines.slice(2);
  return { lines: s.lines.length, thin: s.thin.length, sides: out.map((l) => Math.hypot(l[2] - l[0], l[3] - l[1])), minY: Math.min(...out.flatMap((l) => [l[1], l[3]])), xs: out.flatMap((l) => [l[0], l[2]]) };
}, guid);
const set = async (sel, v) => { await page.selectOption(sel, v); await settled(); await page.waitForTimeout(700); };
const status = () => txt('[data-status]');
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
  await page.fill('[data-new-name]', 'Bay'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Bay/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();

  console.log('== 1. a 5 x 4 m room, a 2400 x 1200 window');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [5000, 0] }, { a: [5000, 0], b: [5000, 4000] }, { a: [5000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext, D = A.S.data;
    const s = D.walls.find((w) => w.a[1] === 0 && w.b[1] === 0), n = D.walls.find((w) => w.a[1] === 4000 && w.b[1] === 4000);
    A.commit(OPS.placeOpening({ wall: s.guid, typeKey: 'win-fixed', offset: 1300, width: 2400, height: 1200, sill: 900, face: 'right' }), { label: 'Window', verb: 'Placed' });
    A.commit(OPS.placeOpening({ wall: n.guid, typeKey: 'win-fixed', offset: 1900, width: 1200, height: 1200, sill: 900, face: 'right' }), { label: 'Window', verb: 'Placed' });
  }, E);
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  let W = await wins();
  ok(W.length === 2 && W.every((w) => w.project === null), 'two flat windows');
  const g = W[0].guid, flatBody = W[0].bodyItems, flatSym = await planSym(g);
  const me = async () => (await wins()).find((w) => w.guid === g);
  await pick(g);
  ok(await page.locator('[data-mp-proj-kind]').count() === 1 && await page.inputValue('[data-mp-proj-kind]') === 'none', 'Properties has Projecting, None');

  console.log('== 2. Box 450');
  await set('[data-mp-proj-kind]', 'box'); await pick(g);
  let a = await me();
  ok(a.project?.kind === 'box' && a.project.out === 450 && a.bodyItems === 15, 'a box 450 out: 4 posts, 6 rails, 3 panes, seat, head', JSON.stringify(a));
  let s = await planSym(g);
  ok(s.lines === 5 && s.thin === 3 && near(s.minY, -550, 1) && near(Math.max(...s.sides), 2400), 'plan: a rectangle outside the wall, glass lines on three sides', JSON.stringify(s));
  ok(/Glass area: 3\.18 m²/.test(await txt('[data-mp-proj-read="glass"]') || ''), 'read-out: glass area 3.18 m² (3,175,200 mm²)', await txt('[data-mp-proj-read="glass"]'));
  ok(/replaces the window's flat frame/.test(await txt('[data-mp-proj-note]') || ''), 'the part says what the setting changes');
  await page.locator('[data-mp-proj-kind]').scrollIntoViewIfNeeded();
  await shot('2-box-plan');

  console.log('== 3. Bay 600 at 45, then 60, then too far, then your own angle');
  await shot('2-box-3d');
  await set('[data-mp-proj-kind]', 'bay'); await pick(g);
  a = await me();
  ok(a.project?.kind === 'bay' && a.project.out === 600 && a.project.angle === 45, 'bay 600 at 45', JSON.stringify(a.project));
  ok(/Front width: 1200/.test(await txt('[data-mp-proj-read="front"]') || ''), 'read-out: front 1200', await txt('[data-mp-proj-read="front"]'));
  s = await planSym(g);
  ok(s.sides.length === 3 && near(s.sides[1], 1200) && near(s.sides[0], 848.53), 'plan: front 1200, sides 849', JSON.stringify(s.sides));
  await shot('3-bay-plan');
  await set('[data-mp-proj-angle]', '60'); await pick(g);
  ok(/Front width: 170\d/.test(await txt('[data-mp-proj-read="front"]') || ''), '60 degrees: the front grows to 1707', await txt('[data-mp-proj-read="front"]'));
  await set('[data-mp-proj-angle]', '45'); await pick(g);
  await typeIn('[data-mp-proj-out]', '1300');
  const said = await status();
  ok(/1[,.]?050/.test(said || '') && /300/.test(said || ''), '1300 refused: names 1050 and the 300 front', said);
  ok((await me()).project.out === 600 && /600/.test(await page.inputValue('[data-mp-proj-out]')), 'nothing changed, the field is back at 600');
  await page.selectOption('[data-mp-proj-angle]', 'own');
  ok(await page.isVisible('[data-mp-proj-angleown]'), 'Your own shows an angle field');
  await typeIn('[data-mp-proj-angleown]', '50'); await pick(g);
  ok((await me()).project.angle === 50 && await page.inputValue('[data-mp-proj-angle]') === 'own', 'own angle 50 kept');
  await set('[data-mp-proj-angle]', '45'); await pick(g);
  await typeIn('[data-mp-proj-seatin]', '150'); await pick(g);
  s = await planSym(g);
  ok((await me()).project.seatIn === 150 && s.thin === 6, 'seat 150 into the room: its edge on the plan', JSON.stringify(s));

  console.log('== 4. Bow 5 and 7 panes');
  await set('[data-mp-proj-kind]', 'bow'); await pick(g);
  s = await planSym(g);
  ok((await me()).project.panes === 5 && s.sides.length === 5 && s.sides.every((v) => near(v, s.sides[0], 0.01)), 'bow: five equal sides', JSON.stringify(s.sides));
  await typeIn('[data-mp-proj-panes]', '7'); await pick(g);
  s = await planSym(g);
  a = await me();
  ok(a.project.panes === 7 && s.sides.length === 7 && s.sides.every((v) => near(v, s.sides[0], 0.01)) && a.bodyItems === 31, 'seven equal sides', JSON.stringify([s.sides, a.bodyItems]));
  await shot('4-bow-plan');
  await typeIn('[data-mp-proj-panes]', '12');
  ok(/3 to 9/.test(await status() || '') && (await me()).project.panes === 7, '12 panes refused', await status());

  console.log('== 6. Move, narrow, delete: one Undo each');
  await set('[data-mp-proj-kind]', 'bay'); await pick(g);
  await typeIn('[data-mp-proj-seatin]', '0'); await pick(g);
  const x0 = Math.min(...(await planSym(g)).xs), off0 = (await me()).offset;
  await typeIn('[data-mp-ostart]', '700'); await pick(g);
  a = await me();
  s = await planSym(g);
  ok(a.offset !== off0 && near(Math.min(...s.xs) - x0, a.offset - off0, 1) && a.project.kind === 'bay', 'moved along the wall: the bay follows', JSON.stringify([off0, a.offset]));
  await typeIn('[data-mp-ow]', '1800'); await pick(g);
  s = await planSym(g);
  ok((await me()).width === 1800 && near(s.sides[1], 600), 'width 1800: the front is 600', JSON.stringify(s.sides));
  await typeIn('[data-mp-ow]', '1200'); await page.waitForTimeout(600);
  const cutSaid = await status();
  ok((await me()).project.out === 450 && /stands out 450/.test(cutSaid || ''), 'width 1200: cut to 450, and a line says so', cutSaid);
  await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(700);
  a = await me();
  ok(a.width === 1800 && a.project.out === 600, 'one Undo: 1800 and 600 are back', JSON.stringify(a));
  await pick(g);
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(700);
  ok(!(await me()) && (await wins()).length === 1 && !(await planSym(g)), 'Delete: all gone');
  await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(700);
  ok((await me())?.project?.kind === 'bay', 'one Undo: back, still a bay');
  await pick(g);
  await typeIn('[data-mp-ow]', '2400'); await pick(g);

  console.log('== 7. The window schedule');
  await page.evaluate(() => { window.bimcraftPicture.ext.host.select([]); });
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); s.value = 'windows'; s.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(900);
  const table = await page.evaluate(() => ({ head: [...document.querySelectorAll('[data-msched] thead th')].map((c) => c.textContent.trim()), rows: [...document.querySelectorAll('[data-msched] tbody tr')].map((r) => [...r.children].map((c) => c.textContent.trim())) }));
  console.log('   ', JSON.stringify(table));
  ok(table.head.some((h) => /Projecting/.test(h)) && table.head.some((h) => /Stands out/.test(h)), 'columns Projecting and Stands out');
  ok(table.rows.some((r) => r.includes('Bay') && r.some((c) => /^600/.test(c))) && table.rows.some((r) => r[r.length - 1] === '' && r[r.length - 2] === ''), 'Bay and 600 for it, nothing for the other');
  await shot('7-schedule');

  console.log('== 8. A canopy on the same window; save as IFC; reload; curved wall');
  await pick(g);
  await set('[data-mp-shade-kind]', 'canopy'); await pick(g);
  a = await me();
  ok(a.shade?.kind === 'canopy' && a.project?.kind === 'bay' && a.bodyItems === 16, 'both are there', JSON.stringify(a));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join('/tmp', 'mw153-' + process.pid + '.ifc');
  await dl.saveAs(file);
  ok(/CadCraft_ProjectingWindow/.test(fs.readFileSync(file, 'latin1')), 'the saved file carries CadCraft_ProjectingWindow');
  await page.setInputFiles('[data-file]', file);
  await page.waitForTimeout(2500);
  await page.waitForFunction(() => window.bimcraftPicture?.ext?.S?.data?.openings?.length === 2, null, { timeout: 60000 }).catch(() => {});
  await settled(); await page.waitForTimeout(1200);
  fs.rmSync(file, { force: true });
  a = await me();
  ok(a?.project?.kind === 'bay' && a.project.out === 600 && a.project.angle === 45 && a.shade?.kind === 'canopy' && a.bodyItems === 16, 'reopened: kind and sizes are back and drawn', JSON.stringify(a));
  await page.click('[data-model-toggle]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled(); await page.waitForTimeout(1200);
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  ok((await planSym(g))?.sides.length === 3, 'drawn on the plan after reopening', JSON.stringify(await planSym(g)));
  await shot('8-reopened');

  console.log('== 5. Elevation and 3D');
  await pick(g);
  await set('[data-mp-shade-kind]', 'none'); await pick(g);
  // 3D: the camera in front of the window outside the building, then inside the room
  const look = async (dist, up, side) => page.evaluate(([g, dist, up, side]) => {
    const A = window.bimcraftPicture.ext, v = window.bimcraftPicture.viewer(), o = A.S.data.openings.find((x) => x.guid === g);
    A.host.select([]);
    const b = v.keyBounds([A.kb() + o.id]), all = v.keyBounds([...A.S.data.walls.map((w) => A.kb() + w.id)]);
    const mid = (q) => q.min.map((n, i) => (n + q.max[i]) / 2), c = mid(b), m = mid(all);
    const d = Math.abs(c[0] - m[0]) > Math.abs(c[2] - m[2]) ? [Math.sign(c[0] - m[0]), 0, 0] : [0, 0, Math.sign(c[2] - m[2])];
    v.controls.target.set(c[0], c[1], c[2]);
    v.camera.position.set(c[0] + d[0] * dist + (d[2] ? side : 0), c[1] + up, c[2] + d[2] * dist + (d[0] ? side : 0));
    v.camera.near = 0.05; v.camera.updateProjectionMatrix(); v.controls.update(); v.render();
    return { box: b, d };
  }, [g, dist, up, side]);
  await page.click('[data-model-toggle]'); await page.waitForTimeout(1200);
  const bb = (await look(4.5, 1.6, 2.2)).box;
  await page.waitForTimeout(600);
  await shot('5-3d-outside');
  const size = bb.max.map((n, i) => n - bb.min[i]).sort((p, q) => p - q);
  ok(size[2] > 2.3 && size[1] > 1.3 && size[0] > 0.7, '3D body: about 2.4 wide, 1.34 high, 0.6 + head out (and the seat back across the wall)', JSON.stringify(size));
  await look(-2.6, 1.0, 0.4); await page.waitForTimeout(600);
  await shot('2-3d-inside');
  await page.click('[data-model-toggle]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled(); await page.waitForTimeout(800);
  await page.evaluate(() => { window.bimcraftPicture.ext.host.select([]); window.bimcraftElevEdit.open('elevation:south'); });
  await page.waitForSelector('[data-ev-svg]'); await page.waitForTimeout(2500);
  const ev = await page.locator('[data-ev-svg]');
  await ev.scrollIntoViewIfNeeded();
  if (SHOTS) await ev.screenshot({ path: path.join(SHOTS, '5-elevation-south.png') });
  const xsEv = await page.evaluate(() => [...document.querySelectorAll('[data-ev-svg] line, [data-ev-svg] path, [data-ev-svg] polygon, [data-ev-svg] polyline, [data-ev-svg] rect')].length);
  ok(xsEv >= 5, 'the south elevation draws (the picture is looked at)', String(xsEv));

  console.log('== 9. A curved wall offers nothing and says why; the part in view');
  await page.evaluate(() => window.bimcraftElevEdit.close?.());
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Curve'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]'); await waitStatus(/^New building Curve/); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{ a: [0, 0], b: [6000, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.placeOpening({ wall: A.S.data.walls[0].guid, typeKey: 'win-fixed', offset: 1800, width: 2400, height: 1200, sill: 900, face: 'right' }), { label: 'Window', verb: 'Placed' });
  }, E);
  await settled(); await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  const gc = (await wins())[0].guid;
  await pick(gc);
  await set('[data-mp-proj-kind]', 'bay'); await pick(gc);
  await page.locator('[data-mp-proj-note]').scrollIntoViewIfNeeded(); await shot('9-properties-bay');
  await page.evaluate(async (E) => { const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext; A.commit(OPS.changeWall(A.S.data.walls[0].guid, { bulge: 0.2 }), { label: 'Wall', verb: 'Changed' }); }, E);
  await settled(); await page.waitForTimeout(900); await pick(gc);
  ok(/curved wall cannot stand out/.test(await txt('[data-mp-proj-why="curved"]') || '') && await page.locator('[data-mp-proj-kind]').count() === 0, 'curved wall: no fields, and why', await txt('[data-mp-proj-why]'));
  ok((await wins())[0].bodyItems < 15, 'and it is drawn flat', String((await wins())[0].bodyItems));
  await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(900);
  ok((await wins())[0].project?.kind === 'bay' && (await wins())[0].bodyItems === 15, 'straight again: the bay is back');
} catch (e) {
  fail++; console.log('  FAIL script: ' + (e.stack || e));
  await shot('zz-error').catch(() => {});
}
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|429)/.test(p));
ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(`${pass} ok, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s` + (notMine.length ? ' (page noise not from this lane: ' + notMine.length + ')' : ''));
process.exit(fail ? 1 : 0);
