#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-krn.mjs — 0.12 KRN.1 phase 3 (session krn-phase3b): the Exact Solids add-on in PartCraft's real page, headless Chromium on
 * /lab/partcraft. The add-on is off when the page first opens (the shipped default): nothing of the kernel is fetched and the part is
 * the mesh kernel's. It is then switched on the way a person's choice is kept (localStorage cc-addons:partcraft) and the page reopened.
 *
 *   the K.1 parts (krn-parts.mjs: sketches and features, opened through the app's own openText) — stats.volume against the closed
 *     form (1e-9 on the nurbs engine, 1e-7 on smlib), the engine, exact or not, the face names, the face table's types with radius and
 *     axis, edges, no fallback; the smlib WebAssembly is fetched by the first fillet and not before (the network log)
 *   a sketch dimension changed in the panel: a sketch on a named face and a fillet on a named edge follow it
 *   a part the exact kernel does not build (a draft) falls back whole to the mesh kernel, said on the feature and in the status line
 *   Export › STEP of three parts: written from the kernel's solid, read back by lib/step and (when tools/partcraft-test/venv has
 *     cadquery-ocp) by native OpenCascade as a test-only oracle: one valid solid, the volume
 *   Simulation and Manufacture: the existing suites' own run(h) (browser-simulation.mjs, browser-manufacture.mjs) with the add-on on
 *   Surfaces: Union through the contract, Fillet several edges (three at a corner) by smlib, back as exact named faces
 *   --perf: the rebuild of a 10 × 10 hole plate and of a 30-feature part, add-on on and off (five rebuilds each, the median)
 *
 *   PC_EXACT=0 node tools/partcraft-test/browser-krn.mjs [--state <file>] [--out <dir>] [--perf] [--only <part key>] [--skip-suites]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { PARTS, REFUSED, P, holes100, thirty, dimensioned, mergedRef, variableFillet } = await import('./krn-parts.mjs');
const { readStep } = await import(pathToFileURL(path.join(REPO, 'lib/step/read.js')).href);
const S = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/sketch.js')).href);
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PERF = process.argv.includes('--perf'), ONLY = arg('--only'), SKIP_SUITES = process.argv.includes('--skip-suites');
const PY = path.join(HERE, 'venv/bin/python');
const OCP = `
import sys, json
from OCP.STEPControl import STEPControl_Reader
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.TopAbs import TopAbs_SOLID, TopAbs_FACE
from OCP.TopExp import TopExp_Explorer
r = STEPControl_Reader(); r.ReadFile(sys.argv[1]); r.TransferRoots(); s = r.OneShape()
def count(t):
    e = TopExp_Explorer(s, t); n = 0
    while e.More(): n += 1; e.Next()
    return n
g = GProp_GProps(); BRepGProp.VolumeProperties_s(s, g)
print(json.dumps({'valid': bool(BRepCheck_Analyzer(s).IsValid()), 'solids': count(TopAbs_SOLID), 'faces': count(TopAbs_FACE), 'volume': g.Mass()}))
`;
const haveOcp = () => fs.existsSync(PY) && spawnSync(PY, ['-c', 'import OCP'], { encoding: 'utf8' }).status === 0;
const ocp = (file) => JSON.parse(spawnSync(PY, ['-c', OCP, file], { encoding: 'utf8' }).stdout.trim().split('\n').pop());

const args = cliArgs();
if (!process.argv.includes('--out')) args.out = path.join(REPO, 'tmp/shots/partcraft-krn');
fs.mkdirSync(args.out, { recursive: true });
const h = await startHarness({ ...args, exact: false });
const { page, ctx, ok, pc, built } = h;
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const reqs = [];
ctx.on('request', (r) => reqs.push(r.url()));
const fetched = (re) => reqs.filter((u) => re.test(u)).map((u) => u.split('/').slice(-2).join('/').replace(/\?.*$/, ''));
const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
const openPart = async (part, name = 'K') => { await pc(([t, n]) => window.partcraft.openText(t, n + '.partcraft.json'), [P.toJSON(part), name]); await built(); };
const regen = () => pc(() => {
  const g = window.partcraft.regen;
  return { krn: g.krn || null, resumed: g.resumed, stats: g.stats, named: !!g.named, exact: !!g.exact, faces: (g.faces || []).map((f) => ({ name: f.name, aka: f.aka || null, type: f.type, r: f.r, R: f.R, k: f.k, n: f.n, axis: f.axis, c: f.c, area: f.area })),
    edges: (g.edges || []).map((e) => ({ key: e.key, type: e.type, len: e.len })), tris: g.mesh ? g.mesh.indices.length / 3 : 0, triFace: g.mesh && g.mesh.triFace ? !Array.from(g.mesh.triFace).includes(-1) : false, segs: g.mesh && g.mesh.edgeSegs ? g.mesh.edgeSegs.length / 6 : 0,
    results: [...g.results].map(([id, x]) => ({ id, status: x.status, message: x.message || '', warning: x.warning || '' })), chip: document.querySelector('[data-krn]')?.dataset.krn || '', chipText: document.querySelector('[data-kernel], .pc-chip[data-krn]')?.textContent || '', status: document.querySelector('[data-status]').textContent };
});
const table = [];
const fmtE = (x) => (x === null || x === undefined ? '—' : x === 0 ? '0' : x.toExponential(2));

// ------------------------------------------------------------------ a part that names its kernel (--only kernel-line)
async function kernelLine() {
  console.log('\n== the kernel a script names');
  await setAddon(false); reqs.length = 0; await h.open();
  const script = (kernel) => `pcscript 1\nkernel ${kernel}\npart "Kernel plate"\n  resolution 256\n\nsketch Sketch1\n  on top\n  point p1 0, 0\n  point p2 80, 0\n  point p3 80, 50\n  point p4 0, 50\n  line l1 p1 p2\n  line l2 p2 p3\n  line l3 p3 p4\n  line l4 p4 p1\n  point c 20, 25\n  circle h c 3\n\nextrude Extrude1\n  sketch Sketch1\n  depth = 10\n`;
  const want = (80 * 50 - Math.PI * 9) * 10;
  const state = () => pc(() => { const w = window.partcraft, g = w.regen, c = document.querySelector('[data-kernel]'); return { named: w.part.kernel || null, on: !!window.ccExactSolids?.on, krn: g?.krn ? g.krn.engine + (g.krn.fallback ? ' FALLBACK' : '') : null, volume: g?.stats?.volume, chip: c.textContent, kind: c.dataset.krn || '', status: document.querySelector('[data-status]').textContent, undo: w.undoDepth }; });
  const openScript = async (kernel, until) => {
    await page.click('#pc-tab-params'); await page.waitForTimeout(300);
    await page.setInputFiles('input[data-script-file]', { name: 'plate.pcscript', mimeType: 'text/plain', buffer: Buffer.from(script(kernel)) });
    await page.waitForFunction(([k, e]) => { const w = window.partcraft; return w.part.kernel === k && !!w.regen?.stats && (e ? !!w.regen.krn : !w.regen.krn); }, [kernel, until], { timeout: 60000 }).catch(() => {});
    await built(); await page.waitForTimeout(700);
    return state();
  };
  let a = await openScript('exact', true);
  console.log('  ' + JSON.stringify(a));
  ok(a.named === 'exact' && a.on && a.krn === 'nurbs' && a.kind === 'nurbs', `kernel exact: the Exact Solids add-on was off, is switched on, and builds the part (${a.krn}, chip "${a.chip}")`);
  ok(/Exact Solids/.test(a.status), 'the status line says so: ' + a.status);
  ok(rel(a.volume, want) < 1e-9, `exact volume ${a.volume} against ${want}`);
  await page.screenshot({ path: path.join(args.out, 'kernel-exact.png') });
  const b = await openScript('mesh', false);
  console.log('  ' + JSON.stringify(b));
  ok(b.named === 'mesh' && b.on && b.krn === null && b.kind === '' && b.chip === 'Mesh kernel', `kernel mesh: the same part on the default kernel, the add-on still on (chip "${b.chip}")`);
  ok(rel(b.volume, want) < 1e-4, `mesh volume ${b.volume} agrees to 4 digits (${fmtE(rel(b.volume, want))})`);
  await page.screenshot({ path: path.join(args.out, 'kernel-mesh.png') });
  // the menu changes the part's own line, one undo step
  await page.click('[data-kernel]');
  await page.getByRole('menuitem', { name: /Exact Solids/ }).or(page.locator('li, button', { hasText: /^\s*Exact Solids\s*$/ })).first().click();
  await page.waitForFunction(() => !!window.partcraft.regen?.krn, null, { timeout: 30000 }).catch(() => {});
  const c = await state();
  ok(c.named === 'exact' && c.krn === 'nurbs' && c.undo === b.undo + 1, `the kernel menu changes the part's line and rebuilds (${c.named}, ${c.krn}, undo ${b.undo} → ${c.undo})`);
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.partcraft.part.kernel === 'mesh' && !window.partcraft.regen?.krn, null, { timeout: 30000 }).catch(() => {});
  const d = await state();
  ok(d.named === 'mesh' && d.krn === null && d.chip === 'Mesh kernel' && d.kind === '', 'Undo takes the choice back: ' + d.named + ', chip ' + d.chip);
  // switched off by hand, it is not switched on again by the same part
  await openScript('exact', true);
  await pc(() => window.ccAddons.loader ? window.ccAddons.loader.setEnabled('exact-solids', false) : window.ccAddons.setEnabled('exact-solids', false));
  await page.waitForTimeout(1500);
  const e = await state();
  ok(e.named === 'exact' && !e.on && e.krn === null && e.chip === 'Mesh kernel', `the add-on switched off by hand stays off; the chip says the mesh kernel builds (${e.chip})`);
  // Python: cadcraft.part.kernel
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), python: true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await page.waitForSelector('.pyp-ta', { state: 'attached', timeout: 60000 });
  await openScript('exact', true);
  await pc(() => { const ta = document.querySelector('.pyp-ta'); ta.value = 'import cadcraft\nprint("was", cadcraft.part.kernel())\ncadcraft.part.kernel("mesh")\nprint("now", cadcraft.part.kernel())\n'; ta.dispatchEvent(new Event('input')); document.querySelector('.pyp-con').textContent = ''; [...document.querySelectorAll('.pyp-bar .pyp-b')].find((x) => x.textContent.trim() === 'Run').click(); });
  await page.waitForFunction(() => /Done in|Traceback|Error/.test(document.querySelector('.pyp-con').textContent), null, { timeout: 90000 }).catch(() => {});
  await built(); await page.waitForTimeout(700);
  const out = await pc(() => document.querySelector('.pyp-con').textContent), f = await state();
  ok(/was exact/.test(out) && /now mesh/.test(out) && f.named === 'mesh' && f.krn === null, `Python cadcraft.part.kernel: ${out.replace(/\n/g, ' | ').slice(0, 200)}`);
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete p.on.python; localStorage.setItem(k, JSON.stringify(p)); });
  const errs = h.problems.filter((x) => !/exact-solids\/help\/help\.js/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ').slice(0, 600) : ''));
}
if (ONLY === 'kernel-line') {
  try { await kernelLine(); } catch (err) { await h.failed(err); }
  await setAddon(false).catch(() => {});
  await h.finish();
  process.exit(process.exitCode || 0);
}

try {
  // ------------------------------------------------------------------ off: the shipped default
  console.log('\n== the add-on is off (the default): nothing of the kernel is loaded');
  await setAddon(false); reqs.length = 0; await h.open();
  ok(!(await pc(() => !!window.ccExactSolids)), 'off: window.ccExactSolids is not set');
  const plate = PARTS.find((x) => x.key === 'plate');
  await openPart(plate.make().part);
  let g = await regen();
  ok(!g.krn && g.named && rel(g.stats.volume, plate.volume) > 1e-6, `off: the plate is the mesh kernel's (volume ${g.stats.volume}, ${fmtE(rel(g.stats.volume, plate.volume))} from the closed form: facets)`);
  const exactFiles = /\/dev\/kernel(-smlib)?\/(?!index\.js|engine-mesh\.js)|krn-worker|krn-build|krn-tools|vendor\/smlib|addons\/exact-solids\/(main|surfaces)/;
  ok(!fetched(exactFiles).length, 'off: no file of the exact engines or the add-on\'s code was fetched: ' + (fetched(exactFiles).join(', ') || 'none'));
  const listed = await pc(() => (window.ccAddons.list().find((a) => a.id === 'exact-solids') || {}).state);
  ok(listed === 'off', 'off: Exact Solids is in the add-on list, off (' + listed + ')');

  // ------------------------------------------------------------------ on
  console.log('\n== switched on: the K.1 parts on the kernel contract');
  await setAddon(true); reqs.length = 0; await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'on: the add-on is active');
  ok(!fetched(/vendor\/smlib/).length, 'on, page loaded: the smlib WebAssembly is not fetched');
  let smlibSeen = false;
  for (const p of PARTS) {
    if (ONLY && p.key !== ONLY) continue;
    const made = p.make();
    const t0 = Date.now();
    await openPart(made.part, p.key);
    const ms = Date.now() - t0;
    g = await regen();
    const fb = g.krn && g.krn.fallback, v = g.stats ? g.stats.volume : NaN, err = rel(v, p.volume);
    const wasm = fetched(/vendor\/smlib\/.*\.wasm/).length > 0;
    if (p.engine === 'nurbs' && !smlibSeen) ok(!wasm, `${p.key}: the smlib WebAssembly is still not fetched`);   // (once a fillet has fetched it, it stays: the nurbs parts further down the list say nothing about it)
    else if (!smlibSeen && wasm) { smlibSeen = true; ok(true, `${p.key}: the first fillet / shell fetched the smlib engine (${[...new Set(fetched(/vendor\/smlib/))].join(', ')})`); }
    table.push({ part: p.key, expected: p.volume, measured: v, rel: err, engine: g.krn ? g.krn.engine : 'mesh (add-on did not answer)', method: g.krn ? g.krn.method : '', by: g.krn && g.krn.measure ? g.krn.measure.by : '', ms, build: g.krn ? Math.round(g.krn.ms.build + g.krn.ms.tables) : null, faces: g.faces.length, edges: g.edges.length, tris: g.tris, fallback: fb ? fb.why : '' });
    ok(!!g.krn && !fb && g.krn.engine === p.engine, `${p.key}: built on the ${p.engine} engine, no fallback` + (fb ? ` — FELL BACK: ${fb.why} (${g.status.slice(0, 200)})` : g.krn ? ` (${g.krn.method}${g.krn.why ? ', ' + g.krn.why : ''})` : ' — no krn'));
    ok(err <= p.tol, `${p.key}: volume ${v} against ${p.volume}: ${fmtE(err)} (gate ${p.tol})`);
    ok(g.results.every((x) => x.status === 'ok'), `${p.key}: every feature built` + (g.results.every((x) => x.status === 'ok') ? '' : ': ' + JSON.stringify(g.results.filter((x) => x.status !== 'ok'))));
    ok(g.named && !g.exact && g.triFace && g.segs > 0 || (p.key === 'ball' && g.triFace), `${p.key}: the mesh kernel's result shape (named faces, every triangle on a face, ${g.segs} edge segments, ${g.tris} triangles)`);
    const names = g.faces.map((f) => f.name), has = (n) => names.includes(n), ids = made.ids || {};
    const face = (n) => g.faces.find((f) => f.name === n), near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
    const par = (a, b) => Math.abs(Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) - 1) < 1e-9;
    if (p.key === 'plate') {
      const b = ids.b, walls = g.faces.filter((f) => /^f\d+\.wall:p\d+$/.test(f.name));
      ok(has(b.top) && has(b.bottom) && [0, 1, 2, 3].every((i) => has(b.side(i))) && walls.length === 4, `plate: the faces are named as the mesh kernel names them (${names.join(', ')})`);
      ok(g.faces.filter((f) => f.type === 'plane').length === 6 && walls.every((f) => f.type === 'cylinder' && near(f.r, 4) && par(f.axis.d, face(b.top).n)), 'plate: 6 planes and 4 cylinders of radius 4 whose axes are square to the top face');
      ok(g.edges.filter((e) => e.type === 'circle').length === 8 && g.edges.filter((e) => e.type === 'line').length === 12 && near(g.edges.find((e) => e.type === 'circle').len, 8 * Math.PI), 'plate: 12 lines and 8 circles of length 8π in the edge table');
      ok(near(walls[0].area, 2 * Math.PI * 4 * 10) && near(face(b.top).area, 6000 - 4 * Math.PI * 16), 'plate: the face areas are closed forms (a wall 80π, the top 6000 − 64π)');
    }
    if (p.key === 'bracket') ok(has(`${ids.up.id}.end`) && has(`${ids.hole.id}.wall:${ids.hs.points[0]}`) && face(`${ids.hole.id}.wall:${ids.hs.points[0]}`).type === 'cylinder' && near(face(`${ids.hole.id}.wall:${ids.hs.points[0]}`).r, 5), `bracket: the boss's top (${ids.up.id}.end) and the cross hole's wall (a cylinder r 5) are named`);
    if (p.key === 'flush-pocket') ok(has(`${ids.cut.id}.start`) || has(`${ids.cut.id}.end`), `flush-pocket: the pocket's floor is named after the cut (${names.filter((n) => n.startsWith(ids.cut.id)).join(', ')})`);
    if (p.key === 'shaft') ok(g.faces.filter((f) => f.type === 'cylinder').map((f) => +f.r.toFixed(9)).sort().join() === '10,20' && has(`${ids.sh.id}.side:${ids.ss.circle}`), 'shaft: cylinders of radius 10 and 20, the shaft named <extrude>.side:<circle>');
    if (p.key === 'tee') ok(g.faces.filter((f) => f.type === 'cylinder').length >= 2 && g.edges.some((e) => e.type === 'curve'), `tee: cylinders meeting in curves that are not circles (${g.edges.filter((e) => e.type === 'curve').length} ellipse arcs)`);
    if (p.key === 'countersunk') {
      const cs = face(`${ids.h1.id}.csink:${ids.s1.points[0]}`), cb = face(`${ids.h2.id}.cbore:${ids.s2.points[0]}`), fl = face(`${ids.h2.id}.cfloor:${ids.s2.points[0]}`);
      ok(cs && cs.type === 'cone' && near(cs.k, 1) && cb && cb.type === 'cylinder' && near(cb.r, 5.5) && fl && fl.type === 'plane', 'countersunk: .csink is a cone (tan of the half angle 1), .cbore a cylinder r 5.5, .cfloor a plane');
    }
    if (p.key === 'patterned') ok([1, 2, 3].every((i) => has(`${ids.h1.id}.wall:${ids.s1.points[0]}@${ids.lp.id}#${i}`)), `patterned: the copies are named <hole>.wall:<point>@<pattern>#<i>`);
    if (p.key === 'ball') ok(g.faces.length === 1 && g.faces[0].type === 'sphere' && near(g.faces[0].r, 10), 'ball: one sphere of radius 10');
    if (p.key === 'fillet-1') { const f = face(`${ids.fil.id}.blend:0`); ok(f && f.type === 'cylinder' && near(f.r, 5, 1e-9), `fillet-1: ${ids.fil.id}.blend:0 is a cylinder of radius ${f && f.r}`); }
    if (p.key === 'fillet-top4') ok([0, 1, 2, 3].every((i) => { const f = face(`${ids.fil.id}.blend:${i}`); return f && f.type === 'cylinder' && near(f.r, 5, 1e-9); }), 'fillet-top4: .blend:0 … .blend:3, four cylinders of radius 5');
    if (p.key === 'corner-3') { const c = face(`${ids.fil.id}.corner:0`); ok(c && c.type === 'sphere' && near(c.r, 5, 1e-9) && [0, 1, 2].every((i) => has(`${ids.fil.id}.blend:${i}`)), `corner-3: three rounds and ${ids.fil.id}.corner:0, a sphere of radius 5`); }
    if (p.key === 'boss-fillet') { const f = face(`${ids.fil.id}.blend:0`); ok(f && f.type === 'torus' && near(f.R, 12, 1e-9) && near(f.r, 2, 1e-9), `boss-fillet: the round is a torus R ${f && f.R} r ${f && f.r}`); }
    // ---- phase 3c
    const planes = (re) => g.faces.filter((f) => re.test(f.name) && f.type === 'plane');
    if (p.key === 'shell-filleted') ok((g.krn.notes || []).some((x) => x.note === 'shell_reseamed'), `shell-filleted: built on a Top-plane part; the rebuild's notes say the shell was made on the solid built again with clear seams (${JSON.stringify(g.krn.notes || [])})`);
    if (p.key === 'tapered') ok(g.faces.length === 6 && g.faces.every((f) => f.type === 'plane') && planes(/\.side:/).length === 4 && planes(/\.side:/).every((f) => Math.abs(Math.abs(f.n[1]) - Math.sin(5 * Math.PI / 180)) < 1e-12), 'tapered: four flat sides leaning 5° (their normals rise by sin 5°), two caps');
    if (p.key === 'tapered-round') ok(g.faces.filter((f) => f.type === 'cone').length === 2 && g.faces.filter((f) => f.type === 'cone').every((f) => near(f.k, Math.tan(5 * Math.PI / 180), 1e-12)), 'tapered-round: the two sides are cones of half angle 5°');
    if (p.key === 'revolve-part') ok(has(`${ids.rev.id}.start`) && has(`${ids.rev.id}.end`) && g.faces.filter((f) => f.type === 'cylinder').map((f) => +f.r.toFixed(9)).sort().join() === '10,20' && g.edges.filter((e) => e.type === 'circle' && near(e.len, 10 * Math.PI / 2) || near(e.len, 20 * Math.PI / 2)).length === 4, 'revolve-part: flat start and end caps, cylinders r 10 and r 20, four quarter-circle edges');
    if (p.key === 'up-to') { const e = face(`${ids.ex.id}.end`); ok(e && e.type === 'plane' && Math.abs(e.n[0]) > 0.1 && g.edges.some((x) => x.type === 'curve'), `up-to: the slanted face it stops at is ${ids.ex.id}.end (a plane, normal ${e && e.n.map((x) => +x.toFixed(4))}); it meets the boss in an ellipse`); }
    if (p.key === 'up-to-next') ok(has(`${ids.ex.id}.side:${ids.c.made.id}`) && has(`${ids.ex.id}.start`), 'up-to-next: the boss stands on the slot floor (its side and its start cap are named)');
    if (p.key === 'chamfer-two' || p.key === 'chamfer-angle') { const b = face(`${ids.ch.id}.bevel:0`); ok(b && b.type === 'plane' && g.faces.length === 7, `${p.key}: ${ids.ch.id}.bevel:0 is a plane; 7 faces (no wedge face is left)`); }
    if (p.key === 'mirrored-body') ok(names.some((n) => n.endsWith(`@${ids.mi.id}#m`) && /\.wall:/.test(n)) && g.faces.some((f) => f.aka && f.aka.some((a) => a.endsWith(`@${ids.mi.id}#m`))), 'mirrored-body: the copy\'s faces are named <face>@<mirror>#m; the faces that merged across the mirror plane answer to both names');
    if (p.key === 'patterned-body') ok([1, 2].every((i) => names.some((n) => n.endsWith(`@${ids.lp.id}#${i}`) && /\.wall:/.test(n))) && g.stats.bodies === 3, 'patterned-body (0.13): the copies\' holes are named <hole>.wall:<point>@<pattern>#<i>; three bodies (the copies are new bodies, as on the reference kernel)');
    if (p.key === 'draft') ok([0, 1, 2, 3].every((i) => { const f = face(`${ids.dr.id}.draft:${i}`); return f && f.type === 'plane'; }) && g.faces.length === 6, 'draft: the drafted faces are planes named <draft>.draft:0 … 3');
    if (p.key === 'sweep') { const sides = g.faces.filter((f) => f.name === `${ids.sw.id}.side:${ids.pr.made.id}`); ok(sides.length === 3 && sides.filter((f) => f.type === 'cylinder').length === 2 && sides.filter((f) => f.type === 'torus' && near(f.R, 10, 1e-8) && near(f.r, 3, 1e-8)).length === 1 && has(`${ids.sw.id}.start`) && has(`${ids.sw.id}.end`), 'sweep: two cylinders and a torus (R 10, r 3), each named after the profile\'s circle; start and end caps'); }
    if (p.key === 'sweep-offset') { const bb = g.stats.bbox; ok(Math.abs(bb.min[0] + 1) < 1e-6 && Math.abs(bb.min[1]) < 1e-6 && Math.abs(bb.max[2] - 2) < 1e-6 && Math.abs(bb.min[2] + 4) < 1e-6 && Math.abs(bb.max[0] - 30) < 1e-6, `sweep-offset: the solid is where the sketch is (its box starts at x −1, y 0, z −4 … 2 and ends at x 30: ${JSON.stringify(bb.min.map((x) => +x.toFixed(6)))} … ${JSON.stringify(bb.max.map((x) => +x.toFixed(6)))})`); }
    if (p.key === 'loft') ok(planes(new RegExp('^' + ids.lf.id + '\\.side:l')).length === 4 && has(`${ids.lf.id}.start`) && has(`${ids.lf.id}.end`), 'loft: four flat sides named after the first section\'s lines, start, end');
    if (p.key === 'loft-round') ok(g.faces.some((f) => f.type === 'cone' && near(f.k, 0.25, 1e-9)), 'loft-round: the side is a cone (tan of the half angle 5 / 20)');
    if (p.key === 'shell') ok(has(`${ids.b.bottom}~${ids.sh.id}`) && [0, 1, 2, 3].every((i) => has(`${ids.b.side(i)}~${ids.sh.id}`)) && has(ids.b.top), `shell: the inner faces are <face>~<shell>, the rim keeps the opened face's name`);
  }

  // ------------------------------------------------------------------ a dimension changes; references by name stay
  if (!ONLY) {
    console.log('\n== a sketch dimension changes: the sketch on a named face and the fillet on a named edge follow');
    const d = await dimensioned();
    await openPart(d.part, 'Dimensioned');
    g = await regen();
    ok(g.krn && !g.krn.fallback && rel(g.stats.volume, d.volume(100)) < 1e-7, `width 100: ${g.stats.volume} against ${d.volume(100)} (${fmtE(rel(g.stats.volume, d.volume(100)))}), ${g.krn && g.krn.engine}`);
    await page.click(`.pc-tree [data-id="${d.ids.ex.id}"]`);
    const w = page.locator('.pc-right .pc-dimrow').first().locator('input');
    await w.fill('120'); await w.press('Enter');
    await built();
    g = await regen();
    ok(g.results.every((x) => x.status === 'ok') && g.krn && !g.krn.fallback, 'width 120: every feature still builds on the exact kernel (the boss\'s sketch found its face, the fillet its edge)' + (g.krn && g.krn.fallback ? ' — fell back: ' + g.krn.fallback.why : ''));
    ok(rel(g.stats.volume, d.volume(120)) < 1e-7, `width 120: ${g.stats.volume} against ${d.volume(120)} (${fmtE(rel(g.stats.volume, d.volume(120)))})`);
    table.push({ part: 'dimensioned (width 120)', expected: d.volume(120), measured: g.stats.volume, rel: rel(g.stats.volume, d.volume(120)), engine: g.krn.engine, method: g.krn.method, by: g.krn.measure && g.krn.measure.by, ms: null, build: Math.round(g.krn.ms.build + g.krn.ms.tables), faces: g.faces.length, edges: g.edges.length, tris: g.tris, fallback: '' });

    // ---------------------------------------------------------------- a feature the exact kernel does not build
    console.log('\n== a part the exact kernel does not build falls back whole, and says so');
    const fp = PARTS.find((x) => x.key === 'plate').make();
    const sk2 = S.newSketch(); S.addLine(sk2, [10, -10], [10, 80]); S.addLine(sk2, [30, -10], [30, 80]);   // 0.13: a new body and the path pattern are built now; a Split by two lines is not
    const skf = P.addFeature(fp.part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk2 });
    P.addFeature(fp.part, 'split', { body: null, tool: { kind: 'sketch', sketch: skf.id }, keep: 'both' });
    await openPart(fp.part, 'NewBody');
    g = await regen();
    const last = g.results[g.results.length - 1];
    ok(g.krn && g.krn.fallback && g.krn.engine === 'mesh' && g.krn.fallback.feature === last.id, `a Split by two lines: the rebuild is the mesh kernel's (krn.engine ${g.krn && g.krn.engine}, why ${g.krn && g.krn.fallback && g.krn.fallback.why})`);
    await page.waitForFunction(() => /mesh kernel/.test(document.querySelector('[data-status]').textContent), null, { timeout: 5000 }).catch(() => {});
    g = await regen();
    ok(/mesh kernel/.test(g.status) && /Split/.test(g.status), 'the status line says it in words: ' + g.status.slice(0, 220));
    ok(g.chip === 'fallback', 'the kernel chip reads the fallback (' + g.chip + ')');
    ok(rel(g.stats.volume, plate.volume) > 1e-7 || last.status !== 'ok', `nothing approximate is called exact: the volume is the facets' (${g.stats.volume}), the feature says: ${(last.message || last.warning).slice(0, 160)}`);
    await page.click('.pc-tree [data-id="' + fp.ids.b.ex.id + '"]').catch(() => {});
    // a case the smlib engine still refuses: it must fall back and say so (never pass)
    for (const x of REFUSED) {
      const m = x.make();
      await openPart(m.part, x.key);
      await page.waitForFunction(() => /mesh kernel/.test(document.querySelector('[data-status]').textContent), null, { timeout: 8000 }).catch(() => {});
      g = await regen();
      const fb = g.krn && g.krn.fallback;
      table.push({ part: x.key + ' (stated refusal)', expected: x.volume, measured: g.stats.volume, rel: rel(g.stats.volume, x.volume), engine: g.krn ? g.krn.engine : '?', method: g.krn ? g.krn.method : '', by: '', ms: null, build: null, faces: g.faces.length, edges: g.edges.length, tris: g.tris, fallback: fb ? fb.why : '' });
      ok(!!fb && fb.why === x.why && /mesh kernel/.test(g.status), `${x.key}: STILL REFUSED by the smlib engine (${fb && fb.why}); the part falls back whole and the status line says so: ${g.status.slice(0, 160)}`);
    }

    // ---------------------------------------------------------------- merged faces keep their names
    console.log('\n== a face that merged with another answers to both names');
    for (const w of [60, 80]) {
      const m = mergedRef(w);
      await openPart(m.part, 'Merged' + w);
      g = await regen();
      const merged = g.faces.find((f) => f.name === m.names.first);
      if (w === 60) ok(!!merged && (merged.aka || []).includes(m.names.second) && !g.faces.some((f) => f.name === m.names.second), `the base's side and the upright's side are one face, ${m.names.first}, and it answers to ${m.names.second} too (aka ${JSON.stringify(merged && merged.aka)})`);
      ok(g.krn && !g.krn.fallback && g.results.every((x) => x.status === 'ok') && g.faces.some((f) => f.name === `${m.ids.fil.id}.blend:0`), `base width ${w}: the fillet whose edge is named by the SECOND feature's face (${m.names.second}) builds` + (g.krn && g.krn.fallback ? ' — fell back: ' + g.krn.fallback.why : '') + (g.results.every((x) => x.status === 'ok') ? '' : ' — ' + JSON.stringify(g.results.filter((x) => x.status !== 'ok'))));
      ok(rel(g.stats.volume, m.volume(w)) < 1e-7, `base width ${w}: ${g.stats.volume} against ${m.volume(w)} (${fmtE(rel(g.stats.volume, m.volume(w)))})`);
      table.push({ part: `merged-ref (base width ${w})`, expected: m.volume(w), measured: g.stats.volume, rel: rel(g.stats.volume, m.volume(w)), engine: g.krn.engine, method: g.krn.method, by: g.krn.measure && g.krn.measure.by, ms: null, build: Math.round(g.krn.ms.build + g.krn.ms.tables), faces: g.faces.length, edges: g.edges.length, tris: g.tris, fallback: '' });
      if (w === 80) {
        // the dimension changes in the open part: the upright grows from 30 to 45; the reference still resolves
        await pc((id) => { window.partcraft.part.features.find((f) => f.id === id).depth = 45; window.partcraft.rebuild(); }, m.ids.up.id);
        await built();
        g = await regen();
        const want = m.volume(w) + 10 * 40 * 15;
        ok(g.krn && !g.krn.fallback && g.results.every((x) => x.status === 'ok') && rel(g.stats.volume, want) < 1e-7, `the upright's height changed 30 → 45 in the open part: the fillet still finds its edge; ${g.stats.volume} against ${want} (${fmtE(rel(g.stats.volume, want))}), resumed from feature ${g.krn && g.krn.resumed}`);
      }
    }
    // a round whose radius changes (no closed form: bounded, and close to ∫(1 − π/4) r(x)² dx as the old exact kernel's own test holds it)
    { const m = variableFillet(); await openPart(m.part, 'VarFillet'); g = await regen();
      ok(g.krn && !g.krn.fallback && g.krn.engine === 'smlib' && g.krn.method !== 'exact' && g.stats.volume > m.lo && g.stats.volume < m.hi && rel(g.stats.volume, m.quasi) < 0.002, `variable fillet r 2 → 8: built by the smlib engine, reported ${g.krn && g.krn.method} (spline faces), volume ${g.stats.volume} between the r 8 and r 2 rounds and ${fmtE(rel(g.stats.volume, m.quasi))} from ∫(1 − π/4)r² dx` + (g.krn && g.krn.fallback ? ' — fell back: ' + g.krn.fallback.why : '')); }

    // ---------------------------------------------------------------- checkpoints: a rebuild from a middle feature equals a full rebuild
    console.log('\n== checkpoints: edit a middle feature; the result equals a rebuild from the first feature, bit for bit');
    { const sig = (x) => JSON.stringify([x.stats.volume, x.stats.area, x.faces.map((f) => [f.name, f.aka, f.type, f.area]), x.edges.map((e) => [e.key, e.type, e.len])]);
      for (const [name, mk, pick, change] of [['30-feature part', thirty, (fs) => fs[15], (f) => { f.depth = 7; }], ['10 × 10 hole plate', holes100, (fs) => fs.find((f) => f.type === 'hole'), (f) => { f.d = 5; }]]) {
        const m = mk(), f = pick(m.part.features);
        await openPart(m.part, 'Cp');
        const g0 = await regen();
        await pc(([id, key, val]) => { window.partcraft.part.features.find((x) => x.id === id)[key] = val; window.partcraft.rebuild(); }, f.type === 'hole' ? [f.id, 'd', 5] : [f.id, 'depth', 7]);
        await built();
        const ga = await regen();
        change(f);
        await h.open();                                  // a fresh page: a fresh worker, no checkpoint
        await openPart(m.part, 'CpFull');
        const gb = await regen();
        ok(ga.krn && gb.krn && !ga.krn.fallback && !gb.krn.fallback && ga.krn.resumed > 0 && gb.krn.resumed === 0, `${name}: the edit of ${f.id} was rebuilt from feature ${ga.krn && ga.krn.resumed} of ${m.part.features.length} (a checkpoint); the fresh page rebuilt from feature ${gb.krn && gb.krn.resumed}`);
        ok(ga.stats.volume === gb.stats.volume && sig(ga) === sig(gb) && ga.stats.volume !== g0.stats.volume, `${name}: volume (${ga.stats.volume} = ${gb.stats.volume}), area, every face name, alias, type and area, every edge key and length are identical, bit for bit (and differ from before the edit: ${g0.stats.volume})`);
      }
    }
  }

  // ------------------------------------------------------------------ STEP from the kernel's solid
  if (!ONLY) {
    console.log('\n== Export › STEP (exact solid) from the kernel\'s own solid');
    const oracle = haveOcp();
    if (!oracle) console.log('  note: cadquery-ocp is not in tools/partcraft-test/venv: the native OpenCascade oracle is UNAVAILABLE, files are read back by lib/step only');
    for (const key of ['plate', 'tee', 'corner-3', 'fillet-top4']) {
      const p = PARTS.find((x) => x.key === key);
      await openPart(p.make().part, key);
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-cmd="export-step"]').click())]);
      const file = path.join(args.out, 'krn-' + key + '.step');
      await dl.saveAs(file);
      await page.waitForFunction(() => /STEP/.test(document.querySelector('[data-status]').textContent), null, { timeout: 30000 });
      const st = await h.statusText(), text = fs.readFileSync(file, 'utf8');
      const fromKernel = /from the (exact|kernel's) solid/.test(st);
      const c = (re) => (text.match(re) || []).length;
      let rd = null, vol = NaN;
      try { rd = readStep(new Uint8Array(fs.readFileSync(file))); vol = 0; for (const s of rd.solids) for (let i = 0; i < s.indices.length; i += 3) { const q = (j) => [s.positions[s.indices[i + j] * 3], s.positions[s.indices[i + j] * 3 + 1], s.positions[s.indices[i + j] * 3 + 2]], a = q(0), b = q(1), d = q(2); vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6; } vol = Math.abs(vol); } catch (e) { rd = null; console.log('    lib/step: ' + (e && e.message)); }
      const o = oracle ? ocp(file) : null;
      console.log(`  ${key}: ${fromKernel ? 'from the kernel\'s solid' : 'NOT from the kernel\'s solid'}; ${c(/ADVANCED_FACE\(/g)} faces, ${c(/CYLINDRICAL_SURFACE\(/g)} cyl, ${c(/SPHERICAL_SURFACE\(/g)} sph, ${c(/\bCIRCLE\(/g)} circles, ${c(/\bELLIPSE\(/g)} ellipses, ${c(/B_SPLINE_CURVE/g)} splines; lib/step ${rd ? rd.solids.length + ' solid, volume ' + vol.toFixed(3) + ' (' + fmtE(rel(vol, p.volume)) + ')' : 'FAILED'}; OpenCascade ${o ? JSON.stringify(o) + ' (' + fmtE(rel(o.volume, p.volume)) + ')' : 'unavailable'}`);
      console.log('    status: ' + st.slice(0, 240));
      if (key === 'fillet-top4') {
        // its mitre curves are fitted by smlib: the kernel's solid cannot be written by the nurbs engine's writer; the line must say so
        // its mitre curves are fitted by smlib: since phase 3c the kernel's own solid is written, with those four curves as the fitted
        // curves they are, and the status line must say fitted, not exact
        ok(fromKernel && /fitted curves, not exact/.test(st) && !/from the exact solid/.test(st) && c(/B_SPLINE_CURVE/g) >= 4 && c(/CYLINDRICAL_SURFACE\(/g) === 4, `fillet-top4 (fitted mitre edges): written from the kernel's solid (4 true cylinders, ${c(/B_SPLINE_CURVE/g)} spline curves), and the status line says the curves are fitted, not exact`);
      } else {
        ok(fromKernel && /MANIFOLD_SOLID_BREP/.test(text), `${key}: the file is written from the kernel's solid, and the status line says so`);
        ok(c(/B_SPLINE_CURVE/g) === 0 && c(/B_SPLINE_SURFACE/g) === 0, `${key}: true surfaces and true edge curves only (no spline entity)`);
      }
      ok(!!rd && rd.solids.length === 1 && rel(vol, p.volume) < 0.02, `${key}: lib/step reads it back as one solid, its tessellated volume within 2 % (${fmtE(rel(vol, p.volume))})`);
      if (o) ok(o.valid && o.solids === 1 && rel(o.volume, p.volume) < 1e-6, `${key}: native OpenCascade (test-only oracle): valid, one solid, its own volume ${o.volume} within 1e-6 (${fmtE(rel(o.volume, p.volume))}: OpenCascade integrates ellipse and sphere faces numerically)`);
    }
  }

  // ------------------------------------------------------------------ Surfaces through the contract
  if (!ONLY) {
    console.log('\n== Surfaces › Solids with the add-on on');
    await openPart(P.newPart('Surf'), 'Surf');
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]');
    const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
    const status = () => page.textContent('[data-status]');
    ok(await page.locator('[data-nurbs-group="xs.surf.group"] [data-nurbs-start="solid.chamfer_edges"]').count() === 1 && await page.locator('[data-nurbs-group="xs.surf.group"] [data-nurbs-start="solid.shell"]').count() === 1, 'the panel has an "Exact Solids" group with Chamfer edges and Shell buttons (the host hook of nurbs-ui): ' + (await page.locator('[data-nurbs-group="xs.surf.group"]').textContent().catch(() => 'none')));
    await page.click('[data-nurbs-start="solid.box"]'); await opt('size', '50, 50, 50'); await page.click('[data-nurbs-run]'); await page.waitForSelector('[data-nurbs-solid="b1"]');
    await page.click('[data-nurbs-start="solid.cylinder"]'); await opt('base', '25, 25, -10'); await opt('radius', '10'); await opt('height', '70'); await page.click('[data-nurbs-run]'); await page.waitForSelector('[data-nurbs-solid="b2"]');
    await page.click('[data-nurbs-start="solid.subtract"]');
    await page.click('[data-nurbs-pick="b1"]'); await page.click('[data-nurbs-pick="b2"]');
    await page.click('[data-nurbs-run]');
    await page.waitForFunction(() => /kernel contract/.test(document.querySelector('[data-status]').textContent), null, { timeout: 20000 });
    let st = await status();
    const sv = 125000 - Math.PI * 100 * 50;
    const doc = () => pc(() => window.partcraft.part.studies && window.partcraft.part.studies.nurbs);
    let d = await doc();
    const vOf = (txt) => { const m = /volume ([0-9.]+) mm/.exec(txt); return m ? Number(m[1]) : NaN; };
    ok(/through the kernel contract/.test(st) && /exact/.test(st) && Math.abs(vOf(st) - sv) < 0.006, `Subtract: ${st.slice(0, 200)}`);
    ok(d && d.solids.length === 1 && !!d.solids[0].brep, 'Subtract: the result is one solid with exact topology in the patch set');
    // three edges at a corner of a fresh cube, by smlib
    await page.click('[data-nurbs-start="solid.box"]'); await opt('corner', '100, 0, 0'); await opt('size', '50, 50, 50'); await page.click('[data-nurbs-run]');
    await page.waitForFunction(() => (window.partcraft.part.studies.nurbs.solids || []).length === 2);
    d = await doc();
    const cube = d.solids[1], items = cube.faces.map((id) => d.items.find((i) => i.id === id));
    const mid = (it) => { const cv = it.surface.cvs.flat ? it.surface.cvs.flat() : it.surface.cvs; let s = [0, 0, 0], n = 0; for (const q of cv) { const pnt = Array.isArray(q) ? q : [q.x, q.y, q.z]; s = [s[0] + pnt[0], s[1] + pnt[1], s[2] + pnt[2]]; n++; } return s.map((x) => x / n); };
    const at = items.map((it) => ({ id: it.id, m: mid(it) }));
    const pick = (axis, v) => at.find((f) => Math.abs(f.m[axis] - v) < 1e-6).id;
    const fx = pick(0, 100), fy = pick(1, 0), fz = pick(2, 50);
    const before = fetched(/vendor\/smlib\/.*\.wasm/).length;
    await page.click('[data-nurbs-start="solid.fillet_edges"]');
    for (const id of [fx, fy, fx, fz, fy, fz]) await page.click(`[data-nurbs-pick="${id}"]`);
    await opt('radius', '5');
    await page.waitForFunction(() => window.ccExactSolids.surfaces.smlibLoaded(), null, { timeout: 30000 });   // fetched when the command was started; Run before it has arrived says "press Run again"
    await page.click('[data-nurbs-run]');
    await page.waitForFunction(() => /SMLib engine/.test(document.querySelector('[data-status]').textContent), null, { timeout: 30000 });
    st = await status();
    d = await doc();
    const fl = d.solids[d.solids.length - 1], fnames = fl.faces.map((id) => d.items.find((i) => i.id === id).name);
    ok(/SMLib engine/.test(st) && Math.abs(vOf(st) - 124216.17) < 0.006, `Fillet several edges (three at a corner): ${st.slice(0, 240)}`);
    ok(!!fl.brep && fl.faces.length === 10 && fnames.some((n) => /^fillet\.corner:/.test(n)) && fnames.filter((n) => /^fillet\.fillet:/.test(n)).length === 3, `the result came back as exact, named faces with topology: ${fnames.filter((n) => /^fillet\./.test(n)).join(', ')}`);
    ok(fetched(/vendor\/smlib\/.*\.wasm/).length >= 1, `the smlib WebAssembly was fetched for the fillet (${before ? 'already there from the part\'s fillets' : 'now'})`);
    await page.selectOption('[data-workspace]', 'design').catch(() => {});
  }

  // ------------------------------------------------------------------ the workspaces read the exact part unchanged
  if (!ONLY && !SKIP_SUITES) {
    for (const [name, file] of [['Simulation', './browser-simulation.mjs'], ['Manufacture', './browser-manufacture.mjs']]) {
      console.log(`\n== ${name}: the existing suite's own checks with the add-on on`);
      const mod = await import(file);
      const seen = [];
      const wrap = { ...h, ok: (c, m) => { seen.push(!!c); return ok(c, `[${name}, add-on on] ${m}`); } };
      try { await mod.run(wrap); } catch (e) { ok(false, `[${name}, add-on on] the suite stopped: ${e && e.message}`); }
      const k = await pc(() => window.partcraft.regen && window.partcraft.regen.krn);
      console.log(`  ${name}: ${seen.filter(Boolean).length} of ${seen.length} of its checks pass with the add-on on; the part at the end was built on: ${k ? k.engine + (k.fallback ? ' (fallback: ' + k.fallback.why + ')' : ', ' + k.method) : 'no krn'}`);
    }
  }

  // ------------------------------------------------------------------ timings
  if (PERF) {
    console.log('\n== rebuild timings (the median of five rebuilds; the page\'s own clock, the whole rebuild as the person waits for it)');
    const timeIt = async (part) => {
      await openPart(part, 'Perf');
      const out = [];
      for (let i = 0; i < 5; i++) out.push(await pc(async () => { const t0 = performance.now(); window.partcraft.rebuild(); await window.partcraft.built(); return performance.now() - t0; }));
      out.sort((a, b) => a - b);
      const g2 = await regen();
      return { ms: out[2], all: out.map((x) => Math.round(x)), krn: g2.krn, volume: g2.stats.volume };
    };
    const rows = [];
    for (const on of [true, false]) {
      await setAddon(on); await h.open();
      for (const [name, mk] of [['10 × 10 hole plate', holes100], ['30-feature part', thirty]]) {
        const x = mk(), r = await timeIt(x.part);
        rows.push({ name, on, ...r, expected: x.volume });
        console.log(`  ${name}, add-on ${on ? 'on ' : 'off'}: ${Math.round(r.ms)} ms (${r.all.join(', ')}) — ${r.krn ? r.krn.engine + ' ' + r.krn.method + (r.krn.fallback ? ' FALLBACK ' + r.krn.fallback.why : '') : 'mesh kernel'}, volume ${r.volume} (${fmtE(rel(r.volume, x.volume))})`);
        if (on) ok(r.krn && !r.krn.fallback && rel(r.volume, x.volume) < 1e-9, `${name}: built exactly with the add-on on (${fmtE(rel(r.volume, x.volume))})`);
        // the first build of a fresh page (nothing kept), and an edit of the LAST feature (five edits, the median)
        await h.open();
        const cold = await (async () => { const t0 = Date.now(); await openPart(mk().part, 'Cold'); const g3 = await regen(); return { ms: Date.now() - t0, kernel: g3.krn ? Math.round(g3.krn.ms.build + g3.krn.ms.tables) : null }; })();
        const last = x.part.features[x.part.features.length - 1], key = last.type === 'extrude' ? 'depth' : 'spacing', v0 = last[key];
        await openPart(x.part, 'Edit');
        const ed = [];
        for (let i = 0; i < 5; i++) ed.push(await pc(async ([id, k, v]) => { window.partcraft.part.features.find((f) => f.id === id)[k] = v; const t0 = performance.now(); window.partcraft.rebuild(); await window.partcraft.built(); return performance.now() - t0; }, [last.id, key, v0 + (i % 2 ? 0 : key === 'depth' ? 1 : 0.5)]));
        ed.sort((a, b) => a - b);
        const g4 = await regen();
        console.log(`    … first build on a fresh page ${cold.ms} ms (open → built; kernel ${cold.kernel} ms); an edit of the last feature (${last.id}, ${last.type}) ${Math.round(ed[2])} ms (${ed.map((q) => Math.round(q)).join(', ')})${g4.krn ? ', rebuilt from feature ' + g4.krn.resumed + ' of ' + x.part.features.length : ''}`);
      }
    }
    await setAddon(true);
  }

  console.log('\n| part | expected | measured | relative error | engine | method (measure by) | open → built (ms) | kernel build + tables (ms) | faces / edges / triangles |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const r of table) console.log(`| ${r.part} | ${r.expected} | ${r.measured} | ${fmtE(r.rel)} | ${r.engine}${r.fallback ? ' FALLBACK ' + r.fallback : ''} | ${r.method}${r.by ? ' (' + r.by + ')' : ''} | ${r.ms ?? '—'} | ${r.build ?? '—'} | ${r.faces} / ${r.edges} / ${r.tris} |`);
  const errs = h.problems.filter((x) => !/exact-solids\/help\/help\.js/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ').slice(0, 600) : ''));
  await kernelLine();
} catch (err) { await h.failed(err); }
await setAddon(false).catch(() => {});
await h.finish();
