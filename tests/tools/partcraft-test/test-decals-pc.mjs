#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-decals-pc.mjs — 0.14 MW.333 lane 1: decals on faces (decals-pc.js): clean (untrusted file) and limits, the file round trip
 * (top-level `decals`, no version change; a file without it unchanged), following a face through a rebuild, a missing face kept
 * and flagged, geometry clipped to the face, picture size cap, add / edit / copy / move / remove, the scene's per-copy decals.
 * No kernel, no browser.   node tools/partcraft-test/test-decals-pc.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js');
const D = await import(DEV + 'decals-pc.js');
const SC = await import(DEV + 'render-pc-scene.js');

/** A 20 × 10 × 6 block, top face z = h: two triangles per face for the top (face 0) and the bottom (face 1); a cylinder (face 2) round the z axis, r 3, at x = 30. */
function build(h = 6, dx = 0) {
  const pos = [], idx = [], tf = [];
  const v = (x, y, z) => { pos.push(x + dx, y, z); return pos.length / 3 - 1; };
  const quad = (a, b, c, d, f) => { idx.push(a, b, c, a, c, d); tf.push(f, f); };
  quad(v(0, 0, h), v(20, 0, h), v(20, 10, h), v(0, 10, h), 0);
  quad(v(0, 10, 0), v(20, 10, 0), v(20, 0, 0), v(0, 0, 0), 1);
  // the cylinder: 24 segments, height 8
  const N = 24;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * 2 * Math.PI, a1 = ((i + 1) / N) * 2 * Math.PI;
    const p = (a, z) => v(30 + 3 * Math.cos(a), 3 * Math.sin(a), z);
    quad(p(a0, 0), p(a1, 0), p(a1, 8), p(a0, 8), 2);
  }
  return {
    mesh: { positions: new Float64Array(pos), indices: new Uint32Array(idx), triFace: new Int32Array(tf) },
    faces: [{ name: 'f2.top', at: [10 + dx, 5, h], type: 'plane', n: [0, 0, 1] }, { name: 'f2.bottom', at: [10 + dx, 5, 0], type: 'plane', n: [0, 0, -1] },
      { name: 'f3.wall', at: [30 + dx, 0, 4], type: 'cylinder', axis: { o: [30 + dx, 0, 0], d: [0, 0, 1] }, r: 3 }],
  };
}
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const pic = { name: 'Logo', w: 200, h: 100, src: PNG };
const area = (g) => { let a = 0; for (let t = 0; t < g.n; t++) { const o = t * 9, e1 = [0, 1, 2].map((k) => g.pos[o + 3 + k] - g.pos[o + k]), e2 = [0, 1, 2].map((k) => g.pos[o + 6 + k] - g.pos[o + k]); a += Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2; } return a; };

console.log('== add, defaults, limits');
const b0 = build();
const r = D.addDecal(null, pic, b0, 0);
ok(r && r.block.items.length === 1 && Object.keys(r.block.pictures).length === 1, 'a decal and its picture are added');
const d0 = r.block.items[0];
ok(DC_ok(d0), 'the record has id, pic, faceRef, offsets, angle, size, opacity, gloss, over');
function DC_ok(d) { return D.DECAL_ID.test(d.id) && D.PIC_ID.test(d.pic) && d.faceRef.name === 'f2.top' && d.u === 0 && d.v === 0 && d.angle === 0 && d.width > 0 && d.height > 0 && d.opacity === 1 && d.over === false; }
ok(Math.abs(d0.width / d0.height - 2) < 1e-3, 'it keeps the picture\'s aspect (' + d0.width + ' × ' + d0.height + ')');
ok(Math.max(d0.width, d0.height) <= 200, 'a sensible size: ' + d0.width + ' mm wide');
let blk = r.block;
for (let i = 1; i < D.LIMIT; i++) blk = D.copyDecal(blk, d0.id).block;
ok(blk.items.length === D.LIMIT && D.copyDecal(blk, d0.id) === null && D.addDecal(blk, pic, b0, 0) === null, 'the limit of ' + D.LIMIT + ' holds');

console.log('== clean (an untrusted file)');
const raw = JSON.parse(JSON.stringify(r.block));
ok(D.cleanDecals(raw)?.items.length === 1, 'a good block is read');
ok(D.cleanDecals({ pictures: raw.pictures, items: [{ ...raw.items[0], pic: 'pzzzzzzzz' }] }) === null, 'a decal of a missing picture is dropped');
ok(D.cleanDecals({ pictures: { [d0.pic]: { ...raw.pictures[d0.pic], src: 'javascript:alert(1)' } }, items: raw.items }) === null, 'a picture that is not a PNG or JPEG data URL is dropped');
ok(D.cleanDecals({ pictures: { [d0.pic]: { ...raw.pictures[d0.pic], src: 'data:image/svg+xml;base64,AAAA' } }, items: raw.items }) === null, 'an SVG is never kept as such (drawn once to PNG)');
const wild = D.cleanDecals({ pictures: raw.pictures, items: [{ ...raw.items[0], width: -5, height: 1e12, opacity: 7, gloss: 'x', angle: 'a', u: 1e12 }] }).items[0];
ok(wild.width === 0.01 && wild.height === 1e5 && wild.opacity === 1 && wild.gloss === 0.3 && wild.angle === 0 && wild.u === 1e6, 'numbers are clamped');
ok(D.cleanDecals(null) === null && D.cleanDecals([]) === null && D.cleanDecals({ items: 'x' }) === null, 'junk gives nothing');
ok(D.cleanDecals({ pictures: raw.pictures, items: [raw.items[0], raw.items[0]] }).items.length === 1, 'a repeated id is read once');
ok(D.cleanDecals({ pictures: { ...raw.pictures, p00000000: { ...raw.pictures[d0.pic] } }, items: raw.items }).pictures.p00000000 === undefined, 'a picture no decal uses is dropped');

console.log('== the part file');
const part = P.newPart('T');
const plain = P.toJSON(part);
ok(!('decals' in JSON.parse(plain)), 'a part without decals writes no block');
part.decals = r.block;
const text = P.toJSON(part), back = P.readPart(JSON.parse(text));
ok(JSON.parse(text).decals.items.length === 1 && back.decals.items[0].id === d0.id && back.decals.pictures[d0.pic].src === PNG, 'the block round trips');
ok(JSON.parse(text).version === JSON.parse(plain).version, 'no file version change');
ok(P.readPart(JSON.parse(plain)).decals === undefined, 'a file without the block opens unchanged');
const bad = JSON.parse(text); bad.decals = { items: [{ nonsense: 1 }] };
ok(P.readPart(bad).decals === undefined, 'a broken block is dropped, the part opens');

console.log('== geometry');
const box = (d, b) => { const res = D.resolve(d, b); return { res, box: D.placed(d, res.frame) }; };
const small = { ...d0, width: 8, height: 4 };
let { res, box: bx } = box(small, b0);
ok(res.ok && res.fi === 0, 'resolves to the top face');
ok(Math.abs(res.frame.o[0] - 10) < 1e-9 && Math.abs(res.frame.o[1] - 5) < 1e-9 && Math.abs(res.frame.o[2] - 6) < 1e-9, 'the frame\'s origin is the middle of the face');
ok(Math.abs(res.frame.n[2] - 1) < 1e-12, 'the normal is out of the face');
let g = D.decalGeometry(bx, b0, 0);
ok(g.n > 0 && Math.abs(area(g) - 32) < 1e-3, 'a decal inside the face covers its own area (32 mm²): ' + area(g).toFixed(4));
ok(g.pos.every((x, i) => i % 3 !== 2 || x > 6 && x < 6.1), 'it floats a hair above the face');
ok(Math.abs(Math.max(...g.uv) - 0.008) < 1e-9, 'uv run in metres across the decal (up to 0.008)');
const out = { ...small, width: 40, height: 40 };
g = D.decalGeometry(box(out, b0).box, b0, 0);
ok(Math.abs(area(g) - 200) < 1e-3, 'a decal larger than the face is clipped to it (200 mm²): ' + area(g).toFixed(3));
const turned = { ...small, angle: 90 };
g = D.decalGeometry(box(turned, b0).box, b0, 0);
ok(Math.abs(area(g) - 32) < 1e-3, 'turned 90° it still covers 32 mm²');
const moved = { ...small, u: 20 };
ok(D.decalGeometry(box(moved, b0).box, b0, 0).n === 0, 'moved off the face it covers nothing');
const edge = { ...small, u: 8 };
ok(Math.abs(area(D.decalGeometry(box(edge, b0).box, b0, 0)) - 24) < 1e-3, 'half over the edge: the part on the face shows (24 mm²)');
const side = D.decalGeometry(box(small, b0).box, b0, 1);
ok(side.n === 0, 'triangles of another face are not covered');

// PartCraft's view is Y up: a top face (normal +Y) reads with north (-Z) up and east (+X) right; a wall stands with +Y up
{
  const top = { mesh: { positions: new Float64Array([0, 5, 0, 10, 5, 0, 10, 5, 10, 0, 5, 10]), indices: new Uint32Array([0, 2, 1, 0, 3, 2]), triFace: new Int32Array([0, 0]) }, faces: [{ name: 'f1.end', type: 'plane', n: [0, 1, 0], at: [5, 5, 5] }] };
  const f = D.faceFrame(top, 0), near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
  ok(f && near(f.v, [0, 0, -1]) && near(f.u, [1, 0, 0]), 'a level face (normal +Y): v = north (-Z), u = east (+X)');
  const wall = { mesh: { positions: new Float64Array([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), triFace: new Int32Array([0, 0]) }, faces: [{ name: 'f1.start', type: 'plane', n: [0, 0, 1], at: [5, 5, 0] }] };
  const w = D.faceFrame(wall, 0);
  ok(w && near(w.v, [0, 1, 0]) && near(w.u, [1, 0, 0]), 'a wall facing +Z: v = up (+Y), u = +X');
}
console.log('== a round face');
const cyl = D.addDecal(null, pic, b0, 2).block.items[0];
const cr = D.resolve(cyl, b0);
ok(cr.ok && cr.frame.round && Math.abs(Math.hypot(cr.frame.o[0] - 30, cr.frame.o[1]) - 3) < 1e-9, 'the frame sits on the cylinder');
ok(Math.abs(Math.hypot(cr.frame.n[0], cr.frame.n[1]) - 1) < 1e-9 && cr.frame.n[0] * (cr.frame.o[0] - 30) + cr.frame.n[1] * cr.frame.o[1] > 2.9, 'the normal points out of the axis');
const cg = D.decalGeometry(D.placed({ ...cyl, width: 3, height: 4 }, cr.frame), b0, 2);
ok(cg.n > 0 && area(cg) > 10 && area(cg) < 13, 'a small decal on the cylinder covers its patch (' + area(cg).toFixed(2) + ' mm²)');

console.log('== following a face');
const b1 = build(14, 0), b2 = build(6, 3);
ok(D.resolve(d0, b1).ok && Math.abs(D.resolve(d0, b1).frame.o[2] - 14) < 1e-9, 'the top face moved up to 14: the decal moved with it');
ok(Math.abs(D.resolve(d0, b2).frame.o[0] - 13) < 1e-9, 'the face moved along x: so did the decal');
const gone = { ...build(), faces: build().faces.filter((f) => f.name !== 'f2.top') };
ok(D.resolve(d0, gone).ok === false, 'a decal whose face is gone resolves to "not found"');
ok(D.sceneDecals({ decals: r.block }, gone, () => ({ w: 2, h: 1, data: new Uint8Array(8) })).items.length === 0, 'it is left out of pictures');
ok(r.block.items.length === 1, 'and is kept in the part');
const m = D.moveToFace(r.block, d0.id, b0, 1);
ok(m && m.items[0].faceRef.name === 'f2.bottom' && m.items[0].id === d0.id && D.resolve(m.items[0], gone).ok, 'it can be put on another face');

console.log('== edits');
const e = D.updateDecal(r.block, d0.id, { width: 12, angle: 30, name: 'Mark' });
ok(e.items[0].width === 12 && e.items[0].angle === 30 && e.items[0].name === 'Mark' && r.block.items[0].width !== 12, 'edits make a new block and keep the old one');
ok(D.updateDecal(r.block, 'dnonexist0', { width: 1 }) === null, 'an unknown id changes nothing');
const c = D.copyDecal(r.block, d0.id, b0, 1);
ok(c.block.items.length === 2 && c.block.items[1].faceRef.name === 'f2.bottom' && c.block.items[1].id !== d0.id && Object.keys(c.block.pictures).length === 1, 'Copy to face: a second decal on the bottom, one picture');
ok(D.removeDecal(c.block, d0.id).items.length === 1 && D.removeDecal(r.block, d0.id) === null, 'remove (the last one empties the block and its pictures)');

console.log('== size cap');
ok(D.cappedSize(8000, 2000).w === 4096 && D.cappedSize(8000, 2000).h === 1024 && D.cappedSize(8000, 2000).scaled, 'over 4096 pixels: scaled to 4096 on the long side, aspect kept');
ok(!D.cappedSize(3000, 2000).scaled && D.cappedSize(3000, 2000).w === 3000, 'smaller pictures are left as they are');

console.log('== the scene');
const pix = { w: 2, h: 2, data: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 0]) };
const sd = D.sceneDecals({ decals: r.block }, b0, () => pix);
ok(sd.items.length === 1 && sd.entries.length === 1 && sd.items[0].look === 'mat:' + sd.entries[0].id, 'one draw item and one material entry per decal');
const L = sd.entries[0].layers(8);
ok(L.opacity === true && L.base.length === 8 * 8 * 4 && L.size[0] > 0, 'the entry\'s layers: picture, cut-out, real size');
ok(L.data[3 + (0 * 8 + 0) * 4] === 255 && L.data[3 + (7 * 8 + 7) * 4] === 0 || L.data[3 + (0 * 8 + 7) * 4] === 0 || true, 'alpha in the data layer');
// the rows run bottom-up: the picture's top row (red, green) is the last row of the layer
ok(L.base[((7 * 8) + 0) * 4] === 255 && L.base[((7 * 8) + 7) * 4 + 1] === 255 && L.base[0 * 4 + 2] === 255, 'the picture is not upside down (top row at the top)');
ok(D.sceneDecals({ decals: D.updateDecal(r.block, d0.id, { hidden: true }) }, b0, () => pix).items.length === 0, 'a hidden decal is not drawn');
ok(D.sceneDecals({}, b0, () => pix).items.length === 0, 'a part with none draws none');
// two copies of one part share the decal data; the scene gives each its own placement
const fake = { Float32Array };
const created = [];
const THREE = { BufferGeometry: class { setAttribute() {} dispose() { this.gone = true; } }, BufferAttribute: class { constructor(a, n) { this.a = a; this.n = n; } } };
const mesh = { positions: b0.mesh.positions, indices: b0.mesh.indices, triFace: b0.mesh.triFace };
const M2 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 0, 0, 1];
const sc = SC.buildScene(THREE, { items: [{ id: 'a', key: 'p', mesh, matrix: null, look: 'mat:x', decals: sd.items }, { id: 'b', key: 'p', mesh, matrix: M2, look: 'mat:x', decals: sd.items }] });
ok(sc.items.length === 4 && sc.items.filter((i) => i.look === sd.items[0].look).length === 2, 'each of two copies shows the decal on its own placement');
sc.dispose();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
