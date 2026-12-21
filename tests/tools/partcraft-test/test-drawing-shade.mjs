#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-shade.mjs — 0.16 MW.1051: a drawing view shown shaded (drawing-shade.js, the model's `shade` setting, the sheet's picture).
 *   node tools/partcraft-test/test-drawing-shade.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const pc = (f) => import(pathToFileURL(DEV + f).href);
const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const SH = await pc('drawing-shade.js'), DV = await pc('drawing-views.js'), DM = await pc('drawing-model.js'), D = await pc('drawing.js');

/** A box [0,w]×[0,h]×[0,d], outward counter-clockwise triangles. */
const box = (w, h, d) => {
  const p = [[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0], [0, 0, d], [w, 0, d], [w, h, d], [0, h, d]];
  const q = [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]];
  const indices = [];
  for (const [a, b, c, e] of q) indices.push(a, b, c, a, c, e);
  return { positions: new Float32Array(p.flat()), indices: new Uint32Array(indices) };
};
const at = (r, x, y) => { const q = (y * r.width + x) * 4; return [r.rgba[q], r.rgba[q + 1], r.rgba[q + 2], r.rgba[q + 3]]; };

// ---- a cube seen from the front: the picture's box is the cube's face; the center is lit; outside is white
{
  const m = box(40, 30, 20), r = SH.shadeView(m, DV.STD_BASIS.front, { pxPerMm: 2, scale: 1 });
  ok(r.box.every((v, i) => Math.abs(v - [0, 0, 40, 30][i]) < 1e-9), 'front box is the face: ' + r.box);
  ok(r.width === 80 && r.height === 60, 'size ' + r.width + '×' + r.height);
  const c = at(r, 40, 30);
  ok(c[0] > 120 && c[0] < 255 && c[0] === Math.round(200 * (0.35 + 0.65 * (0.62 / Math.hypot(0.5, 0.6, 0.62)))), 'the center has the lit color ' + c);
  ok(at(r, 0, 0)[0] < 255 && at(r, r.width - 1, r.height - 1)[0] < 255, 'the corners are on the face');
  const m2 = { positions: m.positions, indices: m.indices };
  const wide = SH.shadeView(m2, { right: [1, 0, 0], up: [0, 1, 0], dir: [0, 0, 1] }, { pxPerMm: 2, scale: 1 });
  ok(wide.rgba.every((v, i) => i % 4 === 3 ? v === 255 : true), 'alpha is 255 everywhere');
}
// ---- a triangle that is not a face: white around
{
  const m = { positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 20, 20, 0]), indices: new Uint32Array([0, 1, 2]) };
  const r = SH.shadeView(m, DV.STD_BASIS.front, { pxPerMm: 4, scale: 1 });
  const out = at(r, r.width - 2, r.height - 2);   // (20,20 corner is outside the triangle's drawn part)
  ok(out[0] === 255 && out[1] === 255 && out[2] === 255, 'a corner outside every triangle is white ' + out);
}
// ---- pictorial: three brightnesses
{
  const m = box(40, 40, 40), r = SH.shadeView(m, DV.STD_BASIS.iso, { pxPerMm: 4, scale: 1 });
  const count = new Map();
  let drawn = 0;
  for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) { const c = at(r, x, y); if (c[0] < 255) { drawn++; count.set(c[0], (count.get(c[0]) || 0) + 1); } }
  const main = [...count].filter(([, n]) => n > drawn * 0.1).map(([v]) => v).sort();   // the edges between faces are smoothed: only the big areas count
  ok(main.length === 3, 'three brightnesses, saw ' + main);
}
// ---- the nearer face hides the farther one
{
  const far = [0, 0, 0, 20, 0, 0, 0, 20, 0], near = [0, 0, 5, 20, 0, 5, 0, 20, 5];
  const m = { positions: new Float32Array([...far, ...near]), indices: new Uint32Array([0, 1, 2, 3, 4, 5]), colors: [[255, 0, 0], [0, 0, 255]] };
  const r = SH.shadeView(m, DV.STD_BASIS.front, { pxPerMm: 4, scale: 1 });
  const c = at(r, 15, 15);
  ok(c[2] > c[0], 'the near blue triangle shows, not the far red one ' + c);
  const m3 = { ...m, indices: new Uint32Array([3, 4, 5, 0, 1, 2]), colors: [[0, 0, 255], [255, 0, 0]] };
  const c3 = at(SH.shadeView(m3, DV.STD_BASIS.front, { pxPerMm: 4, scale: 1 }), 15, 15);
  ok(c3[2] > c3[0], 'order does not matter ' + c3);
}
// ---- the cap on size
{
  const m = box(3000, 100, 10), r = SH.shadeView(m, DV.STD_BASIS.front, { pxPerMm: 7.87, scale: 1 });
  ok(Math.max(r.width, r.height) <= 2400, 'longer side capped at ' + r.width);
  const s = SH.shadeView(box(100, 100, 10), DV.STD_BASIS.front, { scale: 0.1 });
  ok(Math.abs(s.width - Math.round(100 * 0.1 * SH.SHADE_PX_PER_PAPER_MM)) <= 1, 'paper density at scale: ' + s.width);
}
// ---- a sphere of 200,000 triangles, timed
{
  const nu = 500, nv = 200, pos = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu * 2 * Math.PI, b = j / nv * Math.PI; pos.push(50 * Math.sin(b) * Math.cos(a), 50 * Math.cos(b), 50 * Math.sin(b) * Math.sin(a)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, e = c + 1; idx.push(a, c, b, b, c, e); }
  const m = { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
  const t0 = performance.now(), r = SH.shadeView(m, DV.STD_BASIS.iso, { pxPerMm: 7.87, scale: 4 }), ms = performance.now() - t0;
  console.log('  sphere: ' + idx.length / 3 + ' triangles → ' + r.width + '×' + r.height + ' in ' + ms.toFixed(0) + ' ms');
  ok(ms < 4000, 'a 200,000 triangle sphere shaded in ' + ms.toFixed(0) + ' ms');
  const c = at(r, r.width >> 1, r.height >> 1);
  ok(c[0] < 250, 'the sphere is drawn at its center');
}
// ---- the model: the setting, who may have it, the file guard
{
  const d = { layout: { iso: { shade: 'only' }, front: { shade: 'lines' }, right: { shade: 'bogus' } } };
  ok(DM.shadeOf(d, 'iso') === 'only' && DM.shadeOf(d, 'front') === 'lines' && DM.shadeOf(d, 'right') === null, 'shadeOf reads the setting');
  ok(DM.usesShadedViews(d) && !DM.usesShadedViews({}), 'usesShadedViews');
  const out = DM.readViewSet ? null : null;
  const dd = { views: [{ id: 'v1', type: 'section', of: 'front', line: [[0, 0], [1, 0]], letter: 'C' }], layout: { v1: { shade: 'only' } } };
  ok(DM.shadeOf(dd, 'v1') === null, 'a section view takes no shade');
}
// ---- the sheet: the picture sits on the view's own box, the lines of a shaded-only view move to the files that need them
{
  const { sheetSvg } = await pc('drawing-svg.js'), { sheetDwgModel } = await pc('drawing-dwg.js');
  const cube = box(60, 40, 30), data = D.meshViews(cube, {});
  let calls = 0;
  data.shadePic = (id, { basis, s }) => { calls++; const r = SH.shadeView(cube, basis, { pxPerMm: SH.SHADE_PX_PER_PAPER_MM, scale: s }); return { data: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ', box: r.box, stamp: id + s }; };
  const mk = (layout) => D.composeSheet(data, { name: 'cube', drawing: { layout }, date: new Date('2026-12-07T00:00:00Z') });
  const plain = mk({}), withL = mk({ iso: { shade: 'lines' } }), only = mk({ iso: { shade: 'only' } });
  ok(!plain.images.some((q) => q.shade) && !plain.shadeLines, 'no setting: no picture, no extra lines');
  const pic = withL.images.find((q) => q.shade), m = withL.maps.iso;
  ok(pic && pic.view === 'iso', 'a picture for the pictorial view');
  const corner = (a, b) => Math.abs(a - b) < 0.5;
  ok(pic && corner(pic.x, m.x) && corner(pic.y, m.y) && corner(pic.x + pic.w, m.x + m.w) && corner(pic.y + pic.h, m.y + m.h), `the picture is the view's box: ${pic && [pic.x, pic.y, pic.w, pic.h].map((v) => v.toFixed(2))} vs ${[m.x, m.y, m.w, m.h].map((v) => v.toFixed(2))}`);
  const segs = (sh) => sh.strokes.reduce((n, k) => n + k.segs.length, 0);
  ok(segs(withL) === segs(plain), 'shaded with lines keeps every line');
  ok(segs(only) < segs(plain) && only.shadeLines?.length && only.shadeLines.reduce((n, k) => n + k.segs.length, 0) === segs(plain) - segs(only), 'shaded only: the lines of that view go to shadeLines');
  ok(sheetSvg(only).includes('<image ') && sheetSvg(plain).includes('<image ') === false, 'the SVG holds the picture');
  const ents = (sh) => sheetDwgModel(sh).blocks[0].entities.length;
  ok(ents(only) === ents(plain), `the DWG model holds the lines of a shaded-only view: ${ents(only)} vs ${ents(plain)}`);
  const f1 = only.strokes.map((k) => k.segs.length).join(), s2 = mk({ iso: { shade: 'only' }, front: { shade: 'lines' } });
  ok(s2.images.filter((q) => q.shade).length === 2, 'two views, two pictures');
  const none = D.composeSheet({ ...data, shadePic: undefined }, { name: 'cube', drawing: { layout: { iso: { shade: 'only' } } } });
  ok(segs(none) === segs(plain) && none.shadeMissing?.[0] === 'iso', 'no picture made: the lines stay and the sheet says so');
  const before = calls; mk({ iso: { shade: 'only' } }); ok(calls - before <= 2, 'one request per view per sheet');
}
// ---- the file: version, round trip, no picture data, a section view's setting is never written
{
  const P = await pc('part.js');
  const part = P.newPart('X');
  part.drawing = P.readDrawing({ section: null, detail: null, notes: [], rings: true, layout: { iso: { shade: 'only' }, front: { shade: 'lines' }, section: { shade: 'only' } } });
  ok(P.fileVersion(part) === 146 && P.VERSION >= 146, 'a part with a shaded view says version 146: ' + P.fileVersion(part));
  const text = P.toJSON(part), back = P.readPart(JSON.parse(text)).drawing;
  ok(back.layout.iso.shade === 'only' && back.layout.front.shade === 'lines' && !back.layout.section?.shade, 'the setting comes back; a section view takes none');
  ok(!/data:image|base64/.test(text), 'the saved file holds no picture data');
  const none = P.newPart('Y'); none.drawing = P.readDrawing({ section: null, detail: null, notes: [], rings: true, layout: { iso: { at: [10, 10] } } });
  ok(P.fileVersion(none) < 146, 'no shaded view: the old version');
  let bad = false; try { P.readDrawing({ section: null, detail: null, notes: [], rings: true, layout: { iso: { shade: 'glow' } } }); } catch { bad = true; }
  ok(bad, 'an unknown choice is refused');
}
console.log(`drawing-shade: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
