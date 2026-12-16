#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.601: riser numbers and tread tags (stair-steps.js, elev-marks.js, plan-marks.js; no DOM). */
const APP = '../../public_html/assets/apps/bimcraft/dev/';
const S = await import(APP + 'stair-steps.js'), M = await import(APP + 'elev-marks.js'), P = await import(APP + 'plan-marks.js');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d === undefined ? '' : JSON.stringify(d).slice(0, 500)); } };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;

const base = { kind: 'straight', turn: 'left', start: [0, 0], angle: 0, width: 914.4, riserMax: 177.8, tread: 254, split: 0.5, gap: 50.8, railings: 'both', railHeight: 914.4 };
const H16 = 16 * 177.8, H18 = 18 * 177.8;
const st16 = S.stairSteps(base, H16), st18 = S.stairSteps(base, H18);
ok(st16.n === 16 && st16.steps.length === 16 && st18.n === 18, 'a straight stair of 16 and of 18 risers', [st16.n, st18.n]);
ok(st16.steps.every((s, i) => s.k === i + 1 && near(s.a[0], i * 254) && near(s.b[0], i * 254) && near(s.z0, i * 177.8) && near(s.z1, (i + 1) * 177.8)), 'riser k stands (k-1) goings along, from (k-1) to k risers high');
ok(st16.steps.every((s) => near(s.into[0], 1) && near(s.into[1], 0)), 'every riser is walked up the same way, the last one too', st16.steps[15].into);
ok(st16.steps.slice(0, 15).every((s) => s.tread) && !st16.steps[15].tread && st16.steps[15].poly === null, 'the last riser goes up to the floor above: no tread');

for (const [kind, extra] of [['l', {}], ['u', {}], ['winder', {}], ['spiral', { width: 762, riserMax: 241.3, tread: 190.5 }], ['curved', { start: [3000, 0], through: [0, 3000], end: [-3000, 0] }], ['curved', { start: [3000, 0], through: [0, 3000], end: [-3000, 0], land: 7 }], ['l', { turn: 'right' }], ['u', { turn: 'right' }]]) {
  const s = S.stairSteps({ ...base, kind, ...extra }, 3000);
  const name = kind + ' ' + (extra.turn || '') + (extra.land ? ' with a landing' : '');
  ok(s && s.steps.length === s.n && s.steps.every((q, i) => q.k === i + 1 && near(q.z1, (i + 1) * s.rise) && [...q.a, ...q.b, ...q.into].every(Number.isFinite)), name + ': one step per riser, counted up', s && [s.n, s.steps.length]);
  ok(s.steps.every((q) => Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]) <= base.width * (kind === 'winder' ? 1.42 : 1) + 2), name + ': no riser wider than the stair (a winder radial line is longer)', s.steps.map((q) => Math.round(Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]))));
}

// words
ok(S.stepText({ k: 7, going: 279.4, rise: 180.975, tread: true }, { going: true, rise: true }, 'ftin') === '7, 11", 7 1/8"', 'number, going and rise in feet and inches', S.stepText({ k: 7, going: 279.4, rise: 180.975, tread: true }, { going: true, rise: true }, 'ftin'));
ok(S.stepText({ k: 7, going: 280, rise: 178, tread: true }, { going: true, rise: true }, 'mm') === '7, 280 mm, 178 mm', 'and in millimetres', S.stepText({ k: 7, going: 280, rise: 178, tread: true }, { going: true, rise: true }, 'mm'));
ok(S.stepText({ k: 7, going: 254, rise: 178, tread: true }, {}, 'mm') === '7' && S.stepText({ k: 16, going: 254, rise: 178, tread: false }, { going: true }, 'mm') === '16', 'a plain number; a riser with no tread shows no going');
ok(S.stepsChosen(16, 'all').length === 16 && S.stepsChosen(16, 'fifth').join() === '5,10,15' && S.stepsChosen(16, 'ends').join() === '1,16', 'every riser, every fifth, first and last');

// a section looking north at a stair that climbs east, and an elevation that looks up the stair from its foot
const stairs = (s) => [{ guid: 'stairguid', storey: 1, ...s }];
const snap = { levels: [{ id: 1, guid: 'lv', elevation: 0, height: H16 }], walls: [], openings: [] };
const sec = { kind: 'section', key: 'section:0123456789abcdefghijkl', dir: [0, 1], right: [1, 0], o: [0, -2000], base: 0, depth: 0 };
const ctx = (s) => ({ walls: [], openings: [], services: [], names: {}, stairs: stairs(s) });
const seen = M.seenElements(sec, snap, ctx(st16));
ok(seen.length === 16 && seen.every((e, i) => e.of === 'step' && e.step === i + 1 && near(e.x, i * 254) && near(e.y, (i + 0.5) * 177.8) && e.side === -1), 'section: each point is the middle of its riser; the number goes on the side the step is walked from', seen.slice(0, 2));
ok(M.seenElements({ ...sec, o: [0, 2000] }, snap, ctx(st16)).length === 0, 'a stair in front of the section line is not seen');
ok(M.seenElements({ ...sec, depth: 100 }, snap, ctx(st16)).length === 0, 'nor one beyond its depth');
const wall = { id: 9, guid: 'w', storey: 1, a: [-1000, -1000], b: [6000, -1000], t: 200, height: 4000 };
ok(M.seenElements(sec, { ...snap, walls: [wall] }, ctx(st16)).length === 0, 'nor one behind a nearer wall');
const front = { kind: 'elevation', key: 'elevation:west', dir: [1, 0], right: [0, -1], o: [0, 0], base: 0 };
const f = M.seenElements(front, snap, ctx(st16));
ok(f.length === 16 && f.every((e) => near(e.x, -457.2) && e.side === -1), 'elevation up the stair: the numbers stand off its left side', f[0]);

// Number risers
const key = sec.key, give = (specs, n = 1) => specs.map((s, i) => ({ ...s, id: 'vmark-' + (n + i) }));
let plan = M.numberPlan({ marks: [], seen, key, stair: 'stairguid', choice: 'all', ratio: 50 });
ok(plan.specs.length === 16 && !plan.remove.length && plan.specs.every((s) => s.of === 'step' && s.num && !s.leader && s.offset[0] < 0 && s.offset[1] === 0), 'every riser: 16 plain numbers beside the risers');
let marks = give(plan.specs);
let placed = M.placeMarks(marks, seen, ctx(st16), 50);
ok(placed.map((m) => m.text).join() === Array.from({ length: 16 }, (_, i) => i + 1).join(), '1 to 16', placed.map((m) => m.text));
ok(placed.every((m) => m.x + m.size.w / 2 < m.to[0]), 'each stands clear of its riser line');
const boxes = placed.map(M.boxOfMark), meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
ok(boxes.every((a, i) => boxes.every((b, j) => i === j || !meet(a, b))), 'and no two meet at 1:50');
plan = M.numberPlan({ marks, seen, key, stair: 'stairguid', choice: 'fifth' });
ok(plan.specs.length === 0 && plan.remove.length === 13 && plan.n === 3, 'every fifth after every riser: the others go, 5 10 15 stay', plan.remove.length);
plan = M.numberPlan({ marks: [], seen, key, stair: 'stairguid', choice: 'fifth' });
ok(plan.specs.map((s) => s.step).join() === '5,10,15', 'every fifth on a bare view: 5, 10, 15');
const tag = { ...M.stepSpec(seen[6], { key, going: true, rise: true, leader: true }), id: 'vmark-99' };
plan = M.numberPlan({ marks: [tag], seen, key, stair: 'stairguid', choice: 'all' });
ok(plan.specs.length === 15 && !plan.specs.some((s) => s.step === 7) && !plan.remove.length, 'a tread tag of your own is left to its step');
ok(M.placeMarks([tag], seen, ctx(st16), 50)[0].text === '7, 10", 7"', 'the tag reads number, going, rise', M.placeMarks([tag], seen, ctx(st16), 50)[0]?.text);

// the stair changes, then goes
const seen18 = M.seenElements(sec, snap, ctx(st18));
let t = M.placeMarks([tag], seen18, ctx(st18), 50)[0];
ok(t.step === 7 && t.text.startsWith('7, ') && near(t.to[0], 6 * 254) && near(t.to[1], 6.5 * 177.8), '18 risers: the tag is still on step 7', t);
const shortSt = S.stairSteps(base, 6 * 177.8);
t = M.placeMarks([tag], M.seenElements(sec, snap, ctx(shortSt)), ctx(shortSt), 50)[0];
ok(t.text === '?' && t.gone && !t.leader && near(t.x, tag.at[0] + tag.offset[0]), 'a step that is gone reads ? where it stood', t);
t = M.placeMarks([tag], [], { ...ctx(st16), stairs: [] }, 50)[0];
ok(t?.text === '?', 'the stair deleted: ?', t);
ok(M.placeMarks([tag], [], ctx(st16), 50).length === 0, 'a step that is only out of sight draws nothing');
ok(M.viewMarkNotes(M.placeMarks(marks, seen, ctx(st16), 50)).every((n) => n.t === 'vmark' && n.of === 'step' && n.s), 'the sheets get a note for each');
ok(M.markAll({ seen, marks: [], ctx: ctx(st16), key }).specs.length === 0, 'Tag all untagged leaves stair steps alone');

// on a plan
const pctx = { walls: [], openings: [], stairs: stairs(st16) };
const rec = { kind: 'mark', of: 'step', storey: 1, ref: { k: 's', el: 'stairguid', step: 7 }, at: [0, 0], src: 'mark', shape: 'none', going: true, rise: true, leader: true, offset: [0, 900] };
let g = P.markGeometry(rec, pctx, { ratio: 50, units: 'ftin' });
ok(g && g.text === '7, 10", 7"' && near(g.C[0], 6.5 * 254) && near(g.C[1], 0) && near(g.handle[1], 900), 'plan: on the middle of tread 7, offset to the side', g && [g.text, g.C, g.handle]);
g = P.markGeometry(rec, { walls: [], openings: [], stairs: [] }, { ratio: 50 });
ok(g === null || g.text === '?', 'plan: stair gone, no point ever seen is (0,0)', g?.text);
g = P.markGeometry({ ...rec, at: [1651, 0] }, { walls: [], openings: [], stairs: [] }, { ratio: 50 });
ok(g.text === '?' && near(g.handle[0], 1651) && near(g.handle[1], 900) && g.prims.length === 1, 'plan: stair deleted, ? where it stood, no leader', [g.text, g.handle]);

// ---- a real model: the marks written to the file, undone, read again after the stair changes and goes
{
  const fs = await import('node:fs'), url = (f) => new URL(APP + f, import.meta.url);
  const WebIFC = await import(fs.existsSync(url('ifc/api.js')) ? url('ifc/api.js').href : new URL('../../lib/ifc/api.js', import.meta.url).href);
  const { IfcModel } = await import(APP + 'ifc-model.js'), { IfcEditor } = await import(APP + 'ifc-edit.js'), N = await import(APP + 'new-model.js');
  const OPS = await import(APP + 'model-ops.js'), ST = await import(APP + 'res-stair.js'), RS = await import(APP + 'res-sheets.js'), PA = await import(APP + 'plan-annos.js');
  const { ModelWriter } = await import(APP + 'model-write.js'), EE = await import(APP + 'elev-edit.js');
  await import(APP + 'plan-annos-ctx.js');
  (await import(APP + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(url('lang/en.json'), 'utf8')) });
  const log = console.log, warn = console.warn; console.log = console.warn = () => {};
  const eng = await IfcModel.create(WebIFC, null);
  await eng.load(new TextEncoder().encode(N.newBuilding({ name: 'Steps', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'a.ifc', now: new Date('2026-12-14T12:00:00Z') })));
  console.log = log; console.warn = warn;
  const ed = new IfcEditor(WebIFC, eng), doOp = (o) => ed.modelChange(o, { label: 'x', verb: '' });
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const lv = OPS.snapshotModel(ed).levels[0];
  doOp(ST.placeStair({ level: lv.guid, kind: 'straight', start: [1000, 2500], angle: 0, width: 1000, riserMax: 177.8, top: 'rise', rise: H16, well: false }));
  const guid = ST.readStairs(W())[0].guid;
  doOp(RS.placeSectionLine({ level: lv.guid, a: [-1000, 1000], b: [8000, 1000] }));
  const sl = RS.readSectionLines(W())[0], key = 'section:' + sl.guid;
  const view = () => {
    const snap = OPS.snapshotModel(ed), F = EE.frameOf(key, { levels: snap.levels, sections: RS.readSectionLines(W()) }), c = M.markContext(W());
    const seen = M.seenElements(F, snap, c);
    return { seen, ctx: c, placed: M.placeMarks(M.readViewMarks(W(), key), seen, c, 50) };
  };
  let v = view();
  ok(v.seen.length === 16 && near(v.seen[0].x, 1000) && near(v.seen[6].x, 1000 + 6 * 254), 'model: the section sees the 16 steps where the stair stands', v.seen.slice(0, 2));
  const np = M.numberPlan({ marks: [], seen: v.seen, key, stair: guid, choice: 'all', ratio: 50 });
  doOp(M.applyViewMarks(np.specs, np.remove));
  ok(view().placed.map((m) => m.text).join() === Array.from({ length: 16 }, (_, i) => i + 1).join(), 'model: 1 to 16 written and read back');
  ed.undo(); ok(M.readViewMarks(W()).length === 0, 'model: one Undo takes all 16');
  ed.redo(); ok(M.readViewMarks(W()).length === 16, 'model: Redo');
  v = view();
  const fifth = M.numberPlan({ marks: M.readViewMarks(W(), key), seen: v.seen, key, stair: guid, choice: 'fifth' });
  doOp(M.applyViewMarks(fifth.specs, fifth.remove));
  ok(view().placed.map((m) => m.text).join() === '5,10,15', 'model: every fifth takes the others away in one step');
  v = view();
  doOp(M.saveViewMarks([M.stepSpec(v.seen[6], { key, going: true, rise: true, leader: true })]));
  // the plan: a tread tag
  const at = [1000 + 6.5 * 254, 2500];
  doOp(PA.savePlanAnno({ kind: 'mark', view: 'plan:' + lv.guid, level: lv.guid, of: 'step', ref: { k: 's', el: guid, step: 7 }, at, src: 'mark', shape: 'none', going: true, rise: true, leader: true, offset: [0, 900] }));
  const plan = () => { const a = PA.readPlanAnnos(W()).find((x) => x.of === 'step'); const g = a && PA.annoGeometry(a, PA.planContext(W(), a.storey), { ratio: 50, units: 'ftin' }); return { a, g }; };
  ok(plan().g?.text === '7, 10", 7"', 'model: the plan tag is kept and reads', plan().g?.text);
  doOp(ST.changeStair(guid, { rise: H18 }));
  v = view();
  ok(v.seen.length === 18 && v.placed.find((m) => m.step === 7)?.text === '7, 10", 7"' && plan().g?.text === '7, 10", 7"', 'model: 18 risers, the tags stay on step 7', v.placed.map((m) => m.text));
  doOp(ST.changeStair(guid, { start: [2000, 2500] }));
  ok(near(plan().g.C[0], 2000 + 6.5 * 254, 1) && near(view().placed.find((m) => m.step === 7).to[0], 2000 + 6 * 254, 1), 'model: the stair moves, both tags go with it', plan().g.C);
  const bytes = ed.save();
  ok(/CadCraft_ViewMarks/.test(new TextDecoder('latin1').decode(bytes)), 'model: the marks are in the file');
  doOp(ST.removeStairs([guid]));
  v = view();
  ok(v.placed.length === 4 && v.placed.every((m) => m.text === '?' && m.gone), 'model: the stair deleted, its marks read ?', v.placed.map((m) => m.text));
  ok(plan().g?.text === '?' && near(plan().g.C[0], 1000 + 6.5 * 254, 1), 'model: and the plan tag, where it stood when last saved', plan().g?.text);
}

console.log(`stair-steps: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
