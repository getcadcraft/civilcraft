#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-holetable.mjs — the hole table on drawings (0.4 P23, drawing.js partHoles / holeTableRows / composeSheet): the flange
 * (eight Ø14 holes on r 75: one Hole + a circular pattern) on the exact kernel; the holes found from the cylindrical faces
 * (pattern copies included, the revolve's bore left out), their positions in the top view against 75 cos θ, 75 sin θ from the
 * view box's corner, tags A1…A8 and "Ø14 THRU"; none square to the front view; the table and tags on the sheet and in the
 * PDF (pdftotext); the setting in the part file.
 *   node tools/partcraft-test/test-holetable.mjs [--verbose]    (or runHoleTableTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runHoleTableTests({ ok, section, oc, skip = (m) => console.log('  skip ' + m) }) {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), BD = await import(DEV + 'brep-draw.js'), D = await import(DEV + 'drawing.js');
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  section('hole table on drawings (0.4 P23)');
  const fl = F.flange();
  const part = fl.part;
  const r = B.regenerateBrep(part, oc);
  const holes = D.partHoles(part, r);
  ok(Array.isArray(holes) && holes.length === 8 && holes.every((h) => Math.abs(h.dia - 14) < 1e-6 && h.depth === null && h.callout === 'Ø14 THRU'), `the flange's holes from its cylindrical faces: 8 (one Hole + its circular pattern; the revolve's bore is not a hole), each Ø14 THRU (${holes?.length})`);
  ok(D.partHoles(part, { exact: false }) === null, 'the mesh kernel (no face records): no holes, so no table');
  const data = BD.drawingViews(part, oc, {});
  const top = D.holeTableRows(holes, 'top', data.views.top.box);
  const b = data.views.top.box;
  // top view: right = +x, up = −z; the holes at (75 cos θ, ·, 75 sin θ)
  const want = Array.from({ length: 8 }, (_, k) => { const a = k * Math.PI / 4; return [75 * Math.cos(a) - b.u0, -75 * Math.sin(a) - b.v0]; });
  const matched = top.rows.every((row) => want.some(([x, y]) => Math.abs(row.x - x) < 1e-6 && Math.abs(row.y - y) < 1e-6));
  ok(top.rows.length === 8 && top.skipped === 0 && matched && Math.abs(b.u0 + 100) < 1e-6 && Math.abs(b.v0 + 100) < 1e-6, `top view: 8 rows, every X / Y = 75 cos θ − u0, −75 sin θ − v0 from the view's corner (−100, −100) to 1e-6`);
  ok(top.rows.map((x) => x.tag).join() === 'A1,A2,A3,A4,A5,A6,A7,A8' && top.rows.every((x, i) => i === 0 || top.rows[i - 1].y >= x.y - 1e-9), 'one size, so tags A1 … A8, ordered top to bottom');
  const front = D.holeTableRows(holes, 'front', data.views.front.box);
  ok(front.rows.length === 0 && front.skipped === 8, 'front view: none of them square to it (8 skipped)');
  const sheet = D.composeSheet(data, { name: 'Flange', drawing: { holeTable: { view: 'top' } }, holes });
  const txt = sheet.texts.map((x) => x.text);
  ok(sheet.holeTable && sheet.holeTable.rows.length === 8 && sheet.place.holes && ['A1', 'A8', 'X0 Y0', 'Hole table (top view)', 'Ø14 THRU'].every((s) => txt.includes(s)) && !sheet.omitted.includes('holes'), 'the sheet: the table in a free slot, the tags on the top view, the X0 Y0 origin');
  const { bytes } = await D.toPdf(sheet);
  const f = path.join(REPO, 'tmp', 'partcraft-holetable.pdf');
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, bytes);
  try {
    const pt = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
    ok(/Hole table \(top view\)/.test(pt) && /A8/.test(pt) && /Ø14 THRU/.test(pt) && /X0 Y0/.test(pt), 'the PDF has the table, the tags and the origin (pdftotext)');
  } catch { skip('pdftotext is not installed'); }
  const withT = JSON.parse(JSON.stringify(part)); withT.drawing = { section: null, detail: null, notes: [], holeTable: { view: 'right' } };
  ok(P.readPart(P.toJSON(withT)).drawing.holeTable.view === 'right' && P.fileVersion(withT) === 3, 'the setting is saved with the part (file version 3)');
  const bad = JSON.parse(P.toJSON(withT)); bad.drawing.holeTable = { view: 'iso' };
  let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
  ok(/hole table settings in this file are bad/.test(msg), `a hole table on the isometric view is refused ("${msg}")`);
  // 0.14 MW.159: a hole with a screw size names it; a nut pocket gives its width across the flats (exact kernel)
  const Z = await import(DEV + 'screw-sizes.js');
  const sized = F.flange();
  const h1 = sized.part.features.find((x) => x.type === 'hole');
  Z.setScrew(h1, 'M12');
  const named = D.partHoles(sized.part, B.regenerateBrep(sized.part, oc));
  ok(named.length === 8 && named.every((h) => h.callout === 'Ø13.5 THRU, for M12, normal fit'), `M12 normal: "${named[0]?.callout}"`);
  const plain = B.regenerateBrep(sized.part, oc).stats.volume;
  Z.setHoleKind(h1, 'nut');
  const rn = B.regenerateBrep(sized.part, oc), pocket = D.partHoles(sized.part, rn);
  ok(pocket.length === 8 && pocket.every((h) => h.callout === 'Ø13.5 THRU, for M12, normal fit, NUT POCKET 18.4 A/F × 11'), `nut pocket: "${pocket[0]?.callout}"`);
  // each pocket takes (hexagon − hole) × depth more than the plain hole
  const more = 8 * ((Math.sqrt(3) / 2) * 18.4 ** 2 - Math.PI * 6.75 ** 2) * 11;
  ok(Math.abs(plain - rn.stats.volume - more) < 1e-3 * more, `the exact kernel's nut pockets take the prism formula's volume (${(plain - rn.stats.volume).toFixed(2)} vs ${more.toFixed(2)})`);
  // 0.14 MW.189: a far side is a second line of the callout and part of the table's size text (the mesh kernel builds it)
  const K = await import(DEV + 'kernel.js');
  const S = await import(DEV + 'sketch.js');
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const plate = P.newPart('Plate');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [60, 40]);
  const e = P.addFeature(plate, 'extrude', { sketch: P.addFeature(plate, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }).id, depth: 10 });
  const pts = S.newSketch(); S.addPoint(pts, 15, 20); S.addPoint(pts, 45, 20);
  const hole = P.addFeature(plate, 'hole', { sketch: P.addFeature(plate, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: pts }).id, d: 6.6, through: true });
  Object.assign(hole, { far: 'cbore', farD: 11, farDepth: 4 });
  const two = D.partHoles(plate, K.regenerate(plate, M, { checkpoints: false }));
  ok(two?.length === 2 && two.every((h) => h.callout === 'Ø6.6 THRU\nfar side CBORE Ø11 × 4'), `the far side is a second line: ${JSON.stringify(two?.[0]?.callout)}`);
  const table = D.holeTableRows(two, 'front', { u0: 0, v0: 0, u1: 60, v1: 40 });
  ok(table.rows.length === 2 && table.rows.every((r) => r.size === 'Ø6.6 THRU, far side CBORE Ø11 × 4' && r.lines.length === 2), `the table's size column carries it on one line: ${table.rows[0]?.size}`);
  Object.assign(hole, { far: 'csink', farD: 12, farAngle: 90 });
  const cs = D.partHoles(plate, K.regenerate(plate, M, { checkpoints: false }));
  ok(cs.every((h) => h.callout === 'Ø6.6 THRU\nfar side CSK Ø12 × 90°'), `far countersink: ${JSON.stringify(cs[0]?.callout)}`);
  Object.assign(hole, { through: false, depth: 5 });
  const blind = D.partHoles(plate, K.regenerate(plate, M, { checkpoints: false }));
  ok(blind.every((h) => h.callout === 'Ø6.6 DEEP 5' || !h.callout.includes('far side')), `a blind hole's callout has no far side: ${blind[0]?.callout}`);
  await inspectChecks({ ok, P, B, D, K, S, M, oc });
}

/** A 120 × 60 × 12 plate, x from 5: a plain hole, a counterbore, an M8 tapped hole and a hole patterned to four (seven holes). */
export function inspectPlate({ P, S }, tapped = {}) {
  const part = P.newPart('Plate');
  const sk = S.newSketch(); S.addRect(sk, [5, 0], [125, 60]);
  const e = P.addFeature(part, 'extrude', { sketch: P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }).id, depth: 12 });
  const hole = (x, y, o) => { const s = S.newSketch(); S.addPoint(s, x, y); return P.addFeature(part, 'hole', { sketch: P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: s }).id, ...o }); };
  const plain = hole(20, 45, { d: 6, through: false, depth: 7 });
  const cbore = hole(45, 45, { d: 6.6, through: true, kind: 'cbore', cboreD: 11, cboreDepth: 6 });
  const tap = hole(70, 45, { d: 6.8, through: true, kind: 'tapped', size: 'M8', ...tapped });
  const seed = hole(20, 15, { d: 5, through: true });
  P.addFeature(part, 'lpattern', { seeds: [seed.id], dir: { kind: 'world', axis: 'x' }, spacing: 20, count: 4 });
  return { part, extrude: e, plain, cbore, tap, seed };
}

/** Inspect holes (hole-inspect.js): the model's list, mirrored copies and the hand of their threads, the CSV. */
async function inspectChecks({ ok, P, B, D, K, S, M, oc }) {
  const HI = await import(DEV + 'hole-inspect.js');
  const mesh = (part) => K.regenerate(part, M, { checkpoints: false });
  const short = (r) => `${r.kind} Ø${+r.dia.toFixed(3)} ${r.depth ?? 'thru'} ${r.thread || '-'} ${r.hand || '-'}`;
  const a = inspectPlate({ P, S });
  const want = ['plain Ø6 7 - -', 'cbore Ø6.6 thru - -', 'tapped Ø6.8 thru M8×1.25 right', 'plain Ø5 thru - -', 'plain Ø5 thru - -', 'plain Ø5 thru - -', 'plain Ø5 thru - -'];
  for (const [name, regen] of [['mesh', mesh(a.part)], ['exact', B.regenerateBrep(a.part, oc)]]) {
    const rows = HI.inspectHoles(a.part, regen);
    ok(rows.map(short).join('; ') === want.join('; ') && rows.every((r, i) => r.n === i + 1 && r.tris.length > 0), `Inspect holes, ${name} kernel: seven rows with their sizes, depths and thread (${rows.map(short).join('; ')})`);
    ok(rows[1].cbore?.d === 11 && rows[1].cbore?.depth === 6 && Math.abs(rows[0].hi - rows[0].lo - 7) < 1e-4 && rows[3].center[0] < rows[6].center[0], `${name}: the counterbore's size, the blind hole's 7 mm of wall, the pattern left to right`);
  }
  // the body mirrored about the YZ plane: the copy of every hole, with the thread the model has
  const withMirror = (part) => { const p = JSON.parse(JSON.stringify(part)); P.addFeature(p, 'mirror', { plane: { kind: 'base', name: 'right' }, seeds: 'body' }); return p; };
  for (const [name, part, regen] of [['mesh', withMirror(a.part)], ['exact', withMirror(a.part)]].map(([n, p]) => [n, p, n === 'mesh' ? mesh(p) : B.regenerateBrep(p, oc)])) {
    const rows = HI.inspectHoles(part, regen), taps = rows.filter((r) => r.kind === 'tapped');
    ok(rows.length === 14 && taps.length === 2 && taps.every((r) => r.thread === 'M8×1.25' && r.hand === 'right' && r.notes.join() === 'callout') && Math.abs(taps[0].center[0] + taps[1].center[0]) < 1e-6,
      `${name}: mirrored body, 14 holes; both M8 listed, hand from the callout since no thread is modeled (${rows.length})`);
  }
  const mod = inspectPlate({ P, S }, { modelled: true, clearance: 0.1, through: false, depth: 9 });
  const one = HI.inspectHoles(mod.part, mesh(mod.part)).filter((r) => r.kind === 'tapped');
  ok(one.length === 1 && one[0].hand === 'right' && !one[0].notes.length && Math.abs(one[0].dia - 6.8) < 1e-9 && one[0].depth === 9, `a modeled M8 thread is read right-hand from the mesh (${one[0]?.hand} ${one[0]?.notes})`);
  ok(D.partHoles(mod.part, mesh(mod.part)).length === 7, "the drawing's hole table counts the modeled tapped hole too");
  const m2 = withMirror(mod.part), two = HI.inspectHoles(m2, mesh(m2)).filter((r) => r.kind === 'tapped').sort((p, q) => q.center[0] - p.center[0]);
  ok(two.length === 2 && two[0].hand === 'right' && !two[0].notes.length && two[1].hand === 'left' && two[1].notes.join() === 'left_callout_right' && two[1].center[0] < 0,
    `mirrored body: the copy's thread is left-hand in the model and says its callout reads right-hand (${two.map((r) => r.hand + ' ' + r.notes).join(' / ')})`);
  const opp = JSON.parse(JSON.stringify(mod.part)); opp.mirrored = true;
  const flip = HI.inspectHoles(opp, mesh(opp)).filter((r) => r.kind === 'tapped');
  ok(flip.length === 1 && flip[0].hand === 'left' && flip[0].center[0] < 0, `the opposite hand of the part: left-hand (${flip[0]?.hand})`);
  // a feature mirror of a hole on the same axis, from the far face: two holes, not one
  const fm = inspectPlate({ P, S });
  P.addFeature(fm.part, 'mirror', { plane: { kind: 'base', name: 'right' }, seeds: [fm.plain.id] });
  // (the copy lands off the plate, so it cuts nothing: still seven)
  ok(HI.inspectHoles(fm.part, mesh(fm.part)).length === 7, 'a mirrored copy that cuts nothing is not listed');
  // a Thread on a bore made by a sketch cut, left-hand
  const tb = inspectPlate({ P, S });
  const c = S.newSketch(); S.addCircle(c, [100, 45], 6.6 / 2);
  const cut = P.addFeature(tb.part, 'extrude', { sketch: P.addFeature(tb.part, 'sketch', { plane: { kind: 'face', feature: tb.extrude.id, face: 'end' }, sketch: c }).id, depth: 12, op: 'cut', through: true });
  const r0 = mesh(tb.part);
  ok(HI.inspectHoles(tb.part, r0).length === 7, 'a sketch cut alone is not listed');
  const face = r0.faces.find((f) => f.type === 'cylinder' && f.name.startsWith(cut.id + '.'));
  if (face) {
    const th = P.addFeature(tb.part, 'thread', { faces: [{ name: face.name, at: [...face.at] }], form: 'iso', size: 'auto', hand: 'left', modelled: true });
    const rows = HI.inspectHoles(tb.part, mesh(tb.part)), x = rows.find((r) => r.feature === th.name);
    ok(rows.length === 8 && x && x.kind === 'tapped' && x.hand === 'left' && /^M8/.test(x.thread) && x.depth === null, `a modeled left-hand Thread on a cut bore is listed, left (${x && short(x)})`);
  } else ok(false, 'the cut bore has a named face: ' + r0.faces.map((f) => f.name).join(' '));
  const csv = HI.holeCsv(['No.', 'Thread', 'Depth'], [['1', 'M8, "fine"', '-'], ['2', '=1+1', '-3.5']]);
  ok(csv === '\uFEFFNo.,Thread,Depth\r\n1,"M8, ""fine""",\'-\r\n2,\'=1+1,-3.5\r\n', `CSV quoting, and no cell read as a formula (${JSON.stringify(csv)})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await occtInit({ print: () => {}, printErr: () => {} });
  await runHoleTableTests({ ok, section, oc });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
