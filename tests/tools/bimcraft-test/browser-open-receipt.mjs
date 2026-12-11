#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-open-receipt.mjs — 0.14 MW.123 in the lab: the opening receipt.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-open-receipt.mjs [--shots <dir>]
 * Run as root (a session minted for its own test admin). Headless, real clicks. Revit's Duplex sample: the receipt shows by itself, the wall
 * groups add up to the walls in the tree and the opening groups to the file's openings; "Fixed shape" selects those walls; File › Opening
 * receipt shows the same numbers; CSV. Then a new BimCraft model with a wall and a door, saved and reopened (no receipt by itself), and the
 * fixture with a loose opening and a door in no opening.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const FILE = path.join(REPO, '..', 'testfiles/samples/Ifc2x3_Duplex_Architecture.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
if (!fs.existsSync(FILE)) { console.log('skip: ' + FILE + ' is not here'); process.exit(0); }
const src = fs.readFileSync(FILE, 'utf8');
const inFile = (...c) => c.reduce((s, x) => s + (src.match(new RegExp('=\\s*' + x + '\\(', 'g')) || []).length, 0);

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw123'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const status = () => page.textContent('[data-status]');
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const opened = () => page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 240000 });
const shown = () => page.isVisible('[data-rcpt]');
const n = async (id) => Number(await page.textContent(`[data-rcpt-n="${id}"]`));
const numbers = () => page.$$eval('[data-rcpt-n]', (b) => Object.fromEntries(b.map((x) => [x.dataset.rcptN, Number(x.textContent)])));
const selected = () => page.evaluate(() => [...document.querySelectorAll('canvas')].find((c) => c.viewer)?.viewer.selection.size ?? -1);
const download = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };
const openFile = async (f) => { await page.setInputFiles('[data-file]', f); };

const t0 = Date.now();
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 });

  console.log('== 1. a sample from another program: the receipt appears');
  await openFile(FILE);
  await opened();
  await page.waitForSelector('[data-rcpt]:not([hidden])', { timeout: 30000 });
  const first = await numbers();
  console.log('  (' + JSON.stringify(first) + ')');
  const walls = inFile('IFCWALL', 'IFCWALLSTANDARDCASE'), openings = inFile('IFCOPENINGELEMENT');
  ok(first['walls.all'] === walls && first['walls.editable'] + first['walls.shape'] + first['walls.noShape'] === walls, 'wall groups add up to ' + walls, first);
  const treeWalls = await page.evaluate(() => { const T = window.bimcraftTree().tree; let k = 0; const seen = new Set(); const walk = (x) => { if (!x) return; if (x.kind === 'element' && /^IfcWall/.test(x.cls || '') && !seen.has(x.key)) { seen.add(x.key); k++; } for (const c of x.kids || []) walk(c); }; walk(T.root); walk(T.loose); return k; });
  ok(treeWalls === walls, 'the tree holds the same number of walls', treeWalls);
  ok(first['openings.all'] === openings && first['openings.filled'] + first['openings.empty'] + first['openings.orphan'] + first['openings.hostNotWall'] === openings, 'opening groups add up to ' + openings, first);
  ok(first['doors.all'] === inFile('IFCDOOR') && first['windows.all'] === inFile('IFCWINDOW'), 'doors and windows as the file has them');
  await page.waitForTimeout(600);
  const clear = await page.evaluate(() => { const p = document.querySelector('[data-rcpt]').getBoundingClientRect(), t = Math.max(...[...document.querySelectorAll('[data-toolbar], [data-modelbar]')].map((x) => x.getBoundingClientRect()).filter((x) => x.height).map((x) => x.bottom)); return [p.top, t, p.bottom, innerHeight]; });
  ok(clear[0] >= clear[1] && clear[2] <= clear[3], 'the panel sits under the toolbars, inside the window', clear);
  await shot('mw123-1-receipt');

  console.log('== 2. click "Fixed shape"');
  await page.click('[data-rcpt-n="walls.shape"]');
  await page.waitForTimeout(800);
  ok(await selected() === first['walls.shape'], 'that many walls are selected in the view', [await selected(), first['walls.shape']]);
  ok((await status()).endsWith('Walls: ' + first['walls.shape']), 'the status says the same number', await status());
  ok(await page.getAttribute('[data-pick-count]', 'data-pick-count') === String(first['walls.shape']), 'Properties counts them too');
  const inTree = await page.evaluate(() => document.querySelectorAll('[data-tree] [aria-selected="true"], [data-tree] .is-selected, [data-tree] .is-picked').length);
  ok(inTree > 0, 'the tree marks selected rows (' + inTree + ' shown)');
  ok(await page.locator('[data-rcpt-list] li').count() > 0, 'the first of them are named under the row');
  const del = await page.evaluate(() => document.querySelector('[data-edit-menu] [data-act="delete"]')?.getAttribute('aria-disabled'));
  ok(del === 'false', 'Delete is offered for them', del);
  await shot('mw123-2-fixed-shape');
  await page.click('[data-rcpt-n="openings.filled"]');
  await page.waitForTimeout(600);
  ok(await selected() > 0 && /Doors and windows selected in them: \d+/.test(await status()), 'filled openings select their doors and windows', await status());
  await page.click('[data-rcpt-n="openings.hostNotWall"]');
  await page.waitForTimeout(600);
  ok(await selected() > 0 && /Elements they cut, selected: \d+/.test(await status()), 'openings in a floor or roof select what they cut', await status());

  console.log('== 3. close, then File › Opening receipt');
  await page.click('[data-rcpt-close]');
  ok(!(await shown()), 'closed');
  await page.click('[data-receipt-open]');
  ok(await shown() && JSON.stringify(await numbers()) === JSON.stringify(first), 'the button under the tree shows the same numbers');
  await page.click('[data-rcpt-close]');
  await page.evaluate(() => localStorage.setItem('bimcraft.input', '{"style":"home"}'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 });
  await openFile(FILE);
  await opened();
  await page.waitForSelector('[data-rcpt]:not([hidden])', { timeout: 30000 });
  await page.click('[data-rcpt-close]');
  await page.click('[data-input-bar] summary:text("File")');
  await page.click('[data-input-bar] [role="menuitem"][data-cmd="file.receipt"]');
  ok(await shown() && JSON.stringify(await numbers()) === JSON.stringify(first), 'File › Opening receipt (menu bar layout) shows the same numbers');
  await shot('mw123-3-file-menu');

  console.log('== 6. Save as CSV and as text');
  const csv = await download('[data-rcpt-csv]');
  const rows = csv.text.replace(/^﻿/, '').trim().split('\r\n');
  const want = first['walls.all'] + first['openings.all'] + first['doors.all'] + first['windows.all'];
  ok(/-receipt\.csv$/.test(csv.name) && rows[0] === 'Id,GlobalId,Name,Kind,Group' && rows.length === want + 1, 'CSV: one line per element (' + (rows.length - 1) + ' of ' + want + ')', [csv.name, rows[0]]);
  ok(/^#\d+,.+,Wall,Fixed shape$/.test(rows[1]), 'a line has id, name, kind and group', rows[1]);
  const txt = await download('[data-rcpt-text]');
  ok(/-receipt\.txt$/.test(txt.name) && txt.text.includes('Walls: ' + walls) && txt.text.includes('Openings: ' + openings), 'text: the counts');

  console.log('== 4. a BimCraft model with a wall and a door, saved and reopened');
  await page.evaluate(() => localStorage.removeItem('bimcraft.input'));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Receipt'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.waitForTimeout(1200);
  ok(!(await shown()), 'a new building: no receipt by itself');
  const E = '/assets/apps/bimcraft/dev/';
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{ a: [0, 0], b: [5000, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.placeOpening({ wall: A.S.data.walls[0].guid, typeKey: 'door-single', offset: 2500, width: 900, height: 2100, sill: 0, face: 'left' }), { label: 'Door', verb: 'Placed' });
  }, E);
  await settled();
  const saved = await download('[data-save]');
  await openFile({ name: 'receipt-own.ifc', mimeType: 'application/x-step', buffer: Buffer.from(saved.text) });
  await opened();
  await page.waitForTimeout(1500);
  ok(!(await shown()), 'reopened: no receipt by itself');
  await page.click('[data-receipt-open]');
  ok(await n('walls.all') === 1 && await n('walls.editable') === 1, 'File › Opening receipt: 1 wall, editable', await numbers());
  ok(await n('openings.all') === 1 && await n('openings.filled') === 1, '1 opening filled');
  await shot('mw123-4-own');

  console.log('== 5. the fixture: an opening that cuts nothing, a door in no opening');
  await openFile({ name: 'receipt-loose.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ loose: true })) });
  await page.waitForFunction(() => /receipt-loose\.ifc/.test(document.querySelector('[data-rcpt]:not([hidden])')?.textContent || ''), null, { timeout: 120000 });
  ok(await n('openings.orphan') === 1 && await n('doors.unhosted') === 1, '1 belongs to no wall, 1 door in no opening', await numbers());
  const row = await page.textContent('[data-rcpt-row="openings.orphan"]');
  ok(/Belong to no wall/.test(row) && /In no opening/.test(await page.textContent('[data-rcpt-row="doors.unhosted"]')), 'said in those words', row);
  await page.click('[data-rcpt-n="openings.orphan"]');
  await page.waitForTimeout(600);
  ok(await selected() === 0 && /nothing to select/.test(await status()) && /Opening loose/.test(await page.textContent('[data-rcpt-list]')), 'the loose opening is named, nothing is selected', await status());
  await page.click('[data-rcpt-n="doors.unhosted"]');
  await page.waitForTimeout(600);
  ok(await selected() === 1, 'the door in no opening is selected');
  await shot('mw123-5-loose');
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForTimeout(600);
  const box = await page.evaluate(() => { const r = document.querySelector('[data-rcpt]').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]; });
  ok(box[0] >= 0 && box[1] >= 0 && box[2] <= box[4] && box[3] <= box[5], 'on a narrow screen the panel stays inside the window', box);
  ok(!problems.length, 'no console errors', problems.slice(0, 4));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('zz-error');
  if (problems.length) console.log('  console: ' + problems.slice(0, 6).join('\n  '));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimmw123']); } catch (e) { /* none */ }
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(fail ? 1 : 0);
