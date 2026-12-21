#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sim-tools.mjs — FX.1217: the assistant tools that set up and run a stress, heat or flow study (sim-tools.js):
 *   study_describe / study_setup / study_run on a plate, the numbers checked against textbook values, the picture a real PNG,
 *   refusals change nothing, one undo step, a study that is not ready runs nothing. The solves are the app's own worker ops, called here directly.
 *   node tools/partcraft-test/test-sim-tools.mjs
 */
import { partModules, PartSession } from '../cli/headless/part.mjs';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const DEV = path.join(ROOT, 'public_html/assets/apps/partcraft/dev/');
const m = await partModules();
const imp = (f) => import(pathToFileURL(DEV + f).href);
const I18N = await imp('i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
await imp('ws-simulation.js');   // registers the study readers the part file needs
const ST = await imp('sim-tools.js'), TET = await imp('tet-worker.js'), FLOW = await imp('flow-worker.js'), THW = await imp('thermal-worker.js');
const OPS = { tetSolve: TET.tetSolve, flowSolve: FLOW.flowSolve, thermalSolve: THW.thermalSolve };
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const section = (s) => console.log('\n== ' + s);
const tool = (n) => ST.SIM_TOOL_DEFS.find((d) => d.name === n);
const fresh = async () => {
  const s = new PartSession(m.P.newPart('T'), m);
  const ctx = { prefix: 'Assistant: ', part: () => s.part, regen: () => s.regen(), built: async () => {},
    change: (label, fn) => { s.hist.push(s.part, label); return fn(); },
    solve: async (op, job) => { if (!OPS[op]) throw new Error('no op ' + op); return OPS[op](job); } };
  const call = (name, a = {}) => tool(name).exec(ctx, a, 'Test');
  const fails = async (name, a, re, msg) => { let e = null; try { await call(name, a); } catch (x) { e = x; } ok(e && re.test(e.message), msg + ' refused (' + (e ? e.message : 'no error') + ')'); };
  return { s, ctx, call, fails };
};
const faceByName = (T, re) => { const f = T.s.regen().faces.map((x, i) => ({ ...x, h: 'F' + i })).filter((x) => re.test(x.name)); return f; };
const plate = async (T, w, d, th) => {   // w x d plate, th thick, extruded from a front sketch: faces are named end/start
  const fe = await import(pathToFileURL(DEV + 'feature-edit.js').href);
  const TOOLS = fe.TOOL_DEFS;
  const c = { ...T.ctx, commit: (l, fn) => { T.s.hist.push(T.s.part, l); return fn(); }, revert: async () => {} };
  const run = (n, a) => TOOLS.find((x) => x.name === n).exec(c, a);
  await run('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [0, 0], opposite: [w, d], name: 'r' }] });
  await run('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch1', depth: th } });
};

section('describe with no study');
{
  const T = await fresh(); await plate(T, 100, 20, 10);
  const d = await T.call('study_describe');
  ok(d.study === null && d.ready === false && /study_setup/.test(d.problems[0]), 'no study yet: said so, points at study_setup', d);
  const r = await T.call('study_run');
  ok(r.ran === false && r.ready === false, 'run with no study runs nothing', r);
}

section('static: a cantilever bar against beam theory');
{
  const T = await fresh(); await plate(T, 100, 20, 10);
  const faces = T.s.regen().faces; console.log('  faces: ' + faces.map((f, i) => 'F' + i + '=' + f.name + '/' + f.type).join(' '));
  const fixed = faces.findIndex((f) => f.n && Math.abs(f.n[0] + 1) < 1e-6), tip = faces.findIndex((f) => f.n && Math.abs(f.n[0] - 1) < 1e-6);
  ok(fixed >= 0 && tip >= 0, 'the plate has x end faces', { fixed, tip });
  const undo0 = T.s.hist.undoStack?.length ?? T.s.hist.stack?.length;
  await T.fails('study_setup', { kind: 'static', material: 'unobtainium', supports: [{ type: 'fixed', faces: ['F' + fixed] }] }, /material/i, 'an unknown material');
  await T.fails('study_setup', { kind: 'static', supports: [{ type: 'fixed', faces: ['F999'] }] }, /no such face/, 'a face that is not there');
  await T.fails('study_setup', { kind: 'static', loads: [{ type: 'force', faces: ['F' + tip], total_n: 1e12 }] }, /./, 'a load out of range');
  ok(!T.s.part.studies, 'refusals changed nothing');
  const set = await T.call('study_setup', { kind: 'static', material: 'steel', element_size_mm: 5, supports: [{ type: 'fixed', faces: ['F' + fixed] }], loads: [{ type: 'force', faces: ['F' + tip], total_n: 1000, direction: [0, 0, -1] }] });
  ok(T.s.part.studies && T.s.part.studies.simulation.kind === 'static', 'the study is in the part');
  ok(set.ready === true && set.problems.length === 0 && set.study.supports.length === 1 && set.study.loads[0].total_n === 1000, 'describe after setup: ready', set);
  const d2 = await T.call('study_describe');
  ok(d2.ready && d2.estimated_elements > 0, 'study_describe agrees: ' + d2.estimated_elements + ' elements');
  T.s.undo(1, { any: true });
  ok(!T.s.part.studies, 'one undo step removes the whole study');
  await T.call('study_setup', { kind: 'static', material: 'steel', element_size_mm: 5, supports: [{ type: 'fixed', faces: ['F' + fixed] }], loads: [{ type: 'force', faces: ['F' + tip], total_n: 1000, direction: [0, 0, -1] }] });
  const t0 = Date.now();
  const run = await T.call('study_run', { picture: true });
  console.log('  solve ' + (Date.now() - t0) + ' ms: ' + JSON.stringify(run.results));
  const R = run.results;
  ok(run.ran && R.kind === 'static' && R.max_von_mises_mpa > 0 && R.max_displacement_mm > 0 && R.min_safety_factor > 0, 'static results are numbers', R);
  // cantilever L=100 mm, b=20, h=10 (loaded across the 10): the tip deflection is P L^3 / (3 E I) with I = b h^3 / 12 = 1667 mm4 = 1.0 mm
  ok(Math.abs(R.max_displacement_mm - 1000 * 1e6 / (3 * 200000 * (20 * 1000 / 12))) < 0.05, 'the tip deflection is beam theory P L^3 / 3 E I = 1.00 mm: ' + R.max_displacement_mm, R);
  ok(Math.abs(R.min_safety_factor - R.yield_mpa / R.max_von_mises_mpa) / R.min_safety_factor < 1e-3, 'safety factor = yield / highest stress', R);
  ok(Math.abs(R.reaction_n.reduce((s, v) => s + v * v, 0) ** 0.5 - 1000) < 20, 'the support carries the 1000 N load: ' + R.reaction_n, R.reaction_n);
  const img = run.images && run.images[0];
  ok(img && img.mimeType === 'image/png', 'a picture came back');
  const png = Buffer.from(img.data, 'base64');
  ok(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'it is a PNG');
  let rawOk = false; try { const idat = []; let o = 8; while (o < png.length) { const len = png.readUInt32BE(o), ty = png.toString('latin1', o + 4, o + 8); if (ty === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + len)); o += 12 + len; } rawOk = zlib.inflateSync(Buffer.concat(idat)).length === img.height * (1 + img.width * 3); } catch (e) { console.log(e.message); }
  ok(rawOk, 'its data inflates to exactly the picture size (valid zlib, crc, rows)');
  fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'tmp/sim-tools-static.png'), png);
  // the picture is not blank: count colored (non-white, non-grey) pixels
  const raw = zlib.inflateSync(Buffer.from(Buffer.concat((() => { const l = []; let o = 8; while (o < png.length) { const len = png.readUInt32BE(o), ty = png.toString('latin1', o + 4, o + 8); if (ty === 'IDAT') l.push(png.subarray(o + 8, o + 8 + len)); o += 12 + len; } return l; })())));
  let colored = 0; for (let i = 0; i < img.height; i++) for (let x = 0; x < img.width; x++) { const q = 1 + i * (1 + img.width * 3) + x * 3 - 0; const rr = raw[i * (1 + img.width * 3) + 1 + x * 3], gg = raw[i * (1 + img.width * 3) + 2 + x * 3], bb = raw[i * (1 + img.width * 3) + 3 + x * 3]; if (Math.max(rr, gg, bb) - Math.min(rr, gg, bb) > 40) colored++; }
  ok(colored > img.width * img.height * 0.04, 'the picture shows the part in color: ' + colored + ' px');
  // changing a load: the stress goes up in proportion (linear study)
  await T.call('study_setup', { loads: [{ type: 'force', faces: ['F' + tip], total_n: 2000, direction: [0, 0, -1] }] });
  const run2 = await T.call('study_run', { picture: false });
  ok(!run2.images && Math.abs(run2.results.max_von_mises_mpa / R.max_von_mises_mpa - 2) < 0.05, 'twice the load, twice the stress: ' + run2.results.max_von_mises_mpa + ' / ' + R.max_von_mises_mpa);
}

section('a study that is not ready runs nothing');
{
  const T = await fresh(); await plate(T, 100, 20, 10);
  await T.call('study_setup', { kind: 'static', material: 'steel' });
  const d = await T.call('study_describe');
  ok(d.ready === false && d.problems.length >= 1, 'no support or load: problems listed', d.problems);
  const r = await T.call('study_run');
  ok(r.ran === false && r.problems.length >= 1 && !r.results, 'run says what is missing and runs nothing', r);
}

section('thermal: a bar between two temperatures');
{
  const T = await fresh(); await plate(T, 100, 20, 10);
  const faces = T.s.regen().faces;
  const hot = faces.findIndex((f) => f.n && Math.abs(f.n[0] + 1) < 1e-6), cold = faces.findIndex((f) => f.n && Math.abs(f.n[0] - 1) < 1e-6);
  await T.call('study_setup', { kind: 'thermal', material: 'al6061', element_size_mm: 5, heat: [{ type: 'temperature', faces: ['F' + hot], value: 100 }, { type: 'temperature', faces: ['F' + cold], value: 20 }] });
  const run = await T.call('study_run');
  console.log('  ' + JSON.stringify(run.results));
  const R = run.results;
  ok(run.ran && R.kind === 'thermal' && Math.abs(R.max_temperature_c - 100) < 0.5 && Math.abs(R.min_temperature_c - 20) < 0.5, 'the highest and lowest temperatures are the two set', R);
  // heat flow = k A dT / L = 167 W/mK * (20x10 mm2 = 2e-4 m2) * 80 K / 0.1 m = 26.7 W
  ok(Math.abs(R.heat_in_w - 26.72) / 26.72 < 0.05, 'the heat through the bar is k A dT / L = 26.7 W: ' + R.heat_in_w, R);
  ok(run.images && run.images.length === 1, 'a temperature picture');
}

section('flow: water through a duct');
{
  const T = await fresh(); await plate(T, 100, 20, 10);   // a solid plate: the flow is external, around it
  await T.call('study_setup', { kind: 'flow', flow: { type: 'external', fluid: 'water', speed_m_s: 1, direction: [1, 0, 0] } });
  const d = await T.call('study_describe');
  ok(d.study.kind === 'flow' && d.study.flow.type === 'external', 'a flow study is described', d.study);
  await T.fails('study_setup', { flow: { type: 'internal', inlets: [{ faces: ['F0'], velocity_m_s: -3 }] } }, /./, 'a negative inlet speed');
  const r0 = await T.call('study_setup', { flow: { type: 'internal', inlets: [{ faces: ['F0'], velocity_m_s: 0.5 }] } });
  ok(r0.ready === false && r0.problems.some((p) => /outlet/i.test(p)), 'internal flow without an outlet: what is missing is said', r0.problems);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
