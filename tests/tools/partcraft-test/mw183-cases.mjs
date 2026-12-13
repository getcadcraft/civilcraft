/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mw183-cases.mjs — 0.14 MW.183, run by test-bodies.mjs (the reference kernel) and test-krn-bodies.mjs (Exact Solids): Move body
 * frame to frame, align by edges and round faces, face align with a gap (touching / flush), Space evenly, and the file format.
 * `build(part)` is the kernel's build (it may return a promise). Every number is worked out in the comment beside it.
 */
export async function runFrameCases({ ok, section, build, S, P, BD, B, label }) {
  const front = { kind: 'base', name: 'front' };
  const near = (a, b, t = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= t);
  const boxOf = (r, id) => { const b = r.bodies.find((x) => x.id === id); return b ? [...b.bbox.min, ...b.bbox.max] : []; };
  const say = (r, id) => boxOf(r, id).map((v) => +v.toFixed(5)).join(', ');
  const msg = (r, f) => r.results.get(f.id)?.message || '';
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const ext = (part, draw, depth, extra = {}) => { const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); return { sk: s, f: P.addFeature(part, 'extrude', { sketch: s.id, depth, ...extra }) }; };
  /** A = [0,100]×[0,50]×[0,20], B = [60,140]×[10,40]×[0,30] as its own body. */
  const twoBoxes = () => {
    const part = P.newPart('Frames');
    const a = ext(part, (sk) => S.addRect(sk, [0, 0], [100, 50]), 20);
    const b = ext(part, (sk) => S.addRect(sk, [60, 10], [140, 40]), 30, { op: 'new' });
    return { part, A: a.f, Bx: b.f, sa: a.sk };
  };
  /** The straight edge of a built part between two points → its record. */
  const edge = (r, p, q) => {
    const e = r.edges.find((x) => x.type === 'line' && ((near(x.a, p) && near(x.b, q)) || (near(x.a, q) && near(x.b, p))));
    if (!e) throw new Error(`no edge ${p} to ${q}`);
    return e;
  };
  const ref = (r, p, q) => B.edgeRef(edge(r, p, q));
  const corner = (r, o, x, y) => ({ kind: 'corner', x: ref(r, o, x), y: ref(r, o, y) });

  section(`MW.183 ${label}: Move body, frame to frame`);
  {
    const { part, A, Bx, sa } = twoBoxes();
    const r0 = await build(part);
    // from: B's corner (60,10,0), x = +X, y = +Y. to: A's corner (100,50,20), x = −X, y = −Y (z = +Z).
    // A point (60+u, 10+v, w) of B goes to (100−u, 50−v, 20+w): u 0…80, v 0…30, w 0…30 → [20,100]×[20,50]×[20,50]
    const m = P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'frames', fromFrame: corner(r0, [60, 10, 0], [140, 10, 0], [60, 40, 0]), toFrame: corner(r0, [100, 50, 20], [0, 50, 20], [100, 0, 20]), ox: 0, oy: 0, oz: 0, rx: 0, ry: 0, rz: 0 });
    let r = await build(part);
    ok(near(boxOf(r, Bx.id), [20, 20, 20, 100, 50, 50]), `corner onto corner: B at [20,100]×[20,50]×[20,50] (${say(r, Bx.id)}) ${why(r)}`);
    const mv = r.results.get(m.id).move;
    ok(mv && near(mv.from.o, [60, 10, 0]) && near(mv.to.o, [100, 50, 20]) && near(mv.to.x, [-1, 0, 0]) && near(mv.to.y, [0, -1, 0]) && near(mv.to.z, [0, 0, 1]), 'the build reports both frames (right-handed: z = x × y)');
    // offset X 2 along the target's x (= world −X) and turn Z 90: local (u,v,w) → (2−v, u, w) → world (98+v, 50−u, 20+w)
    m.ox = 2; m.rz = 90; r = await build(part);
    ok(near(boxOf(r, Bx.id), [98, -30, 20, 128, 50, 50]), `offset X 2, turn Z 90: [98,128]×[−30,50]×[20,50] (${say(r, Bx.id)})`);
    // turn order: X first, then Z: (u,v,w) → (u,−w,v) → (w,u,v) → world (100−w, 50−u, 20+v)
    m.ox = 0; m.rx = 90; r = await build(part);
    ok(near(boxOf(r, Bx.id), [70, -30, 20, 100, 50, 50]), `turn X 90 then Z 90: [70,100]×[−30,50]×[20,50] (${say(r, Bx.id)})`);
    m.rx = 0; m.rz = 0;
    // an earlier feature edited: A 100 → 120 wide, its corner goes to (120,50,20) and B follows: [40,120]
    sa.sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((p) => { p.x = 120; });
    r = await build(part);
    ok(near(boxOf(r, Bx.id), [40, 20, 20, 120, 50, 50]), `A widened to 120 upstream: B follows to [40,120] (${say(r, Bx.id)}) ${why(r)}`);
    m.copy = true; r = await build(part);
    ok(r.bodies.length === 3 && near(boxOf(r, Bx.id), [60, 10, 0, 140, 40, 30]) && near(boxOf(r, `${Bx.id}@${m.id}#1`), [40, 20, 20, 120, 50, 50]), 'Copy: the original stays and the copy is a new body');
    ok(P.dependsOn(m).includes(A.id) && P.dependsOn(m).includes(Bx.id), 'the step depends on both bodies\' features');

    // a face and an edge: A's top face, its edge y = 50 from the end at x = 120: the same frame as the corner above
    m.copy = false;
    const r1 = await build({ ...part, features: part.features.slice(0, -1) });
    const e = edge(r1, [120, 50, 20], [0, 50, 20]), top = r1.faces.find((x) => x.name === `${A.id}.end`);
    m.toFrame = { kind: 'face', face: B.faceRef(top), edge: B.edgeRef(e), end: near(e.a, [120, 50, 20]) ? 0 : 1 };
    r = await build(part);
    ok(near(boxOf(r, Bx.id), [40, 20, 20, 120, 50, 50]), `a face and an edge give the same frame (${say(r, Bx.id)}) ${why(r)}`);
    // three points: origin (0,0,100), x towards +Y, the xy side towards −X: (60+u, 10+v, w) → (−v, u, 100+w)
    const at = (p) => ({ kind: 'fixed', p });
    m.toFrame = { kind: 'points', origin: at([0, 0, 100]), x: at([0, 10, 100]), xy: at([-5, 3, 100]) };
    r = await build(part);
    ok(near(boxOf(r, Bx.id), [-30, 0, 100, 0, 80, 130]), `three points: [−30,0]×[0,80]×[100,130] (${say(r, Bx.id)}) ${why(r)}`);
    m.toFrame = { kind: 'points', origin: at([0, 0, 0]), x: at([1, 1, 1]), xy: at([3, 3, 3]) };
    r = await build(part);
    ok(r.results.get(m.id).status === 'error' && /in line/.test(msg(r, m)), `three points in line are refused: "${msg(r, m)}"`);
    m.toFrame = { kind: 'corner', x: ref(r1, [0, 0, 0], [120, 0, 0]), y: ref(r1, [0, 50, 20], [120, 50, 20]) };
    r = await build(part);
    ok(r.results.get(m.id).status === 'error' && /do not meet/.test(msg(r, m)), `two edges that do not meet are refused: "${msg(r, m)}"`);
  }

  section(`MW.183 ${label}: align by edges, round faces and axes; gap, touching, flush`);
  {
    // a plate with a through hole r 5 at (30,25) along Z, and a pin r 4 lying along X: from x 200 to 240, axis at y 100, z 7
    const part = P.newPart('Pin');
    const a = ext(part, (sk) => { S.addRect(sk, [0, 0], [100, 50]); S.addCircle(sk, [30, 25], 5); }, 20);
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 200 });
    const csk = S.newSketch();
    const probe = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: csk });
    // where the sketch's own axes point is the plane's business: the pin's centre is read back from the build
    S.addCircle(csk, [100, 7], 4);
    const pin = P.addFeature(part, 'extrude', { sketch: probe.id, depth: 40, op: 'new' });
    const r0 = await build(part);
    const p0 = boxOf(r0, pin.id);
    const zc = (p0[2] + p0[5]) / 2;
    ok(near([p0[3] - p0[0], p0[4] - p0[1], p0[5] - p0[2]], [40, 8, 8], 1e-4), `the pin lies along X (${say(r0, pin.id)}) ${why(r0)}`);
    const round = (r, rad) => r.faces.find((x) => x.type === 'cylinder' && Math.abs((x.r ?? rad) - rad) < 1e-6 && x.name.startsWith(rad === 4 ? pin.id : a.f.id));
    const m = P.addFeature(part, 'movebody', { bodies: [pin.id], mode: 'align', align: 'line', lines: [{ kind: 'round', face: B.faceRef(round(r0, 4)) }, { kind: 'round', face: B.faceRef(round(r0, 5)) }] });
    let r = await build(part);
    // turned to stand along Z about its own middle, then across to (30,25): [26,34]×[21,29], 40 long about the old z centre
    ok(near(boxOf(r, pin.id), [26, 21, zc - 20, 34, 29, zc + 20], 1e-4), `pin onto hole: one axis at (30,25) (${say(r, pin.id)}) ${why(r)}`);
    m.lines = [m.lines[0], { kind: 'world', axis: 'z' }];
    r = await build(part);
    ok(near(boxOf(r, pin.id), [-4, -4, zc - 20, 4, 4, zc + 20], 1e-4), `pin onto the world Z axis (${say(r, pin.id)}) ${why(r)}`);
  }
  {
    // B's edge along X (60…140, y 10, z 30) onto A's upright edge at x 0, y 0
    const { part, Bx } = twoBoxes();
    const r0 = await build(part);
    P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'align', align: 'line', lines: [{ kind: 'edge', edge: ref(r0, [60, 10, 30], [140, 10, 30]) }, { kind: 'edge', edge: ref(r0, [0, 0, 0], [0, 0, 20]) }] });
    const r = await build(part);
    // the edge's middle (100,10,30) goes across to (0,0,30) and the edge stands up: z −10 … 70
    const on = r.edges.some((x) => x.type === 'line' && Math.hypot(x.a[0], x.a[1]) < 1e-6 && Math.hypot(x.b[0], x.b[1]) < 1e-6 && Math.abs(Math.abs(x.a[2] - x.b[2]) - 80) < 1e-6 && Math.abs((x.a[2] + x.b[2]) / 2 - 30) < 1e-6);
    ok(on, `edge onto edge: parallel and in line, from z −10 to 70 (${say(r, Bx.id)}) ${why(r)}`);
  }
  {
    const { part, A, Bx } = twoBoxes();
    const r0 = await build(part);
    const face = (id) => B.refForName(`${id}.end`);
    const m = P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'align', planes: [face(Bx.id), face(A.id)], gap: 0.2 });
    ok(r0.bodies.length === 2, 'two bodies');
    // touching: B's top turned to look down at A's top (z 20), 0.2 above it: z 20.2 … 50.2
    let r = await build(part);
    let b = boxOf(r, Bx.id);
    ok(near([b[2], b[5]], [20.2, 50.2]), `gap 0.2, touching: B over A at z 20.2…50.2 (${say(r, Bx.id)}) ${why(r)}`);
    m.flip = true; r = await build(part); b = boxOf(r, Bx.id);
    // flush: facing the same way, B's top 0.2 above A's: z −9.8 … 20.2
    ok(near([b[2], b[5]], [-9.8, 20.2]), `gap 0.2, flush: B's top at z 20.2 facing up (${say(r, Bx.id)})`);
    m.gap = 0; r = await build(part); b = boxOf(r, Bx.id);
    ok(near([b[2], b[5]], [-10, 20]), `flush with no gap: one plane (${say(r, Bx.id)})`);
  }

  section(`MW.183 ${label}: Space evenly`);
  {
    const part = P.newPart('Space');
    const at = [[0, 10], [15, 35], [80, 85], [100, 110]];
    const ids = at.map(([x0, x1], i) => ext(part, (sk) => S.addRect(sk, [x0, 0], [x1, 10]), 5, i ? { op: 'new' } : {}).f.id);
    // picked out of order: the direction decides which are the ends
    const m = P.addFeature(part, 'movebody', { bodies: [ids[2], ids[0], ids[3], ids[1]], mode: 'space', axis: { kind: 'world', axis: 'x' } });
    let r = await build(part);
    // free = 100 − 10 − (20 + 5) = 65 over three gaps
    const g = 65 / 3, want = [[0, 10], [10 + g, 30 + g], [30 + 2 * g, 35 + 2 * g], [100, 110]];
    ok(ids.every((id, i) => near([boxOf(r, id)[0], boxOf(r, id)[3]], want[i])), `four bodies along X: gaps of 65/3, the ends where they were (${ids.map((id) => boxOf(r, id)[0].toFixed(4)).join(' ')}) ${why(r)}`);
    ok(Math.abs(r.results.get(m.id).move.gap - g) < 1e-9, `the step reports the gap ${r.results.get(m.id).move?.gap}`);
    m.axis = { kind: 'fixed', o: [0, 0, 0], d: [-1, 0, 0] }; r = await build(part);
    ok(ids.every((id, i) => near([boxOf(r, id)[0], boxOf(r, id)[3]], want[i])), 'the same against the direction');
    m.bodies = ids.slice(0, 2); r = await build(part);
    ok(r.results.get(m.id).status === 'error' && /three or more/.test(msg(r, m)), `two bodies are refused: "${msg(r, m)}"`);
  }

  section(`MW.183 ${label}: files`);
  {
    const { part, A, Bx } = twoBoxes();
    P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'translate', dx: 3 });
    P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'align', planes: [B.refForName(`${Bx.id}.end`), B.refForName(`${A.id}.end`)], flip: true });
    const once = P.toJSON(P.readPart(P.toJSON(part)));
    ok(P.toJSON(P.readPart(once)) === once && !/"(fromFrame|toFrame|ox|rz|gap|align|lines)":/.test(once) && JSON.parse(once).version === 3, 'a part with the earlier moves reads and saves the same text, no new field, version 3');
    const r0 = await build(part);
    const m = P.addFeature(part, 'movebody', { bodies: [A.id], mode: 'frames', fromFrame: corner(r0, [0, 0, 0], [100, 0, 0], [0, 50, 0]), toFrame: { kind: 'points', origin: { kind: 'fixed', p: [0, 0, 0] }, x: { kind: 'fixed', p: [1, 0, 0] }, xy: { kind: 'fixed', p: [0, 1, 0] } }, ox: 4, oy: 0, oz: 0, rx: 0, ry: 0, rz: 15 });
    const text = P.toJSON(part), back = P.readPart(text), g = back.features.find((x) => x.id === m.id);
    ok(JSON.parse(text).version === 21 && JSON.stringify(g.fromFrame) === JSON.stringify(m.fromFrame) && JSON.stringify(g.toFrame) === JSON.stringify(m.toFrame) && g.ox === 4 && g.rz === 15 && g.mode === 'frames', 'a frames move saves, says the newer version and reads back');
    const bad = (fn, what) => { const q = JSON.parse(text); fn(q.features.find((x) => x.id === m.id)); let e = null; try { P.readPart(JSON.stringify(q)); } catch (x) { e = x; } ok(!!e, `a tampered file is refused (${what}): ${e?.message || 'it opened'}`); };
    bad((f) => { f.fromFrame.kind = 'sphere'; }, 'frame kind');
    bad((f) => { f.ox = 1e12; }, 'offset');
    bad((f) => { f.align = 'point'; }, 'align');
    bad((f) => { f.lines = [{ kind: 'edge' }]; }, 'a line with no edge');
  }
  // ---- 0.14 MW.555 lane 1: a straight edge onto a flat face or a main plane
  section(`MW.555 ${label}: Move body, edge onto a face or a main plane`);
  {
    const { part, A, Bx } = twoBoxes();
    const r0 = await build(part);
    P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'rotate', axis: { kind: 'world', axis: 'y' }, angle: 20 });   // B turned 20° about Y
    const rt = await build(part);
    // B's edges that were along X are now tilted by 20°: length 80, z differs by 80·sin 20° = 27.3616
    const tilt = rt.edges.find((x) => x.type === 'line' && Math.abs(Math.hypot(...x.a.map((v, i) => v - x.b[i])) - 80) < 1e-6 && Math.abs(Math.abs(x.a[2] - x.b[2]) - 80 * Math.sin(20 * Math.PI / 180)) < 1e-5);
    ok(!!tilt, 'a tilted edge of B, 80 long, 27.36 high');
    const onto = (extra, plane) => P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'align', align: 'edgeface', lines: [{ kind: 'edge', edge: B.edgeRef(tilt) }], planes: [plane, plane], ...extra });
    const top = B.refForName(`${A.id}.end`);
    const m = onto({}, top);
    let r = await build(part);
    const inTop = (z) => r.edges.some((x) => x.type === 'line' && Math.abs(Math.hypot(...x.a.map((v, i) => v - x.b[i])) - 80) < 1e-6 && Math.abs(x.a[2] - z) < 1e-6 && Math.abs(x.b[2] - z) < 1e-6);
    ok(r.results.get(m.id)?.status === 'ok' && inTop(20), `edge onto A's top face: the edge lies at z 20, parallel, still 80 long (${say(r, Bx.id)}) ${why(r)}`);
    m.gap = 2; r = await build(part);
    ok(inTop(22) || inTop(18), `Gap 2: the edge is 2 off the face (${say(r, Bx.id)}) ${why(r)}`);
    // the same edge already lying in the face does not turn the body: run it again from where it is
    const b1 = boxOf(r, Bx.id); m.gap = 2; const r2 = await build(part);
    ok(near(boxOf(r2, Bx.id), b1), 'a second build gives the same place');
    delete m.gap; P.removeFeature?.(part, m.id);
  }
  {
    const { part, Bx } = twoBoxes();
    const r0 = await build(part);
    // B's edge (60,10,30)-(60,40,30) lies in z 30: already parallel to XY, so nothing turns: a move down by 30 puts it in the plane z 0
    const e = edge(r0, [60, 10, 30], [60, 40, 30]);
    const m = P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'align', align: 'edgeface', lines: [{ kind: 'edge', edge: B.edgeRef(e) }], planes: [{ kind: 'base', name: 'front' }, { kind: 'base', name: 'front' }] });
    const r = await build(part);
    ok(near(boxOf(r, Bx.id), [60, 10, -30, 140, 40, 0]), `an edge already parallel: the body does not turn, it drops 30 onto the plane (${say(r, Bx.id)}) ${why(r)}`);
    // an edge square to the plane is refused in words
    const up = edge(r0, [60, 10, 0], [60, 10, 30]);
    m.lines = [{ kind: 'edge', edge: B.edgeRef(up) }];
    const r3 = await build(part);
    ok(r3.results.get(m.id)?.status === 'error' && /square/.test(msg(r3, m)), `an edge square to the plane is refused: "${msg(r3, m)}"`);
    m.lines = [{ kind: 'edge', edge: B.edgeRef(e) }]; m.planes = [];
    const r4 = await build(part);
    ok(r4.results.get(m.id)?.status === 'error', `no face picked is refused: "${msg(r4, m)}"`);
    const text = P.toJSON(part), back = P.readPart(text), g = back.features.find((x) => x.id === m.id);
    ok(g.align === 'edgeface' && JSON.parse(text).version >= 21, 'edge onto face saves with a newer version and reads back');
  }
  // ---- 0.14 MW.555 lane 2: Match size (a Scale body step that follows another body)
  section(`MW.555 ${label}: Scale body, Match size`);
  {
    const { part, A, Bx } = twoBoxes();
    const r0 = await build(part);
    const bBox = (r) => boxOf(r, Bx.id);
    const long = edge(r0, [60, 10, 0], [140, 10, 0]), ref100 = edge(r0, [0, 0, 0], [100, 0, 0]);
    const m = P.addFeature(part, 'scalebody', { bodies: [Bx.id], match: { a: { edge: B.edgeRef(long) }, b: { edge: B.edgeRef(ref100) }, along: false } });
    let r = await build(part);
    // 80 -> 100 is 1.25 in all three directions about B's centre (100, 25, 15): x 50..150, y 25 +- 18.75, z 15 +- 18.75
    ok(r.results.get(m.id)?.status === 'ok' && near(bBox(r), [50, 6.25, -3.75, 150, 43.75, 33.75], 1e-4), `edge to edge, even: B is 100 long, scaled 1.25 about its centre (${say(r, Bx.id)}) ${why(r)}`);
    m.match.along = true; r = await build(part);
    ok(near(bBox(r), [50, 10, 0, 150, 40, 30], 1e-4), `edge to edge, along one direction: only x changes (${say(r, Bx.id)}) ${why(r)}`);
    const plane = (rr, id, ax, v) => rr.faces.find((x) => x.type === 'plane' && x.name.startsWith(id) && Math.abs(Math.abs(x.n[ax]) - 1) < 1e-9 && Math.abs(x.at[ax] - v) < 1e-6);
    m.fixed = B.faceRef(plane(r0, Bx.id, 2, 0)); m.match.along = false; r = await build(part);
    ok(r.results.get(m.id)?.status === 'ok' && near(bBox(r), [50, 6.25, 0, 150, 43.75, 37.5], 1e-4), `a fixed face (z 0) stays: z 0..37.5 (${say(r, Bx.id)}) ${why(r)}`);
    delete m.fixed;
    // the distance between two parallel faces: B's x faces 80 apart, A's 100 apart, along x
    m.match = { a: { faces: [B.faceRef(plane(r0, Bx.id, 0, 60)), B.faceRef(plane(r0, Bx.id, 0, 140))] }, b: { faces: [B.faceRef(plane(r0, A.id, 0, 0)), B.faceRef(plane(r0, A.id, 0, 100))] }, along: true };
    r = await build(part);
    ok(r.results.get(m.id)?.status === 'ok' && near(bBox(r), [50, 10, 0, 150, 40, 30], 1e-4), `distance between faces along x: only that size changes (${say(r, Bx.id)}) ${why(r)}`);
    // the refusals
    m.match = { a: { edge: B.edgeRef(long) }, b: { edge: B.edgeRef(edge(r0, [60, 10, 0], [60, 40, 0])) }, along: false };
    r = await build(part);
    ok(r.results.get(m.id)?.status === 'error' && /depend/.test(msg(r, m)), `a size on the same body is refused: "${msg(r, m)}"`);
    m.match = { a: { edge: B.edgeRef(long) }, b: { faces: [B.faceRef(plane(r0, A.id, 0, 0)), B.faceRef(plane(r0, A.id, 0, 100))] }, along: false };
    r = await build(part);
    ok(r.results.get(m.id)?.status === 'error' && /kind/.test(msg(r, m)), `an edge matched to a distance is refused: "${msg(r, m)}"`);
    m.match = { a: null, b: null, along: false };
    r = await build(part);
    ok(r.results.get(m.id)?.status === 'error', `no sizes picked is refused: "${msg(r, m)}"`);
    // file: version 21, reads back the same, tampering is refused
    m.match = { a: { edge: B.edgeRef(long) }, b: { edge: B.edgeRef(ref100) }, along: true };
    const text = P.toJSON(part), back = P.readPart(text), g = back.features.find((x) => x.id === m.id);
    ok(JSON.parse(text).version >= 21 && JSON.stringify(g.match) === JSON.stringify(m.match), 'Match size saves with the newer version and reads back');
    ok(P.toJSON(P.readPart(P.toJSON(back))) === P.toJSON(back), 'and saves the same text again');
    const q = JSON.parse(text); q.features.find((x) => x.id === m.id).match.a = { faces: [1] };
    let e = null; try { P.readPart(JSON.stringify(q)); } catch (x) { e = x; }
    ok(!!e, `a tampered match is refused: ${e?.message || 'it opened'}`);
  }
  {
    // a diameter: a 20 pin (r 10) matched to a 25 hole (r 12.5) in another body; only Even is allowed; follows the hole
    const part = P.newPart('Pin');
    const pin = ext(part, (sk) => S.addCircle(sk, [0, 0], 10), 20);
    const hole = ext(part, (sk) => S.addCircle(sk, [60, 0], 12.5), 20, { op: 'new' });
    const r0 = await build(part);
    const rnd = (rr, id) => rr.faces.find((x) => x.type === 'cylinder' && x.name.startsWith(id));
    const m = P.addFeature(part, 'scalebody', { bodies: [pin.f.id], match: { a: { face: B.faceRef(rnd(r0, pin.f.id)) }, b: { face: B.faceRef(rnd(r0, hole.f.id)) }, along: false } });
    let r = await build(part);
    const w = (rr) => { const b = boxOf(rr, pin.f.id); return b[3] - b[0]; };
    ok(r.results.get(m.id)?.status === 'ok' && Math.abs(w(r) - 25) < 1e-4, `the pin reads 25 across (${say(r, pin.f.id)}) ${why(r)}`);
    hole.sk.sketch.entities.find((x) => x.type === 'circle').r = 15;
    r = await build(part);
    ok(Math.abs(w(r) - 30) < 1e-4, `the hole made 30: the pin follows to 30 (${say(r, pin.f.id)}) ${why(r)}`);
    m.match.along = true; r = await build(part);
    ok(r.results.get(m.id)?.status === 'error' && /ellipse/.test(msg(r, m)), `a diameter along one direction is refused: "${msg(r, m)}"`);
  }
}
