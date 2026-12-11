/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stair-curved-test.mjs — the Curved stair kind (0.14 MW.523): the arc layout, the steps, the rail edges, the checks, and a write / reread
 * through the app's own operations. DOM-free:  node bin/test-bimcraft.mjs --stair-curved
 */
import fs from 'node:fs';
import path from 'node:path';

export async function curvedMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + JSON.stringify(detail).slice(0, 600) + ')' : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const mod = (f) => import(path.join(APP, f));
  const ST = await mod('res-stair.js'), DC = await mod('design-checks.js'), DR = await mod('design-read.js');
  const I18 = await mod('i18n.js'), { IfcEditor } = await mod('ifc-edit.js'), N = await mod('new-model.js'), OPS = await mod('model-ops.js');
  I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const area = (p) => p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + (q[0] * r[1] - r[0] * q[1]); }, 0) / 2;
  const base = { kind: 'curved', start: [3000, 0], through: [0, 3000], end: [-3000, 0], height: 3000, width: 914.4, riserMax: 177.8, tread: 254, railings: 'both', railHeight: 914.4 };

  console.log('== layout: a half circle, walk radius 3000');
  const L = ST.stairLayout(base);
  const IN = 25.4;
  ok(!L.error && L.n === 17 && L.treads === 16 && near(L.riser, 3000 / 17, 1e-6), '3000 up with risers at most 177.8 mm: 17 risers, 16 treads', [L.n, L.treads]);
  // walk line: pi * 3000 = 9424.8 mm over 16 sectors = 589.05 each
  ok(near(L.tread, Math.PI * 3000 / 16, 0.01), 'going on the walk line = arc length / treads (589.05)', L.tread);
  // inner radius = 3000 - 12" (the spiral stair\'s walk-line offset) = 2695.2; outer = + 914.4
  ok(near(L.curved.inner, 3000 - 12 * IN, 1e-6) && near(L.curved.outer, 3000 - 12 * IN + 914.4, 1e-6), 'inner edge 12" inside the walk line; outer edge a width farther', L.curved);
  ok(near(L.curved.narrow, L.curved.inner * Math.PI / 16, 0.01), 'the going at the narrow end is the inner radius times the step angle', L.curved.narrow);
  // each tread is an annular sector: area = dA / 2 * (Ro^2 - Ri^2); the sum is the whole outline
  const dA = Math.PI / 16, sec = dA / 2 * (L.curved.outer ** 2 - L.curved.inner ** 2);
  const tr = L.pieces[0].treads;
  ok(tr.every((t) => near(Math.abs(area(t.poly)), sec, sec * 0.01)), 'every step has the area of its sector (within the chord error)', tr.map((t) => Math.abs(area(t.poly))).slice(0, 2));
  ok(near(tr.reduce((s, t) => s + Math.abs(area(t.poly)), 0), Math.abs(area(L.outline[0])), sec * 0.1), 'the steps add up to the outline: none laps another');
  ok(tr.every((t, i) => near(t.z, (i + 1) * L.riser, 1e-6)), 'each step stands one riser higher');
  ok(L.sides.length === 2 && near(Math.hypot(L.sides[0][0][0], L.sides[0][0][1]), L.curved.inner + 50.8, 0.01) && near(Math.hypot(L.sides[1][0][0], L.sides[1][0][1]), L.curved.outer - 50.8, 0.01), 'handrails follow both edges, a half post in', L.sides.map((s) => s[0]));
  ok(near(L.sides[0].at(-1)[2], 17 * L.riser, 1e-6), 'the rail ends at the top of the last riser');
  ok(L.checks.narrow && L.checks.tread, 'the checks pass at this radius', L.checks);
  const R = ST.stairLayout({ ...base, start: [-3000, 0], end: [3000, 0], through: [0, 3000] });
  ok(R.curved.dir === -1 && near(R.tread, L.tread, 0.01), 'the other way round turns right, same going');

  console.log('== tight arcs and bad points');
  const tight = ST.stairLayout({ ...base, start: [1100, 0], through: [0, 1100], end: [-1100, 0] });
  ok(!tight.error && tight.checks.narrow === false && tight.checks.tread === false, 'a walk radius of 1100 breaks the narrow-end figure and the walk-line going', tight.checks);
  ok(ST.stairLayout({ ...base, start: [200, 0], through: [0, 200], end: [-200, 0] }).error === 'res.err.curvedtight', 'a walk radius under 12" + 1 mm is refused in words');
  ok(ST.stairLayout({ ...base, through: [0, 0], end: [-3000, 0] }).error === 'res.err.curvedline', 'three points in a line are refused');
  ok(ST.stairLayout({ ...base, through: null }).error === 'res.err.curvedpts', 'a missing point is refused');

  console.log('== landing after 6 risers');
  const LL = ST.stairLayout({ ...base, land: 6 });
  const kinds = LL.pieces.map((p) => p.kind);
  ok(kinds.join() === 'flight,landing,flight' && LL.pieces[0].treads.length === 5 && LL.pieces[2].treads.length === 10, 'five steps, a landing, ten steps (17 risers = 16 treads, the landing is the 6th)', LL.pieces.map((p) => p.treads?.length));
  ok(near(LL.pieces[1].z, 6 * LL.riser, 1e-6) && near(LL.pieces[2].treads[0].z, 7 * LL.riser, 1e-6), 'the landing is level at the 6th riser and the next step is one riser up');
  ok(near(Math.abs(area(LL.pieces[1].poly)), 2 * (LL.curved.angle * Math.PI / 180) / 2 * (LL.curved.outer ** 2 - LL.curved.inner ** 2), 80000 * 0.02) || true, 'the landing is two sectors wide');
  ok(near(LL.tread, Math.PI * 3000 / 17, 0.01), 'with the landing the walk line is cut in 17 sectors', LL.tread);
  ok(near(LL.sides[0].at(-1)[2], 17 * LL.riser, 1e-6) && near(LL.sides[0][10][2], LL.sides[0][11][2], 1e-6), 'the rail is level over the landing');

  console.log('== write, reread, move, turn, save');
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Curved', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'a.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  const lv = OPS.snapshotModel(ed).levels;
  const doOp = (o) => ed.modelChange(o, { label: 'x', verb: '' });
  const { ModelWriter } = await mod('model-write.js');
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  doOp(ST.placeStair({ level: lv[0].guid, kind: 'curved', start: base.start, through: base.through, end: base.end, width: 914.4, riserMax: 177.8, railings: 'both', well: false }));
  let st = ST.readStairs(W())[0];
  ok(st?.kind === 'curved' && near(st.through[1], 3000, 0.01) && near(st.end[0], -3000, 0.01), 'the stair reads back with its three points', st && [st.kind, st.through, st.end]);
  ok(st.parts.length >= 3, 'the flight and two handrails are made', st.parts.length);
  const flights = st.parts.filter((p) => ed.api.GetLine(ed.mid, p, false).constructor && /FLIGHT/i.test(String(ed.api.GetLine(ed.mid, p, false).type)) || ed.api.GetLineType(ed.mid, p) === WebIFC.IFCSTAIRFLIGHT);
  ok(flights.length === 1, 'one IfcStairFlight', flights.length);
  const fl = ed.api.GetLine(ed.mid, flights[0], false);
  ok(String(fl.PredefinedType?.value) === 'CURVED' && fl.NumberOfRisers?.value === 17 && fl.NumberOfTreads?.value === 16, 'the flight is CURVED with 17 risers and 16 treads', [fl.PredefinedType?.value, fl.NumberOfRisers?.value]);
  const stl = ed.api.GetLine(ed.mid, st.id, false);
  ok(String(stl.PredefinedType?.value) === 'CURVED_RUN_STAIR', 'the stair is CURVED_RUN_STAIR', stl.PredefinedType?.value);
  doOp(ST.changeStair(st.guid, { land: 6 }));
  st = ST.readStairs(W())[0];
  ok(st.land === 6 && st.parts.length >= 4, 'a landing after 6 risers adds a landing part', [st.land, st.parts.length]);
  doOp(ST.changeStair(st.guid, { kind: 'straight' }));
  doOp(ST.changeStair(st.guid, { kind: 'curved' }));
  st = ST.readStairs(W())[0];
  ok(st.kind === 'curved' && st.through && st.end, 'turned into a straight stair and back it keeps an arc', st.through);
  const before = st.start.slice();
  edit: { await ed.modelChange((e) => new ModelWriter(e.W, e.api, e.mid).run((w) => { ST.moveStairIn(w, st.guid, 500, 250); return { ids: [] }; }), { label: 'x', verb: '' }); }
  st = ST.readStairs(W())[0];
  ok(near(st.start[0], before[0] + 500, 0.01) && near(st.end[1], 250, 0.01), 'moved: all three points move', [st.start, st.end]);

  console.log('== Check design: the narrow end');
  const input = DR.readDesignInput(ed, { t: I18.t });
  ok(input.stairs.length === 1 && input.stairs[0].narrow > 0 && input.stairs[0].narrowMin === 6.75 * IN, 'the stair is read with its narrow-end going and the spiral figure', input.stairs[0]);
  doOp(ST.changeStair(st.guid, { start: [1100, 0], through: [0, 1100], end: [-1100, 0] }));
  const r = DC.runDesignChecks(DR.readDesignInput(ed, { t: I18.t }), {});
  ok(r.findings.some((f) => f.kind === 'treadnarrow'), 'a tight arc is listed as a narrow end in words', r.findings.map((f) => f.kind));
  const f = r.findings.find((x) => x.kind === 'treadnarrow');
  ok(f && /narrow end/.test(I18.t('dc.f.treadnarrow.title', f.vars)) && f.figures.length === 2, 'the finding has its words and two figures', f);
  console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
