#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-lipgroove.mjs — MW.148: Lip and groove (lipgroove.js, lipgroove-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * A shelled rounded box: the band by side, volumes against band area x height, the pair's gap (the groove half turned over onto the lip
 * half), taper and chamfer, every refusal, parameters, the rim followed, file version and the 0.13 reader, script round trip, sizes clip.
 *   node tools/partcraft-test/test-lipgroove.mjs [--verbose]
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
const LG = await import(DEV + 'lipgroove.js'), SC = await import(DEV + 'script.js'), CB = await import(DEV + 'clipboard.js');
const PP = await import(DEV + 'params-part.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const msgs = (r) => JSON.stringify([...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message || x.status));
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3]; e.set(a + '>' + b, (e.get(a + '>' + b) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split('>'); if (n !== 1 || e.get(b + '>' + a) !== 1) return false; }
  return I.length > 0;
};
const solid = (mesh) => new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(mesh.positions), triVerts: Uint32Array.from(mesh.indices) }));
const pieces = (mesh) => { const m = solid(mesh); const d = m.decompose(); return d.length; };

const rounded = (L, W, r) => {
  const s = S.newSketch();
  S.addLine(s, [r, 0], [L - r, 0]); S.addArc(s, [L - r, r], [L - r, 0], [L, r]);
  S.addLine(s, [L, r], [L, W - r]); S.addArc(s, [L - r, W - r], [L, W - r], [L - r, W]);
  S.addLine(s, [L - r, W], [r, W]); S.addArc(s, [r, W - r], [r, W], [0, W - r]);
  S.addLine(s, [0, W - r], [0, r]); S.addArc(s, [r, r], [0, r], [r, 0]);
  return s;
};
/** The brief's box: 80 x 50 x 20, corner rounds 4, shelled to 2.4, open at the top. */
const box = (L = 80, W = 50, H = 20) => {
  const part = P.newPart('Case');
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: rounded(L, W, 4) });
  const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: H });
  P.addFeature(part, 'shell', { faces: [{ name: `${ex.id}.end` }], t: 2.4 });
  const r = build(part);
  const rim = r.faces.filter((q) => q.type === 'plane' && q.n && q.n[2] > 0.99).sort((a, b) => b.at[2] - a.at[2])[0];
  return { part, sk, ex, rim: { name: rim.name, at: rim.at.map((v) => +v.toFixed(6)) }, vol: r.stats.volume, r };
};
const add = (b, props = {}) => P.addFeature(b.part, 'lipgroove', { faces: [b.rim], ...props });
const A = (L, W, r) => L * W - (4 - Math.PI) * r * r;
const INNER = A(75.2, 45.2, 1.6);                                  // the opening
const out = (d) => A(75.2 + 2 * d, 45.2 + 2 * d, 1.6 + d);         // the opening taken out by d
/** The widest and narrowest half-length (|x - 40|, on the straight end walls) of the vertices at height z. */
const reach = (mesh, z, from = 34) => {
  const P3 = mesh.positions; let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < P3.length; i += 3) { if (!near(P3[i + 2], z, 2e-3) || Math.abs(P3[i + 1] - 25) > 21.1 || Math.abs(P3[i] - 40) < from) continue; const d = Math.abs(P3[i] - 40); lo = Math.min(lo, d); hi = Math.max(hi, d); }
  return [lo, hi];
};

section('Defaults, registered fields, names');
{
  const b = box();
  ok(okAll(b.r), 'the shelled box builds: ' + msgs(b.r));
  const f = add(b);
  ok(f.name === 'LipGroove1' && f.mode === 'lip' && f.side === 'inner' && f.width === 1.2 && f.height === 1.5 && f.gap === 0.2 && f.taper === 0 && f.chamfer === 0, 'defaults');
  ok(['width', 'height', 'gap', 'taper', 'chamfer'].every((k) => PP.PARAM_FIELDS.lipgroove?.[k]), 'sizes are parameter fields');
  ok(P.dependsOn(f).includes(P.nameFeatures(b.rim.name)[0]), 'depends on the feature that made the rim');
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('lipgroove'), 'not built by the exact kernel: it falls back');
}

section('Acceptance 1: a lip on the inner side');
{
  const b = box(), f = add(b), r = build(b.part), x = r.results.get(f.id);
  ok(okAll(r), 'builds: ' + msgs(r));
  const want = (out(1.2) - INNER) * 1.5, got = r.stats.volume - b.vol;
  ok(near(got / want, 1, 0.005), `added ${got.toFixed(3)} vs band area x 1.5 = ${want.toFixed(3)}`);
  ok(near(x.info.wall, 2.4, 0.005) && x.info.inside === null && near(x.info.outside, 1.2, 0.005), `wall ${x.info.wall}, rim left outside ${x.info.outside}`);
  ok(near(r.stats.bbox.max[2], 21.5, 1e-4), 'the top is at 21.5: ' + r.stats.bbox.max[2]);
  const [lo, hi] = reach(r.mesh, 21.5);
  ok(near(lo, 37.6, 1e-3) && near(hi, 38.8, 1e-3), `lip from ${lo} to ${hi} (inner face 37.6, 1.2 wide)`);
  ok(closed(r.mesh) && pieces(r.mesh) === 1, 'closed, one piece');
  ok(r.faces.some((q) => q.name === `${f.id}.top`) && r.faces.some((q) => q.name?.startsWith(`${f.id}.wall:`)), 'the top and walls are named');
}

section('Acceptance 2 and 3: the groove, and the pair');
{
  const a = box(), lf = add(a), la = build(a.part);
  const b = box(), f = add(b, { mode: 'groove' }), r = build(b.part), x = r.results.get(f.id);
  ok(okAll(r), 'builds: ' + msgs(r));
  ok(near(x.info.width, 1.6, 1e-9) && near(x.info.depth, 1.7, 1e-9) && near(x.info.outside, 1.0, 0.005), `cut ${x.info.width} x ${x.info.depth}, left outside ${x.info.outside}`);
  const want = (out(1.4) - INNER) * 1.7, got = b.vol - r.stats.volume;
  ok(near(got / want, 1, 0.005), `removed ${got.toFixed(3)} vs step area x 1.7 = ${want.toFixed(3)}`);
  const [lo, hi] = reach(r.mesh, 18.3);
  ok(near(lo, 37.6, 1e-3) && near(hi, 39.0, 1e-3), `floor at 18.3 from ${lo} to ${hi}: a step 1.4 into the wall`);
  ok(closed(r.mesh) && pieces(r.mesh) === 1, 'closed, one piece');
  ok(near(x.info.tall, 20, 0.01), 'wall height found under the rim: ' + x.info.tall);
  // the groove half turned over about the x axis and set rim to rim on the lip half
  const bottom = solid(la.mesh), top = solid(r.mesh).rotate([180, 0, 0]).translate([0, 50, 40]);
  const clash = (m) => { const i = bottom.intersect(m); return i.isEmpty() ? 0 : i.volume(); };
  ok(clash(top) < 0.05, 'no interference rim to rim: ' + clash(top));
  ok(clash(top.translate([0.19, 0, 0])) < 0.05 && clash(top.translate([-0.19, 0, 0])) < 0.05, 'moved 0.19 sideways: still clear');
  ok(clash(top.translate([0.23, 0, 0])) + clash(top.translate([-0.23, 0, 0])) > 0.1, 'moved 0.23: it touches (the gap beside the lip is 0.2)');
  ok(clash(top.translate([0, 0, -0.19])) > 30, 'pressed down, the rims meet (the rim is the stop)');
  ok(!!lf, 'pair made');
}

section('Middle and outer sides');
{
  for (const side of ['middle', 'outer']) {
    const a = box(), lf = add(a, { side }), la = build(a.part);
    const b = box(), gf = add(b, { side, mode: 'groove' }), gr = build(b.part);
    ok(okAll(la) && okAll(gr), `${side}: both build ${msgs(la)} ${msgs(gr)}`);
    const li = la.results.get(lf.id).info, gi = gr.results.get(gf.id).info;
    const [lo, hi] = reach(la.mesh, 21.5);
    const wantLo = side === 'middle' ? 38.2 : 38.8;
    ok(near(lo, wantLo, 2e-3) && near(hi, wantLo + 1.2, 2e-3), `${side}: lip from ${lo} to ${hi}`);
    if (side === 'middle') ok(near(li.inside, 0.6, 0.005) && near(li.outside, 0.6, 0.005) && near(gi.inside, 0.4, 0.005), 'middle: 0.6 each side of the lip, 0.4 of the groove');
    else ok(li.outside === null && near(li.inside, 1.2, 0.005) && near(gi.inside, 1.0, 0.005), 'outer: 1.2 left inside the lip, 1.0 inside the groove');
    const [glo, ghi] = reach(gr.mesh, 18.3);
    if (side === 'middle') ok(near(glo, 38.0, 2e-3) && near(ghi, 39.6, 2e-3), `middle: groove floor ${glo} to ${ghi}, 1.6 wide`);
    const bottom = solid(la.mesh), top = solid(gr.mesh).rotate([180, 0, 0]).translate([0, 50, 40]);
    const i = bottom.intersect(top);
    ok((i.isEmpty() ? 0 : i.volume()) < 0.05, `${side}: the pair does not interfere`);
    ok(closed(la.mesh) && closed(gr.mesh) && pieces(gr.mesh) === 1, `${side}: closed`);
  }
}

section('Acceptance 5: taper and chamfer; the rim followed');
{
  const b = box(), f = add(b, { taper: 3, chamfer: 0.3 }), r = build(b.part);
  ok(okAll(r), 'builds: ' + msgs(r));
  const tan = Math.tan(3 * Math.PI / 180);
  const [lo, hi] = reach(r.mesh, 21.5);
  ok(near(lo, 37.6 + 1.5 * tan + 0.3, 2e-3) && near(hi, 38.8 - 1.5 * tan - 0.3, 2e-3), `tip from ${lo} to ${hi}`);
  const [mlo, mhi] = reach(r.mesh, 21.2);
  ok(near(mlo, 37.6 + 1.2 * tan, 2e-3) && near(mhi, 38.8 - 1.2 * tan, 2e-3), `under the chamfer ${mlo} to ${mhi}`);
  ok(closed(r.mesh) && r.faces.some((q) => q.name?.startsWith(`${f.id}.chamfer:`)), 'closed; chamfer faces named');
  const g = box(), gf = add(g, { taper: 3, mode: 'groove' }), gr = build(g.part);
  ok(okAll(gr), 'tapered groove builds: ' + msgs(gr));
  const [, ghi] = reach(gr.mesh, 18.3);
  ok(near(ghi, 39.0 - 1.7 * tan, 2e-3), `the groove's wall side leans the same way: ${ghi} at its floor`);
  const la = box(); add(la, { taper: 3 }); const l = build(la.part);
  const i = solid(l.mesh).intersect(solid(gr.mesh).rotate([180, 0, 0]).translate([0, 50, 40]));
  ok((i.isEmpty() ? 0 : i.volume()) < 0.05, 'tapered pair does not interfere');
  f.taper = 0; f.chamfer = 0;
  b.part.features.find((x) => x.id === b.sk.id).sketch = rounded(100, 50, 4);
  const r2 = build(b.part);
  ok(okAll(r2) && near(r2.stats.bbox.max[0] - r2.stats.bbox.min[0], 100, 1e-3), 'box made 100 long: builds ' + msgs(r2));
  const bare = P.readPart(P.toJSON(b.part)); bare.features.pop();
  const want = (A(97.6, 47.6, 2.8) - A(95.2, 45.2, 1.6)) * 1.5;
  ok(near((r2.stats.volume - build(bare).stats.volume) / want, 1, 0.005), 'the lip follows the longer rim');
}

section('Parameters');
{
  const b = box(), f = add(b);
  b.part.params = { vars: [{ name: 'lw', expr: '0.8' }], links: [{ target: `${f.id}.width`, expr: 'lw' }] };
  PP.applyPartParams(b.part);
  const r = build(b.part);
  ok(f.width === 0.8 && okAll(r) && near((r.stats.volume - b.vol) / ((out(0.8) - INNER) * 1.5), 1, 0.006), 'a parameter drives the width');
}

section('Refusals in words, the part left as it was');
{
  const refuse = (label, props, re) => {
    const b = box(), f = add(b, props), r = build(b.part), x = r.results.get(f.id);
    ok(x.status === 'error' && re.test(x.message), `${label}: ${x.message || x.status}`);
    ok(near(r.stats.volume, b.vol, 1e-6), `${label}: the part is unchanged`);
  };
  refuse('width 3', { width: 3 }, /wall, which is 2\.4 mm/);
  refuse('width 3 groove', { width: 3, mode: 'groove' }, /2\.4/);
  refuse('groove depth 30', { mode: 'groove', height: 30 }, /deeper than the wall is tall: 20/);
  refuse('groove leaves 0.2', { mode: 'groove', width: 2 }, /leave 0\.2 mm.*at least 0\.4/);
  refuse('middle groove leaves too little', { mode: 'groove', side: 'middle', width: 1.4 }, /at least 0\.4/);
  refuse('height 0', { height: 0 }, /above zero/);
  refuse('gap -1', { gap: -1 }, /gap/);
  refuse('taper 11', { taper: 11 }, /taper/i);
  refuse('chamfer as tall as the lip', { chamfer: 1.5 }, /chamfer/i);
  refuse('chamfer leaves no tip', { chamfer: 0.7 }, /no width/);
  refuse('lost rim', { faces: [{ name: 'f1.end', at: [0, 0, 0] }] }, /rim face is gone|flat|ring/);
  // not a ring: a solid face, a face with two openings; not flat
  const p = P.newPart('Two'); const s = S.newSketch(); S.addRect(s, [0, 0], [100, 50]);
  const sk = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); const ex = P.addFeature(p, 'extrude', { sketch: sk.id, depth: 20 });
  const solidTop = P.addFeature(p, 'lipgroove', { faces: [{ name: `${ex.id}.end` }] });
  ok(/Openings in this face: 0/.test(build(p).results.get(solidTop.id).message), 'a face with no opening: ' + build(p).results.get(solidTop.id).message);
  p.features.pop();
  const s2 = S.newSketch(); S.addRect(s2, [10, 10], [40, 40]); S.addRect(s2, [60, 10], [90, 40]);
  const sk2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: s2 }); P.addFeature(p, 'extrude', { sketch: sk2.id, op: 'cut', depth: 10 });
  const two = P.addFeature(p, 'lipgroove', { faces: [{ name: `${ex.id}.end` }] });
  ok(/Openings in this face: 2/.test(build(p).results.get(two.id).message), 'two openings: ' + build(p).results.get(two.id).message);
  const c = box(); const side = c.r.faces.find((q) => q.type !== 'plane' && q.name);
  if (side) { const cf = P.addFeature(c.part, 'lipgroove', { faces: [{ name: side.name, at: side.at }] }); ok(/flat/.test(build(c.part).results.get(cf.id).message), 'a curved face: ' + build(c.part).results.get(cf.id).message); }
  // a tight inside corner: a tongue of wall with a narrow neck reaching into the opening
  const q = P.newPart('Neck'); const o = S.newSketch(); S.addRect(o, [0, 0], [80, 60]);
  const osk = P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: o }); const oex = P.addFeature(q, 'extrude', { sketch: osk.id, depth: 10 });
  const h = S.newSketch(); const pts = [[10, 10], [39.5, 10], [39.5, 20], [35, 20], [35, 25], [45, 25], [45, 20], [40.5, 20], [40.5, 10], [70, 10], [70, 50], [10, 50]];
  for (let i = 0; i < pts.length; i++) S.addLine(h, pts[i], pts[(i + 1) % pts.length]);
  const hsk = P.addFeature(q, 'sketch', { plane: { kind: 'face', feature: oex.id, face: 'end' }, sketch: h }); P.addFeature(q, 'extrude', { sketch: hsk.id, op: 'cut', depth: 8 });
  const nf = P.addFeature(q, 'lipgroove', { faces: [{ name: `${oex.id}.end` }], width: 0.8 });
  const nr = build(q);
  ok(/runs into itself/.test(nr.results.get(nf.id).message || ''), 'a band that closes a narrow neck: ' + (nr.results.get(nf.id).message || nr.results.get(nf.id).status));
  const e = P.newPart('E'); const g = P.addFeature(e, 'lipgroove', {});
  ok(build(e).results.get(g.id).status === 'error', 'no body');
}

section('Save and open, the version, the 0.13 reader, an older part, tampered files');
{
  const b = box();
  const plain = P.toJSON(b.part);
  ok(JSON.parse(plain).version < 13, 'a part without the feature keeps its version: ' + JSON.parse(plain).version);
  const f = add(b, { mode: 'groove', side: 'middle', width: 1, height: 1.1, gap: 0.15, taper: 2, chamfer: 0.1 });
  const txt = P.toJSON(b.part), back = P.readPart(txt), g = back.features.find((x) => x.type === 'lipgroove');
  ok(JSON.parse(txt).version === P.VERSION && P.fileVersion(b.part) === P.VERSION, 'file version ' + JSON.parse(txt).version);
  ok(g && LG.SIZE_KEYS.every((k) => g[k] === f[k]) && g.mode === 'groove' && g.faces[0].name === b.rim.name, 'round trip keeps the fields');
  ok(near(build(back).stats.volume, build(b.part).stats.volume, 1e-6), 'the reopened part builds the same');
  const old = await import(path.join(REPO, 'public_html/assets/apps/partcraft/0.13/part.js'));
  const oldI = await import(path.join(REPO, 'public_html/assets/apps/partcraft/0.13/i18n.js'));
  oldI.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/0.13/lang/en.json'), 'utf8')) });
  let err = ''; try { old.readPart(txt); } catch (e) { err = e.message; }
  ok(/newer/i.test(err), 'the 0.13 reader refuses it: ' + err);
  for (const [k, v] of [['mode', 'x'], ['side', 'x'], ['width', 0], ['height', 'a'], ['gap', -1], ['taper', 11], ['chamfer', -1], ['faces', []], ['faces', [{ name: 'f99.end' }]]]) {
    const o = JSON.parse(txt); o.features.find((x) => x.type === 'lipgroove')[k] = v;
    let e = null; try { P.readPart(JSON.stringify(o)); } catch (x) { e = x.message; }
    ok(e, `tampered ${k} refused: ${e}`);
  }
  const sc = SC.partToScript(b.part).text;
  ok(/\nlipgroove /.test(sc), 'the script writes a lipgroove statement');
  const res = SC.scriptToPart(sc), sp = res.part || res;
  const h = sp.features?.find((x) => x.type === 'lipgroove');
  ok(h && LG.SIZE_KEYS.every((k) => h[k] === f[k]) && h.mode === 'groove' && h.faces[0].name === b.rim.name, 'script round trip: ' + JSON.stringify(res.errors || ''));
}

section('Copy sizes');
{
  const clip = CB.copySizes({ name: 'LipGroove1', side: 'outer', width: 1, height: 2, gap: 0.1, taper: 1, chamfer: 0.2, mode: 'lip' });
  const back = CB.readSizes(JSON.stringify(clip));
  ok(back && JSON.stringify(back.sizes) === JSON.stringify(clip.sizes) && back.from === 'LipGroove1' && !('mode' in back.sizes), 'the sizes go and come back, not the mode');
  ok(CB.readSizes('{"format":"partcraft-clip","version":1,"kind":"lipgroove-sizes","sizes":{"width":-1}}') === null && CB.readSizes('nonsense') === null, 'bad sizes are ignored');
  CB.storeSizes(clip);
  ok(CB.storedSizes()?.sizes.width === 1, 'held in the tab when there is no storage');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
