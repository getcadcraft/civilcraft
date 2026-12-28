#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-gh-d5.mjs — GitHub issues detailcraft 13 and 15 in the lab app: a shear tab of M20 A325 at 50 mm pitch warns by AISC 360-22 J3.4 (and not in an
 * EN project), and the two footings of issue 13 fail the hooked-bar development in the Foundation tab.
 *   tools/gpu-remote/run.sh --session gh-d5 --lab -- tools/detailcraft-test/browser-gh-d5.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : 'tmp/gpu-runs/gh-d5';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const fill = async (loc, v) => { await loc.fill(String(v)); await loc.press('Tab'); await page.waitForTimeout(150); };
const problems = (id) => dc((i) => window.ccProblems.store.list({}).filter((p) => (p.about || []).some((a) => a.id === i)).map((p) => p.message || p.text || ''), id);

try {
  await page.context().addCookies(labCookie());
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.model, null, { timeout: 20000 });
  const cid = await dc(() => {
    const m = window.detailcraft.model;
    const col = m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'W12x50', start: [0, 0, 0], end: [0, 0, 6000] }));
    const beam = m.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 0, 4000], end: [5000, 0, 4000], position: 'top' }));
    return m.change('j', (tx) => tx.addConnection({ type: 'sheartab', beam, end: 'start', column: col, params: { boltD: 20, hole: 22, grade: 'A325', pitch: 50 } }));
  });
  await dc((id) => window.detailcraft.select({ kind: 'conn', id }), cid);
  await page.waitForTimeout(1200);
  const body = await page.locator('body').innerText();
  ok(/2⅔·d = 53\.3 mm \(AISC 360-22 J3\.4\)/.test(body), 'the connection\'s properties show the AISC pitch warning');
  ok(!/under 2\.2·d0/.test(body), 'and no EN line');
  const list = await problems(cid);
  ok(list.some((x) => /J3\.4/.test(x)), 'Problems lists it: ' + list.join(' | '));
  await page.screenshot({ path: path.join(SHOTS, 'sheartab-aisc.png') });

  // the two footings of issue 13, the loads typed in the Foundation tab
  const ids = await dc(() => { const m = window.detailcraft.model; m.change('t', (tx) => {
    tx.addFooting({ x: 8000, y: 0, top: 0, L: 1800, B: 1800, H: 600, concrete: '4000 psi', mat: { barX: '#8', sX: 150, barY: '#8', sY: 150, cover: 75, hooks: true } });
    tx.addFooting({ x: 12000, y: 0, top: 0, L: 2000, B: 2000, H: 650, concrete: '4000 psi', mat: { barX: '#11', sX: 250, barY: '#11', sY: 250, cover: 75, hooks: true } }); }); return m.state.footings.map((f) => f.id); });
  await page.click('[data-tab="foundation"]');
  await page.waitForSelector('[data-fnd-add]');
  await fill(page.locator('[data-report] .dc-props input').first(), 300);
  for (const [i, P] of [[0, 900], [1, 1000]]) {
    await page.locator(`[data-fnd-add="${ids[i]}"]`).click();
    await page.waitForSelector(`[data-fnd-loads="${ids[i]}"] tbody tr`);
    const rows = page.locator(`[data-fnd-loads="${ids[i]}"] tbody tr`);
    await fill(rows.nth(0).locator('input').nth(0), Math.round(P / 1.4 * 10) / 10);
    await fill(rows.nth(1).locator('input').nth(0), P);
    const cx = page.locator(`[data-fnd-loads="${ids[i]}"] tbody tr`);
    const vals = await cx.nth(0).locator('input').evaluateAll((l) => l.map((x) => x.value));
    console.log('  load row ' + vals.join(', '));
    await page.waitForSelector(`[data-fnd-checks="${ids[i]}"] tbody tr`);
    const lines = await page.$$eval(`[data-fnd-checks="${ids[i]}"] tbody tr`, (r) => r.map((x) => ({ id: x.dataset.fndCheck, st: x.dataset.status, text: x.textContent })));
    const dev = lines.filter((l) => /^development/.test(l.id));
    ok(dev.length === 2 && dev.every((l) => l.st === 'fail' && /with a hook \(ACI 318-19 25\.4\.3\.1\)/.test(l.text)), `footing ${i + 1}: development fails: ` + dev.map((l) => l.text).join(' / '));
  }
  await page.locator(`[data-fnd-checks="${ids[1]}"]`).scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'footing-hooks.png') });

  // an EN project keeps the EN limits: 50 mm is over 2.2 · 22 = 48.4
  await dc(() => window.detailcraft.model.change('t', (tx) => { tx.s.analysis = { ...(tx.s.analysis || {}), design: { code: 'en' } }; }));
  const code = await dc(() => window.detailcraft.model.state.analysis?.design?.code || '');
  if (code === 'en') { await page.waitForTimeout(800); ok(!(await problems(cid)).some((x) => /AISC 360-22/.test(x)), 'EN project: no AISC line'); }
  else console.log('  note: EN project not set from the page (covered by the Node test)');
} finally {
  await browser.close();
}
ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
