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
ok(/data-hidden="1"/.test(groupPaths(rd.svg, 'edges') + groupPaths(rd.svg, 'outline')) && /stroke-dasharray/.test(rd.svg), 'dashed lines in the edge layers when asked');
ok(!rd.svg.includes('shadows-ground'), 'no shadow layer when shadows are off');
ok(layers(rd.svg).join() === 'faces,edges,outline', 'layers without shadows', layers(rd.svg).join());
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
console.log(`view-svg: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
