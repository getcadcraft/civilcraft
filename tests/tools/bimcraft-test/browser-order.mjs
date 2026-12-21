#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-order.mjs — MW.1044 in /lab/bimcraft: the order, due and received dates of each product in the Purchase list.
 *   tools/gpu-remote/run.sh --session mw1044 --lab -- tools/bimcraft-test/browser-order.mjs     (or: node … here, as root)
 * A new building with placements of two Library products, each with a price; Properties › Purchase takes an order number and dates;
 * the Purchase list shows ordered / received / due / status, the totals under it, the filter, and the CSV; undo; save and reopen; a new
 * placement of the same object has the price and no order.
 */
// gpu-with: tools/bimcraft-test/fixtures/mw1044
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500) : '')); } };
const range = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/bimcraft-test/fixtures/mw1044/range.item.json'), 'utf8'));
const sink = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/bimcraft-test/fixtures/mw1044/hand-sink.item.json'), 'utf8'));
const browser = await launch({ webgl: true });
const problems = [];
const t0 = Date.now();
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  page.on('console', (m) => { if (m.type() === 'warning' && /^purchase:/.test(m.text())) console.log('  warn: ' + m.text()); });
  const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  for (const b of await page.locator('button:has-text("No thanks")').all()) await b.click().catch(() => {});
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Orders');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Orders/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');

  console.log('== set up: three placements of one product (quantities 4, 1, 1), one placement of another, each with a price');
  await page.waitForFunction(() => { try { return window.bimcraftLive.editor.mid != null && window.bimcraftPlan.state.data.levels.length > 0; } catch (e) { return false; } }, null, { timeout: 30000 });
  await page.waitForTimeout(1000);
  const ready = () => page.waitForFunction(() => { try { return window.bimcraftLive.editor.mid != null && !/Updating/.test(document.querySelector('[data-status]')?.textContent || ''); } catch (e) { return false; } }, null, { timeout: 30000 });
  const place = async (item, x, q) => {
    for (let n = 0; n < 6; n++) {
      await ready(); await page.waitForTimeout(700);
      try { return await page.evaluate(({ it, x, q }) => { const e = window.bimcraftLive.editor, st = window.bimcraftPlan.state.data.levels[0].id; const r = e.placeItem(it, { storey: st, x, y: 1000, rot: 0, itemNumber: '1', quantity: q }); window.bimcraftLive.refresh(true); return r.id; }, { it: item, x, q }); } catch (e) { console.log('   retry placing: ' + String(e.message).slice(0, 80)); }
    }
    throw new Error('could not place');
  };
  await place(range, 1000, 4); await place(range, 3000, 1); await place(range, 5000, 1); await place(sink, 7000, 1); await ready();
  await page.waitForTimeout(800);
  const ents = await page.evaluate(() => window.bimcraftPurchase.entries().map((e) => ({ guid: e.guid, name: e.name, q: e.quantity })));
  ok(ents.length === 4, 'four placements are listed', ents);
  const rangeG = ents.filter((e) => /range/i.test(e.name)).map((e) => e.guid), sinkG = ents.filter((e) => !/range/i.test(e.name)).map((e) => e.guid);
  ok(rangeG.length === 3 && sinkG.length === 1, 'three of the range, one other', ents);
  await page.evaluate(({ r, s }) => { window.bimcraftPurchase.set(r, { supplier: 'S1', price: '100', currency: 'USD', leadDays: '21' }); window.bimcraftPurchase.set(s, { supplier: 'S2', price: '50', currency: 'USD', leadDays: '10' }); }, { r: rangeG, s: sinkG });
  await page.waitForTimeout(800);

  const openList = async () => { await page.waitForFunction(() => document.querySelector('[data-msched-kind] option[value="purchase"]'), null, { timeout: 30000 }); if (!(await page.isVisible('[data-msched-kind]'))) { await page.evaluate(() => document.querySelector('[data-msched-sec]')?.scrollIntoView?.()); await page.click('[data-msched-sec] h2'); await page.waitForTimeout(400); } await page.selectOption('[data-msched-kind]', 'purchase'); await page.waitForSelector('[data-msched] table', { timeout: 15000 }); };
  const table = () => page.$$eval('[data-msched] table tbody tr', (rs) => rs.map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent.trim())));
  const head = () => page.$$eval('[data-msched] table thead th', (h) => h.map((c) => c.textContent.trim()));
  const pickGuids = async (guids) => { await page.evaluate((gs) => { const ids = window.bimcraftPurchase.entries().filter((e) => gs.includes(e.guid)).flatMap((e) => e.ids); const kb = window.bimcraftRes.api.kb(); window.bimcraftVis.pick(ids.map((i) => kb + i)); }, guids); await page.click('[data-rtab="props"]'); await page.waitForSelector('[data-purchase]', { timeout: 15000 }); await page.evaluate(() => { const d = document.querySelector('[data-purchase]'); if (d && !d.open) d.open = true; }); };
  const typeOrder = async (f) => { for (const [k, v] of Object.entries(f)) { await page.fill('[data-purchase-' + k + ']', v); await page.dispatchEvent('[data-purchase-' + k + ']', 'change'); } };
  const save = async () => { await page.click('[data-purchase-save]'); await waitStatus(/Purchase data saved on \d+ element/); await page.waitForTimeout(1200); };
  const lineOf = async (re) => (await table()).find((r) => re.test(r[0]));
  await openList();
  const h = await head();
  ok(h.length === 15 && h.slice(10).join('|') === 'Order|Ordered|Due|Received|Status', 'the Purchase list has the five new columns after Lead time', h);
  let rg = await lineOf(/range/i), sk = await lineOf(/^(?!.*range)/i);

  console.log('== 1: order all range placements: PO-118, 2026-12-01; the due date fills from the 21 days');
  await pickGuids(rangeG);
  ok(await page.isVisible('[data-purchase-orderno]') , 'the Order group is in Properties, Purchase');
  await page.fill('[data-purchase-orderno]', 'PO-118');
  await page.fill('[data-purchase-ordered]', '2026-12-01');
  await page.dispatchEvent('[data-purchase-ordered]', 'change');
  ok((await page.inputValue('[data-purchase-due]')) === '2026-12-22', 'due shows 2026-12-22', await page.inputValue('[data-purchase-due]'));
  await save();
  await openList();
  rg = await lineOf(/range/i); sk = (await table()).find((r) => !/range/i.test(r[0]));
  ok(rg && rg[10] === 'PO-118' && /^6 of 6/.test(rg[11]) && rg[12] === '2026-12-22' && rg[14] === 'On order', 'the range line: PO-118, 6 of 6 ordered, due 2026-12-22, On order', rg);
  ok(sk && sk[14] === 'To order', 'the other line: To order', sk);

  console.log('== 2: received dates');
  await pickGuids(rangeG.slice(0, 1).concat([]));
  const first = await page.evaluate((gs) => window.bimcraftPurchase.entries().find((e) => gs.includes(e.guid)).quantity, rangeG);
  console.log('   first of the range placements has quantity', first);
  const big = ents.find((e) => e.q === 4).guid;
  await pickGuids([big]);
  await page.fill('[data-purchase-received]', '2026-12-10');
  await save(); await openList();
  rg = await lineOf(/range/i);
  ok(rg && /^4 of 6/.test(rg[13]) && rg[14] === 'Part received', 'received 4 of 6, Part received', rg);
  await pickGuids(rangeG.filter((g) => g !== big));
  await page.fill('[data-purchase-received]', '2026-12-11');
  await save(); await openList();
  rg = await lineOf(/range/i);
  ok(rg && /^6 of 6/.test(rg[13]) && rg[14] === 'Received', 'all received: Received', rg);

  console.log('== 3: a due date in the past, nothing received: Late, in words');
  await pickGuids(sinkG);
  await page.fill('[data-purchase-orderno]', 'PO-200');
  await page.fill('[data-purchase-ordered]', '2026-11-01');
  await page.dispatchEvent('[data-purchase-ordered]', 'change');
  ok((await page.inputValue('[data-purchase-due]')) === '2026-11-11', 'due = ordered + 10 days', await page.inputValue('[data-purchase-due]'));
  await save(); await openList();
  sk = (await table()).find((r) => !/range/i.test(r[0]));
  ok(sk && sk[14] === 'Late', 'the line says Late', sk);
  await page.waitForSelector('[data-purchase-totals]', { timeout: 5000 }).catch(() => {});
  ok(/Late lines: 1/.test((await page.textContent('[data-purchase-totals]', { timeout: 3000 }).catch(() => '')) || ''), 'the count of late lines under the list is 1', await page.$eval('[data-msched]', (x) => x.innerHTML.replace(/<tr[\s\S]*?<\/tr>/g, '').slice(0, 1200)));
  ok(await page.$('[data-msched] tr[data-late]') !== null, 'a late line carries a class');

  console.log('== 4: the money per state adds up to the list total');
  const tt = await page.textContent('[data-purchase-totals]');
  const amt = (re) => Number((re.exec(tt) || [])[1]);
  const foot = await page.$$eval('[data-msched] table tfoot td', (c) => c.map((x) => x.textContent.trim()));
  const total = Number((/USD ([\d.]+)/.exec(foot[7]) || [])[1]);
  const sum = amt(/To order USD (\d+(?:\.\d+)?)/) || 0, on = amt(/on order USD (\d+(?:\.\d+)?)/) || 0, rc = amt(/received USD (\d+(?:\.\d+)?)/) || 0;
  ok(total === 650 && Math.round((sum + on + rc) * 100) / 100 === total && rc === 600 && on === 50, 'to order + on order + received = list total 650 (received 600, on order 50)', { tt, foot });

  console.log('== 5: the filter and the CSV');
  await page.selectOption('[data-purchase-show]', 'late');
  await page.waitForTimeout(500);
  let rows = await table();
  ok(rows.length === 1 && !/range/i.test(rows[0][0]), 'Late shows only the late line', rows);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-msched-csv]')]);
  const csvPath = path.join(os.tmpdir(), 'mw1044.csv'); await dl.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter(Boolean);
  ok(/Order/.test(csv[0]) && /Status/.test(csv[0]) && csv.length >= 3 && /Late/.test(csv[1]) && !/range/i.test(csv.join('\n')), 'the CSV has the new columns and only the shown line (and the total row)', csv);
  await page.selectOption('[data-purchase-show]', 'received');
  await page.waitForTimeout(500);
  rows = await table();
  ok(rows.length === 1 && /range/i.test(rows[0][0]), 'Received shows only the range line', rows);
  await page.selectOption('[data-purchase-show]', 'all');

  console.log('== 6: undo, save, reopen, a new placement of the same object');
  await pickGuids(sinkG);
  await page.fill('[data-purchase-orderno]', 'PO-201');
  await save();
  ok((await page.evaluate((g) => window.bimcraftPurchase.entries().find((e) => e.guid === g).purchase.orderNo, sinkG[0])) === 'PO-201', 'typed order saved');
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(1000);
  ok((await page.evaluate((g) => window.bimcraftPurchase.entries().find((e) => e.guid === g).purchase.orderNo, sinkG[0])) === 'PO-200', 'one Undo takes the typed order back');
  let sv = null;
  for (let n = 0; n < 4 && !sv; n++) { await page.waitForFunction(() => { const b = document.querySelector('[data-save]'); return b && !b.disabled && !/Updating/.test(document.querySelector('[data-status]')?.textContent || ''); }, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1500); try { [sv] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-save]', { timeout: 5000 })]); } catch (e) { console.log('   retry save: ' + String(e.message).slice(0, 60)); } }
  const ifcPath = path.join(os.tmpdir(), 'mw1044.ifc'); await sv.saveAs(ifcPath);
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', ifcPath);
  await waitStatus(/^Opened /);
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => window.bimcraftPurchase.entries().map((e) => ({ name: e.name, no: e.purchase?.orderNo, ordered: e.purchase?.ordered, due: e.purchase?.due, received: e.purchase?.received })));
  ok(after.filter((e) => e.no === 'PO-118').length === 3 && after.some((e) => e.no === 'PO-200' && e.due === '2026-11-11') && after.filter((e) => e.received).length === 3, 'the file opens again with the order data', after);
  const attrs = { 'CC-PURCHASE-SUPPLIER': 'S1', 'CC-PURCHASE-UNITPRICE': '100.00', 'CC-PURCHASE-CURRENCY': 'USD', 'CC-PURCHASE-ORDERNUMBER': 'PO-118', 'CC-PURCHASE-ORDERDATE': '2026-12-01' };   // what a kept object could carry: the order ones must be ignored
  const again = { ...range, source_attrs: attrs };
  const nid = await page.evaluate(({ it }) => { const e = window.bimcraftLive.editor, st = e.placer().info().storeys[0].id; const r = e.placeItem(it, { storey: st, x: 9000, y: 3000, rot: 0, itemNumber: '2', quantity: 1 }); window.bimcraftLive.refresh(true); return r.id; }, { it: again });
  await page.waitForTimeout(800);
  const fresh = await page.evaluate((id) => window.bimcraftPurchase.entries().find((e) => e.ids.includes(id))?.purchase, nid);
  ok(fresh && fresh.price === '100.00' && !fresh.orderNo && !fresh.ordered, 'a new placement of the same object has the price and no order', fresh);
  const lst = await page.evaluate(() => window.bimcraftPurchase.list().rows.map((r) => r[r.length - 1]));
  ok(lst.includes('Part received') && !lst.includes('Received'), 'the new placement joins its product line, which is no longer fully received', lst);
} catch (e) {
  fail++;
  console.log('  FAIL ' + String(e.message || e).split('\n').slice(0, 3).join(' / '));
  try { const pg = browser.contexts()[0].pages()[0]; console.log('  state: ' + JSON.stringify(await pg.evaluate(() => ({ on: window.bimcraftPlan?.state?.on, secHidden: document.querySelector('[data-msched-sec]')?.hidden, secParentHidden: !!document.querySelector('[data-msched-sec]')?.closest('[hidden]'), rtab: document.querySelector('[data-rtab][aria-selected="true"], [data-rtab].on, [data-rtab].active')?.dataset.rtab, url: location.href, status: document.querySelector('[data-status]')?.textContent })))); } catch (x) { /* ignore */ }
  try { const pg = browser.contexts()[0].pages()[0]; console.log('  html: ' + (await pg.$eval('[data-msched]', (x) => x.innerHTML.replace(/<tr[\s\S]*?<\/tr>/g, '').slice(0, 1500)))); } catch (x) { console.log('  no html: ' + x.message.split('\n')[0]); }
} finally {
  const real = problems.filter((p) => !/favicon/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
