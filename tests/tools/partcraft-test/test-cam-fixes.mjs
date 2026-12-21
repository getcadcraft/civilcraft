#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-fixes.mjs — Fix buttons for warnings that name their own remedy (cam-fixes.js, 0.16 MW.1039): the record made by the real
 * maker (a facing under a holder, the pattern overlap, the travel check), applyFix on a copy, the validity check, the limits, the
 * labels, and that the sentences other readers get are identical with and without the records. No solid kernel.
 *   node tools/partcraft-test/test-cam-fixes.mjs
 */
import './fixtures.mjs';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const F = await import(DEV + 'cam-fixes.js');
const C = await import(DEV + 'cam.js');
const CP = await import(DEV + 'cam-paths.js');
const CS = await import(DEV + 'cam-sim.js');
const CM = await import(DEV + 'cam-machcheck.js');
const PT = await import(DEV + 'cam-pattern.js');
const H = await import(DEV + 'cam-holder.js');
const T = await import(DEV + 'cam-tools.js');
const SS = await import(DEV + 'cam-setup-sheet.js');

let n = 0, bad = 0;
const ok = (c, what) => { n++; if (!c) { bad++; console.log('  FAIL ' + what); } };
const clone = (x) => JSON.parse(JSON.stringify(x));

// a 60 × 60 × 50 block (a closed box)
const quad = (a, b, c, d) => [a, b, c, d];
const box = (x0, y0, z0, x1, y1, z1) => [
  quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]), quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
  quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]), quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]),
  quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]), quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1])];
const meshOf = (quads) => { const pos = [], idx = []; for (const q of quads) { const k = pos.length / 3; pos.push(...q.flat()); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); } return { positions: new Float32Array(pos), indices: new Uint32Array(idx), triFace: new Array(idx.length / 3).fill(0) }; };
const regen = { mesh: meshOf(box(0, 0, 0, 60, 60, 50)), faces: [], edges: [], stats: { bbox: { min: [0, 0, 0], max: [60, 60, 50] } } };
const holder = (stickout) => ({ name: 'H', stickout, shankD: 22, segments: [{ d0: 60, d1: 60, h: 40 }] });
const program = (mod) => {
  const s = C.newStudy(); s.setup.axis = '+z';
  s.tools.find((x) => x.id === 'fm50').holder = holder(1);
  s.setup.stock.top = 10;
  s.ops = [C.newOp('face', { id: 'f', name: 'Face 1', tool: 'fm50' })];
  if (mod) mod(s);
  const model = C.machineModel(regen, C.effectiveSetup(s));
  return { study: s, prog: CP.generateProgram(s, regen, { model, sim: new CS.Sim(model, { cell: 1 }), simFor: (m) => new CS.Sim(m, { cell: 1 }) }) };
};

console.log('== stickout');
const { study: s1, prog: p1 } = program();
const path = p1.paths[0];
ok(path.holder && path.holder.status === 'hit', 'the facing under a short holder hits: ' + (path.holder && path.holder.status));
ok(path.fixes && path.fixes.length === 1 && path.fixes[0].at === 0 && path.warnings[0] === H.holderWarnings(path.holder)[0], 'the record sits beside the first sentence');
const fx = path.fixes[0].fix;
ok(fx.kind === 'stickout' && fx.tool === 'fm50' && fx.from === 1 && fx.to >= path.holder.clears && fx.to - path.holder.clears < 0.5 + 1e-9 && (fx.to * 2) % 1 === 0, 'to = clears rounded up to 0.5: ' + JSON.stringify(fx) + ' clears ' + path.holder.clears);
ok(F.fixLabel(fx, s1).key === 'mfg.fix1.stickout' && F.fixLabel(fx, s1).vars.to === fx.to, 'the label names the figure');
const copy = clone(s1), r = F.applyFix(copy, fx);
ok(r.label && r.changed.to === fx.to && copy.tools.find((x) => x.id === 'fm50').holder.stickout === fx.to, 'applyFix sets the stickout on the copy');
ok(s1.tools.find((x) => x.id === 'fm50').holder.stickout === 1, 'and not on the study it was read from');
const again = program((s) => { s.tools.find((x) => x.id === 'fm50').holder.stickout = fx.to; });
ok(again.prog.paths[0].holder.status === 'clear' && again.prog.paths[0].warnings.length === 0 && !again.prog.paths[0].fixes, 'after the fix the holder line is gone');
const stale = clone(s1); stale.tools.find((x) => x.id === 'fm50').holder.stickout = 7;
ok(F.applyFix(stale, fx).refused === 'stale' && stale.tools.find((x) => x.id === 'fm50').holder.stickout === 7, 'the holder changed by hand since: refused, nothing changed');
const gone = clone(s1); gone.tools = gone.tools.filter((x) => x.id !== 'fm50');
ok(F.applyFix(gone, fx).refused === 'stale', 'the tool is gone: refused');
ok(F.applyFix(clone(s1), { ...fx, to: 501 }).refused === 'limit', 'a stickout past the holder limit is refused');
ok(F.stickoutFix({ id: 'x' }, { status: 'hit', clears: 600, stickout: 5 }) === null, 'a stickout that would take more than a holder can be set to gets no record (the warn_never line)');
ok(F.stickoutFix({ id: 'x' }, { status: 'shank', clears: 9, stickout: 5 }) === null, 'the shank line gets none');
ok(F.stickoutFix({ id: 'x' }, { status: 'hit', clears: 499.8, stickout: 5 }).to === 500, 'rounding up reaches the limit but not past it');
const noFix = program((s) => { s.tools.find((x) => x.id === 'fm50').holder.stickout = 1; s.tools.push({ ...clone(s.tools.find((x) => x.id === 'fm50')), id: 'x2', number: 9 }); });
ok(noFix.prog.paths[0].fixes.length === 1, 'a second tool does not add records');

console.log('== the strings other readers get are the ones they got');
const bare = clone(p1); 
const plain = (p) => p.paths.map((x) => JSON.stringify({ w: x.warnings, i: x.info, e: x.error }));
ok(JSON.stringify(plain(p1)) === JSON.stringify(plain(program().prog)), 'the same warnings on every run');
ok(p1.paths[0].warnings.every((w) => typeof w === 'string'), 'warnings are plain strings');
const sheetA = SS.sheetData ? JSON.stringify(SS.sheetData({ setup: s1.setup, tools: s1.tools, ops: s1.ops }, { paths: p1.paths.map((x) => ({ ...x })), stock: { min: [0, 0, 0], max: [60, 60, 50] } }, {})) : '';
const sheetB = SS.sheetData ? JSON.stringify(SS.sheetData({ setup: s1.setup, tools: s1.tools, ops: s1.ops }, { paths: p1.paths.map((x) => { const y = { ...x }; delete y.fixes; return y; }), stock: { min: [0, 0, 0], max: [60, 60, 50] } }, {})) : '';
ok(sheetA === sheetB, 'the setup sheet data is the same with and without the records');
const saved = JSON.stringify(C.readStudy(clone(s1)));
ok(!/fixes|"fix"/.test(saved), 'a saved study carries no record');

console.log('== flute length');
const dr = { id: 'd', fluteLen: 20, d: 6, number: 3 };
const ff = F.fluteFix(dr, 30);
ok(ff.kind === 'flute' && ff.to === 30 && ff.from === 20, 'a 30 mm hole: flute length 30');
ok(F.fluteFix(dr, 30.2).to === 31, 'rounded up to 1 mm');
ok(F.fluteFix(dr, 501) === null && F.fluteFix(dr, 10) === null, 'past the reader limit or not deeper: no record');
const sf = clone(s1); sf.tools.push(T.newTool('drill', { id: 'd', fluteLen: 20, d: 6, number: 3 }));
const fr = F.applyFix(sf, ff);
ok(fr.changed.to === 30 && sf.tools.find((x) => x.id === 'd').fluteLen === 30, 'applyFix sets the flute length on the copy');
sf.tools.find((x) => x.id === 'd').fluteLen = 25;
ok(F.applyFix(sf, ff).refused === 'stale', 'flute length changed since: refused');
const read = C.readStudy(clone(sf));
ok(read.tools.some((x) => x.fluteLen === 25), 'the study still reads');

console.log('== overlap of the two sides');
const ball = { d: 6 };
const of = F.overlapFix(ball, 1);
ok(of.kind === 'sides_overlap' && of.to === 3 && of.from === 1, 'ball radius 3, overlap 1: set 3');
ok(F.overlapFix({ d: 6.1 }, 1).to === 3.1, 'rounded up to 0.1 mm');
ok(F.overlapFix(ball, 3) === null, 'no record when there is no warning');
const so = clone(s1); so.setup.sides = { about: 'x', split: null, overlap: 1, pins: [] };
ok(F.applyFix(so, of).changed.to === 3 && so.setup.sides.overlap === 3, 'applyFix sets the overlap');
ok(F.applyFix(so, of).refused === 'stale', 'and is out of date once it is 3');

console.log('== pattern spacing');
const pat = (o) => PT.cleanPattern({ kind: 'grid', nx: 2, ny: 2, dx: 30, dy: 30, ...o });
const pbox = { min: [0, 0, 0], max: [90, 70, 10] };
const sp = F.spacingFix(pat(), pbox, 6);
ok(sp.to[0] === 97 && sp.to[1] === 77 && sp.kind === 'spacing', 'box 90 × 70 and a 6 mm cutter: 97 × 77 (box + cutter + 1): ' + sp.to);
ok(F.spacingFix(PT.cleanPattern({ kind: 'list', list: [[10, 0]] }), pbox, 6) === null, 'typed offsets get no record');
const ss = clone(s1); ss.setup.pattern = pat();
const sr = F.applyFix(ss, sp);
const placed = PT.placesOf(ss.setup.pattern);
ok(sr.changed && !PT.placeProblems(pbox, { min: [-1e6, -1e6], max: [1e6, 1e6] }, placed).overlap, 'after it the places do not overlap');
ok(Math.abs(placed[1].x - placed[0].x - pbox.max[0]) >= 6 + 1 - 1e-9, 'and stand a cutter diameter plus 1 mm apart');
ok(F.applyFix(ss, sp).refused === 'stale', 'spacing changed since: refused');
const one = F.spacingFix(pat({ ny: 1, dy: 5 }), pbox, 6);
ok(one.to[1] === 5 && F.fixLabel(one).key === 'mfg.fix1.spacing_one', 'a single row keeps the other spacing and has the one-figure label');
ok(F.fixLabel(sp).key === 'mfg.fix1.spacing' && F.fixLabel(sp).vars.dx === 97, 'two directions: two figures');
const pn = F.spacingFix(pat({ dx: -30 }), pbox, 6);
ok(pn.to[0] === -97, 'a negative direction stays negative');

console.log('== the travel check: feed and pocket');
const mach = (m) => { const s = clone(s1); s.setup.machine = { ...s.setup.machine, def: { name: 'M', kind: 'mill', travel: [500, 500, 500], rpmMax: 24000, rapid: 5000, feedMax: 4000, toolChange: 0, pockets: 8, ...m }, maxRpm: 24000 }; return s; };
const pathFor = (tool, feed, num) => ({ op: { id: 'f' }, tool: { ...tool, number: num ?? tool.number }, speeds: { feed } });
const ft = F.feedFix(pathFor({ id: 'em6', feed: null, number: 1 }, 6000), 4000);
ok(ft.kind === 'feed' && ft.to === 4000 && ft.from === 6000, 'feed record');
const sm = mach({}); sm.tools = [{ id: 'em6', number: 1, feed: null }];
const fa = F.applyFix(sm, ft);
ok(fa.changed.to === 4000 && sm.tools[0].feed === 4000, 'the tool feed override is set to the machine highest (the feed was computed)');
const sm2 = mach({}); sm2.tools = [{ id: 'em6', number: 1, feed: 6000 }];
ok(F.applyFix(sm2, ft).refused === 'stale', 'a typed feed changed since: refused');
const sm3 = mach({ feedMax: 3000 }); sm3.tools = [{ id: 'em6', number: 1, feed: null }];
ok(F.applyFix(sm3, ft).refused === 'stale', 'the machine changed since: refused');
ok(F.fixLabel(ft).vars.to === 4000 && F.fixLabel(ft).kinds.to === 'feed', 'the feed label');
const pk = F.pocketFix(pathFor({ id: 't12', number: 12 }, 1000), 8);
const sp1 = mach({}); sp1.tools = [{ id: 't1', number: 1 }, { id: 't2', number: 2 }, { id: 't12', number: 12 }];
ok(F.fixLabel(pk, sp1).vars.to === 3, 'tools 1, 2 and 12 on 8 pockets: pocket 3');
const pr = F.applyFix(sp1, pk);
ok(pr.changed.to === 3 && sp1.tools[2].number === 3, 'applyFix moves tool 12 to pocket 3');
const full = mach({}); full.tools = Array.from({ length: 8 }, (_, i) => ({ id: 't' + i, number: i + 1 })).concat([{ id: 't12', number: 12 }]);
ok(F.fixLabel(pk, full) === null && F.applyFix(full, pk).refused === 'limit', '8 tools in 8 pockets and a ninth: no button, and a refusal');
const sp2 = mach({}); sp2.tools = [{ id: 't12', number: 5 }];
ok(F.applyFix(sp2, pk).refused === 'stale', 'the tool already moved: refused');
// the real travel check carries the records
const line = CM.travelCheck([{ op: { id: 'f' }, tool: { id: 'em6', number: 12, feed: null, d: 6 }, speeds: { feed: 6000, rpm: 1000 }, moves: [{ t: 'rapid', p: [0, 0, 5] }, { t: 'feed', p: [10, 0, 5], f: 6000 }] }], mach({}).setup, { min: [0, 0, 0], max: [60, 60, 50] });
ok(line.some((l) => l.kind === 'feed' && l.fix && l.fix.to === 4000) && line.some((l) => l.kind === 'pockets' && l.fix && l.fix.pockets === 8), 'the travel check lines carry a record: ' + JSON.stringify(line.map((l) => l.kind)));
ok(!line.some((l) => l.kind === 'rpm' && l.fix) && !line.some((l) => l.kind === 'travel' && l.fix), 'other lines have none');
ok(F.applyFix(clone(s1), { kind: 'nope' }).refused === 'stale' && F.applyFix(null, ft).refused === 'stale', 'an unknown kind or no study: refused');

console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
