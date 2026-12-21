#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-overlap-pad-gh2.mjs — GH.2 (civilcraft#12): adding an overlapping pad must not lower an untouched part of the earlier pad
 * in the composite proposed surface. DOM-free.
 *   node bin/test-civilcraft-overlap-pad-gh2.mjs [--build dev]
 * Worked by hand on flat ground z = 100 (10 ft grid, x 0..200, y 0..160), terrains only (proposedFrom 'terrains'):
 *   Pad A (40,40)-(80,80) at 110, Pad B (70,40)-(110,80) at 106, both fill 3:1 / cut 2:1, in one terrain, A first.
 *   B's fill slope falls from 106 at x = 70 to 100 at x = 52, so (45, 60) is untouched by B: it stays 110 (the 0.14 build read 105.833333).
 *   (75, 60) is on B (laid in last): 106. The terrain's own surface and the proposed surface agree on every point of A west of x = 51.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const FG = await imp('feature-groups.js');
const { Project } = await imp('project.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

const site = (grid) => { const p = new Project(), pts = []; let n = 1; for (let x = 0; x <= 200; x += grid) for (let y = 0; y <= 160; y += grid) pts.push({ n: String(n++), x, y, z: 100, d: 'G' }); p.setPoints(pts, 'ground'); return p; };
const rect = (x0, y0, x1, y1, cw) => { const a = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; return cw ? a.reverse() : a; };
const pad = (id, name, x0, y0, x1, y1, z, cw) => ({ id, name, pts: rect(x0, y0, x1, y1, cw).map(([x, y]) => ({ x, y, z })), z, cut: 2, fill: 3 });

for (const grid of [10, 5]) for (const cw of [false, true]) {
  section('Overlapping pad B added after pad A, grid ' + grid + ', ' + (cw ? 'clockwise' : 'counter-clockwise') + ' pads');
  const p = site(grid);
  p.change('a', (s) => { s.pads.push(pad('pa', 'Pad A', 40, 40, 80, 80, 110, cw)); s.terrains = [{ id: 'tn1', name: 'T', on: true, features: [], points: [], boundary: null, holes: [], objects: [{ kind: 'pad', id: 'pa' }] }]; s.proposedFrom = 'terrains'; });
  ok(near(p.graded().surface.elevationAt(45, 60), 110, 1e-6), 'A alone: proposed surface 110 at (45, 60)');
  p.change('b', (s) => { s.pads.push(pad('pb', 'Pad B', 70, 40, 110, 80, 106, cw)); s.terrains[0].objects.push({ kind: 'pad', id: 'pb' }); });
  const T = p.terrainBuilt(p.state.terrains[0]).surface, G = p.graded().surface;
  ok(near(T.elevationAt(45, 60), 110, 1e-6), 'terrain reads 110 at (45, 60)', T.elevationAt(45, 60));
  ok(near(G.elevationAt(45, 60), 110, 1e-6), 'proposed surface reads 110 at (45, 60) with B added', G.elevationAt(45, 60));
  ok(near(G.elevationAt(75, 60), 106, 1e-6), 'proposed surface on B reads 106 at (75, 60)', G.elevationAt(75, 60));
  let worst = 0, at = null;
  for (let x = 40; x <= 51; x++) for (let y = 40; y <= 80; y++) { const d = Math.abs(G.elevationAt(x, y) - 110); if (d > worst) { worst = d; at = [x, y]; } }
  ok(worst < 1e-6, 'every point of A west of B\'s daylight reads 110 (worst error ' + worst + ')', at);
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
