#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sketch-block.mjs — sketch blocks with splines and text, and dimensions on one part of a block copy (0.15 MW.713), in Node with
 * manifold-3d: placing (moved, turned, scaled), the solver on a copy's line / point / circle, Edit block (kept and dropped dimensions),
 * explode, delete, save and open (file version, block file), profile and Extrude.
 *   node tools/partcraft-test/test-sketch-block.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const FONTS = path.join(REPO, 'public_html');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const BL = await import(DEV + 'sketch-block.js');
const K = await import(DEV + 'kernel.js');
const B = await import(DEV + 'brep.js');
const TF = await import(DEV + 'text-font.js');
const { solveSketch, analyze } = await import(DEV + 'solver.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
TF.setOutlineMerge(M);
const font = TF.parseFont(fs.readFileSync(path.join(FONTS, TF.BUNDLED.sans.base, TF.fontFile('sans', false, false))), { overlaps: TF.BUNDLED.sans.base !== TF.FONT_BASE });

/** A sketch with an open spline closed by a line, and the word "O" inside; → { sk, spline, line, text }. */
function drawing() {
  const sk = S.newSketch();
  const line = S.addLine(sk, [0, 0], [20, 0]);
  const sp = S.addSpline(sk, [line.p2, [15, 9], [5, 11], line.p1], { kind: 'fit' });
  const text = TF.addText(sk, { text: 'O', size: 4, x: 8, y: 2 }, font);
  return { sk, spline: sp.id, line, text: text.id };
}

section('a block holds a spline and text');
const blocks = [];
const d = drawing();
const curve0 = S.tessSpline(d.sk, S.byId(d.sk, d.spline), 16);
const words0 = JSON.stringify(d.sk.texts[0].loops);
const made = BL.makeBlock(d.sk, blocks, [d.line.id, d.spline, d.text], 'Leaf', [0, 0], S.removeEntities);
ok(!made.error, 'made: ' + made.error);
ok(made.block.entities.some((e) => e.type === 'spline') && made.block.texts?.length === 1, 'the definition holds the spline and the text');
ok(!d.sk.texts && !d.sk.entities.some((e) => e.type === 'spline'), 'the originals left the sketch');
const sk = d.sk;
const two = BL.insertBlock(sk, blocks, made.block.id, [50, 10], 90, 2.5).instance;
const one = sk.blocks[0];
const put = BL.placer(made.block, [50, 10], 90, 2.5);
const all = BL.withDerived(sk);
const curve2 = S.tessSpline(all, all.entities.find((e) => e.id === `${two.id}:${d.spline}`), 16);
ok(curve2.length === curve0.length && curve2.every((q, i) => { const w = put(curve0[i]); return near(q[0], w[0], 1e-9) && near(q[1], w[1], 1e-9); }), 'the placed spline is the drawn one moved, turned 90° and 2.5 times as big');
const t2 = BL.instanceTexts(sk, two)[0];
ok(near(t2.size, 10) && near(t2.angle, 90) && near(t2.x, put([8, 2])[0]) && near(t2.y, put([8, 2])[1]) && near(t2.loops[0][0], JSON.parse(words0)[0][0] * 2.5), 'the placed text is moved, turned and scaled');
const pr = S.profile(sk);
ok(!pr.error && pr.loops.length === 6, 'profile: two outlines and the letters of two texts: ' + (pr.error || pr.loops.length));
ok(!B.profileCurves(sk).error, 'the exact kernel reads the same profile');

section('a dimension on one line of a copy');
const L2 = `${two.id}:${d.line.id}`;
ok(S.byId(sk, L2)?.type === 'line' && S.matchSig(sk, 'distance', ['O', L2])?.sig === 'PL', 'the line of the second copy is a target');
const dim = S.addConstraint(sk, 'distance', ['O', L2], 30);
let res = solveSketch(sk);
const at2 = () => S.byId(sk, two.at);
ok(res.ok && near(Math.abs(at2().x), 30) && near(at2().y, 10), `the copy moved to suit: ${at2().x}, ${at2().y}`);
ok(near(Math.abs(S.pointXY(sk, S.byId(sk, L2).p1)[0]), 30), 'the line stands 30 from the origin');
ok(!analyze(sk).redundant.includes(dim.id), 'it is a real dimension');
const corner = `${two.id}:${d.line.p2}`;
S.addConstraint(sk, 'vdistance', ['O', corner], 70);
res = solveSketch(sk);
ok(res.ok && near(S.pointXY(sk, corner)[1], 70), 'a dimension on a point of a copy');
const own = S.addConstraint(sk, 'distance', [L2]);
ok(analyze(sk).redundant.includes(own.id), "a size inside one copy can only be a reference (the tool marks it so)");
S.removeConstraints(sk, [own.id]);

section('save, open, block file, version');
const part = P.newPart('Blocks');
part.sketchBlocks = blocks;
const front = { kind: 'fixed', o: [0, 0, 0], n: [0, 0, 1] };
const f = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
ok(P.fileVersion(part) === 81 && P.VERSION >= 81, `the file says version ${P.fileVersion(part)}`);
const back = P.readPart(P.toJSON(part));
const bsk = back.features[0].sketch;
ok(bsk.blocks.length === 2 && bsk.constraints.length === 2 && back.sketchBlocks[0].texts.length === 1 && back.sketchBlocks[0].entities.some((e) => e.type === 'spline'), 'kept: copies, both dimensions, spline and text');
ok(S.profile(bsk).loops.length === 6 && solveSketch(bsk).ok, 'the reopened sketch profiles and solves');
const asFile = BL.blockFromFile(JSON.parse(JSON.stringify(BL.blockToFile(blocks[0]))));
ok(asFile.texts.length === 1 && asFile.entities.some((e) => e.type === 'spline'), 'a block file keeps spline and text');
let threw = false;
try { const bad = BL.blockToFile(blocks[0]); bad.block.entities.find((e) => e.type === 'spline').pts = ['nope', 'x']; BL.blockFromFile(bad); } catch { threw = true; }
ok(threw, 'a damaged spline in a block file is refused');

const pasted = S.readSketch(JSON.parse(JSON.stringify(sk)));
ok(!pasted.blocks && !pasted.constraints.length, 'a sketch read on its own (paste) drops the copies and their dimensions instead of keeping copies the part has no block for');

section('extrude, edit the block, dropped dimensions');
const ex = P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 3 });
const vol = () => { const r = K.regenerate(part, M); ok(r.results.get(ex.id)?.status === 'ok', 'extrude builds: ' + r.results.get(ex.id)?.error); return r.stats?.volume; };
const v1 = vol();
const edit = BL.definitionSketch(blocks[0]);
ok(edit.texts.length === 1, 'Edit block shows the text');
S.byId(edit, blocks[0].entities.find((e) => e.type === 'spline').pts[1]).y += 8;
let w = BL.writeBack(blocks, blocks[0].id, edit, [sk]);
solveSketch(sk);
ok(w.lost === 0 && sk.constraints.length === 2, 'a changed spline keeps the dimensions');
const v2 = vol();
ok(v2 > v1 * 1.05, `both copies changed and the solid was rebuilt: ${v1?.toFixed(1)} → ${v2?.toFixed(1)}`);
const edit2 = BL.definitionSketch(blocks[0]);
S.removeEntities(edit2, [d.line.id]);
S.addLine(edit2, edit2.entities.find((e) => e.type === 'spline').pts[0], edit2.entities.find((e) => e.type === 'spline').pts.at(-1));
w = BL.writeBack(blocks, blocks[0].id, edit2, [sk]);
ok(w.lost === 1 && w.dropped[0].c.id === dim.id && w.dropped[0].at === 0, 'the dimension on the deleted line is dropped and reported');
ok(sk.constraints.length === 1 && solveSketch(sk).ok, 'the dimension on the point stays');

section('explode and delete');
const copy = JSON.parse(JSON.stringify(sk));
ok(!BL.explode(copy, two.id).error && copy.texts.length === 1 && copy.entities.some((e) => e.type === 'spline') && copy.constraints.every((c) => c.refs.every((r) => !BL.isCopyId(r))) && solveSketch(copy).ok, 'explode: plain spline and text; the dimension now names the plain point');
ok(S.readSketch(JSON.parse(JSON.stringify(copy))).texts.length === 1, 'the exploded sketch reads back');
BL.removeInstance(sk, two.id);
ok(sk.blocks.length === 1 && sk.blocks[0].id === one.id && !sk.constraints.length, 'deleting a copy takes its dimensions');

section('old blocks are unchanged');
const plain = P.newPart('plain');
const psk = S.newSketch(); const r = S.addRect(psk, [0, 0], [5, 5]); const pb = [];
BL.makeBlock(psk, pb, r.lines, 'Box', null, S.removeEntities);
plain.sketchBlocks = pb; P.addFeature(plain, 'sketch', { plane: front, sketch: psk });
ok(P.fileVersion(plain) < 81 && !pb[0].texts, 'a block of lines alone keeps the old file version');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
