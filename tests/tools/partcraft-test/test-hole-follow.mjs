#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-hole-follow.mjs — 0.14 MW.552: plain holes and hole presets follow the part's Print clearance (threads.js holeMade, syncClearance).
 *   node tools/partcraft-test/test-hole-follow.mjs   (about 5 s)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runHoleFollowTests({ ok, section, M = null }) {
  section('MW.552: holes follow the Print clearance');
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), TH = await import(DEV + 'threads.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const block = (clear, hole) => {
    const q = P.newPart('H'), sk = S.newSketch(); S.addRect(sk, [0, 0], [30, 30]);
    const f0 = P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(q, 'extrude', { sketch: f0.id, op: 'add', end: 'blind', depth: 10 });
    if (clear !== undefined) TH.setPrintClearance(q, clear);
    const hs = S.newSketch(); S.addPoint(hs, 15, 15);
    const hf = P.addFeature(q, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 10], n: [0, 0, 1] }, sketch: hs });
    const h = P.addFeature(q, 'hole', { sketch: hf.id, depth: 10, through: true, ...hole });
    return { q, h };
  };
  const vol = (q) => K.regenerate(q, M).stats.volume;
  const bore = (d) => Math.PI * (d / 2) ** 2 * 10;   // a disc of the hole's diameter through a 10 mm block
  const solid = 30 * 30 * 10;
  // the diameter rule
  ok(TH.holeMade({ type: 'hole', d: 6 }).d === 6 && TH.holeMade({ type: 'hole', d: 6, followHole: true, holeGap: 0 }).d === 6, 'a hole that does not follow, or with gap 0, is as drawn');
  const m = TH.holeMade({ type: 'hole', kind: 'cbore', d: 4.5, cboreD: 8, cboreDepth: 4, depth: 10, followHole: true, holeGap: 0.2 });
  ok(Math.abs(m.d - 4.9) < 1e-12 && Math.abs(m.cboreD - 8.4) < 1e-12 && m.cboreDepth === 4 && m.depth === 10, 'each diameter grows by 2 × gap; depths do not');
  ok(TH.holeMade({ type: 'hole', kind: 'tapped', d: 5, followHole: true, holeGap: 0.2 }).d === 5, 'a tapped hole is not enlarged twice (its thread follows)');
  // a new hole in a part with a clearance follows; without one it does not
  const a = block(0.2, { d: 6 }), b = block(undefined, { d: 6 });
  ok(a.h.followHole === true && a.h.holeGap === 0.2 && b.h.followHole === undefined, 'new holes start ticked only when the part has a Print clearance');
  ok(Math.abs(vol(a.q) - (solid - bore(6.4))) < 1.0 && Math.abs(vol(b.q) - (solid - bore(6))) < 1.0, `built 6.40 with the tick, 6.00 without (volume ${vol(a.q).toFixed(1)} / ${vol(b.q).toFixed(1)})`);
  TH.setPrintClearance(a.q, 0.3);
  ok(a.h.holeGap === 0.3 && a.h.d === 6 && Math.abs(vol(a.q) - (solid - bore(6.6))) < 1.0, 'the part\'s clearance 0.30 rebuilds the hole at 6.60; the drawn size stays 6');
  TH.setPrintClearance(a.q, null);
  ok(a.h.holeGap === 0 && Math.abs(vol(a.q) - (solid - bore(6))) < 1.0, 'removing the clearance: the hole is 6.00');
  // the file
  TH.setPrintClearance(a.q, 0.2);
  const text = P.toJSON(a.q), back = P.readPart(text), hb = back.features.find((f) => f.id === a.h.id);
  ok(JSON.parse(text).version === 50 && hb.followHole === true && hb.holeGap === 0.2 && hb.d === 6, 'a part with a following hole is saved as version 50 and reads back');
  ok(JSON.parse(P.toJSON(b.q)).version < 50 && !/followHole|holeGap/.test(P.toJSON(b.q)), 'a part without one is saved as before (no version bump, no new keys)');
  const zero = block(undefined, { d: 6, followHole: true, holeGap: 0 });
  ok(JSON.parse(P.toJSON(zero.q)).version < 50, 'a following hole with no clearance needs no new version');
  let threw = false;
  try { const j = JSON.parse(text); j.features.find((f) => f.id === a.h.id).holeGap = 'wide'; P.readPart(JSON.stringify(j)); } catch { threw = true; }
  ok(threw, 'a bad holeGap in a file is refused');
  let newer = false;
  try { const j = JSON.parse(text); j.version = P.VERSION + 1; P.readPart(JSON.stringify(j)); } catch { newer = true; }
  ok(newer, 'a file newer than this PartCraft is refused with words');
  // an equation on the diameter keeps its equation: the clearance is added after
  const e = block(0.2, { d: 6 });
  e.q.params = { vars: [{ name: 'pin', expr: '8' }], links: [{ target: e.h.id + '.d', expr: 'pin' }] };
  e.h.d = 8;
  ok(Math.abs(vol(e.q) - (solid - bore(8.4))) < 1.0, 'a diameter from an equation (8) is built at 8.40');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
  await runHoleFollowTests({ ok, section: (s) => console.log('\n' + s) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
