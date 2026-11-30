#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dimtext-grip.mjs — the text grip on dimensions (suggestion #1999), in the lab, headless: a linear, an angular and a
 * radius dimension each show a grip on their text; clicking it and clicking somewhere else puts the text there (one undo step);
 * DIMSTYLE with nothing after it opens the Dimension Style Manager (suggestion #2163).
 *
 *   node tools/cadcraft-test/browser-dimtext-grip.mjs [--shots <dir>]      (run as root; test admin cctest+cadcraft@projectz.xyz)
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
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y, { steps: 3 }); await page.waitForTimeout(80); await page.mouse.click(p.x, p.y); await page.waitForTimeout(200); };
const textAt = (id) => page.evaluate(async (id) => { const D = await import('/assets/apps/cadcraft/dev/dims.js'); const e = window.cadcraft.doc.get(id); const t = D.dimGeometry(e).find((p) => p.type === 'text'); return { x: t.x, y: t.y, tp: e.tp || null, arcs: D.dimGeometry(e).filter((p) => p.type === 'arc').length }; }, id);

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cadcraft.settings'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);

  console.log('\n== DIMSTYLE with nothing after it (#2163)');
  await typeCmd('DIMSTYLE');
  const ds = await page.evaluate(() => ({ open: !!document.querySelector('[data-ds-list]'), rows: [...document.querySelectorAll('[data-ds-name]')].map((x) => x.dataset.dsName), acts: [...document.querySelectorAll('[data-ds-act]')].map((x) => x.dataset.dsAct), hist: document.querySelector('[data-history]')?.textContent || '' }));
  ok(ds.open && ds.rows.includes('Standard'), 'the Dimension Style Manager opens with the list of styles', JSON.stringify(ds.rows));
  ok(['current', 'new', 'modify', 'rename', 'delete'].every((k) => ds.acts.includes(k)), 'it has Set current, New, Modify, Rename and Delete', ds.acts.join());
  ok(!/invalid|required/i.test(ds.hist), 'no "invalid parameters" or "required" message on the command line', ds.hist.slice(-200));
  await shot('01-dimstyle');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.modal.show button, dialog[open] button, [role=dialog] button')].find((x) => /close/i.test(x.textContent) || x.classList.contains('btn-close')); if (b) b.click(); });
  await page.waitForTimeout(300);

  console.log('\n== the text grip (#1999)');
  const ids = await page.evaluate(() => {
    const { doc } = window.cadcraft;
    const st = { ...doc.current.dim, scale: 3 };
    const out = {};
    doc.change('seed', () => {
      doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0 });
      doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 50, y2: 50 * Math.sqrt(3) });
      out.lin = doc.add({ type: 'dim', kind: 'linear', layer: '0', text: '', st, p1: { x: 150, y: 0 }, p2: { x: 250, y: 0 }, loc: { x: 200, y: 25 }, rot: 0 });
      out.ang = doc.add({ type: 'dim', kind: 'angular', layer: '0', text: '', st, c: { x: 0, y: 0 }, p1: { x: 100, y: 0 }, p2: { x: 50, y: 50 * Math.sqrt(3) }, loc: { x: 70 * Math.cos(Math.PI / 6), y: 70 * Math.sin(Math.PI / 6) } });
      doc.add({ type: 'circle', layer: '0', cx: 330, cy: 30, r: 30 });
      out.rad = doc.add({ type: 'dim', kind: 'radius', layer: '0', text: '', st, c: { x: 330, y: 30 }, p1: { x: 360, y: 30 }, loc: { x: 345, y: 45 } });
    });
    for (const k in out) if (out[k] && typeof out[k] === 'object') out[k] = out[k].id;
    return out;
  });
  await page.evaluate(() => window.cadcraft.host.zoomWindow({ x: -20, y: -40 }, { x: 380, y: 120 }));
  await page.waitForTimeout(300);
  const cases = [['linear', ids.lin, { dx: 30, dy: 20 }], ['angular', ids.ang, null], ['radius', ids.rad, { dx: 25, dy: 25 }]];
  for (const [label, id, d] of cases) {
    await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), id);
    await page.waitForTimeout(300);
    const g = await page.evaluate((id) => window.cadcraft.view.gripsFor([id]).find((x) => x.key === 'tp'), id);
    const before = await textAt(id);
    ok(g && near(g.x, before.x) && near(g.y, before.y), `${label}: a grip shows in the middle of its text`, JSON.stringify(g));
    if (!g) continue;
    if (label === 'angular') await shot('02-angular-grips');
    // angular: put the text inside the arc (the report: text outside the arc)
    const to = d ? { x: before.x + d.dx, y: before.y + d.dy } : { x: 40 * Math.cos(Math.PI / 6), y: 40 * Math.sin(Math.PI / 6) };
    const undoN = await page.evaluate(() => window.cadcraft.doc.undoStack.length);
    await clickAt(g.x, g.y);
    await clickAt(to.x, to.y);
    const after = await textAt(id);
    ok(after.tp && near(after.x, to.x, 1e-3) && near(after.y, to.y, 1e-3), `${label}: click the grip, click a point: the text is drawn there`, JSON.stringify(after));
    if (label === 'angular') ok(after.arcs === 1, 'angular: the arc is drawn whole once the text sits inside it', String(after.arcs));
    const undoM = await page.evaluate(() => window.cadcraft.doc.undoStack.length);
    ok(undoM === undoN + 1, `${label}: one undo step`, `${undoN} → ${undoM}`);
  }
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await page.waitForTimeout(200);
  await shot('03-moved');
  await page.evaluate(() => window.cadcraft.doc.undo());
  const back = await textAt(ids.rad);
  ok(!back.tp, 'Undo puts the radius text back', JSON.stringify(back));
  ok(!problems.length, 'no page errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
