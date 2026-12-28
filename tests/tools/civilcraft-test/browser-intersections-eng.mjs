#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-intersections-eng.mjs — intersections round 2 lane E: grading, checks, swept paths, sight triangles, quantities, packs in headless Chromium at
 * https://getcadcraft.com/lab/civilcraft, on the person's own path (panel, dropdowns, clicks). Also: every bundled CivilCraft add-on still switches on
 * through the app's own loader. Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-intersections-eng.mjs
 * Shots in tmp/shots/laneE/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), BASE = 'https://getcadcraft.com', TAG = 'ixlanee';
const SHOTS = path.join(REPO, 'tmp/shots/laneE'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, TAG], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 1000; x += 50) for (let y = -400; y <= 200; y += 50) points.push([String(n++), x, y, 97, 'G']); }
const road = (id, name, a, b, z) => ({ id, name, pis: [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], start: 0, pvis: [{ sta: 0, z: z[0] }, { sta: Math.hypot(b[0] - a[0], b[1] - a[1]), z: z[1] }] });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: TAG, units: 'ft', points, seq: 900, alignments: [road('a1', 'Main Street', [0, 0], [1000, 0], [100, 104]), road('a2', 'Oak Lane', [500, 0], [520, -400], [102, 98])], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage(); page.setDefaultTimeout(12000);
  await page.route('**/api/v1/hardware', (r) => r.fulfill({ status: 204 }));   // this server's repeated runs hit its hourly limit
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.ccAddons);
  const E = (fn, arg) => page.evaluate(fn, arg), shot = (n) => page.screenshot({ path: path.join(SHOTS, n) }), st = (src) => E((q) => (0, eval)('(' + q + ')')(window.civilcraft.project.state, window.civilcraft.project), src.toString()), wait = (ms = 350) => page.waitForTimeout(ms);
  const open = async () => {
    await page.waitForFunction(() => window.civilcraft?.project && window.ccAddons);
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'e.civilcraft.json'); }, FILE);
    await page.waitForFunction(() => window.civilcraft.project.state.alignments.length === 2); await wait(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  };
  await open();
  await E(async () => { const L = window.ccAddons.loader; await (L.enable || L.setEnabled).call(L, 'intersections', true); }); await page.waitForSelector('[data-ixa-panel]', { state: 'attached' });
  const openAll = async () => { await E(() => document.querySelectorAll('.ixa-sec').forEach((d) => { if (!d.open) d.querySelector(':scope > summary').click(); })); await wait(250); };
  const btn = async (id) => { await E((q) => document.querySelector('[data-ixa="' + q + '"]').click(), id); await wait(500); };
  const panel = () => page.locator('[data-ixa-panel]').innerText();
  const field = async (id, v) => { const f = page.locator('[data-ixa-field="' + id + '"]'); await f.fill(String(v)); await f.press('Tab'); await wait(600); };
  const pick = async (id, v) => { await page.selectOption('[data-ixa="' + id + '"]', v); await wait(600); };
  const zAt = (x, y) => E(([a, b]) => { const p = window.civilcraft.project, g = p.state.featureGroups[0]; return p.groupBuilt(g).surface?.elevationAt(a, b) ?? null; }, [x, y]);
  await btn('new'); await page.selectOption('[data-ixa-road="0"]', 'a1'); await wait(); await page.selectOption('[data-ixa-road="1"]', 'a2'); await wait(); await openAll();
  ok(/Create the intersection first\./.test(await panel()) && await page.locator('[data-ixa="grading"]').isVisible(), 'before Create: grading is offered; checks ask for Create');
  await btn('create'); await wait(600); await openAll();
  ok(await st((s) => s.featureGroups.length === 1), 'created', await panel());

  console.log('\nGrading');
  const z0 = await zAt(500.5, -10);
  await pick('grading', 'first'); await openAll(); const z1 = await zAt(500.5, -10);
  ok(await st((s) => s.offsetAlignments.some((o) => /crown on/.test(o.name) && o.vt?.some((q) => 'z' in q))) && z1 !== null && Math.abs(z1 - z0) > 0.05, "first road's crown kept: the side road is regraded", [z0, z1, await panel()]);
  await pick('grading', 'plane'); await openAll(); ok((await zAt(500.5, -10)) !== null && !(await page.$('[data-ixa-error]')), 'one plane builds', await panel());
  await pick('grading', 'points'); await openAll(); await btn('addpoint'); await openAll();
  const now = Number(await page.locator('[data-ixa-field="point.0.z"]').inputValue()); await field('point.0.z', now + 0.75); await openAll();
  const zc = await zAt(500, 0); ok(Math.abs(zc - (now + 0.75)) < 0.01, 'a control point sets the elevation at the crossing', [now, zc, await panel()]); await shot('01-points.png');
  await pick('grading', 'all'); await openAll(); ok(Math.abs((await zAt(500, 0)) - now) < 0.02 && !(await st((s) => s.offsetAlignments.some((o) => /crown on/.test(o.name)))), 'back to all crowns: as it was');

  console.log('\nTurning vehicles');
  await pick('sweepveh', 'car'); await openAll(); await btn('runsweep'); await openAll();
  ok((await page.locator('[data-ixa-sweep]').count()) === 6 && /wheels/.test(await panel()), 'six turns of a car, with clearances', await panel());
  await page.locator('[data-ixa-sweep]').first().scrollIntoViewIfNeeded(); await shot('02-sweep.png');
  await E(() => document.querySelector('[data-ixa^="addsweep"]').click()); await wait(600);
  ok(await st((s) => s.swept?.length === 1), 'one is added to the drawing as a swept path');

  console.log('\nSight triangles');
  await openAll(); await field('sight.speed', 25); await openAll();
  ok((await page.locator('[data-ixa-sight]').count()) === 2 && /275/.test(await panel()), '25 mph x 7.5 s: two triangles of 275 ft', await panel());
  const f0 = await st((s) => s.features.length); await btn('addsight'); ok(await st((s) => s.features.length) === f0 + 2, 'added as construction lines');

  console.log('\nDesign checks');
  await openAll(); await btn('runchecks'); await openAll();
  const counts = await E(() => ({ rows: document.querySelectorAll('[data-ixa-check-row]').length, st: [...new Set([...document.querySelectorAll('[data-ixa-check-row]')].map((n) => n.dataset.status))] }));
  ok(counts.rows > 10 && counts.st.includes('pass') && counts.st.includes('nc'), 'checks listed with pass and not checked', [counts, await panel()]);
  ok(/Source: Generic starting values/.test(await panel()) && /Designer is responsible for confirming values\./.test(await panel()), 'each limit names its source; the disclaimer is there');
  await page.locator('[data-ixa-check-row="radius:Z1"]').scrollIntoViewIfNeeded(); await shot('03-checks.png');
  const dl = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), btn(id)]); return fs.readFileSync(await d.path(), 'utf8'); };
  ok(/Curb return radius/.test(await dl('checkscsv')), 'checks export as CSV');

  console.log('\nQuantities');
  await openAll(); await btn('runq'); await openAll();
  ok((await page.locator('[data-ixa-q]').count()) >= 4 && (await page.locator('[data-ixa-q="q.fill"]').count()) === 1, 'areas, lengths and fill against the ground', await panel());
  await page.locator('[data-ixa-q]').first().scrollIntoViewIfNeeded(); await shot('04-quantities.png');
  ok(/Pavement area/.test(await dl('qcsv')), 'quantities export as CSV');

  console.log('\nPacks');
  await pick('pack', 'uk-dmrb'); await openAll(); ok(/Open Government Licence/.test(await panel()), 'a shipped pack shows its source'); await pick('pack', 'us-wa'); await openAll();
  await btn('runchecks'); await openAll(); ok(/Washington State DOT/.test(await panel()) && /US-043/.test(await panel()), 'Washington limits are cited by item', await panel());
  const pk = JSON.stringify({ format: 'cadcraft-intersection-pack', version: 1, id: 'office', name: 'Office pack', edition: '1', source: 'Our office', sets: { ft: { lane: 11, radius: 20 } }, checks: { radius: { min: 9, level: 'mandatory', source: 'Office rule 4' } } });
  await page.locator('[data-ixa-panel] input[type=file]').setInputFiles({ name: 'office.json', mimeType: 'application/json', buffer: Buffer.from(pk) }); await wait(800); await openAll();
  ok(await st((s) => s.featureGroups[0].def.data.pack.data?.id === 'office'), 'an imported pack goes into the drawing that uses it', await panel());
  await btn('runchecks'); await openAll(); ok(await E(() => document.querySelector('[data-ixa-check-row="radius:Z1"]')?.dataset.status === 'fail') && /Office rule 4/.test(await panel()), 'its mandatory limit fails the 25 ft radius');
  await page.reload({ waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.ccIntersections);
  ok(await E(() => window.ccIntersections.packs.some((p) => p.id === 'office') && window.ccIntersections.kept.has('office')), 'after a reload the pack is still there');
  await open(); await btn('new'); await page.selectOption('[data-ixa-road="0"]', 'a1'); await wait(); await page.selectOption('[data-ixa-road="1"]', 'a2'); await wait(); await openAll();
  await pick('pack', 'office'); await openAll(); await shot('05-pack.png'); await btn('removepack'); await openAll();
  ok(await E(() => !window.ccIntersections.packs.some((p) => p.id === 'office') && ![...document.querySelectorAll('[data-ixa="pack"] option')].some((o) => o.value === 'office')), 'removed', await panel());
} catch (e) { if (!e.done) { fail++; console.log('  FAIL stopped: ' + e.message.slice(0, 600)); } } finally {
  const mine = problems.filter((p) => !/favicon/.test(p)); ok(!mine.length, 'no page errors', mine.slice(0, 6));
  await browser.close(); admin('down');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
