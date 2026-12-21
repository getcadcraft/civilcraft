#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: node
/**
 * test-heal-exact.mjs — 0.16 MW.1187 lane 2: Heal on the exact faces and curves of an opened STEP file (partcraft heal-exact.js).
 * Writes the fixtures the browser test opens (fixtures/mw1187-loose-box.step: the six faces of a 100 mm box as loose faces about 0.02 mm
 * apart; fixtures/mw1187-curves.step: four lines that miss by 0.01 mm, one reversed), then runs the routine on them.
 *   node tools/partcraft-test/test-heal-exact.mjs         ends with "N passed, M failed"
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as N from '../../lib/nurbs/index.js';
import * as HEN from '../../public_html/assets/apps/partcraft/dev/heal-engines.js';
import * as P from '../../public_html/assets/apps/partcraft/dev/part.js';
import * as MI from '../../public_html/assets/apps/partcraft/dev/meshimport.js';
import * as HE from '../../public_html/assets/apps/partcraft/dev/heal-exact.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), FX = path.join(HERE, 'fixtures');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };

const p = (i, j, k) => [100 * i, 100 * j, 100 * k];
const quads = [[p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)], [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)], [p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)], [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)], [p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)]];
const inset = (c4) => { const m = c4.reduce((a, x) => a.map((v, i) => v + x[i] / 4), [0, 0, 0]); return c4.map((x) => x.map((v, i) => v + (Math.abs(m[i] - v) > 1e-9 ? Math.sign(m[i] - v) * 0.01 : 0))); };
let doc = N.doc.newDoc();
for (const q of quads) doc = N.doc.add(doc, 'surface', N.construct.planarPatch(inset(q)), { name: 'face' }).doc;
const boxText = N.step.writeStep(doc, { name: 'loose-box' });
fs.mkdirSync(FX, { recursive: true });
fs.writeFileSync(path.join(FX, 'mw1187-loose-box.step'), boxText);
const L = [[[0, 0, 0], [100, 0, 0]], [[100.01, 0, 0], [100, 100, 0]], [[100, 100.01, 0], [0, 100, 0]], [[0, 0.01, 0], [0, 100.01, 0]]];
let cd = N.doc.newDoc();
for (const [a, b] of L) cd = N.doc.add(cd, 'curve', N.curve.polyline([a, b]), { name: 'curve' }).doc;
const curveText = N.step.writeStep(cd, { name: 'loose-curves' });
fs.writeFileSync(path.join(FX, 'mw1187-curves.step'), curveText);

ok(/ISO-10303-21;/.test(boxText) && !/MANIFOLD_SOLID_BREP/.test(boxText), 'the fixture holds loose faces, no solid');
const h = await HE.healable(boxText);
ok(h && h.faces === 6 && h.solids === 0, 'six loose faces found', JSON.stringify(h));
const a = await HE.healStepFaces(boxText, { join: 0.05 });
ok(a.ok && a.closed && a.report.sewn > 0 && a.report.freeAfter === 0, 'join 0.05: closed', JSON.stringify(a.report || a));
ok(a.closed && Math.abs(a.report.volumeAfter - 1e6) / 1e6 < 1e-3, 'volume is the box\'s');
ok(a.closed && a.positions.length > 0 && a.indices.length % 3 === 0, 'a mesh of the healed solid');
const b = await HE.healStepFaces(boxText, { join: 0.001 });
ok(b.ok && !b.closed && b.freeEdges.length > 0 && b.report.sewn === 0, 'join 0.001: the faces stay open, free edges listed');
ok(HE.healLines(b.report).some((l) => l.key === 'app.heal.exact.line.open') && HE.healLines(a.report).some((l) => l.key === 'app.heal.exact.line.closed'), 'report lines');
const big = await HE.healStepFaces(boxText, { join: 5 });
ok(!big.ok && big.code === 'join', 'over the limit: refused with a code');
const c = await HE.healStepCurves(curveText, { join: 0.05 });
ok(c.ok && c.loops === 1 && c.report.joined === 4 && c.report.reversed === 1, 'curves: one closed loop, joined 4, reversed 1', JSON.stringify(c.report || c));
ok(c.curves && c.curves.length === 1, 'the outline is one closed curve of our own');
const d = await HE.healStepCurves(curveText, { join: 0.0001 });
ok(d.ok && d.loops === 0 && d.open.length > 0, 'too small a distance: open, the gap is reported');
ok(HEN.healers().length === 1 && HEN.healers()[0].id === 'own' && HEN.usable().length === 1, 'the registry holds one healer, own: no Engine choice shows');
HEN.addHealer({ id: 'x', label: 'X', available: () => false, heal: async () => ({}) });
ok(HEN.healers().length === 2 && HEN.usable().length === 1, 'a second healer that is not available is listed but not usable');
HEN.addHealer({ id: 'x', label: 'X', available: () => true, heal: async () => ({}) });
ok(HEN.usable().length === 2 && HEN.healerById('x').label === 'X', 'once it is available the choice would show');
{   // the report is kept with the import step, saved and read back (numbers only)
  const part = P.newPart('x');
  const fixed = MI.sealedMesh({ positions: Float64Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), indices: Uint32Array.from([0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2]) });
  P.addFeature(part, 'import', { file: 'a.step', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report, healExact: { ...a.report, junk: 'x' } });
  const back = P.readPart(P.toJSON(part)), f = (back.part || back).features[0];
  ok(f.healExact && f.healExact.sewn === a.report.sewn && f.healExact.joinDist === 0.05 && f.healExact.junk === undefined && Array.isArray(f.healExact.freeEdges) === false, 'the Heal report is kept with the import step through save and read');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
