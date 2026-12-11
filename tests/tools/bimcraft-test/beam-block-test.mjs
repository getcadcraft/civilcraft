/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --beamblock` (0.13 MW.108): beam-and-block floors — the layout and counts (beam-block.js), the catalogue file,
 * and a floor of this construction in a model (pset, quantities, save and reopen, older constructions untouched).
 */
import path from 'node:path';

export async function beamBlockMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const BB = await imp('beam-block.js'), FF = await imp('floor-frame.js');
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const D = BB.BB_DEFAULTS(true);
  const fr = (o = {}) => ({ construction: 'beamblock', ...o });

  console.log('== MW.108 (a): the layout of a 5.00 x 4.00 m floor');
  const P = rect(0, 0, 5000, 4000);
  ok(BB.cleanBB({ construction: 'framed' }) === null && BB.cleanBB(null) === null, 'cleanBB: null for anything but beamblock');
  const c0 = BB.cleanBB(fr());
  ok(c0.beamWidth === 125 && c0.start === 62.5 && c0.minGap === 50 && c0.direction === 0, 'cleanBB gives the starting figures; start = half a beam', c0);
  ok(BB.cleanBB(fr({ beamWidth: -4, blockLength: 'x' })).beamWidth === 125, 'a bad figure falls back to the starting one');
  const dir = FF.shortSideDirection(P);
  ok(dir === 90, 'beams run the 4.00 m way (90 degrees) over a 5 x 4 floor', dir);
  const L = BB.bbLayout(P, [], fr({ direction: dir }));
  ok(L.beamCount === 9 && L.beams.every((b) => near(b.length, 4000, 1e-6)), '9 beams of 4000 at 565 centres (the start rule: first centre 62.5 in, last whose far side is in the outline)', [L.beamCount, L.beams[0]]);
  const cs = L.beams.map((b) => 5000 - b.a[0]).sort((p, q) => p - q);   // direction 90: the across axis points -x, so the low edge is the x = 5000 side
  ok(near(cs[0], 62.5, 1e-6) && near(cs[1] - cs[0], 565, 1e-6) && near(cs[8], 62.5 + 8 * 565, 1e-6), 'centres 62.5, 627.5 … 4582.5', cs);
  ok(L.beams.every((b) => b.orderLength === 4200) && L.beamLengths.length === 1 && L.beamLengths[0].count === 9 && L.beamLengths[0].orderLength === 4200, 'each ordered at 4200 (4000 + 2 x 100, on the 50 step)', L.beamLengths);
  ok(L.blocksWhole === 8 * 18 && L.blocksCut === 8 + 19, 'blocks: 8 bays of 18 whole + 1 cut, and the 355 mm edge strip 19 cut: 144 whole, 27 cut', [L.blocksWhole, L.blocksCut]);
  ok(L.bays.filter((b) => b.kind === 'cut').length === 9 && L.bays.every((b) => b.kind !== 'fill'), 'bay kinds', L.bays.map((b) => b.kind));
  ok(near(L.toppingVolume / 1e9, 1.0, 1e-9) && near(L.area, 20e6, 1), 'topping 5.00 x 4.00 x 0.05 = 1.00 m3 (no fill strip)', L.toppingVolume);
  const wt = (9 * 4000 * 125 * 150 * 2400 + (144 + 27) * 440 * 215 * 100 * 1400 + 1e9 * 2300) / 1e9 / 20;
  ok(near(L.weightPerM2, wt, 1e-6), 'weight per m2 from the three densities', [L.weightPerM2, wt]);
  ok(BB.bbThickness(c0) === 200, 'total thickness = topping + max(beam depth, block depth) = 200');

  console.log('== MW.108 (b): the other way, and a fill strip');
  const R = BB.bbLayout(P, [], fr({ direction: 0 }));
  ok(R.beamCount === 7 && R.beams.every((b) => near(b.length, 5000, 1e-6) && b.orderLength === 5200), 'direction 0: beams run the 5.00 m way, ordered at 5200', [R.beamCount, R.beamLengths]);
  ok(R.blocksWhole !== L.blocksWhole || R.blocksCut !== L.blocksCut, 'the counts change', [R.blocksWhole, R.blocksCut]);
  const Fl = BB.bbLayout(rect(0, 0, 4000, 1000), [], fr({ direction: 0, start: 62.5 }));   // across = 1000: beams at 62.5, 627.5; far edge 1000 - 690 = 310 gap -> cut
  ok(Fl.beamCount === 2 && Fl.bays.some((b) => b.kind === 'cut'), 'a narrow strip is cut blocks', Fl.bays.map((b) => b.kind));
  const Fi = BB.bbLayout(rect(0, 0, 4000, 1250), [], fr({ direction: 0 }));   // beams 62.5 and 627.5 (far side 690); next at 1192.5 -> far side 1255 > 1250: not laid; strip 560 clear: a bay of blocks
  ok(Fi.beamCount === 2, 'beam count 2', Fi.beamCount);
  const Fm = BB.bbLayout(rect(0, 0, 4000, 1000), [], fr({ direction: 0, beamWidth: 125, blockLength: 440, start: 62.5, minGap: 400 }));   // strip 310 < minGap 400 -> fill
  ok(Fm.bays.some((b) => b.kind === 'fill') && near(Fm.toppingVolume, 4000 * 1000 * 50 + 310 * 4000 * 100, 1), 'a strip under minGap is filled with topping to the full depth: its volume counted', [Fm.bays.map((b) => b.kind), Fm.toppingVolume]);
  const St = BB.bbLayout(P, [], fr({ direction: 90, start: 300 }));   // a low strip of 237.5
  ok(St.bays.length > 0 && St.blocksCut > L.blocksCut - 20, 'start leaves a strip on the low side (cut blocks)', [St.beamCount, St.blocksCut]);

  console.log('== MW.108 (c): an L-shape, a stair opening, a rotated outline');
  const Lp = [[0, 0], [5000, 0], [5000, 2000], [2500, 2000], [2500, 4000], [0, 4000]];
  const LL = BB.bbLayout(Lp, [], fr({ direction: 90 }));
  ok(LL.beamCount === 9 && LL.beams.filter((b) => near(b.length, 4000, 1e-6)).length === 4 && LL.beams.filter((b) => near(b.length, 2000, 1e-6)).length === 5 && near(LL.area, 15e6, 1), 'L-shape: 4 beams of 4000 and 5 of 2000, orders 4200 and 2200', [LL.beamLengths, LL.beamCount]);
  ok(LL.beamLengths.length === 2 && LL.beamLengths[0].orderLength === 2200 && LL.beamLengths[0].count === 5 && LL.beamLengths[1].orderLength === 4200, 'lengths list', LL.beamLengths);
  const hole = rect(1000, 1500, 2000, 2500);   // across x 1000..2000: beams at x 627.5 (no), 1192.5, 1757.5 (yes): two beams; widen to three
  const H = BB.bbLayout(P, [rect(900, 1500, 2300, 2500)], fr({ direction: 90 }));   // beams at x = 982.5, 1547.5, 2112.5 (a beam is cut where its centre line meets the opening) meet the opening and are cut in two
  ok(H.beamCount === 9 + 3 && H.beams.filter((b) => near(b.length, 1500, 1e-6)).length === 6, 'a stair opening across three beams: each is cut in two (12 pieces)', H.beamLengths);
  ok(H.beamLengths.map((x) => x.orderLength).join() === '1700,4200' && H.beamLengths[0].count === 6 && H.beamLengths[1].count === 6, 'the lengths list shows the cut pieces: 6 at 1700 (1500 + 200), 6 whole at 4200', H.beamLengths);
  ok(near(H.area, 20e6 - 1400 * 1000, 1) && H.toppingVolume < L.toppingVolume, 'topping follows the area less the opening', H.toppingVolume);
  const a = 30 * Math.PI / 180, rot = P.map((p) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)]);
  const Rr = BB.bbLayout(rot, [], fr({ direction: 90 + 30 }));
  ok(Rr.beamCount === 9 && Rr.beams.every((b) => near(b.length, 4000, 1e-3)) && Rr.blocksWhole === 144 && Rr.blocksCut === 27, 'a rotated outline (30 deg) with the direction turned with it gives the same count', [Rr.beamCount, Rr.blocksWhole, Rr.blocksCut]);
  for (const bad of [[], [[0, 0], [1, 1]], [[0, 0], [100, 0], [200, 0]]]) ok(BB.bbLayout(bad, [], fr()).error === 'outline' && BB.bbLayout(bad, [], fr()).beamCount === 0, 'a degenerate outline is refused', bad);
  ok(BB.bbLayout(P, [], { construction: 'framed' }).error === 'construction', 'not beamblock: refused');
  const O = BB.bbLayout(P, [], fr({ direction: 90, maxSpan: 3900 }));
  ok(O.overSpan === 9 && BB.bbLayout(P, [], fr({ direction: 90 })).overSpan === 0, 'a beam over its catalogue span is counted', O.overSpan);

  console.log('== MW.108 (d): the catalogue file');
  const csvGood = 'name,beamWidth,beamDepth,blockLength,blockWidth,blockDepth,maxSpan\nA,100,150,440,215,100,4500\nB,125,175,440,215,140,5000\nC,150,200,500,215,140';
  const g = BB.parseCatalogue(csvGood);
  ok(g.rows.length === 3 && g.errors.length === 0 && g.rows[1].name === 'B' && g.rows[1].beamDepth === 175 && g.rows[1].maxSpan === 5000 && g.rows[2].maxSpan === undefined, 'three good rows', g);
  const bd = BB.parseCatalogue(csvGood.replace('B,125,175', 'B,125,xx'));
  ok(bd.rows.length === 2 && bd.errors.length === 1 && bd.errors[0].line === 3 && bd.errors[0].why === 'row', 'a bad row is named by its line; the good rows load', bd);
  const sc = BB.parseCatalogue('BlockDepth;NAME;beamwidth;BeamDepth;BlockLength;BlockWidth\n100;X;100;150;440;215\n');
  ok(sc.rows.length === 1 && sc.rows[0].name === 'X' && sc.rows[0].blockDepth === 100 && sc.errors.length === 0, '; separators, any order, any case', sc);
  ok(BB.parseCatalogue('name,beamWidth\nA,1').errors[0].why === 'header' && BB.parseCatalogue('').errors[0].why === 'empty', 'a missing header column / an empty file');
  const many = BB.parseCatalogue('name,beamWidth,beamDepth,blockLength,blockWidth,blockDepth\n' + Array.from({ length: 520 }, (_, i) => `r${i},100,150,440,215,100`).join('\n'));
  ok(many.rows.length === 500 && many.errors.at(-1).why === 'many', 'at most 500 rows', [many.rows.length, many.errors]);
  const pick = BB.bbLayout(P, [], fr({ direction: 90, beamWidth: g.rows[1].beamWidth, beamDepth: g.rows[1].beamDepth, blockDepth: g.rows[1].blockDepth }));
  ok(pick.beamCount === 9 && BB.bbThickness({ ...c0, beamDepth: 175, blockDepth: 140 }) === 225, 'a catalogue row changes the settings and the thickness', [pick.beamCount]);

  console.log('== MW.108 (e): in a model');
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), { IfcEditor } = await imp('ifc-edit.js'), { ModelWriter } = await imp('model-write.js'), F = await imp('model-floors.js');
  const text = N.newBuilding({ name: 'BB', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'b.ifc', now: new Date('2026-12-04T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng), L1 = OPS.snapshotModel(ed).levels[0].guid;
  const wr = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const run = (op) => ed.modelChange(op, { label: 'x' });
  const mk = (kind, frame, pts) => { run(F.placeDrawnFloor({ storey: L1, points: pts || P, kind, thickness: frame ? BB.bbThickness(BB.cleanBB(frame)) : 200, frame })); };
  let r = null;
  try { mk('concrete', fr({ direction: 90 })); r = F.readDrawnFloors ? F.readDrawnFloors(wr(), null) : null; } catch (e) { ok(false, 'drawFloor with beamblock', String(e.stack || e).slice(0, 400)); }
  if (r) {
    const f = r[0];
    ok(f && f.frame && f.frame.construction === 'beamblock' && f.frame.direction === 90 && f.frame.beamWidth === 125, 'the floor reads back as beamblock with its settings', f && f.frame);
    const ps = wr().readPset(f.id, FF.FRAME_PSET);
    ok(ps.Construction === 'beamblock' && ps.BeamCount === 9 && ps.BlocksWhole === 144 && ps.BlocksCut === 27 && near(ps.ToppingVolume, 1, 1e-6), 'pset: Construction, BeamCount, BlocksWhole, BlocksCut, ToppingVolume', ps);
    const q = wr().readQto ? null : null;
    ok(f.thickness === 200, 'thickness from the settings', f.thickness);
    const QS = await imp('quantity-schedules.js'), SL = await imp('schedule-layouts.js'), snapM = OPS.snapshotModel(ed);
    const inp = QS.beamblockInputs(wr(), snapM, () => null), tt = (k) => k;
    const sc = QS.quantitySchedules(snapM, { floors: [], ceilings: [], stretch: [], beamblock: inp, fmtLen: (mm) => (mm / 1000).toFixed(2), fmtArea: (mm2) => (mm2 / 1e6).toFixed(2), t: tt, unit: 'm', metric: true });
    ok(inp.length === 1 && sc.beamblock.rows.length === 1 && sc.beamblock.rows[0].slice(2).join('|') === '20.00|9|36.00|144|27|1.000' && sc.beamblock.total[3] === '9' && sc.beamblock.total[7] === '1.000', 'the schedule row: area 20.00, 9 beams, 36.00 m, 144 whole, 27 cut, topping 1.000 m3, totals', sc.beamblock.rows);
    ok(sc.beamlengths.rows.length === 1 && sc.beamlengths.rows[0].join('|') === '4.20|9|37.80' && sc.beamlengths.total[1] === '9', 'beams by length to order: 9 at 4.20 m', sc.beamlengths.rows);
    const dsc = SL.describeSchedule('beamblock', sc.beamblock, snapM);
    ok(dsc && dsc.cols.length === 8 && dsc.cols[2].kind === 'area' && dsc.vals[0][5] === 144 && dsc.vals[0][7] === 1e9, 'the sheet table (describeSchedule) has the columns and figures', dsc && dsc.vals);
    const snap = ed.save(), eng2 = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng2.load(b))(snap);
    const ed2 = new IfcEditor(WebIFC, eng2), w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid), f2 = F.readDrawnFloors(w2, null)[0];
    ok(f2 && f2.frame && f2.frame.construction === 'beamblock' && f2.frame.beamDepth === 150 && f2.frame.direction === 90 && f2.frame.start === 62.5, 'save and reopen keep the construction and the settings', f2 && f2.frame);
  }
  console.log('== MW.108 (f): one list of constructions');
  ok(FF.CONSTRUCTIONS.map((c) => c[0]).join() === 'slab,framed,beamblock', 'the list the Floor tool and Properties read', FF.CONSTRUCTIONS);
  const sb = FF.startFloor('beamblock', true, P), sw = FF.startFloor('framed', true, P);
  ok(sb.thickness === 200 && sb.kind === 'concrete' && sb.frame.construction === 'beamblock' && sb.frame.direction === 90 && sb.frame.beamWidth === 125 && FF.startFloor('slab', true, P).frame === null, 'beam and block starts with BB_DEFAULTS, across the shorter side', sb);
  ok(sw.kind === 'wood' && sw.frame.construction === 'framed' && sw.thickness === FF.FRAME_DEFAULTS(true).depth + FF.FRAME_DEFAULTS(true).sheathing, 'a framed floor starts as before', sw);
  ok(FF.constructionOf(sb.frame) === 'beamblock' && FF.constructionOf(sw.frame) === 'framed' && FF.constructionOf(null) === 'slab', 'constructionOf');
  const CS = await imp('create-similar.js');
  ok(CS.similarFor({ kind: 'floor', floorKind: 'concrete', thickness: 200, mode: 'room', frame: sb.frame }).settings.cons === 'beamblock', 'Create similar takes Beam and block');

  console.log('== MW.108 (g): the section');
  const S = await imp('beam-block-section.js');
  const across = S.bbCut(P, [], sb.frame, [0, 2000], [1, 0]);
  const mid = across.beams.map(([p, q]) => (p + q) / 2);
  ok(across.beams.length === 9 && across.beams.every(([p, q]) => near(q - p, 125, 1e-6)) && mid.every((m, i) => !i || near(m - mid[i - 1], 565, 1e-6)), 'across: 9 beam outlines 125 wide at 565 centres', across.beams);
  ok(across.blocks.length === 9 && across.blocks.filter(([p, q]) => near(q - p, 440, 1e-6)).length === 8 && near(across.blocks[0][1] - across.blocks[0][0], 355, 1e-6) && !across.fills.length, 'across: 8 blocks of 440 between and the cut edge strip of 355', across.blocks);
  const alongBeam = S.bbCut(P, [], sb.frame, [4937.5, 0], [0, 1]), alongBay = S.bbCut(P, [], sb.frame, [4655, 0], [0, 1]);
  ok(alongBeam.beams.length === 1 && !alongBeam.blocks.length && near(alongBeam.beams[0][1] - alongBeam.beams[0][0], 4000, 1e-6), 'along, inside a beam: one band', alongBeam);
  ok(alongBay.blocks.length === 1 && !alongBay.beams.length && near(alongBay.blocks[0][1] - alongBay.blocks[0][0], 4000, 1e-6), 'along, between two beams: one band of block', alongBay);
  const holed = S.bbCut(P, [rect(900, 1500, 2300, 2500)], sb.frame, [0, 2000], [1, 0]);
  ok(holed.floor.length === 2 && holed.beams.length === 6 && holed.beams.every(([p, q]) => q <= 900 + 1e-6 || p >= 2300 - 1e-6), 'through a stair opening: no floor, beam or block inside it', holed);
  const wide = S.bbCut(rect(0, 0, 4632, 3632), [], sb.frame, [0, 1800], [1, 0]);   // 8 beams; the last strip is 551.5 clear: one block's length against its beam
  ok(wide.beams.length === 8 && wide.blocks.length === 8 && wide.blocks.every(([p, q]) => near(q - p, 440, 1e-6)) && near(wide.blocks[0][1], wide.beams[0][0], 1e-6), 'an edge strip wider than a block draws one block against its beam, never a longer one', wide);
  const wide0 = S.bbCut(rect(0, 0, 3632, 4632), [], { ...sb.frame, direction: 0 }, [1800, 0], [0, 1]);
  ok(wide0.blocks.every(([p, q]) => near(q - p, 440, 1e-6)) && near(wide0.blocks.at(-1)[0], wide0.beams.at(-1)[1], 1e-6), 'the same on the far side', wide0);
  const fl = { key: 7, guid: 'g', poly: P, holes: [], frame: sb.frame, thickness: 200, top: 0, at: [0, 0], turn: [1, 0] };
  const mesh = { key: 7, cls: 'IfcSlab', loops: [rect(0, -200, 5000, 0)] }, other = { key: 8, cls: 'IfcSlab', loops: [] };
  const opt = { dir: [0, 1], cut: { o: [0, 2000] }, scale: 50 };
  const v = S.beamBlockSection({ cuts: [mesh, other], warnings: [] }, [fl], opt);
  const part = (n) => v.cuts.find((c) => c.part === n), ys = (c) => [Math.min(...c.loops[0].map((p) => p[1])), Math.max(...c.loops[0].map((p) => p[1]))];
  ok(!v.cuts.includes(mesh) && v.cuts.includes(other) && part('beam').loops.length === 9 && part('block').loops.length === 9 && part('topping').loops.length === 1, 'the mesh cut of that floor is replaced by topping, beams and blocks', v.cuts.map((c) => [c.key, c.part, c.loops.length]));
  ok(ys(part('topping')).join() === '-50,0' && ys(part('beam')).join() === '-200,-50' && ys(part('block')).join() === '-150,-50', 'heights: topping 50, beams 150 under it, blocks 100 with tops level with the beams', [ys(part('topping')), ys(part('beam')), ys(part('block'))]);
  ok(part('beam').layers[0].hatch.length > 0 && part('block').layers[0].hatch.length > 0 && JSON.stringify(part('beam').layers[0].hatch.slice(0, 4)) !== JSON.stringify(part('block').layers[0].hatch.slice(0, 4)), 'both are hatched');
  const none = { cuts: [other] };
  ok(S.beamBlockSection(none, [fl], opt) === none && S.beamBlockSection(none, [], opt) === none && S.beamBlockSection(none, [fl], { dir: [0, 1] }) === none, 'a floor not cut, no such floor, or an elevation: the view is left as it is');
  if (r) {
    const found = S.beamBlockFloors(wr(), r[0].storey, 100);
    ok(found.length === 1 && found[0].key === 100 + r[0].id && found[0].thickness === 200 && !found[0].tilted && near(found[0].top, r[0].offset, 1e-6), 'the model’s beam-and-block floor is found for its section', found);
    const up = OPS.snapshotModel(ed).levels[1];
    ok(near(S.beamBlockFloors(wr(), up.id, 0)[0].top, r[0].offset - 3000, 1e-6), 'seen from the level above, it is 3000 lower');
  }
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
