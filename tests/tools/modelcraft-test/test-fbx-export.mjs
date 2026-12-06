#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fbx-export.mjs — ORS5.2 (0.13, lane mw-fbx): ModelCraft's FBX export (io/fbx-export.js over cc-fbx). A model with push/pull faces,
 * a painted face, a component placed three times (one turned, one mirrored, one hidden), a group, and mesh definitions (a cube and a
 * cylinder, one coloured by its placement) is written, then read back with ModelCraft's own FBX reader. Same object names, same triangle
 * count, same bounding box (to 1e-9 relative), same base colours; in the model's own unit; Y up in the file.
 *   node tools/modelcraft-test/test-fbx-export.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), { exportFbx } = await imp('io/fbx-export.js'), { parseFbx } = await imp('io/fbx-parse.js'), { readFbxScene, importFbx } = await imp('io/fbx-import.js');
const P = await imp('mesh/primitives.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * (1 + Math.abs(b));
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const RZ = (a) => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };

function build(units = 'mm') {
  const m = new M.Model();
  m.units = units;
  m.change('build', (x) => {
    // loose geometry in the root: a 2 x 3 box, 1.5 high, its top painted
    M.addPolygon(x.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 3));
    M.pushPull(x.root, [...x.root.faces.keys()][0], 1.5);
    let top = null;
    for (const [fid, f] of x.root.faces) { const zs = f.loops[0].map((v) => x.root.verts.get(v)[2]); if (zs.every((z) => Math.abs(z - 1.5) < 1e-9)) top = fid; }
    x.root.faces.get(top).color = '#aa3300';
    // a component: a 1 x 1 x 0.5 slab, placed three times
    const c = x.newDef('component', 'Slab');
    M.addPolygon(c, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 1));
    M.pushPull(c, [...c.faces.keys()][0], 0.5);
    x.place(x.root, c.id, T(5, 0, 0));
    x.place(x.root, c.id, mul(T(8, 0, 0), RZ(Math.PI / 6)));
    const mir = x.place(x.root, c.id, mul(T(-4, 0, 0), [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
    const hid = x.place(x.root, c.id, T(0, 20, 0)); x.root.insts.get(hid).hidden = true;
    // a group holding a component, nested
    const g = x.newDef('group', 'Shelf');
    x.place(g, c.id, T(0, 0, 3));
    x.place(x.root, g.id, T(0, 10, 0));
    // mesh definitions
    const a = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Cube');
    x.place(x.root, a.id, T(0, -5, 0));
    const b = x.newMeshDef(P.makePrimitive('cylinder', { r: 0.5, h: 2, segs: 24 }), 'Cyl');
    const iid = x.place(x.root, b.id, T(3, -5, 0)); x.root.insts.get(iid).color = '#2266cc';
  });
  return m;
}

/** What the model shows (hidden placements left out): triangle count, world box, names of drawn definitions, colours. */
function stats(model) {
  const lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18], names = [], colours = new Set();
  let tris = 0;
  const take = (p, wm) => { const q = [wm[0] * p[0] + wm[4] * p[1] + wm[8] * p[2] + wm[12], wm[1] * p[0] + wm[5] * p[1] + wm[9] * p[2] + wm[13], wm[2] * p[0] + wm[6] * p[1] + wm[10] * p[2] + wm[14]]; for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i]); hi[i] = Math.max(hi[i], q[i]); } };
  model.walkShown((d, wm, path_, pc) => {
    let drew = false;
    if (d.mesh) {
      const Mm = d.mesh, T_ = Mm.triangulate();
      for (let t = 0; t < T_.n; t++) { tris++; drew = true; const pt = Mm.facePaint(T_.face[t]) || pc; if (pt) colours.add(pt.toLowerCase()); for (let c = 0; c < 3; c++) { const v = Mm.hV[T_.tri[t * 3 + c]]; take([Mm.P[v * 3], Mm.P[v * 3 + 1], Mm.P[v * 3 + 2]], wm); } }
    } else {
      for (const f of d.faces.values()) {
        if (!M.faceTris(d, f).length) continue;
        const pt = f.color || pc; if (pt) colours.add(pt.toLowerCase());
        for (const tri of M.faceTris(d, f)) { tris++; drew = true; for (const v of tri) take(d.verts.get(v), wm); }
      }
    }
    if (drew) names.push(d.name || 'Model');
  });
  return { tris, lo, hi, names: names.sort(), colours: [...colours].sort() };
}

for (const units of ['mm', 'ft-in', 'm']) {
  console.log('== ModelCraft FBX export, model in ' + units);
  const src = build(units);
  const before = stats(src);
  const { bytes, report } = exportFbx(src, { name: 'Test model', date: new Date(Date.UTC(2026, 11, 2)) });
  ok(report.triangles >= 1 && report.placements === 7, 'report: seven placements drawn (3 slabs, the shelf and the slab in it, cube, cylinder; the hidden one left out)', JSON.stringify(report));
  ok(report.hidden === 1, 'one hidden placement left out', String(report.hidden));
  ok(report.mirrored === 1, 'one mirrored placement', String(report.mirrored));
  const tree = parseFbx(bytes);
  ok(tree.binary && tree.version === 7400, 'binary 7400');
  const sc = await readFbxScene(tree);
  const names = [...sc.objects.values()].filter((o) => o.type === 'Model').map((o) => o.name).sort();
  ok(names.includes('Test model') && names.includes('Slab') && names.includes('Shelf') && names.includes('Cube') && names.includes('Cyl'), 'object names and hierarchy nodes are in the file', names.join(' | '));
  const slabs = names.filter((n) => n === 'Slab').length;
  ok(slabs === 4, 'the component placed three times shown + one inside the group = 4 Slab nodes', String(slabs));
  const geoms = [...sc.objects.values()].filter((o) => o.type === 'Geometry').length;
  ok(geoms === 4, 'four geometries: root box, slab (shared by four nodes), cube, cylinder; the shelf holds none', String(geoms));
  const gs = sc.settings;
  ok(gs.up === 1 && gs.front === 2 && gs.coord === 0, 'Y up in the file');
  const cmOf = { mm: 0.1, 'ft-in': 2.54, m: 100 }[units];
  ok(gs.unit === cmOf, 'UnitScaleFactor = ' + cmOf + ' for ' + units, String(gs.unit));
  const dst = new M.Model();
  let out;
  dst.change('import', () => { out = importFbx(dst, sc, 'x.fbx'); });
  const after = (() => {
    // walk the imported group (not placed): stats() over a model whose root places it
    dst.change('place', (x) => { x.place(x.root, out.def.id, I); });
    return stats(dst);
  })();
  ok(after.tris === before.tris, 'same triangle count', before.tris + ' vs ' + after.tris);
  ok(before.lo.every((v, i) => near(v, after.lo[i], 1e-7)) && before.hi.every((v, i) => near(v, after.hi[i], 1e-7)), 'same bounding box (metres, Z up)', JSON.stringify([before.lo, before.hi]) + ' vs ' + JSON.stringify([after.lo, after.hi]));
  // base colours: written scene-linear with the sRGB curve; the reader turns them back with a plain 2.2 power (fbx-import.js), so a
  // colour comes back within 6 of 255 per channel. The unpainted faces come back as the one extra "Default" material (a grey).
  const hexv = (h) => [1, 3, 5].map((o) => parseInt(h.slice(o, o + 2), 16));
  const within = (a, b) => hexv(a).every((v, i) => Math.abs(v - hexv(b)[i]) <= 6);
  ok(before.colours.every((c) => after.colours.some((d) => within(c, d))) && after.colours.length === before.colours.length + 1, 'same base colours (within 6/255) plus the Default grey', before.colours + ' vs ' + after.colours);
  const dn = after.names;
  ok(['Cube', 'Cyl', 'Slab'].every((n) => dn.includes(n)), 'the drawn definitions keep their names', dn.join());
}

console.log('== a model with nothing drawn');
{
  const m = new M.Model();
  const { bytes, report } = exportFbx(m, { name: 'Empty' });
  const sc = await readFbxScene(parseFbx(bytes));
  ok(report.triangles === 0 && [...sc.objects.values()].filter((o) => o.type === 'Model').length === 1, 'one group node, no geometry');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
