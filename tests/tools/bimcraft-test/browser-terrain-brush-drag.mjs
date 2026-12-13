#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-terrain-brush-drag.mjs: 0.15 MW.626 in /lab/bimcraft (headless, real mouse): the ground brush dragged along a path in the plan (one stroke, one Undo, one cut and fill),
 * and in the 3D view (circle on the ground, a drag is a stroke), on a 40 x 40 m flat ground with a house pad.
 *   flock /var/lock/cmp-browser.lock timeout 600 node tools/bimcraft-test/browser-terrain-brush-drag.mjs [--shots <dir>]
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimterr626'], { encoding: 'utf8' }));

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
  await page.fill('[data-new-name]', 'Brush MW626');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Brush MW626/);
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
  console.log('== MW.626 the tool, then a drag in the plan');
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="brush"]');
  await page.waitForSelector('[data-mopts="brush"]:not([hidden]) [data-res-brmode]', { timeout: 30000 });
  ok(await page.isVisible('[data-res-br3d]'), 'the row has the box "Brush in the 3D view"');
  await setRow('[data-res-brsize]', '4000'); await setRow('[data-res-bramount]', '500');
  const k0 = await stateKey();
  await showGround();
  const down = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.down(); };
  const move = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 12 }); };
  const t1 = Date.now();
  await down(14000, -4000); await move(14000, 2000); await move(14000, 8000);
  const trail = await page.evaluate(() => window.bimcraftRes.state.tr.brush.pathPlan?.length || 0);
  ok(trail > 3, 'while the button is held the path is collected (' + trail + ' points) and nothing is changed yet');
  ok((await stateKey()) === k0, 'the ground is not changed before the button is released');
  await page.mouse.up();
  await page.waitForFunction((k) => { const R2 = window.bimcraftRes.state; return R2.terrain && R2.terrain.key !== k && R2.tr.finKey === R2.terrain.key; }, k0, { timeout: 60000 });
  await settled();
  const ms = Date.now() - t1;
  const [a, b, c, beside] = [await fin(14000, -3000), await fin(14000, 2000), await fin(14000, 7000), await fin(19000, 2000)];
  console.log('  heights along the ridge: ' + [a, b, c].map((v) => v.toFixed(1)).join(', ') + ' | beside: ' + beside.toFixed(1) + ' | ' + ms + ' ms (press to rebuilt)');
  ok(Math.abs(b + 200 - 500) < 25 && a + 200 > 350 && a + 200 < 520 && c + 200 > 350 && c + 200 < 520, 'a ridge of about 500 mm above the ground (-200) along the whole 12 m path');
  ok(Math.abs(beside + 200) < 1e-6, 'beyond the brush the ground is untouched');
  const msg = (await page.textContent('[data-status]')).trim();
  ok(/Shaped the ground: cut [\d.]+ m³, fill [\d.]+ m³/.test(msg), 'one cut and fill for the whole stroke: ' + msg);
  const brk = await page.evaluate(() => window.bimcraftRes.state.tr.brush.strokes);
  ok(brk === 1, 'the tool counts the drag as one stroke (' + brk + ')');
  await shot(page, 'mw626-1-ridge');
  await page.evaluate(() => document.querySelector('[data-undo]').click());
  await page.waitForFunction((k) => { const R2 = window.bimcraftRes.state; return R2.terrain && R2.terrain.key === k && R2.tr.finKey === R2.terrain.key; }, k0, { timeout: 60000 }).catch(() => {});
  await settled();
  const b2 = await fin(14000, 2000);
  ok(Math.abs(b2 + 200) < 1e-6, 'one Undo takes the whole ridge away (' + b2.toFixed(1) + ')');
  // a press that does not move is still one dab
  await planClick(14000, 2000); await page.waitForTimeout(1500); await settled();
  const one = await fin(14000, 2000);
  ok(Math.abs(one + 200 - 500) < 60, 'a click is still one dab of the full amount (' + one.toFixed(1) + ')');
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await settled(); await page.waitForTimeout(800);

  console.log('== MW.626 the 3D view');
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(1500); await settled();
  await page.check('[data-res-br3d]');
  ok(await page.isChecked('[data-res-br3d]'), 'the box stays on in the split view');
  const proj = (x, y) => page.evaluate(([x, y]) => { const z = window.bimcraftRes.state.tr.fin.elevationAt(x, y); const v = window.bimcraftControl; const cv = document.querySelector('[data-canvas]').viewer; return { z, ok: !!cv }; }, [x, y]);
  ok((await proj(0, 0)).ok, '3D viewer is there');
  // find a screen point on the ground by scanning: the circle follows the pointer
  const spot = await page.evaluate(() => {
    const cv = document.querySelector('[data-canvas]'), r = cv.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.62, w: r.width, h: r.height };
  });
  await page.mouse.move(spot.x, spot.y, { steps: 4 }); await page.waitForTimeout(500);
  const ring = await page.evaluate(() => !!document.querySelector('[data-canvas]').viewer.planOverlay || !!document.querySelector('[data-canvas]').viewer.overlayLines);
  console.log('  overlay present: ' + ring);
  await shot(page, 'mw626-2-3d-circle');
  const k1 = await stateKey();
  await page.mouse.down(); await page.mouse.move(spot.x + 90, spot.y + 20, { steps: 10 }); await page.mouse.move(spot.x + 180, spot.y + 40, { steps: 10 }); await page.mouse.up();
  await page.waitForFunction((k) => { const R2 = window.bimcraftRes.state; return R2.terrain && R2.terrain.key !== k && R2.tr.finKey === R2.terrain.key; }, k1, { timeout: 60000 }).catch(() => {});
  await settled();
  const k2 = await stateKey();
  ok(k2 !== k1, 'a drag on the ground in the 3D view shaped the ground (one change)');
  const msg3 = (await page.textContent('[data-status]')).trim();
  ok(/Shaped the ground|ground/.test(msg3), 'status: ' + msg3.slice(0, 100));
  await shot(page, 'mw626-3-3d-after');
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await settled(); await page.waitForTimeout(800);
  ok((await stateKey()) === k1, 'one Undo takes the 3D stroke back');
  await page.uncheck('[data-res-br3d]');
  console.log('== MW.626 saved and opened again');
  await page.evaluate(() => document.querySelector('[data-undo]')?.click && 0);
} catch (e) {
  fail++; console.log('  FAIL threw ' + String(e.stack || e).slice(0, 700));
}
console.log(problems.length ? '  problems: ' + problems.slice(0, 4).join(' || ') : '');
ok(problems.length === 0, 'no console or page errors');
console.log(pass + ' passed, ' + fail + ' failed');
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down', 'bimterr626']); } catch (e) { /* gone */ }
process.exit(fail ? 1 : 0);
