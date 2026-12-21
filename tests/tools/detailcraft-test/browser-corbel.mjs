#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-corbel.mjs — DetailCraft's Corbels tab in the real app (MW.1055): add a corbel, type the figures, read the lines and the drawn section, two main
 * bars fail into Problems and three leave it, av 500 is outside the method, Nuc 20 raised to 60 (and used as typed with the tick), undo one edit at a time,
 * save and open, a model with no corbel saves as before, the Foundation tab unchanged; no console errors.
 *
 *   tools/gpu-remote/run.sh --session mw1055 --lab --timeout 600 -- tools/detailcraft-test/browser-corbel.mjs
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
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const type = async (key, v) => { const i = page.locator(`[data-corbel-in="${key}"]`); await i.fill(String(v)); await i.press('Tab'); await page.waitForTimeout(150); };
const rows = () => page.$$eval('[data-corbel-checks] tbody tr', (r) => r.map((x) => ({ id: x.dataset.corbelCheck, st: x.dataset.status, text: x.textContent })));
const rowOf = async (id) => (await rows()).find((r) => r.id === id);
const probs = () => dc(() => (window.ccProblems ? window.ccProblems.store.list({}).filter((p) => /^corbel\./.test(p.code || '')).map((p) => p.code) : null));
const svgText = () => page.$$eval('[data-corbel-fig] svg text', (t) => t.map((x) => x.textContent));

try {
  await page.context().addCookies(labCookie());
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 20000 });
  const before = await dc(() => window.detailcraft.model.toJSON());
  ok(!before.includes('"corbels"'), 'a model with no corbel: no corbels key in the saved text');
  // 7: the Foundation tab as before
  await page.click('[data-tab="foundation"]');
  await page.waitForSelector('[data-fnd-none], [data-fnd-add]');
  const fndText = await page.locator('[data-report]').innerText();
  ok(/Foundation checks/.test(fndText) && !/corbel/i.test(fndText), 'Foundation tab reads as before, no corbel in it');
  // 1: add, type the goal's figures
  await page.click('[data-tab="corbel"]');
  await page.waitForSelector('[data-corbel-add]');
  ok(await page.locator('[data-corbel-none]').count() === 1, 'Corbels: no corbel yet, said');
  await page.click('[data-corbel-add]');
  await page.waitForSelector('[data-corbel-checks]');
  for (const [k, v] of [['bw', 400], ['h', 500], ['h1', 300], ['av', 150], ['Vu', 300], ['Nuc', 60], ['fc', 35], ['fy', 420], ['bl', 150], ['bb', 300], ['mainN', 3], ['tieN', 3]]) await type(k, v);
  await page.selectOption('[data-corbel-in="mainBar"]', '#6'); await page.waitForTimeout(150);
  await page.selectOption('[data-corbel-in="tieBar"]', '#3'); await page.waitForTimeout(150);
  let r = await rows();
  const sf = r.find((x) => x.id === 'shear-friction'), ms = r.find((x) => x.id === 'main-steel'), ti = r.find((x) => x.id === 'ties'), br = r.find((x) => x.id === 'bearing');
  ok(/680/.test(sf?.text), 'shear friction steel 680: ' + sf?.text.slice(0, 90));
  ok(/644 mm² required against 3 #6/.test(ms?.text) && ms.st === 'ok', 'main tension steel 644 required against 3 #6: ' + ms?.text.slice(0, 110));
  ok(/227 mm² required within 300/.test(ti?.text) && ti.st === 'ok', 'closed ties 227 required within 300 mm: ' + ti?.text.slice(0, 110));
  ok(/300 kN against 870/.test(br?.text) && br.st === 'ok', 'bearing 300 against 870: ' + br?.text.slice(0, 90));
  ok(r.every((x) => x.st !== 'fail'), 'all pass');
  ok(['not-anchorage', 'not-column', 'not-seismic'].every((id) => r.some((x) => x.id === id && x.st === 'note')), 'the not-checked notes are listed');
  let tx = await svgText();
  ok(tx.includes('400 wide') && tx.includes('h 500') && tx.includes('av 150') && tx.some((s) => /Vu 300/.test(s)) && tx.includes('3 #6'), 'section: 400 wide, h 500, plate at av 150, load, 3 #6 (' + tx.join(' | ') + ')');
  const geo = await page.$eval('[data-corbel-fig] svg', (s) => ({ dots: s.querySelectorAll('circle').length, ties: s.querySelectorAll('path[data-k="tie"]').length, plate: s.querySelectorAll('path[data-k="plate"]').length }));
  ok(geo.dots === 3 && geo.ties === 3 && geo.plate === 1, 'section draws 3 bar dots, 3 tie lines, the plate ' + JSON.stringify(geo));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'detailcraft-corbel.png') });
  ok((await probs())?.length === 0, 'Problems: no corbel line');
  // 2: two bars
  await type('mainN', 2);
  ok((await rowOf('main-steel')).st === 'fail', 'two bars: main tension steel fails');
  ok((await probs()).includes('corbel.main-steel'), 'and it is in Problems');
  await type('mainN', 3);
  ok((await rowOf('main-steel')).st === 'ok' && !(await probs()).includes('corbel.main-steel'), 'three again: passes and leaves Problems');
  // 3: av 500
  await type('av', 500);
  r = await rows();
  ok(r.some((x) => x.id === 'scope' && x.st === 'fail' && /outside the method for corbels/.test(x.text)) && !r.some((x) => x.id === 'main-steel' || x.id === 'ties'), 'av 500: outside the method, steel lines gone');
  await type('av', 150);
  // 4: Nuc 20
  await type('Nuc', 20);
  const nr = await rowOf('nuc-raised');
  ok(/20 kN typed; 60 kN used/.test(nr?.text || ''), 'Nuc 20: the line says 60 was used: ' + nr?.text);
  await page.check('[data-corbel-in="prevented"]'); await page.waitForTimeout(200);
  const nu = await rowOf('nuc-used');
  ok(!(await rowOf('nuc-raised')) && /20 kN used as typed/.test(nu?.text || ''), 'tension prevented ticked: 20 used: ' + nu?.text);
  await page.uncheck('[data-corbel-in="prevented"]'); await type('Nuc', 60);
  // 5: undo one edit at a time, the section follows
  await type('av', 200);
  ok((await svgText()).includes('av 200'), 'section follows av 200');
  await dc(() => window.detailcraft.act('undo')); await page.waitForTimeout(250);
  ok((await svgText()).includes('av 150') && await page.locator('[data-corbel-in="av"]').inputValue() === '150', 'undo: av back to 150 and the section follows');
  await dc(() => window.detailcraft.act('undo')); await page.waitForTimeout(250);
  ok(await page.locator('[data-corbel-in="Nuc"]').inputValue() === '20', 'undo again: only the Nuc edit stepped back (20)');
  await dc(() => window.detailcraft.act('redo')); await page.waitForTimeout(250);
  await dc(() => window.detailcraft.act('redo')); await page.waitForTimeout(250);
  ok(await page.locator('[data-corbel-in="av"]').inputValue() === '200', 'redo twice: av 200 again');
  await type('av', 150);
  // 6: save, close, open
  const saved = await dc(() => window.detailcraft.model.toJSON());
  const sj = JSON.parse(saved);
  ok(sj.corbels?.length === 1 && sj.corbels[0].Vu === 300 && sj.corbels[0].mainN === 3, 'saved text holds the corbel');
  await dc((t) => window.detailcraft.model.load(t), before);   // close: the empty model (the app's own New asks first)
  await page.click('[data-tab="problems"]'); await page.waitForTimeout(300);
  ok(await dc(() => !window.detailcraft.model.state.corbels), 'closed: no corbel in the model');
  await dc((t) => window.detailcraft.model.load(t), saved);
  await page.click('[data-tab="problems"]'); await page.click('[data-tab="corbel"]');
  await page.waitForSelector('[data-corbel-checks]');
  r = await rows();
  ok(r.find((x) => x.id === 'main-steel')?.st === 'ok' && /644 mm² required/.test(r.find((x) => x.id === 'main-steel').text), 'opened again: the corbel and its checks are back');
  // delete: the model saves as before
  await page.click('[data-corbel-del]'); await page.waitForTimeout(250);
  ok(!(await dc(() => window.detailcraft.model.toJSON())).includes('"corbels"'), 'deleted: the saved text has no corbels key');
  await dc(() => window.detailcraft.act('undo')); await page.waitForTimeout(250);
  ok(await page.locator('[data-corbel-checks]').count() === 1, 'undo brings the corbel back');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' ; ').slice(0, 300) : ''));
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e).toString().slice(0, 600)); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'detailcraft-corbel-fail.png') }).catch(() => {}); }
await browser.close();
console.log(`browser-corbel: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
