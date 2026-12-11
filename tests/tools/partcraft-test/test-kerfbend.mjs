#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-kerfbend.mjs — MW.184: Kerf bend (kerfbend.js, kerfbend-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * The numbers against cases worked by hand here, the limits and refusals, the removed volume (n x kerf x depth x width), the slot
 * rows and their stagger, the bent picture's maths, and reading a saved file.
 *   node tools/partcraft-test/test-kerfbend.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), KB = await import(DEV + 'kerfbend.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
/** A board W x H x T: sketch on the front plane (x along W), extruded T, so its end face is the top at z = T. */
const board = (W = 400, H = 100, T = 12) => {
  const part = P.newPart('Board');
  const s = S.newSketch(); S.addRect(s, [0, 0], [W, H]);
  const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
  const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: T });
  return { part, ex, vol: W * H * T };
};
const bend = (b, props = {}) => P.addFeature(b.part, 'kerfbend', { faces: [{ name: b.ex.id + '.end' }], ...props });
const run = (b, f) => { const r = K.regenerate(b.part, M); return { r, res: r.results.get(f.id), vol: r.stats?.volume }; };
/** Cut walls: the distinct x of the vertices on the floor of the saw cuts, at height z. */
const xsAt = (mesh, z) => { const out = new Set(); const Q = mesh.positions; for (let i = 0; i < Q.length; i += 3) if (near(Q[i + 2], z, 1e-4)) out.add(+Q[i].toFixed(3)); return [...out].sort((p, q) => p - q); };

section('numbers by hand: thickness 12, kerf 3, skin 1.5, radius 80, 90 degrees');
const f0 = KB.KERFBEND_DEFAULTS.kerfbend();
const n = KB.sawNumbers(f0, 12);
const per = 2 * Math.atan(3 / 21), L = (80 + 10.5 + 0.75) * Math.PI / 2;
ok(n.depth === 10.5, 'depth 10.5');
ok(near(n.perCut, per * 180 / Math.PI, 1e-12) && near(n.perCut, 16.2602047083, 1e-9), 'per cut ' + n.perCut);
ok(n.cuts === 6, 'cuts ' + n.cuts);
ok(near(n.length, L, 1e-12) && near(n.length, 143.3351648200, 1e-9), 'zone ' + n.length);
ok(near(n.spacing, L / 6, 1e-12), 'spacing ' + n.spacing);
ok(near(n.minRadius, 18 / (Math.PI / 2) - 11.25, 1e-12) && near(n.minRadius, 0.2091559027, 1e-9), 'smallest radius ' + n.minRadius);
ok(!n.error && !n.thin, 'no refusal, no warning');
ok(near(KB.sawNumbers({ ...f0, sizeBy: 'length', length: L }, 12).radius, 80, 1e-9), 'by length: the radius comes back');
const r10 = KB.sawNumbers({ ...f0, radius: 10 }, 12);
ok(!r10.error && r10.cuts === 6 && near(r10.spacing, 21.25 * Math.PI / 2 / 6, 1e-12) && !r10.thin, 'radius 10 is inside what these cuts allow (spacing 5.56 mm)');
ok(KB.sawNumbers({ ...f0, radius: 0.1 }, 12).error?.[0] === 'kerfbend.err.radius_small', 'radius 0.1: refused');
const thin = KB.sawNumbers({ ...f0, radius: 3 }, 12);
ok(!thin.error && thin.thin && thin.land < 1, 'radius 3: lands under 1 mm warned (' + thin.land?.toFixed(3) + ')');
ok(KB.sawNumbers({ ...f0, skin: 12 }, 12).error?.[0] === 'kerfbend.err.skin_thick', 'skin = thickness refused');
ok(KB.sawNumbers({ ...f0, kerf: 0 }, 12).error?.[0] === 'kerfbend.err.kerf', 'kerf 0 refused');
ok(KB.sawNumbers({ ...f0, kerf: -1 }, 12).error?.[0] === 'kerfbend.err.kerf', 'negative kerf refused');
const s2 = KB.sawNumbers({ ...f0, skin: 2 }, 12);
ok(s2.depth === 10 && s2.cuts === Math.ceil((Math.PI / 2) / (2 * Math.atan(3 / 20))) && s2.cuts === 6, 'skin 2: depth 10, cuts ' + s2.cuts);
const s5 = KB.sawNumbers({ ...f0, skin: 5 }, 12);
ok(s5.depth === 7 && s5.cuts === 4, 'skin 5: depth 7, cuts ' + s5.cuts);

section('the saw cuts on a 400 x 100 x 12 board');
{
  const b = board(); const f = bend(b, { start: 150 });
  const { r, res, vol } = run(b, f);
  ok(res.status === 'ok' && !res.warning, 'builds: ' + res.status + ' ' + (res.message || ''));
  ok(res.info.cuts === 6 && res.info.thickness === 12 && near(res.info.faceLength, 400, 1e-6) && near(res.info.start, 150, 1e-6), 'info ' + JSON.stringify({ c: res.info.cuts, t: res.info.thickness, l: res.info.faceLength, s: res.info.start }));
  ok(near(b.vol - vol, 6 * 3 * 10.5 * 100, 0.05), 'removed ' + (b.vol - vol) + ' (6 x 3 x 10.5 x 100 = 18900)');
  ok(closed(r.mesh), 'closed mesh');
  const xs = xsAt(r.mesh, 1.5);
  const want = KB.sawCenters(n).flatMap((c) => [150 + c - 1.5, 150 + c + 1.5]).map((x) => +x.toFixed(3));
  ok(xs.length === 12 && xs.every((x, i) => near(x, want[i], 2e-3)), 'floors at the skin, walls where the formula puts them: ' + xs.join(' '));
  ok(r.faces.some((q) => q.name === f.id + '.kerffloor'), 'the cut floor is named');
}
{
  const b = board(); const f = bend(b, { start: 150, skin: 5 });
  const { res, vol } = run(b, f);
  ok(res.info.cuts === 4 && near(b.vol - vol, 4 * 3 * 7 * 100, 0.05), 'skin 5: 4 cuts, shallower');
  f.flip = true; f.start = 10;
  const { r } = run(b, f);
  const xs = xsAt(r.mesh, 5);
  ok(near(Math.max(...xs), 390 - r.results.get(f.id).info.spacing / 2 + 1.5, 2e-3), 'flip measures from the other end: ' + Math.max(...xs));
}
{
  const b = board(); const f = bend(b);
  const { res } = run(b, f);
  ok(res.status === 'ok' && near(res.info.start, (400 - L) / 2, 1e-5), 'no start typed: the zone is centered (' + res.info.start + ')');
  f.across = true;
  ok(run(b, f).res.status === 'error', 'across the board the 143 mm zone does not fit in 100: refused');
  f.across = false; f.start = 300;
  ok(/does not fit/.test(run(b, f).res.message || ''), 'a zone off the end is refused in words');
  f.start = 150; f.radius = 0.1;
  const rr = run(b, f);
  ok(rr.res.status === 'error' && /below the smallest these cuts allow/.test(rr.res.message) && near(rr.vol, b.vol, 1e-6), 'radius 0.1 refused, board untouched: ' + rr.res.message);
  f.radius = 80; f.skin = 12;
  ok(/leaves nothing to cut/.test(run(b, f).res.message || ''), 'skin = thickness refused in words');
  f.skin = 1.5; f.radius = 3;
  ok(run(b, f).res.status === 'ok' && /may break/.test(run(b, f).res.warning || ''), 'thin lands warned');
}
{
  const b = board(); const f = bend(b, { start: 150 });
  const r0 = K.regenerate(b.part, M);
  b.part.features.pop();
  const pre = K.regenerate(b.part, M);
  const e = pre.edges.find((x) => x.type === 'line' && near(Math.abs(x.b[1] - x.a[1]), 100, 1e-3) && near(x.a[2], 12, 1e-3));
  b.part.features.push(f);
  f.edge = { faces: [...e.faces], at: [...e.at] }; f.radius = 20; f.bendAngle = 45; f.start = 10;
  const { res } = run(b, f);
  ok(res.status === 'ok' && near(res.info.faceLength, 100, 1e-5) && near(res.info.bend.u[1], 1, 1e-6), 'along the picked short edge: face length ' + res.info?.faceLength + ' ' + (res.message || '') + (r0 ? '' : ''));
}

section('through slots on a 3 mm sheet');
{
  const f = { ...f0, kind: 'slots', length: 60, slotLength: 30, gap: 5, rowSpacing: 6, slotKerf: 1 };
  const L0 = KB.slotLayout(f, 0, 100);
  // by hand: rows = floor((60 - 1) / 6) + 1 = 10, first at (60 - 54) / 2 = 3; pitch 35, even rows centered on 50, odd on 67.5; kept in 5..95
  ok(L0.rows.length === 10 && L0.rows[0] === 3 && L0.rows[9] === 57, 'rows ' + L0.rows.join(' '));
  const row = (j) => L0.slots.filter((s) => s[0] === j).map((s) => s[2] + '..' + s[3]).join(' ');
  ok(row(0) === '5..30 35..65 70..95', 'row 0: ' + row(0));
  ok(row(1) === '5..12.5 17.5..47.5 52.5..82.5 87.5..95' && row(2) === row(0), 'row 1 shifted half a pitch: ' + row(1));
  ok(row(3) === row(1), 'row 3 as row 1');
  const b = board(200, 100, 3); const g = bend(b, { ...f, faces: [{ name: b.ex.id + '.end' }], start: 70 });
  const { r, res, vol } = run(b, g);
  const total = L0.slots.reduce((a, s) => a + (s[3] - s[2]) * 1, 0);
  ok(res.status === 'ok' && res.info.rows === 10 && res.info.slots === L0.slots.length, 'rows and slots: ' + res.info?.rows + ' ' + res.info?.slots + ' ' + (res.message || ''));
  ok(near(b.vol - vol, total * 3, 0.05), 'through: removed ' + (b.vol - vol) + ' = ' + total * 3);
  ok(near(res.info.open, 100 * total / (60 * 100), 1e-3), 'open share ' + res.info.open);
  ok(closed(r.mesh) && !r.faces.some((q) => q.name === g.id + '.kerffloor'), 'closed, no floor');
  const Q = r.mesh.positions; let mn = 1e9, mx = -1e9;
  for (let i = 0; i < Q.length; i += 3) if (Q[i] > 1 && Q[i] < 199) { mn = Math.min(mn, Q[i + 1]); if (Q[i + 1] < 99.9) mx = Math.max(mx, Q[i + 1]); }
  ok(near(mn, 5, 1e-3) && near(mx, 95, 1e-3), 'a bridge of 5 is left at both edges: ' + mn + ' ' + mx);
  g.rowSpacing = 0.5;
  ok(/farther apart/.test(run(b, g).res.message || ''), 'rows closer than the cut width refused');
}

section('the bent picture');
{
  const B = { length: L, angle: Math.PI / 2, radius: 80 };
  const p0 = KB.wrapPoint(-5, -12, B), p1 = KB.wrapPoint(L, -(10.5 + 0.75), B), p2 = KB.wrapPoint(L, 0, B), p3 = KB.wrapPoint(L + 10, 0, B);
  ok(p0[0] === -5 && p0[1] === -12, 'before the zone nothing moves');
  ok(near(p1[0], 91.25, 1e-9) && near(p1[1], 80, 1e-9), 'the skin middle ends a quarter turn on at radius 91.25');
  ok(near(p2[0], 80, 1e-9) && near(p2[1], 80, 1e-9), 'the cut face is at the typed inside radius 80');
  ok(near(p3[0], 80, 1e-9) && near(p3[1], 90, 1e-9), 'after the zone it is carried straight on, turned 90');
  const b = board(); const f = bend(b, { start: 150 });
  const { r, res } = run(b, f);
  const before = Array.from(r.mesh.positions.slice(0, 30));
  const tri = KB.bentTriangles(r.mesh, res.info.bend);
  ok(tri.length % 9 === 0 && tri.length > r.mesh.indices.length * 3, 'split for the curve: ' + tri.length / 9 + ' triangles');
  ok(before.every((v, i) => v === r.mesh.positions[i]), 'the built mesh is not touched');
  let mz = 0; for (let i = 2; i < tri.length; i += 3) mz = Math.max(mz, tri[i]);
  ok(mz > 150, 'the far end stands up: z ' + mz.toFixed(2));
}

section('files and scripts');
{
  const b = board(); const f = bend(b, { start: 150, skin: 2 });
  const text = P.toJSON(b.part), j = JSON.parse(text);
  ok(j.version === P.VERSION && j.version >= 22, 'saved as version ' + j.version);
  const back = P.readPart(text);
  const g = back.features.find((x) => x.type === 'kerfbend');
  ok(g && g.skin === 2 && g.start === 150 && g.kind === 'saw' && g.faces[0].name === b.ex.id + '.end' && g.edge === null, 'read back');
  const bad = (patch) => { const k = JSON.parse(text); Object.assign(k.features.find((x) => x.type === 'kerfbend'), patch); try { P.readPart(JSON.stringify(k)); return false; } catch { return true; } };
  ok(bad({ kerf: 'x' }) && bad({ kind: 'laser' }) && bad({ faces: [] }) && bad({ bendAngle: 0 }) && bad({ edge: { faces: ['zz'] } }), 'tampered files are refused');
}
console.log(`\n${fail ? 'FAILED' : 'passed'}: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
