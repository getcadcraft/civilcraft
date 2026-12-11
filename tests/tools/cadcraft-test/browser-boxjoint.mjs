#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-boxjoint.mjs — BOXJOINT (MW.241) in the real page (/lab/cadcraft): the dialog, the panels drawn, the mating edges checked
 * with REGION / INTERSECT / UNION / MASSPROP, the Laser panel's G-code (closed paths), Undo, kerf, open top, sliding lid.
 *
 *   flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-boxjoint.mjs [--shots <dir>]      (as root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
page.setDefaultTimeout(10000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()); });
const T = (ms) => page.waitForTimeout(ms);
const say = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'serial', { get: () => undefined, configurable: true }); } catch { /* no serial already */ } });
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate(() => localStorage.removeItem('cc-boxjoint'));
  const run = (s) => page.evaluate((x) => { window.cadcraft.engine.text(x); }, s);
  const ents = () => page.evaluate(() => [...window.cadcraft.doc.entities.values()].map((e) => ({ id: e.id, type: e.type, layer: e.layer, closed: e.closed, s: e.s, pts: e.pts?.map((p) => [p.x, p.y]) })));
  const box = (e) => { const x = e.pts.map((p) => p[0]), y = e.pts.map((p) => p[1]); return { x0: Math.min(...x), y0: Math.min(...y), w: Math.max(...x) - Math.min(...x), h: Math.max(...y) - Math.min(...y) }; };
  const panels = async () => (await ents()).filter((e) => e.type === 'poly' && e.layer === 'BOX').map((e) => ({ ...e, ...box(e) })).sort((a, b) => a.x0 - b.x0);
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const field = (k) => page.locator(`dialog[data-boxjoint] [data-box="${k}"]`);
  const place = async () => {
    await page.click('dialog[data-boxjoint] [data-box="ok"]');
    await T(300);
    const r = await page.evaluate(() => { const c = document.querySelector('.cc-canvases').getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height }; });
    await page.mouse.move(r.x + r.w * 0.2, r.y + r.h * 0.5); await T(150);
    await page.mouse.click(r.x + r.w * 0.2, r.y + r.h * 0.5); await T(500);
  };

  console.log('\n== 1. the dialog: 100 × 60 × 40 outside, 3 thick, finger 8, kerf 0');
  const item = page.locator('[data-tb-key="View"] [data-cmd="BOXJOINT"]');
  ok(await item.count() === 1, 'View › More has Box with finger joints…');
  await page.locator('[data-tb-key="View"] details.cc-menu > summary').click();
  await item.click();
  await page.waitForSelector('dialog[data-boxjoint][open]');
  ok(await field('width').inputValue() === '100' && await field('depth').inputValue() === '60' && await field('height').inputValue() === '40' && await field('thickness').inputValue() === '3' && await field('finger').inputValue() === '8' && await field('kerf').inputValue() === '0', 'it starts at 100 × 60 × 40, 3, 8, 0');
  ok(await page.locator('dialog [data-box-preview] path').count() === 6, 'the preview draws six outlines');
  const line = await page.locator('dialog [data-box-fingers]').textContent();
  ok(/8\.5455 \(11 fingers\)/.test(line) && /7\.7143 \(7 fingers\)/.test(line) && /6\.8 \(5 fingers\)/.test(line), 'the fitted finger widths are shown', line);
  await field('finger').fill('1');
  ok(await page.locator('dialog [data-box="ok"]').isDisabled() && /half the material thickness/.test(await page.locator('dialog [data-box-error]').textContent()), 'a refused value says why and OK is off');
  await field('finger').fill('8');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'box-dialog.png') });
  await place();
  let p = await panels();
  ok(p.length === 6 && p.every((e) => e.closed), 'six closed polylines on BOX', String(p.length) + ' ' + (await say()).slice(-300));
  const [bottom, , front] = p;
  ok(near(front.w, 100) && near(front.h, 40), 'the front panel measures 100 × 40', front.w + ' × ' + front.h);
  const ys = [...new Set(front.pts.map((q) => +(q[1] - front.y0).toFixed(6)))].sort((a, b) => a - b);
  ok(ys[1] === 3 && ys[ys.length - 2] === 37, 'fingers are 3 deep', ys.join());
  ok((await ents()).filter((e) => e.type === 'text' && e.layer === 'BOX-TEXT').length === 6, 'six names on BOX-TEXT');
  await run('ZOOM'); await run('E'); await T(500);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'box-panels.png') });

  console.log('\n== 2. the front over the bottom’s front edge, with the region tools');
  const ids = await page.evaluate(({ fp, bp }) => {
    const d = window.cadcraft.doc, X = 0, Y = 200;
    const mk = (pts) => d.add({ type: 'poly', layer: '0', closed: true, pts: pts.map(([x, y]) => ({ x, y, b: 0 })) }).id;
    const move = (e) => e.pts.map(([x, y]) => [x - e.x0 + X, y - e.y0 + Y]);
    const strip = [[X, Y], [X + 100, Y], [X + 100, Y + 3], [X, Y + 3]];
    return d.change('probe', () => [mk(move(fp)), mk(strip), mk(move(bp)), mk(strip)]);
  }, { fp: front, bp: bottom });
  const select = (list) => page.evaluate((l) => window.cadcraft.host.setSelection(new Set(l)), list);
  const regionIds = () => page.evaluate(() => [...window.cadcraft.doc.entities.values()].filter((e) => e.type === 'poly' && e.layer === '0').map((e) => e.id));
  // Enter only while a command still asks: at an idle prompt it would run the last command again
  const enter = () => page.evaluate(() => { if (window.cadcraft.engine.busy) window.cadcraft.engine.text(''); });
  const area = async (list) => {
    await select(list); await run('MASSPROP'); await T(300);
    const log = await say();
    const m = [...log.matchAll(/Area:?\s*([\d.,]+)/g)].pop();
    await enter(); await T(200);
    return m ? Number(m[1].replace(/,/g, '')) : NaN;
  };
  await select(ids); await run('REGION'); await T(400);
  const reg = await regionIds();
  const boolOf = async (name, list) => { const before = new Set(await regionIds()); await select(list); await run(name); await T(400); await enter(); await T(300); return (await regionIds()).filter((i) => !before.has(i) || list.includes(i)); };
  // REGION makes its own objects: tell them apart by their heights (front 40, bottom 60, two strips 3)
  const heights = await page.evaluate((l) => l.map((i) => { const y = window.cadcraft.doc.get(i).pts.map((q) => q.y); return Math.round(Math.max(...y) - Math.min(...y)); }), reg);
  const strips = reg.filter((_, i) => heights[i] === 3), frontR = reg[heights.indexOf(40)], bottomR = reg[heights.indexOf(60)];
  const A = await boolOf('INTERSECT', [frontR, strips[0]]);
  const B = await boolOf('INTERSECT', [bottomR, strips[1]]);
  const aA = await area(A), aB = await area(B);
  const U = await boolOf('UNION', [...A, ...B]);
  const aU = await area(U);
  const loops = await page.evaluate((l) => l.map((i) => window.cadcraft.doc.get(i)).filter(Boolean).map((e) => e.pts.length), U);
  ok(near(aA + aB, 300) && near(aU, 300), 'front strip + bottom strip = their union = 100 × 3: no overlap, no hole', `${aA} + ${aB}, union ${aU}`);
  ok(loops.length === 1 && loops[0] === 4, 'the union is one plain rectangle', loops.join());
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of [...d.entities.values()]) if (e.layer === '0') d.remove(e.id); }); });

  console.log('\n== 5. the Laser panel: closed paths, one Undo');
  await run('LASER'); await page.waitForSelector('[data-laser-panel]:not([hidden])'); await T(400);
  ok(await page.locator('[data-laser-panel] [data-lp-layer="BOX"]').count() === 1, 'the panel lists layer BOX');
  await page.selectOption('[data-lp-layer="BOX"] select[data-lp="mode"]', 'cut'); await T(500);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-lp-save]')]);
  const g = fs.readFileSync(await dl.path(), 'utf8');
  const paths = []; let at = [0, 0], cur = null;
  for (const l of g.split('\n')) {
    const m = /^(G0|G1)?\s*(?=[XY])/.exec(l.trim()) ; const gx = /X(-?[\d.]+)/.exec(l), gy = /Y(-?[\d.]+)/.exec(l);
    const word = /^G([01])\b/.exec(l.trim());
    if (word) cur = word[1];
    if (!gx && !gy) continue;
    const next = [gx ? +gx[1] : at[0], gy ? +gy[1] : at[1]];
    if (cur === '0') paths.push([next]); else if (paths.length) paths[paths.length - 1].push(next);
    at = next; void m;
  }
  const burns = paths.filter((q) => q.length > 1);
  ok(burns.length === 6 && burns.every((q) => Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) < 0.002), 'six burn paths, each ends where it starts', burns.length + ' paths');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'box-laser.png') });
  await page.keyboard.press('Escape');
  await page.click('[data-laser-panel] [data-lp-close]').catch(() => {});
  // back over the laser setting and the probe, then the one step that made the box
  const undoSteps = [];
  for (let i = 0; i < 12 && (await panels()).length === 6; i++) {
    const n = (await ents()).filter((e) => e.layer === 'BOX' || e.layer === 'BOX-TEXT').length;
    await run('UNDO'); await T(250);
    undoSteps.push(n + '>' + (await ents()).filter((e) => e.layer === 'BOX' || e.layer === 'BOX-TEXT').length);
  }
  ok(undoSteps[undoSteps.length - 1] === '12>0', 'one Undo takes the whole box away, all twelve objects', undoSteps.join(' '));

  console.log('\n== 3. kerf 0.2');
  const dialog = async () => { await run('BOXJOINT'); await page.waitForSelector('dialog[data-boxjoint][open]'); };
  await dialog(); await field('kerf').fill('0.2'); await place();
  const k = await panels();
  const sizes = [[100, 60], [100, 60], [100, 40], [100, 40], [60, 40], [60, 40]];
  ok(k.length === 6 && k.every((e, i) => near(e.w, sizes[i][0] + 0.2) && near(e.h, sizes[i][1] + 0.2)), 'every outside size grows by 0.2', k.map((e) => e.w.toFixed(3) + '×' + e.h.toFixed(3)).join(' '));
  const slots = (e) => e.pts.map((q, i) => [q, e.pts[(i + 1) % e.pts.length]]).filter(([a, b]) => near(a[1], b[1]) && near(a[1] - e.y0, 3)).map(([a, b]) => Math.abs(b[0] - a[0])).sort((a, b) => a - b);
  const s = slots(k[2]);
  ok(s.length === 6 && near(s[0], 94 / 11 - 0.2), 'every slot narrows by 0.2', s.join());
  ok(/leave Kerf at 0 for layer BOX/.test(await say()), 'it says not to add the kerf again');
  await run('UNDO'); await T(300);

  console.log('\n== 4. open top and sliding lid');
  await dialog(); await field('kerf').fill('0'); await field('kind').selectOption('open'); await place();
  const o = await panels();
  ok(o.length === 5 && o.slice(1).every((e) => e.pts.filter((q) => near(q[1], e.y0 + e.h)).length === 2), 'open top: five panels, the walls’ top edges straight', String(o.length));
  await run('UNDO'); await T(300);
  await dialog(); await field('kind').selectOption('sliding');
  ok(await page.locator('dialog [data-box-preview] path').count() === 7, 'sliding lid preview: six panels and the back slot');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'box-sliding-dialog.png') });
  await place();
  ok((await panels()).length === 7 && (await ents()).some((e) => e.s === 'Lid'), 'sliding lid: the groove and a lid panel');
  await run('ZOOM'); await run('E'); await T(500);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'box-sliding.png') });
  ok(!problems.length, 'no errors in the page', problems.join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
