#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-acoustics-panels.mjs — MW.1079 in the real /lab page: acoustic panels per room, how each was rated and how it is mounted,
 * the check, Problems, the schedule and its CSV, keeping across a reload, and feet.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1079 --lab --timeout 600 -- tools/bimcraft-test/browser-acoustics-panels.mjs
 */
// gpu-with: fixtures/showcase
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOUSE = path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc'), OUT = path.join(ROOT, 'tmp/mw1079');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: false });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('pn-once')) { localStorage.setItem('bimcraft.model.units', 'm'); localStorage.removeItem('bimcraft.acoustics'); sessionStorage.setItem('pn-once', '1'); } } catch (e) { /* none */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const mid = async () => Number(/is ([\d.]+) s/.exec(await page.textContent('[data-eg49-mid]'))[1]);
const openModel = async () => { await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' }); await page.setInputFiles('[data-file]', HOUSE); await waitStatus(/^Opened /); await page.click('[data-eg49-details] summary'); await page.waitForSelector('[data-eg49-rooms] tbody tr'); };
const fill = async (k, v) => page.fill('[data-eg49-pn-f="' + k + '"]', String(v));
const addPanel = async (p) => {
  if (!(await page.isVisible('[data-eg49-pn-add]'))) await page.click('[data-eg49-panels] summary');
  await page.click('[data-eg49-pn-add]');
  await fill('name', p.name); await page.selectOption('[data-eg49-pn-f="surface"]', p.surface); await fill('area', p.area);
  if (p.alpha) for (let i = 0; i < 6; i++) await fill('a' + i, p.alpha[i]);
  await page.selectOption('[data-eg49-pn-f="rk"]', p.rk); if (p.rmm) await fill('rmm', p.rmm);
  await page.selectOption('[data-eg49-pn-f="bk"]', p.bk); if (p.bmm) await fill('bmm', p.bmm);
  await fill('source', p.source || '');
  await page.click('[data-eg49-pn-save]');
  await page.waitForTimeout(300);
  const er = await page.$('[data-eg49-pn-error]');
  if (er && (await er.textContent())) console.log('  editor error: ' + await er.textContent());
};
const probs = () => page.evaluate(() => (window.ccProblems?.store?.list ? window.ccProblems.store.list() : []).filter((p) => /acoustics\.panel/.test(p.code)).map((p) => ({ code: p.code, text: p.text || '' })));
const checkOf = (name) => page.textContent('[data-eg49-pn-row]:has(td:text-is("' + name + '")) [data-eg49-pn-check]');

try {
  await openModel();
  const rooms = await page.$$eval('[data-eg49-rooms] tbody tr', (r) => r.map((x) => x.getAttribute('data-eg49-row')));
  ok(rooms.length >= 2, rooms.length + ' rooms in the model');
  const sel = '[data-eg49-select]';
  const roomName = async () => (await page.$eval(sel + ' option:checked', (o) => o.textContent));
  console.log('== 1: a wall panel counted, rated and built over 50 mm');
  const r1 = await roomName(); const t0 = await mid();
  await addPanel({ name: 'Wall panel A', surface: 'wall', area: '6', alpha: [0.1, 0.3, 0.6, 0.8, 0.9, 0.9], rk: 'gap', rmm: '50', bk: 'gap', bmm: '50', source: 'report 12' });
  await page.waitForSelector('[data-eg49-pn-row]');
  const t1 = await mid();
  console.log('  log: room "' + r1 + '" mid reverberation without ' + t0 + ' s, with Wall panel A ' + t1 + ' s');
  ok(t1 < t0, 'the room\'s reverberation time drops: ' + t0 + ' → ' + t1 + ' s');
  ok(/Same/.test(await checkOf('Wall panel A')), 'the check reads Same (a word with an icon): ' + await checkOf('Wall panel A'));
  console.log('== 2: a raft rated hung 200 mm, built straight on');
  await addPanel({ name: 'Ceiling raft B', surface: 'ceiling', area: '4', alpha: [0.3, 0.5, 0.7, 0.8, 0.8, 0.8], rk: 'hung', rmm: '200', bk: 'direct', source: 'report 9' });
  await page.waitForSelector('[data-eg49-pn-row]:has(td:text-is("Ceiling raft B"))');
  ok(/Differs/.test(await checkOf('Ceiling raft B')), 'the check reads Differs');
  let pl = await probs();
  ok(pl.some((p) => p.code === 'acoustics.panel.mounting' && p.text.includes('Ceiling raft B') && p.text.includes(r1.split(' · ').pop())), 'Problems names the room and the panel: ' + (pl[0]?.text || '(none)'));
  await page.click('[data-eg49-pn-edit]:near(:text("Ceiling raft B"))').catch(async () => { await page.click('[data-eg49-pn-row]:has(td:text-is("Ceiling raft B")) [data-eg49-pn-edit]'); });
  await page.selectOption('[data-eg49-pn-f="bk"]', 'hung'); await fill('bmm', '210'); await page.click('[data-eg49-pn-save]');
  await page.waitForFunction(() => /Same/.test(document.querySelector('[data-eg49-pn-row]:nth-child(2) [data-eg49-pn-check]')?.textContent || ''));
  ok(/Same/.test(await checkOf('Ceiling raft B')), 'built hung 210 mm: the check reads Same');
  pl = await probs();
  ok(!pl.some((p) => p.code === 'acoustics.panel.mounting'), 'the problem is gone');
  console.log('== 3: a rating that does not say how it was mounted');
  await addPanel({ name: 'Mystery', surface: 'wall', area: '1', alpha: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2], rk: 'unknown', bk: 'direct' });
  await page.waitForSelector('[data-eg49-pn-row]:has(td:text-is("Mystery"))');
  ok(/Not stated/.test(await checkOf('Mystery')), 'the check reads Not stated');
  pl = await probs();
  ok(pl.some((p) => p.code === 'acoustics.panel.unknown' && /not stated, so they could not be checked: 1\./.test(p.text)), 'the count line says one: ' + pl.map((p) => p.text).join(' | '));
  console.log('== 4: the schedule across two rooms, and its CSV');
  await page.selectOption(sel, rooms[1]);
  await page.waitForSelector('[data-eg49-panels]');
  await addPanel({ name: '=x', surface: 'wall', area: '2', alpha: [0.2, 0.4, 0.6, 0.6, 0.6, 0.6], rk: 'direct', bk: 'direct', source: 'a, "quoted"' });
  await page.waitForSelector('[data-eg49-pn-row]:has(td:text-is("=x"))');
  const sched = await page.$$eval('[data-eg49-pn-sched] tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)));
  ok(sched.length === 4, 'the schedule has the four panels of both rooms: ' + sched.map((r) => r[1] + '/' + r[2]).join(', '));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-eg49-pn-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(/-acoustic-panels\.csv$/.test(dl.suggestedFilename()), 'the file is named ' + dl.suggestedFilename());
  const lines = csv.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
  ok(csv.charCodeAt(0) === 0xFEFF && lines.length === 5, 'byte order mark, CRLF, header and four rows');
  ok(csv.includes(",'=x,") && csv.includes('"a, ""quoted"""'), 'the =x cell starts with an apostrophe; a comma and quotes are escaped');
  ok(['Wall panel A', 'Ceiling raft B', 'Mystery'].every((n) => csv.includes(n)), 'every panel is in the file');
  console.log('== 5: reload keeps the panels; removing one restores the time');
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', HOUSE); await waitStatus(/^Opened /);
  await page.click('[data-eg49-details] summary'); await page.waitForSelector('[data-eg49-rooms] tbody tr');
  ok((await page.$$('[data-eg49-pn-sched] tbody tr')).length === 4, 'after a reload the schedule still lists four panels');
  await page.selectOption(sel, rooms[0]);
  const tR = await mid(); ok(Math.abs(tR - t1) < 0.006 || tR < t0, 'room 1 time after reload is with the panels: ' + tR + ' s');
  for (const n of ['Mystery', 'Ceiling raft B', 'Wall panel A']) { await page.click('[data-eg49-pn-row]:has(td:text-is("' + n + '")) [data-eg49-pn-remove]'); await page.waitForTimeout(150); }
  const tBack = await mid();
  ok(Math.abs(tBack - t0) < 0.006, 'all panels removed: the time is back to the earlier number: ' + t0 + ' → ' + tBack + ' s');
  console.log('== 6: feet');
  await addPanel({ name: 'Foot panel', surface: 'wall', area: '10', alpha: [0.2, 0.4, 0.6, 0.6, 0.6, 0.6], rk: 'gap', rmm: '2', bk: 'gap', bmm: '2' });
  await page.waitForSelector('[data-eg49-pn-row]:has(td:text-is("Foot panel"))');
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'ftin'); window.dispatchEvent(new Event('bimcraft-units')); });
  await page.waitForSelector('[data-eg49-pn-row]');
  const rowText = await page.textContent('[data-eg49-pn-row]:has(td:text-is("Foot panel"))');
  ok(/107\.6 ft²/.test(rowText), 'the 10 m² area shows in square feet: ' + rowText.replace(/\s+/g, ' '));
  ok(/0\.1 in/.test(rowText), 'the 2 mm mounting distance shows in inches: ' + rowText.replace(/\s+/g, ' '));
  console.log('== 7: keyboard and words');
  await page.click('[data-eg49-pn-row]:has(td:text-is("Foot panel")) [data-eg49-pn-remove]');
  await page.focus('[data-eg49-pn-add]'); await page.keyboard.press('Enter');
  ok(await page.isVisible('[data-eg49-pn-editor]'), 'Add panel opens the editor from the keyboard');
  await page.focus('[data-eg49-pn-f="name"]'); await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement?.getAttribute('data-eg49-pn-f') === 'surface'), 'Tab moves to the next field');
  await page.screenshot({ path: path.join(OUT, 'panels.png') });
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await page.screenshot({ path: path.join(OUT, 'fail.png') }).catch(() => {}); console.log((await page.evaluate(() => document.querySelector('[data-eg49]')?.innerText.slice(0, 1500)).catch(() => '')) ); }
await browser.close();
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
console.log(`\nbrowser-acoustics-panels: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
