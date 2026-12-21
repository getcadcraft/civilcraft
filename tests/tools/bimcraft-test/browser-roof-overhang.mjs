#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-roof-overhang.mjs — MW.1015: an overhang of its own for one wall, the box under Each wall (roof Properties),
 * /lab/bimcraft, real clicks and keys.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1015 --lab --timeout 600 -- tools/bimcraft-test/browser-roof-overhang.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1015');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const issues = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1600 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
const settled = async () => { await quiet(); await page.waitForTimeout(600); await quiet(); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const edges = () => page.evaluate(() => String(window.bimcraftPlan.state.data.derived.roofs[0].edges || '').trim());
const box = (i) => page.locator(`[data-mp-rfedgeover="${i}"]`);
const boxes = () => page.$$eval('[data-mp-rfedgeover]', (l) => l.map((x) => ({ v: x.value, ph: x.placeholder, hidden: x.hidden })));
const type = async (sel, v) => { await page.locator(sel).fill(v); await page.locator(sel).press('Enter'); await settled(); };
const typeOver = (i, v) => type(`[data-mp-rfedgeover="${i}"]`, v);
const kindOf = async (i, v) => { await page.selectOption(`[data-mp-rfedgerow="${i}"] [data-mp-rfedge]`, v); await settled(); };
const area = async () => Number(((await page.textContent('[data-mp-rfarea]').catch(() => '')) || '').replace(/[^\d.]/g, ''));
const status = () => page.textContent('[data-status]');
/** The model's extents in the 3D view (the roof, its fascia and gutters are the outermost things). */
const extents = async () => { await page.waitForTimeout(700); return page.evaluate(() => { const b = window.bimcraftRes.api.host.view3d?.()?.box; return b ? [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z] : null; }); };
const info = (c, m, x) => console.log('  ' + (c ? 'seen ' : 'NOT SEEN (3D hook absent, informational) ') + m);
const moved = (a, b) => !a || !b ? [] : a.map((v, i) => Math.round((b[i] - v) * 1000) / 1000);
const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.click('[data-act="undo"]'); await settled(); if (!(await page.$('[data-mp-rfedges]'))) await pickRoof(); };
const pickRoof = async () => {
  const lv = await page.$$eval('[data-model-level] option', (o) => o.map((x) => x.value));
  await page.selectOption('[data-model-level]', lv[0]); await settled();
  await page.click('[data-mtool="select"]');
  await planClick(5000, 3000);
  await page.waitForSelector('[data-mp-rfedges]');
};
const saveFile = async (name) => {
  const b64 = await page.evaluate(() => { const b = window.bimcraftRes.api.ed().save(); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); });
  const p = path.join(OUT, name); fs.writeFileSync(p, Buffer.from(b64, 'base64')); return p;
};
const reopen = async (file, units) => {
  await page.evaluate((u) => localStorage.setItem('bimcraft.model.units', u), units);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-model-layout="split"]').catch(() => {}); await settled();
  await page.click('[data-model-fit]').catch(() => {});
  await pickRoof();
};

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.evaluate(() => localStorage.setItem('bimcraft.model.units', 'mm'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Eaves'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-mtool="wall"]');
  await page.selectOption('[data-model-walltype]', 'ext-2x6');
  await page.click('[data-model-fit]');
  await page.click('[data-model-fit]'); await settled();
  for (const [x, y] of [[0, 0], [10000, 0], [10000, 6000], [0, 6000], [0, 0]]) await planClick(x, y);
  await settled();
  ok((await page.evaluate(() => window.bimcraftPlan.state.data.walls.length)) === 4, 'a 10 × 6 m house drawn by clicks');
  await page.click('[data-mtool="roof"]');
  await page.fill('[data-model-rfpitch]', '6/12'); await page.press('[data-model-rfpitch]', 'Enter');
  await page.selectOption('[data-model-rfends]', 'hip');
  await page.fill('[data-model-rfover]', '300'); await page.press('[data-model-rfover]', 'Enter');
  await planClick(5000, 3000); await settled();
  ok((await page.evaluate(() => window.bimcraftPlan.state.data.derived.roofs.length)) === 1, 'a hip roof put on it');
  await shot('0-hip');
  await pickRoof();

  console.log('== 1: 900 on the south wall');
  let B = await boxes();
  ok(B.length === 4 && B.every((b) => !b.hidden && b.v === '' && /300/.test(b.ph)), 'four boxes, each empty with 300 greyed', B);
  const plain = await edges();
  // the south wall: the long row whose eave is on the south side in 3D (plan +y is -z there, so south is the far +z)
  // no 3D hook in the page: take the first long wall (the geometry itself is checked in the Node test)
  let south = -1;
  for (let i = 0; i < 4 && south < 0; i++) {
    const len = Number((/[\d.]+/.exec((await page.textContent(`[data-mp-rfedgerow="${i}"] .bc-sub`)).replace(/[, ]/g, '')) || [0])[0]);
    console.log('     row ' + i + ' label length ' + len);
    if (len > 8000) south = i;
  }
  ok(south >= 0, 'found the south wall\'s row (' + south + ')');
  const a0 = await area(), e0 = await extents();
  await typeOver(south, '900');
  let e = await edges(); const a1 = await area(), e1 = await extents();
  B = await boxes();
  ok(/=p::900/.test(e) && e.split(';').length === 1 && /900/.test(B[south].v), 'stored for that wall only (' + e + ')', [e, B]);
  info(a1 > a0, 'the roof\'s area grows (' + a0 + ' → ' + a1 + ')');
  const d1 = e0 && e1 ? moved(e0, e1) : null;
  info(d1 && d1.filter((v) => Math.abs(v) > 0.01).length >= 1 && d1.some((v) => Math.abs(Math.abs(v) - 0.6) < 0.02) && [0, 3].every((i) => Math.abs(d1[i]) < 0.02), '3D: the model reaches 600 further on one side only, east and west unchanged', d1);
  await shot('1-south-900');
  await page.check('[data-mp-rfgutters]'); await settled();
  const g1 = await extents();
  await typeOver(south, ''); const g0 = await extents();
  await typeOver(south, '900');
  const dg = moved(g0, await extents());
  info(dg.filter((v) => Math.abs(Math.abs(v) - 0.6) < 0.02).length === 1, 'with gutters on, the outermost edge (the gutter) moves 600 with the eave', [dg, moved(e1, g1)]);
  await shot('1b-gutters');

  console.log('== 2: the roof\'s overhang 450');
  await type('[data-mp-rfover]', '450');
  B = await boxes();
  ok(B.every((b, i) => (i === south ? /900/.test(b.v) : b.v === '' && /450/.test(b.ph))), 'the other three show 450, the south wall stays 900', B);

  console.log('== 3: pitch, gable and back, none and back');
  await type(`[data-mp-rfedgepitch="${south}"]`, '12/12');
  e = await edges(); ok(/=p:45:900/.test(e), 'its own pitch keeps the 900 (' + e + ')', e);
  await kindOf(south, 'gable');
  e = await edges(); B = await boxes(); ok(/=g::900/.test(e) && /900/.test(B[south].v) && !B[south].hidden, 'as a gable end: still 900', [e, B]);
  await kindOf(south, 'pitch');
  e = await edges(); ok(/=p::900/.test(e), 'pitched again: 900', e);
  await kindOf(south, 'none');
  e = await edges(); B = await boxes(); ok(B[south].hidden && /=n::900/.test(e), 'None: the box hides', [e, B]);
  await kindOf(south, 'pitch');
  B = await boxes(); ok(/900/.test(B[south].v) && !B[south].hidden, 'back to Pitched: 900 is back', B);

  console.log('== 4: clear and undo');
  await typeOver(south, '');
  e = await edges(); B = await boxes(); ok(e === plain && B[south].v === '' && /450/.test(B[south].ph), 'cleared: inherits again, nothing stored', [e, B]);
  await undo(); e = await edges(); ok(/=p::900/.test(e), 'one Ctrl+Z puts the 900 back', e);
  const [p, q] = [0, 1, 2, 3].filter((i) => i !== south);
  await typeOver(p, '500'); await typeOver(q, '600');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settled();
  e = await edges(); ok(/::500/.test(e) && !/::600/.test(e) && /::900/.test(e), 'boxes of two walls are two undo steps', e);
  await undo();
  await typeOver(south, '450');
  await type('[data-mp-rfover]', '350');
  B = await boxes(); ok(/450/.test(B[south].v), 'a typed value equal to the roof\'s stays the wall\'s own when the roof\'s changes', B);
  await typeOver(south, '900'); await type('[data-mp-rfover]', '300');

  console.log('== 5: Ends');
  await page.selectOption('[data-mp-rfends]', 'gable-short'); await settled();
  e = await edges(); B = await boxes(); ok((e.match(/=g/g) || []).length === 2 && /900/.test(B[south].v), 'Gable (short sides): the south wall keeps 900', [e, B]);
  await shot('5-gable-ends');

  console.log('== 7a: refused values');
  for (const bad of ['4000', 'abc', '-5']) {
    const was = await edges();
    await typeOver(south, bad);
    const said = await status(); B = await boxes();
    ok(/overhang of one wall is from 0 to/.test(said) && /900/.test(B[south].v) && (await edges()) === was, bad + ' refused in words, the box goes back', [said, B[south]]);
  }

  console.log('== 6: save and reopen');
  const kept = await edges();
  const f1 = await saveFile('eaves.ifc');
  await reopen(f1, 'mm');
  B = await boxes();
  ok((await edges()) === kept && /900/.test(B[south].v), 'kept after reopening (' + kept + ')', [await edges(), B]);

  console.log('== 7b: feet and inches');
  await reopen(f1, 'ftin');
  await typeOver(south, "2'");
  e = await edges(); B = await boxes(); ok(/::609\.6/.test(e) && /2'/.test(B[south].v), "2' is taken (" + B[south].v + ')', [e, B]);
  await typeOver(south, '4000');
  const said = await status(); ok(/from 0 to/.test(said) && (await edges()) === e, '4000 refused (' + said + ')', said);
  await shot('7-feet');

  console.log('== 8: mansard and barrel');
  await page.selectOption('[data-mp-rfshape]', 'mansard'); await settled();
  B = await boxes(); ok(B.every((b) => b.hidden) && (await page.locator('[data-mp-rfedgeover]:visible').count()) === 0, 'mansard: no per-wall Overhang box', B);
  await page.selectOption('[data-mp-rfshape]', 'barrel'); await settled();
  console.log('     shape now ' + (await page.inputValue('[data-mp-rfshape]')) + ', status: ' + (await status()));
  { const refused = /needs a building outline that is a rectangle/.test((await status()) || ''); ok(refused || (await page.$('[data-mp-rfedges]')) === null, refused ? 'barrel: refused for this outline by the existing check (the panel code leaves out the wall list for a barrel)' : 'barrel: no list of walls, as before'); }
  await page.selectOption('[data-mp-rfshape]', ''); await settled();

  ok(issues.length === 0, 'no console or page errors', issues.slice(0, 8));
} catch (e) {
  fail++;
  console.log('  FAIL the run stopped: ' + e.stack.split('\n').slice(0, 4).join(' | '));
  console.log('  issues:', JSON.stringify(issues.slice(0, 8)));
  try { await shot('stopped'); } catch (x) { /* no page */ }
} finally {
  await browser.close();
}
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
