#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gh-d1.mjs — GitHub detailcraft#28 and #29 in the real lab app: a field connection sheet with a joint of loose bolts, the detail
 * numbers on the plans, the 3D view on an assembly drawing, and the "Where the plates go" setting. No console errors.
 *
 *   tools/gpu-remote/run.sh --session gh-d1 --lab -- tools/detailcraft-test/browser-gh-d1.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

fs.mkdirSync('tmp/gh-d1', { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1900, height: 1200 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: `tmp/gh-d1/${n}.png` });
const options = () => page.locator('[data-dwg-sheet] option').allInnerTexts();
const openDwg = async () => { await page.evaluate(() => document.querySelector('[data-act="drawings"]').click()); await page.waitForSelector('dialog[data-dwg][open]'); await page.waitForTimeout(1500); };
const closeDwg = () => page.evaluate(() => document.querySelector('[data-dwg-close]').click());
// the sheet shown, at three times the dialog's size so its words can be read
const sheet = async (match, name) => {
  const list = await options(), i = list.findIndex((s) => match.test(s));
  if (i < 0) { ok(false, 'no sheet ' + match + ' in ' + list.join(' | ')); return; }
  await page.locator('[data-dwg-sheet]').selectOption(String(i));
  await page.waitForTimeout(800);
  await page.locator('[data-dwg-canvas]').screenshot({ path: `tmp/gh-d1/${name}.png` });
};

try {
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft?.model, null, { timeout: 30000 });
  await page.evaluate(() => window.detailcraft.model.change('gh', (tx) => {
    const col = (x) => tx.addMember({ type: 'column', profile: 'W12x65', start: [x, 0, 0], end: [x, 0, 5000] });
    const c1 = col(0), c2 = col(6000), c3 = col(12000);
    for (const c of [c1, c2, c3]) tx.addConnection({ type: 'baseplate', column: c });
    const bm = (a, b, z) => tx.addMember({ type: 'beam', profile: 'W16x26', start: [a, 0, z], end: [b, 0, z], position: 'top' });
    const b1 = bm(0, 6000, 4000);
    tx.addConnection({ type: 'endplate', beam: b1, end: 'start', column: c1 });
    tx.addConnection({ type: 'sheartab', beam: b1, end: 'end', column: c2 });
    tx.setAttach([1500, 3000, 4500].map((x) => tx.addMember({ type: 'plate', profile: 'PL10x80', start: [x, 40, 3640], end: [x, 40, 3960], position: 'middle' })), b1, 5);
    // a beam on a plate welded to the column, its bolts put in one by one, as an imported model has them
    tx.addMember({ type: 'beam', profile: 'W16x26', start: [6170, 0, 2500], end: [11000, 0, 2500], position: 'middle' });
    const p = tx.addMember({ type: 'plate', profile: 'PL10x225', start: [6155, 8.2, 2500], end: [6265, 8.2, 2500], position: 'middle', rotation: 90 });
    tx.setAttach([p], c2, 6);
    for (const dz of [-75, 0, 75]) tx.addBolt({ kind: 'BOLT', d: 20, length: 55, grade: 'A325', head: [6220, -3.2, 2500 + dz], axis: [0, 1, 0] });
  }));
  await page.waitForTimeout(2000);

  await openDwg();
  const list = await options();
  console.log('  sheets: ' + list.join(' | '));
  await sheet(/Field connections/i, '1-field');
  await sheet(/Plan at Level 2/i, '2-plan');
  await sheet(/B\d+|assembly/i.test(list.join()) ? /A-B1\b/ : /A-/, '3-assembly');
  await closeDwg();

  await page.evaluate(() => { const s = document.querySelector('[data-app-settings] [name="dcAsmDims"]'); s.value = 'plates'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await openDwg();
  await sheet(/A-B1\b/, '4-assembly-plates');
  await closeDwg();
  // the setting, as the Settings dialog shows it
  await page.evaluate(() => document.querySelector('[data-app-settings]').showModal());
  await page.locator('[data-app-settings]').getByText('Drawings', { exact: true }).first().click();
  await page.waitForTimeout(800);
  await shot('5-setting');
  // #30: the dimension settings, and a dimension moved, hidden, added and followed to its connection
  await shot('6-settings-dims-before');
  await page.evaluate(() => { const d = document.querySelector('[data-app-settings]'); if (!d.open) d.showModal(); });
  await page.locator('[data-app-settings]').getByText('How shop and assembly drawings are dimensioned').first().click();
  await page.waitForTimeout(500);
  await page.waitForTimeout(500);
  await shot('6-settings-dims');
  await page.evaluate(() => {
    const d = document.querySelector('[data-app-settings]');
    const set = (name, v) => { const e = d.querySelector(`[name="${name}"]`); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
    set('dcAsmDims', 'all'); set('dcDimStyle', 'running'); set('dcDimH', '3'); d.close?.();
  });
  ok((await page.evaluate(() => window.detailcraft.settings.dims)).style === 'running', 'the dimension style is kept');
  await openDwg();
  await sheet(/A-B1\b/, '7-assembly-running');
  await closeDwg();
  await page.evaluate(() => { const d = document.querySelector('[data-app-settings]'); const s = d.querySelector('[name="dcDimStyle"]'); s.value = 'auto'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await openDwg();
  await sheet(/A-B1\b/, '8-assembly');
  const cur = () => page.evaluate(() => { const set = window.detailcraft.openDrawingSet; const s = set.sheets[Number(document.querySelector('[data-dwg-sheet]').value)]; return { id: s.id, adjust: s.adjust, hash: s.hash }; });
  const at = (p) => page.evaluate((p) => { const c = document.querySelector('[data-dwg-canvas]'), m = c._map, r = c.getBoundingClientRect(); return [r.left + (p[0] * m.k + m.ox) / m.dpr, r.top + (m.oy - p[1] * m.k) / m.dpr]; }, p);
  const click = async (p) => { const [x, y] = await at(p); await page.mouse.click(x, y); await page.waitForTimeout(400); };
  const bar = () => page.locator('dialog[data-dwg] [data-dimbar]').innerText();
  const s0 = await cur();
  const row = s0.adjust.groups.find((g) => g.dir === 'h' && /\|h\|r/.test(g.key) && g.conns.length && g.at);
  ok(!!row, 'a hole row that measures a connection (' + s0.adjust.groups.length + ' dimensions)');
  const y = (row.box.y0 + row.box.y1) / 2;
  await click([(row.at[0] + row.at[1]) / 2, y]);
  ok(/Dimension:/.test(await bar()), 'clicked: ' + (await bar()).replace(/\n/g, ' | '));
  await shot('9-picked');
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(600);
  await page.keyboard.press('Shift+ArrowDown'); await page.waitForTimeout(800);
  const s1 = await cur();
  ok(s1.adjust.groups.find((g) => g.key === row.key)?.shift === -6 && s1.hash !== s0.hash, 'moved 6 mm with the arrow keys, the sheet shows as changed');
  await shot('10-moved');
  await page.locator('dialog[data-dwg] [data-dimbar-hide]').click(); await page.waitForTimeout(800);
  ok((await cur()).adjust.groups.find((g) => g.key === row.key)?.hidden === true, 'hidden');
  await page.locator('dialog[data-dwg] [data-dimbar-show]').click(); await page.waitForTimeout(800);
  ok((await cur()).adjust.groups.find((g) => g.key === row.key)?.hidden === false, 'shown again');
  await page.locator('dialog[data-dwg] [data-dimbar-add]').click(); await page.waitForTimeout(400);
  const holes = (await cur()).adjust.snaps.filter((q) => q.kind === 'hole' && q.view === 'front').sort((a, b) => a.p[0] - b.p[0]);
  await shot('11-adding');
  await click(holes[0].p); await click(holes[holes.length - 1].p);
  const s2 = await cur();
  ok(s2.adjust.groups.some((g) => g.add), 'a dimension added between two holes');
  await shot('12-added');
  const r2 = s2.adjust.groups.find((g) => g.key === row.key);
  await click([(r2.at[0] + r2.at[1]) / 2, (r2.box.y0 + r2.box.y1) / 2]);
  const conn = page.locator('dialog[data-dwg] [data-dimbar-conns] button');
  ok((await conn.count()) > 0, 'a button opens the connection: ' + (await conn.allInnerTexts()).join(' | '));
  await shot('13-conn-button');
  if (await conn.count()) {
    await conn.first().click(); await page.waitForTimeout(1200);
    ok((await page.locator('.dc-param-hit').count()) > 0 && (await page.evaluate(() => window.detailcraft.selection?.kind)) === 'conn', 'the connection is selected and its field marked');
    await shot('14-conn-open');
  }
  // a part drawing: its dimensions can be picked and moved too
  await page.evaluate(() => { window.detailcraft.setTool('select'); window.detailcraft.act?.('shop'); });
  await page.waitForSelector('dialog[data-shop][open]'); await page.waitForTimeout(1500);
  const sm = await page.evaluate(() => { const c = document.querySelector('dialog[data-shop] canvas'), m = c._map, r = c.getBoundingClientRect(); return m && { k: m.k, ox: m.ox, oy: m.oy, dpr: m.dpr, left: r.left, top: r.top }; });
  ok(!!sm, 'the shop drawing is drawn');
  await shot('15-shop');
  const bar2 = page.locator('dialog[data-shop] [data-dimbar]');
  ok(/Click a dimension/.test(await bar2.innerText()), 'the shop drawing has the dimension bar');
  await page.evaluate(() => document.querySelector('[data-shop-close]').click());
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
} catch (e) { ok(false, e.message); await shot('x-error'); console.log(problems.slice(0, 5).join('\n')); }
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
