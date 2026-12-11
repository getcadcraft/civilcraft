#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-corridor-1209.mjs — s-2564 (2026-12-09) in the real /lab/civilcraft page (headless Chromium, PRO-cad1 layout asked for by name, minted test
 * admin, tag civ1209): stations typed as 10+00 or 1000, the Pick buttons on every station box of the Corridors panel, the offset-assemblies fold (closed,
 * caret right / down), no end condition on a side (assemblies and templates), the Add list of templates, Rebuild, Name and Start station of an alignment in
 * Properties (a new start moves the profile and the corridor with it), and Measure > Station and offset on a second alignment. Save and reopen at the end.
 *   Run as root: flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-civ-corridor-1209.mjs
 * Shots in tmp/shots/msg1209-civ-corridor/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1209-civ-corridor'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civ1209'], { encoding: 'utf8' }) || '{}');
const mkpoints = []; { let n = 1; for (let x = -100; x <= 1100; x += 50) for (let y = -150; y <= 250; y += 50) mkpoints.push([String(n++), x, y, 100, 'G']); }
const al = (id, name, y, z) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 1000, y, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], sampling: null,
  corridor: id === 'a1' ? { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 25 } : null });
const MINE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'civ1209', units: 'ft', points: mkpoints, seq: 900, alignments: [al('a1', 'Main St', 0, 103), al('a2', 'Side St', 100, 103)], pads: [], features: [] });
const t0 = Date.now();
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const st = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project.state), fn.toString());
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  const say = () => E(() => [...document.querySelectorAll('[data-status], .cv-status, [role="status"]')].map((x) => x.textContent).join(' | '));
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(250); };
  const type = async (loc, v) => { await loc.fill(String(v)); await loc.press('Enter'); await page.waitForTimeout(450); };
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(600);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  await open(MINE, 'civ1209.civilcraft.json');
  const secAt = (sta) => E((s) => { const it = window.civilcraft.project.graded().items.find((x) => x.id === 'a1'); const q = it?.sections.find((x) => Math.abs(x.sta - s) < 1e-6); return q ? { L: q.L[3], R: q.R[3], lsh: q.L[2], rsh: q.R[2] } : null; }, sta);

  console.log('\nItem 6 and 1: stations as 10+00 or 1000; the corridor follows at once');
  await E(() => window.civilcraft.corridors.start('a1')); await page.waitForSelector('[data-co-explorer] [data-co-from="a1"]');
  const from = page.locator('[data-co-from="a1"]'), to = page.locator('[data-co-to="a1"]');
  let n0 = await steps();
  await type(from, '2+00'); await type(to, '600');
  ok((await st((s) => s.alignments[0].corridor.from)) === 200 && (await st((s) => s.alignments[0].corridor.to)) === 600, '2+00 and 600 give 200 and 600');
  ok((await from.inputValue()) === '2+00.00' && (await to.inputValue()) === '6+00.00', 'the boxes show the project station format: ' + (await from.inputValue()) + ' / ' + (await to.inputValue()));
  ok((await steps()) === n0 + 2, 'one undo step per box');
  ok(await E(() => { const it = window.civilcraft.project.graded().items[0]; return Math.abs(it.from - 200) < 1e-6 && Math.abs(it.to - 600) < 1e-6 && it.sections.length === 17; }), 'the corridor is rebuilt from 2+00 to 6+00 without any other button (17 sections)');
  ok(/17 sections/.test(await page.locator('[data-co-facts="a1"]').textContent()), 'the row says 17 sections');
  await from.fill('abc'); await from.press('Enter'); await page.waitForTimeout(300);
  ok((await from.getAttribute('aria-invalid')) === 'true' && (await st((s) => s.alignments[0].corridor.from)) === 200 && /not a station/.test(await say()), 'text that is not a station is refused and said, nothing changes', await say());
  await type(from, '1000'); await page.waitForTimeout(100);
  ok(/must be after/.test(await page.locator('[data-co-flash]').textContent().catch(() => '')) && (await st((s) => s.alignments[0].corridor.from)) === 200, 'a start after the end is refused with the reason');
  await type(from, '2+00'); await type(to, ''); await type(from, '');
  ok((await st((s) => ('from' in s.alignments[0].corridor) || ('to' in s.alignments[0].corridor))) === false, 'emptying both boxes takes the range off (the whole alignment)');
  await shot('01-stations.png');

  console.log('\nItem 2: Pick buttons on every station box');
  n0 = await steps();
  ok((await page.locator('[data-co-explorer] [data-co-from="a1"]').locator('xpath=..').locator('[data-sta-pick]').count()) === 1, 'the From box has a Pick button');
  await page.locator('[data-co-from="a1"]').locator('xpath=..').locator('[data-sta-pick]').click(); await page.waitForTimeout(200);
  ok(/Pick|click a place on the alignment/i.test(await say()), 'it says what to click: ' + (await say()).slice(0, 80));
  await click(450, 6);
  ok(Math.abs((await st((s) => s.alignments[0].corridor.from)) - 450) < 0.5, 'a click on the alignment at 450 sets From to 450: ' + (await st((s) => s.alignments[0].corridor.from)));
  ok((await from.inputValue()) === '4+50.00', 'the box shows 4+50.00');
  ok((await steps()) === n0 + 1, 'one undo step');
  await page.locator('[data-co-to="a1"]').locator('xpath=..').locator('[data-sta-pick]').click(); await page.waitForTimeout(200);
  await click(600, -4);
  ok(Math.abs((await st((s) => s.alignments[0].corridor.to)) - 600) < 0.5 && (await to.inputValue()) === '6+00.00', 'To by Pick: 6+00.00');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok((await st((s) => 'to' in s.alignments[0].corridor)) === false && Math.abs((await st((s) => s.alignments[0].corridor.from)) - 450) < 0.5, 'Undo takes the pick back (one step)');
  const settingsPicks = await page.locator('[data-co-settings] [data-sta-pick]').count();
  ok(settingsPicks >= 2, 'the settings below have Pick buttons too (' + settingsPicks + ')');
  await page.locator('[data-co-settings] [data-tpl-range] input').first().fill('3+00'); await page.locator('[data-co-settings] [data-tpl-range] input').first().press('Enter'); await page.waitForTimeout(450);
  ok((await st((s) => s.alignments[0].corridor.from)) === 300, '3+00 in the settings From box gives 300 (it was refused before)');
  await page.locator('[data-co-settings] [data-tpl-range] [data-sta-pick]').last().click(); await page.waitForTimeout(200);
  await click(650, 2);
  ok(Math.abs((await st((s) => s.alignments[0].corridor.to)) - 650) < 0.5, 'the settings To box by Pick: 650');
  await type(page.locator('[data-co-from="a1"]'), ''); await type(page.locator('[data-co-to="a1"]'), '');

  console.log('\nItem 5: the offset assemblies section is a fold, closed, caret right / down');
  const fold = page.locator('[data-co-fold="a1"]');
  ok((await fold.count()) === 1 && !(await fold.evaluate((d) => d.open)), 'it starts closed');
  ok(!(await page.locator('#cv-co-lane').isVisible()), 'its boxes are hidden while it is closed');
  const sum = fold.locator('> summary');
  ok(/offset feature assemblies/i.test(await sum.textContent()), 'the head says Corridor - offset feature assemblies');
  const caret = () => sum.evaluate((s) => { const c = getComputedStyle(s, '::after'), r = s.getBoundingClientRect(), pr = s.parentElement.getBoundingClientRect(); return { transform: c.transform, content: c.content, right: Math.round(pr.right - r.right) }; });
  const c1 = await caret();
  ok(/matrix\(0, -1, 1, 0|matrix\(6\.1\d*e-17, -1, 1/.test(c1.transform) || /matrix\([^)]*-1[^)]*\)/.test(c1.transform), 'closed: the caret is turned to point right (' + c1.transform + ')');
  await shot('02-fold-closed.png');
  await sum.click(); await page.waitForTimeout(250);
  const c2 = await caret();
  ok(await fold.evaluate((d) => d.open) && (await page.locator('#cv-co-lane').isVisible()), 'a click opens it and shows the lane box');
  ok(c2.transform === 'none' || /matrix\(1, 0, 0, 1/.test(c2.transform), 'open: the caret points down (' + c2.transform + ')');
  ok(Math.abs(c1.right) < 40, 'the caret sits at the right end of the head');
  await E(() => window.civilcraft.corridors.open()); await page.waitForTimeout(200);
  ok(await fold.evaluate((d) => d.open), 'a redraw after an edit keeps it open');
  await shot('03-fold-open.png');

  console.log('\nItem 4: no end condition (the simple assembly)');
  const full = await secAt(500);
  ok(full && Math.abs(Math.abs(full.L.y) - 23.8) < 0.1, 'with the daylight the left side reaches the ground at 23.8 ft', full && full.L);
  n0 = await steps();
  await page.locator('[data-co-noend="L"]').check(); await page.waitForTimeout(500);
  const a = await secAt(500);
  ok(a && Math.abs(Math.abs(a.L.y) - 16) < 0.05 && Math.abs(Math.abs(a.R.y) - 23.8) < 0.1, 'No end condition on the left: the left stops at 16 ft, the right still reaches 23.8 ft', a && [a.L.y, a.R.y]);
  ok((await steps()) === n0 + 1, 'one undo step');
  await page.locator('[data-co-noend="R"]').check(); await page.waitForTimeout(500);
  const b = await secAt(500);
  ok(b && Math.abs(Math.abs(b.R.y) - 16) < 0.05, 'and on the right', b && b.R);
  await shot('04-noend.png');
  ok(/stops at the outer edge/.test(await say()), 'it says what it did');

  console.log('\nItem 3: the Add list of templates (nothing pre-chosen) and No end condition by templates');
  await page.locator('[data-co-noend="L"]').uncheck(); await page.locator('[data-co-noend="R"]').uncheck(); await page.waitForTimeout(400);
  await page.locator('[data-co-settings] [data-tpl-on]').check(); await page.waitForTimeout(700);
  await page.locator('[data-co-settings] [data-tpl-on]').scrollIntoViewIfNeeded();
  ok((await page.locator('[data-co-settings] select[data-tpl-add-pick]').count()) === 0, 'no template select sits above the Add button');
  const list = page.locator('[data-co-settings] [data-tpl-add-pick="L0"]');
  ok((await list.count()) === 1 && !(await list.isVisible()), 'the list of templates is hidden until Add is used');
  await page.locator('[data-co-settings] [data-tpl-add="L0"]').scrollIntoViewIfNeeded();
  await shot('05-add-closed.png');
  await page.locator('[data-co-settings] [data-tpl-add="L0"]').click(); await page.waitForTimeout(200);
  ok(await list.isVisible() && (await list.locator('button').count()) >= 3, 'Add shows the templates (' + (await list.locator('button').count()) + ')');
  await shot('06-add-open.png');
  const usesBefore = await st((s) => s.alignments[0].corridor.regions[0].L.uses.length);
  n0 = await steps();
  await list.locator('[data-tpl-add-tpl]').first().click(); await page.waitForTimeout(500);
  ok((await st((s) => s.alignments[0].corridor.regions[0].L.uses.length)) === usesBefore + 1 && (await steps()) === n0 + 1, 'a click on a template adds it to the left side, one undo step');
  const endSel = page.locator('[data-co-settings] [data-tpl-end="L0"]');
  const opts = await endSel.locator('option').allTextContents();
  ok(opts.length >= 3 && /None: stop at the outer edge/.test(opts[1]), 'End condition lists: daylight at the slopes, None: stop at the outer edge, then the templates', opts);
  const tFull = await secAt(500);
  n0 = await steps();
  await endSel.selectOption('__none'); await page.waitForTimeout(600);
  ok((await st((s) => s.alignments[0].corridor.regions[0].L.noEnd)) === true && (await steps()) === n0 + 1, 'None: the side is marked no end condition, one undo step');
  const tNo = await secAt(500);
  ok(tFull && tNo && Math.abs(tNo.L.y) < Math.abs(tFull.L.y) - 1 && Math.abs(tNo.L.y - tNo.lsh.y) < 0.05, 'the left section now ends at its last template edge (' + (tNo && tNo.L.y.toFixed(2)) + ' ft, with the slope it was ' + (tFull && tFull.L.y.toFixed(2)) + ')');
  await shot('07-templates-noend.png');
  await E(() => window.civilcraft.project.undo()); await E(() => window.civilcraft.project.undo()); await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);

  console.log('\nItem 1: Rebuild');
  const v0 = await E(() => window.civilcraft.project.version);
  await page.locator('[data-co-rebuild="a1"]').scrollIntoViewIfNeeded();
  await page.locator('[data-co-rebuild="a1"]').click(); await page.waitForTimeout(400);
  ok(/Rebuilt the corridors on Main St/.test(await say()) && (await E(() => window.civilcraft.project.version)) === v0, 'Rebuild says so and leaves the file as it was');

  console.log('\nItem 7: Name and Start station in Properties');
  await E(() => window.civilcraft.corridors.start('a1')); await page.waitForTimeout(100);
  await page.locator('[data-co-close]').click(); await page.waitForTimeout(300);
  await page.locator('[data-cv-pb-alignment="a1"]').click(); await page.waitForTimeout(500);
  const nameBox = page.locator('[data-props] [data-pg-row="name"]'), startBox = page.locator('[data-props] [data-pg-row="start"]');
  ok((await nameBox.inputValue()) === 'Main St' && (await startBox.inputValue()) === '0+00.00', 'a click on the alignment in the Project browser shows Name and Start station in Properties');
  await shot('08-properties.png');
  n0 = await steps();
  await nameBox.fill('Main Street'); await nameBox.press('Enter'); await page.waitForTimeout(500);
  ok((await st((s) => s.alignments[0].name)) === 'Main Street' && (await steps()) === n0 + 1, 'rename: one undo step');
  await E(() => window.civilcraft.project.change('r', (s) => { s.alignments[0].corridor.from = 200; s.alignments[0].corridor.to = 800; }));
  n0 = await steps();
  const fillBefore = await E(() => window.civilcraft.project.volumes(1).fill);
  await page.locator('[data-props] [data-pg-row="start"]').fill('5+00'); await page.locator('[data-props] [data-pg-row="start"]').press('Enter'); await page.waitForTimeout(700);
  const m1 = await st((s) => ({ start: s.alignments[0].start, pv: s.alignments[0].pvis.map((p) => p.sta), from: s.alignments[0].corridor.from, to: s.alignments[0].corridor.to }));
  ok(m1.start === 500 && m1.pv[0] === 500 && m1.pv[1] === 1500 && m1.from === 700 && m1.to === 1300, 'Start 5+00: the stations move and the profile and the corridor move with them', m1);
  ok((await steps()) === n0 + 1, 'one undo step');
  const fillAfter = await E(() => window.civilcraft.project.volumes(1).fill);
  ok(Math.abs(fillAfter - fillBefore) < 5, 'the same road: the fill is unchanged (' + fillAfter.toFixed(0) + ' vs ' + fillBefore.toFixed(0) + ')');
  await page.locator('[data-props] [data-pg-row="start"]').fill('xyz'); await page.locator('[data-props] [data-pg-row="start"]').press('Enter'); await page.waitForTimeout(300);
  ok((await st((s) => s.alignments[0].start)) === 500, 'text that is not a station changes nothing');
  await shot('09-restation.png');

  console.log('\nItem 8: Station and offset on another alignment');
  await E(() => window.civilcraft.select(null)); await page.waitForTimeout(200);
  await E(() => window.civilcraft.command('measure-sta'));
  await click(450, 0.6);   // the lines: Main Street (starts at 5+00 now: its station 450 + 500 = 950 at x = 450)
  await page.waitForSelector('#cv-mt-measure [data-mt-line]');
  const lineOpts = await page.locator('#cv-mt-measure [data-mt-line] option').allTextContents();
  ok(lineOpts.length >= 2 && lineOpts.some((o) => /Side St/.test(o)) && lineOpts.some((o) => /Main Street/.test(o)), 'the Measure along list holds both alignments', lineOpts);
  await click(300, 20);
  const val = () => E(() => Object.fromEntries([...document.querySelectorAll('#cv-mt-measure [data-mt-v]')].map((d) => [d.dataset.mtV, d.textContent])));
  let s1 = await val();
  ok(/Main Street/.test(s1.line) && s1.sta === '8+00.00', 'on the first alignment: 8+00.00 (it starts at 5+00, 300 ft along)', s1);
  await page.locator('#cv-mt-measure [data-mt-line]').selectOption({ label: lineOpts.find((o) => /Side St/.test(o)) }); await page.waitForTimeout(400);
  s1 = await val();
  ok(/Side St/.test(s1.line) && s1.sta === '3+00.00' && /80\.00 ft right/.test(s1.off), 'a choice in the list moves the same point to Side St: 3+00.00, 80.00 ft right', s1);
  await click(600, 130);
  s1 = await val();
  ok(/Side St/.test(s1.line) && s1.sta === '6+00.00' && /30\.00 ft left/.test(s1.off), 'and the next clicks measure on Side St: 6+00.00, 30.00 ft left', s1);
  await shot('10-measure-other.png');
  await page.locator('#cv-mt-measure [data-mt-another]').click(); await page.waitForTimeout(150);
  await click(200, 0.5);
  await click(200, -15);
  s1 = await val();
  ok(/Main Street/.test(s1.line) && s1.sta === '7+00.00' && /15\.00 ft right/.test(s1.off), 'Pick another line still works: back on Main Street at 7+00.00', s1);
  await page.keyboard.press('Escape');

  console.log('\nSave and reopen');
  await E(() => window.civilcraft.project.change('save', (s) => { const c = s.alignments[0].corridor; c.noEnd = { L: true }; }));
  const file = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(file, 'reopen.civilcraft.json');
  const back = await st((s) => ({ ne: s.alignments[0].corridor.noEnd, start: s.alignments[0].start, name: s.alignments[0].name, from: s.alignments[0].corridor.from }));
  ok(back.ne?.L === true && back.start === 500 && back.name === 'Main Street' && back.from === 700, 'noEnd, name, start station and the corridor range come back after save and reopen', back);
  const old = JSON.parse(MINE); await open(MINE, 'old.civilcraft.json');
  ok(!JSON.stringify(await E(() => window.civilcraft.project.toJSON().alignments)).includes('noEnd') && Math.abs((await secAt(500)).L.y) > 20, 'an old file opens as it was: daylight on both sides, no new keys');
  void old;
  ok(problems.length === 0, 'no console errors', problems);
} finally {
  await browser.close(); admin('down');
  console.log('\n' + pass + ' passed, ' + fail + ' failed; ' + Math.round((Date.now() - t0) / 1000) + ' s');
  process.exitCode = fail ? 1 : 0;
}
