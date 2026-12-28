#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * section-layers.mjs: known answers for a build-up of layers on a solid (0.16 MW.1442; section-layers.js and the kernel's file form).
 * Hand-worked: a wall 2 m x 0.3 m x 2.5 m cut level has a cap of 2 x 0.3; measured from the face at y = 0, 20 mm plaster, rest
 * brick and 100 mm insulation are bands 0.02, 0.18 and 0.10 deep. A quarter round wall, radius 3 m, 300 thick: a band from t0 to
 * t1 below the outer face is a ring between radii 3 - t1 and 3 - t0.
 *
 *   node tools/modelcraft-test/section-layers.mjs      on its own
 *   run({ok, close, section, APP})                     from bin/test-modelcraft.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** A solid from a plan outline (counterclockwise) pushed up to h; holes = outlines through it (vertical), soft = side edges to soften. */
export function prism(M, id, outer, h, holes = [], soft = () => false) {
  const d = new M.Def(id, 'group', id);
  let next = 1;
  const add = (p) => { const v = next++; d.verts.set(v, p); return v; };
  const rings = [outer, ...holes].map((r) => ({ lo: r.map(([x, y]) => add([x, y, 0])), hi: r.map(([x, y]) => add([x, y, h])) }));
  d.next = next;
  const face = (loops) => M.fAdd(d, loops, undefined, d.next++);
  face(rings.map((r) => [...r.lo].reverse()));
  face(rings.map((r) => r.hi));
  rings.forEach((r, ri) => r.lo.forEach((a, i) => {
    const j = (i + 1) % r.lo.length;
    face([[a, r.lo[j], r.hi[j], r.hi[i]]]);
    if (soft(ri, i)) for (const e of d.edges.values()) if ((e.a === a && e.b === r.hi[i]) || (e.b === a && e.a === r.hi[i])) e.soft = true;
  }));
  return d;
}

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const I18N = await imp('i18n.js');
  if (!I18N.t('app.gmod.bad').includes(' ')) I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const M = await imp('model.js'), S = await imp('section-layers.js');
  section('layers inside a solid: build-ups and bands (0.16 MW.1442)');

  const three = [{ material: 'mat:stucco-white', thickness: 0.02 }, { material: 'mat:brick-red', thickness: 'rest' }, { material: 'mat:wood-oak', thickness: 0.1 }];
  const model = new M.Model();
  const bu = S.addBuildUp(model, 'Wall', three);
  ok(bu && bu.name === 'Wall' && S.addBuildUp(model, 'Wall', three).name === 'Wall 2' && S.addBuildUp(model, 'x', [three[0]]) === null, 'named build-ups: 2 to 12 layers, names kept distinct');
  ok(S.cleanLayers([three[1], three[1], three[0]]).length === 2, 'only one layer may be the rest');

  // a wall 2000 x 300 x 2500, measured from the large face at y = 0
  const wall = prism(M, 'w', [[0, 0], [2, 0], [2, 0.3], [0, 0.3]], 2.5);
  const from = { p: [1, 0, 1.25], n: [0, -1, 0] };
  ok(S.isSolid(wall) && S.findFace(wall, from) !== null && S.findFace(wall, { p: [1, 0.05, 1], n: [0, -1, 0] }) === null, 'the face is found by its plane; a plane with no face is not');
  const info = S.layered(model, wall, I4, { name: 'Wall', from });
  ok(info.ref.flat && close(info.ref.total, 0.3, 1e-12), 'a flat reference; the wall is 300 deep');
  const cutAt = (z) => [{ n: [0, 0, 1], d: z }];
  let cap = S.capBands(info, cutAt(1.2))[0];
  const areas = (c) => c.bands.map((b) => S.polysArea(b.polys, c.n));
  let a = areas(cap);
  ok(a.length === 3 && close(a[0], 0.04, 1e-9) && close(a[1], 0.36, 1e-9) && close(a[2], 0.2, 1e-9) && close(a[0] + a[1] + a[2], 0.6, 1e-9), 'level cut: bands 20, 180 and 100 mm, their areas sum to the cut face');
  const depths = (band) => { const y = band.polys.flat().map((p) => p[1]); return [Math.min(...y), Math.max(...y)]; };
  ok(close(depths(cap.bands[0])[1], 0.02, 1e-9) && close(depths(cap.bands[2])[0], 0.2, 1e-9), 'the bands lie at 0-20 and 200-300 mm');
  let lineLen = 0;
  for (let i = 0; i < cap.lines.length; i += 6) lineLen += Math.hypot(cap.lines[i + 3] - cap.lines[i], cap.lines[i + 4] - cap.lines[i + 1], cap.lines[i + 5] - cap.lines[i + 2]);
  ok(close(lineLen, 4, 1e-9), 'two boundary lines, 2 m each');
  ok(cap.bands.every((b) => S.outline(b.polys).length === 1), 'each band is one closed region');
  let v = S.volumes(info);
  ok(!v.about && close(v.vols[0], 0.02 * 2 * 2.5, 1e-9) && close(v.vols[1], 0.18 * 5, 1e-9) && close(v.vols[2], 0.1 * 5, 1e-9) && close(v.total, 1.5, 1e-9), 'layer volumes 0.1, 0.9 and 0.5 m3 sum to the solid');

  // flipped: the order reverses
  cap = S.capBands(S.layered(model, wall, I4, { name: 'Wall', from, flip: true }), cutAt(1.2))[0];
  a = areas(cap);
  ok(close(a[0], 0.2, 1e-9) && close(a[2], 0.04, 1e-9) && cap.bands[0].iv.material === 'mat:wood-oak', 'flipped: the order reverses');

  // no rest: what is left takes the solid's own material
  S.addBuildUp(model, 'Skin', [{ material: 'mat:stucco-white', thickness: 0.02 }, { material: 'mat:brick-red', thickness: 0.05 }]);
  cap = S.capBands(S.layered(model, wall, I4, { name: 'Skin', from }), cutAt(1))[0];
  ok(cap.bands.length === 3 && cap.bands[2].iv.material === null && close(areas(cap)[2], 0.46, 1e-9), 'without a rest the remaining 230 mm take the solid\'s own material');

  // a hole through the box cuts all three bands
  const holed = prism(M, 'h', [[0, 0], [2, 0], [2, 0.3], [0, 0.3]], 2.5, [[[0.8, 0.01], [0.8, 0.25], [1.2, 0.25], [1.2, 0.01]]]);
  cap = S.capBands(S.layered(model, holed, I4, { name: 'Wall', from }), cutAt(1))[0];
  a = areas(cap);
  ok(a.length === 3 && close(a[0], 0.04 - 0.4 * 0.01, 1e-9) && close(a[1], 0.36 - 0.4 * 0.18, 1e-9) && close(a[2], 0.2 - 0.4 * 0.05, 1e-9), 'a hole through the box cuts all three bands');

  // a placement moved, turned and scaled: thicknesses stay true lengths
  const wm = [0, 1, 0, 0, -2, 0, 0, 0, 0, 0, 1, 0, 5, 6, 0, 1];   // turned a quarter, scaled 2 along the wall's thickness
  const moved = S.layered(model, wall, wm, { name: 'Wall', from });
  ok(close(moved.ref.total, 0.6, 1e-9) && close(areas(S.capBands(moved, cutAt(1))[0])[0], 0.04, 1e-9), 'a scaled copy: 600 deep, the plaster still 20 mm');

  // a quarter round wall, outer radius 3, 300 thick, measured from its outer face
  const seg = 12, R = 3, r = 2.7, arc = [];
  for (let i = 0; i <= seg; i++) { const t = (Math.PI / 2) * (i / seg); arc.push([R * Math.cos(t), R * Math.sin(t)]); }
  for (let i = seg; i >= 0; i--) { const t = (Math.PI / 2) * (i / seg); arc.push([r * Math.cos(t), r * Math.sin(t)]); }
  const round = prism(M, 'q', arc, 2.5, [], (ri, i) => (i > 0 && i < seg) || (i > seg + 1 && i < 2 * seg + 1));
  const m0 = (Math.PI / 2) * (0.5 / seg), rf = { p: [R * Math.cos(Math.PI / 2 / seg / 2) * Math.cos(m0), R * Math.cos(Math.PI / 2 / seg / 2) * Math.sin(m0), 1], n: [Math.cos(m0), Math.sin(m0), 0] };
  const q = S.layered(model, round, I4, { name: 'Wall', from: rf });
  ok(q && !q.lost && !q.ref.flat && S.surfaceFaces(round, S.findFace(round, rf)).length === seg, 'the soft edged facets are one curved surface');
  ok(close(q.ref.total, 0.3, 0.001), 'the curved wall is 300 deep (' + q.ref.total + ')');
  cap = S.capBands(q, cutAt(1))[0];
  // every point of a boundary line lies on the ring of its depth, within 1 mm
  let worst = 0, counts = [0, 0];
  for (let i = 0; i < cap.lines.length; i += 3) {
    const rad = Math.hypot(cap.lines[i], cap.lines[i + 1]);
    const e = [Math.abs(rad - (R - 0.02)), Math.abs(rad - (R - 0.2))], k = e[0] < e[1] ? 0 : 1;
    worst = Math.max(worst, e[k]); counts[k]++;
  }
  ok(counts[0] > 20 && counts[1] > 20 && worst < 0.001, 'the lines are arcs of radius 2.98 and 2.8 m within 1 mm (worst ' + (worst * 1000).toFixed(3) + ' mm)');
  const sum = areas(cap).reduce((s, x) => s + x, 0), faceted = 0.5 * Math.sin(Math.PI / 2 / seg) * (R * R - r * r) * seg;
  ok(cap.bands.length === 3 && close(sum, faceted, 1e-6), 'three ring bands that sum to the cut face');
  v = S.volumes(q);
  ok(v.about && close(v.vols.reduce((s, x) => s + x, 0), v.total, v.total * 0.001), 'curved: the volumes sum to the solid and read "about"');

  const df = S.defaultFrom(round);
  ok(Math.abs(df.n[2]) < 1e-9 && S.surfaceFaces(round, S.findFace(round, df)).length === seg, 'a new build-up starts from the largest surface: the curved side, not the top');

  const hit = S.hitFace(wall, I4, { o: [0.7, -5, 0.6], d: [0, 1, 0] });
  ok(hit && close(hit.p[1], 0, 1e-12) && hit.n[1] === -1 && S.hitFace(wall, I4, { o: [9, -5, 0.6], d: [0, 1, 0] }) === null, 'picking: the first face the ray meets; a miss is null');
  ok(S.hitFace(wall, I4, { o: [0.7, -5, 0.6], d: [0, 1, 0] }, (p) => p[1] > 0.1).n[1] === 1, 'picking passes over what a section has cut away');

  // a solid round column: the deepest point is on its axis, where no corner is
  const circle = Array.from({ length: 24 }, (_, i) => [Math.cos((Math.PI * i) / 12), Math.sin((Math.PI * i) / 12)]);
  const column = prism(M, 'c', circle, 2, [], () => true), a0 = Math.PI / 24;
  const col = S.layered(model, column, I4, { name: 'Wall', from: { p: [Math.cos(a0) * Math.cos(a0), Math.cos(a0) * Math.sin(a0), 1], n: [Math.cos(a0), Math.sin(a0), 0] } });
  ok(col && !col.ref.flat && close(col.ref.total, 1, 0.05) && S.capBands(col, cutAt(1))[0].bands.length === 3, 'a round column 1 m in radius is about 1 m deep and takes three rings (' + col.ref.total.toFixed(3) + ')');

  // the file: written only when used, read back, on placements and definitions; undo
  ok(!('buildUps' in new M.Model().toJSON()), 'a model without build-ups writes nothing new');
  const mm = new M.Model();
  mm.change('b', (x) => { const d = prism(M, 'd1', [[0, 0], [2, 0], [2, 0.3], [0, 0.3]], 2.5); d.kind = 'component'; d.buildUp = { name: 'Wall', from }; x.defs.set('d1', d); x.root.insts.set(1, { def: 'd1', m: I4.slice() }); x.root.insts.set(2, { def: 'd1', m: I4.slice(), buildUp: { name: 'Wall', from, flip: true } }); x.root.next = 3; S.addBuildUp(x, 'Wall', three); });
  const j = mm.toJSON(), back = new M.Model();
  back.load(JSON.parse(JSON.stringify(j)));
  const bd = back.def('d1');
  ok(back.buildUps.length === 1 && back.buildUps[0].layers[1].thickness === 'rest' && bd.buildUp.name === 'Wall' && bd.buildUp.from.n[1] === -1 && back.root.insts.get(2).buildUp.flip === true, 'build-ups and assignments are saved and read back');
  ok(S.assignOf(bd, back.root.insts.get(1)) === bd.buildUp && S.assignOf(bd, back.root.insts.get(2)).flip, 'a copy follows its definition; its own assignment wins');
  const again = new M.Model(), j2 = back.toJSON();
  again.load(JSON.parse(JSON.stringify(j2)));
  ok(JSON.stringify(again.toJSON()) === JSON.stringify(j2), 'saving again gives the same file');
  back.change('r', (x) => S.renameBuildUp(x, 'Wall', 'Outer'));
  ok(back.def('d1').buildUp.name === 'Outer' && back.root.insts.get(2).buildUp.name === 'Outer', 'a rename takes every user along');
  back.undo();
  ok(back.buildUps[0].name === 'Wall' && back.def('d1').buildUp.name === 'Wall', 'one undo takes it back');

  // the line drawing: one region for each band, named by its material; the lines between; SVG, PDF, DXF
  const V = await imp('io/view-svg.js'), PDF = await imp('io/view-pdf.js'), DXF = await imp('io/view-dxf.js');
  const dm = new M.Model();
  dm.change('d', (x) => { const d = prism(M, 'd1', [[0, 0], [2, 0], [2, 0.3], [0, 0.3]], 2.5); x.defs.set('d1', d); x.root.insts.set(1, { def: 'd1', m: I4.slice(), buildUp: { name: 'Wall', from } }); x.root.next = 2; S.addBuildUp(x, 'Wall', three); });
  const cam = { eye: [1, 0.15, 20], target: [1, 0.15, 0], fov: 30, persp: false, up: [0, 1, 0] };
  const opts = { scale: 10, planes: [{ n: [0, 0, 1], d: 1.2 }], hatch: (id) => (id ? { kind: 'diagonal', color: '#2f3842', scale: 1 } : null) };
  const out = await V.viewSvg(dm, cam, opts);
  const names = [...out.svg.matchAll(/data-band="([^"]*)"/g)].map((x) => x[1]);
  ok(names.join() === 'stucco-white,brick-red,wood-oak' && out.drawing.fills.every((f) => f.paths[0].loops.length === 1 && f.hatch.length) && /data-between="1"/.test(out.svg), 'SVG: one closed hatched region for each band, named by its material, and the lines between (' + names.join() + ')');
  const dxf = DXF.drawingDxf(out.drawing, { units: 'mm' });
  ok(['STUCCO-WHITE', 'BRICK-RED', 'WOOD-OAK'].every((l) => dxf.includes('\r\n8\r\n' + l + '\r\n')), 'DXF: a layer for each material');
  ok(new TextDecoder('latin1').decode(PDF.drawingPdf(out.drawing)).startsWith('%PDF'), 'PDF is written');
  const SV = await imp('sheet-views.js'), sheet = await V.viewSvg(SV.sceneModel(dm, null), cam, { ...opts, layers: dm });
  ok([...sheet.svg.matchAll(/data-band="/g)].length === 3, 'a sheet view (a scene\'s view of the model) shows the bands too');
  dm.change('o', (x) => { x.sectionHatch.mode = 'one'; });
  const one = await V.viewSvg(dm, cam, opts);
  ok(!/data-band=/.test(one.svg) && one.drawing.fills.length === 1, 'One hatch: one fill in the drawing');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let n = 0, bad = 0;
  const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL: ' + m); } };
  const close = (a, b, e) => Math.abs(a - b) <= e;
  await run({ ok, close, section: (s) => console.log('— ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`section-layers: ${n - bad}/${n} passed`);
  process.exit(bad ? 1 : 0);
}
