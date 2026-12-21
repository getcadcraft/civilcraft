#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. 0.15 lab fixes FX.1184 (Heating and cooling fold before a Daylight run), FX.1185 (Find > Class table in the dark theme),
 * FX.1186 (library category words, ground brush words), FX.1187 (curved wall hint), FX.1188 (Roof Shape select after a refused change) on the sample house
 * in the real /lab/bimcraft page. Shots in tmp/shots/mw-bim-1209/.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 280 node tools/bimcraft-test/browser-fx1184-1188.mjs   (as root) */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('fx118x', 'fx118x');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
try {
  await T.load(fs.readFileSync(new URL('../../public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc', import.meta.url)), 'sample-house.ifc');
  // FX.1184
  console.log('== FX.1184');
  await page.click('#bc-tab-daylight'); await page.waitForTimeout(800);
  const nEn = await page.locator('[data-daylight] [data-energy]').count();
  ok(nEn >= 1 && await page.locator('[data-daylight] [data-energy]').first().isVisible(), 'the Heating and cooling fold is there before Daylight was run', nEn);
  ok(await page.locator('[data-day-table]').count() === 0, '(Daylight has not been run)');
  await page.evaluate(() => { document.querySelector('[data-daylight] [data-energy]').open = true; });
  await page.click('[data-daylight] [data-energy-run]');
  await page.waitForSelector('[data-energy-table] tbody tr', { timeout: 60000 }).catch(() => {});
  const rows = await page.locator('[data-energy-table] tbody tr').count();
  ok(rows > 0, 'Calculate there works the loads out for the rooms', rows);
  ok(await page.locator('[data-energy-total]').count() === 1, 'the total line is drawn');
  await shot('01-loads');
  // FX.1186 / FX.1187: the words
  console.log('== FX.1186 / FX.1187');
  const words = await page.evaluate(async () => {
    const L = await import('/assets/apps/bimcraft/dev/libitem.js'), I = await import('/assets/apps/bimcraft/dev/i18n.js');
    const miss = Object.entries(L.CATEGORIES).filter(([k, v]) => /^libitem\.cat\./.test(String(v))).map(([k]) => k);
    return { miss, ground: L.CATEGORIES['materials/ground'], need: I.t('res.br.3d.need'), lbl: I.t('res.br.3d'), howto: I.t('ws.wall.howto'), straight: I.t('ws.wall.straight') };
  });
  ok(words.miss.length === 0, 'no library category shows a raw key', words.miss);
  ok(words.ground === 'Ground', 'materials/ground reads Ground', words.ground);
  ok(!/res\.br\.3d/.test(words.need + words.lbl) && words.need.length > 10, 'the ground brush words are there', [words.need, words.lbl]);
  ok(!/standard layout/i.test(words.howto + words.straight) && /Circle/.test(words.howto), 'the wall hint is true in both layouts', words.howto);
  const raw = await page.evaluate(() => [...document.querySelectorAll('option, label, span, button')].map((e) => e.textContent.trim()).filter((s) => /^(libitem\.|res\.br\.3d)/.test(s)));
  ok(raw.length === 0, 'no raw key text on the page', raw);
  // FX.1185: Find > Class > Table in the dark theme
  console.log('== FX.1185');
  await page.evaluate(() => { document.documentElement.setAttribute('data-space', 'model'); const s = document.querySelector('[data-find-sec]'); if (s) s.hidden = false; const d = document.querySelector('[data-find-details]'); if (d) d.open = true; });
  await page.waitForTimeout(500);
  if (await page.locator('[data-find-value]').count()) {
    await page.fill('[data-find-value]', 'IfcWall'); await page.click('[data-find-go]'); await page.waitForTimeout(800);
    await page.click('[data-find-table]'); await page.waitForTimeout(1000);
  }
  const ft = await page.evaluate(() => { const p = document.querySelector('[data-ftb-panel]'), th = p && p.querySelector('th'); const bg = (e) => e && getComputedStyle(e).backgroundColor; return p && !p.hidden ? { panel: bg(p), th: bg(th), sheet2: getComputedStyle(document.documentElement).getPropertyValue('--sheet-2').trim() } : null; });
  ok(!!ft, 'the Table panel opens', ft);
  ok(ft && ft.panel !== 'rgb(255, 255, 255)' && ft.th !== 'rgb(255, 255, 255)', 'dark theme: the table panel and its head are not white', ft);
  await shot('02-find-table');
  await page.evaluate(() => { document.querySelector('[data-ftb-panel]')?.setAttribute('hidden', ''); document.documentElement.setAttribute('data-space', 'paper'); });
  const ftl = await page.evaluate(() => { const p = document.querySelector('[data-ftb-panel]'); p.hidden = false; const r = getComputedStyle(p).backgroundColor; p.hidden = true; return r; });
  ok(ftl === 'rgb(255, 255, 255)', 'light theme: still white', ftl);
  // FX.1188: the L-shaped roof of the sample house refuses a mansard shape (a concave outline; a barrel is allowed on any outline since FX.1113); the Shape list goes back
  console.log('== FX.1188');
  await page.evaluate(() => { document.querySelector('[data-model-layout="3d"]')?.click(); });
  await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    const S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
    const r = S.readDerived(new W.ModelWriter(e.W, e.api, e.mid)).roofs[0];
    window.bimcraftVis.pick([window.bimcraftRes.api.kb() + r.parts[0]]);
  });
  await page.click('[data-rtab="props"]').catch(() => {}); await page.waitForSelector('[data-mp-rfshape]', { state: 'attached', timeout: 20000 });
  const before = await page.inputValue('[data-mp-rfshape]');
  await page.selectOption('[data-mp-rfshape]', 'mansard'); await page.waitForTimeout(1500);
  const status = await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  const after = await page.locator('[data-mp-rfshape]').count() ? await page.inputValue('[data-mp-rfshape]') : '(panel redrawn)';
  console.log('   status:', status.slice(0, 160));
  ok(before === '' && after !== 'mansard', 'a refused change puts the Shape list back (not Mansard)', { before, after, status });
  await shot('03-roof-shape');
} catch (e) { ok(false, 'script error: ' + e.message); }
await T.finish();
