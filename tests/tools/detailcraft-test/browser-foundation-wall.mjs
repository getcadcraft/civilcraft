#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-foundation-wall.mjs — the wall footing in the Foundation tab (MW.1042): a load marked as a concrete wall, its strip checks (bending 42.3 kN·m/m,
 * the punching note), masonry (49.0) and one undo back, the wall off center, a failing strip in Problems and gone when deeper, a second load giving the one
 * note, another footing's column checks unchanged, and save and open again.
 *
 *   node tools/detailcraft-test/browser-foundation-wall.mjs [--shots <dir>]
 *   tools/gpu-remote/run.sh --session ws1042 --lab -- tools/detailcraft-test/browser-foundation-wall.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const fill = async (loc, v) => { await loc.fill(String(v)); await loc.press('Tab'); await page.waitForTimeout(150); };
const undoLen = () => dc(() => window.detailcraft.model.undoStack.length);
const fndProblems = (fid) => dc((id) => (window.ccProblems ? window.ccProblems.store.list({}).filter((p) => /^fnd\./.test(p.code || '') && (p.about || []).some((a) => a.id === id)).map((p) => p.code) : []), fid);   // for one footing: the column footing may have its own

try {
  await page.context().addCookies(labCookie());
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 15000 });
  const ids = await dc(() => { const m = window.detailcraft.model; m.change('t', (tx) => {
    tx.addFooting({ x: 0, y: 0, top: 0, L: 6000, B: 1500, H: 300, mat: { barX: '#5', sX: 200, barY: '#5', sY: 200, cover: 75, hooks: true } });
    tx.addFooting({ x: 9000, y: 0, top: 0, L: 2000, B: 2000, H: 600 }); }); return m.state.footings.map((f) => f.id); });
  await page.click('[data-tab="foundation"]');
  await page.waitForSelector('[data-fnd-add]');
  const qa = page.locator('[data-report] .dc-props input').first();
  await fill(qa, 300);
  // footing 2: a column
  await page.locator(`[data-fnd-add="${ids[1]}"]`).click();
  await page.waitForSelector(`[data-fnd-loads="${ids[1]}"] tbody tr`);
  const c2 = page.locator(`[data-fnd-loads="${ids[1]}"] tbody tr`);
  await fill(c2.nth(0).locator('input').nth(0), 800); await fill(c2.nth(1).locator('input').nth(0), 1000);
  const colText = async () => (await page.$$eval(`[data-fnd-checks="${ids[1]}"] tbody tr`, (r) => r.map((x) => x.textContent))).join('|');
  const colBefore = await colText();
  // footing 1: a load, then a concrete wall
  await page.locator(`[data-fnd-add="${ids[0]}"]`).click();
  await page.waitForSelector(`[data-fnd-loads="${ids[0]}"] tbody tr`);
  let n0 = await undoLen();
  await page.selectOption(`[data-fnd-kind="${ids[0]}:0"]`, 'concrete');
  await page.waitForSelector(`[data-fnd-wall-load="${ids[0]}:0"]`);
  ok(await undoLen() === n0 + 1, 'marking the wall is one undo step');
  const wl = page.locator(`[data-fnd-wall-load="${ids[0]}:0"] tbody tr`);
  await fill(wl.nth(0).locator('input').nth(0), 200);     // service P
  await fill(wl.nth(1).locator('input').nth(0), 300);     // factored P
  const sel = `[data-fnd-checks="${ids[0]}"] tbody tr`;
  await page.waitForSelector(sel);
  const R = async (id) => (await page.$$eval(sel, (r) => r.map((x) => ({ id: x.dataset.fndCheck, st: x.dataset.status, text: x.textContent })))).find((r) => r.id === id);
  let fx = await R('flexure-y');
  ok(fx && /42\.3 kN·m\/m/.test(fx.text), '1: concrete wall: bending demand 42.3 kN·m/m (' + fx?.text.slice(0, 80) + ')');
  const pn = await R('punching');
  ok(pn && pn.st === 'note' && /no punching/i.test(pn.text), '1: the punching line says it does not apply (' + pn?.text.slice(0, 70) + ')');
  ok(!!(await R('steel-along')) && !!(await R('shear-y')) && !!(await R('development-y')), '1: strip lines: shear, steel along, development');
  const sh1 = Number(((await R('shear-y')).text.match(/Vu ([\d.]+)/) || [])[1]);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'wall-concrete.png') });
  // 2: masonry
  n0 = await undoLen();
  await page.selectOption(`[data-fnd-kind="${ids[0]}:0"]`, 'masonry');
  await page.waitForTimeout(300);
  fx = await R('flexure-y');
  ok(fx && /49\.0 kN·m\/m/.test(fx.text), '2: masonry: bending demand 49.0 (' + fx?.text.slice(0, 60) + ')');
  const sh2 = Number(((await R('shear-y')).text.match(/Vu ([\d.]+)/) || [])[1]);
  ok(sh2 > sh1, '2: the shear demand rises (' + sh1 + ' to ' + sh2 + ')');
  ok(await undoLen() === n0 + 1, '2: one undo step');
  await dc(() => window.detailcraft.model.undo()); await page.waitForTimeout(300);
  ok(await dc((id) => window.detailcraft.model.state.foundation.loads[id][0].wall, ids[0]) === 'concrete', '2: Undo returns to concrete');
  await page.click('[data-tab="foundation"]'); await page.waitForSelector(sel);
  ok(/42\.3/.test((await R('flexure-y')).text), '2: bending back to 42.3');
  // 3: 150 mm off center
  const bear0 = (await R('bearing')).text;
  await fill(page.locator(`[data-fnd-wall-load="${ids[0]}:0"] tbody tr`).nth(0).locator('input').nth(4), 150);
  const bear1 = (await R('bearing')).text, fx3 = await R('flexure-y');
  ok(bear1 !== bear0, '3: the bearing line changes (' + bear0.slice(0, 40) + ' to ' + bear1.slice(0, 40) + ')');
  ok(fx3 && !/42\.3 kN/.test(fx3.text), '3: the larger overhang governs bending: ' + fx3?.text.slice(0, 50));
  await fill(page.locator(`[data-fnd-wall-load="${ids[0]}:0"] tbody tr`).nth(0).locator('input').nth(4), 0);
  // 4: a thin footing, wide bars: fails, appears in Problems; deeper, leaves
  await dc((id) => window.detailcraft.model.change('t', (tx) => tx.updateFooting(id, { H: 200 })), ids[0]);
  await fill(page.locator(`[data-fnd-wall-load="${ids[0]}:0"] tbody tr`).nth(1).locator('input').nth(0), 700);
  await page.waitForTimeout(300);
  const failing = (await page.$$eval(sel, (r) => r.filter((x) => x.dataset.status === 'fail').map((x) => x.dataset.fndCheck)));
  ok(failing.length > 0 && (await fndProblems(ids[0])).length > 0, '4: a failing strip line (' + failing + ') is in Problems');
  await fill(page.locator(`[data-fnd-wall-load="${ids[0]}:0"] tbody tr`).nth(1).locator('input').nth(0), 300);
  await dc((id) => window.detailcraft.model.change('t', (tx) => tx.updateFooting(id, { H: 400 })), ids[0]);   // 300 itself passes bending but is at the edge for shear (d 201: φVc 88.7 kN/m against 89.8)
  await page.click('[data-tab="analysis"]'); await page.click('[data-tab="foundation"]'); await page.waitForSelector(sel); await page.waitForTimeout(400);
  const still = await page.$$eval(sel, (r) => r.filter((x) => x.dataset.status === 'fail').map((x) => x.dataset.fndCheck)), stillP = await fndProblems(ids[0]);
  ok(still.length === 0 && stillP.length === 0, '4: made deeper again, no failure and nothing in Problems (' + still + ' / ' + stillP + ')');
  // 5: a second load
  await page.locator(`[data-fnd-add="${ids[0]}"]`).click();
  await page.waitForTimeout(400);
  let r5 = await page.$$eval(sel, (r) => r.map((x) => x.dataset.fndCheck));
  ok(r5.length === 1 && r5[0] === 'wall-mixed', '5: a second load: the one note (' + r5 + ')');
  await page.locator(`[data-fnd-loads="${ids[0]}"] tbody tr button`).first().click();
  await page.waitForTimeout(400);
  r5 = await page.$$eval(sel, (r) => r.map((x) => x.dataset.fndCheck));
  ok(r5.includes('flexure-y') && r5.length > 3, '5: the load removed, the checks return (' + r5.length + ' lines)');
  // 6: the other footing
  ok(await colText() === colBefore, '6: the column footing\'s checks read exactly as before');
  // 7: save and open
  const before = await page.$$eval(sel, (r) => r.map((x) => x.textContent).join('|'));
  const saved = await dc(() => { const m = window.detailcraft.model; const j = JSON.parse(JSON.stringify(m.toJSON())); m.load(j); const l = Object.values(m.state.foundation.loads)[0] || []; return l; });
  await page.click('[data-tab="foundation"]'); await page.waitForSelector(sel);
  const w = await dc((id) => window.detailcraft.model.state.foundation.loads[id][0], ids[0]);
  ok(w.wall === 'concrete' && w.t === 200 && w.service.P === 200 && w.strength.P === 300 && !('x' in w) && !('cx' in w), '7: the wall, its thickness and loads are back');
  ok(before === await page.$$eval(sel, (r) => r.map((x) => x.textContent).join('|')), '7: the checks are the same');
  ok(await colText() === colBefore, '7: the column footing is unchanged');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'wall-final.png') });
} finally {
  await browser.close();
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
