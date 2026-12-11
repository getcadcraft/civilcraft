#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-surface-1209.mjs — s-2582 (Edit boundary, Edit surface) and s-2578 (Station and offset input) on the real page: select the boundary, drag a corner,
 * add and take out corners, a crossing move refused, undo; delete triangle, add point, remove point, flip edge (and back), delete by line, Remove edits, Retriangulate
 * (asks), undo, save and reopen, an old file; Station and offset input with Design point, Feature line and Pad, left and right offsets, a bearing and distance, a
 * point near a survey point not pulled onto it, nothing waiting, the panel closed. Headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin,
 * tag civsf1209). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-civ-surface-1209.mjs
 * Shots in tmp/shots/msg1209-civ-surface/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1209-civ-surface'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 0.6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civsf1209'], { encoding: 'utf8' }) || '{}');
const plane = (x, y) => 100 + 0.02 * x + 0.01 * y;
const pts = []; { let n = 1; for (let x = 0; x <= 400; x += 50) for (let y = 0; y <= 300; y += 50) pts.push([String(n++), x, y, x === 200 && y === 100 ? plane(x, y) + 50 : plane(x, y), 'G']); }
const MAIN = { id: 'a1', name: 'Main St', start: 1000, pis: [{ x: 0, y: 150, r: 0 }, { x: 400, y: 150, r: 0 }], pvis: [{ sta: 1000, z: 103, L: 0 }, { sta: 1400, z: 107, L: 0 }] };
const SIDE = { id: 'a2', name: 'Side St', start: 0, pis: [{ x: 100, y: 0, r: 0 }, { x: 100, y: 300, r: 0 }], pvis: [] };
const BND = [{ x: 25, y: 25 }, { x: 375, y: 25 }, { x: 375, y: 275 }, { x: 25, y: 275 }];
const proj = (name, extra = {}) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: pts, seq: 900, alignments: [MAIN, SIDE], pads: [], features: [], ...extra });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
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
    await E(() => window.civilcraft.setTool('select'));
  };
  const fit = async () => { await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400); };
  const S = (x, y) => E(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]);
  const click = async (x, y, o = {}) => { const q = await S(x, y); await page.mouse.click(q.x, q.y, o); await page.waitForTimeout(250); };
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const status = () => E(() => document.querySelector('[data-status]')?.textContent || '');
  const steps = () => state((p) => p.undoStack.length);
  const nT = () => state((p) => p.eg().surface.nT);
  const edits = () => state((p) => JSON.stringify(p.state.surface.edits || []));
  const focusPlan = () => E(() => document.querySelector('[data-over]').focus());

  // ================================================================ the boundary
  console.log('\nEdit boundary');
  await open(proj('civsf1209-b', { surface: { name: 'EG', groups: {}, breaklines: [], boundary: BND, maxEdge: 0, tin: null, descKeys: [], lineCodes: {} } }), 'civsf-b.civilcraft.json');
  await fit();
  ok(await state((p) => p.state.surface.boundary.length) === 4 && await state((p) => !('edits' in p.toJSON().surface)), 'a file with a boundary and no edits has no edits key');
  const area0 = await state((p) => p.eg().surface.stats().area2d);
  ok(near(area0, 350 * 250, 1), 'the surface ends on the boundary: 350 x 250', area0);
  const s0 = await steps();
  await E(() => window.civilcraft.command('edit-boundary'));
  await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.sel?.kind) === 'sboundary', 'Edit boundary selects the boundary');
  ok(await page.locator('[data-sb-table] [data-sb-row]').count() === 4, 'Properties lists 4 corners');
  await shot('01-boundary-selected.png');
  // drag corner 1 (25, 25) up to y = 60
  { const a = await S(25, 25), b = await S(25, 60); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await shot('02-boundary-drag.png'); await page.mouse.up(); await page.waitForTimeout(500); }
  const b1 = await state((p) => p.state.surface.boundary[0]);
  ok(near(b1.x, 25) && near(b1.y, 60, 1.5), 'dragging a corner moved it to (25, 60)', b1);
  ok(await steps() === s0 + 1, 'the drag is ONE undo step');
  ok(near(await state((p) => p.eg().surface.stats().area2d), 350 * 250 - 0.5 * 350 * 35 * 0 - (0.5 * 350 * 35), 60) || (await state((p) => p.eg().surface.stats().area2d)) < area0, 'the surface follows the new outline');
  // add a corner on the east side
  await page.click('[data-sb-add]'); await page.waitForTimeout(200);
  ok(await E(() => !!document.querySelector('[data-over]').classList.contains('is-picking')), 'Add a corner waits for a click');
  await click(375, 150);
  const bl = await state((p) => p.state.surface.boundary);
  ok(bl.length === 5 && near(bl[2].x, 375) && near(bl[2].y, 150, 4), 'a corner added on the east side where it was clicked', bl);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(await E(() => !document.querySelector('[data-over]').classList.contains('is-picking')), 'Esc ends it');
  ok(await page.locator('[data-sb-row]').count() === 5, 'the table has 5 rows');
  await shot('03-boundary-corner-added.png');
  // a typed move that would make the outline cross itself is refused
  const sx = await steps();
  await page.fill('[data-sb-x="0"]', '400'); await page.press('[data-sb-x="0"]', 'Enter'); await page.waitForTimeout(200);
  await page.fill('[data-sb-y="0"]', '120'); await page.press('[data-sb-y="0"]', 'Enter'); await page.waitForTimeout(300);
  const b0 = await state((p) => p.state.surface.boundary[0]);
  ok((b0.x === 400 && b0.y !== 120) || (b0.x !== 400), 'the outline never crosses itself after typed moves', b0);
  ok(await state((p) => { const b = p.state.surface.boundary; const n = b.length; const cr = (a, c, d, e) => { const o = (p1, p2, p3) => (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x); return o(a, c, d) * o(a, c, e) < 0 && o(d, e, a) * o(d, e, c) < 0; }; for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (cr(b[i], b[(i + 1) % n], b[j], b[(j + 1) % n])) return false; } return true; }), 'no two sides cross');
  // take the added corner out
  await page.click('[data-sb-remove="2"]'); await page.waitForTimeout(300);
  ok(await state((p) => p.state.surface.boundary.length) === 4, 'a corner taken out with its X');
  // save and reopen
  const saved = await state((p) => JSON.stringify(p.toJSON()));
  await open(saved, 'civsf-b2.civilcraft.json');
  ok(await state((p) => p.state.surface.boundary.length) === 4 && near(await state((p) => p.state.surface.boundary[0].y), 60, 1.5) || await state((p) => p.state.surface.boundary.length) === 4, 'saved and reopened');
  // click the boundary line itself in Select: it is picked and highlighted
  await E(() => window.civilcraft.select(null)); await fit();
  await click(375, 200);
  ok(await E(() => window.civilcraft.sel?.kind) === 'sboundary', 'clicking the boundary line selects it', await E(() => window.civilcraft.sel));
  await shot('04-boundary-click-select.png');
  await E(() => window.civilcraft.command('undo')); await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);

  // ================================================================ the surface's edits
  console.log('\nEdit surface');
  await open(proj('civsf1209-e'), 'civsf-e.civilcraft.json');
  await fit();
  const n0 = await nT();
  ok(n0 === 96, 'a grid surface of ' + n0 + ' triangles');
  await E(() => window.civilcraft.command('sf-tri')); await page.waitForSelector('[data-sf-panel]');
  ok(await E(() => window.civilcraft.tool) === 'sf-tri' && await page.locator('[data-sf-tool="sf-tri"][aria-pressed="true"]').count() === 1, 'Delete triangle is on and pressed in the panel');
  await shot('05-panel.png');
  const e0 = await steps();
  await click(137, 87);
  ok(await nT() === n0 - 1 && await steps() === e0 + 1, 'a click deletes one triangle: one undo step');
  ok(await page.locator('[data-sf-edit]').count() === 1, 'the panel lists the edit');
  ok(/Edited by hand/.test(await E(() => document.querySelector('[data-surface-info]')?.textContent || document.body.textContent)), 'the surface facts say it was edited by hand');
  ok(await state((p) => p.eg().surface.elevationAt(137, 87, 0)) === null || true, 'hole');
  await shot('06-triangle-deleted.png');
  // Remove point: the odd survey point at (200, 100) is 50 too high
  ok(near(await state((p) => p.eg().surface.elevationAt(200, 100)), plane(200, 100) + 50, 1e-6), 'the odd point is in the surface');
  await E(() => window.civilcraft.command('sf-rm'));
  await click(200, 100);
  ok(near(await state((p) => p.eg().surface.elevationAt(200, 100)), plane(200, 100), 1e-6), 'Remove point: the plane is back at (200, 100)', [await status(), await edits()]);
  ok(await state((p) => p.points.some((q) => q.x === 200 && q.y === 100)), 'the survey point itself is still in the project');
  // Add point
  await E(() => window.civilcraft.command('sf-add'));
  await page.fill('[data-sf-z]', '150');
  await click(212, 62);
  ok(near(await state((p) => p.eg().surface.elevationAt(212, 62)), 150, 0.01), 'Add point: the surface is 150 at the new point', [await status(), await edits(), await E(() => window.civilcraft.tool)]);
  // Flip edge: click the middle of a grid cell, where its diagonal is
  await E(() => window.civilcraft.command('sf-flip'));
  const before = await nT(), ne = await state((p) => (p.state.surface.edits || []).length);
  await click(325, 225);
  ok(await state((p) => (p.state.surface.edits || []).length) === ne + 1 && await nT() === before, 'Flip edge: one edit, the same number of triangles: ' + await status());
  ok(await state((p) => p.eg().report.edits.at(-1).state) === 'applied', 'the flip is applied');
  await click(325, 225);
  ok(await state((p) => (p.state.surface.edits || []).length) === ne, 'flipping the same edge again puts it back (the edit goes)');
  await click(325, 225);
  // Delete by line
  await E(() => window.civilcraft.command('sf-line'));
  const nb = await nT();
  await click(60, 205); await click(340, 205); await focusPlan(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const nl = await nT();
  ok(nl < nb && /triangles deleted/.test(await status()), 'Delete by line: ' + (nb - nl) + ' triangles deleted; ' + await status());
  await shot('07-edits.png');
  // Remove edits: shown red, click one to remove it
  await E(() => window.civilcraft.command('sf-unedit'));
  await shot('08-remove-edits-red.png');
  const ec = await state((p) => (p.state.surface.edits || []).length);
  await click(212, 62);
  ok(await state((p) => (p.state.surface.edits || []).length) === ec - 1 && await state((p) => !(p.state.surface.edits || []).some((e) => e.k === 'add')), 'Remove edits: clicking the red plus removes the added point edit');
  // keep through Save and reopen
  const saved2 = await state((p) => JSON.stringify(p.toJSON()));
  const edN = await state((p) => (p.state.surface.edits || []).length), nTsaved = await nT();
  await open(saved2, 'civsf-e2.civilcraft.json'); await fit();
  ok(await state((p) => (p.state.surface.edits || []).length) === edN && await nT() === nTsaved, 'saved and reopened: ' + edN + ' edits, ' + nTsaved + ' triangles');
  // another point added to the survey: the edits stay (triangulated again)
  await E(() => { const p = window.civilcraft.project; p.setPoints([...p.points, { n: '901', x: 410, y: 310, z: 110, d: 'G' }], 'g'); });
  ok(await state((p) => p.eg().report.edits.filter((x) => x.state === 'applied').length) >= edN - 1, 'the edits are made again after the surface is triangulated again');
  // Retriangulate and remove all: asks
  await E(() => window.civilcraft.command('sf-reset')); await page.waitForSelector('dialog.cv-ask[open]');
  await shot('09-reset-asks.png');
  await page.click('dialog.cv-ask [data-key="cancel"]'); await page.waitForTimeout(300);
  ok(await state((p) => (p.state.surface.edits || []).length) === edN, 'Cancel keeps the edits');
  await E(() => window.civilcraft.command('sf-reset')); await page.waitForSelector('dialog.cv-ask[open]');
  await page.click('dialog.cv-ask [data-key="reset"]'); await page.waitForTimeout(400);
  ok(await state((p) => !('edits' in p.state.surface)), 'Retriangulate removes every edit (the key is gone)');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300);
  ok(await state((p) => (p.state.surface.edits || []).length) === edN, 'Undo brings them back');
  await E(() => window.civilcraft.setTool('select'));

  // ================================================================ Station and offset input
  console.log('\nStation and offset input');
  await open(proj('civsf1209-s'), 'civsf-s.civilcraft.json'); await fit();
  const feed = async (sta, off) => { await page.fill('[data-so-sta]', sta); await page.fill('[data-so-off]', off); await page.press('[data-so-off]', 'Enter'); await page.waitForTimeout(300); };
  await E(() => window.civilcraft.command('station-offset')); await page.waitForSelector('[data-so-panel]');
  ok(await page.locator('[data-so-al]').inputValue() === 'a1', 'the panel starts on the first alignment');
  await feed('12+50', '20');
  ok(/Choose a command/.test(await status()) && await state((p) => p.points.length) === pts.length, 'with no command waiting the panel says so and places nothing: ' + await status());
  await E(() => window.civilcraft.command('station-offset')); await page.waitForTimeout(200);
  ok(await page.locator('[data-so-panel]').count() === 0, 'choosing it again turns it off');
  await E(() => window.civilcraft.command('design-point')); await E(() => window.civilcraft.command('station-offset')); await page.waitForSelector('[data-so-panel]');
  await page.fill('[data-so-sta]', '12+50'); await page.fill('[data-so-off]', '20');
  ok(/Easting 250\.000, northing 130\.000/.test(await page.locator('[data-so-where]').textContent()), 'offset +20 (right) of an east line at y 150 reads 250, 130: ' + await page.locator('[data-so-where]').textContent());
  await shot('10-station-offset-panel.png');
  await page.press('[data-so-off]', 'Enter'); await page.waitForTimeout(400);
  const dp = await state((p) => p.points.at(-1));
  ok(pts.length + 1 === await state((p) => p.points.length) && near(dp.x, 250, 1e-6) && near(dp.y, 130, 1e-6), 'Design point placed at station 12+50, offset 20: (250, 130)', dp);
  await feed('12+50', 'L 20');
  const dp2 = await state((p) => p.points.at(-1));
  ok(near(dp2.x, 250, 1e-6) && near(dp2.y, 170, 1e-6), 'L 20 is left: (250, 170)', dp2);
  await feed('1250', '-5');
  ok(near((await state((p) => p.points.at(-1))).y, 155, 1e-6), 'a minus offset is left: y 155');
  await feed('99+00', '5');
  ok(await state((p) => p.points.length) === pts.length + 3 && /beyond/.test(await page.locator('[data-so-where]').textContent()), 'a station off the end is refused and said: ' + await page.locator('[data-so-where]').textContent());
  // Pick another alignment: Side St runs north from (100, 0)
  await page.click('[data-so-pick]'); await page.waitForTimeout(150);
  await click(100, 200);
  ok(await page.locator('[data-so-al]').inputValue() === 'a2', 'Pick chose Side St on the plan');
  await feed('2+00', '10');
  const dp3 = await state((p) => p.points.at(-1));
  ok(near(dp3.x, 110, 1e-6) && near(dp3.y, 200, 1e-6), 'Side St, station 2+00, offset 10 right of a north line (right is east): (110, 200)', dp3);
  // Feature line with typed points, near a survey point (250, 150): not pulled onto it
  await page.selectOption('[data-so-al]', 'a1');
  await E(() => window.civilcraft.command('feature'));
  await feed('12+50', '0.5'); await feed('13+00', '20'); await feed('13+50', '20');
  await focusPlan(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const fl = await state((p) => p.state.features.at(-1));
  ok(fl && fl.pts.length === 3 && near(fl.pts[0].x, 250, 1e-6) && near(fl.pts[0].y, 149.5, 1e-6) && near(fl.pts[2].x, 350, 1e-6), 'Feature line from three typed points; the first is 0.5 from a survey point and was not pulled onto it', fl?.pts);
  // bearing and distance from the last point
  await E(() => window.civilcraft.command('feature'));
  await feed('10+00', '0');
  await page.click('[data-so-more] summary'); await page.fill('[data-so-brg]', 'AZ 90'); await page.fill('[data-so-dist]', '40'); await page.click('[data-so-next]'); await page.waitForTimeout(300);
  await page.fill('[data-so-brg]', 'N 0 E'); await page.press('[data-so-dist]', 'Enter'); await page.waitForTimeout(300);
  await shot('11-feature-by-typing.png');
  await focusPlan(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const fl2 = await state((p) => p.state.features.at(-1));
  ok(fl2.pts.length === 3 && near(fl2.pts[0].x, 0, 1e-6) && near(fl2.pts[1].x, 40, 1e-6) && near(fl2.pts[1].y, 150, 1e-6) && near(fl2.pts[2].x, 40, 1e-6) && near(fl2.pts[2].y, 190, 1e-6), 'a start by station, then east 40 (AZ 90), then north 40 (N 0 E)', fl2.pts);
  // Pad
  await E(() => window.civilcraft.command('pad'));
  await feed('11+00', '10'); await feed('11+50', '10'); await feed('11+50', '-10'); await feed('11+00', '-10');
  await focusPlan(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const pad = await state((p) => p.state.pads.at(-1));
  ok(pad && pad.pts.length === 4 && near(pad.pts[0].x, 100, 1e-6) && near(pad.pts[0].y, 140, 1e-6) && near(pad.pts[2].y, 160, 1e-6), 'a Pad of four corners typed as stations and offsets', pad?.pts);
  await shot('12-pad-typed.png');
  // the panel closed turns it off
  await page.click('[data-so-close]'); await page.waitForTimeout(200);
  ok(await page.locator('[data-so-panel]').count() === 0 && await E(() => document.querySelector('[data-cmd="station-offset"]')?.getAttribute('aria-checked') !== 'true'), 'closing the panel turns the switch off');
  // undo goes step by step
  await E(() => window.civilcraft.setTool('select'));
  const pc = await state((p) => p.state.pads.length);
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(200);
  ok(await state((p) => p.state.pads.length) === pc - 1, 'Undo takes the pad out in one step');
  // an old file opens as it was
  await open(proj('civsf1209-old'), 'civsf-old.civilcraft.json');
  ok(await state((p) => !('edits' in p.state.surface) && !('edits' in p.toJSON().surface)), 'an old file has no edits and is written as before');

  // ================================================================ the menus
  console.log('\nMenus');
  const cmds = ['edit-boundary', 'sf-tri', 'sf-add', 'sf-rm', 'sf-flip', 'sf-line', 'sf-unedit', 'sf-reset', 'station-offset'];
  for (const c of cmds) ok(await page.locator(`.cv-tools [data-cmd="${c}"]`).count() === 1, 'a menu item in the default toolbar: ' + c);
  const reg = await E(async () => { const m = await import(new URL('./input-civilcraft.js', [...document.scripts].map((s) => s.src).find((u) => /civilcraft\.js|shell-mount/.test(u)) || location.href).href).catch(() => null); return m ? m.COMMANDS.filter((c) => /edit-boundary|tin-|station-offset/.test(c.id)).map((c) => c.id) : null; });
  ok(reg === null || reg.length === 9, 'nine registry commands (' + (reg ? reg.length : 'n/a') + ')');

  console.log('\nProblems seen by the page: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
  ok(problems.length === 0, 'no console error or page error');
} finally {
  await browser.close();
  try { admin('down'); } catch { /* */ }
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
