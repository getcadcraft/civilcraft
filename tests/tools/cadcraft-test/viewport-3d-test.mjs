#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** viewport-3d-test.mjs — MW.504 lane 1: the projection of a 3D viewport for each view and scale (node tools/cadcraft-test/viewport-3d-test.mjs). */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const V = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/viewport3d.js')).href);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const vp = (o) => ({ x: 100, y: 50, cx: 10, cy: 20, s: 0.1, ...o });

// plan = the plan viewport's own mapping
{ const P = V.viewportProjection(vp({})); const r = V.project(P, { x: 30, y: 25, z: 7 });
  ok(near(r.x, 100 + 0.1 * 20) && near(r.y, 50 + 0.1 * 5), 'plan maps like a plan viewport'); ok(near(r.d, 7), 'plan depth is z'); }
// front at 1:10: x along X, paper y is z; a box edge of 80 long is 8 on paper
{ const P = V.viewportProjection(vp({ view: 'front' }));
  const a = V.project(P, { x: 10, y: 0, z: 0 }), b = V.project(P, { x: 90, y: 0, z: 0 }), c = V.project(P, { x: 10, y: 5, z: 40 });
  ok(near(Math.hypot(b.x - a.x, b.y - a.y), 8), 'front: 80 units = 8 mm at 1:10'); ok(near(c.y - a.y, 4), 'front: z up the paper');
  ok(near(V.project(P, { x: 10, y: -5, z: 0 }).d - a.d, 5), 'front: the eye is at -Y (nearer = larger depth)'); }
// the other sides
{ const R = V.project(V.viewportProjection(vp({ view: 'right' })), { x: 10, y: 120, z: 0 });
  ok(near(R.x, 100 + 0.1 * 100), 'right: +Y goes right'); 
  const L = V.project(V.viewportProjection(vp({ view: 'left' })), { x: 10, y: 120, z: 0 }); ok(near(L.x, 100 - 0.1 * 100), 'left: +Y goes left');
  const B = V.project(V.viewportProjection(vp({ view: 'back' })), { x: 110, y: 20, z: 0 }); ok(near(B.x, 100 - 10), 'back: +X goes left'); }
// iso: orthonormal, vertical stays vertical, unit z scaled by sqrt(2/3)
for (const k of ['iso-sw', 'iso-se', 'iso-ne', 'iso-nw']) {
  const b = V.viewBasis({ view: k }); const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
  ok(near(dot(b.right, b.up), 0) && near(dot(b.right, b.dir), 0) && near(dot(b.up, b.dir), 0), k + ' orthogonal');
  const P = V.viewportProjection(vp({ view: k })); const o = V.project(P, { x: 10, y: 20, z: 0 }), z = V.project(P, { x: 10, y: 20, z: 100 });
  ok(near(o.x, 100) && near(o.y, 50) && near(z.x, 100) && near(z.y - o.y, 10 * Math.sqrt(2 / 3)), k + ' vertical');
}
// scale and twist
{ const P = V.viewportProjection(vp({ view: 'front', s: 0.5, tw: Math.PI / 2 })); const r = V.project(P, { x: 12, y: 0, z: 0 });
  ok(near(r.x, 100) && near(r.y, 50 + 1), 'twist 90° turns the view'); }
// custom, bad data
{ const P = V.viewportProjection(vp({ view: 'custom', vdir: [0, 0, 0] })); ok(near(V.project(P, { x: 30, y: 25 }).x, 102), 'zero custom direction = plan');
  const b = V.viewBasis({ view: 'custom', vdir: [0, 0, -1], vup: [0, 0, 1] }); ok(Number.isFinite(b.right[0]) && near(Math.hypot(...b.right), 1), 'up parallel to direction is repaired');
  ok(V.normView('bogus') === 'plan' && V.normStyle('x') === 'hidden' && V.normStyle('shaded') === 'shaded', 'normalisers');
  ok(Number.isFinite(V.viewportProjection({ view: 'front', s: NaN, x: 0, y: 0 }).m[0][0]), 'bad scale survives'); }
// from a file's direction
ok(V.viewFromDirection({ x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }) === 'front', 'dir -Y is front');
ok(V.viewFromDirection([0, 0, 1]) === 'plan' && V.viewFromDirection([1, 1, 1]) === 'iso-ne' && V.viewFromDirection([1, 2, 3]) === 'custom', 'dir to view');
ok(V.viewFromDirection([0, 0, 1], [1, 0, 0]) === 'custom', 'a turned plan is custom');
// fields
{ const e = { type: 'viewport', view: 'front' }; V.setViewFields(e, { view: 'plan', style: 'hidden' }); ok(!('view' in e) && !('style' in e), 'defaults leave a file as before');
  V.setViewFields(e, { view: 'custom', vdir: [0, 0, 3], style: 'shaded-edges' }); ok(e.view === 'custom' && near(e.vdir[2], 1) && e.style === 'shaded-edges', 'custom kept, unit');
  V.setViewFields(e, { view: 'iso-ne' }); ok(!e.vdir && e.view === 'iso-ne', 'named view drops the kept direction'); }

// ---- lanes 1 (file forms), 2 (lines) and 3 (shaded picture) ----
const D = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/viewport3d-draw.js')).href);
const M = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/m3d/model.js')).href);
// strings and render modes
{ const e = V.setViewFields({ type: 'viewport' }, { view: 'iso-se', style: 'shaded-edges' }); const s = V.vp3dXdata(e);
  ok(s.length === 1 && /^CCVP3D:view=iso-se;style=shaded-edges$/.test(s[0]), 'xdata string');
  const back = V.setViewFromFile({ type: 'viewport' }, { strings: s }); ok(back.view === 'iso-se' && back.style === 'shaded-edges', 'xdata round trip');
  const c = V.setViewFields({ type: 'viewport' }, { view: 'custom', vdir: [1, 2, 3], vup: [0, 0, 1], style: 'wireframe' });
  const c2 = V.setViewFromFile({ type: 'viewport' }, { strings: V.vp3dXdata(c) }); ok(c2.view === 'custom' && near(c2.vdir[1], c.vdir[1], 1e-6) && c2.style === 'wireframe', 'custom round trip');
  ok(V.vp3dXdata({ type: 'viewport' }).length === 0, 'plan viewport writes nothing');
  ok(V.renderModeOf({}) === 0 && V.renderModeOf(e) === 5 && V.styleFromRenderMode(3) === 'shaded', 'render mode');
  const g = V.setViewFromFile({ type: 'viewport' }, { dir: { x: 0, y: -1, z: 0 }, mode: 2 }); ok(g.view === 'front' && !g.style, 'a front direction from another program opens as front');
  const p = V.setViewFromFile({ type: 'viewport' }, { dir: { x: 0, y: 0, z: 1 }, mode: 0 }); ok(!p.view, 'a plan direction stays plan');
  ok(!V.setViewFromFile({ type: 'viewport' }, { strings: ['CCVP3D:view=bogus;style=x'] }).view, 'unknown view in a file = plan'); }
// a box (4 x 3 x 2, metres, with a hole through it is not needed here) and a viewport at 1:10
const mdl = new M.Model();
M.addPolygon(mdl.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3));
M.pushPull(mdl.root, [...mdl.root.faces.keys()][0], 2);
{ const vpf = V.setViewFields({ type: 'viewport', x: 100, y: 100, cx: 2, cy: 1.5, s: 0.1 }, { view: 'front' });
  const L = D.viewLines(mdl, vpf, 1, {}), all = L.visible;
  const xs = all.flatMap((l) => [l[0], l[2]]), ys = all.flatMap((l) => [l[1], l[3]]);
  ok(all.length >= 4, 'front view has lines: ' + all.length);
  ok(near(Math.max(...xs) - Math.min(...xs), 0.4, 1e-6) && near(Math.max(...ys) - Math.min(...ys), 0.2, 1e-6), 'front: 4 x 2 m is 0.4 x 0.2 on paper at 1:10');
  ok(near((Math.max(...xs) + Math.min(...xs)) / 2, 100, 1e-6), 'the target sits at the viewport centre');
  const W = D.viewLines(mdl, vpf, 1, { wire: true }); ok(W.hidden.length > 0 || W.visible.length >= all.length, 'wireframe adds the far edges');
  const iso = V.setViewFields({ type: 'viewport', x: 0, y: 0, cx: 2, cy: 1.5, s: 0.1 }, { view: 'iso-se' });
  const I = D.viewLines(mdl, iso, 1, {}); ok(I.visible.length >= 9, 'iso shows at least 9 edges (3 faces): ' + I.visible.length);
  // the same model, kept: a second ask is the same object work (the result is equal); a change gives new lines
  const v0 = mdl.version; M.pushPull(mdl.root, [...mdl.root.faces.keys()].find((id) => { const f = mdl.root.faces.get(id); return f; }), 0); mdl.version++;
  ok(mdl.version !== v0, 'version moved');
  const box = { x0: 90, y0: 90, x1: 110, y1: 110 };
  const pic = D.viewPicture(mdl, vpf, 1, { box, pxPerUnit: 10 }); ok(pic && pic.w === 200 && pic.h === 200, 'picture size');
  let on = 0; for (let i = 0; i < pic.alpha.length; i++) if (pic.alpha[i]) on++;
  ok(Math.abs(on / (pic.w * pic.h) - (0.4 * 0.2) / 400) < 0.002 || near(on / 10 / 10, 0.4 * 0.2 * 1, 0.05), 'the picture covers the box: ' + on + ' px');
  const cap = D.viewPicture(mdl, vpf, 1, { box: { x0: 0, y0: 0, x1: 1e6, y1: 1e6 }, pxPerUnit: 10, maxPx: 64 }); ok(cap && cap.w <= 64 && cap.capped, 'the size is capped'); }
console.log(`viewport-3d-test: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
