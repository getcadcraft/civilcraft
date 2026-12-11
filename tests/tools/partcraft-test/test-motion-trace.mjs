#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-motion-trace.mjs — 0.14 MW.262: the path of a followed point kept as a curve (motion-trace.js, motion-trace-read.js), against
 * closed forms on a real assembly (three flanges, mesh kernel): a point on a 90 mm radius turned once draws a circle of 2·π·90 mm.
 *   node tools/partcraft-test/test-motion-trace.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runMotionTraceTests({ ok, section, M }) {
  const [A, K, V, TR, F, I18N] = await Promise.all(['assembly.js', 'kernel.js', 'vec.js', 'motion-trace.js'].map((f) => import(DEV + f)).concat([import(path.join(HERE, 'fixtures.mjs')), import(DEV + 'i18n.js')]));
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const fl = F.flange();
  const asm = A.newAssembly('Trace');
  const i1 = A.insertPart(asm, fl.part);
  const i2 = A.insertPart(asm, fl.part, { pid: i1.part, place: V.translation([300, 0, 0]) });
  const i3 = A.insertPart(asm, fl.part, { pid: i1.part, place: V.translation([600, 0, 0]) });
  const builds = new Map([[i1.part, K.regenerate(asm.parts[i1.part].part, M)]]);
  const bottom = { kind: 'face', feature: fl.ids.revolve, face: 'side', entity: fl.lines[0] };
  const j = A.addJoint(asm, 'revolute', { inst: i1.id, plane: bottom }, { inst: i2.id, plane: bottom });
  const study = { joint: j.id, key: 'angle', from: 0, to: 360, duration: 2, steps: 72, law: 'linear' };
  const r = 90, circ72 = 72 * 2 * r * Math.sin(Math.PI / 72);

  section('MW.262 thinning and length');
  ok(TR.thin([[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]]).join() === '0,3', 'points on a line thin to its ends');
  ok(TR.thin([[0, 0, 0], [10, 0, 0], [5, 0, 0], [20, 0, 0]]).join() === '0,1,2,3', 'a turn back along the same line is kept');
  ok(TR.thin([[0, 0, 0], [5, 0, 0], [10, 0, 0], [5, 0, 0], [0, 0, 0]]).join() === '0,2,4', 'out and back keeps the turning point');
  ok(TR.thin([[0, 0, 0], [1, 0.005, 0], [2, 0, 0]]).length === 2 && TR.thin([[0, 0, 0], [1, 0.05, 0], [2, 0, 0]]).length === 3, 'the chord tolerance is 0.01 mm');
  ok(near(TR.lengthOf([[0, 0, 0], [3, 4, 0], [3, 4, 12]]), 17, 1e-12), 'length 5 + 12');
  ok(near(TR.nearest([[0, 0, 0], [10, 0, 0]], [4, 3, 0]).distance, 3, 1e-12), 'nearest distance to a point');

  section('MW.262 a trace from a study');
  // a point on the flange's flat underside, 90 mm from the joint's axis (clear of the bolt holes) (the revolve's axis is Y)
  const track = { inst: i2.id, at: [r, 0, 0], name: 'Tip' };
  const tr = TR.makeTrace(asm, builds, M, { track, study, name: 'Tip path' });
  ok(tr.pts.length === 73 && tr.t.length === 73 && tr.t[0] === 0 && near(tr.t[72], 2, 1e-12), '73 points with their times (' + tr.pts.length + ')');
  ok(near(TR.lengthOf(tr.pts), circ72, 1e-3) && Math.abs(TR.lengthOf(tr.pts) / (2 * Math.PI * r) - 1) < 0.01, `length ${TR.lengthOf(tr.pts).toFixed(4)} mm, circumference ${(2 * Math.PI * r).toFixed(4)}`);
  ok(/^t\d+$/.test(tr.id) && j.angle === 0, 'an id of its own; the joint keeps its value');
  ok(tr.point.face && tr.point.off, 'the clicked point remembers the face it is on: ' + tr.point.face);

  section('MW.262 relative to another part');
  const own = TR.makeTrace(asm, builds, M, { track, study, relativeTo: i2.id, name: 'Own' });
  ok(own.pts.length <= 2 && TR.lengthOf(own.pts) < 1e-6, 'seen from the part it is on, the point does not move');
  const from = TR.makeTrace(asm, builds, M, { track: { inst: i3.id, at: [0, 0, 0], name: 'Still' }, study, relativeTo: i2.id, name: 'Still point' });
  ok(from.pts.length > 10 && TR.lengthOf(from.pts) > 100, 'a still point seen from the turning part draws a circle');
  const back = TR.worldPoints(from, A.placeAll(asm, builds).world);
  ok(Math.hypot(back[0][0] - 600, back[0][1], back[0][2]) < 1e-6, 'drawn on the part it is seen from, the first point is where the point is');

  section('MW.262 gone and updated');
  asm.traces = [tr, from];
  ok(TR.missing(asm, builds, tr) === null, 'nothing missing');
  tr.point.at = [tr.point.at[0] + 5, tr.point.at[1], tr.point.at[2]];
  tr.point.off = [tr.point.off[0] + 5, tr.point.off[1], tr.point.off[2]];
  TR.updateTrace(asm, builds, M, tr);
  ok(near(TR.lengthOf(tr.pts), circ72 * 95 / 90, 1e-3), 'Update takes the new points (radius 95)');
  const cut = A.readAssembly(A.toJSON(asm));
  A.removeInstance(cut, i2.id);
  ok(TR.missing(cut, builds, cut.traces[0]) !== null, 'its part removed: marked (' + TR.missing(cut, builds, cut.traces[0]) + ')');
  const n = cut.traces[0].pts.length;
  let threw = '';
  try { TR.updateTrace(cut, builds, M, cut.traces[0]); } catch (e) { threw = e.code; }
  ok(threw && cut.traces[0].stale === true && cut.traces[0].pts.length === n, 'Update says why and keeps the old points');

  section('MW.262 the file');
  const json = A.toJSON(asm), read = A.readAssembly(json);
  ok(JSON.parse(json).version === A.fileVersion(asm) && read.traces.length === 2 && JSON.stringify(read.traces.map((x) => [x.pts, x.t, x.point, x.study, x.relativeTo])) === JSON.stringify(asm.traces.map((x) => [x.pts, x.t, x.point, x.study, x.relativeTo])), 'traces round-trip');
  const gone = A.readAssembly(A.toJSON(cut));
  ok(gone.traces.length === 2 && gone.seq > +i2.id.slice(1), 'a trace of a removed part stays, and its id is not handed out again');
  const old = A.newAssembly('Old'); A.insertPart(old, fl.part);
  ok(JSON.parse(A.toJSON(old)).version === 2 && !('traces' in A.readAssembly(A.toJSON(old))), 'an assembly without traces is written as before');
  ok(A.readAssembly({ ...JSON.parse(A.toJSON(old)), traces: [{ id: 't9', pts: 'x' }] }).traces === undefined, 'a broken trace is left out');

  section('MW.262 writers');
  const csv = TR.traceCsv(tr).replace(/^﻿/, '').trim().split('\r\n');
  ok(csv[0] === 't (s),x (mm),y (mm),z (mm)' && csv.length === 74 && csv[1].split(',').length === 4, 'CSV: t, x, y, z');
  const dxf = TR.traceDxf(tr).split('\r\n').map((s) => s.trim());
  const count = (v) => dxf.filter((s, i) => s === v && dxf[i - 1] === '0').length;
  ok(count('POLYLINE') === 1 && count('VERTEX') === 72 && count('SEQEND') === 1 && dxf.includes('AcDb3dPolyline'), 'DXF: one closed 3D polyline of 72 vertices');
  const { readDxfModel } = await import(path.join(REPO, 'public_html/assets/apps/cadcraft/dev/dxf-model.js'));
  const doc = readDxfModel(TR.traceDxf(tr));
  const pl = JSON.stringify(doc, (k, v) => (v instanceof Map ? [...v] : v)).includes('"POLYLINE_3D"');
  ok(pl, 'CadCraft\'s reader reads it as a 3D polyline');
  const turned = readDxfModel(TR.traceDxf(tr));
  const v = JSON.parse(/"vertices":(\[.*?\}\])/.exec(JSON.stringify(turned, (k, x) => (x instanceof Map ? [...x] : x)))[1]);
  ok(TR.flatAxis(tr.pts) === 'y' && v.every((p) => Math.abs(p.z - v[0].z) < 1e-3) && near(Math.max(...v.map((p) => p.y)) - Math.min(...v.map((p) => p.y)), 190, 0.5), 'DXF turned so the circle lies flat in the drawing at its size');
  ok(readDxfModel(TR.traceDxf(tr, 'z')) && /AcDb3dPolyline/.test(TR.traceDxf(tr, 'z')) && TR.flatAxis([[0, 0, 0], [5, 0, 0]]) === 'z', 'a chosen side; a straight run takes the front view');
  const svg = TR.traceSvg(tr);
  const wmm = +/width="([\d.]+)mm"/.exec(svg)[1];
  ok(near(wmm, 190 * 1.04, 0.5) && /<path d="M/.test(svg), 'SVG seen along Y is the circle at its size (' + wmm + ' mm wide)');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const H = await import(path.join(REPO, 'tools/cli/headless/part.mjs'));
  const M = (await H.partModules()).man;
  await runMotionTraceTests({ ok, section: (m) => { if (VERBOSE) console.log(m); }, M });
  console.log(`motion trace: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
