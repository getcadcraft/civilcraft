/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site-progress-test.mjs: MW.510, progress marked on site against the 4D plan, and the baseline. node bin/test-bimcraft.mjs --siteprogress
 * The mark round-trips through the IFC (the small house, changed through BimCraft's own ops); recordedAt, compare, the baseline shift and the
 * CSV are pure (ifc-4d.js). Every expected value is worked out in the comment beside it. The page run is browser-site-progress.mjs.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function siteProgressMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let good = 0, bad = 0;
  const ok = (c, m, d = '') => { if (c) good++; else { bad++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
  const F = await import(path.join(APP, 'ifc-4d.js'));
  const SM = await import(path.join(APP, 'site-progress-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const D = F.parseDay;

  console.log('== recordedAt: by date, and the first and last day');
  const marks = new Map([['a', { state: 'done', on: D('2026-11-10') }], ['b', { state: 'started', on: D('2026-11-10') }], ['c', { state: 'notstarted', on: D('2026-11-10') }], ['d', { state: 'done', on: D('2026-11-20') }]]);
  let rec = F.recordedAt(marks, D('2026-11-10'));
  ok(rec.get('a') === 'built' && rec.get('b') === 'progress' && rec.get('c') === 'waiting', 'a mark dated on the day counts: done built, started in progress, not started waiting');
  ok(rec.get('d') === 'waiting' && rec.size === 4, 'a mark dated later reads waiting; unmarked elements are not in the map');
  rec = F.recordedAt(marks, D('2026-11-09'));
  ok(rec.get('a') === 'waiting' && rec.get('b') === 'waiting', 'the day before the mark: nothing yet');
  ok(F.recordedAt(marks, D('2026-11-20')).get('d') === 'built', 'the last day: the later mark counts');

  console.log('== compare: behind, ahead, days, the share');
  // T1 2026-11-02..11-06 keys w1 w2; T2 2026-11-09..11-13 keys w3; T3 2026-12-01..12-05 keys s1. Day = 2026-11-10.
  const tasks = [{ name: 'T1', start: D('2026-11-02'), finish: D('2026-11-06'), keys: ['w1', 'w2'] }, { name: 'T2', start: D('2026-11-09'), finish: D('2026-11-13'), keys: ['w3'] },
    { name: 'T3', start: D('2026-12-01'), finish: D('2026-12-05'), keys: ['s1'] }];
  const day = D('2026-11-10');
  const recorded = F.recordedAt(new Map([['w1', { state: 'done', on: D('2026-11-05') }], ['s1', { state: 'done', on: D('2026-11-08') }], ['x1', { state: 'done', on: D('2026-11-01') }]]), day);
  const volumes = new Map([['w1', 10], ['w2', 30], ['w3', 20], ['s1', 40], ['x1', 100]]);
  const c = F.compare(F.statusAt(tasks, day), recorded, tasks, day, { volumes });
  const r = Object.fromEntries(c.rows.map((x) => [x.name, x]));
  ok(r.T1.behind === 1 && r.T1.flag === 'behind' && r.T1.days === 4, 'T1 planned built since the 7th: w2 not marked is behind, 4 days (10th − Finish the 6th)', r.T1);
  ok(r.T2.flag === 'ok' && r.T2.days === 0, 'T2 is in progress today: neither behind nor ahead');
  ok(r.T3.ahead === 1 && r.T3.flag === 'ahead' && r.T3.days === D('2026-12-05') + 1 - day, 'T3 not planned until December but s1 is done: ahead, 26 days', r.T3);
  ok(c.totals.behind === 1 && c.totals.ahead === 1 && c.totals.behindTasks === 1 && c.totals.aheadTasks === 1, 'totals: one behind, one ahead');
  ok(c.totals.outside === 1 && c.totals.elements === 5 && c.totals.done === 3, 'x1 is marked but in no task: counted in the share, not in behind or ahead', c.totals);
  ok(c.totals.pctCount === 60 && c.totals.pctVolume === 75, 'share done: 3 of 5 by count = 60 %; (10 + 40 + 100) / 200 by volume = 75 %', c.totals);
  const first = F.compare(F.statusAt(tasks, D('2026-11-06')), F.recordedAt(new Map(), D('2026-11-06')), tasks, D('2026-11-06'));
  ok(first.totals.behind === 0, 'on the last day of T1 it is still in progress: not behind');
  const next = F.compare(F.statusAt(tasks, D('2026-11-07')), F.recordedAt(new Map(), D('2026-11-07')), tasks, D('2026-11-07'));
  ok(next.totals.behind === 2 && next.rows[0].days === 1, 'the day after Finish: both elements behind, 1 day');
  ok(F.compare(new Map(), new Map(), [], day).totals.pctCount === null, 'no elements: no share');

  console.log('== the baseline shift and the CSV');
  const base = F.baselineOf(tasks, D('2026-11-01'));
  const moved = [{ ...tasks[0], finish: tasks[0].finish + 3 }, tasks[1], { name: 'T9', start: 1, finish: 2, keys: [] }];
  ok(JSON.stringify(F.shiftOf(moved[0], base)) === '{"start":0,"finish":3}' && F.shiftOf(moved[1], base).finish === 0 && F.shiftOf(moved[2], base) === null, 'a finish moved three days shows +3; an unchanged task 0; a new task has no baseline');
  const csv = F.siteCsv(moved, base, c.rows);
  const lines = csv.trim().split('\r\n');
  ok(lines.length === 4 && lines[0].startsWith('Task,') && lines[1] === 'T1,2026-11-02,2026-11-09,2026-11-02,2026-11-06,started,-4', 'CSV: header and one row per task; T1 row carries baseline dates, state started (1 of 2 done), -4 days', lines[1]);
  ok(lines[3].startsWith('T9,') && lines[3].split(',')[3] === '', 'a task with no baseline leaves those cells empty');
  ok(/^"'=x/.test(F.siteCsv([{ name: '=x()', start: 1, finish: 2 }], null, []).split('\r\n')[1]), 'CSV guards formula cells');

  console.log('== the mark and the baseline in the IFC');
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/bimcraft/small-house.ifc'))));
  const ed = new IfcEditor(WebIFC, eng), W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const wg = OPS.snapshotModel(ed).walls.map((x) => x.guid);
  ok(SM.readSiteProgress(W()).length === 0, 'a model drawn by hand carries no site mark');
  ed.modelChange(SM.setSiteProgressOp([wg[0], wg[1], wg[2]], 'done', { on: '2026-12-02', by: 'Ann' }));
  let list = SM.readSiteProgress(W());
  ok(list.length === 3 && list.every((x) => x.record.state === 'done' && x.record.on === '2026-12-02' && x.record.by === 'Ann'), 'three walls marked done in one op');
  ed.undo();
  ok(SM.readSiteProgress(W()).length === 0, 'one undo takes all three marks off');
  ed.redo();
  ok(SM.readSiteProgress(W()).length === 3, 'redo puts them back');
  // MW.766: the phone card's mark of two picked walls is one step, with the live session's name on each
  ed.modelChange(SM.setSiteProgressOp([wg[0], wg[1]], 'done', { on: '2026-12-13', by: 'Phone Pia' }));
  ok(SM.readSiteProgress(W()).filter((x) => x.record.by === 'Phone Pia').length === 2, 'two walls marked in one op carry the name');
  ed.undo();
  ok(SM.readSiteProgress(W()).every((x) => x.record.by === 'Ann'), 'one undo takes both of those marks back');
  ed.modelChange(SM.setSiteProgressOp([wg[0]], 'started', { on: '2026-12-03' }));
  ok(SM.readSiteProgress(W()).find((x) => x.guid === wg[0]).record.state === 'started', 'a new mark replaces the old one');
  ed.modelChange(SM.setSiteProgressOp([wg[1]], '', {}));
  ok(SM.readSiteProgress(W()).length === 2, 'Take the mark off: the element goes back to none');
  let key = null; try { ed.modelChange(SM.setSiteProgressOp([wg[0]], 'done', { on: '12/02/2026' })); } catch (e) { key = e.key; }
  ok(key === 'site.err.on', 'a date that is not YYYY-MM-DD is refused', key);
  key = null; try { ed.modelChange(SM.setSiteProgressOp([wg[0]], 'finished', { on: '2026-12-02' })); } catch (e) { key = e.key; }
  ok(key === 'site.err.state', 'an unknown state is refused', key);
  ok(SM.readBaseline(W()) === null, 'no baseline yet');
  ed.modelChange(SM.setBaselineOp(base));
  ed.modelChange(SM.setBaselineOp(F.baselineOf(tasks.slice(0, 2), D('2026-11-02'))));
  // a mark must not touch the verification record, and the reverse
  ok(!w0(W(), wg[0], 'CadCraft_Verification'), 'a site mark leaves the verification record alone');
  function w0(w, id, name) { return w.readPset(id, name); }
  const saved = ed.save();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(saved);
  const ed2 = new IfcEditor(WebIFC, eng2), W2 = new ModelWriter(WebIFC, ed2.api, ed2.mid);
  list = SM.readSiteProgress(W2);
  ok(list.length === 2 && list.find((x) => x.guid === wg[0]).record.state === 'started' && list.find((x) => x.guid === wg[2]).record.state === 'done', 'saved and opened again: the marks are there');
  const bl = SM.readBaseline(W2);
  ok(bl && bl.date === D('2026-11-02') && bl.tasks.length === 2 && bl.tasks[0].name === 'T1' && bl.tasks[0].finish === tasks[0].finish, 'saved and opened again: the baseline (the second Keep replaced the first) is there', bl);

  console.log(`\nsite-progress: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
