#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-geom-heal.mjs — 0.16 MW.1086: geom-heal.js on made meshes, each checked with checkBody before and after. Also writes the STL
 * fixtures of the browser run (fixtures/gh-*.stl). Cases: a cube with a small free tetrahedron; a cube with one piece inside out;
 * a cube with a cavity (stays a cavity); a plate with a row of slivers; a mesh that must be refused; loose = 0 keeps the piece.
 *   node tools/partcraft-test/test-geom-heal.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const G = await import(DEV + 'geom-check.js');
const H = await import(DEV + 'geom-heal.js');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

function box(x0, y0, z0, x1, y1, z1, inward = false) {
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const f = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return f.map((t) => (inward ? [t[0], t[2], t[1]] : t).map((i) => c[i]));
}
function tetra(x, y, z, s) {
  const a = [x, y, z], b = [x + s, y, z], c = [x, y + s, z], d = [x, y, z + s];
  return [[a, c, b], [a, b, d], [b, c, d], [a, d, c]];
}
const mesh = (tris) => { const P = new Float64Array(tris.length * 9), I = new Uint32Array(tris.length * 3); tris.forEach((t, i) => t.forEach((p, k) => { P.set(p, i * 9 + k * 3); I[i * 3 + k] = i * 3 + k; })); return { positions: P, indices: I }; };
const kinds = (r) => Object.fromEntries(r.faults.map((f) => [f.kind, f.count]));
const stl = (tris) => { const b = Buffer.alloc(84 + 50 * tris.length); b.write('gh fixture', 0); b.writeUInt32LE(tris.length, 80); tris.forEach((t, i) => { const o = 84 + 50 * i; for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) b.writeFloatLE(t[j][a], o + 12 + 12 * j + 4 * a); }); return b; };
const FX = path.join(HERE, 'fixtures');
fs.mkdirSync(FX, { recursive: true });
const save = (n, tris) => fs.writeFileSync(path.join(FX, n), stl(tris));

// 1. cube with a small free tetrahedron 5 mm away
{
  const tris = [...box(0, 0, 0, 40, 40, 40), ...tetra(45, 0, 0, 1)];
  const m = mesh(tris), b = G.checkBody(m);
  ok(kinds(b).loose === 1, 'tetra: check lists a loose piece ' + JSON.stringify(kinds(b)));
  const h = H.healMesh(m, {});
  ok(h.ok && h.report.looseRemoved === 1, 'tetra: one loose piece removed');
  const a = G.checkBody({ positions: h.positions, indices: h.indices });
  ok(a.closed && !a.faults.length, 'tetra: no faults after ' + JSON.stringify(kinds(a)));
  ok(rel(a.volume, 64000) < 1e-3, 'tetra: volume 64000 (' + a.volume + ')');
  ok(h.report.removedShare < 0.001, 'tetra: share named ' + h.report.removedShare);
  const k = H.healMesh(m, { loose: 0 });
  ok(k.ok && k.report.looseRemoved === 0 && G.checkBody({ positions: k.positions, indices: k.indices }).faults.some((f) => f.kind === 'loose'), 'tetra: loose = 0 keeps it');
  save('gh-loose.stl', tris);
}
// 2. one piece inside out (a second cube standing apart, wound inward)
{
  const tris = [...box(0, 0, 0, 40, 40, 40), ...box(60, 0, 0, 100, 40, 40, true)];
  const m = mesh(tris), b = G.checkBody(m);
  ok(kinds(b).inverted === 1, 'inside out: check lists it ' + JSON.stringify(kinds(b)));
  const h = H.healMesh(m, { loose: 0 });
  const a = h.ok && G.checkBody({ positions: h.positions, indices: h.indices });
  ok(h.ok && h.report.flipped === 1 && a.closed && !a.faults.some((f) => f.kind !== 'loose') && rel(a.volume, 128000) < 1e-3, 'inside out: turned, volume 128000 (' + (a && a.volume) + ')');
}
// 3. cavity stays a cavity
{
  const tris = [...box(0, 0, 0, 40, 40, 40), ...box(15, 15, 15, 25, 25, 25, true), ...tetra(45, 0, 0, 1)];
  const m = mesh(tris), b = G.checkBody(m);
  ok(!kinds(b).inverted, 'cavity: the check does not call it inside out ' + JSON.stringify(kinds(b)));
  const h = H.healMesh(m, {});
  const a = h.ok && G.checkBody({ positions: h.positions, indices: h.indices });
  ok(h.ok && h.report.flipped === 0 && h.report.looseRemoved === 1, 'cavity: not turned, tetra removed');
  ok(a.closed && !a.faults.length && rel(a.volume, 64000 - 1000) < 1e-3, 'cavity: volume 63000 (' + (a && a.volume) + ')');
  save('gh-cavity.stl', tris);
  // a cube inside a cube with a cavity piece AND an inside-out piece standing apart: the browser fixture
  save('gh-both.stl', [...box(0, 0, 0, 40, 40, 40), ...box(15, 15, 15, 25, 25, 25, true), ...tetra(45, 0, 0, 1), ...box(60, 0, 0, 70, 10, 10, true)]);
  const h2 = H.healMesh(mesh([...box(0, 0, 0, 40, 40, 40), ...box(15, 15, 15, 25, 25, 25, true), ...tetra(45, 0, 0, 1), ...box(60, 0, 0, 70, 10, 10, true)]), {});
  ok(h2.ok && h2.report.flipped === 1 && h2.report.looseRemoved === 1, 'both: one turned, one removed (' + JSON.stringify(h2.report) + ')');
}
// 3b. a solid inside a solid (a cavity wound outward, as an opened file leaves it): stays loose in the check; Heal turns it into a hollow
{
  const tris = [...box(0, 0, 0, 40, 40, 40), ...box(15, 15, 15, 25, 25, 25), ...tetra(45, 0, 0, 1)];
  const m = mesh(tris), b = G.checkBody(m);
  ok(kinds(b).loose === 2, 'nested solid: listed as loose pieces (the tetra and the inner cube) ' + JSON.stringify(kinds(b)));
  const h = H.healMesh(m, {});
  const a = h.ok && G.checkBody({ positions: h.positions, indices: h.indices });
  ok(h.ok && h.report.flipped === 1 && h.report.looseRemoved === 1, 'nested solid: 1 piece turned, 1 loose piece removed');
  ok(a.closed && !a.faults.length && rel(a.volume, 63000) < 1e-3, 'nested solid: no faults, volume 40³ − 10³ (' + (a && a.volume) + ')');
  save('gh-wrong.stl', tris);   // the opened file: the inner cube wound the wrong way for a cavity, the crumb
  const k = H.healMesh(m, { flip: false });
  ok(k.ok && k.report.flipped === 0, 'flip off leaves it');
}
// 4. a plate with a row of slivers: the bottom diagonal is split by two points close to its ends
{
  const base = box(0, 0, 0, 10, 10, 2);
  const c = (x, y, z) => [x, y, z];
  const A = c(0, 0, 0), B = c(10, 0, 0), C = c(10, 10, 0), D = c(0, 10, 0);
  const m1 = c(0.001, 0.001, 0), m2 = c(9.998, 9.998, 0);
  const bottom = [[A, D, m1], [m1, D, m2], [m2, D, C], [A, m1, B], [m1, m2, B], [m2, C, B]];
  const all = [...base.slice(2), ...bottom];
  const m = mesh(all), b = G.checkBody(m, { minSize: 0.5 });
  ok(b.closed && (kinds(b).sliver || 0) >= 4, 'plate: closed, slivers listed ' + JSON.stringify(kinds(b)));
  const h = H.healMesh(m, { sliver: 0.5, loose: 0 });
  if (!h.ok) console.log('   refused:', h.why);
  const a = h.ok && G.checkBody({ positions: h.positions, indices: h.indices }, { minSize: 0.5 });
  ok(h.ok && a.closed, 'plate: closed after heal');
  ok(h.ok && !(kinds(a).sliver > 0) && h.report.slivers >= 4 && rel(a.volume, 200) < 1e-3, 'plate: no slivers, volume 200 (' + (a && a.volume) + ' ' + JSON.stringify(a && kinds(a)) + ' ' + (h.ok && h.report.slivers) + ')');
}
// 5. refused: an open box (a side missing) that cannot be closed; and more than half the volume removed
{
  const open = box(0, 0, 0, 10, 10, 10).filter((_, i) => i < 8);
  const m = mesh(open), before = Float64Array.from(m.positions);
  const h = H.healMesh(m, {});
  ok(!h.ok && h.why === 'open', 'open mesh refused: ' + h.why);
  ok(before.every((v, i) => v === m.positions[i]), 'input untouched');
  const two = mesh([...box(0, 0, 0, 10, 10, 10), ...box(20, 0, 0, 29, 10, 10), ...box(40, 0, 0, 49, 10, 10)]);
  const g = H.healMesh(two, { loose: 0.9 });
  ok(!g.ok && g.why === 'half', 'more than half removed refused: ' + g.why);
  ok(!H.healMesh({ positions: new Float64Array(0), indices: new Uint32Array(0) }, {}).ok, 'empty refused');
}
// 6. (0.16 MW.1141) a joining distance typed: a box whose corner copies sit 0.02 mm apart (the seam of two halves)
{
  const seam = (gap) => {
    const tris = box(0, 0, 0, 40, 40, 40).map((t, i) => t.map((p) => (i % 2 ? [p[0] + (p[0] > 20 ? gap : 0), p[1], p[2]] : p)));
    return tris;
  };
  const tris = seam(0.02), m = mesh(tris), b = G.checkBody(m);
  ok(!b.closed && b.faults.some((f) => f.kind === 'open'), 'seam: Not closed, with open edges ' + JSON.stringify(kinds(b)));
  const auto = H.healMesh(m, {}), nul = H.healMesh(m, { join: null }), und = H.healMesh(m, { join: undefined });
  const sig = (h) => h.ok ? JSON.stringify([h.report, Array.from(h.positions), Array.from(h.indices)]) : 'refused:' + h.why;
  ok(sig(auto) === sig(nul) && sig(nul) === sig(und), 'Automatic: absent, null and undefined are the same repair');
  console.log('     today (Automatic) on the seam body: ' + (auto.ok ? 'ok, closed=' + auto.closed + ', report ' + JSON.stringify(auto.report) : 'refused: ' + auto.why));
  ok(!auto.report || auto.report.joined === undefined, 'Automatic: no join lines in the report');
  const h = H.healMesh(m, { join: 0.05 });
  const a = h.ok && G.checkBody({ positions: h.positions, indices: h.indices });
  ok(h.ok && a.closed && !a.faults.length, '0.05 typed: closed, no faults ' + (h.ok ? JSON.stringify(kinds(a)) : h.why));
  ok(h.ok && h.report.holesFilled === 0 && h.report.holesLeft === 0, '0.05 typed: no opening filled with new faces');
  ok(h.ok && h.report.joined > 0 && h.report.joinDist === 0.05, '0.05 typed: points joined ' + (h.ok && h.report.joined) + ' within ' + (h.ok && h.report.joinDist));
  ok(h.ok && Math.abs(a.volume - 64000) <= 0.05 * 9600, '0.05 typed: volume within the distance of the box (' + (a && a.volume) + ')');
  ok(h.ok && H.healLines(h.report).some((l) => l.key === 'app.heal.line.joined' && l.vars.n === h.report.joined && l.vars.d === 0.05), '0.05 typed: the report has the joined line');
  const s = H.healMesh(m, { join: 0.001 });
  console.log('     0.001 typed: ' + (s.ok ? 'ok ' + JSON.stringify(s.report) : 'refused ' + s.why));
  ok(sig({ ...s, report: { ...(s.report || {}), joined: undefined, joinDist: undefined } }) === sig({ ...auto, report: { ...(auto.report || {}) } }) || !s.ok === !auto.ok, '0.001 typed: the seam is not joined by the distance (as Automatic)');
  ok(!s.ok || !(s.report.joined > 0), '0.001 typed: nothing joined by the distance');
  // the limit: one hundredth of the largest size (40.02 → 0.4002)
  ok(Math.abs(H.joinLimit(m.positions) - 0.4002) < 1e-9, 'limit is one hundredth of the largest size (40.02 mm: 0.4002)');
  const big = H.healMesh(m, { join: 0.5 });
  ok(!big.ok && big.why === 'join' && Math.abs(big.limit - 0.4002) < 1e-9, '0.5 typed: refused naming the limit ' + big.why + ' ' + big.limit);
  ok(H.healMesh(m, { join: 0.4 }).why !== 'join', 'the limit itself is allowed');
  ok(!H.healMesh(m, { join: -1 }).ok && !H.healMesh(m, { join: 0 }).ok, 'zero or negative refused');
  // the rule about taking away more than half still holds with a typed distance
  const two = mesh([...box(0, 0, 0, 10, 10, 10), ...box(20, 0, 0, 29, 10, 10), ...box(40, 0, 0, 49, 10, 10)]);
  const g = H.healMesh(two, { loose: 0.9, join: 0.1 });
  ok(!g.ok && g.why === 'half', 'more than half removed still refused with join typed: ' + g.why);
  save('gh-seam.stl', seam(0.02));
}
// 7. (0.16 MW.1141) a closed box with one corner split into an edge 0.02 mm long: Join collapses it, the two thin faces on it are dropped
{
  const c = [[0, 0, 0], [40, 0, 0], [40, 40, 0], [0, 40, 0], [0, 0, 40], [40, 0, 40], [40, 40, 40], [0, 40, 40]];
  const a6 = [40, 40, 40], b6 = [39.98, 40, 40], P_ = (i) => c[i];
  const T = [[P_(0), P_(3), P_(2)], [P_(0), P_(2), P_(1)], [P_(4), P_(5), b6], [P_(4), b6, P_(7)], [P_(0), P_(1), P_(5)], [P_(0), P_(5), P_(4)], [P_(1), P_(2), a6], [P_(1), a6, P_(5)], [P_(2), P_(3), P_(7)], [P_(2), P_(7), b6], [P_(3), P_(0), P_(4)], [P_(3), P_(4), P_(7)], [P_(2), b6, a6], [P_(5), a6, b6]];
  const m = mesh(T), b = G.checkBody(m);
  ok(b.closed && !b.faults.some((f) => f.kind === 'open' || f.kind === 'nonmanifold' || f.kind === 'flipped'), 'split corner: a closed body ' + JSON.stringify(kinds(b)));
  const auto = H.healMesh(m, {}), j = H.healMesh(m, { join: 0.05 });
  ok(auto.ok && auto.indices.length / 3 === 14, 'split corner: Automatic keeps its 14 triangles (' + (auto.ok && auto.indices.length / 3) + ')');
  ok(j.ok && j.indices.length / 3 === 12 && j.report.joined === 1, 'split corner: join 0.05 → 12 triangles, 1 point joined (' + (j.ok && j.indices.length / 3) + ', ' + (j.ok && j.report.joined) + ')');
  ok(j.ok && !G.checkBody({ positions: j.positions, indices: j.indices }).faults.length && rel(G.checkBody({ positions: j.positions, indices: j.indices }).volume, 64000) < 1e-3, 'split corner: no faults, no sliver left, volume 64000');
  save('gh-split.stl', T);
  save('gh-splitloose.stl', [...T, ...tetra(45, 0, 0, 1)]);   // the browser fixture: the split corner and a crumb, so Heal is offered
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
