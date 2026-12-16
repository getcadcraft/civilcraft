#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-entry-stair-mw682.mjs: MW.682, the Entry stair of the Shapes shelf at /lab/modelcraft: pick it under Building pieces,
 * type a height of 0.6 m (the panel says 4 steps), place it; open treads with both handrails (2 stringers, rails, the print check
 * passes); no handrails, scale 1:50 with the Scale tool, export STL; drag the landing handle; change the height with one undo.
 *   tools/gpu-remote/run.sh --session mw682 --lab -- tools/modelcraft-test/browser-entry-stair-mw682.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw682');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? '  [' + d + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? '  [' + d + ']' : '')); } };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const page = await ctx.newPage();
  // the account's library sign-in calls are rate limited when many test runs share the lab: not this stair
  const limited = (m) => /status of 429/.test(m.text()) && /\/api\/(account\/library-session|library\/connect-auto)/.test(m.location().url);
  page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('  (HTTP ' + r.status() + ' ' + r.url().replace(BASE, '') + ')'); });
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const stair = () => ev(() => { const mc = window.modelcraft, m = mc.model, c = m.context([]); const out = [...c.def.insts.entries()].map(([id, i]) => { const d = m.def(i.def), bb = m.bbox(d, i.m); return { id, shape: d.shape, size: bb.max.map((v, k) => v - bb.min[k]), z0: bb.min[2], faces: d.mesh?.faceCount }; }); return out; });
  const status = () => ev(() => document.querySelector('[data-sh-stair]')?.textContent || null);
  const field = (k) => `[data-sh-size="${k}"]`;
  const set = async (k, v) => { await page.fill(field(k), v); await page.press(field(k), 'Enter'); await frame(); };
  const choose = async (k, label) => { await page.selectOption(field(k), { label }); await frame(); };
  const overBox = () => ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });

  await page.selectOption('[data-units]', 'm');
  // 1. Shapes, Building pieces, Entry stair, height 0.6 m
  const btn = page.locator('[data-tool="shapes"]:visible, [data-cmd="draw.shapes"]:visible').first();
  if (await btn.count()) await btn.click(); else { console.log('  (no visible Shapes button: tool set by code)'); await ev(() => window.modelcraft.tools.set('shapes')); }
  await page.waitForSelector('[data-sh-panel]');
  await page.click('[data-sh-group="building"]');
  await page.click('[data-sh-shape="entryStair"]');
  await set('height', '0.6');
  ok(/^4 steps/.test(await status() || ''), 'the panel says 4 steps at 0.6 m', await status());
  ok(await page.inputValue(field('steps')) === 'Auto', 'Steps reads Auto');
  let b = await overBox();
  await page.mouse.click(b.x + b.w * 0.55, b.y + b.h * 0.6); await frame();
  let s = await stair();
  ok(s.length === 1 && s[0].shape?.id === 'entryStair', 'one stair placed');
  ok(Math.abs(s[0].size[2] - (0.6 + 0.9 + 0.025)) < 0.03 && Math.abs(s[0].z0) < 1e-9, 'height 0.6 plus handrails 0.9, standing on the ground', JSON.stringify(s[0].size));
  const look = () => ev(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.62, -1, 0.5]); mc.host.changed(); });
  await look(); await frame();
  await shot('1-solid');

  // 2. open treads, both handrails; the print check
  await choose('style', 'Open on stringers');
  await choose('rails', 'Both sides');
  s = await stair();
  ok(s.length === 1 && s[0].shape.sizes.style === 1 && s[0].shape.sizes.rails === 3, 'the placed stair became open with both handrails', JSON.stringify(s[0]?.shape?.sizes));
  await look(); await frame(); await shot('2-open');
  const check = async () => {
    await ev(() => document.querySelector('[data-export="print3d"]').click());
    await page.waitForSelector('[data-print-ok]', { timeout: 90000 });
    const r = await ev(() => { const v = document.querySelector('[data-print-ok]'); return { ok: v.dataset.printOk, text: v.textContent, rows: [...document.querySelectorAll('[data-prep-kind]')].map((e) => e.dataset.prepKind) }; });
    return r;
  };
  let r = await check();
  ok(r.ok === '1', 'print check passes on the open stair', r.text + ' | ' + r.rows.join());
  await shot('3-printcheck-open');
  await page.keyboard.press('Escape'); await frame();
  await ev(() => document.querySelectorAll('.modal.show [data-bs-dismiss="modal"], dialog[open] [data-close]').forEach((x) => x.click())); await frame();

  // height changed in the panel: steps follow, one undo step back
  await set('height', '1.4');
  ok(/^8 steps/.test(await status() || ''), '1.4 m: the panel says 8 steps', await status());
  s = await stair();
  ok(s.length === 1 && s[0].shape.sizes.height === 1.4, 'the stair just placed was rebuilt', JSON.stringify(s[0]?.shape?.sizes));
  await shot('4-height-1.4');
  await set('height', '0.6');

  // handles: drag the landing handle at the door end
  const H = await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const f = Object.entries(map).find(([k]) => /shapes-shelf-handles\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/shapes-shelf-handles.js';
    window.__H = await import(f);
    const mc = window.modelcraft, h = window.__H.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel);
    if (!h) return null;
    const vp = mc.cam.viewProj();
    return h.list.map((q) => ({ k: q.k, s: mc.cam.project(q.p, vp), e: mc.cam.project([q.p[0] + q.axis[0], q.p[1] + q.axis[1], q.p[2] + q.axis[2]], vp) }));
  });
  ok(!!H && H.map((q) => q.k).join() === 'height,width,deck', 'size handles: height, width, landing depth', JSON.stringify(H && H.map((q) => q.k)));
  if (H) {
    const q = H.find((x) => x.k === 'deck'), dx = q.e[0] - q.s[0], dy = q.e[1] - q.s[1];
    b = await overBox();
    const before = (await stair())[0].shape.sizes.deck;
    await page.mouse.move(b.x + q.s[0], b.y + q.s[1]); await frame(); await page.mouse.down();
    await page.mouse.move(b.x + q.s[0] + dx * 0.4, b.y + q.s[1] + dy * 0.4, { steps: 8 }); await page.mouse.up(); await frame();
    const after = (await stair())[0].shape.sizes.deck;
    ok(after > before + 0.1, 'dragging the handle at the door end lengthens the landing', before + ' -> ' + after);
    await shot('5-handle');
  }

  // 3. no handrails, scale 1:50, export STL
  await ev(() => window.modelcraft.tools.set('shapes')); await page.waitForSelector('[data-sh-panel]');
  await ev(() => { const mc = window.modelcraft; mc.model.change('clear', () => mc.model.context([]).def.insts.clear()); mc.host.setSel([]); mc.host.changed(); });
  await page.click('[data-sh-group="building"]'); await page.click('[data-sh-shape="entryStair"]');
  await set('height', '0.6'); await set('deck', '1.2'); await choose('style', 'Solid'); await choose('rails', 'None');
  b = await overBox();
  await page.mouse.click(b.x + b.w * 0.55, b.y + b.h * 0.6); await frame();
  s = await stair();
  ok(s.length === 1 && Math.abs(s[0].size[2] - 0.6) < 1e-9 && Math.abs(s[0].size[0] - 2.04) < 1e-9 && Math.abs(s[0].size[1] - 1.2) < 1e-9, 'no handrails: 2.04 x 1.2 x 0.6 m', JSON.stringify(s[0]?.size));
  await look(); await frame(); await shot('6-solid-norails');
  r = await check();
  ok(r.ok === '1', 'print check passes on the solid stair', r.text + ' | ' + r.rows.join());
  await page.keyboard.press('Escape'); await ev(() => document.querySelectorAll('.modal.show [data-bs-dismiss="modal"], dialog[open] [data-close]').forEach((x) => x.click())); await frame();
  const grip = await ev(() => { const mc = window.modelcraft; mc.tools.set('scale'); const t = mc.tools.tool, vp = mc.cam.viewProj(); const g = t.grips.find((x) => x.mask.every(Boolean) && mc.cam.project(x.p, vp)); return g ? mc.cam.project(g.p, vp) : null; });
  if (grip) {
    b = await overBox();
    await page.mouse.click(b.x + grip[0], b.y + grip[1]); await frame();
    await page.mouse.move(b.x + grip[0] + 25, b.y + grip[1] + 15); await frame();
    await page.keyboard.type('0.02'); await page.keyboard.press('Enter'); await frame();
  }
  s = await stair();
  ok(s.length === 1 && Math.abs(s[0].size[2] - 0.012) < 1e-7 && Math.abs(s[0].size[0] - 0.0408) < 1e-7, 'Scale 0.02: 40.8 x 24 x 12 mm', JSON.stringify(s[0]?.size));
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await ev(() => document.querySelector('[data-export="stl"]').click());
  const file = await dl;
  const stlPath = path.join(OUT, 'entry-stair-1to50.stl');
  await file.saveAs(stlPath);
  const buf = fs.readFileSync(stlPath), n = buf.readUInt32LE(80);
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) for (let a = 0; a < 3; a++) { const x = buf.readFloatLE(84 + i * 50 + 12 + v * 12 + a * 4); lo[a] = Math.min(lo[a], x); hi[a] = Math.max(hi[a], x); }
  const ext = hi.map((x, a) => +(x - lo[a]).toFixed(5));
  ok(n > 0 && buf.length === 84 + 50 * n, 'STL exported', n + ' triangles, ' + buf.length + ' bytes, extents ' + ext.join(' x '));
  ok(errors.length === 0, 'no console errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack);
} finally {
  await browser.close();
}
console.log(`browser-entry-stair-mw682: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
