#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-terrain-regions-fx719.mjs: 0.13 FX.719 P2 and FX.720 (lane A) in /lab/bimcraft (headless, real clicks): Build > Region draws a lawn
 * and a gravel area on the ground, Properties shows area / area on the slope / volume, a deeper pad lowers the regions with the grade,
 * save and reopen keep them; then the ground out of CivilCraft's IFC (surface chooser) replaces the terrain and keeps pad, paving and regions
 * (window.ccBimTerrain.fromPoints too).
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-terrain-regions-fx719.mjs [--shots <dir>]
 * Run as root: a session for its own test admin (tools/cadcraft-test/admin.php session bimterr). Fails on any console error.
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
const oi = process.argv.indexOf('--only');
const ONLY = oi > 0 ? process.argv[oi + 1].split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimterr'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });

const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
const roofs = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.roofs.map((r) => ({ guid: r.guid, parts: r.parts.length, edges: r.edges, plate: Math.round(r.plate), fascia: Math.round(r.fascia), soffit: r.soffit })));
const levelValues = () => page.$$eval('[data-model-level] option', (o) => o.map((x) => x.value));
const saveText = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-save]')]); return fs.readFileSync(await dl.path(), 'utf8'); };



const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'bimreg-'));
const CIVIL = path.join(REPO, 'tools/civilcraft-test/fixtures/ifc/demo-4x3.ifc');
/** The max / min z of an element's body in a saved IFC (element -> shape -> representation -> face set -> point list), file units. */
function bodyZ(text, guid) {
  const L = new Map(); for (const m of text.matchAll(/^#(\d+)=(.*);$/gm)) L.set(m[1], m[2]);
  const refs = (s) => [...s.matchAll(/#(\d+)/g)].map((x) => x[1]);
  const el = [...L.entries()].find(([, v]) => v.includes("'" + guid + "'"));
  if (!el) return null;
  let cur = refs(el[1].split(',').slice(5, 7).join(','))[0], seen = 0;
  const walk = (id, d = 0) => { const v = L.get(id); if (!v || d > 8) return null; if (v.startsWith('IFCCARTESIANPOINTLIST3D')) { const z = [...v.matchAll(/\(([-0-9.eE+]+),([-0-9.eE+]+),([-0-9.eE+]+)\)/g)].map((m) => Number(m[3])); return { hi: Math.max(...z), lo: Math.min(...z) }; } for (const r of refs(v)) { const o = walk(r, d + 1); if (o) return o; } return null; };
  void cur; void seen;
  const shape = refs(el[1]).map((r) => L.get(r)).findIndex((v) => v && v.startsWith('IFCPRODUCTDEFINITIONSHAPE'));
  const sid = refs(el[1])[shape]; return sid ? walk(sid) : null;
}
const saveOk = async () => { await page.waitForFunction(() => { const b = document.querySelector('[data-save]'); return b && !b.disabled; }, null, { timeout: 120000 }); return saveText(); };
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Regions FX719');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Regions FX719/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.click('[data-mtool="wall"]');
  await page.selectOption('[data-model-walltype]', 'ext-2x6');
  await page.click('[data-model-fit]');
  await page.waitForTimeout(700);   // let the plan settle after Fit before the first corner (a moving view bent the room in one run)
  for (const [x, y] of [[0, 0], [9000, 0], [9000, 6000], [0, 6000], [0, 0]]) { await planClick(x, y); await page.waitForTimeout(250); }
  await settled();
  console.log('== FX.719 P2: a ground, a pad, two regions');
  await page.keyboard.press('Escape');
  await page.click('[data-rtab="props"]').catch(() => {});
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="terrain"]');
  const rows = ['P,N,E,Z,D'];
  let n2 = 1;
  for (let x = -60; x <= 60; x += 10) for (let y = -50; y <= 50; y += 10) rows.push([n2++, 2000000 + y, 6000000 + x, 500 + x / 10, 'GND'].join(','));
  const survey = path.join(TMP, 'survey.csv'); fs.writeFileSync(survey, rows.join('\n'));
  await page.selectOption('[data-res-trunit]', 'ft');
  await page.setInputFiles('[data-res-trfile]', survey);
  await page.waitForSelector('dialog[open] button:has-text("Use these units")', { timeout: 60000 }).then(() => page.click('dialog[open] button:has-text("Use these units")')).catch(() => {});   // the points list states no unit: the shell's one dialog asks
  await settled();
  await page.waitForFunction(() => !!window.bimcraftRes.state.terrain, null, { timeout: 60000 });
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="pad"]');
  await planClick(4500, 3000);
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.pads.length === 1, null, { timeout: 60000 });
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="region"]');
  ok(await page.isVisible('[data-mopts="region"] [data-res-rgkind]') && await page.isVisible('[data-mopts="region"] [data-res-rgdepth]'), 'Build > Region: the kind and the depth are offered');
  ok((await page.$$eval('[data-res-rgkind] option', (o) => o.map((x) => x.value))).join() === 'lawn,gravel,planting,topsoil,paving-base,other', 'kinds: lawn, gravel, planting, topsoil strip, paving base, other');
  { const [cx, cy] = await at(4500, 3000); await page.mouse.move(cx, cy); for (let k = 0; k < 3; k++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(80); } }
  await page.selectOption('[data-res-rgkind]', 'lawn');
  for (const [x, y] of [[12000, 1000], [15000, 1000], [15000, 4000], [12000, 4000]]) await planClick(x, y);
  await page.keyboard.press('Enter');
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.regions.length === 1, null, { timeout: 60000 });
  await page.selectOption('[data-res-rgkind]', 'gravel');
  for (const [x, y] of [[9300, 500], [10300, 500], [10300, 2500], [9300, 2500]]) await planClick(x, y);
  await page.keyboard.press('Enter');
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.regions.length === 2, null, { timeout: 60000 });
  let RG = await page.evaluate(() => window.bimcraftRes.state.regions.map((r) => ({ guid: r.guid, kind: r.kind, depth: r.depth, n: r.points.length, x0: r.points[0][0] })));
  ok(RG.length === 2 && RG.map((r) => r.kind).join() === 'lawn,gravel' && RG.every((r) => r.n === 4 && Math.abs(r.depth - 150) < 1e-6), 'two regions drawn by their corners: a lawn and a gravel area, 150 mm deep');
  await page.click('[data-toolbar] [data-view="iso"]').catch(() => {});
  await page.waitForTimeout(800);
  await shot(page, 'fx719-regions-01-iso');
  await page.click('[data-mtool="select"]').catch(() => {});
  await page.evaluate((g) => { const R = window.bimcraftRes; const r = R.state.regions.find((x) => x.guid === g); R.api.host.select([R.api.kb() + r.id]); }, RG[0].guid);
  await page.waitForSelector('[data-mp-rgarea]', { timeout: 30000 });
  const num = async (s) => Number(((await page.textContent(s)) || '').replace(/[^0-9.]/g, ''));
  const a2 = await num('[data-mp-rgarea]'), a3 = await num('[data-mp-rgarea3d]'), vv = await num('[data-mp-rgvol]');
  ok(Math.abs(a2 - 9) < 0.05 && a3 >= a2 && a3 < a2 * 1.15 && Math.abs(vv - 1.35) < 0.03, 'Properties of the lawn: ' + a2 + ' m2 (a 3 m x 3 m area), ' + a3 + ' m2 on the slope, ' + vv + ' m3 (= 9 x 0.15)');
  await shot(page, 'fx719-regions-02-props');
  // the pad 600 deep: the regions follow the grade
  const before = bodyZ(await saveOk(), RG[1].guid);
  await page.evaluate(() => { const R = window.bimcraftRes; R.api.host.select([R.api.kb() + R.state.pads[0].id]); });
  await page.waitForSelector('[data-mp-paddepth]');
  await page.fill('[data-mp-paddepth]', '600 mm'); await page.press('[data-mp-paddepth]', 'Enter');
  await settled();
  await page.waitForFunction(() => Math.abs(window.bimcraftRes.state.pads[0].depth - 600) < 1, null, { timeout: 60000 });
  const savedText = await saveOk();   // Save as IFC clears the change list, so this one text serves the reopen below too
  const after = bodyZ(savedText, RG[1].guid);
  ok(before && after && Math.abs((before.hi - after.hi) - (600 - 203.2)) < 4 && Math.abs((after.hi - after.lo) - 150) < 4, 'the pad set 600 under the floor: the gravel on it went down ' + (before.hi - after.hi).toFixed(1) + ' mm (wanted 396.8), still 150 mm thick');
  await shot(page, 'fx719-regions-03-pad-deeper');
  // save and reopen
  const saved = savedText;
  await page.setInputFiles('[data-file]', { name: 'regions-saved.ifc', mimeType: 'application/x-step', buffer: Buffer.from(saved) });
  await page.waitForFunction(() => window.bimcraftRes?.state?.regions?.length === 2 && !!window.bimcraftRes.state.terrain, null, { timeout: 120000 });
  RG = await page.evaluate(() => window.bimcraftRes.state.regions.map((r) => ({ guid: r.guid, kind: r.kind, depth: r.depth })));
  ok(RG.length === 2 && RG.map((r) => r.kind).sort().join() === 'gravel,lawn', 'saved and reopened: both regions are still there (' + RG.map((r) => r.kind).join(', ') + ')');
  await shot(page, 'fx719-regions-04-reopened');

  await page.click('[data-model-layout="plan"]');   // a reopened model opens in 3D
  await settled();
  console.log('== FX.720 lane A: the ground out of CivilCraft\'s IFC replaces the terrain (pad, paving, regions kept)');
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="paving"]');
  await page.selectOption('[data-res-hdkind]', 'driveway');
  for (const [x, y] of [[9800, 6500], [12000, 6500], [12000, 8500], [9800, 8500]]) await planClick(x, y);
  await page.keyboard.press('Enter');
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.hards.length === 1, null, { timeout: 60000 });
  const guid0 = await page.evaluate(() => window.bimcraftRes.state.terrain.guid);
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="terrain"]');
  await page.setInputFiles('[data-res-trfile]', CIVIL);
  await page.waitForSelector('[data-res-lxdialog]', { timeout: 60000 });
  ok((await page.$$('[data-res-lxpick]')).length === 3, 'the IFC holds three terrain surfaces: the same chooser as LandXML offers them');
  await shot(page, 'fx719-regions-05-chooser');
  await page.click('[data-res-lxpick="0"]');
  await page.waitForFunction(() => window.bimcraftRes.state.terrain?.source === 'ifc', null, { timeout: 120000 });
  await settled();
  const S = await page.evaluate(() => { const R = window.bimcraftRes.state; return { guid: R.terrain.guid, src: R.terrain.source, n: R.terrain.pts.length, faces: R.terrain.faces.length, pads: R.pads.length, hards: R.hards.length, regions: R.regions.length, mode: R.terrain.baseMode }; });
  ok(S.guid === guid0 && S.src === 'ifc' && S.n === 289 && S.faces === 512 && S.pads === 1 && S.hards === 1 && S.regions === 2, 'the terrain replaced in place (same element): 289 points / 512 faces from the file, the pad, the paving and both regions kept');
  await page.click('[data-toolbar] [data-view="iso"]').catch(() => {});
  await page.waitForTimeout(800);
  await shot(page, 'fx719-regions-06-civil-ground');
  // undo: the survey ground is back in one step
  await page.keyboard.press('Control+z');
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.terrain?.source !== 'ifc', null, { timeout: 60000 });
  ok(await page.evaluate(() => window.bimcraftRes.state.pads.length === 1 && window.bimcraftRes.state.regions.length === 2), 'Undo: the survey ground is back, pad and regions as they were');
  // the page hook the Point clouds add-on calls (A to B contract)
  const hook = await page.evaluate(async () => {
    if (!window.ccBimTerrain?.fromPoints) return null;
    const pts = []; for (let x = -30; x <= 30; x += 3) for (let y = -30; y <= 30; y += 3) pts.push({ x, y, z: 100 + x / 10 });
    const r = await window.ccBimTerrain.fromPoints({ points: pts, unit: 'm', detail: 20000, baseMode: 'thickness', thickness: 250, replace: true });
    const R = window.bimcraftRes.state;
    return { r, src: R.terrain.source, mode: R.terrain.baseMode, thick: R.terrain.thickness, n: R.terrain.pts.length, regions: R.regions.length, pads: R.pads.length };
  });
  ok(hook && hook.r?.replaced === true && hook.n === 441 && hook.mode === 'thickness' && Math.abs(hook.thick - 250) < 1 && hook.regions === 2 && hook.pads === 1, 'window.ccBimTerrain.fromPoints (the Point clouds add-on\'s hook): replaced the ground with 441 points, thickness 250, regions and pad kept (' + JSON.stringify(hook?.r) + ')');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  await shot(page, 'fx719-regions-failure').catch(() => {});
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
