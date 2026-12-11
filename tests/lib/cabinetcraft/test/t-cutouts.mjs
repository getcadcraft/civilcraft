/* SPDX-License-Identifier: Apache-2.0 */
// Countertop cutouts: place by cabinet and by distances, each check, the list, the DXF, the estimate lines, the round trip, an old job without them.
const { ok, section, near, mine, EN } = globalThis.__ccTest;
const P = await mine('lib/project.js');
const A = await mine('lib/analyze.js');
const C = await mine('lib/cutouts.js');
const X = await mine('lib/export.js');

const sample = () => P.cleanProject(P.sampleProject ? P.sampleProject('mm') : { unit: 'mm', runs: [] });
const base = P.cleanProject({ unit: 'mm', runs: [{ id: 'A', wall: 'S', base: [{ kind: 'cab', tpl: 'base-door', w: 600 }, { kind: 'cab', tpl: 'base-sink', w: 900 }, { kind: 'gap', w: 600, counter: true }, { kind: 'cab', tpl: 'base-door', w: 600 }] }] });
const withK = (cutouts, p = base) => P.cleanProject({ ...p, cutouts });
const at = (a) => a.build.layout.counters[0].cutouts;

section('Cutouts: an old job has none');
{
  const a = A.analyze(base);
  ok(!('cutouts' in base) && a.build.layout.counters.length === 1 && at(a).length === 0, 'no cutouts member, none placed');
  ok(a.problems.every((p) => !p.code.startsWith('cutout.')), 'no cutout problems');
  const off = C.offerCutouts(base, a.build.layout);
  ok(off.length === 2 && off[0].kind === 'sink' && off[0].item === 1 && off[1].kind === 'cooktop' && off[1].item === 2, 'offers a sink over the sink cabinet and a cooktop over the gap, adds nothing', JSON.stringify(off));
}

section('Cutouts: the sample kitchen');
{
  const sp = P.sampleProject('mm'), off = C.offerCutouts(sp, A.analyze(sp).build.layout);
  ok(off.some((o) => o.kind === 'sink') && off.some((o) => o.kind === 'cooktop'), 'the sample kitchen offers a sink and a cooktop cutout');
  const k = C.defaultCutout('sink', 'mm', { id: 'K1', run: off.find((o) => o.kind === 'sink').run, item: off.find((o) => o.kind === 'sink').item });
  const a = A.analyze(P.cleanProject({ ...sp, cutouts: [k] })), pc = a.build.layout.counters.find((c) => (c.cutouts || []).length);
  ok(pc && a.problems.every((q) => !q.code.startsWith('cutout.')), 'added: placed on a piece with no warnings');
}

section('Cutouts: placed by cabinet and by distance');
{
  const sink = C.defaultCutout('sink', 'mm', { id: 'K1', run: 'A', item: 1 });
  const hob = C.defaultCutout('cooktop', 'mm', { id: 'K2', run: 'A', item: 2 });
  const tap = { id: 'K3', kind: 'tap', shape: 'circle', w: 35, run: 'A', item: 1, place: { by: 'dist', x: 1000, y: 580 } };
  const p = withK([sink, hob, tap]);
  ok(p.cutouts.length === 3, 'kept through cleanProject');
  const a = A.analyze(p), cs = a.build.layout.counters[0], [k1, k2, k3] = cs.cutouts;
  ok(near(k1.cx, 600 + 450 + (cs.x0 + 0)) || near(k1.cx, 1050), 'sink centred over the sink cabinet: x ' + k1.cx);
  ok(near(k1.cy, (cs.y0 + cs.y0 + cs.width) / 2) && near(k1.x1 - k1.x0, 800), 'centred across the depth');
  ok(near(k2.cx, 1500 + 300), 'cooktop over the gap: ' + k2.cx);
  ok(near(k3.toStart, 1000 - cs.x0 + cs.x0) && near(k3.toFront, 580), 'tap by distance: ' + k3.toStart + ' / ' + k3.toFront);
  const wide = A.analyze(withK([{ ...sink, w: 1200 }])).build.layout.counters[0].cutouts[0];
  ok(wide.w === 1200, 'typed size is used');
  // changing the sink cabinet's width: the centred opening follows, the typed one stays
  const p2 = P.cleanProject({ ...p, runs: [{ ...p.runs[0], base: p.runs[0].base.map((it, i) => (i === 1 ? { ...it, w: 1000 } : it)) }] });
  const b = A.analyze(p2).build.layout.counters[0].cutouts;
  ok(near(b[0].cx, 600 + 500) && near(b[2].toStart, 1000), 'width change: centred follows (' + b[0].cx + '), typed stays');
}

section('Cutouts: checks');
{
  const run = (k, extra = []) => A.analyze(withK([k, ...extra]), { t: (key) => key }).problems.filter((q) => q.code.startsWith('cutout.')).map((q) => q.code);
  const sink = C.defaultCutout('sink', 'mm', { id: 'K1', run: 'A', item: 1 });
  ok(run(sink).length === 0, 'a centred sink is fine');
  ok(run({ ...sink, place: { by: 'dist', x: 900, y: 20 } }).includes('cutout.edge'), 'sink 20 mm from the front edge warns');
  ok(run({ ...sink, place: { by: 'dist', x: 0, y: 100 } }).includes('cutout.edge'), 'at the start end: edge');
  ok(run({ ...sink, place: { by: 'dist', x: -30, y: 100 } }).includes('cutout.out'), 'past the end: out');
  ok(run({ ...sink, place: { by: 'dist', x: 1000, y: 100 } }, [{ id: 'K2', kind: 'free', shape: 'rect', w: 100, d: 100, run: 'A', item: 1, place: { by: 'dist', x: 1820, y: 100 } }]).includes('cutout.near'), 'two openings close: near');
  ok(run({ ...sink, w: 1000 }).includes('cutout.wide'), 'wider than the cabinet below');
  ok(run({ id: 'K4', kind: 'tap', shape: 'circle', w: 35, run: 'A', item: 1, place: { by: 'dist', x: 1000, y: 200 } }).includes('cutout.tap'), 'a tap hole with no sink');
  ok(run({ ...sink, item: 9 }).includes('cutout.lost'), 'an opening whose item is gone is reported');
  const dr = P.cleanProject({ unit: 'mm', runs: [{ id: 'A', wall: 'S', base: [{ kind: 'cab', tpl: 'base-drawers3', w: 900 }] }], cutouts: [{ ...sink, item: 0 }] });
  ok(A.analyze(dr, { t: (k) => k }).problems.some((q) => q.code === 'cutout.drawer' && q.severity === 'note'), 'drawer note (cabinet type)');
  ok(Object.keys(EN).filter((k) => k.startsWith('prob.cutout.')).length === 8, 'all eight problem words exist');
  const own = P.cleanProject({ ...withK([{ ...sink, place: { by: 'dist', x: 900, y: 60 } }]), counter: { ...base.counter, cutMin: 70 } });
  ok(A.analyze(own, { t: (k) => k }).problems.some((q) => q.code === 'cutout.edge'), 'the distance is the job\'s own (70 mm)');
}

section('Cutouts: list, DXF, estimate, round trip');
{
  const sink = C.defaultCutout('sink', 'mm', { id: 'K1', run: 'A', item: 1, mount: 'under' });
  const hob = C.defaultCutout('cooktop', 'mm', { id: 'K2', run: 'A', item: 2 });
  const tap = { id: 'K3', kind: 'tap', shape: 'circle', w: 35, run: 'A', item: 1, place: { by: 'dist', x: 1000, y: 580 } };
  const p = withK([sink, hob, tap]);
  const a = A.analyze(p);
  const rows = C.counterRows(a.build);
  ok(rows.filter((r) => r.type === 'cutout').length === 3 && rows[0].cutouts === 3, 'list: piece with three cutouts');
  const csv = C.counterListCsv(a.build);
  ok(csv.split('\r\n').length === 6 && csv.includes('K3,') && /K1,/.test(csv), 'CSV lines');
  const dxf = C.counterDxf(a.build, 'C01');
  ok(dxf.includes('CC-CUTOUT') && (dxf.match(/\nCIRCLE\n/g) || []).length === 1 && (dxf.match(/LWPOLYLINE/g) || []).length === 3 && dxf.endsWith('EOF\n'), 'DXF: piece + 2 rects + 1 circle');
  const k1 = a.build.layout.counters[0].cutouts[0];
  const pr = 2 * (800 + 450) - (8 - 2 * Math.PI) * 20;
  ok(near(k1.polished, pr, 1e-3), 'undermount polished edge ' + k1.polished.toFixed(2) + ' mm');
  const e = a.est, by = Object.fromEntries(e.rows.filter((r) => r.key.startsWith('cutout:') || r.key === 'polished').map((r) => [r.key, r]));
  ok(by['cutout:sink'].amount === 45 && by['cutout:cooktop'].amount === 40 && by['cutout:tap'].amount === 8 && by['cutout:sink'].placeholder, 'estimate: per-opening rates, placeholders');
  ok(near(by.polished.amount, Math.round(pr / 1000 * 30 * 100) / 100, 0.01), 'estimate: polished edge per metre ' + by.polished.amount);
  const back = P.cleanProject(JSON.parse(X.jobJson(p)));
  ok(JSON.stringify(back.cutouts) === JSON.stringify(p.cutouts), 'save and reopen: identical');
  const inch = P.cleanProject({ ...p, unit: 'in' });
  ok(Array.isArray(inch.cutouts), 'inch job keeps them');
  ok(!('cutouts' in P.cleanProject(JSON.parse(X.jobJson(base)))), 'a job without them writes no member');
  ok(P.cleanProject({ ...base, cutouts: [{ kind: 'sink', w: -1, run: 'A', item: 1 }, 'x', null, { kind: 'bad', w: 5, run: 'A', item: 1 }] }).cutouts === undefined, 'bad entries dropped');
}
