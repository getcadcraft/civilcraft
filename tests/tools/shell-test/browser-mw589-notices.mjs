#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw589-notices.mjs — MW.589 (change notices) in the real /lab pages with a real mouse: each app loads, the channel to Studio is a
 * stand-in that records what the app says (control.change), and a click that selects / a drag that moves an object are checked.
 *   tools/gpu-remote/run.sh --session mw589 --lab -- tools/shell-test/browser-mw589-notices.mjs [--shots <dir>] [--apps a,b]     (as root)
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const SHOTS = arg('--shots');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const APPS = (arg('--apps') || 'cadcraft,bimcraft,partcraft,modelcraft,detailcraft,markupcraft,takeoffcraft,civilcraft').split(',');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const browser = await launch({ webgl: true });

const hook = (page, app) => page.evaluate(async (app) => {
  const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/dev\/host\.js(\?|$)/.test(n)) || '/assets/apps/' + app + '/dev/host.js';   // the resource list is capped, so a big page may not list it
  const c = (await import(u)).getHost({ app }).control;
  window.__n = [];
  c.configure({ enabled: true, groups: ['read', 'edit'], channel: { on: () => () => {}, post: (type, data) => { if (type === 'control.change') window.__n.push(data); } } });
  window.__c = c;
  return c.enabled;
}, app);
const notes = (page) => page.evaluate(() => window.__n.splice(0));
const call = (page, name, args) => page.evaluate(async ([name, args]) => { const r = await window.__c.call(name, args); return r && { isError: !!r.isError, out: r.structuredContent || null, text: (r.content?.[0]?.text || '').slice(0, 300) }; }, [name, args]);
const drag = async (page, a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await page.waitForTimeout(40); } await page.mouse.up(); await page.waitForTimeout(2500); };
const kinds = (n) => JSON.stringify(n).slice(0, 600);
const sel = (n) => n.filter((x) => x.kind === 'selection');
const finals = (n) => n.filter((x) => x.kind === 'drag' && x.final === true);

const STEPS = {
  async cadcraft(page) {
    await page.waitForFunction(() => window.cadcraft?.view, null, { timeout: 90000 });
    const r = await call(page, 'command_run', { input: ['LINE', '0,0', '100,0', ''] });
    ok(r && !r.isError, 'cadcraft: a line drawn', r && r.text);
    await page.evaluate(() => window.cadcraft.view.fit()); await page.waitForTimeout(800);
    const at = (x, y) => page.evaluate(([x, y]) => { const v = window.cadcraft.view, p = v.toScreen(x, y), r = v.over.getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; }, [x, y]);
    await notes(page);
    const q = await at(25, 0); await page.mouse.click(q.x, q.y); await page.waitForTimeout(600);
    let n = await notes(page);
    ok(sel(n).length === 1 && sel(n)[0].ids?.length === 1, 'cadcraft: a click on the line gives one selection notice with its id', kinds(n));
    const mid = await at(50, 0); await drag(page, mid, { x: mid.x, y: mid.y - 120 });
    n = await notes(page);
    ok(finals(n).length === 1, 'cadcraft: dragging the line\'s middle grip gives one final drag notice', kinds(n));
    await page.keyboard.press('Escape'); await notes(page);
    await page.mouse.move(q.x, q.y + 200); await page.mouse.down({ button: 'middle' }); await page.mouse.move(q.x + 80, q.y + 240); await page.mouse.up({ button: 'middle' }); await page.waitForTimeout(2200);
    n = await notes(page); ok(!n.some((x) => x.kind === 'drag'), 'cadcraft: a pan gives no drag notice', kinds(n));
  },
  async bimcraft(page) {
    await page.waitForSelector('[data-empty] [data-new]', { timeout: 90000 });
    await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
    await page.fill('[data-new-name]', 'Notices'); await page.click('[data-new-ok]');
    await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 90000 }); await page.waitForTimeout(2500);
    await hook(page, 'bimcraft');
    const r = await call(page, 'walls_add', { points: [[0, 0], [6000, 0]] });
    ok(r && !r.isError, 'bimcraft: a wall added', r && r.text);
    await page.waitForTimeout(2000);
    await page.evaluate(() => window.bimcraftPlan.view && window.bimcraftPicture?.ext?.fitPlan?.()); await page.waitForTimeout(1000);
    const at = (x, y) => page.evaluate(([x, y]) => { const v = window.bimcraftPlan.view, r = v.canvas.getBoundingClientRect(), p = v.toScreen([x, y]); return { x: r.left + p.x, y: r.top + p.y }; }, [x, y]);
    await notes(page);
    const q = await at(2000, 0); await page.mouse.click(q.x, q.y); await page.waitForTimeout(1500);
    let n = await notes(page);
    ok(sel(n).length === 1 && sel(n)[0].ids?.length === 1, 'bimcraft: a click on the wall gives one selection notice with its id', kinds(n));
    await drag(page, q, { x: q.x, y: q.y - 90 });
    n = await notes(page);
    ok(finals(n).length === 1, 'bimcraft: dragging the wall in plan gives one final drag notice', kinds(n));
  },
  async partcraft(page) {
    await page.waitForFunction(() => window.partcraft && window.__c, null, { timeout: 90000 });
    const r = await call(page, 'design_make', { generator: 'bracket', force: 200, arm: 100, material: 'aluminium' });
    ok(r && !r.isError, 'partcraft: a bracket made', r && r.text);
    await page.waitForTimeout(3000); await notes(page);
    const nodes = page.locator('.pc-node');
    for (let i = 0; i < await nodes.count(); i++) { if (!(await nodes.nth(i).isVisible())) continue; await nodes.nth(i).click(); await page.waitForTimeout(150); if (await page.evaluate(() => window.partcraft.sel?.kind === 'feature')) break; }
    await page.waitForTimeout(800);
    const n = await notes(page), last = sel(n).pop();
    const id = await page.evaluate(() => window.partcraft.sel?.id);
    ok(!!last && String(last.ids?.[0]) === String(id), 'partcraft: clicking a feature in the tree gives a selection notice with its id', String(id) + ' ' + kinds(n));
  },
  async modelcraft(page) {
    await page.waitForFunction(() => window.modelcraft?.view && window.__c, null, { timeout: 90000 });
    const r = await call(page, 'box_add', { size: [2000, 2000, 2000], name: 'Notice box' });
    ok(r && !r.isError, 'modelcraft: a box added', r && r.text);
    await page.waitForTimeout(2000); await notes(page);
    const c = await page.evaluate(() => { const r = (window.modelcraft.view.canvas || document.querySelector('canvas')).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.keyboard.press('Shift+z'); await page.waitForTimeout(800);
    await page.mouse.click(c.x, c.y); await page.waitForTimeout(800);
    let n = await notes(page);
    ok(sel(n).length >= 1 && sel(n)[0].ids?.length >= 1, 'modelcraft: a click on the box gives a selection notice with its id', kinds(n));
    await page.keyboard.press('m'); await page.waitForTimeout(300);
    await drag(page, c, { x: c.x + 140, y: c.y });
    n = await notes(page);
    ok(finals(n).length === 1, 'modelcraft: a drag with the Move tool gives one final drag notice', kinds(n));
  },
};

try {
  for (const app of APPS) {
    console.log('== ' + app);
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    await ctx.addCookies(labCookie());
    const page = await ctx.newPage(), problems = [];
    page.on('pageerror', (e) => { if (e.message !== 'Unexpected end of input') problems.push(e.message + ' ' + String(e.stack || '').split('\n')[1]); });
    try {
      await page.goto('https://getcadcraft.com/lab/' + app, { waitUntil: 'load' });
      await page.waitForTimeout(5000);
      ok(await hook(page, app), app + ': the page loads and takes assistants with the stand-in channel');
      if (STEPS[app]) await STEPS[app](page);
      else {   // the other apps: clicks and a drag on the empty page change nothing, so nothing is said
        await notes(page);
        await page.mouse.click(800, 500); await drag(page, { x: 800, y: 500 }, { x: 900, y: 560 });
        const n = await notes(page);
        ok(!n.some((x) => x.kind === 'drag'), app + ': a drag that changes nothing gives no drag notice', kinds(n));
      }
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, app + '.png') });
    } catch (e) { ok(false, app + ': ' + e.message.split('\n')[0]); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, app + '-error.png') }).catch(() => {}); }
    ok(problems.length === 0, app + ': no page errors', problems.slice(0, 3).join(' / '));
    await ctx.close();
  }
  // the help section
  if (!arg('--apps')) {
    const ctx = await browser.newContext(); await ctx.addCookies(labCookie());
    const page = await ctx.newPage();
    await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.cadcraftHelp, null, { timeout: 90000 });
    await page.evaluate(() => window.cadcraftHelp.open('use-with-ai-assistants'));
    await page.waitForTimeout(2500);
    const t = await page.evaluate(() => document.body.innerText);
    ok(/For programmers: the address, the token and the messages/.test(t) && /notifications\/cadcraft\/changed/.test(t) && /changes_since/.test(t), 'help: the section for programmers is shown, with the notice name and changes_since');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'help.png') });
    await ctx.close();
  }
} finally { await browser.close().catch(() => {}); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
