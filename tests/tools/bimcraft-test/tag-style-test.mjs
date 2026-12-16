/* SPDX-License-Identifier: Apache-2.0 */
/**
 * node tools/bimcraft-test/tag-style-test.mjs (MW.47): door and window tag style (tag-style.js) and the tags noteItems draws
 * (comforts-views.js: every shape, one tier and two, growth, long text kept inside the shape, viewNotes taking the style).
 * No model needed: Node only.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const S = await import(path.join(APP, 'tag-style.js'));
const V = await import(path.join(APP, 'comforts-views.js'));
let bad = 0;
const ok = (c, l) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + l); };

// ---- defaults and cleaning
const d = S.readTagStyle(null);
ok(d.door.shape === 'box' && d.window.shape === 'hex' && d.door.second === '' && d.window.second === '', 'defaults: box, hexagon, no second line');
ok(JSON.stringify(S.readTagStyle('not json {')) === JSON.stringify(d), 'garbage text gives the defaults');
const c = S.cleanTagStyle({ door: { shape: 'star', second: 'x' }, window: { shape: 'pill', second: 'p:CadCraft_Tags.Fire rating' } });
ok(c.door.shape === 'box' && c.door.second === '' && c.window.shape === 'pill' && c.window.second === 'p:CadCraft_Tags.Fire rating', 'bad values cleaned, good kept');
ok(S.readTagStyle(JSON.stringify({ format: 'x', style: { door: { shape: 'circle' } } })).door.shape === 'circle', 'saved form read');
ok(S.cleanTagStyle({ door: { second: 'p:<script>' } }).door.second === '', 'a bad property field is dropped');
// ---- second text
const op = { width: 1200, height: 1500, typeName: 'Double hung', props: { 'p:CadCraft_Tags.Fire rating': '60 min' } };
ok(S.secondText(op, { second: 'size' }, 'mm') === '1200 × 1500', 'size in mm');
ok(S.secondText(op, { second: 'size' }, 'in') === '47.244 × 59.055', 'size in inches keeps the unit rounding');
ok(S.secondText(op, { second: 'size' }, 'ftin').includes('×'), 'size in feet and inches');
ok(S.secondText(op, { second: 'type' }, 'mm') === 'Double hung', 'type name');
ok(S.secondText(op, { second: 'p:CadCraft_Tags.Fire rating' }, 'mm') === '60 min', 'property value');
ok(S.secondText({ width: 900, height: 2100 }, { second: 'p:CadCraft_Tags.Fire rating' }, 'mm') === '', 'element without the property: nothing');
ok(S.secondText(op, { second: '' }, 'mm') === '' && S.secondText({}, { second: 'size' }, 'mm') === '', 'none / no size: nothing');
// ---- MW.564: a formula line (the schedule's own formula language)
const fo = { width: 900, height: 2100, sill: 0, mark: 'D1', typeName: 'Single' };
ok(S.secondText(fo, { second: 'f:width * height' }, 'mm') === '1.89 m²', 'formula width * height: 1.89 m²');
ok(/ft²$/.test(S.secondText(fo, { second: 'f:width * height' }, 'ftin')), 'formula in an inch project shows ft²');
ok(S.cleanTagStyle({ door: { second: 'f:width * height' } }).door.second === 'f:width * height', 'a formula that parses is kept');
ok(S.cleanTagStyle({ door: { second: 'f:width + width * height' } }).door.second === '', 'a length added to an area is dropped (0.13 reads the same as no line)');
ok(S.cleanTagStyle({ door: { second: 'f:width *' } }).door.second === '' && S.cleanTagStyle({ door: { second: 'f:' + 'width+'.repeat(200) } }).door.second === '', 'unparsable and over-long formulas dropped');
ok(S.cleanTagStyle({ door: { second: 'f:nothing * 2' } }).door.second === 'f:nothing * 2', 'a name that is no field is read as a property of the door (as a schedule property column is)');
ok(S.formulaProps('f:FireRating * 2 + width').join() === 'FireRating' && S.formulaProps('f:[Pset_DoorCommon.FireRating]').join() === 'Pset_DoorCommon.FireRating' && S.formulaProps('f:width * height').length === 0, 'the property names a formula reads');
ok(S.secondText({ width: 900, props: { 'n:FireRating': '30' } }, { second: 'f:FireRating * 2' }, 'mm') === '60' && S.secondText({ width: 900, props: { 'n:Pset_DoorCommon.FireRating': '30' } }, { second: 'f:[Pset_DoorCommon.FireRating]' }, 'mm') === '30', 'a property in a formula: read from the door');
ok(S.secondText({ width: 900, props: {} }, { second: 'f:FireRating * 2' }, 'mm') === '', 'a door without the property: no line');
ok(S.formulaProblem('width + width * height')?.code === 'units' && S.formulaProblem('width + width * height').verb === 'add', 'the refusal carries the schedule reason (units / add)');
S.clearTagProblems();
S.setTagStyle({ door: { second: 'f:width * height' } });
ok(S.secondText({ width: 900 }, { second: 'f:width * height' }, 'mm') === '' && S.secondText({}, { second: 'f:width * height' }, 'mm') === '', 'a missing field gives nothing');
ok(S.secondText(fo, { second: 'f:process.exit(1)' }, 'mm') === '' && S.secondText(fo, { second: 'f:width / 0' }, 'mm') === '', 'code-like text and divide by zero give nothing, nothing runs');
for (let i = 0; i < 5; i++) S.secondText(fo, { second: 'f:width + width * height' }, 'mm');
ok(S.tagProblems().filter((p) => p.formula === 'width + width * height').length === 1 && S.tagProblems().find((p) => p.formula === 'width + width * height').reason.code === 'units', 'the reason is listed once per style, not once per door');
ok(S.secondText(fo, { second: 'f:mark' }, 'mm') === 'D1' && S.secondText(fo, { second: 'f:if(sill = 0, "floor", "raised")' }, 'mm') === 'floor', 'text fields and if() work');
S.setTagStyle(null);
// ---- notes take the style
const view = { bounds: { x0: 0, x1: 4000, y0: 0, y1: 2500 }, dir: [0, 1], frame: { x0: 0, x1: 4000, y0: 0, y1: 2500 }, d0: 0, d1: 5000 };
const ctx = { kind: 'interior', dir: [0, 1], openings: [
  { mark: 'D1', kind: 'door', at: [1000, 4000], z0: 0, z1: 2100, width: 900, height: 2100, typeName: 'Single' },
  { mark: 'W1', kind: 'window', at: [3000, 4000], z0: 900, z1: 2100, width: 1200, height: 1500, typeName: 'Double hung' }] };
let tags = V.viewNotes(view, ctx).filter((n) => n.t === 'tag');
ok(tags[0].shape === 'box' && tags[1].shape === 'hex' && !tags[0].s2 && !tags[1].s2, 'no style: door box, window hexagon, no second line (as before)');
tags = V.viewNotes(view, { ...ctx, unit: 'mm', style: S.cleanTagStyle({ door: { shape: 'circle' }, window: { shape: 'pill', second: 'size' } }) }).filter((n) => n.t === 'tag');
ok(tags[0].shape === 'circle' && tags[1].shape === 'pill' && tags[1].s2 === '1200 × 1500' && !tags[0].s2, 'style: door circle, window pill with the size');
// ---- drawn shapes
const P = (q) => [q[0] * 0.02, q[1] * 0.02];
const box = (items) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of items.find((i) => i.t === 'line' && i.w === 0.2).pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 }; };
const base = {};
for (const shape of S.TAG_SHAPES) {
  const one = V.noteItems([{ t: 'tag', x: 1000, y: 1000, s: 'D1', shape }], P, 0.02), two = V.noteItems([{ t: 'tag', x: 1000, y: 1000, s: 'D1', s2: '900 × 2100', shape }], P, 0.02);
  const b1 = box(one), b2 = box(two);
  base[shape] = b1;
  ok(one.filter((i) => i.t === 'text').length === 1 && two.filter((i) => i.t === 'text').length === 2, shape + ': one text in one tier, two in two');
  ok(b2.h > b1.h + 0.5 && b2.w >= b1.w - 1e-9, shape + ': grows to hold two tiers (' + b1.h.toFixed(2) + ' → ' + b2.h.toFixed(2) + ' mm tall)');
  ok(two.filter((i) => i.t === 'line' && i.w === 0.1).length === 1, shape + ': a thin rule between the tiers');
  const rule = two.find((i) => i.t === 'line' && i.w === 0.1).pts, txt = two.filter((i) => i.t === 'text');
  ok(rule[0][1] < txt[0].y + 3 && rule[0][1] > txt[1].y - 0.01 && rule[0][0] >= b2.x0 - 1e-9 && rule[1][0] <= b2.x1 + 1e-9, shape + ': the rule lies between the mark and the second line, inside the shape');
  ok(txt[1].size < txt[0].size, shape + ': second line smaller');
}
ok(Math.abs(base.box.w - base.box.h) < 1e-9 && Math.abs(base.circle.w - base.circle.h) < 1e-6, 'single tier: box square, circle round');
ok(base.pill.w > base.pill.h, 'a pill is wider than tall');
// ---- long text stays inside
for (const shape of S.TAG_SHAPES) {
  const long = 'Aluminium clad timber triple glazed tilt and turn window, fire rated 60 minutes';
  const items = V.noteItems([{ t: 'tag', x: 0, y: 0, s: 'W12', s2: long, shape }], P, 0.02), b = box(items), t2 = items.filter((i) => i.t === 'text')[1];
  const widthMm = t2.s.length * 0.62 * t2.size * 25.4 / 72;
  ok(t2.s.endsWith('…') && t2.s.length < long.length, shape + ': long text cut with an ellipsis');
  ok(widthMm <= b.w + 1e-6 && Math.abs(t2.x - (b.x0 + b.x1) / 2) < 1e-6, shape + ': the cut text (' + widthMm.toFixed(1) + ' mm) fits the shape (' + b.w.toFixed(1) + ' mm wide)');
  const mid = items.find((i) => i.t === 'line' && i.w === 0.1).pts;
  ok(t2.y > b.y0 - 1e-9 && t2.y < mid[0][1], shape + ': the second line sits under the rule, above the bottom');
}
const med = V.noteItems([{ t: 'tag', x: 0, y: 0, s: 'W1', s2: 'Double hung wood window', shape: 'hex' }], P, 0.02).filter((i) => i.t === 'text');
ok(med[1].s === 'Double hung wood window' && med[1].size < med[0].size, 'a medium text is shrunk, not cut');
// ---- MW.564 lane 2: a line of a room tag by formula
const G = await import(path.join(APP, 'spaces-geom.js'));
const room = { name: 'Bed Room', number: '12', area: 24e6, perimeter: 20000, height: 2700 };
ok(G.cleanTagLines('f:area / 1.5') === 'f:area / 1.5' && G.cleanTagLines('f:area +') === 'area' && G.cleanTagLines('f:perimeter + area') === 'area' && G.cleanTagLines('f:') === 'area', 'room tag: a formula is kept only if it parses and the units fit (else back to area)');
ok(G.cleanTagLines('f:' + 'a'.repeat(600)) === 'area' && G.cleanTagLines('bogus') === 'area' && G.cleanTagLines('both') === 'both', 'room tag: too long or unknown kind falls back to area (how a 0.13 build reads it)');
S.clearTagProblems();
const t1 = S.roomFormulaText(room, 'f:area / 1.5', 'm'), t2 = S.roomFormulaText(room, 'f:area / 1.5', 'ftin'), t3 = S.roomFormulaText(room, 'f:volume', 'm'), t4 = S.roomFormulaText(room, 'f:perimeter / 4', 'm');
ok(/^16(\.0+)?\s*m/.test(t1), 'room: area / 1.5 of 24 m² → ' + t1);
ok(/ft/.test(t2) && !/m²/.test(t2), 'room: in an inch project the area is in ft² → ' + t2);
ok(/64\.8/.test(t3) && /5/.test(t4), 'room: volume = area × height (' + t3 + '), perimeter / 4 (' + t4 + ')');
ok(S.roomFormulaText({ name: 'x', number: '1' }, 'f:area / 2', 'm') === '' && S.roomFormulaText({ name: 'x' }, 'f:height * 2', 'm') === '', 'room: a missing value gives no line');
S.clearTagProblems();
ok(S.roomFormulaText(room, 'f:area +', 'm') === '' && S.roomFormulaText(room, 'f:area +', 'm') === '' && S.tagProblems().length === 1, 'room: a bad formula gives no line and one problem however many rooms (' + S.tagProblems().length + ')');
ok(S.roomFormulaProblem('perimeter + area') && S.roomFormulaProblem('perimeter + area').code === 'units', 'room: a length added to an area is refused with the schedule\'s reason');
ok(G.tagLines({ number: '12', name: 'Bed Room' }, { area: '24 m²', second: 'f:area / 1.5', formula: '16 m²' }).join('|') === '12|Bed Room|16 m²', 'room: the tag says number, name, then the formula text');
ok(G.tagLines({ number: '12', name: 'Bed Room' }, { area: '24 m²', second: 'f:area / 1.5', formula: '' }).join('|') === '12|Bed Room', 'room: no formula text, no extra line');
// MW.564: room property fields, the problems hook (once, after the work in hand), a new style clears the list
const rp = { ...room, props: { 'n:Use': 'Office' } };
ok(S.roomFormulaProps('f:Use').join() === 'Use' && S.roomFormulaText(rp, 'f:Use', 'm') === 'Office' && S.roomFormulaText(room, 'f:Use', 'm') === '', 'room: a property in a formula is read from the room; missing → no line');
S.clearTagProblems(); let hits = 0; const stop = S.onTagProblems(() => { hits++; });
for (let i = 0; i < 4; i++) S.secondText(fo, { second: 'f:width + height * width' }, 'mm');
await Promise.resolve(); await Promise.resolve();
ok(hits === 1 && S.tagProblems().length === 1, 'the list of problems is told once for a formula that fails for four doors (' + hits + ')');
stop(); S.setTagStyle({ door: { second: 'f:width' } }); S.setTagStyle(null);
ok(S.tagProblems().length === 0, 'a changed tag style clears its problems');


// MW.564: a dialog's sample is quiet; a room formula no tag uses leaves the list, door formulas stay
S.clearTagProblems();
ok(S.secondText(fo, { second: 'f:mark * 2' }, 'mm', true) === '' && S.roomFormulaText(room, 'f:name * 2', 'm', true) === '' && S.tagProblems().length === 0, 'a sample in the dialog adds no problem');
S.secondText(fo, { second: 'f:mark * 2' }, 'mm'); S.roomFormulaText(room, 'f:name * 2', 'm');
ok(S.tagProblems().length === 2 && S.tagProblems()[0].reason.code === 'words', 'text in arithmetic is listed with the schedule\'s reason (' + S.tagProblems().length + ')');
S.keepRoomProblems(new Set(['f:name * 2']));
ok(S.tagProblems().length === 2, 'a room formula still in use stays listed');
S.keepRoomProblems(new Set());
ok(S.tagProblems().length === 1 && !S.tagProblems()[0].room, 'a room formula no tag uses leaves the list; the door one stays');
S.clearTagProblems();
S.clearTagProblems();
ok(S.secondText({ width: 900, props: { 'n:FireRating': 'EI30' } }, { second: 'f:FireRating * 2' }, 'mm') === '' && S.tagProblems()[0]?.reason.word === 'value', 'a property that is not a number: no line, listed with the schedule\'s word');
S.clearTagProblems();
ok(S.secondText(fo, { second: 'f:width / 0' }, 'mm') === '' && S.tagProblems()[0]?.reason.word === 'zero', 'divide by zero: no line, listed');
S.clearTagProblems();

// ---- MW.638: room and area tag styles, frames, note fields
{
  const old = S.readTagStyle({ door: { shape: 'pill', second: '' } });
  ok(old.room.shape === 'none' && old.room.second === '' && old.area.shape === 'none', 'MW.638: a style without room / area entries gives the plain look');
  const r = S.cleanTagStyle({ room: { shape: 'pill', second: 'area' }, area: { shape: 'star', second: 'size' } });
  ok(r.room.shape === 'pill' && r.room.second === 'area' && r.area.shape === 'none' && r.area.second === '', 'MW.638: room pill + area second kept; bad area shape and its second cleaned');
  ok(S.cleanTagStyle({ room: { second: 'bogus' } }).room.second === '' && S.cleanTagStyle({ room: { second: 'f:area / 2' } }).room.second === 'f:area / 2', 'MW.638: room second: unknown dropped, formula kept');
  ok(S.frameSegments('none', 0, 0, 5, 5).length === 0 && S.frameSegments('box', 0, 0, 5, 3).length === 4, 'MW.638: no frame draws nothing; a box is 4 lines');
  const pf = S.framePoints('pill', 0, 0, 10, 4);
  ok(pf && pf[0][0] === pf[pf.length - 1][0] && Math.max(...pf.map((p) => p[0])) > 13.9 && Math.max(...pf.map((p) => p[1])) <= 4.0001, 'MW.638: pill outline closed, half-round ends, height held');
  const el = { name: 'Front door', type: 'Single', mark: 'D7', width: 900, height: 2100, level: 'Ground', props: { 'Pset_DoorCommon.FireRating': 'EI30' } };
  ok(S.fillFields('Door {mark} – {width}', el, 'mm') === 'Door D7 – 900 mm' || /^Door D7 – 900/.test(S.fillFields('Door {mark} – {width}', el, 'mm')), 'MW.638: fields filled from the element');
  ok(S.fillFields('{p:Pset_DoorCommon.FireRating}', el) === 'EI30', 'MW.638: a property field');
  ok(S.fillFields('A {mark} B', null) === 'A – B' && S.fillFields('{mark}', { mark: '' }) === '–', 'MW.638: no element or an empty field gives a dash');
  ok(S.fillFields('{nope} {p:X.Y}', el) === '– –' && S.fillFields('plain {', el) === 'plain {', 'MW.638: unknown field gives a dash; stray brace stays');
  ok(S.fieldCodes('{name} {p:A.B} x').join() === 'name,p:A.B', 'MW.638: field codes listed');
  const A = await import(path.join(APP, 'plan-annos.js'));
  const ctx = { levels: [{ id: 5, name: 'Ground' }], walls: [], columns: [], openings: [{ guid: 'g1', id: 9, width: 900, height: 2100, mark: 'D7', typeName: 'Single', storey: 5 }] };
  const rec = { kind: 'text', p: [0, 0], text: 'Door {mark} – {width}', rot: 0, ref: { k: 'o', open: 'g1' }, frame: 'box', storey: 5 };
  const g = A.annoGeometry(rec, ctx, { ratio: 50, units: 'mm', fmt: (m) => String(m) });
  ok(/D7/.test(g.text) && /900/.test(g.text) && g.prims.some((p) => p.t === 'text' && /D7/.test(p.s)), 'MW.638: note text filled from the door it points at');
  ok(g.prims.some((p) => p.t === 'poly' && p.pts.length === 5), 'MW.638: box frame drawn round the note');
  ctx.openings[0].width = 1000;
  ok(/1000/.test(A.annoGeometry(rec, ctx, { ratio: 50, units: 'mm', fmt: (m) => String(m) }).text), 'MW.638: change the door width: the note follows');
  const g2 = A.annoGeometry({ ...rec, ref: undefined }, ctx, { ratio: 50, units: 'mm', fmt: (m) => String(m) });
  ok(/–/.test(g2.text) && g2.prims.some((p) => p.t === 'poly'), 'MW.638: a note pointing at nothing shows dashes and still has its frame');
  ok(A.cleanSpec({ kind: 'text', view: 'plan:abc', p: [1, 2], text: 'x {mark}', frame: 'hex' }).frame === 'hex' && A.cleanSpec({ kind: 'text', view: 'plan:abc', p: [1, 2], text: 'x', frame: 'zz' }).frame === undefined, 'MW.638: spec keeps a good frame, drops a bad one; text kept with its codes');
}
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
