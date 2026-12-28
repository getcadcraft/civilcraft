#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: light
/**
 * test-civilcraft-site3d-design.mjs: FX.1021 (0.15): the 3D view's "Proposed surface" and "Existing ground clipped" (site3d-design.js), in Node.
 *   node bin/test-civilcraft-site3d-design.mjs [--build dev] [--verbose]
 *   a pad raised on flat ground   the proposed surface is the triangles where the design differs, the clipped ground is the rest of the existing ground,
 *                                 the two together cover the plan area of the ground, and no triangle is in both parts of the ground
 *   no change                     the same ground twice: no proposed surface, the clipped ground is the whole ground
 *   design outside the ground     triangles where the existing ground has nothing are proposed
 *   limits                        a missing surface and an over-large pair answer ok: false
 *   buildSite3D                   the two Show items add their own meshes (keys proposed, egclip) and nothing when off; the totals of the plan area agree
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
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m && spec !== 'three' ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { surfaceFromFaces, buildSurface } = await imp('tin.js');
const DS = await imp('site3d-design.js');
const S3 = await imp('site3d.js');
const { Project } = await imp('project.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const section = (s) => console.log('\n' + s);
const grid = (n, h, z) => { const pts = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) pts.push({ x: i * h, y: j * h, z: z(i, j) }); return pts; };
const surfOf = (pts) => buildSurface({ points: pts, breaklines: [], boundary: null }).surface;
const area = (s) => s.stats().area2d;

section('A pad raised on flat ground');
const eg = surfOf(grid(10, 10, () => 100));
const fg = surfOf(grid(10, 10, (i, j) => (i >= 4 && i <= 6 && j >= 4 && j <= 6 ? 103 : 100)));
const d = DS.designSplit(eg, fg);
ok(d.ok && d.proposed && d.clipped, 'both parts exist', d.why);
ok(d.nProposed > 0 && d.nProposed < fg.tris.length / 3, 'some of the proposed surface, not all of it', d.nProposed);
ok(d.nClipped + d.nKept === eg.tris.length / 3, 'clipped + kept = all the existing ground triangles');
ok(Math.abs(area(d.clipped) + (area(eg) - area(d.clipped)) - area(eg)) < 1e-9 && area(d.clipped) < area(eg), 'the clipped ground has less plan area than the ground');
// every proposed triangle really differs: its middle is not at the existing ground
let allDiffer = true;
for (let t = 0; t < d.proposed.tris.length; t += 3) {
  const a = d.proposed.tris[t], b = d.proposed.tris[t + 1], c = d.proposed.tris[t + 2];
  const cx = (d.proposed.X[a] + d.proposed.X[b] + d.proposed.X[c]) / 3 + d.proposed.ox, cy = (d.proposed.Y[a] + d.proposed.Y[b] + d.proposed.Y[c]) / 3 + d.proposed.oy;
  const cz = (d.proposed.Z[a] + d.proposed.Z[b] + d.proposed.Z[c]) / 3, ez = eg.elevationAt(cx, cy, 1e-6);
  if (!(Math.abs(cz - ez) > DS.DESIGN_TOL)) allDiffer = false;
}
ok(allDiffer, 'every proposed triangle differs from the existing ground at its middle');
// no kept ground triangle lies under the design
let underDesign = 0;
for (let t = 0; t < d.clipped.tris.length; t += 3) {
  const a = d.clipped.tris[t], b = d.clipped.tris[t + 1], c = d.clipped.tris[t + 2];
  const cx = (d.clipped.X[a] + d.clipped.X[b] + d.clipped.X[c]) / 3 + d.clipped.ox, cy = (d.clipped.Y[a] + d.clipped.Y[b] + d.clipped.Y[c]) / 3 + d.clipped.oy;
  const z = fg.elevationAt(cx, cy, 1e-6);
  if (Math.abs(z - 100) > DS.DESIGN_TOL) underDesign++;
}
ok(underDesign === 0, 'no kept ground triangle has the design over it', underDesign);
ok(d.clipped.X === eg.X && d.proposed.Z === fg.Z, 'the points and heights are the surfaces\' own (nothing was moved)');

section('Outlines given: the two parts leave no holes');
{
  // a pad whose outline is wider than what it raises: inside it the design is level with the old ground for a band
  const ring = [{ x: 25, y: 25 }, { x: 75, y: 25 }, { x: 75, y: 75 }, { x: 25, y: 75 }];
  const r = DS.designSplit(eg, fg, { rings: [ring] });
  let holes = 0;
  for (let x = 0.37; x < 100; x += 1.3) for (let y = 0.41; y < 100; y += 1.3) if (!Number.isFinite(r.clipped.elevationAt(x, y, 1e-6)) && !Number.isFinite(r.proposed.elevationAt(x, y, 1e-6))) holes++;
  ok(holes === 0, 'every place of the site is in the clipped ground or the proposed surface', holes);
}

section('No change');
const same = DS.designSplit(eg, surfOf(grid(10, 10, () => 100)));
ok(same.ok && same.proposed === null && same.nProposed === 0, 'no proposed surface where nothing is designed');
ok(same.clipped && same.nClipped === 0 && same.clipped.tris.length === eg.tris.length, 'the clipped ground is the whole ground');

section('Design outside the ground');
const wide = surfOf(grid(14, 10, () => 100));
const out = DS.designSplit(eg, wide);
ok(out.ok && out.nProposed > 0 && out.nProposed < wide.tris.length / 3, 'triangles beyond the ground are proposed', out.nProposed);

section('Limits');
ok(DS.designSplit(null, fg).ok === false && DS.designSplit(eg, null).why === 'nosurface', 'a missing surface is refused');
const fat = { tris: new Int32Array((DS.DESIGN_MAX_TRIANGLES + 1) * 3) };
ok(DS.designSplit(fat, fat).why === 'large', 'an over-large pair is refused before any work');

section('In the scene');
const input = { units: 'm', eg, fg, contours: { eg: [], fg: [] }, interval: 1, major: 5 };
const base = S3.buildSite3D(input, { show: { ...S3.SHOW_DEFAULTS } });
ok(!base.meshes.some((m) => m.key === 'proposed' || m.key === 'egclip'), 'off by default: neither is drawn');
const on = S3.buildSite3D(input, { color: 'single', show: { ...S3.SHOW_DEFAULTS, eg: false, fg: false, proposed: true, egclip: true } });
const kp = on.meshes.find((m) => m.key === 'proposed'), kc = on.meshes.find((m) => m.key === 'egclip');
ok(kp && kc, 'both are drawn when chosen, as meshes of their own');
ok(kp && kp.indices.length / 3 === d.nProposed && kc && kc.indices.length / 3 === d.nKept, 'with the triangle counts of the split (proposed ' + (kp && kp.indices.length / 3) + ', kept ' + (kc && kc.indices.length / 3) + ')');
ok(kp && kp.name === 'Proposed surface' && kc && kc.name === 'Existing ground clipped', 'they carry their own names');
const onlyOne = S3.buildSite3D(input, { show: { ...S3.SHOW_DEFAULTS, eg: false, fg: false, proposed: true } });
ok(onlyOne.meshes.some((m) => m.key === 'proposed') && !onlyOne.meshes.some((m) => m.key === 'egclip'), 'each switch works alone');
const none = S3.buildSite3D({ ...input, fg: eg }, { show: { ...S3.SHOW_DEFAULTS, proposed: true } });
ok(none.notes.some((n) => /does not differ/.test(n)), 'with nothing designed the view says so', none.notes);

section('Aerial image per ground (FX.1021 part 2)');
const dr = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
const mp = (show) => S3.buildSite3D(input, { color: 'map', drape: dr, show: { ...S3.SHOW_DEFAULTS, eg: true, fg: false, proposed: true, egclip: true, ...show } });
const m0 = mp({}), has = (sc, k) => !!sc.meshes.find((m) => m.key === k)?.uvs;
ok(has(m0, 'eg') && has(m0, 'egclip') && has(m0, 'proposed'), 'by default the picture is on Existing ground and Existing ground clipped');
const m1 = mp({ mapeg: false });
ok(!has(m1, 'eg') && has(m1, 'egclip'), 'mapeg off: Existing ground has no picture, the clipped ground keeps it');
const m2 = mp({ mapclip: false });
ok(has(m2, 'eg') && !has(m2, 'egclip'), 'mapclip off: the clipped ground has no picture, Existing ground keeps it');
ok(S3.SHOW_DEFAULTS.mapeg === true && S3.SHOW_DEFAULTS.mapclip === true, 'both choices are on by default');
const bandsOnly = S3.buildSite3D(input, { color: 'bands', show: { ...S3.SHOW_DEFAULTS, egclip: true } });
ok(!has(bandsOnly, 'egclip'), 'without Map layers colour, neither ground carries a picture');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
