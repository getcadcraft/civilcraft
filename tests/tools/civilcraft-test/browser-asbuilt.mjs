#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asbuilt.mjs: the As-built check against /lab/civilcraft (the dev build): alignment, design surface and drainage,
 * the marks on the plan, CSV and PDF.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw866 --lab --timeout 900 -- tools/civilcraft-test/browser-asbuilt.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-asbuilt');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 900) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];

const eg = [];
for (let x = 900, n = 1000; x <= 1400; x += 100) for (let y = 4750; y <= 5150; y += 100) eg.push([String(n++), x, y, 100, 'GRD']);
const shots = [
  ['1', 1050, 5000, 101.02, 'RD'], ['2', 1100, 4999.7, 102, 'RD'], ['3', 1150, 5000.05, 103.2, 'RD'], ['4', 1210, 5000, 104, 'RD'],
  ['11', 1030, 4825, 102.01, 'SF'], ['12', 1070, 4825, 102.4, 'SF'], ['13', 1350, 4900, 100, 'SF'],
  ['21', 1001, 5060, 99.99, 'DR'], ['22', 1099, 5060, 99.31, 'DR'], ['23', 1101, 5060, 98.89, 'DR'], ['24', 1199, 5060, 99, 'DR'], ['25', 1201, 5060, 97.79, 'DR'],
];
const group = (id, name, code) => ({ id, name, show: true, rules: { code, source: 'any' }, include: [], exclude: [] });
const PROJECT = {
  format: 'civilcraft-project', version: 1, name: 'asbuilt', units: 'ft', seq: 900, points: [...eg, ...shots],
  pointGroups: [group('pg1', 'Road shots', 'RD'), group('pg2', 'Pad shots', 'SF'), group('pg3', 'Drain shots', 'DR')],
  alignments: [{ id: 'a1', name: 'Road', start: 0, pis: [{ x: 1000, y: 5000 }, { x: 1200, y: 5000 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 200, z: 104, L: 0 }] }],
  pads: [{ id: 'd1', name: 'Pad', pts: [{ x: 1000, y: 4800 }, { x: 1100, y: 4800 }, { x: 1100, y: 4850 }, { x: 1000, y: 4850 }], z: 102, cut: 2, fill: 3 }],
  network: { name: 'Storm', type: 'storm', rules: { minSlope: 0.005, minCover: 2, minDrop: 0.1 },
    structures: [1000, 1100, 1200, 1300].map((x, i) => ({ id: 'st' + i, name: 'MH' + (i + 1), x, y: 5060, rim: 105, sumpDepth: 0, dia: 48 })),
    pipes: [['P1', 0, 1, 100, 99], ['P2', 1, 2, 98.9, 97.9], ['P3', 2, 3, 97.8, 96.8]].map(([name, a, b, invUp, invDn], i) => ({ id: 'pp' + i, name, from: 'st' + a, to: 'st' + b, dia: 12, invUp, invDn })) },
};

try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const download = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click(sel)]); return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) }; };
  /** Reddish pixels within 14 px of a plan point. */
  const red = (x, y) => E(([x, y]) => {
    const p = window.civilcraft.toScreen(x, y), cv = [...document.querySelectorAll('[data-plan] canvas')], r = cv[cv.length - 1].getBoundingClientRect();
    let n = 0;
    for (const c of cv) { const k = c.width / r.width, S = Math.round(28 * k), d = c.getContext('2d').getImageData(Math.round((p.x - r.left) * k - S / 2), Math.round((p.y - r.top) * k - S / 2), S, S).data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 100 && d[i] > 130 && d[i + 1] < 90 && d[i + 2] < 90) n++; }
    return n;
  }, [x, y]);
  const dlg = '[data-ab-dialog][open]';
  const read = (attr = 'data-ab-table') => E((attr) => [...document.querySelectorAll('[data-ab-dialog] [' + attr + '] tbody tr')].map((tr) => ({ status: tr.dataset.abStatus, c: [...tr.cells].map((c) => c.textContent) })), attr);
  const sum = () => page.textContent(dlg + ' [data-ab-sum]');
  const close = async () => { await page.click(dlg + ' .cv-x'); await wait(); };

  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  await wait(800);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'asbuilt.civilcraft.json'); }, JSON.stringify(PROJECT));
  await wait(1200);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  await E(() => window.civilcraft.command('fit')); await wait(900);
  const redBefore = { p3: await red(1150, 5000.05), p1: await red(1050, 5000) };

  console.log('\n1. alignment and profile, from the alignment\'s Properties');
  await page.locator('.cv-plainlist button', { hasText: 'Road' }).first().click(); await wait(600);
  await page.click('[data-ab-open]'); await page.waitForSelector(dlg);
  await page.selectOption('#cv-ab-group', 'pg1'); await wait();
  let rows = await read();
  const byN = (list, n) => list.find((r) => r.c[0] === n);
  ok((await sum()) === '4 points: 1 passed, 2 failed, 1 not checked.', 'counts', await sum());
  ok(byN(rows, '1')?.status === 'pass' && byN(rows, '1').c[1] === '0+50.00' && byN(rows, '1').c[5] === '+0.02', 'point 1: 0+50, +0.02, pass', byN(rows, '1'));
  ok(byN(rows, '2')?.c[2] === '0.30 R' && byN(rows, '2').c[6] === 'Fail: off line', 'point 2: 0.30 R, off line', byN(rows, '2'));
  ok(byN(rows, '3')?.c[5] === '+0.20' && byN(rows, '3').c[6] === 'Fail: level', 'point 3: +0.20, level', byN(rows, '3'));
  ok(byN(rows, '4')?.status === 'none' && byN(rows, '4').c[6].includes('beyond the ends'), 'point 4: beyond the ends', byN(rows, '4'));
  const body = await page.textContent(dlg);
  ok(body.includes('+ is higher than design') && body.includes('does not certify'), 'the signs and the disclaimer are in the window');
  await shot('01-alignment');
  await page.fill('#cv-ab-tolV', '0.5'); await wait();
  ok((await sum()) === '4 points: 2 passed, 1 failed, 1 not checked.', 'a looser level tolerance passes point 3', await sum());
  await page.fill('#cv-ab-tolV', 'x'); await wait();
  ok((await page.textContent(dlg + ' .cv-report.is-error')).includes('Level tolerance') && (await page.isDisabled(dlg + ' [data-ab-csv]')), 'a tolerance that is not a number is refused');
  await page.fill('#cv-ab-tolV', '0.05'); await wait();
  const csv = await download(dlg + ' [data-ab-csv]');
  const text = csv.bytes.toString('utf8');
  ok(/as-built\.csv$/.test(csv.name) && text.includes('2,1+00.00,0.30 R,102.00,102.00,0.00,Fail: off line'), 'CSV saved with the rows', [csv.name, text.slice(0, 500)]);
  const pdf = await download(dlg + ' [data-ab-pdf]');
  ok(pdf.bytes.subarray(0, 5).toString() === '%PDF-' && pdf.bytes.length > 1500, 'PDF saved', [pdf.name, pdf.bytes.length]);
  fs.writeFileSync(path.join(SHOTS, 'alignment.pdf'), pdf.bytes);
  await close();
  const marked = { p3: await red(1150, 5000.05), p1: await red(1050, 5000) };
  ok(marked.p3 > redBefore.p3 + 20, 'failed point 3 is marked on the plan after the window closes', { redBefore, marked });
  await shot('02-marks');
  await page.click('[data-ab-open]'); await page.waitForSelector(dlg); await wait();
  await page.click(dlg + ' [data-ab-clear]'); await wait(); await close();
  ok((await red(1150, 5000.05)) < marked.p3 - 20, 'Clear marks takes the mark away', { now: await red(1150, 5000.05), marked });

  console.log('\n2. design surface, from the command');
  await E(() => window.civilcraft.command('asbuilt')); await page.waitForSelector(dlg);
  await page.selectOption('#cv-ab-kind', 'surface'); await page.selectOption('#cv-ab-surf', 'graded'); await page.selectOption('#cv-ab-group', 'pg2'); await wait();
  rows = await read();
  ok(byN(rows, '11')?.status === 'pass' && byN(rows, '11').c[5] === '+0.01', 'point 11 on the pad: +0.01, pass', byN(rows, '11'));
  ok(byN(rows, '12')?.status === 'fail' && byN(rows, '12').c[5] === '+0.40', 'point 12: +0.40, fail', byN(rows, '12'));
  ok(byN(rows, '13')?.status === 'none' && byN(rows, '13').c[6].includes('off the surface'), 'point 13: off the surface', byN(rows, '13'));
  await shot('03-surface');
  await close();

  console.log('\n3. drainage, from the pipe network');
  await E(() => window.civilcraft.command('select-none')); await wait(500);
  if (await page.$('[data-ab-open-net]')) { await page.click('[data-ab-open-net]'); ok(true, 'the button under the pipe network'); }
  else { ok(false, 'the button under the pipe network'); await E(() => window.civilcraft.command('asbuilt')); }
  await page.waitForSelector(dlg);
  await page.selectOption('#cv-ab-group', 'pg3'); await wait();
  rows = await read();
  const falls = await read('data-ab-falls');
  ok(byN(rows, '22')?.c[6] === '+0.30' && byN(rows, '22').status === 'fail', 'shot 22: 0.30 high', byN(rows, '22'));
  ok(byN(falls, 'P1')?.status === 'fail' && byN(falls, 'P1').c[5] === '-0.30', 'P1 falls 0.30 short', byN(falls, 'P1'));
  ok(byN(falls, 'P2')?.c[6] === 'Fail: reverse fall' && byN(falls, 'P2').c[4] === '-0.11', 'P2: reverse fall', byN(falls, 'P2'));
  ok(byN(falls, 'P3')?.c[6].includes('no shot at the lower end'), 'P3: no shot at the lower end', byN(falls, 'P3'));
  await shot('04-drain');
  await E(() => document.querySelector('[data-ab-falls]').scrollIntoView({ block: 'center' })); await wait(); await shot('05-falls');
  const dcsv = (await download(dlg + ' [data-ab-csv]')).bytes.toString('utf8');
  ok(dcsv.includes('Fail: reverse fall') && !/compl(y|ies|iant)/i.test(dcsv), 'drainage CSV');
  const dpdf = await download(dlg + ' [data-ab-pdf]');
  ok(dpdf.bytes.subarray(0, 5).toString() === '%PDF-', 'drainage PDF');
  fs.writeFileSync(path.join(SHOTS, 'drain.pdf'), dpdf.bytes);
  await close();
  await shot('06-drain-marks');

  console.log('\n3b. a metre project: metre defaults and labels');
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'asbuilt-m.civilcraft.json'); }, JSON.stringify({ ...PROJECT, name: 'asbuilt-m', units: 'm' }));
  await wait(1200);
  await E(() => window.civilcraft.command('asbuilt')); await page.waitForSelector(dlg);
  await page.selectOption('#cv-ab-kind', 'string'); await page.selectOption('#cv-ab-group', 'pg1'); await wait();
  const vals = [await page.inputValue('#cv-ab-tolH'), await page.inputValue('#cv-ab-tolV'), await page.inputValue('#cv-ab-reach')];
  ok(vals.join() === '0.025,0.015,15', 'metre default tolerances and reach, not the feet ones typed before', vals);
  ok((await page.textContent(dlg)).includes('(m)') && !(await page.textContent(dlg + ' [data-ab-tols="string"]')).includes('(ft)'), 'tolerances are labelled in metres');
  rows = await read();
  ok(byN(rows, '1')?.status === 'fail' && byN(rows, '1').c[5] === '+0.020' && byN(rows, '1').c[6] === 'Fail: level', 'point 1: 0.02 m high fails the 0.015 m tolerance', byN(rows, '1'));
  const mcsv = (await download(dlg + ' [data-ab-csv]')).bytes.toString('utf8');
  ok(/\bm\b/.test(mcsv.split('\n').slice(0, 6).join(' ')) && !/\bft\b/.test(mcsv), 'metre CSV says metres', mcsv.slice(0, 300));
  await shot('07-metres');
  await close();

  console.log('\n4. menu and help');
  ok((await E(() => document.querySelectorAll('[data-cmd="asbuilt"]').length)) > 0, 'As-built check is in the menus');
  ok((await E(async () => { const s = document.querySelector('script[type=importmap]')?.textContent || ''; return s.includes('asbuilt'); })) !== undefined, 'page read');
  const mine = problems.filter((p) => /asbuilt|ab\./i.test(p));
  ok(!problems.some((p) => p.startsWith('pageerror')) && !mine.length, 'no page errors', problems.slice(0, 8));
  if (problems.length) console.log('console: ' + JSON.stringify(problems.slice(0, 8)));
} catch (e) {
  ok(false, 'run stopped: ' + e.message);
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
