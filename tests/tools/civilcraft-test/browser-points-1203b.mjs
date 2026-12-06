#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-points-1203b.mjs — FX.801 (s-2347): the Geometry tab, the Pick buttons in a point's Properties, snapping while dragging a point, the point
 * edit buttons and the shortcuts, in headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag pt1203b). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-points-1203b.mjs
 * Shots in tmp/shots/zane-points/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/zane-points'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'pt1203b'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 100; x += 10) for (let y = 0; y <= 100; y += 10) points.push([String(n++), x, y, 100 + x / 10, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'pt1203b', units: 'ft', points, seq: 900,
  pads: [{ id: 'pd1', name: 'Pad A', pts: [[30, 30], [50, 30], [50, 50], [30, 50]].map(([x, y]) => ({ x, y, z: 105 })), z: 105, cut: 2, fill: 3 }],
  features: [{ id: 'f1', name: 'Ditch', pts: [{ x: 60, y: 60, z: 99 }, { x: 80, y: 85, z: 98 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 }] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const open = async () => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'pt.civilcraft.json'); }, FILE);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 121); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');
    await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  };
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const pt = (n) => E((n) => { const p = window.civilcraft.project.points.find((q) => q.n === n); return p ? { x: p.x, y: p.y, z: p.z } : null; }, n);
  const picked = () => E(() => window.civilcraft.picked);
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  const count = () => E(() => window.civilcraft.project.points.length);
  const clickAt = async (x, y, mod) => { const s = await at(x, y); if (mod) await page.keyboard.down(mod); await page.mouse.click(s.x, s.y); if (mod) await page.keyboard.up(mod); await page.waitForTimeout(250); };
  const say = () => E(() => document.querySelector('.cv-status [data-status], [data-status]')?.textContent || '');
  await open();

  console.log('\nThe Geometry tab (PRO-cad1 ribbon)');
  await E(() => window.ccShellWorkspace.set('pro-cad1')); await page.waitForTimeout(1500);
  const tabs = await page.$$eval('[data-ws-tab]', (bs) => bs.map((b) => b.textContent.trim()));
  console.log('   tabs: ' + tabs.join(' | '));
  ok(tabs.includes('Geometry'), 'a Geometry tab exists', tabs);
  ok(tabs.filter((x) => !/Landscape|Power/.test(x)).length === 7, 'seven tabs (six before + Geometry)', tabs);
  await page.click('[data-ws-tab]:has-text("Geometry")'); await page.waitForTimeout(400);
  const rib = await page.$$eval('.ws-ribbon [data-ws-command]', (bs) => bs.filter((b) => b.offsetParent).map((b) => b.dataset.wsCommand));
  for (const id of ['surface.design-point', 'surface.point-groups', 'design.alignment', 'design.profile', 'design.pvi-add', 'surface.sections', 'surface.free-section', 'surface.section-lines', 'export.landxml', 'gis.import', 'gis.export'])
    ok(rib.includes(id) || (await page.$('.ws-ribbon [data-ws-command="' + id + '"]')) !== null, 'Geometry has a button for ' + id);
  const groups = await page.$$eval('.ws-ribbon .ws-group-name, .ws-ribbon [data-ws-group] .ws-group-label, .ws-ribbon .ws-group-title', (g) => g.map((x) => x.textContent.trim()));
  console.log('   groups: ' + groups.join(' | '));
  await shot('01-geometry-tab.png');
  await page.click('[data-ws-tab]:has-text("Home")'); await page.waitForTimeout(300);
  ok((await page.$('.ws-ribbon [data-ws-command="design.alignment"]:visible')) === null, 'Home no longer carries Alignment');
  await shot('02-home-tab.png');
  await E(() => window.ccShellWorkspace.set('standard')); await page.waitForTimeout(1200);
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);

  console.log('\nPick buttons in a point\'s Properties');
  await clickAt(30, 20);
  const p0 = await pt('35');   // x=30? find the point under the click
  let sel = await picked(); ok(sel.length === 1, 'one point selected', sel);
  const n1 = sel[0];
  ok(await page.locator('[data-pt-pick="x"]').count() === 1 && await page.locator('[data-pt-pick="y"]').count() === 1 && await page.locator('[data-pt-pick="z"]').count() === 1, 'a Pick button beside Easting, Northing and Elevation');
  ok(await page.locator('[data-pt-pick="x"]').isVisible(), 'and they are visible');
  await page.locator('[data-pt-pick="x"]').hover(); await page.waitForTimeout(900);
  ok(await page.locator('.tooltip').count() > 0 && !(await page.locator('[data-pt-pick="x"]').getAttribute('title')), 'the tip is a Bootstrap tooltip, not a native title');
  await page.mouse.move(5, 5); await shot('03-point-props.png');
  // position: pad corner (50,50), snapped from 3 px away
  let s0 = await steps();
  await page.locator('[data-pt-pick="x"]').click(); await page.waitForTimeout(200);
  ok(await E(() => document.querySelector('.cv-over')?.classList.contains('is-picking')), 'the plan waits for a click');
  let c = await at(50, 50); await page.mouse.move(c.x + 3, c.y - 2); await page.waitForTimeout(150);
  ok(await E(() => window.civilcraft.snap?.kind) === 'corner', 'the snap marker shows a pad corner', await E(() => window.civilcraft.snap));
  await shot('04-pick-snap.png');
  await page.mouse.click(c.x + 3, c.y - 2); await page.waitForTimeout(300);
  let p = await pt(n1);
  ok(Math.abs(p.x - 50) < 1e-9 && Math.abs(p.y - 50) < 1e-9, 'Easting and Northing took the snapped corner (50, 50)', p);
  ok((await steps()) === s0 + 1, 'one undo step');
  // elevation from a feature-line vertex (z 99)
  s0 = await steps();
  await clickAt(50, 50);   // the moved point is under (50,50) with the pad corner; select it by its own place
  await E((n) => window.civilcraft.pick([n]), n1); await page.waitForTimeout(300);
  await page.locator('[data-pt-pick="z"]').click(); c = await at(60, 60);
  await page.mouse.click(c.x + 2, c.y + 2); await page.waitForTimeout(300);
  p = await pt(n1); ok(Math.abs(p.z - 99) < 1e-9, 'Elevation took the snapped vertex z = 99', p);
  ok((await steps()) === s0 + 1, 'one undo step');
  ok(/vertex/.test(await E(() => document.body.innerText.match(/Elevation [\d.,]+ taken from[^.]*\./)?.[0] || '')), 'the hint line says where the elevation came from');
  // elevation from the surface (no snap: Alt)
  await E((n) => window.civilcraft.pick([n]), n1); await page.waitForTimeout(300);
  await page.locator('[data-pt-pick="z"]').click(); c = await at(35, 75);   // between points (30,70) z 103, (40,70) z 104: ground there is about 103.5
  await page.keyboard.down('Alt'); await page.mouse.click(c.x, c.y); await page.keyboard.up('Alt'); await page.waitForTimeout(300);
  p = await pt(n1); ok(p.z > 103 && p.z < 104, 'with snapping off the Elevation Pick reads the surface (about 103.5)', p);
  // undo each
  await E(() => window.civilcraft.command('undo')); await E(() => window.civilcraft.command('undo')); await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  p = await pt(n1); ok(Math.abs(p.x - 30) < 1e-9 && Math.abs(p.y - 20) < 1e-9 && Math.abs(p.z - 103) < 1e-9, 'three undos put the point back (30, 20, 103)', p);
  // Esc cancels a pick
  await E((n) => window.civilcraft.pick([n]), n1); await page.waitForTimeout(300);
  await page.locator('[data-pt-pick="y"]').click(); await page.waitForTimeout(100); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok(!(await E(() => document.querySelector('.cv-over')?.classList.contains('is-picking'))), 'Esc cancels the pick');

  console.log('\nSnapping while dragging a point');
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(300);
  await E((n) => window.civilcraft.pick([n]), n1); await page.waitForTimeout(300);
  s0 = await steps();
  let a = await at(30, 20), b = await at(30, 30);   // pad corner (30,30)
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, a.y - 20, { steps: 5 }); await page.mouse.move(b.x + 3, b.y + 2, { steps: 5 }); await page.waitForTimeout(150);
  ok(await E(() => window.civilcraft.snap?.kind) === 'corner', 'while dragging the snap marker shows the pad corner', await E(() => window.civilcraft.snap));
  await shot('05-drag-snap.png');
  await page.mouse.up(); await page.waitForTimeout(300);
  p = await pt(n1); ok(Math.abs(p.x - 30) < 1e-9 && Math.abs(p.y - 30) < 1e-9, 'the point landed on the corner (30, 30)', p);
  ok((await steps()) === s0 + 1, 'the drag is one undo step');
  // snap to another survey point, never to itself
  await E((n) => window.civilcraft.pick([n]), n1); await page.waitForTimeout(300);
  a = await at(30, 30); b = await at(40, 40);   // survey point at (40,40)
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 8, a.y - 8, { steps: 4 }); await page.mouse.move(b.x - 3, b.y + 3, { steps: 6 }); await page.waitForTimeout(150);
  const sn = await E(() => window.civilcraft.snap);
  ok(sn && sn.kind === 'point' && sn.label !== n1 && Math.abs(sn.x - 40) < 1e-9, 'it snaps to the survey point at (40, 40), not to itself', sn);
  await page.mouse.up(); await page.waitForTimeout(300);
  p = await pt(n1); ok(Math.abs(p.x - 40) < 1e-9 && Math.abs(p.y - 40) < 1e-9, 'landed on (40, 40)', p);
  // Alt = free
  await E((n) => window.civilcraft.pick([n]), n1); await page.waitForTimeout(300);
  a = await at(40, 40);
  await page.keyboard.down('Alt'); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 40, a.y + 40, { steps: 5 }); await page.mouse.move(a.x + 61, a.y + 64, { steps: 5 });
  ok(await E(() => window.civilcraft.snap) === null, 'Alt turns the snap off while dragging');
  await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(300);
  await E(() => { for (let i = 0; i < 6; i++) window.civilcraft.command('undo'); }); await page.waitForTimeout(300);
  await open();

  console.log('\nThe edit buttons');
  await clickAt(10, 10);
  ok(await page.locator('.cv-pt-tools [data-pt-tool]').count() === 7, 'seven buttons in the row');
  await shot('06-point-tools.png');
  await page.locator('[data-pt-tool="add"]').click(); await page.waitForTimeout(200);
  ok(await page.locator('[data-pt-tool="add"]').getAttribute('aria-pressed') === 'true', 'Add points is shown as on');
  await clickAt(20, 20); await clickAt(30, 30);
  ok((await picked()).length === 3, 'with Add on, plain clicks add points (3 selected)', await picked());
  await page.locator('[data-pt-tool="remove"]').click(); await page.waitForTimeout(200);
  await clickAt(20, 20);
  ok((await picked()).length === 2, 'with Remove on, a plain click takes one out (2 left)', await picked());
  await page.locator('[data-pt-tool="box"]').click(); await page.waitForTimeout(200);
  let b1 = await at(55, 55), b2 = await at(75, 75);
  await page.mouse.move(b1.x, b1.y); await page.mouse.down(); await page.mouse.move(b2.x, b2.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
  ok((await picked()).length === 2 + 4, 'with Box on, a plain drag adds the 4 points in the box (6 selected)', await picked());
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(await E(() => document.querySelector('[data-pt-tool="box"]')?.getAttribute('aria-pressed')) === 'false' && (await picked()).length === 6, 'Esc turns the mode off first and keeps the selection');
  await shot('07-after-box.png');
  await E(() => localStorage.removeItem('civilcraft.clipboard'));
  await page.locator('[data-pt-tool="copy"]').click(); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.clip()?.points?.length) === 6, 'Copy copies the 6');
  const n0 = await count();
  await page.locator('[data-pt-tool="duplicate"]').click(); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.tool) === 'paste', 'Duplicate starts placing the copies');
  const dc = await at(90, 90); await page.mouse.move(dc.x, dc.y); await page.waitForTimeout(150);
  await page.mouse.click(dc.x, dc.y); await page.waitForTimeout(400);
  ok((await count()) === n0 + 6, 'a click places them: 6 more points', await count());
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  ok((await count()) === n0, 'one undo takes the 6 copies out');
  await E((n) => window.civilcraft.pick(n), ['1', '2', '3']); await page.waitForTimeout(300);
  await page.locator('[data-pt-tool="delete"]').click(); await page.waitForTimeout(300);
  ok((await count()) === n0 - 3 && (await picked()).length === 0, 'Delete removes the selected points');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  await E(() => window.civilcraft.pick(['5', '6'])); await page.waitForTimeout(300);
  await page.locator('[data-pt-tool="none"]').click(); await page.waitForTimeout(300);
  ok((await picked()).length === 0, 'Select none clears the selection');
  await page.locator('.cv-pt-tools').count();

  console.log('\nThe shortcuts');
  await clickAt(10, 10); await clickAt(20, 20, 'Shift');
  ok((await picked()).length === 2, 'Shift+click adds a point', await picked());
  await clickAt(20, 20, 'Shift');
  ok((await picked()).length === 1, 'Shift+click on a selected point removes it', await picked());
  b1 = await at(65, 5); b2 = await at(85, 25);
  await page.keyboard.down('Shift'); await page.mouse.move(b1.x, b1.y); await page.mouse.down(); await page.mouse.move(b2.x, b2.y, { steps: 6 }); await page.mouse.up(); await page.keyboard.up('Shift'); await page.waitForTimeout(300);
  ok((await picked()).length === 1 + 4, 'Shift+drag a box adds the points in it', await picked());
  await page.keyboard.press('Control+c'); await page.waitForTimeout(500);
  ok(await E(() => window.civilcraft.clip()?.points?.length) === 5, 'Ctrl+C copies');
  const n2 = await count();
  await page.keyboard.press('Delete'); await page.waitForTimeout(300);
  ok((await count()) === n2 - 5, 'Delete deletes them');
  await E(() => window.civilcraft.command('undo')); await clickAt(10, 10);
  await page.keyboard.press('Backspace'); await page.waitForTimeout(300);
  ok((await count()) === n2 - 1, 'Backspace (the Mac delete key) deletes the selected point too');
  await E(() => window.civilcraft.command('undo')); await clickAt(10, 10);
  // focus left in a Properties box: the keys wait (typing), the buttons do not
  await page.locator('#cv-pt-d, [data-pg-id="d"] input').first().focus();
  await page.locator('[data-pt-tool="delete"]').click(); await page.waitForTimeout(300);
  ok((await count()) === n2 - 1, 'the Delete button works even with the cursor in a Properties box');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(200);

  console.log('\nSnaps in the other tools');
  await open();
  await E(() => window.civilcraft.setTool('pad')); await page.waitForTimeout(200);
  c = await at(50, 50); await page.mouse.move(c.x + 3, c.y + 2); await page.waitForTimeout(150);
  ok(await E(() => window.civilcraft.snap?.kind) === 'corner', 'Pad tool snaps (as before)');
  await E(() => window.civilcraft.setTool('select')); await E(() => window.civilcraft.landscape.setActive?.(true)).catch(() => {});
  await E(() => window.civilcraft.command('select')); await page.waitForTimeout(200);
  // the Landscape plant tool had no snap before
  const wsel = await page.$('[data-ls-workspace]');
  if (wsel) { await wsel.selectOption('landscape'); await page.waitForTimeout(500); await E(() => window.civilcraft.setTool('ls-plant')); await page.waitForTimeout(300);
    c = await at(50, 50); await page.mouse.move(c.x + 3, c.y + 2); await page.waitForTimeout(150);
    ok(await E(() => window.civilcraft.tool) === 'ls-plant' && await E(() => window.civilcraft.snap?.kind) === 'corner', 'the Landscape Plant tool snaps now', await E(() => [window.civilcraft.tool, window.civilcraft.snap])); await shot('08-plant-snap.png'); }
  await E(() => window.civilcraft.setTool('select'));
  await E(() => window.civilcraft.setTool('breakline')); c = await at(50, 50); await page.mouse.move(c.x + 3, c.y + 2); await page.waitForTimeout(150);
  ok(await E(() => window.civilcraft.snap) === null, 'Breakline still joins survey points only (no snap marker)');
  ok(problems.filter((x) => !/favicon|Failed to load resource/.test(x)).length === 0, 'no console errors', problems.slice(0, 4));
} finally { await browser.close(); admin('down'); }
console.log(`\nbrowser-points-1203b: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
