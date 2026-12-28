#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-surface-offset.mjs — /lab/civilcraft: Offset surface. The button and the typed command, a lowered copy of the existing ground and its spot elevations, the
 * volume against it, a copy of the proposed ground that stays as it was, Stay inside a closed feature line, Undo / Redo, save and open, Use as existing ground,
 * the limits, height 0 and the help topic.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1222 --lab --timeout 600 -- tools/civilcraft-test/browser-surface-offset.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/mw1222'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 800) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const settle = () => E(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))));
  const status = () => E(() => document.querySelector('[data-status]')?.textContent || '');
  const extras = () => E(() => window.civilcraft.project.extraList().map((m) => ({ id: m.id, name: m.name, from: m.from, show: m.show, nPts: m.nPts, nTris: m.nTris })));
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  const X0 = 2000000, Y0 = 600000;
  /** Heights of a surface ('eg', 'fg', 'sf<n>') at places inside triangles and on corners. */
  const spots = (key) => E(([key, X0, Y0]) => { const s = window.civilcraft.project.volSurfaceOf(key); return [[33.3, 44.4], [50, 50], [45, 45], [71.7, 12.9], [20, 30], [88.8, 91.1]].map(([x, y]) => s.elevationAt(X0 + x, Y0 + y)); }, [key, X0, Y0]);
  const diff = async (a, b) => { const x = await spots(a), y = await spots(b); return x.map((v, i) => (v === null || y[i] === null ? null : y[i] - v)); };

  await E(([X0, Y0]) => {
    const p = window.civilcraft.project, pts = [];
    p.state.units = 'ft';
    let n = 1;
    for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) pts.push({ n: String(n++), x: X0 + i * 10, y: Y0 + j * 10, z: 100 + 0.2 * i + 3 * Math.sin((i * 10) / 23) * Math.cos((j * 10) / 31), d: 'GND' });
    p.setPoints(pts, 'grid.csv');
    p.change('Pad', (s) => s.pads.push({ id: 'p1', name: 'Pad A', pts: [[30, 30], [60, 30], [60, 60], [30, 60]].map(([x, y]) => ({ x: X0 + x, y: Y0 + y })), z: 108, cut: 2, fill: 2 }));
    window.civilcraft.command('fit');
  }, [X0, Y0]);
  await settle();

  console.log('\nwhere it is');
  const places = await E(() => [...document.querySelectorAll('[data-cmd="offset-surface"]')].map((b) => ({ text: b.textContent.trim().replace(/\s+/g, ' '), menu: b.getAttribute('role'), in: b.closest('[aria-label]')?.getAttribute('aria-label') || '' })));
  ok(places.length >= 1 && places.some((x) => /Offset surface/.test(x.text)), 'Offset surface is in the page\'s menus', places);
  const typed = await E(() => window.ccInput?.commands?.map?.((c) => c.id).includes('surface.offset-surface'));
  console.log('  note command registered ' + typed + ' places ' + JSON.stringify(places));

  // Surface > More in the default menu style: open the menu that holds the item and click it
  const item = page.locator('[data-cmd="offset-surface"]').first();
  const toggle = item.locator('xpath=ancestor::*[.//*[@aria-haspopup or @aria-expanded] or self::details][1]').locator('[aria-haspopup], [aria-expanded], summary').first();
  await toggle.click(); await settle();
  ok(await item.isVisible(), 'Surface > More shows Offset surface');
  await shot('00-more-menu.png');
  await item.click(); await settle();
  ok(await page.locator('[data-so-panel]').count() === 1, 'the menu item opens the panel');
  await page.click('[data-so-close]'); await settle();

  console.log('\nthe typed command');
  await page.click('[data-plan] canvas >> nth=-1', { position: { x: 20, y: 500 } }).catch(() => {});
  await page.keyboard.press('Escape');
  await page.keyboard.type('OFFSETSURFACE');
  await page.keyboard.press('Enter');
  await settle();
  let opened = await page.locator('[data-so-panel]').count();
  if (!opened) {
    await E(() => window.ccInput.setStyle('drafting')); await settle();
    await page.keyboard.type('OFFSETSURFACE'); await page.keyboard.press('Enter'); await settle();
    opened = await page.locator('[data-so-panel]').count();
    console.log('  note needed the drafting style for the command line');
  }
  ok(opened === 1, 'typing OFFSETSURFACE opens the panel', await status());
  if (!opened) await E(() => window.civilcraft.command('offset-surface'));

  // the Surfaces tab of the tabbed menu style: the Analyze group, under its arrow
  await page.click('[data-so-close]'); await settle();
  await E(() => window.ccInput.setStyle('drafting')); await settle();
  await page.getByRole('tab', { name: 'Surfaces', exact: true }).click(); await settle();
  const inTab = page.locator('.cc-in-item:visible').filter({ hasText: 'Offset surface' });
  ok(await inTab.count() === 0, 'before the arrow is opened the item is not on show');
  await page.locator('.cc-in-panel[aria-label="Analyze"] summary.cc-in-moresum:visible').click(); await settle();
  await shot('00-surfaces-arrow.png');
  ok(await inTab.count() === 1, 'Surfaces tab, Analyze group, under its arrow: Offset surface', await inTab.count());
  await shot('00-surfaces-tab.png');
  await inTab.first().click(); await settle();
  ok(await page.locator('[data-so-panel]').count() === 1, 'it opens the panel from the tab');

  console.log('\nthe panel');
  ok(await page.locator('[data-so-source] option').allTextContents().then((t) => t.join('|') === 'Existing ground|Proposed ground'), 'Surface: existing and proposed ground', await page.locator('[data-so-source] option').allTextContents());
  ok(await page.inputValue('[data-so-height]') === '-0.30' && await page.inputValue('[data-so-name]') === 'Existing ground -0.30', 'height -0.30, name pre-filled', [await page.inputValue('[data-so-height]'), await page.inputValue('[data-so-name]')]);
  ok(/copy of this moment/.test(await page.textContent('[data-so-panel]')), 'the panel says it is a copy of this moment');
  await shot('01-panel.png');

  console.log('\nthe existing ground, -0.30');
  const s0 = await steps();
  await page.click('[data-so-make]'); await settle();
  let list = await extras();
  ok(list.length === 1 && list[0].name === 'Existing ground -0.30' && list[0].show !== false && list[0].from === 'offset', 'a new extra surface, shown', list);
  ok(await steps() === s0 + 1, 'ONE undo step');
  ok(/121 points, 200 triangles/.test(await status()), 'the status line gives the counts', await status());
  ok(await page.locator('[data-xsurfaces] [data-xs]').count() === 1 && /Existing ground -0\.30/.test(await page.textContent('[data-xsurfaces]')), 'it is in the Extra surfaces list');
  const a = list[0].id;
  const d = await diff('eg', a);
  ok(d.every((v) => near(v, -0.3)), 'spot elevations are 0.30 below, in the middle of triangles too', d);
  ok(await page.inputValue('[data-so-name]') === 'Existing ground -0.30 (2)', 'the next name is not a repeat', await page.inputValue('[data-so-name]'));

  console.log('\nVolume between surfaces');
  await E(() => window.civilcraft.command('surface-volume')); await settle();
  await page.selectOption('[data-sv-base]', 'eg'); await page.selectOption('[data-sv-comp]', a); await settle();
  const cut = await page.textContent('[data-sv-cut]'), fill = await page.textContent('[data-sv-fill]');
  ok(/^111\.1 /.test(cut) && /^0(\.0)? /.test(fill), 'cut 111.1 cu yd (10,000 sq ft x 0.30), fill 0', [cut, fill]);
  await shot('02-volume.png');
  await page.click('[data-sv-close]');

  console.log('\nthe proposed ground, +0.50, and the pad changed afterwards');
  if (!(await page.locator('[data-so-panel]').count())) await E(() => window.civilcraft.command('offset-surface'));
  await page.selectOption('[data-so-source]', 'fg');
  await page.fill('[data-so-height]', '+0.50');
  ok(await page.inputValue('[data-so-name]') === 'Proposed ground +0.50', 'the name follows the choice', await page.inputValue('[data-so-name]'));
  await page.click('[data-so-make]'); await settle();
  list = await extras();
  const b = list[1]?.id;
  const dfg = b ? await diff('fg', b) : [];
  ok(list.length === 2 && dfg.every((v) => near(v, 0.5)), 'the copy is the proposed surface, pad included, 0.50 up', [list, dfg]);
  const before = b ? await spots(b) : [];
  ok(near(before[2], 108.5), 'the pad is in the copy', before);
  await E(() => window.civilcraft.project.change('Pad', (s) => { s.pads[0].z = 110; })); await settle();
  const after = b ? await spots(b) : [];
  ok(JSON.stringify(after) === JSON.stringify(before) && near((await spots('fg'))[2], 110), 'the pad moved to 110: the copy did not change', [before[2], after[2]]);

  console.log('\nStay inside a closed feature line');
  await E(([X0, Y0]) => window.civilcraft.project.change('Line', (s) => { (s.features ||= []).push({ id: 'f9', name: 'Limit', closed: true, use: 'off', daylight: false, cut: 2, fill: 2, pts: [[15, 25], [65, 25], [65, 75], [15, 75]].map(([x, y]) => ({ x: X0 + x, y: Y0 + y, z: 100 })) }); }), [X0, Y0]);
  await settle();
  await page.selectOption('[data-so-source]', 'eg');
  await page.fill('[data-so-height]', '-1');
  const outs = await page.locator('[data-so-outline] option').allTextContents();
  ok(outs.includes('Limit'), 'the closed feature line is in the list', outs);
  await page.selectOption('[data-so-outline]', 'ftf9');
  await page.click('[data-so-make]'); await settle();
  list = await extras();
  const c = list[2]?.id;
  const inside = c ? await E(([c, X0, Y0]) => { const s = window.civilcraft.project.volSurfaceOf(c), g = window.civilcraft.project.volSurfaceOf('eg'); const bb = s.stats(); return { area: bb.area2d, in: s.elevationAt(X0 + 40.3, Y0 + 50.1) - g.elevationAt(X0 + 40.3, Y0 + 50.1), out: s.elevationAt(X0 + 80, Y0 + 50), out2: s.elevationAt(X0 + 40, Y0 + 10) }; }, [c, X0, Y0]) : {};
  ok(near(inside.area, 2500, 1e-3) && near(inside.in, -1) && inside.out === null && inside.out2 === null, 'only the inside is copied: 2,500 sq ft, 1.00 below', inside);
  await E(([c]) => { const p = window.civilcraft.project; for (const m of p.extraList()) if (m.id !== c) p.showExtraSurface(m.id, false); window.civilcraft.command('view3d'); }, [c]);
  await page.waitForTimeout(2500);
  await shot('03-inside-3d.png');
  await E(() => window.civilcraft.command('view3d')); await page.waitForTimeout(800);

  console.log('\nUndo and Redo');
  const n3 = (await extras()).length;
  await E(() => window.civilcraft.command('offset-surface')); await settle();
  await page.selectOption('[data-so-outline]', '');
  await page.fill('[data-so-height]', '0');
  ok(await page.inputValue('[data-so-name]') === 'Existing ground copy', 'height 0: the name reads copy', await page.inputValue('[data-so-name]'));
  await page.fill('[data-so-name]', 'Stripped');
  await page.press('[data-so-name]', 'Enter'); await settle();
  list = await extras();
  const z = list[n3]?.id;
  ok(list.length === n3 + 1 && list[n3].name === 'Stripped' && (await diff('eg', z)).every((v) => near(v, 0)), 'a typed name, a plain copy at height 0', list);
  await E(() => window.civilcraft.command('undo')); await settle();
  ok((await extras()).length === n3, 'one Undo removes it');
  await E(() => window.civilcraft.command('redo')); await settle();
  ok((await extras()).some((m) => m.name === 'Stripped'), 'Redo brings it back');

  console.log('\nsave, open, Use as existing ground');
  const names = (await extras()).map((m) => m.name);
  const file = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'offset.civilcraft.json'); }, file);
  await page.waitForFunction((n) => window.civilcraft.project.extraList().length === n, names.length, { timeout: 15000 }).catch(() => {});
  ok(JSON.stringify((await extras()).map((m) => m.name)) === JSON.stringify(names), 'opened again: the copies are there', await extras());
  const low = (await extras())[0];
  const was = await spots(low.id);
  await page.click('[data-xsurfaces] [data-xs="' + low.id + '"] button:has-text("Use as existing ground")'); await settle();
  ok(await E(() => window.civilcraft.project.state.surface.name) === low.name && (await spots('eg')).every((v, i) => near(v, was[i])), 'Use as existing ground: the copy is the ground', await E(() => window.civilcraft.project.state.surface.name));

  console.log('\nthe limit, and refusals');
  await E(() => { const p = window.civilcraft.project, t = { pts: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }], faces: [[0, 1, 2]] }; p.addExtraSurfaces('fill', Array.from({ length: 24 - p.extraList().length }, (_, i) => ({ name: 'S' + i, ...t }))); });
  if (!(await page.locator('[data-so-panel]').count())) await E(() => window.civilcraft.command('offset-surface'));
  await settle();
  await page.fill('[data-so-height]', '-0.30');
  const s1 = await steps();
  await page.click('[data-so-make]'); await settle();
  ok((await extras()).length === 24 && await steps() === s1 && /as many extra surfaces/.test(await page.textContent('[data-so-why]')), 'a full list: refused in words, nothing made', await page.textContent('[data-so-panel]'));
  await page.fill('[data-so-height]', 'abc');
  await page.click('[data-so-make]'); await settle();
  ok(/Type the height/.test(await page.textContent('[data-so-why]')) && await steps() === s1, 'a wrong height: refused in words');
  await shot('04-refused.png');

  console.log('\na large surface');
  await E(() => {
    const p = window.civilcraft.project, n = 160, pts = [], faces = [];
    while (p.extraList().length > 1) p.removeExtraSurface(p.extraList()[0].id);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pts.push({ x: i, y: j, z: Math.sin(i / 9) });
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; faces.push([a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]); }
    p.addExtraSurfaces('big', [{ name: 'Big', pts, faces }]);
    window.__busy = [];
    window.civilcraft.command('offset-surface');
    new MutationObserver(() => { const c = document.querySelector('.shell-busy'); if (c) window.__busy.push(c.textContent.replace(/\s+/g, ' ')); }).observe(document.body, { childList: true, subtree: true });
  });
  await settle();
  const big = (await extras()).find((m) => m.name === 'Big').id;
  await page.selectOption('[data-so-source]', big);
  await page.fill('[data-so-height]', '-2');
  await page.click('[data-so-make]');
  await page.waitForFunction(() => window.civilcraft.project.extraList().some((m) => m.name === 'Big -2.00'), null, { timeout: 30000 }).catch(() => {});
  await settle();
  const card = await E(() => ({ seen: window.__busy[0] || '', left: !!document.querySelector('.shell-busy') }));
  ok(/Making the offset surface/.test(card.seen) && !card.left && (await extras()).some((m) => m.name === 'Big -2.00' && m.nTris === 51200), 'a 51,200 triangle surface: the busy card shows and goes, the copy is made', card);

  console.log('\nhelp');
  await page.click('[data-so-help]'); await page.waitForTimeout(1500);
  const help = await E(() => document.body.innerText.includes('Offset a surface'));
  ok(help, 'the Help link opens the topic with Offset a surface');
  await shot('05-help.png');
} catch (e) { fail++; console.log('  FAIL stopped: ' + e.message); }
finally { await browser.close(); }
ok(!problems.length, 'no console or page errors', [...new Set(problems)]);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
