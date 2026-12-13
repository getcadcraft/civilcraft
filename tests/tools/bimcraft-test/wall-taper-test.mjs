/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wall-taper-test.mjs — a wall thicker at one end than the other (FX.1069, message s-2668), DOM-free. Run through the corners suite:
 *   node bin/test-bimcraft.mjs --corners
 * Hand-worked numbers (a wall along x from (0,0) to (4000,0), 300 mm at the start, 450 mm at the end, the LEFT face straight):
 *   mean 375 -> centre line 187.5 from the straight face; the free (right) face runs from y = -112.5 at x = 0 to y = -262.5 at x = 4000;
 *   plan area = (300 + 450) / 2 x 4000 = 1 500 000 mm2; volume at 2700 = 4 050 000 000 mm3.
 *   L corner with a 300 mm wall going up from (4000, 0): inner point (3850, 187.5) (the straight face meets the neighbour's left face);
 *   outer point (4150, y) with y = -112.5 - 150 x (4150 / 4000)... = -112.5 - 0.0375 x 4150 = -268.125 (the slanted face meets the neighbour's right face).
 *   wall 1 polygon (0,-112.5) (4150,-268.125) (3850,187.5) (0,187.5): shoelace 2 x area = 466 875 + 1 810 406.25 + 721 875 = 2 999 156.25.
 */
import path from 'node:path';

export async function taperChecks({ APP, WebIFC, IfcModel, quiet, ok, near, chain, rot, overlap, polyArea, cutGap }) {
  const MW = await import(path.join(APP, 'model-walls.js'));
  const TP = await import(path.join(APP, 'wall-taper.js'));
  const D2R = Math.PI / 180;
  const has = (poly, p, e = 0.01) => poly.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= e);
  const turned = (R) => (p) => rot(p, R);

  console.log('== a tapered wall: the outline');
  for (const R of [0, 4]) {
    const T = turned(R), w = { key: 'a', a: T([0, 0]), b: T([4000, 0]), t: 375, ts: 300, te: 450, fix: 'left' };
    const p = MW.wallOutlines([w]).get('a');
    ok(p.length === 4 && near(polyArea(p), 1500000, 0.01), `straight face left, ${R} deg: a trapezoid of (300 + 450) / 2 x 4000 = 1 500 000 mm2`, polyArea(p));
    ok(has(p, T([0, 187.5])) && has(p, T([4000, 187.5])) && has(p, T([0, -112.5])) && has(p, T([4000, -262.5])), `straight face left, ${R} deg: corners (0, 187.5) (4000, 187.5) (0, -112.5) (4000, -262.5)`, p);
    const m = { ...w, fix: 'right' }, pm = MW.wallOutlines([m]).get('a');
    ok(near(polyArea(pm), 1500000, 0.01) && has(pm, T([0, -187.5])) && has(pm, T([4000, -187.5])) && has(pm, T([0, 112.5])) && has(pm, T([4000, 262.5])), `straight face right, ${R} deg: mirrored (free face at +112.5 then +262.5)`, pm);
  }
  { const w = { key: 'a', a: [0, 0], b: [4000, 0], t: 375, ts: 300, te: 450, fix: 'left' }, p = MW.wallOutlines([w]).get('a');
    ok(near(polyArea(p) * 2700, 4.05e9, 1), 'volume at 2700 mm = 4 050 000 000 mm3 (mean x length x height)');
    const f = TP.taperFaces(w);
    ok(near(f.yl0, 187.5) && near(f.yr0, -112.5) && near(f.yr1, -262.5), 'taperFaces: left 187.5, right -112.5 then -262.5', f);
    ok(near(TP.thicknessAt({ ...w, len: 4000 }, 1000), 337.5) && near(TP.thicknessAt({ ...w, len: 4000 }, 4000), 450) && near(TP.thicknessAt({ t: 200 }, 10), 200), 'thicknessAt: 337.5 at a quarter, 450 at the end, a uniform wall its own');
    ok(TP.thicknessText(w) === '300 to 450' && TP.thicknessText({ t: 200 }) === '200', 'thicknessText says "300 to 450" for a taper and one number for a plain wall');
  }

  console.log('== a tapered wall at a corner, a T and in line');
  for (const R of [0, 4]) {
    const T = turned(R), w1 = { key: 'a', a: T([0, 0]), b: T([4000, 0]), t: 375, ts: 300, te: 450, fix: 'left' }, w2 = { key: 'b', a: T([4000, 0]), b: T([4000, 3000]), t: 300 };
    const o = MW.wallOutlines([w1, w2]), p1 = o.get('a'), p2 = o.get('b');
    ok(has(p1, T([3850, 187.5])) && has(p1, T([4150, -268.125])), `L corner, ${R} deg: mitre points (3850, 187.5) and (4150, -268.125) on the slanted face`, p1);
    ok(near(polyArea(p1), 2999156.25 / 2, 0.01), `L corner, ${R} deg: the tapered wall's area is 1 499 578.125 mm2 (hand worked)`, polyArea(p1));
    ok(overlap([p1, p2]) <= 1 && cutGap(o, w1, 'b', w2, 'a') <= 0.01, `L corner, ${R} deg: no overlap, one shared end cut`, [overlap([p1, p2]), cutGap(o, w1, 'b', w2, 'a')]);
    // the straight face on the OUTSIDE of the turn: fix right, the neighbour turns left
    const w1r = { ...w1, fix: 'right' }, o2 = MW.wallOutlines([w1r, w2]);
    ok(overlap([...o2.values()]) <= 1 && cutGap(o2, w1r, 'b', w2, 'a') <= 0.01, `L corner, ${R} deg, straight face on the other side: closed`, cutGap(o2, w1r, 'b', w2, 'a'));
    // a turn to the right and a 60 degree corner
    for (const turn of [-90, 120, -120, 60]) {
      const th = turn * D2R, w3 = { key: 'c', a: T([4000, 0]), b: T([4000 + 3000 * Math.cos(th), 3000 * Math.sin(th)]), t: 300 }, o3 = MW.wallOutlines([w1, w3]);
      ok(overlap([...o3.values()]) <= 1 && cutGap(o3, w1, 'b', w3, 'a') <= 0.01, `L corner, ${R} deg, the other wall turns ${turn}: closed, no overlap`, [overlap([...o3.values()]), cutGap(o3, w1, 'b', w3, 'a')]);
    }
    // in line: the next wall continues straight, 300 mm: the step stays square (no wedge, no overlap)
    const w4 = { key: 'd', a: T([4000, 0]), b: T([8000, 0]), t: 300 }, o4 = MW.wallOutlines([w1, w4]), p4 = o4.get('d');
    ok(overlap([o4.get('a'), p4]) <= 1 && near(polyArea(o4.get('a')), 1500000, 0.01) && near(polyArea(p4), 1200000, 0.01) && o4.get('a').filter((q) => near(rot(q, -R)[0], 4000, 1e-6)).length === 2 && p4.filter((q) => near(rot(q, -R)[0], 4000, 1e-6)).length === 2, `in line, ${R} deg: a square end at the step, areas 1 500 000 and 1 200 000`, [polyArea(o4.get('a')), polyArea(p4)]);
    // a T: the stem comes from the free-face side and stops on the slanted face
    const st = { key: 's', a: T([2000, -1500]), b: T([2000, 0]), t: 300 }, o5 = MW.wallOutlines([w1, st]), ps = o5.get('s');
    ok(has(ps, T([1850, -181.875])) && has(ps, T([2150, -193.125])), `T on the slanted face, ${R} deg: the stem ends at (1850, -181.875) and (2150, -193.125)`, ps);
    ok(overlap([o5.get('a'), ps]) <= 1, `T on the slanted face, ${R} deg: no overlap`, overlap([o5.get('a'), ps]));
    // two tapered walls at a corner, one of them with the straight face the other way
    const w6 = { key: 'e', a: T([4000, 0]), b: T([4000, 3000]), t: 300, ts: 250, te: 350, fix: 'right' }, o6 = MW.wallOutlines([w1, w6]);
    ok(overlap([...o6.values()]) <= 1 && cutGap(o6, w1, 'b', w6, 'a') <= 0.01, `two tapered walls at a corner, ${R} deg: closed, no overlap`, [overlap([...o6.values()]), cutGap(o6, w1, 'b', w6, 'a')]);
    // a chain of three: a taper in the middle of a step (the survey case)
    const ch = chain([[0, 4000, 300], [90, 150, 300], [-90, 4000, 300]], R);
    ch[2] = { ...ch[2], ts: 300, te: 380, t: 340, fix: 'left' };
    const o7 = MW.wallOutlines(ch);
    ok(overlap([...o7.values()]) <= 1 && cutGap(o7, ch[1], 'b', ch[2], 'a') <= 0.01 && cutGap(o7, ch[0], 'b', ch[1], 'a') <= 0.01, `a step whose second wall is tapered, ${R} deg: both corners closed, no overlap`, [overlap([...o7.values()])]);
  }

  console.log('== clean values: typed entry and file data');
  { const L = [{ mat: 'gypsum', t: 12.5 }, { mat: 'studs', t: 100, core: true }, { mat: 'gypsum', t: 12.5 }];
    ok(TP.cleanTaper({ ts: 300, te: 450, fix: 'left' }, L).ts === 300, 'cleanTaper: good values kept');
    ok(TP.cleanTaper({ ts: 300, te: 300 }) === null, 'cleanTaper: equal ends = no taper');
    ok(TP.cleanTaper({ ts: NaN, te: 300 }).error === 'wall.taper.err.number' && TP.cleanTaper({ ts: 'x', te: 300 }).error && TP.cleanTaper({ ts: Infinity, te: 300 }).error, 'cleanTaper: NaN, text and infinity refused');
    ok(TP.cleanTaper({ ts: 5, te: 300 }).error === 'wall.taper.err.min' && TP.cleanTaper({ ts: -20, te: 300 }).error === 'wall.taper.err.min' && TP.cleanTaper({ ts: 300, te: 2001 }).error === 'wall.taper.err.max', 'cleanTaper: under 20 mm, negative and over 2000 mm refused');
    ok(TP.cleanTaper({ ts: 30, te: 300 }, L).error === 'wall.taper.err.layers' && TP.cleanTaper({ ts: 40, te: 300 }, L).ts === 40, 'cleanTaper: the finishes (25 mm) plus a 10 mm core is the least a type takes');
    const a = TP.layersAtEnds(L, 125, 325);
    ok(near(a.a[1].t, 100) && near(a.b[1].t, 300) && a.a[0].t === 12.5 && a.b[2].t === 12.5, 'layersAtEnds: finishes keep 12.5, the core is 100 then 300');
    ok(TP.layersAtEnds(L, 30, 300) === null, 'layersAtEnds: refused when the finishes alone are thicker'); }
  { const w = { key: 'z', a: [0, 0], b: [4000, 0], t: 300, ts: NaN, te: 400, fix: 'left' }, p = MW.wallOutlines([w]).get('z');
    ok(p && near(polyArea(p), 1200000, 0.01), 'a row with a junk thickness is the one-thickness wall (4 corners, 1 200 000 mm2)'); }

  console.log('== in the model: write, read, body, save and reopen');
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const OP = await import(path.join(APP, 'model-openings.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const text = N.newBuilding({ name: 'Taper', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 't.ifc', now: new Date('2026-12-11T12:00:00Z') });
  let ed = await boot(new TextEncoder().encode(text));
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0];
  const walls = () => MW.readWalls(W());
  const row = (x) => ({ key: x.guid, a: x.a, b: x.b, t: x.t, bulge: x.bulge, off: x.joinOff, ts: x.ts, te: x.te, fix: x.fix });
  const outlines = () => MW.wallOutlines(walls().map(row));
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [4000, 0] }, { a: [4000, 0], b: [4000, 3000] }], typeKey: 'concrete-200', height: 2700, extSide: 'right' }));
  let [w1, w2] = walls();
  ok(!w1.ts && w1.t === 200, 'a drawn wall is one thickness (no ts / te): 200 mm');
  const base = outlines().get(w1.guid), baseArea = Math.abs(polyArea(base));
  // refusals first: nothing is written
  for (const [tp, key] of [[{ ts: 5, te: 300 }, 'wall.taper.err.min'], [{ ts: 300, te: 2500 }, 'wall.taper.err.max'], [{ ts: NaN, te: 300 }, 'wall.taper.err.number']]) {
    let err = null; try { ed.modelChange(OPS.changeWall(w1.guid, { taper: tp })); } catch (e) { err = e; }
    ok(err && err.key === key && !walls()[0].ts, `refused ${JSON.stringify(tp)}: ${key}, the wall is unchanged`, err && err.message);
  }
  ed.modelChange(OPS.changeWall(w1.guid, { taper: { ts: 200, te: 400 } }), { label: 'Taper' });
  [w1, w2] = walls();
  ok(w1.ts === 200 && w1.te === 400 && w1.fix === 'right' && w1.t === 300, 'tapered 200 to 400: ts 200, te 400, the straight face is the outside (right), t = mean 300', [w1.ts, w1.te, w1.fix, w1.t]);
  let o = outlines(), p1 = o.get(w1.guid);
  const alone = Math.abs(polyArea(MW.wallOutlines([{ key: 'x', a: w1.a, b: w1.b, t: w1.t, ts: w1.ts, te: w1.te, fix: w1.fix }]).get('x')));
  ok(near(alone, 300 * 4000, 0.5) && Math.abs(polyArea(p1)) < 1200000 && Math.abs(polyArea(p1)) > 1199000, 'plan area alone = mean 300 x 4000 = 1 200 000 mm2 (at the corner the mitre takes a little: 1 199 750)', [alone, polyArea(p1)]);
  { const st = MW.storedShape(W(), w1.id); ok(st && near(Math.abs(polyArea(st.points)), Math.abs(polyArea(p1)), 0.01), 'the IFC body is the plan outline (the true shape, area equal)', st && polyArea(st.points));
    const q = W().readPset(w1.id, 'Qto_WallBaseQuantities') || {}; }
  // the straight face did not move: the outside (right) face of a wall drawn on the centre line with 200 mm was at y = -100
  ok(p1.some((q) => near(q[1], -100, 0.01)) && p1.filter((q) => near(q[1], -100, 0.01)).length === 2, 'the straight (right) face stayed at y = -100', p1);
  ok(overlap([...o.values()]) <= 1 && cutGap(o, w1, 'b', w2, 'a') <= 0.01, 'the corner with the neighbour is closed after the taper', cutGap(o, w1, 'b', w2, 'a'));
  // a door in the tapered wall: depth = the thickness where it stands
  const wid = 900;
  ed.modelChange(OPS.placeOpening({ wall: w1.guid, typeKey: 'door-single', offset: 1000, width: wid, height: 2100 }), { label: 'Door' });
  const op = OP.readOpenings(W())[0], fit = OP.openingFit(walls()[0], op);
  ok(op && near(fit.t, 200 + 200 * (1000 + 450) / 4000, 0.01), `the door's depth is the thickness at its middle (x = 1450): ${fit.t.toFixed(3)} (hand: 200 + 200 x 1450 / 4000 = 272.5)`, fit.t);
  // save and reopen
  const bytes = ed.save();
  ed = await boot(bytes);
  const [r1, r2] = walls();
  ok(r1.ts === 200 && r1.te === 400 && r1.fix === 'right' && near(r1.t, 300), 'reopened: the two values are back', [r1.ts, r1.te, r1.fix, r1.t]);
  ok(near(Math.abs(polyArea(outlines().get(r1.guid))), Math.abs(polyArea(p1)), 0.01) && near(Math.abs(polyArea(MW.storedShape(W(), r1.id).points)), Math.abs(polyArea(p1)), 0.01), 'reopened: the outline and the stored body are the same trapezoid as before saving');
  // the wall's own properties
  const ps = W().readPset(r1.id, 'CadCraft_Wall');
  ok(near(Number(ps.ThicknessStart), 200) && near(Number(ps.ThicknessEnd), 400) && near(Number(ps.Thickness), 300), 'CadCraft_Wall holds ThicknessStart 200, ThicknessEnd 400 and Thickness 300 (the mean: an older build reads one thickness)', ps);
  // back to one thickness
  ed.modelChange(OPS.changeWall(r1.guid, { taper: null }), { label: 'One thickness' });
  const b1 = walls()[0], ob = outlines().get(b1.guid);
  ok(!b1.ts && near(b1.t, 200) && near(Math.abs(polyArea(ob)), baseArea, 0.5) && ob.filter((q) => near(q[1], -100, 0.01)).length === 2, 'back to one thickness: 200 mm, the straight face still at y = -100, the old area');
  // equal ends = one thickness, a derived type
  ed.modelChange(OPS.changeWall(b1.guid, { taper: { ts: 250, te: 250 } }), { label: 'Same' });
  ok(!walls()[0].ts && near(walls()[0].t, 250), 'equal ends make the wall one thickness (250 mm)', walls()[0].t);
  // a type whose finishes are thicker than the small end: refused, nothing changes
  ed.modelChange(OPS.changeWall(walls()[0].guid, { typeKey: 'int-2x4' }), { label: 'Type' });
  { let err = null; try { ed.modelChange(OPS.changeWall(walls()[0].guid, { taper: { ts: 30, te: 200 } })); } catch (e) { err = e; }
    ok(err && err.key === 'wall.taper.err.layers', 'a wall whose finishes (25.4 mm) leave under 10 mm of core at the small end: refused with its message', err && err.message); }
  // a curved wall refuses
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 6000], b: [4000, 6000], bulge: 0.3 }], typeKey: 'concrete-200', height: 2700 }));
  { const cw = walls().find((x) => x.bulge); let err = null; try { ed.modelChange(OPS.changeWall(cw.guid, { taper: { ts: 200, te: 300 } })); } catch (e) { err = e; }
    ok(err && err.key === 'wall.taper.err.arc', 'a curved wall refuses a taper, with its message', err && err.message); }

  console.log('== a compound wall: layers take the variation, the plan layers fill the outline');
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 9000], b: [4000, 9000] }], typeKey: 'ext-300', height: 2700 }));
  { const cw = walls().find((x) => x.typeKey === 'ext-300');
    ed.modelChange(OPS.changeWall(cw.guid, { taper: { ts: 300, te: 450 } }), { label: 'Taper' });
    const c2 = walls().find((x) => x.guid === cw.guid), o = outlines(), env = Math.abs(polyArea(o.get(c2.guid)));
    ok(c2.ts === 300 && c2.te === 450 && near(env, 1500000, 0.01), 'ext-300 tapered 300 to 450: outline 1 500 000 mm2', env);
    const PG = await import(path.join(APP, 'wall-plan-graphics.js')), PM = await import(path.join(APP, 'project-materials.js'));
    const rows = PG.wallPlanGraphics([c2], o, [], PM.readMaterials(W()), { detail: 'medium' }), layers = rows[0].layers;
    const sum = layers.reduce((v, l) => v + l.polys.reduce((u, q) => u + Math.abs(polyArea(q)), 0), 0);
    ok(layers.length === 4 && near(sum, env, 0.01 * env), `the four layers fill the tapered outline (${sum.toFixed(0)} of ${env.toFixed(0)} mm2)`, [sum, env]);
    ok(near(layers[0].thicknessStart, 15) && near(layers[0].thicknessEnd, 15) && near(layers[2].thicknessStart, 175) && near(layers[2].thicknessEnd, 325), 'finishes keep 15 mm, the block takes 175 then 325 mm', layers.map((l) => [l.thicknessStart, l.thicknessEnd]));
    { const SG = await import(path.join(APP, 'wall-section-graphics.js')), cwall = { ...c2, key: c2.id, z: c2.z };
      for (const at of [1000, 3000]) {
        const sec = SG.wallSectionGraphics({ cuts: [], warnings: [], bounds: null }, [cwall], [], PM.readMaterials(W()), { dir: [1, 0], cut: { o: [at, 9000] }, detail: 'medium' }), row = sec.cuts[0];
        const xs = row ? row.loops.flatMap((l) => l.map((q) => q[0])) : [], width = xs.length ? Math.max(...xs) - Math.min(...xs) : -1, want = 300 + 150 * at / 4000;
        ok(row && near(width, want, 0.01) && row.layers.length === 4 && near(row.layers.reduce((v, l) => v + Math.abs(l.to - l.from), 0), want, 0.01) && sec.warnings.length === 0, `section cut at ${at}: the cut face is ${want} mm wide, the four layers add up to it, no warning`, [width, want, sec.warnings]);
        if (at === 1000) ok(near(Math.abs(row.layers[0].to - row.layers[0].from), 15, 0.01) && near(Math.abs(row.layers[2].to - row.layers[2].from), 175 + 150 * at / 4000, 0.01), 'section: the finish stays 15 mm, the block is 175 + 37.5 there', row.layers.map((l) => Math.abs(l.to - l.from))); } }
    ok(rows[0].boundaries.length === 3 && rows[0].boundaries.every((b) => b.paths.length === 1 && b.paths[0].length === 2), 'three layer lines, each one straight stretch', rows[0].boundaries.map((b) => b.paths.length)); }

  console.log('== split a tapered wall, a type that may not vary, the grips');
  { const WT = await import(path.join(APP, 'wall-tools.js'));
    ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 20000], b: [4000, 20000] }], typeKey: 'concrete-200', height: 2700, extSide: 'right' }));
    const w = walls().find((x) => x.a[1] === 20000);
    ed.modelChange(OPS.changeWall(w.guid, { taper: { ts: 200, te: 400 } }), { label: 'Taper' });
    const before = walls().find((x) => x.guid === w.guid);
    ed.modelChange(OPS.placeOpening({ wall: w.guid, typeKey: 'door-single', offset: 500, width: 900, height: 2100 }), { label: 'Door' });
    ed.modelChange(WT.splitWall(w.guid, { s: 2000 }), { label: 'Split' });
    const parts = walls().filter((x) => x.typeKey === 'concrete-200' && x.ts && Math.abs(x.a[1] - 20000) < 100).sort((p, q) => p.a[0] - q.a[0]);
    ok(parts.length === 2 && near(parts[0].ts, 200) && near(parts[0].te, 300) && near(parts[1].ts, 300) && near(parts[1].te, 400), 'split at 2000: the pieces are 200 to 300 and 300 to 400 (the wall is 200 + 200 x s / 4000 thick)', parts.map((x) => [x.ts, x.te]));
    const o2 = outlines(), faceY = (g) => o2.get(g).filter((q) => near(q[1], 19900, 0.01)).length;
    ok(parts.every((x) => faceY(x.guid) === 2), 'the straight (outside) face of both pieces is still the line y = 19900', parts.map((x) => faceY(x.guid)));
    ok(near(Math.abs(polyArea(o2.get(parts[0].guid))) + Math.abs(polyArea(o2.get(parts[1].guid))), Math.abs(polyArea(MW.wallOutlines([{ key: 'z', a: before.a, b: before.b, t: before.t, ts: 200, te: 400, fix: before.fix }]).get('z'))), 1.5), 'the two pieces add up to the wall (areas), within the corner mitre');
    const door = OP.readOpenings(W()).find((x) => x.kind === 'door' && x.wallGuid === parts[0].guid);
    ok(door && door.wallGuid === parts[0].guid && near(OP.openingFit(parts[0], door).t, 247.5, 0.01), 'the door stayed on the first piece, its depth is the thickness where it stands', door && OP.openingFit(parts[0], door).t);
    ok(MW.wallOutlines(walls().map(row)).size === walls().length, 'every wall still has an outline'); }
  { const a = { a: [0, 0], b: [4000, 0], t: 200, justification: 'center', extSide: 'right' };
    const f = TP.freeFacePoints(a);
    ok(f.fix === 'right' && near(f.a[1], 100) && near(f.b[1], 100), 'a one-thickness wall (outside right): the held face is the right one, the free face (grips) at y = +100 both ends', f);
    ok(near(TP.thicknessFor(a, 'a', [1500, 150]), 250) && near(TP.thicknessFor(a, 'b', [4000, 50]), 150), 'thicknessFor: a point at y = 150 means 250 mm, at y = 50 means 150 mm (square to the wall)');
    const r = TP.taperedRow(a, 200, 400);
    ok(r.t === 300 && r.fix === 'right' && near(r.a[1], 50) && near(r.b[1], 50), 'taperedRow 200 to 400: mean 300, the centre line moves to y = +50 (the right face stays at -100)', [r.t, r.a, r.b]);
    const o = MW.wallOutlines([{ key: 'r', a: r.a, b: r.b, t: r.t, ts: r.ts, te: r.te, fix: r.fix }]).get('r');
    ok(o.filter((q) => near(q[1], -100, 0.01)).length === 2 && near(Math.abs(polyArea(o)), 1200000, 0.01), 'and its outline keeps y = -100 and has area 1 200 000'); }
  { ed.modelChange(OPS.saveWallAssembly({ version: 1, key: 'wall-fixedthick', name: 'Fixed thickness', exterior: true, mayVary: false, layers: [{ mat: 'Concrete', t: 250, function: 'structure', core: true }] }, []));
    ed.modelChange(OPS.saveWallAssembly({ version: 1, key: 'wall-canvary', name: 'Can vary', exterior: true, layers: [{ mat: 'Concrete', t: 250, function: 'structure', core: true }] }, []));
    ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 12000], b: [4000, 12000] }], typeKey: 'wall-fixedthick', height: 2700 }));
    ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 14000], b: [4000, 14000] }], typeKey: 'wall-canvary', height: 2700 }));
    const lw = walls().find((x) => x.typeKey === 'wall-fixedthick' && x.a[1] === 12000);
    ok(lw.assembly.mayVary === false && walls().find((x) => x.a[1] === 14000).assembly.mayVary !== false, 'the type record keeps "may vary" off, and a type without the key means on (old files)');
    let err = null; try { ed.modelChange(OPS.changeWall(lw.guid, { taper: { ts: 250, te: 300 } })); } catch (e) { err = e; }
    ok(err && err.key === 'wall.taper.err.locked' && !walls().find((x) => x.guid === lw.guid).ts, 'a wall of a type that may not vary refuses a taper, with its message', err && err.message);
    const ok2 = walls().find((x) => x.a[1] === 14000);
    ed.modelChange(OPS.changeWall(ok2.guid, { taper: { ts: 250, te: 300 } }), { label: 'Taper' });
    let err2 = null; try { ed.modelChange(OPS.changeWall(ok2.guid, { typeKey: 'wall-fixedthick' })); } catch (e) { err2 = e; }
    ok(err2 && err2.key === 'wall.taper.err.locked', 'a tapered wall will not take a type that may not vary', err2 && err2.message);
    const bytes2 = ed.save(); ed = await boot(bytes2);
    ok(walls().find((x) => x.guid === ok2.guid).ts === 250 && walls().find((x) => x.guid === lw.guid).assembly.mayVary === false, 'reopened: the taper and the "may not vary" mark are both there'); }
}
