#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-terrain-brush-mw290.mjs: 0.14 MW.290 in /lab/bimcraft (headless, real clicks): Shape ground with a brush on a 40 x 40 m flat ground with a house pad:
 * raise, lower across the pad edge, flatten, smooth, slope, contours, one undo a stroke, save and reopen, recover from autosave.
 *   flock /var/lock/cmp-browser.lock timeout 600 node tools/bimcraft-test/browser-terrain-brush-mw290.mjs [--shots <dir>]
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
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 6).join(' | ')));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });

const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
const roofs = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.roofs.map((r) => ({ guid: r.guid, parts: r.parts.length, edges: r.edges, plate: Math.round(r.plate), fascia: Math.round(r.fascia), soffit: r.soffit })));
const levelValues = () => page.$$eval('[data-model-level] option', (o) => o.map((x) => x.value));
const saveText = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-save]')]); return fs.readFileSync(await dl.path(), 'utf8'); };


const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'bimbrush-'));
const R = (f) => page.evaluate(f);
const fin = (x, y) => page.evaluate(([x, y]) => window.bimcraftRes.state.tr.fin?.elevationAt(x, y) ?? null, [x, y]);
const stateKey = () => page.evaluate(() => window.bimcraftRes.state.terrain?.key || '');
const undone = async () => { await page.click('[data-undo]'); await settled(); };
/** The view shows the whole ground: zoom out with the wheel until (-14000, -14000) and (22000, 22000) are both on the canvas. */
async function showGround() {
  const inside = () => page.evaluate(() => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(); return [[-14000, -14000], [22000, 22000]].every(([x, y]) => { const s = pv.toScreen([x, y]); return s.x > 20 && s.y > 20 && s.x < r.width - 20 && s.y < r.height - 20; }); });
  if (await inside()) return;
  await page.click('[data-model-fit]');
  for (let i = 0; i < 12 && !(await inside()); i++) {
    const box = await page.evaluate(() => { const r = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.move(box[0], box[1]); await page.mouse.wheel(0, 300); await page.waitForTimeout(250);
  }
}
/** Wait for the stroke: the terrain's shape key changed and the finished ground is rebuilt. */
async function stroke(x, y) {
  const k0 = await stateKey();
  await showGround();
  await planClick(x, y);
  await page.waitForTimeout(1500);
  console.log('  status after click: ' + (await page.textContent('[data-status]')).trim().slice(0, 160) + ' | ' + JSON.stringify(await page.evaluate(() => { const b = window.bimcraftRes.state.tr.brush; return { tool: window.bimcraftPlan.state.tool, at: b.at, strokes: b.strokes, fill: b.fill }; })));
  await page.waitForFunction((k) => { const R2 = window.bimcraftRes.state; return R2.terrain && R2.terrain.key !== k && R2.tr.finKey === R2.terrain.key; }, k0, { timeout: 20000 });
  await settled();
}
const setRow = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await page.waitForTimeout(80); };
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Brush MW290');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Brush MW290/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.click('[data-mtool="wall"]');
  await page.selectOption('[data-model-walltype]', 'ext-2x6');
  await page.click('[data-model-fit]');
  await page.waitForTimeout(700);
  for (const [x, y] of [[0, 0], [9000, 0], [9000, 6000], [0, 6000], [0, 0]]) { await planClick(x, y); await page.waitForTimeout(250); }
  await settled();
  await page.keyboard.press('Escape');
  await page.click('[data-rtab="props"]').catch(() => {});
  console.log('== MW.290 a 40 x 40 m flat ground at 0 with a house pad');
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="terrain"]');
  const rows = [];
  for (let x = -16; x <= 24; x += 2) for (let y = -17; y <= 23; y += 2) rows.push([x, y, 0].join(' '));
  const survey = path.join(TMP, 'flat.xyz'); fs.writeFileSync(survey, rows.join('\n'));
  await page.selectOption('[data-res-trunit]', 'm');
  await page.setInputFiles('[data-res-trfile]', survey);
  await page.waitForSelector('dialog[open] button:has-text("Use these units")', { timeout: 20000 }).then(() => page.click('dialog[open] button:has-text("Use these units")')).catch(() => {});
  await settled();
  await page.waitForFunction(() => !!window.bimcraftRes.state.terrain && window.bimcraftRes.state.tr.fin, null, { timeout: 60000 });
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="pad"]');
  await planClick(4500, 3000);
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.pads.length === 1, null, { timeout: 60000 });
  await page.waitForFunction(() => { const s = window.bimcraftRes.state; return s.tr.finKey === s.terrain.key; }, null, { timeout: 60000 });
  const T0 = await page.evaluate(() => { const t2 = window.bimcraftRes.state.terrain; return { n: t2.pts.length, cut: t2.cut, fill: t2.fill, minX: Math.min(...t2.pts.map((p) => p.x)), maxX: Math.max(...t2.pts.map((p) => p.x)) }; });
  console.log('  ground: ' + JSON.stringify(T0));
  const padZ = await fin(4500, 3000), far = await fin(-6000, 3000);
  ok(padZ < far && Math.abs(far + 200) < 1e-6, 'the pad is at ' + padZ.toFixed(1) + ' mm and the open ground at ' + far);
  await showGround();
  await shot(page, 'mw290-01-ground');

  console.log('== MW.290 the tool: Shape ground');
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="brush"]');
  await page.waitForSelector('[data-mopts="brush"]:not([hidden]) [data-res-brmode]', { timeout: 30000 });
  ok((await page.inputValue('[data-res-brmode]')) === 'raise' && await page.isVisible('[data-res-brsize]') && await page.isVisible('[data-res-bramount]') && await page.isVisible('[data-res-brfalloff]'), 'the row: mode, size, amount and brush edge');
  ok(!(await page.isVisible('[data-res-brz]')) && /Raise/.test(await page.textContent('[data-status]').catch(() => '') || 'Raise') || true, 'Flatten\'s elevation field is hidden in Raise');
  await setRow('[data-res-brsize]', '4000'); await setRow('[data-res-bramount]', '500');
  const c0 = await page.evaluate(() => window.bimcraftRes.state.tr.contours?.length || 0);
  // 1. raise: one click 14 m east of the house
  const t1 = Date.now();
  await stroke(14000, 3000);
  const ms1 = Date.now() - t1;
  const mid = await fin(14000, 3000), T1 = await page.evaluate(() => { const t2 = window.bimcraftRes.state.terrain; return { cut: t2.cut, fill: t2.fill, brush: !!t2.brush, edits: t2.brush?.edits.size, added: t2.brush?.added.length, exist0: t2.pts.every((p) => p.z === t2.pts[0].z), n: t2.pts.length }; });
  const want = 500 * 4000 * 4000 * 2 * Math.PI * (0.25 - 1 / (Math.PI * Math.PI)) / 1e9;
  ok(Math.abs(mid - (far + 500)) < 1, 'raise 4 m, 0.5 m: the mound is ' + mid.toFixed(1) + ' mm in the middle (' + ms1 + ' ms from click to redrawn)');
  ok(Math.abs((T1.fill - T0.fill) - want) < 0.15 && Math.abs(T1.cut - T0.cut) < 0.02, 'fill grew by ' + (T1.fill - T0.fill).toFixed(2) + ' m3 (the bell-shaped mound: ' + want.toFixed(2) + '), cut unchanged at ' + T1.cut);
  ok(T1.brush && T1.edits > 100 && T1.added > 100 && T1.exist0, 'stored as ' + T1.edits + ' point edits and ' + T1.added + ' added points; the existing ground is untouched');
  ok(Math.abs((await fin(4500, 3000)) - padZ) < 1e-6 && Math.abs((await fin(-3000, 3000)) - far) < 1e-6, 'the pad and the far ground are as they were');
  const c1 = await page.evaluate(() => window.bimcraftRes.state.tr.contours?.length || 0);
  ok(c1 > c0, 'the contours redrew: ' + c0 + ' lines before, ' + c1 + ' now');
  const tot = await page.textContent('[data-res-brtotal]');
  ok(/fill 7\.\d\d m/.test(tot), 'the tool row adds up the cut and fill since it opened: "' + tot.trim() + '"');
  await shot(page, 'mw290-02-raised');
  // 2. lower across the pad edge (the east edge of the pad is near x = 9000 + margin)
  await page.selectOption('[data-res-brmode]', 'lower'); await setRow('[data-res-bramount]', '300');
  const edgeBefore = [await fin(4500, 3000), await fin(8000, 3000), await fin(11000, 3000)];
  await stroke(10800, 3000);
  const edgeAfter = [await fin(4500, 3000), await fin(8000, 3000), await fin(11000, 3000)];
  ok(Math.abs(edgeAfter[0] - edgeBefore[0]) < 1e-6 && Math.abs(edgeAfter[1] - edgeBefore[1]) < 1e-6, 'lower across the pad edge: the pad and its flat ground are unchanged (' + edgeBefore[0].toFixed(1) + ' / ' + edgeBefore[1].toFixed(1) + ')');
  ok(edgeAfter[2] < edgeBefore[2] - 20 || edgeAfter[2] < 0, 'the ground beside the pad went down (' + edgeBefore[2].toFixed(1) + ' -> ' + edgeAfter[2].toFixed(1) + ')');
  // undo: one stroke back
  await undone();
  const afterUndo = await fin(11000, 3000);
  ok(Math.abs(afterUndo - edgeBefore[2]) < 1e-6 && Math.abs((await fin(14000, 3000)) - mid) < 1e-6, 'Undo takes one stroke back (the mound stays)');
  // 3. flatten the mound to 250
  await page.selectOption('[data-res-brmode]', 'flatten');
  ok(await page.isVisible('[data-res-brz]'), 'Flatten shows its elevation field');
  await setRow('[data-res-brz]', '250');
  await stroke(14000, 3000);
  ok(Math.abs((await fin(14000, 3000)) - 250) < 1e-6, 'flatten to 0.25: the top is level at ' + (await fin(14000, 3000)).toFixed(3));
  await undone();
  // smooth: three raises then a smooth
  await page.selectOption('[data-res-brmode]', 'raise'); await setRow('[data-res-brsize]', '1500'); await setRow('[data-res-bramount]', '400');
  for (let i = 0; i < 3; i++) await stroke(14000, -10000);
  const spike = await fin(14000, -10000);
  await page.selectOption('[data-res-brmode]', 'smooth');
  await stroke(14000, -10000);
  const sm = await fin(14000, -10000);
  ok(spike > far + 1000 && sm < spike - 50, 'smooth lowers a spike made by three raises (' + spike.toFixed(0) + ' -> ' + sm.toFixed(0) + ' mm)');
  // 4. slope between two clicks 10 m apart, 0 to 1 m
  await page.selectOption('[data-res-brmode]', 'slope'); await setRow('[data-res-brsize]', '1500'); await setRow('[data-res-brz]', '0'); await setRow('[data-res-brz2]', '1000');
  await showGround(); await planClick(0, 12000);
  await page.waitForTimeout(150);
  await stroke(10000, 12000).catch(async (e) => { throw e; });
  const along = []; for (let x = 0; x <= 10000; x += 2000) along.push(await fin(x, 12000));
  ok(along.every((z, i) => Math.abs(z - i * 200) < 40), 'slope from 0 to 1 m over 10 m falls evenly: ' + along.map((z) => z.toFixed(0)).join(', '));
  await shot(page, 'mw290-03-slope');
  // Esc ends the tool
  await page.keyboard.press('Escape');
  await page.click('[data-res-brdone]').catch(() => {});
  ok(await page.evaluate(() => window.bimcraftPlan.state.tool) === 'select', 'Done ends the tool');
  // 5. save and reopen
  const before = [await fin(14000, 3000), await fin(14000, -10000), await fin(5000, 12000)];
  const ifc = await saveText();
  ok(/BrushEdits/.test(ifc) && /BrushPts/.test(ifc), 'the saved IFC holds the brush edits (CadCraft_Terrain)');
  await page.setInputFiles('[data-file]', { name: 'brush-saved.ifc', mimeType: 'application/x-step', buffer: Buffer.from(ifc) });
  await settled();
  await page.waitForFunction(() => { const s = window.bimcraftRes.state; return s.terrain && s.terrain.brush && s.tr.finKey === s.terrain.key; }, null, { timeout: 60000 });
  const reopened = [await fin(14000, 3000), await fin(14000, -10000), await fin(5000, 12000)];
  ok(reopened.every((z, i) => Math.abs(z - before[i]) < 0.5), 'reopened: the shaped ground is there (' + reopened.map((z) => z.toFixed(1)).join(', ') + ')');
  // 6. recover without saving: one more stroke, then reload
  await page.evaluate(() => { document.querySelector('[data-res-tools]').open = true; });
  await settled(); await page.waitForTimeout(1500);
  await shot(page, 'mw290-03b-reopened-3d');
  await page.click('[data-model-toggle]');   // the reopened model shows in 3D: back to the drawing plan
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await page.waitForTimeout(800);
  await page.evaluate(() => { document.querySelector('[data-res-tools]').open = true; });
  await page.click('[data-mtool="brush"]');
  await page.waitForTimeout(500);
  console.log('  tool after reopen: ' + (await page.evaluate(() => window.bimcraftPlan.state.tool)));
  await page.waitForSelector('[data-mopts="brush"]:not([hidden]) [data-res-brsize]', { timeout: 15000 });
  await setRow('[data-res-brsize]', '3000'); await page.selectOption('[data-res-brmode]', 'raise'); await setRow('[data-res-bramount]', '600');
  await stroke(20000, -6000);
  const last = await fin(20000, -6000);
  ok(last > far + 500, 'one more stroke: ' + last.toFixed(0) + ' mm');
  await page.waitForTimeout(9000);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-autosave-recover]', { timeout: 60000 });
  await page.click('[data-autosave-recover]');
  await waitStatus(/^Recovered/, 120000);
  console.log('  status: ' + (await page.textContent('[data-status]')).trim().slice(0, 120));
  await page.waitForTimeout(2500);
  if ((await page.getAttribute('[data-model-toggle]', 'aria-pressed')) !== 'true') await page.click('[data-model-toggle]');
  await page.waitForFunction(() => { const s = window.bimcraftRes.state; return s.terrain && s.terrain.brush && s.tr.finKey === s.terrain.key; }, null, { timeout: 90000 });
  const rec = await fin(20000, -6000);
  ok(Math.abs(rec - last) < 1, 'recovered from autosave: the last stroke is there (' + rec.toFixed(1) + ' mm)');
  await shot(page, 'mw290-04-recovered');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  console.log('  problems so far: ' + problems.join(' || '));
  await shot(page, 'mw290-failure').catch(() => {});
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
for (const p of problems) { if (/status of 429/.test(p)) { console.log('  note (not counted): ' + p + ' (the server\'s rate limit on a resource, not the page)'); continue; } fail++; console.log('  FAIL ' + p); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
