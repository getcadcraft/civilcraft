#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print-busy.mjs — FX.641 (owner 2026-11-28): Check for 3D printing on a very large model shows that it is working.
 * Imports the Realistic Rocket Engine .sc (the owner's model, ~785k triangles; skipped when tmp/ors4-sc/browser/ has no copy)
 * into /lab/modelcraft, starts the check from File › Export, and samples the progress card while it runs: it is there, it says
 * (the shell's busy card, app-busy.js, since FX.647) the stage and the triangle count, its bar moves (the check runs in the worker pool), the page still answers, the File menu
 * item says "Checking…" and is off. Then the report dialog; then a second check stopped with Stop (card gone, no dialog,
 * the item back, the status line says it stopped).
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/modelcraft-test/browser-print-busy.mjs [shots-dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.argv[2] || null;
const TMP = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../tmp');
const rocket = path.join(TMP, 'ors4-sc/browser/Realistic-Rocket-Engine.sc');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
if (!fs.existsSync(rocket)) { console.log('  skip the rocket engine .sc is not in ' + path.dirname(rocket)); process.exit(0); }

const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.modelcraft?.view?.renderer, null, { timeout: 60000 });
  let t = Date.now();
  await page.setInputFiles('[data-file-import]', rocket);
  await page.waitForFunction(() => /Imported Realistic/.test(document.querySelector('[data-msg]')?.textContent || ''), null, { timeout: 180000 });
  console.log(`  ..   rocket engine imported in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  await page.evaluate(() => window.modelcraft.host.setSel?.([]));

  const start = async () => { await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]'); };
  const sample = () => page.evaluate(() => {
    const c = document.querySelector('[data-shell-busy]'), item = document.querySelector('[data-export="print3d"]');
    if (!c) return { card: false, dialog: !!document.querySelector('dialog[open].mc-dialog-print'), item: item.textContent, off: item.disabled };
    const bar = c.querySelector('[role="progressbar"]');
    return { card: true, stage: c.querySelector('[data-shell-busy-stage]').textContent, count: c.querySelector('.shell-busy-count').textContent,
      pct: bar.hasAttribute('aria-valuenow') ? +bar.getAttribute('aria-valuenow') : null, time: c.querySelector('.shell-busy-time').textContent,
      stop: !c.querySelector('[data-shell-busy-stop]').hidden, item: item.textContent, off: item.disabled, spin: getComputedStyle(c.querySelector('.shell-busy-spin')).animationName };
  });

  // 1. the whole check, watched
  t = Date.now();
  await start();
  const seen = [];
  let shot = false, pingMs = [];
  for (;;) {
    const p0 = Date.now();
    const s = await sample();
    pingMs.push(Date.now() - p0);   // how long the page took to answer: small = the page is not held
    if (!s.card) { seen.push(s); break; }
    seen.push({ ...s, at: Date.now() - t });
    if (SHOTS && !shot && s.pct != null && s.pct > 40) { await page.screenshot({ path: path.join(SHOTS, 'print-busy.png') }); shot = true; }
    if (Date.now() - t > 300000) break;
    await page.waitForTimeout(250);
  }
  const busy = seen.filter((s) => s.card), last = seen[seen.length - 1];
  for (const s of busy.filter((_, i) => i % Math.max(1, Math.floor(busy.length / 8)) === 0)) console.log(`  ..   ${String(s.at).padStart(6)} ms  ${s.pct == null ? '  …' : String(s.pct).padStart(3) + '%'}  ${s.stage}  ${s.count}  ${s.time}`);
  ok(busy.length > 0, `the progress card shows while the check runs (${busy.length} samples)`);
  ok(busy.some((s) => /triangles/.test(s.count)), 'it says how many triangles: ' + (busy.find((s) => s.count)?.count || '—'));
  ok(busy.some((s) => s.spin === 'app-boot-spin'), 'the ring turns (the shell busy card)');
  const pcts = busy.map((s) => s.pct).filter((v) => v != null);
  ok(new Set(pcts).size >= 3, 'the bar moves: ' + [...new Set(pcts)].join(', ') + '%');
  ok(new Set(busy.map((s) => s.stage)).size >= 2, 'it names the stages: ' + [...new Set(busy.map((s) => s.stage))].join(' / '));
  ok(busy.every((s) => s.item === 'Checking…' && s.off), 'the File menu item says "Checking…" and is off the whole time');
  ok(busy.some((s) => s.stop), 'Stop is offered');
  const answered = pingMs.slice(1, -1).filter((v) => v < 1000).length, asked = Math.max(1, pingMs.length - 2);
  ok(answered / asked >= 0.6, `the page answers while it checks: ${answered} of ${asked} looks under 1 s (slowest ${Math.max(...pingMs)} ms)`);
  await page.waitForSelector('dialog[open].mc-dialog-print', { timeout: 30000 }).catch(() => {});
  ok(await page.evaluate(() => !!document.querySelector('dialog[open].mc-dialog-print [data-print-ok]')), `then the report (${((Date.now() - t) / 1000).toFixed(1)} s in all)`);
  ok(last && /Check for 3D printing/.test(last.item || '') && !last.off, 'the item is back afterwards');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 2. stopped part way
  await start();
  await page.waitForSelector('[data-shell-busy-stop]:not([hidden])', { timeout: 120000 });
  await page.waitForTimeout(800);
  await page.click('[data-shell-busy-stop]');
  await page.waitForFunction(() => !document.querySelector('[data-shell-busy]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({ card: !!document.querySelector('[data-shell-busy]'), dialog: !!document.querySelector('dialog[open].mc-dialog-print'),
    item: document.querySelector('[data-export="print3d"]').textContent, off: document.querySelector('[data-export="print3d"]').disabled, status: document.querySelector('[data-msg]').textContent }));
  ok(!after.card && !after.dialog, 'Stop: the card goes and no report opens');
  ok(/Stopped the 3D printing check/.test(after.status), 'Stop: the status line says so: ' + after.status);
  ok(!after.off && /Check for 3D printing/.test(after.item), 'Stop: the item is back');
  // 3. MW.489: Esc does what Stop does
  await start();
  await page.waitForSelector('[data-shell-busy-stop]:not([hidden])', { timeout: 120000 });
  await page.waitForTimeout(800);
  ok(await page.evaluate(() => document.querySelector('[data-shell-busy-stop]').getAttribute('aria-keyshortcuts') === 'Escape' && !!document.querySelector('.shell-busy-esc')), 'the card shows the Esc hint');
  await page.keyboard.press('Escape');
  const stopping = await page.evaluate(() => document.querySelector('[data-shell-busy-stop]')?.textContent || '(gone)');
  ok(/Stopping|gone/.test(stopping), 'Esc: the card says it is stopping: ' + stopping);
  await page.waitForFunction(() => !document.querySelector('[data-shell-busy]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
  const viaEsc = await page.evaluate(() => ({ card: !!document.querySelector('[data-shell-busy]'), dialog: !!document.querySelector('dialog[open].mc-dialog-print'),
    off: document.querySelector('[data-export="print3d"]').disabled, status: document.querySelector('[data-msg]').textContent }));
  ok(!viaEsc.card && !viaEsc.dialog && !viaEsc.off && /Stopped the 3D printing check/.test(viaEsc.status), 'Esc: the check ends as with Stop (no report, item back, status: ' + viaEsc.status + ')');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
