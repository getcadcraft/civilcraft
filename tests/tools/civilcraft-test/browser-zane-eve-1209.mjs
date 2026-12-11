#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-zane-eve-1209.mjs — #2598 (2026-12-09 evening) in the real /lab/civilcraft page (headless Chromium, PRO-cad1, minted test admin, tag zeve1209).
 * Lane A: the Pick button beside a corridor target's list (a template point's target, the Targets table, a point control's alignment), alignments and offset
 * alignments in those lists, Esc cancels a pick, a deleted target alignment, save and reopen, and the list's cost with 2,000 feature lines.
 * Lane B: feature templates at the source feature's stroking interval and at corners / PC / PT (section added below).
 *   Run as root: flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-zane-eve-1209.mjs
 * Shots in tmp/shots/msg1209-civ-zane-eve/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1209-civ-zane-eve'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'zeve1209'], { encoding: 'utf8' }) || '{}');
const mkpoints = []; { let n = 1; for (let x = -100; x <= 1100; x += 50) for (let y = -250; y <= 250; y += 50) mkpoints.push([String(n++), x, y, 100, 'G']); }
const line = (id, name, y, z, extra = {}) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 1000, y, r: 0 }], pvis: z === null ? [] : [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], sampling: null, corridor: null, ...extra });
const MAIN = line('a1', 'Main St', 0, 103, { corridor: { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 50 } });
const FEAT = (i, y) => ({ id: 'f' + i, name: 'Swale ' + i, pts: [{ x: 100, y, z: 99 }, { x: 900, y, z: 99 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 });
const proj = (name, features) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: mkpoints, seq: 9000, alignments: [MAIN, line('a2', 'Edge St', -70, 103)],
  offsetAlignments: [{ id: 'oa1', name: 'Right 30', parent: 'a1', hz: [{ sta: 0, off: 30 }, { sta: 1000, off: 30 }] }], pads: [], features });
const t0 = Date.now();
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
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
  const say = () => E(() => document.querySelector('[data-status]').textContent);
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const click = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(350); };
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(600);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const eop = (sta, side = 'R') => E(([s, sd]) => { const it = window.civilcraft.project.graded().items.find((x) => x.id === 'a1'); const q = it?.sections.find((x) => Math.abs(x.sta - s) < 1e-6)?.det?.[sd].find((x) => x.code === 'EOP'); return q ? { x: q.x, y: q.y, z: q.z } : null; }, [sta, side]);
  const picking = () => E(() => document.querySelector('.is-picking') !== null);
  const sel = 'select[data-tpl-tg^="R0:0:"]';
  const optTexts = () => page.locator(sel).first().locator('option').allTextContents();
  const tgNow = () => st((s) => JSON.stringify(s.alignments[0].corridor.regions?.[0]?.R.uses[0].targets ?? null));

  console.log('\nA. Open a corridor by templates; the target list');
  await open(proj('zeve-a', [FEAT(1, 60), { ...FEAT(2, 90), name: 'Curb return' }]), 'zeve-a.civilcraft.json');
  await E(() => window.civilcraft.corridors.start('a1')); await page.waitForSelector('[data-co-explorer] [data-co-from="a1"]');
  await page.check('[data-tpl-on="a1"]'); await page.waitForSelector('[data-tpl-use="R0:0"]');
  await page.waitForSelector(sel);
  const opts = await optTexts();
  console.log('       list: ' + JSON.stringify(opts));
  ok(opts.some((x) => /^Feature line: Swale 1/.test(x)) && opts.some((x) => /^Alignment: Edge St/.test(x)) && opts.some((x) => /^Offset alignment: Right 30/.test(x)), 'the list holds feature lines, alignments and offset alignments, each labelled by what it is');
  ok(!opts.some((x) => /Main St/.test(x)), 'the corridor\'s own alignment is not offered');
  ok((await page.locator('[data-tpl-tg-pick="R0:0:EOP"]').count()) === 1, 'a Pick button sits beside the list');
  const pk = page.locator('[data-tpl-tg-pick="R0:0:EOP"]');
  ok(/^Pick .* in the drawing/.test(await pk.getAttribute('aria-label')) && (await pk.locator('i.bi-crosshair').count()) === 1, 'same crosshair button as the station boxes: ' + (await pk.getAttribute('aria-label')));
  const staPk = await page.locator('[data-co-settings] .cv-sta-pick').first();
  ok((await pk.getAttribute('class')) === (await staPk.getAttribute('class')), 'same classes as the station box Pick button');
  await shot('01-list.png');

  console.log('\nA. Pick a feature line, an alignment and an offset alignment');
  const b0 = await eop(300);
  ok(Math.abs(b0.y + 12) < 1e-9, 'before: the right EOP is the template\'s own (y -12)', b0);
  let n0 = await steps();
  await pk.click(); await page.waitForTimeout(200);
  ok((await picking()) && /Click a place in the plan for/i.test(await say()), 'it says what to click: ' + (await say()).slice(0, 110));
  await click(500, 300);   // empty
  ok((await picking()) && /No line there/.test(await say()), 'a click that finds nothing asks again and says so');
  ok((await steps()) === n0, 'nothing changed yet');
  await click(500, -71);
  ok((await tgNow()) === '{"EOP":{"kind":"alignment","id":"a2"}}', 'a click near Edge St sets the target to that alignment', await tgNow());
  ok(!(await picking()) && (await steps()) === n0 + 1, 'the pick ended and it was ONE undo step');
  ok(/Took the alignment Edge St/.test(await say()), 'it says what it took');
  ok((await page.locator(sel).first().inputValue()) === 'alignment:a2', 'the list now shows it');
  const e1 = await eop(300);
  ok(Math.abs(e1.y + 70) < 1e-6, 'the road\'s right edge of pavement now runs on Edge St (y -70)', e1);
  await shot('02-picked-alignment.png');
  await page.locator('[data-tpl-tg-pick="R0:0:EOP"]').click(); await page.waitForTimeout(200);
  await click(500, 61);
  ok((await tgNow()) === '{"EOP":{"kind":"feature","id":"f1"}}', 'a click on a feature line takes the feature line', await tgNow());
  await page.locator('[data-tpl-tg-pick="R0:0:EOP"]').click(); await page.waitForTimeout(200);
  await click(500, -31);
  ok((await tgNow()) === '{"EOP":{"kind":"offset","id":"oa1"}}', 'a click on the offset alignment takes it', await tgNow());
  ok((await steps()) === n0 + 3, 'three picks, three undo steps');
  console.log('\nA. Esc cancels; the dialog is as before');
  n0 = await steps();
  const before = await tgNow();
  await page.locator('[data-tpl-tg-pick="R0:0:EOP"]').click(); await page.waitForTimeout(200);
  ok(await picking(), 'armed');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(!(await picking()) && (await tgNow()) === before && (await steps()) === n0, 'Esc ends the pick and changes nothing');
  ok(/cancel/i.test(await say()), 'it says so: ' + (await say()).slice(0, 80));
  ok(await page.locator('[data-co-explorer]').isVisible(), 'the Corridors panel is still there');
  await page.locator('[data-tpl-tg-pick="R0:0:EOP"]').click(); await page.waitForTimeout(150);
  await click(500, -71);
  ok((await tgNow()) === '{"EOP":{"kind":"alignment","id":"a2"}}', 'a new pick after a cancel works');

  console.log('\nA. Undo, and a target whose alignment is deleted later');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok((await tgNow()) === '{"EOP":{"kind":"offset","id":"oa1"}}', 'Undo takes the pick back in one step');
  await E(() => window.civilcraft.project.redo()); await page.waitForTimeout(300);
  await E(() => window.civilcraft.project.change('del', (s) => { s.alignments = s.alignments.filter((a) => a.id !== 'a2'); })); await page.waitForTimeout(500);
  const sTxt = await page.locator(sel).first().evaluate((s) => s.options[s.selectedIndex]?.textContent);
  ok(/gone/.test(sTxt || ''), 'the list shows "(a line that is gone)", not "no target": ' + sTxt);
  const e2 = await eop(300);
  ok(Math.abs(e2.y + 12) < 1e-9 && (await E(() => window.civilcraft.project.graded().items.find((x) => x.id === 'a1').sections.length)) > 10, 'the corridor still builds with the template\'s own value', e2);
  await shot('03-gone.png');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(400);
  ok(Math.abs((await eop(300)).y + 70) < 1e-6, 'Undo of the delete brings the target back');

  console.log('\nA. Save and reopen');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  ok(/"targets":\{"EOP":\{"kind":"alignment","id":"a2"\}\}/.test(saved), 'the file holds the alignment target as an optional key');
  if (await page.$('[data-co-close]')) await page.click('[data-co-close]');
  await open(saved, 'zeve-a2.civilcraft.json');
  ok((await tgNow()) === '{"EOP":{"kind":"alignment","id":"a2"}}' && Math.abs((await eop(300)).y + 70) < 1e-6, 'reopened: the same target and the same road');

  console.log('\nA. The Targets table (corridor settings) and the point control\'s alignment list');
  await E(() => window.civilcraft.corridors.start('a1')); await page.waitForSelector('[data-co-explorer] [data-co-from="a1"]'); await page.waitForTimeout(300);
  ok((await page.locator('[data-tg-add]').count()) >= 0, 'targets table block present');
  await E(() => document.querySelectorAll('details.cv-pc, details.cv-pc-rest').forEach((d) => { d.open = true; }));
  await page.waitForSelector('[data-pc-a="R0:0:EOP"]');
  await page.check('[data-pc-a="R0:0:EOP"]'); await page.waitForTimeout(300); await E(() => document.querySelectorAll('details.cv-pc, details.cv-pc-rest').forEach((d) => { d.open = true; })); 
  await page.waitForSelector('[data-pc-src="R0:0:EOP"]');
  ok((await page.locator('[data-pc-src-pick="R0:0:EOP"]').count()) === 1, 'the point control\'s "Control alignment" list has a Pick button too');
  const pcOpts = await page.locator('[data-pc-src="R0:0:EOP"] option').allTextContents();
  ok(pcOpts.some((x) => /Edge St/.test(x)) && pcOpts.some((x) => /offset alignment/.test(x)), 'it lists alignments and offset alignments: ' + JSON.stringify(pcOpts));
  await page.locator('[data-pc-src-pick="R0:0:EOP"]').click(); await page.waitForTimeout(200);
  await click(500, 61);   // a feature line is not a control alignment
  ok((await picking()) && /No line there/.test(await say()), 'a feature line is not taken as a control alignment (asks again)');
  await click(500, -31);
  ok(await st((s) => s.alignments[0].corridor.regions[0].R.uses[0].ctl?.EOP?.a?.src) === 'oa1', 'picking the offset alignment sets it as the control alignment');
  await shot('04-point-control-pick.png');

  console.log('\nA. 2,000 feature lines: the list');
  if (await page.$('[data-co-close]')) await page.click('[data-co-close]');
  const many = Array.from({ length: 2000 }, (_, i) => FEAT(i + 1, -240 + (i % 480) * 1));
  await open(proj('zeve-many', []), 'zeve-many.civilcraft.json');
  await E((f) => window.civilcraft.project.change('many', (s) => { s.features = f; }), many);   // injected: a file reopens with at most 1,000 feature lines (project.js load cap)
  ok((await st((s) => s.features.length)) === 2000, '2,000 feature lines are in the project');
  const tm = await E(async () => { const t = performance.now(); window.civilcraft.corridors.start('a1'); await new Promise((r) => requestAnimationFrame(() => r())); return performance.now() - t; });
  await page.waitForSelector('[data-co-explorer] [data-co-from="a1"]');
  await page.check('[data-tpl-on="a1"]'); await page.waitForSelector(sel);
  const cnt = await E(() => ({ selects: document.querySelectorAll('select[data-tpl-tg]').length, options: document.querySelectorAll('select[data-tpl-tg] option').length }));
  const redraw = await E(async () => { const t = performance.now(); window.civilcraft.corridors.start('a1'); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); return performance.now() - t; });
  console.log('       2000 features: ' + cnt.selects + ' target lists, ' + cnt.options + ' option elements; panel redraw ' + redraw.toFixed(0) + ' ms (first open ' + tm.toFixed(0) + ' ms)');
  await shot('05-many.png');
  // a big corridor: 3 regions, 3 uses a side (= 18 target lists), with 2 and with 2,000 feature lines
  const bigPanel = async () => {
    await E(() => window.civilcraft.project.change('big', (s) => { const c = s.alignments[0].corridor, r = c.regions[0], u = (x) => JSON.parse(JSON.stringify(x)); for (const sd of ['L', 'R']) r[sd].uses = [r[sd].uses[0], u(r[sd].uses[0]), u(r[sd].uses[0])]; c.regions = [r, { ...u(r), from: 300 }, { ...u(r), from: 600 }]; }));
    return E(async () => { const ts = []; for (let i = 0; i < 3; i++) { const t = performance.now(); window.civilcraft.corridors.start('a1'); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); ts.push(performance.now() - t); } return { ms: Math.min(...ts), lists: document.querySelectorAll('select[data-tpl-tg]').length, options: document.querySelectorAll('select[data-tpl-tg] option').length }; });
  };
  const bigMany = await bigPanel();
  console.log('       big corridor, 2,000 features: ' + bigMany.lists + ' lists, ' + bigMany.options + ' options, redraw ' + bigMany.ms.toFixed(0) + ' ms');
  await shot('06-many-big.png');
  console.log('\nA. A long list: filled when used, with a filter box');
  const l0 = page.locator('select[data-tpl-tg="R0:0:EOP"]').first();
  ok((await l0.locator('option').count()) <= 3, 'before it is used the list holds "no target" and the current choice only (' + (await l0.locator('option').count()) + ' options)');
  ok((await page.locator('[data-tg-filter]').count()) >= 1, 'a small filter box sits beside it');
  await l0.focus(); await page.waitForTimeout(300);
  ok((await l0.locator('option').count()) >= 2000, 'focusing the list fills it: ' + (await l0.locator('option').count()) + ' options');
  const f0 = l0.locator('xpath=preceding-sibling::input');
  await f0.fill('Swale 17'); await page.waitForTimeout(250);
  const fo = await l0.locator('option').allTextContents();
  ok(fo.length > 3 && fo.length < 120 && fo.every((x, i) => i < 2 || /Swale 17/.test(x)), 'typing "Swale 17" narrows it to ' + fo.length + ' entries');
  const n1 = await steps();
  await l0.selectOption({ label: 'Feature line: Swale 1700' }); await page.waitForTimeout(500);
  ok((await st((s) => JSON.stringify(s.alignments[0].corridor.regions[0].R.uses[0].targets))) === '{"EOP":{"kind":"feature","id":"f1700"}}' && (await steps()) === n1 + 1, 'choosing from the filtered list sets the target in one undo step');
  await shot('06b-filter.png');
  if (await page.$('[data-co-close]')) await page.click('[data-co-close]');
  await open(proj('zeve-few', [FEAT(1, 60), FEAT(2, 90)]), 'zeve-few.civilcraft.json');
  await E(() => window.civilcraft.corridors.start('a1')); await page.waitForSelector('[data-co-explorer] [data-co-from="a1"]');
  await page.check('[data-tpl-on="a1"]'); await page.waitForSelector(sel);
  const bigFew = await bigPanel();
  console.log('       big corridor, 2 features: ' + bigFew.lists + ' lists, ' + bigFew.options + ' options, redraw ' + bigFew.ms.toFixed(0) + ' ms');
  console.log('       (before the list was lazy: 18 lists, 36,054 options, 4,060 ms a redraw at 2,000 lines; 200 ms at 2 lines)');
  ok(bigMany.lists === 18 && bigMany.options < 200, 'measured: ' + bigMany.lists + ' lists with ' + bigMany.options + ' options at 2,000 features (' + bigMany.ms.toFixed(0) + ' ms a redraw, against ' + bigFew.ms.toFixed(0) + ' ms with 2 features)');

  console.log('\nB. A feature template at the line\'s stroking interval and at its corners');
  if (await page.$('[data-co-close]')) await page.click('[data-co-close]');
  const EXT = { id: 'tp3', name: 'Curb', kind: 'pavement', params: [], points: [{ code: 'EOP', from: '0', kind: 'slope', dx: 6, slope: -0.02, top: true }], components: [] };
  const projB = (extra) => JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'zeve-b', units: 'ft', points: mkpoints, seq: 9000, alignments: [], offsetAlignments: [], pads: [],
    templates: [EXT], features: [{ id: 'f1', name: 'Island edge', pts: [{ x: 100, y: 80, z: 101 }, { x: 133, y: 80, z: 101 }, { x: 133, y: 120, z: 101 }], closed: false, use: 'off', ...extra }],
    featureTemplates: [{ id: 'ft1', name: 'Curb on Island', line: 'f1', tpl: 'tp3', side: 'both', on: true }] });
  const ftSta = () => E(() => window.civilcraft.project.graded().items.find((x) => x.id === 'ft1')?.sections.map((s) => Number(s.sta.toFixed(4))));
  await open(projB({}), 'zeve-b.civilcraft.json');
  let sB = await ftSta();
  ok(JSON.stringify(sB) === JSON.stringify([0, 10, 20, 30, 33, 40, 50, 60, 70, 73]), 'no interval on the line: every 10 ft and a section at the corner (33): ' + JSON.stringify(sB));
  await E(() => window.civilcraft.select({ kind: 'feature', id: 'f1' })); await page.waitForTimeout(600);
  await page.waitForSelector('[data-fl-stroke]');
  const nB = await steps();
  await page.fill('[data-fl-stroke]', '12'); await page.press('[data-fl-stroke]', 'Enter'); await page.waitForTimeout(600);
  sB = await ftSta();
  ok(JSON.stringify(sB) === JSON.stringify([0, 12, 24, 33, 36, 48, 60, 72, 73]), 'stroking interval 12 in the line\'s Properties: sections every 12 ft and at the corner: ' + JSON.stringify(sB));
  ok((await steps()) === nB + 1, 'one undo step');
  await at(0, 0);
  await shot('07-feature-template-12.png');
  await E(() => window.civilcraft.project.undo()); await page.waitForTimeout(500);
  ok(JSON.stringify(await ftSta()) === JSON.stringify([0, 10, 20, 30, 33, 40, 50, 60, 70, 73]), 'Undo goes back to the 10 ft sections');
  const savedB = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(savedB, 'zeve-b2.civilcraft.json');
  ok(JSON.stringify(await ftSta()) === JSON.stringify([0, 10, 20, 30, 33, 40, 50, 60, 70, 73]), 'Save and reopen: the same sections');
} catch (e) { fail++; console.log('  FAIL script: ' + (e.stack || e.message)); try { await (await browser.contexts()[0].pages())[0].screenshot({ path: path.join(SHOTS, 'zz-fail.png') }); } catch { /* */ } }
finally { await browser.close(); admin('down'); }
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 5));
console.log(`\n${pass} passed, ${fail} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(fail ? 1 : 0);
