// MW.348: Patch (surface.coons) with a continuity for each of its four edges. Run: node tools/nurbs/test-patch-continuity.mjs
import * as T from '../../lib/nurbs/tools.js';
import * as Dc from '../../lib/nurbs/doc.js';
import * as K from '../../lib/nurbs/construct.js';
import * as S from '../../lib/nurbs/surface.js';
let bad = 0;
const ok = (c, m, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (x ? '  ' + x : '')); if (!c) bad++; };
let d = Dc.newDoc();
const step = (id, a) => { const r = T.run(d, id, a); d = r.doc; return r; };
const cv = (pts) => step('curve.points', { points: pts }).ids[0];
// four neighbours cut from one smooth bowl z = 0.02 x^2 + 0.01 y^2 round a square gap: biquadratic Bezier nets (exact, by the polar form)
const bez = (xa, xb, ya, yb) => {
  const xs = [xa, (xa + xb) / 2, xb], bx = [xa * xa, xa * xb, xb * xb], ys = [ya, (ya + yb) / 2, yb], by = [ya * ya, ya * yb, yb * yb];
  return { degU: 2, degV: 2, knotsU: [0, 0, 0, 1, 1, 1], knotsV: [0, 0, 0, 1, 1, 1], cvs: xs.map((x, i) => ys.map((y, j) => [x, y, 0.02 * bx[i] + 0.01 * by[j]])), w: null };
};
const pieces = { s: [-5, 5, -5, -12], n: [-5, 5, 5, 12], w: [-5, -12, -5, 5], e: [5, 12, -5, 5] };
const ids = {}, sur = {};
for (const k of 'snwe') {
  const [xa, xb, ya, yb] = pieces[k];
  const x = Dc.add(d, 'surface', bez(xa, xb, ya, yb), { name: k }); d = x.doc; sur[k] = x.id;
  // the curve a person gets from the edge that lies on the gap
  const edge = { s: 'v0', n: 'v0', w: 'u0', e: 'u0' }[k], y = Dc.add(d, 'curve', S.edgeCurve(bez(xa, xb, ya, yb), edge), { name: 'c' + k }); d = y.doc; ids[k] = y.id;
}
const base = d;
const run = (opts) => { d = base; return T.run(d, 'surface.coons', { curves: [ids.s, ids.n, ids.w, ids.e], ...opts }); };
const plain = run({});
const plainOld = K.coons(...[ids.s, ids.n, ids.w, ids.e].map((i) => Dc.item(base, i).curve));
const same = JSON.stringify(Dc.item(plain.doc, plain.ids[0]).surface) === JSON.stringify(plainOld.surface);
ok(same && !plain.report.patch, 'default (all G0) is the patch as before, number for number');
const g1 = run({ continuity1: 'G1', continuity2: 'G1', continuity3: 'G1', continuity4: 'G1' });
const t1 = g1.report.patch;
ok(t1.every((r) => r.angle < 0.1 && r.gap < 0.01), 'G1 on all four: angle under the tolerance on each edge', t1.map((r) => r.angle.toFixed(3)).join(' '));
ok(t1.length === 4 && t1.every((r) => r.neighbour && ['G1', 'G2'].includes(r.got)), 'G1 on all four: each edge found its neighbour and reached G1', t1.map((r) => r.got + ' ' + r.angle?.toFixed(3) + ' ' + r.gap?.toExponential(1)).join(' | '));
ok(g1.doc.links.length === 4 && g1.doc.items.length === base.items.length + 1, 'four links kept, one new item');
const mix = run({ continuity: ['G1', 'G0', 'G1', 'G0'] }).report.patch;
ok(['G1', 'G2'].includes(mix[0].got) && ['G1', 'G2'].includes(mix[2].got) && mix[1].neighbour === null, 'mixed: G1 on edges 1 and 3, G0 edges not matched', mix.map((r) => r.got).join(','));
const given = run({ continuity1: 'G1', neighbours: [{ surface: sur.s, edge: 'v0' }] }).report.patch[0];
ok(given.neighbour.surface === sur.s && ['G1', 'G2'].includes(given.got), 'a neighbour given by the caller is used');
// an edge with no neighbour: remove the south surface
let d2 = base; d2 = Dc.remove(d2, sur.s);
const nn = T.run(d2, 'surface.coons', { curves: [ids.s, ids.n, ids.w, ids.e], continuity1: 'G1', continuity3: 'G1' }).report.patch;
ok(nn[0].got === 'G0' && nn[0].note === 'no_neighbour' && ['G1', 'G2'].includes(nn[2].got), 'no neighbour: that edge stays G0 and says so', nn.map((r) => r.got + (r.note || '')).join(','));
const g2 = run({ continuity1: 'G2', continuity2: 'G2' }).report.patch;
console.log('     G2 on opposite edges reached:', g2.map((r) => r.got + ' dk=' + (r.dk ?? '-').toString().slice(0, 7)).join(' | '));
ok(g2[0].got && g2[1].got, 'G2 on two opposite edges reports what was reached');
console.log(bad ? 'FAILED ' + bad : 'all ok'); process.exit(bad ? 1 : 0);
