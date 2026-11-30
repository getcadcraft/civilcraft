#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cmp-dc132.mjs — DC.132 (0.12 comparison build, lane model-detail): the depth of an elevation in the real /lab/detailcraft
 * page. The sample is opened, the Elevation view shown; its Depth box is typed (this elevation), a selection window dragged to see
 * what the depth reaches, undo, the project default set from the Grids section, the elevation drawing read, the file saved and opened
 * again, and a file made before the setting opened (1 m). Signs in as the other DetailCraft browser tests do (the shell test admin).
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/detailcraft-test/browser-cmp-dc132.mjs [--shots dir]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const args = process.argv.slice(2);
const si = args.indexOf('--shots'), SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dc132-'));
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* private window */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|429|Too Many/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const settle = (ms = 250) => page.waitForTimeout(ms);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
async function act(a) {
  const b = page.locator('.dc-tools [data-act="' + a + '"]').first();
  if (!(await b.isVisible())) await page.locator('.dc-tools details:has([data-act="' + a + '"]) > summary').click();
  await b.click();
}
/** The planes the elevation view cuts with, as the window selection reads them: the depth is d - y of the near plane. */
const depthNow = () => dc(() => { const v = window.detailcraft.view, p = v.cutPlanes(); return p.length === 2 ? p[0].d - v.modeOpts.grid.at : null; });
/** Drag a selection window over the whole canvas (left to right = wholly inside) and say how many things it took. */
async function windowAll() {
  const box = await page.locator('[data-canvas]').boundingBox();
  await dc(() => { window.detailcraft.setSelection([]); });
  await page.mouse.move(box.x + 6, box.y + 6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(box.x + box.width - 6, box.y + box.height - 6, { steps: 4 });
  await page.mouse.up();
  await settle();
  return dc(() => window.detailcraft.selected.length);
}
const elevSubtitle = (label) => dc((l) => { const set = window.detailcraft.drawings(); const sh = set.sheets.find((x) => x.title === 'Elevation on grid ' + l); const t = sh && sh.items.find((i) => i.k === 'text' && /^Looking at grid/.test(i.s)); return t ? t.s : null; }, label);

try {
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view);
  await act('sample');
  await page.waitForFunction(() => window.detailcraft.built.parts.length === 25);
  await settle();
  ok(await dc(() => getComputedStyle(document.querySelector('[data-vdepth-box]')).display === 'none' || document.querySelector('[data-vdepth-box]').hidden), 'the depth box is not shown in 3D');
  await page.click('[data-view="elevation"]');
  await settle();
  const box = page.locator('[data-vdepth-box]');
  ok(await box.isVisible(), 'in the Elevation view the Depth box shows');
  ok(await page.inputValue('[data-vdepth]') === '' && await page.getAttribute('[data-vdepth]', 'placeholder') === '1000', 'it is empty with the default 1000 as its hint');
  ok(await depthNow() === 1000, 'the view keeps 1 m each side of the grid line (the old behavior)');
  const n1 = await windowAll();
  ok(n1 > 0, `a window over the whole view takes ${n1} things at 1 m`);
  await shot('1-elevation-1m');

  // this elevation: typed in the view bar
  await page.fill('[data-vdepth]', '8000');
  await page.press('[data-vdepth]', 'Enter');
  await page.locator('[data-canvas]').focus().catch(() => {});
  await settle(400);
  ok(await dc(() => window.detailcraft.model.state.grids.y.find((g) => g.label === 'A').depth) === 8000, 'typing 8000 sets this elevation\'s own depth in the model');
  ok(await depthNow() === 8000, 'the 3D elevation is cut at 8 m each side now');
  const n2 = await windowAll();
  ok(n2 > n1, `the same window now takes ${n2} things: the members behind reach it (was ${n1})`);
  await shot('2-elevation-8m');
  ok((await elevSubtitle('A') || '').includes('within 8000 of the line'), 'the elevation drawing of A says "within 8000": ' + await elevSubtitle('A'));
  ok((await elevSubtitle('B') || '').includes('within 1000 of the line'), 'the drawing of B still says 1000');

  // one undo step
  await act('undo');
  await settle(400);
  ok(await dc(() => window.detailcraft.model.state.grids.y.find((g) => g.label === 'A').depth) === undefined && await depthNow() === 1000, 'one undo: back to the default, and the view is cut at 1 m again');
  ok(await page.inputValue('[data-vdepth]') === '', 'the box is empty again');
  await act('redo');
  await settle(400);
  ok(await depthNow() === 8000, 'redo brings the 8 m back');

  // the project default, from the Grids section
  await page.fill('[data-edepth]', '3000');
  await page.click('[data-edepth-form] button[type="submit"]');
  await settle(400);
  ok(await dc(() => window.detailcraft.model.state.elevDepth) === 3000, 'Grids section: the default depth 3000 is set');
  ok(await depthNow() === 8000, 'elevation A keeps its own 8000');
  await page.selectOption('[data-vgrid]', 'B');
  await settle(400);
  ok(await depthNow() === 3000, 'elevation B follows the new default: 3 m each side');
  ok((await elevSubtitle('B') || '').includes('within 3000 of the line'), 'and its drawing says so');
  const rows = await dc(() => document.querySelectorAll('[data-edepth-list] [data-ed-axis]').length);
  ok(rows === 5, `a depth box for each of the 5 elevations (${rows})`);
  await page.fill('[data-ed-axis="x"][data-ed-label="1"]', '500');
  await page.click('[data-edepth-form] button[type="submit"]');
  await settle(400);
  ok(await dc(() => window.detailcraft.model.state.grids.x.find((g) => g.label === '1').depth) === 500, 'a numbered line\'s elevation gets 500 (0.5 m) from its own box');
  ok((await elevSubtitle('1') || '').includes('within 500 of the line'), 'its drawing says "within 500"');
  await shot('3-grids-section');
  // junk is refused with a message and changes nothing
  await page.fill('[data-vdepth]', 'deep');
  await page.press('[data-vdepth]', 'Enter');
  await settle(300);
  ok(/millimeters from 50 to 100000/.test(await dc(() => document.querySelector('[data-status], .dc-status, [data-msg]')?.textContent || document.body.innerText)), 'a depth that is not a number is refused with a message');
  ok(await dc(() => window.detailcraft.model.state.grids.y.find((g) => g.label === 'B').depth) === undefined, 'nothing changed');

  // the file keeps it; an older file opens with 1 m
  const saved = path.join(TMP, 'depths.detailcraft.json');
  fs.writeFileSync(saved, await dc(() => window.detailcraft.model.toJSON()));
  const j = JSON.parse(fs.readFileSync(saved, 'utf8'));
  ok(j.elevDepth === 3000 && j.grids.y.find((g) => g.label === 'A').depth === 8000 && j.grids.x.find((g) => g.label === '1').depth === 500, 'the saved file carries the default and each elevation\'s depth');
  await act('new');
  await settle();
  await dc(() => document.querySelector('dialog[open] [data-key="discard"]')?.click());   // unsaved changes: Discard changes
  await settle();
  ok(await dc(() => window.detailcraft.model.state.elevDepth) === undefined, 'a new model starts without a setting');
  await page.setInputFiles('[data-file]', saved);
  await page.waitForFunction(() => window.detailcraft.model.state.members.length > 0);
  await settle(400);
  ok(await dc(() => window.detailcraft.model.state.elevDepth === 3000 && window.detailcraft.model.state.grids.y.find((g) => g.label === 'A').depth === 8000), 'opened again: the depths are back');
  const old = JSON.parse(JSON.stringify(j)); delete old.elevDepth; for (const a of ['x', 'y']) for (const g of old.grids[a]) delete g.depth;
  const oldF = path.join(TMP, 'old.detailcraft.json'); fs.writeFileSync(oldF, JSON.stringify(old));
  await page.setInputFiles('[data-file]', oldF);
  await settle(600);
  // a file opened over a changed model asks first: confirm as a person would
  await dc(() => document.querySelector('dialog[open] [data-key="discard"]')?.click());
  await settle(600);
  ok(await dc(() => window.detailcraft.model.state.elevDepth === undefined && window.detailcraft.model.state.grids.y.every((g) => g.depth === undefined)), 'a file made before this opens with no depths set');
  await page.click('[data-view="elevation"]');
  await settle(400);
  ok(await depthNow() === 1000, 'and its elevation is cut at 1 m, as it always was');
  ok(problems.length === 0, 'no console or page errors in the whole run', problems.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL run stopped: ' + e.message);
  await shot('error').catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
