#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-orbit-style.mjs — MW.1782 on /lab/modelcraft: how a drag turns the view (upright, free, around the vertical only),
 * Level view, a rolled scene, the view cube, orbit about the selection, and BimCraft's copy of the camera.
 *
 *   tools/gpu-remote/run.sh --session mw1782 --lab --with tmp/mw1782 --timeout 270 -- tools/modelcraft-test/browser-orbit-style.mjs ip=<this server>
 * gpu-with: tmp/mw1782
 * When tmp/mw1782/camera.before.js is there (camera.js as it was before), the same upright drags are also run against it.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mc-orbit-style');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ip = (process.argv.find((a) => a.startsWith('ip=')) || '').slice(3);   // the workstation: this server's lab, not the public name's
const browser = await launch({ webgl: true, args: ip ? [`--host-resolver-rules=MAP getcadcraft.com ${ip}`] : [] });
const errors = [];
async function open(before = null) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'no-preference', ignoreHTTPSErrors: !!ip });
  await ctx.addCookies(labCookie());
  await ctx.route(/\/api\/(account\/library-session|library\/|v1\/)/, (r) => r.abort());   // no account settings in or out: the test account is shared
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  let served = 0;
  if (before) await page.route(/\/modelcraft\/dev\/camera\.js/, (r) => { served++; return r.fulfill({ status: 200, contentType: 'text/javascript', body: before }); });
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft;
    mc.model.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
    mc.cam.fit(mc.model.bbox(), [-0.62, -1, 0.45]); mc.afterHistory(); mc.view.invalidate();
  });
  await page.keyboard.press('Escape');
  await sleep(1200);
  await page.evaluate(() => document.querySelector('.mc-hint')?.remove());   // the start card covers part of the view
  return { ctx, page, served: () => served };
}
const rect = (page) => page.$eval('[data-over]', (n) => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const cam = (page) => page.evaluate(() => { const c = window.modelcraft.cam, a = c.axes(); return { eye: c.eye.slice(), target: c.target.slice(), up: c.up && c.up.slice(), x: a.x, y: a.y, z: a.z, d: c.distance, style: c.orbitStyle }; });
async function drag(page, points) {
  const r = await rect(page), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  await page.mouse.move(cx + points[0][0], cy + points[0][1]);
  const under = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e?.hasAttribute('data-over') ? '' : (e ? e.tagName + '.' + e.getAttribute('class') : 'none'); }, [cx + points[0][0], cy + points[0][1]]);
  if (under) console.log('    drag starts on', under, points[0]);
  await page.mouse.down({ button: 'middle' });
  for (const [x, y] of points.slice(1)) await page.mouse.move(cx + x, cy + y);
  await page.mouse.up({ button: 'middle' });
  await sleep(120);
}
const line = (a, b, n = 8) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
const circle = (R, turns = 1) => Array.from({ length: 33 }, (_, i) => [R * Math.cos(i / 32 * 2 * Math.PI * turns), R * Math.sin(i / 32 * 2 * Math.PI * turns)]);
const hash = async (page, name) => { const r = await rect(page); await sleep(600); const png = await page.screenshot({ clip: { x: r.x + 160, y: r.y + 100, width: r.w - 320, height: r.h - 200 }, path: path.join(OUT, name + '.png') }); return crypto.createHash('sha1').update(png).digest('hex').slice(0, 12); };
const settings = async (page) => { await page.keyboard.press('Control+Comma'); await page.waitForSelector('[data-app-settings][open]'); };
const setStyle = async (page, v) => { await settings(page); await page.$eval('[data-app-settings] select[name="mcOrbitStyle"]', (n, v) => { n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); }, v); await page.keyboard.press('Escape'); await sleep(700); };
const reset = (page) => page.evaluate(() => { const mc = window.modelcraft; mc.cam.up = null; mc.cam.fit(mc.model.bbox(), [-0.62, -1, 0.45]); mc.view.invalidate(); });
const len = (a) => Math.hypot(...a), sub = (a, b) => a.map((v, i) => v - b[i]);

// ---- upright: as before the build ----
const upDrags = async (page) => {
  await reset(page);
  await drag(page, line([0, -120], [0, 320]));   // past the top
  await drag(page, line([0, -120], [0, 320]));
  const c = await cam(page), h = await hash(page, 'upright-pole-' + (page._tag || 'now'));
  await reset(page); await drag(page, line([-150, -80], [180, 110]));
  return { pole: c, h, diag: await cam(page), dh: await hash(page, 'upright-diag-' + (page._tag || 'now')) };
};
const now = await open();
const P = now.page;
console.log('== machine: ' + await machine(P));
const U = await upDrags(P);
ok(Math.abs(U.diag.eye[0] - U.pole.eye[0]) > 0.5, 'upright: the drags turned the view');
ok(U.pole.style === 'upright' && U.pole.up === null && U.pole.z[2] > 0.999999 && U.pole.z[2] < 1, 'upright: a drag past the top stops at the pole', `z.z ${U.pole.z[2].toFixed(7)}`);
const beforeFile = path.join(REPO, 'tmp/mw1782/camera.before.js');
if (fs.existsSync(beforeFile)) {
  const old = await open(fs.readFileSync(beforeFile, 'utf8')); old.page._tag = 'before';
  const O = await upDrags(old.page);
  ok(old.served() > 0, 'the before-build camera.js was served to the second page');
  ok(JSON.stringify([O.pole.eye, O.diag.eye]) === JSON.stringify([U.pole.eye, U.diag.eye]), 'upright: the same drags give the same eye, to the last digit, before and after');
  ok(O.h === U.h && O.dh === U.dh, 'upright: the screenshots of the same drags are identical before and after', `${O.h}/${U.h} ${O.dh}/${U.dh}`);
  await old.ctx.close();
}

// ---- the setting ----
await settings(P);
await P.click('[data-app-settings] [data-settings-tab="app"]').catch(() => {});
const sel = await P.$eval('[data-app-settings] select[name="mcOrbitStyle"]', (n) => ({ v: n.value, o: [...n.options].map((o) => o.textContent.trim()) }));
ok(sel.v === 'upright' && sel.o.join() === 'Upright,Free,Around the vertical only', 'Settings: Turning the view, Upright by default', sel.o.join(' / '));
await P.locator('[data-app-settings]').getByText('Orbit and pan', { exact: true }).first().click();
await sleep(500);
ok(await P.isVisible('[data-app-settings] select[name="mcOrbitStyle"]'), 'the list shows under Settings › Orbit and pan');
await P.screenshot({ path: path.join(OUT, 'settings.png') });
await P.keyboard.press('Escape');

// ---- free ----
await setStyle(P, 'free');
await reset(P);
const f0 = await cam(P);
await drag(P, circle(120, 1));
const f1 = await cam(P);
ok(f1.style === 'free' && f1.up && Math.abs(f1.x[2]) > 0.02 && Math.abs(f1.d - f0.d) < 1e-6, 'free: a circular drag rolls the horizon', `x.z ${f1.x[2].toFixed(3)}`);
await hash(P, 'free-rolled');
await reset(P);
await drag(P, line([0, -120], [0, 320], 20));
const f2 = await cam(P);
ok(f2.y[2] < -0.1, 'free: a drag down the screen goes over the top (screen up now points down)', `y.z ${f2.y[2].toFixed(3)}, eye z ${f2.eye[2].toFixed(2)}`);
await hash(P, 'free-over');
await reset(P); await drag(P, circle(130, 1));
const r0 = await cam(P);
await P.click('.mc-tools details[data-view-menu] > summary');
await P.click('.mc-tools [data-act="level-view"]');
await sleep(900);
const r1 = await cam(P);
ok(r0.up && r1.up === null && Math.abs(r1.x[2]) < 1e-9 && r1.y[2] >= 0 && len(sub(r1.target, r0.target)) === 0 && len(sub(r1.eye, r0.eye)) === 0, 'Views › Level view: the horizon comes back, the eye and the target hold', `x.z ${r0.x[2].toFixed(3)} -> ${r1.x[2].toExponential(1)}`);
await drag(P, circle(130, 1));
await P.evaluate(() => window.ccInput.run('camera.level'));
await sleep(900);
ok((await cam(P)).up === null, 'the Level view command (command list and keys) does the same');

// ---- a rolled scene ----
await reset(P); await drag(P, circle(130, 1));
const s0 = await cam(P);
await P.click('[data-scene-add]');
await sleep(600);
if (await P.$('dialog[open]')) { await P.keyboard.press('Enter'); await sleep(600); }
await P.evaluate(() => window.ccInput.run('camera.top'));
await sleep(500);
const goes = await P.$$('.mc-scene-go');
ok(goes.length > 0, 'a scene was saved from the rolled view');
if (goes.length) {
  await P.$eval('.mc-scene-go', (b) => b.click());
  await sleep(2500);
  const s1 = await cam(P);
  ok(s1.up && len(sub(s1.y, s0.y)) < 1e-6 && len(sub(s1.eye, s0.eye)) < 1e-6, 'the rolled scene comes back rolled as saved', `screen up off by ${len(sub(s1.y, s0.y)).toExponential(1)}`);
}

// ---- the view cube ----
await reset(P); await drag(P, circle(130, 1));
const cube = await P.$('.vc-cube');
if (cube) {
  const b = await cube.boundingBox();
  await P.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await sleep(1200);
  const c = await cam(P);
  ok(c.up === null && Math.abs(c.x[2]) < 1e-9, 'a click on the view cube levels the rolled view');
  await P.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await P.mouse.down();
  for (let i = 1; i <= 16; i++) await P.mouse.move(b.x + b.width / 2 + 30 * Math.cos(i / 8 * Math.PI) - 30, b.y + b.height / 2 + 30 * Math.sin(i / 8 * Math.PI));
  await P.mouse.up(); await sleep(300);
  ok((await cam(P)).up !== null, 'dragging the view cube turns freely too');
} else ok(false, 'the view cube was found');

// ---- the tools with a rolled view ----
await reset(P); await drag(P, circle(100, 1));
const scr = (p) => P.evaluate((p) => window.modelcraft.cam.project(p), p);
const at = async (p) => { const r = await rect(P), s = await scr(p); return [r.x + s[0], r.y + s[1]]; };
const count = () => P.evaluate(() => ({ e: window.modelcraft.model.root.edges.size, f: window.modelcraft.model.root.faces.size, z: Math.max(...[...window.modelcraft.model.root.verts.values()].map((v) => v[2])) }));
const t0 = await count();
await P.keyboard.press('l');
for (const p of [[0.5, -1.5, 0], [3, -1, 0]]) { const [x, y] = await at(p); console.log('    click at', Math.round(x), Math.round(y), await P.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + (e.hasAttribute('data-over') ? '[data-over]' : '.' + e.className) : 'none'; }, [x, y])); await P.mouse.move(x, y); await P.mouse.click(x, y); await sleep(150); }
await P.keyboard.press('Escape'); await P.keyboard.press('Space');
const t1 = await count();
ok(t1.e === t0.e + 1, 'Line in a rolled view draws an edge between the two clicks', `edges ${t0.e} -> ${t1.e}`);
await hash(P, 'free-line');
await P.keyboard.press('p');
{ const [x, y] = await at([2, 1.5, 2.5]); await P.mouse.move(x, y); await P.mouse.click(x, y); await sleep(150); }
await P.keyboard.type('1m'); await P.keyboard.press('Enter'); await sleep(300);
const t2 = await count();
ok(t2.z > t1.z + 0.5, 'Push/pull in a rolled view pulls the top face of the box', `top ${t1.z} -> ${t2.z}`);
await hash(P, 'free-tools');
await P.keyboard.press('Escape'); await P.keyboard.press('Space');

// ---- switching from Free levels ----
const w0 = await cam(P);
await setStyle(P, 'vertical');
const w1 = await cam(P);
ok(w0.up && w1.up === null && w1.style === 'vertical' && len(sub(w1.eye, w0.eye)) === 0, 'changing from Free to another choice levels the view');

// ---- around the vertical only ----
await reset(P);
const v0 = await cam(P);
await drag(P, line([-150, -100], [170, 160]));
const v1 = await cam(P);
ok(v1.eye[2] === v0.eye[2] && Math.abs(v1.z[2] - v0.z[2]) < 1e-9 && len(sub(v1.eye, v0.eye)) > 1, 'vertical: a diagonal drag turns about the vertical only; the eye height and tilt hold', `eye z ${v0.eye[2]} -> ${v1.eye[2]}`);
await drag(P, line([0, -150], [0, 150]));
ok(len(sub((await cam(P)).eye, v1.eye)) < 1e-9, 'vertical: an up-and-down drag does nothing');
await P.keyboard.press('ArrowLeft'); await sleep(200);
const v2 = await cam(P);
ok(v2.eye[2] === v0.eye[2] && len(sub(v2.eye, v1.eye)) > 0.1, 'vertical: an arrow key turns round, at the same height');

// ---- orbit about the selection, all three ----
await settings(P);
await P.$eval('[data-app-settings] input[name="mcOrbitSel"]', (n) => { n.checked = true; n.dispatchEvent(new Event('change', { bubbles: true })); });
await P.keyboard.press('Escape');
for (const style of ['upright', 'free', 'vertical']) {
  await setStyle(P, style);
  await reset(P);
  const C = await P.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.faces.keys()].map((id) => ({ t: 'f', id }))); const b = mc.tools.selBox(); return b.min.map((x, i) => (x + b.max[i]) / 2); });
  const a = await scr(C), e = await cam(P);
  await drag(P, line([200, 150], [290, 205]));
  const b = await scr(C), g = await cam(P);
  ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01 && len(sub(g.eye, e.eye)) > 1, `orbit about the selection, ${style}: the middle of the selection stays on screen`, `moved ${Math.hypot(a[0] - b[0], a[1] - b[1]).toExponential(1)} px`);
  await P.evaluate(() => window.modelcraft.host.setSel([]));
}

// ---- reload ----
await setStyle(P, 'free');
await P.reload({ waitUntil: 'load' });
await P.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
ok(await P.evaluate(() => window.modelcraft.cam.orbitStyle === 'free' && window.modelcraft.settings.orbitStyle === 'free'), 'after a reload the setting holds');

// ---- BimCraft's copy of the camera (m3d) ----
await P.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
await sleep(4000);
const bim = await P.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]')?.textContent || '{"imports":{}}').imports;
  const hit = Object.entries(map).find(([k]) => /\/bimcraft\/dev\/m3d\/camera\.js/.test(k));
  const url = hit ? hit[1] : '/assets/apps/bimcraft/dev/m3d/camera.js';
  const { Camera } = await import(url);
  const c = new Camera(); c.orbit(40, -30); c.orbit(0, 900);
  return { style: c.orbitStyle, up: c.up, zz: c.axes().z[2] };
});
ok(bim.style === 'upright' && bim.up === null && bim.zz > 0.999999 && bim.zz < 1, "BimCraft's copy of the camera turns upright and stops at the pole");
ok(!errors.length, 'no page errors', errors.slice(0, 4).join(' | '));

await browser.close();
console.log(`browser-orbit-style: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
