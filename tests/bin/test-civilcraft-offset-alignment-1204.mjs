#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-offset-alignment-1204.mjs — WB.11 (0.13): the offset alignment object (offset-alignment.js) and its place in the
 * project (project.js). DOM-free.   node bin/test-civilcraft-offset-alignment-1204.mjs [--build dev]
 * Worked by hand (right of the direction of stationing = +, so on an alignment running east a right offset of 12 is y = -12):
 *  straight parent (0,0)-(1000,0): offset 12 right at station 500 = (500, -12); length 1000; a taper 0 -> 12 over 1000 is a straight
 *   line of length hypot(1000, 12) = 1000.0719974081866; an S curve 0 -> 12 has offset exactly 6 at the middle (3u^2 - 2u^3 at 1/2 = 1/2).
 *  circular-arc parent: PIs (0,0) (1000,0) (1000,1000), r 500: PC (500,0), PT (1000,500), centre (500,500), left turn, 90 degrees.
 *   right offset 20 is OUTSIDE: radius 520, length 500 + 520 * pi/2 + 500 = 1816.8140899333462; left 20: radius 480, 1753.9822368615503.
 *   mid-arc point: centre + 520 * (cos -45, sin -45) = (867.6955262170047, 132.30447378299533). The mirror image (right turn) swaps in and out.
 *  vertical: parent grade +1 % from z = 100 at 0 to 110 at 1000; slope -2 % at 12 right: z(500) = 105 - 0.24 = 104.76; slope -2 % to +6 %
 *   over 1000: 2 % at 500 so z = 105 + 0.02 x 12 = 105.24; left 12 (offset -12) with +2 %: z = 105 - 0.24; elevation entries 50 and 60: 52.5 at 250.
 *  widening: 6 held to 300, then 18 over 100: 12 at 350.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const { buildAlignment } = await imp('alignment.js');
const { buildProfile } = await imp('profile.js');
const OA = await imp('offset-alignment.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const mk = (hz, vt, extra = {}) => ({ id: 'oa1', name: 'T', parent: 'a1', hz, ...(vt ? { vt } : {}), ...extra });
const straight = buildAlignment({ pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 0 }] });
const prof = buildProfile([{ sta: 0, z: 100, L: 0 }, { sta: 1000, z: 110, L: 0 }]);
const left = buildAlignment({ pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 500 }, { x: 1000, y: 1000, r: 0 }] });
const right = buildAlignment({ pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 500 }, { x: 1000, y: -1000, r: 0 }] });

section('Straight parent');
{
  const o = OA.buildOffsetAlignment(mk([{ sta: 0, off: 12 }]), straight, prof);
  ok(o.ok, 'builds', o.errors);
  ok(near(o.length, 1000, 1e-12), 'constant offset keeps the length', o.length);
  const q = o.atParentStation(500);
  ok(near(q.x, 500) && near(q.y, -12), 'right 12 at station 500 is (500, -12)', q);
  ok(near(q.sta, 500) && near(q.off, 12), 'own station 500, offset 12', q);
  const l = OA.buildOffsetAlignment(mk([{ sta: 0, off: -12 }]), straight, prof).atParentStation(500);
  ok(near(l.y, 12), 'left 12 is y = +12', l);
  const T = OA.buildOffsetAlignment(mk([{ sta: 0, off: 0 }, { sta: 1000, off: 12 }]), straight, prof);
  ok(near(T.length, 1000.0719974081866, 1e-10), 'a taper is a straight line: hypot(1000, 12)', T.length);
  ok(near(T.atParentStation(500).y, -6) && near(T.atParentStation(250).y, -3), 'taper offset is linear in station');
  const d = T.atParentStation(300).dir; ok(near(d, -Math.atan2(12, 1000), 1e-12), 'taper heading is the line heading', d);
  const S = OA.buildOffsetAlignment(mk([{ sta: 0, off: 0 }, { sta: 1000, off: 12, tr: 'curve' }]), straight, prof);
  ok(near(S.atParentStation(500).y, -6, 1e-12), 'S curve is exactly half way at the middle', S.atParentStation(500));
  ok(near(S.atParentStation(0).dir, 0, 1e-12) && near(S.atParentStation(1000).dir, 0, 1e-12), 'S curve is level at both ends');
  let simpson = 0; const n = 200000, h = 1000 / n, f = (x) => { const u = x / 1000; return Math.hypot(1, (12 * 6 * u * (1 - u)) / 1000); };
  for (let i = 0; i <= n; i++) simpson += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f(i * h); simpson *= h / 3;
  ok(near(S.length, simpson, 1e-9), 'S curve length equals an independent Simpson integral', [S.length, simpson]);
  const St = OA.buildOffsetAlignment(mk([{ sta: 100, off: 5 }, { sta: 900, off: 5, tr: 'straight' }]), straight, prof);
  ok(St.ok && near(St.length, 1000, 1e-12), 'straight between equal offsets on a straight parent = parallel');
  const W = OA.buildOffsetAlignment(mk([{ sta: 0, off: 6 }, { sta: 300, off: 18, widen: 100 }]), straight, prof);
  ok(near(W.offsetAt(200), 6) && near(W.offsetAt(300), 6) && near(W.offsetAt(350), 12) && near(W.offsetAt(400), 18) && near(W.offsetAt(900), 18), 'a widening holds 6 to 300, then 18 over 100: 12 at 350');
}

section('Circular-arc parent: concentric');
for (const [name, par, sideSign] of [['left turn', left, 1], ['right turn', right, -1]]) {
  const arc = par.elements.find((e) => e.type === 'arc');
  ok(arc && near(arc.r, 500, 1e-9) && near(arc.len, 250 * Math.PI, 1e-9), name + ': parent arc r 500');
  for (const side of [1, -1]) {
    const off = 20 * side, o = OA.buildOffsetAlignment(mk([{ sta: 0, off }]), par, null);
    // right of a left turn is outside (+20 -> 520); of a right turn inside (+20 -> 480)
    const rad = arc.ccw ? 500 + off : 500 - off;
    ok(o.ok, name + ' offset ' + off + ' builds', o.errors);
    ok(near(o.length, 1000 + rad * Math.PI / 2, 1e-9), name + ' off ' + off + ': length 1000 + ' + rad.toFixed(0) + ' pi/2', [o.length, 1000 + rad * Math.PI / 2]);
    const A = o.toAlignment(), a2 = A.elements.find((e) => e.type === 'arc');
    ok(a2 && near(a2.r, rad, 1e-9) && near(a2.c.x, arc.c.x, 1e-9) && near(a2.c.y, arc.c.y, 1e-9), name + ' off ' + off + ': one exact concentric arc, radius ' + rad.toFixed(0), a2 && { r: a2.r, c: a2.c });
    const m = o.atParentStation(500 + 250 * Math.PI / 2);   // mid-arc
    ok(near(Math.hypot(m.x - arc.c.x, m.y - arc.c.y), rad, 1e-9), name + ' off ' + off + ': mid-arc point is ' + rad.toFixed(0) + ' from the centre', Math.hypot(m.x - arc.c.x, m.y - arc.c.y));
    ok(near(A.length, o.length, 1e-9) && near(A.end - A.start, o.length, 1e-9), name + ' off ' + off + ': the Alignment form has the same length');
  }
}
{
  const o = OA.buildOffsetAlignment(mk([{ sta: 0, off: 20 }]), left, null), m = o.atParentStation(500 + 250 * Math.PI / 2);
  ok(near(m.x, 867.6955262170047, 1e-9) && near(m.y, 132.30447378299533, 1e-9), 'left-turn right 20 mid-arc point = (867.6955262170047, 132.30447378299533)', m);
  const bad = OA.buildOffsetAlignment(mk([{ sta: 0, off: -520 }]), left, null);
  ok(!bad.ok && bad.errors.length, 'an offset past the centre of the curve (radius 500, left 520) is refused');
  const edge = OA.buildOffsetAlignment(mk([{ sta: 0, off: -499 }]), left, null);
  ok(edge.ok, 'left 499 on radius 500 is still fine');
}

section('A taper on a curved parent follows the curve');
{
  const o = OA.buildOffsetAlignment(mk([{ sta: 500, off: 0 }, { sta: 500 + 250 * Math.PI, off: 20 }]), left, null);   // over the whole arc, 0 -> 20 right
  ok(o.ok, 'builds', o.errors);
  const arcLen = 250 * Math.PI, e = 20 / arcLen;   // d offset / d station
  // by hand: speed = sqrt((1 + off / 500)^2 + e^2), integrate the offset 0..20 along 0..arcLen: independent Simpson
  let s = 0; const n = 100000, h = arcLen / n; const fx = (x) => Math.hypot(1 + (e * x) / 500, e);
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * fx(i * h); s *= h / 3;
  const piece = o.pieces.find((p) => p.a >= 500 - 1e-9 && p.b <= 500 + arcLen + 1e-9 && p.b > 500 + 1);
  const total = o.pieces.filter((p) => p.a >= 500 - 1e-9 && p.b <= 500 + arcLen + 1e-9).reduce((q, p) => q + p.len, 0);
  ok(near(total, s, 1e-9), 'tapered arc length equals an independent Simpson integral', [total, s]);
  void piece;
  const end = o.atParentStation(500 + arcLen);
  ok(near(Math.hypot(end.x - 500, end.y - 500), 520, 1e-9), 'at the end of the arc the line is 520 from the centre');
  const mid = o.atParentStation(500 + arcLen / 2);
  ok(near(Math.hypot(mid.x - 500, mid.y - 500), 510, 1e-9), 'half way it is 510 from the centre (linear offset)');
}

section('Own stationing, projection and the API');
{
  const o = OA.buildOffsetAlignment(mk([{ sta: 0, off: 20 }]), left, null);
  for (const sta of [0, 123.456, 500, 900, 1500, o.length]) {
    const q = o.pointAt(sta), back = o.stationOffsetAt(q.x, q.y);
    ok(near(back.sta, sta, 1e-6) && Math.abs(back.off) < 1e-6, 'pointAt(' + sta + ') then stationOffsetAt gives the same station and offset 0', back);
  }
  const outside = o.pointAt(900), p2 = { x: outside.x + 5 * Math.sin(outside.dir), y: outside.y - 5 * Math.cos(outside.dir) }, r2 = o.stationOffsetAt(p2.x, p2.y);
  ok(near(r2.off, 5, 1e-6) && near(r2.parentOff, 25, 1e-6), 'a point 5 to the right of the offset line: off 5, parentOff 25', r2);
  ok(near(o.parentStationOf(o.stationOfParent(777.7)), 777.7, 1e-9), 'stationOfParent and parentStationOf are inverses');
  const p3 = OA.buildOffsetAlignment(mk([{ sta: 0, off: 7 }], null, { start: 5000 }), straight, null);
  ok(near(p3.start, 5000) && near(p3.pointAt(5500).x, 500) && near(p3.end, 6000), 'own start station can be set');
  const part = OA.buildOffsetAlignment(mk([{ sta: 0, off: 7 }], null, { from: 200, to: 700 }), straight, null);
  ok(near(part.length, 500) && near(part.start, 200) && near(part.atParentStation(0).psta, 200) && part.atParentStation(0).outside, 'from / to limit the range; own start = the parent station where it begins');
  const mix = OA.buildOffsetAlignment(mk([{ sta: 0, off: 0 }, { sta: 400, off: 8, tr: 'straight' }, { sta: 800, off: 8 }]), straight, null);
  ok(mix.ok && near(mix.atParentStation(200).y, -4) && near(mix.atParentStation(400).y, -8), 'a straight (chord) run between entries');
  ok(near(mix.length, Math.hypot(400, 8) + 400 + 200, 1e-9) || near(mix.length, Math.hypot(400, 8) + 600, 1e-9), 'chord length is exact', mix.length);
}

section('Vertical: cross slope and elevation');
{
  const z = (vt, off, sta) => OA.buildOffsetAlignment(mk([{ sta: 0, off }], vt), straight, prof).elevationAtParent(sta);
  ok(near(z(null, 12, 500), 105), 'no vertical entries: follows the parent profile', z(null, 12, 500));
  ok(near(z([{ sta: 0, slope: -0.02 }], 12, 500), 104.76, 1e-12), 'right 12 at -2 %: 105 - 0.24 = 104.76', z([{ sta: 0, slope: -0.02 }], 12, 500));
  ok(near(z([{ sta: 0, slope: 0.02 }], -12, 500), 104.76, 1e-12), 'left 12 at +2 % (crown): 104.76', z([{ sta: 0, slope: 0.02 }], -12, 500));
  ok(near(z([{ sta: 0, slope: -0.02 }, { sta: 1000, slope: 0.06 }], 12, 500), 105.24, 1e-12), 'slope -2 % to +6 %: 2 % at 500, z = 105.24');
  ok(near(z([{ sta: 100, slope: -0.02 }, { sta: 900, slope: -0.04 }], 12, 50), 100.5 - 0.24, 1e-12) && near(z([{ sta: 100, slope: -0.02 }, { sta: 900, slope: -0.04 }], 12, 950), 109.5 - 0.48, 1e-12), 'slope held past the first and last entry');
  ok(near(z([{ sta: 0, z: 50 }, { sta: 1000, z: 60 }], 12, 250), 52.5, 1e-12), 'elevation entries 50 and 60: 52.5 at 250');
  const both = [{ sta: 200, z: 70 }, { sta: 400, z: 80 }, { sta: 0, slope: -0.02 }];
  ok(near(z(both, 12, 300), 75, 1e-12), 'inside the elevation entries: 75', z(both, 12, 300));
  ok(near(z(both, 12, 100), 101 - 0.24, 1e-12), 'outside them the slope applies: 101 - 0.24', z(both, 12, 100));
  const curved = OA.buildOffsetAlignment(mk([{ sta: 0, off: 0 }], [{ sta: 0, z: 100 }, { sta: 500, z: 100 }, { sta: 1000, z: 110, L: 0 }]), straight, prof);
  ok(near(curved.elevationAtParent(750), 105, 1e-12), 'own profile with a grade break: 105 at 750');
  const vc = OA.buildOffsetAlignment(mk([{ sta: 0, off: 0 }], [{ sta: 0, z: 100 }, { sta: 500, z: 100, L: 200 }, { sta: 1000, z: 110 }]), straight, prof);
  ok(near(vc.elevationAtParent(500), 100 + (0.02 - 0) * 200 / 8, 1e-9), 'a parabolic vertical curve L 200, A 2 %: rise at the PVI = A L / 8 = 0.5', vc.elevationAtParent(500));
  const none = OA.buildOffsetAlignment(mk([{ sta: 0, off: 12 }], [{ sta: 0, slope: -0.02 }]), straight, null);
  ok(none.ok && none.elevationAtParent(500) === null, 'a parent with no profile gives no elevation from a slope');
  const q = OA.buildOffsetAlignment(mk([{ sta: 0, off: 12 }], [{ sta: 0, slope: -0.02 }]), straight, prof).atParentStation(500);
  ok(near(q.slope, -0.02) && near(q.z, 104.76, 1e-12), 'atParentStation carries z and slope');
  const sm = OA.buildOffsetAlignment(mk([{ sta: 0, off: 12 }], [{ sta: 0, slope: -0.02 }, { sta: 600, slope: 0.04 }]), straight, prof).profileSamples();
  ok(sm.some((s) => near(s.psta, 600)) && sm.every((s) => s.z !== null), 'profile samples include the key stations');
  const tp = OA.buildOffsetAlignment(mk([{ sta: 0, off: 12 }], [{ sta: 0, slope: -0.02 }]), straight, prof).toProfile();
  ok(tp && tp.ok && near(tp.elevationAt(500), 104.76, 1e-9), 'toProfile gives a Profile of the samples');
}

section('The help topic\'s worked example (edge of pavement from lane changes)');
{
  const o = OA.buildOffsetAlignment(mk([{ sta: 0, off: 12 }, { sta: 500, off: 24, widen: 100 }, { sta: 800, off: 24 }, { sta: 900, off: 12, tr: 'curve' }], [{ sta: 0, slope: -0.02 }, { sta: 500, slope: -0.02 }, { sta: 600, slope: -0.03 }, { sta: 800, slope: -0.03 }, { sta: 900, slope: -0.02 }]), straight, prof);
  ok(o.ok, 'builds', o.errors);
  ok(near(o.elevationAtParent(0), 99.76, 1e-12), 'station 0: 100 - 0.02 x 12 = 99.76', o.elevationAtParent(0));
  ok(near(o.offsetAt(550), 18, 1e-12), 'station 550: 18 ft right', o.offsetAt(550));
  ok(near(o.slopeAtParent(550), -0.025, 1e-12), 'station 550: slope -2.5 %');
  ok(near(o.elevationAtParent(550), 105.05, 1e-12), 'station 550: 105.5 - 0.025 x 18 = 105.05', o.elevationAtParent(550));
  ok(near(o.elevationAtParent(600), 105.28, 1e-12), 'station 600: 106 - 0.03 x 24 = 105.28', o.elevationAtParent(600));
  ok(near(o.offsetAt(700), 24) && near(o.offsetAt(800), 24) && near(o.offsetAt(850), 18, 1e-12), 'held at 24 to station 800, the S curve is at 18 half way to 900', o.offsetAt(850));
  ok(near(o.offsetAt(900), 12) && near(o.offsetAt(1000), 12), 'back to 12 by 900');
}

section('Bad tables are said, not drawn');
{
  ok(!OA.buildOffsetAlignment(mk([{ sta: 0, off: 5 }]), null, null).ok, 'no parent');
  ok(!OA.buildOffsetAlignment(mk([{ sta: 0, off: 5 }, { sta: 0, off: 6 }]), straight, null).ok, 'two entries at one station with different offsets');
  ok(OA.buildOffsetAlignment(mk([{ sta: 0, off: 5 }, { sta: 0, off: 5 }]), straight, null).ok, 'the same entry twice is one');
  ok(!OA.buildOffsetAlignment(mk([{ sta: 0, off: 5 }, { sta: 100, off: 9, widen: 400 }, { sta: 300, off: 9 }]), straight, null).ok, 'a widening that runs into the next entry');
  ok(!OA.buildOffsetAlignment(mk([{ sta: 0, off: 5 }], [{ sta: 0, z: 100 }]), straight, null).ok, 'one elevation entry alone');
  ok(OA.cleanOffsetAlignment({ parent: 'a1', hz: [{ sta: 0, off: 1 }], from: 600, to: 500 }).to === undefined, 'cleaner drops a "to" before "from"');
  ok(OA.cleanOffsetAlignment({ parent: 'zz', hz: [] }) === null && OA.cleanOffsetAlignment({ parent: '../x', hz: [{ sta: 0, off: 1 }] }) === null && OA.cleanOffsetAlignment(null) === null, 'untrusted records: no table, a bad parent, null');
  const c = OA.cleanOffsetAlignment({ id: 'oa7', name: '<b>x</b>\u0007', parent: 'a1', hz: [{ sta: 5, off: 1, tr: 'bogus', widen: -1 }, { sta: 'x', off: 1 }, { sta: 1, off: 1e12 }, { sta: 0, off: 2 }], vt: [{ sta: 3, slope: 99 }, { sta: 4, slope: 0.01, z: 5 }], extra: 1 });
  ok(c.id === 'oa7' && c.hz.length === 2 && c.hz[0].sta === 0 && c.hz[1].tr === undefined && c.hz[1].widen === undefined && c.vt.length === 1 && c.vt[0].slope === 0.01 && !('extra' in c) && !c.name.includes('\u0007'), 'cleaner: sorted, bad rows dropped, unknown keys gone', c);
  ok(!('vt' in OA.cleanOffsetAlignment({ parent: 'a1', hz: [{ sta: 0, off: 1 }] })) && !('on' in OA.cleanOffsetAlignment({ parent: 'a1', hz: [{ sta: 0, off: 1 }], on: true })), 'optional keys are written only when used');
}

section('In the project: recompute, file, undo, parent');
const base = () => {
  const p = new Project();
  p.state.alignments.push({ id: 'a1', name: 'Main', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 1000, z: 110, L: 0 }], corridor: null, sampling: null });
  return p;
};
{
  const p = base(), before = JSON.stringify(p.toJSON().alignments);
  ok(!('offsetAlignments' in p.toJSON()), 'no offset alignment: the file has no new key');
  let id = null;
  p.change('add', (s) => { id = OA.addOffset(s, 'a1', (x) => p.nextId(x), { side: 'R', distance: 12 }); });
  ok(id && /^oa\d+$/.test(id), 'add gives an id', id);
  ok(JSON.stringify(p.toJSON().alignments) === before, 'the parent is written exactly as before');
  const rec = p.state.offsetAlignments[0];
  ok(JSON.stringify(Object.keys(rec)) === JSON.stringify(['id', 'name', 'parent', 'hz']), 'a constant offset writes id, name, parent, hz only', Object.keys(rec));
  let o = p.offsetAlignment(rec);
  ok(o.ok && near(o.atParentStation(500).y, -12), 'built through the project');
  p.change('move parent', (s) => { s.alignments[0].pis[1].y = 100; });   // the parent now rises 100 over 1000
  o = p.offsetAlignment(p.state.offsetAlignments[0]);
  const dirP = Math.atan2(100, 1000), q = o.atParentStation(500), par = p.alignment(p.state.alignments[0]).pointAt(500);
  ok(near(q.x, par.x + 12 * Math.sin(dirP), 1e-9) && near(q.y, par.y - 12 * Math.cos(dirP), 1e-9), 'the parent moved: the offset alignment follows', q);
  ok(near(o.length, Math.hypot(1000, 100), 1e-9), 'and its length is the parent\'s (constant offset, straight)');
  p.change('profile', (s) => { s.alignments[0].pvis[1].z = 120; });
  p.change('slope', (s) => { OA.setVt(s, id, [{ sta: 0, slope: -0.02 }]); });
  ok(near(p.offsetAlignment(p.state.offsetAlignments[0]).elevationAtParent(500) , 110 - 0.24, 1e-9), 'the parent profile changed: the offset profile follows');
  const back = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(JSON.stringify(back.state.offsetAlignments) === JSON.stringify(p.state.offsetAlignments), 'file round trip keeps the records exactly', back.state.offsetAlignments);
  const b2 = back.offsetAlignment(back.state.offsetAlignments[0]);
  ok(near(b2.elevationAtParent(500), 110 - 0.24, 1e-9) && near(b2.length, o.length, 1e-12), 'and the reopened object is the same');
  const file = p.toJSON(); delete file.offsetAlignments;
  const old = Project.fromJSON(JSON.parse(JSON.stringify(file))).project;
  ok(!old.state.offsetAlignments && old.state.alignments.length === 1 && !('offsetAlignments' in old.toJSON()), 'an old file (no key) opens and writes as before');
  const next = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  let nid = null; next.change('x', (s) => { nid = OA.addOffset(s, 'a1', (x) => next.nextId(x), { side: 'L', distance: 3 }); });
  ok(nid && !p.state.offsetAlignments.some((r) => r.id === nid) && nid !== id, 'ids do not repeat after a reopen', nid);
  // one undo step per change
  const n0 = p.undoStack.length;
  p.change('hz', (s) => { OA.setHz(s, id, [{ sta: 0, off: 12 }, { sta: 500, off: 20, tr: 'curve' }]); });
  ok(p.undoStack.length === n0 + 1, 'one change = one undo step');
  ok(p.state.offsetAlignments[0].hz.length === 2, 'two rows');
  p.undo();
  ok(p.state.offsetAlignments[0].hz.length === 1, 'undo puts the table back');
  p.redo();
  ok(p.state.offsetAlignments[0].hz.length === 2 && p.state.offsetAlignments[0].hz[1].tr === 'curve', 'redo');
  p.change('rename', (s) => { OA.renameOffset(s, id, 'EOP right'); OA.setOffsetRange(s, id, { from: 100, to: 900 }); OA.setOffsetOn(s, id, false); });
  const k = Object.keys(p.state.offsetAlignments[0]);
  ok(k.includes('from') && k.includes('to') && p.state.offsetAlignments[0].on === false, 'range and switch written when used');
  p.change('clear', (s) => { OA.setOffsetRange(s, id, { from: null, to: null }); OA.setOffsetOn(s, id, true); OA.setVt(s, id, []); });
  ok(!('from' in p.state.offsetAlignments[0]) && !('on' in p.state.offsetAlignments[0]) && !('vt' in p.state.offsetAlignments[0]), 'cleared keys are gone, not null');
  // the parent
  ok(OA.offsetsOf(p.state, 'a1').length === 1 && OA.offsetsOf(p.state, 'zz').length === 0, 'offsetsOf');
  const n1 = p.undoStack.length;
  p.change('delete parent', (s) => { OA.removeOffsetsOf(s, 'a1'); s.alignments = s.alignments.filter((a) => a.id !== 'a1'); });
  ok(p.undoStack.length === n1 + 1 && !p.state.offsetAlignments && !('offsetAlignments' in p.toJSON()), 'deleting the parent with its offset alignments is one undo step and writes no key');
  p.undo();
  ok(p.state.alignments.length === 1 && p.state.offsetAlignments?.length === 1, 'undo brings both back');
  const orphan = Project.fromJSON({ ...JSON.parse(JSON.stringify(p.toJSON())), alignments: [] }).project;
  ok(orphan.offsetAlignments().length === 1 && !orphan.offsetAlignments()[0].oa.ok && orphan.offsetAlignments()[0].oa.errors.length, 'an offset alignment whose parent is missing says so and draws nothing');
  ok(OA.addOffset(base().state, 'nope', () => 'x') === null, 'no such parent: not added');
}

section('Spiral parent');
{
  const sp = buildAlignment({ pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 400, ls: 120 }, { x: 1000, y: 800, r: 0 }] });
  const o = OA.buildOffsetAlignment(mk([{ sta: 0, off: 10 }]), sp, null);
  ok(o.ok, 'builds on a spiral parent', o.errors);
  // by hand: a constant offset d from a curve of curvature k(s) is longer by d * (total turn) (right of a left turn: +d x turn)
  const turn = Math.PI / 2;
  ok(near(o.length, sp.length + 10 * turn, 1e-6), 'length = parent length + offset x total turn (a left turn, offset to the right)', [o.length, sp.length + 10 * turn]);
  const q = o.atParentStation(sp.start + 150), P = sp.pointAt(sp.start + 150), back = o.stationOffsetAt(q.x, q.y);
  ok(near(Math.hypot(q.x - P.x, q.y - P.y), 10, 1e-9) && near(back.parentOff, 10, 1e-6), 'a point on the spiral is 10 from the parent', back);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
