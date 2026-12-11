/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --bimpm` (2026-12-09 afternoon, lane bim-imtaar-pm): request #2595 part 2 (the room tag's second line) and #2596 (tracking while
 * a grip is dragged: the DOM-free part).
 *   B  roomSize / sizeText / tagLines; a room tag with Lines area | size | both | none: the text, one undo step, the optional key, Save and reopen,
 *      the tag following a room that changes size, a bad value in the file cleaned
 *   C  the tracker's acquire / drop / hit behaviour that a dragged grip relies on
 */
import path from 'node:path';
import fs from 'node:fs';

export async function bimPmMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MR = await import(path.join(APP, 'model-rooms.js'));
  const G = await import(path.join(APP, 'spaces-geom.js'));
  const RB = await import(path.join(APP, 'room-bounds.js'));
  const SP = await import(path.join(APP, 'spaces-ops.js'));
  const I18 = await import(path.join(APP, 'i18n.js'));
  const MU = await import(path.join(APP, 'model-units.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const TRK = await import(path.join(APP, 'bim-track.js'));
  I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const W = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);
  const snap = (ed) => OPS.snapshotModel(ed);
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const box = (x0, y0, x1, y1) => [{ a: [x0, y0], b: [x1, y0] }, { a: [x1, y0], b: [x1, y1] }, { a: [x1, y1], b: [x0, y1] }, { a: [x0, y1], b: [x0, y0] }];

  console.log('== B: roomSize, sizeText, tagLines');
  const m = (mm) => MU.lenMark(mm, 'm'), mm = (v) => MU.lenMark(v, 'mm');
  let r = G.roomSize(rect(0, 0, 9000, 7000));
  ok(r && near(r.w, 9000, 1e-6) && near(r.d, 7000, 1e-6), 'a 9000 x 7000 rectangle: width 9000, depth 7000', r);
  r = G.roomSize(rect(0, 0, 7000, 9000));
  ok(r && near(r.w, 7000, 1e-6) && near(r.d, 9000, 1e-6), 'a 7000 wide, 9000 deep rectangle keeps X as the width (7000 x 9000)', r);
  { const a = 30 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), turn = ([x, y]) => [x * c - y * s, x * s + y * c];
    r = G.roomSize(rect(0, 0, 9000, 7000).map(turn));
    ok(r && near(r.w, 9000, 1e-6) && near(r.d, 7000, 1e-6), 'the same rectangle turned 30 degrees: still 9000 x 7000, along its own axes', r);
    r = G.roomSize(rect(0, 0, 7000, 9000).map(turn));
    ok(r && near(r.w, 7000, 1e-6) && near(r.d, 9000, 1e-6), 'a 7000 x 9000 turned 30 degrees: the width runs along the axis nearest the plan\'s X (7000), the depth across it (9000)', r); }
  r = G.roomSize([[0, 0], [9000, 0], [9000, 3000], [4000, 3000], [4000, 7000], [0, 7000]]);
  ok(r && near(r.w, 9000, 1e-6) && near(r.d, 7000, 1e-6), 'an L-shaped room gives the box round it (9000 x 7000)', r);
  ok(G.roomSize([[0, 0], [1, 1]]) === null && G.roomSize(null) === null && G.roomSize([[0, 0], [0, 0], [0, 0]]) === null && G.sizeText(null, m) === '', 'no outline, or a point: no size, no text');
  ok(G.sizeText(rect(0, 0, 9000, 7000), m) === '9 m × 7 m', 'in metres: "9 m × 7 m"', G.sizeText(rect(0, 0, 9000, 7000), m));
  ok(G.sizeText(rect(0, 0, 9000, 7000), mm) === '9000 mm × 7000 mm', 'in millimetres: "9000 mm × 7000 mm"', G.sizeText(rect(0, 0, 9000, 7000), mm));
  { const ft = G.sizeText(rect(0, 0, 3810, 3048), (v) => MU.lenMark(v, 'ftin')); ok(ft === "12'-6\" × 10'-0\"", 'in feet and inches: 12\'-6" × 10\'-0"', ft); }
  const who = { number: '101', name: 'Bed Room' };
  ok(G.tagLines(who, { area: '63 m²', size: '9 m × 7 m' }).join('|') === '101|Bed Room|63 m²', 'tagLines with no choice: number, name, area as always');
  ok(G.tagLines(who, { area: '63 m²', size: '9 m × 7 m', second: 'size' }).join('|') === '101|Bed Room|9 m × 7 m', 'second: size');
  ok(G.tagLines(who, { area: '63 m²', size: '9 m × 7 m', second: 'both' }).join('|') === '101|Bed Room|63 m²|9 m × 7 m', 'second: both (area, then size)');
  ok(G.tagLines(who, { area: '63 m²', size: '9 m × 7 m', second: 'none' }).join('|') === '101|Bed Room', 'second: none');
  ok(G.tagLines(who, { area: '63 m²', size: '', second: 'size' }).join('|') === '101|Bed Room' && G.tagLines(who, { area: 'A', second: 'junk' }).join('|') === '101|Bed Room|A', 'no size known: the line is left out; a bad choice means area');
  ok(G.TAG_LINES.join() === 'area,size,both,none' && G.cleanTagLines('size') === 'size' && G.cleanTagLines(7) === 'area' && G.cleanTagLines(undefined) === 'area', 'the choices, and a bad one cleaned to area');

  console.log('== B: a room tag in a model (walls 114.3 thick; the room inside is 8885.7 x 6885.7)');
  MU.setDisplayUnits('m');
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Tag lines', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 't.ifc', now: new Date('2026-12-09T12:00:00Z') })));
  let ed = new IfcEditor(WebIFC, eng);
  const L1 = () => snap(ed).levels[0];
  ed.modelChange(OPS.drawWalls({ storey: L1().guid, segs: box(0, 0, 9000, 7000), typeKey: 'int-2x4' }));
  const roomsOf = (e = ed) => { const s = snap(e), l = s.levels[0], L = OPS.loopsOf(e, l.id); return s.derived.spaces.filter((x) => x.storey === l.id).map((sp) => ({ ...sp, loop: MR.loopAt(L.rooms, sp.seed) })); };
  let rooms = roomsOf();
  ok(rooms.length === 1 && near(rooms[0].loop.area, 8885.7 * 6885.7, 0.1), 'the walls make one room, 8885.7 x 6885.7', rooms[0]?.loop?.area);
  const guid = rooms[0].guid;
  ed.modelChange(SP.nameRoom(guid, { name: 'Bed Room', number: '101' }));
  const tagOf = () => RB.readTags(W(ed)).find((x) => x.target === guid);
  const psetOf = (tag) => W(ed).readPset(tag.id, 'CadCraft_Tag');
  ed.modelChange(SP.placeTags([{ target: guid }]));
  let tg = tagOf();
  ok(tg && tg.text === '101\nBed Room\n61.18 m²' && tg.lines === 'area' && psetOf(tg).Lines === undefined, 'a tag placed as before: number, name, area; no Lines key written (files made before read the same)', [tg?.text, tg?.lines, psetOf(tg)]);
  const n0 = ed.changes.length;
  ed.modelChange(SP.moveTag(tg.guid, { lines: 'size' }));
  tg = tagOf();
  ok(tg.lines === 'size' && tg.text === '101\nBed Room\n8.89 m × 6.89 m' && psetOf(tg).Lines === 'size', 'second line: size. "Bed Room" over "8.89 m × 6.89 m" (the room inside the faces, in the project unit)', [tg.text, tg.lines]);
  ok(ed.changes.length === n0 + 1, 'one undo step', ed.changes.length - n0);
  ed.undo();
  ok(tagOf().lines === 'area' && tagOf().text === '101\nBed Room\n61.18 m²', 'Undo puts the area back (one step)', tagOf().text);
  ed.redo();
  ed.modelChange(SP.moveTag(tagOf().guid, { lines: 'both' }));
  ok(tagOf().text === '101\nBed Room\n61.18 m²\n8.89 m × 6.89 m', 'both: area, then size', tagOf().text);
  ed.modelChange(SP.moveTag(tagOf().guid, { lines: 'none' }));
  ok(tagOf().text === '101\nBed Room' && tagOf().lines === 'none', 'none: only the number and the name', tagOf().text);
  ed.modelChange(SP.moveTag(tagOf().guid, { lines: 'size' }));
  const saved = ed.save();
  { const e2 = await boot(saved);
    const t2 = RB.readTags(W(e2)).find((x) => x.target === guid);
    ok(t2 && t2.lines === 'size' && t2.text === '101\nBed Room\n8.89 m × 6.89 m', 'Save and reopen: the choice and the text are still there', [t2?.lines, t2?.text]); }
  // the tag follows a room that changes size: the east wall out to x = 11000
  const east = snap(ed).walls.find((x) => near(x.a[0], 9000) && near(x.b[0], 9000));
  ed.modelChange(OPS.changeWall(east.guid, { a: [11000, east.a[1]], b: [11000, east.b[1]] }));
  ok(tagOf().text === '101\nBed Room\n10.89 m × 6.89 m', 'the east wall moved 2000: the tag says 10.89 m × 6.89 m by itself', tagOf().text);
  ed.undo();
  ok(tagOf().text === '101\nBed Room\n8.89 m × 6.89 m', 'and undo of the wall puts it back', tagOf().text);
  // feet and inches
  MU.setDisplayUnits('ftin');
  ed.modelChange(SP.moveTag(tagOf().guid, { lines: 'both' }));
  ok(/ft²\n\d+'-/.test(tagOf().text), 'in a feet-and-inches project the size is in feet and inches', tagOf().text);
  MU.setDisplayUnits('m');
  // a bad value in a file is cleaned on load; a tag with no key reads as area
  { const t0 = tagOf(); ed.modelChange(OPS.op((w) => { w.upsertPset(t0.id, 'CadCraft_Tag', [['Lines', 'IFCLABEL', 'sideways']]); return { id: t0.id, ids: [t0.id] }; }));
    ok(tagOf().lines === 'area', 'a bad value in the file reads as area', tagOf().lines); }

  console.log('== C: the tracker a dragged grip uses');
  { const timers = []; const T = { set: (f) => { timers.push(f); return timers.length; }, clear: (h) => { timers[h - 1] = null; } };
    const tr = TRK.makeTracker({ on: true, timer: T });
    const res = { p: [5000, 0], kind: 'end' };
    ok(tr.snap([5002, 3], res, { tol: 100 }) === res, 'a pointer on a wall end passes through and starts the rest timer');
    timers.forEach((f) => f && f()); timers.length = 0;
    ok(tr.acquired.length === 1 && tr.acquired[0][0] === 5000, 'resting on it acquires the end');
    const h = tr.snap([4990, 3000], { p: [4990, 3000], kind: 'free' }, { tol: 100 });
    ok(h.kind === 'track' && near(h.p[0], 5000, 1e-6) && near(h.p[1], 3000, 1e-6), 'the pointer 10 off the vertical through it lands exactly on the line (5000, 3000)', h.p);
    tr.clear();
    ok(tr.acquired.length === 0 && tr.hit === null, 'clear() drops every acquired point (when the drag ends)');
    const off = TRK.makeTracker({ on: false, timer: T });
    ok(off.snap([1, 1], res, { tol: 100 }) === res && off.acquired.length === 0, 'tracking off: nothing is acquired and nothing changes'); }
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
