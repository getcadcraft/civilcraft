#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mesh-solid.mjs — Mesh to solid (MW.941, dev/mesh-solid.js): recognition on meshes of known parts (boxes with holes, bosses,
 * rounds, turned; free-form; open), the STEP kind, the script rebuilt, PLY reading, and the CLI.  node tools/partcraft-test/test-mesh-solid.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { wavyBlock, blob } from './mesh-solid-fixtures.mjs';
import { bentTube } from '../nurbs/scan-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL('lang/en.json', DEV), 'utf8')) });
const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();
const P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), N = await import(DEV + 'nurbs/index.js');
const SC = await import(DEV + 'script.js'), X = await import(DEV + 'export.js'), MI = await import(DEV + 'meshimport.js');
const { meshToSolid, reportText } = await import(DEV + 'mesh-solid.js');
const { openKernels } = await import('../partcraft-cli/kernels.mjs');
const exact = await (await openKernels(DEV, path.join(REPO, 'public_html/assets/vendor'))).open('exact');

let pass = 0, failed = 0;
const ok = (c, msg) => { if (c) pass++; else { failed++; console.log('FAIL', msg); } };
const meshOf = (part) => { const r = K.regenerate(part, M); return { positions: Float64Array.from(r.mesh.positions), indices: Uint32Array.from(r.mesh.indices) }; };
const cyl = (p, o, n, d, h, op, at = [0, 0]) => P.addFeature(p, 'shape', { kind: 'cylinder', diameter: d, height: h, op, reverse: false, plane: { kind: 'fixed', o, n }, at });
const block = (rule, extra) => { const p = P.newPart('Block'); P.addFeature(p, 'shape', { kind: 'box', length: 60, width: 40, height: 20 }); if (rule) P.addFeature(p, 'fillet', { r: 3, edgeRule: rule }); extra?.(p); return meshOf(p); };
const holes = (p) => { cyl(p, [0, 20, 0], [0, 1, 0], 8, 20, 'cut', [-15, 0]); cyl(p, [0, 20, 0], [0, 1, 0], 8, 20, 'cut', [15, 5]); };
const turned = (m, ax, ay) => { const Q = m.positions.slice(); for (let i = 0; i < Q.length; i += 3) { let [x, y, z] = [Q[i], Q[i + 1], Q[i + 2]], c = Math.cos(ax), s = Math.sin(ax); [y, z] = [y * c - z * s, y * s + z * c]; c = Math.cos(ay); s = Math.sin(ay); [x, z] = [x * c + z * s, -x * s + z * c]; Q.set([x + 7, y + 3, z - 2], i); } return { positions: Q, indices: m.indices }; };
const run = (mesh, name) => meshToSolid(mesh, { N, P, K, M, partToScript: SC.partToScript, t: I.t, name,
  step: async (p) => { const text = await exact.step(p); return { ok: !!text, text }; }, faceted: (m, nm) => X.stepFaceted(m, nm).text });

/** Features read: the script rebuilds to the mesh's volume within 0.1 percent and the STEP is exact. */
async function features(label, mesh, want) {
  const r = await run(mesh, label);
  ok(r.kind === 'features', `${label}: features read (${r.kind} ${r.why})`);
  if (r.kind !== 'features') return r;
  const f = r.features;
  ok(f.holes.length === want.holes && f.bosses.length === (want.bosses || 0) && (f.rounds?.edges || 0) === (want.rounds || 0), `${label}: ${f.holes.length} holes, ${f.bosses.length} bosses, ${f.rounds?.edges || 0} rounds`);
  const back = K.regenerate(SC.scriptToPart(r.script).part, M);
  ok(Math.abs(back.stats.volume - r.mesh.volume) / r.mesh.volume <= 0.001, `${label}: script rebuilds to ${back.stats.volume.toFixed(1)} of ${r.mesh.volume.toFixed(1)}`);
  const n = (r.step.match(/CYLINDRICAL_SURFACE/g) || []).length;
  ok(r.stepKind === 'exact' && n >= want.holes + (want.rounds || 0), `${label}: STEP ${r.stepKind} with ${n} cylindrical surfaces`);
  ok(reportText(r, I.t).every((s) => !s.includes('meshsolid.')), `${label}: every report line has words`);
  return r;
}

/** The same mesh with its triangles in another order (seeded): what is read must not depend on it. */
const shuffled = (m, seed) => { const t = Array.from({ length: m.indices.length / 3 }, (_, i) => i); let a = seed; for (let i = t.length - 1; i > 0; i--) { a = (a * 1664525 + 1013904223) >>> 0; const j = Math.floor(a / 4294967296 * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return { positions: Float64Array.from(Float32Array.from(m.positions)), indices: Uint32Array.from(t.flatMap((k) => [m.indices[k * 3], m.indices[k * 3 + 1], m.indices[k * 3 + 2]])) }; };
for (const seed of [3, 11, 29, 57]) await features('12 rounds, order ' + seed, shuffled(block('sharp', holes), seed), { holes: 2, rounds: 12 });
{ // ball corners on a finely made rounded box: the script's mitered corners are allowed for, and said
  const { roundedBox } = await import('../nurbs/scan-fixtures.mjs'), r = await run(roundedBox(40, 30, 20, 4, 18, 0), 'fine');
  ok(r.kind === 'features' && r.features.rounds.edges === 12 && r.rebuilt.ballDiff <= 0.001, 'ball corners: ' + r.kind + ' ' + r.why + ' ' + JSON.stringify(r.rebuilt));
}
await features('plain', block(null), { holes: 0 });
const two = await features('two holes', block(null, holes), { holes: 2 });
ok(two.features?.holes.every((h) => Math.abs(h.d - 8) < 0.05 && h.through), 'two holes: diameter 8, through');
const all = await features('holes and 12 rounds', block('sharp', holes), { holes: 2, rounds: 12 });
ok(Math.abs((all.features?.rounds.r || 0) - 3) < 0.05 && /shape Box1[\s\S]*fillet Round1[\s\S]*shape Hole1/.test(all.script), 'rounds: radius 3; the script is a box, rounds, holes');
await features('holes and upright rounds', block('vertical', holes), { holes: 2, rounds: 4 });
await features('turned', turned(block('vertical', holes), 0.35, 0.6), { holes: 2, rounds: 4 });
const bb = await features('blind holes and a boss', block(null, (p) => { cyl(p, [0, 20, 0], [0, 1, 0], 10, 6, 'add', [-10, 0]); cyl(p, [0, 20, 0], [0, 1, 0], 8, 12, 'cut', [15, 0]); cyl(p, [30, 0, 0], [1, 0, 0], 6, 10, 'cut', [0, 10]); }), { holes: 2, bosses: 1 });
ok(bb.features?.holes.some((h) => !h.through && Math.abs(h.depth - 12) < 0.05), 'blind hole 12 deep');

for (const [label, mesh] of [['wavy', wavyBlock()], ['blob', blob()]]) {
  const r = await run(mesh, label);
  ok(r.kind === 'import' && r.ok && !!r.step, `${label}: one body with a STEP (${r.kind} ${r.why} ${r.stepKind})`);
  ok((r.script.match(/^import /gm) || []).length === 1 && /^# One import line/m.test(r.script), `${label}: the script is one import line and says so`);
  const back = SC.scriptToPart(r.script, { readFile: () => r.step }).part;
  ok(back.features.length === 1 && back.features[0].type === 'import', `${label}: the script reads`);
}
// a fitted (not faceted) STEP is Z up like the app's other STEP files: the part's up (y) is the file's z
{
  const bend = bentTube(30, 5, Math.PI / 2, { caps: true, legs: 40 }), r = await run(bend, 'bend');
  const range = (p, k) => { let a = Infinity, b = -Infinity; for (let i = k; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return [a, b]; };
  ok(r.stepKind === 'fitted', 'bend: a fitted STEP (' + r.stepKind + ')');
  if (r.stepKind === 'fitted') {
    const R = await import(DEV + 'step/read.js'), back = MI.meshFromStep(R.readStep(new TextEncoder().encode(r.step))).positions;
    ok(range(back, 2).every((v, i) => Math.abs(v - range(bend.positions, 1)[i]) < 0.2), 'bend: file z is the part y: ' + range(back, 2) + ' / ' + range(bend.positions, 1));
  }
}
const open = blob(); open.indices = open.indices.slice(0, open.indices.length - 30);
const o = await run(open, 'open');
ok(o.kind === 'import' && o.why === 'open' && !o.features, 'an open mesh is not turned into features');

// PLY, text and binary, and the command line
const m = block('sharp', holes);
const header = (format) => `ply\nformat ${format} 1.0\nelement vertex ${m.positions.length / 3}\nproperty float x\nproperty float y\nproperty float z\nelement face ${m.indices.length / 3}\nproperty list uchar int vertex_indices\nend_header\n`;
const zUp = []; for (let i = 0; i < m.positions.length; i += 3) zUp.push([m.positions[i], -m.positions[i + 2], m.positions[i + 1]]);
let text = header('ascii'); for (const v of zUp) text += v.join(' ') + '\n'; for (let i = 0; i < m.indices.length; i += 3) text += `3 ${m.indices[i]} ${m.indices[i + 1]} ${m.indices[i + 2]}\n`;
const bin = Buffer.alloc(zUp.length * 12 + m.indices.length / 3 * 13);
zUp.forEach((v, i) => v.forEach((c, k) => bin.writeFloatLE(c, i * 12 + k * 4)));
for (let i = 0, at = zUp.length * 12; i < m.indices.length; i += 3, at += 13) { bin.writeUInt8(3, at); for (let k = 0; k < 3; k++) bin.writeInt32LE(m.indices[i + k], at + 1 + k * 4); }
for (const [label, bytes] of [['text', Buffer.from(text)], ['binary', Buffer.concat([Buffer.from(header('binary_little_endian')), bin])]]) {
  const r = await MI.readMeshFile(new Uint8Array(bytes), 'a.ply');
  ok(r.format === 'ply' && r.indices.length === m.indices.length && r.positions.length === m.positions.length, `PLY ${label}: read`);
}
let bad = null; try { await MI.readMeshFile(new Uint8Array(Buffer.from(header('binary_little_endian'))), 'a.ply'); } catch (e) { bad = e.code; }
ok(bad === 'mesh.err.ply_bad', 'PLY cut short: said so');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesh-solid-'));
try {
  fs.writeFileSync(path.join(dir, 'in.ply'), text);
  const out = execFileSync('node', [path.join(REPO, 'tools/partcraft-cli/partcraft.mjs'), 'mesh-to-solid', 'in.ply', '--step', 'out.step', '--script', 'out.pcscript', '--report'], { cwd: dir, encoding: 'utf8' });
  ok(/Round, radius 3 mm, on edges: 12\./.test(out) && /wrote out\.step/.test(out), 'CLI: report and files');
  ok(/CYLINDRICAL_SURFACE/.test(fs.readFileSync(path.join(dir, 'out.step'), 'utf8')) && /shape Hole2/.test(fs.readFileSync(path.join(dir, 'out.pcscript'), 'utf8')), 'CLI: STEP and script');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

console.log(`${pass} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
