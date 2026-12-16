#!/usr/bin/env node
// gpu-with: public_html/assets/apps/partcraft/dev
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-cross.mjs — 0.15 MW.752: removed and revolved cross-sections (lab). An arm with a cross-shaped profile on
 * a hub: Drawing, Add view, Removed section across the arm (only the cross, hatched, lettered); switched to revolved it sits
 * on the front view at the cut; the part changed, both follow; saved, reopened, PDF and DXF.
 *   node tools/partcraft-test/browser-drawing-cross.mjs [--state …] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Built in the page from the lab's own modules: hub x -20…0, an arm x 0…100 whose profile is a cross of 30 × 6 bars. */
const armPart = async () => {
  const base = '/assets/apps/partcraft/dev/';
  const P = await import(base + 'part.js'), S = await import(base + 'sketch.js'), { solveSketch } = await import(base + 'solver.js');
  const part = P.newPart('Arm');
  const slab = (plane, a, b, depth) => {
    const sk = S.newSketch(); S.addRect(sk, a, b); solveSketch(sk);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: plane }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth });
  };
  slab('front', [-20, 0], [0, 30], 30);   // hub
  slab('front', [0, 12], [100, 18], 30);   // the flat web: y 12…18, z 0…30
  slab('top', [0, -18], [100, -12], 30);   // the upright web: z 12…18, y 0…30
  return P.toJSON(part);
};

/** MW.803: a plate 100 × 60 × 10 with holes; `slot` opens it where a stepped line steps. Built in the page. */
const platePart = async ({ holes, slot }) => {
  const base = '/assets/apps/partcraft/dev/';
  const P = await import(base + 'part.js'), S = await import(base + 'sketch.js'), { solveSketch } = await import(base + 'solver.js');
  const part = P.newPart('Plate');
  const add = (make, op) => {
    const sk = S.newSketch(); make(sk); solveSketch(sk);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 10, ...(op ? { op, reverse: true } : {}) });
  };
  add((sk) => S.addRect(sk, [0, 0], [100, 60]));
  for (const c of holes) add((sk) => S.addCircle(sk, c, 4), 'cut');
  if (slot) add((sk) => S.addRect(sk, [44, 5], [56, 55]), 'cut');
  return P.toJSON(part);
};

/** MW.803: cross-sections on stepped and aligned lines. ui = the helpers of run(). */
async function legs(h, ui) {
  const { page, ok, pc, built, shot } = h, { wait, settled, openDrawing, screen, views, state } = ui;
  const exact = process.env.PC_EXACT === '1';
  const word = () => pc(() => document.querySelector('[data-status]').textContent);
  const panel = () => pc(() => document.querySelector('[data-props]').textContent);
  const load = async (opts) => {
    await h.open();
    await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), await page.evaluate(platePart, opts));
    await built();
    await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close?.(); d.remove(); } });
    if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); }
    await openDrawing();
  };
  // where the top view shows the sketch's y: from the hole at x = 20 or 25, which is at y
  const vOfY = (x, y) => pc(([x, y]) => {
    const v = window.partcraft.drawing.data.views.top;
    const ks = v.visible.filter((g) => Math.abs((g[0] + g[2]) / 2 - x) < 4.5).flatMap((g) => [g[1], g[3]]).filter((k) => k > v.box.v0 + 1 && k < v.box.v1 - 1);
    const at = (Math.min(...ks) + Math.max(...ks)) / 2;
    return Math.abs(at - v.box.v0 - y) < Math.abs(v.box.v1 - at - y) ? { from: v.box.v0, way: 1 } : { from: v.box.v1, way: -1 };
  }, [x, y]).then((m) => (k) => m.from + m.way * k);
  const draw = async (cmd, pts) => {
    await page.click('[data-drawing-menu] > summary');
    await page.click(`[data-drawing-menu] [data-cmd="${cmd}"]`);
    await wait(200);
    for (const [u, v] of pts) { await page.mouse.click(...await screen('top', u, v)); await wait(350); }
    if (cmd === 'dr-ssection') await page.keyboard.press('Enter');
    await settled();
    return (await views()).at(-1);
  };
  const shows = async (value) => { await page.selectOption('[data-props] [data-draw="cross"]', value); await wait(600); await settled(); };
  // select a view from the sheet's list (Select, not Rename); says what was clicked if the view's panel does not come
  const pick = async (id) => {
    await pc(() => { window.__clicks = []; if (!window.__clickLog) { window.__clickLog = true; document.addEventListener('click', (e) => window.__clicks.push((e.target.closest('button,input,select,li') || e.target).outerHTML.slice(0, 160)), true); } });
    await page.click(`[data-view-row="${id}"] button:not([data-view-rename])`);
    await wait(300);
    if (!(await pc(() => !!document.querySelector('[data-props] [data-draw="cross"]')))) console.log('    pick ' + id + ': no Shows choice; clicks ' + JSON.stringify(await pc(() => window.__clicks)) + ' row ' + await pc((id) => document.querySelector(`[data-view-row="${id}"]`)?.outerHTML.slice(0, 400), id));
  };
  const cutArea = (id) => pc((id) => {
    const v = window.partcraft.drawing.data.views[id];
    return v && { visible: v.visible.length, legs: v.onView?.length || 0, area: Math.abs(v.cut.reduce((a, g) => a + (g[0] * g[3] - g[2] * g[1]) / 2, 0)) };
  }, id);
  const exported = async (tag, name) => {
    await page.keyboard.press('Escape'); await wait(300);
    const dl = page.waitForEvent('download');
    await page.click('[data-props] button:has-text("Export PDF")');
    const pdf = path.join(h.OUT, tag + '.pdf');
    await (await dl).saveAs(pdf);
    const txt = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
    const dx = page.waitForEvent('download');
    await page.click('[data-props] [data-sheet-format="dxf"]');
    const dxf = path.join(h.OUT, tag + '.dxf');
    await (await dx).saveAs(dxf);
    const t = fs.readFileSync(dxf, 'utf8');
    ok(fs.statSync(pdf).size > 1000 && (txt.error || !name || txt.stdout.includes(name)) && (!name || t.includes(name)) && (t.match(/^\s*LINE\s*$/gm) || []).length > 20, `${tag}: PDF (${fs.statSync(pdf).size} bytes${txt.error ? ', text not read here' : ''}) and DXF written${name ? ' with ' + name : ''}`);
  };

  if (!exact) {
    console.log('\n== stepped section through two holes (MW.803)');
    const holes = [[20, 15], [80, 45]];
    await load({ holes });
    let V = await vOfY(20, 15);
    const stepped = [[-2, V(15)], [50, V(15)], [50, V(45)], [102, V(45)]];
    let v = await draw('dr-ssection', stepped);
    ok(v?.type === 'section' && v.line.length === 4 && !v.cross, 'a stepped section is drawn');
    const whole = await cutArea(v.id);
    await shows('removed');
    v = (await views()).at(-1);
    let c = await cutArea(v.id);
    ok(v.cross === 'removed' && c.visible === 0 && Math.abs(c.area - whole.area) < 1e-6 && Math.abs(c.area - 840) < 1, `removed: the cut shapes of both legs only (${c.area.toFixed(1)} mm², whole section ${whole.area.toFixed(1)}, lines behind ${whole.visible} → ${c.visible})`);
    const atStep = await pc((id) => window.partcraft.drawing.data.views[id].cut.filter((g) => Math.abs(g[0] - 50) < 1e-3 && Math.abs(g[2] - 50) < 1e-3).length, v.id);
    ok(atStep === 0, 'no line where the two legs meet at the step (' + atStep + ')');
    let s = await state();
    ok(s.words.includes('Section ' + v.letter + '-' + v.letter) && s.bold.filter((t) => t === v.letter).length === 2, 'named, and the stepped line has its letters');
    await shot('legs-stepped-removed');
    await exported('stepped-removed', 'Section ' + v.letter + '-' + v.letter);
    await pick(v.id);
    await shows('revolved');
    const said = await word();
    ok((await views()).at(-1).cross === 'removed' && /bends or steps inside solid material/.test(said), 'revolved where the line steps in solid material is refused in words: ' + said);
    ok(await pc(() => document.querySelector('[data-props] [data-draw="cross"]').value) === 'removed', 'and the list still says removed');

    console.log('\n== stepped, with a slot where it steps');
    await load({ holes, slot: true });
    V = await vOfY(20, 15);
    v = await draw('dr-ssection', stepped);
    await shows('revolved');
    v = (await views()).at(-1);
    c = await cutArea(v.id);
    s = await state();
    const place = await pc((id) => { const m = window.partcraft.drawing.sheet.maps; return m[id] && { s: m[id].s - m.top.s, h: m[id].h / m.top.s }; }, v.id);
    ok(v.cross === 'revolved' && c?.legs === 2 && place && Math.abs(place.s) < 1e-12 && Math.abs(place.h - 40) < 0.01 && !s.bold.includes(v.letter), `revolved: each leg's shape on its own leg of the top view ${JSON.stringify(place)}`);
    await shot('legs-stepped-revolved');
    await exported('stepped-revolved');
    const slotless = await page.evaluate(platePart, { holes });
    const kept = await pc(() => JSON.stringify(window.partcraft.part.drawing));
    await pc(([t, d]) => { const p = JSON.parse(t); p.drawing = JSON.parse(d); return window.partcraft.openText(JSON.stringify(p), 'Plate.partcraft.json'); }, [slotless, kept]);
    await built(); await openDrawing();
    ok(!(await state()).maps[v.id] && /is not drawn/.test(await panel()), 'the slot taken away: the revolved section is not drawn, and the panel says why');
  }

  console.log('\n== angled section (MW.803)' + (exact ? ', exact kernel' : ''));
  const a = Math.PI / 6, holes = [[25, 30], [50, 30], [50 + 30 * Math.cos(a), 30 + 30 * Math.sin(a)]];
  await load({ holes });
  const V = await vOfY(25, 30);
  let v = await draw('dr-asection', [[-2, V(30)], [50, V(30)], [50 + 40 * Math.cos(a), V(30 + 40 * Math.sin(a))]]);
  ok(v?.type === 'section' && v.line.length === 3, 'an aligned section is drawn, bent at the middle hole');
  const whole = await cutArea(v.id);
  await shows('removed');
  v = (await views()).at(-1);
  let c = await cutArea(v.id);
  ok(v.cross === 'removed' && c.visible === 0 && whole.visible > 0 && Math.abs(c.area - whole.area) < 0.05, `removed: the cut shapes of both legs, the second turned (${c.area.toFixed(2)} mm², whole ${whole.area.toFixed(2)})`);
  await shot('legs-angled-removed');
  await exported('angled-removed', 'Section ' + v.letter + '-' + v.letter);
  await pick(v.id);
  await shows('revolved');
  v = (await views()).at(-1);
  c = await cutArea(v.id);
  const s = await state();
  const dir = await pc((id) => window.partcraft.drawing.data.views[id]?.onView?.map((p) => p.along.map((k) => +Math.abs(k).toFixed(3))), v.id);
  ok(v.cross === 'revolved' && c?.legs === 2 && !!s.maps[v.id] && dir[1][0] === 0.866 && dir[1][1] === 0.5, 'revolved, bent in a hole: on the top view, the second shape along the second leg ' + JSON.stringify(dir));
  await shot('legs-angled-revolved');
  await exported('angled-revolved');
}

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms = 250) => page.waitForTimeout(ms);
  const settled = async () => { await wait(500); await pc(() => window.partcraft.built()); await wait(400); };
  // the lab account can carry another screen layout (the clicks below want the standard bars): ask for it on every open
  await h.ctx.addInitScript(() => { try { localStorage.removeItem('cc-workspace-app'); } catch { /* no storage */ } });
  const plainOpen = h.open;
  h.open = () => plainOpen('/lab/partcraft?workspace=standard');
  await h.open();
  console.log('  page: ' + await pc(() => document.body.className + ' | ' + Object.keys(localStorage).filter((k) => /^cc-(workspace|app-settings)/.test(k)).map((k) => k + '=' + localStorage.getItem(k).slice(0, 200)).join(' ')));
  const openDrawing = async () => {
    await tool('drawing');
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
    await settled();
  };
  const screen = (id, u, v) => pc(([id, u, v]) => {
    const m = window.partcraft.drawing.sheet.maps[id], g = document.querySelector('[data-sheet] svg g').getScreenCTM();
    const p = new DOMPoint(...m.toSheet(u, v)).matrixTransform(g);
    return [p.x, p.y];
  }, [id, u, v]);
  const views = () => pc(() => window.partcraft.part.drawing?.views || []);
  const state = () => pc(() => {
    const d = window.partcraft.drawing, s = d.sheet;
    return { maps: Object.fromEntries(Object.values(s.maps).map((m) => [m.id, { x: m.x, y: m.y, w: m.w, h: m.h, s: m.s }])), omitted: s.omitted, words: s.texts.map((t) => t.text), bold: s.texts.filter((t) => t.bold).map((t) => t.text),
      cut: Object.fromEntries(Object.entries(d.data.views).filter(([, v]) => v.cut).map(([k, v]) => [k, { visible: v.visible.length, area: Math.abs(v.cut.reduce((a, g) => a + (g[0] * g[3] - g[2] * g[1]) / 2, 0)), box: v.box }])) };
  });
  // thick lines of the sheet lying level on the front view's y = 12 edge of the flat web, running past the cut
  const acrossGap = () => pc(() => {
    const s = window.partcraft.drawing.sheet, m = s.maps.front, [x, y] = m.toSheet(50, 12);
    return s.strokes.filter((k) => k.width === 0.5).flatMap((k) => k.segs).filter((g) => Math.abs(g[1] - y) < 1e-4 && Math.abs(g[3] - y) < 1e-4 && Math.min(g[0], g[2]) < x && Math.max(g[0], g[2]) > x).length;
  });
  const addSection = async (cmd) => {
    await page.click('[data-drawing-menu] > summary');
    await page.click(`[data-drawing-menu] [data-cmd="${cmd}"]`);
    await wait(200);
    await page.mouse.click(...await screen('front', 50, -2)); await wait(200);
    await page.mouse.click(...await screen('front', 50, 38));   // well past the part
    await settled();
  };

  console.log('\n== drawing: removed and revolved cross-sections (MW.752)');
  await pc((t) => window.partcraft.openText(t, 'Arm.partcraft.json'), await page.evaluate(armPart));
  await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); }
  await openDrawing();

  // 1. a removed section across the arm
  await addSection('dr-rsection');
  let v = (await views())[0];
  ok(v?.type === 'section' && v.cross === 'removed' && v.of === 'front', 'Add view, Removed section, two clicks: a removed section of the front view');
  let s = await state();
  const want = 30 * 6 * 2 - 36;
  ok(s.maps[v.id] && !s.omitted.length && s.cut[v.id].visible === 0 && Math.abs(s.cut[v.id].area - want) < 0.05, `it draws only the cross (${s.cut[v.id]?.area.toFixed(2)} mm², ${want} worked out)`);
  ok(s.words.includes('Section ' + v.letter + '-' + v.letter) && s.bold.filter((t) => t === v.letter).length === 2, 'it is named, and its cutting line has the letters');
  await shot('cross-removed');
  // it can be put anywhere
  const before = s.maps[v.id];
  const from = await pc((id) => { const m = window.partcraft.drawing.sheet.maps[id], g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(m.x + m.w / 2, m.y + m.h / 2).matrixTransform(g); return [p.x, p.y]; }, v.id);
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + 90, from[1] - 60, { steps: 10 }); await page.mouse.up();
  await settled();
  s = await state();
  ok(Math.abs(s.maps[v.id].x - before.x) > 5 && Math.abs(s.maps[v.id].y - before.y) > 5, 'dragged, it goes where it is put, both ways');
  ok(await acrossGap() > 0, 'the front view is whole');

  // 2. switched to revolved
  await page.click(`[data-view-row="${v.id}"] button:last-child`).catch(() => {});
  await wait(200);
  await page.selectOption('[data-props] [data-draw="cross"]', 'revolved');
  await settled();
  v = (await views())[0];
  s = await state();
  const on = await pc((id) => { const M = window.partcraft.drawing.sheet.maps, f = M.front, c = M[id]; const x = window.partcraft.part.drawing.views.find((q) => q.id === id).line[0][0];   // where the two clicks put the cut
    return c && { dx: c.x + c.w / 2 - f.toSheet(x, 15)[0], dy: c.y + c.h / 2 - f.toSheet(x, 15)[1], s: c.s - f.s, w: c.w / f.s, h: c.h / f.s }; }, v.id);
  ok(v.cross === 'revolved' && on && Math.abs(on.dx) < 1e-6 && Math.abs(on.dy) < 1e-6 && Math.abs(on.s) < 1e-12, 'switched to revolved, it sits on the front view at the cut ' + JSON.stringify(on));
  ok(!s.words.includes('Section ' + v.letter + '-' + v.letter) && !s.bold.includes(v.letter), 'with no name and no letters');
  ok(await acrossGap() === 0, 'and the front view is broken under it');
  await shot('cross-revolved');
  await page.click('[data-props] [data-draw="break-under"] input, [data-props] input[data-draw="break-under"]').catch(async () => { await page.click('[data-props] [data-draw="break-under"]'); });
  await settled();
  ok((await views())[0].keepLines === true && await acrossGap() > 0, 'unticked, the lines under it stay');
  await page.click('[data-props] [data-draw="break-under"] input, [data-props] input[data-draw="break-under"]').catch(async () => { await page.click('[data-props] [data-draw="break-under"]'); });
  await settled();
  ok(await acrossGap() === 0, 'ticked again, broken');

  // a removed one as well, so both are seen to follow the part
  await page.keyboard.press('Escape'); await wait(200);
  await addSection('dr-rsection');
  const rem = (await views()).at(-1);
  ok(rem.cross === 'removed' && rem.id !== v.id, 'a second cross-section, removed: the clicks go through the revolved one to the front view');

  // 3. change the part
  await tool('dr-back');
  await page.waitForFunction(() => window.partcraft.mode !== 'drawing');
  const last = await pc(() => window.partcraft.part.features.at(-1).id);
  await pc((id) => {
    const PC = window.partcraft, P = PC.P, part = JSON.parse(P.toJSON(PC.part));
    part.features.find((f) => f.id === id).depth = 40;   // the upright web now stands 40 high
    return PC.openText(JSON.stringify(part), 'Arm.partcraft.json');
  }, last);
  await built();
  await openDrawing();
  s = await state();
  const want2 = want + 6 * 10;
  ok(Math.abs(s.cut[rem.id].area - want2) < 0.05 && Math.abs(s.cut[v.id].area - want2) < 0.05 && Math.abs(s.maps[v.id].h / s.maps[v.id].s - 40) < 0.01, `the part changed, both follow (${s.cut[rem.id].area.toFixed(1)} and ${s.cut[v.id].area.toFixed(1)} mm²)`);
  await shot('cross-both-changed');

  // 4. save, reopen, export
  const saved = page.waitForEvent('download');
  await pc(() => document.querySelector('[data-cmd="save"]')?.click());
  const savedPath = path.join(h.OUT, 'cross.partcraft.json');
  await (await saved).saveAs(savedPath);
  const text = fs.readFileSync(savedPath, 'utf8'), json = JSON.parse(text);
  ok(json.drawing.views.map((q) => q.cross).join() === 'revolved,removed', 'the saved file carries both (' + json.drawing.views.map((q) => q.cross) + ')');
  const kept = s;
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'cross.partcraft.json'), text);
  await built();
  await openDrawing();
  await pc(() => { const d = document.querySelector('[data-autosave-dialog]'); if (d) { d.close?.(); d.remove(); } });
  s = await state();
  ok([v.id, rem.id].every((k) => s.maps[k] && Math.abs(s.maps[k].x - kept.maps[k].x) < 1e-6 && Math.abs(s.cut[k].area - kept.cut[k].area) < 1e-6) && !s.omitted.length, 'reopened: the same two sections in the same places');
  const dl = page.waitForEvent('download');
  await page.click('[data-props] button:has-text("Export PDF")');
  const pdf = path.join(h.OUT, 'cross.pdf');
  await (await dl).saveAs(pdf);
  const txt = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
  ok(fs.statSync(pdf).size > 1000 && (txt.error || txt.stdout.includes('Section ' + rem.letter + '-' + rem.letter)), 'the PDF is written with the removed section named (' + fs.statSync(pdf).size + ' bytes)');
  const dx = page.waitForEvent('download');
  await page.click('[data-props] [data-sheet-format="dxf"]');
  const dxf = path.join(h.OUT, 'cross.dxf');
  await (await dx).saveAs(dxf);
  const dxfText = fs.readFileSync(dxf, 'utf8');
  ok(dxfText.includes('Section ' + rem.letter + '-' + rem.letter), 'the DXF has the removed section');
  // the revolved one in the DXF: lines inside its outline on the sheet
  const inside = await pc((id) => { const m = window.partcraft.drawing.sheet.maps[id]; return [m.x, m.y, m.x + m.w, m.y + m.h]; }, v.id);
  const L = dxfText.split(/\r?\n/).map((q) => q.trim());
  let n = 0;
  for (let i = 0; i < L.length; i++) if (L[i] === 'LINE') {
    const g = {}; for (let k = i + 1; k + 1 < L.length && L[k] !== '0'; k += 2) g[L[k]] = Number(L[k + 1]);
    if ([[g['10'], g['20']], [g['11'], g['21']]].every(([x, y]) => x > inside[0] - 0.01 && x < inside[2] + 0.01 && y > inside[1] - 0.01 && y < inside[3] + 0.01)) n++;
  }
  ok(n > 20, 'and the revolved section\'s outline and hatch (' + n + ' lines inside its place)');
  // the Revolved section menu item itself, and a dimension taken on the removed section
  await page.click('[data-draw-back], [data-cmd="dr-back"]').catch(() => tool('dr-back'));
  await page.waitForFunction(() => window.partcraft.mode !== 'drawing').catch(() => {});
  await openDrawing();
  await addSection('dr-vsection');
  const third = (await views()).at(-1);
  s = await state();
  ok(third.cross === 'revolved' && !!s.maps[third.id] && !s.omitted.includes(third.id), 'Add view, Revolved section: the menu item makes one on the view');
  const dimsBefore = await pc(() => window.partcraft.drawing.sheet.dims.length);
  // the two ends of one arm of the cross, then where the figure goes
  const ends = await pc((id) => { const box = window.partcraft.drawing.data.views[id].box; const pts = window.partcraft.drawing.data.views[id].cut.flatMap((g) => [[g[0], g[1]], [g[2], g[3]]]); const lo = pts.filter((p) => Math.abs(p[0] - box.u0) < 1e-6), hi = pts.filter((p) => Math.abs(p[0] - box.u1) < 1e-6); return [lo[0], hi[0]]; }, rem.id);
  await page.click('[data-dims-menu] > summary');
  await page.click('[data-dims-menu] [data-cmd="dr-dim"]');
  await wait(200);
  await page.mouse.click(...await screen(rem.id, ...ends[0])); await wait(200);
  await page.mouse.click(...await screen(rem.id, ...ends[1])); await wait(200);
  const below = await screen(rem.id, ...ends[0]);
  await page.mouse.click(below[0] + 20, below[1] + 60);
  await settled();
  const dims = await pc(() => window.partcraft.drawing.sheet.dims.map((q) => ({ view: q.view, text: q.text, lost: !!q.lost })));
  ok(dims.length === dimsBefore + 1 && dims.at(-1).view === rem.id && !dims.at(-1).lost, 'a dimension is taken on the cross-section: ' + JSON.stringify(dims.at(-1)));
  await shot('cross-dimension');
  await legs(h, { wait, settled, openDrawing, screen, views, state });
  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: process.env.PC_EXACT === '1' });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
