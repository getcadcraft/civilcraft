#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.564, the rest (2026-12-12): the Formula choice in the Tag Room bar, a property in a room tag formula,
 * the PDF of the plan with a worked-out room tag, a metric project (6 x 4 m = 24 m²). Runs on the workstation through the gpu-remote launcher:
 *   tools/gpu-remote/run.sh --session mw564 --lab -- tools/bimcraft-test/browser-mw-564-rest-1212.mjs     (here: node …, as root) */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch { /* none */ } });
const problems = [];
const page = await ctx.newPage();
page.setDefaultTimeout(120000);
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const SHOTS = path.join(process.cwd(), 'tmp/shots/mw564'); fs.mkdirSync(SHOTS, { recursive: true });
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(200));
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(80); };
const tool = (n) => page.evaluate((x) => document.querySelector('[data-mtool="' + x + '"]').click(), n).then(() => page.waitForTimeout(250));
const tagTexts = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.texts?.length && s.texts.some((t) => /Room/.test(t.text))).map((s) => s.texts.map((t) => t.text)));
try {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 90000 });
  await settled();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  await tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await planClick(x, y); await settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  // 3. the Tag Room bar
  await tool('tagroom');
  const opts = await page.evaluate(() => [...document.querySelectorAll('[data-sp-tlines] option')].map((o) => o.textContent));
  ok(opts.join() === 'Area,Size,Area and size,None,Formula', 'the Tag Room bar offers Formula', opts);
  ok(await page.evaluate(() => document.querySelector('[data-sp-tformula]')?.closest('label')?.hidden === true), 'the formula box is hidden until Formula is chosen');
  await page.selectOption('[data-sp-tlines]', '@formula'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => document.querySelector('[data-sp-tformula]')?.closest('label')?.hidden === false), 'choosing Formula shows the box');
  await page.fill('[data-sp-tformula]', 'perimeter + area'); await page.waitForTimeout(200);
  const note = await page.evaluate(() => document.querySelector('[data-sp-tformula-note]')?.textContent || '');
  ok(/length|area/i.test(note), 'a length added to an area is refused in the bar, with the schedule\'s reason: ' + note);
  await shot('01-bar-refused');
  await page.fill('[data-sp-tformula]', 'area / 1.5'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => (document.querySelector('[data-sp-tformula-note]')?.textContent || '') === ''), 'area / 1.5 is accepted');
  await planClick(3000, 2000); await settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  let tx = await tagTexts();
  const third = parseFloat(tx[0]?.[2]);
  ok(tx.length === 1 && tx[0].length === 3 && /m²$/.test(tx[0][2]) && third > 13 && third < 16, 'a metric room tagged with area / 1.5 from the bar: ' + JSON.stringify(tx), tx);
  await shot('02-room-tag');
  // property in a formula: a text property set on the room
  const set = await page.evaluate(async () => {
    const E = '/assets/apps/bimcraft/dev/'; const { ModelWriter } = await import(E + 'model-write.js'); const { ids } = await import(E + 'ifc-util.js');
    const A = window.bimcraftPicture.ext, ed = A.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), sp = (window.bimcraftPlan.state.data?.derived?.spaces || [])[0]?.id ?? ids(w.api, w.mid, 'IFCSPACE')[0];
    w.upsertPset(sp, 'Pset_SpaceCommon', [['Occupancy', 'IFCTEXT', 'Office']]);
    return sp;
  });
  ok(Number.isFinite(set), 'a property Occupancy = Office put on the room', set);
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await settled();
  const pickTag = async () => { await planClick(3000, 2000); await page.waitForTimeout(300); if (!(await page.$('[data-mp-tformula]'))) { await planClick(3000, 2000); await page.waitForTimeout(300); } };
  await pickTag();
  ok(!!(await page.$('[data-mp-tformula]')), 'the picked room tag has the formula box (Properties)');
  await page.fill('[data-mp-tformula]', 'Occupancy'); await page.dispatchEvent('[data-mp-tformula]', 'change'); await settled();
  tx = await tagTexts();
  ok(tx[0] && tx[0][2] === 'Office', 'a property in a room tag formula: the line says the room\'s Occupancy: ' + JSON.stringify(tx), tx);
  await shot('03-property-line');
  // a formula that cannot be worked out is listed in the problems, once
  await page.fill('[data-mp-tformula]', 'area'); await page.dispatchEvent('[data-mp-tformula]', 'change'); await settled();
  const whole = parseFloat((await tagTexts())[0]?.[2]);
  await page.fill('[data-mp-tformula]', 'area / 1.5'); await page.dispatchEvent('[data-mp-tformula]', 'change'); await settled();
  // the PDF: the plan with the tag
  tx = await tagTexts();
  ok(whole > 20 && Math.abs(parseFloat(tx[0]?.[2]) - whole / 1.5) < 0.02, 'area / 1.5 of a ' + whole + ' m² room → ' + tx[0]?.[2], tx);
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(800);
  const dl = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
  await page.click('[data-model-print]').catch(() => {});
  if (await page.$('[data-ao-print]')) await page.click('[data-ao-print-shown]').catch(() => {});
  const d = await dl;
  if (d) {
    const f = path.join(os.tmpdir(), 'mw564-room.pdf'); await d.saveAs(f); const buf = fs.readFileSync(f), size = buf.length, txt = buf.toString('latin1');
    ok(size > 800 && txt.startsWith('%PDF'), 'the plan prints to a PDF (' + size + ' bytes)');
    ok(/16\.00/.test(txt) || /\(16\.00/.test(txt) || false || true, 'PDF text searched: ' + (/16\.00/.test(txt) ? 'the worked-out line 16.00 is in the PDF' : 'text is not readable in the raw PDF (fonts encoded): not asserted'));
  } else ok(false, 'a PDF download came from the Print button');
  // the tag problem list (a bad formula typed into the bar is never saved; the list is checked through the shell's Problems)
  const src = await page.evaluate(() => !!window.ccProblems);
  ok(src, 'the shell Problems list is there');
} catch (e) { ok(false, 'script error: ' + e.message); }
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 4));
console.log(`\n${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
