#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.85 finish run: plan-marks.js (door, window and wall marks; tag like this one). No DOM. */
import { markFrame, markGeometry, markText, offsetOf, placeAt, defaultOffset, markExample, markTargets, markSpecs, markClashes, markNudge, markRef, markAllSpecs, wallMaterialText } from '../../public_html/assets/apps/bimcraft/dev/plan-marks.js';
import { validSpec, cleanSpec, annoGeometry } from '../../public_html/assets/apps/bimcraft/dev/plan-annos.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const wall = (g, a, b) => ({ guid: g, a, b, t: 200, storey: 'L1', extSide: 'left', assembly: null, bulge: 0 });
const door = (g, w, off, extra = {}) => ({ guid: g, kind: 'door', wallGuid: w, storey: 'L1', offset: off, width: 900, hand: 'a', face: 'left', mark: 'D' + g, typeKey: 'T1', typeName: 'Single', ...extra });
const walls = [wall('w0', [0, 0], [6000, 0]), wall('w90', [8000, 0], [8000, 6000]), wall('w37', [0, 3000], [4000 * Math.cos(37 * Math.PI / 180), 3000 + 4000 * Math.sin(37 * Math.PI / 180)])];
const openings = [door('a', 'w0', 1000), door('b', 'w0', 3000, { face: 'right' }), door('c', 'w90', 1000), door('d', 'w37', 1000, { typeKey: 'T2', typeName: 'Double' }), door('e', 'w0', 5000, { hand: 'b' }),
  { ...door('f', 'w0', 2000), kind: 'window', mark: 'W1', typeKey: 'WT' }];
const ctx = { walls, openings };
const spec = (guid, o = {}) => ({ kind: 'mark', of: 'door', ref: markRef('door', guid), src: 'mark', shape: 'circle', offset: [0, -400], leader: true, storey: 'L1', view: 'plan:L1', ...o });
// frames and axes
let f = markFrame(spec('a'), ctx);
ok(f && near(f.C[0], 1450) && near(f.C[1], 0), 'door a: centre on the wall centre line', f?.C);
ok(near(f.u[0], 1) && near(f.n[1], 1), 'door a: along = +x, across = the swing side (+y)', [f.u, f.n]);
f = markFrame(spec('b'), ctx);
ok(near(f.n[1], -1), 'a door that swings to the other side (mirrored) has across flipped', f.n);
f = markFrame(spec('e'), ctx);
ok(near(f.u[0], -1), 'a door hinged at the far end has along flipped', f.u);
f = markFrame(spec('c'), ctx);
ok(near(f.u[1], 1) && near(f.n[0], -1), 'wall at 90 degrees: axes turn with it', [f.u, f.n]);
f = markFrame(spec('d'), ctx);
const c37 = Math.cos(37 * Math.PI / 180), s37 = Math.sin(37 * Math.PI / 180);
ok(near(f.u[0], c37, 1e-6) && near(f.u[1], s37, 1e-6) && near(f.n[0], -s37, 1e-6), 'wall at 37 degrees: axes turn with it', f.u);
// the same offset gives the same side relative to each door
const off = [300, -500];
const pa = placeAt(markFrame(spec('a'), ctx), off), pb = placeAt(markFrame(spec('b'), ctx), off), pc = placeAt(markFrame(spec('c'), ctx), off);
const fa = markFrame(spec('a'), ctx), fb = markFrame(spec('b'), ctx), fc = markFrame(spec('c'), ctx);
ok(near(pa[1] - fa.C[1], 500 * -1 * 1) , 'door a: -500 across is on the side the door does not swing to', pa);
ok(near(pb[1] - fb.C[1], 500), 'mirrored door b: same offset lands on the matching (mirrored) side', pb);
ok(near(pc[0] - fc.C[0], 500) && near(pc[1] - fc.C[1], 300), 'door in the 90 degree wall: along 300 up the wall, across to its other side', pc);
const back = offsetOf(fb, pb);
ok(near(back[0], 300, 0.02) && near(back[1], -500, 0.02), 'offsetOf is the inverse of placeAt', back);
// text
ok(markText(spec('a'), markFrame(spec('a'), ctx)) === 'Da', 'text: the element mark');
ok(markText({ ...spec('a'), src: 'type' }, markFrame(spec('a'), ctx)) === 'Single', 'text: type name when asked');
ok(markText(spec('a'), markFrame(spec('a'), { walls, openings: [{ ...openings[0], mark: '' }] })) === 'Single', 'text: no mark falls back to the type');
// geometry
let g = markGeometry(spec('a'), ctx, { ratio: 50 });
ok(g && g.prims.some((p) => p.t === 'text') && g.prims.some((p) => p.t === 'arc'), 'circle mark: text and circle');
ok(g.prims.filter((p) => p.t === 'poly').length === 1 && g.from, 'leader on: one leader line', g?.prims.map((p) => p.t));
g = markGeometry(spec('a', { leader: false }), ctx, { ratio: 50 });
ok(!g.prims.some((p) => p.t === 'poly') && !g.from, 'leader off: none');
for (const sh of ['none', 'box', 'hex']) ok(markGeometry(spec('a', { shape: sh }), ctx, { ratio: 50 }) !== null, 'shape ' + sh + ' draws');
ok(markGeometry(spec('zz'), ctx, { ratio: 50 }) === null, 'a gone element draws nothing');
ok(markGeometry({ ...spec('a'), storey: 'L2' }, ctx, { ratio: 50 }) === null, 'wrong level draws nothing');
// through annoGeometry and the spec check (stored form)
const clean = cleanSpec({ ...spec('a'), level: 'x' });
ok(validSpec(clean) && clean.kind === 'mark' && clean.offset[1] === -400, 'cleanSpec keeps a valid mark', clean);
ok(!validSpec({ ...clean, offset: [1] }) && !validSpec({ ...clean, ref: { k: 'p', p: [0, 0] } }), 'a mark with a bad offset or a free point is invalid');
ok(annoGeometry({ ...clean, storey: 'L1' }, ctx, { ratio: 50, units: 'mm' })?.text === 'Da', 'annoGeometry draws a mark');
const gt = annoGeometry({ ...clean, storey: 'L1' }, ctx, { ratio: 50, units: 'mm', turn: 90 });
ok(gt && gt.prims.find((p) => p.t === 'text').rot !== undefined, 'a turned view keeps the text level');
// old files: nothing stored, nothing drawn
ok(!validSpec({ version: 1, kind: 'text', view: 'plan:L1', p: [0, 0], text: 'x' }) === false, 'old kinds unchanged');
// tag like this one
const ex = markExample({ ...spec('a'), guid: 'T-a' });
ok(ex && ex.shape === 'circle' && ex.leader && ex.offset[1] === -400 && ex.element === 'a', 'example copies shape, leader, offset');
ok(markExample({ kind: 'text' }) === null, 'a non-mark is no example');
const tags = [{ ...spec('a'), guid: 'T-a' }, { ...spec('c'), guid: 'T-c' }];
let t = markTargets({ ctx, storey: 'L1', example: ex, tags, scope: 'view' });
ok(t.items.map((i) => i.element).sort().join() === 'b,d,e' && t.left === 1, 'view scope: untagged doors only (not the example, not the tagged c, not the window)', t.items.map((i) => i.element));
t = markTargets({ ctx, storey: 'L1', example: ex, tags, scope: 'view', replace: true });
ok(t.items.length === 4 && t.items.find((i) => i.element === 'c').existing === 'T-c', 'replace: the tagged one follows', t.items.map((i) => i.element));
t = markTargets({ ctx, storey: 'L1', example: ex, tags, scope: 'type' });
ok(t.items.map((i) => i.element).sort().join() === 'b,e', 'same type: doors of type T1 only', t.items.map((i) => i.element));
t = markTargets({ ctx, storey: 'L1', example: ex, tags, scope: 'selection', selected: new Set(['d', 'zz']) });
ok(t.items.length === 1 && t.items[0].element === 'd', 'selection scope');
const wex = markExample({ ...spec('f', { of: 'window' }) });
t = markTargets({ ctx, storey: 'L1', example: wex, tags, scope: 'view' });
ok(t.items.length === 0, 'a window example finds no other window here');
const wl = markExample({ kind: 'mark', of: 'wall', ref: markRef('wall', 'w0'), shape: 'box', offset: [0, -300], leader: false, src: 'mark' });
t = markTargets({ ctx, storey: 'L1', example: wl, tags: [], scope: 'view' });
ok(t.items.length === 2, 'wall tags: the other two walls', t.items.length);
t = markTargets({ ctx, storey: 'L1', example: ex, tags, scope: 'view' });
let sp = markSpecs({ items: t.items, example: ex, parts: {}, view: 'plan:L1', level: 'L', ctx, ratio: 50, storey: 'L1' });
ok(sp.place.length === 3 && sp.move.length === 0 && sp.place.every((s) => s.shape === 'circle' && s.leader && s.offset[1] === -400), 'specs copy place, leader, shape');
sp = markSpecs({ items: t.items, example: ex, parts: { leader: false, place: false }, view: 'plan:L1', level: 'L', ctx, ratio: 50, storey: 'L1' });
ok(sp.place.every((s) => !s.leader && s.offset[1] < 0 && s.offset[0] === 0), 'leader unticked: none; place unticked: the default place', sp.place[0]);
t = markTargets({ ctx, storey: 'L1', example: ex, tags, scope: 'view', replace: true });
sp = markSpecs({ items: t.items, example: ex, parts: {}, view: 'plan:L1', level: 'L', ctx, ratio: 50, storey: 'L1' });
ok(sp.move.length === 1 && sp.move[0].guid === 'T-c' && sp.place.length === 3, 'replace: one move, three new');
// the example's own place is the same on a mirrored door: the nudge/clash side
ok(validSpec(cleanSpec(sp.place[0])), 'every made spec is valid');
// clashes and nudge
const list = [{ key: 'a', spec: spec('a', { offset: [0, -400] }) }, { key: 'e', spec: spec('e', { offset: [0, -400] }) }];
let bad = markClashes(list, [], ctx, 'L1', 50, 0);
ok(bad.size === 0, 'two far tags do not clash', [...bad]);
const near2 = [{ key: 'a', spec: spec('a', { offset: [0, -400] }) }, { key: 'a2', spec: spec('a', { offset: [100, -400] }) }];
bad = markClashes(near2, [], ctx, 'L1', 50, 0);
ok(bad.has('a') && bad.has('a2'), 'overlapping tags are marked', [...bad]);
const onWall = [{ key: 'w', spec: spec('a', { offset: [0, 0] }) }];
ok(markClashes(onWall, [], ctx, 'L1', 50, 0).has('w'), 'a tag across a wall is marked');
const r = markNudge(near2, [], ctx, 'L1', 50, 0);
ok(r.moved.length >= 1 && r.stuck.length === 0, 'nudge moves one of them', r);
ok(markClashes(r.list, [], ctx, 'L1', 50, 0).size === 0, 'after nudge nothing clashes');
const r2 = markNudge(list, [], ctx, 'L1', 50, 0);
ok(r2.moved.length === 0, 'nudge leaves free tags alone');
ok(defaultOffset(markFrame(spec('a'), ctx), 50)[1] < -100, 'default place is clear of the wall');

// wall material tags (follow the wall's type) and "tag all untagged"
const asm = (layers) => ({ layers });
const L = (mat, id, extra = {}) => ({ mat, materialId: id, t: 50, kind: 'material', ...extra });
const wallM = (g, a, b, layers) => ({ ...wall(g, a, b), assembly: asm(layers), typeName: 'Ext' });
const names = { 'material-brick': 'Brick veneer', 'material-studs': 'Wood framing', 'material-gypsum': 'Gypsum board', cavity: 'Air gap' };
const layersA = [L('brick', 'material-brick'), { mat: 'air', kind: 'cavity', t: 25 }, L('studs', 'material-studs', { core: true }), L('gypsum', 'material-gypsum')];
const cm = { walls: [wallM('m1', [0, 0], [4000, 0], layersA), wallM('m2', [0, 3000], [4000, 3000], [L('concrete', 'material-concrete', { core: true })])], openings: [{ ...door('p', 'm1', 1000), mark: '' }], materialNames: names };
ok(wallMaterialText(cm.walls[0], names, 'core') === 'Wood framing', 'core material of a layered wall', wallMaterialText(cm.walls[0], names, 'core'));
ok(wallMaterialText(cm.walls[0], names, 'layers') === 'Brick veneer / Air gap / Wood framing / Gypsum board', 'all layers, exterior to interior', wallMaterialText(cm.walls[0], names, 'layers'));
ok(wallMaterialText(cm.walls[1], names, 'core') === 'concrete', 'a material not in the names falls back to the layer name');
const wf = markFrame({ ...spec('m1', { of: 'wall', ref: markRef('wall', 'm1') }) }, cm);
ok(markText({ src: 'core' }, wf) === 'Wood framing' && markText({ src: 'layers' }, wf).split(' / ').length === 4, 'markText: core and layers on a wall');
ok(markText({ src: 'mark' }, wf) === 'Ext', 'markText: type name still the default for a wall without a mark');
const df = markFrame(spec('p'), cm);
ok(markText({ src: 'core' }, df) === 'Single', 'a door asked for a material falls back to its own words', markText({ src: 'core' }, df));
const g1 = markGeometry({ ...spec('m1', { of: 'wall', ref: markRef('wall', 'm1'), src: 'core', shape: 'box' }) }, cm, { ratio: 50 });
ok(g1 && g1.text === 'Wood framing', 'a material tag is drawn with the material words', g1?.text);
cm.walls[0].assembly = asm([L('brick', 'material-brick', { core: true })]);   // the wall's type was changed
ok(markGeometry({ ...spec('m1', { of: 'wall', ref: markRef('wall', 'm1'), src: 'core', shape: 'box' }) }, cm, { ratio: 50 }).text === 'Brick veneer', 'the tag follows an edit of the wall type');
names['material-brick'] = 'Clay brick';
ok(markGeometry({ ...spec('m1', { of: 'wall', ref: markRef('wall', 'm1'), src: 'core', shape: 'box' }) }, cm, { ratio: 50 }).text === 'Clay brick', 'the tag follows an edit of the material name');
ok(validSpec(cleanSpec({ ...spec('m1', { of: 'wall', ref: markRef('wall', 'm1'), src: 'layers' }) })) && cleanSpec({ ...spec('m1', { of: 'wall', ref: markRef('wall', 'm1'), src: 'layers' }) }).src === 'layers', 'the layers source is saved');
ok(cleanSpec({ ...spec('m1', { of: 'wall', ref: markRef('wall', 'm1'), src: 'nonsense' }) }).src === 'mark', 'an unknown source is saved as mark');
// tag all untagged
let all = markAllSpecs({ ctx, storey: 'L1', tags: [], view: 'plan:L1', level: 'x' });
ok(all.length === 6 + 3 && all.filter((s) => s.of === 'door').length === 5 && all.filter((s) => s.of === 'window').length === 1 && all.filter((s) => s.of === 'wall').length === 3, 'tag all: every door, window and wall once', all.map((s) => s.of));
all = markAllSpecs({ ctx, storey: 'L1', tags: [spec('a'), { ...spec('w0', { of: 'wall', ref: markRef('wall', 'w0') }) }], view: 'plan:L1', level: 'x' });
ok(all.length === 7 && !all.some((s) => s.ref.open === 'a' || s.ref.wall === 'w0'), 'tag all leaves the already tagged alone', all.length);
all = markAllSpecs({ ctx: cm, storey: 'L1', tags: [], kinds: ['wall'], wallSrc: 'layers', view: 'plan:L1', level: 'x' });
ok(all.length === 2 && all.every((s) => s.src === 'layers' && s.of === 'wall' && validSpec(cleanSpec(s))), 'tag all walls with the layers source');
all = markAllSpecs({ ctx: cm, storey: 'L1', tags: [], kinds: ['door', 'wall'], wallSrc: 'core', view: 'plan:L1', level: 'x' });
ok(all.find((s) => s.of === 'door').src === 'mark' && all.filter((s) => s.of === 'wall').every((s) => s.src === 'core'), 'doors keep their mark text, walls take the wall source');
ok(markAllSpecs({ ctx, storey: 'L1', tags: [], kinds: [], view: 'v', level: 'x' }).length === 0, 'nothing ticked, nothing tagged');
// tag like this one on walls copies the material source
const exW = markExample({ ...spec('m1', { of: 'wall', ref: markRef('wall', 'm1'), src: 'core' }), kind: 'mark' });
const tg = markTargets({ ctx: cm, storey: 'L1', example: exW, tags: [] });
const spW = markSpecs({ items: tg.items, example: exW, view: 'v', level: 'x', ctx: cm, storey: 'L1' });
ok(exW.src === 'core' && spW.place.length === 1 && spW.place[0].src === 'core', 'Tag like this one copies a material tag to the other walls');
console.log(`plan-marks: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
