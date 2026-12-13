#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: node
/** test-skew-joints-fx1100.mjs: FX.1100 end plates and shear tabs at the corners of a twelve-sided ring beam (joints not square to the column).
 *   node tools/detailcraft-test/test-skew-joints-fx1100.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Model, starterState } = await load('model.js'), { build } = await load('build.js'), C = await load('connections.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

for (const rotDeg of [0, 15, 45]) {
  const m = new Model(starterState());
  const R = 6000, n = 12, H = 3000, pts = [];
  for (let i = 0; i < n; i++) { const a = (i * 30 + 15) * Math.PI / 180; pts.push([Math.round(R * Math.cos(a)), Math.round(R * Math.sin(a))]); }
  const cols = pts.map((p) => m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [p[0], p[1], 0], end: [p[0], p[1], H], rotation: rotDeg })));
  const beams = pts.map((p, i) => { const q = pts[(i + 1) % n]; return m.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE240', material: 'S235', start: [p[0], p[1], H], end: [q[0], q[1], H] })); });
  const joints = C.findJoints(m.state);
  ok(joints.length === 24, `rot ${rotDeg}: 24 ring joints found (${joints.length}); faces ${[...new Set(joints.map((j) => j.face))]}`);
  for (const type of ['endplate', 'sheartab']) {
    const ids = m.change('j', (tx) => joints.map((j) => tx.addConnection({ type, beam: j.beam, end: j.end, column: j.column })));
    const b = build(m.state);
    const bad = [];
    for (const id of ids) { const r = b.connections?.get?.(id) || (b.results && b.results[id]); void r; }
    const probs = (b.problems || []).filter((p) => p.hard);
    ok(probs.length === 0, `rot ${rotDeg}: ${type} on all 24 joints builds with no hard error (${probs.length} ${JSON.stringify(probs[0] || '').slice(0, 160)})`);
    const plates = Object.keys(b).length;
    void plates;
    if (type === 'endplate') {
      const plates = b.parts.filter((q) => /endplate|End plate/i.test(q.role || '') || (q.profileName || '').startsWith('PL'));
      ok(plates.length >= 24, `rot ${rotDeg}: ${plates.length} end plates made`);
      const cut = b.parts.filter((q) => q.type === 'beam' && q.endCuts && (q.endCuts.start || q.endCuts.end));
      ok(cut.length === (rotDeg === 0 ? 8 : 12), `rot ${rotDeg}: ${cut.length} ring beams cut on the plate plane`);
    }
    m.change('x', (tx) => tx.removeConnections(ids));
  }
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
