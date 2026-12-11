#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-handover.mjs — MW.446 Hand over: a signed-off takeoff saved as a sealed copy that opens read only, in the real TakeoffCraft page (/lab), headless:
 * when a figure changes) and BK.142 (a figure of the estimate selects the marks it came from) in the real TakeoffCraft page, /lab,
 * headless (session bk-r3-schedules-10):
 *   nice -n 10 timeout 300 node tools/takeoffcraft-test/browser-handover.mjs [--shots <dir>]      run as root (a test admin session)
 * Count items on a real PDF sheet (counts need no scale). Expected values are worked out beside each check.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (...a) => execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/takeoffcraft-test/admin.php'), ...a], { encoding: 'utf8' });
const S = JSON.parse(admin('session', 'main'));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const throttled = new Set();
  page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
  await ctx.addCookies([{ name: S.name, value: S.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto('https://getcadcraft.com/lab/takeoffcraft?space=paper');
  await page.waitForFunction(() => window.takeoffcraft?.ready === true && !!window.takeoffcraft.recovery, null, { timeout: 30000 });
  if (await page.evaluate(() => window.takeoffcraft.recovery) === 'asking') { await page.click('[data-autosave-discard-all]'); await page.waitForFunction(() => !document.querySelector('[data-autosave-dialog]')); }
  const T = (fn, a) => page.evaluate(fn, a);
  const dismissAsk = async () => { await page.waitForTimeout(500); };
  await page.setInputFiles('[data-file-pdf]', path.join(ROOT, 'fixtures/pdf/kitchen-plan-sheet.pdf'));
  await page.waitForFunction(() => window.takeoffcraft.sheets().length > 0 && !!window.takeoffcraft.sheet(), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const made = await T(() => {
    const tc = window.takeoffcraft, m = tc.model, sheet = tc.sheet();
    m.addItems([{ name: 'Doors', type: 'count', unit: 'EA', mat: 2500000, lab: 800000 }, { name: 'Sinks', type: 'count', unit: 'EA' }]);
    const [d, s] = m.state.items.slice(-2);
    for (let i = 0; i < 4; i++) m.addMark({ item: d.id, sheet, pts: [{ x: 100 + 40 * i, y: 100 }] });
    for (let i = 0; i < 2; i++) m.addMark({ item: s.id, sheet, pts: [{ x: 100 + 40 * i, y: 200 }] });
    return { doors: d.id, sinks: s.id, marks: m.state.marks.map((x) => x.id) };
  });
  await page.waitForTimeout(400);
  if (await page.evaluate(() => document.querySelector('.tc')?.classList.contains('is-qty-closed') || document.querySelector('[data-qty-table]')?.getBoundingClientRect().height === 0)) { await page.click('[data-qty-toggle]'); await page.waitForTimeout(300); }

  console.log('== 1. hand over before sign-off');
  await page.click('[data-handover-open]');
  await page.waitForSelector('[data-handover-dialog]');
  ok(await page.locator('[data-handover-dialog="needsign"]').count() === 1 && /Sign off the estimate first/.test(await page.locator('[data-handover-needsign]').textContent()) && await page.locator('[data-handover-save]').count() === 0, 'it says to sign off first, and offers no save');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'needsign.png') });
  await page.click('[data-handover-sign-first]');
  await page.waitForSelector('[data-signoff-dialog]');
  await page.fill('[data-signoff-name]', 'Ana Ruiz'); await page.fill('[data-signoff-role]', 'Estimator');
  await page.click('[data-signoff-sign]'); await page.waitForTimeout(400);
  ok((await T(() => window.takeoffcraft.model.signoff()))?.by === 'Ana Ruiz', 'signed off from there');
  // sign-off is cleared by a change of figures, so the person steps through marks first in the normal order: undo the sign and redo it after checking
  await page.click('[data-signoff-clear]'); await page.waitForTimeout(300);

  console.log('== 2. step through half the marks, sign off, hand over');
  for (let i = 0; i < 3; i++) { await page.click('[data-act="next-flag"]'); await page.waitForTimeout(500); }
  const seen = await T(() => window.takeoffcraft.model.reviewCounts());
  ok(seen.marks === 6 && seen.seen === 3 && seen.noRate === 1, 'Next mark to check three times: 3 of 6 marks seen, 1 line with no rate', seen);
  await page.click('[data-signoff-open]'); await page.waitForSelector('[data-signoff-dialog]');
  await page.fill('[data-signoff-name]', 'Ana Ruiz'); await page.fill('[data-signoff-role]', 'Estimator');
  await page.click('[data-signoff-sign]'); await page.waitForTimeout(400);
  await page.click('[data-handover-open]'); await page.waitForSelector('[data-handover-save]');
  const rv = await page.locator('[data-handover-review]').textContent();
  ok(/Marks seen: 3 of 6/.test(rv) && /Lines with no rate: 1/.test(rv) && /Pages with no marks: \d+ of \d+/.test(rv), 'the review list shows half seen and the line with no rate', rv);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'review.png') });
  await page.check('[data-handover-pdf]');
  const dls = []; page.on('download', (d) => dls.push(d));
  await page.click('[data-handover-save]');
  await page.waitForFunction(() => !document.querySelector('[data-handover-dialog]'), null, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const dl = dls.find((d) => /\.takeoffcraft$/.test(d.suggestedFilename())), pdfDl = dls.find((d) => /\.pdf$/.test(d.suggestedFilename()));
  ok(!!dl && !!pdfDl, 'the PDF with the takeoff inside came too', dls.map((d) => d.suggestedFilename()));
  const outDir = fs.mkdtempSync('/tmp/mw446-');
  const saved = path.join(outDir, 'handover.takeoffcraft');
  await dl.saveAs(saved);
  const json = JSON.parse(fs.readFileSync(saved, 'utf8'));
  ok(json.handover?.by === 'Ana Ruiz' && json.handover.review.seen === 3 && json.handover.review.marks === 6 && json.handover.seal === json.signoff.print, 'saved file: handover member with who, review counts and the seal', json.handover);
  ok(!(await T(() => window.takeoffcraft.model.readOnly)), 'the takeoff in the page stays editable');

  console.log('== 3. open the saved file');
  await T(() => window.takeoffcraft.model.markSaved());   // nothing to discard: opening a file asks first when there are unsaved changes
  await page.setInputFiles('[data-file-project]', saved);
  await page.waitForSelector('[data-handover-bar]:not([hidden])', { timeout: 15000 });
  const bar = await page.locator('[data-handover-bar]').textContent();
  ok(/Handed over by Ana Ruiz, Estimator on .*, read only\./.test(bar) && await page.locator('[data-handover-changed]').count() === 0, 'the read-only bar names who and when', bar);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'readonly.png') });
  const mk = made.marks[0];
  const moved = await T((id) => { const m = window.takeoffcraft.model; const was = JSON.stringify(m.mark(id).pts); const r = m.updateMark(id, { pts: [{ x: 5, y: 5 }] }); return { r, same: JSON.stringify(m.mark(id).pts) === was }; }, mk);
  ok(moved.r === false && moved.same, 'moving a mark: refused', moved);
  await page.waitForTimeout(300);
  ok(/handed over and opens read only/.test(await page.evaluate(() => document.body.innerText)), 'the refusal says so, in one message');
  const rate = page.locator(`tr[data-qty-row="${made.sinks}"] input[data-field$=":mat"]`);
  if (await rate.count()) { await rate.fill('90'); await rate.press('Enter'); await page.waitForTimeout(500); }
  ok(!(await T(() => window.takeoffcraft.model.state.items.find((i) => i.name === 'Sinks').mat)) && (await T(() => window.takeoffcraft.estimate().total)) === 132000, 'changing a rate: refused, the total is as handed over', await T(() => window.takeoffcraft.estimate().total));
  ok(/read only/.test(await page.evaluate(() => document.body.innerText)), 'the page says read only');
  const [csvDl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.evaluate(() => document.querySelector('[data-act="export-csv"]').click())]);
  const csvPath = path.join(outDir, 'e.csv'); await csvDl.saveAs(csvPath);
  ok(/Signed off by Ana Ruiz/.test(fs.readFileSync(csvPath, 'utf8')), 'export the estimate: works, and carries the sign-off');
  ok(await T(() => window.takeoffcraft.autosave().doc.dirty) === false, 'autosave has nothing to write over it');

  console.log('== 4. make a working copy');
  await page.click('[data-handover-copy]'); await page.waitForTimeout(500);
  ok(await page.locator('[data-handover-bar]:not([hidden])').count() === 0 && !(await T(() => window.takeoffcraft.model.readOnly)) && (await T(() => window.takeoffcraft.model.signoff())) === null, 'editable, no sign-off, bar gone');
  ok(/From the handover of Ana Ruiz on /.test(await page.locator('[data-copy-of]').textContent()), 'the bar says where it came from');
  await T(() => window.takeoffcraft.model.updateMark(window.takeoffcraft.model.state.marks[0].id, { pts: [{ x: 5, y: 5 }] }));
  ok(JSON.stringify(await T(() => window.takeoffcraft.model.state.marks[0].pts)).includes('5'), 'a mark can be moved again');
  ok((await T(() => window.takeoffcraft.model.toJSON())).copyOf?.by === 'Ana Ruiz', 'the copy keeps the origin in its file');

  console.log('== 5. a number changed in a text editor');
  const tp = JSON.parse(fs.readFileSync(saved, 'utf8')); tp.items.find((i) => i.name === 'Doors').mat = 2600000;
  const tpath = path.join(outDir, 'tampered.takeoffcraft'); fs.writeFileSync(tpath, JSON.stringify(tp));
  await T(() => window.takeoffcraft.model.markSaved());
  await page.setInputFiles('[data-file-project]', tpath);
  await page.waitForSelector('[data-handover-bar]:not([hidden])', { timeout: 15000 });
  ok(await page.locator('[data-handover-changed]').count() === 1 && /Changed outside TakeoffCraft after it was handed over/.test(await page.locator('[data-handover-bar]').textContent()) && await T(() => window.takeoffcraft.model.readOnly), 'tampered: "changed outside TakeoffCraft", still read only');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'tampered.png') });
  ok(problems.filter((p) => !/429|Too Many Requests/.test(p)).length === 0, 'no console errors', problems.slice(0, 4));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
