#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw269.mjs : MW.269 on the real /lab/bimcraft page: an inch project's MEP calculations, engineer scales, ANSI paper and the sheet order.
 *   node tools/bimcraft-test/make-mw269.mjs && node tools/bimcraft-test/browser-mw269.mjs      (as root; one browser at a time)
 */
import fs from 'node:fs';
import { openLab } from '../shell-test/lab-page.mjs';

const OUT = '/var/www/CADCRAFT/getcadcraft.com/tmp/shots/mw269/';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 600) + ')' : '')); } };
const lab = await openLab('mw269');
try {
  const { page } = await lab.page('bimcraft', { layout: 'standard', viewport: { width: 1600, height: 1000 }, storage: { 'bimcraft.model.units': 'ftin' }, prepare: false });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::ERR|status of 4\d\d/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await page.setInputFiles('[data-file]', OUT + 'mw269.ifc');
  await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 180000 });
  await page.waitForTimeout(2000);
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 }).then(() => page.waitForTimeout(700));
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await settled();
  const units = async (u) => { await page.evaluate((u) => { const s = document.querySelector('[data-model-units]'); s.value = u; s.dispatchEvent(new Event('change', { bubbles: true })); }, u); await page.waitForTimeout(1500); };
  const pane = () => page.evaluate(() => { const p = document.querySelector('[data-mepcalc]'); const t = p.querySelector('table'); return { head: t ? [...t.querySelectorAll('th')].map((x) => x.textContent) : [], rows: t ? [...t.querySelectorAll('tbody tr')].map((r) => [...r.children].map((c) => c.textContent)) : [], labels: [...p.querySelectorAll('label > span')].map((x) => x.textContent), fan: p.querySelector('[data-mepc-fan]')?.textContent || '', problems: p.querySelector('[data-mepc-problems]')?.textContent || '', said: p.querySelector('[data-mepc-say]')?.textContent || '' }; });
  const inPane = (sel) => page.evaluate((sel) => document.querySelector('[data-mepcalc] ' + sel).click(), sel);
  const type = (key, v) => page.evaluate(([key, v]) => { const i = document.querySelector('[data-mepcalc] [data-mepc-field="' + key + '"]'); i.value = v; i.dispatchEvent(new Event('change')); }, [key, v]);
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), fn()]); const p = OUT + d.suggestedFilename(); await d.saveAs(p); return fs.readFileSync(p); };

  console.log('\n1. ducts in an inch project, then metric');
  await page.evaluate(() => document.querySelector('#bc-tab-calc')?.click());
  await inPane('[data-mepc-tab="ducts"]');
  await inPane('[data-mepc-check="ducts"]');
  let p = await pane();
  console.log('       ', JSON.stringify([p.head, p.rows, p.fan]));
  ok(p.head.join('|') === 'Size (in)|Flow (cfm)|Velocity (ft/min)|Friction (in. w.g./100 ft)|Status', 'headings in cfm, ft/min, in. w.g./100 ft', p.head);
  ok(p.rows[0]?.[0] === '14×10' && p.rows[0][1] === '800' && p.rows[0][2] === '823', '800 cfm at 823 ft/min in 14×10', p.rows);
  ok(/in\. w\.g\./.test(p.fan) && p.labels.some((x) => /ft\/min/.test(x)), 'fan pressure and the typed boxes are in inch units', [p.fan, p.labels]);
  await page.screenshot({ path: OUT + '1-ducts-inch.png' });
  await units('mm');
  p = await pane();
  console.log('       ', JSON.stringify([p.head, p.rows, p.fan]));
  ok(p.head.join('|') === 'Size|Flow (L/s)|Velocity (m/s)|Friction (Pa/m)|Status' && p.rows[0]?.[0] === '356×254' && p.rows[0][1] === '377.6' && p.rows[0][2] === '4.18', 'metric: L/s, m/s, Pa/m, mm: the same result', p);

  console.log('\n2. a typed 1500 ft/min');
  await units('ftin');
  await type('ducts.vmax', '1500');
  const v = await page.evaluate(() => window.bimcraftMepCalc.state.ducts.vmax);
  ok(Math.abs(v - 7.62) < 1e-12, 'read as ft/min: 7.62 m/s inside', v);
  await inPane('[data-mepc-check="ducts"]');
  const rep = String(await download(() => inPane('[data-mepc-report]')));
  console.log(rep.replace(/^/gm, '        '));
  ok(/\nHighest velocity,1500,ft\/min\n/.test(rep) && /Flow \(cfm\)/.test(rep), 'the saved report shows 1500 ft/min');

  console.log('\n3. pipes');
  await inPane('[data-mepc-tab="pipes"]');
  await inPane('[data-mepc-check="pipes"]');
  p = await pane();
  console.log('       ', JSON.stringify([p.head, p.rows, p.problems.slice(0, 300)]));
  ok(p.head.join('|') === 'Size (in)|Flow (gpm)|Velocity (ft/s)|Loss (psi)|Status', 'gpm, ft/s, psi', p.head);
  ok(p.rows[0]?.[0] === '1"' && p.rows[0][1] === '20' && p.rows[0][2] === '7.78' && Number(p.rows[0][3]) > 1 && Number(p.rows[0][3]) < 6, '1 in. pipe: 20 gpm at 7.78 ft/s, loss in psi', p.rows);
  ok(!/kPa|L\/s|m\/s/.test(p.problems), 'the Problems say no metric units', p.problems);
  await page.screenshot({ path: OUT + '3-pipes-inch.png' });

  console.log('\n4. engineer scale and ANSI paper');
  await page.evaluate(() => document.querySelector('#bc-tab-props, [data-rtab="props"]')?.click());
  const dlgGone = () => page.waitForFunction(() => !document.querySelector('[data-sh-dialog]'), null, { timeout: 30000 });
  const sheetsList = () => page.evaluate(() => [...document.querySelectorAll('[data-pb-sheet]')].map((x) => x.textContent.trim().split(' ')[0]));
  let first = true;
  for (const number of ['A-101', 'S-201', 'M-401', 'G-001', 'E-501']) {
    await page.evaluate(() => document.querySelector('[data-pb-newsheet]').click());
    await page.waitForSelector('[data-sh-dialog] [data-sh-number]', { timeout: 60000 });
    await page.fill('[data-sh-number]', number);
    if (first) {
      const papers = await page.evaluate(() => [...document.querySelector('[data-sh-paper]').options].map((o) => o.value + '=' + o.textContent));
      ok(['ansic=ANSI C', 'ansid=ANSI D', 'ansie=ANSI E'].every((x) => papers.some((y) => y.startsWith(x))) && papers.some((y) => /ANSI A/.test(y)) && papers.some((y) => /ANSI B/.test(y)), 'paper offers ANSI C, D, E (A and B named on Letter and Tabloid)', papers);
      await page.selectOption('[data-sh-paper]', 'ansid');
      await page.evaluate(() => document.querySelector('[data-sh-add^="plan:"]').click());
      await page.waitForSelector('[data-sh-scale]');
      const scales = await page.evaluate(() => [...document.querySelector('[data-sh-scale]').options].map((o) => o.textContent));
      ok(scales.includes('1" = 20\'') && scales.indexOf('1" = 10\'') > scales.indexOf('1/32" = 1\'-0"'), 'the scale list offers 1" = 20\' after the architect scales', scales);
      await page.selectOption('[data-sh-scale]', '240');
      await page.waitForTimeout(500);
      // the longest drawn line that is not the sheet's own frame or strip: the 100 ft wall's faces
      const lens = await page.evaluate(() => {
        const svg = document.querySelector('[data-sh-stage] svg'), out = [];
        for (const el of svg.querySelectorAll('polyline, path, line, polygon')) {
          const pts = el.tagName === 'line' ? [[+el.getAttribute('x1'), +el.getAttribute('y1')], [+el.getAttribute('x2'), +el.getAttribute('y2')]]
            : (el.getAttribute('points') || el.getAttribute('d') || '').match(/-?[\d.]+[ ,]-?[\d.]+/g)?.map((s) => s.split(/[ ,]/).map(Number)) || [];
          for (let i = 1; i < pts.length; i++) { const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (L > 100 && L < 160) out.push(Math.round(L * 100) / 100); }
        }
        return out;
      });
      ok(lens.some((L) => Math.abs(L - 127) < 0.5), 'the 100 ft wall is 127 mm (5 in) on the sheet', lens);
      await page.screenshot({ path: OUT + '4-sheet-ansid.png' });
      first = false;
    }
    await page.evaluate(() => [...document.querySelectorAll('[data-sh-dialog] button[type="submit"]')].find((b) => /Save the sheet/.test(b.textContent)).click());
    await dlgGone(); await settled();
  }

  console.log('\n5. order by discipline');
  console.log('        as made:', (await sheetsList()).join(' '));
  const order = async (list) => {
    await page.evaluate(() => document.querySelector('[data-pb-sheetorder]').click());
    await page.selectOption('[data-so-by]', 'discipline');
    if (list) await page.fill('[data-so-list]', list);
    await page.evaluate(() => document.querySelector('[data-so-ok]').click());
    await settled();
  };
  const index = () => page.evaluate(() => window.bimcraftPack.table('sheets').tables[0].rows.map((r) => r[0]));
  const set = async () => {
    await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
    await page.waitForFunction(() => document.querySelector('[data-res-shlist] button'), null, { timeout: 120000 });
    const r = await page.evaluate(() => ({ which: document.querySelector('[data-res-shwhich]').value, list: [...document.querySelectorAll('[data-res-shlist] button strong')].map((x) => x.textContent) }));
    const pdf = (await download(() => page.evaluate(() => document.querySelector('[data-res-shpdf]').click()))).toString('latin1');
    r.pages = (pdf.match(/MediaBox \[[^\]]*\]/g) || []);
    await page.screenshot({ path: OUT + '5-set.png' });
    await page.evaluate(() => document.querySelector('[data-res-shclose]').click());
    return r;
  };
  await order();
  const want = 'G-001 S-201 A-101 M-401 E-501';
  let l = (await sheetsList()).join(' '), ix = (await index()).join(' '), s = await set();
  console.log('        list', l, '| index', ix, '| set', s.which, s.list.join(' '), s.pages.join(' '));
  ok(l === want && ix === want && s.list.join(' ') === want, 'list, index and drawing set run G, S, A, M, E', [l, ix, s.list]);
  ok(s.which === 'own' && s.pages.length === 5 && s.pages.some((x) => /2448 1584/.test(x)), 'the set PDF has the five sheets, the ANSI D one on its own paper', s.pages);
  await order('G, C, L, S, M, A, I, F, P, E');
  const moved = 'G-001 S-201 M-401 A-101 E-501';
  l = (await sheetsList()).join(' '); ix = (await index()).join(' '); s = await set();
  console.log('        list', l, '| index', ix, '| set', s.list.join(' '));
  ok(l === moved && ix === moved && s.list.join(' ') === moved, 'M moved before A changes all three', [l, ix, s.list]);
  await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.selectOption('[data-res-shwhich]', 'made');
  await page.waitForFunction(() => /A-1|S-1/.test(document.querySelector('[data-res-shlist]').textContent), null, { timeout: 120000 });
  const made = await page.evaluate(() => [...document.querySelectorAll('[data-res-shlist] button strong')].map((x) => x.textContent));
  console.log('        made from the model, in discipline order:', made.join(' '));
  ok(made.length > 0, 'the sheets made from the model are still there', made);
  ok(!errs.length, 'no console errors', errs.slice(0, 5));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); } finally { await lab.close(); }
console.log(`\nmw269 browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
