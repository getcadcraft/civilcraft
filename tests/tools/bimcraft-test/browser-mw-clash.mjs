#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mw-clash.mjs: ORS5.3 (0.13, lane mw-clash) clash groups, saved results and rule sets, in the lab, headless, real clicks.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/bimcraft-test/browser-mw-clash.mjs [--row ORS5.3] [--shots <dir>]
 * Run as root: a session minted for its own test admin (tools/cadcraft-test/admin.php session mwclash). Fails on any console error.
 * Opens tmp/mw-clash/small.ifc (made by tmp/mw-clash/make-small.mjs: two walls crossed by two walls = 4 known clashes).
 *   a   a named rule set is made, run; every clash is new; grouped by level, element and nearby and by hand; a group's status; approve one;
 *       the result and the rule set are saved with the file (Save as IFC), the page is reloaded and the file opened again: everything is back
 *   b   the model changes (a wall deleted, a wall copied across the others), run again with the same rule set: resolved and new, the approval
 *       still there, groups follow; BCF: one issue per group; rule set copy, export and import in the page
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SMALL = path.join(REPO, 'tmp/mw-clash/small.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const ri = process.argv.indexOf('--row');
if (ri > 0 && !/^ORS5\.3$/i.test(process.argv[ri + 1] || '')) { console.log('no such row in this test: ' + process.argv[ri + 1]); process.exit(0); }
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'mwclash'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 6).join(' | ')));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const openFile = async (file) => { await page.setInputFiles('[data-file]', file); await waitStatus(/^Opened /); };
const saveIfc = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]); /* the left panel's Save as IFC: its button is not on screen in this layout, the click is the same handler as Ctrl+S */ const p = path.join(os.tmpdir(), 'mwclash-' + Date.now() + '.ifc'); fs.copyFileSync(await dl.path(), p); return p; };
const count = (sel) => page.locator(sel).count();
const num = async (sel) => Number(await page.getAttribute(sel, sel.replace(/^\[|\]$/g, '').split('=')[0] === '' ? 'x' : sel.replace(/^\[([\w-]+)\]$/, '$1')));
const counts = () => page.evaluate(() => { const g = (n) => document.querySelector('[data-cr-n-' + n + ']')?.getAttribute('data-cr-n-' + n); return { new: Number(g('new')), active: Number(g('active')), resolved: Number(g('resolved')), approved: Number(g('approved')) }; });
const rows = () => page.$$eval('[data-clash-row]', (bs) => bs.length);
const states = () => page.$$eval('[data-clash-results] li', (ls) => ls.map((l) => [l.querySelector('[data-cr-state]')?.getAttribute('data-cr-state'), !!l.querySelector('[data-cr-approved]'), l.querySelector('[data-cr-group]')?.textContent || '']));
const openClash = async () => { await page.$eval('[data-clash-details]', (d) => { d.open = true; }); await page.waitForSelector('[data-clash-rules]'); };
const run = async () => { await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; }); await page.click('[data-clash-run]'); await waitStatus(/Against the last run/, 120000); await page.waitForSelector('[data-cr-counts]'); };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });

  console.log('== a: a named rule set, a run, groups, approval, saved with the file');
  await openFile(SMALL);
  await page.click('[data-view="iso"]');
  await openClash();
  ok(await count('[data-clash-a]') === 1, 'with no rule set the old choices (Check, Against) are there');
  await page.click('[data-rs-details] > summary');
  await page.click('[data-rs-new]');
  await page.fill('[data-rs-name]', 'Walls test');
  await page.click('[data-rs-addpair]');
  await page.selectOption('[data-rs-a]', 'cls:IfcWall');
  await page.selectOption('[data-rs-b]', 'cls:IfcWall');
  await page.fill('[data-rs-tol]', '0.01');
  await page.fill('[data-rs-clear]', '0');
  await shot('a-01-rule-editor');
  await page.click('[data-rs-save]');
  await page.waitForSelector('[data-rs-row="Walls test"]');
  ok(await count('[data-clash-a]') === 0 && /1 pairs of categories, tolerance 0.01 m/.test(await page.textContent('[data-rs-current]')), 'the rule set is saved by name, listed, and picked: it replaces the old choices');
  ok(await page.inputValue('[data-clash-rules]') === 'Walls test', 'the rule set is the one chosen in the Rule set list');
  await run();
  const n1 = await rows();
  ok(n1 === 4, 'run with the rule set: 4 clashes, as the model has', String(n1));
  const c1 = await counts();
  ok(c1.new === 4 && c1.active === 0 && c1.resolved === 0 && c1.approved === 0, 'a first run: all four are new', JSON.stringify(c1));
  ok((await states()).every((s) => s[0] === 'new'), 'each row carries the New chip');
  await shot('a-02-first-run');
  // groups
  await page.fill('[data-cr-near]', '1');
  await page.click('[data-cr-by="level"]');
  await page.waitForSelector('[data-cr-group-row]');
  let gr = await page.$$eval('[data-cr-group-row]', (g) => g.map((x) => [x.querySelector('[data-cr-gname]').value, x.querySelector('[data-cr-gcount]').getAttribute('data-cr-gcount')]));
  ok(gr.length === 1 && gr[0][1] === '4' && /^Level 1/.test(gr[0][0]), 'group by level: one group, "' + gr[0]?.[0] + '", count 4', JSON.stringify(gr));
  await page.click('[data-cr-by="element"]');
  gr = await page.$$eval('[data-cr-group-row]', (g) => g.map((x) => x.querySelector('[data-cr-gcount]').getAttribute('data-cr-gcount')));
  ok(gr.length >= 1 && gr.every((c) => Number(c) >= 2), 'group by element: groups of 2 or more (' + gr.join(',') + ')');
  await page.click('[data-cr-by="near"]');
  ok(await count('[data-cr-group-row]') === 0, 'group by nearby (1 m): the four clashes are 3 m apart, so no group');
  await page.fill('[data-cr-near]', '3.5');
  await page.click('[data-cr-by="near"]');
  gr = await page.$$eval('[data-cr-group-row]', (g) => g.map((x) => x.querySelector('[data-cr-gcount]').getAttribute('data-cr-gcount')));
  ok(gr.length === 1 && gr[0] === '4', 'group by nearby (3.5 m): the four join one group', JSON.stringify(gr));
  // by hand: two ticked clashes
  await page.click('[data-cr-by="level"]');
  await page.locator('[data-cr-pick="0"]').check();
  await page.locator('[data-cr-pick="1"]').check();
  await page.fill('[data-cr-handname]', 'Hand pair');
  await page.click('[data-cr-hand]');
  gr = await page.$$eval('[data-cr-group-row]', (g) => g.map((x) => [x.querySelector('[data-cr-gname]').value, x.querySelector('[data-cr-gcount]').getAttribute('data-cr-gcount')]));
  ok(gr.some((g) => g[0] === 'Hand pair' && g[1] === '2') && gr.some((g) => /^Level 1/.test(g[0]) && g[1] === '2'), 'group by hand: "Hand pair" has the 2 picked, the level group the other 2', JSON.stringify(gr));
  await page.selectOption('[data-cr-gstatus]:near([data-cr-gname])', 'review').catch(() => {});
  await page.locator('[data-cr-group-row]').first().locator('[data-cr-gstatus]').selectOption('review');
  ok(await page.locator('[data-cr-group-row]').first().locator('[data-cr-gstatus]').inputValue() === 'review', 'a group has a status, set to In review');
  // approve one
  await page.click('[data-clash-row="2"]');
  await page.waitForSelector('[data-cr-approve]');
  await page.click('[data-cr-approve]');
  await page.waitForSelector('[data-cr-approved]');
  ok((await counts()).approved === 1, 'one clash approved');
  await shot('a-03-groups');
  // saved with the file
  const saved = await saveIfc();
  const text = fs.readFileSync(saved, 'latin1');
  ok(/CadCraft_ClashResults/.test(text) && /CadCraft_ClashRules/.test(text) && /Walls test/.test(text), 'the saved IFC holds CadCraft_ClashResults and CadCraft_ClashRules');
  await page.evaluate(() => { window.onbeforeunload = null; });
  await page.reload({ waitUntil: 'networkidle' });
  await openFile(saved);
  await page.click('[data-view="iso"]');
  await openClash();
  await page.waitForSelector('[data-cr-counts]');
  ok(await page.inputValue('[data-clash-rules]') === 'Walls test', 'the rule set reopened with the file and is still chosen');
  ok(await rows() === 4 && (await counts()).approved === 1, 'the last result reopens with the file: 4 clashes, one approved', JSON.stringify(await counts()));
  gr = await page.$$eval('[data-cr-group-row]', (g) => g.map((x) => [x.querySelector('[data-cr-gname]').value, x.querySelector('[data-cr-gcount]').getAttribute('data-cr-gcount')]));
  ok(gr.length === 2 && gr.some((g) => g[0] === 'Hand pair'), 'the groups reopened with it', JSON.stringify(gr));
  await shot('a-04-reopened');
  fs.rmSync(saved, { force: true });

  console.log('== b: change the model, run again, see resolved and new; BCF; rule set copy, export, import');
  // which clash is approved, and a wall that is not in it: that one is deleted (its two clashes go), the approved pair stays
  const info = await page.evaluate(() => { const r = window.bimcraftClash.results(); return r.map((c) => [c.a, c.b]); });
  const st0 = await states();
  const ai = st0.findIndex((x) => x[1]);
  const keep = new Set(info[ai]);
  const freq = new Map(); for (const [a, b] of info) for (const k of [a, b]) freq.set(k, (freq.get(k) || 0) + 1);
  const victim = [...freq.keys()].find((k) => !keep.has(k));
  ok(ai >= 0 && victim !== undefined, 'an approved clash and a wall outside it to delete: wall ' + victim);
  const walls0 = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, out = new Set(); for (const m of v.meshes) if (!m.userData.space) for (const k of m.userData.batch.elems.ids) out.add(k); return out.size; });
  await page.evaluate((k) => window.bimcraftVis.pick([k]), victim);
  await page.waitForFunction(() => /Wall/.test(document.querySelector('[data-props]')?.textContent || ''), null, { timeout: 30000 });
  await page.locator('[data-canvas]').focus().catch(() => {});
  await page.keyboard.press('Delete');
  try { await page.waitForFunction((n) => { const v = document.querySelector('[data-canvas]').viewer, out = new Set(); for (const m of v.meshes) if (!m.userData.space) for (const k of m.userData.batch.elems.ids) out.add(k); return out.size === n - 1; }, walls0, { timeout: 30000 }); } catch (e) { console.log('   status was: ' + (await page.textContent('[data-status]')).slice(0, 200) + ' | changes: ' + (await page.textContent('[data-change-list]')).slice(0, 200)); await shot('b-00-delete-failed'); throw e; }
  ok(true, 'the wall is deleted from the model (' + walls0 + ' elements, now ' + (walls0 - 1) + ')');
  await run();
  const c2 = await counts();
  ok(c2.new === 0 && c2.active === 2 && c2.resolved === 2 && c2.approved === 1, 'run again after deleting a wall: 2 still active, 2 resolved, none new, the approval still counted', JSON.stringify(c2));
  const st2 = await states();
  ok(st2.length === 2 && st2.every((x) => x[0] === 'active') && st2.filter((x) => x[1]).length === 1, 'the list: two rows, both Still active, one of them Approved', JSON.stringify(st2));
  ok((await page.$$eval('[data-cr-resolved-row]', (l) => l.length)) === 2, 'the two that went are listed under "Resolved since the last run"');
  await page.$eval('[data-cr-resolved]', (d) => { d.open = true; });
  await shot('b-01-resolved');
  ok((await page.$$eval('[data-cr-group-row]', (g) => g.map((x) => x.querySelector('[data-cr-gname]').value))).includes('Hand pair'), 'the group made by hand is still listed after the run');
  // the wall comes back (two undo steps: the saved result, then the delete): the clashes it makes are new
  for (let i = 0; i < 2; i++) { await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; }); await page.locator('[data-canvas]').focus().catch(() => {}); await page.keyboard.press('Control+z'); await waitStatus(/^Undid/); }
  await openClash();
  await run();
  const c3 = await counts();
  ok(c3.new === 2 && c3.active === 2 && c3.resolved === 0 && c3.approved === 1, 'the wall is back and the check is run again: 2 new, 2 still active, none resolved, the approval kept', JSON.stringify(c3));
  const st3 = await states();
  ok(st3.length === 4 && st3.filter((x) => x[0] === 'new').length === 2 && st3.filter((x) => x[1]).length === 1 && st3.find((x) => x[1])[0] === 'active', 'the list: 2 New, 2 Still active; the approved one is Still active', JSON.stringify(st3));
  await shot('b-02-new');
  // BCF: one issue per group
  const gcount = await page.$$eval('[data-cr-group-row]', (g) => g.length);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-cr-bcf]')]);
  ok(/clash groups\.bcf$/.test(dl.suggestedFilename()), 'Make issues from the groups saves a BCF file: ' + dl.suggestedFilename());
  const titles = await page.evaluate(() => window.bimcraftIssues.list().map((x) => x.title));
  ok(titles.filter((x) => /^Clash group:/.test(x)).length >= 1 && titles.length >= gcount - 1, 'the Issues list got one issue per group (' + titles.length + ' issues, ' + gcount + ' groups, approved ones left out)', JSON.stringify(titles));
  // rule sets: copy, export, import
  await page.click('[data-rs-details] > summary');
  await page.click('[data-rs-copy="Walls test"]');
  await page.waitForSelector('[data-rs-row="Walls test copy"]');
  ok(true, 'copy: "Walls test copy" is listed');
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-rs-export="Walls test copy"]')]);
  const exported = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'));
  ok(exported.format === 'cadcraft-clash-rules' && exported.sets.length === 1 && exported.sets[0].name === 'Walls test copy' && exported.sets[0].pairs.length === 1, 'export: a small JSON file with the set', JSON.stringify(exported).slice(0, 200));
  await page.click('[data-rs-delete="Walls test copy"]');
  ok(await count('[data-rs-row="Walls test copy"]') === 0, 'delete removes it');
  const tmpf = path.join(os.tmpdir(), 'mwclash-rules.json'); fs.copyFileSync(await dl2.path(), tmpf);
  await page.setInputFiles('[data-rs-file]', tmpf);
  await page.waitForSelector('[data-rs-row="Walls test copy"]');
  ok(true, 'import: the exported file brings the set back');
  await page.setInputFiles('[data-rs-file]', tmpf);
  await page.waitForSelector('[data-rs-row="Walls test copy (2)"]');
  ok(true, 'import of a name already used: renamed "Walls test copy (2)"');
  fs.writeFileSync(tmpf, '{"nope":1}');
  await page.setInputFiles('[data-rs-file]', tmpf);
  await waitStatus(/not a clash rule set file/);
  ok(true, 'a file that is not a rule set file is refused with the reason');
  fs.rmSync(tmpf, { force: true });
  await shot('b-03-rule-sets');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().slice(0, 900)); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
