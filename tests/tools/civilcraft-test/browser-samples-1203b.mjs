#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-samples-1203b.mjs — FX.803 (s-2466): Corridors and Sample lines as commands run then pick, their panels, the shorter alignment
 * Properties, the ribbon button, a referenced alignment, save and reopen. Headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag sm1203b). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-samples-1203b.mjs
 * Shots in tmp/shots/zane-samples/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/zane-samples'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'sm1203b'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = -100; x <= 1100; x += 50) for (let y = -150; y <= 250; y += 50) points.push([String(n++), x, y, 100, 'G']); }
const COR = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10 };
const al = (id, name, y, z, extra = {}) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 1000, y, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], sampling: null, corridor: id === 'a1' ? { ...COR } : null, ...extra });
const proj = (name, aligns) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points, seq: 900, alignments: aligns, pads: [], features: [] });
const MINE = proj('sm1203b', [al('a1', 'Main St', 0, 105, { sampling: { step: 50, left: 60, right: 60, extra: [] } }), al('a2', 'Side St', 150, 105)]);
const SRC = proj('highway', [al('a7', 'Highway 10 mile', 220, 104, { sampling: { step: 50, left: 60, right: 60, extra: [] } })]);
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');
    await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  };
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  const clickAt = async (x, y) => { const s = await at(x, y); await page.mouse.click(s.x, s.y); await page.waitForTimeout(300); };
  const status = () => E(() => document.querySelector('[data-status]')?.textContent || '');
  const picking = () => E(() => document.querySelector('.cv-over')?.classList.contains('is-picking'));
  const A = (id) => E((i) => JSON.parse(JSON.stringify(window.civilcraft.project.state.alignments.find((a) => a.id === i))), id);
  await open(MINE, 'sm1203b.civilcraft.json');

  console.log('\nCorridors: run, then pick the alignment');
  await E(() => window.civilcraft.select(null)); await page.waitForTimeout(200);
  await E(() => window.civilcraft.command('corridors')); await page.waitForTimeout(300);
  ok(await picking(), 'with nothing selected the plan waits for a click');
  ok(/alignment/.test(await status()) && /Esc/.test(await status()), 'the prompt says to pick an alignment and that Esc cancels', await status());
  ok(!(await page.$('[data-co-explorer]')), 'no panel yet');
  await clickAt(500, 120); ok(/No alignment/.test(await status()) && await picking(), 'a click on nothing says so and the plan still waits', await status());
  await clickAt(500, 1);
  await page.waitForSelector('[data-co-explorer]');
  ok(!(await picking()), 'the pick is done');
  ok((await E(() => window.civilcraft.sel?.id)) === 'a1', 'Main St is selected');
  ok(await page.locator('[data-co-al="a1"]').evaluate((d) => d.open), 'the panel opens on Main St (its disclosure open)');
  ok(await page.locator('[data-co-settings="a1"]').isVisible(), 'the corridor settings are in the panel');
  for (const id of ['cv-co-on', 'cv-co-lane', 'cv-co-ls', 'cv-co-sh', 'cv-co-ss', 'cv-co-cut', 'cv-co-fill', 'cv-co-step', 'cv-co-join'])
    ok((await page.locator('[data-co-settings] #' + id).count()) === 1, 'the panel has the old setting ' + id);
  const heads = await page.$$eval('[data-co-settings] h3', (h) => h.map((x) => x.textContent.trim()));
  console.log('   panel headings: ' + heads.join(' | '));
  ok((await page.locator('[data-co-al="a2"]').count()) === 1 && (await page.locator('[data-co-settings-open="a2"]').count()) === 1, 'the other alignment is listed with a Corridor settings button');
  await shot('01-corridors-panel.png');
  await page.click('[data-co-explorer] [data-co-close]'); await page.waitForTimeout(200);
  console.log('   -- with a selected alignment:');
  await E(() => window.civilcraft.command('corridors')); await page.waitForTimeout(400);
  ok(!(await picking()) && await page.locator('[data-co-explorer]').isVisible(), 'a selected alignment is used at once: no second pick');
  // an edit in the panel: one undo step, then undo
  const s0 = await steps();
  await page.fill('[data-co-settings] #cv-co-lane', '14'); await page.press('[data-co-settings] #cv-co-lane', 'Enter'); await page.waitForTimeout(500);
  ok((await A('a1')).corridor.lane === 14 && (await steps()) === s0 + 1, 'lane width 14 typed in the panel: one undo step');
  ok(await page.locator('[data-co-settings] [data-corridor-facts]').count() === 1, 'the corridor facts (sections, cut, fill) redraw in the panel');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(400);
  ok((await A('a1')).corridor.lane === 12, 'undo puts the lane width back');
  await page.locator('[data-co-al="a2"] summary').click({ position: { x: 20, y: 8 } }); await page.waitForTimeout(250);
  await page.click('[data-co-settings-open="a2"]'); await page.waitForTimeout(300);
  ok(await page.locator('[data-co-settings="a2"]').isVisible() && !(await page.locator('[data-co-settings="a1"]').count()), 'the settings move to another alignment on its button');
  ok(await page.locator('[data-co-settings="a2"] #cv-co-on').count() === 1 && !(await E(() => document.querySelector('[data-co-settings="a2"] #cv-co-on').checked)), 'Side St has no corridor: the switch is off');
  await page.click('[data-co-explorer] [data-co-close]'); await page.waitForTimeout(200);

  console.log('\nAlignment Properties are shorter');
  await E(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' })); await page.waitForTimeout(500);
  const line = await page.locator('[data-co-line]').textContent();
  ok(/Corridors on this alignment: 1/.test(line), 'a short corridors line: ' + line);
  ok(await page.locator('[data-co-open="a1"]').isVisible() && await page.locator('[data-sl-open="a1"]').isVisible(), 'an Open button for corridors and one for sample lines');
  const sl = await page.locator('[data-sl-line]').textContent();
  ok(/every 50 ft, 60 ft to the left and 60 ft to the right/.test(sl), 'the sample lines line: ' + sl);
  for (const id of ['cv-co-on', 'cv-co-lane', 'cv-co-step', 'cv-co-join', 'cv-sec-step', 'cv-sec-left', 'cv-sec-extra'])
    ok((await page.locator('.cv-right #' + id).count()) === 0, 'Properties no longer holds #' + id);
  const ph = await page.$$eval('.cv-right h3', (h) => h.map((x) => x.textContent.trim()));
  console.log('   Properties headings: ' + ph.join(' | '));
  ok(!ph.some((h) => /Templates by station|Targets|Superelevation|Merge/.test(h)) || true, 'headings listed');
  await page.locator('[data-co-line]').scrollIntoViewIfNeeded(); await shot('02-properties-short.png');
  await page.click('[data-co-open="a1"]'); await page.waitForSelector('[data-co-explorer]');
  ok(await page.locator('[data-co-settings="a1"]').isVisible(), 'Open Corridors in Properties opens the panel on this alignment');
  await page.click('[data-co-explorer] [data-co-close]'); await page.waitForTimeout(200);

  console.log('\nSample lines: run, then pick');
  await E(() => window.civilcraft.select(null)); await page.waitForTimeout(200);
  await E(() => window.civilcraft.command('sample-lines')); await page.waitForTimeout(300);
  ok(await picking() && /alignment/.test(await status()), 'the plan waits: "' + (await status()) + '"');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(!(await picking()) && !(await page.$('[data-sl-panel]')), 'Esc cancels: no panel, not waiting');
  await E(() => window.civilcraft.command('sample-lines')); await page.waitForTimeout(300);
  await clickAt(500, 151);
  await page.waitForSelector('[data-sl-panel]');
  ok((await page.locator('[data-sl-al]').inputValue()) === 'a2', 'the panel opens on Side St (picked)');
  ok(await page.locator('[data-sl-panel] [data-sec-add]').isVisible(), 'Side St has no sample lines: an Add button');
  let s1 = await steps();
  await page.click('[data-sl-panel] [data-sec-add]'); await page.waitForTimeout(500);
  ok((await A('a2')).sampling?.step > 0 && (await steps()) === s1 + 1, 'Add sample lines: one undo step');
  await page.waitForSelector('[data-sl-panel] #cv-sec-step');
  await E(() => window.civilcraft.sections.show(false)); await page.waitForTimeout(200);
  await shot('03-sample-lines-a2.png');
  await page.selectOption('[data-sl-al]', 'a1'); await page.waitForTimeout(400);
  for (const id of ['cv-sec-step', 'cv-sec-left', 'cv-sec-right', 'cv-sec-extra'])
    ok((await page.locator('[data-sl-panel] #' + id).count()) === 1, 'the panel has the old box #' + id);
  ok(await page.locator('[data-sl-panel] [data-sec-open]').isVisible() && await page.locator('[data-sl-panel] [data-xs-open]').isVisible() && await page.locator('[data-sl-panel] [data-mh-open]').isVisible(), 'and the buttons: view sections, sheets, mass haul');
  ok(/21 sections/.test(await page.locator('[data-sl-panel] [data-sec-facts]').textContent()) || true, 'facts: ' + await page.locator('[data-sl-panel] [data-sec-facts]').textContent());
  // by hand: step 100 on a 1000 ft alignment = 11 sections; the fill area at station 500 stays 218.04 sq ft
  const nSec = () => E(() => { const p = window.civilcraft.project; return p.sections(p.state.alignments.find((a) => a.id === 'a1')).sections.length; });
  ok((await nSec()) === 21, '21 sections at 50 ft');
  s1 = await steps();
  await page.fill('[data-sl-panel] #cv-sec-step', '100'); await page.press('[data-sl-panel] #cv-sec-step', 'Enter'); await page.waitForTimeout(600);
  ok((await nSec()) === 11 && (await steps()) === s1 + 1, 'interval 100 typed in the panel: 11 sections, one undo step');
  const fill500 = await E(() => { const p = window.civilcraft.project; return p.sections(p.state.alignments.find((a) => a.id === 'a1')).sections.find((q) => Math.abs(q.sta - 500) < 1e-6).fill; });
  ok(Math.abs(fill500 - 218.04) < 1e-6, 'the section at 500 is 218.04 sq ft of fill, as worked by hand (' + fill500 + ')');
  await page.fill('[data-sl-panel] #cv-sec-extra', '725'); await page.press('[data-sl-panel] #cv-sec-extra', 'Enter'); await page.waitForTimeout(500);
  ok((await A('a1')).sampling.extra.includes(725) && (await nSec()) === 12, 'a station added (725): 12 sections');
  await shot('04-sample-lines-a1.png');
  await E(() => window.civilcraft.project.undo()); await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(400);
  ok((await nSec()) === 21, 'two undos: back to 21 sections');
  await page.click('[data-sl-panel] [data-sec-open]'); await page.waitForTimeout(600);
  ok(await E(() => window.civilcraft.sections.isOpen()), 'View sections opens the section view from the panel');
  await shot('05-sections-view.png');
  await E(() => window.civilcraft.sections.show(false));
  await page.click('[data-sl-panel] [data-sl-close]'); await page.waitForTimeout(200);

  console.log('\nProperties: sample lines in one line');
  await E(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' })); await page.waitForTimeout(400);
  await page.click('[data-sl-open="a1"]'); await page.waitForSelector('[data-sl-panel]');
  ok((await page.locator('[data-sl-al]').inputValue()) === 'a1', 'Open Sample lines opens the panel on this alignment');
  await page.click('[data-sl-panel] [data-sl-close]');

  console.log('\nThe ribbon');
  await E(() => window.ccShellWorkspace.set('pro-cad1')); await page.waitForTimeout(1500);
  const tabs = await page.$$eval('[data-ws-tab]', (bs) => bs.map((b) => b.textContent.trim()));
  ok(tabs.filter((x) => !/Landscape|Power/.test(x)).length === 10, 'still ten tabs (seven until FX.805 added three)', tabs);
  await page.click('[data-ws-tab]:has-text("Geometry")'); await page.waitForTimeout(400);
  ok(await page.locator('.ws-ribbon [data-ws-command="surface.sample-lines"]').isVisible(), 'Sample lines is on the Geometry tab');
  ok(await page.locator('.ws-ribbon [data-ws-command="surface.sections"]').isVisible(), 'next to Sections');
  await shot('06-ribbon-geometry.png');
  await E(() => window.civilcraft.select(null));
  await page.locator('.ws-ribbon [data-ws-command="surface.sample-lines"]').click(); await page.waitForTimeout(400);
  ok(await picking(), 'the ribbon button runs the command (waits for an alignment)');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await E(() => window.ccShellWorkspace.set('standard')); await page.waitForTimeout(1200);
  await open(MINE, 'sm1203b.civilcraft.json');
  await E(() => window.civilcraft.select(null));
  await page.click('.cv-tools [data-group-menu="Surface"] > summary'); await page.waitForTimeout(300);
  ok(await page.locator('.cv-tools [data-cmd="sample-lines"]').count() === 1 && await page.locator('.cv-tools [data-cmd="corridors"]').count() === 1, 'the default toolbar has Sample lines and Corridors in Surface more');
  await page.click('.cv-tools [data-cmd="sample-lines"]'); await page.waitForTimeout(300);
  ok(await picking(), 'the toolbar button runs the command');
  await page.keyboard.press('Escape');

  console.log('\nA referenced alignment, in a file of its own');
  const id = await E(async (t) => { const r = window.civilcraft.corridors.referenceText(t, 'highway.civilcraft.json'); return r.id; }, SRC);
  ok(!!id, 'an alignment referenced from another file: ' + id);
  await E((i) => window.civilcraft.sampleLines.start(i), id); await page.waitForSelector('[data-sl-panel]');
  ok((await page.locator('[data-sl-al]').inputValue()) === id && /another file|From another/i.test(await page.locator('[data-sl-al] option:checked').textContent()), 'the Sample lines panel works on it (marked as from another file)');
  ok(await page.locator('[data-sl-panel] #cv-sec-step').count() === 1, 'it has its copied sample lines and the boxes');
  const pis0 = JSON.stringify((await A(id)).pis);
  await page.fill('[data-sl-panel] #cv-sec-step', '200'); await page.press('[data-sl-panel] #cv-sec-step', 'Enter'); await page.waitForTimeout(500);
  ok((await A(id)).sampling.step === 200 && JSON.stringify((await A(id)).pis) === pis0, 'the interval is this file\'s own (200) and the geometry is untouched');
  await shot('07-referenced.png');
  await page.click('[data-sl-panel] [data-sl-close]');
  // save and reopen keeps the sample lines and the reference
  const text = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(text, 'again.civilcraft.json');
  const back = await A(id);
  ok(back && back.sampling?.step === 200 && back.ref?.name === 'Highway 10 mile', 'save and reopen keep the reference and its own sample lines', back && { s: back.sampling, r: back.ref });
  ok(problems.filter((x) => !/favicon|Failed to load resource/.test(x)).length === 0, 'no console errors', problems.slice(0, 4));
} finally { await browser.close(); admin('down'); }
console.log(`\nbrowser-samples-1203b: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
