#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-copy.mjs — 0.16 MW.900: copy, paste and reuse of Manufacture operations (cam-copy.js), no solid kernel:
 * ids and names, detail-operation remap, tool match and add, setup with its post, foreign packets refused,
 * the settings one operation takes from another.
 *   node tools/partcraft-test/test-cam-copy.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const C = await import(DEV + 'cam.js');
const T = await import(DEV + 'cam-tools.js');
const K = await import(DEV + 'cam-copy.js');
const { blankPost } = await import(DEV + 'cam-posts-builtin.js');

let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL ' + name); } };
const throws = (fn, name) => { try { fn(); ok(false, name); } catch { ok(true, name); } };
const same = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name + ' (' + JSON.stringify(a) + ')');

const face = { name: 'f2.top', at: [1, 2, 3] };
const base = () => {
  const s = C.newStudy();
  s.ops = [
    C.newOp('face', { id: 'oA', name: 'Face 1', tool: 'fm50' }),
    C.newOp('pocket', { id: 'oB', name: 'Pocket 1', tool: 'em6', geo: { faces: [face] }, params: { stepdown: 3.5, clearance: 12 } }),
    C.newOp('contour', { id: 'oC', name: 'Contour 1', tool: 'em3', geo: { faces: [face] }, params: { side: 'inside' } }),
  ];
  return C.readStudy(JSON.parse(JSON.stringify(s)));
};

// copy and paste in the same part
{
  const s = base();
  const p = K.copyOps(s, ['oB'], 'Part1', [0, 0, 0, 1, 1, 1]);
  same([p.kind, p.ops.length, p.tools.map((x) => x.id)], ['cadcraft-cam-ops', 1, ['em6']], 'packet');
  const r = K.pasteOps(s, K.packetText(p), 'oC');
  same(s.ops.map((o) => o.name), ['Face 1', 'Pocket 1', 'Contour 1', 'Pocket 1 (2)'], 'order and name');
  ok(s.ops[3].id !== 'oB' && s.ops[3].id === r.ids[0], 'new id');
  same([s.ops[3].geo, s.ops[3].params, s.ops[3].tool], [s.ops[1].geo, s.ops[1].params, 'em6'], 'same values and geometry');
  same([r.added, r.needs], [[], []], 'nothing added, nothing needed');
  const r2 = K.pasteOps(s, p, 'oB');
  same(s.ops.map((o) => o.name), ['Face 1', 'Pocket 1', 'Pocket 1 (3)', 'Contour 1', 'Pocket 1 (2)'], 'unique again, after the chosen one');
  ok(new Set(s.ops.map((o) => o.id)).size === 5 && r2.ids.length === 1, 'ids differ');
  C.readStudy(JSON.parse(JSON.stringify(s))); ok(true, 'the result reads back');
}
// another part: geometry dropped, tool added once
{
  const src = base(); src.tools.push(T.newTool('flat', { id: 'mine', number: 1, d: 7, name: 'Mine' }));
  src.ops[1].tool = 'mine';
  const p = K.copyOps(src, ['oB'], 'A');
  const s = C.newStudy();
  const r = K.pasteOps(s, p, null, { samePart: false });
  same([s.ops[0].name, s.ops[0].geo, r.needs.length, r.added], ['Pocket 1', { faces: [], edges: [] }, 1, ['Mine']], 'other part');
  const added = s.tools.find((x) => x.name === 'Mine');
  ok(added && added.number !== 1 && s.ops[0].tool === added.id && s.tools.filter((x) => x.number === added.number).length === 1, 'number clash gets a free number');
  ok(s.tools.find((x) => x.id === 'em6').number === 1, 'the part\'s own tool is unchanged');
  const n = s.tools.length;
  const r2 = K.pasteOps(s, p, null, { samePart: false });
  same([s.tools.length, r2.added, s.ops[1].tool], [n, [], added.id], 'the tool is not added twice');
}
// detail operations and manual steps
{
  const s = base();
  s.ops.splice(2, 0, C.newOp('pocket', { id: 'oR', name: 'Pocket 1 detail', tool: 'em3', restOf: 'oB' }));
  s.ops.push(C.newOp('manual', { id: 'oM', name: 'Stop', lines: ['M0', '(look)'] }));
  const alone = K.copyOps(s, ['oR']).ops[0];
  ok(!('restOf' in alone) && alone.type === 'pocket' && alone.geo.faces.length === 1, 'a detail operation alone is a plain one on the main one\'s geometry');
  const t = base();
  const r = K.pasteOps(t, K.copyOps(s, ['oB', 'oR', 'oM']), 'oC');
  const [main, det, man] = r.ids.map((id) => t.ops.find((o) => o.id === id));
  ok(det.restOf === main.id && main.id !== 'oB', 'with its main one it follows the pasted one');
  same(man.lines, ['M0', '(look)'], 'manual lines');
  const u = base(); u.ops.splice(2, 0, C.newOp('pocket', { id: 'oR', name: 'Detail', tool: 'em3', restOf: 'oB' }));
  K.pasteOps(u, K.copyOps(u, ['oC']), 'oB');
  same(u.ops.map((o) => o.name), ['Face 1', 'Pocket 1', 'Detail', 'Contour 1 (2)', 'Contour 1'], 'behind the detail operations of the chosen one');
}
// a whole setup
{
  const s = base();
  s.posts = [{ id: 'mypost', text: blankPost('mypost') }];
  s.setup.stock.side = 7; s.setup.origin = 'model-origin';
  s.setup.machine.post = 'custom:mypost';
  const p = K.copySetup(s, 'A');
  ok(p.setup && p.ops.length === 3 && p.tools.length === 3 && p.posts.length === s.posts.length, 'setup packet');
  const only = C.newStudy();
  K.pasteOps(only, p, null, { samePart: false });
  same([only.setup.stock.side, only.setup.origin, only.posts.length], [2, 'stock-top-min', 0], 'without the choice only the operations arrive');
  const all = C.newStudy();
  const r = K.pasteOps(all, p, null, { samePart: false, withSetup: true });
  same([all.setup.stock.side, all.setup.origin, all.setup.machine.post, r.setup], [7, 'model-origin', s.setup.machine.post, true], 'with the choice the setup matches');
  C.readStudy(JSON.parse(JSON.stringify(all))); ok(true, 'reads back with its post');
  const two = base(); two.setup.sides = { about: 'x', split: null, overlap: 0.5, pins: [[1, 2]], pinTool: 'dr14' }; two.ops[1].side = 'b';
  const q = K.copySetup(two, 'A'), v = C.newStudy();
  K.pasteOps(v, q, null, { samePart: false, withSetup: true });
  ok(v.setup.sides && !v.setup.sides.pins && v.setup.sides.pinTool && v.tools.some((x) => x.id === v.setup.sides.pinTool) && v.ops[1].side === 'b', 'two sides: pins left behind, pin drill comes, side kept');
  const w = C.newStudy();
  K.pasteOps(w, q, null, { samePart: false });
  ok(!w.ops.some((o) => o.side), 'no side B in a one-sided setup');
}
// refusals
{
  const s = base(), before = JSON.stringify(s);
  for (const [bad, name] of [['some plain words', 'words'], ['{"a":1}', 'other JSON'], ['null', 'null'], ['x'.repeat(K.PACKET_BYTES + 1), 'too big']]) throws(() => K.pasteOps(s, bad, null), name);
  const p = K.copyOps(s, ['oB']);
  throws(() => K.pasteOps(s, { ...p, version: 9 }, null), 'newer');
  throws(() => K.pasteOps(s, { ...p, tools: [] }, null), 'operation whose tool is missing');
  throws(() => K.pasteOps(s, { ...p, ops: [{ ...p.ops[0], type: 'nope' }] }, null), 'unknown kind');
  throws(() => K.pasteOps(s, { ...p, ops: [{ ...p.ops[0], params: { stepdown: 1e9 } }] }, null), 'out of range');
  ok(JSON.stringify(s) === before, 'nothing changed by a refusal');
}
// settings from another operation
{
  const s = base(), [, pocket] = s.ops;
  const contour = C.newOp('contour', { id: 'oN', tool: 'em3', geo: { faces: [face] }, params: { side: 'inside' } });
  const took = K.copySettings(pocket, contour, { tools: s.tools });
  ok(took.includes('tool') && took.includes('stepdown') && took.includes('clearance'), 'taken keys');
  same([contour.tool, contour.params.stepdown, contour.params.clearance, contour.params.side, contour.geo.faces.length], ['em6', 3.5, 12, 'inside', 1], 'pocket → contour');
  ok(!took.includes('side') && !took.includes('pattern') && !took.includes('stepover'), 'only shared keys');
  const f = C.newOp('face', { params: { stepover: 0.75 } }), pk = C.newOp('pocket');
  const t2 = K.copySettings(f, pk, { tools: s.tools });
  ok(pk.params.stepover === 0.4 && !t2.includes('stepover'), 'a value this kind does not accept is left');
  const d = C.newOp('drill', { tool: 'dr14' }), c2 = C.newOp('contour', { tool: 'em3' });
  K.copySettings(d, c2, { tools: s.tools, suits: (x) => x.kind === 'flat' });
  ok(c2.tool === 'em3', 'a tool this kind cannot cut with is not taken');
  const l = C.newOp('turnrough', { params: { clearance: 4 } }), m = C.newOp('pocket');
  K.copySettings(l, m, { tools: s.tools });
  ok(m.params.clearance === 10, 'lathe lengths do not go to a mill operation');
  const c3 = C.newOp('contour', { params: { finish: 0.2 } }), c4 = C.newOp('contour');
  K.copySettings(c3, c4, { tools: s.tools });
  ok(c4.params.finish === 0.2, 'contour extras between contours');
  same(K.copySettings(C.newOp('manual'), c4), [], 'manual takes nothing');
}
console.log((fail ? 'FAIL' : 'ok') + ' test-cam-copy: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
