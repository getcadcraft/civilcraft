/* SPDX-License-Identifier: Apache-2.0 */
/** walkdoors-test.mjs: doors that open as you walk up to them (MW.70):  node bin/test-bimcraft.mjs --walkdoors */
import path from 'node:path';

export async function walkDoorsMode({ APP, ROOT, WebIFC, IfcModel }) {
  let bad = 0;
  const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' (' + d + ')' : '')); };
  const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
  const W = await import(path.join(APP, 'walk-doors.js'));
  const O = await import(path.join(APP, 'model-openings.js'));

  // the plan rectangle from vertices, at any angle
  for (const deg of [0, 30, 90, 137]) {
    const a = deg * Math.PI / 180, pts = [];
    for (const [x, z] of [[0, 0], [0.9, 0], [0.9, 0.1], [0, 0.1]]) pts.push(x * Math.cos(a) - z * Math.sin(a) + 5, x * Math.sin(a) + z * Math.cos(a) - 2);
    const f = W.footprint(pts);
    ok(near(f.len, 0.9, 2e-2) && near(f.thick, 0.1, 2e-2), 'footprint at ' + deg + '°: 0.9 × 0.1', JSON.stringify(f));
    ok(Math.abs(f.ux * Math.cos(a) + f.uz * Math.sin(a)) > 0.999, 'footprint at ' + deg + '°: the width axis follows the door');
  }
  // operation types → kinds; anything unknown fades
  const K = (o) => W.kindOfOperation(o).kind;
  ok(K('SINGLE_SWING_LEFT') === 'swing' && K('SINGLE_SWING_RIGHT') === 'swing', 'single swing → swing');
  ok(K('DOUBLE_DOOR_SINGLE_SWING') === 'double' && K('DOUBLE_DOOR_DOUBLE_SWING') === 'double', 'double → double');
  ok(K('SLIDING_TO_LEFT') === 'slide' && K('SLIDING_TO_RIGHT') === 'slide', 'sliding → slide');
  ok(['FOLDING_TO_LEFT', 'REVOLVING', 'ROLLINGUP', 'LIFTING_VERTICAL_LEFT', 'USERDEFINED', 'NOTDEFINED', '', undefined, 'nonsense'].every((o) => K(o) === 'fade'), 'folding, revolving, rolling, unknown, none → fade');

  // the swing agrees with what the plan draws (openingSymbol): the same wall, hand, face
  const wall = { a: [0, 0], b: [6000, 0], t: 200, len: 6000 };
  for (const deg of [0, 40, 125, 270]) {
    const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
    const rot = (p) => [p[0] * cs - p[1] * sn, p[0] * sn + p[1] * cs];
    for (const typeKey of ['door-single', 'door-double']) for (const hand of ['a', 'b']) for (const face of ['left', 'right']) {
      const t = O.openingType(typeKey);
      const op = { kind: 'door', typeKey, offset: 1000, width: 900, hand, face };
      const sym = O.openingSymbol(op, { ...wall, a: rot(wall.a), b: rot(wall.b) });
      // the plan's leaf line (hinge → open end), per leaf; in the plan's frame (IFC x, y); viewer is (x, −y)
      const leafLines = sym.lines.filter((l) => !(Math.abs(Math.hypot(l[2] - l[0], l[3] - l[1]) - 200) < 1e-6));   // not the jambs across the wall (200 long)
      const cx = (rot([1000, 0])[0] + rot([1900, 0])[0]) / 2 / 1000, cy = (rot([1000, 0])[1] + rot([1900, 0])[1]) / 2 / 1000;
      const u = rot([1, 0]);
      const door = { key: 1, cx, cz: -cy, ux: u[0], uz: -u[1], len: 0.9, thick: 0.2, y0: 0, y1: 2, op: t.op[hand === 'b' ? 1 : 0], hand, face, locked: false };
      const M = W.doorMotion(door);
      let good = M.leaves.length === (t.leaves === 2 ? 2 : 1);
      for (const L of M.leaves) {
        // the leaf closed lies along ±u from the hinge; turned by its angle it must point the way a plan leaf does (hinge at a plan hinge, open end at the plan's open point)
        const hing = [L.hx, -L.hz];
        const pl = leafLines.find((l) => Math.hypot(l[0] / 1000 - hing[0], l[1] / 1000 - hing[1]) < 0.12);   // the plan hinges on the swing-side wall face, the 3D leaf on the wall centre line: within half the wall (0.1 m)
        if (!pl) { good = false; continue; }
        const open = [(pl[2] - pl[0]) / 1000, -(pl[3] - pl[1]) / 1000];   // viewer (x, z) direction of the plan's open leaf
        const len = Math.hypot(...open) || 1;
        const clos = [(L.hx - door.cx), (L.hz - door.cz)], cl = Math.hypot(...clos) || 1;
        const d0 = [-clos[0] / cl, -clos[1] / cl], c = Math.cos(L.angle), s = Math.sin(L.angle);
        const turned = [d0[0] * c + d0[1] * s, -d0[0] * s + d0[1] * c];
        good = good && turned[0] * open[0] / len + turned[1] * open[1] / len > 0.999 && Math.abs(Math.abs(L.angle) - Math.PI / 2) < 1e-9;
      }
      ok(good, 'wall at ' + deg + '° ' + typeKey + ' hand ' + hand + ' face ' + face + ': hinge and swing sign match the plan');
    }
  }
  // sliding goes along the wall to the side the op names; unknown fades with no travel
  const base = { key: 1, cx: 0, cz: 0, ux: 1, uz: 0, len: 1.8, thick: 0.1, y0: 0, y1: 2.1 };
  const sl = W.doorMotion({ ...base, op: 'SLIDING_TO_RIGHT' }), sr = W.doorMotion({ ...base, op: 'SLIDING_TO_LEFT' });
  ok(sl.kind === 'slide' && sl.slide.dx > 1.5 && sr.slide.dx < -1.5 && near(sl.slide.dz, 0), 'slide: to the right is along +u, to the left along −u, along the wall');
  ok(W.doorMotion({ ...base, op: 'NOTDEFINED' }).kind === 'fade', 'unknown operation: fade');
  // a door with no face of its own swings away from the walker (side chosen when it starts to open)
  const free = { ...base, op: 'SINGLE_SWING_LEFT', face: null, hand: null };
  ok(W.doorMotion(free, 1).leaves[0].sign === -W.doorMotion(free, -1).leaves[0].sign, 'no face given: the side chosen flips the swing');

  // timing: opens within 1.5 m facing it, 0.5 s each way, closes 1 s after the eye is over 2 m away
  const mk = (extra = {}) => [{ ...base, len: 0.9, op: 'SINGLE_SWING_LEFT', face: 'left', hand: 'a', ...extra }];
  const eye = (x, z, fx = 0, fz = -1) => ({ x, y: 1.6, z, fx, fz });
  const run = (doors, e, secs, opts) => { let v = 0; for (let t = 0; t < secs; t += 0.05) v = W.doorState(doors, e, 0.05, opts)[0]; return v; };
  let d = mk();
  ok(run(d, eye(0, 3), 2) === 0, 'far away (3 m): shut');
  const q = run(mk(), eye(0, 1.2), 0.25);
  ok(q > 0 && q < 1, 'within 1.5 m facing it: half way after a quarter second');
  ok(run(d, eye(0, 1.2), 0.55) === 1, 'fully open after half a second');
  ok(run(d, eye(0, -0.8, 0, -1), 1) === 1, 'just past it, still open');
  ok(run(d, eye(0, -1.8, 0, -1), 0.5) === 1, 'between 1.5 and 2 m: stays open');
  ok(run(d, eye(0, -2.5, 0, -1), 0.8) === 1, 'over 2 m away for less than a second: still open');
  ok(run(d, eye(0, -2.5, 0, -1), 0.5 + 0.3) < 1 && run(d, eye(0, -2.5, 0, -1), 0.5) === 0, 'then half a second to shut: shut');
  d = mk();
  ok(run(d, eye(0, 1.2, 0, 1), 2) === 0, 'within 1.5 m with its back to it: stays shut');
  d = mk({ locked: true });
  ok(run(d, eye(0, 1.0), 2) === 0, 'locked: never opens');
  d = mk();
  ok(run(d, eye(0, 1.2), 1, { auto: false }) === 0, 'auto off: stays shut when walked at');
  const man = new Set([1]);
  ok(run(d, eye(0, 1.2), 1, { auto: false, manual: man }) === 1, 'auto off, F or a click: opens');
  d = mk({ y0: 3, y1: 5.1 });
  ok(run(d, eye(0, 1.0), 2) === 0, 'a door on another level (3 m up) does not open');
  const ease = [0.1, 0.2, 0.3, 0.5].map((s) => run(mk(), eye(0, 1.2), s));
  ok(ease[0] < 0.2 && ease[1] > 0.2 && ease[1] < 0.8 && ease[3] === 1, 'eased: slow start, slow end');

  // the walkthrough video: where a leaf is at an opening, and the viewer's rule run along a path in the walk's own time
  const at = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1].join(',');
  const sw = { ...base, len: 0.9, op: 'SINGLE_SWING_LEFT', face: 'left', hand: 'a' }, SM = W.doorMotion(sw), L0 = SM.leaves[0];
  ok(W.leafMatrix(sw, SM, 0, 0).join(',') === I, 'leafMatrix: shut is exactly where the file has it');
  const hp = at(W.leafMatrix(sw, SM, 0, 1), [L0.hx, 1, L0.hz]), tip = at(W.leafMatrix(sw, SM, 0, 1), [-L0.hx, 1, L0.hz]);
  ok(near(hp[0], L0.hx) && near(hp[2], L0.hz) && near(tip[0], L0.hx) && tip[2] < -0.8, 'leafMatrix: the hinge stays and the open end goes to the swing side', JSON.stringify(tip));
  const slm = W.leafMatrix(base, sl, 0, 0.5);
  ok(near(slm[12], sl.slide.dx / 2) && slm[0] === 1, 'leafMatrix: a sliding door half open has moved half its travel');
  const fd = { ...base, op: 'NOTDEFINED' }, FM = W.doorMotion(fd);
  ok(W.leafMatrix(fd, FM, 0, 0.4).join(',') === I && W.leafMatrix(fd, FM, 0, 0.9)[0] < 1e-5, 'leafMatrix: a door that fades is there up to half open, then out of sight');
  ok(W.leafIndex(base, -0.4, 0) === 0 && W.leafIndex(base, 0.4, 0) === 1, 'leafIndex: the two halves of the width');
  // walking from 4 m in front of the door, through it, at 1 m/s
  const path_ = (t) => eye(0, 4 - t), two = [...mk(), ...mk({ key: 2, cx: 30 })];
  const line = W.doorTimeline(two, path_, 8);
  ok(line.moving.join(',') === '0' && !two[0].s, 'doorTimeline: only the door on the way moves; the doors given are not touched');
  ok(line.at(0, 0).open === 0 && line.at(0, 2).open === 0 && line.at(0, 4).open === 1 && line.at(0, 8).open === 0, 'doorTimeline: shut far off, open at the door, shut again behind');
  const first = (v) => { for (let t = 0; t <= 8; t += W.STEP / 2) if (line.at(0, t).open >= v) return t; return null; };
  ok(near(first(1) - first(1e-9), W.DURATION ?? 0.5, 0.06), 'doorTimeline: half a second of walk time from shut to open', String(first(1) - first(1e-9)));
  ok(near(first(1e-9), 2.5, 0.05), 'doorTimeline: it starts 1.5 m from the door', String(first(1e-9)));
  // the same as the viewer stepping doorState itself
  const live = mk(); let same = true;
  for (let k = 1; k <= 480; k++) { const v = W.doorState(live, path_(k * W.STEP), W.STEP)[0]; same = same && near(v, line.at(0, k * W.STEP).open, 1e-9); }
  ok(same, 'doorTimeline: step for step what doorState gives the viewer');
  ok(W.doorTimeline(mk(), path_, 8, { auto: false }).moving.length === 0, 'doorTimeline: auto off, nothing opens');
  ok(W.doorTimeline(mk({ locked: true }), path_, 8).moving.length === 0, 'doorTimeline: a locked door stays shut');

  // a real file (the sample house): its doors read back with an operation type and a placement axis; nothing is written
  try {
    const fs = await import('node:fs');
    const bytes = fs.readFileSync('/var/www/CADCRAFT/testfiles/samples/AC20-FZK-Haus.ifc');
    const ifc = await IfcModel.create(WebIFC, null);
    const model = await ifc.load(new Uint8Array(bytes), () => {}, { worker: false });
    const doors = W.readDoors(ifc.api, model.modelID, model);
    ok(doors.length >= 2, 'readDoors on the sample house finds its doors', String(doors.length));
    ok(doors.every((d) => d.key === (model.keyBase || 0) + d.id && d.axis && Math.abs(Math.hypot(...d.axis) - 1) < 1e-6 || d.axis === null), 'each door has a key and a unit width axis');
    ok(doors.every((d) => d.locked === false), 'none of the sample doors is locked');
    console.log('  info operations: ' + [...new Set(doors.map((d) => d.op || '(none)'))].join(', '));
  } catch (e) {
    ok(false, 'readDoors on the sample house', String(e.stack || e).slice(0, 300));
  }
  console.log(bad ? '\nFAILED: ' + bad : '\nwalkdoors: all passed');
  return bad ? 1 : 0;
}
