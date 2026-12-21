#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-draw-notes.mjs — 0.12 ORS4.13 and ORS4.14 (lane draw-notes): notes, leader notes, tables, hatch, pictures, welding
 * and surface texture symbols, free lines, copy / paste / align, revision tags and Issue revision's data; the assembly drawing
 * on the shipped mesh kernel with balloons that keep their places and a parts list that can be reordered, renumbered and edited.
 * Positions are checked against values worked out by hand.
 *   node tools/partcraft-test/test-ors4-draw-notes.mjs   (or runDrawNoteTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runDrawNoteTests({ ok, section, M = null }) {
  const imp = (f) => import(DEV + f);
  const K = await imp('kernel.js'), P = await imp('part.js'), S = await imp('sketch.js'), D = await imp('drawing.js'), DM = await imp('drawing-model.js'), G = await imp('gdt.js');
  const I = await imp('drawing-items.js'), ID = await imp('drawing-items-draw.js'), PL = await imp('asm-parts-list.js'), AS = await imp('asm-sheet.js'), A = await imp('assembly.js'), BOM = await imp('bom.js'), V = await imp('vec.js'), EX = await imp('explode.js');
  const T = await imp('draftkit/tables.js'), H = await imp('draftkit/hatch.js');
  const { solveSketch } = await imp('solver.js');
  const I18N = await imp('i18n.js');
  try { I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) }); } catch { /* optional */ }
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;
  const date = new Date('2026-11-26T00:00:00Z');
  const box = (name, w, h, d) => {
    const part = P.newPart(name), sk = S.newSketch();
    const rect = S.addRect(sk, [0, 0], [w, h]);
    solveSketch(sk);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: d });
    return { part, rect };
  };

  section('ORS4.13 shared drafting code');
  {
    const r = spawnSync(process.execPath, [path.join(REPO, 'tools/draftkit/sync.mjs'), '--check', 'partcraft'], { encoding: 'utf8' });
    ok(r.status === 0, 'PartCraft carries CadCraft\'s hatch, table and text files byte for byte (tools/draftkit/sync.mjs --check): ' + r.stdout.trim().split('\n').pop());
  }

  const plate = box('Plate', 100, 50, 20).part;
  const regen = K.regenerate(plate, M);
  const base = () => ({ section: null, detail: null, notes: [] });
  const compose = (d, opts = {}) => D.composeSheet(D.meshViews(regen.mesh, { M, section: d.section, drawing: d }), { name: 'Plate', drawing: d, annotate: G.annotationGeometry, date, ...opts });

  section('ORS4.13 notes and leader notes (CadCraft text codes)');
  {
    const d = base();
    const n = I.addItem(d, { kind: 'note', sheet: 's1', at: [300, 250], s: 'Break all edges\\P\\L0.5 max\\l %%d \\S1/2;', h: 3.5 });
    let sh = compose(d);
    const words = sh.texts.map((q) => q.text);
    ok(words.includes('Break all edges'), 'a note\'s first line is on the sheet');
    ok(words.some((w) => w.includes('0.5 max')) && words.some((w) => w.includes('°')) && words.includes('1') && words.includes('2'), '%%d is a degree sign and \\S1/2; is stacked');
    const first = sh.texts.find((q) => q.text === 'Break all edges');
    ok(near(first.x, 300) && near(first.y, 250 - 3.5 * 0.85), 'the first line starts at the note\'s top left corner');
    const wrapped = ID.textLines('one two three four five six seven eight', 3.5, { w: 25 });
    ok(wrapped.length > 2 && wrapped.every((l) => l.w <= 25.01), 'a wrap width breaks the words into lines no wider than it (' + wrapped.length + ' lines)');
    const L = I.addItem(d, { kind: 'leader', view: 'front', at: [100, 20], off: [20, 12], s: 'Deburr', h: 3.5, head: 'arrow' });
    sh = compose(d);
    const it = sh.items.find((q) => q.id === L);
    const a = sh.maps.front.toSheet(100, 20);
    ok(it && near(it.anchor[0], a[0]) && near(it.anchor[1], a[1]), 'a leader note points at its view point');
    DM.setLayout(d, 'front', { at: [120, 90] });
    const moved = compose(d).items.find((q) => q.id === L);
    ok(!near(moved.anchor[0], a[0]) && near(moved.box[0] - moved.anchor[0], it.box[0] - it.anchor[0]), 'moving the view takes the leader note with it');
    ok(I.itemById(d, n).at[0] === 300, 'the sheet note stayed');
  }

  section('ORS4.13 tables (CadCraft\'s table engine)');
  {
    const d = base();
    let rec = T.newTable({ rows: 2, cols: 3, h: 2.5, title: true, header: true, width: 30 });
    rec = T.setCell(T.setCell(T.setCell(rec, 0, 0, 'Fits'), 2, 0, '12'), 2, 1, '30');
    rec = T.setCell(rec, 2, 2, '=A3+B3');
    const id = I.addItem(d, { kind: 'table', sheet: 's1', at: [250, 200], table: rec });
    const sh = compose(d), it = sh.items.find((q) => q.id === id);
    ok(near(it.box[0], 250) && near(it.box[3], 200) && near(it.box[2] - it.box[0], 90), 'the table stands at its top left corner, three 30 mm columns wide');
    ok(sh.texts.some((q) => q.text === 'Fits') && sh.texts.some((q) => q.text === '42'), 'its title and a formula\'s value (12 + 30 = 42) are drawn');
  }

  section('ORS4.13 hatch (CadCraft\'s patterns and areas)');
  {
    const sq = (x, y, s) => [[x, y, x + s, y], [x + s, y, x + s, y + s], [x + s, y + s, x, y + s], [x, y + s, x, y]];
    const loops = ID.hatchAreaAt([...sq(0, 0, 40), ...sq(10, 10, 10)], [30, 30]);
    ok(loops && loops.length === 2, 'the area round a point comes with its island');
    ok(ID.hatchAreaAt(sq(0, 0, 40), [60, 60]) === null, 'outside every closed area there is none');
    const segs = ID.hatchSegs(loops, 'ANSI31', 1, 0);
    const inIsland = segs.some((s) => { const x = (s[0] + s[2]) / 2, y = (s[1] + s[3]) / 2; return x > 10.01 && x < 19.99 && y > 10.01 && y < 19.99; });
    ok(segs.length > 5 && !inIsland && segs.every((s) => near((s[3] - s[1]) - (s[2] - s[0]), 0, 1e-6)), 'ANSI31 runs at 45 degrees and leaves the island empty (' + segs.length + ' lines)');
    const direct = H.hatchLines({ type: 'hatch', loops, pattern: 'ANSI31', pscale: 1, pangle: 0, piso: true }, null);
    ok(direct.length === segs.length, 'the same lines CadCraft\'s hatch code gives');
    const d = base();
    const id = I.addItem(d, { kind: 'hatch', view: 'front', loops: [[0, 0, 40, 0, 40, 20, 0, 20]], pattern: 'ANSI37', scale: 1, angle: 0 });
    const sh = compose(d), it = sh.items.find((q) => q.id === id), p0 = sh.maps.front.toSheet(0, 0), p1 = sh.maps.front.toSheet(40, 20);
    ok(near(it.box[0], p0[0]) && near(it.box[2], p1[0]) && near(it.box[3], p1[1]), 'a hatch on a view is kept in the view\'s millimetres');
  }

  section('ORS4.13 pictures and free lines, PDF');
  {
    const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
    const d = base();
    I.addItem(d, { kind: 'picture', sheet: 's1', at: [30, 200], w: 40, h: 30, data: jpg });
    I.addItem(d, { kind: 'sketch', sheet: 's1', shape: 'line', pts: [[10, 10], [60, 10]], pen: 'hidden', ends: 'both' });
    const c = I.addItem(d, { kind: 'sketch', view: 'front', shape: 'circle', pts: [[50, 10], [55, 10]], pen: 'chain', ends: 'none' });
    const sh = compose(d);
    ok(sh.images.length === 1 && near(sh.images[0].w, 40) && near(sh.images[0].y, 200), 'the picture is on the sheet at its size');
    const it = sh.items.find((q) => q.id === c);
    ok(near(it.box[2] - it.box[0], 10 * sh.maps.front.s, 0.01), 'a circle of radius 5 on a view is 10 × the view\'s scale wide');
    ok(sh.strokes.some((s) => s.dash && String(s.dash) === '2,1' && s.segs.some((g) => near(g[0], 10) && near(g[2], 60))), 'a dashed free line keeps its line style');
    const info = D.jpegInfo(jpg);
    ok(info && info.width === 1 && info.height === 1 && info.colors === 1, 'the JPEG\'s size and colors are read for the PDF');
    const pdf = await D.toPdf(sh);
    const text = Buffer.from(pdf.bytes).toString('latin1');
    ok(/\/Subtype \/Image/.test(text) && /\/Filter \/DCTDecode/.test(text) && /\/XObject << \/Im1 /.test(text), 'the PDF holds the picture');
    const xref = text.slice(text.lastIndexOf('xref\n'));
    const offs = [...xref.matchAll(/(\d{10}) 00000 n/g)].map((m) => +m[1]);
    ok(offs.every((o, i) => text.slice(o, o + 12).startsWith((i + 1) + ' 0 obj')), 'every PDF object is where the table says (' + offs.length + ' objects)');
  }

  section('ORS4.13 welding and surface texture symbols');
  {
    const w = G.newAnnotation('weld', { id: 'g1', view: 'front', at: [0, 0], arrow: { type: 'fillet', size: '6', length: '50-100' }, other: { type: 'v', size: '', length: '' }, around: true, field: true, tail: 'GMAW' });
    ok(G.validate(w) === null, 'a welding symbol with both sides is valid');
    const g = G.annotationGeometry(w, [100, 100]);
    ok(g.texts.map((q) => q.text).join(' ').includes('6') && g.texts.some((q) => q.text === '50-100') && g.texts.some((q) => q.text === 'GMAW') && g.box[2] > g.box[0], 'size, length and tail note are drawn');
    const below = g.strokes[0].segs.some((s) => s[1] < 100 + w.off[1] - 3), above = g.strokes[0].segs.some((s) => s[3] > 100 + w.off[1] + 3);
    ok(below && above, 'the arrow side is drawn below the reference line, the other side above');
    ok(G.validate({ ...w, arrow: null, other: null }) !== null && G.validate({ ...w, arrow: { type: 'zig', size: '', length: '' } }) !== null, 'no side, or an unknown weld type, is refused');
    const f = G.newAnnotation('finish', { id: 'g2' }); Object.assign(f, { param: 'Rz', lay: 'cross', allowance: 2 });
    const fg = G.annotationGeometry(f, [50, 50]);
    ok(G.validate(f) === null && fg.texts.some((q) => q.text === 'Rz 1.6') && fg.texts.some((q) => q.text === '2'), 'surface texture takes Rz, a lay and a machining allowance');
    const back = G.readNotes(JSON.parse(JSON.stringify([w, f])));
    ok(back[0].arrow.length === '50-100' && back[0].around && back[1].lay === 'cross' && back[1].param === 'Rz', 'both survive the file');
  }

  section('ORS4.13 copy and paste, align and space');
  {
    const d = base();
    d.notes = [G.newAnnotation('datum', { id: 'g1', view: 'front', at: [10, 10] }), G.newAnnotation('weld', { id: 'g2', view: 'front', at: [20, 10] })];
    const ids = [
      I.addItem(d, { kind: 'note', sheet: 's1', at: [100, 100], s: 'a', h: 3.5 }),
      I.addItem(d, { kind: 'leader', view: 'front', at: [5, 5], off: [10, 10], s: 'b', h: 3.5, head: 'dot' }),
      I.addItem(d, { kind: 'table', sheet: 's1', at: [200, 100], table: T.newTable({ rows: 1, cols: 2 }) }),
      I.addItem(d, { kind: 'hatch', sheet: 's1', loops: [[0, 0, 5, 0, 5, 5]], pattern: 'ANSI31', scale: 1, angle: 0 }),
      I.addItem(d, { kind: 'sketch', view: 'front', shape: 'poly', pts: [[0, 0], [5, 0], [5, 5]], pen: 'thin', ends: 'none' }),
      I.addItem(d, { kind: 'revtag', sheet: 's1', at: [50, 50], rid: null })];
    const clip = I.copyObjects(d, ['g1', 'g2', ...ids]);
    ok(clip.notes.length === 2 && clip.items.length === 6, 'every symbol and added thing is copied');
    const sh = compose(d);
    const made = I.pasteObjects(d, clip, { sheetId: 's1', maps: sh.maps, shift: [6, -6] });
    ok(made.length === 8 && new Set(made).size === 8 && d.notes.length === 4 && d.items.length === 12, 'pasting gives eight new things with new ids');
    const pn = d.items.find((q) => q.id === made[2]);
    ok(near(pn.at[0], 106) && near(pn.at[1], 94), 'a pasted sheet note stands 6 mm over and down');
    const pg = d.notes.find((q) => q.id === made[0]);
    ok(pg.at[0] === 10 && near(pg.off[0], 18) && near(pg.off[1], 4), 'a pasted symbol points at the same place, its box moved');
    const other = base();
    const m2 = I.pasteObjects(other, clip, { sheetId: 's1', maps: { top: sh.maps.top }, shift: [0, 0] });
    ok(m2.length === 8 && other.notes.every((q) => q.view === 'top' && !q.ref), 'into a sheet without that view they go to a view that is there');
    ok(P.readDrawing(JSON.parse(JSON.stringify(d))).items.length === 12, 'the file reader takes them all back');
    const boxes = [{ id: 'a', box: [10, 10, 20, 15] }, { id: 'b', box: [40, 30, 50, 35] }, { id: 'c', box: [90, 5, 100, 10] }];
    ok(JSON.stringify(I.alignMoves(boxes, 'left').map((m) => m.dx)) === '[0,-30,-80]', 'align left');
    ok(I.alignMoves(boxes, 'top').find((m) => m.id === 'c').dy === 25, 'align top');
    const sp = I.alignMoves(boxes, 'hspace');
    ok(near(sp.find((m) => m.id === 'b').dx, 10), 'space across: the middle one goes to equal gaps of 30');
    ok(I.alignMoves(boxes.slice(0, 2), 'vspace').length === 0, 'spacing needs three');
  }

  section('MW.79 alignment lines');
  {
    const d = base();
    const g = I.addItem(d, { kind: 'guide', sheet: 's1', a: [100, 200], b: [300, 200], spacing: 'free' });
    const n1 = I.addItem(d, { kind: 'note', sheet: 's1', at: [120, 230], s: 'One', h: 3.5 });
    const n2 = I.addItem(d, { kind: 'note', sheet: 's1', at: [200, 150], s: 'Two', h: 3.5 });
    const L = I.addItem(d, { kind: 'leader', view: 'front', at: [100, 20], off: [20, 12], s: 'Deburr', h: 3.5, head: 'arrow' });
    d.notes.push({ id: 'g1', kind: 'datum', view: 'front', at: [50, 25], off: [10, 15], letter: 'A' });
    const sh0 = compose(d);
    const ent = (sh) => [...sh.items, ...sh.notes];
    ok(sh0.guides.length === 1 && sh0.guides[0].id === g && !sh0.strokes.some((s) => s.segs.some((q) => q[1] === 200 && q[3] === 200)), 'a guide is listed for the screen and adds no stroke (nothing printed or exported)');
    ok(ent(sh0).find((q) => q.id === 'g1')?.box, 'a symbol of gdt.js has a box');
    ok(I.attach(d, n1, g, I.refPoint('note', sh0.items.find((q) => q.id === n1).box)) && I.itemById(d, n1).on === g, 'a note attaches');
    ok(near(I.itemById(d, n1).t, 0.1, 0.02), 'its t is where its reference point projects (left middle of the note)');
    I.attach(d, n2, g, [250, 150]); I.attach(d, L, g, [200, 100]); I.attach(d, 'g1', g, [180, 100]);
    ok(d.notes[0].on === g && I.attach(d, 'zz', g, [0, 0]) === false && I.attach(d, n1, 'a999', [0, 0]) === false, 'a symbol attaches; unknown ids do not');
    const moves = I.guideMoves(d, g, ent(sh0));
    ok(moves.length === 4 && moves.every((m) => m.t >= 0 && m.t <= 1), 'four items are attached');
    const m1 = moves.find((m) => m.id === n2), box2 = sh0.items.find((q) => q.id === n2).box;
    ok(near(box2[0] + m1.dx, I.itemById(d, n2).t * 200 + 100) && near((box2[1] + box2[3]) / 2 + m1.dy, 200), 'free: a note\'s left middle goes to its t on the line');
    const apply = (dd, ms) => { for (const m of ms) { const q = I.itemById(dd, m.id) || dd.notes.find((x) => x.id === m.id); if (q.kind === 'datum') q.off = [q.off[0] + m.dx, q.off[1] + m.dy]; else I.moveItem(q, m.dx, m.dy, q.view ? compose(dd).maps[q.view] : null); } I.setPlaces(dd, ms); };
    apply(d, moves);
    const sh1 = compose(d), again = I.allGuideMoves(d, ent(sh1));
    ok(again.length === 0, 'after moving, nothing is left to move (' + again.map((m) => m.id + ':' + m.dx.toFixed(3) + ',' + m.dy.toFixed(3)).join(' ') + ')');
    const rp = (id, sh) => { const e = ent(sh).find((q) => q.id === id); return e.place || I.refPoint(e.kind, e.box); };
    ok(near(rp(L, sh1)[1], 200, 0.01) && near(rp('g1', sh1)[1], 200, 0.01), 'a leader note and a symbol on a view sit on the line');
    // even spacing
    I.setSpacing(d, g, 'even');
    const ev = I.guideMoves(d, g, ent(sh1));
    const order = [...ev].sort((p, q) => p.t - q.t).map((m) => m.id), was = [n1, n2, L, 'g1'].sort((p, q) => (I.itemById(d, p) || d.notes[0]).t - (I.itemById(d, q) || d.notes[0]).t);
    ok(ev.map((m) => m.t).sort().join() === [0.2, 0.4, 0.6, 0.8].join() && order.join() === was.join(), 'even: four items at 1/5 … 4/5 in the order they had');
    apply(d, ev);
    ok(I.allGuideMoves(d, ent(compose(d))).length === 0, 'and that is stable');
    // the view moves: the leader and symbol follow, the line stays
    DM.setLayout(d, 'front', { at: [120, 90] });
    const moved = compose(d), mv = I.allGuideMoves(d, ent(moved));
    ok(mv.some((m) => m.id === L) && mv.some((m) => m.id === 'g1') && !mv.some((m) => m.id === n1), 'moving the view: only what sits on a view needs moving back to the line');
    ok(I.letGoIfFar(d, n1, [120, 260], 3) && I.itemById(d, n1).on === undefined && I.letGoIfFar(d, n2, [200, 200.5], 3) === false, 'dragged farther than 3 mm it is free; near it stays');
    // delete keeps items
    const at0 = JSON.stringify(I.itemById(d, n2).at);
    I.removeItem(d, g);
    ok(!I.itemById(d, g) && I.itemById(d, n2).on === undefined && d.notes[0].on === undefined && JSON.stringify(I.itemById(d, n2).at) === at0, 'deleting a guide clears on and leaves items where they are');
    // reader
    const rd = (items, notes = []) => P.readDrawing({ notes, items });
    const gd = { id: 'a1', kind: 'guide', sheet: 's1', a: [0, 0], b: [10, 0], spacing: 'even', hidden: true };
    const nb = { id: 'a2', kind: 'balloon', view: 'front', inst: 'i1', p: [0, 0, 0], at: [0, 0], off: [5, 5], on: 'a1', t: 0.5 };
    const r1 = rd([gd, nb]);
    ok(r1.items[0].spacing === 'even' && r1.items[0].hidden && r1.items[1].on === 'a1' && r1.items[1].t === 0.5, 'the reader keeps a guide and an item\'s on and t');
    const throws = (items, notes) => { try { rd(items, notes); return false; } catch { return true; } };
    ok(throws([{ ...gd, b: [0.5, 0] }]) && throws([{ ...gd, a: [NaN, 0] }]) && throws([{ ...gd, spacing: 'wide' }]) && throws([{ ...gd, sheet: 'x' }]), 'a guide shorter than 1 mm, with a bad number, spacing or sheet is refused');
    ok(throws(Array.from({ length: 101 }, (_, i) => ({ ...gd, id: 'a' + (i + 1) }))), 'more than 100 guides on a sheet is refused');
    ok(rd([{ ...nb }]).items[0].on === undefined, 'an on whose guide is not there is dropped');
    ok(rd([gd], [{ id: 'g1', kind: 'datum', view: 'front', at: [1, 1], off: [2, 2], letter: 'A', on: 'a1', t: 0.25 }]).notes[0].t === 0.25, 'a symbol keeps on and t through its own reader');
    ok(throws([gd], [{ id: 'g1', kind: 'datum', view: 'front', at: [1, 1], off: [2, 2], letter: 'A', on: 'a1', t: 2 }]), 'a symbol with t outside 0 to 1 is refused');
    const old = rd([{ id: 'a2', kind: 'balloon', view: 'front', inst: 'i1', p: [0, 0, 0], at: [0, 0], off: [5, 5] }], [{ id: 'g1', kind: 'datum', view: 'front', at: [1, 1], off: [2, 2], letter: 'A' }]);
    ok(old.items[0].on === undefined && old.notes[0].on === undefined, 'an older file reads unchanged');
    // copy / paste
    const d2 = base(); const gg = I.addItem(d2, { kind: 'guide', sheet: 's1', a: [0, 0], b: [50, 0] }), nn = I.addItem(d2, { kind: 'note', sheet: 's1', at: [5, 5], s: 'x', h: 3.5 });
    I.attach(d2, nn, gg, [5, 0]);
    const made = I.pasteObjects(d2, I.copyObjects(d2, [gg, nn]), { sheetId: 's1', maps: {} });
    ok(made.length === 2 && I.itemById(d2, made[1]).on === undefined && I.itemById(d2, made[0]).kind === 'guide', 'a pasted copy is not on the line; a guide copies');
    const hid = base(); hid.hideGuides = true; I.addItem(hid, { kind: 'guide', sheet: 's1', a: [10, 10], b: [60, 10] });
    ok(compose(hid).items.find((q) => q.kind === 'guide').box === null && compose(hid).guides[0].hidden, 'the sheet switch hides lines on screen');
  }

  section('ORS4.13 the file');
  {
    const d = { section: null, detail: null, notes: [], items: [{ id: 'a1', kind: 'note', sheet: 's1', at: [1, 2], s: 'x', h: 3.5 }] };
    ok(DM.usesViewSet(d), 'a drawing with added things is saved as drawing version 3');
    const part = box('Filed', 10, 10, 10).part; part.drawing = d;
    ok(P.readPart(JSON.parse(P.toJSON(part))).drawing.items[0].s === 'x', 'the part file keeps them');
    const bad = (items) => { try { P.readDrawing({ notes: [], items }); return false; } catch { return true; } };
    ok(bad([{ id: 'a1', kind: 'picture', sheet: 's1', at: [0, 0], w: 5, h: 5, data: 'data:image/svg+xml;base64,AAAA' }]), 'a picture that is not a JPEG is refused');
    ok(bad([{ id: 'a1', kind: 'note', sheet: 's1', at: [0, 0], s: 'x', h: 3.5 }, { id: 'a1', kind: 'note', sheet: 's1', at: [0, 0], s: 'y', h: 3.5 }]), 'two things with one id are refused');
    ok(bad([{ id: 'a1', kind: 'hatch', view: 'front', loops: [[0, 0, 1]], pattern: 'ANSI31', scale: 1, angle: 0 }]), 'a broken hatch outline is refused');
    const dd = { notes: [], views: [{ id: 'v1', type: 'standard', std: 'left' }], sheets: [{ id: 's2' }], nextId: 3 };
    I.addItem(dd, { kind: 'leader', view: 'v1', at: [0, 0], off: [1, 1], s: 'l', h: 3.5, head: 'none' });
    const kept = I.addItem(dd, { kind: 'note', sheet: 's2', at: [1, 1], s: 'n', h: 3.5 });
    DM.removeView(dd, 'v1'); DM.removeSheet(dd, 's2');
    ok(dd.items.length === 1 && dd.items[0].id === kept && dd.items[0].sheet === 's1', 'deleting a view takes its leaders; deleting a sheet moves its notes to sheet 1');
  }

  section('ORS4.14 revision tags and the revision table');
  {
    const d = base();
    d.revisions = [{ rev: 'A', desc: 'First', date: '2026-11-01', by: 'RC', rid: 'r1', issued: true }];
    const t1 = I.addItem(d, { kind: 'revtag', sheet: 's1', at: [100, 100], rid: 'r1' });
    const t2 = I.addItem(d, { kind: 'revtag', view: 'front', at: [10, 10], rid: null });
    let sh = compose(d);
    ok(sh.items.find((q) => q.id === t1).text === 'A', 'a tag shows its row\'s letter');
    ok(sh.items.find((q) => q.id === t2).text === 'B' && sh.items.find((q) => q.id === t2).pending, 'a tag waiting to be issued shows the next letter');
    d.revisions[0].rev = '1';
    ok(compose(d).items.find((q) => q.id === t1).text === '1', 'changing the row\'s letter changes the tag');
    d.revisions = [];
    ok(compose(d).items.find((q) => q.id === t1).lost === true, 'a tag whose row was deleted says so');
    const rd = P.readDrawing({ notes: [], revisions: [{ rev: 'B', desc: 'x', date: '2026-11-26', by: 'r', rid: 'r2', issued: true }] });
    ok(rd.revisions[0].rid === 'r2' && rd.revisions[0].issued === true, 'the row\'s tie and its issued mark survive the file');
  }

  section('ORS4.14 the assembly drawing on the mesh kernel');
  const builds = new Map();
  const asm = A.newAssembly('Stack');
  const parts = [box('Base', 80, 60, 10).part, box('Block', 30, 30, 20).part, box('Pin', 8, 8, 30).part];
  const i1 = A.insertPart(asm, parts[0]);
  const i2 = A.insertPart(asm, parts[1], { place: V.translation([10, 10, -20]) });
  const i3 = A.insertPart(asm, parts[2], { place: V.translation([55, 10, -20]) });
  const i4 = A.insertPart(asm, parts[2], { pid: i3.part, place: V.translation([68, 10, -20]) });
  for (const [pid, q] of Object.entries(asm.parts)) builds.set(pid, K.regenerate(q.part, M));
  const world = new Map(asm.instances.map((i) => [i.id, i.place]));
  {
    const d = AS.asmDrawingNew(asm, builds, world, M);
    asm.drawing = d;
    const scene = AS.asmScene(asm, builds, world);
    const data = AS.asmViewData(scene, d, M);
    const info = () => AS.asmInfo(scene, asm, builds, asm.drawing);
    const sheet = (opts = {}) => D.composeSheet(data, { name: asm.name, drawing: asm.drawing, annotate: G.annotationGeometry, date, asm: info(), ...opts });
    let sh = sheet();
    ok(['front', 'top', 'right', 'iso'].every((k) => sh.maps[k]) && !sh.omitted.length, 'a new assembly drawing has front, top, right and isometric views');
    ok(!data.exact && data.views.front.visible.length > 0, 'the views are made from the facets (mesh kernel)');
    ok(sh.partsTable && sh.texts.some((q) => q.text === 'Base') && sh.texts.some((q) => q.text === 'Pin') && info().rows.find((r) => r.name === 'Pin').qty === '2', 'the parts list is on the sheet, the two pins in one row');
    const pb = sh.items.find((q) => q.id === 'pl').box;
    ok(near(pb[2], 410) && near(pb[1], 50), 'it stands above the title block against the border');
    const hits = ['front', 'top', 'right', 'iso'].map((k) => sh.viewBoxes.find((q) => q.id === k).box).filter((b) => b[2] > pb[0] && b[0] < pb[2] && b[3] > pb[1] && b[1] < pb[3]);
    ok(!hits.length, 'no view of the new drawing lies on the parts list');
    // which part is where: straight down on the top view, the block is above the base
    const topMap = sh.maps.top, seen = (x, y, z) => AS.hitInstance(scene, topMap, topMap.project([x, y, z]))?.inst;
    const bb = (i) => { const b = builds.get(i.part).stats.bbox, c = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2); return V.applyMat(world.get(i.id), c); };
    ok(seen(...bb(i2)) === i2.id && seen(...bb(i3)) === i3.id, 'a place on a view names the part seen there');
    const auto = AS.autoBalloons(scene, info(), asm.drawing, sh, 'top');
    ok(auto.made.length === 3 && !auto.hidden.length, 'auto balloons: one for each parts-list row (' + auto.made.length + ')');
    for (const b of auto.made) I.addItem(asm.drawing, b);
    sh = sheet();
    const bs = sh.items.filter((q) => q.kind === 'balloon');
    ok(bs.length === 3 && bs.every((b) => !b.lost) && bs.map((b) => b.text).sort().join() === '1,2,3', 'they show the item numbers 1, 2, 3');
    const centre = (b) => [(b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2];
    ok(bs.every((a, i) => bs.every((b, j) => i === j || Math.hypot(centre(a)[0] - centre(b)[0], centre(a)[1] - centre(b)[1]) >= 8)), 'no two balloons lie on each other');
    // keeping their places
    const blockItem = () => asm.drawing.items.find((q) => q.inst === i2.id);
    I.moveItem(blockItem(), 7, 5);
    const held = JSON.stringify(asm.drawing.items);
    const again = AS.autoBalloons(scene, info(), asm.drawing, sheet(), 'front');
    ok(!again.made.length && again.already === 3 && JSON.stringify(asm.drawing.items) === held, 'auto again adds nothing and moves nothing, the one moved by hand included');
    const before = sheet().items.find((q) => q.id === blockItem().id);
    // the part moves 12 mm: the balloon's point goes with it, its offset stays
    world.set(i2.id, V.matMul(V.translation([12, 0, 0]), world.get(i2.id)));
    const sc2 = AS.asmScene(asm, builds, world), data2 = AS.asmViewData(sc2, asm.drawing, M);
    const sh2 = D.composeSheet(data2, { name: asm.name, drawing: asm.drawing, annotate: G.annotationGeometry, date, asm: AS.asmInfo(sc2, asm, builds, asm.drawing) });
    const after = sh2.items.find((q) => q.id === blockItem().id);
    ok(near(after.anchor[0] - before.anchor[0], 12 * sh2.maps.top.s, 1e-3) && near(centre(after)[0] - after.anchor[0], centre(before)[0] - before.anchor[0], 1e-3), 'when its part moves, a balloon goes with it and keeps its offset');
    world.set(i2.id, i2.place);
    // parts list: order and numbers
    const pl = asm.drawing.partsList, bom = () => BOM.bomRows(asm, builds);
    const keys = () => PL.partsRows(pl, bom()).map((r) => r.key);
    const [k1, k2, k3] = keys();
    PL.movePart(pl, k3, -1, bom()); PL.movePart(pl, k3, -1, bom());
    ok(keys().join() === [k3, k1, k2].join() && PL.partsRows(pl, bom())[0].item === 3, 'rows can be reordered; numbers stay with their parts');
    PL.renumberParts(pl, bom());
    ok(PL.partsRows(pl, bom()).map((r) => r.item).join() === '1,2,3' && pl.numbers[k3] === 1, 'Renumber numbers them from the top');
    ok(sheet().items.find((q) => q.kind === 'balloon' && q.inst === i3.id).text === '1', 'the balloon shows the new number');
    PL.setItemNumber(pl, k1, 1, bom());
    ok(pl.numbers[k1] === 1 && pl.numbers[k3] === 2, 'taking a number swaps it with its holder');
    PL.setPartText(pl, k1, 'name', 'Base plate', bom()); PL.setPartText(pl, k1, 'qty', '1', bom());
    ok(PL.partsRows(pl, bom()).find((r) => r.key === k1).name === 'Base plate' && !pl.edits[k1].qty && asm.parts[k1].name === 'Base', 'a cell can be typed over; the part is not changed, and typing the model\'s own value keeps nothing');
    PL.setPartText(pl, k1, 'name', null, bom());
    ok(!pl.edits[k1], 'and put back');
    const x = PL.addHandRow(pl, bom()); pl.edits[x] = { name: 'Grease', qty: '1' };
    ok(PL.partsRows(pl, bom()).length === 4 && PL.partsRows(pl, bom())[3].item === 4, 'a row typed by hand takes the next number');
    PL.setColumn(pl, 'description', true); PL.setColumn(pl, 'item', false);
    ok(pl.cols.includes('description') && pl.cols[0] === 'item', 'columns can be chosen; the item column stays');
    PL.removeHandRow(pl, x);
    // a removed part keeps its number to itself; its balloons stay and say so
    const kept = { ...pl.numbers };
    const gone = A.removeInstance(asm, i2.id); void gone;
    const sc3 = AS.asmScene(asm, builds, world), data3 = AS.asmViewData(sc3, asm.drawing, M);
    const sh3 = D.composeSheet(data3, { name: asm.name, drawing: asm.drawing, annotate: G.annotationGeometry, date, asm: AS.asmInfo(sc3, asm, builds, asm.drawing) });
    const orphan = sh3.items.find((q) => q.kind === 'balloon' && q.inst === i2.id);
    ok(orphan && orphan.lost && orphan.text === '?', 'a balloon whose part was taken out keeps its place and shows ?');
    const k4 = A.insertPart(asm, box('Cap', 10, 10, 5).part, { place: V.translation([30, 40, -15]) });
    builds.set(k4.part, K.regenerate(asm.parts[k4.part].part, M));
    world.set(k4.id, k4.place);
    const rows = PL.partsRows(pl, bom());
    ok(rows.find((r) => r.key === k4.part).item === Math.max(...Object.values(kept)) + 1 && rows.length === 3, 'a new part takes the next free number; the removed part\'s is not reused');
    PL.syncPartsList(pl, bom());
    // the file
    const text = A.toJSON(asm);
    const back = A.readAssembly(JSON.parse(text));
    ok(JSON.parse(text).version === 9 && back.drawing.items.filter((q) => q.kind === 'balloon').length === 3 && back.drawing.partsList.numbers[k1] === 1 && back.drawing.scale === asm.drawing.scale, 'the assembly file keeps the drawing, balloons and parts list (version 9)');
    ok(A.fileVersion({ ...asm, drawing: undefined }) < 9, 'without a drawing the file version is what it was');
  }

  section('ORS4.14 sections and the exploded view');
  {
    const sc = AS.asmScene(asm, builds, world);
    const d = AS.asmDrawingNew(asm, builds, world, M);
    DM.addView(d, { type: 'section', of: 'front', line: [[10, -50], [10, 50]] });
    DM.addSheet(d, {});
    DM.moveToSheet(d, d.views[0].id, d.sheets[0].id);
    const data = AS.asmViewData(sc, d, M);
    ok(data.views[d.views[0].id]?.cut?.length > 0 && !data.missing.length, 'a section of the assembly cuts its parts');
    const info = AS.asmInfo(sc, asm, builds, d);
    const sheets = D.composeSheets(data, { name: asm.name, drawing: d, date, asm: info });
    ok(sheets.length === 2 && sheets[1].views[d.views[0].id] && !sheets[1].partsTable && sheets[0].partsTable, 'a second sheet; the parts list is on sheet 1');
    const pdf = await D.toPdf(sheets);
    ok(pdf.bytes.length > 2000 && /\/Count 2/.test(Buffer.from(pdf.bytes).toString('latin1')), 'the assembly drawing is a two-page PDF');
    const shown = new Map(world);
    const mover = asm.instances[asm.instances.length - 1];
    shown.set(mover.id, V.matMul(V.translation([0, 60, 0]), world.get(mover.id)));
    const ex = AS.asmScene(asm, builds, world, shown);
    const dx = AS.asmViewData(ex, d, M);
    ok(dx.views.iso.box.v1 > data.views.iso.box.v1 + 10 && near(dx.views.front.box.v1, data.views.front.box.v1), 'an exploded view moves the isometric view only');
    const sh = D.composeSheet(dx, { name: asm.name, drawing: d, date, asm: { ...AS.asmInfo(ex, asm, builds, d), trails: [[[0, 0, 0], [0, 60, 0]]] } });
    const a = sh.maps.iso.modelToSheet([0, 0, 0]), b = sh.maps.iso.modelToSheet([0, 60, 0]);
    ok(sh.strokes.some((s) => s.dash && s.segs.some((g) => near(g[0], a[0]) && near(g[3], b[1]))), 'with its trail lines');
  }
  section('MW.1021 codes for values in notes, table cells and an own border');
  {
    const PP = await imp('part-props.js'), DD = await imp('drawing-dims.js');
    const part = box('Coded', 100, 50, 20).part;
    part.params = { vars: [{ name: 'width', expr: '150' }], links: [] };
    const f = PP.addField(part, { name: 'Cut size', kind: 'formula' });
    PP.setValue(part, f.id, '{width} long');
    part.material = { name: 'Steel', density: 7.85 };
    const rg = K.regenerate(part, M);
    const d = base();
    const s = 'Mass {mass}, {prop:Cut size}, {material}, {volume}, {area} {dia}12 {widht}';
    const id = I.addItem(d, { kind: 'note', sheet: 's1', at: [30, 250], s, h: 3.5 });
    let rec = T.newTable({ rows: 1, cols: 2, h: 2.5, width: 30 });
    rec = T.setCell(T.setCell(rec, rec.cells.length - 1, 0, '{param:width}'), rec.cells.length - 1, 1, '{nothing}');
    I.addItem(d, { kind: 'table', sheet: 's1', at: [250, 200], table: rec });
    d.border = { name: 'own', w: 420, h: 297, lines: [[0, 0, 420, 0, 1]], texts: [{ x: 10, y: 10, size: 3, text: '{prop:Cut size} / {param:width} / {title} / {prop:none}', anchor: 'start' }] };
    const model = DD.dimModel(part, rg, []);
    const sh = D.composeSheet(D.meshViews(rg.mesh, { M, drawing: d }), { name: 'Coded', drawing: d, date, model, material: 'Steel', mass: { g: 785, partial: false } });
    const words = sh.texts.map((q) => q.text);
    const said = words.find((w) => w.startsWith('Mass '));
    ok(said === 'Mass 785 g, 150 long, Steel, 100000 mm³, 16000 mm² Ø12 {widht}', 'the note is filled: ' + said);
    ok(I.itemById(d, id).s === s, 'the stored text keeps the codes');
    ok(words.includes('150') && words.includes('{nothing}'), 'a table cell is filled, an unknown code stays');
    ok(words.includes('150 long / 150 / Coded / {prop:none}'), 'an own border takes prop: and param: codes');
    const asmLike = D.drawingValues({ name: 'A', date, scale: '1:1', sheet: '1', size: 'A3', material: '', revision: '', mass: '1 g', model: null });
    ok(asmLike.fill('{mass} {prop:Cut size} {volume}', true) === '1 g \\{prop:Cut size\\} \\{volume\\}', 'an assembly drawing: title values and mass only');
  }

  void EX;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  await runDrawNoteTests({ ok, section: (s) => console.log('== ' + s) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
