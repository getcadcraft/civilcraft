#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-312-1209.mjs: Follow me with several faces (MW.312), headless Chromium at /lab/modelcraft: a path and two touching faces (red, green)
 * selected first, then Follow me: one go, both swept, colors kept apart, the count in the status line, one undo step, saved and reopened;
 * the same by Ctrl-clicking the faces one after another and then the path; a third face that lies along the path is left out with a message
 * and the others still go; one face still works as before.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-312-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import { ok, start } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
await page.selectOption('[data-units]', 'm');
// the status line is overwritten by a hint soon after: keep every message it showed
await ev(() => { window.__msgs = []; new MutationObserver(() => window.__msgs.push(document.querySelector('[data-msg]').textContent)).observe(document.querySelector('[data-msg]'), { childList: true, characterData: true, subtree: true }); });
const said = (re) => ev((src) => window.__msgs.filter((m) => new RegExp(src).test(m)).at(-1) || '', re.source);
const RED = '#c0392b', GREEN = '#2e8b57', BLUE = '#2a5db0';
/** Two touching 1 x 1 faces standing across the start of a 4 m path; optionally a third lying along the path. */
const build = (third = false) => ev(({ third, RED, GREEN, BLUE }) => {
  const mc = window.modelcraft, M = window.__M;
  return mc.model.change('scene', (m) => {
    const d = m.root;
    const made = (pts, n, color) => { const f0 = new Set(d.faces.keys()); M.addPolygon(d, pts, n); const id = [...d.faces.keys()].find((k) => !f0.has(k)); d.faces.get(id).color = color; return id; };
    const fa = made([[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]], [1, 0, 0], RED);
    const fb = made([[0, 1, 0], [0, 2, 0], [0, 2, 1], [0, 1, 1]], [1, 0, 0], GREEN);
    const fc = third ? made([[0, 2, 0], [-1, 2, 0], [-1, 3, 0], [0, 3, 0]], [0, 0, 1], BLUE) : null;
    const e0 = new Set(d.edges.keys());
    M.addEdge(d, [0, 0, 0], [4, 0, 0], {});
    const path = [...d.edges.keys()].filter((id) => !e0.has(id));
    return { fa, fb, fc, path };
  });
}, { third, RED, GREEN, BLUE });
const reset = () => ev(() => { const mc = window.modelcraft; mc.tools.escape(); mc.host.setSel([]); mc.model.reset(); mc.afterHistory(); window.ccInput.run('camera.iso'); });
const state = () => ev(() => {
  const m = window.modelcraft.model, d = m.root, byColor = {};
  for (const f of d.faces.values()) byColor[f.color || 'none'] = (byColor[f.color || 'none'] || 0) + 1;
  return { faces: d.faces.size, byColor, undo: m.undoStack.map((s) => s.label), msg: window.modelcraft.ui.msg.textContent, tool: window.modelcraft.tools.name };
});
const volume = () => ev(() => {
  const d = window.modelcraft.model.root, M = window.__M;
  let v = 0;
  for (const f of d.faces.values()) for (const [a, b, c] of M.faceTris(d, f)) { const A = d.verts.get(a), B = d.verts.get(b), C = d.verts.get(c); v += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6; }
  return v;
});

// 1: select the path and the two faces, then Follow me
await reset();
let s = await build();
await ev(() => { window.modelcraft.afterHistory(); document.querySelector('.mc-tools [data-act="extents"]').click(); });
await frame();
await ev((s) => window.modelcraft.host.setSel([...s.path.map((id) => ({ t: 'e', id })), { t: 'f', id: s.fa }, { t: 'f', id: s.fb }]), s);
await shot('312-1-selected');
const before = await state();
await ev(() => window.ccInput.run('modify.follow'));
await frame(); await page.waitForTimeout(300);
let a = await state();
console.log('  after: ' + JSON.stringify(a));
ok(a.faces === before.faces + 8, 'both faces swept in one go: six walls and two end faces', JSON.stringify([before.faces, a.faces]));
ok(a.byColor[RED] === 1 + 4 && a.byColor[GREEN] === 1 + 4, 'each keeps its own color: 5 red and 5 green faces (the profile faces stay as the start)', JSON.stringify(a.byColor));
const m1 = await said(/Swept 2 faces along the path in one go: 8 new faces/);
ok(m1 !== '', 'the status line counts them', m1 || JSON.stringify(await ev(() => window.__msgs.slice(-4))));
ok(a.undo.length === before.undo.length + 1, 'one undo step', JSON.stringify(a.undo));
const vol = await volume();
ok(Math.abs(Math.abs(vol) - 8) < 1e-6 || Math.abs(Math.abs(vol) - 16) < 1e-6, 'the swept shape has the volume of 2 x 1 x 4 (volume ' + vol.toFixed(3) + ')');
await shot('312-2-swept');
await ev(() => window.modelcraft.model.undo()); await frame();
ok((await state()).faces === before.faces, 'one undo takes all of it away');
await ev(() => window.modelcraft.model.redo()); await frame();
const reopened = await ev(async () => {
  const j = JSON.parse(JSON.stringify(window.modelcraft.file())), m2 = new window.__M.Model(); m2.load(j);
  const by = {}; for (const f of m2.root.faces.values()) by[f.color || 'none'] = (by[f.color || 'none'] || 0) + 1;
  return { faces: m2.root.faces.size, by };
});
ok(reopened.faces === a.faces && reopened.by[RED] === 5 && reopened.by[GREEN] === 5, 'saved and reopened: the same faces and colors', JSON.stringify(reopened));

// 2: Ctrl-click the faces, then click the path (nothing selected first)
await reset();
s = await build();
await ev(() => { window.modelcraft.afterHistory(); window.modelcraft.host.setSel([]); document.querySelector('.mc-tools [data-act="extents"]').click(); });
await frame();
const scr = (pts) => ev((pts) => pts.map((p) => { const q = window.modelcraft.cam.project(p); return { x: q[0], y: q[1] }; }), pts);
const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top }; });
const [pa, pb, pe] = (await scr([[0, 0.5, 0.5], [0, 1.5, 0.5], [2, 0, 0]])).map((q) => ({ x: box.x + q.x, y: box.y + q.y }));
await ev(() => window.ccInput.run('modify.follow'));
await page.mouse.move(pa.x, pa.y);
await page.keyboard.down('Control'); await page.mouse.click(pa.x, pa.y); await page.mouse.click(pb.x, pb.y); await page.keyboard.up('Control');
await frame();
const st1 = await state();
const m2 = await said(/2 faces chosen to sweep/);
ok(m2 !== '', 'Ctrl-click: the status line says 2 faces chosen', JSON.stringify(await ev(() => window.__msgs.slice(-4))));
ok((await ev(() => window.modelcraft.host.sel.filter((x) => x.t === 'f').length)) === 2, 'and they show as selected');
await shot('312-3-chosen');
await page.mouse.move(pe.x, pe.y);
await page.mouse.click(pe.x, pe.y);
await frame(); await page.waitForTimeout(300);
a = await state();
ok(a.faces === 2 + 8 && a.byColor[RED] === 5 && a.byColor[GREEN] === 5, 'then a click on the path sweeps both', JSON.stringify(a));
await shot('312-4-swept-by-clicks');

// 3: a face that lies along the path is left out; the others go; the message says so
await reset();
s = await build(true);
await ev((s) => { window.modelcraft.afterHistory(); window.modelcraft.host.setSel([...s.path.map((id) => ({ t: 'e', id })), { t: 'f', id: s.fa }, { t: 'f', id: s.fb }, { t: 'f', id: s.fc }]); }, s);
const b3 = await state();
await ev(() => window.ccInput.run('modify.follow'));
await frame(); await page.waitForTimeout(300);
a = await state();
console.log('  with a third face: ' + JSON.stringify(a));
ok(a.faces === b3.faces + 8 && a.byColor[BLUE] === 1, 'the face lying along the path is left as it was; the other two go', JSON.stringify(a.byColor));
const m3 = await said(/1 face could not follow the path and was left out: .*along the path/);
ok(m3 !== '', 'the message names what could not follow', JSON.stringify(await ev(() => window.__msgs.slice(-3))));
await shot('312-5-skipped');

// 4: one face is as before
await reset();
s = await build();
await ev((s) => { window.modelcraft.afterHistory(); window.modelcraft.host.setSel([...s.path.map((id) => ({ t: 'e', id })), { t: 'f', id: s.fa }]); }, s);
const b4 = await state();
await ev(() => window.ccInput.run('modify.follow'));
await frame(); await page.waitForTimeout(300);
a = await state();
const m4 = await said(/Swept along 1 edge/);
ok(a.faces === b4.faces + 5 && m4 !== '', 'one face: the one-face Follow me, as it was', JSON.stringify([a.faces - b4.faces, m4]));
await finish('MW.312');
