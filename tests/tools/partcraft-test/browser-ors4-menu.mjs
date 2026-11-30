#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-menu.mjs — 0.12 ORS4 menu order, lane menu (log docs/0.12-sessions/ors4-menu.md), headless Chromium on /lab/partcraft.
 * Every built-in layout and both menu styles: File is the first group, then Edit and View; only the active workspace's groups (plus
 * File, Edit, View, Workspace) are drawn and they swap with the workspace; a person's saved toolbar order, My tools and own layout stay.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-menu.mjs [--width 1440]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-menu/test');
const wi = process.argv.indexOf('--width');
const width = wi > 0 ? Number(process.argv[wi + 1]) : 1850;
const h = await startHarness({ ...a, width, exact: false });
const { page, ok } = h;
const COMMON = ['File', 'Edit', 'View', 'Workspace'];
const OWN = {
  design: ['Sketch', 'Features', 'Drawing', 'Assembly'], form: ['Create', 'Modify', 'Finish'], simulation: ['Study'], generative: ['Goals'],
  manufacture: ['Operations', 'Program'], script: ['Script'], illustrate: ['Manual', 'Views', 'Show', 'Out'], render: ['Render'],
};
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

async function load(layout, store = {}) {
  await page.evaluate(([l, s]) => { sessionStorage.setItem('menu-test', JSON.stringify([l, s])); }, [layout, store]);
  await page.waitForTimeout(1200);   // the site answers 429 when hit too fast
  await h.open();
  if (layout !== 'standard') await page.waitForSelector('[data-ws-blk]', { timeout: 20000 });
  await page.waitForTimeout(1800);
}
await h.ctx.addInitScript(() => {
  try {
    const v = sessionStorage.getItem('menu-test'); if (!v) return;
    const [l, s] = JSON.parse(v);
    if (sessionStorage.getItem('menu-test-done') === v) return;
    sessionStorage.setItem('menu-test-done', v);
    for (const k of ['cc-app-settings:partcraft', 'cc-ws-mytools:partcraft', 'partcraft.input']) localStorage.removeItem(k);
    if (l === 'standard') localStorage.removeItem('cc-workspace'); else localStorage.setItem('cc-workspace', l);
    for (const [k, val] of Object.entries(s)) localStorage.setItem(k, val);
  } catch { /* no storage */ }
});
async function toWorkspace(w) {
  await page.evaluate((id) => { const s = document.querySelector('[data-workspace]'); if (s.value !== id) { s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); } }, w);
  await page.waitForFunction((id) => window.partcraft.workspace === id, w);
  await page.waitForTimeout(1100);
}
/** What is drawn: group names in order. A tool-row group folded under "…" is still listed (it is the layout's, reachable there). */
const drawn = () => page.evaluate(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const tb = document.querySelector('.pc-tools');
  return {
    classic: vis(tb) ? [...tb.querySelectorAll(':scope > [role=group]')].filter(vis).map((g) => g.querySelector('.pc-tool-label')?.textContent.trim() || '') : null,
    rows: [...document.querySelectorAll('.tr-row')].map((r) => [...r.querySelectorAll(':scope > .tr-group')].map((g) => g.getAttribute('aria-label'))),
    folded: [...document.querySelectorAll('.tr-row > .tr-group')].filter((g) => !vis(g)).map((g) => g.getAttribute('aria-label')),
    toolbox: [...document.querySelectorAll('[data-tbx-group]')].filter((g) => g.dataset.tbxGroup !== 'mine').map((g) => g.querySelector('summary, .tbx-group-title')?.textContent.trim()),
    sets: [...document.querySelectorAll('[data-vw-set]')].map((b) => b.title),
    cut: [...document.querySelectorAll('.tr-row > .tr-group')].filter((g) => vis(g) && g.getBoundingClientRect().right > innerWidth + 1).map((g) => g.getAttribute('aria-label')),
  };
});
// `cut` is judged for the first four only: Settings › Toolbar rows on Auto may put the rows on one scrolling line, the rest off to the right.
/** Waits (up to 8 s) for the bars to show a workspace's groups after a switch; returns what is drawn then, right or not. */
async function settled(pick, w) {
  const want = JSON.stringify([...COMMON, ...(OWN[w] || [])]); let d, t0 = Date.now();
  while (true) { d = await drawn(); if (JSON.stringify(pick(d)) === want || Date.now() - t0 > 8000) break; await page.waitForTimeout(250); }
  if (Date.now() - t0 > 1000) console.log(`  note: ${w} took ${Date.now() - t0} ms more to redraw`);
  return d;
}
/** The groups of a list against what a workspace should show, in order (sets and groups with no listed command may be absent). */
function judge(name, got, w) {
  const want = [...COMMON, ...(OWN[w] || [])];
  ok(same(got, want), `${name}, ${w}: ${got.join(', ')}`);
}

try {
  console.log('\n== classic toolbar, ' + width + ' px');
  await load('standard');
  for (const w of Object.keys(OWN)) {
    await toWorkspace(w);
    const d = await drawn();
    const head = d.classic.slice(0, 4);
    ok(same(head, COMMON), `classic, ${w}: starts ${head.join(', ')}`);
    const rest = d.classic.slice(4);
    const allowed = w === 'design' ? OWN.design : OWN[w];
    ok(rest.length > 0 && rest.every((g) => allowed.includes(g) || (w !== 'design' && !OWN.design.includes(g))), `classic, ${w}: then ${rest.join(', ')}`);
  }
  await toWorkspace('design');
  await h.shot(`classic-design-${width}`);
  for (const sel of ['[data-edit-menu]', '[data-views-menu]']) {
    await page.click(`${sel} > summary`);
    const r = await page.$eval(`${sel} .pc-menu-list`, (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; });
    ok(r[0] >= 0 && r[1] <= width, `the ${sel} menu opens inside the window (${r.join(' to ')} px)`);
    await page.click(`${sel} > summary`);
  }

  console.log('\n== tool rows');
  for (const layout of ['pro-cad2', 'pro-cad3', 'pro-cad4', 'duncan', 'sketch', 'rhino']) {
    await load(layout);
    for (const w of Object.keys(OWN)) {
      await toWorkspace(w);
      const d = await settled((x) => x.rows.flat(), w);
      judge(layout + ' rows', d.rows.flat(), w);
      ok(same(d.rows[0], COMMON) && !d.folded.some((g) => COMMON.includes(g)) && !d.cut.some((g) => COMMON.includes(g)), `${layout}, ${w}: row 1 is File, Edit, View, Workspace, none folded or cut${d.folded.length ? ' (under …: ' + d.folded.join(', ') + ')' : ''}`);
      if (layout === 'pro-cad3') judge(layout + ' toolbox', d.toolbox, w);
    }
    await toWorkspace('design');
    await h.shot(`${layout}-design-${width}`);
    // the switcher in the rows really switches
    await page.click('.tr-toolrows [data-ws-command="ws.manufacture"]');
    await page.waitForFunction(() => window.partcraft.workspace === 'manufacture', null, { timeout: 10000 });
    await page.waitForTimeout(900);
    judge(layout + ' rows after the Manufacture button', (await settled((x) => x.rows.flat(), 'manufacture')).rows.flat(), 'manufacture');
  }

  console.log('\n== toolbox column and vector tool sets');
  await load('toolbox');
  for (const w of Object.keys(OWN)) { await toWorkspace(w); judge('toolbox column', (await settled((x) => x.toolbox, w)).toolbox, w); }
  await load('vector');
  for (const w of Object.keys(OWN)) { await toWorkspace(w); judge('vector tool sets', (await settled((x) => x.sets, w)).sets, w); }
  ok(/Workspace$/.test(await page.textContent('[data-vw-pal="sets"] .vw-pal-head')), 'vector: the Workspace set is still the one that opens first');

  console.log('\n== ribbon layouts and the feature menu style');
  for (const layout of ['docked', 'autorev', 'pro-cad1', 'drafting']) {
    await load(layout);
    const first = await page.evaluate(() => { const r = document.querySelector('[data-ws-blk="ribbon"]'); return [...r.querySelectorAll('button')].filter((b) => b.getClientRects().length)[0] && [...r.querySelectorAll('button')].filter((b) => b.getClientRects().length && b.textContent.trim())[0].textContent.trim(); });
    ok(first === 'File', `${layout}: the ribbon starts with File (${first})`);
    for (const [w, panel] of [['simulation', 'Simulation'], ['manufacture', 'Manufacture'], ['generative', 'Generative']]) {
      await toWorkspace(w);
      const pre = { simulation: 'sim.', manufacture: 'cam.', generative: 'gen.' };
      const right = (text) => text.some((c) => c.startsWith(pre[w])) && Object.entries(pre).every(([k, p]) => k === w || !text.some((c) => c.startsWith(p))) && text.includes('ws.design');
      let text; const t0 = Date.now();
      for (;;) {   // up to 8 s for the ribbon to be drawn again
        text = await page.evaluate(() => [...document.querySelectorAll('.ws-group-tools [data-ws-command]')].filter((b) => b.getClientRects().length).map((b) => b.dataset.wsCommand));
        if (right(text) || Date.now() - t0 > 8000) break;
        await page.waitForTimeout(300);
      }
      if (Date.now() - t0 > 1000) console.log(`  note: ${layout} ${w} took ${Date.now() - t0} ms more to redraw`);
      ok(right(text), `${layout}, ${w}: the ribbon shows the switcher and the ${panel} tools only${right(text) ? '' : ' (' + text.join(' ') + ')'}`);
    }
    await toWorkspace('design');
  }
  await load('standard', { 'partcraft.input': JSON.stringify({ style: 'feature', custom: [], tab: 0 }) });
  const feat = await page.evaluate(() => { const f = document.querySelector('.cc-in-file'), t = [...document.querySelectorAll('.cc-in-tabs > *')].filter((x) => x.getClientRects().length); const x = (e) => (e.querySelector('button, summary') || e).getBoundingClientRect().left; return f && t.length ? [Math.round(x(f)), Math.round(t[0].getBoundingClientRect().left), t[0].textContent.trim()] : null; });
  ok(!!feat && feat[0] < feat[1], 'the feature menu style (classic layout): File stands left of every tab ' + JSON.stringify(feat));

  console.log('\n== a saved arrangement stays');
  const saved = ['g:Workspace', 'g:File', 'g:Sketch', 'g:Features', 'g:Drawing', 'g:Assembly', 'g:Edit', 'g:View'];   // arranged before this change
  await load('standard', { 'cc-app-settings:partcraft': JSON.stringify({ order: { groups: saved, rows: {} } }) });
  const d = await drawn();
  ok(same(d.classic, saved.map((k) => k.slice(2))), 'an order saved before is the order shown: ' + d.classic.join(', '));
  const mine = JSON.stringify(['tbx:cam.face', 'tbx:file.save']);
  await load('toolbox', { 'cc-ws-mytools:partcraft': mine });
  const m = await page.$$eval('[data-mine-ref]', (b) => b.map((x) => x.dataset.mineRef));
  ok(m.includes('tbx:cam.face') && m.includes('tbx:file.save'), 'My tools keeps a Manufacture tool while in Design: ' + m.join(', '));
  ok(await page.evaluate(() => localStorage.getItem('cc-ws-mytools:partcraft')) === mine, 'the stored list is untouched');

  const bad = h.problems.filter((p) => !/429|Failed to load resource/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 5).join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
