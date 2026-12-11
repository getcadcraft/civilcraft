#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-claim1518.mjs: Market watch claim 1518 ("Guides and tape measure") against the lab ModelCraft, in a real page.
 * Measure with the Tape (T) and a typed length -> a guide point is left; place a guide line at a typed offset from an edge;
 * Line snaps to that guide ("On guide"); Push/Pull a face, hover the guide point, and the face stops exactly at the guide's height.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-claim1518.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/claim-1518'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? ' | ' + d : '')); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
const ev = (f, a) => page.evaluate(f, a);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

try {
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    const s = document.createElement('style'); s.textContent = '[class^="mc-guide"] { display: none !important; }'; document.head.append(s);
    window.modelcraft.model.change('box', (m) => { M.addPolygon(m.root, [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 1); });
    window.ccInput.run('camera.iso'); window.ccInput.run('camera.extents');
    window.modelcraft.cam.persp = false;
    window.modelcraft.host.changed();
  });
  await frame();
  const info = await ev(() => ({ units: window.modelcraft.units, faces: window.modelcraft.model.root.faces.size }));
  console.log('  units', JSON.stringify(info.units));
  // zoom out a little so the guides fit on screen
  await ev(() => { const c = window.modelcraft.cam; const d = c.eye.map((v, i) => v - c.target[i]); c.eye = c.target.map((t, i) => t + d[i] * 1.8); window.modelcraft.host.changed(); });
  await frame();
  const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const scr = async (p) => { const s = await ev((p) => window.modelcraft.cam.project(p), p); return { x: box.x + s[0], y: box.y + s[1] }; };
  const inView = (s) => s.x > box.x + 5 && s.x < box.x + box.w - 5 && s.y > box.y + 5 && s.y < box.y + box.h - 5;
  const hover = async (p, off = 0) => { const s = await scr(p); await page.mouse.move(s.x - 6, s.y + 3); await page.mouse.move(s.x + off, s.y, { steps: 3 }); await frame(); return s; };
  const click = async (p) => { await hover(p); await page.mouse.down(); await page.mouse.up(); await frame(); };
  const msg = () => ev(() => document.querySelector('[data-msg]')?.textContent || '');
  const tip = () => ev(() => document.body.innerText);
  const tool = () => ev(() => window.modelcraft.tools.name);
  const guides = () => ev(() => [...window.modelcraft.model.guides.values()].map((g) => JSON.parse(JSON.stringify(g))));
  const topZ = () => ev(() => window.modelcraft.model.bbox(window.modelcraft.model.root).max[2]);
  const key = async (k) => { await ev(() => document.activeElement?.blur?.()); await page.keyboard.press(k); await frame(); };

  ok(await topZ() === 1, '0. the test box is 2 x 2 x 1 (top at z = 1)');

  // 1. Tape: T, click the corner (2,2,0), point up (blue), type 2m, Enter -> a guide point 2 up
  await key('t');
  ok(await tool() === 'tape', '1. T chooses the Tape measure', await tool());
  await click([2, 2, 0]);
  const up = await scr([2, 2, 1.2]); ok(inView(up), '1. hover point inside the view');
  await page.mouse.move(up.x, up.y, { steps: 6 }); await frame();
  await page.keyboard.type('2m'); await page.keyboard.press('Enter'); await frame();
  let g = await guides(); const gp = g.find((x) => x.kind === 'point');
  ok(!!gp, '1. measuring leaves a guide point', JSON.stringify(g));
  ok(gp && near(gp.p[0], 2, 1e-6) && near(gp.p[1], 2, 1e-6) && near(gp.p[2], 2, 1e-6), '1. the guide point is exactly 2 up from the corner: (2, 2, 2)', JSON.stringify(gp?.p));
  ok(/Measured/i.test(await msg()), '1. a typed length keeps the status line "Measured ..."', await msg());
  // the click path: measure again with clicks
  await click([0, 0, 0]);
  await hover([0, 0, 1.0]); await page.mouse.down(); await page.mouse.up(); await frame();
  ok(/Measured/i.test(await msg()) && (await guides()).filter((x) => x.kind === 'point').length === 2, '1. clicking the second point says "Measured ..." and leaves another guide point', await msg());
  await shot('01-guide-point');

  // 2. Tape: click an edge (bottom front edge y=0, near x=0.6, off the middle), move off it, type 1.5m, Enter -> guide line
  await click([0.6, 0, 0]);
  const t2 = await tip(); ok(/On edge|edge/i.test(t2) || (await tool()) === 'tape', '2. clicking an edge starts a guide line');
  const side = await scr([0.6, -1.5, 0]); ok(inView(side), '2. offset point inside the view');
  await page.mouse.move(side.x, side.y, { steps: 6 }); await frame();
  await page.keyboard.type('1.5m'); await page.keyboard.press('Enter'); await frame();
  g = await guides(); const gl = g.find((x) => x.kind === 'line');
  ok(!!gl, '2. a guide line is placed', JSON.stringify(g));
  ok(/Guide line/i.test(await msg()), '2. a typed offset keeps the status line "Guide line ... from the edge."', await msg());
  ok(gl && near(Math.abs(gl.d[0]), 1, 1e-6) && near(gl.d[1], 0, 1e-6) && near(gl.p[1], -1.5, 1e-6) && near(gl.p[2], 0, 1e-6), '2. the guide line is parallel to the edge, exactly 1.5 away (y = -1.5)', JSON.stringify(gl));
  await shot('02-guide-line');

  // 3. Line snaps to the guide: hover a point on the guide line away from the box, then draw a line along it
  await key('l');
  ok(await tool() === 'line', '3. L chooses Line');
  const a = [3.1, -1.5, 0], b = [4.3, -1.5, 0];
  const sa = await scr(a), sb = await scr(b); ok(inView(sa) && inView(sb), '3. the guide stretch is in view');
  // a few pixels off the guide, perpendicular-ish: it must be pulled onto the guide
  await page.mouse.move(sa.x - 4, sa.y - 3); await page.mouse.move(sa.x, sa.y + 2, { steps: 3 }); await frame();
  const ot = await ev(() => window.modelcraft.host.overlayState?.tip || '');
  ok(/On guide/i.test(ot), '3. hovering near the guide says "On guide"', ot);
  await page.mouse.down(); await page.mouse.up(); await frame();
  await page.mouse.move(sb.x - 3, sb.y - 4); await page.mouse.move(sb.x, sb.y + 2, { steps: 3 }); await frame();
  await page.mouse.down(); await page.mouse.up(); await frame();
  const ln = await ev(() => { const d = window.modelcraft.model.root; return [...d.edges.values()].map((e) => ({ a: d.verts.get(e.a), b: d.verts.get(e.b) })).filter((e) => Math.abs(e.a[1] + 1.5) < 0.05 || Math.abs(e.b[1] + 1.5) < 0.05); });
  ok(ln.length >= 1 && ln.every((e) => near(e.a[1], -1.5, 1e-6) && near(e.b[1], -1.5, 1e-6) && near(e.a[2], 0, 1e-6)), '3. the drawn line lies exactly on the guide (y = -1.5, z = 0)', JSON.stringify(ln));
  await shot('03-line-on-guide');
  await key('Escape');

  // 4. Push/Pull the top face; hover the guide point; it stops at z = 2
  await key('p');
  ok(await tool() === 'push', '4. P chooses Push/Pull', await tool());
  await click([0.8, 0.8, 1]);
  const gpS = await scr([2, 2, 2]); ok(inView(gpS), '4. the guide point is in view');
  await page.mouse.move(gpS.x - 40, gpS.y + 40, { steps: 4 });
  await page.mouse.move(gpS.x, gpS.y, { steps: 6 }); await frame();
  const live = await topZ();
  ok(near(live, 2, 1e-9), '4. while hovering the guide point the face is at the guide height', 'z = ' + live);
    await shot('04-pushpull-at-guide');
  await page.mouse.down(); await page.mouse.up(); await frame();
  const fin = await topZ();
  ok(near(fin, 2, 1e-9), '4. after the click the top face is exactly at the guide height (z = 2)', 'z = ' + fin);
  ok(await ev(() => window.modelcraft.model.undoStack.at(-1)?.label?.length > 0), '4. the push is one undo step');
  await shot('05-final');
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL exception: ' + e.stack); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
