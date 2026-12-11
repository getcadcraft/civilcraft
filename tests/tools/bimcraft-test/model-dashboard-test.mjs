/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model-dashboard-test.mjs: the model dashboard's figures, snapshots, targets and page file (market watch row MW.576), on the small
 * house changed through BimCraft's own ops. node bin/test-bimcraft.mjs --dashboard10
 */
import path from 'node:path';
import { checks10Mode } from './checks10-test.mjs';
import { HOUSE as H } from './make-small-house.mjs';

export async function dashboardRun(ctx) {
  const T = await checks10Mode(ctx);
  const { ok, house, reopen, OPS, ModelWriter } = T;
  const D = await import(path.join(ctx.APP, 'model-dashboard.js'));
  const tr = (k, v) => k + (v ? ':' + JSON.stringify(v) : '');
  const get = (f, id) => f.find((x) => x.id === id);

  console.log('== MW.576 figures on the small house');
  const B = await house();
  let inp = D.readInput(B.ed, { fileSize: 12345 });
  let f = D.figures(inp);
  ok(get(f, 'rooms.count').value === 2 && get(f, 'rooms.unnamed').value === 0, 'two rooms, none unnamed', JSON.stringify(get(f, 'rooms.count')));
  const lvl = inp.levels[0].name;
  const area = get(f, 'area.level.' + lvl).value;
  ok(Math.abs(area - 2 * H.roomArea / 1e6) < 0.01, 'room area on the level is 2 x 32.16 m2', area);
  ok(get(f, 'el.kind.IFCDOOR')?.value === 2 && get(f, 'el.kind.IFCWINDOW')?.value === 3, 'two doors and three windows by class', JSON.stringify(f.filter((x) => x.id.startsWith('el.kind.')).map((x) => x.id + '=' + x.value)));
  ok(get(f, 'el.nolevel').value === 0 && get(f, 'file.size').value === 12345, 'no element without a level; file size carried', '');
  ok(get(f, 'audit.open.rooms').value === null && get(f, 'verify.unchecked').value === null, 'no audit run: findings are null (a dash), not 0');
  ok(D.fmtValue(null, '') === '–' && D.fmtValue(0, '') === '0', 'a dash for null, 0 stays 0');
  ok(f.every((x) => x.value === null || Number.isFinite(x.value)), 'every value is a number or null');
  const none = D.figures({});
  ok(none.find((x) => x.id === 'rooms.count').value === null && none.find((x) => x.id === 'types.inuse').value === null, 'a model that cannot be read gives null everywhere');

  console.log('== snapshot, change, series');
  let snaps = D.takeSnapshot([], { at: '2026-12-09T10:00:00Z', name: 'Monday', figs: f });
  const sn = OPS.snapshotModel(B.ed);
  const door = sn.openings.filter((o) => o.kind === 'door');
  B.ed.modelChange(OPS.removeElements({ walls: [], openings: door.map((o) => o.guid), derived: [] }));
  const living = sn.derived.spaces.find((s) => s.name === 'Living room');
  B.ed.modelChange(OPS.changeDerived(living.guid, { name: 'Room 1' }));
  inp = D.readInput(B.ed, {}); f = D.figures(inp);
  const dl = D.delta(f, snaps[0]);
  ok(dl.get('el.kind.IFCDOOR') === -2 && dl.get('rooms.unnamed') === 1, 'doors -2, unnamed rooms +1 against Monday', dl.get('el.kind.IFCDOOR') + ' ' + dl.get('rooms.unnamed'));
  ok(dl.get('audit.open.rooms') === null, 'a figure null on one side has no change');
  ok(D.fmtDelta(-2, '') === '−2' && D.fmtDelta(1, '') === '+1' && D.fmtDelta(null, '') === '–', 'change text');
  ok(JSON.stringify(D.series(snaps, f, 'el.kind.IFCDOOR')) === '[2,0]', 'series: Monday then now', JSON.stringify(D.series(snaps, f, 'el.kind.IFCDOOR')));
  let many = [];
  for (let i = 0; i < 55; i++) many = D.takeSnapshot(many, { at: '2026-12-09', name: 'S' + i, figs: f });
  ok(many.length === 50 && many[0].name === 'S5' && many[49].name === 'S54', 'only the newest 50 snapshots are kept');

  console.log('== targets');
  const tg = D.cleanTargets({ 'rooms.unnamed': { op: 'max', value: 0 }, bad: { op: 'x', value: 1 }, worse: { op: 'min', value: 'a' } });
  ok(Object.keys(tg).length === 1, 'targets: junk is dropped');
  let j = D.judge(f, tg)[0];
  ok(j.met === false && j.now === 1, 'unnamed rooms at most 0: not met');
  B.ed.modelChange(OPS.changeDerived(living.guid, { name: 'Living room' }));
  j = D.judge(D.figures(D.readInput(B.ed, {})), tg)[0];
  ok(j.met === true, 'named again: met');
  ok(D.judge(D.figures({}), tg)[0].met === null, 'a figure that cannot be read: neither met nor not met');

  console.log('== saved with the model');
  const w = new ModelWriter(B.ed.W, B.ed.api, B.ed.mid);
  B.ed.modelChange(D.storeOp({ snapshots: snaps, targets: tg }));
  const B2 = await reopen(B);
  const st = D.readStore(new ModelWriter(B2.ed.W, B2.ed.api, B2.ed.mid));
  ok(st.snapshots.length === 1 && st.snapshots[0].name === 'Monday' && st.targets['rooms.unnamed'].op === 'max', 'snapshots and targets come back after save and reopen');

  console.log('== the page and the file');
  const evil = D.figures({ levels: [{ name: '<script>alert(1)</script>' }], elements: [], rooms: [{ level: '<script>alert(1)</script>', use: '"><img src=x>', name: '<script>', number: '1', area: 10 }] });
  const html = D.dashboardHtml({ name: '<script>alert(2)</script>', date: '2026-12-09', figs: evil, snapshots: snaps, targets: {}, auditAt: '' }, tr);
  ok(!/<script/i.test(html) && !/<img/i.test(html) && /&lt;script&gt;/.test(html), 'a room, level, use and model named <script> is escaped');
  ok(!/https?:\/\//.test(html) && !/<link|@import|<img|<iframe/i.test(html), 'no outside address, no link, no script in the file', html.slice(0, 300));
  ok(/<svg/.test(html), 'trend lines are inline SVG');
  const csv = D.dashboardCsv({ name: 'x', figs: [{ id: 'a', label: '=cmd()', vars: {}, value: 3, unit: '' }], snapshots: [{ at: '2026-12-09', name: 'M, "q"', figures: [{ id: 'a', value: 2 }] }] }, (k) => k);
  ok(/'=cmd\(\)/.test(csv) && /"M, ""q"" \(2026-12-09\)"/.test(csv) && csv.split('\r\n')[1].endsWith(',3,2'), 'CSV: a formula-looking label is defused, commas and quotes are quoted, snapshots are columns', csv);
  const sv = D.trendSvg([1, 2]);
  ok((sv.match(/<circle/g) || []).length === 2, 'a trend line with two points has two dots');
  return T.done();
}
