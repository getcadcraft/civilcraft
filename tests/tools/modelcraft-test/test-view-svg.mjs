#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-view-svg.mjs — 0.14 MW.443: the view saved as an SVG with layers (io/view-svg.js). A fixture scene (a box, a cylinder, a cone on the
 * ground, one box fully hidden behind a bigger one) seen from a parallel front-right view at 1:10 and from a perspective view.
 *   node tools/modelcraft-test/test-view-svg.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), P = await imp('mesh/primitives.js'), { viewSvg, countFaces } = await imp('io/view-svg.js'), { sunPosition } = await imp('sun.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

function build(withHidden = false) {
  const m = new M.Model();
  m.change('build', (x) => {
    const box = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Box');   // 1 m cube, centred: lifted to stand on the ground
    x.place(x.root, box.id, T(0, 0, 0));
    const cyl = x.newMeshDef(P.makePrimitive('cylinder', { r: 0.4, h: 1.5, segs: 24 }), 'Cylinder');
    x.place(x.root, cyl.id, T(2, 0, 0));
    const cone = x.newMeshDef(P.makePrimitive('cone', { r: 0.5, h: 1.2, segs: 24 }), 'Cone');
    x.place(x.root, cone.id, T(-2, 0, 0));
    if (withHidden) {   // a small box behind a big wall, seen from the front: fully hidden
      const wall = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Wall');
      const wi = x.place(x.root, wall.id, T(0, -4, 1)); x.root.insts.get(wi).m = [6, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 4, 0, 0, -4, 2, 1];
      const small = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Hidden');
      x.place(x.root, small.id, T(0, -1, 3.2));
    }
  });
  return m;
}
const cam = (eye, target, persp) => ({ eye, target, fov: 35, persp });
const front = (d, persp = false) => cam([d, -d * 1.0, d * 0.6], [0, 0, 0.7], persp);
const sun = sunPosition({ month: 6, day: 21, hour: 15, lat: 40, lon: -105, tz: -7 }).dir;
const w2 = (svg, id) => Number((svg.match(new RegExp('<g id="' + id + '"[^>]*stroke-width="([\\d.]+)"')) || [])[1]);
const layers = (svg) => [...svg.matchAll(/<g id="([a-z-]+)"[^>]*inkscape:groupmode="layer"/g)].map((a) => a[1]);
const groupPaths = (svg, layerId) => { const s = svg.indexOf('<g id="' + layerId + '"'); if (s < 0) return ''; const e = svg.indexOf('</g></g>', s); return svg.slice(s, e); };

const m = build();
ok(countFaces(m) > 40, 'countFaces counts polygons', String(countFaces(m)));
const r = await viewSvg(m, front(12), { scale: 10, shadows: true, sun, shade: true, hidden: 'none', labels: { ground: 'GroundShadows', faces: 'Faces', edges: 'Edges', outline: 'Outline' } });
const svg = r.svg;
ok(/^<\?xml/.test(svg) && svg.includes('</svg>') && !/NaN|undefined|Infinity/.test(svg), 'well-formed text, no NaN');
ok(layers(svg).join() === 'shadows-ground,faces,edges,outline', 'layers in order from the back', layers(svg).join());
ok(svg.includes('inkscape:label="GroundShadows"') && svg.includes('data-name="Outline"'), 'layer names come from the caller');
for (const name of ['Box', 'Cylinder', 'Cone']) ok(new RegExp('<g id="faces-\\d+" data-name="' + name + '"').test(svg), 'faces group for ' + name);
ok(/viewBox="0 0 [\d.]+ [\d.]+"/.test(svg) && /width="[\d.]+mm"/.test(svg), 'page in millimetres');
// a box shows three faces, each one path (cube def: 6 quads in a mesh; here merged = one path per side)
const boxFaces = (svg.match(/<g id="faces-\d+" data-name="Box">(.*?)<\/g>/s) || [])[1] || '';
const nBox = (boxFaces.match(/<path /g) || []).length;
ok(nBox === 3, 'the box shows three faces', String(nBox));
// true scale: the box is 1 m: its faces' extent in x at 1:10 = a front-right corner view; measure along the vertical edges' height instead:
// the box height 1 m = 100 mm in a parallel view (vertical edges are vertical on the page)
const nums = (d) => [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((a) => [Number(a[1]), Number(a[2])]);
const pts = nums(boxFaces.replace(/fill="[^"]*"/g, ''));
const ys = pts.map((p) => p[1]);
ok(Math.abs((Math.max(...ys) - Math.min(...ys)) - (100 + 100 * Math.sqrt(2) * 0)) < 80 && Math.max(...ys) - Math.min(...ys) > 100, 'box silhouette taller than 100 mm, in true scale');
// exact scale check on the front view: a straight-on front view shows the box 100 mm wide
const rf = await viewSvg(m, cam([0, -15, 0.5], [0, 0, 0.5], false), { scale: 10 });
const bf = (rf.svg.match(/<g id="faces-\d+" data-name="Box">(.*?)<\/g>/s) || [])[1] || '';
const bx = nums(bf.replace(/fill="[^"]*"|stroke="[^"]*"/g, '')).map((p) => p[0]), by = nums(bf.replace(/fill="[^"]*"|stroke="[^"]*"/g, '')).map((p) => p[1]);
ok(Math.abs(Math.max(...bx) - Math.min(...bx) - 100) < 0.02 && Math.abs(Math.max(...by) - Math.min(...by) - 100) < 0.02, 'box is 100 mm x 100 mm at 1:10 in a front view', `${Math.max(...bx) - Math.min(...bx)} x ${Math.max(...by) - Math.min(...by)}`);
const rf2 = await viewSvg(m, cam([0, -15, 0.5], [0, 0, 0.5], false), { scale: 20 });
const bf2 = (rf2.svg.match(/<g id="faces-\d+" data-name="Box">(.*?)<\/g>/s) || [])[1] || '';
const bx2 = nums(bf2.replace(/fill="[^"]*"|stroke="[^"]*"/g, '')).map((p) => p[0]);
ok(Math.abs(Math.max(...bx2) - Math.min(...bx2) - 50) < 0.02, 'box is 50 mm at 1:20');
// hidden edges only when asked
ok(!/stroke-dasharray/.test(svg), 'no dashed lines when hidden edges are off');
const rd = await viewSvg(m, front(12), { scale: 10, hidden: 'dashed', shadows: false });
ok(/data-hidden="1"/.test(groupPaths(rd.svg, 'hidden')) && /stroke-dasharray/.test(rd.svg), 'dashed lines in their own layer when asked');
ok(!/data-hidden/.test(groupPaths(rd.svg, 'edges') + groupPaths(rd.svg, 'outline')), 'no hidden lines left in the edge layers');
ok(!rd.svg.includes('shadows-ground'), 'no shadow layer when shadows are off');
ok(layers(rd.svg).join() === 'faces,edges,outline,hidden', 'layers without shadows', layers(rd.svg).join());
// outlines heavier than edges
const w = (id) => Number((svg.match(new RegExp('<g id="' + id + '"[^>]*stroke-width="([\\d.]+)"')) || [])[1]);
ok(w('outline') > w('edges'), 'outline heavier than edges', w('outline') + ' vs ' + w('edges'));
// a fully hidden box has no path
const mh = build(true);
const rh = await viewSvg(mh, cam([0, -20, 2], [0, 0, 2], false), { scale: 10, shadows: false });
ok(!/data-name="Hidden"/.test(rh.svg), 'no group or path for a fully hidden object');
ok(/data-name="Wall"/.test(rh.svg) && rh.info.hiddenFaces > 0, 'the wall is drawn; hidden faces counted', String(rh.info.hiddenFaces));
// painter's order: the cone behind the box is drawn first
// perspective fits the page
const rp = await viewSvg(m, front(12, true), { page: 'a4', shadows: true, sun });
const vb = rp.svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
ok(vb && Number(vb[1]) === 297 && Number(vb[2]) === 210, 'perspective fits an A4 sheet (landscape)', vb && vb[0]);
const all = nums(rp.svg.replace(/<svg[^>]*>/, '').replace(/stroke-width="[^"]*"|fill-opacity="[^"]*"|stroke-dasharray="[^"]*"/g, '').replace(/data-name="[^"]*"/g, '').replace(/id="[^"]*"/g, '')).map((p) => p);
ok(all.every((p) => p[0] >= -0.01 && p[0] <= 297.01 && p[1] >= -0.01 && p[1] <= 210.01), 'every point lies on the page');
// sun below the horizon: no shadows, a warning
const rn = await viewSvg(m, front(12), { shadows: true, sun: [0, 1, -0.5] });
ok(rn.info.warnings.includes('sun_down') && !rn.svg.includes('shadows-ground'), 'sun down: warning, no shadow layer');
// a drawing larger than a fixed page says so
const rb = await viewSvg(m, front(12), { scale: 1, page: 'a4' });
ok(rb.info.warnings.includes('too_big'), 'too big for the page is reported');
// Cancel
let threw = '';
try { await viewSvg(m, front(12), { cancel: () => true }); } catch (e) { threw = e.message; }
ok(threw === 'view-svg.cancel', 'cancel stops with a code', threw);
ok((await viewSvg(new M.Model(), front(12), {})).info.warnings[0] === 'empty', 'an empty model says empty');
// ---- 0.16: section planes, caps, pens, vector PDF and DXF ----
const { cutPolys } = await imp('io/view-cut.js'), { drawingPdf } = await imp('io/view-pdf.js'), { drawingDxf } = await imp('io/view-dxf.js');
const { cleanPens, writePens, DEFAULT_PENS } = await imp('io/view-pens.js'), { hatchSegments } = await imp('io/view-hatch.js'), SB = await imp('section-box.js');
{
  // a hollow square tube (walls 1 m thick round a 2 m room), cut by a level plane: one cap with a hole
  const quad = (a, b, c, d) => ({ obj: 0, pts: [a, b, c, d], col: null });
  const P = (x, y, z) => [x, y, z];
  const ring = [[0, 0], [4, 0], [4, 4], [0, 4]], inner = [[1, 1], [3, 1], [3, 3], [1, 3]];
  const tube = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, [a, b, c, d] = [ring[i], ring[j], inner[i], inner[j]];
    tube.push(quad(P(...a, 0), P(...b, 0), P(...b, 3), P(...a, 3)), quad(P(...d, 0), P(...c, 0), P(...c, 3), P(...d, 3)));
    tube.push(quad(P(...a, 3), P(...b, 3), P(...d, 3), P(...c, 3)), quad(P(...b, 0), P(...a, 0), P(...c, 0), P(...d, 0)));
  }
  const cut = cutPolys(tube, [{ n: [0, 0, 1], d: 1.5 }]);
  const area = (p) => { let x = 0; for (let i = 0; i < p.pts.length; i++) { const u = p.pts[i], v = p.pts[(i + 1) % p.pts.length]; x += u[0] * v[1] - v[0] * u[1]; } return x / 2; };
  const caps = cut.filter((p) => p.cap === 0);
  ok(caps.length >= 4 && Math.abs(caps.reduce((t, p) => t + area(p), 0) - 12) < 1e-9, 'cut ring: cap area is the wall section (16 - 4), facing up', String(caps.reduce((t, p) => t + area(p), 0)));
  ok(cut.every((p) => p.pts.every((v) => v[2] <= 1.5 + 1e-9)), 'nothing left beyond the plane');
  ok(cutPolys(tube.slice(1), [{ n: [0, 0, 1], d: 1.5 }]).every((p) => p.cap === undefined), 'an open solid is cut but not filled');
  const two = cutPolys(tube, [{ n: [0, 0, 1], d: 1.5 }, { n: [1, 0, 0], d: 2 }]);
  const up = two.filter((p) => p.cap === 0).reduce((t, p) => t + area(p), 0);
  ok(Math.abs(up - 6) < 1e-9, 'a second plane clips the first cap', String(up));
}
{
  const hb = build();
  const bx = { on: true, turn: 0, min: [-5, 0, -1], max: [5, 5, 3] };   // keeps y >= 0: the front view looks at the cut
  const planes = SB.boxFaces(bx).map((f) => ({ n: f.n, d: f.d }));
  const view = cam([0, -15, 0.5], [0, 0, 0.5], false);
  const c = await viewSvg(hb, view, { scale: 50, planes });
  ok(c.info.cut === 3 && layers(c.svg).includes('fill') && layers(c.svg).includes('cut'), 'three cut solids: fill and cut layers', layers(c.svg).join() + ' ' + c.info.cut);
  ok(w2(c.svg, 'cut') > w2(c.svg, 'edges'), 'cut lines heavier than edges');
  const boxFill = c.drawing.fills.find((f) => f.name === 'Box');
  const xs = boxFill.paths.flatMap((p) => p.loops.flat().map((v) => v[0]));
  ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 20) < 1e-6, 'the 1 m box cut measures 20 mm at 1:50');
  const hatched = await viewSvg(hb, view, { scale: 50, planes, hatch: () => ({ kind: 'diagonal', color: '#2f3842', scale: 1 }) });
  ok(/data-hatch="diagonal"/.test(hatched.svg) && hatched.drawing.fills.every((f) => f.hatch.length > 3) && !/NaN/.test(hatched.svg), 'a hatched cut carries its lines');
  const pdf = Buffer.from(drawingPdf(hatched.drawing, { caption: 'house (1:50)' })).toString('latin1');
  const mb = pdf.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  ok(pdf.startsWith('%PDF-1.4') && pdf.includes('%%EOF') && !/NaN|undefined/.test(pdf), 'PDF is whole');
  ok(Math.abs(Number(mb[1]) - hatched.info.width * 72 / 25.4) < 0.01 && !pdf.includes('/Image'), 'PDF page is the drawing size, vectors only');
  const at = Number(pdf.slice(pdf.lastIndexOf('startxref') + 10).split('\n')[0]);
  ok(pdf.slice(at, at + 4) === 'xref', 'PDF cross reference offset is right');
  const dxf = drawingDxf(c.drawing, { units: 'mm' });
  for (const l of ['OUTLINE', 'CREASE', 'HIDDEN', 'CUT', 'FILL']) ok(dxf.includes('\r\n2\r\n' + l + '\r\n70'), 'DXF layer ' + l);
  ok(dxf.includes('\r\n2\r\nDASHED\r\n') && /\r\n0\r\nSOLID\r\n8\r\nFILL/.test(dxf) && /\r\n0\r\nLINE\r\n8\r\nCUT/.test(dxf), 'DXF linetypes, fill solids and cut lines');
  const lx = dxf.split('\r\n'), cx = [];
  for (let i = 0; i + 1 < lx.length; i += 2) if (lx[i] === '8' && lx[i + 1] === 'CUT' && lx[i - 2] === '0') for (let j = i + 2; lx[j] !== '0'; j += 2) if (lx[j] === '10' || lx[j] === '11') cx.push(Number(lx[j + 1]));
  ok(Math.abs(Math.max(...cx) - Math.min(...cx) - 4700) < 250, 'DXF is full size (about 4.7 m over the three cut solids)', String(Math.max(...cx) - Math.min(...cx)));
  ok(!(await viewSvg(hb, view, { scale: 50, planes: [] })).svg.includes('id="fill"'), 'no section, no fill layer');
}
{
  const pens = cleanPens({ cut: { w: 2, style: 'dotted', color: '#FF0000' }, outline: { w: -1, style: 'wavy', color: 'red' } });
  ok(pens.cut.w === 2 && pens.cut.color === '#ff0000' && pens.outline.w === DEFAULT_PENS.outline.w && pens.outline.style === 'solid', 'pens are checked');
  const pm = build();
  ok(!('drawingPens' in pm.toJSON()) && writePens(cleanPens()) === undefined, 'default pens are not written');
  pm.change('pens', (x) => { x.drawingPens = pens; }, []);
  const back = new M.Model(); back.load(JSON.parse(JSON.stringify(pm.toJSON())));
  ok(back.drawingPens.cut.w === 2 && back.drawingPens.cut.style === 'dotted', 'pens are kept in the file');
  pm.undo();
  ok(pm.drawingPens.cut.w === DEFAULT_PENS.cut.w, 'one undo step takes the pens back');
  ok(hatchSegments('brick', [[[0, 0], [1, 0], [1, 1], [0, 1]]], 1).every(([a, b]) => [a, b].every(([u, v]) => u >= -1e-9 && u <= 1 + 1e-9 && v >= -1e-9 && v <= 1 + 1e-9)), 'hatch lines stay inside the cut');
}
// ---- 0.16 MW.1815: the time of a view, and the drawing unchanged by the pauses that let Stop through ----
{
  const { createHash } = await import('node:crypto'), { SIZES, benchModel, benchViews } = await import('./view-lines-models.mjs');
  const bm = benchModel(M, await imp('mesh/primitives.js'), SIZES.small), v = benchViews(bm);
  const seen = [];
  const x = await viewSvg(bm, v.iso, { scale: 100, hidden: 'dashed', yieldMs: 0, onProgress: (f, step) => seen.push(step) });
  const y = await viewSvg(bm, v.front, { scale: 100 });
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  // the hashes are of the files the maker wrote before MW.1815
  ok(sha(x.svg) === 'a3689a714f9fb3ff0ddd027d602f46831fd1539a690cdff450c973ecf63c0dea' && sha(y.svg) === 'ad797d60dc7380a5a09324d46d96605a40823f926eb4422e56fc1235e2d4a6dd', '10,000 faces: the SVG is byte for byte the one made before', sha(x.svg) + ' ' + sha(y.svg));
  const st = x.info.steps;
  ok(x.info.ms > 0 && ['collect', 'merge', 'order', 'edges', 'write'].every((k) => st[k] >= 0) && st.collect + st.merge + st.order + st.edges + st.write <= x.info.ms + 1, 'whole time and time of each step', JSON.stringify(x.info));
  ok(['collect', 'merge', 'order', 'edges', 'write'].every((k) => seen.includes(k)), 'progress names every step', [...new Set(seen)].join());
}
console.log(`view-svg: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
