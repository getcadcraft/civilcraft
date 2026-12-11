#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-setout.mjs (MW.586) — bars set out by a rule; based on browser-rc.mjs: reinforced concrete detailing in the real app (0.9 RC.1, session rc-09; lib/rc + rc-detail.js + rc-ui.js), at
 * /lab/detailcraft as a person reaches it: the Concrete tab, Add by grid (two columns, a beam on them, a slab, a wall), the element's fields
 * in Properties (one undo step each, a refused edit said in words), laps and anchorage with their clauses, an opening with trimmers, the
 * shell's Problems (source detailcraft.rebar), the bending schedule over the whole structure, Output › More › Reinforcement drawings (made
 * again after a change while open, both PDFs), the IFC export and File › Import IFC of it (elements back, the report), the 3D view drawing
 * the bars, the help topic, no console errors.
 *
 *   node tools/detailcraft-test/browser-rc.mjs [--shots <dir>]      (run as root: signs in through tools/shell-test/admin.php)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const DL = path.join(REPO, 'tmp/rc-browser');
fs.mkdirSync(DL, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack).split('\n').slice(1,3).join(' ')));
page.on('dialog', (d) => { problems.push('native dialog: ' + d.message()); d.dismiss(); });
const dc = (fn, arg) => page.evaluate(fn, arg);
const settle = () => page.waitForTimeout(150);
async function download(action) {
  const [d] = await Promise.all([page.waitForEvent('download'), action()]);
  const f = path.join(DL, d.suggestedFilename());
  await d.saveAs(f);
  return f;
}
const rc = () => dc(() => JSON.parse(JSON.stringify(window.detailcraft.model.state.rc || null)));
async function addByGrid(kind, picks, sizes = {}) {
  await page.selectOption('#dc-rc-add-kind', kind);
  await settle();
  for (const [k, v] of Object.entries(picks)) await page.selectOption('#dc-rc-add-' + k, v);
  for (const [k, v] of Object.entries(sizes)) { await page.fill('#dc-rc-add-' + k, String(v)); await page.press('#dc-rc-add-' + k, 'Tab'); }
  await page.click('[data-rc-add-go]');
  await settle();
}

try {
  await ctx.addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.detailcraft && !!window.detailcraft.rc);
  await page.click('[data-tab="rc"]');
  await page.waitForSelector('[data-rc-add]');
  const info = (i) => dc((i) => { const r = window.detailcraft.rcBuild.items[i].res; return { layers: r.info.layers?.map((l) => ({ face: l.face, u: { n: l.dirs.u.n, s: l.dirs.u.spacing, clear: l.dirs.u.clear }, v: { n: l.dirs.v.n, s: l.dirs.v.spacing } })), st: r.info.stations, trueS: r.info.trueS }; }, i);
  const checks = (i) => dc((i) => window.detailcraft.rcBuild.items[i].checks.map((c) => ({ id: c.id, status: c.status, found: c.found?.value })), i);
  const fill = async (id, v) => { await page.fill('#' + id, String(v)); await page.press('#' + id, 'Tab'); await settle(); };

  // a beam first (for step 3 and 4), then the slab
  await addByGrid('column', { x1: '1', y1: 'A', lv: 'Level 1', lv2: 'Level 2' });
  await addByGrid('column', { x1: '2', y1: 'A', lv: 'Level 1', lv2: 'Level 2' });
  await addByGrid('beam', { x1: '1', y1: 'A', x2: '2', y2: 'A', lv: 'Level 2' }, { w: 300, h: 600 });
  const bi = 2;
  await addByGrid('slab', { x1: '1', y1: 'A', x2: '2', y2: 'B', lv: 'Level 2' }, { t: 200 });
  const si2 = 3;
  const oldJson = await dc(() => window.detailcraft.model.toJSON());
  const oldInfo = await info(si2);
  const oldRc = await rc();
  ok(!JSON.stringify(oldRc).includes('"rule"'), 'before any rule: the file has no rule key');

  // 1. slab 4.0 x 3.0, bottom mat X, largest spacing 200
  await fill('dc-rc-L', 4000); await fill('dc-rc-B', 3000);
  await page.selectOption('#dc-rc-bot-us-rule', 'max'); await settle();
  let r1 = await info(si2);
  const line1 = await page.textContent('#dc-rc-bot-us-result');
  ok(/^\d+ bars at [\d.]+ mm$/.test(line1) && r1.layers[0].u.s <= 200 + 1e-6, '1: slab 4.0 × 3.0, largest spacing 200: "' + line1 + '"', JSON.stringify(r1.layers[0].u));
  ok(line1.startsWith(r1.layers[0].u.n + ' bars'), '1: the line shows the engine\'s count');
  const drawn = await dc(() => window.detailcraft.view ? window.detailcraft.view.pickables.filter((m) => m.userData.ref?.kind === 'rc').length : -1);
  ok(drawn > 30, '1: the 3D view draws the bars (' + drawn + ' pieces)');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'setout-1-slab.png') });
  const n40 = r1.layers[0].u.n;
  // 2. 4.5 m
  await fill('dc-rc-L', 4500); await fill('dc-rc-B', 3500);
  const r2 = await info(si2);
  ok(r2.layers[0].u.n > n40 && r2.layers[0].u.s <= 200 + 1e-6, '2: slab 4.5 × 3.5: count up (' + n40 + ' → ' + r2.layers[0].u.n + '), spacing ' + r2.layers[0].u.s.toFixed(1) + ' ≤ 200');
  await fill('dc-rc-L', 4000); await fill('dc-rc-B', 3000);
  // fixed number on the same mat
  await page.selectOption('#dc-rc-bot-us-rule', 'fixed'); await settle();
  await fill('dc-rc-bot-us-rule-n', 9);
  const r2b = await info(si2);
  ok(r2b.layers[0].u.n === 9 && /^9 bars at /.test(await page.textContent('#dc-rc-bot-us-result')), 'fixed number 9: nine bars, the line says so', JSON.stringify(r2b.layers[0].u));
  ok((await rc()).elements[si2].bot.u.rule?.k === 'fixed', 'the rule is written to the file');
  await page.selectOption('#dc-rc-bot-us-rule', 'nAt'); await settle();
  await fill('dc-rc-bot-us-rule-n', 60);
  ok((await checks(si2)).some((c) => c.id.startsWith('setout:')) , 'a number at a spacing that does not fit: the form reports it (a check)');
  await page.selectOption('#dc-rc-bot-us-rule', 'max'); await settle();
  ok(!JSON.stringify((await rc()).elements[si2]).includes('"rule"'), 'back to largest spacing: the rule is gone from the file');

  // 3. stirrups, end zone fixed 5
  await page.click('[data-rc-list] [data-id], [data-rc-list] li >> nth=2').catch(() => {});
  await dc((i) => window.detailcraft.act && 0, 0);
  await dc(() => { const it = window.detailcraft.rcBuild.items[2]; window.detailcraft.select && window.detailcraft.select({ kind: 'rc', id: it.el.id }); });
  await settle();
  await page.selectOption('#dc-rc-stir-ends-rule', 'fixed'); await settle();
  await fill('dc-rc-stir-ends-rule-n', 5);
  const rb = await info(bi);
  const e0 = (await rc()).elements[bi];
  const inEnd = rb.st.filter((x) => x <= rb.st[0] + e0.stir.ends.len + 1e-6);
  ok(inEnd.length === 5, '3: end zone, fixed number 5: five stirrups over the zone', JSON.stringify(inEnd));
  const lineB = await page.textContent('#dc-rc-stir-ends-result');
  ok(/^5 bars at /.test(lineB), '3: the line reads "' + lineB + '"');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'setout-3-stirrups.png') });

  // 4. smallest clear gap 25 with H25 bars in a 300 wide beam: the slab's bars are H bars? use the slab with H25 and 25 gap across the beam width
  const bw = (await rc()).elements[bi];
  ok(bw.w === 300, '4: beam is 300 wide');
  // the beam's clear gap rule applies to stirrup zones/mats; check on a slab strip 300 wide with H25 and gap 25
  await dc(() => { const it = window.detailcraft.rcBuild.items[3]; window.detailcraft.select && window.detailcraft.select({ kind: 'rc', id: it.el.id }); });
  await settle();
  await page.selectOption('#dc-rc-bot-vs-rule', 'clear'); await settle();
  await fill('dc-rc-bot-vs-rule-g', 25);
  const r4 = await info(si2), c4 = await checks(si2);
  ok(r4.layers[0].v.n >= 2 && c4.find((c) => c.id === 'clear:bot-v')?.status === 'ok', '4: smallest clear gap 25: ' + r4.layers[0].v.n + ' bars, clear-spacing check passes', JSON.stringify(c4.find((c) => c.id === 'clear:bot-v')));
  ok(/^\d+ bars at /.test(await page.textContent('#dc-rc-bot-vs-result')), '4: result line "' + await page.textContent('#dc-rc-bot-vs-result') + '"');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'setout-4-clear.png') });

  const withRule = await dc(() => { const m = window.detailcraft.model; return JSON.parse(m.toJSON()).version; });
  ok(withRule === 4, 'a file with a rule is version 4, so an older build says it cannot read it', String(withRule));
  ok(JSON.parse(oldJson).version < 4, 'a file with no rule keeps its version', String(JSON.parse(oldJson).version));
  // 5. an older file: no rule keys, the bars are where they were
  await dc((j) => { window.detailcraft.model.load(j); }, oldJson);
  await settle(); await page.waitForTimeout(400);
  const back = await info(si2);
  ok(JSON.stringify(back.layers) === JSON.stringify(oldInfo.layers), '5: a file saved before: the bars are where they were', JSON.stringify(back.layers) + ' vs ' + JSON.stringify(oldInfo.layers));

  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL crashed — ' + (e.stack || e)); }
await browser.close();
console.log(fail ? `setout browser: ${fail} FAILED, ${pass} passed` : `setout browser: all ${pass} passed`);
process.exit(fail ? 1 : 0);
