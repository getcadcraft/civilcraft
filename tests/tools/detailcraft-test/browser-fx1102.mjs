#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-fx1102.mjs: FX.1102 in the real /lab app. A frame of columns and beams with an end plate at every joint, all the joints selected,
 * a template used on them through the Properties panel ("Use ... on N joints"): the time from the click until the panel says it is done.
 * Heavy for N = 32 (about 2,000 joints): run it on the workstation:
 *   tools/gpu-remote/run.sh --session fx1102 --lab -- tools/detailcraft-test/browser-fx1102.mjs --n 32
 *   node tools/detailcraft-test/browser-fx1102.mjs --n 12        (small, here)
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg('--n', 12)), LIMIT = Number(arg('--limit', 20)) * 1000;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.model, null, { timeout: 60000 });
  console.log(await machine(page));
  const made = await page.evaluate((n) => {
    const m = window.detailcraft.model;
    m.change('frame', (tx) => {
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) tx.addMember({ type: 'column', profile: 'W12x50', start: [i * 6000, j * 6000, 0], end: [i * 6000, j * 6000, 4000] });
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < n; j++) tx.addMember({ type: 'beam', profile: 'W16x26', start: [i * 6000, j * 6000, 4000], end: [(i + 1) * 6000, j * 6000, 4000] });
    });
    const col = new Map(m.state.members.filter((x) => x.type === 'column').map((x) => [x.start[0] + ',' + x.start[1], x.id]));
    const ids = m.change('ep', (tx) => {
      const out = [];
      for (const b of m.state.members.filter((x) => x.type === 'beam')) for (const end of ['start', 'end']) { const c = col.get(b[end][0] + ',' + b[end][1]); if (c) try { out.push(tx.addConnection({ type: 'endplate', beam: b.id, end, column: c })); } catch { /* none */ } }
      return out;
    });
    m.change('tpl', (tx) => tx.addTemplate({ name: 'Deep plate', type: 'endplate', params: { tp: 20, cstSides: 2 } }));
    return ids.length;
  }, N);
  console.log('joints made: ' + made);
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.detailcraft.setSelection(window.detailcraft.model.state.connections.filter((c) => c.type === 'endplate').map((c) => ({ kind: 'conn', id: c.id }))));
  await page.waitForSelector('[data-tpl-apply]', { timeout: 60000 });
  const t0 = Date.now();
  await page.click('[data-tpl-apply]');
  await page.waitForFunction(() => /Deep plate/.test(document.querySelector('[data-status]')?.textContent || '') , null, { timeout: LIMIT + 60000 }).catch(() => {});
  const took = Date.now() - t0;
  const msg = await page.textContent('[data-status]');
  console.log('status: ' + msg.trim().slice(0, 120) + '  took ' + took + ' ms');
  ok(took < LIMIT, `using a template on ${made} joints took ${(took / 1000).toFixed(1)} s (limit ${LIMIT / 1000} s)`);
  const tp = await page.evaluate(() => window.detailcraft.model.state.connections.filter((c) => c.type === 'endplate' && c.params.tp === 20).length);
  ok(tp === made, 'every joint took the template (' + tp + ' of ' + made + ')');
  ok(errs.length === 0, 'no console errors ' + errs.slice(0, 2).join(' | '));
} finally { await browser.close(); }
console.log(`${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
