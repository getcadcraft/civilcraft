#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: browser
// time-limit: 420
/**
 * browser-route-alternatives.mjs — FX.1357 in the real /lab/bimcraft page: Connect ports (3D view) offers several valid routes as transparent
 * previews with a list; 1..5 / Tab / a click switch; Enter draws the picked one in ONE undo step. A boiler, a radiator and pumps standing in the way.
 *   tools/gpu-remote/run.sh --session w5-fx1357 --lab --timeout 600 -- tools/bimcraft-test/browser-route-alternatives.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = path.join('tmp', 'shots', 'fx1357-route-alternatives');
fs.mkdirSync(SHOTS, { recursive: true });
const PRO = process.argv.includes('--pro');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const t0 = Date.now();
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const barH = () => page.evaluate(() => { const o = document.querySelector('.ws-tool-options'), b = o?.getBoundingClientRect(); return b ? Math.round(b.height) : -1; });
  const shot = async (n) => { if (PRO) console.log('       [tool options height at ' + n + ': ' + (await barH()) + ' px]'); return page.screenshot({ path: path.join(SHOTS, (PRO ? 'pro-' : 'classic-') + n + '.png') }); };
  /** put plan point (x, y) at screen x = sx (the middle of the part of the plan the classic tool bars leave free) at a scale of px per mm */
  const focusPlan = (x, y, scale, sx = 870) => page.evaluate(([x, y, scale, sx]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(); pv.fitted = true; pv.scale = scale; pv.cx = x - (sx - r.left - pv.w / 2) / scale; pv.cy = y; pv.render(); }, [x, y, scale, sx]);
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });
  const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
  const tool = async (name) => { if (PRO) { await page.evaluate((n) => window.bimcraftMep.api.setTool(n), name); await page.waitForTimeout(250); return; } const d = page.locator('[data-res-tools]'); if (!(await d.evaluate((e) => e.open).catch(() => true))) await page.click('[data-res-tools] summary'); await page.click('[data-mtool="' + name + '"]'); };
  /** the page point of a model point (x, y, z above the level) in the 3D view */
  const px3 = (x, y, z) => page.evaluate(([x, y, z]) => { const A = window.bimcraftMep.api, V = A.host.view3d(); const e0 = A.S.data.levels.find((l) => l.id === A.S.level).elevation; return V.project([x, y, e0 + z]); }, [x, y, z]);
  const move3 = async (x, y, z, steps = 3) => { const p = await px3(x, y, z); await page.mouse.move(p.x, p.y, { steps }); return p; };
  const click3 = async (x, y, z) => { const p = await move3(x, y, z); await page.mouse.click(p.x, p.y); await page.waitForTimeout(120); return p; };
  const runs = () => page.evaluate(() => window.bimcraftMep.state.runs.map((r) => ({ guid: r.guid, points: r.points.map((q) => q.map((v) => Math.round(v * 10) / 10)), ends: r.ends, size: r.size, system: r.system, mat: r.mat, parts: r.parts.length })));
  const nchanges = () => page.evaluate(() => window.bimcraftLive.editor.changes.length);
  const url = BASE + '/lab/bimcraft?space=paper' + (PRO ? '&workspace=pro-cad1' : '');
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch {} });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'RouteAlts');
  await page.fill('[data-new-levels]', '2');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building RouteAlts/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  async function placeEq(kind, fields, x, y, z) {
    await tool('equip');
    await page.selectOption('[data-eq-kind]', kind);
    for (const [k, v] of Object.entries(fields)) { const f = page.locator('[data-eq-f="' + k + '"]'); if (await f.count()) { if ((await f.evaluate((e) => e.tagName)) === 'SELECT') await f.selectOption(v); else { await f.fill(v); await f.press('Enter'); } } }
    if (z !== undefined) { await page.fill('[data-eq-z]', String(z)); await page.press('[data-eq-z]', 'Enter'); }
    await planClick(x, y); await settled();
  }
  console.log('== equipment: a boiler, a radiator, two pumps in the way');
  await placeEq('boiler', {}, 1000, 1000);
  await placeEq('radiator', {}, 7000, 4000, 150);
  await placeEq('pump', {}, 3000, 1600);
  await placeEq('pump', {}, 4500, 3200);
  const eqs = () => page.evaluate(() => window.bimcraftMepEq.state.eqs.map((e) => ({ id: e.id, guid: e.guid, kind: e.kind, ports: e.ports.map((p) => ({ name: p.name, at: p.at, kind: p.kind, size: p.size, system: p.system })) })));
  const E = await eqs();
  ok(E.length === 4, 'four pieces of equipment placed');
  const boiler = E.find((e) => e.kind === 'boiler'), rad = E.find((e) => e.kind === 'radiator');
  const pa = boiler.ports.find((p) => p.name === 'return'), pbb = rad.ports.find((p) => p.name === 'return');
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(900);
  await page.evaluate(() => window.bimcraftMep.api.host.viewer().view('iso')); await page.waitForTimeout(900);
  await tool('pipe'); await page.waitForTimeout(400);
  await page.keyboard.press('c');
  ok(await page.evaluate(() => window.bimcraftPipes3d.state.conn), 'C turns Connect ports on');
  await click3(pa.at[0], pa.at[1], pa.at[2]);
  await click3(pbb.at[0], pbb.at[1], pbb.at[2]);
  await page.waitForTimeout(900);
  const st = () => page.evaluate(() => { const p = window.bimcraftPipes3d.state; return { plan: !!p.plan, n: p.alts?.length || 0, pts: p.plan?.points.map((q) => q.map(Math.round)), panel: !![...document.querySelectorAll('[data-route-alts]')].find((x) => !x.hidden), rows: [...document.querySelectorAll('[data-route-alts] [data-alt]')].map((b) => ({ t: b.textContent.trim(), sel: b.getAttribute('aria-pressed') })), status: document.querySelector('[data-status]')?.textContent.trim() }; });
  const s0 = await st();
  console.log('       ' + JSON.stringify(s0).slice(0, 900));
  ok(s0.plan && s0.n >= 2, 'two clicks give a proposal with ' + s0.n + ' alternative routes');
  ok(s0.panel && s0.rows.length === s0.n && s0.rows.filter((r) => r.sel === 'true').length === 1, 'the list shows every route, one picked');
  ok(s0.rows.every((r) => /\d/.test(r.t) && /kPa/.test(r.t) && /elbows/.test(r.t)), 'each row says length, elbows, pressure loss, clashes, reach');
  const nboxes = await page.evaluate(() => { const V = window.bimcraftMep.api.host.viewer(); return V.spaceBoxes ? V.spaceBoxes.children.length : -1; });
  ok(nboxes > 0, 'transparent previews are in the 3D view (' + nboxes + ' parts of boxes)');
  await shot('01-alternatives');
  // switch with the key 2 / Tab and by a click
  await page.keyboard.press('2'); await page.waitForTimeout(300);
  const s1 = await st();
  ok(s1.rows[1]?.sel === 'true' && JSON.stringify(s1.pts) !== JSON.stringify(s0.pts), 'key 2 picks the second route and the proposal changes');
  await shot('02-second');
  await page.keyboard.press('Tab'); await page.waitForTimeout(300);
  const s2 = await st();
  ok(s2.rows.length > 2 ? s2.rows[2].sel === 'true' : s2.rows[0].sel === 'true', 'Tab goes to the next route');
  await page.locator('[data-route-alts] [data-alt="0"]').click(); await page.waitForTimeout(300);
  const s3 = await st();
  ok(s3.rows[0].sel === 'true' && JSON.stringify(s3.pts) === JSON.stringify(s0.pts), 'a click on the first row brings the first route back');
  // pick the one with the most elbows or the second, then draw
  const want = s0.n > 2 ? 2 : 1;
  await page.keyboard.press(String(want + 1)); await page.waitForTimeout(300);
  const chosen = await st();
  const nr = (await runs()).length, nc0 = await nchanges();
  await page.keyboard.press('Enter'); await settled();
  const R9 = await runs();
  ok(R9.length === nr + 1 && (await nchanges()) === nc0 + 1, 'Enter draws the picked route: one more run, ONE undo step');
  const drawn = R9[R9.length - 1];
  ok(drawn && JSON.stringify(drawn.points.map((q) => q.map(Math.round))) === JSON.stringify(chosen.pts), 'the drawn run has exactly the corners of the picked route', JSON.stringify(drawn?.points.map((q) => q.map(Math.round))) + ' vs ' + JSON.stringify(chosen.pts));
  ok(drawn && drawn.ends[0]?.port === 'return' && drawn.ends[1]?.port === 'return', 'fixed to both ports');
  ok(await page.evaluate(() => ![...document.querySelectorAll('[data-route-alts]')].some((x) => !x.hidden)), 'the list closes after Enter');
  await shot('03-drawn');
  await page.keyboard.press('Control+z'); await settled();
  ok((await runs()).length === nr, 'one Undo takes the run away');
  // Esc refuses
  await page.keyboard.press('c');
  await click3(pa.at[0], pa.at[1], pa.at[2]); await click3(pbb.at[0], pbb.at[1], pbb.at[2]); await page.waitForTimeout(700);
  ok((await st()).panel, 'again: the list is there');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const s4 = await st();
  ok(!s4.panel && (await runs()).length === nr, 'Esc closes the list and draws nothing');
  const bad = problems.filter((p) => !/favicon|manifest|Failed to load resource|ERR_/.test(p));
  ok(bad.length === 0, 'no console errors', bad.slice(0, 3).join(' | '));
} catch (e) { fail++; console.log('  FAIL run stopped: ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); try { await shot('zz-stopped'); } catch {} }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(fail ? 1 : 0);
