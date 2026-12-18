#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-params-measure.mjs — MW.899, parameters measured on the part (params-measure.js): a slot's width follows its sketch
 * dimension and drives a boss (two builds), a part that feeds on itself stops after three, a deleted slot keeps the value,
 * the refusals (typed value, back-solving, CSV design table, override), a circle's diameter, the angle of two faces, and the
 * file (measure kept, newer version only when used). Every number is worked out by hand. Manifold kernel, Node.
 *   node tools/partcraft-test/test-params-measure.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const I = await import(DEV + 'i18n.js');
I.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js');
const PR = await import(DEV + 'params.js'), PP = await import(DEV + 'params-part.js'), PM = await import(DEV + 'params-measure.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const top = { kind: 'base', name: 'top' };
const build = (part) => K.regenerate(part, M, {});

/** A 60 × 40 × 20 box with a slot through its top, `w` wide (two lines from x = -w/2 and w/2), and a boss beside it. */
function slotPart(w = 12) {
  const part = P.newPart('Slot');
  const sk = S.newSketch(); S.addRect(sk, [-30, -20], [30, 20]);
  const s1 = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  const box = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const sk2 = S.newSketch(); S.addRect(sk2, [-w / 2, -25], [w / 2, 25]);
  const s2 = P.addFeature(part, 'sketch', { plane: top, sketch: sk2 });
  const cut = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 30, op: 'cut', reverse: true });
  return { part, box, s2, cut };
}
const walls = (r) => r.faces.map((f, index) => ({ ...f, index })).filter((f) => f.type === 'plane' && Math.abs(Math.abs(f.n[0]) - 1) < 1e-9 && Math.abs(f.o[0]) < 29);
const spot = (f) => ({ kind: 'point', spot: true, target: { id: null }, index: f.index, local: f.at });
/** What the app does: build, measure, write and build again while something moved. */
async function settle(part, settler = PM.createSettler(), key = [part]) {
  let builds = 0;
  for (;;) {
    PP.applyPartParams(part);
    const r = build(part); builds++;
    const m = await PM.remeasure(part.params, r);
    const step = settler.step(key, m.moved);
    if (step !== 'again') return { builds, step, r, ...m };
    PM.write(part.params, m.moved);
    if (builds > 9) return { builds, step: 'loop', r, ...m };
  }
}

// ---- the slot: Make parameter, then the boss follows
const A = slotPart(12);
let r = build(A.part);
const w2 = walls(r);
ok(w2.length === 2, `the slot has two walls (${w2.length})`);
let off = await PM.offers(r, w2.map(spot));
ok(off.list[0]?.kind === 'distance' && near(off.list[0].value, 12), `two walls offer their distance 12 first (${off.why} ${off.list[0]?.kind} ${off.list[0]?.value})`);
ok(off.list.some((o) => o.kind === 'angle' && near(o.value, 180)), 'and their angle');
ok(off.list[0].a.name && off.list[0].b.name && !off.list[0].a.kind, 'face references, not spots');
A.part.params = PR.emptyParams();
A.part.params.vars.push({ name: 'slotw', expr: String(off.list[0].value), from: { kind: 'measured' }, measure: PR.cleanMeasure(off.list[0]) });
const sk3 = S.newSketch(); S.addRect(sk3, [18, -5], [22, 5]);
const s3 = P.addFeature(A.part, 'sketch', { plane: top, sketch: sk3 });
const boss = P.addFeature(A.part, 'extrude', { sketch: s3.id, depth: 25 });
A.part.params.links.push({ target: boss.id + '.depth', expr: 'slotw - 0.4' });
let s = await settle(A.part);
ok(s.step === 'settled' && s.builds === 1 && near(boss.depth, 11.6), `unchanged: one build, boss 11.6 (${s.builds}, ${boss.depth})`);
// the sketch of the slot is redrawn 15 wide (as a changed dimension would)
const wider = (w) => { const sk = A.s2.sketch; for (const p of sk.entities) if (p.type === 'point') p.x = Math.sign(p.x) * w / 2; };
wider(15);
s = await settle(A.part);
ok(s.step === 'settled' && s.builds === 2 && A.part.params.vars[0].expr === '15' && near(boss.depth, 14.6), `15 after the change, boss 14.6, two builds (${s.builds}, ${A.part.params.vars[0].expr}, ${boss.depth})`);

// ---- read-only
const p = A.part.params;
let d = PR.driveVar(p, 'slotw', 20);
ok(!d.ok && /measured on the part; change what it measures/.test(d.error) && p.vars[0].expr === '15', 'typed value refused: ' + d.error);
d = PR.setVar(p, 'slotw', '20');
ok(!d.ok && /measured on the part/.test(d.error), 'setVar refused');
d = PR.driveBack(PR.cloneParams(p), PP.partAdapter, A.part, boss.id + '.depth', 30);
ok(!d.ok && /measured on the part/.test(d.error), 'back-solving through it refused: ' + d.error);
ok(PR.drivingBehind(p, 'slotw - 0.4').length === 0 && !PR.isDriving(p.vars[0]), 'not a driving parameter (sliders, configurations and sweeps skip it)');
let csv = PR.readDesignTable('name,slotw\nbig,20\n', p);
ok(!csv.ok && /measured on the part/.test(csv.error), 'CSV design table refused: ' + csv.error);
let threw = '';
try { PR.applyOverrides(PR.cloneParams(p), new Map([['slotw', 9]])); } catch (e) { threw = e.message; }
ok(/measured on the part/.test(threw), 'a configuration override refused');
const c = PR.cloneParams(p);
ok(PR.setVar(c, 'gap', '15', { rename: 'slotw' }).ok && c.vars[0].name === 'gap' && c.vars[0].measure && c.links[0].expr === 'gap - 0.4', 'rename keeps the measuring and the equation');

// ---- the file
const text = P.toJSON(A.part), j = JSON.parse(text), back = P.readPart(text);
ok(j.version === P.VERSION && back.params.vars[0].measure?.kind === 'distance' && back.params.vars[0].from.kind === 'measured', `saved with the measuring, version ${j.version}`);
const plain = JSON.parse(P.toJSON({ ...A.part, params: { vars: [{ name: 'slotw', expr: '15' }], links: [] } }));
ok(plain.version < P.VERSION, `without a measured parameter the old version (${plain.version})`);
s = await settle(back);
ok(s.step === 'settled' && s.builds === 1 && !s.moved.length, 'opened again: one build, nothing moves');

// ---- the slot goes: the value stays
const gone = P.readPart(text);
gone.features = gone.features.filter((f) => f.id !== A.cut.id);
s = await settle(gone);
ok(s.gone.join() === 'slotw' && gone.params.vars[0].expr === '15', 'slot deleted: slotw keeps 15 and is reported gone');

// ---- the slot's width depends on the parameter: stops after three builds more
const loop = slotPart(12);
let lr = build(loop.part);
off = await PM.offers(lr, walls(lr).map(spot));
loop.part.params = { vars: [{ name: 'slotw', expr: '12', from: { kind: 'measured' }, measure: PR.cleanMeasure(off.list[0]) }], links: [] };
const lsk = loop.s2.sketch;
const settler = PM.createSettler(), key = [loop.part];
let builds = 0, step = '';
for (;;) {
  const w = Number(loop.part.params.vars[0].expr) + 2;   // the feature before the slot: the slot is 2 wider than slotw
  for (const q of lsk.entities) if (q.type === 'point') q.x = Math.sign(q.x) * w / 2;
  lr = build(loop.part); builds++;
  const m = await PM.remeasure(loop.part.params, lr);
  step = settler.step(key, m.moved);
  if (step !== 'again' || builds > 9) break;
  PM.write(loop.part.params, m.moved);
}
ok(step === 'stuck' && builds === 4 && loop.part.params.vars[0].expr === '18' && lr.stats.volume > 0, `three passes then stop, a solid stays (${step}, ${builds}, ${loop.part.params.vars[0].expr})`);
ok(settler.step(key, [{ name: 'slotw', value: 1 }]) === 'stuck' && settler.step([{}], [{ name: 'slotw', value: 1 }]) === 'again', 'the count starts again at the next thing the person does');

// ---- a circle's diameter from its edge, the angle of two faces
const q = P.newPart('Round');
const qs = S.newSketch(); S.addCircle(qs, [0, 0], 4.15);
const q1 = P.addFeature(q, 'sketch', { plane: top, sketch: qs });
P.addFeature(q, 'extrude', { sketch: q1.id, depth: 10 });
let qr = build(q);
const ring = qr.edges.findIndex((e) => e.type === 'circle');
off = await PM.offers(qr, [{ kind: 'edge', target: { id: null }, index: ring, local: qr.edges[ring].at }]);
ok(off.list[0]?.kind === 'diameter' && near(off.list[0].value, 8.3) && off.list.map((o) => o.kind).join() === 'diameter,radius,length', `bore 8.3 from the rim (${off.list[0]?.kind} ${off.list[0]?.value})`);
ok(near(await PM.valueOf(qr, off.list[1]), 4.15) && near(await PM.valueOf(qr, off.list[2]), 2 * Math.PI * 4.15, 2e-6), 'radius and length of the circle');
const w = P.newPart('Wedge');
const ws = S.newSketch(), c30 = Math.cos(Math.PI / 6), s30 = 0.5;
[[0, 0], [40, 0], [40 * c30, 40 * s30]].forEach((a, i, all) => S.addLine(ws, a, all[(i + 1) % 3]));
const w1 = P.addFeature(w, 'sketch', { plane: top, sketch: ws });
P.addFeature(w, 'extrude', { sketch: w1.id, depth: 10 });
const wr = build(w);
const sides = wr.faces.map((f, index) => ({ ...f, index })).filter((f) => f.type === 'plane' && Math.abs(f.n[1]) < 1e-9);
const angles = [];
for (let i = 0; i < sides.length; i++) for (let k = i + 1; k < sides.length; k++) { const o = await PM.offers(wr, [spot(sides[i]), spot(sides[k])]); angles.push(o.list[0]?.kind === 'angle' ? o.list[0].value : null); }
ok(angles.some((a) => near(a, 150, 1e-4)), `the angle between two faces is offered first: ${angles.join(', ')} (normals 30° wedge: 150)`);

// ---- what cannot be kept
ok((await PM.offers(r, [spot(w2[0])])).why === 'spot', 'one spot on a flat face');
ok((await PM.offers(r, [{ kind: 'body', target: { id: null } }])).why === 'body', 'a whole body');
ok((await PM.offers(r, [{ ...spot(w2[0]), target: { id: 'i1' } }])).why === 'assembly', 'an assembly');
ok((await PM.offers(r, [{ kind: 'arc', target: { id: null } }])).why === 'cut', 'a section cut');
ok((await PM.offers(r, [spot(w2[0]), spot(w2[0])])).why === 'pair', 'the same face twice');
ok(PR.cleanMeasure({ kind: 'distance', a: { name: 'f1.x', at: [0, 0, 0] } }) === null && PR.cleanMeasure({ kind: 'length', a: { name: '<b>', at: [0, 0, 0] } }) === null, 'a bad measure from a file is dropped');

console.log(`test-params-measure: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
