#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: browser
// time-limit: 420
/**
 * browser-fittings-parallel.mjs — FX.1357 in the real /lab/bimcraft page: the Fittings panel (valid fittings with dimensions) and a parallel run of a picked run.
 * previews with a list; 1..5 / Tab / a click switch; Enter draws the picked one in ONE undo step. A boiler, a radiator and pumps standing in the way.
 * A boiler and a radiator with a run between them (Connect, Enter); the panel lists fittings by joint; a parallel run at 350 mm in one undo step.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = path.join('tmp', 'shots', 'fx1357-fittings-parallel');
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
  await page.fill('[data-new-name]', 'FitPar');
  await page.fill('[data-new-levels]', '2');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building FitPar/);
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
  await page.keyboard.press('Enter'); await settled();
  const R0 = await runs();
  ok(R0.length === 1, 'a run drawn between the ports (Connect, Enter)');
  console.log('== Fittings panel');
  await page.locator('[data-mep-fit]:visible').first().click(); await page.waitForTimeout(400);
  const fp = await page.evaluate(() => { const h = document.querySelector('[data-fittings-panel]'); if (!h || h.hidden) return null; return { joints: [...h.querySelectorAll('[data-fit-joint] option')].map((o) => o.value), fits: [...h.querySelectorAll('[data-fit]')].map((r) => r.getAttribute('data-fit') + ': ' + r.textContent), min: h.querySelector('[data-fit-min]')?.textContent, none: h.querySelector('[data-fit-none]')?.textContent, status: h.querySelector('[data-fit-status]')?.getAttribute('data-fit-status'), head: h.firstChild.textContent }; });
  console.log('       ' + JSON.stringify(fp).slice(0, 1200));
  ok(fp && fp.joints.length >= 2, 'the Fittings button opens the panel with a joint list for the material');
  ok(fp && fp.fits.length >= 3 && /center to end/.test(fp.fits.join('|')), 'it lists valid fittings with their dimensions (' + (fp && fp.fits.length) + ')');
  ok(fp && /Least straight piece/.test(fp.min || ''), 'and the least straight piece between fittings');
  ok(fp && fp.status === 'unchecked', 'the panel says the dimensions are not yet checked against the standard');
  await shot('04-fittings');
  const jointsList = fp ? fp.joints : [];
  if (jointsList.includes('threaded')) {
    await page.selectOption('[data-fit-joint]', 'threaded'); await page.waitForTimeout(200);
    const th = await page.evaluate(() => [...document.querySelectorAll('[data-fittings-panel] [data-fit]')].map((r) => r.getAttribute('data-fit')));
    console.log('       threaded: ' + th.join(','));
    ok(!th.some((x) => /short/.test(x)), 'threaded joint: a short radius elbow is not offered');
  }
  console.log('== Parallel run');
  // select the run in the 3D view: click the middle of its longest leg with the Select tool
  const pts = R0[0].points; let bi = 1, bl = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); if (d > bl) { bl = d; bi = i; } }
  const mp = [(pts[bi][0] + pts[bi - 1][0]) / 2, (pts[bi][1] + pts[bi - 1][1]) / 2, (pts[bi][2] + pts[bi - 1][2]) / 2];
  await tool('select'); await settled();
  await click3(mp[0], mp[1], mp[2]); await page.waitForTimeout(500);
  await tool('pipe'); await page.waitForTimeout(500);
  if (!(await page.evaluate(() => !document.querySelector('[data-fittings-panel]')?.hidden))) await page.locator('[data-mep-fit]:visible').first().click();
  await page.waitForTimeout(400);
  const info = await page.evaluate(() => document.querySelector('[data-par-info]')?.textContent);
  console.log('       ' + info);
  ok(/Picked run/.test(info || ''), 'the picked run shows in the panel');
  await page.fill('[data-par-spacing]', '350');
  const n1 = (await runs()).length, c1 = await nchanges();
  let R1 = [], used = null, refusal = '';
  for (const sd of ['1', '-1']) {   // the inner side of a short leg can be refused by the layout check (a leg too short for its fittings): then the other side
    await page.selectOption('[data-par-side]', sd);
    await page.click('[data-par-go]'); await settled(); await page.waitForTimeout(500);
    R1 = await runs();
    const msg = await page.evaluate(() => document.querySelector('[data-par-msg]')?.textContent || '');
    if (R1.length === n1 + 1) { used = sd; break; }
    refusal = msg;
    console.log('       side ' + sd + ' refused: ' + msg.slice(0, 160));
  }
  if (refusal) ok(/too short|fittings/.test(refusal), 'a side the layout check refuses says why in the panel: ' + refusal.slice(0, 90));
  ok(used !== null && (await nchanges()) === c1 + 1, 'Draw the parallel run adds one run in ONE undo step (side ' + used + ')');
  const A0 = R1[0].points, B0 = R1[1].points;
  ok(A0.length === B0.length, 'the copy has the same number of corners', A0.length + ' vs ' + B0.length);
  const dz = B0.every((q, i) => Math.abs(q[2] - A0[i][2]) < 1);
  const d1 = Math.hypot(B0[0][0] - A0[0][0], B0[0][1] - A0[0][1]);
  ok(dz && Math.abs(d1 - 350) < 2, 'beside the original at 350 mm, same heights (' + Math.round(d1) + ' mm at the first corner)');
  // a leg of the copy lies 350 mm from the matching leg of the original
  const dist = (p, a, b) => { const v = [b[0] - a[0], b[1] - a[1]], w = [p[0] - a[0], p[1] - a[1]], L2 = v[0] * v[0] + v[1] * v[1]; const t = L2 ? Math.max(0, Math.min(1, (w[0] * v[0] + w[1] * v[1]) / L2)) : 0; return Math.hypot(p[0] - a[0] - v[0] * t, p[1] - a[1] - v[1] * t); };
  let li = 0; for (let k = 1; k < A0.length; k++) if (Math.hypot(A0[k][0] - A0[k - 1][0], A0[k][1] - A0[k - 1][1]) > Math.hypot(A0[li + 1 || 1][0] - A0[li][0], A0[li + 1 || 1][1] - A0[li][1])) li = k - 1;
  const dd = dist(B0[li], A0[li], A0[li + 1]);
  ok(Math.abs(dd - 350) < 2, 'the copy\'s longest leg runs 350 mm off the original\'s (' + Math.round(dd) + ' mm)');
  await shot('05-parallel');
  await page.keyboard.press('Control+z'); await settled();
  ok((await runs()).length === n1, 'one Undo takes the parallel run away');
  const bad = problems.filter((p) => !/favicon|manifest|Failed to load resource|ERR_/.test(p));
  ok(bad.length === 0, 'no console errors', bad.slice(0, 3).join(' | '));
} catch (e) { fail++; console.log('  FAIL run stopped: ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); try { await shot('zz-stopped'); } catch {} }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(fail ? 1 : 0);
