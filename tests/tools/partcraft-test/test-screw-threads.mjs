#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: run by bin/test-partcraft.mjs
/**
 * test-screw-threads.mjs — threads on round faces and modelled threads (0.5 WL.29; threads.js, kernel.js, brep-thread.js).
 *   - the tables and basic profiles: ISO 68-1 (M10: D1 = 8.376, 60° flanks, crest P/8, root P/4) and ISO 2901 (Tr16×4:
 *     depth 2, 30° flanks, 0.366P flats); sizes found from a face's diameter;
 *   - the helical solid: its cross-section's area = (1/P)∫πr(u)²du (closed form per profile piece), its volume = area × height
 *     (a twist keeps the area), every vertex on the screw surface r = profile(z ∓ Pθ/2π) for both hands;
 *   - fits: a shaft's thread at clearance c lies inside a bore's cutter at c (they never interfere), at c = 0 they coincide;
 *   - parts on the mesh kernel: an M10 boss modelled (removed volume = the closed form to the faceting), the named thread
 *     face, one valid body; cosmetic (no geometry, the callout, the dashed circle at the minor diameter); a partial length
 *     from the free end and Flip; left hand; a Tr16×4 shaft found by size; a modelled M8 tapped hole through a plate
 *     (removed = the bolt's area × the plate) and its linear pattern; refusals in words (a flat face, no size fits);
 *   - the file: version 3, round trip, tampered fields refused; the drawing notes (threadNotes);
 *   - the exact kernel (when OpenCascade is here): the same thread is cosmetic and a modelled one says so.
 *   node tools/partcraft-test/test-screw-threads.mjs [--verbose]    (or runScrewThreadTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const OCCT = path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js');

export async function runScrewThreadTests({ ok, section, oc = null, M = null, skip = (m) => console.log('  skip ' + m) }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  const TH = await import(DEV + 'threads.js'), K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const V = await import(DEV + 'vec.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));
  const near = (a, b, t) => Math.abs(a - b) <= t;
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const live = [], T = (m) => { live.push(m); return m; };
  const free = () => { for (const m of live.splice(0)) try { m.delete(); } catch { /* gone */ } };
  /** ∫₀ᴾ π r(u)² du / P for a piecewise-linear profile: π w (r0² + r0 r1 + r1²)/3 per piece. */
  const exactArea = (c) => { let a = 0; for (let k = 1; k < c.length; k++) { const w = c[k][0] - c[k - 1][0], r0 = c[k - 1][1], r1 = c[k][1]; a += Math.PI * w * (r0 * r0 + r0 * r1 + r1 * r1) / 3; } return a / c[c.length - 1][0]; };
  const polyArea = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; a += x0 * y1 - x1 * y0; } return a / 2; };

  section('threads: ISO and trapezoidal profiles, sizes (0.5 WL.29)');
  {
    const g = TH.threadDims('iso', 'M10');
    ok(near(g.d1, 10 - 1.082532 * 1.5, 1e-5) && near(g.d2, 10 - 0.649519 * 1.5, 1e-6) && g.p === 1.5, 'M10×1.5: D1 = D − 1.0825P = 8.376, D2 = D − 0.6495P (ISO 68-1)');
    const c = TH.profileCorners('iso', 'M10');
    const w = c.slice(1).map((q, k) => q[0] - c[k][0]);
    ok(near(w[0], 1.5 / 8, 1e-12) && near(w[2], 1.5 / 4, 1e-12) && near(w[1], w[3], 1e-12) && near(c[4][0], 1.5, 1e-12), 'ISO basic profile: crest P/8 at the major diameter, root P/4 at the minor, two equal flanks, one pitch');
    const half = Math.atan2(w[1], c[0][1] - c[2][1]) * 180 / Math.PI;
    ok(near(half, 30, 1e-9), `ISO flanks lean 30° from radial (60° thread): ${half.toFixed(9)}°`);
    const tr = TH.threadDims('tr', 'Tr16x4'), ct = TH.profileCorners('tr', 'Tr16x4');
    const wt = ct.slice(1).map((q, k) => q[0] - ct[k][0]);
    ok(tr.d === 16 && tr.p === 4 && near(tr.d1, 12, 1e-12) && near(wt[0], 0.366025 * 4, 1e-5) && near(wt[2], wt[0], 1e-12) && near(Math.atan2(wt[1], 2) * 180 / Math.PI, 15, 1e-9), 'Tr16×4: depth P/2, crest and root 0.366P, flanks 15° (30° thread) (ISO 2901)');
    ok(TH.sizeLabel('tr', 'Tr8x1_5') === 'Tr8×1.5' && TH.sizeLabel('iso', 'M10') === 'M10', 'sizes are written M10, Tr8×1.5');
    ok(TH.sizeFor('iso', 10, true) === 'M10' && TH.sizeFor('iso', 8.5, false) === 'M10' && TH.sizeFor('iso', 6.8, false) === 'M8' && TH.sizeFor('tr', 16, true) === 'Tr16x4' && TH.sizeFor('iso', 0.5, true) === null,
      'sizes found from a face: a Ø10 shaft = M10, a Ø8.5 bore (the tap drill) = M10, Ø6.8 = M8, a Ø16 shaft = Tr16×4, Ø0.5 = none');
    ok(TH.profileAt(c, 0.05) === 5 && near(TH.profileAt(c, 1.5 * 0.6), g.d1 / 2, 1e-12) && TH.profileAt(c, 1.5 + 0.05) === 5 && TH.profileAt(c, -1.45) === 5, 'the profile repeats every pitch, both ways');
    const sh = TH.profileCorners('iso', 'M10', -0.1);
    ok(near(sh[0][1], 4.9, 1e-12) && near(sh[2][1], g.d1 / 2 - 0.1, 1e-12), 'a clearance moves the whole profile radially');
  }

  section('threads: the helical solid');
  {
    for (const [form, size, hand] of [['iso', 'M10', 'right'], ['iso', 'M10', 'left'], ['tr', 'Tr16x4', 'right']]) {
      const c = TH.profileCorners(form, size);
      const poly = TH.boltSection(c, { hand, segments: 360 });
      const A = exactArea(c), a = polyArea(poly);
      ok(a > 0 && rel(a, A, 2e-4), `${size} ${hand}: the cross-section is CCW, area ${a.toFixed(5)} = (1/P)∫πr²du ${A.toFixed(5)} (chords, 360/turn)`);
      const h = 12;
      const m = TH.boltSolid(M, T, c, h, { hand, segments: 360 });
      ok(m.status() === 'NoError' && m.genus() === 0 && rel(m.volume(), a * h, 1e-5), `${size} ${hand}: one valid solid, volume ${m.volume().toFixed(4)} = area × height ${(a * h).toFixed(4)} (a twist keeps the area; 1e-5)`);
      // every vertex on the screw surface: r = profile(u), u = z − Pθ/2π (right) or z + Pθ/2π (left)
      const gm = m.getMesh(), pp = gm.vertProperties, np = gm.numProp, Pp = c[c.length - 1][0], s = hand === 'left' ? 1 : -1;
      let worst = 0;
      for (let i = 0; i < pp.length / np; i++) {
        const x = pp[i * np], y = pp[i * np + 1], z = pp[i * np + 2], r = Math.hypot(x, y);
        if (r < 1e-9) continue;
        worst = Math.max(worst, Math.abs(r - TH.profileAt(c, z + s * Pp * Math.atan2(y, x) / (2 * Math.PI))));
      }
      ok(worst < 2e-5, `${size} ${hand}: every vertex lies on the screw surface (worst ${worst.toExponential(2)} mm, float32)`);
    }
    // fits: a shaft's thread at clearance c inside a bore's cutter at c; at c = 0 they are the same solid
    for (const cl of [0, 0.1, 0.2]) {
      const ext = TH.boltSolid(M, T, TH.profileCorners('iso', 'M8', -cl), 8, { segments: 96 });
      const int = TH.boltSolid(M, T, TH.profileCorners('iso', 'M8', cl), 8, { segments: 96 });
      const clash = T(ext.subtract(int)).volume();
      ok(clash < 1e-6 * ext.volume(), `M8 at clearance ${cl}: the bolt's thread fits inside the nut's (interference ${clash.toExponential(1)} mm³)`);
    }
    const gap = T(TH.boltSolid(M, T, TH.profileCorners('iso', 'M8', 0.1), 8, { segments: 96 }).subtract(TH.boltSolid(M, T, TH.profileCorners('iso', 'M8', -0.1), 8, { segments: 96 }))).volume();
    ok(gap > 0.5, `clearance 0.1 each side leaves a real gap between them (${gap.toFixed(3)} mm³ over 8 mm)`);
    free();
  }

  // a 40 × 40 × 10 block with a Ø10 × 20 boss on its top (Y up)
  const boss = (thread = null, dia = 10) => {
    const part = P.newPart('Boss'); const b = F.blockSketch(40, 40);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const sk = S.newSketch(); S.addCircle(sk, [20, 20], dia / 2);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 20 });
    const r0 = K.regenerate(part, M);
    const cyl = r0.faces.find((f) => f.type === 'cylinder');
    const th = thread ? P.addFeature(part, 'thread', { faces: [{ name: cyl.name, at: cyl.at }], ...thread }) : null;
    return { part, th, r0, cyl };
  };

  section('threads: a modelled M10 boss on the mesh kernel');
  {
    const { part, th, r0, cyl } = boss({ modelled: true, clearance: 0.1 });
    const r = K.regenerate(part, M);
    ok(r.results.get(th.id).status === 'ok' && r.stats.bodies === 1 && r.stats.genus === 0, 'it builds one valid body ' + why(r));
    // removed = the faceted Ø10 cylinder less the bolt's section (clearance 0.1), over 20 mm; the crest moved inside the facets
    const corners = TH.profileCorners('iso', 'M10', -0.1), seg = part.resolution;
    const facetA = 0.5 * seg * 25 * Math.sin(2 * Math.PI / seg);
    const want = 20 * (facetA - exactArea(corners)), got = r0.stats.volume - r.stats.volume;
    ok(rel(got, want, 0.01), `removed ${got.toFixed(2)} mm³ = 20 × (faceted circle − bolt section) ${want.toFixed(2)} (1 %)`);
    const tf = r.faces.filter((f) => f.type === 'thread'), names = r.faces.map((f) => f.name);
    ok(tf.length === 1 && tf[0].name === th.id + '.thread:0' && near(tf[0].r, 4.9, 1e-12) && !names.includes(cyl.name) && names.filter((n) => n.startsWith(th.id + '.tend')).length === 1,
      'one named thread face (crest radius 4.9) and one thread end at the shoulder; no slivers of the old cylinder');
    ok(r.mesh.triFace.every((x) => x >= 0) && r.mesh.edgeSegs, 'every triangle is on a named face, so the view draws the named edges');
    const rec = r.threads.get(th.id);
    ok(rec.modelled && rec.callout === 'M10×1.5 - 6g, thread 20 long (modeled)' && near(rec.list[0].depth, 20, 1e-6), `the callout: "${rec.callout}"`);
    // it starts at the free end: the thread record's origin is at the boss's top (y = 30), its direction down
    ok(near(rec.list[0].o[1], 30, 1e-4) && near(rec.list[0].d[1], -1, 1e-9), 'it starts at the open end (the top of the boss) and runs down');
    ok(TH.threadNotes(r.threads)[0].callout === rec.callout && TH.threadNotes(r.threads)[0].count === 1, 'the drawing gets its note');
  }

  section('threads: cosmetic, partial, flipped, left hand, trapezoidal');
  {
    const c = boss({});
    const r = K.regenerate(c.part, M);
    const rec = r.threads.get(c.th.id);
    ok(r.results.get(c.th.id).status === 'ok' && near(r.stats.volume, c.r0.stats.volume, 1e-9) && !rec.modelled && rec.callout === 'M10×1.5 - 6g, thread 20 long' && near(rec.list[0].r, TH.threadDims('iso', 'M10').d1 / 2, 1e-12),
      'cosmetic (the default): no geometry, "M10×1.5 - 6g, thread 20 long", the dashed circle at the minor diameter');
    const full = c.r0.stats.volume - K.regenerate(boss({ modelled: true, clearance: 0.1 }).part, M).stats.volume;
    const pp = boss({ modelled: true, clearance: 0.1, length: 8 });
    const rp = K.regenerate(pp.part, M);
    const got = pp.r0.stats.volume - rp.stats.volume, tfp = rp.faces.find((f) => f.type === 'thread');
    // 8 of 20 mm, starting one pitch past the free end (the groove there removes air): 8/20 of the full thread's material
    ok(rel(got, full * 8 / 20, 0.02) && tfp.at[1] > 20 + 4, `length 8 from the free end: ${got.toFixed(2)} ≈ 8/20 of ${full.toFixed(2)}, near the top`);
    const pf = boss({ modelled: true, clearance: 0.1, length: 8, flip: true });
    const rf = K.regenerate(pf.part, M), tff = rf.faces.find((f) => f.type === 'thread');
    ok(rf.results.get(pf.th.id).status === 'ok' && tff.at[1] < 20 && rel(pf.r0.stats.volume - rf.stats.volume, got, 0.02), 'Flip: the same 8 mm at the shoulder end');
    const pl = boss({ modelled: true, clearance: 0.1, hand: 'left' });
    const rl = K.regenerate(pl.part, M);
    ok(rl.results.get(pl.th.id).status === 'ok' && rel(pl.r0.stats.volume - rl.stats.volume, full, 1e-4), `left hand (the mirror image): the same material removed as right hand (${(pl.r0.stats.volume - rl.stats.volume).toFixed(3)} vs ${full.toFixed(3)})`);
    const plong = boss({ modelled: true, length: 50 });
    const rlong = K.regenerate(plong.part, M);
    ok(rlong.results.get(plong.th.id).status === 'ok' && /longer than the face/.test(rlong.results.get(plong.th.id).warning || ''), 'a length past the face runs the whole face, and says so');
    const ptr = boss({ form: 'tr', modelled: true, clearance: 0 }, 16);
    const rtr = K.regenerate(ptr.part, M);
    const rect = rtr.threads.get(ptr.th.id);
    ok(rtr.results.get(ptr.th.id).status === 'ok' && rect.callout === 'Tr16×4 - 7e, thread 20 long (modeled)' && rtr.stats.bodies === 1, `a Ø16 shaft gets Tr16×4 by itself: "${rect.callout}"`);
    const corners = TH.profileCorners('tr', 'Tr16x4'), seg = ptr.part.resolution;
    // at clearance 0 the crest (Ø16) sits on the facets, so it moves just inside them: compare with the faceted circle less the section
    const lo = 8 * Math.cos(Math.PI / seg) - 8e-4; corners[0][1] = corners[1][1] = corners[4][1] = lo;
    const facetA = 0.5 * seg * 64 * Math.sin(2 * Math.PI / seg);
    ok(rel(ptr.r0.stats.volume - rtr.stats.volume, 20 * (facetA - exactArea(corners)), 0.01), 'Tr16×4 removes the faceted circle less its section over 20 mm (1 %)');
    const pbig = boss({ size: 'M24', modelled: true });
    const rbig = K.regenerate(pbig.part, M);
    ok(rbig.results.get(pbig.th.id).status === 'ok' && /not M24's Ø24/.test(rbig.results.get(pbig.th.id).warning || ''), 'a size that does not fit the shaft is built and said: ' + (rbig.results.get(pbig.th.id).warning || ''));
    const pnone = boss({}, 0.6);
    const rnone = K.regenerate(pnone.part, M);
    ok(rnone.results.get(pnone.th.id).status === 'error' && /No standard size fits a round face of Ø0.6 mm/.test(rnone.results.get(pnone.th.id).message), 'no size for a Ø0.6 pin: refused in words');
    const pflat = boss({});
    pflat.th.faces = [{ name: pflat.r0.faces.find((f) => f.type === 'plane').name }];
    const rflat = K.regenerate(pflat.part, M);
    ok(rflat.results.get(pflat.th.id).status === 'error' && /round face/.test(rflat.results.get(pflat.th.id).message), 'a flat face is refused: ' + rflat.results.get(pflat.th.id).message);
    const pgone = boss({});
    pgone.th.faces = [{ name: 'f4.side:c99' }];
    ok(/is gone/.test(K.regenerate(pgone.part, M).results.get(pgone.th.id).message), 'a face that is gone is said');
  }

  section('threads: a modelled tapped hole');
  {
    const plate = (hole) => {
      const part = P.newPart('Plate'); const b = F.blockSketch(40, 30);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
      const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
      const sk = S.newSketch(); S.addPoint(sk, 12, 15);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
      const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'tapped', d: 8, size: 'M8', threadDepth: null, through: true, csinkD: 12, csinkAngle: 90, ...hole });
      return { part, h };
    };
    const solid = K.regenerate((() => { const q = plate({}); q.part.features.pop(); q.part.features.pop(); return q.part; })(), M).stats.volume;
    const cos = plate({}), rc = K.regenerate(cos.part, M);
    const seg = cos.part.resolution, drillA = 0.5 * seg * 3.4 * 3.4 * Math.sin(2 * Math.PI / seg);
    ok(rel(solid - rc.stats.volume, 10 * drillA, 1e-6) && rc.threads.get(cos.h.id).callout === 'M8×1.25 - 6H, thread through' && !rc.threads.get(cos.h.id).modelled,
      'cosmetic tapped M8: drilled Ø6.8 only, its callout, and now its thread record on the mesh kernel too');
    const mod = plate({ modelled: true, clearance: 0.1 }), rm = K.regenerate(mod.part, M);
    const A = exactArea(TH.profileCorners('iso', 'M8', 0.1));
    ok(rm.results.get(mod.h.id).status === 'ok' && rm.stats.bodies === 1 && rel(solid - rm.stats.volume, 10 * A, 0.01), `modelled M8 through a 10 mm plate: removed ${(solid - rm.stats.volume).toFixed(2)} = the bolt's section × 10 = ${(10 * A).toFixed(2)} (1 %)`);
    ok(rm.faces.some((f) => f.type === 'thread' && f.name.startsWith(mod.h.id + '.thread:')) && rm.threads.get(mod.h.id).modelled, 'its thread face is named after the hole; no dashed circles for it');
    const blind = plate({ through: false, depth: 8, threadDepth: 5, modelled: true, clearance: 0.1 }), rb = K.regenerate(blind.part, M);
    const drill8 = 8 * drillA;
    ok(rb.results.get(blind.h.id).status === 'ok' && rel(solid - rb.stats.volume, drill8 + 5 * (A - drillA), 0.01), 'blind 8 deep, thread 5: the drill all the way, the thread for 5 mm');
    const pat = plate({ modelled: true, clearance: 0.1 });
    P.addFeature(pat.part, 'lpattern', { seeds: [pat.h.id], dir: { kind: 'world', axis: 'x' }, count: 2, spacing: 16 });
    const rpat = K.regenerate(pat.part, M);
    ok(rel(solid - rpat.stats.volume, 2 * (solid - rm.stats.volume), 0.005) && rpat.faces.filter((f) => f.type === 'thread').length === 2, 'a linear pattern of it copies the thread');
    // the file
    const back = P.readPart(P.toJSON(mod.part)).features.find((f) => f.type === 'hole');
    ok(back.modelled === true && back.clearance === 0.1 && P.fileVersion(mod.part) === 3, 'the modelled hole round-trips (version 3)');
    const plain = P.readPart(P.toJSON(cos.part)).features.find((f) => f.type === 'hole');
    ok(plain.modelled === undefined && plain.clearance === undefined, 'a cosmetic tapped hole writes no new fields');
  }

  section('threads: the file');
  {
    const { part, th } = boss({ form: 'iso', size: 'M10', length: 12, flip: true, modelled: true, clearance: 0.15, hand: 'left' });
    ok(P.fileVersion(part) === 3 && P.dependsOn(th).length === 1, 'a thread makes the file version 3 and depends on its face\'s feature');
    const back = P.readPart(P.toJSON(part)).features.find((f) => f.type === 'thread');
    ok(back.size === 'M10' && back.length === 12 && back.flip && back.modelled && back.clearance === 0.15 && back.hand === 'left' && back.faces[0].name === th.faces[0].name, 'the thread round-trips through the file');
    const bad = (mut) => { const j = JSON.parse(P.toJSON(part)); mut(j.features.find((f) => f.type === 'thread')); try { P.readPart(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    const msgs = [bad((f) => { f.form = 'nptf'; }), bad((f) => { f.size = 'M99'; }), bad((f) => { f.size = 'Tr16x4'; }), bad((f) => { f.length = 0; }), bad((f) => { f.clearance = -1; }), bad((f) => { f.hand = 'up'; }), bad((f) => { f.faces = 'x'; }), bad((f) => { f.faces = [{ name: 'f99.side:c1' }]; })];
    ok(msgs.every(Boolean) && /thread form is bad/.test(msgs[0]) && /thread size/.test(msgs[1]) && /thread length is bad/.test(msgs[3]) && /clearance is bad/.test(msgs[4]) && /hand is bad/.test(msgs[5]),
      'tampered form, size, a size of the other form, length, clearance, hand, faces and a face of a missing feature are refused');
  }

  section('threads: Unified, Whitworth and Acme (0.14 MW.254)');
  {
    // every row: millimetres from exactly 25.4, and the minor diameter re-derived from the family's own formula
    const H55 = 0.5 / Math.tan(27.5 * Math.PI / 180);   // Whitworth's sharp-V height per pitch; the thread keeps 2/3 of it
    ok(Math.abs(2 * H55 / 3 - 0.640327) < 5e-7 && Math.abs((H55 / 6) / (1 / Math.sin(27.5 * Math.PI / 180) - 1) - 0.137329) < 5e-7, 'Whitworth depth 0.640327 P and radius 0.137329 P follow from the 55° triangle truncated by H/6');
    const k = { unc: 1.082532, unf: 1.082532, bsw: 1.280654, acme: 1 };
    let rows = 0, bad = [];
    for (const form of TH.INCH_FORMS.filter((f) => f !== 'g' && !TH.TAPER_FORMS.includes(f))) {   // the pipe sizes are listed in mm: their own sections
      let last = 0;
      for (const [size, inch, tpi] of TH.INCH_THREADS[form].rows) {
        rows++;
        const name = form === 'bsw' ? `${size} BSW` : `${size}-${tpi} ${form.toUpperCase()}`;
        const g = TH.threadDims(form, name);
        const written = size[0] === '#' ? 0.06 + 0.013 * Number(size.slice(1)) : size.split('-').reduce((a, x) => a + x.split('/').map(Number).reduce((n, d) => n / d), 0);
        if (!g || Math.abs(written - inch) > 1e-12 || g.d !== inch * 25.4 || g.p !== 25.4 / tpi || !near(g.d1, (inch - k[form] / tpi) * 25.4, 2e-5) || !(g.d1 > 0 && g.d1 < g.d2 && g.d2 < g.d) || !(g.d > last)) bad.push(name);
        last = g.d;
      }
      ok(TH.INCH_THREADS[form].source && Object.keys(TH.THREAD_TABLES[form]).length === TH.INCH_THREADS[form].rows.length, `${form}: its source named (${TH.INCH_THREADS[form].source}), one size a row`);
    }
    ok(!bad.length, `${rows} inch rows: size as written, mm = inch × 25.4, minor diameter from the formula, in rising order ${bad.join(', ')}`);
    const auto = [['unc', 6.35, true, '1/4-20 UNC'], ['unf', 6.35, true, '1/4-28 UNF'], ['unc', 5.1, false, '1/4-20 UNC'], ['bsw', 12.7, true, '1/2 BSW'], ['bsw', 10.5, false, '1/2 BSW'], ['bsw', 12.7, false, '9/16 BSW'],
      ['acme', 25.4, true, '1-5 ACME'], ['unc', 4.826, true, '#10-24 UNC'], ['unc', 101.6, true, '4-4 UNC'], ['acme', 127, true, '5-2 ACME'], ['unc', 0.8, true, null]];
    const got = auto.map(([f, d, ext]) => TH.sizeFor(f, d, ext));
    ok(auto.every((a, i) => got[i] === a[3]), 'auto size: ' + auto.map((a, i) => `${a[0]} ${a[2] ? 'shaft' : 'bore'} ${a[1]} → ${got[i]}`).join(', '));
    for (const [form, size] of [['unc', '1/4-20 UNC'], ['bsw', '1/2 BSW'], ['acme', '1-5 ACME']]) {
      const g = TH.threadDims(form, size), c = TH.profileCorners(form, size);
      const rs = c.map((q) => q[1]);
      ok(c[0][0] === 0 && c[c.length - 1][0] === g.p && c.every((q, i) => !i || q[0] >= c[i - 1][0]) && near(Math.max(...rs), g.d / 2, 1e-9) && near(Math.min(...rs), g.d1 / 2, 2e-6), `${size}: one pitch of profile from the major to the minor radius`);
      const h = 4 * g.p, solid = T(TH.boltSolid(M, T, c, h, {})), want = exactArea(c) * h;
      ok(rel(solid.volume(), want, 0.003), `${size}: the solid's volume ${solid.volume().toFixed(2)} = section × height ${want.toFixed(2)} (0.3 %)`);
      const left = T(TH.boltSolid(M, T, c, h, { hand: 'left' }));
      ok(rel(left.volume(), solid.volume(), 1e-9), `${size}: left hand has the same volume`);
    }
    const bw = TH.profileCorners('bsw', '1/2 BSW'), p = 25.4 / 12;
    ok(bw.length > 30 && bw.filter((q) => near(q[1], 6.35, 1e-9)).length === 2, 'Whitworth crests are rounded: no flat at the major diameter');
    const slope = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI;
    ok(near(slope(bw[8], bw[9]), 27.5, 1e-3), `its straight flank is at 27.5° (55° included): ${slope(bw[8], bw[9]).toFixed(4)}; pitch ${p.toFixed(4)}`);
    const ac = TH.profileCorners('acme', '1-5 ACME');
    ok(near(ac[1][0] - ac[0][0], 0.3707 * 5.08, 2e-4) && near(ac[0][1] - ac[2][1], 5.08 / 2, 1e-12) && near(slope(ac[1], ac[2]), 14.5, 1e-9), 'Acme: flat crest 0.3707 P, depth P/2, 29° included');

    // on the part
    for (const [form, dia, name, callout] of [['unc', 6.35, '1/4-20 UNC', '1/4-20 UNC - 2A, thread 20 long'], ['bsw', 12.7, '1/2 BSW', '1/2 BSW, thread 20 long'], ['acme', 25.4, '1-5 ACME', '1-5 ACME - 2G, thread 20 long']]) {
      const q = boss({ form, size: 'auto', modelled: true, clearance: 0.1 }, dia);
      const r = K.regenerate(q.part, M), rec = r.threads.get(q.th.id);
      const A = exactArea(TH.profileCorners(form, name, -0.1)), seg = q.part.resolution, facetA = 0.5 * seg * (dia / 2) ** 2 * Math.sin(2 * Math.PI / seg);
      ok(r.results.get(q.th.id).status === 'ok' && r.stats.bodies === 1 && r.stats.genus === 0 && rec.callout.startsWith(callout) && rel(q.r0.stats.volume - r.stats.volume, 20 * (facetA - A), 0.015),
        `a Ø${dia} shaft: "${rec.callout}", removed ${(q.r0.stats.volume - r.stats.volume).toFixed(2)} of ${(20 * (facetA - A)).toFixed(2)} (1.5 %) ${why(r)}`);
      const tight = boss({ form, size: 'auto', modelled: true, clearance: 0 }, dia), rt = K.regenerate(tight.part, M);
      ok(rt.results.get(tight.th.id).status === 'ok' && rt.stats.bodies === 1 && rt.stats.volume > r.stats.volume, `${name}: at no clearance it builds too, and the printing gap removes more`);
      const lh = boss({ form, size: 'auto', modelled: true, clearance: 0.1, hand: 'left' }, dia), rl = K.regenerate(lh.part, M);
      ok(rl.results.get(lh.th.id).status === 'ok' && /LH/.test(rl.threads.get(lh.th.id).callout) && rel(rl.stats.volume, r.stats.volume, 1e-4), `${name} left hand: "${rl.threads.get(lh.th.id).callout}"`);
    }
    // tapped holes
    const plate = (hole) => {
      const part = P.newPart('Plate'); const b = F.blockSketch(40, 30);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
      const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
      const sk = S.newSketch(); S.addPoint(sk, 20, 15);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
      const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'tapped', d: 8, size: '1/2 BSW', threadDepth: null, through: true, csinkD: 12, csinkAngle: 90, ...hole });
      return { part, h };
    };
    const none = plate({}); none.part.features.pop(); none.part.features.pop();
    const solid = K.regenerate(none.part, M).stats.volume;
    for (const size of ['1/4-20 UNC', '1/2 BSW', '1-5 ACME']) {
      const q = plate({ size, modelled: true, clearance: 0.1 }), r = K.regenerate(q.part, M);
      const form = TH.inchFormOf(size), A = exactArea(TH.profileCorners(form, size, 0.1));
      ok(r.results.get(q.h.id).status === 'ok' && r.stats.bodies === 1 && rel(solid - r.stats.volume, 10 * A, 0.02) && r.threads.get(q.h.id).callout.startsWith(size),
        `tapped ${size}, modeled: removed ${(solid - r.stats.volume).toFixed(1)} of ${(10 * A).toFixed(1)} (2 %), "${r.threads.get(q.h.id).callout}" ${why(r)}`);
    }
    // the file: a newer version only when a new family is in it, the round trip, an unknown form refused
    const q = boss({ form: 'bsw', size: '1/2 BSW', modelled: true, hand: 'left' }, 12.7);
    const txt = P.toJSON(q.part), back = P.readPart(txt).features.find((f) => f.type === 'thread');
    ok(JSON.parse(txt).version === 15 && P.VERSION > 8 && back.form === 'bsw' && back.size === '1/2 BSW' && back.hand === 'left', `a Whitworth thread saves as version ${JSON.parse(txt).version} and reads back`);
    const hole = plate({ size: '1/4-20 UNC' }), h2 = P.readPart(P.toJSON(hole.part)).features.find((f) => f.type === 'hole');
    ok(h2.size === '1/4-20 UNC' && P.fileVersion(hole.part) === 15, 'an inch tapped hole saves its size and the newer version');
    ok(P.fileVersion(boss({}).part) === 3 && P.fileVersion(plate({ size: 'M8' }).part) < 8, 'a part without the new families keeps its old version');
    const refuse = (mut) => { const j = JSON.parse(txt); mut(j.features.find((f) => f.type === 'thread')); try { P.readPart(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    ok(/thread form is bad/.test(refuse((f) => { f.form = 'nptf'; })) && /thread size/.test(refuse((f) => { f.size = '1/4-20 UNC'; })), 'an unknown form and a size of another family are refused');
    // the released build's reader still opens a part without the new families
    const CUR = path.join(REPO, 'public_html/assets/apps/partcraft/current/part.js');
    if (!fs.existsSync(CUR)) skip('no released build here: the older reader check');
    else {
      const old = await import(CUR);
      const plain = P.toJSON(boss({ size: 'M10', modelled: true }).part);
      let okPlain = ''; try { old.readPart(plain); } catch (e) { okPlain = e.message; }
      let newer = ''; try { old.readPart(txt); } catch (e) { newer = e.message; }
      ok(!okPlain && newer, `the released reader opens a metric thread part ${okPlain} and refuses the Whitworth one: "${newer}"`);
    }
  }

  section('threads: G pipe threads, ISO 228-1 (0.15 MW.730)');
  {
    const rows = TH.PIPE_G_THREADS, names = Object.keys(TH.THREAD_TABLES.g);
    ok(rows.length === 22 && names.length === 22 && names[0] === 'G 1/16' && names[21] === 'G 6' && TH.INCH_FORMS.includes('g') && /ISO 228-1/.test(TH.THREAD_SOURCES.g), '22 sizes from G 1/16 to G 6, the source named');
    let last = 0; const bad = [];
    for (const [size, d, tpi] of rows) {
      const g = TH.threadDims('g', `G ${size}`), p = 25.4 / tpi;
      if (g.d !== d || g.p !== p || !near(g.depth, 0.640327 * p, 5e-4) || !near(g.d1, d - 2 * g.depth, 1e-12) || !near(g.d2, d - g.depth, 1e-12) || !(d > last) || ![28, 19, 14, 11].includes(tpi)) bad.push(size);
      last = d;
    }
    ok(!bad.length, 'every row: pitch 25.4 / tpi, depth 0.640327 P to 0.001 mm as the standard tabulates it, in rising order ' + bad.join(', '));
    const minor = (k) => +TH.threadDims('g', k).d1.toFixed(3);
    ok(minor('G 1/2') === 18.631 && minor('G 1') === 30.291 && minor('G 1/4') === 11.445, `minor diameters ${minor('G 1/2')}, ${minor('G 1')}, ${minor('G 1/4')}`);
    ok(TH.sizeFor('g', 21, true) === 'G 1/2' && TH.sizeFor('g', 30.3, false) === 'G 1' && TH.nearestSize('g', 13) === 'G 1/4' && TH.sizeFor('g', 400, true) === null, 'Fit to the face: Ø21 shaft G 1/2, Ø30.3 bore G 1; nearest size');
    ok(rows.every(([k, d]) => TH.sizeFor('g', d, true) === `G ${k}`), 'every size is found from a shaft of its major diameter');
    const c = TH.profileCorners('g', 'G 1/2'), w = TH.profileCorners('bsw', '1/2 BSW');
    ok(c.length === w.length && near(Math.max(...c.map((q) => q[1])), 20.955 / 2, 1e-9) && near(Math.min(...c.map((q) => q[1])), TH.threadDims('g', 'G 1/2').d1 / 2, 2e-6), 'the Whitworth form: rounded crests and roots, major to minor radius');
    const call = (o) => TH.threadCallout('g', 'G 1/2', { length: 20, ...o });
    ok(call({ external: true }) === 'G 1/2 A, thread 20 long' && call({ external: false }) === 'G 1/2, thread 20 deep' && call({ external: true, hand: 'left' }) === 'G 1/2 A LH, thread 20 long', `callouts "${call({ external: true })}", "${call({ external: false })}", "${call({ external: true, hand: 'left' })}"`);
    const q = boss({ form: 'g', size: 'auto', modelled: true, clearance: 0.1 }, 21), r = K.regenerate(q.part, M), rec = r.threads.get(q.th.id);
    ok(r.results.get(q.th.id).status === 'ok' && r.stats.bodies === 1 && r.stats.genus === 0 && rec.callout.startsWith('G 1/2 A, thread 20 long') && near(rec.list[0].pitch, 25.4 / 14, 1e-12) && near(rec.list[0].minor, 18.631, 5e-4) && q.r0.stats.volume - r.stats.volume > 100, `modeled on a Ø21 shaft: "${rec?.callout}" ${why(r)}`);
    const txt = P.toJSON(q.part), j = JSON.parse(txt), back = P.readPart(txt).features.find((f) => f.type === 'thread');
    ok(j.version === 90 && back.form === 'g' && back.size === 'auto', `saved as version ${j.version} and read back`);
    const refuse = (size) => { const k = JSON.parse(txt); k.features.find((f) => f.type === 'thread').size = size; try { P.readPart(JSON.stringify(k)); return ''; } catch (e) { return e.message; } };
    ok(/thread size/.test(refuse('G 9')) && /thread size/.test(refuse('1/2 BSW')), 'an unknown G size is refused in words: ' + refuse('G 9'));
    // a tapped hole: bored at the major diameter less one pitch, as the other inch holes
    const DF = await import(DEV + 'design-features.js');
    const [d, p, bore] = DF.holeThread('G 1/4');
    ok(d === 13.157 && p === 25.4 / 19 && near(bore, 11.82, 1e-3) && DF.holeForm('G 1/4') === 'g' && DF.threadCallout({ size: 'G 1/4', through: true, depth: 10 }) === 'G 1/4, thread through', `tapped G 1/4: bore ${bore.toFixed(3)}, "${DF.threadCallout({ size: 'G 1/4', through: true, depth: 10 })}"`);
    const part = P.newPart('Plate'); const b = F.blockSketch(40, 30);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const sk = S.newSketch(); S.addPoint(sk, 20, 15);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
    const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'tapped', d: 8, size: 'G 1/4', threadDepth: null, through: true, csinkD: 12, csinkAngle: 90, modelled: true, clearance: 0.1 });
    const rh = K.regenerate(part, M), h2 = P.readPart(P.toJSON(part)).features.find((f) => f.type === 'hole');
    ok(rh.results.get(h.id).status === 'ok' && rh.stats.bodies === 1 && rh.threads.get(h.id).callout === 'G 1/4, thread through' && h2.size === 'G 1/4' && P.fileVersion(part) === 90, `modeled tapped hole, saved version ${P.fileVersion(part)} ${why(rh)}`);
    ok(P.fileVersion(boss({ form: 'bsw', size: '1/2 BSW' }, 12.7).part) === 15, 'a Whitworth thread keeps version 15');
    const CUR = path.join(REPO, 'public_html/assets/apps/partcraft/current/part.js');
    if (!fs.existsSync(CUR)) skip('no released build here: the older reader check');
    else {
      const old = await import(CUR);
      let newer = ''; try { old.readPart(txt); } catch (e) { newer = e.message; }
      ok(/newer/.test(newer), 'the released reader, which knows inch threads, refuses the G one as newer: "' + newer + '"');
    }
  }

  section('threads: taper pipe threads R, Rc and NPT (0.15 MW.761)');
  {
    ok(Object.keys(TH.THREAD_TABLES.r).length === 15 && Object.keys(TH.THREAD_TABLES.rc).length === 15 && Object.keys(TH.THREAD_TABLES.npt).length === 16, 'R and Rc 15 sizes, NPT 16');
    const inch = (mm) => mm / 25.4;
    const E0 = Object.fromEntries(TH.PIPE_NPT_THREADS.map(([n, D, tpi]) => [n, TH.nptE0(D, tpi)]));
    ok(near(E0['1/8'], 0.36351, 5e-6) && near(E0['1/2'], 0.75843, 5e-6) && near(E0['1'], 1.21363, 5e-6), `NPT E0: 1/8 ${E0['1/8'].toFixed(5)}, 1/2 ${E0['1/2'].toFixed(5)}, 1 ${E0['1'].toFixed(5)}`);
    const bad = [];
    for (const [n, D, tpi, L1] of TH.PIPE_NPT_THREADS) {
      const name = `${n}-${tpi} NPT`, p = 1 / tpi, ext = TH.threadDims('npt', name, true), int = TH.threadDims('npt', name, false);
      if (!near(inch(ext.d2), TH.nptE0(D, tpi), 1e-12) || !near(inch(int.d2), TH.nptE0(D, tpi) + L1 / 16, 1e-12) || !near(inch(ext.depth), 0.8 * p, 1e-12) || !(inch(int.d) < D) || !(ext.d1 > 0)) bad.push(name);
    }
    ok(!bad.length, "NPT: pitch diameter E0 at a shaft's start and E0 + L1/16 at a bore's mouth, depth 0.8 P, inside the pipe's outer diameter " + bad.join(', '));
    const rext = TH.threadDims('r', 'R 1/2', true), rint = TH.threadDims('rc', 'Rc 1/2', false);
    ok(near(rext.d, 20.955 - 8.2 / 16, 1e-12) && near(rint.d, 20.955, 1e-12) && near(rint.d1, 18.631, 1e-9) && near(rext.p, 25.4 / 14, 1e-12), `R 1/2 starts at ${rext.d.toFixed(4)}, Rc 1/2 at ${rint.d} with minor ${rint.d1.toFixed(3)}`);
    const n = TH.profileCorners('npt', '1/2-14 NPT', 0, true), p = 25.4 / 14;
    ok(near(n[1][0] / p, 0.5 - 0.8 * Math.tan(Math.PI / 6), 1e-12) && near(Math.atan((n[2][0] - n[1][0]) / (n[1][1] - n[2][1])) * 180 / Math.PI, 30, 1e-9), 'NPT profile: flat crest 0.0381 P, flanks at 30°');
    ok(TH.sizeFor('npt', 21.336, true) === '1/2-14 NPT' && TH.sizeFor('r', 21.3, true) === 'R 1/2' && TH.sizeFor('rc', 18.6, false) === 'Rc 1/2' && TH.sizeFor('npt', 18.3, false) === '1/2-14 NPT', 'fit to the face picks the 1/2 size on a pipe and on its bore');
    ok(TH.resolveSize({ form: 'r', size: 'auto' }, 18.6, false).error && TH.resolveSize({ form: 'rc', size: 'auto' }, 21, true).error, 'R in a hole and Rc on a shaft are refused in words');
    const call = (f, ext, hand) => TH.threadCallout(f[0], f[1], { external: ext, length: 14, hand });
    ok(call(['npt', '1/2-14 NPT'], true, 'right') === '1/2-14 NPT, thread 14 long' && call(['r', 'R 1/2'], true, 'left') === 'R 1/2 LH, thread 14 long' && call(['rc', 'Rc 1/2'], false, 'right') === 'Rc 1/2, thread 14 deep', 'callouts; left hand adds LH');
    // the tapered solid: closed, and its radius changes by 1/32 mm a mm
    for (const [form, size, ext] of [['npt', '1/2-14 NPT', true], ['rc', 'Rc 1/2', false]]) {
      const c = TH.profileCorners(form, size, 0, ext), pp = c[c.length - 1][0], h = 8 * pp, k = TH.taperOf(form, ext);
      const solid = T(TH.taperSolid(M, T, c, h, { taper: k }));
      const radius = c.reduce((a, q, i) => a + (i ? (q[0] - c[i - 1][0]) * (q[1] + c[i - 1][1]) / 2 : 0), 0) / pp;
      const want = exactArea(c) * h + Math.PI * radius * k * h * h;
      ok(solid.status() === 'NoError' && solid.genus() === 0 && rel(solid.volume(), want, 0.005), `${size}: one closed solid, volume ${solid.volume().toFixed(1)} of ${want.toFixed(1)}`);
      const reach = (z) => Math.max(...solid.slice(z).toPolygons().flat().map(([x, y]) => Math.hypot(x, y)));
      const got = (reach(6 * pp) - reach(pp)) * 2;
      ok(near(got, 2 * k * 5 * pp, 0.02), `${size}: the diameter changes ${got.toFixed(3)} mm over ${(5 * pp).toFixed(2)} mm`);
    }
    for (const [form, size] of [['npt', '1/2-14 NPT'], ['r', 'R 1/2']]) {
      const q = boss({ form, size: 'auto', modelled: true, clearance: 0 }, 21.336), r = K.regenerate(q.part, M), rec = r.threads.get(q.th.id);
      ok(r.results.get(q.th.id).status === 'ok' && r.stats.bodies === 1 && r.stats.genus === 0 && rec.callout.startsWith(size) && r.stats.volume < q.r0.stats.volume - 100, `a Ø21.336 shaft: "${rec.callout}" bodies ${r.stats.bodies} genus ${r.stats.genus} removed ${(q.r0.stats.volume - r.stats.volume).toFixed(1)} ${why(r)}`);
      ok(P.fileVersion(q.part) === 101 && P.readPart(P.toJSON(q.part)).features.find((f) => f.type === 'thread').form === form, `${size}: saves as version ${P.fileVersion(q.part)} and reads back`);
    }
    for (const size of ['Rc 1/2', '1/2-14 NPT']) {
      const part = P.newPart('Plate'); const b = F.blockSketch(40, 30);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
      const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 16 });
      const sk = S.newSketch(); S.addPoint(sk, 20, 15);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
      const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'tapped', d: 8, size, threadDepth: null, through: true, csinkD: 12, csinkAngle: 90, modelled: true, clearance: 0 });
      const r = K.regenerate(part, M), th = r.threads.get(hole.id);
      ok(r.results.get(hole.id).status === 'ok' && r.stats.bodies === 1 && th.callout.startsWith(size) && P.fileVersion(part) === 101, `tapped ${size}, modeled: "${th?.callout}" ${why(r)}`);
    }
  }

  section('threads: square, buttress and round shapes, several starts (0.14 MW.194)');
  {
    const spec = (form, o = {}, dia = 20, external = true) => TH.customSpec({ form, ...o }, dia, external);
    const pts = (c, want, tol = 1e-6) => want.every((w) => c.some((q) => near(q[0], w[0], tol) && near(q[1], w[1], tol)));
    ok([[20, 4], [16, 4], [30, 6], [5, 0.5], [70, 7], [100, 10]].every(([d, p]) => TH.autoPitch(d) === p), 'Fit to the face pitch: the trapezoidal one of the nearest diameter, else 0.1 d to 0.5');
    const sq = TH.profileCorners('sq', spec('sq', { pitch: 4 }).spec);
    ok(JSON.stringify(sq) === JSON.stringify([[0, 10], [2, 10], [2, 8], [4, 8], [4, 10]]), 'square Ø20 × 4: rib 2, groove 2, depth 2 ' + JSON.stringify(sq));
    ok(TH.profileCorners('sq', spec('sq', { pitch: 4, groove: 3 }).spec)[1][0] === 1, 'square with a 3 mm groove: the rib is 1');
    const bt = TH.profileCorners('buttress', spec('buttress', { pitch: 4 }).spec);
    ok(pts(bt, [[0, 10], [0.652658, 10], [0.947342, 7.6], [1.6, 7.6], [4, 10]], 2e-6) && bt.length === 5, 'buttress Ø20 × 4: depth 2.4, 7° then 45°, equal flats 0.652658 ' + bt.map((q) => q.map((v) => +v.toFixed(6)).join(' ')).join(' | '));
    const bf = TH.profileCorners('buttress', spec('buttress', { pitch: 4, flipFlank: true }).spec);
    ok(pts(bf, [[0, 10], [2.4, 7.6], [4 - 0.947342, 7.6], [4 - 0.652658, 10]], 2e-6), 'the other side: the same profile mirrored along the axis');
    const rd = TH.profileCorners('round', spec('round', { pitch: 4 }).spec);
    const rho = (2 - 2 * Math.tan(Math.PI / 12)) * Math.cos(Math.PI / 12) / (2 * (1 - Math.sin(Math.PI / 12)));
    ok(near(rho, 0.954027, 1e-5) && pts(rd, [[0, 10], [rho * Math.cos(Math.PI / 12), 10 - rho * (1 - Math.sin(Math.PI / 12))], [2 - rho * Math.cos(Math.PI / 12), 8 + rho * (1 - Math.sin(Math.PI / 12))], [2, 8], [4, 10]], 1e-9)
      && rd.every((q, i) => !i || q[0] > rd[i - 1][0]) && rd.filter((q) => q[1] > 9.29).length >= 12, `round Ø20 × 4: arcs of radius ${rho.toFixed(4)} tangent to 15° flanks, ${rd.length} corners, no flats`);
    const slopes = rd.slice(1).map((q, i) => Math.atan2(q[0] - rd[i][0], Math.abs(q[1] - rd[i][1])) * 180 / Math.PI);
    ok(near(Math.min(...slopes), 15, 1e-6), 'its straight flank leans 15° (30° included)');
    ok(spec('sq', { pitch: 4 }, 20, false).spec.d === 24 && TH.threadDims('sq', spec('sq', { pitch: 4 }, 16, false).spec).d === 20, 'a bore is the hole to be threaded: Ø16 with depth 2 is a Ø20 thread');
    const errs = [spec('sq', { pitch: 4, groove: 4.5 }), spec('sq', { pitch: 4, groove: 4 }), spec('sq', { pitch: 4, depth: 5 }), spec('buttress', { pitch: 4, groove: 1 }), spec('buttress', { pitch: 2, depth: 4 })].map((x) => x.error || '');
    ok(/4\.5 mm wide leaves no ridge in a pitch of 4/.test(errs[0]) && /no ridge/.test(errs[1]) && /too deep for a Ø20 mm face/.test(errs[2]) && /too narrow/.test(errs[3]) && /do not fit a pitch/.test(errs[4]), 'refused in words: ' + errs.join(' / '));

    // clearance: the shaft in, the bore out; square and buttress bores also open the flanks
    const sIn = TH.profileCorners('sq', spec('sq', { pitch: 4 }).spec, -0.2), sOut = TH.profileCorners('sq', spec('sq', { pitch: 4 }, 16, false).spec, 0.2);
    ok(near(sIn[0][1], 9.8, 1e-12) && sIn[1][0] === 2 && near(sOut[0][1], 10.2, 1e-12) && near(sOut[1][0], 2.2, 1e-12) && near(sOut[3][0], 3.8, 1e-12), 'clearance 0.2: shaft crest 9.8 with its rib kept; bore crest 10.2, its screw rib from −0.2 to 2.2 (0.2 more each flank)');

    // solids: volume = section area × height; starts keep the area and repeat round the axis
    for (const form of ['sq', 'buttress', 'round']) for (const starts of [1, 4]) {
      const c = TH.profileCorners(form, spec(form, { pitch: 4 }).spec), h = 16;
      const m = T(TH.boltSolid(M, T, c, h, { starts, segments: 96 })), want = exactArea(c) * h;
      ok(m.status() === 'NoError' && m.genus() === 0 && rel(m.volume(), want, 0.004), `${form}, ${starts} start(s): one solid, volume ${m.volume().toFixed(1)} = area × height ${want.toFixed(1)} (0.4 %)`);
      const l = T(TH.boltSolid(M, T, c, h, { starts, hand: 'left' }));
      ok(rel(l.volume(), m.volume(), 1e-9), `${form}, ${starts} start(s): left hand is the mirror image`);
      const poly = TH.boltSection(c, { starts, segments: 360 }), polyL = TH.boltSection(c, { starts, hand: 'left', segments: 360 });
      ok(rel(polyArea(poly), exactArea(c), 3e-4) && rel(polyArea(polyL), exactArea(c), 3e-4), `${form}, ${starts} start(s): section area ${polyArea(poly).toFixed(3)} / ${polyArea(polyL).toFixed(3)} = ${exactArea(c).toFixed(3)}`);
    }
    {
      const c = TH.profileCorners('sq', spec('sq', { pitch: 4 }).spec);
      const four = T(TH.boltSolid(M, T, c, 16, { starts: 4 })), turned = T(four.rotate([0, 0, 90])), one = T(TH.boltSolid(M, T, c, 16)), oneT = T(one.rotate([0, 0, 90]));
      const diff = (a, b) => T(a.subtract(b)).volume();
      ok(diff(four, turned) < 1e-3 && diff(oneT, one) > 50, `four starts have four-fold symmetry (${diff(four, turned).toExponential(1)} mm³ left over), one start does not (${diff(oneT, one).toFixed(0)})`);
      const poly = TH.boltSection(c, { starts: 4 });
      let crestRuns = 0; for (let i = 0; i < poly.length; i++) if (Math.hypot(...poly[i]) > 9.99 && Math.hypot(...poly[(i + 1) % poly.length]) < 8.01) crestRuns++;
      ok(crestRuns === 4, `four grooves start round the end (${crestRuns})`);
    }
    // a pair does not touch: the bore's screw, met end for end, holds the shaft with play
    for (const form of ['sq', 'buttress', 'round']) for (const starts of [1, 4]) {
      const ext = T(TH.boltSolid(M, T, TH.profileCorners(form, spec(form, { pitch: 4 }).spec, -0.2), 12, { starts }));
      let nut = T(TH.boltSolid(M, T, TH.profileCorners(form, spec(form, { pitch: 4 }, 20 - 2 * (form === 'buttress' ? 2.4 : 2), false).spec, 0.2), 12, { starts }));
      // buttress is lopsided: the bore's screw is turned end for end, as it meets the shaft (12 = whole pitches)
      if (form === 'buttress') nut = T(T(nut.rotate([180, 0, 0])).translate([0, 0, 12]));
      const clash = (dz) => T(T(ext.translate([0, 0, dz])).trimByPlane([0, 0, 1], 1)).subtract(nut);
      const v = [0, 0.08, -0.08].map((dz) => { const x = T(clash(dz)); return T(x.trimByPlane([0, 0, -1], -11)).volume(); });
      ok(v.every((x) => x < 0.02), `${form}, ${starts} start(s), clearance 0.2: shaft and bore do not touch, also 0.08 either way along the axis (${v.map((x) => x.toExponential(1)).join(', ')} mm³)`);
    }
    // a thread saved before: the same section, vertex for vertex, as the released build makes
    const CUR = path.join(REPO, 'public_html/assets/apps/partcraft/current/threads.js');
    if (!fs.existsSync(CUR)) skip('no released build here: the same-triangles check');
    else {
      const old = await import(CUR);
      let same = true;
      for (const [form, size] of [['iso', 'M10'], ['iso', 'M20'], ['tr', 'Tr16x4']]) for (const hand of ['right', 'left']) for (const segments of [64, 96]) {
        const a = old.boltSection(old.profileCorners(form, size, -0.1), { hand, segments }), b = TH.boltSection(TH.profileCorners(form, size, -0.1), { hand, segments, starts: 1 });
        same = same && JSON.stringify(a) === JSON.stringify(b);
      }
      const am = T(old.boltSolid(M, T, old.profileCorners('iso', 'M10'), 20, {})).getMesh(), bm = T(TH.boltSolid(M, T, TH.profileCorners('iso', 'M10'), 20, {})).getMesh();
      ok(same && String(am.triVerts) === String(bm.triVerts) && String(am.vertProperties) === String(bm.vertProperties), 'one start builds exactly what it did before (iso and trapezoidal, both hands)');
    }
    free();

    // on the part: shaft, callouts, ISO with two starts
    const shaft = (th) => boss(th, 20);
    const q = shaft({ form: 'sq', pitch: 4, modelled: true, clearance: 0 }), r = K.regenerate(q.part, M), rec = r.threads.get(q.th.id);
    ok(r.results.get(q.th.id).status === 'ok' && r.stats.bodies === 1 && r.stats.genus === 0 && rec.callout === 'Square Ø20 × 4, thread 20 long (modeled)', `square on a Ø20 shaft: "${rec.callout}" ${why(r)}`);
    const seg = q.part.resolution, facet = 0.5 * seg * 100 * Math.sin(2 * Math.PI / seg), crest = 10 * Math.cos(Math.PI / seg) - 1e-3;
    ok(rel(q.r0.stats.volume - r.stats.volume, 20 * (facet - Math.PI * (crest * crest + 64) / 2), 0.015), `it removes the faceted circle less the section over 20 mm: ${(q.r0.stats.volume - r.stats.volume).toFixed(1)}`);
    const q4 = shaft({ form: 'sq', pitch: 4, starts: 4, modelled: true, clearance: 0.1 }), r4 = K.regenerate(q4.part, M);
    ok(r4.results.get(q4.th.id).status === 'ok' && r4.threads.get(q4.th.id).callout === 'Square Ø20 × 4 (4 starts, lead 16), thread 20 long (modeled)' && r4.threads.get(q4.th.id).list[0].pitch === 4, `four starts: "${r4.threads.get(q4.th.id).callout}"`);
    for (const form of ['buttress', 'round']) {
      const x = shaft({ form, modelled: true, starts: 2, hand: 'left' }), rx = K.regenerate(x.part, M);
      ok(rx.results.get(x.th.id).status === 'ok' && rx.stats.bodies === 1 && rx.stats.genus === 0 && /Ø20 × 4 \(2 starts, lead 8\) LH, thread 20 long/.test(rx.threads.get(x.th.id).callout), `${form}: "${rx.threads.get(x.th.id).callout}" ${why(rx)}`);
    }
    const iso2 = shaft({ size: 'M20', starts: 2, modelled: true }), ri = K.regenerate(iso2.part, M);
    ok(ri.results.get(iso2.th.id).status === 'ok' && ri.stats.bodies === 1 && ri.threads.get(iso2.th.id).callout === 'M20×2.5 (2 starts, lead 5) - 6g, thread 20 long (modeled)', `ISO M20, two starts: "${ri.threads.get(iso2.th.id).callout}" ${why(ri)}`);
    const wide = shaft({ form: 'sq', pitch: 4, groove: 4.5, modelled: true }), rw = K.regenerate(wide.part, M);
    ok(rw.results.get(wide.th.id).status === 'error' && /no ridge/.test(rw.results.get(wide.th.id).message), 'a 4.5 mm groove in a 4 mm pitch is refused on the part: ' + rw.results.get(wide.th.id).message);

    // 0.16 MW.1105: steep threads, lead up to π × d (45° at the outside diameter); measured on the solids, every form
    ok(TH.leadOk(20, 40) && TH.leadOk(20, Math.PI * 20) && !TH.leadOk(20, Math.PI * 20 * 1.0001) && !TH.leadOk(20, 64) && near(TH.leadAngle(20, 40), 32.48, 0.01) && near(TH.leadAngle(20, Math.PI * 20), 45, 1e-9), 'lead 40 on Ø20 is 32.5°; 45° is the limit (62.83): a hair above is not allowed');
    {
      const forms = [['sq', 5, 20, undefined], ['buttress', 5, 20, undefined], ['round', 5, 20, undefined], ['sq', 3.5, 10, 1.2], ['round', 3.5, 10, 1.2]];
      const bad = [], area = (c) => exactArea(c);
      for (const [form, pitch, dia, depth] of forms) for (const starts of [4, 8]) for (const hand of ['right', 'left']) {
        const o = { form, pitch, ...(depth ? { depth } : {}) }, ex = TH.customSpec(o, dia, true), ts = ex.spec;
        const sh = TH.profileCorners(form, ts, -0.2), nu0 = TH.profileCorners(form, TH.customSpec(o, dia - 2 * ts.depth, false).spec, 0.2);
        const h = 3 * pitch * starts, lead = pitch * starts;
        const m = T(TH.boltSolid(M, T, sh, h, { starts, hand }));
        let nut = T(TH.boltSolid(M, T, nu0, h, { starts, hand }));
        if (form === 'buttress') nut = T(T(nut.rotate([180, 0, 0])).translate([0, 0, h]));
        const mid = T(T(T(m.subtract(nut)).trimByPlane([0, 0, 1], lead)).trimByPlane([0, 0, -1], -(h - lead)));
        const tag = `${form} Ø${dia} p${pitch}×${starts} ${hand} (${TH.leadAngle(dia, lead).toFixed(1)}°)`;
        if (m.status() !== 'NoError' || m.genus() !== 0 || !rel(m.volume(), area(sh) * h, 0.004)) bad.push(tag + ' solid ' + m.status() + ' genus ' + m.genus() + ' vol ' + (m.volume() / (area(sh) * h)).toFixed(4));
        if (mid.volume() > 0.02) bad.push(tag + ' overlap ' + mid.volume().toExponential(1));
      }
      ok(!bad.length, 'steep solids (Ø20 pitch 5 with 4 and 8 starts, Ø10 pitch 3.5 with 8 starts at 41.7°; square, buttress, round; both hands): closed, volume within 0.4 %, a shaft and its bore at clearance 0.2 do not overlap', bad.join(' | '));
    }
    {
      const q8 = shaft({ form: 'sq', pitch: 5, starts: 8, modelled: true, clearance: 0.1 }), r8 = K.regenerate(q8.part, M);
      ok(r8.results.get(q8.th.id).status === 'ok' && r8.stats.bodies === 1 && r8.stats.genus === 0 && r8.threads.get(q8.th.id).callout === 'Square Ø20 × 5 (8 starts, lead 40), thread 20 long (modeled)', 'a Ø20 shaft, pitch 5, 8 starts builds; callout: ' + r8.threads.get(q8.th.id).callout + ' ' + r8.results.get(q8.th.id).message);
      const tr8 = shaft({ form: 'tr', starts: 8, modelled: true }), rt = K.regenerate(tr8.part, M);
      ok(rt.results.get(tr8.th.id).status === 'ok' && rt.stats.bodies === 1 && /8 starts, lead 32/.test(rt.threads.get(tr8.th.id).callout), 'Tr20×4 with 8 starts (lead 32, 27°) builds: ' + rt.threads.get(tr8.th.id).callout);
      const steep = shaft({ form: 'sq', pitch: 8, starts: 8, modelled: true }), rs = K.regenerate(steep.part, M);
      ok(rs.results.get(steep.th.id).status === 'error' && /lead 64 mm .* too steep for a thread of Ø20 mm: it may be at most 62\.83 mm, which is 45°/.test(rs.results.get(steep.th.id).message), 'pitch 8 with 8 starts on Ø20 (lead 64): refused in words: ' + rs.results.get(steep.th.id).message);
      const cosm = shaft({ form: 'sq', pitch: 8, starts: 8 }), rc = K.regenerate(cosm.part, M);
      ok(rc.results.get(cosm.th.id).status === 'error', 'the cosmetic thread is refused the same way (no solid left in a drawing note)');
    }

    // the file
    const w = shaft({ form: 'buttress', pitch: 5, depth: 2, groove: 3, starts: 3, flipFlank: true, modelled: true });
    const txt = P.toJSON(w.part), back = P.readPart(txt).features.find((f) => f.type === 'thread');
    ok(JSON.parse(txt).version === 27 && back.form === 'buttress' && back.pitch === 5 && back.depth === 2 && back.groove === 3 && back.starts === 3 && back.flipFlank === true, 'shape, pitch, depth, groove, starts and the flank side save (version 27) and read back');
    ok(P.fileVersion(iso2.part) === 27 && P.fileVersion(shaft({}).part) === 3, 'several starts need the newer version; a plain thread keeps version 3');
    const old3 = P.readPart(P.toJSON(shaft({ size: 'M20' }).part)).features.find((f) => f.type === 'thread');
    ok(['pitch', 'depth', 'groove', 'starts', 'flipFlank'].every((k) => !(k in old3)), 'a thread without them reads without them');
    const refuse = (mut) => { const j = JSON.parse(txt); mut(j.features.find((f) => f.type === 'thread')); try { P.readPart(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    const m = [refuse((f) => { f.starts = 9; }), refuse((f) => { f.starts = 1.5; }), refuse((f) => { f.pitch = -1; }), refuse((f) => { f.depth = 'x'; }), refuse((f) => { f.groove = 0; }), refuse((f) => { f.size = 'M20'; })];
    ok(/starts is bad/.test(m[0]) && /starts is bad/.test(m[1]) && /pitch is bad/.test(m[2]) && /depth is bad/.test(m[3]) && /groove width is bad/.test(m[4]) && /thread size/.test(m[5]), 'tampered starts, pitch, depth, groove and a table size are refused');
    if (oc) {
      const B = await import(DEV + 'brep.js');
      const x = shaft({ form: 'round', starts: 4, modelled: true });
      const cyl = B.regenerateBrep({ ...x.part, features: x.part.features.slice(0, -1) }, oc).faces.find((f) => f.type === 'cylinder');
      x.th.faces = [{ name: cyl.name, at: cyl.at }];
      const rb = B.regenerateBrep(x.part, oc);
      ok(rb.threads.get(x.th.id)?.callout === 'Round Ø20 × 4 (4 starts, lead 16), thread 20 long' && /cosmetic/.test(rb.results.get(x.th.id).warning || ''), `the exact kernel keeps it cosmetic: "${rb.threads.get(x.th.id)?.callout}"`);
    }
  }

  section('threads: a relief groove (0.14 MW.412)');
  {
    const g10 = TH.threadDims('iso', 'M10');
    const a = TH.reliefSpec({ form: 'iso' }, g10, true, 5);
    ok(near(a.width, 4.5, 1e-12) && near(a.dia, 8.376 - 0.45, 1e-3) && near(a.radius, 0.75, 1e-12), `M10 shaft starting values: width ${a.width}, Ø${a.dia.toFixed(3)}, corner ${a.radius}`);
    const bo = TH.reliefSpec({ form: 'iso' }, g10, false, 4.25);
    ok(near(bo.dia, 10 + 0.45, 1e-12), 'a bore: the groove is over the major diameter by 0.3 pitch: Ø' + bo.dia);
    const cl = TH.reliefSpec({ form: 'iso', modelled: true, clearance: 0.1 }, g10, true, 5);
    ok(near(cl.dia, a.dia - 0.2, 1e-9), 'a modelled thread\'s clearance moves the groove diameter like the profile');
    const sq4 = TH.customSpec({ form: 'sq', pitch: 4, starts: 4 }, 20, true).spec;
    const b4 = TH.reliefSpec({ form: 'sq', starts: 4 }, TH.threadDims('sq', sq4), true, 10);
    ok(near(b4.width, 48, 1e-12) && near(b4.radius, 2, 1e-12), `4-start square, pitch 4: width ${b4.width} = 3 × lead 16, corner ${b4.radius}`);
    const typed = TH.reliefSpec({ form: 'iso', relief: { width: 6, dia: 7, radius: 9 } }, g10, true, 5);
    ok(typed.width === 6 && typed.dia === 7 && near(typed.radius, 1.5, 1e-12), 'typed sizes are kept; the corner radius is held to the groove\'s depth below the face (1.5)');
    const err = (f, ext, r, full, run) => TH.reliefSpec(f, g10, ext, r, full, run).error || '';
    ok(/wider than the face|only 10/.test(err({ relief: { width: 50 } }, true, 5, 10, 10)), 'a width longer than the face is refused in words');
    ok(/smaller than the shaft/.test(err({ relief: { dia: 11 } }, true, 5, 40, 40)), 'a groove wider than the shaft: ' + err({ relief: { dia: 11 } }, true, 5, 40, 40));
    ok(/larger than the bore/.test(err({ relief: { dia: 8 } }, false, 4.25, 20, 20)), 'a bore groove not over the bore is refused');
    ok(/less than one pitch/.test(err({ relief: { width: 9 } }, true, 5, 40, 10)), 'a groove that leaves under one pitch of thread is refused');
    ok(err({}, true, 5, 40, 40) === '', 'no error with the starting values');

    // the reader
    const th = (x) => { const { part, th: f } = boss({ form: 'iso', size: 'auto', length: null, modelled: false, ...x }, 10); return { part, f }; };
    const w = th({ relief: { width: 6, dia: 7 } });
    const txt = P.toJSON(w.part), back = P.readPart(txt).features.find((f) => f.type === 'thread');
    ok(JSON.parse(txt).version === 38 && back.relief.width === 6 && back.relief.dia === 7 && !('radius' in back.relief) && P.fileVersion(w.part) === 38, 'a groove saves with its typed sizes (version 38) and reads back, a field left out stays out');
    ok(!('relief' in JSON.parse(P.toJSON(th({}).part)).features.find((f) => f.type === 'thread')) && P.fileVersion(th({}).part) === 3, 'a thread without a groove saves with no relief key and the old version');
    ok(TH.usesThreadRelief(w.part) && !TH.usesThreadRelief(th({}).part), 'usesThreadRelief tells the file needs the newer PartCraft');
    const refuse = (mut) => { const j = JSON.parse(txt); mut(j.features.find((f) => f.type === 'thread')); try { P.readPart(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    const bad = [refuse((f) => { f.relief = 5; }), refuse((f) => { f.relief = [1]; }), refuse((f) => { f.relief = { width: 0 }; }), refuse((f) => { f.relief = { dia: 1001 }; }), refuse((f) => { f.relief = { radius: 'x' }; }), refuse((f) => { f.relief = { depth: 1 }; }), refuse((f) => { f.relief = null; })];
    ok(bad.every((m) => /relief groove sizes are bad/.test(m)), 'tampered relief (not an object, an array, 0, too big, text, an unknown key, null) is refused');
    ok(refuse((f) => { f.relief = { width: 1 }; }) === '', 'one field alone is fine');
    ok(TH.threadCallout('iso', 'M10', { external: true, length: 15.5, relief: { width: 4.5, dia: 7.926 } }) === 'M10×1.5 - 6g, thread 15.5 long, relief groove 4.5 × Ø7.926', 'the callout: ' + TH.threadCallout('iso', 'M10', { external: true, length: 15.5, relief: { width: 4.5, dia: 7.926 } }));

    // the mesh kernel: a Ø10 × 40 shaft on the head (the boss fixture's block stands in for the head)
    const base = boss(null, 10);
    const sh = boss({ form: 'iso', size: 'auto', length: null, modelled: false, relief: {} }, 10);
    const r1 = K.regenerate(sh.part, M), rec = r1.threads.get(sh.th.id);
    ok(r1.results.get(sh.th.id).status === 'ok' && r1.stats.bodies === 1 && r1.stats.genus === 0, 'cosmetic with a groove builds one body ' + why(r1));
    // the ring's volume: the faceted face's area less the groove's circle, over the width, less the two rounded corners
    const seg = sh.part.resolution, facetA = (rr) => 0.5 * seg * rr * rr * Math.sin(2 * Math.PI / seg), cornerA = (1 - Math.PI / 4) * a.radius ** 2;
    const lost = base.r0.stats.volume - r1.stats.volume, want = (facetA(5) - Math.PI * (a.dia / 2) ** 2) * 4.5 - 2 * cornerA * 2 * Math.PI * (a.dia / 2 + 0.2234 * a.radius);
    ok(rel(lost, want, 0.01), `the ring is cut: ${lost.toFixed(2)} mm³ of ${want.toFixed(2)} (1 %)`);
    ok(near(rec.list[0].depth, 15.5, 1e-9) && near(rec.list[0].relief.width, 4.5, 1e-12) && near(rec.list[0].relief.at, 15.5, 1e-9) && near(rec.list[0].relief.r, 0.75, 1e-12) && rec.callout === 'M10×1.5 - 6g, thread 15.5 long, relief groove 4.5 × Ø7.926', 'the thread record is the shortened run with the groove: ' + rec.callout);
    const names = r1.faces.map((f) => f.name);
    ok(names.includes(sh.th.id + '.relief:0') && names.includes(sh.th.id + '.rwall:0'), 'the groove floor and wall are named faces: ' + names.filter((n) => n.startsWith(sh.th.id)).join(', '));
    // the typed sizes, then clearing a field
    sh.th.relief = { width: 6, dia: 7 };
    const r2 = K.regenerate(sh.part, M);
    ok(r2.results.get(sh.th.id).status === 'ok' && base.r0.stats.volume - r2.stats.volume > lost, 'typed width 6 and diameter 7 cut a bigger groove');
    delete sh.th.relief.width; delete sh.th.relief.dia;
    ok(near(K.regenerate(sh.part, M).stats.volume, r1.stats.volume, 1e-9), 'clearing the fields goes back to the starting values');
    // modelled: the helical thread stops at the groove, one closed solid
    const mod = boss({ form: 'iso', size: 'auto', length: null, modelled: true, clearance: 0.1, relief: {} }, 10);
    const noRelief = boss({ form: 'iso', size: 'auto', length: null, modelled: true, clearance: 0.1 }, 10);
    const rm = K.regenerate(mod.part, M), rn = K.regenerate(noRelief.part, M);
    ok(rm.results.get(mod.th.id).status === 'ok' && rm.stats.bodies === 1 && rm.stats.genus === 0, 'modelled with a groove: one closed solid ' + why(rm));
    const modelA = TH.reliefSpec({ form: 'iso', modelled: true, clearance: 0.1 }, g10, true, 5);
    ok(rm.stats.volume < rn.stats.volume && rm.stats.volume > 0, `the modelled thread over the groove's length is gone: ${(rn.stats.volume - rm.stats.volume).toFixed(1)} mm³ less than without the groove (Ø${modelA.dia.toFixed(2)})`);
    const tf = rm.faces.filter((f) => f.type === 'thread');
    ok(tf.length === 1 && tf[0].name === mod.th.id + '.thread:0' && near(tf[0].t1 ?? tf[0].axis?.t1 ?? 15.5, 15.5, 1e-6) && near(rm.threads.get(mod.th.id).list[0].depth, 15.5, 1e-9), 'the helical face is the thread run to the groove (15.5 long, not 20)');
    // an error on the feature, the part before it still builds
    mod.th.relief = { dia: 11 };
    const re = K.regenerate(mod.part, M);
    ok(re.results.get(mod.th.id).status === 'error' && /smaller than the shaft/.test(re.results.get(mod.th.id).message) && re.results.get(P.featureById(mod.part, mod.part.features[mod.part.features.length - 2].id).id).status === 'ok', 'a groove wider than the shaft: the feature says so, the extrude before it builds');
    // a blind bore in a block, the groove at its bottom
    const bp = P.newPart('Bore'); const b = F.blockSketch(40, 40);
    const s1 = P.addFeature(bp, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
    const e1 = P.addFeature(bp, 'extrude', { sketch: s1.id, depth: 30 });
    const ck = S.newSketch(); S.addCircle(ck, [20, 20], 4.25);
    const s2 = P.addFeature(bp, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: ck });
    P.addFeature(bp, 'extrude', { sketch: s2.id, depth: 20, op: 'cut' });
    const rb0 = K.regenerate(bp, M), cyl2 = rb0.faces.find((f) => f.type === 'cylinder');
    const bt = P.addFeature(bp, 'thread', { faces: [{ name: cyl2.name, at: cyl2.at }], form: 'iso', size: 'auto', length: null, modelled: false, relief: {} });
    const rb = K.regenerate(bp, M), brec = rb.threads.get(bt.id);
    const bspec = TH.reliefSpec({ form: 'iso' }, g10, false, 4.25);
    ok(rb.results.get(bt.id).status === 'ok' && rb.stats.bodies === 1 && rb.stats.genus === 0, 'the bore with a groove builds ' + why(rb));
    const bgot = rb0.stats.volume - rb.stats.volume, bwant = (Math.PI * (bspec.dia / 2) ** 2 - facetA(4.25)) * 4.5 - 2 * (1 - Math.PI / 4) * bspec.radius ** 2 * 2 * Math.PI * (bspec.dia / 2 - 0.2234 * bspec.radius);
    ok(bgot > 0 && rel(bgot, bwant, 0.01), `the bore's groove is cut at its bottom: ${bgot.toFixed(1)} mm³ of ${bwant.toFixed(1)}; wider than the thread (Ø${bspec.dia} over Ø10)`);
    ok(near(brec.list[0].depth, 15.5, 1e-6) && /deep, relief groove 4.5 × Ø10.45/.test(brec.callout) || /relief groove 4.5 × Ø10.45/.test(brec.callout), 'bore record and note: ' + brec.callout);
    // the exact kernel cuts the same ring (the thread itself stays cosmetic there)
    if (oc) {
      const B = await import(DEV + 'brep.js');
      const ex = boss({ form: 'iso', size: 'auto', length: null, modelled: false }, 10);
      const e0 = B.regenerateBrep(ex.part, oc), cyl3 = e0.faces.find((f) => f.type === 'cylinder');
      ex.th.faces = [{ name: cyl3.name, at: cyl3.at }];
      const e1 = B.regenerateBrep(ex.part, oc);
      ex.th.relief = {};
      const e2 = B.regenerateBrep(ex.part, oc), er = e2.threads.get(ex.th.id), nn = e2.faces.map((x) => x.name);
      const true0 = Math.PI * (a.dia / 2) ** 2, trueRing = (Math.PI * 25 - true0) * 4.5 - 2 * cornerA * 2 * Math.PI * (a.dia / 2 + 0.2234 * a.radius);
      ok(e2.results.get(ex.th.id).status === 'ok' && rel(e1.stats.volume - e2.stats.volume, trueRing, 0.005), `exact kernel: the groove is cut, ${(e1.stats.volume - e2.stats.volume).toFixed(2)} mm³ of ${trueRing.toFixed(2)} ${why(e2)}`);
      ok(near(er.list[0].depth, 15.5, 1e-9) && /relief groove 4.5 × Ø7.926/.test(er.callout) && nn.includes(ex.th.id + '.relief:0') && nn.includes(ex.th.id + '.rwall:0'), 'exact kernel: the record, the note and the named floor and wall: ' + er.callout + ' ' + er.list[0].depth + ' ' + e2.faces.filter((x) => x.type !== 'plane').map((x) => x.name + ':' + x.type + ':' + (x.r || '')).join(','));
    }
  }

  section('threads: the exact kernel (cosmetic)');
  if (!oc) skip('OpenCascade is not here: the exact kernel checks');
  else {
    const B = await import(DEV + 'brep.js');
    const { part, th } = boss({});
    const rb = B.regenerateBrep(part, oc);
    const cyl = rb.faces.find((f) => f.type === 'cylinder');
    th.faces = [{ name: cyl.name, at: cyl.at }];
    const r1 = B.regenerateBrep(part, oc), rec = r1.threads.get(th.id);
    ok(r1.results.get(th.id).status === 'ok' && rec?.callout === 'M10×1.5 - 6g, thread 20 long', 'the exact kernel: the same callout, cosmetic ' + why(r1) + ' ' + (rec?.callout ?? ''));
    th.modelled = true;
    const r2 = B.regenerateBrep(part, oc);
    ok(r2.results.get(th.id).status === 'ok' && /exact kernel shows this thread as cosmetic/.test(r2.results.get(th.id).warning || '') && near(r2.stats.volume, r1.stats.volume, 1e-6), 'modelled on the exact kernel: cosmetic, and says so');
  }
  free();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  let oc = null;
  if (fs.existsSync(OCCT)) { const { default: init } = await import(OCCT); oc = await init({ print: () => {}, printErr: () => {} }); }
  await runScrewThreadTests({ ok, section, oc });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
