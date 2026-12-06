// SPDX-License-Identifier: Apache-2.0
/**
 * MW.86: the clickable door and window picture (opening-preview.js, no DOM). node bin/test-bimcraft.mjs --opening-preview
 * Zones per type, every zone's `sets`, apply = what the Flip buttons pass, the plan drawn in the picture = openingSymbol() in a real wall
 * (a wall drawn right to left, one at 37 degrees), a mixed selection, a Library opening gets no picture.
 */
import path from 'node:path';

export async function openingPreviewMode({ APP, quiet }) {
  const P = await import(path.join(APP, 'opening-preview.js'));
  const M = await import(path.join(APP, 'model-openings.js'));
  let pass = 0, fail = 0;
  const ok = (c, m, d = '') => { if (c) { pass++; if (!quiet) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
  const wall = { t: 200, len: 6000, extSide: 'left' };
  const mk = (kind, typeKey, o = {}) => ({ kind, typeKey, width: 900, height: 2000, sill: kind === 'window' ? 900 : 0, hand: 'a', face: 'left', offset: 1500, ...o });
  const ids = (m) => m.zones.map((z) => z.id).join(' ');

  const expect = { 'door-single': 'q-a-left q-b-left q-a-right q-b-right', 'door-entry-sidelites': 'q-a-left q-b-left q-a-right q-b-right', 'door-double': 'f-left f-right', 'door-french': 'f-left f-right',
    'door-sliding': 's-a s-b', 'door-garage': 'f-left f-right', 'door-bifold': 'f-left f-right', 'win-fixed': 'f-left f-right', 'win-casement': 'h-a h-b f-left f-right', 'win-slider': 'f-left f-right' };
  for (const [k, z] of Object.entries(expect)) { const m = P.previewModel(mk(M.openingType(k).kind, k), wall); ok(m && ids(m) === z, k + ': zones ' + z, m && ids(m)); }
  for (const k of ['door-pocket', 'door-barn']) {
    const m = P.previewModel(mk('door', k), wall);
    ok(m.zones.length === 2 && new Set(m.zones.map((z) => z.sets.hand)).size === 2, k + ': two zones, one per hand');
    // the left zone is where the plan symbol slides the door to
    const left = m.zones.find((z) => z.box[2] <= m.op.offset + m.op.width / 2 + 1e-6);
    const xs = left.ghost.dashed.flatMap((s) => [s[0], s[2]]);
    ok(xs.reduce((a, b) => a + b, 0) / xs.length < m.op.offset + m.op.width / 2, k + ': the left zone slides to the start end in the plan symbol');
  }
  // every type of the starter set gets a model with a current zone, a front view and a ghost per zone
  for (const ty of [...M.DOOR_TYPES, ...M.WINDOW_TYPES]) {
    const m = P.previewModel(mk(ty.kind, ty.key), wall);
    ok(m && m.zones.length >= 2 && m.zones.some((z) => z.current) && m.front.rects.length && m.zones.every((z) => z.ghost && z.sets && z.label.length), ty.key + ': complete picture');
  }
  // the four quarters of a swing door each equal the plan symbol with that hand and face, and the Flip changes
  const door = mk('door', 'door-single');
  const m = P.previewModel(door, wall);
  const near = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-6);
  for (const z of m.zones) {
    const want = M.openingSymbol({ ...door, ...z.sets }, { a: [0, 0], b: [m.wall.len + 0, 0], t: 200, len: 0 });
    const got = z.ghost;
    ok(got.arcs.length === want.arcs.length && got.arcs.every((a, i) => near([a.c[0], a.c[1], a.r, a.a0, a.a1], [want.arcs[i].c[0], want.arcs[i].c[1], want.arcs[i].r, want.arcs[i].a0, want.arcs[i].a1])) && got.lines.every((l, i) => near(l, want.lines[i])), z.id + ': the ghost is the plan symbol with those sets');
    const ch = P.applyZone(door, z);
    ok(z.current ? ch === null : (ch && Object.keys(ch).every((k) => ['hand', 'face'].includes(k) && ch[k] === z.sets[k] && door[k] !== ch[k])), z.id + ': apply = ' + JSON.stringify(ch));
  }
  // four quarters give four different hinge points / swing sides
  const keyOf = (z) => JSON.stringify(z.ghost.arcs.map((a) => [Math.round(a.c[0]), Math.round(a.c[1]), a.a0 > a.a1 ? 1 : 0]));
  ok(new Set(m.zones.map(keyOf)).size === 4, 'the four quarters draw four different doors');
  // zoneAt: a point in each quarter; the wall's left face is up (+y)
  const x0 = door.offset, W = door.width;
  ok(P.zoneAt(m, x0 + W * 0.25, 300).id === 'q-a-left' && P.zoneAt(m, x0 + W * 0.75, 300).id === 'q-b-left' && P.zoneAt(m, x0 + W * 0.25, -300).id === 'q-a-right' && P.zoneAt(m, x0 + W * 0.75, -300).id === 'q-b-right', 'zoneAt finds each quarter');
  ok(P.zoneAt(m, x0 - 600, 300) === null, 'zoneAt: outside the opening is no zone');
  // the Flip buttons' own changes: hand flip and face flip reach the same state through two zone clicks
  ok(JSON.stringify(P.applyZone(door, m.zones.find((z) => z.id === 'q-b-left'))) === '{"hand":"b"}' && JSON.stringify(P.applyZone(door, m.zones.find((z) => z.id === 'q-a-right'))) === '{"face":"right"}', 'a neighbouring quarter changes one of hand / face, as one Flip does');
  // a casement: sash zones set the hand, frame zones set the face
  const cs = P.previewModel(mk('window', 'win-casement'), wall);
  ok(JSON.stringify(P.applyZone(mk('window', 'win-casement'), cs.zones.find((z) => z.id === 'h-b'))) === '{"hand":"b"}' && JSON.stringify(P.applyZone(mk('window', 'win-casement'), cs.zones.find((z) => z.id === 'f-right'))) === '{"face":"right"}', 'casement: sash click moves the hinges, frame click moves the frame side');
  // keyboard: neighbours
  ok(P.neighbour(m, 'q-a-left', 'right') === 'q-b-left' && P.neighbour(m, 'q-a-left', 'down') === 'q-a-right' && P.neighbour(m, 'q-b-right', 'up') === 'q-b-left' && P.neighbour(m, 'q-a-left', 'left') === 'q-a-left', 'arrow keys move between the quarters and stop at the edge');
  // a mixed selection: the zone is applied to all, only keys that differ are changed
  const sel = [mk('door', 'door-single'), mk('door', 'door-single', { hand: 'b' }), mk('door', 'door-single', { face: 'right' })];
  const mm = P.mixedZone(sel, m.zones.find((z) => z.id === 'q-b-right'));
  ok(mm && mm.hand === 'b' && mm.face === 'right', 'mixed selection: the click sets hand and face on the openings that differ', JSON.stringify(mm));
  ok(P.mixedZone([mk('door', 'door-single', { hand: 'b', face: 'right' })], m.zones.find((z) => z.id === 'q-b-right')) === null, 'a selection that already is that way changes nothing');
  // a wall drawn right to left and one at 37 degrees: the picture's plan = the plan view's symbol, taken to the wall's own frame
  for (const [name, a, b] of [['right to left', [9000, 1000], [3000, 1000]], ['37 degrees', [1000, 500], [1000 + 6000 * Math.cos(37 * Math.PI / 180), 500 + 6000 * Math.sin(37 * Math.PI / 180)]]]) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]];
    const loc = (p) => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]];
    let all = true;
    for (const [k, kind] of [['door-single', 'door'], ['door-pocket', 'door'], ['win-casement', 'window'], ['door-barn', 'door']]) for (const hand of ['a', 'b']) for (const face of ['left', 'right']) {
      const o = mk(kind, k, { hand, face });
      const real = M.openingSymbol(o, { a, b, t: 200, len: L });
      const pic = P.previewModel(o, { ...wall, len: L }).plan;
      const ls = (s) => [...loc([s[0], s[1]]), ...loc([s[2], s[3]])];
      for (const key of ['lines', 'thin', 'dashed']) if (real[key].length !== pic[key].length || !real[key].every((s, i) => near(ls(s).map((v) => Math.round(v * 1e3)), pic[key][i].map((v) => Math.round(v * 1e3))))) all = false;
    }
    ok(all, name + ': the picture\'s plan agrees with the plan view\'s symbol in every hand and face');
  }
  // no picture: a Library opening
  ok(P.previewModel({ ...door, library: { typeId: 1 } }, wall) === null, 'a Library door has no picture');
  // an old model with no hand set still draws and takes hand a as the current
  const old = { ...door }; delete old.hand;
  ok(P.previewModel(old, wall).zones.some((z) => z.current && z.sets.hand === 'a'), 'an opening with no hand reads as hand a');
  console.log(`opening-preview: ${pass} passed, ${fail} failed`);
  return fail ? 1 : 0;
}
