#!/usr/bin/env node
// lane: browser
// time-limit: 290
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bf-fan-1213b.mjs — FX.1215 (bf-fan-point) on the real /lab/bimcraft page, the way a person would do it: open a ventilation model, check the
 * ducts, type a fan curve, read the working point and the chart, read the balancing table, type temperatures and insulation, read the heat at the
 * terminals, save the model, open it again and find the values kept.
 *   node tools/bimcraft-test/make-bf-fan.mjs
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-bf-fan-1213b.mjs [--ws classic|pro] [--units metric|inch]     (as root)
 * Each run is one layout and one unit system (about a minute); no argument runs classic and ?workspace=pro-cad1, metric and inch.
 */
import fs from 'node:fs';
import { openLab } from '../shell-test/lab-page.mjs';

const OUT = '/var/www/CADCRAFT/getcadcraft.com/tmp/shots/msg1213b-bf/';
fs.mkdirSync(OUT, { recursive: true });
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const wsList = arg('ws', 'both') === 'both' ? ['classic', 'pro'] : [arg('ws')], unitList = arg('units', 'both') === 'both' ? ['metric', 'inch'] : [arg('units')];
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 500) + ')' : '')); } };
const t0 = Date.now();
const lab = await openLab('bf');
const PA_WG = 249.0889, LPS_CFM = 0.47194744;
try {
  for (const ws of wsList) for (const units of unitList) {
    const imp = units === 'inch', tag = ws + '-' + units;
    console.log('\n== ' + tag);
    const q = (lps) => (imp ? String(Math.round(lps / LPS_CFM * 10) / 10) : String(lps)), p = (pa) => (imp ? String(Math.round(pa / PA_WG * 10000) / 10000) : String(pa));
    const { page } = await lab.page('bimcraft', { layout: 'standard', viewport: { width: 1600, height: 1000 }, storage: { 'bimcraft.model.units': imp ? 'ftin' : 'mm', 'cc-autofocus': 'off' }, prepare: false, query: ws === 'pro' ? '?workspace=pro-cad1' : '' });
    const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::ERR|status of 4\d\d/.test(m.text())) errs.push(m.text().slice(0, 200)); });
    const openModel = async (file) => {
      await page.setInputFiles('[data-file]', file);
      await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 180000 });
      await page.waitForTimeout(1500);
      await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 }).catch(() => {});
      await page.waitForTimeout(700);
    };
    const pane = (sel) => page.locator('[data-mepcalc] ' + sel);
    const inPane = (sel) => page.evaluate((s) => document.querySelector('[data-mepcalc] ' + s).click(), sel);
    const type = (sel, v) => page.evaluate(([s, v]) => { const i = document.querySelector('[data-mepcalc] ' + s); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
    const open = (id) => page.evaluate((id) => { const d = document.querySelector('[data-mepcalc] [data-fanpt-fold="' + id + '"]'); d.open = true; d.dispatchEvent(new Event('toggle')); }, id);
    const settle = () => page.waitForTimeout(900);
    const texts = (sel) => page.evaluate((s) => [...document.querySelectorAll('[data-mepcalc] ' + s)].map((e) => e.textContent.trim()), sel);
    const rows = (tbl) => page.evaluate((t) => [...document.querySelectorAll('[data-mepcalc] [data-fanpt-table="' + t + '"] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent.trim())), tbl);
    const field = (sel) => page.evaluate((s) => document.querySelector('[data-mepcalc] ' + s)?.value, sel);
    const showPane = async () => { await page.evaluate(() => { document.querySelector('#bc-tab-calc')?.click(); }); await page.waitForSelector('[data-mepcalc]', { timeout: 20000 }); };

    await openModel('/var/www/CADCRAFT/getcadcraft.com/tmp/shots/msg1213b-bf/bf.ifc');
    await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
    await page.waitForTimeout(1500);
    await showPane();
    await inPane('[data-mepc-tab="ducts"]');
    await type('[data-mepc-field="ducts.equip"]', imp ? p(150) : '150');
    await inPane('[data-mepc-check="ducts"]');
    await settle();
    ok(await page.locator('[data-mepcalc] [data-fanpt-fold]').count() === 3, 'the Ducts result carries three folds: fan point, balancing table, heat');
    ok((await texts('[data-mepc-fan]'))[0]?.length > 0, 'the existing fan-pressure line is still there');

    // 1. the fan curve (400, 300 and 0 Pa at 600 L/s...), typed in the project's units
    await open('fan');
    await type('[data-fanpt-field="fan.points"]', [[0, 600], [200, 520], [400, 300], [600, 0]].map(([a, b]) => q(a) + ', ' + p(b)).join('\n'));
    await type('[data-fanpt-field="fan.eff"]', '55');
    await inPane('[data-fanpt-fold="fan"] [data-fanpt-save]');
    await settle();
    const point = (await texts('[data-fanpt-point]'))[0] || '';
    console.log('        point: ' + point);
    ok(/Working point/.test(point) && /percent of the design airflow/.test(point), 'the working point is read in words', point);
    ok(imp ? /cfm/.test(point) && /in\. w\.g\./.test(point) : /L\/s/.test(point) && /Pa/.test(point), 'in ' + (imp ? 'cfm and in. w.g.' : 'L/s and Pa'));
    const power = (await texts('[data-fanpt-power]'))[0] || '';
    ok(imp ? /hp/.test(power) && /W\/cfm/.test(power) : /kW/.test(power) && /W\/\(L\/s\)/.test(power), 'shaft power and specific fan power appear when an efficiency is typed', power);
    ok(await page.locator('[data-mepcalc] [data-fanpt-chart] [data-fanpt-line="fan"]').count() === 1 && await page.locator('[data-mepcalc] [data-fanpt-chart] [data-fanpt-line="system"]').count() === 1 && await page.locator('[data-mepcalc] [data-fanpt-mark]').count() === 1, 'the chart draws both curves and marks the point');
    const pm = /([\d.,]+)\s*(?:L\/s|cfm) at ([\d.,]+)\s*(?:Pa|in\. w\.g\.)/.exec(point);
    const qPoint = pm ? Number(pm[1].replace(/,/g, '')) * (imp ? LPS_CFM : 1) : NaN;
    ok(qPoint > 150 && qPoint < 600, 'the airflow at the point is between the typed points: ' + qPoint.toFixed(1) + ' L/s', qPoint);
    // one Undo restores nothing typed: the settings are one step. (read back below after save)

    // 2. the balancing table
    await open('bal');
    const bal = await rows('balance');
    console.log('        balance: ' + JSON.stringify(bal));
    ok(bal.length === 3 && /index run/.test(bal[0][0]) && bal[0][3] === 'open', 'three terminals, the index run first with its damper open', bal);
    const dampers = bal.slice(1).map((r2) => Number(r2[3]));
    ok(dampers.every((d, i) => Number.isFinite(d) && d > 0 && (i === 0 || d >= dampers[i - 1])), 'the other dampers take pressure, in rising order', dampers);
    ok(bal.every((r2) => /^D-\d$/.test(r2[0].split(' ')[0])), 'terminals are named by their tags', bal.map((r2) => r2[0]));
    ok((await texts('[data-fanpt-open]'))[0]?.length > 0, 'the line says where the open-damper flows come from');

    // 3. heat
    await open('heat');
    await type('[data-fanpt-field="heat.supplyC"]', imp ? '57.2' : '14');
    await type('[data-fanpt-field="heat.ambientC"]', imp ? '82.4' : '28');
    await type('[data-fanpt-field="heat.insMm"]', imp ? '1' : '25');
    await inPane('[data-fanpt-fold="heat"] [data-fanpt-save]');
    await settle();
    const terms = await rows('heat-terms'), tot = (await texts('[data-fanpt-heat-total]'))[0];
    console.log('        heat terminals: ' + JSON.stringify(terms) + ' total ' + tot);
    ok(terms.length === 3 && terms.every((r2) => Number.isFinite(Number(r2[1])) && Number(r2[2]) > 0), 'each terminal shows its air temperature (warmer than the entering air) and the difference', terms);
    ok(Number(tot) < 0, 'the total is heat gained (negative) in ' + (imp ? 'Btu/h' : 'kW'), tot);
    const insTotal = Number(tot);
    const shot = async (sel, name) => { await page.evaluate((s2) => document.querySelector('[data-mepcalc] ' + s2)?.scrollIntoView({ block: 'center' }), sel); await page.waitForTimeout(300); await page.screenshot({ path: OUT + tag + '-' + name + '.png' }); };
    await shot('[data-fanpt-chart]', '1-chart');
    await shot('[data-fanpt-table="balance"]', '2-balance');
    await shot('[data-fanpt-table="heat-terms"]', '3-heat');
    // bare duct: more heat gained than insulated
    await type('[data-fanpt-field="heat.insMm"]', '0');
    await inPane('[data-fanpt-fold="heat"] [data-fanpt-save]');
    await settle();
    const totBare = Number((await texts('[data-fanpt-heat-total]'))[0]);
    ok(Math.abs(totBare) > Math.abs(insTotal), 'a bare duct gains more heat than an insulated one', [insTotal, totBare]);
    await type('[data-fanpt-field="heat.insMm"]', imp ? '1' : '25');
    await inPane('[data-fanpt-fold="heat"] [data-fanpt-save]');
    await settle();
    // the Problems: a limit of 0.5 K is broken at the far terminals
    await type('[data-fanpt-field="heat.maxDevK"]', imp ? '0.9' : '0.5');
    await inPane('[data-fanpt-fold="heat"] [data-fanpt-save]');
    await settle();
    const offs = await page.evaluate(() => [...document.querySelectorAll('[data-mepcalc] [data-fanpt-heatterm]')].filter((r2) => r2.dataset.fanptOff === 'yes').length);
    const probs = (await texts('[data-mepc-problems] li')).join(' | ');
    ok(offs >= 1 && /arrives .* (warmer|colder) than it entered/.test(probs), 'a terminal whose air is further off than the limit is a Problem', [offs, probs.slice(0, 200)]);
    await type('[data-fanpt-field="heat.maxDevK"]', '');
    await inPane('[data-fanpt-fold="heat"] [data-fanpt-save]');
    await settle();

    // 4. the saved report carries the three results
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), inPane('[data-mepc-report]')]);
    await dl.saveAs(OUT + tag + '-report.csv'); const csv = fs.readFileSync(OUT + tag + '-report.csv', 'utf8');
    ok(/Fan working point/.test(csv) && /Balancing table/.test(csv) && /Heat along the ducts/.test(csv), 'Save the report (CSV) holds the working point, the balancing table and the heat');

    // 5. save the model, open it again: the values are kept
    const [mdl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
    const saved = OUT + tag + '-saved.ifc'; await mdl.saveAs(saved);
    console.log('        reopen after ' + Math.round((Date.now() - t0) / 1000) + ' s');
    await openModel(saved);
    await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
    await page.waitForTimeout(1200);
    await showPane();
    await inPane('[data-mepc-tab="ducts"]');
    await type('[data-mepc-field="ducts.equip"]', imp ? p(150) : '150');
    await inPane('[data-mepc-check="ducts"]');
    await settle();
    await open('fan'); await open('heat'); await open('bal');
    const again = await texts('[data-fanpt-point]');
    ok(again[0] === point, 'after save and reopen the working point is the same', [again[0], point]);
    ok((await field('[data-fanpt-field="fan.eff"]')) === '55' && (await field('[data-fanpt-field="heat.supplyC"]')) === (imp ? '57.2' : '14') && (await field('[data-fanpt-field="heat.insMm"]')) === (imp ? '1' : '25'), 'the efficiency, the entering temperature and the insulation are still typed in the boxes');
    ok(((await field('[data-fanpt-field="fan.points"]')) || '').split('\n').length === 4, 'the four curve points are kept');
    await shot('[data-fanpt-point]', '4-reopened');
    ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
    await page.context().close();
  }
} finally { await lab.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed  (' + Math.round((Date.now() - t0) / 1000) + ' s)');
process.exit(fail ? 1 : 0);
