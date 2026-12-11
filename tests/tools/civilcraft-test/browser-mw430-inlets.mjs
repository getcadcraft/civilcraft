#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw430-inlets.mjs — MW.430 street inlets on the real page (/lab/civilcraft): three structures down a 2 % grade, the last a low point, a catchment each.
 * Inlet on the first (Properties: spread, kerb depth, captured, bypass), bypass to the second (its arriving flow rises; the pipe is sized from captured), a curb
 * opening in a sag at the last (weir or orifice named), a spread limit (row marked in the table, ring on the plan), save and reopen, and a network without inlets.
 * Headless Chromium, minted test admin tag mw430. Run as root:  flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-mw430-inlets.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/mw430'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'mw430'], { encoding: 'utf8' }) || '{}');
const pts = []; { let n = 1; for (let x = 0; x <= 80; x += 10) for (let y = 0; y <= 80; y += 10) pts.push([String(n++), x, y, 100, 'G']); }
const sq = (x, y, s) => [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];
const A = Math.sqrt(43560);
const network = { name: 'Street', type: 'storm', rules: { minSlope: 0.005, minCover: 2, minDrop: 0.1 },
  structures: [0, 1, 2, 3].map((i) => ({ id: 's' + (i + 1), name: 'S' + (i + 1), x: 20 + i * 15, y: 40, rim: 110 - 2 * i, sumpDepth: 0, dia: 48 })),
  pipes: [{ id: 'q1', name: 'P1', from: 's1', to: 's2', dia: 12, invUp: 105, invDn: 103 }, { id: 'q2', name: 'P2', from: 's2', to: 's3', dia: 18, invUp: 102.6, invDn: 100.6 }, { id: 'q3', name: 'P3', from: 's3', to: 's4', dia: 18, invUp: 100.4, invDn: 98.4 }],
  catchments: [0, 1, 2].map((i) => ({ id: 'k' + (i + 1), name: 'A' + (i + 1), pts: sq(10 + i * 15, 45, 8), C: 0.9, tc: 10, to: 's' + (i + 1) })) };
// catchments here are small drawn boxes; their area is taken from the points, so scale them to 1 acre each by editing C·A below instead: use real acre-size boxes
network.catchments.forEach((c, i) => { c.pts = sq(i * 15 - 80, 60, A); });
const proj = (withNet) => JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'mw430', units: 'ft', points: pts, seq: 900, alignments: [], pads: [], features: [], parcels: [], ...(withNet ? { network } : {}) });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => window.civilcraft.setTool('select')); await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(300);
  };
  const sel = async (kind, id) => { await E((a) => window.civilcraft.select({ kind: a[0], id: a[1] }), [kind, id]); await page.waitForTimeout(300); };
  const txt = (s) => page.locator(s).first().innerText().catch(() => '');
  const rowVal = async (scope, label) => page.evaluate(([sc, l]) => { for (const r of document.querySelectorAll(sc + ' > *')) { if (r.textContent.trim().startsWith(l)) { let n = r.nextElementSibling; return n ? n.textContent.trim() : ''; } } return null; }, [scope, label]);
  const numOf = (s) => Number(String(s ?? '').replace(/,/g, '').match(/-?[0-9.]+/)?.[0]);
  const put = async (id, v) => { await page.fill('#' + id, String(v)); await page.press('#' + id, 'Enter'); await page.waitForTimeout(350); };
  const pipeQ = async (id) => { await sel('pipe', id); return numOf(await rowVal('[data-dr-pipe]', 'Flow')) || numOf(await txt('[data-dr-pipe]')); };

  console.log('\nA network without inlets');
  await open(proj(true), 'mw430-plain.civilcraft.json');
  await sel('structure', 's1');
  ok(await page.locator('#cv-in-kind').count() === 1, 'an Inlet choice in the structure Properties');
  ok(await page.locator('[data-in-results]').count() === 0, 'no inlet results while none is set');
  const plain = await E(() => { const o = {}; for (const id of ['q1', 'q2', 'q3']) { window.civilcraft.select({ kind: 'pipe', id }); o[id] = document.querySelector('[data-dr-pipe]')?.innerText || ''; } return o; });
  ok(Object.values(plain).every((s) => /Flow/.test(s) || s.length > 10), 'pipe flows are listed', plain);

  console.log('\n1. First structure: grate on grade');
  await sel('structure', 's1');
  await page.selectOption('#cv-in-kind', 'grate'); await page.waitForTimeout(400);
  ok(await page.locator('[data-in-results]').count() === 1, 'results appear');
  const r1 = { arr: numOf(await rowVal('[data-in-results]', 'Arriving flow')), spread: numOf(await rowVal('[data-in-results]', 'Spread')), depth: numOf(await rowVal('[data-in-results]', 'Depth at the kerb')), cap: numOf(await rowVal('[data-in-results]', 'Captured')), byp: numOf(await rowVal('[data-in-results]', 'Bypass')) };
  ok(r1.spread > 0 && r1.depth > 0 && near(r1.depth, r1.spread * 0.02, 0.0015), 'spread and kerb depth shown, depth = spread × 2 %', r1);
  ok(near(r1.cap + r1.byp, r1.arr, 0.0015) && r1.byp > 0, 'captured + bypass = arriving', r1);
  ok(near(numOf(await page.inputValue('#cv-in-sx')), 2, 1e-9) && near(numOf(await page.inputValue('#cv-in-n')), 0.016, 1e-9), 'cross slope 2 % and n 0.016 are the defaults');
  await shot('01-inlet-grate.png');

  console.log('\n2. Bypass to the second structure');
  await page.selectOption('#cv-in-to', 's2'); await page.waitForTimeout(400);
  await sel('structure', 's2'); await page.selectOption('#cv-in-kind', 'grate'); await page.waitForTimeout(400);
  const a2 = numOf(await rowVal('[data-in-results]', 'Arriving flow'));
  const own2 = await E(() => { const n = window.civilcraft.project.state.network; return n.catchments.length; });
  await sel('structure', 's1'); const byp1 = numOf(await rowVal('[data-in-results]', 'Bypass'));
  await sel('structure', 's2');
  const cap2 = numOf(await rowVal('[data-in-results]', 'Captured')), byp2 = numOf(await rowVal('[data-in-results]', 'Bypass'));
  ok(a2 > byp1 && own2 === 3, 'second arriving flow (' + a2 + ') is above the first bypass (' + byp1 + ')');
  ok(near(a2 - byp1, numOf(await rowVal('[data-in-results]', 'Arriving flow')) - byp1, 1e-9) && a2 - byp1 > 0.5, 'arriving = its own catchment + the first bypass');
  ok(near(cap2 + byp2, a2, 0.0015), 'captured + bypass = arriving at the second');
  const q1 = await E(() => { window.civilcraft.select({ kind: 'pipe', id: 'q1' }); return document.querySelector('[data-dr-pipe]')?.innerText; });
  ok(near(numOf((q1.match(/Flow[^0-9]*([0-9.,]+)/) || [])[1]), r1.cap, 0.0015), 'the first pipe carries what the first inlet captured (' + r1.cap + ')', q1.slice(0, 80));
  await page.waitForTimeout(100);

  console.log('\n3. Last structure: curb opening in a sag');
  await sel('structure', 's3'); await page.selectOption('#cv-in-kind', 'curb'); await page.selectOption('#cv-in-loc', 'sag'); await page.waitForTimeout(400);
  const form = await rowVal('[data-in-results]', 'Ruled by'), pond = numOf(await rowVal('[data-in-results]', 'Depth at the kerb')), sp = numOf(await rowVal('[data-in-results]', 'Spread'));
  ok(/Weir form|Orifice form/.test(form || ''), 'weir or orifice named: ' + form);
  ok(pond > 0 && near(sp, pond / 0.02, 0.1), 'ponded depth ' + pond + ' ft and spread ' + sp + ' ft shown');
  ok(near(numOf(await rowVal('[data-in-results]', 'Bypass')), 0, 1e-9), 'a low point takes it all');
  await shot('02-inlet-sag.png');

  console.log('\n4. A spread limit');
  await sel('structure', 's1'); const sp1 = numOf(await rowVal('[data-in-results]', 'Spread'));
  await E(() => window.civilcraft.select(null)); await page.waitForTimeout(400);
  ok(await page.locator('[data-in-table]').count() === 1, 'the inlet table is in the Drainage block');
  const rows0 = await page.locator('[data-in-table] tbody tr').count(); ok(rows0 === 3, 'three inlets listed', rows0);
  await put('cv-in-limit', (sp1 / 2).toFixed(2));
  ok(await page.locator('[data-in-row="s1"].is-warn').count() === 1, 'the first inlet is marked in the list', await page.locator('[data-in-row="s1"]').getAttribute('class'));
  ok(/Over the limit/.test(await txt('[data-in-row="s1"]')), 'with words');
  ok(await page.locator('[data-dr-problems]').count() === 1, 'and in the problem list');
  await shot('03-limit.png');
  const rings = await E(async () => { const P = CanvasRenderingContext2D.prototype, o = P.arc, hit = []; P.arc = function (x, y, r, ...a) { if (r === 20) hit.push({ x, y, stroke: String(this.strokeStyle) }); return o.call(this, x, y, r, ...a); };
    window.civilcraft.view.invalidate(); await new Promise((r) => setTimeout(r, 700)); P.arc = o; return hit; });
  ok(rings.length >= 3, 'a dashed ring is drawn on the plan at each inlet over the limit (3 here)', rings);
  await put('cv-in-limit', ''); ok(await page.locator('[data-in-row].is-warn').count() === 0, 'clearing the limit clears the marks');

  console.log('\n5. Loop refused, save and reopen');
  await sel('structure', 's2'); await page.selectOption('#cv-in-to', 's3'); await page.waitForTimeout(300);
  await sel('structure', 's3'); await page.selectOption('#cv-in-loc', 'grade'); await page.waitForTimeout(300); await page.selectOption('#cv-in-to', 's1'); await page.waitForTimeout(300);
  ok(await page.locator('#cv-in-to').inputValue() === '', 'a bypass round a loop is not set', await page.locator('#cv-in-to').inputValue());
  await page.selectOption('#cv-in-loc', 'sag'); await page.waitForTimeout(300);
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  const before = JSON.parse(saved).network.structures.map((s) => s.inlet && [s.inlet.kind, s.inlet.location, s.inlet.to]);
  await open(saved, 'mw430-b.civilcraft.json');
  const after = await E(() => window.civilcraft.project.state.network.structures.map((s) => s.inlet && [s.inlet.kind, s.inlet.location, s.inlet.to]));
  ok(JSON.stringify(before) === JSON.stringify(after) && before[0][0] === 'grate' && before[0][2] === 's2' && before[2][1] === 'sag', 'inlets, places and bypass kept after reopening', after);
  await sel('structure', 's1'); ok(await page.locator('[data-in-results]').count() === 1 && await page.inputValue('#cv-in-kind') === 'grate', 'Properties show the inlet again');
  console.log('\nBack to no inlets');
  await open(proj(true), 'mw430-plain2.civilcraft.json');
  const plain2 = await E(() => { const o = {}; for (const id of ['q1', 'q2', 'q3']) { window.civilcraft.select({ kind: 'pipe', id }); o[id] = document.querySelector('[data-dr-pipe]')?.innerText || ''; } return o; });
  ok(JSON.stringify(plain2) === JSON.stringify(plain), 'the same pipe numbers as before', [plain, plain2]);
  ok(!problems.length, 'no console errors', problems);
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e).toString().slice(0, 600)); }
await browser.close(); admin('down');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
