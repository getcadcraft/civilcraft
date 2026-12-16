#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shots-site-map.mjs — tutorial pictures for "Put your site on the map" (0.15 MW.695), in the lab, PRO-cad1 layout.
 *   tools/gpu-remote/run.sh --session mw695-doc --lab -- tools/bimcraft-test/shots-site-map.mjs
 * Writes tmp/site-map-{1..4}.png; picture 2 is cropped to its dialog (405,280 to 1195,722) before it becomes site-on-the-map-2.webp.
 * The street map and the buildings are invented (one list draws the tiles and answers the buildings request); no live map service is called.
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
fs.mkdirSync('tmp', { recursive: true });
const LAT0 = 48.0001, LON0 = 9.0002, R = 6378137;
const merc = (lon, lat) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
const ll = (e, n) => [LON0 + e / (111320 * Math.cos(LAT0 * Math.PI / 180)), LAT0 + n / 111320];
// metres east / north of the house's corner: [e, n, width, depth, tags]
const HOUSES = [
  [18, 0, 11, 9, { name: 'Corner house', height: '9' }], [-27, 1, 13, 10, { 'building:levels': '2' }], [1, -37, 15, 9, {}], [34, 1, 9, 9, { height: '6' }],
  [-46, 0, 11, 9, { height: '7' }], [20, -36, 10, 10, { height: '8' }], [-24, -38, 12, 8, { height: '5' }], [-2, 32, 14, 10, { height: '10' }], [24, 33, 12, 9, { height: '7' }], [-30, 31, 11, 11, { height: '6' }],
];
const ROADS = [[-200, -18, 200, -18], [-200, 58, 200, 58], [-62, -200, -62, 200], [54, -200, 54, 200], [-200, -62, 200, -62]];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
const painter = await ctx.newPage(), page = await ctx.newPage();   // the app page last: it stays in front, or screenshots hang
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
async function tile(z, x, y) {
  const span = 2 * Math.PI * R / 2 ** z, x0 = -Math.PI * R + x * span, y1 = Math.PI * R - y * span;
  const toPx = (e, n) => { const [mx, my] = merc(...ll(e, n)); return [(mx - x0) / span * 256, (y1 - my) / span * 256]; };
  const scale = toPx(1, 0)[0] - toPx(0, 0)[0];
  const url = await painter.evaluate(({ roads, houses, scale }) => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#eceae2'; g.fillRect(0, 0, 256, 256);
    for (const [w, color] of [[10, '#b9b5a8'], [8, '#ffffff']]) { g.strokeStyle = color; g.lineWidth = w * scale; for (const [a, b] of roads) { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } }
    g.fillStyle = '#d5cdc0'; g.strokeStyle = '#a79d8d'; g.lineWidth = Math.max(1, 0.25 * scale);
    for (const p of houses) { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); g.stroke(); }
    return c.toDataURL('image/png');
  }, { scale, roads: ROADS.map(([a, b, c, d]) => [toPx(a, b), toPx(c, d)]), houses: HOUSES.map(([e, n, w, h]) => [toPx(e, n), toPx(e + w, n), toPx(e + w, n + h), toPx(e, n + h)]) });
  return Buffer.from(url.split(',')[1], 'base64');
}
async function ring(loc, n, pad = 4, anchor = 'tl') {
  const b = await page.locator(loc).first().boundingBox(); if (!b) { console.log('NO BOX ' + loc); return; }
  await page.evaluate(({ b, pad, n, anchor }) => {
    const host = document.querySelector('dialog[open]') || document.body;
    const add = (css, text) => { const d = document.createElement('div'); d.setAttribute('data-hw-ring', ''); d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' + css; if (text) d.textContent = text; host.appendChild(d); return d; };
    const place = (d, x, y) => { d.style.left = x + 'px'; d.style.top = y + 'px'; const r = d.getBoundingClientRect(); d.style.left = (2 * x - r.left) + 'px'; d.style.top = (2 * y - r.top) + 'px'; };   // a dialog with a transform moves "fixed"
    place(add(`border:3px solid #e8590c;border-radius:6px;box-shadow:0 0 0 2px rgba(255,255,255,.85);box-sizing:border-box;width:${b.width + pad * 2}px;height:${b.height + pad * 2}px`), b.x - pad, b.y - pad);
    const D = 46;
    place(add(`width:${D}px;height:${D}px;box-sizing:border-box;border-radius:50%;background:#e8590c;color:#fff;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);font:700 26px/40px Arial,sans-serif;text-align:center`, String(n)),
      Math.max(4, (anchor[1] === 'r' ? b.x + b.width + pad : b.x - pad) - D / 2), Math.max(4, (anchor[0] === 'b' ? b.y + b.height + pad : b.y - pad) - D / 2));
  }, { b, pad, n, anchor });
}
const shot = async (n) => { await page.screenshot({ path: `tmp/site-map-${n}.png` }); await page.evaluate(() => document.querySelectorAll('[data-hw-ring]').forEach((d) => d.remove())); console.log('shot ' + n); };
try {
  await ctx.addCookies(labCookie());
  let answer = '';
  await page.route('https://tiles.test/**', async (r) => { const m = /(\d+)\/(\d+)\/(\d+)\.png/.exec(r.request().url()); r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: await tile(+m[1], +m[2], +m[3]) }); });
  await page.route('https://overpass-api.de/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: answer }));
  await page.goto(BASE + '/lab/bimcraft?shot=1&workspace=pro-cad1', { waitUntil: 'networkidle' });
  await page.evaluate(() => { for (const k of ['bimcraft.maps', 'bimcraft.sitemap.view', 'cc-site-cache', 'cc-addons:bimcraft']) localStorage.removeItem(k); localStorage.setItem('bimcraft.model.units', 'mm'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Garden Street house'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm'); await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  const mod = (name) => page.evaluate((n) => new URL(n, [...document.scripts].map((s) => s.src).find((u) => /bimcraft\.js/.test(u))).href, name);
  await page.evaluate(async ([u]) => { const B = await import(u); const A = window.bimcraftMass.api, storey = A.S.data.levels.find((l) => l.id === A.S.level).guid; A.commit(B.contextChange([{ kind: 'building', ring: [[0, 0], [12, 0], [12, 8], [0, 8]], height: 3 }], { storey }), { label: 'house', verb: 'Drew' }); }, [await mod('site-ctx-build.js')]);
  await settled();
  // the controls are reached through the DOM, wherever the ribbon puts them; screenshots show what a person sees
  const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  await click('[data-map-open]'); await page.waitForSelector('[data-map-dialog][open]');
  await page.fill('[data-map-url]', 'https://tiles.test/{z}/{x}/{y}.png'); await click('[data-map-add-xyz]');
  await page.check('[data-map-internet]');
  await click('[data-map-dialog] [data-close]');
  await click('[data-mtool="site"]'); await settled(); await page.waitForTimeout(600);
  await click('[data-site-pickmap]'); await page.waitForSelector('[data-sitemap-dialog][open]');
  await page.fill('[data-sitemap-q]', `${LAT0}, ${LON0}`); await click('[data-sitemap-find]');
  await page.evaluate(() => { const v = window.bimcraftSiteMap.pick.view; v.z = 19; window.bimcraftSiteMap.pick.redraw(); });
  await page.waitForTimeout(3000);
  await ring('[data-sitemap-q]', 1, 4, 'tr'); await ring('[data-sitemap-use]', 2, 4, 'bl');
  await shot(1);
  await click('[data-sitemap-use]'); await settled();
  await page.waitForTimeout(1500);
  answer = JSON.stringify({ elements: HOUSES.slice(0, 8).map(([e, n, w, h, tags], i) => ({ type: 'way', id: i + 1, tags: { building: 'yes', ...tags }, geometry: [[e, n], [e + w, n], [e + w, n + h], [e, n + h], [e, n]].map(([x, y]) => { const [lon, lat] = ll(x, y); return { lon, lat }; }) })) });
  await click('[data-site-neighbors]'); await page.waitForSelector('[data-nearby-dialog][open]');
  await click('[data-nearby-dialog] [data-sitemap-addon-on]');
  await page.waitForFunction(() => document.querySelector('[data-nearby-ask]') && !document.querySelector('[data-nearby-ask]').disabled, null, { timeout: 20000 });
  await click('[data-nearby-ask]'); await page.waitForSelector('[data-nearby-item]');
  for (const b of await page.$$('[data-nearby-item]')) await b.check();
  await ring('[data-nearby-ask]', 3, 14, 'tr'); await ring('[data-nearby-add]', 4, 14, 'bl');
  await shot(2);
  await click('[data-nearby-add]'); await settled();
  await page.waitForFunction(() => { window.bimcraftMass.read(); return window.bimcraftMass.state.masses.length === 8; }, null, { timeout: 30000 });
  const look = async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const v = document.querySelector('[data-canvas]').viewer;
      v.frameKeys([...v.allKeys()]);
      const t = v.controls.target.clone(), d = v.camera.position.clone().sub(t).length() * 0.9;
      v.camera.position.copy(t).addScaledVector(v.camera.position.clone().set(0.55, 0.75, 0.8).normalize(), d); v.controls.update(); v.render();
    });
    await page.waitForTimeout(2500);
  };
  const view3d = page.getByRole('button', { name: '3D', exact: true }).first();
  if (await view3d.count()) await view3d.click().catch(() => {});
  await page.waitForTimeout(1500); await look();
  const one = await page.evaluate(() => window.bimcraftMass.state.masses.find((m) => /Corner house/.test(m.name)).id);
  await page.evaluate((id) => { const A = window.bimcraftMass.api; A.host.select?.([A.kb() + id]); window.bimcraftPlan.view.setSelection?.([A.kb() + id]); A.renderProps(); }, one);
  await page.waitForSelector('[data-mass-develop]', { state: 'attached' }); await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelector('[data-mass-develop]').scrollIntoView({ block: 'center' }));
  await ring('[data-mass-develop]', 5, 16, 'tr');
  await shot(3);
  await click('[data-mass-develop]'); await settled(); await page.waitForTimeout(2000); await look();
  await page.evaluate(() => { const add = (css, text) => { const d = document.createElement('div'); d.setAttribute('data-hw-ring', ''); d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;' + css; if (text) d.textContent = text; document.body.appendChild(d); };
    add('border:3px solid #e8590c;border-radius:6px;box-shadow:0 0 0 2px rgba(255,255,255,.85);left:848px;top:566px;width:112px;height:112px');
    add('width:46px;height:46px;border-radius:50%;background:#e8590c;color:#fff;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);font:700 26px/40px Arial,sans-serif;text-align:center;left:937px;top:543px', '6'); });
  await shot(4);
} catch (e) { console.log('FAIL ' + e.stack); process.exitCode = 1; await page.screenshot({ path: 'tmp/site-map-fail.png' }).catch(() => {}); } finally { await browser.close(); }
console.log('page errors: ' + (problems.join(' | ') || 'none'));
