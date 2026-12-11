#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pipe.mjs — 0.14 MW.243: Pipe in https://getcadcraft.com/lab/partcraft (headless Chromium), Exact Solids switched on from
 * the status bar: Features › More › Pipe on an L of two 100 mm lines, sizes typed in the panel, Mass properties, a radius that
 * does not fit, edits to the diameter and the sketch, a mitered corner, a parameter, undo, save and reopen.
 *
 *   PC_EXACT=0 node tools/partcraft-test/browser-pipe.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0: this check is of Exact Solids WITHOUT the OpenCascade oracle.');
const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot, nearRel } = h;
const PI = Math.PI;
const status = async () => (await h.statusText()) || '';
const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); await page.waitForTimeout(250); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const last = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { f, status: r?.status, message: r?.message || '', pipe: r?.pipe || null, fallback: window.partcraft.regen.krn?.fallback || null }; });
const props = () => page.evaluate(() => document.querySelector('[data-props]')?.textContent || '');
const type = async (key, value) => {
  const box = page.locator(`input[data-pipe="${key}"]:visible`).first();
  await box.fill(String(value)); await box.press('Enter'); await built(); await page.waitForTimeout(300);
};
const text = (sel) => page.locator(`${sel}:visible`).first().textContent({ timeout: 5000 });
// two 100 mm lines at a right angle, on the front plane
const ell = () => {
  const { P, S } = window.partcraft, part = P.newPart('Rail');
  const b = S.newSketch(), l = S.addLine(b, [0, 0], [0, 100]); S.addLine(b, l.p2, [100, 100]);
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
  return JSON.stringify(part);
};
const massCard = async () => {
  await pc(() => document.querySelector('[data-cmd="view-mass"]').click());
  await page.waitForFunction(() => /Volume/.test(document.querySelector('[data-measure-mass]')?.closest('[class*="pc-measure"]')?.parentElement?.textContent || ''), null, { timeout: 20000 });
  return page.evaluate(() => { const b = document.querySelector('[data-measure-mass]'); let n = b; while (n && !/Volume/.test(n.textContent)) n = n.parentElement; return n.innerText; });
};

try {
  console.log('\n== Exact Solids off');
  await pc((t) => window.partcraft.openText(t, 'Rail.partcraft.json'), await pc(ell));
  await built();
  const n0 = await pc(() => window.partcraft.part.features.length);
  await menu('pipe');
  ok(/Pipe needs Exact Solids/.test(await status()) && (await pc(() => window.partcraft.part.features.length)) === n0, `choosing Pipe: "${await status()}", nothing added`);

  console.log('\n== Exact Solids on; step 1: diameter 20, bend radius 30');
  await page.click('[data-kernel]');
  await page.getByRole('menuitem', { name: /Exact Solids/ }).or(page.locator('button, a, li', { hasText: /^\s*Exact Solids\s*$/ })).first().click();
  await page.waitForFunction(() => !!window.ccExactSolids && window.partcraft.regen.krn, null, { timeout: 90000 });
  await built();
  await menu('pipe');
  let r = await last();
  ok(r.f.type === 'pipe' && r.f.name === 'Pipe1' && r.status === 'ok' && !r.fallback, `Features › More › Pipe adds Pipe1 along the sketch (${r.status} ${r.message})`);
  await type('d', 20);
  await type('bend', 30);
  r = await last();
  const L = 140 + 15 * PI;
  ok(r.status === 'ok' && !r.fallback && nearRel(r.pipe.length, L, 1e-9), `center line ${r.pipe?.length} (2·70 + 30·π/2 = ${L})`);
  ok(/187\.12/.test(await text('[data-pipe-length]')) && (await text('[data-pipe-bends]')).trim() === '90°', `panel: "${await text('[data-pipe-length]')}", bends "${await text('[data-pipe-bends]')}"`);
  ok(nearRel(await vol(), PI * 100 * L, 5e-3), `solid volume ${await vol()} (${PI * 100 * L})`);
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); });
  await shot('pipe-solid');

  console.log('\n== step 2: wall 2, then closed ends');
  ok(await page.locator('label.pc-check:visible', { hasText: 'Closed ends' }).locator('input').isDisabled(), 'Closed ends is greyed while the wall is 0');
  await type('wall', 2);
  r = await last();
  ok(r.status === 'ok' && !r.fallback && nearRel(await vol(), PI * 36 * L, 5e-3), `hollow volume ${await vol()} (ring area x length ${PI * 36 * L})`);
  let card = await massCard();
  const shown = (s) => { const m = /Volume[^\d]*([\d.,  ]+)\s*(mm|cm)/.exec(s); return m ? Number(m[1].replace(/[,  ]/g, '')) * (m[2] === 'cm' ? 1000 : 1) : NaN; };
  ok(nearRel(shown(card), PI * 36 * L, 5e-3), `Mass properties: ${JSON.stringify(/Volume[^\n]*(\n[^\n]*)?/.exec(card)?.[0])} against ${(PI * 36 * L).toFixed(1)}`);
  await shot('pipe-mass');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  await page.locator('label.pc-check:visible', { hasText: 'Closed ends' }).locator('input').check(); await built(); await page.waitForTimeout(300);
  r = await last();
  const closed = PI * 100 * L - PI * 64 * (L - 4);
  ok(r.f.capped && r.status === 'ok' && !r.fallback && nearRel(await vol(), closed, 5e-3), `closed ends: ${await vol()} (${closed})`);

  console.log('\n== step 3: bend radius 150');
  await type('bend', 150);
  r = await last();
  ok(r.status === 'error' && /leg 1 of the path is 100 mm long\. The largest radius that fits is 100 mm/.test(r.message), `refused: "${r.message}"`);
  ok((await props()).includes('largest radius that fits is 100 mm'), 'the panel says it');
  await shot('pipe-refused');
  await type('bend', 30);

  console.log('\n== step 4: edit the diameter, then the sketch');
  await type('d', 12);
  r = await last();
  ok(r.status === 'ok' && nearRel(await vol(), PI * 36 * L - PI * 16 * (L - 4), 5e-3), `diameter 12: ${await vol()}`);
  await pc(() => {
    const p = window.partcraft, next = JSON.parse(JSON.stringify(p.part));
    next.features[0].sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((e) => { e.x = 150; });
    p.openText(JSON.stringify(next), 'Rail.partcraft.json');
  });
  await built(); await page.waitForTimeout(300);
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.at(-1).id));
  r = await last();
  ok(r.status === 'ok' && nearRel(r.pipe.length, L + 50, 1e-9) && /237\.12/.test(await text('[data-pipe-length]')), `the sketch's leg made 150: center line ${r.pipe?.length}`);

  console.log('\n== step 5: bend radius 0 is a miter');
  await type('bend', 0);
  r = await last();
  ok(r.status === 'ok' && !r.fallback && r.pipe.length === 250 && nearRel(await vol(), PI * 36 * 250 - PI * 16 * 246, 5e-3), `mitered: length ${r.pipe?.length}, volume ${await vol()}`);
  await shot('pipe-mitered');

  console.log('\n== a parameter, undo, save and open again');
  await type('bend', '=40');
  r = await last();
  ok(r.status === 'ok' && r.f.bend === 40, `"=40" typed: bend ${r.f.bend}`);
  await page.click('[data-cmd="undo"]'); await built(); await page.waitForTimeout(250);
  ok((await last()).f.bend === 0, 'Undo goes back to the miter');
  const saved = await pc(() => ({ text: window.partcraft.P.toJSON(window.partcraft.part), v: window.partcraft.P.VERSION }));
  const v0 = await vol();
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), saved.text); await built(); await page.waitForTimeout(300);
  r = await last();
  ok(JSON.parse(saved.text).version === saved.v && r.f.type === 'pipe' && r.status === 'ok' && nearRel(await vol(), v0, 1e-9), `saved as version ${saved.v}, opened again: ${await vol()}`);
  const errs = h.problems.filter((p) => !/favicon|Failed to load resource/.test(p));
  ok(!errs.length, 'no console errors ' + errs.slice(0, 3).join(' | '));
} catch (e) { await h.failed(e); }
await h.finish();
