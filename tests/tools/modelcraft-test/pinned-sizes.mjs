#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pinned-sizes.mjs: known answers for pinned sizes (0.14 MW.466; pinned-sizes.js, model.js).
 *   node tools/modelcraft-test/pinned-sizes.mjs      on its own
 *   run({ok, close, section, APP})                    from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const P = await import(pathToFileURL(path.join(APP, 'pinned-sizes.js')));
  const { Model } = await import(pathToFileURL(path.join(APP, 'model.js')));
  section('Pinned sizes (0.14 MW.466)');
  const boxDef = (m, w, d, h) => {
    const df = m.newDef('group');
    [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0], [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]].forEach((p, i) => df.verts.set(i + 1, p));
    df.next = 9;
    return df;
  };
  const rotZ = (a) => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const m = new Model(); m.units = 'mm';
  const df = boxDef(m, 0.4, 0.3, 0.2);
  const iid = m.place(m.root, df.id, rotZ(Math.PI / 6));
  const inst = m.root.insts.get(iid);
  ok(P.pinsOf(inst).length === 0 && !('pins' in inst), 'a new placement has no pins');
  ok(P.togglePin(inst, 'x') === true && P.togglePin(inst, 'z') === true, 'pin Width and Height');
  ok(JSON.stringify(inst.pins) === '["x","z"]', 'only the pinned ones, in x y z order');
  ok(P.togglePin(inst, 'x') === false && JSON.stringify(inst.pins) === '["z"]', 'unpin Width');
  ok(P.togglePin(inst, 'z') === false && !('pins' in inst), 'the key is gone when none is left');
  ok(P.togglePin(inst, 'q') === false && !('pins' in inst), 'a bad axis pins nothing');
  P.togglePin(inst, 'x');
  const bb = m.bbox(df);
  let [l] = P.pinLines(inst, bb);
  ok(l && l.axis === 'x' && close(l.value, 0.4, 1e-12), 'Width line reads 400 mm', String(l && l.value));
  const len = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1], l.b[2] - l.a[2]);
  ok(close(len, 0.4, 1e-12), 'the line is 0.4 m long in the world');
  ok(close(l.b[0] - l.a[0], 0.4 * Math.cos(Math.PI / 6), 1e-12) && close(l.b[1] - l.a[1], 0.4 * Math.sin(Math.PI / 6), 1e-12), 'turned 30°: it runs along the box\'s own x side');
  ok(close(Math.hypot(...l.out), 1, 1e-12), 'the tick direction is a unit vector');
  // on the box's own side: both ends have the box's local y = 0 and z = top
  // scale the placement 500 wide: the value follows (a scale of 1.25 along x)
  inst.m[0] *= 1.25; inst.m[1] *= 1.25; inst.m[2] *= 1.25;
  [l] = P.pinLines(inst, bb);
  ok(close(l.value, 0.5, 1e-12), 'scaled to 500 wide: reads 500 mm');
  P.togglePin(inst, 'y');
  ok(P.pinLines(inst, bb).length === 2 && P.pinLines(inst, bb).map((x) => x.axis).join('') === 'xy', 'two pins: two lines');
  const shifted = P.pinLines(inst, bb, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1]);
  ok(close(shifted[0].a[0] - P.pinLines(inst, bb)[0].a[0], 5, 1e-12), 'an open context\'s matrix moves the line with it');
  ok(P.pinLines({ m: inst.m }, bb).length === 0 && P.pinLines(inst, null).length === 0, 'no pins or no box: no lines');
  // file round trip
  const snap = m.snapshot();
  ok(JSON.parse(snap).root !== undefined || snap.includes('"pins":["x","y"]'), 'pins are written when used');
  ok(snap.includes('"pins":["x","y"]'), 'written as a short list');
  const m2 = new Model(); m2.restore(snap);
  const i2 = [...m2.root.insts.values()][0];
  ok(JSON.stringify(i2.pins) === '["x","y"]', 'the file round trip keeps the pins');
  ok(m2.snapshot() === snap, 'and writes the same text again');
  // a file without pins is unchanged byte for byte
  const m3 = new Model(); m3.units = 'mm';
  m3.place(m3.root, boxDef(m3, 1, 1, 1).id, rotZ(0));
  const plain = m3.snapshot();
  ok(!plain.includes('pins'), 'no pins, no key in the file');
  const m4 = new Model(); m4.restore(plain);
  ok(m4.snapshot() === plain, 'a file without pins round-trips byte for byte');
  // an untrusted file: bad pins are dropped, good ones kept
  const j = JSON.parse(plain); const top = j.defs ? j : j; 
  const dirty = plain.replace(/"insts":\[\{/, '"insts":[{"pins":["x","w",3,"z","x"],');
  const m5 = new Model(); m5.restore(dirty);
  const bad = [...m5.root.insts.values()][0];
  ok(JSON.stringify(bad?.pins) === '["x","z"]', 'a file with odd pins keeps only x, y, z once each', JSON.stringify(bad?.pins));
  void top;
  // copies start unpinned
  const m6 = new Model(); const d6 = boxDef(m6, 1, 1, 1); const i6 = m6.place(m6.root, d6.id, rotZ(0));
  P.togglePin(m6.root.insts.get(i6), 'x');
  const copied = (await import(pathToFileURL(path.join(APP, 'model.js')))).copySel(m6.root, [{ t: 'i', id: i6 }]);
  const ci = m6.root.insts.get(copied[0].id);
  ok(ci && !ci.pins && m6.root.insts.get(i6).pins.length === 1, 'a copy starts unpinned; the original keeps its pin');
  void ROOT;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let pass = 0, fail = 0;
  const ok = (c, w, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + w + ' ' + d); } };
  const close = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok, close, section: (s) => console.log('== ' + s), APP });
  console.log(`pinned-sizes: ${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
