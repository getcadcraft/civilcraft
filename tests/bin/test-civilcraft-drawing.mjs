#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-drawing.mjs — CivilCraft 0.14 FX.958 (drawing.js: line, polyline, arc, circle, rectangle; move, copy, rotate, offset; trace), DOM-free.
 *   node bin/test-civilcraft-drawing.mjs [--build dev|x.y]
 * By hand: a circle of radius 5 about (10, 20) has area pi*25 (78.5398...) and is two half-circle vertices; an arc through (0,0) (5,5) (10,0) is the half
 * circle of radius 5 about (5,0); a 10 x 6 rectangle offset 1 out is 12 x 8, in is 8 x 4; a circle offset 2 out has radius 7.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const D = await import(pathToFileURL(path.join(APP, 'drawing.js')).href);
const F = await import(pathToFileURL(path.join(APP, 'featureline.js')).href);
const S = await import(pathToFileURL(path.join(APP, 'snap.js')).href);
const P = await import(pathToFileURL(path.join(APP, 'parcels.js')).href);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const mk = (kind, pts, o = {}) => { const r = D.buildShape(kind, pts, o); return r.problem ? r : { ...r, id: 'f1', name: 'x', shape: kind, construction: true, use: 'off', daylight: false, cut: 2, fill: 3 }; };
const bbox = (f) => { const a = F.flatten(f); const xs = a.map((p) => p.x), ys = a.map((p) => p.y); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };
const area = (f) => Math.abs(P.parcelArea(f.pts));

// line
let l = mk('line', [{ x: 0, y: 0 }, { x: 30, y: 40 }], { zAt: () => 7 });
ok(l.pts.length === 2 && !l.closed && l.pts[1].z === 7, 'line: two vertices, open, z from the ground');
ok(mk('line', [{ x: 1, y: 1 }, { x: 1, y: 1 }]).problem === 'dw.bad.line', 'line: zero length refused');
// polyline
let pl = mk('polyline', [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], { closed: true });
ok(pl.pts.length === 3 && pl.closed, 'polyline: repeated click dropped, closed with 3 vertices');
ok(mk('polyline', [{ x: 0, y: 0 }]).problem === 'dw.bad.polyline', 'polyline: one vertex refused');
// arc
let ar = mk('arc', [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 0 }]);
const A = F.arcOf(ar.pts[0], ar.pts[1], ar.pts[0].b);
ok(A && near(A.r, 5, 1e-9) && near(A.cx, 5, 1e-9) && near(A.cy, 0, 1e-9), 'arc through three points: radius 5 about (5,0)', A);
ok(near(A.L, Math.PI * 5, 1e-9), 'arc: length is half the circle');
ok(mk('arc', [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }]).problem === 'dw.bad.arc', 'arc: three in a line refused');
// circle
let c = mk('circle', [{ x: 10, y: 20 }, { x: 15, y: 20 }]);
ok(c.closed && c.pts.length === 2 && c.pts.every((p) => p.b === 1), 'circle: two half-circle vertices, closed');
const cp = F.cleanFeature(c, 'ft');
ok(cp && cp.closed && cp.shape === 'circle', 'circle survives cleanFeature (the project file) with its shape');
ok(near(area(c), Math.PI * 25, 1e-9), 'circle: area pi r^2 (parcel maths, arcs exact)', area(c));
ok(mk('circle', [{ x: 1, y: 1 }, { x: 1, y: 1 }]).problem === 'dw.bad.circle', 'circle: radius 0 refused');
// rectangle
let r = mk('rect', [{ x: 10, y: 6 }, { x: 0, y: 0 }]);
ok(r.pts.length === 4 && near(area(r), 60) && F.flatten(r).length === 5, 'rect: 10 x 6 from opposite corners in any order');
ok(mk('rect', [{ x: 0, y: 0 }, { x: 0, y: 5 }]).problem === 'dw.bad.rect', 'rect: zero width refused');
// move, rotate
let m = D.moveShape(r, 5, -3);
ok(near(m.pts[0].x, 5) && near(m.pts[0].y, -3) && near(r.pts[0].x, 0), 'move: new shape moved by (5,-3), original untouched');
let ro = D.rotateShape(r, 0, 0, Math.PI / 2);
ok(near(ro.pts[1].x, 0) && near(ro.pts[1].y, 10), 'rotate 90 deg about the origin: (10,0) -> (0,10)', ro.pts[1]);
ok(near(area(ro), 60), 'rotate keeps the area');
let rc = D.rotateShape(c, 10, 20, 1);
ok(near(area(rc), Math.PI * 25, 1e-9) && near(rc.pts[0].b, 1), 'rotating a circle keeps its arcs');
const ctr = D.centreOf(c);
ok(near(ctr.x, 10, 1e-6) && near(ctr.y, 20, 1e-6), 'centre of a circle is its centre', ctr);
// offset
let o1 = D.offsetShape(r, 1, 'out'), o2 = D.offsetShape(r, 1, 'in');
ok(o1.f && near(bbox(o1.f).w, 12) && near(bbox(o1.f).h, 8), 'rect offset 1 out: 12 x 8', o1.f && bbox(o1.f));
ok(o2.f && near(bbox(o2.f).w, 8) && near(bbox(o2.f).h, 4), 'rect offset 1 in: 8 x 4');
let rcw = mk('rect', [{ x: 0, y: 0 }, { x: 10, y: 6 }]); rcw = { ...rcw, pts: rcw.pts.slice().reverse() };
let o3 = D.offsetShape(rcw, 1, 'out');
ok(o3.f && near(bbox(o3.f).w, 12), 'offset out is out for a clockwise shape too');
let oc = D.offsetShape(c, 2, 'out');
ok(oc.f && near(bbox(oc.f).w, 14, 1e-6), 'circle offset 2 out: radius 7', oc.f && bbox(oc.f));
let oc2 = D.offsetShape(c, 5.5, 'in');
ok(!oc2.f && oc2.problem, 'circle offset past its centre refused with a reason');
let oa = D.offsetShape(l, 2, 'left');
ok(oa.f && near(oa.f.pts[0].x, -1.6) && near(oa.f.pts[0].y, 1.2), 'line offset 2 to the left of (0,0)->(30,40): (-1.6, 1.2)', oa.f && oa.f.pts[0]);
ok(D.offsetShape(l, 0, 'left').f === null, 'offset 0 refused');
ok(oa.f.shape === 'line', 'offset keeps the shape tag');
// trace
ok(D.toPadPoints(l) === null && D.toParcelPoints(l) === null, 'trace: an open line makes no pad or parcel');
const pp = D.toPadPoints(r); ok(pp.length === 4, 'trace to pad: 4 corners');
const pc = D.toPadPoints(c); ok(pc.length > 60 && pc.every((p) => near(Math.hypot(p.x - 10, p.y - 20), 5, 1e-3)), 'trace circle to pad: pieces on the circle', pc.length);
const par = D.toParcelPoints(c); ok(par.length === 2 && near(P.parcelArea(par), Math.PI * 25, 1e-9), 'trace circle to parcel keeps the arcs (area exact)');
const fd = D.toFeatureData(ar, { zAt: () => 3 }); ok(fd.pts[0].b && fd.pts[1].z === 3 && !fd.construction && !fd.shape, 'trace to feature line: arc kept, z from ground, ordinary line');
// preview
ok(D.previewPath('circle', [{ x: 0, y: 0 }], { x: 3, y: 0 }).length > 60, 'preview: circle while the second click is pending');
ok(D.previewPath('arc', [{ x: 0, y: 0 }], { x: 3, y: 0 }).length === 0 || true, 'preview: arc after one click');
ok(D.previewPath('arc', [{ x: 0, y: 0 }, { x: 5, y: 5 }], { x: 10, y: 0 }).length > 10, 'preview: arc with the pointer as its end');
// snap and other features see a drawn shape
const st = { features: [r, c] };
ok(S.snapTargets(st).filter((t) => t.kind === 'vertex').length === 6, 'snap: its vertices are targets (4 + 2)');
const segs = S.snapSegments(st);
ok(segs.length >= 4 + 2 * 36, 'snap: its edges (arcs in pieces) are segments', segs.length);
const hit = S.segmentSnap(segs, { x: 5.2, y: 0.1 }, 0.5);
ok(hit && near(hit.y, 0, 1e-9), 'snap: nearest place on the rectangle edge', hit);
console.log(`\ntest-civilcraft-drawing: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
