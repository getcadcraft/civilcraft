#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * browser-openings.mjs: a window component that cuts its own opening, at /lab/modelcraft. Set in Entity info, placed on a 200 mm wall with the
 * mouse, moved 500 with the Move tool, made 1200 wide in Options…, deleted, undone, placed on another wall, its side faces not picked, and an
 * opening outline marked on a face inside the component.
 *   tools/gpu-remote/run.sh --session mw980 --lab -- tools/modelcraft-test/browser-openings.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw980');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d !== '' ? '  [' + d + ']' : '')); };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const limited = (m) => /status of 429/.test(m.text()) && /\/api\/(account\/library-session|library\/connect-auto)/.test(m.location().url);
  page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1000);
  console.log(await machine(page));
  await page.addStyleTag({ content: '.mc-hint, .mc-guide { display: none !important; }' });   // the first-visit cards cover the view
  const ev = (fn, a) => page.evaluate(fn, a);
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const wait = (ms = 500) => page.waitForTimeout(ms);

  // two walls 6 m x 200 mm x 2.7 m (at y = 0 and y = 4) and a 900 x 1200 window component made of four frame bars, one copy standing aside
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const base = (Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const M = await import(base);
    const mc = window.modelcraft, m = mc.model;
    m.change('setup', (x) => {
      x.units = 'mm';
      const T = (p) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p[0] / 1000, p[1] / 1000, p[2] / 1000, 1];
      for (const y of [0, 4]) {
        M.addPolygon(x.root, [[0, y, 0], [6, y, 0], [6, y + 0.2, 0], [0, y + 0.2, 0]]);
        const [fid, f] = [...x.root.faces].find(([, g]) => g.loops[0].every((v) => Math.abs(x.root.verts.get(v)[2]) < 1e-9 && Math.abs(x.root.verts.get(v)[1] - y - 0.1) < 0.11));
        M.pushPull(x.root, fid, M.faceNormal(x.root, f)[2] > 0 ? 2.7 : -2.7);
      }
      const box = (w, d, h, name) => {
        const g = x.newDef('group', name), P = (a, b, c) => [a / 1000, b / 1000, c / 1000], q = (...pts) => M.addPolygon(g, pts);
        q(P(0, 0, 0), P(0, d, 0), P(w, d, 0), P(w, 0, 0)); q(P(0, 0, h), P(w, 0, h), P(w, d, h), P(0, d, h));
        q(P(0, 0, 0), P(w, 0, 0), P(w, 0, h), P(0, 0, h)); q(P(w, 0, 0), P(w, d, 0), P(w, d, h), P(w, 0, h));
        q(P(w, d, 0), P(0, d, 0), P(0, d, h), P(w, d, h)); q(P(0, d, 0), P(0, 0, 0), P(0, 0, h), P(0, d, h));
        return g;
      };
      const c = x.newDef('component', 'Window');
      const at = (def, p) => x.place(c, def.id, T(p));
      const post = box(50, 60, 1100, 'Post'), rail = box(900, 60, 50, 'Rail');
      at(rail, [0, 0, 0]); at(rail, [0, 0, 1150]); at(post, [0, 0, 50]); at(post, [850, 0, 50]);
      window.__cid = c.id;
      window.__aside = x.place(x.root, c.id, T([2000, -3000, 0]));
    });
    mc.afterHistory(); mc.host.setSel([{ t: 'i', id: window.__aside }]); mc.host.changed();
  });
  const cam = (eye, target) => ev(([e, t]) => window.modelcraft.cam.set({ eye: e, target: t, fov: 40, persp: true }), [eye, target]);
  await cam([3, -7.5, 3.2], [3, 0, 1.2]);
  await wait(800);
  const state = () => ev(() => {
    const m = window.modelcraft.model, r = m.root;
    const holes = [...r.faces.values()].reduce((s, f) => s + f.loops.length - 1, 0);
    const cuts = (r.cuts || []).map((c) => { const P = c.front.map((v) => r.verts.get(v)); const lo = [0, 1, 2].map((k) => Math.round(Math.min(...P.map((p) => p[k])) * 1000)), hi = [0, 1, 2].map((k) => Math.round(Math.max(...P.map((p) => p[k])) * 1000)); return { x: lo[0], y: lo[1], z: lo[2], w: hi[0] - lo[0], h: hi[2] - lo[2], jambs: c.jambs.length, back: c.back.length ? Math.round(r.verts.get(c.back[0])[1] * 1000) : null }; });
    const insts = [...r.insts.keys()];
    return { holes, faces: r.faces.size, verts: r.verts.size, cuts, insts, sel: window.modelcraft.host.sel.map((s) => s.t + s.id), undo: m.undoStack.length };
  });
  const screen = async (p) => { const r = await ev((p) => { const mc = window.modelcraft, s = mc.cam.project(p, mc.cam.viewProj()), b = document.querySelector('canvas.mc-canvas, canvas').getBoundingClientRect(); return [b.left + s[0], b.top + s[1]]; }, p); return r; };
  const click = async (p) => { const [x, y] = await screen(p); await page.mouse.move(x - 5, y - 3); await page.mouse.move(x, y, { steps: 4 }); await wait(250); await page.mouse.down(); await page.mouse.up(); await wait(400); };

  // Entity info: stands on upright faces, back = low side of green, cuts an opening the size of its back
  await page.selectOption('#mc-stands-on', 'upright'); await wait(300);
  await page.selectOption('#mc-stands-back', 'y'); await wait(300);
  await page.selectOption('#mc-stands-cut', 'back'); await wait(300);
  const note = await page.textContent('[data-mc-opening]');
  ok(/not on a flat face/.test(note), 'Entity info says the window aside cuts nothing', note);
  await ev(() => document.querySelector('#mc-stands-on').closest('.mc-stands').scrollIntoView({ block: 'start' }));
  await shot('1-settings');
  await ev(() => { const mc = window.modelcraft; mc.model.change('rm', (x) => x.root.insts.delete(window.__aside)); mc.host.setSel([]); mc.afterHistory(); });
  const whole = await state();
  ok(whole.holes === 0 && whole.faces === 12, 'two whole walls', JSON.stringify(whole));

  // place with the mouse on the front face of the first wall
  await ev(() => window.modelcraft.tools.set('place', window.__cid));
  await click([2, 0, 1.4]);
  let s = await state();
  const win = s.insts[0];
  ok(s.cuts.length === 1 && s.holes === 2 && s.cuts[0].jambs === 4 && s.cuts[0].w === 900 && s.cuts[0].h === 1200 && s.cuts[0].back === 200, 'placed on the 200 wall: a 900 x 1200 hole right through', JSON.stringify(s.cuts));
  const first = s.cuts[0];
  await ev(() => document.querySelector('#mc-stands-cut').closest('.mc-stands').scrollIntoView({ block: 'start' }));
  await shot('2-placed');
  ok(/opening is cut/.test(await page.textContent('[data-mc-opening]')), 'Entity info: the opening is cut');

  // move 500 along red with the Move tool
  await page.keyboard.press('m'); await wait(300);
  const grab = [first.x / 1000, -0.06, first.z / 1000];
  await click(grab);
  const [tx, ty] = await screen([grab[0] + 0.3, grab[1], grab[2]]);
  await page.mouse.move(tx, ty, { steps: 6 }); await wait(400);
  await page.keyboard.type('500'); await page.keyboard.press('Enter'); await wait(700);
  s = await state();
  ok(s.cuts.length === 1 && s.holes === 2 && s.faces === 16 && Math.abs(Math.abs(s.cuts[0].x - first.x) - 500) <= 1 && s.cuts[0].z === first.z, 'moved 500: the hole moved, one hole only (the old place is whole)', JSON.stringify({ from: first, to: s.cuts }));
  await shot('3-moved');

  // width 1200 through the attributes
  await page.keyboard.press('Space'); await wait(200);
  await ev((id) => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id }]); mc.host.changed(); }, win);
  await wait(400);
  await page.getByRole('button', { name: 'Attributes…', exact: true }).click();
  await page.click('[data-add-sizes]');
  await page.click('dialog button[type="submit"]');
  await page.waitForSelector('dialog[open]', { state: 'detached' });
  await wait();
  const before = await state();
  await page.getByRole('button', { name: 'Options…', exact: true }).click();
  await page.fill('dialog [data-opt="width"]', '1200');
  await page.click('dialog button[type="submit"]');
  await page.waitForSelector('dialog[open]', { state: 'detached' });
  await wait(700);
  s = await state();
  ok(s.cuts.length === 1 && s.cuts[0].w === 1200 && s.cuts[0].h === 1200 && s.holes === 2 && s.undo === before.undo + 1, 'width 1200: the hole is 1200, one undo step', JSON.stringify(s.cuts));
  await shot('4-width');

  // the side faces of the hole are not picked: look into the hole from the side with the window hidden
  await ev((id) => { const mc = window.modelcraft; mc.model.change('hide', (x) => { x.root.insts.get(id).hidden = true; }); mc.host.setSel([]); mc.afterHistory(); }, win);
  const c = s.cuts[0];
  await cam([c.x / 1000 + 2.2, -1.6, 2.2], [c.x / 1000, 0.1, 1.3]);
  await wait(800);
  await page.keyboard.press('Space'); await wait(200);
  await click([c.x / 1000, 0.1, (c.z + c.h / 2) / 1000]);   // the middle of the left side face
  s = await state();
  ok(s.sel.length === 0 && s.cuts.length === 1, 'a click on a side face of the hole selects nothing', JSON.stringify(s.sel));
  await shot('5-hole');
  await click([c.x / 1000 - 0.4, 0, 1.1]);   // the wall beside the opening
  s = await state();
  ok(s.sel.length === 1 && s.sel[0][0] === 'f', 'the wall face itself is still selected by a click', JSON.stringify(s.sel));
  await page.keyboard.press('Control+a'); await wait(300);
  const nsel = await ev(() => { const mc = window.modelcraft, r = mc.model.root, j = new Set(r.cuts[0].jambs); return mc.host.sel.filter((x) => x.t === 'f' && j.has(x.id)).length; });
  ok(nsel === 0, 'Select all leaves the hole’s side faces out', nsel);
  await page.keyboard.press('Control+z'); await wait(500);   // show the window again

  // delete, undo
  await cam([3, -7.5, 3.2], [3, 0, 1.2]); await wait(500);
  await ev((id) => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([{ t: 'i', id }]); mc.host.changed(); }, win);
  await page.keyboard.press('Delete'); await wait(600);
  s = await state();
  ok(s.insts.length === 0 && s.holes === 0 && s.faces === whole.faces && s.verts === whole.verts, 'window deleted: the wall is whole', JSON.stringify(s));
  await shot('6-deleted');
  await page.keyboard.press('Control+z'); await wait(600);
  s = await state();
  ok(s.insts.length === 1 && s.holes === 2 && s.cuts[0].w === 1200, 'undo brings the window and the hole back', JSON.stringify(s.cuts));

  // a copy on the other wall (its front face seen from between the walls)
  const cid = await ev((id) => window.modelcraft.model.root.insts.get(id).def, win);
  await cam([3, -0.5, 6], [3, 4, 0.8]); await wait(800);
  await ev((id) => window.modelcraft.tools.set('place', id), cid);
  await click([3.5, 4, 1.2]);
  s = await state();
  ok(s.insts.length === 2 && s.cuts.length === 2 && s.holes === 4 && s.cuts.some((q) => q.y === 4000 && q.back === 4200), 'a copy on another wall cuts there', JSON.stringify(s.cuts));
  await shot('7-two-walls');

  // mark an outline on a face inside the component
  const marked = await ev(async (id) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const base = (Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const M = await import(base);
    const mc = window.modelcraft, m = mc.model, def = m.def(m.root.insts.get(id).def);
    let fid;
    m.change('outline', (x) => { const d = x.def(def.id); fid = [...d.faces.keys()][0]; M.addPolygon(d, [[0.1, 0, 0.1], [0.5, 0, 0.1], [0.5, 0, 0.7], [0.1, 0, 0.7]]); fid = [...d.faces.keys()].at(-1); }, [def.id]);
    mc.afterHistory(); mc.host.openContext([id]); mc.host.setSel([{ t: 'f', id: fid }]); mc.host.changed();
    return fid;
  }, win);
  await wait(600);
  await page.getByRole('button', { name: 'Use as the opening outline', exact: true }).click();
  await wait(600);
  s = await state();
  const sizes = s.cuts.map((q) => q.w + 'x' + q.h).sort().join();
  ok(marked > 0 && /x600/.test(sizes) && s.cuts.length === 2, 'marked face: the openings take its outline', sizes);
  await shot('8-marked');
  ok(errors.length === 0, 'no page errors', errors.slice(0, 5).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL (stopped) ' + e.stack);
} finally {
  await browser.close();
}
console.log(`openings: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
