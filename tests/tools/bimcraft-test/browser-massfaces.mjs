#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-massfaces.mjs [--drag-only] [--shots <dir>]   (--drag-only: the 3D face drag alone, then stop;
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw594 --lab -- tools/bimcraft-test/browser-massfaces.mjs --drag-only --shots tmp)
 * browser-massfaces.mjs: MW.594 push and pull the faces of a mass (typed distances) -- header of browser-massoptions.mjs: massing option sets in the real page, /lab, headless (session bk-r3-stages-10):
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-massoptions.mjs [--shots <dir>]      run as root (a test admin session)
 * A new one-level building on a 20 000 x 30 000 mm site. The room program's options are found in a 40 x 30 m outline, so they
 * can stand outside the 20 m wide site: the current option over the boundary is warned about in Problems, another is not.
 * Then ModelCraft's massing file (made here by ModelCraft's own massing-mc.js from tools/modelcraft-test/massing-model.mjs:
 * Bar 600 m2, Stepped 500 m2, L 600 m2 gross) is added through "Add massing options from a file".
 */
import os from 'node:os';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
const DRAG_ONLY = process.argv.includes('--drag-only');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const browser = await launch({ webgl: true });
const problems = [];
let ctx, page;
const throttled = new Set();
async function open() {   // a fresh browser context: no kept units or file from the step before
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle' });   // standard: the toolbar buttons the steps click are on screen
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu && !(await page.evaluate((m) => document.querySelector(`[${m}]`)?.open, menu))) await page.click(`[${menu}] > summary`); await page.click(`[data-mtool="${name}"]`); await settled(); };
const waitProblems = (n) => page.waitForFunction((n) => window.ccProblems.store.list({ source: 'bimcraft.site' }).length >= n, n, { timeout: 15000 }).catch(() => {});
const siteProblems = () => page.evaluate(() => window.ccProblems.store.list({ source: 'bimcraft.site' }).map((p) => ({ code: p.code, severity: p.severity, text: p.text, about: p.about.map((a) => a.id) })));
const sets = () => page.evaluate(() => window.bimcraftMassOptions.sets().map((s) => ({ set: s.set, options: s.options.map((o) => ({ guid: o.guid, id: o.id, option: o.option, current: o.current, floors: o.floors, foot: o.footprint_m2, gross: o.gross_m2, vol: o.volume_m3, spaces: o.spaces, simplified: o.simplified, x0: Math.min(...o.pts.map((p) => p[0])), x1: Math.max(...o.pts.map((p) => p[0])) })) })));
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-massopt-row]')].map((r) => ({ guid: r.dataset.massoptRow, name: r.querySelector('[data-massopt-option]')?.textContent, current: !!r.querySelector('[data-massopt-current]'), floors: r.querySelector('[data-massopt-floors]').textContent, gross: r.querySelector('[data-massopt-gross]').textContent, make: !!r.querySelector('[data-massopt-make]') })));
const changes = () => page.evaluate(() => window.bimcraftPlan.state && document.querySelectorAll('[data-change-list] li, [data-changes] li').length);
const frame = async () => { await page.evaluate(() => window.bimcraftPlan.view.fit({ x0: -2500, y0: -2500, x1: 22500, y1: 32500 })); };

async function building() {
  await open();
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Faces'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.waitForFunction(() => window.ccProblems && window.bimcraftSiteConstraints && window.bimcraftMassOptions);
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="site"]'); await settled(); await frame();
  await planClick(0, 0); await planClick(40000, 0); await planClick(40000, 30000); await planClick(0, 30000);
  await page.keyboard.press('Enter'); await settled(); await page.keyboard.press('Escape');
  await page.evaluate(() => { const d = document.querySelector('[data-eg58-details]'); d.open = true; d.scrollIntoView(); });
  await page.waitForSelector('[data-massopt-keep]');
  await page.fill('[data-eg58-field="width"]', '30'); await page.fill('[data-eg58-field="depth"]', '20');
  await page.click('[data-eg58-find]'); await page.waitForSelector('[data-eg58-options] li');
  await page.click('[data-massopt-keep]'); await rebuilt(); await settled();
}

try {
  await building();
  const get = () => page.evaluate(() => { const o = window.bimcraftMassOptions.sets()[0].options[0]; return { height: o.height, floors: o.floors, foot: o.footprint_m2, gross: o.gross_m2, volume: o.volume_m3, bodies: o.solid ? o.solid.length : 1 }; });
  const start = await get();   // (from the page's own numbers)
  console.log('start', JSON.stringify({ h: start.height, f: start.floors, foot: start.foot, gross: start.gross, vol: start.volume }));
  console.log('== 3D: drag faces in the view (MW.594)');
  console.log('   ' + (await machine(page)));
  try {
    const mass = () => page.evaluate(() => { const o = window.bimcraftMassOptions.sets()[0].options[0]; const bs = o.solid || [{ pts: o.pts, z0: 0, h: o.height }]; return { height: o.height, floors: o.floors, foot: o.footprint_m2, gross: o.gross_m2, volume: o.volume_m3, bodies: bs.length, shape: JSON.stringify(bs.map((b) => [b.pts.map((q) => q.map((v) => Math.round(v))), Math.round(b.z0), Math.round(b.h)])), pts: bs[0].pts }; });
    const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
    const facesPanel = async () => { await page.evaluate(() => { const d = document.querySelector('[data-eg58-details]'); d.open = true; window.bimcraftMassOptions.render(); }); if (!(await page.$('[data-massopt-facespanel]'))) await page.click('[data-massopt-faces]'); };
    const on = async () => { await facesPanel(); if (!(await page.evaluate(() => window.bimcraftMassOptions.drag.guid))) await page.click('[data-massface-3d]'); await page.waitForTimeout(600); if (await page.evaluate(() => !!document.querySelector('[data-model-layout="plan"][aria-pressed="true"], [data-model-layout="split"][aria-pressed="true"]'))) await page.evaluate(() => document.querySelector('[data-model-layout="3d"]').click()); await page.waitForTimeout(500); await page.evaluate(() => window.bimcraftMassOptions.drag.viewer.view('iso')); await page.waitForTimeout(500); };
    const faceAt = (body, face) => page.evaluate(([b, f]) => window.bimcraftMassOptions.drag.screenOf(b, f), [body, face]);
    const visibleSide = async () => { for (let i = 0; i < 4; i++) { const f = await faceAt(0, i); if (f.hit && f.hit.face === i && f.hit.body === 0) return { i, f }; } throw new Error('no side face in view'); };
    const done = async () => { await page.waitForTimeout(500); await rebuilt(); await settled(); await page.waitForTimeout(500); };
    const press = async (f) => { await page.mouse.move(f.x, f.y, { steps: 3 }); await page.mouse.down(); };
    const to = async (f, k = 1) => page.mouse.move(f.x + (f.out.x - f.x) * k, f.y + (f.out.y - f.y) * k, { steps: 8 });
    const edge = (m, i) => Math.hypot(m.pts[(i + 1) % 4][0] - m.pts[i][0], m.pts[(i + 1) % 4][1] - m.pts[i][1]);
    const s0 = await mass();
    await facesPanel(); await page.click('[data-massface-3d]'); await page.waitForTimeout(800);
    ok(await page.evaluate(() => !document.querySelector('[data-model-layout="plan"][aria-pressed="true"]')), 'starting from the plan shows the 3D view');
    await on();
    const top = await faceAt(0, 'top');
    console.log('   over the roof point: ' + await page.evaluate((f) => { const e = document.elementFromPoint(f.x, f.y); return e === window.bimcraftMassOptions.drag.viewer.canvas ? 'the 3D canvas' : e?.outerHTML.slice(0, 160); }, top));
    ok(top.mesh === top.key && top.hit.face === 'top', 'the drawn faces lie on the mass (the roof point hits the mass mesh)', top);
    await page.mouse.move(top.x, top.y, { steps: 3 }); await shot('3d-hover');
    ok(await page.evaluate(() => window.bimcraftMassOptions.drag.viewer.canvas.style.cursor) === 'grab', 'hover lights the face (grab cursor)');
    await press(top); await to(top);
    const live = await page.evaluate(() => ({ st: window.bimcraftMassOptions.drag.state, tip: document.querySelector('[data-massdrag-tip]')?.textContent }));
    ok(Math.abs(live.st?.dist - 3000) < 200 && /height/.test(live.tip), 'live preview with distance, height and floor area', live);
    await shot('3d-roof-drag');
    await page.mouse.up(); await done();
    const s1 = await mass();
    ok(s1.height > s0.height + 2500 && s1.gross > s0.gross, 'roof dragged up: height and floor area', [s0.height, s1.height, s0.gross, s1.gross]);
    await on();
    const side = await visibleSide();
    await press(side.f); await to(side.f); await page.mouse.up(); await done();
    const s2 = await mass();
    ok(s2.foot > s1.foot && s2.bodies === 1 && s2.height === s1.height, 'side face dragged out: the footprint grows, the walls beside follow', [side.i, s1.foot, s2.foot]);
    await on();
    const c = await visibleSide();
    await page.keyboard.down('Control'); await press(c.f); await to(c.f); await shot('3d-ctrl'); await page.mouse.up(); await page.keyboard.up('Control'); await done();
    const s3 = await mass();
    ok(s3.bodies === 2 && s3.volume > s2.volume, 'Ctrl drag: a new block', [s2.volume, s3.volume, s3.bodies]);
    await page.evaluate(() => { const u = document.querySelector('[data-model-units]'); u.value = 'm'; u.dispatchEvent(new Event('change', { bubbles: true })); }); await settled();
    await on();
    const tf = await faceAt(0, 'top'); await press(tf); await to(tf, 0.4);
    await page.keyboard.type('2.5');
    const typed = await page.evaluate(() => ({ st: window.bimcraftMassOptions.drag.state, tip: document.querySelector('[data-massdrag-tip]')?.textContent }));
    ok(typed.st?.dist === 2500, 'typed 2.5 (metres): exactly 2.5 m', typed);
    await shot('3d-typed');
    await page.mouse.up(); await done();
    const s4 = await mass();
    // the main body's top went up by 2.5 m; the block beside it keeps its height
    const h0 = (m) => JSON.parse(m.shape)[0][2];
    ok(h0(s4) - h0(s3) === 2500, 'the roof stands exactly 2.5 m higher', [h0(s3), h0(s4)]);
    console.log('== Esc, refused drag, orbit');
    await on();
    const e1 = await visibleSide(); await press(e1.f); await to(e1.f);
    await page.keyboard.press('Escape'); await page.mouse.up(); await done();
    ok((await mass()).shape === s4.shape && /cancel/i.test(await status()), 'Esc cancels the drag', await status());
    ok(await page.evaluate(() => !!window.bimcraftMassOptions.drag.guid), 'still editing after that Esc');
    const tg = await faceAt(0, 'top'); await press(tg); await to(tg, 0.3); await page.keyboard.type('-500'); await page.mouse.up(); await done();
    ok((await mass()).shape === s4.shape, 'a roof pushed through the floor is refused', await status());
    console.log('   said: ' + (await status()));
    const cam = () => page.evaluate(() => window.bimcraftMassOptions.drag.viewer.camera.position.toArray().map((v) => Math.round(v * 100)));
    const empty = await page.evaluate(() => { const r = window.bimcraftMassOptions.drag.viewer.canvas.getBoundingClientRect(); return { x: r.left + 30, y: r.bottom - 60 }; });
    const c0 = await cam(); await page.mouse.move(empty.x, empty.y); await page.mouse.down(); await page.mouse.move(empty.x + 120, empty.y - 40, { steps: 6 }); await page.mouse.up();
    ok(JSON.stringify(await cam()) !== JSON.stringify(c0) && (await mass()).shape === s4.shape, 'a drag off the mass turns the view', [c0, await cam()]);
    await page.keyboard.press('Escape');
    ok(await page.evaluate(() => !window.bimcraftMassOptions.drag.guid), 'a second Esc ends the editing');
    console.log('== undo each, one step per drag');
    for (const [want, name] of [[s3, 'typed'], [s2, 'Ctrl block'], [s1, 'side'], [s0, 'roof']]) { await undo(); ok((await mass()).shape === want.shape, 'undo takes back the ' + name + ' drag'); }
    console.log('== save and reopen');
    await facesPanel(); await on();
    const r1 = await visibleSide(); await page.keyboard.down('Control'); await press(r1.f); await to(r1.f); await page.mouse.up(); await page.keyboard.up('Control'); await done();
    await on(); const r2 = await faceAt(0, 'top'); await press(r2); await to(r2); await page.mouse.up(); await done();
    const kept = await mass();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-save]').click())]);
    const file = path.join(os.tmpdir(), 'mw594-saved.ifc'); await dl.saveAs(file);
    await page.setInputFiles('[data-file]', file); await page.waitForTimeout(3000); await rebuilt(); await settled();
    await page.evaluate(() => { const d = document.querySelector('[data-eg58-details]'); d.open = true; window.bimcraftMassOptions.render(); });
    const back = await mass();
    ok(back.shape === kept.shape && back.bodies === 2, 'reopened: the shape is the same', [kept.shape, back.shape]);
    await on(); await shot('3d-reopened');
    const r3 = await faceAt(0, 'top'); ok(r3.mesh === r3.key, 'reopened: the faces still lie on the mass', r3);
  } catch (e) { ok(false, 'the drag steps ran to the end', String(e.message).slice(0, 600)); await shot('fail-drag'); }
  if (DRAG_ONLY) {
    const real = problems.filter((m) => !/429/.test(m));
    ok(real.length === 0, 'no console errors', real);
    await browser.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
  console.log('== the typed distances of the panel, on a new building');
  await building();
  await page.evaluate(() => { document.querySelector('[data-eg58-details]').open = true; });
  await page.click('[data-massopt-faces]'); await page.waitForSelector('[data-massopt-facespanel]');
  await shot('panel');
  const run = async (face, dist, sel) => { await page.selectOption('[data-massface-face]', face); await page.fill('[data-massface-dist] input, input[data-massface-dist]', dist); await page.click(sel); await rebuilt(); await settled(); };
  console.log('== 1. roof up 3 m');
  await run('top', '3000', '[data-massface-move]');
  let a = await get();
  ok(near(a.height, start.height + 3000, 1) && a.gross > start.gross, 'height grew by 3000 and the gross area changed', [start.height, a.height, start.gross, a.gross]);
  console.log('== 2. side out 2 m');
  await page.evaluate(() => { document.querySelector('[data-massopt-facespanel]') || document.querySelector('[data-massopt-faces]').click(); });
  await run('1', '2000', '[data-massface-move]');
  let b = await get();
  ok(b.foot > a.foot, 'the footprint grew', [a.foot, b.foot]);
  console.log('== 3. a bay');
  await page.fill('[data-massface-u0] input, input[data-massface-u0]', '2000'); await page.fill('[data-massface-w] input, input[data-massface-w]', '5000'); await page.fill('[data-massface-h] input, input[data-massface-h]', '6000');
  await run('2', '4000', '[data-massface-pull]');
  let c = await get();
  ok(near(c.volume, b.volume + 5 * 4 * 6, 0.5), 'volume adds 120 m3', [b.volume, c.volume]);
  await shot('bay');
  console.log('== 4. undo x3');
  for (let k = 0; k < 3; k++) await undo();
  const z = await get();
  ok(near(z.height, start.height, 1) && near(z.foot, start.foot, 0.01) && near(z.volume, start.volume, 0.01), 'the mass is as it was', [start, z]);
  console.log('== 5. MW.694: walls, floors and a roof on the faces of a mass of three levels');
  const facesOpen = async () => { if (!(await page.$('[data-massopt-facespanel]'))) await page.click('[data-massopt-faces]'); await page.waitForSelector('[data-massopt-facespanel]'); };
  const reveal = () => page.evaluate(() => { const d = document.querySelector('[data-eg58-details]'); d.open = true; window.bimcraftMassOptions.render(); d.scrollIntoView(); });
  const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  await reveal(); await facesOpen();
  const fh = 3200;
  await run('top', String(3 * fh - z.height), '[data-massface-move]');
  const three = await get();
  ok(three.floors === 3, 'the mass has three floors', three);
  await page.click('[data-massopt-links]'); await page.waitForSelector('[data-masslink]');
  const nSides = await page.$$eval('[data-masslink-side]', (l) => l.length);
  await page.click('[data-masslink-all]'); await page.waitForSelector('[data-masslink]');
  await shot('mw694-ticked');
  await page.click('[data-masslink-make]'); await rebuilt(); await settled(); await page.waitForTimeout(1500);
  // what is in the model, read by the app's own modules from the page's editor
  const els = () => page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; const url = (n) => new URL(Object.values(map).find((u) => u.split('?')[0].endsWith('/' + n) && u.includes('bimcraft')) || Object.values(map)[0], location.href).href;
    const [F, Wm, L, MW] = await Promise.all(['model-floors.js', 'model-walls.js', 'mass-link.js', 'model-write.js'].map((n) => import(url(n))));
    const e = window.bimcraftMass.api.ed(), w = new MW.ModelWriter(e.W, e.api, e.mid);
    const world = (st, p) => { const M = w.storeyWorld(st); return [M[0] * p[0] + M[4] * p[1] + M[12], M[1] * p[0] + M[5] * p[1] + M[13]]; };
    const box = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))].map(Math.round);
    const fl = F.readDrawnFloors(w);
    return { links: L.readLinks(w).length, plan: L.planFollow(w, window.bimcraftMassOptions.sets()[0].options[0].guid).map((r) => r.status),
      walls: Wm.readWalls(w).map((x) => ({ h: Math.round(x.height), box: box([world(x.storey, x.a), world(x.storey, x.b)]) })),
      floors: fl.filter((f) => f.use === 'floor').map((f) => box(f.points.map((p) => world(f.storey, p)))), roofs: fl.filter((f) => f.use === 'roof').map((f) => box(f.points.map((p) => world(f.storey, p)))) };
  });
  const m1 = await els();
  console.log('   status: ' + (await status()) + '\n   made ' + JSON.stringify(m1));
  ok(nSides === 4 && m1.walls.length === 4 && m1.floors.length === 3 && m1.roofs.length === 1 && m1.walls.every((x) => x.h === 9600), '4 walls 9.6 m high, 3 floors, 1 roof slab', [nSides, m1.walls.length, m1.floors.length, m1.roofs.length]);
  await shot('mw694-made');
  console.log('== 6. a side out 2 m, Update from mass');
  await facesOpen();
  await run('1', '2000', '[data-massface-move]');
  const m2 = await els();
  ok(m2.plan.filter((x) => x === 'update').length === 7, 'seven elements are to move', m2.plan);
  await page.waitForSelector('[data-masslink-update]');
  await page.click('[data-masslink-update]'); await rebuilt(); await settled(); await page.waitForTimeout(1500);
  const m3 = await els();
  console.log('   status: ' + (await status()) + '\n   now ' + JSON.stringify(m3));
  const maxX = (l) => Math.max(...l.map((b) => b[2]));
  ok(maxX(m3.floors) === maxX(m1.floors) + 2000 && maxX(m3.roofs) === maxX(m1.roofs) + 2000 && maxX(m3.walls.map((x) => x.box)) > maxX(m1.walls.map((x) => x.box)) + 1900 && m3.plan.every((x) => x === 'same'), 'wall, floor and roof edges moved 2 m', [maxX(m1.floors), maxX(m3.floors), maxX(m3.roofs)]);
  await shot('mw694-updated');
  console.log('== 7. save, reopen: the link is kept');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const saved = path.join(os.tmpdir(), 'mw694-saved.ifc'); await dl.saveAs(saved);
  await page.setInputFiles('[data-file]', saved); await page.waitForTimeout(3000); await rebuilt(); await settled();
  await reveal(); await page.waitForSelector('[data-massopt-row]');
  const m4 = await els();
  ok(m4.links === 8 && m4.plan.every((x) => x === 'same'), 'reopened: eight links, all matching', m4);
  await page.click('[data-massopt-faces]').catch(() => {}); await facesOpen();
  await run('1', '1000', '[data-massface-move]');
  if (!(await page.$('[data-masslink]'))) await page.click('[data-massopt-links]');
  await page.click('[data-masslink-update]'); await rebuilt(); await settled(); await page.waitForTimeout(1500);
  const m5 = await els();
  ok(maxX(m5.floors) === maxX(m3.floors) + 1000 && m5.plan.every((x) => x === 'same'), 'update still works after reopening', [maxX(m3.floors), maxX(m5.floors)]);
  console.log('== 8. the automatic tick, and the hand-edit question');
  await page.click('[data-masslink-auto]'); await rebuilt(); await settled(); await page.waitForTimeout(800);
  await facesOpen(); await run('1', '1000', '[data-massface-move]');
  const m6 = await els();
  ok(maxX(m6.floors) === maxX(m5.floors) + 1000 && m6.plan.every((x) => x === 'same'), 'automatic: the push moved them', [maxX(m6.floors), m6.plan]);
  if (!(await page.$('[data-masslink]'))) await page.click('[data-massopt-links]');
  await page.click('[data-masslink-auto]'); await rebuilt(); await settled(); await page.waitForTimeout(800);
  await page.evaluate(async () => {   // an edit by hand: one floor's outline, through the app's own op
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; const url = (n) => new URL(Object.values(map).find((u) => u.split('?')[0].endsWith('/' + n) && u.includes('bimcraft')) || Object.values(map)[0], location.href).href;
    const [F, MW] = await Promise.all(['model-floors.js', 'model-write.js'].map((n) => import(url(n))));
    const e = window.bimcraftMass.api.ed(), f = F.readDrawnFloors(new MW.ModelWriter(e.W, e.api, e.mid)).find((x) => x.use === 'floor');
    e.modelChange(F.changeDrawnFloor(f.guid, { points: f.points.map((p, i) => (i === 0 ? [p[0] + 500, p[1] + 500] : p)) }), { label: 'hand' });
  });
  await facesOpen(); await run('1', '500', '[data-massface-move]');
  if (!(await page.$('[data-masslink]'))) await page.click('[data-massopt-links]');
  await page.click('[data-masslink-update]'); await page.waitForSelector('[data-masslink-ask]');
  await shot('mw694-ask');
  const listed = await page.$$eval('[data-masslink-edited]', (l) => l.map((x) => x.textContent));
  ok(listed.some((x) => /floor at Level /.test(x)), 'the changed element is named by its face', listed);
  await page.click('[data-masslink-keep]'); await rebuilt(); await settled(); await page.waitForTimeout(1500);
  const m7 = await els();
  console.log('   status: ' + (await status()));
  ok(m7.plan.filter((x) => x === 'edited').length === 1 && m7.plan.filter((x) => x === 'same').length === 7, 'asked; my change kept, the other elements moved', m7.plan);
  console.log('== 9. the panel in Properties of a picked mass');
  const inProps = await page.evaluate(() => { const o = window.bimcraftMassOptions.sets()[0].options[0]; window.bimcraftMass.read(); const host = window.bimcraftMass.api.host; host.select?.([window.bimcraftMass.api.kb() + o.id]); window.bimcraftPlan.view.setSelection?.([window.bimcraftMass.api.kb() + o.id]); window.bimcraftMass.api.renderProps(); return !!host.select; });
  await page.waitForTimeout(1500);
  const panels = await page.$$eval('[data-masslink]', (l) => l.map((x) => ({ inMassopt: !!x.closest('[data-massopt]'), visible: x.getClientRects().length > 0 })));
  console.log('   panels ' + JSON.stringify(panels) + ' select hook ' + inProps);
  ok(panels.some((x) => !x.inMassopt), 'Properties of the picked mass has the panel', panels);
  await shot('mw694-props');
  const real = problems.filter((m) => !/429/.test(m));
  ok(real.length === 0, 'no console errors (a 429 throttle answer is not one)', real);
} catch (e) { ok(false, 'ran to the end', String(e.message).slice(0, 600)); await shot('fail'); } finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
