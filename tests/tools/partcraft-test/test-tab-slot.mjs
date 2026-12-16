#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-tab-slot.mjs — MW.753: Tab and slot (tab-slot.js, tab-slot-mesh.js, tab-slot-export.js) on the mesh kernel, in Node with manifold-3d.
 * Two plates at a right angle: volumes, slot and tab sizes in the two flat drawings, a joint flush with B's edge, a longer plate A,
 * a hole near a slot, corner relief, walls that meet, the refusals, the file and the script round trip.
 *   node tools/partcraft-test/test-tab-slot.mjs [--verbose]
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
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const TS = await import(DEV + 'tab-slot.js'), TE = await import(DEV + 'tab-slot-export.js'), TM = await import(DEV + 'tab-slot-mesh.js'), FD = await import(DEV + 'flat-parts-dxf.js'), SC = await import(DEV + 'script.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M, { checkpoints: false });
const msgs = (r) => JSON.stringify([...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message || x.status));
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const closed = (mesh) => {
  const m = new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(mesh.positions), triVerts: Uint32Array.from(mesh.indices) }));
  return m.status() === 'NoError' && !m.isEmpty();
};
const volume = (mesh) => new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(mesh.positions), triVerts: Uint32Array.from(mesh.indices) })).volume();

/** Plate B: bx by by by 3 on the floor. Plate A: a by 3 wide on top of B at y = ay, h tall. */
const joint = ({ bx = 60, by = 40, a = 60, ay = 10, h = 37, lift = 3 } = {}) => {
  const part = P.newPart('Joint');
  const sb = S.newSketch(); S.addRect(sb, [0, 0], [bx, by]);
  const skb = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sb });
  const b = P.addFeature(part, 'extrude', { sketch: skb.id, depth: 3 });
  const sa = S.newSketch(); S.addRect(sa, [0, ay], [a, ay + 3]);
  const ska = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', n: [0, 0, 1], o: [0, 0, lift] }, sketch: sa });
  const ex = P.addFeature(part, 'extrude', { sketch: ska.id, depth: h });
  return { part, skb, b, ska, a: ex };
};
/** The named face of feature `id` whose outward normal is n (the one furthest along it). */
const faceOf = (r, id, n) => {
  const q = r.faces.filter((x) => x.name.startsWith(id + '.') && x.type === 'plane' && x.n && x.n[0] * n[0] + x.n[1] * n[1] + x.n[2] * n[2] > 0.999)
    .sort((x, y) => (y.at[0] - x.at[0]) * n[0] + (y.at[1] - x.at[1]) * n[1] + (y.at[2] - x.at[2]) * n[2])[0];
  return q ? { name: q.name, at: q.at.map((v) => +v.toFixed(6)) } : null;
};
const addJoint = (j, props = {}, sideN = [0, 1, 0]) => {
  const r = build(j.part);
  const f = P.addFeature(j.part, 'tabslot', { faces: [faceOf(r, j.a.id, sideN), faceOf(r, j.b.id, [0, 0, 1])], ...props });
  return { f, before: r.stats.volume, r: build(j.part) };
};
const size = (r, i) => r.stats.bbox.max[i] - r.stats.bbox.min[i];
/** Closed polylines of a DXF as { w, h, n } (box and corner count). */
const loops = (text) => {
  const L = text.split(/\r?\n/), out = [];
  for (let i = 0; i + 1 < L.length; i += 2) {
    if (L[i].trim() !== '0' || L[i + 1].trim() !== 'LWPOLYLINE') continue;
    const xs = [], ys = [];
    for (let k = i + 2; k + 1 < L.length && L[k].trim() !== '0'; k += 2) { if (L[k].trim() === '10') xs.push(+L[k + 1]); if (L[k].trim() === '20') ys.push(+L[k + 1]); }
    out.push({ w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), n: xs.length, x0: Math.min(...xs), y0: Math.min(...ys) });
  }
  return out;
};
const platesOf = (j, r) => {
  const e = TE.plateEntries(M, j.part, r);
  const info = r.results.get(j.part.features.find((x) => x.type === 'tabslot').id).info, closedPlates = TM.tabSlotPlates(M, r.mesh, info);
  return Object.fromEntries(e.map((x) => { const k = x.name.endsWith('A') ? 'a' : 'b'; return [k, { mesh: closedPlates[k], dxf: FD.flatDxf(x.build) }]; }));
};

section('Defaults and tab places');
{
  const j = joint(); const { f } = addJoint(j);
  ok(f.name === 'TabSlot1' && f.layout === 'count' && f.count === 3 && f.gap === 0.1 && f.length === 0 && f.margin === 5 && f.relief === 0, 'defaults');
  ok([j.a.id, j.b.id].every((id) => P.dependsOn(f).includes(id)), 'depends on both plates');
  const l = TS.tabLayout({ layout: 'count', count: 3, length: 0, margin: 5, gap: 0.1 }, 60);
  ok(near(l.len, 10, 1e-12) && near(l.centers[0], 10, 1e-12) && near(l.centers[1], 30, 1e-12) && near(l.centers[2], 50, 1e-12), 'three tabs of 10 on 60');
  const s = TS.tabLayout({ layout: 'spacing', spacing: 20, length: 0, margin: 5, gap: 0.1 }, 90);
  ok(s.len === 10 && s.centers.length === 4 && near(s.centers[0], 15, 1e-12) && near(s.centers[3], 75, 1e-12), 'spacing 20 on 90');
  ok(TS.tabLayout({ layout: 'count', count: 30, length: 5, margin: 5, gap: 0.1 }, 60).err, 'too many tabs is said');
  ok(TS.tabLayout({ layout: 'count', count: 1, length: 0, margin: 40, gap: 0 }, 60).err, 'margins that leave no room are said');
}

section('Acceptance 1: two 3 mm plates at a right angle, 3 tabs, gap 0.1');
{
  const j = joint(); const { before, r, f } = addJoint(j);
  ok(near(before, 13860, 1e-6), 'the two plates: ' + before);
  ok(okAll(r), 'builds: ' + msgs(r));
  ok(near(r.stats.volume, 13860 - 3 * 10.2 * 3.2 * 3 + 3 * 10 * 3 * 3, 0.01), 'volume ' + r.stats.volume);
  const i = r.results.get(f.id).info;
  ok(i.count === 3 && near(i.len, 10, 1e-5) && near(i.tA, 3, 1e-5) && near(i.tB, 3, 1e-5) && near(i.L, 60, 1e-5), 'facts ' + JSON.stringify([i.count, i.len, i.tA, i.tB, i.L]));
  ok(closed(r.mesh), 'the solid is closed');
  ok(r.faces.some((q) => q.name === f.id + '.tip') && r.faces.some((q) => q.name.startsWith(f.id + '.slot:')), 'tip and slot faces are named');
  const p = platesOf(j, r);
  ok(p.a && p.b && !p.a.dxf.why && !p.b.dxf.why, 'two flat plates: ' + JSON.stringify([p.a?.dxf.why, p.b?.dxf.why]));
  ok(near(volume(p.a.mesh), 60 * 37 * 3 + 270, 0.01) && near(volume(p.b.mesh), 7200 - 3 * 10.2 * 3.2 * 3, 0.01), 'plate volumes ' + volume(p.a.mesh) + ' ' + volume(p.b.mesh));
  const la = loops(p.a.dxf.files[0].text), lb = loops(p.b.dxf.files[0].text);
  ok(la.length === 1 && near(la[0].w, 60, 1e-3) && near(la[0].h, 40, 1e-3) && la[0].n === 16, 'plate A outline with three tabs ' + JSON.stringify(la));
  const holes = lb.filter((q) => q.w < 20);
  ok(lb.length === 4 && holes.length === 3 && holes.every((q) => near(q.w, 10.2, 1e-3) && near(q.h, 3.2, 1e-3)), 'plate B has three 10.2 x 3.2 slots ' + JSON.stringify(lb));
  ok(near(p.a.dxf.thickness, 3, 1e-4) && near(p.b.dxf.thickness, 3, 1e-4), 'thickness 3');
}

section('Acceptance 2: the joint flush with an edge of B');
{
  const j = joint({ ay: 0 }); const { r, f } = addJoint(j);
  ok(okAll(r), 'builds: ' + msgs(r));
  ok(!r.results.get(f.id).warning, 'no warning: ' + r.results.get(f.id).warning);
  const p = platesOf(j, r);
  ok(near(volume(p.b.mesh), 7200 - 3 * 10.2 * 3.1 * 3, 0.01), 'open slots in B ' + volume(p.b.mesh));
  const lb = loops(p.b.dxf.files[0].text);
  ok(lb.length === 1 && lb[0].n === 16, 'B is one outline with three notches ' + JSON.stringify(lb));
  const e = joint(); const x = addJoint(e, { margin: 0 });
  ok(okAll(x.r), 'tabs to the very ends build: ' + msgs(x.r));
}

section('Acceptance 3: plate A longer, the tabs follow');
{
  const j = joint({ bx: 100 }); const { f } = addJoint(j);
  const sk = P.featureById(j.part, j.ska.id);
  for (const p of sk.sketch.entities.filter((e) => e.type === 'point')) if (p.x === 60) p.x = 90;
  for (const c of sk.sketch.constraints || []) if (c.value === 60) c.value = 90;
  const r = build(j.part), i = r.results.get(f.id).info;
  ok(okAll(r) && near(i.L, 90, 1e-4) && near(i.len, 16, 1e-4), 'L ' + i?.L + ' len ' + i?.len + ' ' + msgs(r));
}

section('A hole near a slot, and relief');
{
  const j = joint(); const { r, f } = addJoint(j);
  const hs = S.newSketch(); S.addCircle(hs, [16, 14], 1.5);
  const hsk = P.addFeature(j.part, 'sketch', { plane: { kind: 'face', feature: j.b.id, face: 'end' }, sketch: hs });
  const cut = P.addFeature(j.part, 'extrude', { sketch: hsk.id, op: 'cut', end: 'through' });
  const h = build(j.part);
  ok(okAll(h), 'a hole added beside a slot: ' + msgs(h));
  j.part.features.splice(j.part.features.indexOf(f), 1); j.part.features.push(f);
  const h2 = build(j.part);
  ok(okAll(h2) && closed(h2.mesh), 'the hole first, then the joint: ' + msgs(h2) + ' ' + (h2.results.get(f.id).warning || ''));
  const k = joint(); const x = addJoint(k, { relief: 2 });
  ok(okAll(x.r) && closed(x.r.mesh), 'relief builds: ' + msgs(x.r));
  ok(x.r.stats.volume < r.stats.volume - 5, 'relief takes material out: ' + x.r.stats.volume + ' < ' + r.stats.volume);
  const p = platesOf(k, x.r);
  ok(p.a && p.b && !p.a.dxf.why && !p.b.dxf.why, 'relieved plates are flat: ' + JSON.stringify([p.a?.dxf.why, p.b?.dxf.why]));
  ok(volume(p.a.mesh) < 60 * 37 * 3 + 270 - 1, 'the tab roots are relieved in A ' + volume(p.a.mesh));
}

section('Walls that meet, and spacing');
{
  const j = joint({ a: 60, ay: 0 });
  const sc = S.newSketch(); S.addRect(sc, [0, 3], [3, 40]);
  const skc = P.addFeature(j.part, 'sketch', { plane: { kind: 'fixed', n: [0, 0, 1], o: [0, 0, 3] }, sketch: sc });
  P.addFeature(j.part, 'extrude', { sketch: skc.id, depth: 37 });
  const { r, f } = addJoint(j);
  const i = r.results.get(f.id).info;
  ok(r.results.get(f.id).status === 'ok' && near(i.tA, 3, 1e-4) && near(i.L, 57, 1e-4), 'a corner of two walls, the joint as long as the face picked: ' + msgs(r) + ' ' + i?.L);
  const k = joint(); const x = addJoint(k, { layout: 'spacing', spacing: 16, length: 6 });
  ok(okAll(x.r) && x.r.results.get(x.f.id).info.count === 3, 'spacing: ' + msgs(x.r));
}

section('Refusals');
{
  const gap = joint({ lift: 5 }); const g = addJoint(gap);
  ok(/do not touch: they are 2 mm/.test(g.r.results.get(g.f.id).message), 'plates apart: ' + g.r.results.get(g.f.id).message);
  const j = joint(); const r0 = build(j.part);
  const sw = P.addFeature(j.part, 'tabslot', { faces: [faceOf(r0, j.b.id, [0, 0, 1]), faceOf(r0, j.a.id, [0, 1, 0])] });
  const rs = build(j.part);
  ok(rs.results.get(sw.id).status === 'error', 'picked the wrong way round: ' + rs.results.get(sw.id).message);
  const k = joint(); const r1 = build(k.part);
  const same = P.addFeature(k.part, 'tabslot', { faces: [faceOf(r1, k.a.id, [0, 1, 0]), faceOf(r1, k.a.id, [0, 1, 0])] });
  ok(/two different faces/.test(build(k.part).results.get(same.id).message), 'the same face twice');
  const m = joint(); const many = addJoint(m, { count: 100 });
  ok(/do not fit/.test(many.r.results.get(many.f.id).message), 'too many tabs: ' + many.r.results.get(many.f.id).message);
  ok(near(many.r.stats.volume, 13860, 1e-6), 'a failed step leaves the part as it was');
}

section('The opposite hand of the part');
{
  const j = joint({ ay: 8 }); addJoint(j); j.part.mirrored = true;
  const r = build(j.part), e = TE.plateEntries(M, j.part, r);
  ok(okAll(r) && e.length === 2 && e.every((x) => !FD.flatDxf(x.build).why), 'mirrored: both plates still come out flat (' + e.length + ')');
  const b = loops(FD.flatDxf(e[1].build).files[0].text).filter((q) => q.w < 20);
  ok(b.length === 3 && b.every((q) => near(q.w, 10.2, 1e-3) && near(q.h, 3.2, 1e-3)), 'mirrored: three slots ' + JSON.stringify(b));
}

section('The file and the script');
{
  const j = joint(); const { f, r } = addJoint(j, { relief: 1.5, count: 2 });
  const txt = P.toJSON(j.part);
  ok(P.fileVersion(j.part) === 100 && JSON.parse(txt).version === 100 && P.VERSION >= 100, 'file version ' + JSON.parse(txt).version);
  const p2 = P.readPart(txt);
  const h = p2.features.find((x) => x.type === 'tabslot');
  ok(h && h.count === 2 && h.relief === 1.5 && h.faces.length === 2, 'reopened: the same step');
  ok(near(build(p2).stats.volume, r.stats.volume, 1e-6), 'reopened: the same solid');
  const sc = SC.partToScript(j.part).text;
  ok(/\ntabslot /.test(sc), 'the script writes a tabslot statement');
  const res = SC.scriptToPart(sc), sp = res.part || res;
  const g = sp.features.find((x) => x.type === 'tabslot');
  ok(g && g.count === 2 && g.relief === 1.5 && g.faces[1].name === f.faces[1].name, 'script round trip ' + JSON.stringify(res.errors || ''));
}

section('MW.857 finger joint: two 3 mm plates meeting at a corner, 5 fingers');
/** Faces for a finger joint: a large face of the upright plate (outward n) and one of the flat plate. */
const corner = (j, props = {}, na = [0, 1, 0], nb = [0, 0, 1]) => addJoint2(j, { style: 'finger', count: 5, ...props }, na, nb);
const addJoint2 = (j, props, na, nb) => {
  const r = build(j.part);
  const f = P.addFeature(j.part, 'tabslot', { faces: [faceOf(r, j.a.id, na), faceOf(r, j.b.id, nb)], ...props });
  return { f, before: r.stats.volume, r: build(j.part) };
};
const overlapVolume = (r, id) => {
  const p = TM.tabSlotPlates(M, r.mesh, r.results.get(id).info);
  const man = (m) => new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }));
  return man(p.a).intersect(man(p.b)).volume();
};
const L3 = 13860, cut = (g) => g * (3 * (12 + g / 2 + 12 + g + 12 + g / 2) + 3 * 2 * (12 + g)) + 4 * g * 9;
for (const [label, opts, na, nb] of [
  ['flush, inner faces', { ay: 0 }, [0, 1, 0], [0, 0, 1]],
  ['flush, outer faces', { ay: 0 }, [0, -1, 0], [0, 0, -1]],
  ['overlapped', { ay: 0, lift: 0, h: 40 }, [0, 1, 0], [0, 0, 1]],
  ['the far edge', { ay: 37 }, [0, -1, 0], [0, 0, 1]],
]) {
  const j = joint(opts), x = corner(j, {}, na, nb);
  ok(okAll(x.r), label + ': builds: ' + msgs(x.r));
  if (!okAll(x.r)) continue;
  const i = x.r.results.get(x.f.id).info;
  ok(near(x.before, L3, 1e-6) && i.count === 5 && near(i.len, 12, 1e-6) && near(i.tA, 3, 1e-4) && near(i.tB, 3, 1e-4) && near(i.L, 60, 1e-4), label + ': facts ' + JSON.stringify([i.count, i.len, i.tA, i.tB, i.L]));
  ok(near(x.r.stats.volume, L3 - cut(0.1), 0.01) && closed(x.r.mesh), label + ': only the fit gap is gone: ' + x.r.stats.volume + ' / ' + (L3 - cut(0.1)));
  ok(overlapVolume(x.r, x.f.id) < 1e-6, label + ': the plates do not overlap: ' + overlapVolume(x.r, x.f.id));
  const p = platesOf(j, x.r);
  ok(p.a && p.b && !p.a.dxf.why && !p.b.dxf.why, label + ': two flat plates ' + JSON.stringify([p.a?.dxf.why, p.b?.dxf.why]));
  if (!(p.a && p.b)) continue;
  ok(near(volume(p.a.mesh) + volume(p.b.mesh), x.r.stats.volume, 0.01), label + ': the two plates are the whole solid ' + volume(p.a.mesh) + ' + ' + volume(p.b.mesh));
  const la = loops(p.a.dxf.files[0].text), lb = loops(p.b.dxf.files[0].text);
  ok(la.length === 1 && near(la[0].w, 60, 1e-3) && near(la[0].h, 40, 1e-3) && la[0].n === 12, label + ': plate A, one outline with three fingers ' + JSON.stringify(la));
  ok(lb.length === 1 && near(lb[0].w, 60, 1e-3) && near(lb[0].h, 40, 1e-3) && lb[0].n === 12, label + ': plate B, one outline with two fingers ' + JSON.stringify(lb));
}
{
  const j = joint({ ay: 0 }), x = corner(j, { gap: 0 });
  ok(okAll(x.r) && near(x.r.stats.volume, L3, 1e-3) && near(volume(platesOf(j, x.r).a.mesh), 60 * 37 * 3 + 3 * 12 * 9, 0.01), 'no gap: an exact fit ' + msgs(x.r));
  const k = joint({ ay: 0 }), y = corner(k, { relief: 2 });
  ok(okAll(y.r) && closed(y.r.mesh) && y.r.stats.volume < L3 - cut(0.1) - 1 && overlapVolume(y.r, y.f.id) < 1e-6, 'corner relief: ' + msgs(y.r) + ' ' + y.r.stats.volume);
  const p = platesOf(k, y.r);
  ok(p.a && p.b && !p.a.dxf.why && !p.b.dxf.why && loops(p.a.dxf.files[0].text).length === 1 && loops(p.b.dxf.files[0].text).length === 1, 'relieved plates are flat ' + JSON.stringify([p.a?.dxf.why, p.b?.dxf.why]));
  const w = joint({ ay: 0 }), v = corner(w, { layout: 'spacing', spacing: 9.5 });
  ok(okAll(v.r) && v.r.results.get(v.f.id).info.count === 6 && near(v.r.results.get(v.f.id).info.len, 10, 1e-6), 'by finger width, an even number: ' + msgs(v.r));
  const m = joint({ ay: 0 }); addJoint2(m, { style: 'finger', count: 5 }, [0, 1, 0], [0, 0, 1]); m.part.mirrored = true;
  const rm = build(m.part), e = TE.plateEntries(M, m.part, rm);
  ok(okAll(rm) && e.length === 2 && e.every((q) => !FD.flatDxf(q.build).why && loops(FD.flatDxf(q.build).files[0].text)[0].n === 12), 'mirrored: both plates ' + e.length);
}
{
  const why = (opts, props, na, nb) => { const j = joint(opts), x = corner(j, props, na, nb); const s = x.r.results.get(x.f.id); ok(near(x.r.stats.volume, x.before, 1e-6), 'refused: the part is as it was'); return s.message || ''; };
  let m = why({ ay: 10 }); ok(/middle of plate B/.test(m), 'a T: ' + m);
  m = why({ ay: 1 }); ok(/middle of plate B/.test(m), 'set 1 mm in from the edge: ' + m);
  m = why({ ay: 0, lift: 5 }); ok(/do not meet at a corner/.test(m), 'apart: ' + m);
  m = why({ ay: -1 }); ok(/not flush/.test(m), 'sticking out past the edge: ' + m);
  m = why({ ay: 0, a: 50 }); ok(/50 mm and plate B 60 mm|begin and end together/.test(m), 'one plate shorter: ' + m);
  m = why({ ay: 0 }, { count: 60 }); ok(/too narrow/.test(m), 'too many for the thickness: ' + m);
  m = why({ ay: 0 }, {}, [0, 0, 1], [0, 0, 1]); ok(m.length > 0, 'faces that are not square: ' + m);
}
{
  const j = joint({ ay: 0 }), x = corner(j, { gap: 0.2 });
  const txt = P.toJSON(j.part), v = JSON.parse(txt).version;
  ok(v === 122 && P.VERSION >= 122, 'a finger joint says version ' + v);
  const p2 = P.readPart(txt), h = p2.features.find((q) => q.type === 'tabslot');
  ok(h.style === 'finger' && near(build(p2).stats.volume, x.r.stats.volume, 1e-6), 'reopened: the same solid');
  const res = SC.scriptToPart(SC.partToScript(j.part).text), g = (res.part || res).features.find((q) => q.type === 'tabslot');
  ok(g && g.style === 'finger' && g.count === 5, 'script round trip keeps the style ' + JSON.stringify(res.errors || ''));
  const old = joint(); addJoint(old);
  ok(JSON.parse(P.toJSON(old.part)).version === 100 && !('style' in P.readPart(P.toJSON(old.part)).features.at(-1)), 'a tab and slot file is as before');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
