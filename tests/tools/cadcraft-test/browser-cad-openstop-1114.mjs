#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-openstop-1114.mjs — MW.1114 in the real page (/lab/cadcraft): a big DXF opens behind the shared working card (title, size,
 * stage line, bar), Stop (button, then Esc in a second run) while it reads leaves the drawing as it was (same tabs, the line, not marked
 * changed, one command line message), and the same file then opens in full. The drawing (400,000 lines as DXF text) is made here.
 *   tools/gpu-remote/run.sh --session mw1114 --lab --timeout 600 -- tools/cadcraft-test/browser-cad-openstop-1114.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp', { recursive: true });
const N = 400000;
const parts = ['0\nSECTION\n2\nENTITIES\n'];
for (let i = 0; i < N; i++) parts.push(`0\nLINE\n8\n0\n10\n${i % 500}\n20\n${Math.floor(i / 500)}\n30\n0\n11\n${(i % 500) + 0.5}\n21\n${Math.floor(i / 500) + 0.5}\n31\n0\n`);
parts.push('0\nENDSEC\n0\nEOF\n');
const BIG = Buffer.from(parts.join(''));

const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|ERR_|Failed to load resource/.test(m.text())) problems.push(m.text()); });
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  console.log('machine: ' + await machine(page));
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
  const history = () => page.evaluate(() => document.querySelector('.cc-history')?.textContent || '');
  const state = () => page.evaluate(() => ({ n: window.cadcraft.doc.count(), dirty: !!window.cadcraft.doc.dirty, tabs: document.querySelectorAll('.cc-doctab-wrap').length, name: window.cadcraft.doc.meta.name, source: window.cadcraft.doc.meta.source || '' }));
  const card = () => page.evaluate(() => {
    const s = document.querySelector('#shell-busy-stack'); if (!s || !s.firstElementChild) return null;
    const c = s.firstElementChild, bar = c.querySelector('[role=progressbar]');
    return { text: c.textContent.replace(/\s+/g, ' ').trim(), now: bar?.getAttribute('aria-valuenow'), stop: !!c.querySelector('[data-shell-busy-stop]:not([hidden])'), rect: (() => { const b = c.querySelector('[data-shell-busy-stop]'); const r = b && b.getBoundingClientRect(); return r && r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })(), stage: c.querySelector('.shell-busy-stage')?.textContent || '' };
  });
  const cover = () => page.evaluate(() => { const b = document.querySelector('[data-busy]'); return !!b && !b.hidden; });

  // the drawing we have: one line
  await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('100,100'); await typeCmd('');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const before = await state();
  ok(before.n === 1 && before.dirty && before.tabs === 0, 'a small drawing with one line, marked changed', JSON.stringify(before));
  const file = { name: 'big-1114.dxf', mimeType: 'application/octet-stream', buffer: BIG };

  // watch the card: stages, size, bar
  async function watchCard(stopWith) {
    const stages = new Set(); let sawCover = false, sized = false, maxBar = -1;
    await page.setInputFiles('[data-file]', file);
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      const c = await card();
      if (c) {
        if (c.stage) stages.add(c.stage);
        console.log('   card +' + (Date.now() - t0) + ' ms: ' + c.stage + ' bar ' + c.now + ' stop ' + c.stop + (c.rect ? ' rect' : ' norect'));
        sized = sized || /MB/.test(c.text);
        if (c.now != null && c.now !== '') maxBar = Math.max(maxBar, +c.now);
        if (await cover()) sawCover = true;
        if (stopWith && /Reading the drawing/.test(c.stage) && c.stop && c.rect && maxBar > 0 && maxBar < 100) {
          if (stopWith === 'button') await page.mouse.click(c.rect.x, c.rect.y); else await page.keyboard.press('Escape');
          return { stages: [...stages], sawCover, sized, maxBar, stopped: true, card: c };
        }
      } else if (stages.size) return { stages: [...stages], sawCover, sized, maxBar, stopped: false };
      await page.waitForTimeout(40);
    }
    return { stages: [...stages], sawCover, sized, maxBar, stopped: false, timeout: true };
  }

  for (const how of ['button', 'esc']) {
    console.log('== Stop by ' + how);
    const h0 = (await history()).length;
    const r = await watchCard(how);
    ok(r.stopped, 'the card showed Reading the drawing with a bar part way and a Stop; pressed ' + how, JSON.stringify(r));
    ok(/Opening big-1114\.dxf/.test(r.card?.text || '') && r.sized, 'the card says Opening <file> and the size', r.card?.text);
    ok(r.stages.some((s) => /Reading the file/.test(s)) || r.stages.some((s) => /Reading the drawing/.test(s)), 'stages seen: ' + r.stages.join(' | '));
    ok(!r.sawCover, 'the app\'s own cover was not up over the card');
    await page.waitForTimeout(1500);
    ok((await card()) === null, 'the card is gone');
    const now = await state(), tail = (await history()).slice(h0);
    ok(now.tabs === before.tabs && now.n === 1 && now.name === before.name && now.dirty === before.dirty && !now.source, 'same tabs, the line is there, still marked changed as before, no file source', JSON.stringify(now));
    ok(/Opening big-1114\.dxf was stopped/.test(tail) && !/Could not open/.test(tail), 'the command line says the open was stopped, no failure line', tail.slice(-300));
    ok(await page.evaluate(() => !document.querySelector('[data-busy]') || document.querySelector('[data-busy]').hidden), 'no cover left up');
  }
  console.log('== a full open of the same file');
  const h1 = (await history()).length;
  const full = await watchCard(null);
  ok(full.stages.some((s) => /Reading the drawing/.test(s)), 'stages seen: ' + full.stages.join(' | '));
  await page.waitForFunction((n) => window.cadcraft.doc.count() >= n, N, { timeout: 120000 }).catch(() => {});
  const fin = await state();
  ok(fin.n === N && fin.tabs === 2 && fin.source === 'big-1114.dxf', 'it opened as it always did: ' + N + ' objects in its own tab', JSON.stringify(fin));
  ok(/Opened big-1114\.dxf: 400,000 objects/.test((await history()).slice(h1)), 'the done line');
  await page.screenshot({ path: 'tmp/1114-open.png' });
  // the tab with the small drawing still holds its line
  await page.click('.cc-doctab-wrap:first-child .cc-doctab');
  await page.waitForTimeout(800);
  const first = await state();
  ok(first.n === 1 && first.dirty, 'the first tab still has its one line', JSON.stringify(first));
} catch (err) { fail++; console.log('  FAIL threw: ' + (err.stack || err)); console.log('history tail: ' + (await page.evaluate(() => document.querySelector('.cc-history')?.textContent || '').catch(() => '')).slice(-500)); }
ok(problems.length === 0, 'no page errors', problems.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
