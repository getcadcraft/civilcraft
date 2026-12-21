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
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

/** The same small lab opener the page tests use, on the launcher that also runs on the workstation (a browser is never started on the VPS). */
async function openLab() {
  const browser = await launch({ webgl: true });
  return {
    async page(slug, { viewport, storage = {}, query = '' } = {}) {
      const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', acceptDownloads: true });
      await ctx.addCookies(labCookie());
      await ctx.addInitScript((storage2) => { try { if (sessionStorage.getItem('lab-page-set')) return; sessionStorage.setItem('lab-page-set', '1'); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); for (const [k, v] of Object.entries(storage2)) localStorage.setItem(k, v); } catch (e) { /* private mode */ } }, storage);
      const page = await ctx.newPage();
      await page.goto('https://getcadcraft.com/lab/' + slug + query, { waitUntil: 'networkidle' });
      return { ctx, page };
    },
    close: () => browser.close(),
  };
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/shots/msg1213b-bf') + path.sep;      // relative to the repo, so the run on the workstation finds it too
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

    await openModel(OUT + 'bf.ifc');
    await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
    await page.waitForTimeout(1500);
    await showPane();
    await inPane('[data-mepc-tab="ducts"]');
    await type('[data-mepc-field="ducts.equip"]', imp ? p(150) : '150');
    await inPane('[data-mepc-check="ducts"]');
    await settle();
    ok(await page.locator('[data-mepcalc] [data-fanpt-fold]').count() === 4, 'the Ducts result carries four folds: fan point, compare fans, balancing table, heat');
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


    // 3b. Compare fans (MW.1045): three typed fans against the same duct system
    await open('cmp');
    const cmpField = (i, k) => '[data-fan-cand="' + i + '"] [data-fanpt-field="cmp' + i + '.' + k + '"]';
    const typeCand = async (i, name, pts, eff) => { await type(cmpField(i, 'name'), name); await type(cmpField(i, 'points'), pts.map(([a, b]) => q(a) + ', ' + p(b)).join('\n')); if (eff) await type(cmpField(i, 'eff'), String(eff)); };
    const base = [[0, 600], [200, 520], [400, 300], [600, 0]];
    for (let i = 0; i < 3; i++) { await inPane('[data-fan-cmp-add]'); await settle(); await open('cmp'); }
    ok(await page.locator('[data-mepcalc] [data-fan-cand]').count() === 3, 'Add a fan three times gives three candidates');
    await typeCand(0, 'Maker A', base, 55);
    await typeCand(1, 'Maker B', base.map(([a, b]) => [a * 0.5, b * 0.6]), 50);
    await typeCand(2, 'Maker C', [[200, 5], [400, 3], [600, 1]], 0);
    await inPane('[data-fan-cmp-run]'); await settle(); await open('cmp');
    const cr = await page.evaluate(() => [...document.querySelectorAll('[data-mepcalc] [data-fan-cmp-table] tbody tr')].map((tr) => ({ cells: [...tr.children].map((c) => c.textContent.trim()), status: tr.dataset.fanCmpStatus, best: tr.dataset.fanCmpBest || '' })));
    console.log('        compare: ' + JSON.stringify(cr));
    ok(cr.length === 3 && cr[0].status === 'ok' && cr[1].status === 'ok' && cr[2].status === 'short', 'the table has three rows: two with figures, one that cannot reach the system', cr.map((r2) => r2.status));
    ok(/does not meet the duct system/.test(cr[2]?.cells[6] || '') && cr[2].cells[1] === '—', 'the third fan says it does not meet the duct system and shows no figures', cr[2]);
    ok(cr[0].best === 'yes' && /nearest that reaches the design airflow/.test(cr[0].cells[6]) && cr[1].best === '' && /short of the design airflow/.test(cr[1].cells[6]), 'the generous fan is marked nearest that reaches design; the weak one is short', cr.map((r2) => r2.cells[6]));
    if (imp) {
      const hd = (await texts('[data-fan-cmp-table] thead th')).join(' ');
      ok(/cfm/.test(hd) && /in\. w\.g\./.test(hd) && /hp/.test(hd) && /W\/cfm/.test(hd), 'inch units: the table headings are in cfm, inches of water, hp and W/cfm', hd);
      ok(Math.abs(Number(cr[0].cells[1].replace(/,/g, '')) * LPS_CFM - 440) < 2.2 && Math.abs(Number(cr[0].cells[3]) - 118.9) < 0.3, 'a curve typed in cfm and inches of water gives the same row as its metric twin (440 L/s, 118.9 percent)', cr[0].cells);
    }
    ok(/Maker A is the nearest/.test((await texts('[data-fan-cmp-bestline]'))[0] || ''), 'a line names the best fan');
    // the first row = the Fan working point fold when the same curve is typed there
    const pmain = /([\d.,]+)\s*(?:L\/s|cfm) at ([\d.,]+)\s*(?:Pa|in\. w\.g\.)/.exec((await texts('[data-fanpt-point]'))[0] || '');
    const pw = (await texts('[data-fanpt-power]'))[0] || '';
    const sameNum = (a, b) => Math.abs(Number(String(a).replace(/,/g, '')) - Number(String(b).replace(/,/g, ''))) <= 1e-9 + 0.0002 * Math.abs(Number(String(b).replace(/,/g, '')));
    ok(pmain && sameNum(cr[0].cells[1], pmain[1]) && sameNum(cr[0].cells[2], pmain[2]), 'the first row airflow and pressure equal the Fan working point fold', [cr[0].cells.slice(1, 3), pmain && pmain.slice(1, 3)]);
    ok(pw.includes(cr[0].cells[4]) && pw.includes(cr[0].cells[5]), 'and so do its shaft power and specific fan power', [cr[0].cells.slice(4, 6), pw]);
    ok(await page.locator('[data-mepcalc] [data-fan-cmp-chart] [data-fan-cmp-line^="fan"]').count() === 3 && await page.locator('[data-mepcalc] [data-fan-cmp-chart] [data-fan-cmp-line="system"]').count() === 1, 'the chart draws three fan curves and the system curve');
    const dashes = await page.evaluate(() => [...document.querySelectorAll('[data-mepcalc] [data-fan-cmp-chart] [data-fan-cmp-line^="fan"]')].map((l) => l.getAttribute('stroke-dasharray') || 'solid'));
    ok(new Set(dashes).size === 3, 'each fan curve has its own dash pattern', dashes);
    const legend = await texts('[data-fan-cmp-legend] li');
    ok(legend.length === 4 && legend.includes('Maker B') && legend.includes('Duct system'), 'the legend names every fan and the duct system', legend);
    // sorting
    await inPane('[data-fan-cmp-sort="pct"]'); await settle(); await open('cmp');
    const order1 = await page.evaluate(() => [...document.querySelectorAll('[data-mepcalc] [data-fan-cmp-table] tbody tr')].map((tr) => tr.dataset.fanCmpRow));
    ok(order1.join() === '1,0,2', 'the percent heading sorts the rows, rows without a point last', order1);
    await inPane('[data-fan-cmp-sort="pct"]'); await settle(); await inPane('[data-fan-cmp-sort="pct"]'); await settle(); await open('cmp');
    // the limit of six
    for (let i = 0; i < 3; i++) { await inPane('[data-fan-cmp-add]'); await settle(); await open('cmp'); }
    ok(await page.locator('[data-mepcalc] [data-fan-cand]').count() === 6, 'six fans can be added');
    await inPane('[data-fan-cmp-add]'); await settle();
    const lim = await page.evaluate(() => { const b = document.querySelector('[data-mepcalc] [data-fan-cmp-add]'); return { n: document.querySelectorAll('[data-mepcalc] [data-fan-cand]').length, dis: b.getAttribute('aria-disabled'), title: b.getAttribute('title'), why: document.querySelector('[data-mepcalc] [data-fan-cmp-full]')?.textContent }; });
    ok(lim.n === 6 && lim.dis === 'true' && /Six fans are the most/.test(lim.title || '') && /Six fans/.test(lim.why || ''), 'a seventh fan cannot be added and the button says why', lim);
    for (let i = 5; i >= 3; i--) { await inPane('[data-fan-cmp-remove="' + i + '"]'); await settle(); await open('cmp'); }
    ok(await page.locator('[data-mepcalc] [data-fan-cand]').count() === 3, 'Remove takes the extra fans out');
    await shot('[data-fan-cmp-table]', '5-compare');
    // keep the list, then Use this fan on the weak fan: the fold shows it; one Undo brings the old fan back
    await inPane('[data-fan-cmp-save]'); await settle(); await open('cmp'); await open('fan');
    await inPane('[data-fan-cmp-use="1"]'); await settle(); await open('fan'); await open('cmp');
    const used = (await texts('[data-fanpt-point]'))[0] || '';
    const um = /([\d.,]+)\s*(?:L\/s|cfm) at/.exec(used);
    ok(um && sameNum(um[1], cr[1].cells[1]) && used !== point, 'Use this fan: the Fan working point fold now shows the second fan', [used, cr[1].cells]);
    ok(await page.locator('[data-mepcalc] [data-fan-cand]').count() === 3, 'the fan stays in the list');
    await page.evaluate(() => { document.activeElement?.blur?.(); document.querySelector('[data-status]').textContent = ''; });
    await page.keyboard.press('Control+z'); await page.waitForTimeout(800);
    await inPane('[data-mepc-check="ducts"]'); await settle(); await open('fan'); await open('cmp');
    ok(((await texts('[data-fanpt-point]'))[0] || '') === point, 'one Undo brings the old fan back', [(await texts('[data-fanpt-point]'))[0], point]);
    ok(await page.locator('[data-mepcalc] [data-fan-cand]').count() === 3, 'the three fans are still listed after the Undo');

    // 4. the saved report carries the three results
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), inPane('[data-mepc-report]')]);
    await dl.saveAs(OUT + tag + '-report.csv'); const csv = fs.readFileSync(OUT + tag + '-report.csv', 'utf8');
    ok(/Compare fans/.test(csv) && /Maker B/.test(csv), 'the report carries the comparison table');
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
    await open('cmp');
    const names = await page.evaluate(() => [...document.querySelectorAll('[data-mepcalc] [data-fan-cand] [data-fanpt-field$=".name"]')].map((i) => i.value));
    ok(names.join('|') === 'Maker A|Maker B|Maker C', 'after save and reopen the three fans are there', names);
    const cr2 = await page.evaluate(() => [...document.querySelectorAll('[data-mepcalc] [data-fan-cmp-table] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('~')));
    ok(cr2.length === 3 && cr2[0].startsWith(cr[0].cells.slice(0, 6).join('~')), 'and the first row is the same', [cr2[0], cr[0].cells]);
    await shot('[data-fanpt-point]', '4-reopened');
    ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
    await page.context().close();
  }
} finally { await lab.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed  (' + Math.round((Date.now() - t0) / 1000) + ' s)');
process.exit(fail ? 1 : 0);
