/* SPDX-License-Identifier: Apache-2.0 */
// Pure libraries of Illustration Studio (geom, boolean, svg, pen, shapes, direct, hit, xform, smart) and the object model, in Node.
import { ok, near, done } from './h.mjs';
import { makeApi, addonPath } from './stub.mjs';
const L = (p) => import(addonPath('lib/' + p));
const G = await L('geom.js'), B = await L('boolean.js'), S = await L('svg.js'), PEN = await L('pen.js'), SH = await L('shapes.js');
const D = await L('direct.js'), H = await L('hit.js'), X = await L('xform.js'), SM = await L('smart.js'), M = await L('model.js'), C = await L('color.js');

// ---- geom and boolean
const r1 = G.rect(0, 0, 10, 10), r2 = G.rect(5, 5, 15, 15);
const area = (subs) => Math.abs(G.loopsOf(subs).reduce((a, l) => a + G.signedArea(Array.from({ length: l.length / 2 }, (_, i) => G.P(l[2 * i], l[2 * i + 1]))), 0));
ok(near(area(B.boolean([r1], [r2], 'unite')), 175, 1e-3), 'unite area 175');
ok(near(area(B.boolean([r1], [r2], 'intersect')), 25, 1e-3), 'intersect area 25');
ok(near(area(B.boolean([r1], [r2], 'minus')), 75, 1e-3), 'minus area 75');
ok(G.ellipse(0, 0, 5, 3).pts.length === 13 && G.polygon(0, 0, 5, 5, 0, 2).pts.length === 31, 'ellipse and star point counts');
ok(C.parseColor('#abc') === '#aabbcc' && C.parseColor('red') === '#ff0000' && C.parseColor('none') === 'none' && C.parseColor('zzz') === null, 'parseColor');

// ---- svg
const svg = S.writeSvg([{ subs: [r1], fill: '#ff0000', stroke: '#000000', width: 0.5, opacity: 1, gradient: { type: 'linear', angle: 0, stops: [{ at: 0, color: '#ff0000' }, { at: 0.5, color: '#00ff00' }, { at: 1, color: '#0000ff' }] } }], 1);
const back = S.readSvg(svg);
ok(back.shapes.length === 1 && back.shapes[0].gradient?.stops.length === 3 && back.shapes[0].gradient.stops[1].color === '#00ff00', 'svg keeps three gradient stops', JSON.stringify(back.shapes[0]?.gradient));
ok(near(back.shapes[0].subs[0].pts.length, 13), 'svg path comes back');

// ---- pen
const pa = [PEN.corner(G.P(0, 0)), PEN.pullHandle(PEN.corner(G.P(10, 0)), G.P(13, 4)), PEN.corner(G.P(10, 10)), PEN.corner(G.P(0, 10))];
ok(pa[1].inH.x === 7 && pa[1].inH.y === -4, 'pullHandle mirrors the in handle');
ok(PEN.pullHandle(PEN.corner(G.P(10, 0)), G.P(13, 4), true).inH === null, 'Alt breaks the pair');
const open = PEN.buildPath(pa, false), closed = PEN.buildPath(pa, true);
ok(open.pts.length === 10 && !open.closed && open.smooth[1] && !open.smooth[0], 'open 4-point path with one smooth anchor');
ok(closed.pts.length === 13 && closed.closed, 'closed path has a closing segment');
ok(PEN.buildPath([PEN.corner(G.P(0, 0))], false) === null && PEN.buildPath(pa.slice(0, 2), true) === null, 'too few points = no path');

// ---- shapes
const sq = SH.dragBox({ x: 0, y: 0 }, { x: 4, y: -2 }, { shift: true }), fromC = SH.dragBox({ x: 0, y: 0 }, { x: 4, y: 3 }, { alt: true });
ok(sq.x1 - sq.x0 === 4 && sq.y1 - sq.y0 === 4, 'Shift makes a square');
ok(fromC.x0 === -4 && fromC.x1 === 4 && fromC.y0 === -3, 'Alt draws from the center');
const circ = G.bbox([SH.ellipseFrom({ x: 0, y: 0 }, { x: 10, y: 4 }, { shift: true })]);
ok(near(circ.w, circ.h, 1e-3), 'Shift makes a circle');
ok(SH.rectFrom({ x: 0, y: 0 }, { x: 10, y: 6 }, {}, 2).pts.length > 13, 'rounded rectangle has corner curves');
ok(SH.radialFrom({ x: 0, y: 0 }, { x: 10, y: 0 }, { n: 5, star: true }).pts.length === 31, 'five-point star');
const ln = SH.lineFrom({ x: 0, y: 0 }, { x: 10, y: 3 }, { shift: true });
ok(near(ln.pts.at(-1).y, 0, 1e-9) || near(ln.pts.at(-1).y / ln.pts.at(-1).x, 0, 1e-6), 'Shift keeps a line at 45 degrees (here 0)');
ok(SH.arcFrom({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 5 }).pts.length === 7 && SH.arcFrom({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }) === null, 'arc through a side point; none when flat');

// ---- direct select
const sq4 = G.rect(0, 0, 10, 10);
ok(D.hitPoints([sq4], { x: 10.1, y: 0.1 }, 0.5)?.kind === 'anchor', 'hit an anchor');
ok(D.hitPoints([sq4], { x: 5, y: 0.1 }, 0.5)?.kind === 'segment', 'hit a segment');
const moved = D.moveAnchors(sq4, [1], 2, 0);
ok(moved.pts[3].x === 12 && near(moved.pts[2].x, sq4.pts[2].x + 2), 'moving an anchor takes its handles');
const smoothPath = PEN.buildPath(pa, false);
const bent = D.moveHandle(smoothPath, 4, G.P(8, 3), false), broken = D.moveHandle(smoothPath, 4, G.P(8, 3), true);
ok(bent.pts[2].x !== smoothPath.pts[2].x, 'a smooth anchor keeps its handles in line');
ok(broken.pts[2].x === smoothPath.pts[2].x && broken.smooth[1] === false, 'Alt-dragging a handle breaks the pair');
ok(D.deleteAnchors(sq4, [1]).pts.length === 10, 'delete one anchor of a square');
ok(D.moveSegment(sq4, 0, 0, 2).pts[1].y === 2, 'dragging a segment moves its inner points');

// ---- hit tests and boxes
const o1 = { subs: [sq4], fill: '#ff0000', stroke: 'none', lw: 0.25, gradient: null }, o2 = { subs: [G.polyline([G.P(0, 20), G.P(10, 20)], false)], fill: 'none', stroke: '#000000', lw: 0.25, gradient: null };
ok(H.hitObject(o1, { x: 5, y: 5 }, 0.2) && !H.hitObject(o1, { x: 20, y: 5 }, 0.2), 'inside a filled object hits');
ok(H.hitObject(o2, { x: 5, y: 20.1 }, 0.3) && !H.hitObject(o2, { x: 5, y: 25 }, 0.3), 'a stroke-only object hits near its line');
ok(H.pickTop([o1, { ...o1, id: 2 }], { x: 5, y: 5 }, 0.2).id === 2, 'the top-most object wins');

// ---- transform handles
const box = { x0: 0, y0: 0, x1: 10, y1: 10, cx: 5, cy: 5, w: 10, h: 10 };
const sc = X.scaleMatrix(box, { hx: 1, hy: 1 }, { x: 20, y: 20 }), P = (m, p) => G.apply(m, p);
ok(near(P(sc, { x: 10, y: 10 }).x, 20) && near(P(sc, { x: 0, y: 0 }).x, 0), 'scale about the opposite corner');
const sca = X.scaleMatrix(box, { hx: 1, hy: 1 }, { x: 15, y: 15 }, { alt: true });
ok(near(P(sca, { x: 0, y: 0 }).x, -5) && near(P(sca, { x: 10, y: 10 }).x, 15), 'Alt scales about the center');
const scp = X.scaleMatrix(box, { hx: 1, hy: 1 }, { x: 20, y: 12 }, { shift: true });
ok(near(Math.abs(scp[0]), Math.abs(scp[3])), 'Shift keeps the proportions');
const rot = X.rotateMatrix({ x: 5, y: 5 }, { x: 10, y: 5 }, { x: 5, y: 10 });
ok(near(P(rot.matrix, { x: 10, y: 5 }).x, 5) && near(P(rot.matrix, { x: 10, y: 5 }).y, 10), 'a quarter turn');
ok(near(X.rotateMatrix({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.3 }, { shift: true }).angle, Math.PI / 12), 'Shift snaps to 15 degrees');
const ts = (p) => ({ x: p.x * 10, y: 100 - p.y * 10 });
ok(X.hitBox(box, ts, { x: 100, y: 0 }).kind === 'scale', 'handle hit');
ok(X.hitBox(box, ts, { x: 50, y: 50 }).kind === 'move', 'inside = move');
ok(X.hitBox(box, ts, { x: 112, y: -12 }).kind === 'rotate', 'just outside a corner = rotate');
ok(X.hitBox(box, ts, { x: 300, y: 300 }) === null, 'far away = nothing');
ok(near(X.moveMatrix({ x: 0, y: 0 }, { x: 5, y: 1 }, { shift: true })[5], 0), 'Shift moves along one axis');
ok(near(X.snap45({ x: 0, y: 0 }, { x: 10, y: 3 }).y, 0) && near(X.snap45({ x: 0, y: 0 }, { x: 10, y: 9 }).y, X.snap45({ x: 0, y: 0 }, { x: 10, y: 9 }).x), '45 degree snap');

// ---- smart guides
const targets = SM.targetsOf([{ x0: 0, y0: 0, x1: 10, y1: 10 }]);
const s1 = SM.snapBox({ x0: 20, y0: 4.8, x1: 30, y1: 14.8 }, targets, 0.5);
ok(near(s1.dy, 0.2) && s1.dx === 0 && s1.guides.some((g) => g.axis === 'y' && g.at === 5), 'a center snaps to a center within tolerance, with a guide');
ok(SM.snapBox({ x0: 20, y0: 40, x1: 30, y1: 50 }, targets, 0.5).guides.length === 0, 'nothing near, no guide');
const s2 = SM.snapPoint({ x: 10.3, y: 99 }, targets, 0.5);
ok(s2.x === 10 && s2.y === 99, 'a point snaps to an edge');

// ---- the model
const api = makeApi();
const doc = api.doc;
doc.addLayer({ name: 'Art' });
const made = doc.change('t', () => M.addObject(api, doc, { subs: [r1], fill: '#00ff00', stroke: '#000000', lw: 0.25, tr: 20, kind: 'rect' }));
ok(made.length === 2 && made.every((e) => (e.layer ?? '0') === '0'), 'a new object goes on the current layer (0), strokes and fill together');
api.layers.setCurrent('Art');
const second = doc.change('t', () => M.addObject(api, doc, { subs: [r2], fill: '#ff00ff', stroke: 'none', kind: 'rect' }));
ok(second.every((e) => e.layer === 'Art'), 'after the current layer changes, new objects land there');
const third = doc.change('t', () => M.addObject(api, doc, { subs: [r2], fill: '#ff00ff', stroke: 'none', layer: '0', kind: 'ellipse' }));
ok(third[0].layer === '0', 'o.layer wins over the current layer');
const rd = M.readObject(api, doc, made[0]);
ok(rd.name === 'Rectangle 1' && rd.own === 'Rectangle 1' && rd.version === 2 && rd.tr === 20 && rd.layer === undefined || rd.layer === '0', 'name, own group, version 2 and opacity are read back', JSON.stringify({ n: rd.name, o: rd.own, v: rd.version, tr: rd.tr, l: rd.layer }));
const rd2 = M.readObject(api, doc, second[0]);
ok(rd2.name === 'Rectangle 2', 'the next rectangle is called Rectangle 2');
ok(M.groupNames(made[0]).includes('Rectangle 1'), 'the Layers list name is the group name');
// gradient with three stops through api.fills
const gr = doc.change('t', () => M.addObject(api, doc, { subs: [r1], fill: '#ff0000', stroke: 'none', gradient: { type: 'linear', angle: 0, stops: [{ at: 0, color: '#ff0000' }, { at: 0.4, color: '#ffff00' }, { at: 1, color: '#0000ff' }] }, kind: 'shape' }));
ok(M.readObject(api, doc, gr[0]).gradient.stops.length === 3, 'three gradient stops survive through api.fills');
// room for blend and clip
const bc = doc.change('t', () => M.addObject(api, doc, { subs: [r1], fill: '#ff0000', stroke: 'none', blend: 'multiply', clip: 'c1', kind: 'shape' }));
const rbc = M.readObject(api, doc, bc[0]);
ok(rbc.blend === 'multiply' && rbc.clip === 'c1', 'blend and clip fields round-trip');

// ---- a 0.2.0-shaped object opens unchanged
const key = 'abc12345', nm = '*VS' + key.toUpperCase();
const legacy = (e, d) => M.withGroup(api.data.set(e, d), nm);
const hatch = doc.add(legacy({ type: 'hatch', solid: true, loops: G.loopsOf([sq4]), color: '#abcdef', layer: 'Art', tr: 10, xd: { CADCRAFT_GRAD: [[1000, JSON.stringify({ n: 'LINEAR', a: 0, c: 1, o: 0, t: 1, c1: '#111111', c2: '#eeeeee' })]] } }, { v: 1, o: key, r: 'f', path: [{ c: 1, s: 'cccc', p: sq4.pts.flatMap((p) => [p.x, p.y]) }] }));
const spline = doc.add(legacy({ ...M.splineOf(sq4), color: '#000000', lw: 0.25, layer: 'Art' }, { v: 1, o: key, r: 's', i: 0, c: 1, sm: 'cccc' }));
const old = M.readObject(api, doc, spline);
ok(old && old.key === key && old.version === 1 && old.own === nm && old.name === '' && old.groups.length === 0, '0.2.0 object: key, version 1, own group *VS…');
ok(old.layer === 'Art' && old.subs[0].closed && old.fill === '#abcdef' && old.gradient?.stops.length === 2, '0.2.0 object: layer, subs, fill and the legacy two-color gradient');
ok(old.ids.length === 2, '0.2.0 object: both members found');
// rewriting it writes version 2 on the same layer
const ctxApi = api;
const rewritten = doc.change('t', () => { old.ids.forEach((id) => doc.remove(id)); return M.addObject(ctxApi, doc, { ...old, own: old.own, key: old.key, fill: '#123456', gradient: null }, old.groups); });
const again = M.readObject(api, doc, rewritten[0]);
ok(again.version === 2 && again.layer === 'Art' && again.key === key && again.own === nm && again.fill === '#123456', 'editing an old object rewrites it as version 2 on the same layer, same key');
// too big
ok(M.tooBig({ subs: [G.polygon(0, 0, 5, 3000, 0)], fill: '#000000', stroke: 'none' }), 'tooBig refuses a path with too much data');
done();
