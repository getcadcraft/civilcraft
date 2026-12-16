#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-pulley.mjs — MW.774: the Printed hardware pulley (pulley.js, pulley-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * One watertight body, the V groove's angle, top width and depth and a 4 mm rope groove measured on the mesh, the 22 x 7 bearing pocket and its lip,
 * volumes against the closed forms (64-bit), bore / D / hex / hub / set screw / collars, the refusals in words, the file version and round trip.
 * MW.35: the toothed pulley for a timing belt: groove count, outside and pitch diameter, groove depth on the mesh, volume against the closed form,
 * the refusals, the belt length, a parameter, suppress, the file.
 *   node tools/partcraft-test/test-pulley.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), H = await import(DEV + 'hardware.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const mk = (props = {}, res = 64) => { const part = P.newPart('P'); part.resolution = res; const f = P.addFeature(part, 'hardware', { kind: 'pulley', ...props }); return { part, f }; };
const run = (props, res) => { const { part, f } = mk(props, res); const r = K.regenerate(part, M); return { part, f, r, x: r.results.get(f.id), mesh: r.mesh }; };
const volume = (m) => { let v = 0; const I = m.indices, p = m.positions; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; } return v; };
/** Every edge used by exactly two triangles (vertices welded by place), and the number of connected shells. */
const solidity = (m) => {
  const I = m.indices, p = m.positions, ids = new Map(), at = (i) => { const k = [p[3 * i], p[3 * i + 1], p[3 * i + 2]].map((v) => v.toFixed(5)).join(); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const edges = new Map(), par = [];
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const tri = [];
  for (let i = 0; i < I.length; i += 3) { const t = [at(I[i]), at(I[i + 1]), at(I[i + 2])]; if (new Set(t).size < 3) continue; tri.push(t); }
  for (let i = 0; i < ids.size; i++) par[i] = i;
  for (const t of tri) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; par[find(a)] = find(b); const e = Math.min(a, b) + ' ' + Math.max(a, b); edges.set(e, (edges.get(e) || 0) + 1); }
  return { open: [...edges.values()].filter((n) => n !== 2).length, shells: new Set(tri.map((t) => find(t[0]))).size };
};
/** The part stands on the top plane: the axis is world y. [radius, height] of every vertex. */
const rz = (m) => { const out = []; for (let i = 0; i < m.positions.length; i += 3) out.push([Math.hypot(m.positions[i], m.positions[i + 2]), m.positions[i + 1]]); return out; };
const atR = (pts, r, tol = 1e-3) => [...new Set(pts.filter((p) => near(p[0], r, tol)).map((p) => +p[1].toFixed(4)))].sort((a, b) => a - b);
const watertight = (s, what) => { if (!s.mesh) return ok(false, what + ': ' + s.x.message); const q = solidity(s.mesh); ok(s.x.status === 'ok' && q.open === 0 && q.shells === 1, `${what}: one watertight body (${s.x.status}${s.x.message ? ' ' + s.x.message : ''}, ${q.open} open edges, ${q.shells} shell)`); };
const volumeOk = (s, what) => { if (!s.mesh) return ok(false, what + ': no mesh'); const want = H.pulleyFacts(s.f).volume, got = volume(s.mesh); ok(near(got / want, 1, 0.006), `${what}: volume ${got.toFixed(2)} vs closed form ${want.toFixed(2)}`); };

console.log('\n== default V pulley');
{
  const s = run({});
  ok(s.f.od === 40 && s.f.width === 10 && s.f.groove === 'v' && s.f.vAngle === 40 && s.f.op === 'new', 'defaults');
  watertight(s, 'default'); volumeOk(s, 'default');
  const pts = rz(s.mesh), top = atR(pts, 20), bot = atR(pts, 14);
  ok(top.includes(2) && top.includes(8), 'rim: groove 6 wide, from 2 to 8: ' + top);
  ok(bot.length === 2, 'groove bottom at radius 14 (depth 6): ' + bot);
  const flat = bot[1] - bot[0], angle = 2 * Math.atan((6 - flat) / 2 / 6) * 180 / Math.PI;
  ok(near(angle, 40, 0.01), `included angle measured ${angle.toFixed(3)} = 40`);
  ok(near(Math.max(...pts.map((p) => p[1])), 18, 1e-4), 'height 10 + hub 8');
}
console.log('== round groove for a 4 mm rope');
{
  const s = run({ groove: 'round', ropeD: 4 });
  watertight(s, 'round'); volumeOk(s, 'round');
  const rim = atR(rz(s.mesh), 20);
  ok(rim.includes(3) && rim.includes(7), 'groove 4 mm across at the rim (3 to 7): ' + rim);
  ok(Math.min(...rz(s.mesh).filter((p) => near(p[1], 5, 1e-3) && p[0] > 8.5).map((p) => p[0])) - 14 < 1e-3, 'bottom at radius 14, mid width');
  const half = run({ groove: 'round', ropeD: 4, grooveDepth: 2 }); watertight(half, 'round, depth = half the rope'); volumeOk(half, 'round, half depth');
}
console.log('== bearing seat 22 x 7');
{
  const s = run({ centre: 'bearing' });
  watertight(s, 'seat'); volumeOk(s, 'seat');
  const pts = rz(s.mesh), seat = atR(pts, 11), lip = atR(pts, 9.5);
  ok(seat.join() === '3,10', 'a 22 mm pocket 7 deep from the top: ' + seat);
  ok(lip.join() === '0,3', 'stop lip 3 thick, hole 19: ' + lip);
  ok(near(Math.max(...pts.map((p) => p[1])), 10, 1e-4), 'no hub on a bearing pulley');
}
console.log('== bores, hub, set screw, collars');
{
  for (const shaft of ['d', 'hex']) { const s = run({ shaft }); watertight(s, shaft + ' bore'); volumeOk(s, shaft + ' bore'); }
  const nohub = run({ hubLen: 0 }); watertight(nohub, 'no hub'); volumeOk(nohub, 'no hub');
  const set = run({ setScrew: 'tap', shaft: 'd' }); watertight(set, 'set screw M3 in the hub');
  ok(volume(set.mesh) < volume(run({ shaft: 'd' }).mesh) - 5, 'the set screw hole removes material');
  for (const collar of ['one', 'both']) {
    const s = run({ collar }); watertight(s, 'collar ' + collar); volumeOk(s, 'collar ' + collar);
    const b = run({ collar, centre: 'bearing', collarD: 26 }); watertight(b, 'collar ' + collar + ' with seat'); volumeOk(b, 'collar with seat');
  }
  ok(near(H.pulleyFacts(mk({ collar: 'both' }).f).height, 1 + 10 + 8, 1e-12), 'collars under and hub above: 19 high');
}
console.log('== refusals');
{
  const bad = (props, re, why) => { const s = run(props); ok(s.x.status === 'error' && re.test(s.x.message), `${why}: ${s.x.message || s.x.status}`); };
  bad({ od: 30, grooveDepth: 20, bore: 8 }, /20 mm deep in a 30 mm pulley.*needs 1\.2 mm/, 'groove 20 deep in 30 mm, bore 8');
  bad({ centre: 'bearing', grooveDepth: 8 }, /over the bearing seat/, 'groove into the seat');
  bad({ vTop: 9 }, /groove is 9 mm wide/, 'groove wider than the pulley');
  bad({ groove: 'round', ropeD: 12 }, /groove is 12 mm wide/, 'rope wider than the pulley');
  bad({ vTop: 3, grooveDepth: 6 }, /cross before the bottom/, 'V bottom crossing over');
  bad({ groove: 'round', grooveDepth: 1 }, /half the rope/, 'shallow rope groove');
  bad({ vAngle: 160 }, /10 to 150/, 'angle');
  bad({ centre: 'bearing', seatW: 9.5 }, /stop lip/, 'no lip left');
  bad({ centre: 'bearing', lipW: 11 }, /closes the hole/, 'lip to the middle');
  bad({ hubOd: 10 }, /hub is too thin/, 'thin hub');
  bad({ setScrew: 'tap', hubLen: 0 }, /needs a hub/, 'set screw without a hub');
  bad({ setScrew: 'tap', setH: 9 }, /from 1\.25 to 6\.75/, 'set screw above the hub');
  bad({ collar: 'one', collarD: 12 }, /hub covers|too small/, 'collar under the hub');
  bad({ collar: 'one', centre: 'bearing' }, /at least 24\.4/, 'collar too small for the seat');
}
console.log('== MW.35 toothed pulley for a timing belt');
{
  const PD = 20 * 2 / Math.PI;
  const T = (props = {}, res = 64) => run({ groove: 'teeth', grooveDepth: 0.8, bore: 5, flat: 4.5, hubOd: 10, ...props }, res);
  /** Angles (about the axis, world y) of the vertices at radius r, one per groove. */
  const anglesAt = (m, r, tol = 2e-4) => { const a = []; for (let i = 0; i < m.positions.length; i += 3) { const x = m.positions[i], z = m.positions[i + 2]; if (near(Math.hypot(x, z), r, tol)) a.push(Math.atan2(z, x)); } return [...new Set(a.map((v) => ((v + 2 * Math.PI) % (2 * Math.PI)).toFixed(3)).map((v) => (v === (2 * Math.PI).toFixed(3) ? '0.000' : v)))]; };
  const maxR = (m) => Math.max(...rz(m).filter((p) => p[1] < 1e-3).map((p) => p[0]));
  for (const toothForm of ['round', 'flat']) {
    const s = T({ toothForm });
    watertight(s, toothForm + ' teeth'); volumeOk(s, toothForm + ' teeth');
    const g = H.pulleyFacts(s.f);
    ok(near(g.teethGroove.pitchD, 12.732395447, 1e-8) && near(g.od, PD - 0.5, 1e-12), `${toothForm}: pitch diameter ${g.teethGroove.pitchD.toFixed(3)}, outside ${g.od.toFixed(3)}`);
    ok(near(2 * maxR(s.mesh), PD - 0.5, 2e-5), `${toothForm}: outside diameter on the mesh ${(2 * maxR(s.mesh)).toFixed(4)}`);
    ok(anglesAt(s.mesh, g.od / 2 - 0.9).length === 20, `${toothForm}: 20 groove floors 0.9 (0.8 + fit 0.1) under the outside: ${anglesAt(s.mesh, g.od / 2 - 0.9).length}`);
    ok(Math.min(...rz(s.mesh).filter((p) => p[1] < 1e-3 && p[0] > 4.6).map((p) => p[0])) > g.od / 2 - 0.9 - 1e-4, `${toothForm}: nothing of the rim goes deeper`);
    // the depth is the typed depth plus the fit
    const deep = T({ toothForm, toothFit: 0.2 }), gd = H.pulleyFacts(deep.f);
    ok(anglesAt(deep.mesh, gd.od / 2 - 1.0).length === 20, `${toothForm}: fit 0.2 makes the groove 1.0 deep`);
  }
  // shallower than the radius: the arc meets the rim below its widest
  { const s = T({ toothR: 1, grooveDepth: 0.4, toothFit: 0, beltPitch: 3 }); watertight(s, 'shallow round groove'); volumeOk(s, 'shallow round groove');
    ok(anglesAt(s.mesh, H.pulleyFacts(s.f).od / 2 - 0.4).length === 20, 'shallow round groove: 20 floors at 0.4'); }
  // parallel sides: area of one groove = the circle above the floor between u = -a and a
  { const s = T({ toothForm: 'flat', toothAngle: 0, grooveBottomW: 0.8, toothFit: 0.1 }, 720), R = (PD - 0.5) / 2, a = 0.5, h = 0.9;
    const groove = a * Math.sqrt(R * R - a * a) + R * R * Math.asin(a / R) - 2 * a * (R - h);
    const want = (Math.PI * R * R - 20 * groove) * 10 + Math.PI * 25 * 8 - (Math.PI * 2.6 ** 2 - 0) * 18;
    ok(near(volume(s.mesh) / want, 1, 1e-3), `parallel sides: volume ${volume(s.mesh).toFixed(3)} vs closed form ${want.toFixed(3)}`);
    ok(near(H.pulleyFacts(s.f).volume, want, 1e-9), 'the panel\'s volume is that closed form'); }
  // counts, collars as flanges, D bore, set screw, bearing seat
  for (const [n, props] of [[10, { bore: 2, flat: 1.8, hubLen: 0, wall: 0.8 }], [200, {}]]) { const t0 = Date.now(), s = T({ beltTeeth: n, ...props }); watertight(s, n + ' teeth'); volumeOk(s, n + ' teeth'); console.log(`    ${n} teeth: ${Date.now() - t0} ms, ${s.mesh.indices.length / 3} triangles`); }
  { const t0 = Date.now(), s = T({ beltTeeth: 200 }, 720); ok(s.x.status === 'ok', 'Curves 720, 200 teeth builds'); console.log(`    200 teeth at Curves 720: ${Date.now() - t0} ms, ${s.mesh.indices.length / 3} triangles`); }
  { const s = T({ collar: 'both', collarD: 16 }); watertight(s, 'flanges both'); volumeOk(s, 'flanges both');
    ok(near(2 * Math.max(...rz(s.mesh).map((p) => p[0])), 16, 1e-4) && atR(rz(s.mesh), 8).join() === '0,1,11,12', 'flanges 1 thick, 16 across on both faces: ' + atR(rz(s.mesh), 8)); }
  { const s = T({ shaft: 'd', setScrew: 'tap' }); watertight(s, 'D bore and set screw with teeth'); ok(volume(s.mesh) < volume(T({ shaft: 'd' }).mesh) - 3, 'the set screw hole removes material'); }
  { const s = T({ beltTeeth: 60, centre: 'bearing' }); watertight(s, 'teeth on a bearing seat'); volumeOk(s, 'teeth with seat'); }
  // refusals
  const bad = (props, re, why) => { const s = T(props); ok(s.x.status === 'error' && re.test(s.x.message), `${why}: ${s.x.message || s.x.status}`); };
  bad({ beltTeeth: 9 }, /10 to 200 teeth/, '9 teeth');
  bad({ beltTeeth: 201 }, /10 to 200 teeth/, '201 teeth');
  bad({ toothR: 1.2 }, /run into each other.*2\.4|run into each other/, 'round groove wider than the pitch');
  bad({ toothForm: 'flat', grooveBottomW: 2.5 }, /run into each other/, 'flat groove wider than the pitch');
  bad({ toothForm: 'flat', grooveBottomW: 40 }, /run into each other/, 'flat groove wider than the pulley');
  bad({ bore: 8, flat: 7, grooveDepth: 1.5 }, /over the shaft hole/, 'groove too deep for the bore');
  bad({ centre: 'bearing' }, /over the bearing seat/, 'groove into the seat');
  bad({ pitchOffset: 7 }, /pitch diameter is/, 'outside diameter below 0');
  bad({ collar: 'both', collarD: 12 }, /at least 13\.3 mm/, 'flanges not wider than the wheel');
  bad({ toothForm: 'flat', toothAngle: 70 }, /0 to 60/, 'angle');
  bad({ hubOd: 14 }, /wider than the pulley/, 'hub wider than the wheel');
  // belt length against the closed form
  { const s = T({ mateTeeth: 40, centreDist: 60 }), B = H.beltFacts(s.f), r1 = 20 / Math.PI, r2 = 40 / Math.PI;
    const L = (C) => 2 * Math.sqrt(C * C - (r2 - r1) ** 2) + Math.PI * (r1 + r2) + 2 * (r2 - r1) * Math.asin((r2 - r1) / C);
    ok(near(B.length, L(60), 1e-10) && near(B.length, 180.676, 1e-3), `belt length ${B.length.toFixed(4)}`);
    ok(B.beltTeeth === 90 && near(L(B.centre), 180, 1e-9), `nearest belt ${B.beltTeeth} teeth at ${B.centre.toFixed(4)} mm`);
    ok(H.beltFacts({ ...s.f, centreDist: 10 }).why === 'close' && H.beltFacts({ ...s.f, mateTeeth: 5 }).why === 'mate' && H.beltFacts({ ...s.f, mateTeeth: 0 }) === null, 'too close, bad second pulley, none');
    ok(s.x.status === 'ok', 'the second pulley does not change whether the solid builds'); }
  // a parameter drives the tooth count; suppress
  { const { part, f } = mk({ groove: 'teeth', grooveDepth: 0.8, bore: 5, flat: 4.5, hubOd: 10 });
    const PP = await import(DEV + 'params-part.js');
    ok(!!PP.PARAM_FIELDS.hardware.beltTeeth && PP.fieldInUse(f, 'beltTeeth') && !PP.fieldInUse(f, 'od') && !PP.fieldInUse(f, 'vTop'), 'parameter fields: teeth in use, typed diameter and V sizes not');
    part.params = { vars: [{ name: 'n', expr: '32' }], links: [{ target: f.id + '.beltTeeth', expr: 'n' }] };
    const applied = PP.applyPartParams(part);
    ok(applied.ok && f.beltTeeth === 32 && K.regenerate(part, M).results.get(f.id).status === 'ok', 'a parameter drives the tooth count: ' + f.beltTeeth);
    part.params.vars[0].expr = '24'; PP.applyPartParams(part); ok(f.beltTeeth === 24, 'and follows the variable');
    f.suppressed = true; ok(!K.regenerate(part, M).mesh?.indices?.length, 'suppressed: no solid'); f.suppressed = false;
    ok(K.regenerate(part, M).mesh.indices.length > 0, 'unsuppressed'); }
  // the file
  { const { part } = mk({ groove: 'teeth', toothForm: 'flat', beltTeeth: 36, mateTeeth: 18, grooveDepth: 0.8 });
    const text = P.toJSON(part), j = JSON.parse(text), back = P.readPart(text).features[0];
    ok(H.usesPulleyTeeth(part) && j.version === 108 && P.VERSION >= 108, 'saved as version ' + j.version);   // other rows move VERSION on
    ok(back.groove === 'teeth' && back.toothForm === 'flat' && back.beltTeeth === 36 && back.mateTeeth === 18 && back.beltPitch === 2, 'round trip');
    const v = P.fileVersion(mk({}).part); ok(v === 104, 'a V pulley is still version ' + v);
    const tamper = (k, val) => { const t = JSON.parse(text); t.features[0][k] = val; try { return { part: P.readPart(JSON.stringify(t)) }; } catch (e) { return { err: e.message }; } };
    for (const [k, val] of [['toothForm', 'square'], ['beltPitch', -2]]) { const r = tamper(k, val); ok(/pulley settings are bad/.test(r.err || ''), `tampered ${k}: ${r.err}`); }
    const few = tamper('beltTeeth', 3); const x = few.part && [...K.regenerate(few.part, M).results.values()][0];
    ok(x && x.status === 'error' && /10 to 200 teeth/.test(x.message), 'tampered 3 teeth: ' + (x ? x.message : few.err));
    // an old pulley without the new fields reads with the starting values
    const old = JSON.parse(P.toJSON(mk({}).part)); for (const k of ['beltTeeth', 'beltPitch', 'toothForm', 'mateTeeth', 'centreDist', 'toothR', 'toothFit']) delete old.features[0][k];
    ok(P.readPart(JSON.stringify(old)).features[0].groove === 'v', 'a file from before reads'); }
  // switching the groove
  { const g = { ...H.HARDWARE_DEFAULTS.hardware('pulley') }; H.pulleyGrooveSwitch(g, 'teeth');
    ok(g.grooveDepth === 0.8 && g.bore === 5 && g.flat === 4.5 && g.hubOd === 10 && g.collarD === 16, 'choosing Teeth brings small starting sizes');
    H.pulleyGrooveSwitch(g, 'v'); ok(g.grooveDepth === 6 && g.bore === 8 && g.hubOd === 16 && g.collarD === 20, 'and V brings them back');
    const mine = { ...H.HARDWARE_DEFAULTS.hardware('pulley'), bore: 6, flat: 5 }; H.pulleyGrooveSwitch(mine, 'teeth'); ok(mine.bore === 6 && mine.flat === 5, 'typed sizes are kept'); }
}
console.log('== MW.889: belt drive');
{
  const crypto = await import('node:crypto');
  const base = { groove: 'teeth', grooveDepth: 0.8, bore: 5, flat: 4.5, hubOd: 10, mateTeeth: 40, centreDist: 60 };
  const D = (extra = {}, res = 64) => run({ ...base, drive: true, ...extra }, res);
  const man = (mesh) => new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(mesh.positions), triVerts: Uint32Array.from(mesh.indices) }));
  const hash = (m) => crypto.createHash('sha256').update(Buffer.from(new Float32Array(m.positions).buffer)).update(Buffer.from(new Uint32Array(m.indices).buffer)).digest('hex').slice(0, 16);
  const bounds = (q) => { const b = q.boundingBox(); return { min: [...b.min], max: [...b.max] }; };
  const parts = (s) => man(s.mesh).decompose().sort((a, b) => bounds(a).min[0] - bounds(b).min[0]);   // first wheel, belt (its left edge is further left), second wheel by x
  const s = D({ driveFit: 'belt' });
  // 1: three bodies, 90 teeth, 180 mm, 59.66; the second wheel's axis and pitch diameter
  const cx = (b) => (b.min[0] + b.max[0]) / 2, cz = (b) => (b.min[2] + b.max[2]) / 2;   // the axis of a wheel is along y
  const q = solidity(s.mesh); ok(s.x.status === 'ok' && q.open === 0 && q.shells === 3, `drive on: three closed bodies (${s.x.status} ${s.x.message || ''}, ${q.shells} shells, ${q.open} open edges)`);
  const F = H.driveFacts(s.f), r1 = 20 / Math.PI, r2 = 40 / Math.PI, L = (C) => 2 * Math.sqrt(C * C - (r2 - r1) ** 2) + Math.PI * (r1 + r2) + 2 * (r2 - r1) * Math.asin((r2 - r1) / C);
  ok(F.n === 90 && near(F.length, 180, 1e-12) && near(F.centre, 59.66, 5e-3) && near(L(F.centre), 180, 1e-9) && F.toothed, `read-out: ${F.n} teeth, ${F.length} mm, center ${F.centre.toFixed(4)}`);
  const P3 = parts(s);
  const sorted = [...P3].sort((a, b) => a.volume() - b.volume());   // the first wheel is the smallest, the belt then the second wheel
  const [w1, belt, w2] = sorted; const bw1 = bounds(w1), bw2 = bounds(w2);
  ok(near((bw2.min[0] + bw2.max[0]) / 2 - (bw1.min[0] + bw1.max[0]) / 2, F.centre, 1e-3), `the second wheel's axis is ${((bw2.min[0] + bw2.max[0]) / 2 - (bw1.min[0] + bw1.max[0]) / 2).toFixed(4)} from the first`);
  { const T2 = H.pulleyFacts((await import(DEV + 'pulley.js')).matePulley(s.f)).teethGroove, ext = Math.max(bw2.max[0] - cx(bw2), bw2.max[2] - cz(bw2));
    ok(near(T2.pitchD, 25.465, 5e-4) && near(2 * ext, T2.od, 0.06), `the second wheel's pitch diameter reads ${T2.pitchD.toFixed(3)} and its outside ${(2 * ext).toFixed(3)} is ${T2.od.toFixed(3)} on the mesh`); }
  // 2: volume against a hand value (band + teeth), no shared volume, teeth in grooves of both wheels
  const Wb = 10 - 2 * 0.1, B = 1.5, tooth = Math.PI * 0.6 ** 2 / 2 + 1.2 * (0.8 + 0.25 - 0.6), hand = Wb * (B * (180 + Math.PI * B) + 90 * tooth);
  ok(near(belt.volume() / hand, 1, 0.01), `belt volume ${belt.volume().toFixed(2)} vs hand value ${hand.toFixed(2)} (band ${(Wb * B * (180 + Math.PI * B)).toFixed(1)} + 90 teeth of ${tooth.toFixed(4)} mm2)`);
  let shared = 0; for (const [a, b] of [[w1, belt], [w2, belt], [w1, w2]]) shared += M.Manifold.intersection(a, b).volume();
  ok(Math.abs(shared) < 1e-6, `no volume shared between the three bodies: ${shared.toExponential(2)} mm3`);
  const half1 = M.Manifold.intersection(w1.rotate([0, 180 / 20, 0]), belt).volume(), half2 = M.Manifold.intersection(w2.translate([-cx(bw2), 0, 0]).rotate([0, 180 / 40, 0]).translate([cx(bw2), 0, 0]), belt).volume();
  ok(half1 > 0.5 && half2 > 0.5, `teeth sit in the grooves of both wheels: a wheel turned half a tooth cuts into the belt (${half1.toFixed(2)} and ${half2.toFixed(2)} mm3), as it is they do not`);
  // the belt body: 90 teeth counted from its section area
  { const rot = belt.rotate([90, 0, 0]), mid = (bounds(rot).min[2] + bounds(rot).max[2]) / 2, sec = rot.slice(mid), area = sec.area(), n = (area - B * (180 + Math.PI * B)) / tooth;
    ok(near(n, 90, 0.9), `section through the belt: ${n.toFixed(2)} teeth worth of area (${area.toFixed(2)} mm2)`); }
  // flat teeth, a toothed wheel with flanges, a longer belt: still three bodies sharing nothing
  for (const [what, extra] of [['flat grooves', { toothForm: 'flat' }], ['flanges', { collar: 'both', collarD: 16 }], ['flat grooves with flanges', { toothForm: 'flat', collar: 'both', collarD: 16 }], ['20 and 25 teeth at pitch 3', { beltTeeth: 20, mateTeeth: 25, beltPitch: 3, centreDist: 50, toothR: 0.9, grooveDepth: 1.2, bore: 6, flat: 5, hubOd: 12, mateBore: 6 }]]) {
    const t = D({ driveFit: 'belt', ...extra }); const qq = t.mesh && solidity(t.mesh); const pp = t.mesh && man(t.mesh).decompose();
    let sh = 0; if (pp) for (let i = 0; i < pp.length; i++) for (let j = i + 1; j < pp.length; j++) sh += M.Manifold.intersection(pp[i], pp[j]).volume();
    ok(t.x.status === 'ok' && qq.open === 0 && qq.shells === 3 && Math.abs(sh) < 1e-6, `${what}: ${t.x.status} ${t.x.message || ''} ${qq && qq.shells} shells, shared ${sh.toExponential(1)}`);
  }
  // 3: typed center distance with teeth asked: a plain band, and the words; a plain belt of the typed thickness
  { const t = D({ driveFit: 'typed' }), F2 = H.driveFacts(t.f), pp = parts(t), bl = [...pp].sort((a, b) => a.volume() - b.volume())[1];
    ok(t.x.status === 'ok' && solidity(t.mesh).shells === 3 && F2.toothed === false && F2.why === 'typed' && near(F2.length, 180.676, 1e-3) && near(F2.centre, 60, 1e-12), 'typed 60 with teeth asked: a plain band, ' + F2.why + ', ' + F2.length.toFixed(3) + ' mm');
    ok(near(bl.volume() / (Wb * B * (F2.length + Math.PI * B)), 1, 0.004), `the plain band: ${bl.volume().toFixed(2)} mm3 for ${F2.length.toFixed(2)} mm long, ${B} thick, ${Wb} wide`);
    const pl = D({ driveFit: 'typed', beltForm: 'plain', beltT: 2 }), bp = [...parts(pl)].sort((a, b) => a.volume() - b.volume())[1], Fp = H.driveFacts(pl.f);
    ok(pl.x.status === 'ok' && !Fp.toothed && !Fp.why && near(Fp.length, 180.68, 5e-3) && near(bp.volume() / (Wb * 2 * (Fp.length + Math.PI * 2)), 1, 0.004), `plain belt asked, 2 mm thick: ${Fp.length.toFixed(2)} mm, ${bp.volume().toFixed(2)} mm3`); }
  // 4: refusals in words
  { const bad = (props, re, why) => { const t = D(props); ok(t.x.status === 'error' && re.test(t.x.message), `${why}: ${t.x.message || t.x.status}`); };
    bad({ centreDist: 15, driveFit: 'typed' }, /too close.*at least 21\.5986 mm/, 'center distance 15');
    bad({ mateTeeth: 8 }, /second pulley of 10 to 200 teeth/, 'second tooth count 8');
    bad({ mateTeeth: 201 }, /second pulley of 10 to 200 teeth/, 'second tooth count 201');
    bad({ beltT: 0.5 }, /less than the least wall/, 'belt thinner than the least wall');
    bad({ mateBore: 30 }, /second pulley cannot be made/, 'second bore wider than the wheel');
    bad({ width: 0.15, wall: 0.1 }, /./, 'a very narrow wheel'); }
  // 5: off again: one body, the same mesh as before this row; a part saved before reads unchanged
  { const off = run(base), off2 = run({ ...base, drive: false });
    ok(solidity(off.mesh).shells === 1 && hash(off.mesh) === 'efdfeabf33595fb7' && hash(off2.mesh) === hash(off.mesh), `drive off: one body, mesh hash ${hash(off.mesh)} (same as before this row)`);
    const p = mk(base).part, t0 = P.toJSON(p); ok(JSON.parse(t0).version === 108 && !t0.includes('"drive"'), 'a pulley without the drive is still saved as version 108 and carries no drive key');
    const back = P.readPart(t0).features[0]; ok(back.drive === undefined && hash(K.regenerate(P.readPart(t0), M).mesh) === hash(off.mesh), 'it opens to the same mesh'); }
  // 6: file, parameter on the second tooth count, suppress
  { const { part, f } = mk({ ...base, drive: true, driveFit: 'belt', beltForm: 'plain', beltT: 2, mateBore: 6 });
    const text = P.toJSON(part), j = JSON.parse(text), back = P.readPart(text).features[0];
    ok(H.usesBeltDrive(part) && j.version === 124 && P.VERSION >= 124, 'saved as version ' + j.version + ' (an older reader refuses it as newer)');
    ok(back.drive === true && back.driveFit === 'belt' && back.beltForm === 'plain' && back.beltT === 2 && back.mateBore === 6, 'round trip: drive, fit, belt form, thickness, bore');
    const tamper = (k, val) => { const t = JSON.parse(text); t.features[0][k] = val; try { P.readPart(JSON.stringify(t)); return ''; } catch (e) { return e.message; } };
    ok(/pulley settings are bad/.test(tamper('driveFit', 'x')) && /pulley settings are bad/.test(tamper('beltForm', 'x')) && /pulley settings are bad/.test(tamper('drive', 'yes')), 'tampered drive settings are refused in words');
    const PP = await import(DEV + 'params-part.js');
    ok(!!PP.PARAM_FIELDS.hardware.mateTeeth && !!PP.PARAM_FIELDS.hardware.beltT, 'parameter fields: second tooth count and belt thickness');
    part.params = { vars: [{ name: 'z', expr: '32' }], links: [{ target: f.id + '.mateTeeth', expr: 'z' }] };
    const applied = PP.applyPartParams(part); const r = K.regenerate(part, M);
    ok(applied.ok && f.mateTeeth === 32 && r.results.get(f.id).status === 'ok' && solidity(r.mesh).shells === 3, 'a parameter on the second tooth count rebuilds all three: ' + f.mateTeeth);
    part.params.vars[0].expr = '50'; PP.applyPartParams(part); const r2 = K.regenerate(part, M); ok(f.mateTeeth === 50 && solidity(r2.mesh).shells === 3 && r2.mesh.indices.length !== r.mesh.indices.length, 'and follows the variable: ' + f.mateTeeth);
    f.suppressed = true; ok(!K.regenerate(part, M).mesh?.indices?.length, 'suppressed: nothing'); f.suppressed = false;
    // Curves follows the facet count: a long belt at 16 and at 128
    const lo = D({ driveFit: 'belt' }, 16), hi = D({ driveFit: 'belt' }, 128); ok(lo.x.status === 'ok' && hi.x.status === 'ok' && lo.mesh.indices.length < hi.mesh.indices.length && solidity(lo.mesh).shells === 3, `Curves 16: ${lo.mesh.indices.length / 3} triangles, 128: ${hi.mesh.indices.length / 3}`); }
  // the longest belt at the starting Curves
  { const t0 = Date.now(), t = D({ beltTeeth: 200, mateTeeth: 200, centreDist: 140, driveFit: 'belt', bore: 8, flat: 7, hubOd: 14 }); ok(t.x.status === 'ok' && solidity(t.mesh).shells === 3, `200 and 200 teeth: ${Date.now() - t0} ms, ${t.mesh ? t.mesh.indices.length / 3 : 0} triangles, ${t.x.message || t.x.status}`); }
}
console.log('== file');
{
  const { part, f } = mk({ centre: 'bearing', collar: 'both', collarD: 26 });
  ok(H.usesPulley(part) && P.fileVersion(part) === 104 && P.VERSION >= 104, 'version ' + P.fileVersion(part));
  const back = P.readPart(P.toJSON(part)).features[0];
  ok(back.kind === 'pulley' && back.centre === 'bearing' && back.collar === 'both' && back.seatD === 22 && back.collarD === 26, 'round trip');
  const t = JSON.parse(P.toJSON(part)); t.features[0].groove = 'x';
  let err = ''; try { P.readPart(JSON.stringify(t)); } catch (e) { err = e.message; }
  ok(err !== '', 'a tampered groove choice is refused: ' + err);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
