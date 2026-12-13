#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 200
/**
 * browser-bim-fx1110.mjs — FX.1110 in the real lab page: the Project browser offers two ready-made schemes to a file with none. "No thanks" must not
 * mark the file changed (no star in the title bar, no unsaved edit), must close the offer, and must keep it closed when the same file is opened
 * again. "Add them" is a real edit and does mark it (one undo step).
 *   node tools/bimcraft-test/browser-bim-fx1110.mjs [--shots dir]        run as root
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openLab } from '../shell-test/lab-page.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/bimcraft/dev');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 300) + ')' : '')); } };
const N = await import(path.join(APP, 'new-model.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fx1110-'));
const FILE = path.join(tmp, 'plain.ifc');
fs.writeFileSync(FILE, N.newBuilding({ name: 'No schemes', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'plain.ifc', now: new Date('2026-12-11T12:00:00Z') }));
const lab = await openLab('bimfx1110');
const errs = [];
const state = (page) => page.evaluate(() => ({ dirty: !!window.bimcraftRes?.api?.ed?.()?.dirty, changes: window.bimcraftRes?.api?.ed?.()?.changes?.length ?? -1, title: document.title, offer: !!document.querySelector('[data-pb-offer]') }));
let page = null;
async function load() {
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForFunction(() => /Opened /.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
}
try {
  ({ page } = await lab.page('bimcraft', { layout: 'docked', viewport: { width: 1600, height: 1400 }, storage: { 'bimcraft.model.units': 'mm', 'bimcraft.pb.mode': 'kind' }, prepare: false }));
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::ERR|status of 429/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await load();
  await page.waitForSelector('[data-pb-offer]', { state: 'attached', timeout: 30000 });
  const before = await state(page);
  ok(before.offer && !before.dirty && before.changes === 0 && !/\*|•/.test(before.title), 'a file with no schemes: the offer is there and the file is unchanged', before);
  await page.evaluate(() => document.querySelector('[data-pb-offer-no]').click());
  await page.waitForTimeout(800);
  const after = await state(page);
  ok(!after.offer, 'No thanks closes the offer', after);
  ok(!after.dirty && after.changes === 0, 'and the file is not changed (no edit recorded)', after);
  ok(!/\*|•/.test(after.title), 'and the title bar has no star', after.title + ' / ' + before.title);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fx1110-after-no.png') });
  // the same file opened again in this browser (the page loaded again): "stop asking" holds
  await page.reload({ waitUntil: 'networkidle' });
  await load();
  const again = await state(page);
  ok(!again.offer && !again.dirty, 'opened again, the offer stays closed and the file is unchanged', again);
} catch (e) { ok(false, 'the run stopped: ' + e.message); }
ok(!errs.length, 'no console errors', errs.slice(0, 3));
console.log(`\nbrowser-bim-fx1110: ${pass} passed, ${fail} failed`);
await lab.close();
process.exit(fail ? 1 : 0);
