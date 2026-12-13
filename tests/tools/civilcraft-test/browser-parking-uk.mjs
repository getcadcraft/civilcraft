#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-parking-uk.mjs — CivilCraft 0.13 FX.720 P7 (lane site-pointcloud): UK parking bays with cited sources, in headless Chromium at
 * https://getcadcraft.com/lab/civilcraft. Parking lot window → Region "United Kingdom (Surrey)": bays 2.4 x 4.8 m, a disabled bay 2.8 x 4.8 m with a 1.2 m shared
 * zone, and "Cited: Surrey County Council ..." beside each value; "United Kingdom (Buckinghamshire, accessible bays)": the standard bay says "Not read against the
 * printed source" while the disabled bay (3.8 x 5.1 m) is cited; a lot built in Surrey keeps its region and is one undo step. Run as root under the browser lock:
 *   flock /var/lock/cmp-browser.lock timeout 600 node tools/civilcraft-test/browser-parking-uk.mjs      (minted session, tag pkuk; shots in tmp/shots/civilcraft-parking-uk)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-parking-uk'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'pkuk'], { encoding: 'utf8' }) || '{}');
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', '1'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft?space=paper', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.click('[data-sample]'); await page.waitForSelector('[data-import][open]'); await page.click('[data-imp-ok]');
  await page.waitForFunction(() => window.civilcraft.project.points.length === 276);
  await page.evaluate(() => { window.civilcraft.project.change('units', (s) => { s.units = 'm'; }); window.civilcraft.command('fit'); });
  await page.waitForTimeout(300);
  const P = (src) => page.evaluate((s) => { const p = window.civilcraft.project; return eval(s); }, src);   // eslint-disable-line no-eval
  await page.evaluate(() => {
    const p = window.civilcraft.project, b = p.eg().surface.bounds, X = (f) => b.minX + (b.maxX - b.minX) * f, Y = (f) => b.minY + (b.maxY - b.minY) * f, id = p.nextId('r');
    const pts = [{ x: X(0.15), y: Y(0.15) }, { x: X(0.85), y: Y(0.15) }, { x: X(0.85), y: Y(0.7) }, { x: X(0.15), y: Y(0.7) }];
    p.change('parcel', (s) => { (s.parcels ||= []).push({ id, name: 'UK lot', pts }); });
    window.civilcraft.select({ kind: 'parcel', id });
  });
  await page.evaluate(() => window.civilcraft.command('parking'));
  await page.waitForSelector('[data-pk-dialog][open]');
  const regions = await page.$$eval('[data-pk-region] option', (o) => o.map((x) => [x.value, x.textContent]));
  ok(['uk', 'uk-surrey', 'uk-bucks'].every((r) => regions.some(([v]) => v === r)), 'the picker offers uk, uk-surrey and uk-bucks', regions);
  ok(regions.some(([v, l]) => v === 'uk-surrey' && /Surrey/.test(l)), 'Surrey is offered by name');

  // ---- Surrey
  await page.selectOption('[data-pk-region]', 'uk-surrey'); await page.waitForSelector('[data-pk-dialog][open]'); await page.waitForTimeout(150);
  const ph = async (k) => Number(await page.getAttribute('#cv-pk-' + k, 'placeholder'));
  ok(Math.abs(await ph('stallW') - 2.4) < 0.001 && Math.abs(await ph('stallL') - 4.8) < 0.001, 'Surrey: bay 2.4 x 4.8 m offered', [await ph('stallW'), await ph('stallL')]);
  const rows = await page.$$eval('[data-pk-cite]', (l) => l.map((x) => ({ f: x.getAttribute('data-pk-cite'), read: x.getAttribute('data-pk-cite-read'), t: x.textContent })));
  const row = (f) => rows.find((r) => r.f === f);
  ok(/2\.80 m/.test(row('accessibleStall.w')?.t || '') && /4\.80 m/.test(row('accessibleStall.l')?.t || ''), 'Surrey: disabled bay 2.8 x 4.8 m listed', rows);
  ok(/1\.20 m/.test(row('accessibleStall.aisleW')?.t || '') && /between two disabled bays/.test(row('accessibleStall.aisleW')?.t || ''), 'Surrey: 1.2 m shared zone between two disabled bays listed', row('accessibleStall.aisleW'));
  ok(rows.length === 7 && rows.every((r) => r.read === '1' && /Cited: Surrey County Council, Healthy Streets for Surrey/.test(r.t)), 'Surrey: every listed size says "Cited: Surrey County Council, Healthy Streets for Surrey ..."', rows);
  const note = await page.textContent('[data-pk-tables]');
  ok(/NOT been read against the printed source/.test(note) && /Cited/.test(note), 'Surrey: the note says what is cited and that the rest is not read', note.slice(0, 200));
  await page.screenshot({ path: path.join(SHOTS, '01-surrey.png') });

  // ---- Buckinghamshire: the standard bay is not read, the disabled bay is
  await page.selectOption('[data-pk-region]', 'uk-bucks'); await page.waitForSelector('[data-pk-dialog][open]'); await page.waitForTimeout(150);
  const rb = await page.$$eval('[data-pk-cite]', (l) => l.map((x) => ({ f: x.getAttribute('data-pk-cite'), read: x.getAttribute('data-pk-cite-read'), t: x.textContent })));
  const b = (f) => rb.find((r) => r.f === f);
  ok(b('stall.w')?.read === '0' && /Not read against the printed source/.test(b('stall.w').t), 'Buckinghamshire: the standard bay says "Not read against the printed source"', b('stall.w'));
  ok(b('accessibleStall.w')?.read === '1' && /3\.80 m/.test(b('accessibleStall.w').t) && /Buckinghamshire Council/.test(b('accessibleStall.w').t), 'Buckinghamshire: disabled bay width 3.8 m is cited', b('accessibleStall.w'));
  ok(b('accessibleStall.l')?.read === '1' && /5\.10 m/.test(b('accessibleStall.l').t), 'Buckinghamshire: disabled bay length 5.1 m is cited', b('accessibleStall.l'));
  await page.screenshot({ path: path.join(SHOTS, '02-bucks.png') });

  // ---- a lot built in Surrey keeps the region, one undo step
  await page.selectOption('[data-pk-region]', 'uk-surrey'); await page.waitForSelector('[data-pk-dialog][open]'); await page.waitForTimeout(150);
  const undo0 = await P('p.undoStack.length');
  await page.click('[data-pk-build]'); await page.waitForTimeout(1500);
  ok(await P('p.state.parking?.length === 1 && p.state.parking[0].opts.region === "uk-surrey"'), 'a lot is made with region uk-surrey on the record', await P('p.state.parking?.[0]?.opts'));
  ok(await P('p.undoStack.length === ' + (undo0 + 1)), 'one undo step');
  const sum = await page.textContent('[data-pk-sum]');
  ok(/([1-9]\d*) spaces/.test(sum), 'the summary counts spaces', sum);
  const probs = await page.$$eval('[data-pk-problems] li', (l) => l.map((x) => x.textContent)).catch(() => []);
  ok(probs.some((x) => /Sizes not read against the printed source/.test(x)), 'under the lot: the not-read line stays (the aisle widths are not cited)', probs);
  await page.screenshot({ path: path.join(SHOTS, '03-surrey-lot.png') });
  await page.click('[data-pk-remove]'); await page.waitForTimeout(300);
  ok(await P('!p.state.parking'), 'removing the lot empties the list');
  ok(!problems.length, 'no console errors', problems);
} catch (e) { fail++; console.log('  FAIL ' + e.stack); } finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
