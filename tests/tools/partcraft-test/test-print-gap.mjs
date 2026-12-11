#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-print-gap.mjs — 0.14 MW.176: the gap ladder (print-gap.js), the remembered gaps and the part's Print clearance (threads.js, part.js,
 * script.js): closed meshes, hole and slot sizes per gap, the step limit, the bed refusal, the list (order, one per printer and material,
 * cap, file round trip), the part field's round trips, new threads following it, an older part unchanged.
 *   node tools/partcraft-test/test-print-gap.mjs   (or runPrintGapTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runPrintGapTests({ ok, section, M = null }) {
  section('MW.176: gap ladder and the part\'s Print clearance');
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), G = await import(DEV + 'print-gap.js'), X = await import(DEV + 'print-fit.js'), PR = await import(DEV + 'print3d.js'), SC = await import(DEV + 'script.js'), TH = await import(DEV + 'threads.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }

  // ---- the ladder
  const L = G.gapLadder(M);
  ok(L.ok && L.gaps.join(' ') === '0.05 0.1 0.15 0.2 0.25 0.3 0.35 0.4', 'defaults: 8 steps ' + (L.gaps || []).join(' '));
  ok(L.holes.length === 8 && L.slots.length === 8 && L.holes[3].d === 8.4 && L.slots[3].w === 4.4 && L.slots[3].l === 8.4, 'the 0.20 hole is 8.40 across, its slot 4.40 × 8.40');
  ok(L.objects.map((o) => o.name).join('|') === 'Gap ladder plate|Pin|Tab' && L.objects.every((o) => PR.printCheck(o.mesh).ok), 'three closed objects: plate, pin, tab');
  const whole = PR.printCheck(L.mesh);
  ok(whole.ok && !whole.problems.length, 'the whole mesh is closed (no open edges)');
  // measured on the mesh itself: the corners of each hole's wall at the underside of the plate
  const Q = L.objects[0].mesh.positions;
  const across = (h, axis) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < Q.length; i += 3) if (Math.abs(Q[i + 2]) < 1e-6 && Math.abs(Math.hypot(Q[i] - h.x, Q[i + 1] - h.y) - h.d / 2) < 1e-3) { lo = Math.min(lo, Q[i + axis]); hi = Math.max(hi, Q[i + axis]); }
    return hi - lo;
  };
  ok(L.holes.every((h) => Math.abs(across(h, 0) - h.d) < 1e-4 && Math.abs(across(h, 1) - h.d) < 1e-4), 'every hole measures size + 2 × gap in X and Y: ' + L.holes.map((h) => across(h, 0).toFixed(4)).join(' '));
  ok(L.slots.every((s) => { let n = 0; for (let i = 0; i < Q.length; i += 3) if (Math.abs(Q[i + 2]) < 1e-6 && Math.abs(Math.abs(Q[i] - s.x) - s.l / 2) < 1e-4 && Math.abs(Math.abs(Q[i + 1] - s.y) - s.w / 2) < 1e-4) n++; return n >= 4; }), 'every slot has its four corners at size + 2 × gap by size/2 + 2 × gap');
  const lowest = (m) => { let z = Infinity; for (let i = 2; i < m.positions.length; i += 3) z = Math.min(z, m.positions[i]); return z; };
  let top = -Infinity; for (let i = 2; i < Q.length; i += 3) top = Math.max(top, Q[i]);
  ok(L.objects.every((o) => Math.abs(lowest(o.mesh)) < 1e-6) && Math.abs(top - 4.6) < 1e-5, 'all on the bed; the numbers stand 0.6 mm over the 4 mm plate');
  ok(L.extent[0] <= 220 && L.extent[1] <= 220, 'inside the usual bed: ' + L.extent.map((v) => v.toFixed(1)).join(' × '));
  ok(G.gapSteps({ from: 0, to: 0.55, step: 0.05 }).gaps.length === 12 && G.gapSteps({ from: 0, to: 0.6, step: 0.05 }).why === 'many', '12 steps at most');
  ok(G.gapLadder(M, { to: 0.7 }).why === 'many' && G.gapLadder(M, { from: 0.5, to: 0.2 }).why === 'range' && G.gapLadder(M, { step: 0 }).why === 'range' && G.gapLadder(M, { size: 1 }).why === 'size', 'bad numbers are refused');
  const big = G.gapLadder(M, { bed: [60, 60, 100] });
  ok(!big.ok && big.why === 'bed' && big.extent[0] > 60, 'a ladder that does not fit the bed is refused with its size');
  ok(G.gapLabel(0.2) === '0.20' && G.gapLabel(0.125) === '0.125', 'labels: 0.20, 0.125');
  const f3 = X.fitFiles(L, { format: '3mf', name: 'gap-ladder', suffix: '' }), stl = X.fitFiles(L, { format: 'stl', name: 'gap-ladder', suffix: '' });
  const dec = new TextDecoder().decode(f3.data);
  ok(f3.name === 'gap-ladder.3mf' && (dec.match(/<object /g) || []).length === 3 && /name="Gap ladder plate"/.test(dec), '3MF with three named objects');
  ok(stl.name === 'gap-ladder.stl' && new DataView(stl.data.buffer, stl.data.byteOffset).getUint32(80, true) === L.mesh.indices.length / 3, 'STL: all triangles');

  // ---- the remembered list
  const e = (printer, material, gap, at) => ({ printer, material, gap, at });
  let list = G.addGap([], e(' Left ', 'PLA', 0.2, '2026-12-01T10:00:00.000Z'));
  list = G.addGap(list, e('Right', 'PETG', 0.3, '2026-12-02T10:00:00.000Z'));
  ok(list.length === 2 && list[0].printer === 'Right' && list[1].printer === 'Left', 'newest first, names trimmed');
  list = G.addGap(list, e('left', 'pla', 0.15, '2026-12-03T10:00:00.000Z'));
  ok(list.length === 2 && list[0].gap === 0.15, 'a new answer for the same printer and material replaces the old one');
  ok(G.addGap(list, e('', 'PLA', 0.2, '')) === null && G.addGap(list, e('A', 'PLA', NaN, '')) === null && G.addGap(list, e('A', 'PLA', 3, '')) === null, 'an incomplete answer is not added');
  let many = [];
  for (let i = 0; i < 60; i++) many = G.addGap(many, e('P' + i, 'PLA', 0.2, '2026-12-01T10:00:' + String(i % 60).padStart(2, '0') + '.000Z'));
  ok(many.length === 50 && many[0].printer === 'P59' && many[49].printer === 'P10', 'at most 50, the oldest go');
  const text = G.gapListText(list), back = G.readGapFile(text, G.removeGap(list, list[0]));
  ok(back.n === 2 && JSON.stringify(back.list) === JSON.stringify(list), 'save to a file, remove, read: back as it was');
  let bad = 0;
  for (const s of ['x', '{}', '{"format":"partcraft-gaps","gaps":[]}', '{"format":"partcraft-gaps","gaps":[{"gap":9}]}']) { try { G.readGapFile(s, list); } catch { bad++; } }
  ok(bad === 4, 'a file that is no list of gaps is refused');
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  ok(G.saveGaps({ gaps: list, last: { from: 0.1, to: 0.3, step: 0.05, size: 8, height: 4 } }, storage) && G.loadGaps(storage).gaps.length === 2 && G.loadGaps(storage).last.from === 0.1 && [...mem.keys()].join() === 'partcraft.gaps', 'kept under one key');
  mem.set('partcraft.gaps', '{broken');
  ok(G.loadGaps(storage).gaps.length === 0 && G.saveGaps({ gaps: [] }, { setItem() { throw new Error('off'); } }) === false, 'broken or blocked storage does not stop anything');

  // ---- the part's Print clearance
  const rod = () => {
    const part = P.newPart('Rod'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 5);
    const sf = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const x = P.addFeature(part, 'extrude', { sketch: sf.id, op: 'add', end: 'blind', depth: 12 });
    return { part, x };
  };
  const { part, x } = rod();
  const r0 = K.regenerate(part, M);
  const face = r0.faces.map((f, i) => [f, i]).find(([f]) => f.type === 'cylinder');
  const ref = { name: face[0].name };
  // a part as saved before this row: a modeled thread with its own number and no new fields
  const old = P.addFeature(part, 'thread', { faces: [ref], modelled: true, clearance: 0.1 });
  const oldText = P.toJSON(part), oldVol = K.regenerate(P.readPart(oldText), M).stats.volume;
  ok(!('followClearance' in old) && !/printClearance|followClearance/.test(oldText), 'a thread with its own number: no new field in the file');
  ok(P.toJSON(P.readPart(oldText)) === P.toJSON(P.readPart(P.toJSON(P.readPart(oldText)))) && !/printClearance/.test(P.toJSON(P.readPart(oldText))), 'a part without a Print clearance saves the same text');
  TH.setPrintClearance(part, 0.2);
  ok(old.clearance === 0.1 && Math.abs(K.regenerate(part, M).stats.volume - oldVol) < 1e-9, 'setting the part\'s clearance leaves an older thread and its volume as they were (' + oldVol.toFixed(4) + ' mm³)');
  P.deleteFeatures ? P.deleteFeatures(part, [old.id]) : part.features.splice(part.features.indexOf(old), 1);
  const th = P.addFeature(part, 'thread', { faces: [ref] });
  ok(th.followClearance === true && th.clearance === 0.2, 'a new thread starts at the part\'s 0.20 and follows');
  th.modelled = true;
  const v20 = K.regenerate(part, M).stats.volume;
  TH.setPrintClearance(part, 0.35);
  const v35 = K.regenerate(part, M).stats.volume;
  ok(th.clearance === 0.35 && v35 < v20, `a following thread is rebuilt with a new value: ${v20.toFixed(2)} → ${v35.toFixed(2)} mm³ (a shaft loses more)`);
  const saved = P.toJSON(part), got = P.readPart(saved);
  ok(got.printClearance === 0.35 && got.features.at(-1).followClearance === true && got.features.at(-1).clearance === 0.35, 'file round trip of the part field and of Follow');
  ok(JSON.parse(saved).version === 3, 'no new file version: ' + JSON.parse(saved).version);
  delete th.followClearance; th.clearance = 0.15;
  TH.setPrintClearance(part, 0.2);
  ok(th.clearance === 0.15 && P.readPart(P.toJSON(part)).features.at(-1).clearance === 0.15, 'a number typed on the thread stays');
  th.followClearance = true; TH.syncClearance(part);
  TH.setPrintClearance(part, null);
  ok(part.printClearance === undefined && th.clearance === TH.DEFAULT_CLEARANCE, 'emptying it puts a following thread back to 0.1');
  TH.setPrintClearance(part, 0.2);
  part.params = { vars: [{ name: 'c', expr: '0.3' }], links: [{ target: th.id + '.clearance', expr: 'c' }] };
  th.clearance = 0.3; TH.setPrintClearance(part, 0.4);
  ok(th.clearance === 0.3, 'a clearance driven by an equation is left to the equation');
  delete part.params;
  const script = SC.partToScript(part, { comment: false }).text, again = SC.scriptToPart(script).part;
  ok(/^ {2}print-clearance 0\.4$/m.test(script) && again.printClearance === 0.4 && again.features.at(-1).followClearance === true && again.features.at(-1).clearance === 0.4, 'script round trip: print-clearance and Follow');
  let threw = false; try { SC.scriptToPart('pcscript 1\npart "a"\n  print-clearance 7\n'); } catch { threw = true; }
  ok(threw, 'a bad print-clearance in a script is refused');
  const odd = P.readPart(JSON.stringify({ ...JSON.parse(saved), printClearance: 'wide' }));
  ok(odd.printClearance === undefined && odd.features.at(-1).clearance === 0.35, 'a bad value in a file is dropped and the threads keep their numbers');
  // a tapped hole keeps Follow through the file
  {
    const q = P.newPart('Tap'), sk = S.newSketch(); S.addRect(sk, [0, 0], [30, 30]);
    const f0 = P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(q, 'extrude', { sketch: f0.id, op: 'add', end: 'blind', depth: 10 });
    const hs = S.newSketch(); S.addPoint(hs, 15, 15);
    const hf = P.addFeature(q, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 10], n: [0, 0, 1] }, sketch: hs });
    const h = P.addFeature(q, 'hole', { sketch: hf.id, kind: 'tapped', size: 'M6', d: 5, depth: 8, through: true, csinkD: 8, csinkAngle: 90, modelled: true, clearance: 0.1, followClearance: true });
    TH.setPrintClearance(q, 0.25);
    const hb = P.readPart(P.toJSON(q)).features.find((f) => f.id === h.id);
    ok(h.clearance === 0.25 && hb.clearance === 0.25 && hb.followClearance === true, 'a tapped hole\'s modeled thread follows too');
  }
  void x;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
  await runPrintGapTests({ ok, section: (s) => console.log('\n' + s) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
