#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-length-1207.mjs — FX.881: Properties of an alignment refresh (Length, End station, curve table) after a PI / radius edit typed in
 * the PI table (Enter, Tab), after a drag-less change from the plan, after undo / redo, without losing the focus in the cell; same for
 * PVIs (profile table) and feature line vertices. PRO-cad1, lab. Tag cl1207.
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-length-1207.mjs [--url=https://getcadcraft.com/lab/civilcraft]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/msg1207-civil-length'); fs.mkdirSync(SHOTS, { recursive: true });
const BASE = (process.argv.find((a) => a.startsWith('--url=')) || '--url=https://getcadcraft.com/lab/civilcraft').slice(6);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cl1207'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 6150000; x <= 6150400; x += 50) for (let y = 2080000; y <= 2080250; y += 50) points.push([String(n++), x, y, 100 + (x - 6150000) / 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cl1207', units: 'ft', points, seq: 900,
  alignments: [{ id: 'a1', name: 'Alignment 1', start: 0, pis: [{ x: 6150000, y: 2080000, r: 0 }, { x: 6150150, y: 2080150, r: 0 }, { x: 6150300, y: 2080000, r: 0 }],
    pvis: [{ sta: 0, z: 101, L: 0 }, { sta: 150, z: 104, L: 0 }, { sta: 300, z: 101, L: 0 }] }],
  features: [{ id: 'f1', name: 'Swale', pts: [{ x: 6150050, y: 2080200, z: 103 }, { x: 6150100, y: 2080200, z: 103 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 }] });
admin('up'); const sess = admin('session');
const t0 = Date.now();
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '?workspace=pro-cad1', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cl1207.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.state.alignments.length === 1);
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(500);
  const sel = async (s) => { await E((x) => { window.civilcraft.select(null); window.civilcraft.select(x); }, s); await page.waitForTimeout(500); };
  await sel({ kind: 'alignment', id: 'a1' });
  // what Properties shows now, and what the model says
  const shown = () => E(() => { const t = document.querySelector('[data-props]').innerText, g = (re) => (t.match(re) || [])[1] || null; return { len: g(/Length\s*\n?\s*([\d,.]+)/), end: g(/End station\s*\n?\s*([\d+.]+)/), curves: (document.querySelector('.cv-curves')?.innerText || '').replace(/\s+/g, ' ').slice(0, 160), focus: document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName }; });
  const model = () => E(() => { const p = window.civilcraft.project, a = p.state.alignments[0], al = p.alignment(a); return { len: al.length, curves: al.curves.length }; });
  const cell = (label) => page.locator('[data-props] [data-pi-table] input[aria-label="' + label + '"]');
  const type = async (label, v, key = 'Enter') => { const c = cell(label); await c.click(); await page.keyboard.press('Control+a'); await page.keyboard.type(v); await page.keyboard.press(key); await page.waitForTimeout(350); };
  const labels = await E(() => [...document.querySelectorAll('[data-props] [data-pi-table] input')].map((i) => i.getAttribute('aria-label')).slice(0, 12));
  console.log('   cell labels:', labels.join(' | '));
  console.log('\n1. typed PI values + Enter');
  let s = await shown(); console.log('   start:', JSON.stringify(s));
  const e2 = 'PI 2 easting', n2 = 'PI 2 northing', rLabel = 'Radius at PI 2';
  await type('PI 1 easting', '6150050'); await type('PI 1 northing', '2080050');
  await type(e2, '6150200'); await type(n2, '2080200');
  await type('PI 3 easting', '6150350'); await type('PI 3 northing', '2080050');
  await type(rLabel, '100');
  let m;
  s = await shown(); m = await model();
  ok(s.len && Math.abs(parseFloat((s.len || "0").replace(/,/g, '')) - 381.34) < 0.006, 'Length reads 381.34 without clicking the alignment again', { s, m });
  ok(s.end === '3+81.34', 'End station reads 3+81.34', s);
  ok(Math.abs(m.len - 381.3415) < 0.01, 'model length 381.34', m);
  ok(/R|radius|100/i.test(s.curves) && s.curves.length > 0, 'the curve table is there', s.curves);
  ok(s.focus === rLabel, 'the focus is still in the cell that was typed in', s.focus);
  await shot('a-typed.png');
  console.log('\n2. Tab instead of Enter, then undo and redo');
  await type(n2, '2080150', 'Tab');
  s = await shown(); m = await model();
  ok(Math.abs(parseFloat((s.len || "0").replace(/,/g, '')) - m.len) < 0.006, 'Tab: Length follows the model', { s, m });
  const before = m.len;
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(400);
  s = await shown(); m = await model();
  ok(Math.abs(parseFloat((s.len || "0").replace(/,/g, '')) - m.len) < 0.006 && Math.abs(m.len - before) > 0.1, 'undo: Length follows the model', { s, m, before });
  await E(() => window.civilcraft.command('redo')); await page.waitForTimeout(400);
  s = await shown(); m = await model();
  ok(Math.abs(parseFloat((s.len || "0").replace(/,/g, '')) - m.len) < 0.006 && Math.abs(m.len - before) < 1e-6, 'redo: Length follows the model', { s, m, before });
  console.log('\n3. a change from the plan (a PI moved by the model, as a grip drag commits) while a cell has the focus');
  await cell(rLabel).click();
  await E(() => window.civilcraft.project.change('drag', (st) => { st.alignments[0].pis[1].y = 2080300; }));
  await page.waitForTimeout(400);
  s = await shown(); m = await model();
  ok(Math.abs(parseFloat((s.len || "0").replace(/,/g, '')) - m.len) < 0.006, 'a model change with the focus in a cell: Length follows', { s, m });
  console.log('\n4. half-typed text is not thrown away by a change elsewhere');
  await cell(rLabel).click(); await page.keyboard.press('Control+a'); await page.keyboard.type('12');
  await E(() => window.civilcraft.project.change('x', (st) => { st.alignments[0].pis[1].y = 2080200; }));
  await page.waitForTimeout(400);
  const kept = await E((l) => document.activeElement?.value, rLabel);
  ok(kept === '12', 'the typed "12" is still in the box', kept);
  await page.keyboard.press('Control+a'); await page.keyboard.type('100'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  console.log('\n5. profile (PVI) table');
  const pvi = await E(() => [...document.querySelectorAll('[data-props] [data-pvi-table] input')].map((i) => i.getAttribute('aria-label')));
  console.log('   pvi labels:', pvi.join(' | '));
  const info = () => E(() => { const t = document.querySelector('[data-props] [data-profile-facts]')?.innerText || '', g = document.querySelector('[data-props] [data-pvi-table]')?.innerText.replace(/\s+/g, ' ') || ''; return { facts: t.replace(/\s+/g, ' ').slice(0, 200), table: g.slice(0, 200) }; });
  const zLabel = pvi.find((l) => /elev|z/i.test(l) && /2/.test(l));
  const lLabel = pvi.find((l) => /length|\bL\b/i.test(l) && /2/.test(l));
  const pcell = (l) => page.locator('[data-props] [data-pvi-table] input[aria-label="' + l + '"]');
  const i0 = await info();
  await pcell(lLabel).click(); await page.keyboard.press('Control+a'); await page.keyboard.type('60'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const i1 = await info();
  ok(i1.facts !== i0.facts && /60/.test(i1.facts), 'PVI length 60 + Enter: the vertical curve facts refresh', { i0, i1 });
  console.log('\n6. feature line vertex table');
  await sel({ kind: 'feature', id: 'f1' });
  const fl = await E(() => [...document.querySelectorAll('[data-props] input')].map((i) => i.getAttribute('aria-label') || i.id));
  console.log('   feature inputs:', fl.join(' | '));
  const flText = () => E(() => document.querySelector('[data-props]').innerText.replace(/\s+/g, ' '));
  const ft0 = await flText();
  const vx = await E(() => { const i = [...document.querySelectorAll('[data-props] input')].filter((q) => /easting|x/i.test(q.getAttribute('aria-label') || '')); return i.length ? i[i.length - 1].getAttribute('aria-label') : null; });
  if (vx) {
    await page.locator('[data-props] input[aria-label="' + vx + '"]').click(); await page.keyboard.press('Control+a'); await page.keyboard.type('6150250'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    const ft1 = await flText();
    const lenOf = (x) => (x.match(/Length\s*([\d,.]+)/) || [])[1];
    ok(lenOf(ft1) !== lenOf(ft0), 'feature line: Length refreshes after a vertex edit', { a: lenOf(ft0), b: lenOf(ft1) });
  } else ok(false, 'found a vertex easting box', fl);
  await shot('f-feature.png');
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s wall');
process.exit(fail ? 1 : 0);
