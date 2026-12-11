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
ok(S.cleanTagStyle({ door: { second: 'f:nothing * 2' } }).door.second === '', 'an unknown field is dropped');
ok(S.formulaProblem('width + width * height')?.code === 'units' && S.formulaProblem('width + width * height').verb === 'add', 'the refusal carries the schedule reason (units / add)');
S.clearTagProblems();
S.setTagStyle({ door: { second: 'f:width * height' } });
ok(S.secondText({ width: 900 }, { second: 'f:width * height' }, 'mm') === '' && S.secondText({}, { second: 'f:width * height' }, 'mm') === '', 'a missing field gives nothing');
ok(S.secondText(fo, { second: 'f:process.exit(1)' }, 'mm') === '' && S.secondText(fo, { second: 'f:width / 0' }, 'mm') === '', 'code-like text and divide by zero give nothing, nothing runs');
for (let i = 0; i < 5; i++) S.secondText(fo, { second: 'f:nope * 2' }, 'mm');
ok(S.tagProblems().filter((p) => p.formula === 'nope * 2').length === 1, 'the reason is listed once per style, not once per door');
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
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
