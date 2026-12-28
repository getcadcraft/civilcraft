#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pr-117-118-132.mjs — GitHub detailcraft#117, #118 and #132 in the real lab app (PRO-cad1 layout), after they were folded into
 * the lab tree: clip angles welded to the column on site, cross-ties on a rectangular concrete column, and the office's name, address
 * and drawn by in the title blocks. No console errors.
 *
 *   tools/gpu-remote/run.sh --session pr-intake-dc --lab --local -- tools/detailcraft-test/browser-pr-117-118-132.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = 'tmp/pr-intake-dc';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x === undefined ? '' : ' — ' + x)); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1900, height: 1200 }, reducedMotion: 'reduce' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('detailcraft.settings'); });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
// the hardware report is limited to 30 an hour per network: its 429 is the limit's, not the app's (said, not counted)
page.on('response', (r) => { if (r.status() !== 429) return; if (/\/api\/v1\/hardware$/.test(r.url())) console.log('  note 429 (rate limit): ' + r.url()); else problems.push('429: ' + r.url()); });
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const dc = (f, a) => page.evaluate(f, a);
const texts = (sheet) => sheet.items.filter((i) => i.k === 'text').map((i) => i.s);
const closeDialogs = () => dc(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); });

try {
  await page.goto(`${BASE}/lab/detailcraft?workspace=pro-cad1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.detailcraft?.model && window.detailcraft.view, null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  ok(await dc(() => new URLSearchParams(location.search).get('workspace') === 'pro-cad1' && !!document.querySelector('#cc-workspace')), 'the lab app is open in the PRO-cad1 layout');

  // ---- #117: a clip angle welded to the column on site
  const ids = await dc(() => {
    const id = {};
    window.detailcraft.model.change('pr117', (tx) => {
      id.c = tx.addMember({ type: 'column', profile: 'W14x90', start: [0, 0, 0], end: [0, 0, 6000] });
      id.c2 = tx.addMember({ type: 'column', profile: 'W14x90', start: [5000, 0, 0], end: [5000, 0, 6000] });
      id.b = tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 0, 4000], end: [5000, 0, 4000], position: 'top' });
      id.j = tx.addConnection({ type: 'clipangle', beam: id.b, end: 'start', column: id.c });
      id.j2 = tx.addConnection({ type: 'clipangle', beam: id.b, end: 'end', column: id.c2 });
    });
    return id;
  });
  await page.waitForTimeout(1500);
  const before = await dc((id) => ({ bolts: window.detailcraft.built.bolts.filter((b) => b.conn === id.j).length, colHoles: window.detailcraft.built.byId.get(id.c).holes.length }), ids);
  ok(before.bolts === 9 && before.colHoles === 6, 'bolted, as it starts: nine bolts at the joint, six holes in the column', JSON.stringify(before));
  await dc((id) => window.detailcraft.select({ kind: 'conn', id: id.j }), ids);
  await page.waitForTimeout(800);
  const sel = page.locator('[data-props] select').filter({ has: page.locator('option', { hasText: 'Welded on site' }) });
  ok(await sel.count() === 1 && await page.locator('[data-props]').getByText('To the column', { exact: true }).count() >= 1, 'Properties has "To the column" with Bolted on site / Welded on site');
  await sel.first().selectOption({ label: 'Welded on site' });
  await page.waitForTimeout(1500);
  const after = await dc((id) => {
    const b = window.detailcraft.built, c = window.detailcraft.model.state.connections.find((x) => x.id === id.j);
    return { colWeld: c.params.colWeld, bolts: b.bolts.filter((x) => x.conn === id.j).map((x) => !!x.shop), colHoles: b.byId.get(id.c).holes.length, site: b.welds.filter((w) => w.conn === id.j && w.site).map((w) => [w.size, Math.round(w.length)]), problems: b.problems.map((p) => p.text) };
  }, ids);
  ok(after.colWeld === 1 && after.bolts.length === 3 && after.bolts.every(Boolean) && after.colHoles === 0 && after.site.length === 2, 'welded on site: only the three shop bolts, no holes in the column, a site fillet at each angle', JSON.stringify(after));
  ok(!after.problems.length, 'no warning', after.problems.join(' | '));
  const propsText = await page.locator('[data-props]').innerText();
  ok(/angle to the column, welded on site/i.test(propsText), 'Properties names the site weld beside the shop one', propsText.match(/[^\n]*weld[^\n]*/gi)?.slice(0, 6).join(' | '));
  await shot('1-clip-angle-welded-props');
  const field = await dc(() => window.detailcraft.drawings().sheets.filter((s) => s.kind === 'field').map((s) => s.items.filter((i) => i.k === 'text').map((i) => i.s).join('|')).join('|'));
  ok(/Site weld: 6 mm fillet along the outer edge of each angle/.test(field) && /9 x bolt|6 x bolt/.test(field), 'the field connection sheets: the welded joint says its site weld, the bolted one its bolts', field.slice(0, 400));
  await dc(() => document.querySelector('[data-act="drawings"]').click());
  await page.waitForSelector('dialog[data-dwg][open]');
  await page.waitForTimeout(1500);
  const list = await page.locator('[data-dwg-sheet] option').allInnerTexts(), fi = list.findIndex((s) => /Field connections/i.test(s));
  ok(fi >= 0, 'the Drawings window has a field connections sheet', list.join(' | '));
  if (fi >= 0) { await page.locator('[data-dwg-sheet]').selectOption(String(fi)); await page.waitForTimeout(1000); await page.locator('[data-dwg-canvas]').screenshot({ path: `${OUT}/2-clip-angle-field-sheet.png` }); }
  await closeDialogs();
  await dc(() => window.detailcraft.act('undo')); await page.waitForTimeout(800);
  ok(await dc((id) => window.detailcraft.model.state.connections.find((x) => x.id === id.j).params.colWeld === 0 && window.detailcraft.built.byId.get(id.c).holes.length === 6, ids), 'one undo step puts the bolts back');
  await dc(() => window.detailcraft.act('redo')); await page.waitForTimeout(800);

  // ---- #118: cross-ties on a rectangular concrete column
  const rid = await dc(() => { let id; window.detailcraft.model.change('pr118', (tx) => { id = tx.addRc({ kind: 'column', x: 9000, y: 0, z0: 0, z1: 3000, w: 600, d: 400, cover: 40, long: { bar: '#8', nw: 5, nd: 3 }, ties: { bar: '#3', hook: 135, s: 300, ends: { len: 600, s: 150 }, first: 50 } }); }); return id; });
  await page.waitForTimeout(1500);
  await dc((id) => window.detailcraft.select({ kind: 'rc', id }), rid);
  await page.waitForTimeout(1000);
  const cross = page.locator('#dc-rc-cross');
  ok(await cross.count() === 1 && await cross.inputValue() === 'none', 'the column\'s Properties has Cross-ties, None to start');
  const rcNow = () => dc((id) => { const it = window.detailcraft.rcBuild.items.find((x) => x.el.id === id), x = it.res.groups.filter((g) => g.role === 'xtie'); return { n: x.reduce((s, g) => s + g.count, 0), shapes: [...new Set(x.map((g) => g.shape))], chk: it.checks.filter((c) => c.id === 'crossties').map((c) => c.code + ':' + c.status), el: it.el.crossTies || null, levels: it.res.info.stations.length }; }, rid);
  const none = await rcNow();
  ok(none.n === 0 && none.chk.join() === 'crossties-alt:fail', 'with none, five bars on a face are warned about', JSON.stringify(none));
  await cross.selectOption('auto');
  await page.waitForTimeout(1500);
  const auto = await rcNow();
  ok(auto.n > 0 && auto.n % auto.levels === 0 && auto.shapes.join() === 'CT' && auto.chk.join() === 'crossties-ok:ok' && auto.el?.mode === 'auto', 'where the code needs them: cross-ties (shape CT) at every tie level, and the check is met', JSON.stringify(auto));
  await shot('3-cross-ties-auto');
  await page.locator('#dc-rc-cross').selectOption('hand');
  await page.waitForTimeout(1200);
  const boxes = page.locator('[data-rc-cross="w"] input[type=checkbox]');
  ok(await boxes.count() === 3, 'chosen by hand: a box for each middle bar of a width face', String(await boxes.count()));
  const hand0 = await rcNow();
  await boxes.nth(0).check();
  await page.waitForTimeout(1200);
  const hand1 = await rcNow();
  ok(hand1.el?.mode === 'hand' && hand1.el.w.includes(1) && hand1.n === hand0.n + (hand0.el.w.includes(1) ? 0 : hand1.levels), 'ticking a bar adds its cross-tie at every tie level', JSON.stringify([hand0.el, hand1.el, hand0.n, hand1.n]));
  await shot('4-cross-ties-hand');
  const sched = await dc(() => (window.detailcraft.rcBuild.schedule?.rows || window.detailcraft.rcBuild.rows || []).filter((r) => r.shape === 'CT').length);
  ok(sched >= 1, 'the bending schedule has a CT row', String(sched));
  const saved = await dc((id) => JSON.parse(JSON.stringify(window.detailcraft.model.state)).rc.elements.find((e) => e.id === id).crossTies, rid);
  ok(saved && saved.mode === 'hand', 'the setting is in the model that is saved', JSON.stringify(saved));

  // ---- #132: the office title block
  await dc(() => document.querySelector('[data-app-settings]').showModal());
  await page.waitForTimeout(600);
  const set = async (name, value) => { const i = page.locator(`[data-app-settings] [name="${name}"]`); await i.evaluate((n, v) => { n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); }, value); };
  ok(await page.locator('[data-app-settings] [name="dcOfficeFirm"]').count() === 1 && await page.locator('[data-app-settings]').getByText('Your office', { exact: true }).count() >= 1, 'Settings has "Your office" with its boxes');
  await set('dcOfficeFirm', 'Example Steel Design'); await set('dcOfficeAddress1', '12 Mill Road'); await set('dcOfficeAddress2', 'Springfield'); await set('dcOfficeDrawn', 'QXZ');
  await page.waitForTimeout(600);
  await page.locator('[data-app-settings] [name="dcOfficeFirm"]').scrollIntoViewIfNeeded().catch(() => {});
  await shot('5-office-settings');
  const kept = await dc(() => ({ now: window.detailcraft.settings.office, stored: JSON.parse(localStorage.getItem('detailcraft.settings') || '{}').office }));
  ok(kept.now.length === 4 && kept.now.find((f) => f.key === 'firm')?.value === 'Example Steel Design' && JSON.stringify(kept.stored) === JSON.stringify(kept.now), 'the four fields are kept in this browser\'s settings', JSON.stringify(kept));
  await closeDialogs();
  for (const block of ['corner', 'side']) {
    await dc((b) => { const s = document.querySelector('[data-app-settings] [name="dcBlock"]'); s.value = b; s.dispatchEvent(new Event('change', { bubbles: true })); }, block);
    await page.waitForTimeout(500);
    const sheets = await dc(() => window.detailcraft.drawings().sheets.map((s) => s.items.filter((i) => i.k === 'text').map((i) => i.s)));
    ok(sheets.length > 0 && sheets.every((t) => t.includes('Example Steel Design') && t.some((x) => /12 Mill Road/.test(x)) && t.includes('QXZ')), block + ' title block: every drawing sheet prints the office, its address and drawn by', String(sheets.length));
    await dc(() => document.querySelector('[data-act="drawings"]').click());
    await page.waitForSelector('dialog[data-dwg][open]');
    await page.waitForTimeout(1500);
    await page.locator('[data-dwg-canvas]').screenshot({ path: `${OUT}/6-office-drawing-${block}.png` });
    await closeDialogs();
    await dc((id) => window.detailcraft.select({ kind: 'member', id: id.b }), ids);
    await page.waitForTimeout(500);
    await dc(() => window.detailcraft.act('shop'));
    await page.waitForSelector('dialog[data-shop][open]', { timeout: 10000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-shop-canvas]').screenshot({ path: `${OUT}/7-office-shop-${block}.png` });
    ok(await page.locator('dialog[data-shop][open]').count() === 1, block + ' title block: the Shop drawing window opens with the office set');
    await closeDialogs();
  }
  // the page reloaded: the boxes come back filled
  await ctx.addInitScript(() => { window.__keepSettings = true; });
  const stored = await dc(() => localStorage.getItem('detailcraft.settings'));
  await ctx.addInitScript((v) => { localStorage.setItem('detailcraft.settings', v); }, stored);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.detailcraft?.model && window.detailcraft.view, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const back = await dc(() => ({ office: window.detailcraft.settings.office.map((f) => f.key + '=' + f.value), box: document.querySelector('[data-app-settings] [name="dcOfficeFirm"]').value }));
  ok(back.office.includes('firm=Example Steel Design') && back.box === 'Example Steel Design', 'after a reload the office is still set and its box is filled', JSON.stringify(back));
} catch (e) {
  fail++; console.log('  FAIL (threw) ' + e.message.split('\n')[0]);
  await shot('error').catch(() => {});
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
console.log(`${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
