/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stair-built-test.mjs — "Built as" on a stair (0.14 MW.523 lane 2): folded plate and cantilevered treads: the solids against a hand sum, a constant
 * plate thickness, separate treads, the wall-side problem, write / reread / IFC. DOM-free:  node bin/test-bimcraft.mjs --stair-built
 */
import fs from 'node:fs';
import path from 'node:path';

export async function builtMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + JSON.stringify(detail).slice(0, 600) + ')' : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const mod = (f) => import(path.join(APP, f));
  const ST = await mod('res-stair.js'), DC = await mod('design-checks.js'), DR = await mod('design-read.js');
  const I18 = await mod('i18n.js'), { IfcEditor } = await mod('ifc-edit.js'), N = await mod('new-model.js'), OPS = await mod('model-ops.js');
  I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const area = (p) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + (q[0] * r[1] - r[0] * q[1]); }, 0) / 2);
  const base = { kind: 'straight', start: [0, 0], angle: 0, height: 3000, width: 914.4, riserMax: 177.8, tread: 254, railings: 'both', railHeight: 914.4 };
  const vol = (L) => L.pieces.reduce((s, pc) => s + (pc.kind === 'landing' ? [pc] : pc.treads || []).reduce((q, t) => q + (t.solids || [{ poly: t.poly, h: L.riser }]).reduce((u, b) => u + area(b.poly) * b.h, 0), 0), 0);
  const n = 17, r = 3000 / n, d = 254, w = 914.4, T = 16;

  console.log('== solid is as before; folded plate 150');
  const S = ST.stairLayout(base), F = ST.stairLayout({ ...base, built: 'folded', plate: 150 });
  ok(!S.built && near(vol(S), T * d * w * r, 1), 'solid: no build-up, volume = steps x going x width x riser', vol(S));
  const hand = T * d * w * 150 + 150 * w * (r - 150 + (T - 1) * r);   // 16 slabs + 16 strips (the first one runs from the floor, the rest a riser each)
  ok(near(vol(F), hand, 5), 'folded 150: volume equals the hand sum', [vol(F), hand]);
  // a plate of t has a section of t x (going + riser) a step; today's solid steps are one riser deep (going x riser): the plate is lighter only under t = going x riser / (going + riser)
  const F80 = ST.stairLayout({ ...base, built: 'folded', plate: 80 });
  ok(vol(F80) < vol(S) && vol(F) > vol(S) && 150 > d * r / (d + r), 'folded 80 is lighter than solid; 150 is heavier than the solid steps (limit ' + Math.round(d * r / (d + r)) + ')', [vol(F80), vol(S), vol(F)]);
  const all = F.pieces[0].treads.flatMap((t) => t.solids);
  ok(all.filter((b) => near(b.h, 150, 1e-6)).length >= T && all.every((b) => b.h > 0), 'every slab is 150 thick, every strip has height');
  // section along the walk line: the plate must be 150 thick both up (strip depth) and across (slab) — the strip is 150 deep in the walking direction
  const strip = F.pieces[0].treads[3].solids[1], xs = strip.poly.map((q) => q[0]);
  ok(near(Math.max(...xs) - Math.min(...xs), 150, 1e-6), 'a riser strip is 150 deep (plate thickness in both directions)');
  const sl = F.pieces[0].treads[3].solids[0];
  ok(near(sl.z0 + sl.h, 4 * r, 1e-6), 'slab top is the step height');
  ok(near(strip.z0, 3 * r - 150, 1e-6) && near(strip.z0 + strip.h, 4 * r - 150, 1e-6), 'the strip runs from under the step before to under this step: the underside is stepped');
  ok(F.built.gap === null && F.built.mode === 'folded', 'no open gap on a folded plate');

  console.log('== cantilevered treads 60, wall on the left');
  const C = ST.stairLayout({ ...base, built: 'cantilever', plate: 60, wallSide: 'left', embed: 100 });
  const ts = C.pieces[0].treads;
  ok(ts.every((t) => t.solids.length === 1 && near(t.solids[0].h, 60, 1e-6)), 'one 60 slab per tread, no risers');
  ok(near(vol(C), T * d * (w + 100) * 60, 1), 'volume = 16 treads x going x (width + 100 into the wall) x 60', vol(C));
  const ymax = Math.max(...ts[0].solids[0].poly.map((q) => q[1])), ymin = Math.min(...ts[0].solids[0].poly.map((q) => q[1]));
  ok(near(ymax, w / 2 + 100, 1e-6) && near(ymin, -w / 2, 1e-6), 'wall side Left: the tread goes 100 into the wall on the left only', [ymin, ymax]);
  const CR = ST.stairLayout({ ...base, built: 'cantilever', plate: 60, wallSide: 'right', embed: 100 });
  ok(near(Math.min(...CR.pieces[0].treads[0].solids[0].poly.map((q) => q[1])), -w / 2 - 100, 1e-6), 'wall side Right: into the wall on the right');
  ok(near(C.built.gap, r - 60, 1e-6), 'the open gap is a riser less a tread', C.built.gap);
  ok(ts[0].poly.every((q) => Math.abs(q[1]) <= w / 2 + 1e-6), 'the plan polygon (what plan, cut and stairwell use) is unchanged');
  const rect = (z) => ts.filter((t) => near(t.solids[0].z0 + 60, z, 1e-6)).length;
  ok(ts.every((t, i) => i === 0 || t.solids[0].z0 > ts[i - 1].solids[0].z0 + 60), 'separate bodies: each tread clear of the next');
  ok(ST.stairLayout({ ...base, kind: 'spiral', built: 'folded' }).built === undefined, 'a spiral stair is always solid');
  for (const k of ['l', 'u', 'winder']) {
    for (const b of ['folded', 'cantilever']) { const X = ST.stairLayout({ ...base, kind: k, built: b }); ok(!X.error && !!X.built, k + ' ' + b + ' lays out'); }
  }
  const CV = ST.stairLayout({ ...base, kind: 'curved', start: [3000, 0], through: [0, 3000], end: [-3000, 0], built: 'cantilever', wallSide: 'left' });
  ok(CV.built.wall.filter(Boolean).length === 16 && CV.built.wall.every((q) => near(Math.hypot(q[0], q[1]), CV.curved.inner, 10)), 'curved, wall side Left (inner): each tread\'s wall point is on the inner edge');

  console.log('== write, reread, undo-able change, IFC');
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Built', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'a.ifc', now: new Date('2026-12-11T12:00:00Z') })));
  const lv = OPS.snapshotModel(ed).levels;
  const doOp = (o) => ed.modelChange(o, { label: 'x', verb: '' });
  const { ModelWriter } = await mod('model-write.js');
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  doOp(ST.placeStair({ level: lv[0].guid, kind: 'straight', start: [0, 0], angle: 0, width: 914.4, riserMax: 177.8, railings: 'both', well: false }));
  let st = ST.readStairs(W())[0];
  const itemsOf = (id) => { const l = ed.api.GetLine(ed.mid, id, false), sh = ed.api.GetLine(ed.mid, l.Representation.value, false), rep = ed.api.GetLine(ed.mid, sh.Representations[0].value, false); return rep.Items.length; };
  const flightOf = (s) => s.parts.find((p) => ed.api.GetLineType(ed.mid, p) === WebIFC.IFCSTAIRFLIGHT);
  ok(st.built === 'solid' && itemsOf(flightOf(st)) === 16, 'a new stair is solid: 16 blocks', [st.built, itemsOf(flightOf(st))]);
  // the flight's own volume quantity (m³): what a schedule lists
  const volOf = (s) => { const w = W(), d = w.defNamed(flightOf(s), 'Qto_StairFlightBaseQuantities'); for (const h of d?.line.Quantities || []) { const q = ed.api.GetLine(ed.mid, h.value, false); if (String(q.Name?.value) === 'NetVolume') return Number(q.VolumeValue.value); } return null; };
  const handSolid = () => { const L = ST.stairLayout({ ...st, height: 3000 }); return L.treads * L.tread * st.width * L.riser / 1e9; };
  const solidVol = volOf(st);
  ok(solidVol !== null && near(solidVol, handSolid(), 1e-4), 'the flight carries NetVolume: steps x going x width x riser', [solidVol, handSolid()]);
  doOp(ST.changeStair(st.guid, { built: 'folded' }));
  st = ST.readStairs(W())[0];
  ok(st.built === 'folded' && itemsOf(flightOf(st)) === 32 && near(st.plate, 0, 1e-6), 'Built as folded: 16 slabs + 16 strips; thickness left to the default (150)', [st.built, itemsOf(flightOf(st)), st.plate]);
  doOp(ST.changeStair(st.guid, { plate: 120 }));
  st = ST.readStairs(W())[0];
  ok(near(st.plate, 120, 0.01), 'the thickness reads back', st.plate);
  doOp(ST.changeStair(st.guid, { plate: 80 }));
  st = ST.readStairs(W())[0];
  ok(volOf(st) > 0 && volOf(st) < solidVol, 'folded, 80 thick: the scheduled volume is smaller than Solid', [volOf(st), solidVol]);
  doOp(ST.changeStair(st.guid, { built: 'cantilever', wallSide: 'left' }));
  st = ST.readStairs(W())[0];
  ok(st.built === 'cantilever' && st.wallSide === 'left' && itemsOf(flightOf(st)) === 16 && near(st.plate, 0, 1e-6), 'cantilevered: 16 separate treads, a new mode starts at its own thickness', [st.built, st.plate]);
  const stl = ed.api.GetLine(ed.mid, st.id, false);
  ok(String(stl.PredefinedType?.value) === 'STRAIGHT_RUN_STAIR', 'the IFC kind stays STRAIGHT_RUN_STAIR (no new class)');
  doOp(ST.changeStair(st.guid, { kind: 'spiral' }));
  st = ST.readStairs(W())[0];
  ok(st.built === 'solid', 'turned into a spiral it is solid again');
  doOp(ST.changeStair(st.guid, { kind: 'straight', built: 'cantilever', plate: 60, wallSide: 'left', embed: 100 }));
  const bytes = ed.save ? ed.save() : null;

  console.log('== Check design: a cantilevered stair with no wall');
  let input = DR.readDesignInput(ed, { t: I18.t });
  let res = DC.runDesignChecks(input, {});
  const f0 = res.findings.find((f) => f.kind === 'cantnowall');
  ok(f0 && /no wall/.test(I18.t('dc.f.cantnowall.title', f0.vars)), 'no wall on its side: listed in words', res.findings.map((f) => f.kind));
  doOp(OPS.drawWallPath({ guids: [], storey: lv[0].guid, points: [[-500, 540], [5000, 540]], typeKey: 'ext-2x6', height: 3000 }));
  input = DR.readDesignInput(ed, { t: I18.t });
  res = DC.runDesignChecks(input, {});
  ok(!res.findings.some((f) => f.kind === 'cantnowall'), 'a wall along the left side: no problem', [input.stairs[0].cant, input.walls?.length]);
  doOp(ST.changeStair(ST.readStairs(W())[0].guid, { wallSide: 'right' }));
  res = DC.runDesignChecks(DR.readDesignInput(ed, { t: I18.t }), {});
  ok(res.findings.some((f) => f.kind === 'cantnowall'), 'wall side Right with the wall on the left: listed again');
  doOp(ST.changeStair(ST.readStairs(W())[0].guid, { built: 'folded' }));
  res = DC.runDesignChecks(DR.readDesignInput(ed, { t: I18.t }), {});
  ok(!res.findings.some((f) => f.kind === 'cantnowall'), 'a folded plate needs no wall');

  console.log('== a rule set\'s own open-riser limit');
  const CK = await import(path.join(APP, 'addons/regs/lib/check.js'));
  const prof = (v) => ({ rule: (id) => (id === 'stair.riser.open.max' && v != null ? { id, op: '<=', unit: 'mm', label: 'Open riser', clause: 'x', value: v } : null) });
  const rows = (v) => CK.stairRows([{ guid: 'g', kind: 'straight', width: w, railings: 'none', layout: C }], prof(v));
  ok(rows(null).length === 0, 'a pack with no open-riser rule: no row (no figure of ours)');
  const rr = rows(100);
  ok(rr.length === 1 && rr[0].ok === false && near(rr[0].found, r - 60, 1e-6), 'a pack with the rule: the gap is checked against it', rr);
  console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
