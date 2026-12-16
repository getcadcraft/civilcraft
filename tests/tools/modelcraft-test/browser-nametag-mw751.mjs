#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-nametag-mw751.mjs: MW.751, a name and a logo on the Name tag starter model at /lab/modelcraft: the plain tag as before,
 * a name alone, an SVG logo left of the name at 12 mm, a PNG logo above it, a JPG, one Undo each, a copy kept in My shapes, a file
 * that is not a picture, and the print check.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw751 --lab -- tools/modelcraft-test/browser-nametag-mw751.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw751');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0, limited = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? '  [' + d + ']' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? '  [' + d + ']' : '')); } };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('cc-mc-my-shapes'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() !== 'error' || /WebGL|GPU stall|GL_|favicon/i.test(m.text())) return; if (/429/.test(m.text())) limited++; else errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400 && r.status() !== 429) console.log('  (HTTP ' + r.status() + ' ' + r.url().replace(BASE, '') + ')'); });
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 120000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  await page.selectOption('[data-units]', 'mm');
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    window.__load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f);
    window.__M = await window.__load('model\\.js');
  });
  // the top-level groups and what is in them, in mm
  const tags = () => ev(() => {
    const mc = window.modelcraft, m = mc.model, c = m.context([]), I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const mm = (bb) => (bb ? { min: bb.min.map((v) => +(v * 1000).toFixed(3)), max: bb.max.map((v) => +(v * 1000).toFixed(3)) } : { min: [NaN, NaN, NaN], max: [NaN, NaN, NaN], empty: true });
    return [...c.def.insts.values()].map((i) => { const g = m.def(i.def); return { name: g.name, parts: [...g.insts.values()].map((k) => { const d = m.def(k.def); const s = d.mesh ? null : window.__M.solidInfo(d); return { name: d.name, ...mm(m.bbox(d, k.m)), solid: s ? s.closed : true }; }), ...mm(m.bbox(g, I)) }; });
  });
  const status = () => ev(() => document.querySelector('[data-sh-tag-size]')?.textContent || '');
  const said = () => ev(() => document.body.innerText);
  const undo = async () => { await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await frame(); };
  const insert = async (n) => { await page.click('[data-sh-insert]'); await page.waitForFunction((k) => window.modelcraft.model.context([]).def.insts.size === k, n, { timeout: 30000 }).catch(() => {}); await frame(); };
  const preview = async () => { await page.waitForSelector('[data-sh-tag-view]:not([hidden]) canvas:not([hidden])', { timeout: 30000 }); await frame(); };
  const look = () => ev(() => { const mc = window.modelcraft; if (mc.model.context([]).def.insts.size) mc.cam.fit(mc.model.bbox(), [-0.15, -0.55, 0.82]); mc.host.changed(); });
  const ink = () => ev(() => { const c = document.querySelector('[data-sh-tag-view] canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 80) n++; return n; });
  const file = async (name, mimeType, buffer) => { await page.setInputFiles('[data-sh-tag="file"]', { name, mimeType, buffer }); await frame(); };
  const loaded = (name) => page.waitForFunction((n) => document.querySelector('[data-sh-tag-loaded]')?.textContent.includes(n), name, { timeout: 30000 });
  const picture = (type) => ev((t) => { const c = document.createElement('canvas'); c.width = 600; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 300); g.fillStyle = '#000'; g.beginPath(); g.arc(150, 150, 110, 0, 7); g.arc(150, 150, 55, 0, 7, true); g.fill(); g.fillRect(320, 40, 220, 220); return c.toDataURL(t, 0.92).split(',')[1]; }, type);

  const btn = page.locator('[data-tool="shapes"]:visible, [data-cmd="draw.shapes"]:visible').first();
  if (await btn.count()) await btn.click(); else { console.log('  (no visible Shapes button: tool set by code)'); await ev(() => window.modelcraft.tools.set('shapes')); }
  await page.waitForSelector('[data-sh-panel]');
  await page.click('[data-sh-group="starters"]');
  await page.click('[data-sh-pick="starter:nameTag"]');

  // 1. neither: the tag as before
  ok(await page.isVisible('[data-sh-tag="name"]') && await page.isVisible('[data-sh-tag="file"]'), 'the Name tag card has a Name line and a Logo section');
  ok(!(await page.isVisible('[data-sh-tag-view]')), 'no preview while there is neither a name nor a logo');
  await insert(1);
  let t = await tags();
  ok(t.length === 1 && t[0].parts.length === 2, 'plain tag: a group of plate and ring', JSON.stringify(t[0]?.parts.map((p) => p.name)));
  ok(t[0].min.join() === '-62,-25,0' && t[0].max.join() === '45,25,3', 'plain tag: the same size as before', t[0].min.join() + ' / ' + t[0].max.join());
  await undo();
  ok((await tags()).length === 0, 'one Undo takes the plain tag away');

  // 2. a name only
  await page.fill('[data-sh-tag="name"]', 'Anna');
  await preview();
  ok(/90.*50/.test(await status()) && await ink() > 100, 'preview with the name, plate 90 by 50 mm', await status());
  await insert(1);
  t = await tags();
  let p = t[0]?.parts || [];
  ok(p.length === 3 && p[2].solid && Math.abs(p[2].min[2] - 3) < 1e-3 && Math.abs(p[2].max[2] - 4) < 1e-3, 'name only: a closed solid standing 1 mm on the plate', JSON.stringify(p[2]));
  ok(p[2] && p[2].max[0] - p[2].min[0] > 20 && Math.abs(p[2].max[1] - p[2].min[1] - 11.4) < 0.3, 'letters 10 mm high (plus the line width)', JSON.stringify(p[2]));
  await look(); await frame(); await shot('1-name');
  await undo();
  ok((await tags()).length === 0, 'one Undo takes the named tag away');

  // 3. an SVG logo left of the name at 12 mm
  await file('mark.svg', 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50,0 L100,100 L0,100 Z"/><circle cx="50" cy="65" r="18" fill="#ffffff"/><path d="M0,0 L20,20" fill="none" stroke="red"/></svg>'));
  await loaded('mark.svg');
  ok(/Parts left out[^\n]*1/.test(await said()), 'the line without a fill is left out and said so');
  await page.fill('[data-sh-tag="logoHeight"]', '12 mm'); await page.press('[data-sh-tag="logoHeight"]', 'Tab');
  await page.selectOption('[data-sh-tag="side"]', 'left');
  await preview();
  await shot('2-card-svg-left');
  await insert(1);
  t = await tags(); p = t[0]?.parts || [];
  const [, , nm, lg] = p;
  ok(p.length === 4 && nm.solid && lg.solid, 'SVG left: plate, ring, name and logo, both closed solids', JSON.stringify(p.map((q) => q.name)));
  ok(lg && Math.abs(lg.max[1] - lg.min[1] - 12) < 0.02 && Math.abs(lg.max[0] - lg.min[0] - 12) < 0.05, 'the logo is 12 mm high and 12 wide', JSON.stringify(lg));
  ok(lg && lg.max[0] < nm.min[0] && Math.abs(lg.min[2] - 3) < 1e-3 && Math.abs(lg.max[2] - 4) < 1e-3, 'left of the name, raised like the letters');
  ok(p[1].max[0] > p[0].min[0] && p[1].min[0] < p[0].min[0], 'the ring is at the left end and joins the plate');
  await look(); await frame(); await shot('3-svg-left');
  await undo();
  ok((await tags()).length === 0, 'one Undo takes the whole tag with logo away');

  // 4. a PNG logo above the name
  await file('mark.png', 'image/png', Buffer.from(await picture('image/png'), 'base64'));
  await loaded('mark.png');
  await page.fill('[data-sh-tag="logoHeight"]', '30 mm'); await page.press('[data-sh-tag="logoHeight"]', 'Tab');
  await page.selectOption('[data-sh-tag="side"]', 'above');
  await preview(); await page.waitForTimeout(300);
  ok(/Plate/.test(await status()), 'preview names the plate size', await status());
  await insert(1);
  t = await tags(); p = t[0]?.parts || [];
  ok(p.length === 4 && p[3].solid && Math.abs(p[3].max[1] - p[3].min[1] - 30) < 0.05, 'PNG: a closed logo solid 30 mm high', JSON.stringify(p[3]));
  ok(p[3] && p[3].min[1] > p[2].max[1], 'above the name');
  ok(p[0].max[1] - p[0].min[1] > 55 && p[0].max[1] >= p[3].max[1] + 5.9 && p[0].min[1] <= p[2].min[1] - 5.9, 'the plate grew to fit', JSON.stringify([p[0].min, p[0].max]));
  await look(); await frame(); await shot('4-png-above');

  // 5. a kept copy in My shapes keeps the letters and the logo
  await ev(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.context([]).def.insts.keys()][0] }]); });
  await page.click('[data-sh-group="mine"]');
  await page.fill('[data-sh-keep-name]', 'my tag');
  await page.click('[data-sh-keep-btn]');
  await page.waitForSelector('[data-sh-pick^="mine:"]');
  await undo();
  ok((await tags()).length === 0, 'the original tag is undone');
  await insert(1);
  t = await tags(); p = t[0]?.parts || [];
  ok(p.length === 4 && p.every((q) => !q.empty) && p[2].solid && p[3].solid && /Anna/.test(p[2].name), 'the copy from My shapes has plate, ring, name and logo', JSON.stringify(t));
  console.log('  (defs) ' + await ev(() => [...window.modelcraft.model.defs.values()].map((d) => d.id + ':' + d.name + ':' + d.kind + ':i' + d.insts.size + ':f' + d.faces.size + (d.mesh ? ':mesh' : '')).join(' ')));
  await undo();

  // 6. a JPG, a logo alone, a bad file, remove, the print check
  await page.click('[data-sh-group="starters"]');
  await page.click('[data-sh-pick="starter:nameTag"]');
  ok(await page.inputValue('[data-sh-tag="name"]') === 'Anna' && await page.isVisible('[data-sh-tag-loaded]'), 'the name and logo are still in the card after another tab');
  await file('mark.jpg', 'image/jpeg', Buffer.from(await picture('image/jpeg'), 'base64'));
  await loaded('mark.jpg');
  await page.fill('[data-sh-tag="name"]', '');
  await page.fill('[data-sh-tag="logoHeight"]', '20'); await page.press('[data-sh-tag="logoHeight"]', 'Tab');
  await preview();
  await file('notes.png', 'image/png', Buffer.from('this is not a picture'));
  await page.waitForFunction(() => /not an SVG, PNG or JPG/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  ok(/not an SVG, PNG or JPG/.test(await said()) && /mark\.jpg/.test(await page.textContent('[data-sh-tag-loaded]')), 'a file that is not a picture is refused, the logo stays');
  await insert(1);
  t = await tags(); p = t[0]?.parts || [];
  ok(p.length === 3 && p[2].solid && Math.abs(p[2].max[1] - p[2].min[1] - 20) < 0.1 && Math.abs(p[2].min[0] + p[2].max[0]) < 0.5, 'JPG, logo alone: centered, 20 mm high', JSON.stringify(p[2]));
  await ev(() => document.querySelector('[data-export="print3d"]').click());
  await page.waitForSelector('[data-print-ok]', { timeout: 90000 });
  const pc = await ev(() => { const v = document.querySelector('[data-print-ok]'); return { ok: v.dataset.printOk, text: v.textContent }; });
  ok(pc.ok === '1', 'the print check passes', pc.text);
  await page.keyboard.press('Escape'); await ev(() => document.querySelectorAll('.modal.show [data-bs-dismiss="modal"], dialog[open] [data-close]').forEach((x) => x.click())); await frame();
  await undo();
  await ev(() => window.modelcraft.tools.set('shapes')); await page.waitForSelector('[data-sh-panel]');
  await page.click('[data-sh-remove], [data-sh-tag-remove]');
  await frame();
  ok(!(await page.isVisible('[data-sh-tag-view]')), 'Remove logo with no name: the plain tag again');
  await insert(1);
  t = await tags();
  ok(t[0]?.parts.length === 2 && t[0].max.join() === '45,25,3', 'and it is placed as before');
  await shot('5-end');
  ok(errors.length === 0, 'no console errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack);
} finally {
  await browser.close();
}
console.log(`429 rate-limit console lines set aside: ${limited}`);
console.log(`browser-nametag-mw751: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
