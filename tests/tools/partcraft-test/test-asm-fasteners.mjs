#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-fasteners.mjs — 0.14 MW.142: Find fasteners (asm-fasteners.js). Every screw, nut and washer family of the standard
 * parts at three sizes is built on the mesh kernel and must come out as that kind with sure ≥ 0.5 and the table's sizes; the
 * same after a STEP write and import (what an assembly from a STEP file holds); twelve parts that are not fasteners must not be
 * ticked. Then the assembly rows, the mark in the file, undo-shaped changes, and the parts list grouped or left out.
 * The confusion table is printed at the end.
 *   node tools/partcraft-test/test-asm-fasteners.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runAsmFastenerTests({ ok, section, M }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const F = await import(DEV + 'asm-fasteners.js');
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
  const SP = await import(DEV + 'stdparts.js'), BOM = await import(DEV + 'bom.js'), PL = await import(DEV + 'asm-parts-list.js');
  const ST = await import(DEV + 'sketch-tools.js');
  const SE = await import(DEV + 'step-exact.js'), MI = await import(DEV + 'meshimport.js'), RD = await import(DEV + 'step/read.js');

  section('MW.142: Find fasteners (asm-fasteners.js)');
  const TOP = { kind: 'base', name: 'top' }, FRONT = { kind: 'base', name: 'front' };
  const sketch = (p, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(p, 'sketch', { plane, sketch: sk }); };
  const prism = (name, draw, depth) => { const p = P.newPart(name); const s = sketch(p, TOP, draw); P.addFeature(p, 'extrude', { sketch: s.id, depth }); return p; };
  const circle = (r, c = [0, 0]) => (sk) => S.addCircle(sk, c, r);
  const ring = (R, r) => (sk) => { S.addCircle(sk, [0, 0], R); S.addCircle(sk, [0, 0], r); };
  const poly = (n, af) => (sk) => ST.addPolygon(sk, [0, 0], [af / 2 / Math.cos(Math.PI / n), 0], n);
  const build = (p) => { const r = K.regenerate(p, M); if (![...r.results.values()].every((x) => x.status === 'ok')) throw new Error(p.name + ' did not build'); return r; };
  const near = (a, b, tol = 0.002) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const confusion = new Map();
  const note = (is, got) => { const k = is + ' -> ' + (got.kind ? got.kind + (got.sure < F.MAYBE ? ' (maybe)' : '') : 'nothing'); confusion.set(k, (confusion.get(k) || 0) + 1); };

  // the standard parts: three sizes of each fastener family, as modelled and after STEP
  const KIND = { iso4017: 'screw', iso4014: 'screw', 'asme-hex-bolt': 'screw', iso4032: 'nut', 'asme-hex-nut': 'nut', iso7089: 'washer' };
  const bad = [], badStep = [];
  let n = 0;
  for (const [id, kind] of Object.entries(KIND)) {
    const sizes = SP.templateSizes(id);
    for (const z of [sizes[0], sizes[Math.floor(sizes.length / 2)], sizes[sizes.length - 1]]) {
      const part = SP.makeTemplate(id, z.size), res = build(part), got = F.classify(res);
      const v = Object.fromEntries(part.params.vars.map((x) => [x.name, Number(x.expr)]));
      const row = part.configs.rows.find((r) => r.name === part.configs.active).values;
      Object.assign(v, row);
      const sizeOk = kind === 'screw' ? near(got.size.d, v.d) && near(got.size.length, v.l) && near(got.size.af, v.s)
        : kind === 'nut' ? near(got.size.d, v.d) && near(got.size.af, v.s) && near(got.size.t, v.height)
          : near(got.size.d, v.d1) && near(got.size.od, v.d2) && near(got.size.t, v.h);
      n++; note(kind, got);
      if (got.kind !== kind || !(got.sure >= F.MAYBE) || !sizeOk) bad.push(id + ' ' + z.name + ': ' + JSON.stringify(got));
      const step = SE.stepExact(res, 'x');
      const text = typeof step === 'string' ? step : step.text || step.step;
      const fixed = MI.repairMesh(MI.meshFromStep(RD.readStep(new TextEncoder().encode(text))));
      const imp = P.newPart('Body' + n);
      P.addFeature(imp, 'import', { file: 'x.step', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report });
      const again = F.classify(build(imp));
      note(kind + ' from STEP', again);
      if (again.kind !== kind || !(again.sure >= F.MAYBE) || !near(again.size.d, got.size.d)) badStep.push(id + ' ' + z.name + ': ' + JSON.stringify(again));
    }
  }
  ok(!bad.length, n + ' standard screws, nuts and washers: right kind, sure ≥ 0.5, the table\'s sizes ' + bad.slice(0, 4).join(' | '));
  ok(!badStep.length, 'the same ' + n + ' after STEP write and import ' + badStep.slice(0, 4).join(' | '));

  // not fasteners
  const holed = (name, w, h, t, holes) => prism(name, (sk) => { S.addRect(sk, [-w / 2, -h / 2], [w / 2, h / 2]); for (const [x, y, r] of holes) S.addCircle(sk, [x, y], r); }, t);
  const others = {
    plate: holed('Plate', 80, 40, 5, [[-30, 0, 3], [30, 0, 3]]),
    'plate, one hole': holed('Plate1', 80, 40, 5, [[0, 0, 3]]),
    bush: prism('Bush', ring(8, 5), 25),
    pin: prism('Pin', circle(4), 30),
    gear: SP.makeTemplate('spur-gear'),
    bracket: (() => { const p = P.newPart('Bracket'); const s = sketch(p, FRONT, (sk) => { const pts = [[0, 0], [40, 0], [40, 5], [5, 5], [5, 30], [0, 30]]; for (let i = 0; i < 6; i++) S.addLine(sk, pts[i], pts[(i + 1) % 6]); }); P.addFeature(p, 'extrude', { sketch: s.id, depth: 20 }); return p; })(),
    'block with a hole': holed('Block', 20, 14, 8, [[0, 0, 3]]),
    'thick ring': prism('Ring', ring(12, 7), 9),
    'hex bar': prism('HexBar', poly(6, 13), 50),
    tube: prism('Tube', ring(10, 8), 80),
    sphere: (() => { const p = P.newPart('Ball'); const s = sketch(p, FRONT, (sk) => { S.addArc(sk, [0, 0], [0, -10], [0, 10]); S.addLine(sk, [0, 10], [0, -10]); S.addLine(sk, [0, -20], [0, 20], { construction: true }); }); P.addFeature(p, 'revolve', { sketch: s.id, angle: 360 }); return p; })(),
    'spacer as tall as wide': prism('Spacer', ring(6, 3.2), 12),
    'hinge leaf': holed('Leaf', 60, 30, 3, [[-20, 0, 2.5], [0, 0, 2.5], [20, 0, 2.5]]),
  };
  const ticks = [];
  for (const [what, part] of Object.entries(others)) {
    const got = F.classify(build(part));
    note('not: ' + what, got);
    if (got.kind && got.sure >= F.MAYBE) ticks.push(what + ' ' + JSON.stringify(got));
  }
  ok(!ticks.length, Object.keys(others).length + ' parts that are not fasteners: none would be ticked ' + ticks.join(' | '));
  ok(['bush', 'pin'].every((k) => F.classify(build(others[k])).kind === null), 'a bush longer than wide and a plain pin are not found at all');
  const square = F.classify(build(holed('SquareBlock', 12, 12, 5, [[0, 0, 3]])));
  note('square nut', square);
  ok(square.kind === 'nut' && square.sure < F.MAYBE, 'a square with a hole in nut proportions is only a "maybe": ' + JSON.stringify(square));
  ok(F.classify(null).kind === null && F.classify({ mesh: { indices: [] } }).kind === null, 'no build, no mesh: nothing');

  // over an assembly: hand-made screw, nut and washer (not from the standard parts), 4 of each
  const screw = P.newPart('Body1');
  { const h = sketch(screw, TOP, poly(6, 13)); P.addFeature(screw, 'extrude', { sketch: h.id, depth: 5.5 }); const s = sketch(screw, TOP, circle(4)); P.addFeature(screw, 'extrude', { sketch: s.id, depth: 25, reverse: true }); }
  const nut = prism('Body2', (sk) => { poly(6, 13)(sk); S.addCircle(sk, [0, 0], 4); }, 6.5);
  const washer = prism('Body3', ring(8, 4.2), 1.6);
  const asm = A.newAssembly('T'), builds = new Map();
  const put = (part, copies) => { const first = A.insertPart(asm, part); for (let k = 1; k < copies; k++) A.insertPart(asm, null, { pid: first.part }); builds.set(first.part, build(part)); return first.part; };
  const pPlate = put(others.plate, 1), pBracket = put(others.bracket, 1), pScrew = put(screw, 4), pNut = put(nut, 4), pWasher = put(washer, 4), pPin = put(others.pin, 1);
  const rows = F.findFasteners(asm, builds);
  ok(rows.map((r) => r.kind + ':' + r.count + ':' + r.pid).join() === ['screw:4:' + pScrew, 'nut:4:' + pNut, 'washer:4:' + pWasher].join(), 'three rows, screw × 4, nut × 4, washer × 4: ' + rows.map((r) => r.kind + ' ' + r.name + ' × ' + r.count));
  ok(near(rows[0].size.d, 8) && near(rows[0].size.length, 25) && near(rows[0].size.af, 13) && near(rows[1].size.d, 8) && near(rows[1].size.af, 13) && near(rows[1].size.t, 6.5) && near(rows[2].size.d, 8.4) && near(rows[2].size.od, 16) && near(rows[2].size.t, 1.6), 'with the modelled sizes: ' + JSON.stringify(rows.map((r) => r.size)));
  ok(rows.every((r) => F.ticked(r) && !r.known && !r.mark), 'all three start ticked');
  const clean = A.toJSON(asm);
  ok(!/"fastener"/.test(clean), 'finding writes nothing');

  for (const r of rows) F.setFastener(asm, r.pid, r.kind, 'found');
  ok(F.fastenerCount(asm) === 12 && F.findFasteners(asm, builds).every((r) => r.mark && !F.ticked(r)), 'accepted: 12 copies marked, nothing left to tick');
  F.setFastener(asm, pPin, 'screw');
  ok(F.findFasteners(asm, builds).find((r) => r.pid === pPin)?.mark.by === 'hand' && F.fastenerCount(asm) === 13, 'the pin marked by hand is listed');
  F.setFastener(asm, pPin, null);
  ok(!F.findFasteners(asm, builds).some((r) => r.pid === pPin) && F.fastenerCount(asm) === 12, 'unmarked, it goes');
  ok(F.setFastener(asm, pPin, 'rivet') === false && !asm.parts[pPin].fastener && F.setFastener(asm, 'p999', 'nut') === false, 'an unknown kind or part is refused');

  const text = A.toJSON(asm), back = A.readAssembly(text);
  ok(JSON.stringify(back.parts[pScrew].fastener) === '{"kind":"screw","by":"found"}' && !back.parts[pPlate].fastener, 'saved and read: the marks stay');
  ok(A.fileVersion(asm) === A.fileVersion(A.readAssembly(clean)), 'the marks do not raise the file version (an older PartCraft opens the file and leaves them out)');
  const old = A.toJSON(A.readAssembly(clean));
  ok(!/"fastener"/.test(old) && A.toJSON(A.readAssembly(old)) === old, 'an assembly without marks reads and writes with nothing added');
  const hostile = JSON.parse(text); hostile.parts[pScrew].fastener = { kind: '<b>', by: 'x' }; hostile.parts[pNut].fastener = { kind: 'nut', by: 'zzz' };
  const h = A.readAssembly(hostile);
  ok(!h.parts[pScrew].fastener && h.parts[pNut].fastener.by === 'hand', 'a bad mark in a file is dropped or cleaned');

  // standard parts are known
  const std = A.newAssembly('S'), sb = new Map();
  const add = (part, name) => { const i = A.insertPart(std, part); if (name) std.parts[i.part].name = name; sb.set(i.part, build(part)); return i.part; };
  const marked = SP.makeTemplate('iso4032', 'M8'); marked.stdPart = { family: 'iso4032', size: 'M8' };
  const k1 = add(marked), k2 = add(SP.makeTemplate('iso4017', 'M6'));
  const pinStd = add(SP.makeTemplate('iso2338')), brg = SP.templateSizes('iso15').map((z) => add(SP.makeTemplate('iso15', z.size)));
  const sr = F.findFasteners(std, sb);
  ok(sr.length === 2 && sr.every((r) => r.known && r.sure === 1) && sr.some((r) => r.pid === k1) && sr.some((r) => r.pid === k2), 'standard parts (Fasten a hole, or File › Standard part) show as known: ' + sr.map((r) => r.name));
  ok(!sr.some((r) => r.pid === pinStd || brg.includes(r.pid)), 'the standard pin and every standard bearing are not listed');

  // the parts list: group and leave out
  const bom = BOM.bomRows(asm, builds);
  ok(bom.filter((r) => r.fastener).map((r) => r.fastener).join() === 'screw,nut,washer', 'bomRows carries the mark');
  A.insertPart(asm, null, { pid: pPin });
  const g = BOM.fastenerView(BOM.bomRows(asm, builds), 'group');
  ok(g.rows.map((r) => r.name).join() === 'Plate,Bracket,Pin,Body1,Body2,Body3' && g.from === 3 && g.rows.map((r) => r.item).join() === '1,2,3,4,5,6', 'grouped: the other parts first, then the fasteners, numbered again');
  const csv = BOM.bomCsv(g.rows, { fastenersFrom: g.from }).split('\r\n');
  ok(csv[4] === ',,,Fasteners,,,,,,,' && csv[5].startsWith('4,4,,Body1,'), 'the CSV has the heading line before them');
  const o = BOM.fastenerView(BOM.bomRows(asm, builds), 'omit');
  ok(o.rows.map((r) => r.name).join() === 'Plate,Bracket,Pin' && o.left === 12, 'left out: 12 copies gone from the list');
  ok(BOM.bomCsv(BOM.bomRows(asm, builds)) === BOM.bomCsv(BOM.fastenerView(BOM.bomRows(asm, builds), '').rows), 'neither ticked: the CSV is as before');

  const rowsNow = BOM.bomRows(asm, builds), pl = PL.newPartsList();
  PL.syncPartsList(pl, rowsNow);
  PL.addHandRow(pl, rowsNow);
  pl.edits.x1 = { name: 'Glue', qty: '1' };
  pl.fasteners = 'group';
  let list = PL.partsRows(pl, rowsNow);
  ok(list.map((r) => r.name).join() === 'Plate,Bracket,Pin,Glue,Body1,Body2,Body3' && list.map((r) => r.item).join() === '1,2,6,7,3,4,5', 'drawing list grouped: item numbers stay with their parts');
  const headed = PL.withFastenerHeading(list, pl, 'Fasteners');
  ok(headed.length === 8 && headed[4].heading && headed[4].name === 'Fasteners', 'with its heading line');
  ok(PL.movePart(pl, pPin, 1, rowsNow) && !PL.movePart(pl, pPin, 1, rowsNow) && !PL.movePart(pl, pScrew, -1, rowsNow), 'a row moves within its group, not out of it');
  PL.renumberParts(pl, rowsNow);
  ok(PL.partsRows(pl, rowsNow).map((r) => r.item).join() === '1,2,3,4,5,6,7', 'Renumber numbers the grouped list from the top');
  pl.fasteners = 'omit';
  list = PL.partsRows(pl, rowsNow);
  ok(list.length === 4 && !list.some((r) => r.fastener), 'drawing list with fasteners left out');
  PL.renumberParts(pl, rowsNow);
  ok(PL.partsRows(pl, rowsNow).map((r) => r.item).join() === '1,2,3,4' && pl.numbers[pScrew] > 4 && pl.numbers[pNut] > 4, 'Renumber: the parts left off keep a number after the listed ones');
  ok(PL.readPartsList(JSON.parse(JSON.stringify(pl))).fasteners === 'omit' && PL.readPartsList({ order: [], fasteners: 'zz' }).fasteners === undefined, 'the drawing keeps the choice; a bad one is dropped');

  console.log('\n  confusion table (what it is -> what was said: count)');
  for (const [k, v] of confusion) console.log('    ' + k + ': ' + v);
}

/** 0.14 MW.232: Fasten on all matching holes (asm-holeset.js). */
export async function runHoleSetTests({ ok, section, M }) {
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
  const HS = await import(DEV + 'asm-holeset.js'), F = await import(DEV + 'fastener-stack.js'), BOM = await import(DEV + 'bom.js'), V = await import(DEV + 'vec.js');
  section('hole sets (MW.232)');
  const flange = (count) => {
    const part = P.newPart('Flange'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 60);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 10 });
    const hs = S.newSketch(); S.addPoint(hs, 45, 0);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: hs });
    const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 9, depth: 10, through: true });
    P.addFeature(part, 'cpattern', { seeds: [h.id], axis: { kind: 'world', axis: 'y' }, count, angle: 360 });
    return part;
  };
  const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M, { checkpoints: false })]));
  const asm = A.newAssembly('Flange');
  const plate = A.insertPart(asm, flange(8));
  let B = buildsOf(asm), W = A.placeAll(asm, B).world;
  const hole = F.holeAt(asm, B, W, { inst: plate.id, point: [45, 10, 4.5], normal: [0, 1, 0] });
  const m = HS.matching(B.get(plate.part), plate, W, hole);
  ok(m && m.by === 'pattern' && m.holes.length === 8 && m.holes.every((h) => Math.abs(h.o[1] - 10) < 1e-4 && h.n[1] > 0.999), 'the eight holes of the circular pattern are found, heads up' + (m ? ' (' + m.by + ' ' + m.holes.length + ')' : ''));
  const set = HS.addHoleSet(asm, B, W, { inst: plate.id, seed: m.seed, holes: m.by });
  const per = set.items[0].insts.length;
  ok(set.items.length === 8 && per === 4 && asm.instances.length === 33 && asm.instances.filter((i) => i.hs === set.id).length === 32, 'eight stacks of washer, screw, washer and nut');
  const rows = BOM.bomRows(asm, B);
  ok(rows.length === 4 && rows.filter((r) => r.pid !== plate.part).map((r) => r.qty).sort((a, b) => a - b).join() === '8,8,16', 'the BOM counts 8 screws, 8 nuts and 16 washers');
  ok(A.fileVersion(asm) === 12 && !asm.joints.length, 'assembly file version 12; no joints');
  B = buildsOf(asm); W = A.placeAll(asm, B).world;
  const screws = () => asm.instances.filter((i) => asm.parts[i.part].part.stdPart?.length);
  const radius = (i) => { const w = W.get(i.id); return Math.hypot(w[12], w[14]); };
  ok(screws().length === 8 && screws().every((i) => Math.abs(radius(i) - 45) < 1e-4) && new Set(screws().map((i) => Math.round(Math.atan2(W.get(i.id)[14], W.get(i.id)[12]) * 180 / Math.PI))).size === 8, 'a screw stands in every hole of the circle');
  ok(HS.syncHoleSets(asm, B, W) === false, 'looking again changes nothing');
  const keep = set.items[0].insts[1];
  // the pattern goes to 6
  asm.parts[plate.part].part = JSON.parse(JSON.stringify(asm.parts[plate.part].part));
  asm.parts[plate.part].part.features.at(-1).count = 6;
  B = buildsOf(asm); W = A.placeAll(asm, B).world;
  ok(HS.syncHoleSets(asm, B, W) === true && set.items.length === 6 && asm.instances.length === 25 && set.items[0].insts[1] === keep, 'six holes: six stacks, the first keeps its parts');
  W = A.placeAll(asm, B).world;
  ok(screws().length === 6 && screws().every((i) => Math.abs(radius(i) - 45) < 1e-4), 'and every screw is in a hole again');
  asm.parts[plate.part].part = JSON.parse(JSON.stringify(asm.parts[plate.part].part));
  asm.parts[plate.part].part.features.at(-1).count = 8;
  B = buildsOf(asm); W = A.placeAll(asm, B).world; HS.syncHoleSets(asm, B, W);
  ok(set.items.length === 8, 'back to eight');
  HS.setOff(asm, set.id, set.items[3].key, true);
  B = buildsOf(asm); W = A.placeAll(asm, B).world; HS.syncHoleSets(asm, B, W);
  ok(set.items.length === 7 && asm.instances.length === 29, 'an unticked hole loses its stack');
  // the plate moves: the screws go with it
  plate.place = V.translation([100, 0, 0]);
  W = A.placeAll(asm, B).world;
  ok(screws().every((i) => Math.abs(Math.hypot(W.get(i.id)[12] - 100, W.get(i.id)[14]) - 45) < 1e-4), 'the screws move with the flange');
  let refused = '';
  try { A.moveInstance(asm, screws()[0].id, V.translation([1, 0, 0])); } catch (e) { refused = e.message; }
  ok(/hole set/.test(refused), 'a screw of a set cannot be moved by hand');
  const back = A.readAssembly(A.toJSON(asm));
  ok(back.version === 12 && back.holeSets.length === 1 && back.holeSets[0].items.length === 7 && back.holeSets[0].off.length === 1 && back.instances.filter((i) => i.hs).length === 28, 'save and open keeps the set');
  const bb = buildsOf(back), bw = A.placeAll(back, bb).world;
  ok(HS.syncHoleSets(back, bb, bw) === false && back.instances.length === asm.instances.length, 'and it is not made again on opening');
  const bad = JSON.parse(A.toJSON(asm)); bad.holeSets[0].holes = 'all';
  const got = A.readAssembly(JSON.stringify(bad));
  ok(!got.holeSets && got.instances.every((i) => !i.hs) && A.lastLayoutsDropped() === 1, 'an unreadable set is left out; its parts are plain');
  const ids = HS.breakHoleSet(back, back.holeSets[0].id);
  ok(!back.holeSets && ids.length === 28 && back.instances.every((i) => !i.hs), 'break: plain parts');
  A.removeInstance(asm, plate.id);
  ok(!asm.holeSets && !asm.instances.length, 'removing the flange takes its fasteners');

  // no pattern: the holes of one size on the face
  const part = P.newPart('Bar'), sk = S.newSketch(); S.addRect(sk, [-60, -15], [60, 15]);
  for (const x of [-40, 0, 40]) S.addCircle(sk, [x, 0], 4.5);
  S.addCircle(sk, [20, 0], 3);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 8 });
  const asm2 = A.newAssembly('Bar'), bar = A.insertPart(asm2, part);
  const B2 = buildsOf(asm2), W2 = A.placeAll(asm2, B2).world;
  const h2 = F.holeAt(asm2, B2, W2, { inst: bar.id, point: [40, 8, 4], normal: [0, 1, 0] });
  const m2 = HS.matching(B2.get(bar.part), bar, W2, h2);
  ok(m2 && m2.holes.length === 3 && m2.holes.every((h) => Math.abs(h.r - 4.5) < 1e-3), 'three holes of one size are found, the smaller one is not' + (m2 ? ' (' + m2.by + ' ' + m2.holes.length + ')' : ''));
}

/** 0.15 MW.747: Find hole stacks (asm-stacks.js). Two plates with four matching holes; fasten one; move one plate; a mesh part. */
export async function runHoleStackTests({ ok, section, M }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
  const F = await import(DEV + 'fastener-stack.js'), ST = await import(DEV + 'asm-stacks.js'), MI = await import(DEV + 'meshimport.js'), V = await import(DEV + 'vec.js');
  const AF = await import(DEV + 'asm-fasteners.js');

  section('MW.747: Find hole stacks (asm-stacks.js)');
  const TOP = { kind: 'base', name: 'top' };
  const slab = (name, depth, holes, extra) => {
    const p = P.newPart(name), sk = S.newSketch(); S.addRect(sk, [-40, -30], [40, 30]);
    for (const [x, z, r] of holes) S.addCircle(sk, [x, z], r);
    extra?.(sk);
    const s = P.addFeature(p, 'sketch', { plane: TOP, sketch: sk });
    P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth });
    return p;
  };
  const four = (r) => [[-25, -15, r], [25, -15, r], [-25, 15, r], [25, 15, r]];
  const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M, { checkpoints: false })]));
  const asm = A.newAssembly('Stacks');
  const low = A.insertPart(asm, slab('Plate A', 6, four(4.5)));
  const high = A.insertPart(asm, slab('Plate B', 4, four(4.5)));
  high.place = V.translation([0, 6, 0]);
  const find = () => { const B = buildsOf(asm), W = A.placeAll(asm, B).world; return { B, W, ...ST.findStacks(asm, B, W) }; };

  let r = find();
  ok(r.stacks.length === 4 && r.stacks.every((s) => s.state === 'open' && s.off === 0 && s.parts.length === 2 && Math.abs(s.grip - 10) < 1e-3 && Math.abs(s.parts[0].d - 9) < 1e-6) && !r.unchecked.length,
    'two plates with four matching holes: four stacks, grip 10, none fastened: ' + JSON.stringify(r.stacks.map((s) => [s.state, s.off, s.grip, s.parts.map((p) => p.name)])));
  const plan = F.planStack(asm, r.B, r.W, r.stacks[0].hole, F.DEFAULTS);
  ok(plan.ok && Math.abs(plan.grip - 10) < 1e-3, 'Fasten takes the stack it is opened on: ' + JSON.stringify(plan.blocks));
  F.placeStack(asm, r.B, r.W, plan);
  r = find();
  ok(r.stacks.length === 4 && r.stacks.filter((s) => s.state === 'fastened').length === 1 && r.stacks.filter((s) => s.state === 'open').length === 3,
    'fasten one: it reads as fastened, the other three do not: ' + r.stacks.map((s) => s.state + '/' + s.parts.length));
  ok(r.stacks.find((s) => s.state === 'fastened').fasteners.length === 4, 'the screw, both washers and the nut behind its washer are named');
  ok(r.stacks.every((s) => s.parts.length === 2), 'the washers and the nut are not parts of a stack');

  // a plate moved 0.3 mm
  const lone = A.newAssembly('Off');
  A.insertPart(lone, slab('Plate A', 6, four(4.5))); A.insertPart(lone, slab('Plate B', 4, four(4.5))).place = V.translation([0.3, 6, 0]);
  const BL = buildsOf(lone), WL = A.placeAll(lone, BL).world, off = ST.findStacks(lone, BL, WL);
  ok(off.stacks.length === 4 && off.stacks.every((s) => Math.abs(s.off - 0.3) < 1e-4), 'a plate 0.3 mm over: four stacks off by 0.3 mm: ' + off.stacks.map((s) => s.off));
  lone.instances[1].place = V.translation([1.4, 6, 0]);
  const far = ST.findStacks(lone, BL, A.placeAll(lone, BL).world);
  ok(!far.stacks.length, 'more than 1 mm off is not the same hole');
  lone.instances[1].place = V.translation([0, 9, 0]);
  ok(!ST.findStacks(lone, BL, A.placeAll(lone, BL).world).stacks.length, 'a 3 mm gap ends the run');

  // counterbore-free three parts and two separate runs on one line
  const three = A.newAssembly('Three');
  A.insertPart(three, slab('Base', 5, [[0, 0, 4.5]])); A.insertPart(three, slab('Mid', 3, [[0, 0, 4.5]])).place = V.translation([0, 5, 0]);
  A.insertPart(three, slab('Cap', 2, [[0, 0, 4.5]])).place = V.translation([0, 8, 0]);
  A.insertPart(three, slab('Far', 2, [[0, 0, 4.5]])).place = V.translation([0, 40, 0]);
  const B3 = buildsOf(three), t3 = ST.findStacks(three, B3, A.placeAll(three, B3).world);
  ok(t3.stacks.length === 1 && t3.stacks[0].parts.length === 3 && Math.abs(t3.stacks[0].grip - 10) < 1e-3 && t3.stacks[0].parts.map((p) => p.name.replace(/<.*/, '')).join() === 'Cap,Mid,Base', 'three plates make one stack, head side first; a part far along the line does not join: ' + JSON.stringify(t3.stacks.map((s) => s.parts.map((p) => p.name))));

  // a counterbore seats the head on its floor: that end is the head's, and the grip is shorter by its depth
  const bored = slab('Bored', 6, [[0, 0, 4.5]]);
  const ring = S.newSketch(); S.addCircle(ring, [0, 0], 8);
  const sk2 = P.addFeature(bored, 'sketch', { plane: TOP, sketch: ring });
  P.addFeature(bored, 'extrude', { sketch: sk2.id, op: 'cut', end: 'blind', depth: 3, reverse: true });
  const cb = A.newAssembly('Bored');
  A.insertPart(cb, bored); A.insertPart(cb, slab('Top', 4, [[0, 0, 4.5]])).place = V.translation([0, 6, 0]);
  const BC = buildsOf(cb), WC = A.placeAll(cb, BC).world, c = ST.findStacks(cb, BC, WC).stacks;
  const planned = c.length === 1 ? F.planStack(cb, BC, WC, c[0].hole, F.DEFAULTS) : null;
  ok(c.length === 1 && Math.abs(c[0].grip - 7) < 1e-3 && c[0].parts[0].name.startsWith('Bored') && c[0].parts[0].cbore === 16 && c[0].hole.n[1] < -0.999 && planned.ok && Math.abs(planned.grip - 7) < 1e-3,
    'a counterbored stack: head on the counterbored side, grip 7, and Fasten agrees: ' + JSON.stringify(c.map((s) => [s.grip, s.parts, s.hole.n])) + ' ' + JSON.stringify(planned?.blocks));

  // a marked part is a fastener, not a holed part
  const pid = three.instances[2].part;
  AF.setFastener(three, pid, 'washer', 'hand');
  const t4 = ST.findStacks(three, B3, A.placeAll(three, B3).world);
  ok(t4.stacks.length === 1 && t4.stacks[0].parts.length === 2 && t4.stacks[0].state === 'hardware', 'a part marked as a washer counts as hardware on the stack, not as a clamped part');

  // a mesh-only part (a triangle mesh with no round surfaces) is said to be not checked
  const boxes = A.newAssembly('Mesh');
  A.insertPart(boxes, slab('Plate A', 6, four(4.5)));
  const src = K.regenerate(slab('tmp', 4, four(4.5)), M, { checkpoints: false });
  const imp = P.newPart('Scan');
  const fixed = MI.repairMesh({ positions: Float64Array.from(src.mesh.positions), indices: Uint32Array.from(src.mesh.indices) });
  P.addFeature(imp, 'import', { file: 'scan.stl', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report });
  A.insertPart(boxes, imp).place = V.translation([0, 6, 0]);
  const BM = buildsOf(boxes), tm = ST.findStacks(boxes, BM, A.placeAll(boxes, BM).world);
  ok(!tm.stacks.length && tm.unchecked.length === 1 && tm.unchecked[0].name.startsWith('Scan') && tm.unchecked[0].why === 'mesh', 'a mesh-only part is listed as not checked: ' + JSON.stringify(tm));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  let pass = 0, fail = 0;
  const verbose = process.argv.includes('--verbose');
  const ok = (c, m) => { if (c) { pass++; if (verbose) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  await runAsmFastenerTests({ ok, section: (s) => console.log('\n== ' + s), M });
  await runHoleSetTests({ ok, section: (s) => console.log('\n== ' + s), M });
  await runHoleStackTests({ ok, section: (s) => console.log('\n== ' + s), M });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
