#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** browser-s3311a.mjs — s-3311 round 2 lane A on /lab/civilcraft: sources, interval, pick stations, Quick drape, Update vertical, intersection grading. As root, under flock; --pro for PRO-cad1. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), BASE = 'https://getcadcraft.com', TAG = 'ix3311a';
const SHOTS = path.join(REPO, 'tmp/shots/s3311a'); fs.mkdirSync(SHOTS, { recursive: true });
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
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft' + (process.argv.includes('--pro') ? '?workspace=pro-cad1' : ''), { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.ccAddons);
  const E = (fn, arg) => page.evaluate(fn, arg), shot = (n) => page.screenshot({ path: path.join(SHOTS, n) }), st = (src) => E((q) => (0, eval)('(' + q + ')')(window.civilcraft.project.state, window.civilcraft.project), src.toString()), wait = (ms = 350) => page.waitForTimeout(ms);

  const load = async (f) => { await E(async (x) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(x, 'a.civilcraft.json'); }, f); await wait(700); if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]').catch(() => {}); };
  const F = JSON.parse(FILE);
  F.offsetAlignments = [{ id: 'oa1', name: 'Main edge', parent: 'a1', hz: [{ sta: 0, off: 12 }], vt: [{ sta: 0, slope: -0.02 }] }, { id: 'oa2', name: 'Oak edge', parent: 'a2', hz: [{ sta: 0, off: -12 }], vt: [{ sta: 0, slope: 0.02 }] }];
  F.curveReturns = [{ id: 'rt1', name: 'CR 1', a: 'oa1', sa: 'R', b: 'oa2', sb: 'L', kind: 1, r: [30], near: { x: 512, y: -12 } }];
  F.features = [{ id: 'f700', name: 'Island', closed: true, use: 'off', pts: [{ x: 700, y: 100, z: 101 }, { x: 760, y: 100, z: 101 }, { x: 760, y: 140, z: 102 }, { x: 700, y: 140, z: 102 }] }];
  await load(JSON.stringify(F));
  ok(await st((s, p) => p.lineRef('rt1').ok), 'curve return builds', await st((s, p) => p.curveReturn(s.curveReturns[0]).errors));
  const fit = async (b) => { await E((q) => window.civilcraft.view.fit(q), b || { minX: 420, maxX: 640, minY: -130, maxY: 40 }); await wait(); };
  const scr = (x, y) => E(([x, y]) => { const c = window.civilcraft, z = c.view.toScreen(x, y), b = document.querySelector('[data-plan] canvas').getBoundingClientRect(); return { x: b.left + z.x, y: b.top + z.y }; }, [x, y]);
  const onLine = async (id, frac) => { const q = await E(([i, f]) => { const r = window.civilcraft.project.lineRef(i), p = r.al.pointAt(r.start + (r.end - r.start) * f); return [p.x, p.y]; }, [id, frac]); return scr(...q); };
  const clickAt = async (q, button = 'left') => { await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y, { button }); await wait(300); };
  const said = () => E(() => [...document.querySelectorAll('[data-say], .cv-say, [data-status], .cv-status')].map((n) => n.textContent).join(' | '));
  const n = () => st((s) => s.features.length);
  await fit(); await E(() => window.civilcraft.command('select'));

  if (process.argv.includes('--pro')) {
    console.log('\nPRO-cad1: Quick drape with D and E');
    await E(() => window.civilcraft.command('fl-drape')); await wait(); await clickAt(await onLine('rt1', 0.5)); await clickAt(await scr(560, -80), 'right'); await page.keyboard.press('e'); await wait(500);
    ok(await n() === 2 && await st((s) => s.features[1].src.profile === 'eg' && s.features[1].pts.every((q) => Math.abs(q.z - 97) < 0.01)), 'E typed: existing ground', await st((s) => s.features[1]));
    await shot('pro-drape.png');
    const where = await E(() => [...document.querySelectorAll('[data-cmd="surface.fl-drape"], [data-ws-cmd="surface.fl-drape"], [data-command="surface.fl-drape"]')].length + ' ' + JSON.stringify(window.ccInput?.words().filter((c) => /fl-(drape|update)/.test(c.id)).map((c) => c.words)));
    console.log('  commands: ' + where);
    throw Object.assign(new Error('done'), { done: true });
  }

  console.log('\nIntersection grading panel');
  await E(() => window.civilcraft.command('intersection-corridors')); await page.waitForSelector('[data-ix-panel]');
  ok(/Intersection grading/.test(await page.locator('[data-ix-panel] h2').innerText()), 'title is Intersection grading');
  await page.click('[data-ix-new]'); await wait();
  ok(await st((s) => s.featureGroups.length === 1 && s.featureGroups[0].ixg === true && !s.featureGroups[0].ix), 'New grading makes a feature group', await st((s) => s.featureGroups));
  if (!(await page.locator('[data-ix-long]').isVisible())) await page.click('[data-ix] > summary');
  ok((await page.locator('[data-ix-add] optgroup').evaluateAll((l) => l.map((o) => o.label))).join() === 'Feature lines', 'Add takes feature lines only');
  await page.click('[data-ix-long]'); await wait();
  await clickAt(await onLine('rt1', 0.5));
  await page.waitForSelector('[data-flt-panel="fl-long"]'); await shot('01-long-panel.png');
  const v = () => page.evaluate(() => ({ from: document.querySelector('#cv-fl-lo-from').value, to: document.querySelector('#cv-fl-lo-to').value, iv: document.querySelector('[data-fl-iv-on]').checked, ph: document.querySelector('[data-fl-iv]').placeholder }));
  const v0 = await v(); ok(v0.from === '0+00.00' && v0.iv && v0.ph === '10', 'stations, interval on, source value shown', v0);
  await page.click('[data-fl-lo-pick-from]'); await clickAt(await onLine('rt1', 0.25)); const v1 = await v(); ok(v1.from !== v0.from, 'Pick start station', v1);
  await page.click('[data-fl-lo-pick-to]'); await clickAt(await onLine('rt1', 0.75)); const v2 = await v(); ok(v2.to !== v0.to, 'Pick end station', v2);
  await page.fill('#cv-fl-lo-from', v0.from); await page.fill('#cv-fl-lo-to', v0.to);
  await page.fill('#cv-fl-lo-o0', '5'); await page.fill('#cv-fl-lo-o1', '5'); await page.click('[data-fl-long-go]'); await wait(500);
  ok(await st((s) => s.features.length === 2 && s.features[1].src.tool === 'long' && s.featureGroups[0].members.some((m) => m.id === s.features[1].id)), 'longitudinal along the curve return, joined to the grading', await st((s) => [s.features[1], s.featureGroups]));

  console.log('\nStepped offset on an offset alignment and an alignment');
  await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); await wait();
  await E(() => window.civilcraft.command('fl-offset')); await wait();
  await clickAt(await onLine('oa1', 0.53)); await clickAt(await onLine('a2', 0.2)); await page.keyboard.press('Enter'); await wait();
  await page.waitForSelector('[data-flt-panel="fl-offset"]'); await shot('02-offset-panel.png');
  await page.fill('#cv-fl-iv', '25'); await page.fill('#cv-fl-oamt', '0.5'); await page.click('[data-fl-offset-go]'); await wait(500);
  ok(await n() === 4 && await st((s) => s.features.slice(2).every((f) => f.src.tool === 'offset' && f.src.iv === 25)), 'two offsets, interval 25', await st((s) => s.features.slice(2).map((f) => [f.name, f.pts.length, f.src])));

  console.log('\nQuick drape element');
  await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); await wait();
  await E(() => window.civilcraft.command('fl-drape')); await wait(); await clickAt(await onLine('oa2', 0.15));
  await clickAt(await scr(560, -80), 'right'); await shot('03-drape-profile.png'); await clickAt(await scr(560, -80), 'right');
  ok(await n() === 5 && await st((s) => s.features[4].src.profile === 'source' && s.features[4].src.a === undefined && s.features[4].pts.length > 20), 'right, right: the whole offset alignment at its own profile', await st((s) => s.features[4]));
  await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); await wait();
  await E(() => window.civilcraft.command('fl-drape')); await wait(); await clickAt(await onLine('a1', 0.45)); await clickAt(await onLine('a1', 0.46)); await clickAt(await onLine('a1', 0.56)); await page.keyboard.press('Enter'); await wait(500);
  ok(await n() === 6 && await st((s) => Math.abs(s.features[5].src.b - s.features[5].src.a - 100) < 3), 'start and end clicks, Enter = source', await st((s) => s.features[5]?.src));
  await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); await wait();
  await fit({ minX: 660, maxX: 800, minY: 70, maxY: 170 });
  await E(() => window.civilcraft.command('fl-drape')); await wait(); await clickAt(await scr(730, 100)); await clickAt(await scr(730, 120), 'right'); await page.keyboard.press('d'); await wait(600);
  ok(await n() === 7 && await st((s) => s.features[6].closed === true && s.features[6].src.profile === 'fg'), 'closed shape, D = design grade', await st((s) => s.features[6]) );
  await fit();

  console.log('\nUpdate vertical');
  const z0 = await st((s) => s.features[5].pts.map((q) => [q.x, q.y, q.z]));
  await E(() => window.civilcraft.project.change('raise', (s) => { for (const q of s.alignments[0].pvis) q.z += 2; })); await wait();
  await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); await wait();
  await E(() => window.civilcraft.command('fl-update')); await wait(); await clickAt(await scr(z0[2][0], z0[2][1])); 
  await page.keyboard.press('Enter'); await wait(600);
  const z1 = await st((s) => s.features.map((f) => [f.name, f.pts[2]?.z]));
  const upd = await st((s) => s.features.filter((f) => f.src).map((f) => f.pts.map((q) => [q.x, q.y, q.z])));
  ok(upd.some((l) => l.length === z0.length && l.every((q, i) => Math.abs(q[0] - z0[i][0]) < 1e-9 && Math.abs(q[2] - z0[i][2] - 2) < 1e-6)), 'Update vertical: plan kept, +2 ft', [z0[2], z1]);

  console.log('\nProperties and feature groups');
  await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); await wait();
  await clickAt(await onLine('rt1', 0.5)); await wait(300);
  await E(() => window.civilcraft.command('feature-groups')); await page.waitForSelector('[data-fg-explorer]');
  if (!(await page.locator('[data-fg-template]').isVisible())) await page.click('[data-fg] > summary');
  ok(/Add a terrain template/.test(await page.locator('[data-fg-template]').innerText()), 'button in the feature group'); await shot('04-fg.png');
  await page.click('[data-fg-template]'); await wait(600);
  ok(await st((s) => s.terrainTemplates?.length === 1 && s.terrainTemplates[0].clip.kind === 'group'), 'it adds a terrain template on the group');
  ok(await st((s, p) => { const B = p.groupBuilt(s.featureGroups[0]); return !!B.surface; }), 'the grading has a surface', await st((s, p) => p.groupBuilt(s.featureGroups[0]).problems));
  await shot('05-end.png');


  console.log('\nThe other combinations, from the menu');
  await load(JSON.stringify(F)); await fit(); await E(() => window.civilcraft.command('select'));
  // Surface group > More > the command, as a person picks it
  const menu = async (label) => { const all = page.getByText('More', { exact: true }); for (let i = 0; i < await all.count(); i++) { if (!(await all.nth(i).isVisible())) continue; await all.nth(i).click(); await wait(200); const it = page.locator('[role="menuitem"]:visible').filter({ hasText: new RegExp('^\\s*' + label + '\\s*$') }); if (await it.count()) { await it.first().click(); await wait(); return true; } await page.keyboard.press('Escape'); await wait(150); } console.log('  dbg no menu item', label, await all.count()); return false; };
  ok(await menu('Quick drape element'), 'Surface More menu has Quick drape element'); await clickAt(await onLine('a1', 0.45)); await clickAt(await scr(560, -80), 'right'); await clickAt(await scr(560, -80), 'right');
  ok(await n() === 2 && await st((s) => s.features[1].src.id === 'a1'), 'drape of an alignment', await n());
  const esc = async () => { await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); await wait(); };
  await esc(); await E(() => window.civilcraft.command('fl-long')); await wait(); await clickAt(await onLine('oa1', 0.53)); await page.waitForSelector('[data-flt-panel="fl-long"]');
  await page.uncheck('[data-fl-iv-on]'); await page.click('[data-fl-long-go]'); await wait(500);
  ok(await n() === 3 && await st((s) => s.features[2].src.id === 'oa1' && !s.features[2].src.ivOn && s.features[2].pts.length === 2), 'longitudinal on an offset alignment, interval off', await st((s) => s.features[2]));
  await esc(); await E(() => window.civilcraft.command('fl-long')); await wait(); await clickAt(await onLine('a2', 0.15)); await page.waitForSelector('[data-flt-panel="fl-long"]'); await page.click('[data-fl-long-go]'); await wait(500);
  ok(await n() === 4 && await st((s) => s.features[3].src.id === 'a2' && s.features[3].pts.length > 30), 'longitudinal on an alignment, interval on and empty', await st((s) => s.features[3]?.pts.length));
  await esc(); await E(() => window.civilcraft.command('fl-offset')); await wait(); await clickAt(await onLine('rt1', 0.5)); await page.keyboard.press('Enter'); await page.waitForSelector('[data-flt-panel="fl-offset"]'); await page.fill('#cv-fl-oamt', '0.5'); await page.click('[data-fl-offset-go]'); await wait(500);
  ok(await n() === 5 && await st((s) => s.features[4].src.id === 'rt1'), 'stepped offset on a curve return', await n());
  await esc(); await fit({ minX: 660, maxX: 800, minY: 70, maxY: 170 }); await E(() => window.civilcraft.command('fl-offset')); await wait(); await clickAt(await scr(730, 100)); await page.keyboard.press('Enter'); await page.waitForSelector('[data-flt-panel="fl-offset"]'); await page.fill('#cv-fl-oamt', '0.5'); await page.click('[data-fl-offset-go]'); await wait(500);
  ok(await n() === 6 && await st((s) => s.features[5].closed && s.features[5].src.id === 'f700'), 'stepped offset on a closed feature line', await st((s) => s.features[5]));
  await esc(); await E(() => window.civilcraft.command('fl-drape')); await wait(); await clickAt(await scr(730, 100)); await clickAt(await scr(701, 100)); await clickAt(await scr(760, 120)); await page.keyboard.press('Enter'); await wait(500);
  ok(await n() === 7 && await st((s) => !s.features[6].closed && s.features[6].src.id === 'f700'), 'part of a closed feature line', await st((s) => s.features[6]));
  ok(await menu('Update vertical'), 'Surface More menu has Update vertical'); await shot('07-update.png');

  console.log('\nAn intersection corridor of before');
  const G = JSON.parse(FILE); G.offsetAlignments = F.offsetAlignments; G.curveReturns = F.curveReturns; G.featureGroups = [{ id: 'fg5', name: 'Old corridor', on: true, ix: true, members: [{ kind: 'offset', id: 'oa1' }, { kind: 'curve', id: 'rt1' }, { kind: 'offset', id: 'oa2' }], boundary: null }];
  await load(JSON.stringify(G));
  ok(await st((s, p) => s.featureGroups[0].ix === true && s.featureGroups[0].members.length === 3 && p.ixParts(s.featureGroups[0]).extra.length >= 3), 'it opens with its members');
  await E(() => window.civilcraft.command('intersection-corridors')); await page.waitForSelector('[data-ix-panel] [data-ix="fg5"]');
  if (!(await page.locator('[data-ix-long]').isVisible())) await page.click('[data-ix] > summary');
  ok((await page.locator('[data-ix-add] optgroup').evaluateAll((l) => l.map((o) => o.label))).includes('Alignments'), 'it still takes alignments'); await shot('06-old.png');

} catch (e) { if (!e.done) { fail++; console.log('  FAIL stopped: ' + e.message.slice(0, 600)); } } finally {
  const mine = problems.filter((p) => !/favicon/.test(p)); ok(!mine.length, 'no page errors', mine.slice(0, 6));
  await browser.close(); admin('down');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
