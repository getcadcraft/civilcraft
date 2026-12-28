#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-flatten-pipe.mjs: MW.1260 on the real page (/lab/civilcraft, the sample site): Flatten a design feature line
 * (typed, first, lowest, highest, a stretch picked in the vertex table), an elevation point at a typed station and at a
 * click (straight and arc), daylight following, undo; a pipe's typed Slope and Length, the problem list and refusals.
 *   tools/gpu-remote/run.sh --session <name> --lab --timeout 600 -- tools/civilcraft-test/browser-mw-flatten-pipe.mjs
 * Shots in tmp/shots/mw-1260/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw-1260'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' : ' + JSON.stringify(x).slice(0, 600) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (s) => page.screenshot({ path: path.join(SHOTS, s) });
  await page.click('[data-sample]');
  await page.click('[data-import][open] [data-imp-ok]');
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 50).catch(async (e) => { await page.screenshot({ path: path.join(SHOTS, '00-nosample.png') }); console.log('  state', JSON.stringify(await page.evaluate(() => ({ n: window.civilcraft.project.points.length, open: [...document.querySelectorAll('dialog[open], [role="dialog"]')].map((d) => d.outerHTML.slice(0, 200)), said: [...document.querySelectorAll('[data-status], [role="status"]')].map((x) => x.textContent).join(' | ') }))), JSON.stringify(problems)); throw e; });
  await page.waitForTimeout(800);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }

  // the sample site, plus a closed design line (daylit), an open line with an arc, and a storm run
  const base = await E(() => {
    const p = window.civilcraft.project, P = p.points, xs = P.map((q) => q.x), ys = P.map((q) => q.y), zs = P.filter((q) => Number.isFinite(q.z)).map((q) => q.z);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, W = Math.max(...xs) - Math.min(...xs), z = Math.round(zs.reduce((a, b) => a + b, 0) / zs.length), u = W / 400;
    const at = (dx, dy, dz) => ({ x: cx + dx * u, y: cy + dy * u, z: z + dz });
    p.change('setup', (s) => {
      s.features.push({ id: 'f901', name: 'Pad edge', closed: true, use: 'design', daylight: true, cut: 2, fill: 3, pts: [at(-90, -20, 1), at(-30, -20, 3), at(-30, 30, 2), at(-90, 30, 4)] });
      const c0 = at(10, -40, 0), c1 = at(90, -40, 2);
      s.features.push({ id: 'f902', name: 'Curb', closed: false, use: 'design', daylight: false, cut: 2, fill: 3, pts: [{ ...c0, b: 0.3 }, c1, at(90, 0, 3)] });
      const st = (id, name, dx, dy) => ({ id, name, x: cx + dx * u, y: cy + dy * u, rim: z + 10, sumpDepth: 0, dia: 48 });
      s.network = { name: 'Storm', type: 'storm', rules: { minSlope: 0.005, minCover: 2, minDrop: 0.1 },
        structures: [st('s1', 'S1', -60, 70), st('s2', 'S2', -10, 70), st('s3', 'S3', -10, 110), st('s4', 'S4', 40, 70)],
        pipes: [{ id: 'q1', name: 'P1', from: 's1', to: 's2', dia: 12, invUp: z + 5, invDn: z + 4 }, { id: 'q2', name: 'P2', from: 's2', to: 's3', dia: 12, invUp: z + 3.8, invDn: z + 3 }] };
    });
    window.civilcraft.setTool('select'); window.civilcraft.command('fit');
    return { z, u };
  });
  await page.waitForTimeout(600);
  const feat = (id) => E((id) => window.civilcraft.project.state.features.find((f) => f.id === id), id);
  const net = () => E(() => window.civilcraft.project.state.network);
  const undoN = () => E(() => window.civilcraft.project.undoStack.length);
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(350); };
  const status = () => E(() => [...document.querySelectorAll('[data-status], [role="status"]')].map((x) => x.textContent).join(' | '));
  const clickPlan = async (x, y) => { const q = await E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]); await page.mouse.click(q.x, q.y); await page.waitForTimeout(400); };
  const zs = async (id) => (await feat(id)).pts.map((p) => p.z);
  const daylight = () => E(() => { const it = window.civilcraft.project.graded().items.find((x) => x.id === 'f901'); return JSON.stringify((it?.rays || []).map((r) => [Math.round(r.x * 100), Math.round(r.y * 100)])); });
  const flat = async (to, val) => { await page.selectOption('[data-fl-flat-to]', to); if (val !== undefined) await page.fill('[data-fl-flat-z]', String(val)); await page.click('[data-fl-flat-go]'); await page.waitForTimeout(350); };
  const enter = async (sel, val) => { await page.fill(sel, String(val)); await page.press(sel, 'Enter'); await page.waitForTimeout(400); };
  const Z = base.z;

  console.log('\nFlatten');
  let f = await feat('f901');
  await clickPlan((f.pts[0].x + f.pts[1].x) / 2, f.pts[0].y);
  ok(await E(() => window.civilcraft.sel?.id) === 'f901', 'a click on the plan picks the design line', await E(() => window.civilcraft.sel));
  ok(await page.locator('[data-fl-flat-go]').isVisible() && await page.locator('[data-fl-ep-go]').isVisible(), 'Properties has Flatten and Add elevation point');
  const before = await zs('f901'), day0 = await daylight(), n0 = await undoN();
  await flat('value', Z + 1.5);
  ok((await zs('f901')).every((z) => near(z, Z + 1.5)), 'typed height: every vertex takes it', await zs('f901'));
  ok(await undoN() === n0 + 1 && await daylight() !== day0, 'one undo step, and the daylight slopes follow');
  await shot('01-flat.png');
  await undo();
  ok(JSON.stringify(await zs('f901')) === JSON.stringify(before) && await daylight() === day0, 'undo puts both back');
  for (const [to, want] of [['first', before[0]], ['lowest', Math.min(...before)], ['highest', Math.max(...before)]]) {
    await flat(to); ok((await zs('f901')).every((z) => near(z, want)), to + ': ' + want, await zs('f901')); await undo();
  }
  await page.click('[data-fl-table] [data-fl-vsel="1"]'); await page.click('[data-fl-table] [data-fl-vsel="2"]');
  ok((await page.textContent('[data-fl-flat-stretch]')).includes('from'), 'two vertices picked in the table', await page.textContent('[data-fl-flat-stretch]'));
  await shot('02-picked.png');
  await flat('value', Z + 9);
  let now = await zs('f901');
  ok(near(now[1], Z + 9) && near(now[2], Z + 9) && near(now[0], before[0]) && near(now[3], before[3]), 'only the stretch between them', now);
  await undo();

  console.log('\nElevation point');
  const curb = await feat('f902');
  await E(() => window.civilcraft.select({ kind: 'feature', id: 'f902' })); await page.waitForTimeout(300);
  const lens = await E(async () => { const m = await import(new URL('/assets/apps/civilcraft/dev/featureline.js', location.origin).href).catch(() => null); if (!m) return null; return m.stations(window.civilcraft.project.state.features.find((x) => x.id === 'f902')); });
  const chord = Math.hypot(curb.pts[1].x - curb.pts[0].x, curb.pts[1].y - curb.pts[0].y), th = 4 * Math.atan(0.3), arcL = (chord / (2 * Math.sin(th / 2))) * th;
  const L1 = lens?.[1] ?? arcL, n1 = await undoN();
  ok(near(L1, arcL, 1e-6), 'the first segment is the arc', [L1, arcL]);
  const sta = Math.round(arcL / 4 * 100) / 100;
  await enter('[data-fl-ep-sta]', sta.toFixed(2));
  let c = await feat('f902');
  ok(c.pts.length === 4 && c.pts[1].ep === true && near(c.pts[1].z, curb.pts[0].z + (curb.pts[1].z - curb.pts[0].z) * sta / arcL, 1e-6), 'on the arc: a marked vertex at the height the line had', c.pts);
  ok(await undoN() === n1 + 1 && await page.locator('[data-fl-ep="1"]').count() === 1 && await page.locator('[data-fl-table] [data-fl-vsel="1"]').count() === 1, 'one undo step; one row marked EP', await page.locator('[data-fl-table] [data-fl-vsel="1"]').count());
  const R = chord / (2 * Math.sin(th / 2)), k = (1 - 0.09) / (4 * 0.3), O = { x: (curb.pts[0].x + curb.pts[1].x) / 2 - k * (curb.pts[1].y - curb.pts[0].y), y: (curb.pts[0].y + curb.pts[1].y) / 2 + k * (curb.pts[1].x - curb.pts[0].x) };
  await page.locator('[data-fl-table]').screenshot({ path: path.join(SHOTS, '03-table.png') });
  await page.locator('[data-fl-ep-box]').scrollIntoViewIfNeeded(); await shot('03-tools.png');
  ok(near(Math.hypot(c.pts[1].x - O.x, c.pts[1].y - O.y), R, 1e-6), 'the point is on the same circle');
  const zIn = page.locator('[data-fl-table] tr[data-fl-row="1"] input').first();
  await zIn.fill(String(Z + 7)); await zIn.press('Enter'); await page.waitForTimeout(400);
  c = await feat('f902');
  ok(near(c.pts[1].z, Z + 7, 1e-3) && near(c.pts[0].z, curb.pts[0].z) && near(c.pts[2].z, curb.pts[1].z) && near(c.pts[2].x, curb.pts[1].x), 'a new height changes only the point; the plan stays', c.pts);
  await shot('03-point.png');
  await undo(); await undo();
  ok((await feat('f902')).pts.length === 3, 'two undos take the height and the point out');
  await enter('[data-fl-ep-sta]', '999999'); ok((await feat('f902')).pts.length === 3, 'past the end: refused', await status());
  await enter('[data-fl-ep-sta]', 'abc'); ok((await feat('f902')).pts.length === 3, 'not a station: refused');
  f = await feat('f902');
  await page.click('[data-fl-ep-pick]'); await page.waitForTimeout(200);
  await clickPlan(f.pts[2].x, (f.pts[1].y + f.pts[2].y) / 2);
  c = await feat('f902');
  ok(c.pts.length === 4 && c.pts[2].ep === true && near(c.pts[2].x, f.pts[2].x, 1e-6) && near(c.pts[2].z, f.pts[1].z + (f.pts[2].z - f.pts[1].z) * (c.pts[2].y - f.pts[1].y) / (f.pts[2].y - f.pts[1].y), 1e-6), 'Click on the line: a point on the straight, on its grade', c.pts);
  await undo();

  console.log('\nThe Feature lines commands');
  await E(() => window.civilcraft.command('fl-flatten')); await page.waitForTimeout(400);
  ok(await page.locator('[data-flt-panel="fl-flatten"] [data-fl-flat-go]').count() === 1, 'Flatten line opens its panel on the picked line');
  await E(() => document.querySelector('[data-flt-close]').click());
  await E(() => window.civilcraft.command('fl-elevpoint')); await page.waitForTimeout(400);
  ok(await page.locator('[data-flt-panel="fl-elevpoint"] [data-fl-ep-go]').count() === 1, 'Elevation point opens its panel');
  await E(() => document.querySelector('[data-flt-close]').click());

  console.log('\nPipe slope and length');
  let N = await net();
  await clickPlan((N.structures[0].x + N.structures[1].x) / 2, N.structures[0].y);
  ok(await E(() => window.civilcraft.sel?.id) === 'q1', 'a click on the plan picks the pipe', await E(() => window.civilcraft.sel));
  const row = (id) => page.locator('[data-pg-row="' + id + '"]').first();
  const grid = await row('slope').count() > 0;
  const box = async (id, alt) => (grid ? (await row(id).evaluate((e) => (e.matches('input') ? null : 1)) ? row(id).locator('input').first() : row(id)) : page.locator(alt));
  const type = async (id, alt, v) => { const b = await box(id, alt); await b.fill(String(v)); await b.press('Enter'); await page.waitForTimeout(500); };
  const len0 = Math.hypot(N.structures[1].x - N.structures[0].x, N.structures[1].y - N.structures[0].y), n2 = await undoN();
  await type('slope', '#cv-pp-slope', '1.00%');
  let M = await net();
  ok(near(M.pipes[0].invDn, N.pipes[0].invUp - 0.01 * len0, 1e-6) && M.pipes[0].invUp === N.pipes[0].invUp && M.structures[1].x === N.structures[1].x, 'Slope 1.00%: the lower invert moves; upper and length stay', M.pipes[0]);
  ok(await undoN() === n2 + 1, 'one undo step');
  await shot('04-slope.png');
  await type('slope', '#cv-pp-slope', '0.1');
  ok((await page.locator('#cv-props, [data-props]').first().innerText()).includes('flatter than the minimum'), 'under the least slope: taken and listed', (await status()));
  await undo(); await undo();
  ok(near((await net()).pipes[0].invDn, N.pipes[0].invDn), 'undone');
  const longer = Math.round((len0 * 1.3) * 100) / 100;
  await type('length', '#cv-pp-len', longer);
  M = await net();
  const s2 = M.structures[1], L = Math.hypot(s2.x - M.structures[0].x, s2.y - M.structures[0].y);
  ok(near(L, longer, 1e-6) && near(s2.y, N.structures[1].y, 1e-6), 'Length: the lower structure moves along the pipe', [L, longer]);
  ok(near((M.pipes[0].invUp - M.pipes[0].invDn) / L, (N.pipes[0].invUp - N.pipes[0].invDn) / len0, 1e-9) && M.pipes[1].invUp === N.pipes[1].invUp, 'the slope is kept; the other pipe keeps its inverts');
  await shot('05-length.png');
  await undo();
  ok((await net()).structures[1].x === N.structures[1].x && near((await net()).pipes[0].invDn, N.pipes[0].invDn), 'one undo puts structure and invert back');
  const n3 = await undoN();
  await type('length', '#cv-pp-len', Math.round(len0 * 2.4));
  ok(await undoN() === n3 && (await status()).includes('would run into'), 'a length across another structure is refused', await status());
  await type('length', '#cv-pp-len', '0');
  ok(await undoN() === n3, 'zero length is refused', await status());
  await shot('06-end.png');
  ok(!problems.length, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL the run stopped: ' + e.stack); } finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
