#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dapped.mjs — DetailCraft's Dapped ends tab in the real app (MW.1413): add an end, six lines with ratios and the drawing, a higher reaction
 * fails the hanger steel into Problems and a click there opens the tab, one more stirrup passes, US and SI show the same ratios, save and open, a model
 * with no dapped end saves no data, the Corbels tab works; no console errors.
 *
 *   tools/gpu-remote/run.sh --session mw1413 --lab --timeout 600 -- tools/detailcraft-test/browser-dapped.mjs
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
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const type = async (key, v) => { const i = page.locator(`[data-dapped-in="${key}"]`); await i.fill(String(v)); await i.press('Tab'); await page.waitForTimeout(200); };
const val = (key) => page.locator(`[data-dapped-in="${key}"]`).inputValue();
const rows = (sel = '[data-dapped-checks]') => page.$$eval(sel + ' tbody tr', (r) => r.map((x) => ({ id: x.dataset.dappedCheck, st: x.dataset.status, text: x.cells[0].textContent, res: x.cells[1].textContent })));
const rowOf = async (id) => (await rows()).find((r) => r.id === id);
const probs = () => dc(() => window.ccProblems.store.list({}).filter((p) => /^dapped\./.test(p.code || '')).map((p) => ({ id: p.id, code: p.code })));
const svgText = () => page.$$eval('[data-dapped-fig] svg text', (t) => t.map((x) => x.textContent));
const ratios = async () => (await rows()).map((r) => r.id + ' ' + r.res).join(' | ');

try {
  await page.context().addCookies(labCookie());
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 20000 });
  const before = await dc(() => window.detailcraft.model.toJSON());
  ok(!before.includes('"dappedEnds"'), 'a model with no dapped end saves no dapped data');
  const tabs = await page.$$eval('.dc-tabs [data-tab]', (t) => t.map((x) => x.dataset.tab));
  ok(tabs.indexOf('dapped') === tabs.indexOf('corbel') + 1, 'Dapped ends tab sits after Corbels');
  await page.click('[data-tab="dapped"]');
  await page.waitForSelector('[data-dapped-add]');
  ok(await page.locator('[data-dapped-none]').count() === 1, 'no dapped end yet, said');
  await page.click('[data-dapped-add]');
  await page.waitForSelector('[data-dapped-checks]');
  let r = await rows();
  ok(r.length === 6 && r.every((x) => x.st === 'ok' && /ratio \d/.test(x.res)), 'default end: six lines with ratios, all pass: ' + await ratios());
  ok((await rows('[data-dapped-limits]')).length === 2, 'two limits of the method listed');
  const geo = () => page.$eval('[data-dapped-fig] svg', (s) => Object.fromEntries(['main', 'tie', 'hanger', 'crack', 'plate', 'outline'].map((k) => [k, s.querySelectorAll(`path[data-k="${k}"]`).length])));
  let g = await geo();
  ok(g.main === 1 && g.tie === 6 && g.hanger === 6 && g.crack === 2 && g.plate === 1 && g.outline === 1, 'drawing: bar, 6 ties, 6 hanger stirrups, 2 dashed cracks, plate ' + JSON.stringify(g));
  const box = await page.$eval('[data-dapped-fig] svg', (s) => { const b = s.getBoundingClientRect(), v = s.viewBox.baseVal; return { w: b.width, h: b.height, vw: v.width, vh: v.height }; });
  ok(box.w > 300 && Math.abs(box.w / box.h - box.vw / box.vh) < 0.02, 'drawing to scale ' + JSON.stringify(box));
  ok((await page.locator('[data-report]').innerText()).includes('not a design sign-off'), 'the panel says an engineer must check');
  // units: the same ratios both ways
  await page.selectOption('[data-dapped-in="units"]', 'si'); await page.waitForTimeout(250);
  await page.selectOption('[data-dapped-in="units"]', 'us'); await page.waitForTimeout(250);
  ok(await val('h') === '27.559', 'US: h ' + await val('h') + ' in');
  const us = await ratios();
  await page.selectOption('[data-dapped-in="units"]', 'si'); await page.waitForTimeout(250);
  ok(await val('h') === '700', 'SI: h 700 mm');
  ok(await ratios() === us, 'US and SI: ratios the same: ' + us);
  ok(await page.locator('[data-dapped-in="Vu"]').inputValue() === '450', 'SI: Vu 450 kN');
  if (SHOTS) { await page.locator('[data-dapped-fig]').scrollIntoViewIfNeeded(); await page.locator('[data-dapped-fig]').screenshot({ path: path.join(SHOTS, 'dapped-fig.png') }); await page.screenshot({ path: path.join(SHOTS, 'dapped.png') }); }
  ok((await probs()).length === 0, 'Problems: no dapped line');
  // raise the reaction until the hanger steel fails
  await type('Vu', 500);
  ok((await rowOf('hanger')).st === 'fail', 'Vu 500 kN: the hanger steel fails: ' + (await rowOf('hanger')).text.slice(0, 110));
  const p = await probs();
  ok(p.length === 1 && p[0].code === 'dapped.hanger', 'Problems lists it ' + JSON.stringify(p));
  // click the problem from another tab
  await page.click('[data-tab="bom"]'); await page.waitForTimeout(200);
  await dc(() => window.ccProblems.open()); await page.waitForTimeout(400);
  await page.click(`[data-problem="${p[0]?.id}"] [data-problem-show]`); await page.waitForTimeout(500);
  ok(await page.locator('[data-tab="dapped"]').getAttribute('aria-selected') === 'true' && await page.locator('[data-dapped-checks]').count() === 1, 'click on the problem opens the tab on that end');
  await dc(() => window.ccProblems.close()); await page.waitForTimeout(200);
  await type('hanN', 7);
  ok((await rowOf('hanger')).st === 'ok' && (await probs()).length === 0, 'one more stirrup: passes, leaves Problems');
  ok((await geo()).hanger === 7 && (await svgText()).some((s) => /^7 #4/.test(s)), 'drawing shows 7 stirrups');
  await dc(() => window.detailcraft.act('undo')); await page.waitForTimeout(300);
  ok(await val('hanN') === '6', 'undo steps back the stirrup count');
  await dc(() => window.detailcraft.act('redo')); await page.waitForTimeout(300);
  // save, reload
  const saved = await dc(() => window.detailcraft.model.toJSON());
  const sj = JSON.parse(saved);
  ok(sj.dappedEnds?.length === 1 && sj.dappedEnds[0].hanN === 7 && sj.dappedEnds[0].Vu === 500, 'saved text holds the end');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 20000 });
  await dc((t) => window.detailcraft.model.load(t), saved);
  await page.click('[data-tab="problems"]'); await page.click('[data-tab="dapped"]');
  await page.waitForSelector('[data-dapped-checks]');
  ok(await val('hanN') === '7' && await val('Vu') === '500', 'reload and open: the end is there');
  await page.click('[data-dapped-del]'); await page.waitForTimeout(250);
  ok(!(await dc(() => window.detailcraft.model.toJSON())).includes('"dappedEnds"'), 'deleted: no dapped data saved');
  // Corbels as before
  await page.click('[data-tab="corbel"]'); await page.click('[data-corbel-add]');
  await page.waitForSelector('[data-corbel-checks]');
  const c = await page.$$eval('[data-corbel-checks] tbody tr', (x) => x.map((y) => y.dataset.status));
  ok(c.length > 8 && !c.includes('fail') && await page.locator('[data-corbel-fig] svg').count() === 1, 'Corbels tab: add, checks and section as before');
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' ; ').slice(0, 300) : ''));
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e).toString().slice(0, 600)); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'dapped-fail.png') }).catch(() => {}); }
await browser.close();
console.log(`browser-dapped: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
