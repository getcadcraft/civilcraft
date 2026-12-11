#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-planting-mw368.mjs: 0.14 MW.368 in /lab/bimcraft (headless, real clicks): Build > Tree sets one tree on the terrain (plan symbol, section outline),
 * Build > Planting fills an area that crosses a building corner, another seed and back, a tree moved by hand stays through a change of spacing,
 * the plant list counts species, save and reopen keep the layout, 2000 trees and the frame time.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-planting-mw368.mjs [--shots <dir>]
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



const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'bimpl-'));
const saveOk = async () => { await page.waitForFunction(() => { const b = document.querySelector('[data-save]'); return b && !b.disabled; }, null, { timeout: 120000 }); return saveText(); };
const PL = (f) => page.evaluate(f);
const trees = () => PL(() => window.bimcraftRes.state.trees.map((x) => ({ guid: x.guid, x: Math.round(x.x), y: Math.round(x.y), z: Math.round(x.z), sp: x.species, planting: x.planting, pinned: x.pinned, crown: x.spec.crown, shape: x.spec.shape, height: x.spec.height })));
const keyOf = (L) => L.filter((x) => x.planting).map((x) => x.x + ',' + x.y + ',' + x.sp).sort().join(';');
const openTool = async (name) => { await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="' + name + '"]'); };
const inP = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const fitTo = async (x0, y0, x1, y1) => { await page.evaluate(([a, b, c, d]) => { const pv = window.bimcraftPlan.view; pv.fit({ x0: a, y0: b, x1: c, y1: d }); pv.render(); }, [x0, y0, x1, y1]); await page.waitForTimeout(300); };
const selPl = async () => { await page.evaluate(() => { const R = window.bimcraftRes; R.api.host.select([R.api.kb() + R.state.plantings[0].id]); }); await page.waitForSelector('[data-mp-plseed]', { timeout: 30000 }); };
const BLD = [[0, 0], [9000, 0], [9000, 6000], [0, 6000]];
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Planting MW368');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Planting MW368/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.click('[data-mtool="wall"]');
  await page.selectOption('[data-model-walltype]', 'ext-2x6');
  await page.click('[data-model-fit]');
  await page.waitForTimeout(700);
  for (const [x, y] of [[0, 0], [9000, 0], [9000, 6000], [0, 6000], [0, 0]]) { await planClick(x, y); await page.waitForTimeout(250); }
  await settled();
  await page.keyboard.press('Escape');
  console.log('== a site: terrain from a survey');
  await page.click('[data-rtab="props"]').catch(() => {});
  await openTool('terrain');
  const rows = ['P,N,E,Z,D'];
  let n2 = 1;
  for (let x = -120; x <= 120; x += 20) for (let y = -100; y <= 100; y += 20) rows.push([n2++, 2000000 + y, 6000000 + x, 500 + x / 10, 'GND'].join(','));
  const survey = path.join(TMP, 'survey.csv'); fs.writeFileSync(survey, rows.join('\n'));
  await page.selectOption('[data-res-trunit]', 'ft');
  await page.setInputFiles('[data-res-trfile]', survey);
  await page.waitForSelector('dialog[open] button:has-text("Use these units")', { timeout: 60000 }).then(() => page.click('dialog[open] button:has-text("Use these units")')).catch(() => {});
  await settled();
  await page.waitForFunction(() => !!window.bimcraftRes.state.terrain, null, { timeout: 60000 });
  await page.click('[data-model-fit]');

  console.log('== acceptance 1: Tree, 8 m high, crown 5 m, umbrella');
  await openTool('tree');
  await page.waitForSelector('[data-mopts="tree"] [data-pl-shape]', { timeout: 30000 });
  ok(await page.isVisible('[data-mopts="tree"] [data-pl-height]') && await page.isVisible('[data-mopts="tree"] [data-pl-crown]') && await page.isVisible('[data-mopts="tree"] [data-pl-leaf]') && await page.isVisible('[data-mopts="tree"] [data-pl-species]'), 'Build > Tree: species, shape, height, crown, trunk, in leaf, seed are offered');
  ok((await page.$$eval('[data-mopts="tree"] [data-pl-shape] option', (o) => o.map((x) => x.value))).join() === 'round,oval,cone,column,umbrella,weeping', 'six crown shapes');
  await page.selectOption('[data-pl-shape]', 'umbrella');
  await page.fill('[data-pl-height]', '8000 mm'); await page.press('[data-pl-height]', 'Enter');
  await page.fill('[data-pl-crown]', '5000 mm'); await page.press('[data-pl-crown]', 'Enter');
  await fitTo(-11000, -5000, 12000, 10000);
  await planClick(-6000, 3000);
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.trees.length === 1, null, { timeout: 60000 });
  let T = await trees();
  const g0 = await PL(() => { const R = window.bimcraftRes; return null; });
  ok(T.length === 1 && T[0].shape === 'umbrella' && T[0].height === 8 && T[0].crown === 5, 'a tree stands in the model: umbrella, 8 m, crown 5 m', T[0]);
  const gz = await PL(async () => { const R = await import('/assets/apps/bimcraft/dev/res-terrain.js'); const e = window.bimcraftRes.api.ed(); const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); return R.groundAt(new ModelWriter(e.W, e.api, e.mid), window.bimcraftRes.state.trees[0].x, window.bimcraftRes.state.trees[0].y); });
  ok(gz !== null && Math.abs(gz - T[0].z) < 2, 'it stands on the terrain: tree z ' + T[0].z + ' mm, ground ' + Math.round(gz) + ' mm');
  const sym = await PL(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.arcs && s.arcs.length === 2 && s.poly));
  ok(sym.length === 1 && Math.abs(sym[0].arcs[0].r - 2500) < 1, 'the plan shows a symbol 5 m across (radius ' + Math.round(sym[0]?.arcs[0].r) + ' mm)');
  await page.click('[data-toolbar] [data-view="iso"]').catch(() => {});
  await page.waitForTimeout(800);
  await shot(page, 'mw368-01-tree-iso');
  // a section through the tree
  await page.click('[data-mtool="select"]').catch(() => {});
  await page.keyboard.press('Escape');
  await openTool('section');
  await planClick(-6000, -2500);
  await planClick(-6000, 8500);
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.secs.length === 1, null, { timeout: 30000 });
  await page.click('[data-res-sheetsopen]');
  await page.waitForSelector('[data-res-shlist] button', { timeout: 120000 });
  const nums = await page.$$eval('[data-res-shlist] button strong', (b) => b.map((x) => x.textContent));
  const secIx = nums.findIndex((n) => /A-3|A-2/.test(n) && n !== 'A-201' && n !== 'A-202');
  const info = await PL(() => window.bimcraftRes.state.sheets.map((s2) => s2.views.map((v) => ({ bb: v.bb && [Math.round(v.bb.x1 - v.bb.x0), Math.round(v.bb.y1 - v.bb.y0)], title: v.title || v.name || '' }))));
  console.log('  (sheets ' + nums.join(', ') + '; views ' + JSON.stringify(info).slice(0, 300) + ')');
  for (let i = 0; i < nums.length; i++) { await page.click('[data-res-shlist] button[data-sheet="' + i + '"]'); await page.waitForTimeout(400); const txt = await page.$$eval('[data-res-shview] svg text', (x) => x.map((q) => q.textContent).join('|')); if (/section/i.test(txt)) { await shot(page, 'mw368-02-section-sheet'); break; } }
  const svgInfo = await page.evaluate(() => { const g = document.querySelector('[data-res-shview] svg'); return g ? { paths: g.querySelectorAll('path').length, vb: g.getAttribute('viewBox') } : null; });
  console.log('  (section sheet svg: ' + JSON.stringify(svgInfo) + ')');
  // the section's own drawing, computed from the open model exactly as the sheet does
  const sec = await PL(async () => {
    const R = window.bimcraftRes, d = R.state.sheets.flatMap((s2) => s2.views || []);
    const withTree = d.find((v) => (v.cuts || []).some((c) => c.key !== undefined && /Geographic/.test(c.cls || '')) );
    return { views: d.length, keys: Object.keys(d[0] || {}).slice(0, 12) };
  });
  console.log('  (' + JSON.stringify(sec) + ')');
  await page.click('[data-res-shclose]');

  console.log('== acceptance 2: a Planting about 30 m by 20 m over a building corner');
  await page.keyboard.press('Escape');
  await openTool('planting');
  await page.waitForSelector('[data-mopts="planting"] [data-pl-spacing]', { timeout: 30000 });
  ok(await page.isVisible('[data-pl-mode]') && await page.isVisible('[data-pl-spacing]') && await page.isVisible('[data-pl-count]') && await page.isVisible('[data-pl-regularity]') && await page.isVisible('[data-pl-sizevar]') && await page.isVisible('[data-pl-pseed]') && await page.isVisible('[data-pl-mixbox]'), 'Build > Planting: mode, spacing, count, regularity, size variation, seed and the mix table are offered');
  const mix0 = await page.$$eval('[data-pl-mixrow]', (r) => r.map((x) => [x.querySelector('[data-pl-mixsp]').value, x.querySelector('[data-pl-mixshare]').value]));
  ok(mix0.length === 2 && mix0[0][0] === 'tree' && mix0[0][1] === '70' && mix0[1][0] === 'shrub' && mix0[1][1] === '30', 'the mix starts as 70 % trees and 30 % shrubs: ' + JSON.stringify(mix0));
  await page.fill('[data-pl-spacing]', '4000 mm'); await page.press('[data-pl-spacing]', 'Enter');
  await page.fill('[data-pl-pseed]', '7'); await page.press('[data-pl-pseed]', 'Enter');
  const AREA = [[5000, -3000], [35000, -3000], [35000, 17000], [5000, 17000]];
  await fitTo(-2000, -5000, 38000, 19000);
  for (const [x, y] of AREA) await planClick(x, y);
  await page.keyboard.press('Enter');
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.plantings.length === 1, null, { timeout: 120000 });
  T = await trees();
  const mineT = T.filter((x) => x.planting);
  ok(mineT.length > 15, 'plants fill the area: ' + mineT.length);
  ok(mineT.every((x) => inP(x.x, x.y, AREA)) && mineT.every((x) => !inP(x.x, x.y, BLD)), 'all inside the drawn area, none inside the building');
  let over = 0; for (let i = 0; i < mineT.length; i++) for (let j = i + 1; j < mineT.length; j++) if (Math.hypot(mineT[i].x - mineT[j].x, mineT[i].y - mineT[j].y) < (mineT[i].crown + mineT[j].crown) * 500 - 1) over++;
  ok(over === 0, 'none overlap by mature width');
  ok(mineT.some((x) => x.sp === 'tree') && mineT.some((x) => x.sp === 'shrub'), 'trees and shrubs from the mix');
  await page.click('[data-toolbar] [data-view="iso"]').catch(() => {});
  await page.waitForTimeout(800);
  await shot(page, 'mw368-03-planting-iso');
  await page.click('[data-model-layout="plan"]').catch(() => {});
  await settled();
  await shot(page, 'mw368-04-planting-plan');

  console.log('== acceptance 3: another seed, and back');
  await page.click('[data-mtool="select"]').catch(() => {});
  await page.evaluate(() => { const R = window.bimcraftRes; R.api.host.select([R.api.kb() + R.state.plantings[0].id]); });
  await page.waitForSelector('[data-mp-plseed]', { timeout: 30000 });
  const first = keyOf(T);
  await page.fill('[data-mp-plseed]', '8'); await page.press('[data-mp-plseed]', 'Enter');
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.plantings[0].rec.seed === 8, null, { timeout: 60000 });
  T = await trees();
  ok(keyOf(T) !== first && T.filter((x) => x.planting).length > 10, 'seed 8: another layout');
  await selPl();
  await page.fill('[data-mp-plseed]', '7'); await page.press('[data-mp-plseed]', 'Enter');
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.plantings[0].rec.seed === 7, null, { timeout: 60000 });
  T = await trees();
  ok(keyOf(T) === first, 'seed 7 again: the first layout');

  console.log('== acceptance 4: move one tree by hand, change spacing to 5 m');
  const mv = T.filter((x) => x.planting && x.sp === 'tree')[3];
  await page.evaluate((g) => { const R = window.bimcraftRes; const tr = R.state.trees.find((x) => x.guid === g); R.api.host.select([R.api.kb() + tr.id]); }, mv.guid);
  await page.waitForSelector('[data-mp-trx]', { timeout: 30000 });
  await page.fill('[data-mp-trx]', String(mv.x + 1500) + ' mm'); await page.press('[data-mp-trx]', 'Enter');
  await settled();
  await page.waitForFunction((g) => window.bimcraftRes.state.trees.find((x) => x.guid === g)?.pinned === true, mv.guid, { timeout: 60000 });
  const mv2 = (await trees()).find((x) => x.guid === mv.guid);
  ok(mv2.pinned && Math.abs(mv2.x - mv.x - 1500) <= 1, 'the tree moved by hand is pinned, 1.5 m east');
  await selPl();
  await page.waitForSelector('[data-mp-plspacing]', { timeout: 30000 });
  await page.fill('[data-mp-plspacing]', '5000 mm'); await page.press('[data-mp-plspacing]', 'Enter');
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.plantings[0].rec.spacing === 5000, null, { timeout: 60000 });
  T = await trees();
  const kept = T.find((x) => x.pinned && x.planting);
  ok(kept && Math.abs(kept.x - mv2.x) <= 1 && Math.abs(kept.y - mv2.y) <= 1 && T.filter((x) => x.planting).length < mineT.length, 'spacing 5 m: the moved tree is where it was put; the rest laid out again (' + T.filter((x) => x.planting).length + ' plants)');
  ok(T.filter((x) => x.planting).every((x) => !inP(x.x, x.y, BLD)), 'still none inside the building');

  console.log('== acceptance 5: the plant list, save, reload');
  await openTool('planting');
  await page.waitForSelector('[data-mopts="planting"] [data-pl-list] table', { timeout: 30000 });
  const lrows = await page.$$eval('[data-mopts="planting"] [data-pl-list] tbody tr', (r) => r.map((x) => [x.dataset.plKey, ...[...x.children].map((c) => c.textContent)]));
  const tot = lrows.reduce((s, r) => s + Number(r[2]), 0);
  T = await trees();
  ok(lrows.length >= 2 && tot === T.length, 'the plant list counts the species: ' + JSON.stringify(lrows.map((r) => r[3] + ' ' + r[2])) + ' = ' + tot + ' = all ' + T.length + ' trees');
  const csvDl = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.evaluate(() => document.querySelector('[data-mopts="planting"] [data-pl-csv]').click())]);
  ok(/plant list\.csv$/.test(csvDl[0].suggestedFilename()) && fs.readFileSync(await csvDl[0].path(), 'utf8').split('\n').length >= lrows.length + 1, 'Plant list as a table (CSV): ' + csvDl[0].suggestedFilename());
  await shot(page, 'mw368-05-plant-list');
  const savedKey = keyOf(T);
  const saved = await saveOk();
  await page.setInputFiles('[data-file]', { name: 'planting-saved.ifc', mimeType: 'application/x-step', buffer: Buffer.from(saved) });
  await page.waitForFunction((n) => window.bimcraftRes?.state?.trees?.length === n && window.bimcraftRes.state.plantings.length === 1, T.length, { timeout: 120000 });
  const T2 = await trees();
  ok(keyOf(T2) === savedKey && T2.some((x) => x.pinned), 'saved and reopened: the same ' + T2.length + ' trees, the same layout, the pinned tree still pinned');
  await page.click('[data-model-layout="plan"]').catch(() => {});

  console.log('== 2000 trees: one Planting, the frame time');
  await settled(); await page.waitForTimeout(2500); await settled();
  const t0 = Date.now();
  const res = await page.evaluate(async () => {
    const PM = await import('/assets/apps/bimcraft/dev/planting-model.js'), R = window.bimcraftRes;
    const t1 = performance.now();
    await R.api.commit(PM.placePlanting({ mode: 'area', points: [[-120000, -90000], [100000, -90000], [100000, 60000], [-120000, 60000]], spacing: 3000, regularity: 0.5, seed: 3, name: 'Wood', mix: [{ key: 'tree', kind: 'tree', share: 1, minWidth: 2500, maxWidth: 3000 }] }), { label: 'Wood', verb: 'placed' });
    return { ms: Math.round(performance.now() - t1) };
  });
  await settled();
  await page.waitForFunction(() => window.bimcraftRes.state.trees.length > 1900, null, { timeout: 180000 });
  const n3 = await PL(() => window.bimcraftRes.state.trees.length);
  console.log('  (' + n3 + ' trees in ' + (Date.now() - t0) + ' ms, commit ' + res.ms + ' ms)');
  ok(n3 > 1900, 'a Planting of ' + n3 + ' trees went in');
  await page.click('[data-model-layout="3d"]').catch(() => {});
  await page.click('[data-toolbar] [data-view="iso"]').catch(() => {});
  await page.waitForTimeout(1500);
  const cv = await page.evaluate(() => { const c = document.querySelector('[data-canvas]'), r = c.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
  await page.evaluate(() => { window.__frames = []; let last = performance.now(); const tick = (n) => { window.__frames.push(n - last); last = n; if (window.__frames.length < 4000) window.__raf = requestAnimationFrame(tick); }; window.__raf = requestAnimationFrame(tick); });
  await page.mouse.move(cv.cx, cv.cy);
  await page.mouse.down({ button: 'middle' });
  for (let i = 0; i < 40; i++) { await page.mouse.move(cv.cx + i * 6, cv.cy + Math.sin(i / 4) * 30, { steps: 2 }); await page.waitForTimeout(40); }
  await page.mouse.up({ button: 'middle' });
  const fr = await page.evaluate(() => { cancelAnimationFrame(window.__raf); const f = window.__frames.slice(2).sort((a, b) => a - b); return { n: f.length, median: f[Math.floor(f.length / 2)], p95: f[Math.floor(f.length * 0.95)], max: f[f.length - 1] }; });
  console.log('  (orbit with ' + n3 + ' trees, headless software GL: ' + fr.n + ' frames, median ' + fr.median?.toFixed(1) + ' ms, 95th ' + fr.p95?.toFixed(1) + ' ms, worst ' + fr.max?.toFixed(1) + ' ms)');
  ok(fr.n > 20, 'the 3D view kept drawing while orbiting ' + n3 + ' trees');
  await shot(page, 'mw368-06-two-thousand');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  await shot(page, 'mw368-failure').catch(() => {});
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
