// SPDX-License-Identifier: Apache-2.0
/**
 * browser-slope-tied.mjs — MW.1286 on /lab/civilcraft: a slope to a surface that stays tied to its feature line. Ground flat at 100 (survey points
 * every 10 m), a bank top from (40,100) to (160,100) at 104, right side (south). 2:1 (2 across to 1 down) → the daylight line is 8 out at y = 92;
 * levels up 1 → 10 out (90); 3:1 → 12 out (88). Every expected figure is that arithmetic.
 *   tools/gpu-remote/run.sh --session mw1286 --lab --timeout 600 -- tools/civilcraft-test/browser-slope-tied.mjs
 * Shots in tmp/shots/mw1286/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw1286'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 0.05) => Number.isFinite(a) && Math.abs(a - b) <= e;

const pts = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 200; y += 10) pts.push([String(n++), x, y, 100, 'G']); }
const num = (x, y) => String(pts.findIndex((p) => p[1] === x && p[2] === y) + 1);
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'mw1286', units: 'm', points: pts, seq: 900, alignments: [], pads: [],
  features: [{ id: 'f1', name: 'Bank top', pts: [{ x: 40, y: 100, z: 104 }, { x: 160, y: 100, z: 104 }], closed: false, use: 'off' }] });

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const open = async (text) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'mw1286.civilcraft.json'); }, text);
    await wait(900);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(); }
    await E(() => { window.civilcraft.setTool('select'); window.civilcraft.command('fit'); }); await wait();
  };
  const F = (id) => E((id) => JSON.parse(JSON.stringify((window.civilcraft.project.state.features || []).find((f) => f.id === id) || null)), id);
  const all = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.features)));
  const steps = () => E(() => window.civilcraft.project.undoStack.length);
  const Y = async (id) => (await F(id))?.pts[0].y;
  const select = async (id) => { await E((i) => { document.activeElement?.blur?.(); window.civilcraft.select({ kind: 'feature', id: i }); }, id); await wait(); };
  const at = (x, y) => E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]);
  const drag = async (from, to) => {   // Alt: no snapping
    const a = await at(...from), b = await at(...to);
    await page.mouse.move(a.x, a.y); await page.keyboard.down('Alt'); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Alt'); await wait();
  };
  const ctrlZ = async () => { await E(() => document.activeElement?.blur?.()); await page.locator('[data-plan] canvas').last().focus().catch(() => {}); await page.keyboard.press('Control+z'); await wait(); };
  const props = () => page.locator('[data-fl-tie]');
  const slopeRun = async (id, { keep = true, surf = 'eg', make = 'line' } = {}) => {
    await select(id);
    await page.click('[data-fl-tool="fl-slope"]'); await page.waitForSelector('[data-flt-panel="fl-slope"]');
    await page.fill('#cv-fl-sl-s0', '2:1'); await page.fill('#cv-fl-sl-s1', '2:1');
    await page.selectOption('#cv-fl-sl-surf', surf); await page.selectOption('#cv-fl-sl-make', make);
    const box = page.locator('[data-fl-sl-keep]');
    if (keep !== await box.isChecked()) await box.click();
    await shot('01-panel');
    await page.click('[data-fl-slope-go]'); await wait(600);
  };

  console.log('\nMake it, tied');
  await open(FILE);
  await select('f1'); await page.click('[data-fl-tool="fl-slope"]'); await page.waitForSelector('[data-fl-sl-keep]');
  ok(await page.locator('[data-fl-sl-keep]').isChecked(), 'Keep tied is ticked to begin with');
  await page.click('[data-flt-close]'); await wait();
  await slopeRun('f1');
  let list = await all();
  const id = list.find((f) => f.id !== 'f1')?.id;
  let d = await F(id);
  ok(d?.slopeFrom?.source === 'f1' && d.slopeFrom.to === 'end' && d.use === 'off' && near(d.pts[0].y, 92) && near(d.pts.at(-1).y, 92), 'the daylight line at y = 92, tied to the bank top', d && [d.slopeFrom, d.pts[0]]);
  await E(() => { window.civilcraft.select(null); window.civilcraft.command('fit'); }); await wait();
  await shot('02-mark');
  await select(id); await page.locator('[data-fl-tie]').scrollIntoViewIfNeeded(); await shot('02b-mark-selected');

  console.log('\nFollow the source');
  await select('f1');
  let n = await steps();
  await drag([40, 100], [40, 97]);
  let s = await F('f1');
  ok(near(s.pts[0].y, 97, 0.3) && near(await Y(id), s.pts[0].y - 8, 0.4) && await steps() === n + 1, 'dragged a vertex 3 m: the daylight line is worked out again, one step', [s.pts[0].y, await Y(id), await steps() - n]);
  await shot('03-dragged');
  await ctrlZ();
  ok((await F('f1')).pts[0].y === 100 && near(await Y(id), 92), 'ONE Ctrl+Z puts both back', [(await F('f1')).pts[0].y, await Y(id)]);
  await select('f1'); n = await steps();
  await page.fill('#cv-fl-raise', '1'); await page.press('#cv-fl-raise', 'Enter'); await wait();
  ok((await F('f1')).pts[0].z === 105 && near(await Y(id), 90) && await steps() === n + 1, 'levels raised 1 m: 10 out (y = 90), one step', [await Y(id), await steps() - n]);
  await ctrlZ();
  ok((await F('f1')).pts[0].z === 104 && near(await Y(id), 92), 'one Ctrl+Z puts both back');

  console.log('\nProperties: edit slope, update now, hand edit, untie');
  await select(id);
  let text = await props().innerText();
  ok(/Tied to Bank top, 2:1, Existing ground/.test(text), 'Properties: ' + text.split('\n')[0]);
  await shot('04-props');
  await page.fill('[data-fl-tie-s0]', '3:1'); await page.fill('[data-fl-tie-s1]', '3:1'); await page.click('[data-fl-tie-slope]'); await wait();
  ok(near(await Y(id), 88), 'Edit slope 3:1: the line moves out to y = 88', await Y(id));
  await shot('05-slope3');
  await select(id); n = await steps();
  await page.click('[data-fl-tie-update]'); await wait();
  ok(near(await Y(id), 88) && await steps() === n, 'Update now on an up-to-date line changes nothing');
  await ctrlZ();
  ok(near(await Y(id), 92), 'undo takes the slope change back', await Y(id));
  await select(id);
  const before = JSON.stringify((await F(id)).pts), p0 = (await F(id)).pts[0];
  await drag([p0.x, p0.y], [p0.x, p0.y - 6]);
  ok(await page.locator('.cv-ask').count() === 1 && /Untie and edit\?/.test(await page.locator('.cv-ask').innerText()), 'dragging a tied line asks "Untie and edit?"');
  await shot('06-ask');
  await page.click('.cv-ask [data-key="cancel"]'); await wait();
  ok(JSON.stringify((await F(id)).pts) === before && !!(await F(id)).slopeFrom, 'Cancel: nothing changed');
  await select(id); await drag([p0.x, p0.y], [p0.x, p0.y - 6]);
  await page.click('.cv-ask [data-key="untie"]'); await wait();
  ok(!(await F(id)).slopeFrom && near((await F(id)).pts[0].y, 86, 0.4), 'Untie and edit: the vertex moved, the line is plain', (await F(id)).pts[0]);
  await ctrlZ();
  ok(!!(await F(id)).slopeFrom && near(await Y(id), 92), 'one Ctrl+Z: back and tied');
  await select(id); await page.click('[data-fl-tie-untie]'); await wait();
  ok(!(await F(id)).slopeFrom && await props().count() === 0, 'Untie: a plain line, the tie block goes');
  await shot('07-untied');
  await ctrlZ();
  ok(!!(await F(id)).slopeFrom, 'undo: tied again');

  console.log('\nThe ground changes');
  const was = JSON.stringify((await F(id)).pts);
  // a survey point (not a Create points design point): a PNEZD row pasted in place (Ctrl+Shift+V)
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await E(async () => { document.activeElement?.blur?.(); window.civilcraft.select(null); await navigator.clipboard.writeText('999,92,100,101,G'); });
  n = await steps();
  await page.keyboard.press('Control+Shift+V'); await wait(1200);
  d = await F(id);
  const added = await E(() => { const q = window.civilcraft.project.points.at(-1); return [q.x, q.y, q.z]; });
  ok(await E(() => window.civilcraft.project.points.length) === pts.length + 1 && near(added[0], 100) && near(added[1], 92), 'a survey point added at (100, 92), elevation 101', added);
  // the ground there is now 101: the slope meets it sooner, at 6.4 out (worked by hand: 104 − d/2 = 100 + d/8 → d = 6.4, y = 93.6)
  ok(d.pts.some((q) => near(q.x, 100, 0.6) && near(q.y, 93.6, 0.3)) && JSON.stringify(d.pts) !== was && await steps() === n + 1, 'the line follows the ground: y = 93.6 at x = 100, one step', d.pts.filter((q) => Math.abs(q.x - 100) < 6));
  await shot('08-ground');
  await E(() => window.civilcraft.command('undo')); await wait();
  ok(await E(() => window.civilcraft.project.points.length) === pts.length && JSON.stringify((await F(id)).pts) === was, 'one undo takes the point and the change of the line');

  console.log('\nSave, reopen');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(saved);
  ok((await F(id))?.slopeFrom?.source === 'f1' && !(await E(() => window.civilcraft.project.dirty)), 'reopened: still tied, and opening changed nothing');
  await select('f1'); await drag([160, 100], [160, 96]);
  const last = async (i) => (await F(i)).pts.at(-1).y;
  ok(near(await last(id), (await last('f1')) - 8, 0.4) && await last('f1') < 97, 'after reopening it still follows', [await last('f1'), await last(id)]);
  await ctrlZ();

  console.log('\nSource deleted');
  await select('f1'); await E(() => window.civilcraft.command('delete')); await wait();
  ok(!(await F('f1')) && near(await Y(id), 92), 'the source deleted: the result stays');
  await select(id);
  ok(/Source line deleted: no longer tied/.test(await page.locator('[data-fl-tie-gone]').innerText()), 'Properties say the source line was deleted');
  await shot('09-gone');

  console.log('\nRefused and unticked');
  await open(FILE);
  await slopeRun('f1', { surf: 'fg', make: 'area' });
  ok((await all()).length === 1, 'a graded slope to the proposed surface with Keep tied makes nothing');
  await page.click('[data-flt-close]').catch(() => {}); await wait();
  await slopeRun('f1', { keep: false });
  list = await all();
  ok(list.length === 2 && !('slopeFrom' in list[1]) && near(list[1].pts[0].y, 92), 'unticked: a plain one-time line', list[1]);
  await select('f1'); await drag([40, 100], [40, 97]);
  ok(near(await Y(list[1].id), 92), 'and it does not follow');
  await ctrlZ();
  await slopeRun('f1', { make: 'area' });
  list = await all();
  const a = list[2];
  ok(a?.closed && a.use === 'design' && a.slopeFrom?.make === 'area', 'a graded slope to the existing ground is tied too', a && [a.closed, a.use]);
  await select('f1'); await page.fill('#cv-fl-raise', '1'); await page.press('#cv-fl-raise', 'Enter'); await wait();
  ok(near(Math.min(...(await F(a.id)).pts.map((q) => q.y)), 90), 'and follows: toe at y = 90', Math.min(...(await F(a.id)).pts.map((q) => q.y)));
  await shot('10-area');

  ok(!problems.length, 'no page or console errors', problems);
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); }
finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
