#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-terrain-brush-live.mjs: 0.15 MW.626 (finish) in /lab/bimcraft (headless, real mouse): the stroke is worked and drawn while the button is held (live ground in the 3D view, only the points under the
 * brush written into it), then stored as ONE change; the 3D brush is reachable from the 3D view and from the right-click menu (Shape ground); on a 40 x 40 m flat ground with a house pad.
 *   flock /var/lock/cmp-browser.lock timeout 600 node tools/bimcraft-test/browser-terrain-brush-live.mjs [--shots <dir>]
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimterr626l'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
const problems = [];
const allLog = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('   [page ' + m.type() + '] ' + m.text().slice(0, 300)); if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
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
  const BIG = Number(process.env.BIG || 0);   // BIG=200000: a ground of that many points (the point cap's largest choice) instead of the 441-point one
  if (BIG) { const nn = Math.ceil(Math.sqrt(BIG)), st = 40 / (nn - 1); for (let i = 0; i < nn; i++) for (let j = 0; j < nn; j++) rows.push([(-16 + i * st).toFixed(4), (-17 + j * st).toFixed(4), (0.3 * Math.sin(i / 50)).toFixed(3)].join(' ')); if (await page.locator('[data-res-trdetail]').count()) await page.selectOption('[data-res-trdetail]', '200000'); }
  else for (let x = -16; x <= 24; x += 2) for (let y = -17; y <= 23; y += 2) rows.push([x, y, 0].join(' '));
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
  const T0 = await page.evaluate(() => { const t2 = window.bimcraftRes.state.terrain; return { n: t2.pts.length, cut: t2.cut, fill: t2.fill, minX: t2.pts.reduce((m, p) => Math.min(m, p.x), Infinity), maxX: t2.pts.reduce((m, p) => Math.max(m, p.x), -Infinity) }; });
  console.log('  ground: ' + JSON.stringify(T0));
  const padZ = await fin(4500, 3000), far = await fin(-6000, 3000);
  ok(BIG || (padZ < far && Math.abs(far + 200) < 1e-6), 'the pad is at ' + padZ.toFixed(1) + ' mm and the open ground at ' + far);
  await showGround();
  await shot(page, 'mw290-01-ground');
  console.log('== live stroke: the tool, a drag in the plan');
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="brush"]');
  await page.waitForSelector('[data-mopts="brush"]:not([hidden]) [data-res-brmode]', { timeout: 30000 });
  await setRow('[data-res-brsize]', '4000'); await setRow('[data-res-bramount]', '500');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(1000);
  await showGround();
  const prev = () => page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, m = v.scene.children.find((c) => c.userData?.groundPreview); const S = window.bimcraftRes.state.tr.brush; return { mesh: !!m, tris: m ? m.geometry.index.count / 3 : 0, verts: m ? m.geometry.attributes.position.count : 0, changed: S.live ? S.live.changed.size : -1, hiddenKeys: v.vis.hidden.size, text: document.querySelector('[data-res-brtotal]')?.textContent || '' }; });
  const liveN = () => page.waitForFunction(() => { const S = window.bimcraftRes.state.tr.brush; return S.live && S.live.changed.size > 0; }, null, { timeout: 30000 }).catch(() => {});
  const k0 = await stateKey();
  const down = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.down(); };
  const move = async (x, y, n = 10) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: n }); await page.waitForTimeout(200); };
  await down(14000, -4000); await move(14000, 0); await move(14000, 3000);
  await liveN();
  let a = await prev();
  console.log('  mid-stroke (plan) ' + JSON.stringify(a));
  ok(a.changed > 0, 'while the button is held the stroke is worked on the way (' + a.changed + ' points moved)');
  ok(!a.mesh && a.hiddenKeys === 0, 'the 3D view is not showing, so no live ground is built for it and nothing is hidden', a);
  ok((await stateKey()) === k0, 'and the model is not changed yet (one change comes on release)');
  ok(/m³/.test(a.text) && !/cut 0\.00 m³, fill 0\.00/.test(a.text), 'the row counts cut and fill as the stroke goes: ' + a.text.trim().slice(0, 70), a.text);
  await move(14000, 6000, 20);
  const b = await prev();
  ok(b.changed > a.changed, 'a longer drag moves more points (' + a.changed + ' to ' + b.changed + ')');
  const z = await page.evaluate(() => window.bimcraftRes.state.tr.brush.live.P.reduce((m, p) => Math.max(m, p.z), -Infinity));
  ok(z > 250, 'the working ground is raised (highest point ' + Math.round(z) + ' mm)');
  await page.mouse.up();
  await page.waitForFunction((k) => { const R2 = window.bimcraftRes.state; return R2.terrain && R2.terrain.key !== k && R2.tr.finKey === R2.terrain.key; }, k0, { timeout: 60000 });
  await settled(); await page.waitForTimeout(500);
  const c = await prev();
  ok(c.changed === -1 && !c.mesh, 'after the release the working ground is dropped', c);
  const [f1, f2] = [await fin(14000, 2000), await fin(19000, 2000)];
  ok(f1 > 250 && (BIG || Math.abs(f2 + 200) < 1e-6), 'the stored ground is raised on the path (' + Math.round(f1) + ' mm) and flat beside it (' + Math.round(f2) + ')');
  await undone();
  ok(BIG ? (await fin(14000, 2000)) < 250 : Math.abs((await fin(14000, 2000)) + 200) < 1e-6, 'one Undo takes the whole stroke back', await fin(14000, 2000));
  console.log('== the 3D view alone: right-click the ground, Shape ground');
  await page.click('[data-res-brdone]').catch(() => {});
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(1000);
  const gb = await page.evaluate(() => { const r = document.querySelector('[data-canvas]').viewer.canvas.getBoundingClientRect(); return [r.left + r.width * 0.2, r.top + r.height * 0.8]; });
  await page.mouse.click(gb[0], gb[1], { button: 'right' }); await page.waitForTimeout(600);
  const items = await page.evaluate(() => [...document.querySelectorAll('[data-bc-rclick] [role="menuitem"]')].map((b) => b.dataset.cmd));
  console.log('  menu: ' + JSON.stringify(items));
  ok(items.includes('build.terrainbrush'), 'the right-click menu on the ground offers Shape ground', items);
  await shot(page, 'live-05-menu');
  await page.click('[data-bc-rclick] [data-cmd="build.terrainbrush"]'); await page.waitForTimeout(1500);
  const vis = await page.evaluate(() => { const q = (s) => { const e = document.querySelector(s); if (!e) return 'none'; const r = e.getBoundingClientRect(); return (r.width > 0 && r.height > 0 && !e.closest('[hidden]') && !e.hidden) ? 'shown' : 'hidden'; }; return { row: q('[data-mopts="brush"]'), box: q('[data-res-br3d]'), chip: q('[data-res-br3d-chip]'), tool: window.bimcraftPlan.state.tool, on: document.querySelector('[data-res-br3d]')?.checked, pressed: document.querySelector('[data-res-br3d-chip]')?.getAttribute('aria-pressed') }; });
  console.log('  ' + JSON.stringify(vis));
  await shot(page, 'live-04-3donly');
  ok(vis.tool === 'brush' && vis.on === true, 'it starts the brush with Brush in the 3D view on', vis);
  ok(vis.chip === 'shown' && vis.pressed === 'true', '3D alone (the tool row is hidden): the choice is on the 3D view itself, pressed', vis);
  await page.click('[data-res-br3d-chip]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !document.querySelector('[data-res-br3d]').checked && document.querySelector('[data-res-br3d-chip]').getAttribute('aria-pressed') === 'false'), 'the chip turns it off (the box follows)');
  await page.click('[data-res-br3d-chip]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.querySelector('[data-res-br3d]').checked && document.querySelector('[data-res-br3d-chip]').getAttribute('aria-pressed') === 'true'), 'and on again');
  console.log('== live stroke in the 3D view (3D alone)');
  const k1 = await stateKey(), edN = () => page.evaluate(() => window.bimcraftRes.state.terrain.brush?.edits?.size || 0), ed0 = await edN();
  const gs = await page.evaluate(() => { const r = document.querySelector('[data-canvas]').viewer.canvas.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  const sx = gs.l + gs.w * 0.45, sy = gs.t + gs.h * 0.55;
  await page.mouse.move(sx, sy, { steps: 3 }); await page.mouse.down(); await page.mouse.move(sx + gs.w * 0.08, sy + 10, { steps: 10 }); await liveN(); await page.waitForTimeout(300);
  const d = await prev();
  console.log('  3D mid-stroke ' + JSON.stringify(d));
  ok(d.mesh && d.changed > 0 && d.hiddenKeys >= 1, 'a drag on the ground in the 3D view is worked and drawn as it goes (' + d.changed + ' points, the real ground hidden)', d);
  await page.mouse.move(sx + gs.w * 0.16, sy - 20, { steps: 14 }); await page.waitForTimeout(300);
  const d2 = await prev();
  ok(d2.changed > d.changed, 'a longer drag moves more points (' + d.changed + ' to ' + d2.changed + '); triangles ' + d.tris + ' to ' + d2.tris + ' (longer only where the ground was split)');
  await shot(page, 'live-03-3d-mid');
  { const ms = await page.evaluate(() => (window.bimcraftRes.state.tr.brush.ms || []).slice().sort((a, b) => a - b)); if (ms.length) console.log('  3D stroke: ' + ms.length + ' moves, median ' + ms[ms.length >> 1].toFixed(1) + ' ms, worst ' + ms[ms.length - 1].toFixed(1) + ' ms (points ' + (await page.evaluate(() => window.bimcraftRes.state.brush?.live?.P.length || window.bimcraftRes.state.tr.brush.live?.P.length)) + ')'); }
  await page.mouse.up();
  await page.waitForFunction((k) => { const R2 = window.bimcraftRes.state; return R2.terrain && R2.terrain.key !== k && R2.tr.finKey === R2.terrain.key; }, k1, { timeout: 60000 }).catch(() => {});
  await settled(); await page.waitForTimeout(600);
  const e = await prev(), ed1 = await edN();
  ok(!e.mesh && e.hiddenKeys === 0 && (await stateKey()) !== k1 && ed1 > ed0, 'released: one change stored (' + ed1 + ' point edits), the live ground is gone, the real ground shows', e);
  await shot(page, 'live-04-3d-after');
  await undone();
  ok((await edN()) === ed0, 'one Undo takes the stroke back (edits ' + ed1 + ' to ' + (await edN()) + ')');
  console.log('== right-click in the plan');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(800);
  await page.click('[data-res-brdone]').catch(() => {}); await page.waitForTimeout(300);
  await showGround();
  const [qx, qy] = [950, 640];   // empty plan to the right of the options panel
  await page.mouse.click(qx, qy, { button: 'right' }); await page.waitForTimeout(500);
  const it2 = await page.evaluate(() => [...document.querySelectorAll('[data-bc-rclick] [role="menuitem"]')].map((b) => b.dataset.cmd));
  await shot(page, 'live-06-planmenu');
  console.log('  plan top: ' + (await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className : 'null'; }, [qx, qy])) + ' tool ' + (await page.evaluate(() => window.bimcraftPlan.state.tool)));
  console.log('  plan menu: ' + JSON.stringify(it2) + ' at ' + qx + ',' + qy);
  ok(it2.includes('build.terrainbrush'), 'and in the plan on empty ground', it2);
  await page.keyboard.press('Escape');
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down', 'bimterr626l'], { stdio: 'ignore' }); } catch {}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
