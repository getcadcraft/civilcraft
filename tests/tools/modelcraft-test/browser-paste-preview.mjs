#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-paste-preview.mjs: 0.14 MW.211, the copy itself under the pointer on Paste and Place, on the real /lab page.
 * Shapes are made through the model; Copy, Paste, Escape, the click and Place are done as a person does them.
 *   flock tmp/pf11-browser.lock nice -n 10 node tools/modelcraft-test/browser-paste-preview.mjs
 */
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m + (extra ? ' - ' + extra : '')); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
// the Edit buttons wake up a moment after the selection changes: wait for that, as a person would
const act = async (a) => { await page.waitForFunction((x) => !document.querySelector('[data-act="' + x + '"]').disabled, a, { timeout: 5000 }); await page.evaluate((x) => document.querySelector('[data-act="' + x + '"]').click(), a); };
const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** The page position of world point p. */
const at = (p) => page.evaluate((q) => { const m = window.modelcraft, s = m.cam.project(q, m.cam.viewProj()), r = m.ui.over.getBoundingClientRect(); return { x: r.x + s[0], y: r.y + s[1] }; }, p);
const state = () => page.evaluate(() => {
  const m = window.modelcraft, g = m.view.ghost, o = m.host.overlayState;
  return {
    tool: m.tools.name, undo: m.model.undoStack.length, insts: m.model.root.insts.size, tip: m.ui.tip.textContent,
    ghost: g ? { inScene: m.view.scene.children.includes(g), tris: g.children.filter((c) => c.isMesh).reduce((n, c) => n + c.geometry.attributes.position.count / 3, 0), segs: g.children.filter((c) => c.isLineSegments).reduce((n, c) => n + c.geometry.attributes.position.count / 2, 0), at: [g.matrix.elements[12], g.matrix.elements[13], g.matrix.elements[14]] } : null,
    boxLines: (o?.lines || []).length, marker: o?.marker?.kind || null,
  };
});

try {
  console.log('machine: ' + await machine(page));
  const load = async () => { await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 40000 }); await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {}); };
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await load();
  // helpers in the page: an L-shaped solid as a group, a block to snap to, a component holding a group holding a cylinder
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const m = window.modelcraft.model;
    const all = (def) => [...def.faces.keys()].map((id) => ({ t: 'f', id })).concat([...def.edges.keys()].map((id) => ({ t: 'e', id })));
    window.mw = {
      solid: (pts, h) => m.change('solid', (mm) => { M.addPolygon(mm.root, pts, [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), h); return mm.makeGroup(mm.root, all(mm.root), 'group'); }),
      ring: (c, r, n) => M.ngonPts(c, [0, 0, 1], [1, 0, 0], r, n),
      wrap: (iid, kind) => m.change('wrap', (mm) => mm.makeGroup(mm.root, [{ t: 'i', id: iid }], kind)),
      clear: () => { window.modelcraft.host.setSel([]); m.change('clear', (mm) => { mm.root.insts.clear(); mm.purge(); }); window.modelcraft.afterHistory(); },
    };
    window.mw.L = window.mw.solid([[0, 0, 0], [3, 0, 0], [3, 1, 0], [1, 1, 0], [1, 3, 0], [0, 3, 0]], 1);
    window.mw.block = window.mw.solid([[6, 0, 0], [7, 0, 0], [7, 1, 0], [6, 1, 0]], 1);
    window.modelcraft.afterHistory();
    window.modelcraft.cam.fit(m.bbox());
    window.modelcraft.cam.zoomAt(1.6);
    window.modelcraft.view.invalidate();
  });
  await frame();

  // 1: copy and paste the L
  await page.evaluate(() => window.modelcraft.host.setSel([{ t: 'i', id: window.mw.L }]));
  await act('copy');
  await act('paste');
  let s = await state();
  ok(s.tool === 'paste' && !s.ghost, '1: Paste picks the paste tool', s.tip);
  const before = s;
  const end = [7, 0, 1];
  const p = await at(end);
  await page.mouse.move(p.x - 60, p.y - 40); await page.mouse.move(p.x, p.y);
  await frame();
  s = await state();
  // the L: two six-cornered faces (4 triangles each) and six sides (2 each) = 20 triangles, 18 edges
  ok(s.ghost && s.ghost.inScene && s.ghost.tris === 20 && s.ghost.segs === 18 && !s.boxLines, '1: the L itself follows the pointer (20 triangles, 18 edges, no box)', JSON.stringify(s.ghost));
  ok(s.marker === 'end' && s.ghost && s.ghost.at.every((v, i) => Math.abs(v - end[i]) < 1e-9), '1: its origin snaps to an endpoint of the model', s.marker + ' ' + JSON.stringify(s.ghost?.at));
  await page.screenshot({ path: 'tmp/modelcraft-test/mw211-1-paste.png' });

  // 3: Escape
  await page.keyboard.press('Escape');
  await frame();
  s = await state();
  ok(!s.ghost && s.tool === 'select' && s.undo === before.undo && s.insts === before.insts, '3: Escape takes the preview away; nothing added, Undo list unchanged', JSON.stringify({ tool: s.tool, undo: s.undo, was: before.undo }));

  // 2: click
  await act('paste');
  await page.mouse.move(p.x - 30, p.y - 20); await page.mouse.move(p.x, p.y);
  await frame();
  const shown = (await state()).ghost.at;
  await page.mouse.down(); await page.mouse.up();
  await frame();
  s = await state();
  const landed = await page.evaluate(() => { const m = window.modelcraft, i = m.model.root.insts.get(m.host.sel[0].id); return m.model.bbox(m.model.def(i.def), i.m).min; });
  ok(!s.ghost && s.insts === before.insts + 1 && s.undo === before.undo + 1 && landed.every((v, i) => Math.abs(v - shown[i]) < 1e-9), '2: the click puts the copy exactly where the preview was; the preview is gone', JSON.stringify({ shown, landed }));

  // changing tool while carrying
  await act('paste');
  await page.mouse.move(p.x - 80, p.y);
  await frame();
  await page.keyboard.press('l');
  await frame();
  s = await state();
  ok(!s.ghost && s.tool === 'line', 'picking another tool takes the preview away', s.tool);
  await page.keyboard.press('Space');

  // Paste in place (unchanged)
  const n0 = (await state()).insts;
  await page.evaluate(() => window.modelcraft.host.setSel([{ t: 'i', id: window.mw.L }]));
  await act('copy'); await act('paste-in-place');
  await frame();
  s = await state();
  const inPlace = await page.evaluate(() => { const m = window.modelcraft, i = m.model.root.insts.get(m.host.sel[0].id); return m.model.bbox(m.model.def(i.def), i.m).min; });
  ok(s.insts === n0 + 1 && !s.ghost && inPlace.every((v) => Math.abs(v) < 1e-9), 'Paste in place puts the copy where the original is', JSON.stringify(inPlace));

  // 4: a component holding a group holding a cylinder
  await page.evaluate(() => { const cyl = window.mw.solid(window.mw.ring([10, 0, 0], 0.5, 24), 2); window.mw.comp = window.mw.wrap(window.mw.wrap(cyl, 'group'), 'component'); window.modelcraft.afterHistory(); window.modelcraft.host.setSel([{ t: 'i', id: window.mw.comp }]); });
  await act('copy'); await act('paste');
  const q = await at([4, 4, 0]);
  await page.mouse.move(q.x - 20, q.y); await page.mouse.move(q.x, q.y);
  await frame();
  s = await state();
  ok(s.ghost && s.ghost.tris === 92 && s.ghost.segs >= 48, '4: the component, the group in it and the cylinder all show', JSON.stringify(s.ghost));
  await page.screenshot({ path: 'tmp/modelcraft-test/mw211-4-nested.png' });
  await page.keyboard.press('Escape');

  // 6: Place from the component list
  await page.evaluate(() => { const m = window.modelcraft.model; window.mw.compName = m.def(m.root.insts.get(window.mw.comp).def).name; });
  const placeBtn = await page.evaluate(() => { const name = window.mw.compName; const li = [...document.querySelectorAll('li')].find((x) => x.querySelector('.mc-linkbtn') && x.textContent.includes(name)); const b = li && [...li.querySelectorAll('.mc-linkbtn')].find((x) => x.textContent.trim() === 'Place'); if (b) b.click(); return !!b; });
  ok(placeBtn, '6: the component list has Place');
  await page.mouse.move(q.x - 30, q.y); await page.mouse.move(q.x, q.y);
  await frame();
  s = await state();
  ok(s.tool === 'place' && s.ghost && s.ghost.tris === 92 && !s.boxLines, '6: Place carries the same preview', JSON.stringify({ tool: s.tool, ghost: s.ghost }));
  await page.screenshot({ path: 'tmp/modelcraft-test/mw211-6-place.png' });
  const where = s.ghost?.at;
  await page.mouse.down(); await page.mouse.up();
  await frame();
  const placed = await page.evaluate(() => { const m = window.modelcraft, i = m.model.root.insts.get(m.host.sel[0].id); return [i.m[12], i.m[13], i.m[14]]; });
  s = await state();
  ok(!s.ghost && placed.every((v, i) => Math.abs(v - where[i]) < 1e-9), '6: the placed copy lands where the preview was', JSON.stringify({ where, placed }));

  // 5: over the budgets
  for (const [n, want] of [[300, 'edges'], [1500, 'box']]) {
    await page.evaluate((count) => {
      window.mw.clear();
      const one = window.mw.solid(window.mw.ring([0, 0, 0], 0.4, 24), 1), comp = window.mw.wrap(one, 'component');
      const m = window.modelcraft.model;
      const ids = m.change('many', (mm) => { const d = mm.root.insts.get(comp), out = [comp]; for (let k = 1; k < count; k++) { const mat = d.m.slice(); mat[12] += k % 40; mat[13] += Math.floor(k / 40); out.push(mm.place(mm.root, d.def, mat)); } return out; });
      window.modelcraft.afterHistory();
      window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id })));
      window.modelcraft.cam.fit(m.bbox());
      window.modelcraft.view.invalidate();
    }, n);
    await frame();
    await act('copy');
    const t0 = Date.now();
    await act('paste');
    const startMs = Date.now() - t0;
    const c = await at([5, 5, 1]);
    await page.mouse.move(c.x, c.y);
    await frame();
    const ms = await page.evaluate(() => { const m = window.modelcraft, r = m.ui.over.getBoundingClientRect(); const times = []; for (let k = 0; k < 20; k++) { const t = performance.now(); m.tools.move({ x: r.width / 2 + k * 4, y: r.height / 2 + k * 2 }); m.view.draw(); m.view.renderer.getContext().finish(); times.push(performance.now() - t); } times.sort((a, b) => a - b); return times[10]; });
    s = await state();
    if (want === 'edges') ok(s.ghost && s.ghost.tris === 0 && s.ghost.segs > 0 && /^Edges only/.test(s.tip), '5: over the triangle budget (' + n + ' cylinders) edges show and the tip says so', JSON.stringify({ ghost: s.ghost, tip: s.tip }));
    else ok(!s.ghost && s.boxLines === 12 && /^Outline box only/.test(s.tip), '5: over the edge budget (' + n + ' cylinders) the box shows and the tip says so', JSON.stringify({ lines: s.boxLines, tip: s.tip }));
    console.log('       paste started in ' + startMs + ' ms; a pointer move with its redraw: median ' + ms.toFixed(1) + ' ms');
    await page.screenshot({ path: 'tmp/modelcraft-test/mw211-5-' + want + '.png' });
    await page.keyboard.press('Escape');
    await frame();
    ok(!(await state()).ghost, '5: Escape takes it away');
  }
  ok(!problems.length, 'no page errors', problems.slice(0, 5).join(' | '));
} catch (e) {
  ok(false, 'the run finished', e.stack);
} finally {
  await browser.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
