/* SPDX-License-Identifier: Apache-2.0 */
/**
 * design-test.mjs — the Design checks (0.12 DOME.22): design-read.js on real IFC models made by the app's own operations, and
 * design-checks.js on them. DOM-free:  node bin/test-bimcraft.mjs --design
 * Every expected number is worked out in the comment beside it.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function designMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + JSON.stringify(detail).slice(0, 700) + ')' : '')); };
  const near = (a, b, e = 1) => Math.abs(a - b) <= e;
  const mod = (f) => import(path.join(APP, f));
  const { ModelWriter } = await mod('model-write.js');
  const DC = await mod('design-checks.js'), DR = await mod('design-read.js'), H = await mod('design-hook.js');
  const OPS = await mod('model-ops.js'), MW = await mod('model-walls.js'), MO = await mod('model-openings.js'), MF = await mod('model-floors.js'), MS = await mod('model-slabs.js');
  const ST = await mod('res-stair.js'), RA = await mod('model-ramps.js'), RL = await mod('res-railing.js');
  const I18 = await mod('i18n.js'), { IfcEditor } = await mod('ifc-edit.js'), N = await mod('new-model.js');
  const LANG = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  I18.init({ locale: 'en', strings: LANG });
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const fresh = (levels) => boot(new TextEncoder().encode(N.newBuilding({ name: 'Design', levels: N.stackLevels(levels, 3000, (i) => 'Level ' + (i + 1)), fileName: 'a.ifc', now: new Date('2026-11-26T12:00:00Z') })));
  const W = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);
  const run = (ed, fn) => new ModelWriter(WebIFC, ed.api, ed.mid).run((w) => ({ value: fn(w), ids: [] }));
  const edit = (ed, fn) => { let v; ed.modelChange((e) => new ModelWriter(e.W, e.api, e.mid).run((w) => { v = fn(w); return { ids: [] }; }), { label: 'x', verb: '' }); return v; };
  const doOp = (ed, o) => ed.modelChange(o, { label: 'x', verb: '' });
  const input = (ed) => DR.readDesignInput(ed, { t: I18.t });
  const checks = (ed, limits, extra) => DC.runDesignChecks({ ...input(ed), ...(extra || {}) }, limits);
  const kinds = (r, k) => r.findings.filter((f) => f.kind === k);
  const fig = (f, id) => f.figures.find((x) => x.id === id)?.value;
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const levelsOf = (ed) => OPS.snapshotModel(ed).levels;
  const lvGuid = (ed, i) => levelsOf(ed)[i].guid, lvId = (ed, i) => levelsOf(ed)[i].id;
  const T = 114.3, HT = T / 2;
  const wall = (ed, i, a, b, extra = {}) => edit(ed, (w) => MW.addWall(w, { storey: lvId(ed, i), a, b, typeKey: 'int-2x4', height: 2700, ...extra }).guid);
  const room = (ed, i, x0, y0, x1, y1) => [wall(ed, i, [x0, y0], [x1, y0]), wall(ed, i, [x1, y0], [x1, y1]), wall(ed, i, [x1, y1], [x0, y1]), wall(ed, i, [x0, y1], [x0, y0])];
  const opening = (ed, spec) => edit(ed, (w) => MO.addOpening(w, spec).guid);

  console.log('== the words and the files: Design checks is not the Clash check');
  const dcWords = Object.entries(LANG).filter(([k]) => k.startsWith('dc.'));
  const forbidden = dcWords.filter(([k, v]) => !['dc.intro', 'dc.open.clash', 'dc.open.clash.tip'].includes(k) && /clash|collision|collide|crash|interfer|overlap|run(s|ning)? into/i.test(v));
  ok(dcWords.length > 40 && forbidden.length === 0, 'no finding or label of Design checks says clash, collision, crash, interference or overlap (only the one line that points to the Clash check names it)', forbidden.map((x) => x[0]));
  for (const f of ['design-hook.js', 'design-checks.js', 'design-read.js', 'design-checks-ui.js']) {
    const src = fs.readFileSync(path.join(APP, f), 'utf8'), imports = [...src.matchAll(/(?:from\s+|import\()\s*'([^']+)'/g)].map((m) => m[1]);
    ok(!imports.some((x) => /clash|ifc-checks/.test(x)), f + ' imports no clash code and no Model checks code', imports);
  }

  console.log('== the limits');
  { const c = DC.cleanLimits({ stairWidth: '1200', headroom: 99999, guardDrop: '', rampSlope: 'abc' });
    ok(c.values.stairWidth === 1200 && c.from.stairWidth === 'yours' && c.values.headroom === DC.DESIGN_START.headroom && c.values.guardDrop === 600 && c.from.guardDrop === 'start' && c.problems.map((p) => p.field).sort().join() === 'headroom,rampSlope', 'a typed figure is used; one out of range or not a number is refused and said; an empty box is the starting figure', c.problems); }

  console.log('== rooms with no door, and doors and windows near the end or the top of a wall');
  let ed = await fresh(1);
  const [south, east] = room(ed, 0, 0, 0, 6000, 4000);
  const mid = wall(ed, 0, [3000, 0], [3000, 4000]);
  let r = checks(ed);
  ok(r.counted.rooms === 2 && kinds(r, 'nodoor').length === 2, 'two rooms, no doors: both are listed', r.findings.map((f) => f.kind));
  const d1 = opening(ed, { wall: south, typeKey: 'door-single', offset: 1000, width: 900, height: 2000 });
  r = checks(ed);
  ok(kinds(r, 'nodoor').length === 1 && kinds(r, 'nearend').length === 0 && kinds(r, 'pastend').length === 0, 'a door 1000 along the south wall: one room has a way in, the other is still listed', r.findings.map((f) => f.kind));
  const stillIn = kinds(r, 'nodoor')[0];
  ok(stillIn.guids.includes(mid) && stillIn.guids.includes(east), 'the finding names the walls round the room without a door (the east room)', stillIn.guids);
  const d2 = opening(ed, { wall: mid, typeKey: 'door-single', offset: 1500, width: 900, height: 2000 });
  ok(kinds(checks(ed), 'nodoor').length === 0, 'a door in the wall between them gives the second room its way in');
  // a 900 door at offset 0 of the south wall: the east-west wall's end at x = 0 meets the west wall, which takes 57.15: the door is 57.15 into the corner
  const d3 = opening(ed, { wall: east, typeKey: 'win-fixed', offset: 0, width: 600, height: 900, sill: 900 });
  r = checks(ed);
  let f = kinds(r, 'pastend')[0];
  ok(f && f.level === 'act' && near(fig(f, 'over'), HT) && f.guids[0] === d3, 'a window at the very end of a wall reaches 57 past the room the corner leaves (half a 114 wall)', r.findings);
  edit(ed, (w) => MO.updateOpening(w, d3, { offset: 80 }));
  f = kinds(checks(ed), 'nearend')[0];
  ok(f && f.level === 'look' && near(fig(f, 'left'), 80 - HT) && fig(f, 'limit') === 50, 'moved to 80: 22.85 of wall is left, less than the 50 typed: look at', f);
  ok(kinds(checks(ed, { endRoom: 20 }), 'nearend').length === 0, 'with 20 typed over the starting figure it is not listed');
  edit(ed, (w) => MO.updateOpening(w, d3, { offset: 500 }));
  ok(checks(ed).findings.length === 0, 'moved to 500: nothing is listed for this building');
  // a wall made lower after the door: 2700 → 1900 under a 2000 door = 100 over; → 2060 leaves 60, less than 100
  edit(ed, (w) => MW.updateWall(w, south, { height: 1900 }));
  f = kinds(checks(ed), 'tall').find((x) => x.guids[0] === d1);
  ok(f && f.level === 'act' && near(fig(f, 'over'), 100), 'a 2000 door in a wall lowered to 1900 is 100 taller than the wall', checks(ed).findings);
  edit(ed, (w) => MW.updateWall(w, south, { height: 2060 }));
  f = kinds(checks(ed), 'nearhead').find((x) => x.guids[0] === d1);
  ok(f && near(fig(f, 'left'), 60), 'at 2060 only 60 is left over its head: look at', f);
  edit(ed, (w) => MW.updateWall(w, south, { height: 2700 }));
  // a wall that runs straight on is not a corner
  ok(DC.cornerAt({ guid: 'a', storey: 1, a: [0, 0], b: [1000, 0], len: 1000, t: 100 }, [{ guid: 'b', storey: 1, a: [1000, 0], b: [2000, 0], t: 100 }], 'b') === 0, 'a wall running straight on takes nothing from the end');
  // a closed space under 1.5 m2 is not a room
  { const e2 = await fresh(1); room(e2, 0, 0, 0, 1000, 1000); ok(checks(e2).counted.rooms === 0 && checks(e2).findings.every((f) => f.kind === 'nodoorin'), 'a 1 x 1 m shaft is not counted as a room (its four walls are a building with no door: only that is said)'); ok(kinds(checks(e2, { roomMin: 0.5 }), 'nodoor').length === 1, 'with 0.5 m2 typed it is'); }
  // a plain gap from the floor, 2100 high, is a way in; a hatch 900 off the floor is not
  { const e3 = await fresh(1); const [s3] = room(e3, 0, 0, 0, 4000, 3000); const WS = await mod('wall-shape.js');
    doOp(e3, WS.addWallOpening({ wall: s3, offset: 1000, width: 900, height: 900, sill: 900 }));
    ok(kinds(checks(e3), 'nodoor').length === 1, 'a hatch 900 off the floor is not a way in');
    doOp(e3, WS.addWallOpening({ wall: s3, offset: 2500, width: 900, height: 2100, sill: 0 }));
    ok(kinds(checks(e3), 'nodoor').length === 0, 'a 2100 gap from the floor is a way in'); }

  console.log('== stairs: width, riser, tread, headroom');
  ed = await fresh(2);
  doOp(ed, ST.placeStair({ level: lvGuid(ed, 0), kind: 'straight', start: [1000, 1000], angle: 0, width: 920, riserMax: 190, tread: 260, well: false }));
  // 3000 up with risers at most 190: 16 risers of 187.5; 15 treads of 260
  r = checks(ed);
  ok(r.counted.stairs === 1 && r.findings.length === 0, 'a 920 stair, 187.5 risers, 260 treads, nothing over it: nothing listed', r.findings);
  r = checks(ed, { stairWidth: 1000, stairRiser: 180, stairTread: 280 });
  ok(['stairnarrow', 'riserhigh', 'treadshort'].every((k) => kinds(r, k).length === 1) && near(fig(kinds(r, 'riserhigh')[0], 'riser'), 187.5) && near(fig(kinds(r, 'stairnarrow')[0], 'width'), 920), 'with 1000 / 180 / 280 typed all three are listed with the stair\'s own figures', r.findings);
  const sg = kinds(r, 'stairnarrow')[0].guids[0];
  r = checks(ed, { stairWidth: 1000, stairRiser: 180, stairTread: 280 }, { covered: new Set([sg + '|riser', sg + '|width']) });
  ok(r.findings.map((x) => x.kind).join() === 'treadshort', 'what a regulations add-on already reports for this stair (riser, width) is not listed again', r.findings.map((x) => x.kind));
  // a floor over the whole stair on level 2, 200 thick: its underside is 2800 above level 1; the top tread is 15 x 187.5 = 2812.5 up, so the stair goes through it;
  // the first tread under it with the least room: the underside is above treads up to 2800 - 1
  doOp(ed, MF.placeDrawnFloor({ storey: lvGuid(ed, 1), points: rect(0, 0, 8000, 3000), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
  r = checks(ed);
  f = kinds(r, 'stairhead')[0];
  ok(f && f.level === 'act' && fig(f, 'clear') < 300 && f.guids.length === 2, 'a floor drawn across the stairway: headroom listed, naming the floor over it', r.findings.map((x) => [x.kind, x.figures.map((y) => y.value)]));
  // a stairwell cut in that floor over the whole stair clears it: the opening in the file is what is read
  { const fl = MF.readDrawnFloors(W(ed))[0];
    doOp(ed, MF.addFloorOpening(fl.guid, rect(900, 450, 7000, 1550)));
    ok(kinds(checks(ed), 'stairhead').length === 0, 'an opening in that floor over the stair clears the finding (openings are read from the file)'); }
  // a second floor, 3.0 m up is 4600 clear over the first tread and less higher up: a floor at level 1 offset 2300 over the foot only
  { doOp(ed, MF.placeDrawnFloor({ storey: lvGuid(ed, 0), points: rect(900, 400, 1600, 1600), kind: 'wood', thickness: 100, offset: 2200, use: 'floor' }));
    const fl = kinds(checks(ed), 'stairhead')[0];
    // its underside 2100; the treads under it are those between x = 1000 and 1600: tread 3 starts at 1520, its top 562.5 up: clear 1537.5
    ok(fl && near(fig(fl, 'clear'), 2100 - 562.5), 'a shelf at 2100 over the foot: the least clear height is 2100 less the third tread\'s 562.5', fl && fig(fl, 'clear'));
    ok(kinds(checks(ed, { headroom: 1500 }), 'stairhead').length === 0, 'with 1500 typed it is enough'); }
  // a stair with its own well through a room floor (the stair tool's cut) has its headroom
  { const e4 = await fresh(2); room(e4, 1, 0, 0, 8000, 3000);
    doOp(e4, OPS.placeFloor ? OPS.placeFloor({ storey: lvGuid(e4, 1), seed: [4000, 1500], thickness: 250 }) : (x) => new ModelWriter(x.W, x.api, x.mid).run((w) => ({ ids: [MS.addFloor(w, { storey: lvId(e4, 1), seed: [4000, 1500], thickness: 250 }).id] })));
    doOp(e4, ST.placeStair({ level: lvGuid(e4, 0), kind: 'straight', start: [1000, 1000], angle: 0, width: 920, riserMax: 190, tread: 260, well: false }));
    const without = kinds(checks(e4), 'stairhead').length;
    const g4 = ST.readStairs(W(e4))[0].guid;
    doOp(e4, ST.changeStair(g4, { well: true }));
    ok(without === 1 && kinds(checks(e4), 'stairhead').length === 0, 'the stair tool\'s stairwell in a room floor: without it headroom is listed, with it not', [without, checks(e4).findings]); }
  { const e5 = await fresh(2); doOp(e5, ST.placeStair({ level: lvGuid(e5, 0), kind: 'spiral', start: [3000, 3000], angle: 0, well: false }));
    ok(checks(e5, { stairTread: 400, stairRiser: 100 }).findings.every((x) => !['riserhigh', 'treadshort'].includes(x.kind)), 'a spiral stair\'s riser and tread are not judged'); }

  console.log('== ramps');
  ed = await fresh(1);
  doOp(ed, RA.placeRamp({ storey: lvGuid(ed, 0), start: [0, 0], angle: 0, width: 1200, slope: 14, rise: 300 }));
  ok(checks(ed).findings.length === 0 && checks(ed).counted.ramps === 1, 'a 1200 ramp at 1 : 14: nothing listed', checks(ed).findings);
  r = checks(ed, { rampSlope: 16, rampWidth: 1500 });
  ok(near(fig(kinds(r, 'rampsteep')[0], 'slope'), 14, 1e-6) && near(fig(kinds(r, 'rampnarrow')[0], 'width'), 1200), 'with 1 : 16 and 1500 typed: steeper and narrower, with its figures', r.findings);
  // a floor over it: underside 1800 above the level; the ramp's top end is 300 up: clear 1500 there
  doOp(ed, MF.placeDrawnFloor({ storey: lvGuid(ed, 0), points: rect(0, -1000, 5000, 1000), kind: 'wood', thickness: 100, offset: 1900, use: 'roof' }));
  ok(kinds(checks(ed), 'ramphead').length === 0, 'a slab used as a roof is not read (roofs are not judged)');
  doOp(ed, MF.placeDrawnFloor({ storey: lvGuid(ed, 0), points: rect(0, -1000, 5000, 1000), kind: 'wood', thickness: 100, offset: 1900, use: 'floor' }));
  f = kinds(checks(ed), 'ramphead')[0];
  ok(f && near(fig(f, 'clear'), 1500, 2), 'a floor with its underside at 1800 over the ramp: 1500 clear at its top end', f && fig(f, 'clear'));

  console.log('== floor edges: raised and sunk areas');
  ed = await fresh(1);
  doOp(ed, MF.placeDrawnFloor({ storey: lvGuid(ed, 0), points: rect(0, 0, 8000, 6000), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
  ok(checks(ed).findings.length === 0, 'one floor at the level, nothing beside it: nothing listed (what is outside is not known)');
  // a sunk area 2000 x 2000, 800 down, in a hole of the floor: 4 sides x 2000 = 8000 of open edge
  { const base = MF.readDrawnFloors(W(ed))[0]; doOp(ed, MF.addFloorOpening(base.guid, rect(2000, 2000, 4000, 4000)));
    doOp(ed, MF.placeDrawnFloor({ storey: lvGuid(ed, 0), points: rect(2000, 2000, 4000, 4000), kind: 'wood', thickness: 200, offset: -800, use: 'floor' })); }
  r = checks(ed);
  f = kinds(r, 'edgesunk')[0];
  ok(r.findings.length === 1 && f && near(fig(f, 'drop'), 800) && near(fig(f, 'openLength'), 8000, 10) && f.guids.length === 2, 'a sunk area 800 down: one finding, 800 drop, 8000 of open edge, naming the area and the floor round it', r.findings.map((x) => [x.kind, x.figures.map((y) => y.value)]));
  ok(checks(ed, { guardDrop: 900 }).findings.length === 0, 'with 900 typed as the drop that needs a guard it is not listed');
  doOp(ed, RL.placeRailing({ level: lvGuid(ed, 0), points: [[2000, 2000], [4000, 2000], [4000, 4000]], height: 1000, kind: 'guard' }));
  f = kinds(checks(ed), 'edgesunk')[0];
  ok(f && fig(f, 'openLength') > 3500 && fig(f, 'openLength') <= 4100, 'a guard along two sides leaves about 4000 open', f && fig(f, 'openLength'));
  doOp(ed, RL.placeRailing({ level: lvGuid(ed, 0), points: [[4000, 4000], [2000, 4000], [2000, 2000]], height: 1000, kind: 'handrail' }));
  ok(kinds(checks(ed), 'edgesunk').length === 1, 'a handrail along the other two is not a guard');
  wall(ed, 0, [4000, 4000], [2000, 4000], { height: 300 });
  ok(kinds(checks(ed), 'edgesunk').length === 1, 'a 300 upstand is not high enough to guard (above the higher floor)');
  wall(ed, 0, [2000, 4050], [2000, 2000], { height: 1000, baseOffset: 0 });
  wall(ed, 0, [4000, 4050], [2000, 4050], { height: 1000 });
  ok(kinds(checks(ed), 'edgesunk').length === 0, 'walls 1000 high (a half wall) along the other two sides: no open edge left', checks(ed).findings.map((x) => [x.kind, x.figures.map((y) => y.value)]));
  // a raised deck outside, 900 up, nothing beside it: 3 m x 2 m = 10000 of edge
  ed = await fresh(1);
  doOp(ed, MF.placeDrawnFloor({ storey: lvGuid(ed, 0), points: rect(0, 0, 3000, 2000), kind: 'wood', thickness: 150, offset: 900, use: 'floor' }));
  f = kinds(checks(ed), 'edgelevel')[0];
  ok(f && near(fig(f, 'drop'), 900) && near(fig(f, 'openLength'), 10000, 10), 'a deck 900 above its level with nothing drawn beside it: 900 to the level, 10000 open', checks(ed).findings);
  ok(checks(ed, { guardDrop: 950 }).findings.length === 0, 'a typed 950 clears it');
  doOp(ed, MF.placeDrawnFloor({ storey: lvGuid(ed, 0), points: rect(0, 2000, 3000, 4000), kind: 'wood', thickness: 150, offset: 900, use: 'floor' }));
  f = kinds(checks(ed), 'edgelevel').concat(kinds(checks(ed), 'edgeraised'));
  ok(f.length === 2 && near(f.reduce((s, x) => s + fig(x, 'openLength'), 0), 14000, 20), 'a second deck at the same height beside it: the shared edge is not an edge (14000 open in all)', f.map((x) => fig(x, 'openLength')));
  // a stair arriving at the deck's edge is the way onto it: no finding along its width
  doOp(ed, ST.placeStair({ level: lvGuid(ed, 0), kind: 'straight', start: [-2000, 1000], angle: 0, width: 920, riserMax: 190, tread: 500, top: 'rise', rise: 900, well: false, railings: 'none' }));
  { const total = checks(ed).findings.filter((x) => x.group === 'edges').reduce((s, x) => s + fig(x, 'openLength'), 0);
    ok(total < 14000 - 700, 'a stair rising to the deck\'s edge takes that stretch out of the open length', total); }

  console.log('== FX.1109: a floor plate at its own level is not a raised floor beside the storey below');
  { const e6 = await fresh(2);
    doOp(e6, MF.placeDrawnFloor({ storey: lvGuid(e6, 0), points: rect(-1500, -1500, 9500, 7500), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
    doOp(e6, MF.placeDrawnFloor({ storey: lvGuid(e6, 1), points: rect(0, 0, 8000, 6000), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
    const r6 = checks(e6);
    ok(r6.findings.filter((x) => x.group === 'edges').length === 0, 'an upper floor plate that stands over a wider lower one: no raised-floor edge (the drop is a storey, not a step)', r6.findings.filter((x) => x.group === 'edges').map((x) => [x.kind, fig(x, 'drop')]));
    // the same level still counts: a deck 900 up on level 1 beside the level-1 plate is judged as before
    doOp(e6, MF.placeDrawnFloor({ storey: lvGuid(e6, 1), points: rect(9500, 0, 12000, 2500), kind: 'wood', thickness: 150, offset: 900, use: 'floor' }));
    const g6 = kinds(checks(e6), 'edgelevel').concat(kinds(checks(e6), 'edgeraised'));
    ok(g6.length >= 1 && near(fig(g6[0], 'drop'), 900), 'a deck 900 above its own level still needs a guard', g6.map((x) => fig(x, 'drop'))); }

  console.log('== the add-on hook');
  { const seen = []; const stop = H.onDesignChange(() => seen.push(1));
    const off = H.setDesignProvider({ id: 'a', label: 'A', check: () => ({ findings: [] }) });
    const off2 = H.setDesignProvider({ id: 'b', label: 'B', check: () => null });
    ok(H.designProviders().map((p) => p.id).join() === 'a,b' && seen.length === 2, 'two providers at once, in order');
    off(); ok(H.designProviders().map((p) => p.id).join() === 'b' && seen.length === 3, 'off() removes only its own'); off2(); stop();
    let threw = false; try { H.setDesignProvider({ id: 'x' }); } catch { threw = true; } ok(threw, 'a provider with no check() is refused'); }

  // a building for the browser run (tools/design-test/browser.mjs): DESIGN_FIXTURE=<file> writes it
  if (process.env.DESIGN_FIXTURE) {
    const b = await fresh(2);
    const [s1, e1] = room(b, 0, 0, 0, 8000, 6000);
    wall(b, 0, [5000, 0], [5000, 6000]);
    opening(b, { wall: s1, typeKey: 'door-single', offset: 1500, width: 900, height: 2000 });
    opening(b, { wall: s1, typeKey: 'win-fixed', offset: 80, width: 800, height: 900, sill: 900 });
    doOp(b, ST.placeStair({ level: lvGuid(b, 0), kind: 'straight', start: [700, 3500], angle: 0, width: 800, riserMax: 190, tread: 250, well: false }));
    doOp(b, MF.placeDrawnFloor({ storey: lvGuid(b, 1), points: rect(100, 2800, 4900, 4300), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
    doOp(b, MF.placeDrawnFloor({ storey: lvGuid(b, 0), points: rect(9000, 0, 11500, 2500), kind: 'wood', thickness: 150, offset: 900, use: 'floor' }));
    for (const l of levelsOf(b)) edit(b, (w) => MW.regenWalls(w, l.id));   // joins and wall solids, as the Wall tool leaves them
    fs.writeFileSync(process.env.DESIGN_FIXTURE, b.save());
    console.log('  fixture: ' + checks(b).findings.map((x) => x.kind).join(' '));
  }

  console.log('== 0.12 DOME.24: a way into the building, and a bedroom with no window outside');
  { // the words that make a bedroom (English only)
    const yes = ['Bedroom', 'Bed Room 2', 'Master Bedroom', 'BR 1', 'BR2', 'br-3', 'Master', 'Bdrm 4', 'Bed 2', 'Master bedroom with bath'];
    const no = ['Master Bath', 'Master closet', 'Bathroom', 'Kitchen', 'Living room', 'Breakroom', 'Bedford hall', 'Bed bath', 'Hall BR'];
    ok(yes.every((x) => DC.isBedroomName(x)), 'named as a bedroom: ' + yes.join(', '), yes.filter((x) => !DC.isBedroomName(x)));
    ok(no.every((x) => !DC.isBedroomName(x)), 'not a bedroom: ' + no.join(', '), no.filter((x) => DC.isBedroomName(x)));
    ok(DC.isBedroomName('1', '', 'Bedroom') && DC.isBedroomName('', 'Zimmer', 'Bed room') && !DC.isBedroomName('1', 'Schlafzimmer', ''), 'number, long name and object type are all read; another language is not');
  }
  { // outside walls and ways in on a drawn building: two rooms 6000 x 4000 side by side (one wall between them)
    const b = await fresh(1);
    const [s1, e1, n1, w1] = room(b, 0, 0, 0, 6000, 4000);
    const mid2 = wall(b, 0, [3000, 0], [3000, 4000]);
    edit(b, (w) => MS.syncDerived(w, lvId(b, 0)));
    const inp = input(b), out = DC.outsideWalls(inp);
    ok(out.size === 4 && [s1, e1, n1, w1].every((g) => out.has(g)) && !out.has(mid2), 'the four walls round the building are outside, the wall between the rooms is not', [...out]);
    let rr = checks(b);
    ok(kinds(rr, 'nodoorin').length === 1 && kinds(rr, 'nodoorin')[0].level === 'act' && fig(kinds(rr, 'nodoorin')[0], 'outsideWalls') === 4, 'no door at all: the building has no way in (4 outside walls found)', rr.findings.map((f) => f.kind));
    opening(b, { wall: mid2, typeKey: 'door-single', offset: 1500, width: 900, height: 2000 });
    ok(kinds(checks(b), 'nodoorin').length === 1, 'a door only in the wall between the rooms is not a way into the building');
    opening(b, { wall: s1, typeKey: 'win-fixed', offset: 500, width: 900, height: 900, sill: 900 });
    ok(kinds(checks(b), 'nodoorin').length === 1, 'a window in an outside wall is not a way in either');
    const dOut = opening(b, { wall: n1, typeKey: 'door-single', offset: 1000, width: 900, height: 2000 });
    ok(kinds(checks(b), 'nodoorin').length === 0, 'a door in an outside wall: the finding goes');
    edit(b, (w) => MO.deleteOpenings(w, [dOut]));
    ok(kinds(checks(b), 'nodoorin').length === 1, 'the door taken out again: it is back');
    // a full-height gap in an outside wall is a way in
    const gapOp = (() => { try { return edit(b, (w) => MO.addOpening(w, { wall: e1, typeKey: 'gap', offset: 1000, width: 1000, height: 2100, sill: 0 }).guid); } catch (e) { return null; } })();
    ok(gapOp === null || kinds(checks(b), 'nodoorin').length === 0, 'a full-height gap in an outside wall (when the opening tool makes one) is a way in', gapOp);
  }
  { // bedrooms: the east room is named Master Bedroom
    const b = await fresh(1);
    const [s1, e1, n1, w1] = room(b, 0, 0, 0, 6000, 4000);
    const mid2 = wall(b, 0, [3000, 0], [3000, 4000]);
    edit(b, (w) => MS.syncDerived(w, lvId(b, 0)));
    const D = edit(b, (w) => MS.readDerived(w).spaces);
    const east = D.find((x) => x.seed[0] > 3000), west = D.find((x) => x.seed[0] < 3000);
    edit(b, (w) => MS.updateDerived(w, east.guid, { name: 'Master Bedroom' }));
    edit(b, (w) => MS.updateDerived(w, west.guid, { name: 'Living room' }));
    opening(b, { wall: s1, typeKey: 'door-single', offset: 500, width: 900, height: 2000 });   // the way in, into the west room
    let rr = checks(b);
    ok(rr.counted.bedrooms === 1 && kinds(rr, 'bedwindow').length === 1 && kinds(rr, 'bedwindow')[0].level === 'act', 'one bedroom, no window: listed (and the living room is not)', rr.findings.map((f) => f.kind));
    ok(kinds(rr, 'bedwindow')[0].guids.includes(east.guid) && kinds(rr, 'bedwindow')[0].guids.includes(e1), 'the finding names the space and the walls round it', kinds(rr, 'bedwindow')[0].guids);
    opening(b, { wall: mid2, typeKey: 'win-fixed', offset: 1500, width: 900, height: 900, sill: 900 });
    ok(kinds(checks(b), 'bedwindow').length === 1, 'a window in the wall between the rooms is not a window to the outside');
    const southWin = opening(b, { wall: s1, typeKey: 'win-fixed', offset: 500, width: 900, height: 900, sill: 900 });   // south wall: its first 3000 border the WEST room only
    ok(kinds(checks(b), 'bedwindow').length === 1, 'a window in an outside wall, on the stretch that borders the other room, does not count for this one');
    opening(b, { wall: n1, typeKey: 'door-single', offset: 3600, width: 900, height: 2000 });
    ok(kinds(checks(b), 'bedwindow').length === 1, 'a door to the outside is not a window');
    const win = opening(b, { wall: e1, typeKey: 'win-fixed', offset: 1500, width: 900, height: 600, sill: 1800 });
    ok(kinds(checks(b), 'bedwindow').length === 0, 'a window in the east wall: the finding goes (its 1800 sill and 600 height are not judged)');
    edit(b, (w) => MS.updateDerived(w, west.guid, { name: 'BR 2' }));
    rr = checks(b);
    ok(rr.counted.bedrooms === 2 && kinds(rr, 'bedwindow').length === 0, 'the west room renamed BR 2: the window 500 along the south wall borders it, so both bedrooms have one', rr.findings.map((f) => f.kind));
    edit(b, (w) => MO.deleteOpenings(w, [southWin]));
    rr = checks(b);
    ok(kinds(rr, 'bedwindow').length === 1 && kinds(rr, 'bedwindow')[0].guids.includes(west.guid), 'that window taken out: BR 2 is listed, the east room is not', rr.findings.map((f) => f.kind));
  }
  { // host-free: the file's own word, a level with no rooms, two buildings, and doors the model has no wall for
    const wl = (guid, extra = {}) => ({ guid, storey: 1, a: [0, 0], b: [4000, 0], len: 4000, t: 100, base: 0, height: 2700, shaped: false, ...extra });
    const o1 = DC.outsideWalls({ walls: [wl('A', { external: true }), wl('B'), wl('C', { storey: 2, external: false })], rooms: [] });
    ok(o1.has('A') && !o1.has('B') && !o1.has('C'), 'with no closed room only the file\'s word makes a wall outside; a wall with a room on neither side is not called outside', [...o1]);
    const two = { walls: [wl('A', { external: true, building: 'b1' }), wl('B', { external: true, building: 'b2', storey: 2 })], rooms: [], doorPoints: [],
      openings: [{ guid: 'D', kind: 'door', wall: 'A', offset: 500, width: 900, height: 2000, sillAbs: 0 }] };
    const f2 = DC.entryChecks(two);
    ok(f2.length === 1 && f2[0].guids.includes('B') && !f2[0].guids.includes('A'), 'two buildings: the one with a door is fine, the other has no way in', f2);
    ok(DC.entryChecks({ ...two, doorPoints: [{ guid: 'X', storey: 2, points: [[0, 0]] }] }).length === 0, 'a door that is not on a BimCraft wall (its level has one) counts as a way in');
    ok(DC.entryChecks({ walls: [wl('A')], rooms: [], openings: [] }).length === 0 && DC.entryChecks({ walls: [], rooms: [], openings: [] }).length === 0, 'no outside wall found, or no walls: not judged (we cannot tell)');
  }
  { // the words
    for (const k of ['dc.f.nodoorin.title', 'dc.f.nodoorin.why', 'dc.f.bedwindow.title', 'dc.f.bedwindow.why', 'dc.fig.outside_walls']) ok(typeof LANG[k] === 'string' && LANG[k].length > 10, 'words for ' + k);
    ok(/Many building codes ask for a window a person can get out through in each bedroom; check yours\./.test(LANG['dc.f.bedwindow.why']) && !/complies|meets the code|compliant/i.test(LANG['dc.f.bedwindow.why'] + LANG['dc.f.nodoorin.why']), 'the bedroom words are the brief\'s plain line, with no code claim');
  }

  if (process.env.DESIGN_FIXTURE_BED) {   // the building the browser run (tools/design-test/problems-browser.mjs) opens: a living room with a door, a Master Bedroom with none and no window
    const b = await fresh(1);
    const [s1] = room(b, 0, 0, 0, 6000, 4000);
    wall(b, 0, [3000, 0], [3000, 4000]);
    edit(b, (w) => MS.syncDerived(w, lvId(b, 0)));
    const D = edit(b, (w) => MS.readDerived(w).spaces);
    edit(b, (w) => MS.updateDerived(w, D.find((x) => x.seed[0] > 3000).guid, { name: 'Master Bedroom' }));
    edit(b, (w) => MS.updateDerived(w, D.find((x) => x.seed[0] < 3000).guid, { name: 'Living room' }));
    opening(b, { wall: s1, typeKey: 'door-single', offset: 500, width: 900, height: 2000 });
    for (const l of levelsOf(b)) edit(b, (w) => MW.regenWalls(w, l.id));
    fs.writeFileSync(process.env.DESIGN_FIXTURE_BED, b.save());
  }

  console.log('== 0.12 DOME.23: the same findings in the top bar\'s Problems flag (design-problems.js)');
  {
    const PR = await mod('design-problems.js');
    const b = await fresh(1);
    room(b, 0, 0, 0, 6000, 4000);
    const found = [{ id: 'nodoorin:b', level: 'act', title: 'No door', why: 'Why.', figures: ['Outside walls found: 4'], guids: ['g1', 'g1', 'g2', ''] }, { id: 'dome:noservices', level: 'look', title: 'No pipes', why: 'Mark them.', guids: [], fix: { label: 'Mark pipes and vents', run() {} } }, { id: 'x:ok', level: 'ok', title: 'Fine', why: '' }, { id: 'nodoorin:b', level: 'act', title: 'again', why: '' }];
    const ps = PR.designProblems(found, { t: I18.t });
    ok(PR.DESIGN_SOURCE_ID === 'bimcraft.designchecks' && ps.length === 2, 'fine findings and a repeated id are left out', ps);
    ok(ps.every((p) => p.severity === 'note'), 'every one is a note: they are never added to the errors or warnings');
    ok(ps[0].about.length === 2 && ps[0].about.every((a) => a.kind === 'element') && ps[0].about[0].id === 'g1' && ps[0].text.startsWith('Act on: No door.') && ps[0].text.includes('Outside walls found: 4'), 'the elements are named by GlobalId (once each); the words carry the level and the figures', ps[0]);
    ok(ps[1].fixes?.[0]?.text === 'Mark pipes and vents' && ps[1].text.startsWith('Look at: No pipes.') && ps[1].code === 'design.dome', 'a finding\'s button becomes the problem\'s fix, the code names the kind', ps[1]);
    // the real thing: BimCraft's own findings of a drawn building, as problems
    const live = checks(b).findings.map((f) => ({ id: f.id, level: f.level, title: I18.t('dc.f.' + f.kind + '.title', f.vars), why: I18.t('dc.f.' + f.kind + '.why', f.vars), figures: [], guids: f.guids }));
    const pp = PR.designProblems(live, { t: I18.t });
    ok(pp.some((p) => /^nodoorin:/.test(p.id) && /no door/i.test(p.text)) && pp.every((p) => p.about.length && p.about.every((a) => /^[0-9A-Za-z_$]{22}$/.test(a.id))), 'a drawn building with no door: its findings become problems that name real GlobalIds', pp.map((p) => p.id + ' ' + p.about.map((a) => a.id).join()));
    for (const k of ['dc.tab.hide', 'dc.tab.show']) ok(typeof LANG[k] === 'string' && LANG[k].length > 10, 'words for ' + k);
    const shellEn = JSON.parse(fs.readFileSync(path.join(APP, '../../../lang/shell/en.json'), 'utf8'));
    ok(shellEn['shell.problems.design'] === 'Design checks' && /\{n\}/.test(shellEn['shell.problems.design.n']), 'the shell has the group\'s name and its count');
    const flag = fs.readFileSync(path.join(APP, '../../../scripts/app-problems.js'), 'utf8');
    ok(/designchecks\$/.test(flag) && /data-problems-design-count/.test(flag) && /c0\.note - dn/.test(flag), 'the shell counts that source beside the flag\'s number and takes it out of the notes');
  }

  console.log('\n== 0.12 DOME.31: a building kind the picked places\' packs do not cover (design-coverage.js, pack fields covers + engineer_review)');
  {
    const CV = await mod('design-coverage.js'), RG = await import(path.join(APP, 'addons/regs/lib/regs.js')), AC = await import(path.join(APP, 'addons/regs/lib/active.js'));
    ok(CV.kindId('Concrete shell dome') === 'concrete-shell-dome' && CV.kindId('  A / B  ') === 'a-b', 'a kind\'s id is its words joined by dashes');
    const eng = [{ building: 'Dome A', kind: 'concrete shell dome', guids: ['g1'] }];
    const cov = { places: ['Italy, TX, US', 'Oregon, OR, US'], covers: [], review: null };
    let f = CV.coverageFindings(eng, cov, { t: I18.t });
    ok(f.length === 1 && f[0].level === 'act' && f[0].id === 'coverage:concrete-shell-dome:Dome A' && f[0].guids[0] === 'g1', 'places picked, nothing covers the kind: one finding per building, naming the elements', f);
    ok(f[0].title === 'Dome A, a concrete shell dome, is not covered by the building rules listed for Italy, TX, US; Oregon, OR, US', 'the words name the building, the kind and the places', f[0].title);
    ok(/licensed engineer you hire/.test(f[0].why) && /building department/.test(f[0].why) && f[0].figures.length === 0, 'it says an engineer is likely needed; with no cost figure in any pack it gives none (nothing is invented)');
    ok(!/engineer_review|fee/.test(JSON.stringify(f[0].figures)), 'no figure');
    ok(CV.coverageFindings([{ building: 'Dome A', kind: 'concrete shell dome' }, { building: 'Dome B', kind: 'concrete shell dome' }, { building: 'Dome A', kind: 'concrete shell dome' }], cov, { t: I18.t }).length === 2, 'two buildings: two findings; the same building twice: one');
    ok(CV.coverageFindings(eng, { ...cov, covers: ['concrete-shell-dome'] }, { t: I18.t }).length === 0, 'a picked pack that covers the kind clears it');
    ok(CV.coverageFindings(eng, { ...cov, covers: ['timber-frame-house'] }, { t: I18.t }).length === 1, 'a pack that covers another kind does not');
    ok(CV.coverageFindings([{ building: 'Hut', kind: 'adobe hut' }], cov, { t: I18.t })[0].title.startsWith('Hut, an adobe hut,'), '"a" or "an"');
    let opened = 0;
    f = CV.coverageFindings(eng, { places: [], covers: [], review: null }, { t: I18.t, openPlaces: () => { opened++; } });
    ok(f.length === 1 && f[0].level === 'look' && /no place is picked/.test(f[0].title) && f[0].fix?.label === 'Pick a place', 'no place picked: a softer finding with a button', f);
    f[0].fix.run(); ok(opened === 1, 'the button runs the opener');
    ok(CV.coverageFindings(eng, null, { t: I18.t })[0].level === 'look', 'no regulations add-on (null): the same softer finding');
    ok(CV.coverageFindings([{ building: 'Dome A', kind: 'concrete shell dome', engineered: false }, { building: '', kind: 'x' }, { building: 'B' }, null], cov, { t: I18.t }).length === 0, 'engineered false, no building or no kind: nothing');
    // a cost figure only with its dated source
    const rv = { text: 'USD 1,500 to 4,000', source: { name: 'Marion County fee schedule', url: 'https://example.org/fees', fetched: '2026-11-28' } };
    f = CV.coverageFindings(eng, { ...cov, review: rv }, { t: I18.t });
    ok(f[0].figures.length === 1 && /USD 1,500 to 4,000/.test(f[0].figures[0]) && /Marion County fee schedule/.test(f[0].figures[0]) && /2026-11-28/.test(f[0].figures[0]), 'a figure with a source and the day it was read is shown with both', f[0].figures);
    ok(CV.coverageFindings(eng, { ...cov, review: { text: 'USD 5', source: { name: 'x' } } }, { t: I18.t })[0].figures.length === 0, 'a figure with no day read is left out even if it got this far');
    // the problems flag
    const PR = await mod('design-problems.js');
    f = CV.coverageFindings(eng, cov, { t: I18.t });
    const pp = PR.designProblems(f, { t: I18.t });
    ok(pp.length === 1 && pp[0].code === 'design.coverage' && pp[0].severity === 'note' && pp[0].text.startsWith('Act on: Dome A, a concrete shell dome, is not covered') && pp[0].about[0].id === 'g1' && !/\.\. /.test(pp[0].text), 'the Problems flag gets it as a Design checks entry', pp[0]);
    // the pack fields
    const pack = (extra) => ({ format: RG.FORMAT, version: RG.FORMAT_VERSION, id: 'us-tx-test', name: 'Test', jurisdiction: { country: 'US', level: 'city', region: 'TX', name: 'Italy' }, base: null, edition: '', review: { state: 'draft', note: '' }, rules: [], ...extra });
    const src = { name: 'City fee page', url: 'https://example.org/f', fetched: '2026-11-28' };
    let r = RG.cleanPack(pack({}));
    ok(r.ok && !('covers' in r.pack) && !('engineer_review' in r.pack), 'a pack with neither field cleans as it always did', r.errors);
    r = RG.cleanPack(pack({ covers: ['concrete-shell-dome', 'concrete-shell-dome', 'timber-frame-house'] }));
    ok(r.ok && r.pack.covers.length === 2, 'covers: a list of kind ids, once each', r.errors);
    for (const badc of ['dome', ['Concrete Dome'], [1], new Array(31).fill('aa-bb'), ['a']]) ok(!RG.cleanPack(pack({ covers: badc })).ok, 'covers refused: ' + JSON.stringify(badc).slice(0, 40));
    r = RG.cleanPack(pack({ engineer_review: { text: 'USD 1,500 to 4,000', low: 1500, high: 4000, currency: 'USD', source: src } }));
    ok(r.ok && r.pack.engineer_review.low === 1500 && r.pack.engineer_review.source.fetched === '2026-11-28', 'engineer_review with name, https url and the day read is kept', r.errors);
    r = RG.cleanPack(pack({ engineer_review: { text: 'About 2,000' } }));
    ok(!r.ok && /source/.test(r.errors.join()), 'no source, no figure', r.errors);
    for (const badsrc of [{ name: 'x', url: 'http://example.org', fetched: '2026-11-28' }, { name: 'x', url: 'https://example.org' }, { url: 'https://example.org', fetched: '2026-11-28' }, { name: 'x', url: 'https://example.org', fetched: '2026-11' }]) ok(!RG.cleanPack(pack({ engineer_review: { text: 'a', source: badsrc } })).ok, 'engineer_review source refused: ' + JSON.stringify(badsrc).slice(0, 60));
    ok(!RG.cleanPack(pack({ engineer_review: { text: 'a', low: 5000, high: 100, currency: 'USD', source: src } })).ok && !RG.cleanPack(pack({ engineer_review: { text: 'a', low: 1, high: 2, source: src } })).ok, 'a range needs low not above high and a currency');
    // resolve(): the kinds and the figure of a pack and those under it
    const base = RG.cleanPack(pack({ id: 'us-tx-base', jurisdiction: { country: 'US', level: 'state', region: 'TX', name: 'Texas' }, covers: ['timber-frame-house'] })).pack;
    const leaf = RG.cleanPack(pack({ base: 'us-tx-base', covers: ['concrete-shell-dome'], engineer_review: { text: 'USD 2,000', source: src } })).pack;
    const prof = RG.resolve(new Map([[base.id, base], [leaf.id, leaf]]), 'us-tx-test');
    ok(prof.covers.includes('concrete-shell-dome') && prof.covers.includes('timber-frame-house') && prof.engineerReview.text === 'USD 2,000' && prof.engineerReview.from === 'us-tx-test', 'a pack covers what it and the packs it builds on cover; the figure is the lowest level\'s', prof.covers);
    ok(RG.resolve(new Map([[base.id, base]]), 'us-tx-base').engineerReview === null, 'no pack has a figure: null');
    // active.js: a ticked pack's profile carries them
    AC.setOwnPacks([leaf, base].map((p) => ({ ...p })));
    ok(AC.packProfile('us-tx-test').covers.includes('concrete-shell-dome'), 'an own pack\'s profile has its covers');
    // the real packs: none sets either field yet
    const packsDir = path.join(APP, 'addons/regs/packs');
    const withFields = fs.readdirSync(packsDir).filter((x) => x.endsWith('.json') && x !== 'index.json').filter((x) => { const j = JSON.parse(fs.readFileSync(path.join(packsDir, x), 'utf8')); return 'covers' in j || 'engineer_review' in j; });
    ok(withFields.length === 0, 'no bundled pack sets covers or engineer_review today (nothing is invented)', withFields);
    // the add-on's provider and the core wire are present
    const regsMain = fs.readFileSync(path.join(APP, 'addons/regs/main.js'), 'utf8'), ui = fs.readFileSync(path.join(APP, 'design-checks-ui.js'), 'utf8'), hostSrc = fs.readFileSync(path.join(APP, 'bimcraft.js'), 'utf8');
    ok(/coverage\(\) \{/.test(regsMain) && /openPlaces\(\)/.test(regsMain) && /coverageFindings/.test(ui) && /coverage: \(\) =>/.test(hostSrc) && !/addons\/regs/.test(ui) && !/import .*regs/.test(ui), 'the add-on answers coverage(); the tab asks through the hook and imports nothing from the add-on');
    for (const k of ['dc.f.coverage.title', 'dc.f.coverage.why', 'dc.f.coverage.cost', 'dc.f.coverage.noplace.title', 'dc.f.coverage.noplace.why', 'dc.f.coverage.noplace.fix', 'dc.f.coverage.noplace.off', 'dc.group.coverage', 'dc.coverage.note', 'dc.coverage.notseen']) ok(typeof LANG[k] === 'string' && LANG[k].length > 5, 'words for ' + k);
    ok(!/clash|collision|crash/i.test([LANG['dc.f.coverage.title'], LANG['dc.f.coverage.why'], LANG['dc.coverage.note']].join(' ')), 'the words never say clash, collision or crash');
  }

  console.log('== 0.14 MW.595: every finding says what it rests on');
  {
    const PR = await mod('design-problems.js');
    ok(H.cleanBasis({ kind: 'clause', text: 'Doc, 4.3.2', doc: 'Doc', clause: '4.3.2' })?.clause === '4.3.2', 'a clause basis is kept with its document and clause');
    ok(H.cleanBasis({ kind: 'method', text: ' Our method ' })?.text === 'Our method' && H.cleanBasis({ kind: 'ours', text: 'x' })?.kind === 'ours', 'method and ours are kept, text trimmed');
    ok(H.cleanBasis(undefined) === null && H.cleanBasis({ kind: 'guess', text: 'x' }) === null && H.cleanBasis({ kind: 'method', text: '' }) === null && H.cleanBasis('x') === null, 'missing, unknown kind or empty text: null (shown as basis not given)');
    ok(H.cleanBasis({ kind: 'clause', doc: 'Doc', clause: '2.1' })?.text === 'Doc, 2.1', 'a clause with no text gets document and clause as its text');
    const b = await fresh(1);
    room(b, 0, 0, 0, 6000, 4000);
    const f1 = checks(b).findings;
    ok(f1.length > 0 && f1.every((f) => f.basis && ['ours', 'method'].includes(f.basis.kind)), 'every one of our own findings carries a basis', f1.filter((f) => !f.basis).map((f) => f.kind));
    for (const k of Object.keys(DC.BASIS_FIELD)) ok(DC.DESIGN_FIELDS.includes(DC.BASIS_FIELD[k]) || ['legShort', 'legLong', 'sumMax', 'turnDia', 'walkMin', 'people', 'perBath', 'perWc'].includes(DC.BASIS_FIELD[k]), 'basis field of ' + k + ' is a limit');
    ok(DC.basisOf('stairnarrow', {}).kind === 'ours' && DC.basisOf('stairnarrow', {}).yours === false && DC.basisOf('stairnarrow', { stairWidth: 'yours' }).yours === true, 'our starting figure; the person\'s own over it is yours');
    ok(DC.basisOf('nodoor').kind === 'method' && DC.basisOf('treadnarrow').method === 'spiral', 'a kind with no limit rests on a method');
    ok(DC.cleanLimits({ stairWidth: 1000 }).from.stairWidth === 'yours', 'typed limit is marked yours');
    for (const k of ['dc.basis.none', 'dc.basis.ours', 'dc.basis.yours', 'dc.basis.m.geometry', 'dc.basis.m.spiral', 'dc.basis.coverage', 'dc.basis.coverage.none']) ok(typeof LANG[k] === 'string' && LANG[k].length > 8, 'words for ' + k);
    const found = [{ id: 'a:1', level: 'act', title: 'T', why: 'W.', basis: { kind: 'clause', text: 'Doc, 4.3.2' } }, { id: 'b:1', level: 'look', title: 'U', why: 'V.' }];
    const ps = PR.designProblems(found, { t: I18.t });
    ok(ps[0].text.endsWith('Doc, 4.3.2.') && ps[1].text.endsWith(LANG['dc.basis.none'] + '.'), 'the Problems entry ends with the basis, or "basis not given"', ps.map((p) => p.text));
    const cov = await mod('design-coverage.js');
    const cf = cov.coverageFindings([{ building: 'D', kind: 'concrete shell dome' }], { places: ['Texas'], docs: ['Doc A, ed 2'], covers: [], review: null }, { t: I18.t });
    ok(cf.length === 1 && cf[0].basis?.kind === 'method' && cf[0].basis.doc === 'Doc A, ed 2' && cf[0].basis.text.includes('Doc A, ed 2'), 'a coverage finding names the packs\' documents', cf[0]?.basis);
    const src = fs.readFileSync(path.join(APP, 'addons/regs/main.js'), 'utf8');
    ok(/docs = \[\]/.test(src) && /places, docs, covers/.test(src), 'the regulations add-on passes the packs\' documents with its coverage');
  }

  console.log('== Beam bearing on a real model (the reader, the figures kept in the file)');
  {
    const BM = await mod('model-beams.js'), CL = await mod('model-columns.js'), BR = await mod('beam-bearing-read.js');
    const b = await fresh(1);
    for (const x of [0, 6000]) wall(b, 0, [x, -2000], [x, 2000], { height: 2500 });
    // 114.3 walls: faces at 57.15 each side; end a 107 mm in, end b 40 mm in; top 3000, 500 deep: underside on the walls' top
    doOp(b, BM.placeBeams({ storey: lvGuid(b, 0), segs: [{ a: [-50, 0], b: [5982.85, 0] }], shape: 'rect', width: 300, depth: 500, height: 3000, material: 'concrete' }));
    const seatsOf = (e, lim) => checks(e, lim).findings.filter((f) => f.group === 'bearing');
    let f = seatsOf(b);
    ok(f.length === 1 && f[0].kind === 'bearing-short' && near(f[0].vars.seat, 40) && near(f[0].vars.need, input(b).bearing.imperial ? 76.2 : 75) && f[0].basis.method === 'precast' && f[0].guids.length === 2, 'one finding, the 40 mm end, need 75', f);
    ok(!b.api.SaveModel(b.mid).toString().includes('CadCraft_BeamBearing') && Object.keys(input(b).bearing.raw).length === 0, 'nothing typed: the file has no figures and opens with the starting ones');
    doOp(b, BR.setBearingFigures({ concreteMin: 30, concreteDiv: 400 }));
    ok(seatsOf(b).length === 0, 'typed least 30 mm (span / 400 = 15): the finding goes');
    const again = await boot(b.api.SaveModel(b.mid));
    const raw = input(again).bearing.raw;
    ok(near(raw.concreteMin, 30, 1e-6) && raw.concreteDiv === 400 && seatsOf(again).length === 0, 'saved as IFC and reopened: the typed figures are back', raw);
    doOp(again, BR.setBearingFigures({ concreteMin: 0, concreteDiv: 0 }));
    ok(seatsOf(again).length === 1 && Object.keys(input(again).bearing.raw).length === 0, 'back to the starting figures: the finding is back');
    doOp(again, BR.setBearingFigures({ off: true }));
    ok(seatsOf(again).length === 0, 'turned off: none');
    again.undo();
    ok(seatsOf(again).length === 1, 'undo turns it on again');
    // a column, and a girder with a secondary framing into it
    const c = await fresh(1);
    doOp(c, CL.placeColumns({ storey: lvGuid(c, 0), points: [[0, 0], [6000, -2000], [6000, 2000]], shape: 'rect', width: 400, depth: 400, height: 2500, topLevel: '' }));
    doOp(c, BM.placeBeams({ storey: lvGuid(c, 0), segs: [{ a: [6000, -2000], b: [6000, 2000] }], width: 300, depth: 500, height: 3000 }));
    doOp(c, BM.placeBeams({ storey: lvGuid(c, 0), segs: [{ a: [0, 0], b: [6000, 0] }], width: 200, depth: 500, height: 3000 }));
    const rows = (await mod('beam-bearing.js')).beamSeats(input(c).bearing.beams, input(c).bearing.supports);
    ok(rows.length === 4 && near(rows[2].seat, 200) && rows[2].supportKind === 'column' && near(rows[3].seat, 150) && rows[3].supportKind === 'beam' && near(rows[0].seat, 200), 'column seat 200, girder seat 150, the girder on its columns', rows.map((r) => [r.seat, r.supportKind]));
  }

  // ---------------------------------------------------------------------------------------------------------------- 0.16 MW.1041 Door clearance
  console.log('== Door clearance: door-clear.js (pure) and the model reading');
  {
    const DCL = await mod('door-clear.js'), MM = await mod('mep-model.js'), EQ = await mod('mep/equipment.js'), CL = await mod('model-columns.js');
    const sw = [[0, -50], [900, -50], [900, 850], [0, 850]];
    const door = { guid: 'd', name: 'D', storey: 1, a: [0, 0], b: [900, 0], t: 100, height: 2100, swing: sw, sides: 'known' };
    const A = DCL.doorAreas(door, { doorLanding: 900 });
    ok(A.swing && A.swing.every((q) => q[1] >= 49.9) && A.landings.length === 2 && near(A.landings[0][2][1], 950) && near(A.landings[1][2][1], -950), 'swing trimmed to outside the wall face (y 50 up); landings 900 deep from each face', A);
    const th = (y0, y1, z0, z1, x0 = 100, x1 = 800, extra = {}) => ({ guid: 't', kind: 'pipe', name: 'p', storey: 1, poly: rect(x0, y0, x1, y1), z0, z1, ...extra });
    const run1 = (t, lim = { doorLanding: 900 }, d = door) => DCL.doorClearFindings({ doors: [d], things: [t] }, lim).findings;
    let f = run1(th(200, 380, 250, 350));
    ok(f.length === 1 && f[0].kind === 'door.swing' && f[0].level === 'act' && near(f[0].figures[0].value, 180) && f[0].draw.kind === 'area' && f[0].guids.join() === 'd,t', 'a thing 180 deep into the swing: one swing finding to act on, reaches in 180', f);
    ok(run1(th(200, 380, 2100, 2300)).length === 0 && run1(th(200, 380, 2099, 2300)).length === 1, 'height rule at its edge: z0 = door height passes, 1 mm under it is a finding');
    ok(run1(th(200, 380, -300, 0)).length === 0 && run1(th(200, 380, -300, 1)).length === 1, 'height rule at the floor: z1 = 0 passes, 1 mm over is a finding');
    ok(run1(th(200, 380, 0, 100), undefined, { ...door, storey: 2 }).length === 0, 'another level: no finding');
    ok(run1(th(50, 59, 0, 100, 100, 800)).length === 0 && run1(th(50, 61, 0, 100, 100, 800)).length === 1, 'a touch under 10 mm is none, 11 mm is a finding');
    ok(run1(th(-40, 40, 0, 100)).length === 0, 'a pipe inside the wall thickness lies outside both landings: none');
    f = run1(th(-300, -100, 0, 100));
    ok(f.length === 1 && f[0].kind === 'door.landing' && f[0].level === 'look' && near(f[0].figures[0].value, 200, 1e-6), 'on the landing of the side it does not swing to: a landing finding to look at', f);
    ok(run1(th(-300, -100, 0, 100), { doorLanding: 0 }).length === 0 && run1(th(200, 380, 250, 350), { doorLanding: 0 }).length === 1, 'landing 0: the landing finding is gone and the swing finding stays');
    f = run1(th(200, 380, 0, 100, 100, 300));
    ok(f.length === 1 && f[0].kind === 'door.swing', 'a thing in both the swing and its landing: one finding, the swing wins');
    const slide = { ...door, swing: null, sides: 'both' };
    f = run1(th(-900, -700, 0, 200, 0, 900), { doorLanding: 300 }, slide);
    ok(f.length === 1 && f[0].kind === 'door.landing', 'no swing known: landing at least as deep as the door is wide (900 although 300 typed)', f);
    ok(run1(th(200, 380, 0, 200), { doorLanding: 900 }, slide).every((x) => x.kind === 'door.landing'), 'a door with no swing never gives a swing finding');
    // all four hand and face pairs against the plan symbol's own arc
    for (const face of ['left', 'right']) for (const hand of ['a', 'b']) {
      const op = { kind: 'door', typeKey: 'door-single', offset: 1000, width: 900, face, hand }, wl = { a: [0, 0], b: [5000, 0], t: 100, bulge: 0, len: 5000 };
      const sym = MO.openingSymbol(op, wl), hinge = sym.arcs[0].c;
      const A2 = DCL.doorAreas({ guid: 'x', a: [1000, 0], b: [1900, 0], t: 100, swing: sym.poly, sides: 'known' }, { doorLanding: 900 });
      const side = face === 'left' ? 1 : -1, ys = A2.swing.map((q) => q[1] * side);
      ok(A2.swing && Math.min(...ys) >= 49.9 && Math.max(...ys) > 700 && A2.swing.every((q) => q[0] >= 999.9 && q[0] <= 1900.1) && near(hinge[0], hand === 'a' ? 1038.1 : 1861.9, 1) && hinge[1] * side > 0, 'hand ' + hand + ' face ' + face + ': the swing is on the ' + face + ' side of the wall, beyond its face, the hinge at the ' + (hand === 'a' ? 'start' : 'end') + ' jamb', { hinge, ys });
    }
    // double door: both leaves' reach
    { const sym = MO.openingSymbol({ kind: 'door', typeKey: 'door-double', offset: 1000, width: 1500, face: 'left', hand: 'a' }, { a: [0, 0], b: [5000, 0], t: 100, bulge: 0, len: 5000 });
      const A2 = DCL.doorAreas({ guid: 'x', a: [1000, 0], b: [2500, 0], t: 100, swing: sym.poly, sides: 'known' }, { doorLanding: 900 });
      ok(sym.arcs.length === 2 && A2.swing && Math.max(...A2.swing.map((q) => q[1])) > 600 && Math.max(...A2.swing.map((q) => q[1])) < 800, 'a double door: two arcs, the swing area as deep as one leaf', A2.swing); }
    // the model: a room, a hinged door, runs, equipment, a column
    const e = await fresh(1), lv = lvId(e, 0), lg = lvGuid(e, 0);
    const before = checks(e).findings.map((x) => x.id).sort().join('|');
    const rw = room(e, 0, 0, 0, 6000, 4000);
    const dg = opening(e, { wall: rw[0], typeKey: 'door-single', offset: 2000, width: 900, height: 2000, hand: 'a', face: 'left' });
    const dcOf = (ed, lim) => checks(ed, lim).findings.filter((x) => x.group === 'doorclear');
    ok(dcOf(e).length === 0 && input(e).doors.length === 1 && input(e).doors[0].sides === 'known' && input(e).doors[0].swing.length === 4, 'a door and nothing near it: no finding; the input reads the door with its swing');
    doOp(e, MM.placeRun({ storey: lg, ...MM.runDefaults('pipe', 'cw'), points: [[1500, 500, 300], [3500, 500, 300]] }));
    f = dcOf(e);
    ok(f.length === 1 && f[0].kind === 'door.swing' && f[0].vars.what === 'pipe' && f[0].figures[0].unit === 'mm' && f[0].guids.length === 2 && f[0].draw.points.length >= 3, 'a pipe run 300 above the floor through the swing: one swing finding, the pipe and the door', f);
    const runId = readRunGuid(e);
    doOp(e, MM.changeRun(runId, { points: [[1500, 500, 2300], [3500, 500, 2300]] }));
    ok(dcOf(e).length === 0, 'the pipe raised to 2,300 over a 2,000 door: the finding is gone');
    doOp(e, CL.placeColumns({ storey: lg, points: [[2450, -400]], shape: 'rect', width: 300, depth: 300, height: 2500, topLevel: '' }));
    f = dcOf(e);
    ok(f.length === 1 && f[0].kind === 'door.landing' && f[0].level === 'look' && f[0].vars.what === 'column', 'a column 400 in front on the side the door does not swing to: a landing finding to look at', f);
    ok(dcOf(e, { doorLanding: 0 }).length === 0, 'landing typed 0: it is gone');
    doOp(e, EQ.placeEquipment({ storey: lg, kind: 'pump', values: {}, x: 2450, y: 400, z: 0 }));
    f = dcOf(e);
    ok(f.some((x) => x.kind === 'door.swing' && x.vars.what === 'equipment'), 'a piece of equipment in the swing: a swing finding', f);
    ok(before !== undefined && checks(e).counted.doors === 1 && checks(e).findings.length >= dcOf(e).length, 'the findings count in the result; counted.doors is 1');
    const base = await fresh(1); const rw2 = room(base, 0, 0, 0, 6000, 4000); opening(base, { wall: rw2[0], typeKey: 'door-single', offset: 2000, width: 900, height: 2000 });
    const g0 = checks(base).findings.filter((x) => x.group !== 'doorclear').map((x) => x.id).sort().join('|');
    doOp(base, MM.placeRun({ storey: lvGuid(base, 0), ...MM.runDefaults('pipe', 'cw'), points: [[1500, 500, 300], [3500, 500, 300]] }));
    ok(checks(base).findings.filter((x) => x.group !== 'doorclear').map((x) => x.id).sort().join('|') === g0, 'the other groups list the same findings with and without the pipe');
    // a sliding door with a duct across its landing; a pipe in the wall; a double door with equipment
    const s2 = await fresh(1), rw3 = room(s2, 0, 0, 0, 6000, 4000);
    opening(s2, { wall: rw3[0], typeKey: 'door-sliding', offset: 2000, width: 1800, height: 2000 });
    doOp(s2, MM.placeRun({ storey: lvGuid(s2, 0), ...MM.runDefaults('duct', 'supply'), points: [[1500, 600, 100], [4200, 600, 100]] }));
    f = dcOf(s2);
    ok(f.length === 1 && f[0].kind === 'door.landing' && f[0].vars.what === 'duct', 'a sliding door with a duct across its landing at floor height: a landing finding and no swing finding', f);
    doOp(s2, MM.placeRun({ storey: lvGuid(s2, 0), ...MM.runDefaults('pipe', 'cw'), points: [[1000, 0, 300], [5000, 0, 300]] }));
    ok(dcOf(s2).length === 1, 'a pipe inside the wall thickness gives nothing');
    const s3 = await fresh(1), rw4 = room(s3, 0, 0, 0, 6000, 4000);
    opening(s3, { wall: rw4[0], typeKey: 'door-double', offset: 2000, width: 1500, height: 2000 });
    doOp(s3, EQ.placeEquipment({ storey: lvGuid(s3, 0), kind: 'pump', values: {}, x: 2300, y: 400, z: 0 }));
    ok(dcOf(s3).some((x) => x.kind === 'door.swing' && x.vars.what === 'equipment'), 'a piece of equipment in a double door\'s swing: found');
    // a linked model's door (lane 3): the link is read where it is and carried through its placement; with no link nothing is read
    { const LS = await mod('link-source.js'), arch = await fresh(1), aw = room(arch, 0, 0, 0, 6000, 4000);
      opening(arch, { wall: aw[0], typeKey: 'door-single', offset: 2000, width: 900, height: 2000 });
      const host = await fresh(1), M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10000, 0, 0, 1];
      doOp(host, MM.placeRun({ storey: lvGuid(host, 0), ...MM.runDefaults('pipe', 'cw'), points: [[11900, 300, 300], [13000, 300, 300]] }));
      LS.setLinkProvider(() => [{ id: 'link-1', name: 'arch.ifc', w: W(arch), m: M }]);
      const ld = LS.linkDoors('links');
      ok(ld.length === 1 && near(ld[0].a[0], 12000, 1) && near(ld[0].b[0], 12900, 1) && near(ld[0].a[1], 0, 1), 'the linked door\'s jambs come through the link\'s placement: x 12000 to 12900', ld);
      const f2 = dcOf(host);
      ok(f2.length === 1 && f2[0].kind === 'door.landing' && f2[0].vars.door.includes('arch.ifc') && f2[0].guids[0] === ld[0].guid, 'a host pipe across the linked door: a landing finding that names the linked model', f2);
      LS.setLinkProvider(null);
      ok(dcOf(host).length === 0 && input(host).doors.length === 0, 'link unloaded: no door read, no finding, nothing fails'); }
    // a furnished room: a bed (furniture) in the swing is the Fit check's, not Door clearance's
    { const FO = await mod('family-ops.js'), fe = await fresh(1), fw = room(fe, 0, 0, 0, 6000, 4000);
      opening(fe, { wall: fw[0], typeKey: 'door-single', offset: 2000, width: 900, height: 2000 });
      doOp(fe, FO.placeFamily({ storey: lvGuid(fe, 0), family: 'fam-bed', x: 2450, y: 700, rot: 0 }));
      ok(FO.readFamilyElements(W(fe)).length === 1 && input(fe).things.length === 0 && dcOf(fe).length === 0, 'a bed standing in the door\'s swing: no Door clearance finding (the Fit check has it)', input(fe).things.length); }
    function readRunGuid(ed) { return DR.readThings ? (() => { const w = W(ed); return MM.readRuns(w)[0].guid; })() : null; }
  }

  console.log('== 0.16: a level no stair reaches, and the compare of two lists of findings');
  { const DD = await mod('design-diff.js'), lv = (e) => kinds(checks(e), 'nostairlevel');
    const e1 = await fresh(1);
    doOp(e1, MF.placeDrawnFloor({ storey: lvGuid(e1, 0), points: rect(0, 0, 4000, 4000), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
    ok(lv(e1).length === 0, 'one level: no level finding');
    const e2 = await fresh(2);
    ok(lv(e2).length === 0, 'two levels with no floor and no room: none asked for a stair');
    doOp(e2, MF.placeDrawnFloor({ storey: lvGuid(e2, 0), points: rect(0, 0, 4000, 4000), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
    ok(lv(e2).length === 0, 'floor on the lower level only: none');
    doOp(e2, MF.placeDrawnFloor({ storey: lvGuid(e2, 1), points: rect(0, 0, 4000, 4000), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
    const a = lv(e2);
    ok(a.length === 1 && a[0].vars.name === 'Level 2' && a[0].level === 'look' && a[0].group === 'stairs' && a[0].guids.length === 0 && a[0].id === 'nostairlevel:lvl:' + lvId(e2, 1), 'floors on both levels, no stair: the upper level is listed', a);
    doOp(e2, ST.placeStair({ level: lvGuid(e2, 0), kind: 'straight', start: [1000, 1000], angle: 0, width: 920, riserMax: 190, tread: 260, well: false }));
    ok(lv(e2).length === 0, 'a stair between them: gone');
    const e3 = await fresh(2);
    for (const i of [0, 1]) doOp(e3, MF.placeDrawnFloor({ storey: lvGuid(e3, i), points: rect(0, 0, 4000, 4000), kind: 'wood', thickness: 200, offset: 0, use: 'floor' }));
    doOp(e3, RA.placeRamp({ storey: lvGuid(e3, 0), start: [0, 0], angle: 0, width: 1200, slope: 14, rise: 3000 }));
    ok(lv(e3).length === 0, 'a ramp that ends on the upper level: gone', lv(e3));
    // two buildings: the same level names, each judged in its own building
    const base = { stairs: [], ramps: [], slabs: [], rooms: [{ storey: 1 }, { storey: 2 }, { storey: 3 }, { storey: 4 }], levels: [{ storey: 1, name: 'L1', elev: 0, building: 'A' }, { storey: 2, name: 'L2', elev: 3000, building: 'A' }, { storey: 3, name: 'L1', elev: 0, building: 'B' }, { storey: 4, name: 'L2', elev: 3000, building: 'B' }] };
    let g = DC.stairLevelChecks(base);
    ok(g.length === 2 && g.map((x) => x.storey).sort().join() === '2,4', 'two buildings: one finding each', g);
    g = DC.stairLevelChecks({ ...base, stairs: [{ ends: [{ storey: 1 }, { storey: 2 }] }] });
    ok(g.length === 1 && g[0].storey === 4, 'a stair in the first building does not serve the second', g);
    const F = (kind, id, extra = {}) => ({ group: 'rooms', kind, id: kind + ':' + id, ...extra });
    const d = DD.diffFindings([F('nodoor', 'a'), F('small', 'b')], [F('nodoor', 'a'), F('nodoorin', 'c')]);
    ok(d.added.length === 1 && d.added[0].id === 'nodoorin:c' && d.cleared.length === 1 && d.cleared[0].id === 'small:b' && d.kept.length === 1, 'diffFindings: one added, one cleared, one kept', d);
    const z = DD.diffFindings(null, undefined);
    ok(!z.added.length && !z.cleared.length && !z.kept.length, 'diffFindings: empty or missing lists give nothing'); }

  console.log('== 0.16 MW.1153: a room smaller than the area you type');
  { const sq = (x, a, name, extra = {}) => ({ guid: 'r' + x, storey: 1, name, labels: [name], area: a * 1e6, poly: [[x * 10000, 0], [x * 10000 + 1000, 0], [x * 10000 + 1000, 1000], [x * 10000, 1000]], walls: ['w' + x], ...extra });
    const withDoor = (rooms) => ({ rooms, walls: [], openings: [], doorPoints: rooms.map((r) => ({ storey: 1, points: [r.poly[0]] })), stairs: [], ramps: [], slabs: [], levels: [] });
    const rs = (rooms, limits) => DC.runDesignChecks(withDoor(rooms), limits);
    ok(DC.DESIGN_START.roomLive === 6.5 && DC.DESIGN_UNITS.roomLive === 'm2' && DC.BASIS_FIELD.roomsmall === 'roomLive', 'the limit starts at 6.5 m2, is an area, and the finding rests on it');
    let r2 = rs([sq(1, 5.2, 'Bedroom 2')]), f = kinds(r2, 'roomsmall')[0];
    ok(kinds(r2, 'roomsmall').length === 1 && f.level === 'look' && f.group === 'rooms' && f.vars.name === 'Bedroom 2' && near(fig(f, 'area'), 5.2, 1e-9) && f.guids.includes('rBedroom') === false && f.guids.includes('r1') && f.guids.includes('w1') && /:small$/.test(f.id), '5.2 m2 "Bedroom 2": one look finding with its area, room and walls', f);
    ok(kinds(r2, 'nodoor').length === 0, 'the room has a way in: only the size is said');
    ok(kinds(rs([sq(1, 6.5, 'Bedroom')]), 'roomsmall').length === 0 && kinds(rs([sq(1, 6.4999, 'Bedroom')]), 'roomsmall').length === 1, 'exactly 6.5 m2 is not under the figure');
    ok(kinds(rs([sq(1, 5.2, 'Bedroom 2')], { roomLive: 5 }), 'roomsmall').length === 0, 'typing 5 clears it');
    ok(kinds(rs([sq(1, 5.2, 'Bedroom 2')], { roomLive: 0 }), 'roomsmall').length === 0 && DC.cleanLimits({ roomLive: 0 }).problems.length === 0 && DC.cleanLimits({ roomLive: 0 }).from.roomLive === 'yours', 'typing 0 switches it off and is allowed');
    ok(DC.cleanLimits({ roomLive: 101 }).problems[0]?.field === 'roomLive' && DC.cleanLimits({ roomLive: -1 }).problems.length === 1, 'out of range [0, 100] is refused');
    ok(kinds(rs([sq(1, 7, 'Bedroom 2')], { roomLive: 8 }), 'roomsmall').length === 1, 'typing 8 finds a 7 m2 room');
    r2 = rs([sq(1, 1.2, 'Cell')]); ok(kinds(r2, 'roomsmall').length === 0 && r2.counted.rooms === 0, '1.2 m2 is under the room start: no room, no finding');
    const names = ['Bath', 'WC', 'Toilet', 'Closet', 'Wardrobe', 'Store', 'Storage', 'Pantry', 'Hall', 'Corridor', 'Landing', 'Utility', 'Laundry', 'Garage', 'Plant', 'Master Bath', 'baño', 'Salle de bain', 'Couloir', 'Pasillo'];
    ok(names.every((n) => kinds(rs([sq(1, 3, n)]), 'roomsmall').length === 0) && DC.SMALL_ROOM_WORDS.includes('closet'), 'left-out names give no finding at any size', names.filter((n) => kinds(rs([sq(1, 3, n)]), 'roomsmall').length));
    ok(['Study', 'Bedroom 3', 'Kitchen', 'Storey 2 office', ''].every((n) => kinds(rs([sq(1, 3, n)]), 'roomsmall').length === 1), 'other names, and a room with no name, are checked');
    const a = rs([sq(1, 5.2, 'Bedroom 2')]), b = rs([sq(1, 5.2, 'Bedroom 2')]);
    ok(kinds(a, 'roomsmall')[0].id === kinds(b, 'roomsmall')[0].id, 'the id is stable between runs');
    const bs = DC.basisOf('roomsmall', DC.cleanLimits({}).from), by = DC.basisOf('roomsmall', DC.cleanLimits({ roomLive: 5 }).from);
    ok(bs.kind === 'ours' && !bs.yours && by.kind === 'ours' && by.yours, 'basis: our start figure, then yours once typed');
    ok(DC.roomAreaText(6.5) === '6.5 m²' && DC.roomAreaText(8) === '8 m²' && DC.roomAreaText(6.5, true) === '69.965 ft²', 'the limit in words: m2, or ft2 for an imperial model', [DC.roomAreaText(6.5), DC.roomAreaText(6.5, true)]);
    ok(['dc.f.roomsmall.title', 'dc.f.roomsmall.why', 'dc.f.roomsmall.noname', 'dc.limit.room_live'].every((k) => typeof LANG[k] === 'string') && /\{min\}/.test(LANG['dc.f.roomsmall.title']) && !/complies|meets the code|compliant|regulation/i.test(LANG['dc.f.roomsmall.why']), 'words exist and name no code'); }

  console.log('\ndesign checks: ' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
