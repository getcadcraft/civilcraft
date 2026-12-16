#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sketch-arcs.mjs — PartCraft's Arc tool, the ten ways to draw an arc plus Continue (0.9 FX.137): arcs/arcs.js geometry
 * through sketch-arcs.js into centre + start + end entities, the solver keeping them, relations (shared points, tangent on Continue,
 * a radius dimension), trim on the result, and the byte-identical shared copy.
 *   node tools/partcraft-test/test-sketch-arcs.mjs     (or runSketchArcTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runSketchArcTests({ ok, section, near }) {
  const imp = (f) => import(pathToFileURL(DEV + f).href);
  const S = await imp('sketch.js'), SA = await imp('sketch-arcs.js'), A = await imp('arcs/arcs.js'), T = await imp('sketch-tools.js');
  const { solveSketch } = await imp('solver.js');
  const PI = Math.PI;
  const P = (x, y) => ({ x, y });
  const snap = (x, y, ref = null) => ({ xy: [x, y], ref, on: null });
  const arcOf = (sk, id) => { const e = S.byId(sk, id); const g = S.arcAngles(sk, e); return { cx: g.c[0], cy: g.c[1], r: g.r, a0: g.a0, sweep: g.sweep }; };
  const draw = (id, v, opt = {}) => { const sk = S.newSketch(); const r = A.solve(id, v, opt); const m = SA.addSolvedArc(sk, r.arc, v.filter((q) => q && typeof q === 'object').map((q) => snap(q.x, q.y)), opt); return { sk, r, m }; };
  const ends = (sk, m) => ({ c: S.pointXY(sk, m.c), s: S.pointXY(sk, m.s), e: S.pointXY(sk, m.e) });
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  section('sketch arcs: the shared copy and the method list');
  ok(fs.readFileSync(DEV + 'arcs/arcs.js').equals(fs.readFileSync(path.join(REPO, 'lib/arcs/arcs.js'))), 'dev/arcs/arcs.js is byte-identical to lib/arcs/arcs.js');
  ok(SA.METHOD_ORDER.length === 11 && SA.METHOD_ORDER.every((m) => A.METHODS[m]), 'the eleven methods (ten + Continue) are all arcs.js methods');
  ok(Object.keys(SA.CMD_METHOD).length === 11 && SA.CMD_METHOD['tool-arc-sed'] === 'SED', 'each has a tool-arc-<id> command');
  const lang = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
  ok(SA.METHOD_ORDER.every((m) => lang['ui.sketch.arc.method.' + m.toLowerCase()] && lang['ui.tb.sketchmenu.arc_' + m.toLowerCase()] && lang['input.cmd.sketch.arc-' + m.toLowerCase()]), 'lang/en.json names every method (menu, command, prompt)');
  ok(Object.keys(lang).filter((k) => k.startsWith('ui.sketch.arc.') || k.includes('sketchmenu.arc_') || k.startsWith('input.cmd.sketch.arc-')).every((k) => lang['@context'][k]), 'every new key has its @context note');

  section('sketch arcs: each method makes the arc arcs.js solves (centre, start, end)');
  // expected: centre (0,0), r 5, from 0 to 90 degrees CCW, except where the method's meaning differs
  const cases = [
    ['3P', [P(5, 0), P(Math.SQRT1_2 * 5, Math.SQRT1_2 * 5), P(0, 5)]],
    ['SCE', [P(5, 0), P(0, 0), P(0, 9)]],
    ['SCA', [P(5, 0), P(0, 0), PI / 2]],
    ['SCL', [P(5, 0), P(0, 0), 5 * Math.SQRT2]],
    ['SEA', [P(5, 0), P(0, 5), PI / 2]],
    ['SED', [P(5, 0), P(0, 5), -PI / 2]],   // heading straight down from the start, ends up at (0,5): the arc round (0,0)? checked below by the tangent
    ['SER', [P(5, 0), P(0, 5), 5]],
    ['CSE', [P(0, 0), P(5, 0), P(0, 9)]],
    ['CSA', [P(0, 0), P(5, 0), PI / 2]],
    ['CSL', [P(0, 0), P(5, 0), 5 * Math.SQRT2]],
  ];
  for (const [id, v] of cases) {
    const { sk, r, m } = draw(id, v);
    const e = ends(sk, m), g = arcOf(sk, m.id), want = r.arc;
    ok(r.arc, id + ': solved');
    ok(near(g.cx, want.cx, 1e-9) && near(g.cy, want.cy, 1e-9) && near(g.r, want.r, 1e-9), id + ': the entity is on arcs.js\'s circle');
    ok(near(g.sweep, (want.a1 - want.a0 + 4 * PI) % (2 * PI) || 2 * PI, 1e-9), id + ': same sweep, counter-clockwise');
    ok(near(Math.hypot(e.s[0] - want.cx, e.s[1] - want.cy), want.r, 1e-9) && near(Math.hypot(e.e[0] - want.cx, e.e[1] - want.cy), want.r, 1e-9), id + ': start and end lie on the circle');
    if (id !== 'SED') ok(near(g.r, 5, 1e-9) && d(e.c, [0, 0]) < 1e-9 && near(g.sweep, PI / 2, 1e-9), id + ': centre (0,0), r 5, a quarter turn');
    ok(sk.entities.filter((x) => x.type === 'arc').length === 1 && S.byId(sk, m.id).type === 'arc', id + ': one arc entity of centre + start + end points');
  }
  { // SED: tangent at the start points down; the arc from (5,0) to (0,5) leaving downwards is the three-quarter arc round (0,0)? no: centre sits left of travel
    const { sk, r, m } = draw('SED', [P(5, 0), P(0, 5), -PI / 2]);
    const g = arcOf(sk, m.id);
    ok(near(g.r, 5, 1e-9) && d([g.cx, g.cy], [0, 0]) < 1e-9 && near(g.sweep, 3 * PI / 2, 1e-9), 'SED: heading down from (5,0) to (0,5) is the three-quarter arc round the origin');
  }
  { // negative angle and negative chord: the clockwise arc, stored CCW between the same ends
    const { sk, m } = draw('SCA', [P(5, 0), P(0, 0), -PI / 2]);
    const e = ends(sk, m);
    ok(d(e.s, [0, -5]) < 1e-9 && d(e.e, [5, 0]) < 1e-9, 'a negative angle: the clockwise arc, stored with its ends swapped');
    const w = draw('SER', [P(5, 0), P(0, 5), -5]);
    ok(near(arcOf(w.sk, w.m.id).sweep, 3 * PI / 2, 1e-9), 'a negative radius is the longer way round');
  }
  ok(A.solve('3P', [P(0, 0), P(1, 1), P(2, 2)]).error === 'line' && A.solve('SER', [P(0, 0), P(10, 0), 1]).error === 'radius' && A.solve('SCL', [P(1, 0), P(0, 0), 3]).error === 'chord' && A.solve('SEA', [P(1, 1), P(1, 1), 1]).error === 'same', 'the errors the tool reports (line, radius, chord, same) come from arcs.js');

  section('sketch arcs: relations, solver, dimensions, trim');
  {
    // points that were clicked on existing points are shared, not duplicated
    const sk = S.newSketch();
    const l = S.addLine(sk, [0, 0], [10, 0]);
    const v = [P(10, 0), P(10, 5), P(5, 5)];   // SCE-ish: use SEA from the line's end
    const res = A.solve('SEA', [P(10, 0), P(15, 5), PI / 2]);
    const before = sk.entities.length;
    const m = SA.addSolvedArc(sk, res.arc, [snap(10, 0, l.p2), snap(15, 5)]);
    ok(sk.constraints.some((c) => c.type === 'coincident' && c.refs.includes(l.p2) && c.refs.includes(m.s)), 'a start clicked on an existing point is tied to it by a coincident relation');
    ok(sk.constraints.filter((c) => c.type === 'coincident').length === 1 && sk.entities.length === before + 4, 'and nothing else is tied: the arc, its centre, start and end');
    const r = solveSketch(sk);
    ok(r && !r.conflicts?.length, 'the solver accepts it with no conflicts');
    ok(d(S.pointXY(sk, m.c), [res.arc.cx, res.arc.cy]) < 1e-6, 'a solve leaves the centre where arcs.js put it');
    // a point on a curve (snap.on) gets a coincident relation
    const sk2 = S.newSketch(); const l2 = S.addLine(sk2, [0, 0], [10, 0]);
    const a2 = A.solve('3P', [P(5, 0), P(7, 2), P(9, 0)]);
    const m2 = SA.addSolvedArc(sk2, a2.arc, [{ xy: [5, 0], ref: null, on: l2.id }, snap(7, 2), snap(9, 0)]);
    ok(sk2.constraints.some((c) => c.type === 'coincident' && c.refs.includes(l2.id)), 'a point snapped onto a line gets a point-on-curve relation');
    const off = SA.addSolvedArc(S.newSketch(), a2.arc, [{ xy: [5, 0], ref: 'x', on: null }], { auto: false });
    ok(off.joined === 0, 'autoRelations off: nothing is joined');
  }
  {
    // typed radius becomes a driving dimension (Start, End, Radius)
    const sk = S.newSketch();
    const res = A.solve('SER', [P(0, 0), P(6, 0), 5]);
    const m = SA.addSolvedArc(sk, res.arc, [snap(0, 0), snap(6, 0)], { radius: 5 });
    ok(sk.constraints.some((c) => c.type === 'radius' && c.refs[0] === m.id && near(c.value, 5)), 'a typed radius is a radius dimension on the arc');
    const s = solveSketch(sk);
    ok(!s?.conflicts?.length, 'and the sketch still solves');
  }
  {
    // trim and extend keep working on a made arc
    const sk = S.newSketch();
    const res = A.solve('3P', [P(-5, 0), P(0, 5), P(5, 0)]);
    const m = SA.addSolvedArc(sk, res.arc, [snap(-5, 0), snap(0, 5), snap(5, 0)]);
    const cut = S.addLine(sk, [0, -1], [0, 8]);
    let ok2 = true; try { T.trim(sk, m.id, [-3, 4]); } catch (e) { ok2 = false; }
    ok(ok2 && sk.entities.some((e) => e.type === 'arc'), 'trim works on an arc the tool made (crossing line)');
  }

  section('sketch arcs: Continue');
  {
    const sk = S.newSketch();
    ok(SA.continueFrom(sk) === null, 'nothing to continue in an empty sketch');
    const l = S.addLine(sk, [0, 0], [10, 0]);
    const f = SA.continueFrom(sk);
    ok(f && near(f.x, 10) && near(f.y, 0) && near(f.dir, 0) && f.ref === l.p2 && f.entity === l.id, 'after a line: its end, its heading and its point');
    S.addLine(sk, [3, 3], [4, 4], { construction: true });
    ok(SA.continueFrom(sk).entity === l.id, 'construction lines are skipped');
    const res = A.solve('CON', [P(15, 5)], { from: f });
    ok(res.arc && near(res.arc.r, 5, 1e-9) && d([res.arc.cx, res.arc.cy], [10, 5]) < 1e-9, 'Continue from a line heading +x to (15,5): a quarter circle about (10,5)');
    const m = SA.addSolvedArc(sk, res.arc, [snap(f.x, f.y, f.ref), snap(15, 5)], { tangentTo: f.entity });
    ok(sk.constraints.some((c) => c.type === 'coincident' && c.refs.includes(l.p2) && c.refs.includes(m.s)), 'the new arc starts in the line\'s end point (coincident)');
    ok(sk.constraints.some((c) => c.type === 'tangent'), 'with a tangent relation to the line');
    const s = solveSketch(sk);
    ok(!s?.conflicts?.length, 'the solver holds it');
    const g = arcOf(sk, m.id);
    ok(d([g.cx, g.cy], [10, 5]) < 1e-6 && near(g.r, 5, 1e-6), 'and the arc did not move');
    // then continue from the arc
    const f2 = SA.continueFrom(sk);
    ok(f2.entity === m.id && near(f2.x, 15, 1e-6) && near(f2.y, 5, 1e-6) && near(f2.dir, PI / 2, 1e-6), 'then from the arc: its end, heading +y');
    const r2 = A.solve('CON', [P(20, 10)], { from: f2 });
    ok(r2.arc && near(r2.arc.r, 5, 1e-9) && d([r2.arc.cx, r2.arc.cy], [20, 5]) < 1e-9, 'a second Continue, from the arc: a quarter circle the other way round (20,5)');
    ok(A.solve('CON', [P(15, 15)], { from: f2 }).arc === undefined, 'a point straight ahead of the heading is no arc');
  }
  // 0.14 MW.465: a tangent arc from inside the Line tool (sketch-line-arc.js; the solver is arcs.js 'CON', as the Tangent arc tool calls it)
  {
    section('sketch arcs: a tangent arc from the Line tool (MW.465)');
    const LA = await imp('sketch-line-arc.js');
    const mk = (a, b) => {
      const sk = S.newSketch(); const ln = S.addLine(sk, a, b);
      const ed = { tool: 'line', sk, reach: 1, view: { s: 1 }, autoRelations: true, lineArc: null, cursor: null, snapAt: null, downAt: null, msg: '',
        toScreen: (q) => [q[0], -q[1]], toSketch: (x, y) => [x, -y], cancelLongPress() {}, draw() {}, hideInput() {},
        snap: (x, y) => ({ xy: [x, -y] }), host: { commit: (l, fn) => { fn(sk); }, status(m) { ed.msg = m; } } };
      ed.step = { a: { xy: S.pointXY(sk, ln.p2), ref: ln.p2 }, exclude: new Set([ln.id, ln.p2]) };
      return { sk, ed, ln };
    };
    for (const [name, a, b, end] of [['up and right', [0, 0], [10, 0], [20, 10]], ['the other way round', [0, 0], [10, 0], [20, -10]], ['a line heading back (west)', [10, 0], [0, 0], [-10, 10]], ['a line heading north', [0, 0], [0, 10], [10, 20]]]) {
      const { sk, ed, ln } = mk(a, b);
      const from = ed.step.a.xy;
      ok(LA.startOf(ed) && LA.startOf(ed).entity === ln.id, name + ': the arc starts from the last segment');
      ok(!!LA.pending(Object.assign(ed, { lineArc: { moved: true } }), end), name + ': the preview has an arc'); ed.lineArc = null;
      const before = sk.entities.filter((e) => e.type === 'arc').length;
      ok(LA.place(ed, { xy: end }), name + ': the arc is placed');
      const arc = sk.entities.filter((e) => e.type === 'arc').slice(-1)[0];
      ok(sk.entities.filter((e) => e.type === 'arc').length === before + 1 && !!arc, name + ': one arc added');
      const g = S.arcAngles(sk, arc);
      const sp = S.pointXY(sk, arc.s), ep = S.pointXY(sk, arc.e);
      ok(d(sp, from) < 1e-9 || d(ep, from) < 1e-9, name + ': it touches the last point');
      ok(sk.constraints.some((c) => c.type === 'tangent' && c.refs.includes(ln.id) && c.refs.includes(arc.id)), name + ': tangent to the line');
      ok(solveSketch(sk) !== null, name + ': the solver takes it');
      ok(ed.step && d(S.pointXY(sk, ed.step.a.ref), end) < 1e-6 && [arc.s, arc.e].includes(ed.step.a.ref) && ed.step.back, name + ': the chain continues from the arc end (' + g.r.toFixed(3) + ')');
      const nx = LA.startOf(ed), da = S.pointXY(sk, ed.step.a.ref);
      ok(nx && nx.entity === arc.id && d([nx.x, nx.y], end) < 1e-6, name + ': a following arc starts tangent from this arc');
      const dirOk = () => { const bx = Math.cos(nx.dir), by = Math.sin(nx.dir); const cx = g.c[0], cy = g.c[1]; return Math.abs(bx * (da[0] - cx) + by * (da[1] - cy)) < 1e-6 * (1 + g.r); };
      ok(dirOk(), name + ': and its heading is tangent to the circle there');
    }
    {
      const { sk, ed } = mk([0, 0], [10, 0]);
      const o2 = LA.pending({ ...ed, lineArc: { moved: true } }, [20, -10]); const o = LA.place(ed, { xy: [20, 10] });
      ok(o && o2 && o2.arc.cy < 0 !== (S.arcAngles(sk, sk.entities.filter((e) => e.type === 'arc')[0]).c[1] < 0) , 'the two drag sides bend the other way (centres on opposite sides)');
    }
    {   // a point straight ahead is no arc, and nothing is added
      const { sk, ed } = mk([0, 0], [10, 0]);
      ok(!LA.place(ed, { xy: [30, 0] }) && sk.entities.every((e) => e.type !== 'arc') && /./.test(ed.msg), 'a point straight ahead says why and adds nothing');
    }
    {   // press near the last point, drag, release; a press elsewhere is not an arc
      const { sk, ed } = mk([0, 0], [10, 0]);
      ok(!LA.down(ed, { button: 0, pointerId: 1 }, 100, 100) && !ed.lineArc, 'a press away from the last point starts no arc');
      ok(LA.down(ed, { button: 0, pointerId: 1 }, 10, -3) && !!ed.lineArc, 'a press within reach of the last point starts one');
      ok(LA.move(ed, 10, -3) === false && LA.move(ed, 25, -10) === true, 'it is a drag only past the click threshold');
      ok(LA.cancel(ed) && !ed.lineArc && sk.entities.every((e) => e.type !== 'arc'), 'Esc drops only the arc');
      LA.down(ed, { button: 0, pointerId: 1 }, 10, 0);
      ok(LA.up(ed, 10, 0) === false, 'press and release in place is a plain click');
      LA.down(ed, { button: 0, pointerId: 1 }, 10, 0); LA.move(ed, 25, -10);
      ok(LA.up(ed, 25, -10) === true && sk.entities.some((e) => e.type === 'arc'), 'release places the arc');
    }
    {   // G toggles; undo goes back to the point before
      const { sk, ed, ln } = mk([0, 0], [10, 0]);
      ok(LA.toggle(ed) && ed.step.arc === true && LA.pending(ed, [20, 10]) && LA.toggle(ed) && !ed.step.arc && !LA.pending(ed, [20, 10]), 'G makes the next segment an arc, again a line');
      const first = ed.step;
      LA.place(ed, { xy: [20, 10] });
      const arc = sk.entities.find((e) => e.type === 'arc');
      for (const k of [arc.c, arc.s, arc.e, arc.id]) sk.entities.splice(sk.entities.findIndex((e) => e.id === k), 1);   // what undo does
      LA.heal(ed);
      ok(ed.step === first && ed.step.a.ref === ln.p2, 'undo of the arc leaves the chain open at the line end');
    }
  }


  section('sketch arcs: arc length dimension (MW.718)');
  {
    const P_ = await imp('part.js');
    const deg = (v) => v * PI / 180;
    const make = (sweep, r = 20) => { const sk = S.newSketch(); const m = S.addArc(sk, [0, 0], [r, 0], [r * Math.cos(deg(sweep)), r * Math.sin(deg(sweep))]); return { sk, m }; };
    const len = (sk, id) => { const g = S.arcAngles(sk, S.byId(sk, id)); return g.r * g.sweep; };
    for (const sweep of [60, 200]) {
      const { sk, m } = make(sweep);
      const k = S.addConstraint(sk, 'arclength', [m.id]);
      ok(near(k.value, 20 * deg(sweep), 1e-9), `measure: radius x sweep at ${sweep} degrees`);
      for (const want of [k.value * 0.5, k.value * 1.4, 40]) {
        k.value = want;
        const res = solveSketch(sk);
        ok(res.ok && !res.conflicts.length && near(len(sk, m.id), want, 1e-6), `solve from ${sweep} degrees to length ${want.toFixed(2)}: ${len(sk, m.id).toFixed(4)}`);
      }
    }
    { const { sk, m } = make(60); const k = S.addConstraint(sk, 'arclength', [m.id], 40); S.addConstraint(sk, 'radius', [m.id], 30);
      let res = solveSketch(sk);
      ok(res.ok && near(S.radiusOf(sk, S.byId(sk, m.id)), 30, 1e-6) && near(len(sk, m.id), 40, 1e-6) && near(S.arcAngles(sk, S.byId(sk, m.id)).sweep, 40 / 30, 1e-7), 'with radius 30: both hold, the sweep is 40/30 rad');
      sk.constraints.find((c) => c.type === 'radius').value = 20; res = solveSketch(sk);
      ok(res.ok && near(len(sk, m.id), 40, 1e-6) && near(S.radiusOf(sk, S.byId(sk, m.id)), 20, 1e-6), 'radius changed to 20: still 40 long');
      const before = JSON.stringify(sk.entities); k.value = 200; res = solveSketch(sk);
      ok(!res.ok && res.conflicts.length && res.status === 'over' && JSON.stringify(sk.entities) === before, 'longer than a full turn at a fixed radius: a conflict, the sketch stays');
      k.value = 120; res = solveSketch(sk); ok(res.ok && near(len(sk, m.id), 120, 1e-6), 'nearly a full turn (120 of 125.66) still solves: ' + len(sk, m.id).toFixed(4));
      k.value = 3; res = solveSketch(sk); ok(res.ok && near(len(sk, m.id), 3, 1e-6), 'and back down to 3'); }
    for (const [r, from, to] of [[20, 10, 340], [20, 340, 10], [20, 60, 300], [20, 300, 45]]) {
      const { sk, m } = make(from, r); S.addConstraint(sk, 'radius', [m.id], r); const k = S.addConstraint(sk, 'arclength', [m.id]); k.value = r * deg(to); const res = solveSketch(sk);
      ok(res.ok && near(len(sk, m.id), r * deg(to), 1e-6), `fixed radius, ${from} to ${to} degrees: ${(S.arcAngles(sk, S.byId(sk, m.id)).sweep * 180 / PI).toFixed(3)}`);
    }
    for (const v of [0, -5]) { const { sk, m } = make(60); let msg = ''; try { S.addConstraint(sk, 'arclength', [m.id], v); } catch (e) { msg = e.message; } ok(/more than zero|arclength_zero/.test(msg) && !sk.constraints.length, `${v} is refused in words: ${msg}`); }
    { const sk = S.newSketch(); const c = S.addCircle(sk, [0, 0], 10); let msg = ''; try { S.addConstraint(sk, 'arclength', [c.id]); } catch (e) { msg = e.message; }
      ok(/full circle|arclength_arc/.test(msg) && !S.applicable(sk, [c.id]).includes('arclength'), 'a full circle: not offered, refused in words'); }
    { const { sk, m } = make(60); ok(S.applicable(sk, [m.id]).includes('arclength') && S.applicable(sk, [m.id]).includes('radius'), 'an arc offers Radius and Arc length');
      const k = S.addConstraint(sk, 'arclength', [m.id], undefined, { driven: true });
      const q = S.byId(sk, m.e); q.x = 0; q.y = 20; solveSketch(sk, { pin: new Map([[m.e, [0, 20]]]) });
      ok(near(k.value, len(sk, m.id), 1e-9) && !near(k.value, 20 * deg(60), 1e-3), 'a reference arc length follows a dragged end'); }
    { const { sk, m } = make(200); const k = S.addConstraint(sk, 'arclength', [m.id], 40); solveSketch(sk);
      const part = P_.newPart('t'); P_.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
      const text = P_.toJSON(part), j = JSON.parse(text), back = P_.readPart(text);
      const b = back.features[0].sketch.constraints.find((c) => c.type === 'arclength');
      ok(j.version === 83 && b && near(b.value, 40, 1e-12) && solveSketch(back.features[0].sketch).ok && near(len(back.features[0].sketch, m.id), 40, 1e-6), 'file round trip: version 83, the dimension is back and drives');
      sk.constraints.splice(sk.constraints.indexOf(k), 1); ok(JSON.parse(P_.toJSON(part)).version < 83, 'without one the file keeps its older version'); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, n) => { if (c) pass++; else { fail++; console.log('FAIL ' + n); } };
  const section = (n) => console.log('\n== ' + n);
  const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
  await runSketchArcTests({ ok, section, near });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
