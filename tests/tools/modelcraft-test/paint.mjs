#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * paint.mjs — Paint colors on a mesh (0.14 MW.140, modelcraft/dev/mesh/paint.js): known answers on a grid and a cube.
 *   node tools/modelcraft-test/paint.mjs      (or run({ok, close, section, APP}))
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gridLists, cubeLists } from './mesh.mjs';

export async function run({ ok, close, section, APP }) {
  const { Mesh } = await import(path.join(APP, 'mesh.js'));
  const M = await import(path.join(APP, 'model.js'));
  const P = await import(path.join(APP, 'mesh/paint.js'));
  const { falloff } = await import(path.join(APP, 'mesh/sculpt.js'));
  const { paintFromLinear } = await import(path.join(APP, 'io/ply.js'));
  const { Painter, hexToColor, colorToHex, cornerColor, standIn } = P;
  const red = [1, 0, 0, 1], blue = [0, 0, 1, 1];
  const grid = (n) => { const { pts, faces } = gridLists(n, n); return Mesh.fromLists(pts, faces); };
  const cube = () => { const { pts, faces } = cubeLists(); return Mesh.fromLists(pts, faces); };
  const col = (m, h) => cornerColor(m.attrArray('color'), h);
  /** The color of the corners at vertex v (all the same, else null). */
  const atVert = (m, v) => { const hs = m.outgoing(v), a = col(m, hs[0]); return hs.every((h) => col(m, h).every((x, k) => x === a[k])) ? a : null; };
  const live = (m) => [...Array(m.nh).keys()].filter((h) => !m.heDead(h));
  const dab = (S, o) => S.dab({ strength: 1, mode: 'paint', color: blue, edge: 'soft', sym: '', ...o });

  section('paint colors: sRGB and linear');
  {
    let same = true;
    for (let i = 0; i < 256; i++) { const h = '#' + i.toString(16).padStart(2, '0').repeat(3); if (colorToHex(hexToColor(h)) !== h) same = false; }
    ok(same, 'all 256 sRGB steps go to linear and back unchanged');
    ok(close(hexToColor('#808080')[0], 0.21586050011389926, 1e-15), 'mid grey #808080 is 0.2158605001… linear', String(hexToColor('#808080')[0]));
  }

  section('paint colors: fill, falloff, hard edge');
  {
    const m = grid(8), S = new Painter(m);
    ok(!m.hasAttr('color'), 'a new mesh has no color layer');
    S.fill(null, red);
    ok(m.attrInfo('color').domain === 'corner' && m.attrInfo('color').size === 4 && live(m).every((h) => col(m, h).join() === '1,0,0,1'), 'Fill: the layer is added and every corner is red');
    S.strokeStart();
    dab(S, { p: [4, 4, 0], r: 2.5 });
    const v = (i, j) => j * 9 + i;
    ok(atVert(m, v(4, 4)).join() === '0,0,1,1', 'soft: the middle is the brush color');
    const k = falloff(1 / 2.5), c = atVert(m, v(5, 4));
    ok(close(c[0], 1 - k, 1e-6) && close(c[2], k, 1e-6) && c[1] === 0, `soft: one unit out is mixed by the falloff (${k.toFixed(4)} blue)`, c.join());
    ok(atVert(m, v(7, 4)).join() === '1,0,0,1', 'soft: past the radius nothing changes');
    const before = atVert(m, v(5, 4)).join();
    ok(dab(S, { p: [4, 4, 0], r: 2.5 }) === 0 && atVert(m, v(5, 4)).join() === before, 'Paint: a second dab in the same stroke adds nothing');
    dab(S, { p: [4, 4, 0], r: 2.5, mode: 'blend' });
    ok(atVert(m, v(5, 4))[2] > c[2], 'Blend: it builds up');
    dab(S, { p: [4, 4, 0], r: 2.5, edge: 'even', color: red });
    S.strokeStart(); dab(S, { p: [4, 4, 0], r: 2.5, edge: 'even' });
    ok(atVert(m, v(6, 4)).join() === '0,0,1,1' && atVert(m, v(7, 4)).join() === '1,0,0,1', 'even: full right to the rim, nothing past it');
    S.strokeStart(); dab(S, { p: [4, 4, 0], r: 2.5, edge: 'even', mode: 'erase' });
    ok(atVert(m, v(4, 4)).join() === '1,1,1,1', 'Erase: back to white');
  }
  {
    const m = cube(), S = new Painter(m);
    S.fill(null, red);
    S.strokeStart();
    dab(S, { p: [0.5, 0.5, 1], r: 0.05, edge: 'hard', face: 1 });
    ok(m.faceCorners(1).every((h) => col(m, h).join() === '0,0,1,1'), 'hard: the face under the pointer is wholly blue, even under a small brush');
    ok(live(m).filter((h) => m.hF[h] !== 1).every((h) => col(m, h).join() === '1,0,0,1'), 'hard: its neighbours are unchanged (a clean line on the edge)');
    S.strokeStart();
    dab(S, { p: [0.5, 0.5, 0], r: 0.2, edge: 'hard' });
    ok(m.faceCorners(0).every((h) => col(m, h).join() === '0,0,1,1'), 'hard: a face whose middle is inside the brush is painted');
  }

  section('paint colors: Linear edge (MW.1145)');
  {
    const white = [1, 1, 1, 1];
    const run = (edge, mode = 'paint', pre) => {
      const m = grid(16), S = new Painter(m);
      S.fill(null, white);
      if (pre) pre(S, m);
      S.strokeStart();
      dab(S, { p: [8, 8, 0], r: 4, edge, color: red, mode });
      return (i, j) => atVert(m, j * 17 + i)[1];   // green falls as red rises over white
    };
    const lin = run('linear'), soft = run('soft');
    ok(close(lin(8, 8), 0, 1e-6), 'Linear: the middle is fully red');
    ok(close(1 - lin(10, 8), 0.5, 1e-6), 'Linear: half the radius is half red', String(1 - lin(10, 8)));
    ok(close(1 - lin(9, 8), 0.75, 1e-6), 'Linear: a quarter of the radius is three quarters red', String(1 - lin(9, 8)));
    ok(lin(12, 8) === 1 && lin(13, 8) === 1, 'Linear: at the rim and past it white');
    ok(close(1 - soft(10, 8), 0.5, 1e-6) && close(1 - soft(9, 8), 1 - 3 / 16 + 2 / 64 > 0 ? 0.84375 : 0, 1e-6), 'Soft: unchanged (0.5 at half, 0.84375 at a quarter)', String(1 - soft(9, 8)));
    // Blend with Linear over a half-red base: the same straight weight
    const bl = run('linear', 'blend', (S) => S.fill(null, [1, 1, 1, 1]));
    ok(close(1 - bl(10, 8), 0.5, 1e-6), 'Blend with Linear: half red at half the radius');
    const er = (() => {
      const m = grid(16), S = new Painter(m);
      S.fill(null, red);
      S.strokeStart(); dab(S, { p: [8, 8, 0], r: 4, edge: 'linear', mode: 'erase' });
      return atVert(m, 8 * 17 + 10)[1];
    })();
    ok(close(er, 0.5, 1e-6), 'Erase with Linear: half back to white at half the radius', String(er));
    const sm = (() => {
      const m = grid(16), S = new Painter(m);
      S.fill(null, white);
      S.strokeStart(); dab(S, { p: [8, 8, 0], r: 1.2, edge: 'even' });
      const e = (ed) => { const mm = m; return ed; };
      S.strokeStart();
      let n = S.dab({ strength: 1, mode: 'smooth', edge: 'linear', p: [8, 8, 0], r: 4, sym: '' });
      return n;
    })();
    ok(sm > 0, 'Smooth with Linear runs and changes corners', String(sm));
  }

  section('paint colors: smooth, pick, symmetry');
  {
    const m = grid(10), S = new Painter(m);
    S.fill(null, red);
    S.strokeStart();
    dab(S, { p: [5, 5, 0], r: 2.2, edge: 'even' });
    const mean = () => { const s = [0, 0, 0, 0]; for (let v = 0; v < m.nv; v++) { const c = col(m, m.outgoing(v)[0]); for (let k = 0; k < 4; k++) s[k] += c[k] / m.nv; } return s; };
    const mixed = () => { let n = 0; for (let v = 0; v < m.nv; v++) { const c = col(m, m.outgoing(v)[0]); if (c[2] > 0.001 && c[2] < 0.999) n++; } return n; };
    const m0 = mean(), n0 = mixed();
    for (let i = 0; i < 5; i++) dab(S, { p: [5, 5, 0], r: 4.5, mode: 'smooth', edge: 'even' });
    const m1 = mean();
    ok(m0.every((x, k) => close(x, m1[k], 1e-6)), 'Smooth keeps the average color', m0.join() + ' / ' + m1.join());
    ok(n0 === 0 && mixed() > 10, 'Smooth widens the change from none to a band', n0 + ' → ' + mixed());
  }
  {
    const m = grid(4), S = new Painter(m);
    ok(S.pick({ p: [0.5, 0.5, 0], f: 0 }).join() === '1,1,1,1', 'Pick on an unpainted mesh: white');
    S.fill(null, red);
    for (const h of m.outgoing(0)) m.setAttr('color', h, blue);
    const at = S.pick({ p: [0.5, 0, 0], f: 0 });
    ok(close(at[0], 0.5, 1e-6) && close(at[2], 0.5, 1e-6), 'Pick: halfway between a blue and a red corner is half of each', at.join());
  }
  {
    const { pts, faces } = gridLists(8, 2);
    const m = Mesh.fromLists(pts.map((p) => [p[0] - 4, p[1], p[2]]), faces), S = new Painter(m);
    S.fill(null, red);
    S.strokeStart();
    dab(S, { p: [3, 1, 0], r: 1.2, sym: 'x' });
    let mirrored = true, painted = 0;
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= 8; i++) { const a = atVert(m, j * 9 + i), b = atVert(m, j * 9 + 8 - i); if (a.some((x, k) => !close(x, b[k], 1e-6))) mirrored = false; if (a[2] > 0) painted++; }
    ok(mirrored && painted >= 6, 'Mirror across X: both sides the same', String(painted));
    S.strokeStart(); dab(S, { p: [3, 1, 0], r: 1.2, edge: 'hard', sym: 'x', n: [0, 0, 1], face: 7, color: [0, 1, 0, 1] });
    ok(m.faceCorners(0).every((h) => col(m, h)[1] === 1) && m.faceCorners(7).every((h) => col(m, h)[1] === 1), 'Mirror with a hard edge: the face on the other side too');
  }

  section('paint colors: undo, the file, a stand-in paint');
  {
    const model = new M.Model();
    const d = model.change('cube', (x) => { const a = x.newMeshDef(cube(), 'Cube'); x.place(x.root, a.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return a; });
    model.meshEdit(d.id, 'fill', (me) => new Painter(me).fill(null, red));
    const steps = model.undoStack.length;
    const st = model.meshStroke(d.id), S = new Painter(d.mesh);
    S.strokeStart();
    st.dab(() => dab(S, { p: [1, 1, 1], r: 0.3 }));
    st.dab(() => dab(S, { p: [0, 0, 1], r: 0.3 }));
    st.end('stroke');
    ok(model.undoStack.length === steps + 1, 'a stroke of two dabs is one undo step');
    model.undo();
    ok(live(d.mesh).every((h) => col(d.mesh, h).join() === '1,0,0,1'), 'Undo takes the whole stroke away');
    model.redo();
    ok(live(d.mesh).some((h) => col(d.mesh, h)[2] === 1), 'Redo puts it back');
    const copy = new M.Model(); copy.load(JSON.parse(JSON.stringify(model.toJSON())));
    const mb = [...copy.defs.values()].find((x) => x.mesh).mesh;
    const sorted = (me) => live(me).map((h) => col(me, h).join()).sort().join(';');
    ok(sorted(mb) === sorted(d.mesh), 'the model file keeps every corner color');
    model.undo(); model.undo();
    ok(!d.mesh.hasAttr('color'), 'undoing the first paint takes the layer away again');
  }
  {
    const m = cube(), c = [0.2, 0.4, 0.6, 1];
    const S = new Painter(m);
    S.fill(null, c);
    for (let f = 0; f < m.nf; f++) m.setFaceMat(f, -1);   // no paint (a mesh built from lists leaves the slots at 0)
    m.setFaceMat(0, m.paintIndex(paintFromLinear(c[0], c[1], c[2])));
    m.setFaceMat(1, m.paintIndex('#ff0000'));
    ok(standIn(m, 0) && !standIn(m, 1) && !standIn(m, 2), 'a paint that only stands in for the colors (as a PLY import makes) is told apart');
    S.fill(null, red);
    ok(m.facePaint(0) === null && m.facePaint(1) === '#ff0000', 'painting takes the stand-in away and keeps a material');
    m.setAttr('color', 0, [0, 0, 0, 0]);
    ok(col(m, 0).join() === '1,1,1,1', 'a corner never written counts as white');
  }

  // 0.15 MW.746: height band, brushed colors into 3MF and OBJ, filament numbers
  const P3 = await import(path.join(APP, 'print3d.js'));
  const E = await import(path.join(APP, 'mesh/paint-export.js'));
  const { printTriangles } = await import(path.join(APP, 'print-mc.js'));
  const { exportObj } = await import(path.join(APP, 'io/obj.js'));
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  section('paint colors: height band');
  {
    const m = cube();
    ok(P.facesInBand(m, I, 0.9, 2).join() === '1', 'only the top face has its middle above 0.9');
    ok(P.facesInBand(m, I, 0.6, 0.4).length === 4, 'the four sides, whichever height is given first');
    ok(P.facesInBand(m, I, 1.5, 2).length === 0, 'nothing above the cube');
  }
  section('paint colors: files');
  {
    const model = new M.Model(), m = cube();
    ok(E.brushedTriangles(m) === null, 'no color layer: nothing brushed');
    const redHex = colorToHex(red), blueHex = colorToHex(blue);
    new Painter(m).fill([1], red); new Painter(m).fill(null, blue); new Painter(m).fill([1], red);
    const d = model.newMeshDef(m, 'cube');
    model.place(model.root, d.id, I);
    const pt = printTriangles(model);
    const byColor = new Map(); for (const x of pt.tris) byColor.set(x.color, (byColor.get(x.color) || 0) + 1);
    // the two faces' corners are separate in the color layer, so the top stays red and the rest blue
    ok(pt.tris.length === 12 && byColor.get(redHex) === 2 && byColor.get(blueHex) === 10 && pt.brushed === 2, 'print triangles carry the brushed colors', [...byColor].join(' '));
    const pm = P3.meshFromTriangles(pt.tris);
    const xml = (z) => new TextDecoder().decode(z);
    const plain = xml(P3.threeMF(pm));
    ok(plain.includes('displaycolor="' + redHex.toUpperCase() + 'FF"') && plain.includes('displaycolor="' + blueHex.toUpperCase() + 'FF"'), '3MF has both colors');
    const bases = (s) => [...s.matchAll(/<base name="([^"]*)" displaycolor="([^"]*)"/g)].map((x) => x[2]);
    const third = xml(P3.threeMF(pm, { filaments: { [redHex]: 3, [blueHex]: 4 } }));
    ok(bases(third).join() === ['#C8C8C8FF', '#C8C8C8FF', redHex.toUpperCase() + 'FF', blueHex.toUpperCase() + 'FF'].join(), 'filament 3 and 4 with 1 and 2 unused: listed third and fourth', bases(third).join());
    ok(third.includes('p1="2"') && third.includes('p1="3"') && !third.includes('p1="0"'), 'the triangles point at those places');
    const f = P3.filamentSlots([{ color: 'a', n: 1 }, { color: 'b', n: 5 }, { color: 'c', n: 2 }], { b: 2 });
    ok(f.slots.join() === 'a,b,c' && f.at.get('b') === 1, 'colors without a number take the lowest free places', f.slots.join());
    const same = P3.filamentSlots([{ color: 'a', n: 1 }, { color: 'b', n: 5 }], { a: 1, b: 1 });
    ok(same.slots.join() === 'b' && same.at.get('a') === 0, 'one number for two colors: the more used one names it');
    const many = Array.from({ length: 200 }, (_, i) => colorToHex([i / 200, (i * 7 % 200) / 200, 0.3, 1]));
    const lim = P3.limitColors(many, 16);
    ok(new Set(lim.values()).size <= 16 && lim.size === new Set(many).size, 'many brushed colors come down to 16', String(new Set(lim.values()).size));
    const o = exportObj(model);
    ok(o.report.brushed === 2 && o.mtl.includes('newmtl Colour_' + redHex.slice(1)) && o.mtl.includes('newmtl Colour_' + blueHex.slice(1)) && o.obj.includes('usemtl Colour_' + redHex.slice(1)), 'OBJ has both colors as materials', o.mtl);
    // one corner of one face differs: that face goes out as its triangles
    const m2 = cube(); new Painter(m2).layer(); m2.setAttr('color', m2.faceCorners(1)[1], red);
    const model2 = new M.Model(), d2 = model2.newMeshDef(m2, 'c'); model2.place(model2.root, d2.id, I);
    const o2 = exportObj(model2);
    ok(o2.report.faces === 7 && o2.report.brushed >= 1, 'a face with two colors is written as two triangles', String(o2.report.faces));
  }

  section('color preview on the selection: what is shown, and the size limit');
  {
    const { paintPreviewPlan, PREVIEW_MAX_FACES } = await import(path.join(APP, 'paint-preview-plan.js'));
    const model = new M.Model(), sq = (x) => [[x, 0, 0], [x + 1, 0, 0], [x + 1, 1, 0], [x, 1, 0]];
    M.addPolygon(model.root, sq(0));
    const comp = model.newDef('component', 'c');
    M.addPolygon(comp, sq(0)); M.addPolygon(comp, sq(2));
    const a = model.place(model.root, comp.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 3, 0, 1]);
    const fid = [...model.root.faces.keys()][0], text = JSON.stringify(model.toJSON());
    ok(PREVIEW_MAX_FACES === 20000, 'the limit is 20,000 faces');
    ok(paintPreviewPlan(model, [], [], '#c0392b') === null, 'nothing selected: no preview');
    const p = paintPreviewPlan(model, [], [{ t: 'f', id: fid }, { t: 'i', id: a }], '#c0392b');
    ok(p.n === 3 && p.faces.length === 1 && p.insts.length === 1 && p.dflt === null, 'one face and one copy: 3 faces', String(p.n));
    ok(paintPreviewPlan(model, [], [{ t: 'i', id: a }], null, 1).over === 2, 'above the limit: no preview');
    ok(paintPreviewPlan(model, [a], [{ t: 'f', id: [...comp.faces.keys()][0] }], null).chain.length === 1, 'inside an open component: its placement is in the chain');
    ok(JSON.stringify(model.toJSON()) === text, 'planning writes nothing');
  }
}


if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
  (await import(path.join(APP, 'i18n.js'))).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  let pass = 0, fail = 0;
  const ok = (c, what, d) => { if (c) pass++; else { fail++; console.log('  FAIL ' + what + (d ? ' — ' + d : '')); } };
  await run({ ok, close: (a, b, eps = 1e-9) => Math.abs(a - b) <= eps, section: (s) => console.log(s), APP });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
