#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ex-detail-verdict-1207.mjs — FX.871: the connection check's one-line verdict must never sit over the table of checks.
 * Opens the sample frame in the lab, makes an end plate connection EN-ready with 300 kN shear, and for each layout x panel width
 * compares the bounding rectangles of the table rows and the verdict line.
 *   flock /var/lock/cmp-browser.lock node tools/detailcraft-test/browser-ex-detail-verdict-1207.mjs [--tag dcverdict] [--shots dir] [--base https://getcadcraft.com]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'https://getcadcraft.com'), TAG = arg('--tag', 'dcverdict'), SHOTS = arg('--shots', path.join(REPO, 'tmp/shots/msg1207-ex-detail-verdict'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const t0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const sess = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const rectsJs = () => {
  const box = document.querySelector('[data-joint-check]');
  if (!box) return null;
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, b: b.bottom, r: b.right }; };
  const rows = [...box.querySelectorAll('[data-joint-row]')].map(r);
  const head = box.querySelector('[data-joint-table] thead');
  const table = box.querySelector('[data-joint-table]');
  const v = box.querySelector('[data-joint-state]');
  const vr = r(v);
  const hit = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b - 0 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 0.5 && Math.min(a.r, b.r) - Math.max(a.x, b.x) > 0.5;
  // every box in the check block against the verdict, and every row against the verdict
  const clash = rows.filter((x) => hit(x, vr)).length + (head && hit(r(head), vr) ? 1 : 0);
  // overflow: rows wider than the panel (scroll box or clipped ancestor)
  const wrap = table.parentElement;
  const wb = wrap.getBoundingClientRect();
  const props = document.querySelector('[data-props]');
  const pb = props ? props.getBoundingClientRect() : wb;
  // is the row's right edge visible inside its nearest scrolling or clipping ancestor?
  let clip = null;
  for (let e = table.parentElement; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (/(auto|scroll|hidden|clip)/.test(cs.overflowX)) { clip = e; break; } }
  const cb = clip ? clip.getBoundingClientRect() : { x: 0, r: innerWidth };
  const tb = r(table);
  return { n: rows.length, clash, verdict: vr, state: v.dataset.jointState, tableBottom: tb.b, tableRight: tb.r, tableW: tb.w, verdictAbove: vr.y >= tb.b - 0.5 || vr.b <= tb.y + 0.5,
    clipRight: cb.r, clipScrolls: !!clip && clip.scrollWidth > clip.clientWidth + 1, tableBeyondClip: tb.r > cb.r + 1, panelW: pb.width, text: v.textContent,
    lastRowBottom: rows.length ? rows[rows.length - 1].b : 0, rowsH: rows.map((x) => Math.round(x.h)) };
};
async function open(ws) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); window.showOpenFilePicker = undefined; } catch (e) { /* none */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(`${BASE}/lab/detailcraft${ws ? '?workspace=' + ws : ''}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.model, null, { timeout: 30000 });
  await page.evaluate(() => window.detailcraft.act('sample'));
  await page.waitForFunction(() => window.detailcraft.model.state.members.length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(600);
  return { ctx, page };
}
const kinds = {};
async function prep(page, type) {
  // pick a connection of this type, make it EN-ready with 300 kN shear, select it, with the EN design code on
  const id = await page.evaluate((ty) => {
    const d = window.detailcraft, m = d.model;
    let c = m.state.connections.find((x) => x.type === ty) || null;
    if (!c && ty === 'sheartab') {     // not in the sample: a fin plate far from the sample frame (as browser-joint-en.mjs)
      const col = m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [30000, 0, 0], end: [30000, 0, 3000] }));
      const beam = m.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S235', start: [30000, 0, 3000], end: [34000, 0, 3000] }));
      m.change('c2', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [34000, 0, 0], end: [34000, 0, 3000] }));
      const cid = m.change('j', (tx) => tx.addConnection({ type: 'sheartab', beam, end: 'start', column: col, params: { tp: 10, width: 90, rows: 2, pitch: 60, edge: 40, ev: 0, gap: 10, eh: 50, boltD: 20, hole: 22, weld: 5.7, boltClass: '8.8', plateGrade: 'S355', forceV: 300 } }));
      c = m.state.connections.find((x) => x.id === cid);
    }
    if (!c && ty === 'gusset') {
      const col = m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [30000, 0, 0], end: [30000, 0, 3000] }));
      const brace = m.change('br', (tx) => tx.addMember({ type: 'brace', profile: 'L100x100x10', material: 'S235', start: [30000, 0, 0], end: [33000, 0, 3000] }));
      const cid = m.change('j', (tx) => tx.addConnection({ type: 'gusset', brace, end: 'start', support: col }));
      c = m.state.connections.find((x) => x.id === cid);
    }
    if (!c) return null;
    m.change('en', (tx) => {
      const a = { bases: 'fixed', beamEnds: 'rigid', braces: 'pinned', combos: [], supports: [], ends: [], ...JSON.parse(JSON.stringify(tx.s.analysis || {})) };
      a.design = { ...(a.design || {}), code: 'en', grade: 'S355' };
      tx.s.analysis = a;
      tx.updateConnection(c.id, { boltClass: '8.8', plateGrade: 'S355', forceV: 300 });
    });
    d.select({ kind: 'conn', id: c.id });
    return c.id;
  }, type);
  return id;
}
try {
  const types = await (async () => { const { ctx, page } = await open(''); const r = await page.evaluate(() => [...new Set(window.detailcraft.model.state.connections.map((c) => c.type))]); await ctx.close(); return r; })();
  console.log('connection types in the sample: ' + types.join(', '));
  const LAYOUTS = (arg('--layouts', 'pro-cad1,classic')).split(',');
  const WIDTHS = [null, 420, 340, 280];     // null = the default panel width
  for (const ws of LAYOUTS) {
    const { ctx, page } = await open(ws === 'classic' ? '' : ws);
    for (const ty of (arg('--types', 'endplate')).split(',')) {
      const id = await prep(page, ty);
      if (!id) { console.log('  (no ' + ty + ' in the sample)'); continue; }
      for (const w of WIDTHS) {
        await page.evaluate((ww) => {
          const p = document.querySelector('[data-props]');
          const host = p.closest('.ws-palette, .ws-pal, aside') || p.parentElement;
          if (ww) { host.style.width = ww + 'px'; host.style.maxWidth = ww + 'px'; host.style.flex = '0 0 ' + ww + 'px'; } else { host.style.width = ''; host.style.maxWidth = ''; host.style.flex = ''; }
        }, w);
        await page.waitForSelector('[data-joint-state]', { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(400);
        await page.locator('[data-joint-check]').first().scrollIntoViewIfNeeded().catch(() => {});
        const q = await page.evaluate(rectsJs);
        const name = `${ws}-${ty}-${w || 'default'}`;
        if (!q) { ok(false, name + ': no check block'); continue; }
        console.log(`  ${name}: panel ${Math.round(q.panelW)}px table ${Math.round(q.tableW)}px rows ${q.n} clash ${q.clash} verdictAbove/below ${q.verdictAbove} tableBeyondClip ${q.tableBeyondClip} scrolls ${q.clipScrolls}`);
        ok(q.n >= 4, name + ': ' + q.n + ' check rows');
        ok(q.clash === 0 && q.verdictAbove, name + ': the verdict box overlaps no table row (clash ' + q.clash + ')');
        ok(!q.tableBeyondClip || q.clipScrolls, name + ': the table stays inside the panel or scrolls inside it');
        await page.locator('[data-joint-check]').first().screenshot({ path: path.join(SHOTS, name + '.png') }).catch(() => {});
      }
      // a failing verdict: over 1 (9000 kN), no overlap, marked by a symbol and a wider bar as well as the colour
      const pre = {};
      for (const [k, v] of [['pass', 20], ['fail', 9000]]) {
        await page.evaluate(([cid, f, ty]) => window.detailcraft.model.change('f', (tx) => tx.updateConnection(cid, ty === 'gusset' ? { forceV: f, forceN: f } : { forceV: f })), [id, v, ty]);
        await page.evaluate((cid) => window.detailcraft.select({ kind: 'conn', id: cid }), id);
        await page.waitForSelector(`[data-joint-state="${k === 'pass' ? 'ok' : 'fail'}"]`, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(300);
        const q = await page.evaluate(rectsJs);
        pre[k] = await page.evaluate(() => { const e = document.querySelector('[data-joint-state]'); return { before: getComputedStyle(e, '::before').content, bar: getComputedStyle(e).borderLeftWidth, text: e.textContent }; });
        ok(q && q.clash === 0 && q.verdictAbove, `${ws}-${ty} ${k}: the verdict overlaps no row (${q && q.clash})`);
        await page.locator('[data-joint-check]').first().screenshot({ path: path.join(SHOTS, `${ws}-${ty}-verdict-${k}.png`) }).catch(() => {});
      }
      ok(pre.pass.before !== pre.fail.before && pre.pass.bar !== pre.fail.bar, `${ws}-${ty}: pass and fail differ by a symbol (${pre.pass.before} / ${pre.fail.before}) and bar width (${pre.pass.bar} / ${pre.fail.bar}), not only by color`);
      ok(/checks pass/.test(pre.pass.text) && /over 1/.test(pre.fail.text), `${ws}-${ty}: the words say pass / over 1`);
      if (ws === 'pro-cad1') await page.screenshot({ path: path.join(SHOTS, `full-${ws}-${ty}.png`) });
    }
    await ctx.close();
  }
} finally { await browser.close(); }
ok(problems.length === 0, 'no console errors: ' + problems.slice(0, 3).join(' | '));
console.log(`\n${pass} ok, ${fail} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(fail ? 1 : 0);
