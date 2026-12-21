#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-midpoint-face-sketch.mjs — 0.16 MW.1017 in /lab/partcraft, by real clicks and keys: Midpoint for two lines, a point
 * and an arc, a line and an arc and two arcs (solve, symbol, drag, delete, Undo, redundant, save and open, script), and from a
 * face of the model to its sketch (menu, Shift + double-click, command; a fillet; a loft with Exact Solids).
 *   PC_EXACT=0 node tools/partcraft-test/browser-midpoint-face-sketch.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const a0 = cliArgs();
if (!process.argv.includes('--out')) a0.out = path.join(REPO, 'tmp/shots/mw1017');
const h = await startHarness({ ...a0, exact: false });
const { page, ok, pc, built, shot } = h;
const status = async () => (await h.statusText() || '').trim();
const wait = (ms = 150) => page.waitForTimeout(ms);
const near = (a, b, tol = 1e-5) => Math.abs(a - b) <= tol;

const sk2page = (p) => pc((q) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(q); return [r.left + x, r.top + y]; }, p);
const clickSk = async (p, shift = false) => { const [x, y] = await sk2page(p); await page.mouse.move(x - 1, y - 1); await page.mouse.move(x, y); if (shift) await page.keyboard.down('Shift'); await page.mouse.click(x, y); if (shift) await page.keyboard.up('Shift'); await wait(120); };
const dragSk = async (p, q) => { const [x, y] = await sk2page(p), [u, v] = await sk2page(q); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + u) / 2, (y + v) / 2, { steps: 5 }); await page.mouse.move(u, v, { steps: 5 }); await page.mouse.up(); await wait(200); };
const sketchNow = () => pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing); return JSON.parse(JSON.stringify(f.sketch)); });
const info = () => pc(() => { const i = window.partcraft.editor.host.info(); return { dof: i.dof, red: (i.redundant || []).length, bad: (i.conflicts || []).length }; });
const geo = (fn, arg) => pc(fn, arg);
const middles = (ids) => pc((list) => { const w = window.partcraft, sk = w.part.features.find((x) => x.id === w.editing).sketch; return list.map((id) => w.S.middleOf(sk, w.S.byId(sk, id))); }, ids);
const edit = async (body, arg) => { const out = await pc(([src, a]) => { const w = window.partcraft; let r; w.editor.host.commit('test', (sk) => { r = new Function('S', 'sk', 'a', src)(w.S, sk, a); }); w.editor.draw(); return r; }, [body, arg]); await wait(200); return out; };
const deselect = async () => { await pc(() => { const e = window.partcraft.editor; e.setTool('select'); e.sel.clear(); e.host.changed(); e.draw(); }); await wait(150); };
const midButton = () => page.locator('.pc-actions button', { hasText: 'Midpoint' });
const freshSketch = async () => {
  await pc(() => window.partcraft.openText(JSON.stringify(window.partcraft.P.newPart('Mid')), 'Mid.partcraft.json'));
  await built();
  await page.click('[data-plane="top"]');
  await h.tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => { window.partcraft.editor.setView({ cx: 20, cy: 10, s: 8 }); window.partcraft.editor.autoRelations = false; window.partcraft.editor.setTool('select'); });
};

try {
  h.problems.length = 0;
  console.log('\n== two lines');
  await freshSketch();
  const L = await edit(`return [S.addLine(sk, [0, 0], [40, 0]).id, S.addLine(sk, [10, 10], [30, 30]).id];`);
  const before = await info();
  await clickSk([5, 0]); await clickSk([12.5, 12.5], true);
  ok((await midButton().count()) === 1, 'two lines selected: the panel offers ' + await midButton().first().textContent().catch(() => 'nothing'));
  await midButton().first().click(); await wait(300);
  let [m1, m2] = await middles(L), after = await info();
  ok(near(m1[0], m2[0]) && near(m1[1], m2[1]), `the middles meet at ${m1.map((v) => v.toFixed(3))}`);
  ok(before.dof - after.dof === 2, `freedoms ${before.dof} -> ${after.dof}`);
  const glyphs = await pc(() => { const e = window.partcraft.editor; const k = e.sk.constraints.filter((c) => c.type === 'midpoint').map((c) => c.id); return e.glyphBoxes.filter((b) => k.includes(b.id)); });
  ok(glyphs.length === 1, 'one M symbol for the pair');
  await shot('1-two-lines');
  let sk = await sketchNow();
  const end = await geo((id) => { const w = window.partcraft, s = w.part.features.find((x) => x.id === w.editing).sketch; return w.S.pointXY(s, w.S.byId(s, id).p2); }, L[0]);
  await deselect();
  await dragSk(end, [end[0] + 6, end[1] - 8]);
  [m1, m2] = await middles(L);
  const moved = await geo((id) => { const w = window.partcraft, s = w.part.features.find((x) => x.id === w.editing).sketch; return w.S.pointXY(s, w.S.byId(s, id).p2); }, L[0]);
  ok(Math.hypot(moved[0] - end[0], moved[1] - end[1]) > 3 && near(m1[0], m2[0]) && near(m1[1], m2[1]), 'an end dragged: the middles stay together');
  // the symbol: picked and deleted, then Undo
  const g = await pc(() => { const e = window.partcraft.editor; const k = e.sk.constraints.find((c) => c.type === 'midpoint').id; const b = e.glyphBoxes.find((x) => x.id === k), r = e.canvas.getBoundingClientRect(); return [r.left + b.x + 7, r.top + b.y + 7]; });
  await page.mouse.click(g[0], g[1]); await wait(150);
  await page.keyboard.press('Delete'); await wait(300);
  ok((await sketchNow()).constraints.every((c) => c.type !== 'midpoint') && (await info()).dof === before.dof, 'deleted from its symbol: the lines are free again');
  await page.keyboard.press('Control+z'); await wait(400);
  ok((await sketchNow()).constraints.filter((c) => c.type === 'midpoint').length === 1, 'Undo brings it back');

  console.log('\n== the same pair twice');
  await deselect();
  const ends = await geo((ids) => { const w = window.partcraft, s = w.part.features.find((x) => x.id === w.editing).sketch; return ids.map((id) => { const l = w.S.byId(s, id), p = w.S.pointXY(s, l.p1), q = w.S.pointXY(s, l.p2); return [p[0] * 0.8 + q[0] * 0.2, p[1] * 0.8 + q[1] * 0.2]; }); }, L);
  await clickSk(ends[0]); await clickSk(ends[1], true);
  const t0 = Date.now();
  await midButton().first().click(); await wait(300);
  const red = await info();
  ok(red.red > 0 && Date.now() - t0 < 5000, `the second is reported redundant (${red.red}), the page answers`);
  await shot('2-redundant');

} catch (err) { await h.failed(err); }
try {
  console.log('\n== a point and an arc');
  await freshSketch();
  const A = await edit(`const arc = S.addArc(sk, [0, 0], [20, 0], [0, 20]); const p = S.addPoint(sk, 3, 27); S.addConstraint(sk, 'fix', [arc.c]); S.addConstraint(sk, 'fix', [arc.s]); S.addConstraint(sk, 'fix', [arc.e]); return { arc: arc.id, p, s: arc.s, e: arc.e };`);
  const P0 = await geo((id) => window.partcraft.editor.sk.entities.find((e) => e.id === id), A.p);
  await deselect();
  await clickSk([P0.x, P0.y]); await clickSk([20 * Math.cos(1.2), 20 * Math.sin(1.2)], true);
  ok((await midButton().count()) === 1, 'a point and an arc: Midpoint is offered');
  await midButton().first().click(); await wait(300);
  const at = () => geo((id) => { const w = window.partcraft; return w.S.pointXY(w.editor.sk, id); }, A.p);
  let q = await at();
  ok(near(q[0], 14.142135623730951) && near(q[1], 14.142135623730951), 'the point is at 45 degrees on the arc: ' + q.map((v) => v.toFixed(3)));
  await edit(`const e = S.byId(sk, a.e); sk.constraints = sk.constraints.filter((c) => !(c.type === 'fix' && c.refs.includes(a.e))); e.x = 0; e.y = -20; S.addConstraint(sk, 'fix', [a.e]);`, A);
  q = await at();
  ok(near(q[0], -14.142135623730951, 1e-3) && near(q[1], 14.142135623730951, 1e-3), 'the arc ends at 270: the point is at 135, on the drawn arc: ' + q.map((v) => v.toFixed(3)));
  await shot('3-arc-270');

} catch (err) { await h.failed(err); }
try {
  console.log('\n== a line and an arc, two arcs, a full circle');
  await freshSketch();
  const B = await edit(`const l1 = S.addLine(sk, [30, 0], [50, 8]).id; const a1 = S.addArc(sk, [0, 0], [15, 0], [0, 15]).id; const b1 = S.addArc(sk, [45, 30], [33, 30], [45, 18]).id; const c1 = S.addCircle(sk, [10, 30], 5).id; const p1 = S.addPoint(sk, 0, 30); return { l: l1, a: a1, b: b1, c: c1, p: p1 };`);
  await clickSk([35, 2]); await clickSk([15 * Math.cos(0.5), 15 * Math.sin(0.5)], true);
  await midButton().first().click(); await wait(300);
  let ms = await middles([B.l, B.a]);
  ok(near(ms[0][0], ms[1][0]) && near(ms[0][1], ms[1][1]), 'a line and an arc: the middles meet');
  await deselect();
  const onArc = (id, t) => geo(([i, f]) => { const w = window.partcraft, s = w.editor.sk, r = w.S.arcAngles(s, w.S.byId(s, i)); return [r.c[0] + r.r * Math.cos(r.a0 + r.sweep * f), r.c[1] + r.r * Math.sin(r.a0 + r.sweep * f)]; }, [id, t]);
  // a spot on arc a that is far from the line (the line now crosses the arc at its middle)
  const farF = await geo(([l, a]) => { const w = window.partcraft, s = w.editor.sk, ln = w.S.byId(s, l), p = w.S.pointXY(s, ln.p1), q = w.S.pointXY(s, ln.p2), r = w.S.arcAngles(s, w.S.byId(s, a)); let best = 0.25, bd = -1; for (const f of [0.12, 0.2, 0.3, 0.7, 0.8, 0.88]) { const x = r.c[0] + r.r * Math.cos(r.a0 + r.sweep * f), y = r.c[1] + r.r * Math.sin(r.a0 + r.sweep * f); const dx = q[0] - p[0], dy = q[1] - p[1], tt = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy))); const d = Math.hypot(x - p[0] - tt * dx, y - p[1] - tt * dy); if (d > bd) { bd = d; best = f; } } return best; }, [B.l, B.a]);
  await clickSk(await onArc(B.a, farF)); await clickSk(await onArc(B.b, 0.25), true);
  await midButton().first().click(); await wait(300);
  ms = await middles([B.l, B.a, B.b]);
  ok(near(ms[1][0], ms[2][0]) && near(ms[1][1], ms[2][1]) && near(ms[0][0], ms[1][0]), 'two arcs: the middles meet, the line with them');
  await shot('4-curves');
  await deselect();
  const cp = await geo((id) => { const w = window.partcraft, s = w.editor.sk, c = w.S.byId(s, id), o = w.S.pointXY(s, c.c); return [o[0], o[1] + c.r]; }, B.c);
  await clickSk([0, 30]); await clickSk(cp, true);
  ok((await midButton().count()) === 0 && (await page.locator('.pc-actions button').count()) > 0, 'a point and a full circle: Midpoint is not offered');

  console.log('\n== save, open, script');
  await h.tool('exit-sketch'); await built();
  const saved = await pc(() => ({ text: window.partcraft.P.toJSON(window.partcraft.part) }));
  ok(JSON.parse(saved.text).version === 136, 'saved as file version ' + JSON.parse(saved.text).version);
  await pc((t) => window.partcraft.openText(t, 'mid.partcraft.json'), saved.text); await built();
  const re = await pc(async () => {
    const w = window.partcraft, f = w.part.features.find((x) => x.type === 'sketch');
    const SC = await import('/assets/apps/partcraft/dev/script.js');
    const back = SC.scriptToPart(SC.partToScript(w.part).text).part.features.find((x) => x.type === 'sketch').sketch;
    const gap = (sk) => sk.constraints.filter((c) => c.type === 'midpoint').map((c) => { const [a, b] = c.refs.map((r) => w.S.byId(sk, r)); const p = w.S.middleOf(sk, a), q = w.S.middleOf(sk, b); return Math.hypot(p[0] - q[0], p[1] - q[1]); });
    return { opened: gap(f.sketch), script: gap(back) };
  });
  ok(re.opened.length === 2 && re.opened.every((d) => d < 1e-5), 'opened again, both relations hold');
  ok(re.script.length === 2 && re.script.every((d) => d < 1e-4), 'the part script writes and reads them');

} catch (err) { await h.failed(err); }
try {
  console.log('\n== from a face to its sketch');
  await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Faces');
    const a = S.newSketch(); S.addRect(a, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    const b = S.newSketch(); S.addRect(b, [15, 10], [35, 30]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 20 });
    return window.partcraft.openText(JSON.stringify(part), 'Faces.partcraft.json');
  });
  await built();
  const look = () => pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await look(); await wait(500);
  // a screen point of a face whose name starts with `prefix` (the middle one of those the grid finds)
  const faceAt = (prefix) => pc((pre) => {
    const w = window.partcraft, cv = w.view.canvas, r = cv.getBoundingClientRect(), hits = [];
    for (let y = r.top + 20; y < r.bottom - 20; y += 9) for (let x = r.left + 20; x < r.right - 20; x += 9) {
      if (document.elementFromPoint(x, y) !== cv) continue;
      const hh = w.view.pickAt(x, y, { planes: false });
      if (hh?.kind === 'face' && w.regen.faces?.[hh.face]?.name?.startsWith(pre)) hits.push([x, y]);
    }
    if (!hits.length) return null;
    const cx = hits.reduce((s, p) => s + p[0], 0) / hits.length, cy = hits.reduce((s, p) => s + p[1], 0) / hits.length;
    return hits.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy))[0];
  }, prefix);
  const ids = await pc(() => { const F = window.partcraft.part.features; const s = F.filter((f) => f.type === 'sketch'), e = F.filter((f) => f.type === 'extrude'); return { s1: s[0].id, s2: s[1].id, e1: e[0].id, e2: e[1].id, n1: s[0].name, n2: s[1].name }; });
  const editing = () => pc(() => (window.partcraft.mode === 'sketch' ? window.partcraft.editing : null));
  const json = () => pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const leave = async () => { await h.tool('exit-sketch'); await built(); await wait(300); await look(); await wait(300); };
  const picked = () => pc(() => JSON.stringify([window.partcraft.pick && [window.partcraft.pick.kind, window.partcraft.pick.face, window.partcraft.pick.edge], (window.partcraft.multi || []).map((m) => [m.kind, m.face, m.edge])]));
  const whole = await json();
  const side = await faceAt(ids.e2 + '.side'), top = await faceAt(ids.e1 + '.end');
  ok(side && top, 'a boss side face and the plate top are on screen');
  const menuItems = async (p) => { await page.mouse.move(p[0], p[1]); await page.mouse.click(p[0], p[1], { button: 'right' }); await wait(600); return (await page.locator('.shell-panel-menu').allTextContents()).join(' | '); };
  let items = await menuItems(side);
  ok(/Edit the sketch of this face/.test(items), 'right-click the boss side: ' + items.replace(/\s+/g, ' ').slice(0, 200));
  await shot('5-face-menu');
  await page.locator('.shell-panel-menu').getByText('Edit the sketch of this face').click(); await built(); await wait(300);
  ok((await editing()) === ids.s2, `it opens ${ids.n2}`);
  await leave();
  ok((await json()) === whole, 'left the sketch: the part is unchanged');
  const shiftDouble = async (p) => { await page.mouse.move(p[0], p[1]); await page.keyboard.down('Shift'); await page.mouse.dblclick(p[0], p[1]); await page.keyboard.up('Shift'); await wait(600); await built(); };
  await shiftDouble(top);
  ok((await editing()) === ids.s1, `Shift + double-click the plate top opens ${ids.n1}`);
  await leave();
  ok((await json()) === whole, 'left the sketch: the part is unchanged');
  // a plain double-click and a Shift + click do what they did
  await page.mouse.click(side[0], side[1]); await wait(800);
  await page.mouse.dblclick(side[0], side[1]); await wait(500);
  ok((await editing()) === null, 'a plain double-click opens nothing');
  await wait(800);
  await page.keyboard.press('Escape'); await wait(200);
  await page.keyboard.down('Shift'); await page.mouse.click(side[0], side[1]); await page.keyboard.up('Shift'); await wait(800);
  const s1 = await status();
  ok(/1/.test(s1) && /face/i.test(s1), 'Shift + click still collects a face: ' + s1);

  console.log('\n== the command');
  await page.keyboard.press('Escape'); await wait(200);
  await page.mouse.click(side[0], side[1]); await wait(400);
  const inMenu = await pc(() => { const b = document.querySelector('[data-cmd="face-sketch"]'); return b ? { hidden: b.hidden, text: b.textContent.trim() } : null; });
  ok(inMenu && !inMenu.hidden, 'the Edit menu has it: ' + inMenu?.text);
  await pc(() => document.querySelector('[data-cmd="face-sketch"]').click()); await built(); await wait(300);
  ok((await editing()) === ids.s2, 'the command opens the selected face\'s sketch');
  ok(await pc(() => document.querySelector('[data-cmd="face-sketch"]').hidden), 'not listed while a sketch is open');
  await leave();

  console.log('\n== a fillet face');
  await pc(() => {
    const w = window.partcraft, part = JSON.parse(w.P.toJSON(w.part)), p = w.P.readPart(part);
    const e = w.regen.edges.find((x) => x.type === 'line' && x.faces.every((n) => n.startsWith(p.features[3].id + '.side')));
    w.P.addFeature(p, 'fillet', { edges: [{ faces: [...e.faces], at: e.at }], r: 4 });
    return w.openText(w.P.toJSON(p), 'Fillet.partcraft.json');
  });
  await built(); await look(); await wait(500);
  const fil = await pc(() => window.partcraft.part.features.find((f) => f.type === 'fillet'));
  let blend = await faceAt(fil.id + '.');
  for (const v of ['front', 'right', 'back', 'left']) { if (blend) break; await pc((n) => { window.partcraft.view.view(n); window.partcraft.view.fit(); }, v); await wait(500); blend = await faceAt(fil.id + '.'); }
  ok(!!blend, 'the fillet face is on screen');
  if (blend) {
    items = await menuItems(blend);
    ok(!/Edit the sketch/.test(items), 'its menu has no sketch entry');
    await page.keyboard.press('Escape'); await wait(300);
    await shiftDouble(blend);
    const said = await status();
    ok((await editing()) === null && said.includes(fil.name) && /has no sketch/.test(said), 'Shift + double-click says: ' + said);
    await shot('6-fillet');
  }

  console.log('\n== a loft (Exact Solids)');
  await page.click('[data-kernel]');
  await page.getByRole('menuitem', { name: /Exact Solids/ }).or(page.locator('button, a, li', { hasText: /^\s*Exact Solids\s*$/ })).first().click();
  await wait(1500);
  await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Loft');
    const a = S.newSketch(); S.addRect(a, [-20, -20], [20, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 30 });
    const b = S.newSketch(); S.addRect(b, [-10, -10], [10, 10]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: b });
    P.addFeature(part, 'loft', { sections: [{ sketch: s1.id }, { sketch: s2.id }], op: 'add' });
    return window.partcraft.openText(JSON.stringify(part), 'Loft.partcraft.json');
  });
  await page.waitForFunction(() => window.partcraft.regen.faces?.length > 0, null, { timeout: 90000 }).catch(() => {});
  await look(); await wait(800);
  const lf = await pc(() => { const F = window.partcraft.part.features; return { id: F.at(-1).id, names: F.filter((f) => f.type === 'sketch').map((f) => f.name), faces: (window.partcraft.regen.faces || []).map((f) => f.name) }; });
  console.log('  faces: ' + lf.faces.join(' '));
  const onLoft = await faceAt(lf.id + '.');
  ok(!!onLoft, 'a loft face is named and on screen');
  if (onLoft) {
    items = await menuItems(onLoft);
    ok(lf.names.every((n) => items.includes('Edit the sketch of this face: ' + n)), 'its menu lists both profile sketches: ' + items.replace(/\s+/g, ' ').slice(0, 250));
    await page.keyboard.press('Escape'); await wait(300);
    await shiftDouble(onLoft);
    const list = (await page.locator('[data-face-sketch-menu]').allTextContents()).join(' ');
    ok(lf.names.every((n) => list.includes(n)), 'Shift + double-click opens the list at the pointer');
    await shot('7-loft');
  }
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
