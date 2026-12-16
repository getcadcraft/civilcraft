#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-point-markers.mjs: the marker a point group's survey points are drawn with, against /lab/civilcraft (the dev build).
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw862 --lab --timeout 900 -- tools/civilcraft-test/browser-point-markers.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-point-markers');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 350) => page.waitForTimeout(ms);
  const boot = async () => {
    await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
    await wait(800);
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
    await page.waitForFunction(() => window.civilcraft?.project);
  };
  const loadText = async (text) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'markers.civilcraft.json'); }, text);
    await wait(1000);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
    await E(() => window.civilcraft.command('fit')); await wait(700);
  };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), fn()]); return fs.readFileSync(await d.path()); };
  const markers = () => E(() => window.civilcraft.view.scene().items.filter((i) => i.kind === 'markers').map((i) => ({ ...i.marker, x: [...i.x] })));
  const crosses = () => E(() => window.civilcraft.view.scene().items.filter((i) => i.kind === 'point').map((i) => i.x).sort((a, b) => a - b));
  const groups = () => E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.pointGroups || [])));
  /** The box of the pixels of one color drawn within 25 px of a plan point. */
  const inked = (x, y, rgb) => E(([x, y, rgb]) => {
    const p = window.civilcraft.toScreen(x, y), cv = document.querySelector('[data-plan] canvas'), r = cv.getBoundingClientRect(), k = cv.width / r.width;
    const S = Math.round(50 * k), d = cv.getContext('2d').getImageData(Math.round((p.x - r.left) * k - S / 2), Math.round((p.y - r.top) * k - S / 2), S, S).data;
    let n = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) < 60 && Math.abs(d[i + 1] - rgb[1]) < 60 && Math.abs(d[i + 2] - rgb[2]) < 60) { const px = (i / 4) % S, py = Math.floor(i / 4 / S); n++; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    return { n, w: n ? (x1 - x0 + 1) / k : 0, h: n ? (y1 - y0 + 1) / k : 0 };
  }, [x, y, rgb]);
  const RED = [255, 0, 0], BLUE = [0, 0, 255];
  const MM = 96 / 25.4;
  const dialog = async () => { await E(() => window.civilcraft.command('point-groups')); await page.waitForSelector('[data-pg-dialog]'); await wait(); };
  const closeDialog = async () => { await page.click('[data-pg-dialog] .cv-x'); await wait(); };
  const openFold = async (id) => { if (!(await E((id) => document.querySelector('[data-pg="' + id + '"]').open, id))) await page.click('[data-pg="' + id + '"] > summary [data-pg-title]'); await wait(150); };
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await wait(600); };

  await boot();
  await loadText(JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'markers', units: 'ft', seq: 900, points: [['1', 0, 0, 10, 'TREE'], ['2', 100, 0, 11, 'TREE oak'], ['3', 200, 0, 12, 'EP'], ['4', 200, 100, 13, 'MH'], ['5', 0, 100, 9, 'GRD']] }));
  ok((await markers()).length === 0 && (await crosses()).length === 5, 'a project without markers: five plain crosses');
  const plain = await inked(0, 0, RED);
  ok(plain.n === 0, 'nothing red yet');

  console.log('\n1. a group given a red triangle 3 mm');
  await dialog();
  await page.click('[data-pg-new]'); await wait();
  const id = (await groups())[0].id;
  await page.fill(`[data-pg-name="${id}"]`, 'Trees'); await page.fill(`[data-pg-code="${id}"]`, 'TREE'); await page.click(`[data-pg-apply="${id}"]`); await wait();
  await openFold(id);
  ok((await page.locator(`[data-pg-mk-kind="${id}"]`).inputValue()) === '' && (await page.locator(`[data-pg-mk-size="${id}"]`).isDisabled()), 'the panel starts on the plain cross');
  const preview = () => E((id) => document.querySelector('[data-pg-mk-preview="' + id + '"]').toDataURL(), id);
  const before = await preview();
  await page.fill(`[data-pg-raw="${id}"]`, 'TREE*');   // typed, not applied yet
  await page.selectOption(`[data-pg-mk-kind="${id}"]`, 'triangle'); await wait(300);
  await page.fill(`[data-pg-mk-size="${id}"]`, '3'); await page.press(`[data-pg-mk-size="${id}"]`, 'Enter'); await wait(300);
  await page.locator(`[data-pg-mk-color="${id}"]`).evaluate((i) => { i.value = '#ff0000'; i.dispatchEvent(new Event('change')); }); await wait(500);
  ok(JSON.stringify((await groups())[0].marker) === '{"kind":"triangle","size":3,"color":"#ff0000"}', 'saved on the group', (await groups())[0]);
  ok((await page.inputValue(`[data-pg-raw="${id}"]`)) === 'TREE*', 'what was typed in a rule box stays');
  ok((await preview()) !== before, 'the preview follows');
  ok((await page.textContent(`[data-pg-mk="${id}"]`)).includes('first group in this list'), 'the panel says which group wins');
  await E((id) => document.querySelector('[data-pg-mk="' + id + '"]').scrollIntoView({ block: 'center' }), id); await wait();
  await shot('01-panel');
  await page.fill(`[data-pg-mk-size="${id}"]`, '200'); await page.press(`[data-pg-mk-size="${id}"]`, 'Enter'); await wait();
  ok((await page.getAttribute(`[data-pg-mk-size="${id}"]`, 'aria-invalid')) === 'true' && (await groups())[0].marker.size === 3, 'a size out of range is refused');
  await closeDialog();
  let mk = await markers();
  ok(mk.length === 1 && mk[0].x.join() === '0,100' && (await crosses()).join() === '0,200,200', 'the two trees get the marker, the other three keep the cross', { mk, c: await crosses() });
  const tri = await inked(0, 0, RED), other = await inked(200, 0, RED);
  ok(tri.n > 15 && other.n === 0 && Math.abs(tri.w - 3 * MM) <= 2.5 && Math.abs(tri.h - 3 * MM * Math.sqrt(3) / 2) <= 2.5, 'drawn red, 3 mm wide, a triangle\'s height; the others not', [tri, other]);
  await shot('02-plan');
  const zoom0 = await E(() => window.civilcraft.view.zoom);
  await E(() => { const v = window.civilcraft.view; v.zoomAt(v.w / 2, v.h / 2, 0.5); }); await wait(800);
  const tri2 = await inked(0, 0, RED);
  ok(Math.abs(tri2.w - tri.w) <= 1.5, 'zoomed out it keeps its paper size, as the labels do', [tri.w, tri2.w, zoom0]);
  await E(() => window.civilcraft.command('fit')); await wait(700);

  console.log('\n2. a second group: the first in the list wins');
  await dialog();
  await page.click('[data-pg-new]'); await wait();
  const id2 = (await groups())[1].id;
  await page.fill(`[data-pg-numbers="${id2}"]`, '1-4'); await page.click(`[data-pg-apply="${id2}"]`); await wait();
  await openFold(id2);
  await page.selectOption(`[data-pg-mk-kind="${id2}"]`, 'circle'); await wait(300);
  await page.locator(`[data-pg-mk-color="${id2}"]`).evaluate((i) => { i.value = '#0000ff'; i.dispatchEvent(new Event('change')); }); await wait(400);
  await closeDialog();
  mk = await markers();
  ok(mk.length === 2 && mk[0].x.join() === '0,100' && mk[1].x.join() === '200,200' && (await crosses()).join() === '0', 'trees red triangles, 3 and 4 blue circles, 5 a cross', mk);
  ok((await inked(0, 0, BLUE)).n === 0 && (await inked(200, 100, BLUE)).n > 10, 'on the plan too');
  await shot('03-two-groups');

  console.log('\n3. change size and kind; Undo');
  await dialog(); await openFold(id);
  await page.fill(`[data-pg-mk-size="${id}"]`, '6'); await page.press(`[data-pg-mk-size="${id}"]`, 'Enter'); await wait(400);
  await page.selectOption(`[data-pg-mk-kind="${id}"]`, 'square'); await wait(400);
  await closeDialog();
  const sq = await inked(0, 0, RED);
  ok(Math.abs(sq.w - 6 * MM) <= 2.5 && Math.abs(sq.h - 6 * MM) <= 2.5 && (await markers())[0].kind === 'square', 'a 6 mm square', sq);
  await undo();
  ok((await groups())[0].marker.kind === 'triangle' && (await groups())[0].marker.size === 6, 'one Undo puts the kind back', (await groups())[0].marker);
  await undo();
  ok((await groups())[0].marker.size === 3 && Math.abs((await inked(0, 0, RED)).w - 3 * MM) <= 2.5, 'another puts the size back', (await groups())[0].marker);
  await dialog(); await openFold(id);
  ok((await page.inputValue(`[data-pg-mk-size="${id}"]`)) === '3' && (await page.inputValue(`[data-pg-mk-kind="${id}"]`)) === 'triangle', 'the panel shows them');
  await closeDialog();

  console.log('\n4. save and reopen');
  const kept = { g: await groups(), m: await markers() };
  const saved = (await download(() => E(() => window.civilcraft.command('save')))).toString('utf8');
  await boot(); await loadText(saved);
  ok(JSON.stringify(await groups()) === JSON.stringify(kept.g) && JSON.stringify(await markers()) === JSON.stringify(kept.m), 'the markers are as left', await groups());
  ok((await inked(0, 0, RED)).n > 15, 'drawn after reopening');

  console.log('\n5. PDF at two scales');
  const pdfOf = async (scale) => {
    await E(() => window.civilcraft.command('pdf')); await page.waitForSelector('[data-plot-go]');
    await page.selectOption('[data-plot-scale]', scale);
    const pdf = await download(() => page.click('[data-plot-go]'));
    fs.writeFileSync(path.join(SHOTS, 'plot-' + scale.replace(/\D+/g, '-') + '.pdf'), pdf);
    let t = ''; for (let i = 0; (i = pdf.indexOf('stream\n', i)) >= 0; i += 7) { const e = pdf.indexOf('\nendstream', i); try { t += zlib.inflateSync(pdf.subarray(i + 7, e)).toString('latin1'); } catch { /* not packed */ } }
    const red = /1 0 0 RG 0\.18 w\n((?:[-\d.]+ [-\d.]+ m [-\d.]+ [-\d.]+ l\n)+)S/.exec(t);
    const segs = red ? red[1].trim().split('\n').map((l) => { const n = l.split(' ').map(Number); return [n[0], n[1], n[3], n[4]]; }) : [];
    const one = segs.slice(0, 3).flatMap((s) => [s[0], s[2]]), xs = segs.map((s) => (s[0] + s[2]) / 2);
    return { segs: segs.length, w: one.length ? Math.max(...one) - Math.min(...one) : 0, apart: segs.length ? Math.abs(segs[3][0] - segs[0][0]) : 0, blue: /0 0 1 RG 0\.18 w\n[-\d.]+ [-\d.]+ m\n(?:[-\d.]+ ){6}c/.test(t), xs: xs.length };
  };
  const scales = await E(() => { window.civilcraft.command('pdf'); return null; }).then(async () => { await page.waitForSelector('[data-plot-scale]'); const v = await E(() => [...document.querySelector('[data-plot-scale]').options].map((o) => o.value)); await page.keyboard.press('Escape'); await wait(); return v; });
  const a = scales.find((s) => s.includes("20'")), b = scales.find((s) => s.includes("40'"));
  const A = await pdfOf(a), B = await pdfOf(b);
  ok(A.segs === 6 && B.segs === 6 && Math.abs(A.w - 3) < 0.002 && Math.abs(B.w - 3) < 0.002 && A.blue && B.blue, 'red triangles 3 mm on paper and blue circles at both scales', [a, A, b, B]);
  ok(Math.abs(A.apart - 100 * 25.4 / 20) < 0.01 && Math.abs(B.apart - 100 * 25.4 / 40) < 0.01, 'while the plan between them follows the scale', [A.apart, B.apart]);

  console.log('\n6. DXF and DWG');
  await wait();
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'DXF');
  const dxf = (await download(() => page.click('[data-dwg-go]'))).toString('utf8');
  fs.writeFileSync(path.join(SHOTS, 'export.dxf'), dxf);
  const g = dxf.split(/\r?\n/), ents = [];
  for (let i = 0; i < g.length - 1; i += 2) {
    if (g[i].trim() !== '0') continue;
    const e = { type: g[i + 1] };
    for (let j = i + 2; j < g.length - 1 && g[j].trim() !== '0'; j += 2) e[g[j].trim()] = g[j + 1];
    ents.push(e);
  }
  const L = ents.filter((e) => e.type === 'LINE' && e['8'] === 'V-NODE'), C = ents.filter((e) => e.type === 'CIRCLE' && e['8'] === 'V-NODE'), P = ents.filter((e) => e.type === 'POINT' && e['8'] === 'V-NODE');
  const wide = L.slice(0, 3).flatMap((e) => [+e['10'], +e['11']]), ft = Math.max(...wide) - Math.min(...wide);
  const said = await E(() => [...document.body.innerText.matchAll(/1" = (\d+)'/g)].map((m) => Number(m[1])));
  ok(L.length === 6 && C.length === 2 && P.length === 5 && L.every((e) => +e['62'] === 1) && C.every((e) => +e['62'] === 5), 'DXF: all five POINTs, two triangles as red lines, two blue circles, on V-NODE', [L.length, C.length, P.length]);
  ok(said.some((n) => Math.abs(ft - 3 * n / 25.4) < 1e-6) && C.every((e) => said.some((n) => Math.abs(+e['40'] - 1 * n / 25.4) < 1e-6)), 'sized for the export scale', { ft, r: C[0]?.['40'], said });
  await E(() => window.civilcraft.command('dwg')); await page.waitForSelector('[data-dwg][open]');
  await page.selectOption('[data-dwg-format]', 'AC1015');
  const dwg = await download(() => page.click('[data-dwg-go]'));
  fs.writeFileSync(path.join(SHOTS, 'export.dwg'), dwg);
  ok(dwg.subarray(0, 6).toString() === 'AC1015' && dwg.length > 2000, 'the DWG is written', dwg.length);

  console.log('\n6b. a solid dot');
  await dialog(); await openFold(id); await page.selectOption(`[data-pg-mk-kind="${id}"]`, 'dot'); await wait(300);
  await page.fill(`[data-pg-mk-size="${id}"]`, '4'); await page.press(`[data-pg-mk-size="${id}"]`, 'Enter'); await wait(300);
  await closeDialog();
  const dot = await inked(0, 0, RED);
  ok(dot.n > 0.6 * Math.PI * (2 * MM) ** 2 && Math.abs(dot.w - 4 * MM) <= 2.5, 'filled solid, 4 mm across', dot);
  await shot('04-dot');

  console.log('\n7. marker taken off');
  await dialog(); await openFold(id); await page.selectOption(`[data-pg-mk-kind="${id}"]`, ''); await wait(300);
  await openFold(id2); await page.selectOption(`[data-pg-mk-kind="${id2}"]`, ''); await wait(300);
  await closeDialog();
  ok((await markers()).length === 0 && (await crosses()).length === 5 && (await groups()).every((x) => !('marker' in x)), 'all plain crosses again');
  ok(problems.length === 0, 'no console or page errors', problems);
} catch (e) {
  fail++; console.log('  FAIL the run stopped: ' + e.message, problems);
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
