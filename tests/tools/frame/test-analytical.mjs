/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-analytical.mjs — the analytical model shown, locked and saved (0.14 MW.388). Run: node tools/frame/test-analytical.mjs
 *   - the sample frame (beams cut back at end plates): ends carried onto column axes are listed with their distance;
 *   - a lock holds a node where it was put when the model is made again after a change elsewhere; free/clear gives it back;
 *   - a member left out is gone from the model and listed; cleanAnalysis keeps locks/leave and an older analysis is unchanged;
 *   - the JSON file: format, version, units, counts and coordinates, and reading it back;
 *   - (lane 3) the IFC records: written then read gives the same nodes, members and supports.
 */
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };
const APPS = path.join(ROOT, 'public_html/assets/apps');
const BC = path.join(APPS, 'bimcraft/dev'), DC = path.join(APPS, 'detailcraft/dev');
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const bl = (f) => import(pathToFileURL(path.join(BC, f)).href), dl = (f) => import(pathToFileURL(path.join(DC, f)).href);
(await bl('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(BC, 'lang/en.json'), 'utf8')) });
(await dl('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(DC, 'lang/en.json'), 'utf8')) });
const W = await bl('ifc/api.js');
const AB = await bl('analysis-bim.js');
const FA = await bl('frame/frame-analytical.js');
const FP = await bl('frame/frame-panel.js');
const { solveFrame } = await bl('frame/frame-solve.js');
const { writeIfc } = await dl('ifc.js');
const { build } = await dl('build.js');
const { markParts, markFootings } = await dl('marks.js');
const { bendingSchedule } = await dl('rebar.js');
const { sampleModel } = await dl('sample.js');
const AD = await dl('analysis.js');

const st = JSON.parse(JSON.stringify(sampleModel().state || sampleModel()));
const built = build(st), marks = markParts(built, { perPhase: false });
marks.footingMark = markFootings(st.footings, { perPhase: false });
const bytes = new TextEncoder().encode(writeIfc(st, built, marks, bendingSchedule(st.footings), { now: new Date('2026-10-16T00:00:00Z') }));
const api = new W.IfcAPI();
await api.Init();
const mid = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false });
const r = AB.readFrameElements(W, api, mid);
const A0 = AD.ANALYSIS_DEFAULTS();

// 1. the model made without a run, the ends carried
const f0 = AB.frameOfElements(r.elements, A0);
const v0 = FA.analyticalView(f0);
ok(v0.counts.members === f0.model.members.length && v0.counts.nodes === f0.model.nodes.length && v0.counts.supports === f0.model.supports.length && v0.counts.members > 0, `view counts match the model: ${v0.counts.nodes} nodes, ${v0.counts.members} members, ${v0.counts.supports} supports`);
ok(f0.moves.length === f0.snapped && f0.moves.length > 0 && f0.moves.every((m) => m.d > 0.5 && Math.abs(Math.hypot(...m.to.map((x, i) => x - m.from[i])) - m.d) < 1e-6), `every carried end is listed with the distance it moved (${f0.moves.length})`);
ok(v0.supports.every((s) => ['fixed', 'pinned', 'other'].includes(s.kind)) && v0.supports.some((s) => s.kind === 'fixed'), 'supports are drawn fixed (bases fixed)');

// 2. a lock holds a node through a rebuild
const nd = f0.model.nodes.find((n) => n.z > 100 && f0.model.members.some((m) => m.i === n.id || m.j === n.id));
const from = [nd.x, nd.y, nd.z], at = [nd.x + 100, nd.y, nd.z];
const A1 = JSON.parse(JSON.stringify(A0)); A1.locks = [{ from, at }];
const A1c = FP.cleanAnalysis(A1);
ok(A1c.locks?.length === 1 && A1c.locks[0].at[0] === at[0], 'cleanAnalysis keeps a lock');
const f1 = AB.frameOfElements(r.elements, A1c);
const n1 = f1.model.nodes.find((n) => Math.hypot(n.x - at[0], n.y - at[1], n.z - at[2]) < 1e-6);
ok(!!n1 && !f1.model.nodes.some((n) => Math.hypot(n.x - from[0], n.y - from[1], n.z - from[2]) < 1), `the node moved 100 mm and the old spot has no node`);
ok(f1.model.members.length === f0.model.members.length, 'the lock keeps every member (the node is still on its axes)', f1.model.members.length + ' vs ' + f0.model.members.length);
ok(FA.analyticalView(f1).nodes.find((n) => n.id === n1.id).locked, 'the locked node is marked (its pin)');
// "change a beam elsewhere": a load on another member, the model is made again from the same elements
const A2 = JSON.parse(JSON.stringify(A1c)); A2.cases[1].loads.push({ type: 'udl', member: r.elements.find((e) => e.type === 'beam').gid, dir: 'Z', w: -5 });
const f2 = AB.frameOfElements(r.elements, FP.cleanAnalysis(A2));
ok(f2.model.nodes.some((n) => Math.hypot(n.x - at[0], n.y - at[1], n.z - at[2]) < 1e-6), 'the locked node stays after the model is made again');
const A3 = FP.cleanAnalysis({ ...A1c, locks: [] });
ok(!A3.locks && AB.frameOfElements(r.elements, A3).model.nodes.length === f0.model.nodes.length, 'freed: the model is the one it made by itself');
ok(!('locks' in FP.cleanAnalysis(A0)) && !('leave' in FP.cleanAnalysis(A0)), 'an older analysis (no locks, no leave) is unchanged');
ok(FP.cleanAnalysis({ ...A0, locks: [{ from: [0, 0], at: 'x' }, { from: [1, 2, 3], at: [1, 2, 4] }, { from: [1, 2, 3], at: [9, 9, 9] }] }).locks.length === 1, 'bad and repeated locks are dropped');
ok(solveFrame(f1.model).ok, 'the model with a lock still solves');

// 3. leave a member out
const gone = r.elements.find((e) => e.type === 'beam');
const A4 = FP.cleanAnalysis({ ...A0, leave: [gone.gid, gone.gid] });
ok(A4.leave.length === 1, 'leave is a set of GlobalIds');
const f4 = AB.frameOfElements(r.elements, A4);
ok(f4.leftOut.length === 1 && f4.leftOut[0].gid === gone.gid && !f4.model.members.some((m) => m.id.startsWith(gone.gid)) && f4.model.members.length < f0.model.members.length, 'a member left out is gone from the model and listed');

// 4. the JSON file
const J = FA.analyticalJson(f0, { app: 'bimcraft', name: 'sample' });
const text = FA.analyticalText(J), back = JSON.parse(text);
ok(back.format === 'cadcraft-analytical-model' && back.version === 1 && back.units.length === 'mm' && back.nodes.length === v0.counts.nodes && back.members.length === v0.counts.members && back.supports.length === v0.counts.supports, 'JSON: format, version, units and the same counts as the panel');
ok(back.nodes.every((n, i) => n.x === f0.model.nodes[i].x && n.y === f0.model.nodes[i].y && n.z === f0.model.nodes[i].z), 'JSON: node coordinates round trip exactly');
ok(back.members.every((m) => m.ends.length === 2 && m.section.name && m.material.E > 0 && m.E === m.material.E && m.releases.i.length === 6 && r.elements.some((e) => e.gid === m.element)), 'JSON: each member has ends, section, material, E, releases and the element it came from');
const rd = FA.readAnalyticalJson(text);
ok(rd.model.nodes.length === back.nodes.length && rd.model.members.length === back.members.length && rd.model.supports.length === back.supports.length && rd.model.cases.length === f0.model.cases.length, 'JSON read back: same nodes, members, supports, cases');
const s0 = solveFrame(f0.model), s1 = solveFrame(rd.model);
const R = (sol) => { const k = Object.keys(sol.results)[0]; return [...sol.results[k].reactions]; };
ok(s0.ok && s1.ok && R(s0).every((v, i) => Math.abs(v - R(s1)[i]) <= 1e-6 * (1 + Math.abs(v))), 'JSON read back solves to the same reactions');
let bad = null; try { FA.readAnalyticalJson('{"format":"x"}'); } catch (e) { bad = e.code; }
ok(bad === 'not-analytical', 'a file that is not an analytical model is refused');

try { const L3 = await import(pathToFileURL(path.join(ROOT, 'tools/frame/test-analytical-ifc.mjs')).href); await L3.run({ ok, ROOT, W, AB, FA, FP, api, mid, r, f0, A0, bl, dl, solveFrame }); } catch (e) { if (e?.code !== 'ERR_MODULE_NOT_FOUND') { fail++; console.log('  FAIL ifc test: ' + (e?.message || e)); } }

console.log(`analytical model: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
