#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
// gpu-with: public_html/assets/apps/modelcraft/dev
/**
 * browser-ors441.mjs: ORS4.41, compare a scan with the model at /lab/modelcraft. Cut down from browser-pointcloud.mjs.
 */
/**
 * (was) browser-pointcloud.mjs: MW.974, point clouds at /lab/modelcraft. A made-up scanned room (floor 4 x 3 m every 20 mm with 2 mm noise, two walls) as LAS and E57:
 * import offers the add-on, the cloud shows, a rectangle drawn with snaps lies on the floor, the tape reads the 5 m diagonal, the section box cuts, save and reopen bring the link back.
 *   tools/gpu-remote/run.sh --session mw974 --lab --with public_html/assets/apps/bimcraft/dev/scan-export.js -- tools/modelcraft-test/browser-pointcloud.mjs
 * The add-on is not in the build's addons/index.json, so the test adds it to the list the page is served.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/ors441');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];
const LAZ = path.join(process.cwd(), 'tmp/mw974/room.laz');   // a 4 x 3 m floor every 50 mm, written with laspy (optional)

// the scan (file coordinates, metres): floor, a wall at x = 0 and one at y = 3
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;
const pts = [];
for (let i = 0; i <= 200; i++) for (let j = 0; j <= 150; j++) pts.push([i * 0.02, j * 0.02, rnd() * 0.004]);
for (let j = 0; j <= 150; j += 1) for (let k = 1; k <= 60; k++) pts.push([0, j * 0.02, k * 0.02]);
for (let i = 1; i <= 200; i += 1) for (let k = 1; k <= 60; k++) pts.push([i * 0.02, 3, k * 0.02]);

function las(points) {
  const n = points.length, hdr = Buffer.alloc(227), buf = Buffer.alloc(n * 20), mn = [0, 0, -0.002], mx = [4, 3, 1.2];
  hdr.write('LASF', 0, 'latin1'); hdr[24] = 1; hdr[25] = 2; hdr.writeUInt16LE(227, 94); hdr.writeUInt32LE(227, 96); hdr[104] = 0; hdr.writeUInt16LE(20, 105); hdr.writeUInt32LE(n, 107);
  [0.001, 0.001, 0.001, 0, 0, 0].forEach((v, k) => hdr.writeDoubleLE(v, 131 + 8 * k));
  [mx[0], mn[0], mx[1], mn[1], mx[2], mn[2]].forEach((v, k) => hdr.writeDoubleLE(v, 179 + 8 * k));
  points.forEach((p, i) => { for (let k = 0; k < 3; k++) buf.writeInt32LE(Math.round(p[k] * 1000), i * 20 + 4 * k); });
  return Buffer.concat([hdr, buf]);
}

const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  await ctx.route(/\/assets\/apps\/modelcraft\/dev\/addons\/index\.json/, async (route) => {
    const res = await route.fetch(), j = await res.json();
    if (!j.addons.includes('pointcloud')) j.addons.push('pointcloud');
    await route.fulfill({ response: res, body: JSON.stringify(j) });
  });
  let page;
  const open = async () => {
    page = await ctx.newPage();
    const limited = (m) => /status of 429/.test(m.text());
    page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message + ' :: ' + String(e.stack).split('\n').slice(0, 5).join(' < ')));
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current() && window.ccAddons?.list?.().some((a) => a.id === 'pointcloud'), null, { timeout: 90000 });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
    await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'm' }); });
    await page.selectOption('[data-units]', 'm');
  };
  await open();
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const settled = async () => { await page.waitForFunction(() => { const x = window.ccPointCloud; if (!x?.cloud) return false; const s = x.view.stats(); return s.drawn > 0 && s.loading === 0; }, null, { timeout: 90000 }); await frame(); };
  const importFile = (name, buffer) => page.setInputFiles('[data-file-import]', { name, mimeType: 'application/octet-stream', buffer });
  const state = () => ev(() => window.ccAddons.list().find((a) => a.id === 'pointcloud')?.state);
  /** The screen place of a file point, after looking straight-ish down on the floor. */
  const look = async () => { await ev(() => { const x = window.ccPointCloud, c = x.cloud, T = x.placement().T, m = window.modelcraft; const at = (p) => p.map((v, k) => v - c.origin[k] + T[k]); m.cam.fit({ min: at([0, 0, 0]), max: at([4, 3, 0]) }, [0.15, -0.45, 1]); m.view.invalidate(); }); await frame(); await settled(); };
  const screen = (p, off = [0, 0]) => ev(([p, off]) => { const x = window.ccPointCloud, c = x.cloud, T = x.placement().T, m = window.modelcraft; const w = p.map((v, k) => v - c.origin[k] + T[k]), s = m.cam.project(w), r = m.ui.over.getBoundingClientRect(); return { x: r.left + s[0] + off[0], y: r.top + s[1] + off[1] }; }, [p, off]);
  const clickAt = async (p, off) => { const s = await screen(p, off); await page.mouse.move(s.x, s.y, { steps: 3 }); await page.waitForTimeout(80); await page.mouse.down(); await page.mouse.up(); await frame(); };
  const msg = () => ev(() => window.modelcraft.ui.msg.textContent);
  const inFile = () => ev(() => { const x = window.ccPointCloud, c = x.cloud, T = x.placement().T, m = window.modelcraft.model; const def = m.context([]).def; return [...def.verts.values()].map((v) => v.map((q, k) => q - T[k] + c.origin[k])); });
  const tapeDiagonal = async (label) => {
    await ev(() => window.modelcraft.tools.set('tape'));
    await clickAt([0, 0, 0], [0.4, -0.4]);
    const end = (k) => ev((k) => { const x = window.ccPointCloud, co = x.cloud.origin, T = x.placement().T, p = window.modelcraft.tools.tool[k]; return p && p.map((v, i) => (v - T[i] + co[i]).toFixed(4)).join(' '); }, k);
    console.log('    tape first end (file m): ' + await end('p0'));
    const s2 = await screen([4, 3, 0], [-0.4, 0.4]); await page.mouse.move(s2.x, s2.y, { steps: 3 }); await page.waitForTimeout(100);
    console.log('    tape second end (file m): ' + await end('q'));
    await clickAt([4, 3, 0], [-0.4, 0.4]);
    const said = await msg(), n = Number((/([\d.]+)\s*m\b/.exec(said) || [])[1]);
    ok(Math.abs(n - 5) < 0.03, label + ': the tape reads the 5 m diagonal of the scanned floor', said);
    await ev(() => window.modelcraft.tools.set('select'));
  };

  await importFile('room.las', las(pts));
  await page.waitForSelector('dialog.mc-dialog[open] [data-key="go"]', { timeout: 20000 });
  await page.click('dialog.mc-dialog[open] [data-key="go"]');
  await settled();
  await ev(() => document.querySelector('[data-guide-close]')?.click());
  // the model, placed where the scan sits: a 4 x 3 floor slab grouped, its top at the scan's floor, and a block that the scan never saw
  const made = await ev(async () => {
    const M = await import('/assets/apps/modelcraft/dev/model.js'), mc = window.modelcraft, x = window.ccPointCloud, c = x.cloud, T = x.placement().T;
    const at = (p) => p.map((v, k) => v - c.origin[k] + T[k]);
    const box = (name, p, w, d, h) => mc.model.change(name, (mm) => {
      const had = new Set(mm.root.faces.keys()), edges = new Set(mm.root.edges.keys());
      M.addPolygon(mm.root, M.rectPts(at(p), [1, 0, 0], [0, 1, 0], w, d));
      M.pushPull(mm.root, [...mm.root.faces.keys()].find((k) => !had.has(k)), h);
      mm.makeGroup(mm.root, [...[...mm.root.faces.keys()].filter((k) => !had.has(k)).map((id) => ({ t: 'f', id })), ...[...mm.root.edges.keys()].filter((k) => !edges.has(k)).map((id) => ({ t: 'e', id }))], 'group', name);
    });
    box('Slab', [0, 0, -0.1], 4, 3, 0.1);
    box('Far block', [1, 1, 5], 1, 1, 1);
    mc.afterHistory();
    return [...mc.model.root.insts.values()].map((i) => i.name);
  });
  ok(made.length === 2, 'two groups were made in the model', JSON.stringify(made));
  if (!(await page.isVisible('[data-pc-panel]'))) await page.locator('.shell-addon-section-tog, [role="tab"], summary', { hasText: 'Point clouds' }).first().click({ timeout: 3000 }).catch(() => {});
  ok(await page.isVisible('[data-pc-panel]'), 'the Point clouds panel is open');
  await page.locator('[data-pc-sec="compare"]').evaluate((e) => { e.open = true; e.scrollIntoView(); });
  await ev(() => document.querySelector('[data-pc-sec="compare"]').dispatchEvent(new Event('toggle')));
  const enabled = await ev(() => !document.querySelector('[data-pcx-run]').disabled);
  ok(enabled, 'Compare can be pressed');
  await ev(() => document.querySelector('[data-pcx-run]').click());
  await page.waitForFunction(() => document.querySelectorAll('[data-pcx-row]').length > 0, null, { timeout: 90000 }).catch(() => {});
  const res = await ev(() => ({ out: document.querySelector('[data-pcx-cmp-out]').textContent, legend: document.querySelector('[data-pcx-legend]').textContent, rows: [...document.querySelectorAll('[data-pcx-row]')].map((r) => r.textContent) }));
  console.log(JSON.stringify(res));
  ok(res.rows.length >= 2 && res.rows.some((r) => /Slab/.test(r)) && res.rows.some((r) => /Far block/.test(r)), 'each group has a row in the table');
  ok(/%/.test(res.legend), 'the distance bands show their shares');
  await frame(); await shot('01-compare');
  await ev(() => window.modelcraft.host.setSel([]));
  await page.locator('[data-pcx-row]').first().click();
  ok(await ev(() => window.modelcraft.host.sel.length === 1), 'a row click selects that group');
  ok(!errors.length, 'no page errors', errors.slice(0, 3).join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); } finally {
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
}
process.exit(fail ? 1 : 0);
