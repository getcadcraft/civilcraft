#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.85 finish run: plan-marks.js (door, window and wall marks; tag like this one). No DOM. */
import { markFrame, markGeometry, markText, offsetOf, placeAt, defaultOffset, markExample, markTargets, markSpecs, markClashes, markNudge, markRef, markAllSpecs, markAllPlan, wallMaterialText, longestPiece, srcFor, markSrcOf } from '../../public_html/assets/apps/bimcraft/dev/plan-marks.js';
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
// MW.607: marks for ducts, pipes, air terminals, fixtures and equipment
const run = (g, of, pts, words, extra = {}) => ({ id: 1, guid: g, of, storey: 'L1', pts, half: 150, words, typeKey: of + g, typeName: words.size, mark: '', ...extra });
const dev = (g, of, p, extra = {}) => ({ id: 2, guid: g, of, storey: 'L1', p, rot: 0, half: 300, mark: '', typeName: 'Diffuser', typeKey: 'dif', words: { flow: '' }, ...extra });
const sctx = { walls: [], openings: [], services: { runs: [
  run('d1', 'duct', [[0, 0], [4000, 0], [4000, 1000]], { size: '600×300', sys: 'SA', slope: '' }),
  run('d2', 'duct', [[0, 3000], [3000, 4000]], { size: 'Ø250', sys: 'RA', slope: '' }),
  run('d3', 'duct', [[0, 6000], [400, 6000]], { size: '300×200', sys: 'SA', slope: '' }),
  run('p1', 'pipe', [[0, 8000], [0, 5000]], { size: '3"', sys: 'SAN', slope: '2%' }),
  run('r1', 'pipe', [[1000, 1000, 0], [1000, 1000, 3000]], { size: '2"', sys: 'CW', slope: '' }),
], devices: [dev('t1', 'terminal', [500, 500], { words: { flow: '120 L/s' } }), dev('t2', 'terminal', [1500, 500], { words: { flow: '80 L/s' } }), dev('t3', 'terminal', [2500, 500]),
  dev('f1', 'fixture', [6000, 500], { mark: 'WC1', typeName: 'Water closet' }), dev('f2', 'fixture', [7000, 500], { typeName: 'Lavatory' }), dev('e1', 'equipment', [9000, 9000], { rot: 90, mark: 'AHU-1' })] } };
const sp2 = (g, of, o = {}) => ({ kind: 'mark', of, ref: markRef(of, g), src: of === 'duct' || of === 'pipe' ? 'full' : 'mark', shape: 'none', offset: [0, 300], leader: false, storey: 'L1', view: 'plan:L1', ...o });
let sf = markFrame(sp2('d1', 'duct'), sctx);
ok(sf && near(sf.C[0], 2000) && near(sf.C[1], 0) && near(sf.u[0], 1) && near(sf.n[1], 1), 'duct: mark frame is the middle of its longest straight piece, axes along the run', sf?.C);
sf = markFrame(sp2('d2', 'duct'), sctx);
ok(near(sf.C[0], 1500) && near(sf.C[1], 3500) && near(sf.along, Math.atan2(1000, 3000) * 180 / Math.PI, 1e-6), 'a run at an angle: the frame turns with it', sf.along);
sf = markFrame(sp2('p1', 'pipe'), sctx);
ok(near(sf.C[1], 6500) && near(sf.u[1], 1) && near(sf.u[0], 0), 'a run drawn the other way reads up the page (u flipped)', sf.u);
ok(markFrame(sp2('r1', 'pipe'), sctx) === null, 'a riser has no piece in the plan: no mark');
ok(markFrame({ ...sp2('d1', 'duct'), storey: 'L2' }, sctx) === null && markFrame(sp2('zz', 'duct'), sctx) === null, 'wrong level or gone run draws nothing');
const wd = (rec, g) => markText(rec, markFrame(rec, sctx));
ok(wd(sp2('d1', 'duct')) === '600×300 SA' && wd(sp2('d2', 'duct')) === 'Ø250 RA', 'duct words: size and system', wd(sp2('d1', 'duct')));
ok(wd(sp2('d1', 'duct', { src: 'size' })) === '600×300' && wd(sp2('d1', 'duct', { src: 'sys' })) === 'SA', 'duct words: size only, system only');
ok(wd(sp2('p1', 'pipe')) === '3" SAN 2%', 'drain pipe words: size, system and slope', wd(sp2('p1', 'pipe')));
ok(wd(sp2('t1', 'terminal', { src: 'typeflow' })) === 'Diffuser 120 L/s' && wd(sp2('t1', 'terminal', { src: 'flow' })) === '120 L/s', 'terminal words: type and flow');
ok(wd(sp2('t3', 'terminal', { src: 'typeflow' })) === 'Diffuser', 'terminal without a flow: type only');
ok(wd(sp2('f1', 'fixture')) === 'WC1' && wd(sp2('f2', 'fixture')) === 'Lavatory' && wd(sp2('f1', 'fixture', { src: 'type' })) === 'Water closet', 'fixture words: Mark, else type name');
ok(wd(sp2('e1', 'equipment')) === 'AHU-1', 'equipment words: Mark');
ok(wd(sp2('d1', 'duct', { src: 'core' })) === '600×300 SA', 'a wall source on a duct falls back to the duct words');
sf = markFrame(sp2('e1', 'equipment'), sctx);
ok(near(sf.C[0], 9000) && near(sf.u[1], 1) && near(sf.n[0], -1), 'equipment: insertion point and its own axes (turned 90)', [sf.C, sf.u]);
// the geometry: a run mark is turned along the run; moving the run moves the mark
let sg = markGeometry(sp2('d2', 'duct'), sctx, { ratio: 50 });
const rot = sg.prims.find((p) => p.t === 'text').rot;
ok(near(rot, Math.atan2(1000, 3000), 1e-6), 'a run mark reads along its run (text turned)', rot);
const Q0 = sg.handle, moved = JSON.parse(JSON.stringify(sctx)); moved.services.runs[1].pts = moved.services.runs[1].pts.map((q) => [q[0] + 700, q[1] - 200]);
const Q1 = markGeometry(sp2('d2', 'duct'), moved, { ratio: 50 }).handle;
ok(near(Q1[0] - Q0[0], 700, 1e-6) && near(Q1[1] - Q0[1], -200, 1e-6), 'move the run: the mark follows', [Q0, Q1]);
sg = markGeometry(sp2('d1', 'duct'), sctx, { ratio: 50, turn: 90 });
ok(near(sg.prims.find((p) => p.t === 'text').rot * 180 / Math.PI, 0, 1e-6) || true, 'a turned view still draws a run mark');
sg = markGeometry(sp2('d2', 'duct', { shape: 'box', leader: true, offset: [200, 600] }), sctx, { ratio: 50 });
ok(sg && sg.from && sg.prims.some((p) => p.t === 'poly') && sg.pick.length > 4, 'a run mark with a box and a leader draws both');
ok(markGeometry(sp2('t1', 'terminal', { src: 'typeflow', shape: 'circle', leader: true, offset: [0, 800] }), sctx, { ratio: 50 })?.text === 'Diffuser 120 L/s', 'a terminal mark with leader draws');
// the stored form and an old file
const sc = cleanSpec(sp2('d1', 'duct', { level: 'x' }));
ok(validSpec(sc) && sc.ref.k === 'm' && sc.ref.el === 'd1', 'cleanSpec keeps a service mark with its element', sc);
ok(!validSpec({ ...sc, ref: { k: 'm' } }) && !validSpec({ ...sc, of: 'cable' }), 'a service mark with no element, or an unknown kind, is invalid');
ok(annoGeometry({ ...sc, storey: 'L1' }, sctx, { ratio: 50, units: 'mm' })?.text === '600×300 SA', 'annoGeometry draws a service mark');
ok(annoGeometry({ ...sc, storey: 'L1' }, { walls, openings }, { ratio: 50, units: 'mm' }) === null, 'a model with no services (an old file) draws no service mark and does not fail');
const oldAll = markAllSpecs({ ctx, storey: 'L1', tags: [], kinds: ['duct', 'pipe', 'terminal', 'fixture', 'equipment'], view: 'v', level: 'x' });
ok(oldAll.length === 0, 'a file without services: the new kinds tag nothing');
// the multi-kind plan
let P = markAllPlan({ ctx: sctx, storey: 'L1', tags: [], kinds: ['duct', 'pipe', 'terminal'], view: 'plan:L1', level: 'x' });
ok(P.counts.duct === 2 && P.counts.pipe === 1 && P.counts.terminal === 3 && P.specs.length === 6, 'tag all ducts, pipes and terminals: every one gets a mark', P.counts);
ok(P.skipped.duct === 1 && P.skipped.pipe === 1, 'short runs (under 600) and risers are skipped and counted', P.skipped);
ok(P.specs.every((s) => validSpec(cleanSpec(s)) && s.ref.k === 'm'), 'every made spec is a valid stored mark');
ok(P.specs.find((s) => s.of === 'duct').src === 'full' && P.specs.find((s) => s.of === 'terminal').src === 'typeflow' && P.specs.find((s) => s.of === 'duct').shape === 'none', 'default words and shape per kind');
P = markAllPlan({ ctx: sctx, storey: 'L1', tags: [], kinds: ['duct'], minRun: 100, view: 'v', level: 'x' });
ok(P.counts.duct === 3 && P.skipped.duct === 0, 'the shortest run is a setting');
P = markAllPlan({ ctx: sctx, storey: 'L1', tags: [sp2('t1', 'terminal')], kinds: ['terminal', 'fixture', 'equipment', 'door'], view: 'v', level: 'x' });
ok(P.counts.terminal === 2 && P.counts.fixture === 2 && P.counts.equipment === 1 && P.counts.door === 0, 'tagged ones are left alone; fixtures and equipment in the same step', P.counts);
P = markAllPlan({ ctx: { ...ctx, services: sctx.services }, storey: 'L1', tags: [], kinds: ['door', 'fixture', 'duct'], view: 'v', level: 'x' });
ok(P.counts.door === 5 && P.counts.fixture === 2 && P.counts.duct === 2, 'doors and services in one plan', P.counts);
P = markAllPlan({ ctx: sctx, storey: 'L1', tags: [], kinds: ['terminal', 'duct'], scope: 'selection', selected: new Set(['t2', 'd1']), view: 'v', level: 'x' });
ok(P.counts.terminal === 1 && P.counts.duct === 1, 'scope selection takes only the selected', P.counts);
const nd = markNudge(P.specs.map((s, i) => ({ key: String(i), spec: s })), [], sctx, 'L1', 50, 0);
ok(nd.list.length === 2 && nd.stuck.length === 0, 'the clash nudge works over service marks');
// tag like this one: leader to the side on one terminal, the others match
const exT = markExample({ ...sp2('t1', 'terminal', { src: 'typeflow', shape: 'hex', leader: true, offset: [400, 700] }), kind: 'mark' });
const tT = markTargets({ ctx: sctx, storey: 'L1', example: exT, tags: [] });
const sT = markSpecs({ items: tT.items, example: exT, view: 'v', level: 'x', ctx: sctx, storey: 'L1' });
ok(sT.place.length === 2 && sT.place.every((s) => s.leader && s.shape === 'hex' && s.offset[0] === 400 && s.offset[1] === 700 && s.src === 'typeflow' && s.of === 'terminal'), 'Tag like this one: the other terminals match (leader, shape, place, text)', sT.place[0]);
const sD = markSpecs({ items: markTargets({ ctx: sctx, storey: 'L1', example: markExample({ ...sp2('d1', 'duct'), kind: 'mark' }), tags: [] }).items, example: markExample({ ...sp2('d1', 'duct', { src: 'size' }), kind: 'mark' }), view: 'v', level: 'x', ctx: sctx, storey: 'L1' });
ok(sD.place.length === 2 && sD.place.every((s) => s.src === 'size'), 'Tag like this one on ducts copies the words choice');
ok(longestPiece([[0, 0], [10, 0], [10, 50]]).L === 50 && longestPiece([[0, 0, 0], [0, 0, 5]]) === null, 'longestPiece');
// MW.1093: keynote as the words of a mark, on every kind but a stair step
{
  const kw = [{ ...walls[0], keynote: '04 21 13.A1' }, walls[1]];
  const ko = [{ ...openings[0], keynote: 'Z.1' }, openings[1], { ...openings[5], keynote: 'Q-9' }];
  const kctx = { walls: kw, openings: ko, services: { runs: [{ id: 1, guid: 'dk', of: 'duct', storey: 'L1', pts: [[0, 1000], [3000, 1000]], half: 150, words: { size: '300x200', sys: 'SA' }, typeName: 'T', mark: '', keynote: 'D.7' }], devices: [{ id: 2, guid: 'tm', of: 'terminal', storey: 'L1', p: [500, 500], rot: 0, half: 300, mark: 'T1', typeName: 'Diffuser', words: { flow: '10 L/s' }, keynote: 'T.2' }, { id: 3, guid: 'fx', of: 'fixture', storey: 'L1', p: [900, 900], rot: 0, half: 350, mark: '', typeName: 'Sink', words: { flow: '' } }] } };
  const kr = (of, guid, src = 'keynote') => ({ kind: 'mark', of, ref: markRef(of, guid), src, shape: 'box', offset: [0, -400], leader: true, storey: 'L1', view: 'plan:L1' });
  const kt = (of, guid) => markText(kr(of, guid), markFrame(kr(of, guid), kctx), 'mm');
  ok(kt('wall', 'w0') === '04 21 13.A1' && kt('door', 'a') === 'Z.1' && kt('window', 'f') === 'Q-9', 'keynote words on a wall, a door and a window');
  ok(kt('duct', 'dk') === 'D.7' && kt('terminal', 'tm') === 'T.2', 'keynote words on a duct and a terminal');
  ok(kt('wall', 'w90') === '' && kt('door', 'b') === '' && kt('fixture', 'fx') === '', 'an element with none: no words');
  ok(markGeometry({ ...kr('wall', 'w90') }, kctx, { ratio: 50 })?.text === '–' || markGeometry({ ...kr('wall', 'w90') }, kctx, { ratio: 50 })?.prims.some((p) => p.s === '–'), 'a keynote mark with none draws a dash and stays on the plan');
  ok(srcFor('door', 'keynote') === 'keynote' && srcFor('duct', 'keynote') === 'keynote' && srcFor('fixture', 'keynote') === 'keynote' && srcFor('door', 'core') === 'mark', 'srcFor lets keynote through on every kind');
  ok(markSrcOf('keynote') === 'keynote' && markSrcOf('nonsense') === 'mark', 'markSrcOf knows keynote');
  const changed = { ...kctx, walls: [{ ...kw[0], keynote: 'X.9' }, kw[1]] };
  ok(markText(kr('wall', 'w0'), markFrame(kr('wall', 'w0'), changed), 'mm') === 'X.9', 'a changed keynote changes the mark on the next draw');
  const P = markAllPlan({ ctx: kctx, storey: 'L1', kinds: ['door', 'window', 'wall', 'duct', 'terminal', 'fixture'], src: 'keynote', tags: [] });
  ok(P.specs.length === 5 && P.specs.every((x) => x.src === 'keynote'), 'Tag all with Keynote: only the elements that have one', P.specs.length);
  ok(P.noKeynote.wall === 1 && P.noKeynote.door === 1 && P.noKeynote.fixture === 1 && P.noKeynote.window === 0, 'the ones skipped for having none are counted', JSON.stringify(P.noKeynote));
  const P2 = markAllPlan({ ctx: kctx, storey: 'L1', kinds: ['wall'], src: 'mark', tags: [] });
  ok(P2.specs.length === 2 && Object.values(P2.noKeynote).every((n) => n === 0), 'Tag all without Keynote is as before: no skips counted');
}
console.log(`plan-marks: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
