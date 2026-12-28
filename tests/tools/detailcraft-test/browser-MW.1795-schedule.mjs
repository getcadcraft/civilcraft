#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-MW.1795-schedule.mjs — DetailCraft: steel volume of each bar mark and totals per bar size (MW.1795) in the real app: a footing
 * with inch bar names and two bars placed by hand (H12, H16); the Bending schedule tab, the CSV and the printed bending sheet agree.
 *
 *   tools/gpu-remote/run.sh --session mw1795 --lab --timeout 240 -- tools/detailcraft-test/browser-MW.1795-schedule.mjs --shots tmp/mw1795/shots
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : 'tmp/mw1795/shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };
const ip = process.argv.find((x) => x.startsWith('ip='))?.slice(3);   // the server holding this lab, when the public name points elsewhere
const browser = await launch(ip && process.env.CC_GPU_REMOTE === '1' ? { args: ['--host-resolver-rules=MAP getcadcraft.com ' + ip, '--ignore-certificate-errors'] } : {});
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms = 450) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const csvRows = (t) => { const rows = [[]]; let cur = '', q = false; const s = t.replace(/^\uFEFF/, '').replace(/\r\n$/, '');
  for (let i = 0; i < s.length; i++) { const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { rows.at(-1).push(cur); cur = ''; } else if (c === '\r') { rows.at(-1).push(cur); cur = ''; rows.push([]); i++; } else cur += c; }
  rows.at(-1).push(cur); return rows; };

try {
  await ctx.addCookies(labCookie());
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 90000 }).catch(async (e) => { await shot('0-stuck'); throw new Error(e.message + ' at ' + page.url() + ' « ' + (await page.locator('body').innerText()).slice(0, 300) + ' »'); });
  await dc(() => window.detailcraft.model.change('footing', (tx) => tx.addFooting({ x: 0, y: 0, top: 0, L: 2000, B: 2000, H: 600, rotation: 0, concrete: '4000 psi',
    mat: { barX: '#5', sX: 250, barY: '#5', sY: 250, cover: 75, hooks: true }, starters: { on: true, bar: '#6', nx: 2, ny: 2, sx: 250, sy: 250, projection: 600, hook: true } })));
  for (const [bar, A, y] of [['H16', 5000, 4000], ['H12', 3000, 5000]]) await dc((b) => window.detailcraft.model.change('bar', (tx) => tx.addPlaced({ bar: b.bar, shape: 'S', dims: { A: b.A }, frame: { o: [0, b.y, 0], x: [1, 0, 0], y: [0, 1, 0] } })), { bar, A, y });
  await wait(900);
  const model = await dc(() => window.detailcraft.schedule.rows.map((r) => ({ mark: r.mark, bar: r.bar, count: r.count, len: r.totalLength, w: r.totalWeight })));
  const sizes = [...new Set(model.map((r) => r.bar))];
  ok(sizes.length === 4, 'the model has four bar sizes: ' + sizes.join(' '));

  // ---- the Bending schedule tab ----
  await page.click('[data-tab="bending"]'); await wait();
  const tab = await dc(() => ({ head: [...document.querySelectorAll('[data-report] thead th')].map((c) => c.textContent),
    body: [...document.querySelectorAll('[data-report] tbody tr')].map((r) => ({ total: r.className === 'total', c: [...r.children].map((c) => c.textContent), n: [...r.children].map((c) => c.className === 'n') })) }));
  const col = (name) => tab.head.indexOf(name);
  const [iN, iL, iV, iW] = ['Count', 'Total length (m)', 'Volume (dm³)', 'Total weight (kg)'].map(col);
  ok(iV === iL + 1 && iN >= 0 && iW >= 0, 'a Volume (dm³) column after total length', tab.head.join(' | '));
  const marks = tab.body.filter((r) => !r.total), per = tab.body.filter((r) => r.total).slice(0, -1), all = tab.body[tab.body.length - 1];
  console.log('    ' + tab.body.map((r) => [r.c[0], r.c[1], r.c[iN], r.c[iL], r.c[iV], r.c[iW]].join(' ')).join('\n    '));
  ok(marks.length === model.length && marks.every((r) => Number(r.c[iV]) > 0), 'a volume for each of the ' + marks.length + ' marks');
  ok(per.length === 4 && per.every((r) => r.c[0].startsWith('Total, ')) && all.c[0] === 'Total' && all.total, 'a total line for each size, then Total, all bold', per.map((r) => r.c[0]).join(' / '));
  ok(per.map((r) => r.c[0].slice(7)).join() === 'H12,#5,H16,#6', 'in size order by bar area, smallest first (#5 is 15.9 mm, H16 16 mm)', per.map((r) => r.c[0].slice(7)).join());
  for (const [i, name] of [[iN, 'count'], [iL, 'length'], [iV, 'volume'], [iW, 'weight']]) ok(Math.abs(per.reduce((s, r) => s + Number(r.c[i]), 0) - Number(all.c[i])) < 1e-6, 'size lines add up to the grand total: ' + name + ' ' + all.c[i]);
  ok(all.n[iV] && all.n[iW] && !all.n[0] && !all.n[col('Used for')], 'number columns are set right, words are not');
  const areas = { H12: Math.PI * 36, H16: Math.PI * 64, '#5': 0.31 * 645.16, '#6': 0.44 * 645.16 };
  ok(per.every((r) => { const bar = r.c[0].slice(7); const mm = model.filter((q) => q.bar === bar).reduce((s, q) => s + q.len, 0); return Math.abs(Number(r.c[iV]) - areas[bar] * mm / 1e6) < 0.001; }), 'volume = table area × total length, inch bars from the ASTM areas');
  ok(per.filter((r) => /H\d/.test(r.c[0])).every((r) => Math.abs(Number(r.c[iV]) * 7.85 - Number(r.c[iW])) < 0.06), 'metric bars: volume × 7850 kg/m³ = weight');
  await shot('1-tab');

  // ---- the CSV ----
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await dc(() => window.detailcraft.act('bending'));
  const file = path.join(SHOTS, 'bending.csv'); await (await dl).saveAs(file);
  const csv = csvRows(fs.readFileSync(file, 'utf8'));
  ok(JSON.stringify(csv) === JSON.stringify([tab.head, ...tab.body.map((r) => r.c)]), 'the CSV has the same columns and numbers as the tab', JSON.stringify([csv[0], csv[1], tab.head, tab.body[0].c]));

  // ---- the printed bending sheet ----
  const texts = await dc(() => window.detailcraft.rc.sheets().filter((s) => s.kind === 'rc-bending').flatMap((s) => s.items.filter((i) => i.k === 'text').map((i) => i.s)));
  ok(texts.includes('dm³') && marks.every((r) => texts.includes(r.c[iV])), 'the sheet has the dm³ column with the same volume for each mark');
  const lines = per.map((r) => `${r.c[0]}: ${r.c[iN]} bars, ${r.c[iL]} m, ${r.c[iV]} dm³, ${r.c[iW]} kg`);
  ok(lines.every((l) => texts.includes(l)), 'the sheet has the same total line for each size', lines.filter((l) => !texts.includes(l)).join(' / '));
  ok(texts.includes(`${all.c[iN]} bars, ${all.c[iL]} m, ${all.c[iV]} dm³, ${all.c[iW]} kg in all`), 'and the same grand total');
  await dc(() => window.detailcraft.act('rc-sheets')); await wait(1200);
  const pick = await dc(() => { const s = document.querySelector('#dc-rc-sheet'); const list = window.detailcraft.rc.sheets(); return { n: s?.options.length, v: s?.options[list.findIndex((x) => x.kind === 'rc-bending')]?.value }; });
  if (pick.v !== undefined) await page.selectOption('#dc-rc-sheet', pick.v);
  await wait(900); await shot('2-sheet');
  ok(await dc(() => !!document.querySelector('dialog[open]')), 'the drawings window shows the bending sheet');
  ok(!problems.length, 'no console errors', problems.join(' · '));
} catch (e) {
  ok(false, 'the run stopped', e.stack + ' / ' + problems.join(' · '));
} finally {
  await browser.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
