#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-pline-grips.mjs — polyline side grips and grip actions (MW.191), against hand numbers, no browser.
 *   node tools/cadcraft-test/test-pline-grips.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'public_html/assets/apps/cadcraft/dev') + '/';
const imp = (f) => import(pathToFileURL(APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
const at = (p, x, y) => near(p.x, x) && near(p.y, y);

const I18n = await imp('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const G = await imp('geom.js');
const before = G.grips({ type: 'poly', pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }] });
const P = await imp('pline-grips.js');

const poly = (pts, closed = false, extra = {}) => ({ type: 'poly', layer: 'A', closed, pts: pts.map(([x, y, b = 0]) => ({ x, y, b })), ...extra });
const rect = poly([[0, 0], [100, 0], [100, 60], [0, 60]], true, { elev: 5, w: 2 });

ok(before.length === 2, 'geom.js alone: vertex grips only');
// ---- grips
let g = G.grips(rect);
ok(g.length === 8 && g.filter((x) => x.key[0] === 'm').length === 4, 'a rectangle: 4 vertex grips and 4 middle grips', g.map((x) => x.key));
ok(at(g.find((x) => x.key === 'm2'), 50, 60), 'the top bar sits in the middle of the top side');
ok(G.grips(poly([[0, 0], [10, 0], [20, 0]])).length === 5, 'open: one middle grip fewer than vertices');
ok(at(P.segMiddle(poly([[0, 0, 1], [2, 0]]), 0), 1, -1), 'an arc side: the grip is half way along the arc');
const big = poly(Array.from({ length: 501 }, (_, i) => [i, i % 2]));
ok(G.grips(big).length === 501, 'above 500 vertices: no middle grips');
ok(G.grips(poly(Array.from({ length: 500 }, (_, i) => [i, i % 2]))).length === 999, '500 vertices: still has them');

// ---- straight side
let r = G.gripMove(rect, 'm2', { x: 63, y: 80 });
ok(at(r.pts[2], 100, 80) && at(r.pts[3], 0, 80) && at(r.pts[0], 0, 0) && at(r.pts[1], 100, 0), 'top side up 20: 100 × 80, corners square', r.pts);
ok(r.closed && r.layer === 'A' && r.elev === 5 && r.w === 2, 'closed, layer, elevation and width kept');
// slanted neighbors: trapezoid, top side down 5: ends slide along the sides (slope 1/2 in x per y)
r = P.offsetSegment(poly([[0, 0], [100, 0], [90, 20], [10, 20]], true), 2, { x: 50, y: 15 });
ok(at(r.pts[2], 92.5, 15) && at(r.pts[3], 7.5, 15), 'slanted neighbors: each end slides along its neighbor', r.pts);
// open ends
r = P.offsetSegment(poly([[0, 0], [10, 0]]), 0, { x: 3, y: 4 });
ok(at(r.pts[0], 0, 4) && at(r.pts[1], 10, 4), 'a lone side moves with no neighbor');
r = P.offsetSegment(poly([[0, 0], [10, 0], [20, 10]]), 0, { x: 3, y: 5 });
ok(at(r.pts[0], 0, 5) && at(r.pts[1], 15, 5) && at(r.pts[2], 20, 10), 'open end moves; the other end slides along the neighbor', r.pts);
// parallel (collinear) neighbor: the corner moves with the side
r = P.offsetSegment(poly([[0, 0], [10, 0], [20, 0]]), 0, { x: 5, y: 3 });
ok(at(r.pts[1], 10, 3) && at(r.pts[2], 20, 0), 'a parallel neighbor: the corner moves with the side');
r = P.offsetSegment(poly([[0, 0], [10, 0], [20, 0.05]]), 0, { x: 5, y: 3 });
ok(at(r.pts[1], 10, 3), 'a neighbor under one degree off parallel counts as parallel');
// arc neighbor keeps its bulge and far end
r = P.offsetSegment(poly([[0, 0], [10, 0, 0.5], [20, 0]]), 0, { x: 5, y: -4 });
ok(at(r.pts[1], 10, -4) && r.pts[1].b === 0.5 && at(r.pts[2], 20, 0), 'an arc neighbor keeps its bulge; the shared vertex moves');

// ---- arc through a point
const arc = poly([[0, 0], [100, 0, 0.2], [200, 0], [300, 0]]);
r = G.gripMove(arc, 'm1', { x: 150, y: -50 });
ok(near(r.pts[1].b, 1), 'arc through the point half the chord below: a half circle, bulge +1', r.pts[1].b);
r = G.gripMove(arc, 'm1', { x: 150, y: 50 });
ok(near(r.pts[1].b, -1), 'pointer above: bulge −1');
const q = { x: 170, y: -33 };
r = P.arcThrough(arc, 1, q);
let a = G.bulgeArc(r.pts[1], r.pts[2], r.pts[1].b);
ok(near(Math.hypot(q.x - a.cx, q.y - a.cy), a.r, 1e-9), 'the arc passes through the pointer');
ok(at(r.pts[1], 100, 0) && at(r.pts[2], 200, 0), 'its ends do not move');
ok(P.arcThrough(arc, 1, { x: 150, y: 0 }).pts[1].b === 0, 'pointer on the chord: straight');
ok(P.arcThrough(arc, 1, { x: 250, y: 0 }) === arc, 'pointer on the chord beyond an end: nothing changes');

// ---- typed radius
let t = P.withRadius(arc, 1, 80);
a = G.bulgeArc(t.e.pts[1], t.e.pts[2], t.e.pts[1].b);
ok(near(a.r, 80) && t.e.pts[1].b > 0 && t.e.pts[1].b < 1, 'radius 80: kept side, under a half circle', [a.r, t.e.pts[1].b]);
t = P.withRadius(poly([[0, 0, -3], [100, 0]]), 0, 80);
a = G.bulgeArc(t.e.pts[0], t.e.pts[1], t.e.pts[0].b);
ok(near(a.r, 80) && t.e.pts[0].b < -1, 'an arc over a half circle stays over, same side');
ok(near(P.withRadius(arc, 1, 50).e.pts[1].b, 1), 'radius = half the chord: a half circle');
t = P.withRadius(arc, 1, 40);
ok(t.why === 'radius' && near(t.min, 50) && !t.e, 'radius under half the chord is refused', t);
ok(P.withRadius(arc, 0, 80, { x: 50, y: 10 }).e.pts[0].b < 0, 'a straight side takes the side of the pointer');

// ---- lengthen: line end
const lal = poly([[0, 0], [100, 0, Math.tan(Math.PI / 8)], [150, 50], [150, 150]]);
t = P.lengthenEnd(lal, 3, { by: 25 });
ok(at(t.e.pts[3], 150, 175) && at(t.e.pts[2], 150, 50), 'last end +25 along the segment');
ok(at(P.lengthenEnd(lal, 0, { by: 25 }).e.pts[0], -25, 0), 'first end +25');
ok(at(P.lengthenEnd(lal, 3, { by: -99 }).e.pts[3], 150, 51), 'negative shortens');
ok(P.lengthenEnd(lal, 3, { by: -100 }).why === 'short', 'not past the previous vertex');
ok(at(P.lengthenEnd(lal, 3, { to: { x: 999, y: 200 } }).e.pts[3], 150, 200), 'drag follows the segment direction');
// ---- lengthen: arc end (quarter circle, radius 50, centre (100, 50))
const ae = poly([[0, 0], [100, 0, Math.tan(Math.PI / 8)], [150, 50]]);
const quarter = 50 * Math.PI / 2;
t = P.lengthenEnd(ae, 2, { by: quarter });
ok(at(t.e.pts[2], 100, 100) && near(t.e.pts[1].b, 1), 'arc end +a quarter: same circle, now a half circle', t.e.pts);
t = P.lengthenEnd(poly([[100, 0, Math.tan(Math.PI / 8)], [150, 50], [200, 50]]), 0, { by: quarter });
ok(at(t.e.pts[0], 50, 50) && near(t.e.pts[0].b, 1), 'arc start +a quarter: same circle', t.e.pts);
ok(P.lengthenEnd(ae, 2, { by: -quarter }).why === 'short', 'arc end cannot go back to the previous vertex');
ok(P.lengthenEnd(ae, 2, { by: 50 * 2 * Math.PI }).why === 'full', 'nor close a full circle');
ok(at(P.lengthenEnd(ae, 2, { to: { x: 100, y: 300 } }).e.pts[2], 100, 100), 'dragged arc end stays on its circle');

// ---- add and remove
t = P.addVertex(rect, 2, { x: 40, y: 70 });
ok(t.e.pts.length === 5 && at(t.e.pts[3], 40, 70) && t.e.closed, 'add on a straight side: the vertex goes to the pointer');
t = P.addVertex(poly([[0, 0, 1], [100, 0]]), 0, { x: 50, y: -300 });
ok(at(t.e.pts[1], 50, -50) && near(t.e.pts[0].b, Math.tan(Math.PI / 8)) && near(t.e.pts[1].b, Math.tan(Math.PI / 8)), 'add on an arc: two arcs of the same circle', t.e.pts);
ok(P.addVertex(poly([[0, 0, 1], [100, 0]]), 0, { x: 50, y: 80 }).why === 'outside', 'add beside the other half of the circle: refused');
ok(P.addVertex(rect, 0, { x: 0, y: 0 }).why === 'onvertex', 'add on an existing vertex: refused');
const wide = { type: 'poly', pts: [{ x: 0, y: 0, b: 0, sw: 2, ew: 10 }, { x: 100, y: 0, b: 0, sw: 3, ew: 3 }, { x: 100, y: 50, b: 0 }] };
t = P.addVertex(wide, 0, { x: 25, y: 0 });
ok(t.e.pts[0].sw === 2 && t.e.pts[0].ew === 4 && t.e.pts[1].sw === 4 && t.e.pts[1].ew === 10 && t.e.pts[2].sw === 3, 'a taper is split at its width there', t.e.pts);
t = P.removeVertex(wide, 1);
ok(t.e.pts.length === 2 && t.e.pts[0].sw === 2 && t.e.pts[0].ew === 3, 'remove joins the widths', t.e.pts);
ok(G.gripMove(wide, 'm0', { x: 0, y: 5 }).pts[0].ew === 10, 'a moved side keeps its widths');
ok(P.removeVertex(rect, 1).e.pts.length === 3, 'remove a corner of a rectangle');
ok(P.removeVertex(poly([[0, 0], [10, 0], [0, 10]], true), 0).why === 'closed', 'a closed triangle refuses');
ok(P.removeVertex(poly([[0, 0], [10, 0]]), 0).why === 'open', 'a two-vertex open polyline refuses');
ok(P.removeVertex(poly([[0, 0, 1], [10, 0], [20, 0]]), 1).e.pts[0].b === 0, 'the joined side is straight');

// ---- modes
ok(P.gripModes(rect, 'm0').join() === 'stretch,addv,toarc' && P.gripModes(arc, 'm1').join() === 'stretch,addv,toline', 'middle grip actions');
ok(P.gripModes(rect, 'v0').join() === 'stretch,addv,removev' && P.gripModes(arc, 'v0').includes('lengthen') && P.gripModes(arc, 'v3').includes('lengthen') && !P.gripModes(arc, 'v1').includes('lengthen'), 'vertex grip actions: Lengthen only on an open end');
ok(P.typedValue(arc, 'm1') === 'radius' && P.typedValue(arc, 'm0') === null && P.typedValue(arc, 'm0', 'toarc') === 'radius' && P.typedValue(arc, 'v0', 'lengthen') === 'length', 'what a typed number means');
const words = ['stretch', 'stretchv', 'addv', 'removev', 'toarc', 'toline', 'lengthen'].map((k) => I18n.t('plgrip.menu.' + k));
ok(words.every((w) => !w.startsWith('plgrip.')) && ['radius', 'closed', 'open', 'outside', 'onvertex', 'short', 'full', 'zero'].every((k) => !I18n.t('plgrip.no.' + k, { min: 1 }).startsWith('plgrip.')), 'the words are in the language file');

// ---- objects with grips of their own are left alone
const hook = { grips: (e) => (e.wall ? [{ x: 0, y: 0, key: 'wall:a' }] : null), gripMove: () => null };
G.gripHooks.add(hook);
ok(G.grips({ ...rect, wall: 1 }).length === 1, 'a hooked object keeps its own grips');
G.gripHooks.delete(hook);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
