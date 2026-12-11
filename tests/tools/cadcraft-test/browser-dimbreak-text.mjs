#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dimbreak-text.mjs — DIMBREAK Auto at text (MW.208), in the lab, headless: a gap at a single-line text across the
 * dimension line, at a turned paragraph across an extension line, at another dimension's text; the gap closes and opens as the
 * text is moved; Remove; the break is there after a DWG save and open.
 *
 *   node tools/cadcraft-test/browser-dimbreak-text.mjs [--shots <dir>]      (run as root; test admin cctest+cadcraft@projectz.xyz)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const typeCmd = async (...lines) => { for (const s of lines) { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); } };
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y, { steps: 3 }); await page.waitForTimeout(80); await page.mouse.click(p.x, p.y); await page.waitForTimeout(250); };
const zoom = async (a, b) => { await page.evaluate(([a, b]) => window.cadcraft.host.zoomWindow(a, b), [a, b]); await page.waitForTimeout(300); };
/** The dimensions and texts of the drawing: breaks, and the pieces drawn per role. */
const state = () => page.evaluate(async () => {
  const D = await import('/assets/apps/cadcraft/dev/dims.js'), G = await import('/assets/apps/cadcraft/dev/geom.js');
  const all = [...window.cadcraft.doc.entities.values()];
  return {
    dims: all.filter((e) => e.type === 'dim').map((e) => ({ id: e.id, brk: e.brk || null, lines: D.dimGeometry(e).filter((p) => p.type === 'line').map((p) => ({ role: p.role, x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 })) })),
    texts: all.filter((e) => e.type === 'text').map((e) => ({ id: e.id, s: e.s, rot: e.rot, c: G.textCorners(e) })),
  };
});
const dimBreak = async (x, y, mode = '') => { await typeCmd('DIMBREAK'); await clickAt(x, y); await typeCmd('', mode); await page.waitForTimeout(200); };
const GAP = 1.5 * 2.5;
/** The hole in the horizontal dimension line of the first dimension. */
const hole = (d) => { const l = d.lines.filter((p) => /^dim/.test(p.role) && Math.abs(p.y1 - p.y2) < 1e-6).map((p) => [Math.min(p.x1, p.x2), Math.max(p.x1, p.x2)]).sort((a, b) => a[0] - b[0]); return l.length > 1 ? { from: l[0][1], to: l[1][0], n: l.length } : { n: l.length }; };

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cadcraft.settings'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await zoom({ x: -30, y: -20 }, { x: 130, y: 50 });

  console.log('\n== 1. a single-line text across the dimension line');
  await typeCmd('DIMLINEAR', '0,0', '100,0', '50,20');
  await typeCmd('TEXT', '12,19', '2.5', '0', 'NOTE ACROSS', '');
  let s = await state();
  ok(s.dims.length === 1 && s.texts.length === 1, 'a linear dimension and a text are drawn', JSON.stringify([s.dims.length, s.texts.length]));
  const xs = s.texts[0].c.map((p) => p.x), t0 = Math.min(...xs), t1 = Math.max(...xs);
  await dimBreak(80, 20);
  s = await state();
  let h = hole(s.dims[0]);
  ok(h.n === 2 && near(h.from, t0 - GAP / 2, 1e-5) && near(h.to, t1 + GAP / 2, 1e-5), 'Auto: the gap is the text plus half a break on each side', JSON.stringify({ h, t0, t1 }));
  await shot('01-text');

  console.log('\n== 4. move the text away and back');
  const move = async (dy) => { await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), s.texts[0].id); await typeCmd('MOVE', '0,0', '0,' + dy); };
  await move(15);
  let m = await state();
  ok(m.dims[0].brk?.auto && !m.dims[0].brk.au && hole(m.dims[0]).n === 1, 'moved away: the gap closes', JSON.stringify(m.dims[0].brk));
  await shot('02-moved-away');
  await move(-15);
  m = await state();
  h = hole(m.dims[0]);
  ok(h.n === 2 && near(h.from, t0 - GAP / 2, 1e-5) && near(h.to, t1 + GAP / 2, 1e-5), 'moved back: the gap opens again', JSON.stringify(h));

  console.log('\n== 2. a paragraph turned 30 degrees across an extension line');
  await typeCmd('MTEXT', '-6,10', 'H', '2', 'R', '30', 'W', '14');
  await page.waitForTimeout(500);
  await page.keyboard.type('TURNED NOTE');
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(600);
  m = await state();
  const para = m.texts.find((x) => x.s.includes('TURNED'));
  ok(para && near(para.rot, Math.PI / 6), 'a paragraph text at 30 degrees is placed', JSON.stringify(m.texts.map((x) => [x.s, x.rot])));
  await dimBreak(80, 20);
  m = await state();
  const ext = m.dims[0].lines.filter((p) => p.role === 'ext1');
  // where x = 0 crosses the turned box
  const crossings = (para?.c || []).flatMap((a, i) => { const b = para.c[(i + 1) % 4], f = (0 - a.x) / (b.x - a.x); return f >= 0 && f <= 1 ? [a.y + (b.y - a.y) * f] : []; }).sort((a, b) => a - b);
  const ys = ext.flatMap((p) => [p.y1, p.y2]).sort((a, b) => a - b);
  ok(ext.length === 2 && crossings.length === 2 && near(ys[1], crossings[0] - GAP / 2, 1e-5) && near(ys[2], crossings[1] + GAP / 2, 1e-5), 'the extension line has a gap that follows the turned box', JSON.stringify({ ys, crossings }));
  ok(hole(m.dims[0]).n === 2, 'the dimension line keeps its gap');
  await shot('03-turned');

  console.log('\n== 5. Remove, then DWG save and open');
  const au = JSON.stringify(m.dims[0].brk.au);
  await dimBreak(80, 20, 'R');
  m = await state();
  ok(!m.dims[0].brk && hole(m.dims[0]).n === 1 && m.dims[0].lines.filter((p) => p.role === 'ext1').length === 1, 'Remove: the lines are whole', JSON.stringify(m.dims[0].brk));
  await dimBreak(80, 20);
  const buf = await page.evaluate(async () => [...(await import('/assets/apps/cadcraft/dev/dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018' }).bytes]);
  await page.evaluate(() => window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] }));
  ok((await state()).dims.length === 0, 'the drawing is emptied');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'dimbreak.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(buf) });
  await page.waitForTimeout(1500);
  m = await state();
  ok(m.dims.length === 1 && m.dims[0].brk?.auto && JSON.stringify(m.dims[0].brk.au) === au && hole(m.dims[0]).n === 2, 'opened again: the Auto break is as before', JSON.stringify([m.dims[0]?.brk, au]));
  await zoom({ x: -30, y: -20 }, { x: 130, y: 50 });
  await shot('04-reopened');

  console.log('\n== 3. the text of one dimension on the line of another');
  await zoom({ x: 190, y: -20 }, { x: 270, y: 60 });
  await typeCmd('DIMLINEAR', '200,0', '@40,0', '@-20,20');
  await typeCmd('DIMLINEAR', '250,-10', '@0,60', '@-30,-38');
  const vertText = async () => page.evaluate(async () => {
    const D = await import('/assets/apps/cadcraft/dev/dims.js'), G = await import('/assets/apps/cadcraft/dev/geom.js');
    const all = [...window.cadcraft.doc.entities.values()].filter((e) => e.type === 'dim'), a = all[all.length - 2];
    const ys = G.textCorners(D.dimGeometry(a).find((p) => p.type === 'text')).map((p) => p.y);
    return { lo: Math.min(...ys), hi: Math.max(...ys) };
  });
  const tx = await vertText();
  await dimBreak(220, 0);
  m = await state();
  const second = m.dims[m.dims.length - 1];
  const vl = second.lines.filter((p) => /^dim/.test(p.role) && Math.abs(p.x1 - p.x2) < 1e-6).map((p) => [Math.min(p.y1, p.y2), Math.max(p.y1, p.y2)]).sort((a, b) => a[0] - b[0]);
  const covered = !vl.some(([a, b]) => a < tx.hi + GAP / 2 - 1e-5 && b > tx.lo - GAP / 2 + 1e-5);
  ok(second.brk?.au?.length >= 1 && covered && vl.some(([, b]) => near(b, 20 - GAP / 2, 1e-5)) && vl.some(([a]) => near(a, tx.hi + GAP / 2, 1e-5)), 'Auto on the second breaks at the first one\'s line and text', JSON.stringify({ vl, tx, brk: second.brk }));
  await shot('05-two-dims');
  ok(!problems.length, 'no page errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('99-error'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
