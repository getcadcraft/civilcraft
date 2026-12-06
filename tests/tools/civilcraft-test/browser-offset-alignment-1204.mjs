#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-offset-alignment-1204.mjs — WB.11 (0.13): the Offset alignment panel on the real page: the command, a constant offset, the plan and profile tables
 * typed in (the help topic's worked example: 105.05 at 550, 105.28 at 600), undo, the edges of the lane from the corridor, plan drawing, the profile
 * view, the Project browser, deleting the parent (asks; Cancel; both go in one step), save and reopen, an old file. Headless Chromium at
 * https://getcadcraft.com/lab/civilcraft (minted test admin, tag oa1204). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-offset-alignment-1204.mjs
 * Shots in tmp/shots/wb11-offset/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/wb11-offset'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'oa1204'], { encoding: 'utf8' }) || '{}');
const mkpoints = []; { let n = 1; for (let x = -100; x <= 1100; x += 50) for (let y = -150; y <= 250; y += 50) mkpoints.push([String(n++), x, y, 100 + x * 0.004, 'G']); }
// Main St: 0..1000 east, profile 100 -> 110 (1 %), a corridor with a 12 ft lane at 2 %. Curve Rd: a circle-arc road to look at in the plan.
const MAIN = { id: 'a1', name: 'Main St', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 1000, z: 110, L: 0 }], sampling: null, corridor: { on: false, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10 } };
const CURVE = { id: 'a2', name: 'Curve Rd', start: 0, pis: [{ x: 0, y: 200, r: 0 }, { x: 800, y: 200, r: 300 }, { x: 800, y: 900, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 1500, z: 106, L: 0 }], sampling: null, corridor: null };
const proj = (name, aligns) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: mkpoints, seq: 900, alignments: aligns, pads: [], features: [] });
const MINE = proj('oa1204', [MAIN, CURVE]);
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
  const st = (fn) => E((src) => { const s = window.civilcraft.project.state; return (0, eval)('(' + src + ')')(s); }, fn.toString());
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await page.waitForTimeout(250); };
  const obj = (id, fn, arg) => E(([i, src, a]) => { const p = window.civilcraft.project, rec = p.state.offsetAlignments.find((r) => r.id === i); return (0, eval)('(' + src + ')')(p.offsetAlignment(rec), a); }, [id, fn.toString(), arg]);
  await open(MINE, 'oa1204.civilcraft.json');
  ok(await st((s) => s.offsetAlignments === undefined), 'a project with none has no offsetAlignments');

  console.log('\nThe command and a constant offset');
  await E(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' }));
  await E(() => window.civilcraft.command('offset-alignment')); await page.waitForSelector('[data-oa-explorer]');
  ok(await page.locator('[data-oa-explorer]').isVisible(), 'the command opens the panel on the selected alignment');
  ok((await page.locator('[data-oa-parent]').inputValue()) === 'a1', 'the new-offset row is on Main St');
  ok(await page.locator('[data-oa-lanes="a1"]').count() === 1 && await page.locator('[data-oa-lanes="a2"]').count() === 0, 'the lane-width button shows only for the alignment with a corridor');
  await page.selectOption('[data-oa-side]', 'R'); await page.fill('[data-oa-dist]', '12'); await page.click('[data-oa-new]'); await page.waitForSelector('[data-oa-item]');
  const id1 = await st((s) => s.offsetAlignments[0].id);
  ok(/^oa\d+$/.test(id1) && await st((s) => JSON.stringify(s.offsetAlignments[0].hz)) === '[{"sta":0,"off":12}]', 'one row: station 0, offset 12 (right): ' + id1);
  ok(near(await obj(id1, (o) => o.atParentStation(500).y), -12), 'the point at 500 is 12 ft to the right of an east-running parent: y = -12');
  ok(await page.locator(`[data-oa-facts="${id1}"]`).isVisible(), 'the facts line is shown: ' + await page.locator(`[data-oa-facts="${id1}"]`).textContent());
  await shot('01-panel.png');
  await page.fill('[data-oa-dist]', '-3'); await page.click('[data-oa-new]');
  ok(await page.locator('[data-oa-flash="error"]').isVisible() && await st((s) => s.offsetAlignments.length) === 1, 'a bad distance is refused and said');

  console.log('\nThe worked example, typed into the tables');
  const hz = async (i, sta, off, tr, widen) => {
    if (await page.locator(`[data-oa-hzrow="${i}"]`).count() === 0) { await page.click(`[data-oa-hz-add="${id1}"]`); await page.waitForSelector(`[data-oa-hzrow="${i}"]`); }
    await typeIn(`[data-oa-hz-sta="${i}"]`, sta); await typeIn(`[data-oa-hz-off="${i}"]`, off);
    if (tr) { await page.selectOption(`[data-oa-hz-tr="${i}"]`, tr); await page.waitForTimeout(250); }
    if (widen) await typeIn(`[data-oa-hz-widen="${i}"]`, widen);
  };
  await hz(0, 0, 12); await hz(1, 500, 24, 'taper', 100); await hz(2, 800, 24); await hz(3, 900, 12, 'curve');
  ok(await st((s) => JSON.stringify(s.offsetAlignments[0].hz)) === '[{"sta":0,"off":12},{"sta":500,"off":24,"widen":100},{"sta":800,"off":24},{"sta":900,"off":12,"tr":"curve"}]', 'the plan table holds the four rows; a Taper row writes no tr key', await st((s) => JSON.stringify(s.offsetAlignments[0].hz)));
  const slopes = [[0, -2], [500, -2], [600, -3], [800, -3], [900, -2]];
  for (let i = 0; i < slopes.length; i++) {
    await page.click(`[data-oa-vt-add="slope:${id1}"]`); await page.waitForSelector(`[data-oa-vtrow="${i}"]`);
    await typeIn(`[data-oa-vt-sta="${i}"]`, slopes[i][0]); await typeIn(`[data-oa-vt-val="${i}"]`, slopes[i][1]);
  }
  ok(await st((s) => JSON.stringify(s.offsetAlignments[0].vt.map((q) => [q.sta, q.slope]))) === JSON.stringify(slopes.map(([a, b]) => [a, b / 100])), 'the profile table holds the five cross slopes, typed in percent and stored as rise over run', await st((s) => JSON.stringify(s.offsetAlignments[0].vt)));
  ok(near(await obj(id1, (o) => o.elevationAtParent(0)), 99.76, 1e-12), 'station 0: 99.76');
  ok(near(await obj(id1, (o) => o.offsetAt(550)), 18, 1e-12), 'station 550: 18 ft right');
  ok(near(await obj(id1, (o) => o.elevationAtParent(550)), 105.05, 1e-12), 'station 550: 105.05');
  ok(near(await obj(id1, (o) => o.elevationAtParent(600)), 105.28, 1e-12), 'station 600: 105.28');
  ok((await page.locator(`[data-oa-vt="${id1}"] tbody tr`).count()) === 5 && (await page.locator(`[data-oa-hz="${id1}"] tbody tr`).count()) === 4, 'the tables show the rows');
  await shot('02-tables.png');
  // one undo step per change
  const n0 = await E(() => window.civilcraft.project.undoStack.length);
  await typeIn('[data-oa-hz-off="1"]', 30);
  ok(await E(() => window.civilcraft.project.undoStack.length) === n0 + 1 && await st((s) => s.offsetAlignments[0].hz[1].off) === 30, 'a typed change is one undo step');
  await page.click('[data-oa-undo]'); await page.waitForTimeout(300);
  ok(await st((s) => s.offsetAlignments[0].hz[1].off) === 24, 'Undo in the panel puts 24 back');
  await page.click('[data-oa-redo]'); await page.waitForTimeout(300);
  ok(await st((s) => s.offsetAlignments[0].hz[1].off) === 30, 'Redo');
  await page.click('[data-oa-undo]'); await page.waitForTimeout(300);
  await page.click('[data-oa-hz-del="3"]'); await page.waitForTimeout(300);
  ok(await st((s) => s.offsetAlignments[0].hz.length) === 3, 'a row is deleted');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok(await st((s) => s.offsetAlignments[0].hz.length) === 4, 'Undo brings it back');
  // an elevation row: switch a slope row to an elevation, it starts at what the line has there
  await page.selectOption('[data-oa-vt-kind="2"]', 'z'); await page.waitForTimeout(300);
  ok(await st((s) => s.offsetAlignments[0].vt[2].z !== undefined && s.offsetAlignments[0].vt[2].slope === undefined) && near(await st((s) => s.offsetAlignments[0].vt[2].z), 105.28, 1e-6), 'a slope row switched to Elevation starts at the elevation it had there: 105.28', await st((s) => JSON.stringify(s.offsetAlignments[0].vt[2])));
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  // a problem is said, not drawn
  await typeIn('[data-oa-hz-sta="2"]', 550);
  ok(await page.locator(`[data-oa-problem="${id1}"]`).isVisible(), 'a widening that runs into the next row is said in the panel: ' + await page.locator(`[data-oa-problem="${id1}"]`).textContent().catch(() => ''));
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);

  console.log('\nAn offset on a curve, and the edges of the lane');
  await page.selectOption('[data-oa-parent]', 'a2'); await page.selectOption('[data-oa-side]', 'L'); await page.fill('[data-oa-dist]', '20'); await page.click('[data-oa-new]'); await page.waitForTimeout(400);
  const id2 = await st((s) => s.offsetAlignments.find((o) => o.parent === 'a2').id);
  const arcLen = await obj(id2, (o) => o.length);
  ok(near(arcLen, 800 + 280 * Math.PI / 2 + 700 - 0 + 0 * 1, 1e-6) || near(arcLen, await E(() => window.civilcraft.project.alignment(window.civilcraft.project.state.alignments[1]).length) - 20 * Math.PI / 2, 1e-6), 'left 20 on a left turn is the inside: parent length minus 20 x 90 degrees in radians', arcLen);
  await page.click('[data-oa-lanes="a1"]'); await page.waitForTimeout(400);
  const lanes = await st((s) => s.offsetAlignments.filter((o) => o.parent === 'a1' && o.id !== undefined).slice(1).map((o) => [o.hz[0].off, o.vt[0].slope]));
  ok(JSON.stringify(lanes) === '[[-12,0.02],[12,-0.02]]', 'edge of lane, both sides: left -12 at +2 %, right +12 at -2 %', lanes);
  await shot('03-lanes.png');

  console.log('\nIn plan, in profile, in the Project browser');
  await page.click(`[data-oa-profile="${id1}"]`); await page.waitForTimeout(900);
  const prof = await E(() => ({ sel: window.civilcraft.sel, pv: window.civilcraft.pview.data && { align: window.civilcraft.pview.data.align, n: window.civilcraft.pview.data.pvis.length, start: window.civilcraft.pview.data.start, end: window.civilcraft.pview.data.end } }));
  ok(prof.sel?.kind === 'offalign' && prof.pv?.align === id1 && prof.pv.n >= 5, 'the profile view shows the offset alignment with its stations: ' + JSON.stringify(prof));
  ok(await E(() => [...document.querySelectorAll('select')].some((s) => [...s.options].some((o) => /offset of Main St/.test(o.textContent)))), 'the profile view\'s alignment list names it "(offset of Main St)"');
  await shot('04-profile.png');
  ok(/Offset alignments/.test(await E(() => document.body.innerText)) && await page.locator(`[data-oa-props="${id1}"]`).count() === 1, 'its Properties show the offset alignment block');
  await shot('05-plan.png');
  await E(() => { localStorage.setItem('cc-workspace', 'docked'); window.dispatchEvent(new CustomEvent('cc-workspace')); }); await page.waitForTimeout(1500);
  await page.waitForSelector('[data-cv-ws-browser]', { timeout: 8000 }).catch(() => {});
  ok(await page.locator(`[data-cv-pb-offsets-of="a1"] [data-cv-pb-offalign="${id1}"]`).count() === 1, 'the Project browser lists it under its parent in Alignments');
  ok(await page.locator(`[data-cv-pb-corridors-of="a1"] [data-cv-pb-offalign="${id1}"]`).count() === 1, 'and in the Corridors group');
  await page.click(`[data-cv-pb-offsets-of="a1"] [data-cv-pb-offalign="${id1}"]`, { button: 'right' }); await page.waitForSelector('[data-cv-pb-menu]');
  ok((await page.locator('[data-cv-pb-menu] button').allTextContents()).some((x) => /Offset alignments panel/.test(x)), 'its menu has Open the Offset alignments panel');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await shot('06-browser.png');
  await E(() => { localStorage.removeItem('cc-workspace'); window.dispatchEvent(new CustomEvent('cc-workspace')); }); await page.waitForTimeout(1000);

  console.log('\nThe parent moves, the parent is deleted');
  const before = await obj(id1, (o) => o.atParentStation(300).y);
  await E(() => window.civilcraft.project.change('move parent', (s) => { s.alignments[0].pis[1].y = 100; }));
  const after = await obj(id1, (o) => o.atParentStation(300));
  ok(near(before, -12, 1e-9), 'before: y = -12 at 300');
  const dirP = Math.atan2(100, 1000);
  ok(near(after.y, 300 * Math.sin(dirP) - 12 * Math.cos(dirP), 1e-9) && near(after.x, 300 * Math.cos(dirP) + 12 * Math.sin(dirP), 1e-9), 'the parent moved: the offset alignment follows, 12 right of the new parent line (' + after.y.toFixed(3) + ')');
  await E(() => window.civilcraft.project.undo());
  await E(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' }));
  const nUndo = await E(() => window.civilcraft.project.undoStack.length);
  await E(() => window.civilcraft.command('delete')); await page.waitForSelector('dialog.cv-ask[open]');
  ok(/3 offset alignment/.test(await page.locator('dialog.cv-ask .cv-ask-text').textContent()), 'deleting the parent asks and says how many offset alignments go: ' + await page.locator('dialog.cv-ask .cv-ask-text').textContent());
  await shot('07-ask.png');
  await page.click('dialog.cv-ask button[data-key="cancel"]'); await page.waitForTimeout(300);
  ok(await st((s) => s.alignments.length) === 2 && await st((s) => s.offsetAlignments.length) === 4, 'Cancel keeps the parent and the offset alignments');
  await E(() => window.civilcraft.command('delete')); await page.waitForSelector('dialog.cv-ask[open]');
  await page.click('dialog.cv-ask button[data-key="go"]'); await page.waitForTimeout(500);
  ok(await st((s) => s.alignments.length) === 1 && await st((s) => (s.offsetAlignments || []).every((o) => o.parent !== 'a1')), 'the parent and its offset alignments are gone');
  ok(await E(() => window.civilcraft.project.undoStack.length) === nUndo + 1, 'in one undo step');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok(await st((s) => s.alignments.length) === 2 && await st((s) => s.offsetAlignments.length) === 4, 'Undo brings them all back');

  console.log('\nSave, reopen, an old file');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  const keep = await st((s) => JSON.stringify(s.offsetAlignments));
  await open(saved, 'saved.civilcraft.json');
  ok(await st((s) => JSON.stringify(s.offsetAlignments)) === keep, 'save and reopen keep the offset alignments exactly');
  ok(near(await obj(id1, (o) => o.elevationAtParent(600)), 105.28, 1e-12), 'and the reopened one works: 105.28 at 600');
  const old = JSON.parse(saved); delete old.offsetAlignments;
  await open(JSON.stringify(old), 'old.civilcraft.json');
  ok(await st((s) => s.offsetAlignments === undefined && s.alignments.length === 2), 'a file without the key opens with its two alignments');
  ok(await E(() => !('offsetAlignments' in window.civilcraft.project.toJSON())), 'and writes without it');
  await E(() => window.civilcraft.command('offset-alignment')); await page.waitForTimeout(500);
  ok(await page.locator('[data-oa-explorer]').isVisible() || await E(() => !!document.querySelector('[data-oa-explorer]')), 'the panel opens on a project with none');
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
