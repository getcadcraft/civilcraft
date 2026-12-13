#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ask-selection.mjs — 0.14 MW.214: partcraft/dev/ask-selection.js on a built part (mesh kernel): the facts of faces, edges, points,
 * bodies and features against worked values, the 20 cap, the line under the Ask box.
 *   node tools/partcraft-test/test-ask-selection.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { partModules, PartSession } from '../cli/headless/part.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dev = (f) => import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/partcraft/dev', f)).href);
const m = await partModules();
const I = await dev('i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await dev('sketch.js'), A = await dev('ask-selection.js');

let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) { pass++; console.log('  ok   ' + msg); } else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// a 100 × 60 × 10 block with a 10 mm hole through its middle
const part = m.P.newPart('Block');
const bs = S.newSketch(); S.addRect(bs, [0, 0], [100, 60]);
const sk = m.P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: bs });
const ex = m.P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', end: 'blind', depth: 10 });
const hs = S.newSketch(); S.addPoint(hs, 50, 30);
const hsk = m.P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: hs });
const hole = m.P.addFeature(part, 'hole', { sketch: hsk.id, kind: 'simple', d: 10, through: true });
const regen = new PartSession(part, m).regen();
const faces = regen.faces, edges = regen.edges;
const cyl = faces.findIndex((f) => f.type === 'cylinder');
const top = faces.findIndex((f) => f.name === ex.id + '.end');
const long = edges.findIndex((e) => e.type === 'line' && e.faces.includes(ex.id + '.end') && near(e.len, 100, 1e-6));
const rim = edges.findIndex((e) => e.type === 'circle' && e.faces.includes(ex.id + '.end'));
ok(cyl >= 0 && top >= 0 && long >= 0 && rim >= 0, 'the part built: hole face, top face, a long top edge, the hole rim', [cyl, top, long, rim]);
const ask = (o) => A.selectionOf({ part, regen, ...o });
const F = (i) => ({ kind: 'face', face: i }), E = (i) => ({ kind: 'edge', edge: i });

let s = ask({ multi: [F(cyl), E(long)] });
const [face, edge] = s.items;
ok(s.items.length === 2 && s.counts.face === 1 && s.counts.edge === 1 && s.more === 0, 'a face and an edge: two items', s.counts);
ok(face.kind === 'face' && face.geom.type === 'cylinder' && face.geom.radius === 5 && near(Math.abs(face.geom.axis.direction[1]), 1, 1e-12), 'the hole face: cylinder, radius 5, axis up', face.geom);
ok(face.geom.fromFacets === true && face.geom.area < 2 * Math.PI * 5 * 10 + 1e-9 && near(face.geom.area, 2 * Math.PI * 5 * 10, 1), 'its area is 2π·5·10 from the facets, and says so', face.geom.area);
ok(face.of === hole.id && face.label === hole.name && face.handle === 'F' + cyl && face.id === faces[cyl].name && face.ref.name === faces[cyl].name && face.ref.at.length === 3, 'it names the hole, its handle and its ref', face);
ok(edge.kind === 'edge' && edge.geom.type === 'straight' && near(edge.geom.length, 100, 1e-9) && near(Math.hypot(...edge.geom.to.map((v, i) => v - edge.geom.from[i])), 100, 1e-9) && !edge.geom.fromFacets, 'the top edge: straight, 100 mm, its end points', edge.geom);
ok(edge.ref.faces.length === 2 && edge.id === edge.ref.faces.join('|') && edge.of === ex.id, 'its ref is the two face names, its feature the extrude', edge);
s = ask({ pick: F(top) });
ok(s.items[0].geom.type === 'flat' && near(Math.abs(s.items[0].geom.normal[1]), 1, 1e-12) && near(s.items[0].geom.area, 6000 - Math.PI * 25, 1), 'the top face: flat, normal up, 6000 less the hole', s.items[0].geom);
s = ask({ pick: E(rim) });
ok(s.items[0].geom.type === 'circle' && s.items[0].geom.radius === 5 && s.items[0].geom.length === 2 * Math.PI * 5 && !s.items[0].geom.from, 'the hole rim: a circle, length 2πr to 64 bits, no end points', s.items[0].geom);
const q = A.edgeGeom({ type: 'circle', circ: { c: [0, 0, 0], n: [0, 0, 1], r: 2 }, a: [2, 0, 0], at: [2 * Math.cos(Math.PI * 0.6), 2 * Math.sin(Math.PI * 0.6), 0], b: [0, -2, 0] }, true);
ok(q.type === 'arc' && near(q.length, 2 * 1.5 * Math.PI, 1e-12) && q.from && q.to, 'a three quarter arc: 3π, with end points', q);
ok(A.faceGeom({ type: 'torus', area: 1 }, true).type === 'other' && A.edgeGeom({ type: 'curve', len: 3 }, false).type === 'other', 'a surface or curve with no word of its own says "other"');
s = ask({ pick: { kind: 'point', p: [1 / 3, 10, 0] } });
ok(s.items[0].kind === 'point' && s.items[0].geom.at[0] === 1 / 3 && s.items[0].id === '0.333333,10,0', 'a point: its coordinates, full precision in the facts', s.items[0]);
s = ask({ pick: { kind: 'body', comp: 0, count: 1 }, bodyName: () => 'Whole part' });
ok(s.items[0].kind === 'body' && s.items[0].label === 'Whole part', 'a body', s.items[0]);
s = ask({ sel: { kind: 'feature', id: ex.id } });
ok(s.items.length === 1 && s.items[0].kind === 'feature' && s.items[0].id === ex.id && s.items[0].label === ex.name, 'a feature, as before', s.items);
ok(!ask({}).items.length && !ask({ sel: { kind: 'plane', name: 'top' } }).items.length && !ask({ mode: 'assembly', pick: F(top) }).items.length, 'nothing, a base plane or an assembly: nothing');
ok(ask({ mode: 'sketch', sel: { kind: 'feature', id: sk.id }, pick: F(top) }).items.map((x) => x.kind).join() === 'feature', 'in a sketch an old 3D pick is not sent');
s = ask({ multi: Array.from({ length: 23 }, (_, i) => E(i % edges.length)) });
ok(s.items.length === 20 && s.more === 3 && s.counts.edge === 23, 'more than 20: the first 20 and more: 3', [s.items.length, s.more]);
const line = (o) => A.selectionLine(ask(o), 'en', I.t);
ok(line({ multi: [F(cyl), E(long)] }) === 'With your question: 1 face and 1 edge', 'the line: 1 face and 1 edge', line({ multi: [F(cyl), E(long)] }));
ok(line({ multi: [F(cyl), F(top), E(long)] }) === 'With your question: 2 faces and 1 edge', 'plurals', line({ multi: [F(cyl), F(top), E(long)] }));
ok(line({}) === '', 'nothing selected: no line');
ok(/23 edges\. The first 20 are sent\./.test(line({ multi: Array.from({ length: 23 }, () => E(long)) })), 'the line says when only 20 are sent');

// 0.15 MW.604: the pinned set
console.log('pinned set');
const two = ask({ multi: [F(cyl), F(top)] });
let pins = A.pinSet([], two.items);
ok(pins.length === 2 && pins.every((p) => p.kind === 'face' && p.ref.name), 'Pin: two faces become two pins by ref', pins);
ok(A.pinSet(pins, two.items, true).length === 2, 'Add to pinned: the same faces are not pinned twice');
pins = A.pinSet(pins, ask({ multi: [E(long)] }).items, true);
ok(pins.length === 3 && pins[2].kind === 'edge', 'Add to pinned: an edge joins the set', pins.map((p) => p.kind));
ok(A.pinSet(pins, two.items, false).length === 2, 'Pin without add replaces the set');
ok(A.pinSet([], ask({ sel: { kind: 'feature', id: ex.id } }).items).length === 0, 'a feature is not pinned');
ok(A.pinSet([], ask({ multi: Array.from({ length: 23 }, (_, i) => E(i % edges.length)) }).items).length <= A.MAX_ITEMS, 'at most 20 pins');
let pn = A.pinnedOf({ pins, part, regen });
ok(pn.items.length === 3 && pn.lost === 0 && pn.items.every((x) => x.pinned && x.handle && x.geom), 'pinnedOf: found again, marked pinned, with facts', pn.items.map((x) => x.handle));
ok(pn.items[0].geom.type === 'cylinder' || pn.items[0].geom.type === 'flat', 'the facts are the face\'s own');
// a rebuild that moves faces: the pin follows the ref, not the old index
const regen2 = { ...regen, faces: [...faces].reverse(), edges: [...edges].reverse() };
const pn2 = A.pinnedOf({ pins, part, regen: regen2 });
ok(pn2.lost === 0 && pn2.items.map((x) => x.id).join() === pn.items.map((x) => x.id).join() && pn2.items[0].handle !== pn.items[0].handle, 'after a rebuild that reorders: the same faces, new handles');
// a face that is gone is kept as lost
const gone = { ...regen, faces: faces.filter((f) => f.type !== 'cylinder') };
const pn3 = A.pinnedOf({ pins, part, regen: gone });
ok(pn3.items.length === 3 && pn3.lost === 1 && pn3.items.find((x) => x.lost).kind === 'face' && !pn3.items.find((x) => x.lost).geom, 'a face that is gone stays in the list as lost', pn3.lost);
ok(A.pinnedOf({ pins: [], part, regen }).items.length === 0 && A.pinnedOf({}).items.length === 0, 'no pins: empty');
// the file field: round trip, and a broken entry is dropped
const back = A.cleanPins(JSON.parse(JSON.stringify(pins)));
ok(JSON.stringify(back.map((p) => p.ref)) === JSON.stringify(pins.map((p) => p.ref)) && back.length === 3, 'the file field survives a save and read');
ok(A.cleanPins([{ kind: 'face', ref: { name: 'x', at: [1, 'a', 3] } }, null, { kind: 'edge', ref: { faces: 'no', at: [0, 0, 0] } }, { kind: 'point', at: [1, 2, 3] }, 'x']).length === 1, 'broken pins are dropped, a point is kept');
ok(A.cleanPins('nope').length === 0 && A.cleanPins(Array.from({ length: 30 }, () => ({ kind: 'point', at: [0, 0, 0] }))).length === 20, 'not a list: nothing; more than 20: 20');
const Pt = await dev('part.js');
const rd = Pt.readPart(JSON.parse(JSON.stringify({ ...part, askPins: pins })));
ok(rd && rd.askPins && rd.askPins.length === 3, 'part.js reads askPins back', rd && rd.askPins);
const old = Pt.readPart(JSON.parse(JSON.stringify(part)));
ok(old && old.askPins === undefined, 'a file without pins reads without');

// 0.15 MW.604, lane 2: the picture on a note, the language words, the tools
const PN = await dev('part-notes.js');
const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const np = JSON.parse(JSON.stringify(part)); np.notes = [];
const made = PN.addNote(np, { text: 'look', on: { kind: 'face', ref: pins[0].ref }, at: [0, 0, 0], pic: jpg });
ok(made.pic === jpg && PN.cleanNotes(JSON.parse(JSON.stringify(np.notes)))[0].pic === jpg, 'a note keeps its picture through a save and read');
ok(!PN.addNote(np, { text: 'x', on: { kind: 'face', ref: pins[0].ref }, at: [0, 0, 0], pic: 'data:text/html;base64,AAAA' }).pic, 'a picture that is not a small JPEG is dropped');
ok(!PN.addNote(np, { text: 'y', on: { kind: 'face', ref: pins[0].ref }, at: [0, 0, 0], pic: 'data:image/jpeg;base64,' + 'A'.repeat(PN.MAX_PIC) }).pic, 'a picture over the size cap is dropped');
const NT = await dev('note-tools.js');
ok(NT.noteRow(np, made).has_picture === true && !('pic' in NT.noteRow(np, made)), 'notes_list says a note has a picture without carrying it');
const enj = JSON.parse(fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8'));
const words = ['pc.pin.pin', 'pc.pin.add', 'pc.pin.unpin', 'pc.pin.chip', 'ui.measure.send', 'ui.measure.sent', 'ui.notes.pic.keep', 'ui.tb.editmenu.ask_pin', 'input.cmd.edit.ask-pin', 'input.cmd.edit.ask-unpin'];
ok(words.every((k) => enj[k] && enj['@context'][k]), 'the words are in the language file, each with its note for translators', words.filter((k) => !enj[k]));
const agentsSrc = fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/partcraft/dev/agents.js'), 'utf8');
ok(['selection_pinned', 'measure_last', 'note_picture'].every((n) => agentsSrc.includes("name: '" + n + "'")), 'the three read tools are registered');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
