#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-prestress.mjs — the pretensioned beam block (lib/frame/rc-prestress.js) in the Analysis tab of BimCraft and DetailCraft on /lab.
 *
 *   node tools/frame/browser-prestress.mjs --make-ifc tmp/ps-fixture/frame.ifc          first, on the server: BimCraft needs an open IFC
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1005 --lab --with tmp/ps-fixture -- tools/frame/browser-prestress.mjs
 *
 * The worked example typed and checked; a heavier live load; the clamps and the "not checked" case; a typed section; Problems; Undo;
 * the CSV and PDF report; save and reopen, and a file without the figures; inches in BimCraft. Fails on any console error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const IFC = path.join(ROOT, 'tmp/ps-fixture/frame.ifc');

const make = process.argv.indexOf('--make-ifc');
if (make > 0) {
  const DC = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
  const dl = (f) => import(pathToFileURL(path.join(DC, f)).href);
  (await dl('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(DC, 'lang/en.json'), 'utf8')) });
  const { sampleModel } = await dl('sample.js'), { writeIfc } = await dl('ifc.js'), { build } = await dl('build.js'), { markParts, markFootings } = await dl('marks.js'), { bendingSchedule } = await dl('rebar.js');
  const st = sampleModel().state || sampleModel();
  for (const m of st.members) m.profile = m.type === 'column' ? 'PL400x400' : 'PL300x600';
  const built = build(st), marks = markParts(built, { perPhase: false });
  marks.footingMark = markFootings(st.footings, { perPhase: false });
  const out = path.resolve(process.argv[make + 1]);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, writeIfc(st, built, marks, bendingSchedule(st.footings), { now: new Date('2026-10-16T00:00:00Z') }));
  console.log('wrote ' + out);
  process.exit(0);
}

const { launch, labCookie, machine, BASE } = await import('../gpu-remote/browser.mjs');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + String(x).slice(0, 300) : '')); } };
const tmp = path.join(ROOT, 'tmp/ps-shots');
fs.mkdirSync(tmp, { recursive: true });
const browser = await launch({ webgl: true });

const rowsOf = (page) => page.$$eval('[data-fa-ps-row]', (r) => Object.fromEntries(r.map((x) => { const [id, state] = x.getAttribute('data-fa-ps-row').split(':'); const c = [...x.children].map((q) => q.textContent); return [id, { state, value: c[1], limit: c[2], clause: c[3], words: c[4] }]; })));
const set = async (page, key, value) => {
  await page.fill(`[data-fa-ps="${key}"]`, String(value));
  await page.locator(`[data-fa-ps="${key}"]`).press('Tab');
  await page.waitForTimeout(250);
};
const check = async (page) => { await page.click('[data-fa-ps-check]'); await page.waitForSelector('[data-fa-ps-table]', { timeout: 15000 }); };
const download = async (page, sel) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(sel)]); const f = path.join(tmp, d.suggestedFilename()); await d.saveAs(f); return f; };

for (const app of ['detailcraft', 'bimcraft']) {
  console.log(app);
  const issues = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
  page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  // BimCraft's display unit can follow the account's settings, so the run says which unit it types in
  const units = async (u) => { await page.evaluate((v) => { localStorage.setItem('bimcraft.model.units', v); window.dispatchEvent(new CustomEvent('bimcraft-units')); }, u); await page.waitForTimeout(500); };
  const openTab = async (file = null) => {
    await page.goto(BASE + '/lab/' + app + '?space=paper', { waitUntil: 'networkidle' });
    if (app === 'bimcraft') {
      await page.setInputFiles('[data-file]', file || IFC);
      await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
      await units('mm');
      await page.click('[data-rtab="analysis"]');
    } else {
      await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 30000 });
      if (file) { await page.setInputFiles('[data-file]', file); await page.waitForTimeout(2500); }
      await page.click('[data-tab="analysis"]');
    }
    await page.waitForSelector('[data-fa-ps-block]', { timeout: 30000 });
  };
  try {
    await openTab();
    if (app === 'detailcraft') {
      ok(true, 'the block is in the Analysis tab of an empty model, with no member drawn');
      await page.evaluate(() => window.detailcraft.model.change('frame', (tx) => {
        const P = [[0, 0], [6000, 0], [6000, 5000], [0, 5000]];
        P.forEach(([x, y]) => tx.addMember({ type: 'column', profile: 'PL400x400', start: [x, y, 0], end: [x, y, 3500] }));
        P.forEach(([x, y], k) => { const [x2, y2] = P[(k + 1) % 4]; tx.addMember({ type: 'beam', profile: 'PL300x600', start: [x, y, 3500], end: [x2, y2, 3500] }); });
      }));
      await page.waitForTimeout(800);
    }
    ok(/checking by an engineer/.test(await page.textContent('[data-fa-ps-aid]')), 'the block opens with "for checking by an engineer"');
    ok(await page.locator('[data-fa-ps-table]').count() === 0, 'no table before Check');
    ok(!/frame\.ps\./.test(await page.textContent('[data-fa-ps-block]')), 'every field has its words');
    // acceptance 1-6: the worked example
    for (const [k, v] of [['b', 300], ['h', 600], ['Aps', 592.2], ['eMid', 200], ['L', 10000], ['wSd', 6], ['wL', 9]]) await set(page, k, v);
    await check(page);
    let r = await rowsOf(page);
    ok(!/frame\.ps\./.test(await page.textContent('[data-fa-ps-block]')), 'and every line of the table');
    console.log(Object.entries(r).map(([k, q]) => '       ' + k + ' [' + q.state + '] ' + q.value + ' | ' + q.limit + ' | ' + q.words).join('\n'));
    ok(r.strand.state === 'ok' && r['transfer-mid-top'].state === 'ok' && /^1\.22 /.test(r['transfer-mid-top'].value) && /^−9\.67 /.test(r['transfer-mid-bottom'].value), 'strand OK; transfer at midspan +1.22 and −9.67 OK');
    ok(r['transfer-end-top'].state === 'look' && /^4\.22 /.test(r['transfer-end-top'].value) && /^2\.74 /.test(r['transfer-end-top'].limit) && /bonded reinforcement/.test(r['transfer-end-top'].words), 'the ends: top tension 4.22 over 2.74, needs bonded reinforcement');
    ok(await page.getAttribute('[data-fa-ps-class]', 'data-fa-ps-class') === 'U' && /^2\.40 /.test(r.class.value) && /^−9\.75 /.test(r['service-total-top'].value) && /^−3\.50 /.test(r['service-sus-top'].value), 'service: class U, bottom 2.40, top −3.50 and −9.75');
    ok(r.strength.state === 'ok' && /^415\.8 /.test(r.strength.value) && /334\.8/.test(r.strength.limit) && r.least.state === 'ok' && /322\.6/.test(r.least.limit), 'φMn 415.8 ≥ Mu 334.8 and ≥ 1.2 Mcr 322.6');
    ok(await page.inputValue('[data-fa-ps="db"]') === '12.7', 'the strand diameter shows as 12.7, not rounded');
    ok(r['transfer-length'].state === 'ok' && /675/.test(r['transfer-length'].value) && /1798/.test(r['development-length'].value), 'transfer 675, development 1798', r['transfer-length'].value + ' / ' + r['development-length'].value);
    ok(['shear', 'torsion', 'deflection', 'end-zone'].every((k) => r[k].state === 'not-checked' && r[k].value === ''), 'shear, torsion, deflection, end zone: not checked, no number');
    await page.$eval('[data-fa-ps-table]', (e) => e.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: path.join(tmp, app + '-table.png') });
    // acceptance 8: typed section equal to the rectangle
    const rect = JSON.stringify(r);
    await page.selectOption('[data-fa-ps="kind"]', 'typed');
    await page.waitForSelector('[data-fa-ps="I"]');
    await check(page);
    ok(JSON.stringify(await rowsOf(page)) === rect, 'typed properties of the same rectangle give the same table');
    await page.selectOption('[data-fa-ps="kind"]', 'rect');
    await page.waitForTimeout(300);
    // acceptance 7
    await set(page, 'wL', 20);
    ok(await page.locator('[data-fa-ps-table]').count() === 0, 'a changed figure drops the table');
    await check(page);
    r = await rowsOf(page);
    ok(r.strength.state === 'fail' && /554\.8/.test(r.strength.limit) && await page.getAttribute('[data-fa-ps-class]', 'data-fa-ps-class') === 'C', 'wL 20: strength fails (Mu 554.8), class C', r.strength.limit);
    const problems = () => page.evaluate(() => (window.ccProblems ? window.ccProblems.store.list({}).filter((p) => /prestress/.test(p.id || p.code || '')).map((p) => (p.id || '') + ' ' + p.severity) : null));
    let pr = await problems();
    ok(pr && pr.some((s) => /strength/.test(s)), 'the failed strength is in Problems', JSON.stringify(pr));
    await set(page, 'total', 55);
    ok(await page.inputValue('[data-fa-ps="total"]') === '50', 'total losses 55 is brought back to 50');
    pr = await problems();
    ok(pr && pr.length === 0, 'the changed figure takes its old findings out of Problems', JSON.stringify(pr));
    await set(page, 'fpi', 800); await set(page, 'total', 45); await check(page);
    r = await rowsOf(page);
    ok(r.strength.state === 'not-checked' && r.strength.value === '' && /0\.5 fpu/.test(r.strength.words), 'fpi 800, losses 45 %: strength not checked, no number', r.strength.words);
    // acceptance 9: undo takes back one typed change
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(2500);
    ok(await page.inputValue('[data-fa-ps="total"]') === '50' && await page.inputValue('[data-fa-ps="fpi"]') === '800', 'Undo takes back one typed change (losses 45 → 50)', await page.inputValue('[data-fa-ps="total"]'));
    // back to the example for the report and the file
    await set(page, 'fpi', 1395); await set(page, 'total', 20); await set(page, 'wL', 9);
    // acceptance 10: the report
    await page.click('[data-fa-run]');
    await page.waitForFunction(() => { const b = document.querySelector('[data-fa-csv]'); return b && !b.disabled; }, null, { timeout: 60000 });
    await check(page);
    const csv = fs.readFileSync(await download(page, '[data-fa-csv]'), 'utf8');
    ok(/Pretensioned beam \(ACI 318-19\)/.test(csv) && /415\.8/.test(csv) && /bonded reinforcement/.test(csv), 'the report (CSV) carries the table');
    const pdf = await download(page, '[data-fa-pdf]');
    ok(fs.statSync(pdf).size > 2000, 'the report PDF downloads with it');
    // acceptance 9: save and reopen
    await set(page, 'wSd', 7);
    await page.evaluate(() => document.activeElement?.blur());
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.keyboard.press('Control+s')]);
    const saved = path.join(tmp, d.suggestedFilename()); await d.saveAs(saved);
    await openTab(saved);
    ok(await page.inputValue('[data-fa-ps="wSd"]') === '7' && await page.inputValue('[data-fa-ps="eMid"]') !== '', 'saved, reopened: the figures are back', await page.inputValue('[data-fa-ps="wSd"]'));
    // a file without the figures
    await openTab();
    ok(await page.inputValue('[data-fa-ps="wSd"]') === '0' && await page.locator('[data-fa-ps-table]').count() === 0, 'a model without the figures opens with none');
    // inches (BimCraft's display unit)
    if (app === 'bimcraft') {
      await units('ftin');
      const h = await page.inputValue('[data-fa-ps="h"]');
      ok(/["']/.test(h), 'feet and inches: the depth shows as ' + h);
      await set(page, 'h', '24"');
      await check(page);
      r = await rowsOf(page);
      ok(/["']/.test(r['transfer-length'].value), 'and the lengths in the table too: ' + r['transfer-length'].value);
      await units('mm');
    }
  } catch (e) { ok(false, app + ' run', e.message); await page.screenshot({ path: path.join(tmp, app + '-fail.png') }).catch(() => {}); }
  ok(!issues.length, 'no console errors', issues.slice(0, 3).join(' | '));
  await ctx.close();
}
{ const p = await browser.newPage(); console.log('machine: ' + await machine(p)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
