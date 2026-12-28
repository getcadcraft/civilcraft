#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-12da.mjs: CivilCraft MW.1324: the design written as a 12da archive (out-12da.js) and read back by the
 * small reader here. DOM-free, in Node.
 *
 *   node bin/test-civilcraft-12da.mjs [--build dev|x.y] [--verbose]
 *
 * A project with a surface of more than 200 triangles, an alignment with a profile and two breaklines: the same counts,
 * the same first and last triangle and the same level at three stations to 1 mm; names with spaces and quotes; numbers
 * with a decimal point; a project in feet written in metres; heights that are missing written as null.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const { read12da, levelAt } = await import(pathToFileURL(path.join(REPO, 'tools/civilcraft-test/read-12da.mjs')).href);
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const OUT = await mod('out-12da.js');
const PJ = await mod('project.js');
const { writeDxf } = await mod('dxf.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

/** A made-up site: a grid of ground points, an alignment with a curve and a profile with a vertical curve, two breaklines. */
function site(units = 'm') {
  const p = new PJ.Project();
  if (units !== p.state.units) p.change('units', (s) => { s.units = units; });
  const pts = [];
  let n = 1;
  for (let x = 0; x <= 240; x += 20) for (let y = 0; y <= 200; y += 20) pts.push({ n: String(n++), x: 500000 + x, y: 4000000 + y, z: 100 + x * 0.01 + Math.sin(y / 30), d: 'GRD' });
  p.setPoints(pts, 'site');
  p.change('design', (s) => {
    s.surface.breaklines = [
      { id: 'b1', name: 'Top of "bank" west', pts: [{ x: 500010, y: 4000010, z: 101 }, { x: 500010, y: 4000150, z: 102 }] },
      { id: 'b2', name: 'Ditch', pts: [{ x: 500200, y: 4000020, z: 99 }, { x: 500210, y: 4000100, z: 99.5 }, { x: 500220, y: 4000180, z: 99 }] },
    ];
    s.alignments = [{ id: 'a1', name: 'Haul road', start: 1000, pis: [{ x: 500020, y: 4000030 }, { x: 500120, y: 4000160, r: 60 }, { x: 500230, y: 4000060 }],
      pvis: [{ sta: 1000, z: 101 }, { sta: 1120, z: 106, L: 60 }, { sta: 1250, z: 102 }] }];
  });
  return p;
}

{
  const ALL = { surfaces: true, alignments: true, breaklines: true, points: true };
  const p = site('m'), eg = p.eg().surface, al = p.alignment(p.state.alignments[0]), prof = p.designProfile(p.state.alignments[0]);
  ok(al.ok && prof.ok && prof.curves.length === 1, 'the made-up alignment and profile are good');
  const data = OUT.collectMachine(p, ALL);
  const r = OUT.write12da(data), back = read12da(r.text);
  const faces = eg.toFaces();
  ok(faces.faces.length >= 200, 'a surface of ' + faces.faces.length + ' triangles');
  const tin = back.tins[0];
  ok(back.tins.length === 1 && tin.model === 'Surfaces' && tin.points.length === faces.pts.length && tin.triangles.length === faces.faces.length, 'one TIN with the same counts');
  for (const k of [0, faces.faces.length - 1]) {
    ok(tin.triangles[k].every((v, j) => { const a = tin.points[v - 1], b = faces.pts[faces.faces[k][j]]; return Math.abs(a[0] - b.x) < 6e-5 && Math.abs(a[1] - b.y) < 6e-5 && Math.abs(a[2] - b.z) < 6e-5; }), (k ? 'last' : 'first') + ' triangle is the same');
  }
  const road = back.strings.find((s) => s.name === 'Haul road');
  ok(road && road.type === '3d' && road.model === 'Alignments' && Number(road.chainage) === 1000, 'the alignment: a 3d string with its chainage');
  for (const sta of [1037.3, 1118.7, al.end - 11.1]) {
    const z = levelAt(road, sta), want = prof.elevationAt(sta);
    ok(Math.abs(z - want) <= 0.001, `level at ${sta.toFixed(1)}: ${z} vs ${want}`);
  }
  const bl = back.strings.filter((s) => s.model === 'Breaklines');
  ok(bl.length === 2 && bl[0].name === "Top of 'bank' west" && bl[1].data.length === 3 && bl.every((s) => s.colour), 'two breaklines, names kept (quotes made safe), with colors');
  const pn = back.strings.find((s) => s.model === 'Points');
  ok(pn.type === '4d' && pn.data.length === p.points.length && pn.data[0][3] === '1 GRD', 'points as a point string with names');
  ok(!/\d,\d/.test(r.text) && r.counts.tins === 1 && r.counts.alignments === 1 && r.counts.breaklines === 2 && r.counts.points === p.points.length, 'decimal points; the counts');
  const none = OUT.collectMachine(p, { points: true });
  ok(!none.surfaces.length && !none.alignments.length && !none.breaklines.length && none.points.length === 1, 'only what is ticked');
  // feet are written in metres, chainage too; a missing height is null
  const ft = site('ft');
  const fd = OUT.collectMachine(ft, ALL);
  fd.points[0].pts[0].z = null;
  const fb = read12da(OUT.write12da(fd).text), fr = fb.strings.find((s) => s.name === 'Haul road');
  ok(Math.abs(Number(fr.chainage) - 1000 * OUT.FT_TO_M) < 6e-5 && Math.abs(fr.data[0][0] - 500020 * OUT.FT_TO_M) < 6e-5 && fb.strings.find((s) => s.model === 'Points').data[0][2] === null, 'feet → metres; null height');
  const dxf = writeDxf({ units: 'm', layers: [], entities: OUT.machineDxfEntities(data) });
  ok(dxf.report.counts.face3d === faces.faces.length && dxf.report.counts.poly3d === 3 && dxf.report.counts.point === p.points.length, 'the same choice as DXF: ' + JSON.stringify(dxf.report.counts));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
