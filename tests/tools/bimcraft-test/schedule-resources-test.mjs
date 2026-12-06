/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --schedule-resources` (0.13 MW.114, lane 1): schedule-resources.js — resources and needs in and out,
 * the Resources column in the task CSVs (a list without it is written byte for byte as before), demand, shortages, cost, levelling,
 * the histogram. Every level case asserts the finish is the same before and after.
 *
 * Hand-made level case H (count Crew = 2): Z runs day 0..9, no needs (the finish, day 9). K 0..9 needs Crew 1 (it is critical via Z? no,
 * K alone is 10 days, float 0). Cases are worked out beside each check below.
 *   Case 1: A, B, C each day 0..3, Crew:1, Z 0..9 no needs. Float 6 each. Days 0..3 need 3 > 2. A is pushed first (most float, tie by
 *           uid) by the fewest days that fits: B, C stay on 0..3 (2), so A fits from day 4 (4..7). One move, A 0 → 4 (4 days), finish day 9.
 *   Case 2 (no float): A, B, C 0..3 Crew:1 all followed by T (4..5): float 0 each. Nothing moves; one shortage 0..3 need 3.
 *   Case 3 (partly): count 2. K 0..9 Crew:1 (float 0, the finish). L, M, N 0..3 Crew:1 (float 6). Days 0..3 need 4. L is pushed to 4..7
 *           (K + L = 2 there). M and N then leave 3 on days 0..3 and cannot fit (K+L = 2 on 4..7, M needs 4 days and only 8..9 are
 *           free of L: no room), so: moves = L 0 → 4; left = Crew days 0..3 need 3, tasks K, M, N.
 *   Case 4: a loop of links: plan's error, no moves.
 */
import path from 'node:path';

export async function scheduleResourcesMode({ APP }) {
  const R = await import(path.join(APP, 'schedule-resources.js'));
  const S = await import(path.join(APP, 'schedule-io.js'));
  const F = await import(path.join(APP, 'ifc-4d.js'));
  let bad = 0, good = 0;
  const ok = (c, l) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
  const d0 = F.parseDay('2026-11-02');
  const T = (uid, name, s, n, preds = [], needs = undefined) => ({ uid, name, start: d0 + s, finish: d0 + s + n - 1, stage: '', package: '', rows: [], preds, ...(needs ? { needs } : {}) });
  const C1 = (n = 1) => [{ name: 'Crew', n }];
  const crew = (count) => [{ name: 'Crew', kind: 'crew', count, cost: 400 }];

  // ---- resources and their CSV ----
  const cl = R.cleanResources([{ name: 'Carpenters', kind: 'crew', count: 2.9, cost: '400' }, { name: ' carpenters ', count: 5 }, { name: 'Crane', kind: 'equipment', count: 1, cost: 900 }, { name: 'Odd', kind: 'robot', count: -3, cost: -1 }, { name: '' }]);
  ok(cl.length === 3 && cl[0].count === 2 && cl[0].cost === 400, 'cleanResources: whole counts, names unique without regard to case, blanks dropped');
  ok(cl[2].kind === 'crew' && cl[2].count === 0 && cl[2].cost === 0, 'cleanResources: an unknown kind becomes crew, negatives become 0');
  ok(R.cleanResources(Array.from({ length: 80 }, (_, i) => ({ name: 'r' + i, count: 1 }))).length === 60, 'cleanResources: at most 60');
  const csv = R.writeResourcesCsv(cl), back = R.readResourcesCsv(csv);
  ok(csv.startsWith('Resource,Kind,Count,Cost per day\r\n') && !back.errors.length && JSON.stringify(back.resources) === JSON.stringify(cl), 'resources CSV round trip');
  const semi = R.readResourcesCsv('Resource;Kind;Count;Cost per day\r\nForms;formwork;3;120,5\r\n');
  ok(semi.resources.length === 1 && semi.resources[0].kind === 'formwork' && semi.resources[0].count === 3, 'resources CSV with semicolons');
  ok(R.readResourcesCsv('A,B\r\n1,2').errors[0].message === 'rheader' && R.readResourcesCsv('').errors[0].message === 'empty', 'resources CSV: bad header and empty file are reported');
  ok(R.readResourcesCsv('Resource,Kind,Count,Cost per day\r\nX,wizard,two,5\r\n').errors.length === 2, 'resources CSV: bad kind and bad count are reported');

  // ---- needs ----
  const pn = R.parseNeeds('Carpenters:2|Crane:1');
  ok(pn.needs.length === 2 && pn.needs[0].n === 2 && pn.needs[1].name === 'Crane' && !pn.bad.length, 'parseNeeds: two parts');
  ok(R.parseNeeds('Carpenters').needs[0].n === 1, 'parseNeeds: a name alone means 1');
  const pb = R.parseNeeds('Crane:x|Forms:0|Ok:3|Ok:1');
  ok(pb.bad.join() === 'Crane:x,Forms:0' && pb.needs.length === 1 && pb.needs[0].n === 4, 'parseNeeds: bad parts come back with their text, same name adds up');
  ok(R.needsText(pn.needs) === 'Carpenters:2|Crane:1' && R.needsText([]) === '', 'needsText writes it back');

  // ---- task CSV with and without the Resources column ----
  const plain = [T('1', 'A', 0, 3), T('2', 'B', 3, 2, [{ uid: '1', type: 'FS', lag: 0 }])];
  const REF = 'UID,Task,Start,Finish,Stage,Package,Predecessors,Field,Value\r\n1,A,2026-11-02,2026-11-04,,,,,\r\n2,B,2026-11-05,2026-11-06,,,1FS,,\r\n';
  ok(S.writeCsv(plain) === REF, 'a list without needs is written byte for byte as before');
  const withN = [T('1', 'A', 0, 3, [], pn.needs), T('2', 'B', 3, 2, [{ uid: '1', type: 'FS', lag: 0 }])];
  const wcsv = S.writeCsv(withN), wr = S.readCsv(wcsv);
  ok(wcsv.split('\r\n')[0].includes('Predecessors,Resources,Field') && !wr.errors.length, 'with needs: the Resources column is written');
  ok(R.needsText(wr.tasks[0].needs) === 'Carpenters:2|Crane:1' && wr.tasks[1].needs === undefined, 'readCsv: needs are back on the first row of the task');
  const plainRead = F.parseTasks('Task,Start,Finish,Resources,Field,Value\r\nA,2026-11-02,2026-11-04,Crew:2,Storey,L1\r\nA,2026-11-02,2026-11-04,,Class,IfcWall\r\nB,2026-11-05,2026-11-06,Crew:x,Storey,L2\r\n');
  ok(plainRead.tasks[0].needs?.[0].n === 2 && plainRead.tasks[0].rows.length === 2 && plainRead.errors.length === 1 && plainRead.errors[0].message === 'need', 'parseTasks reads the same column; a bad part is an error with its text');
  ok(F.parseTasks(REF).tasks.every((t) => t.needs === undefined), 'parseTasks: no column, no needs');
  ok(S.readMspdi(S.writeMspdi(withN)).tasks.every((t) => t.needs === undefined), 'MSPDI neither writes nor reads needs');

  // ---- demand, shortages, cost ----
  const dt = [T('1', 'A', 0, 4, [], C1()), T('2', 'B', 0, 4, [], C1()), T('3', 'C', 0, 4, [], C1()), T('4', 'D', 6, 10, [], [{ name: 'Welders', n: 1 }, { name: 'Crew', n: 1 }])];
  const rs = [{ name: 'Crew', kind: 'crew', count: 2, cost: 400 }];
  const dm = R.demand(dt, rs);
  const cr = dm.resources[0];
  ok(dm.first === d0 && dm.last === d0 + 15 && cr.days.length === 16, 'demand spans the schedule');
  ok(cr.days[0].need === 3 && cr.days[0].over && cr.days[4].need === 0 && cr.days[6].need === 1 && !cr.days[6].over, 'demand by day (3 on days 0..3, 1 on D)');
  ok(cr.peak === 3 && cr.overDays === 4, 'peak 3, four days over');
  ok(cr.cost === 4 * 3 * 400 + 10 * 400 && cr.costByDay[0] === 1200, 'cost: need × cost per day (4 days × 3 × 400 + D 10 days × 400 = 8800)');
  ok(dm.problems.length === 1 && dm.problems[0].name === 'Welders' && dm.problems[0].tasks.join() === 'D', 'a need with no such resource is a problem, once');
  const sh = R.shortages(dm, dt);
  ok(sh.length === 1 && sh[0].from === d0 && sh[0].to === d0 + 3 && sh[0].need === 3 && sh[0].count === 2 && sh[0].tasks.join() === 'A,B,C', 'one shortage over four neighbouring days, naming its three tasks');
  const ten = R.demand([T('1', 'x', 0, 10, [], C1())], rs);
  ok(ten.resources[0].cost === 4000, 'Crew 1 on 10 task-days at 400 = 4000');
  const link = [T('1', 'a', 0, 2, [], C1()), T('2', 'b', 0, 2, [{ uid: '1', type: 'FS', lag: 0 }], C1())];
  ok(R.demand(link, crew(1), { dates: 'given' }).resources[0].overDays === 2 && R.demand(link, crew(1), { dates: 'early' }).resources[0].overDays === 0, "dates 'early' follows the links, 'given' the typed dates");
  ok(R.demand([], rs).first === null, 'demand of nothing');

  // ---- level ----
  const finishOf = (ts) => S.plan(ts).finish;
  const apply = (ts, lv) => ts.map((t) => { const m = lv.moves.find((x) => x.uid === t.uid); return m ? { ...t, start: m.to, finish: m.to + (t.finish - t.start) } : t; });
  const c1 = [T('A', 'A', 0, 4, [], C1()), T('B', 'B', 0, 4, [], C1()), T('C', 'C', 0, 4, [], C1()), T('Z', 'Z', 0, 10)];
  const l1 = R.level(c1, crew(2));
  ok(l1.moves.length === 1 && l1.moves[0].name === 'A' && l1.moves[0].from === d0 && l1.moves[0].to === d0 + 4 && l1.moves[0].days === 4, 'level case 1: A moves from day 0 to day 4');
  ok(l1.left.length === 0 && l1.sameFinish && l1.finish === d0 + 9 && finishOf(apply(c1, l1)) === l1.finish, 'level case 1: nothing left, finish day 9 as before');
  ok(R.demand(apply(c1, l1), crew(2), { dates: 'early' }).resources[0].peak === 2, 'level case 1: the demand after applying peaks at 2');
  const c2 = [T('A', 'A', 0, 4, [], C1()), T('B', 'B', 0, 4, [], C1()), T('C', 'C', 0, 4, [], C1()), T('T', 'T', 4, 2, ['A', 'B', 'C'].map((u) => ({ uid: u, type: 'FS', lag: 0 })))];
  const l2 = R.level(c2, crew(2));
  ok(l2.moves.length === 0 && l2.left.length === 1 && l2.left[0].need === 3 && l2.left[0].from === d0 && l2.left[0].to === d0 + 3 && l2.sameFinish, 'level case 2: no float, nothing moves, the shortage is listed');
  const c3 = [T('K', 'K', 0, 10, [], C1()), T('L', 'L', 0, 4, [], C1()), T('M', 'M', 0, 4, [], C1()), T('N', 'N', 0, 4, [], C1())];
  const l3 = R.level(c3, crew(2));
  ok(l3.moves.length === 1 && l3.moves[0].name === 'L' && l3.moves[0].to === d0 + 4, 'level case 3: L is moved to day 4');
  ok(l3.left.length === 1 && l3.left[0].from === d0 && l3.left[0].to === d0 + 3 && l3.left[0].need === 3 && l3.left[0].tasks.join() === 'K,M,N' && l3.sameFinish && finishOf(apply(c3, l3)) === finishOf(c3), 'level case 3: partly solved, the rest listed, finish unchanged');
  const loop = [T('p', 'p', 0, 2, [{ uid: 'q', type: 'FS', lag: 0 }], C1()), T('q', 'q', 0, 2, [{ uid: 'p', type: 'FS', lag: 0 }], C1())];
  const l4 = R.level(loop, crew(1));
  ok(l4.moves.length === 0 && l4.errors?.[0]?.message === 'cycle', 'level case 4: a loop of links returns the plan error and moves nothing');
  // a link chain: pushing a task takes its follower with it, links kept
  const c5 = [T('A', 'A', 0, 3, [], C1()), T('B', 'B', 0, 3, [], C1()), T('F', 'F', 3, 2, [{ uid: 'B', type: 'FS', lag: 0 }]), T('G', 'G', 3, 6, [{ uid: 'A', type: 'FS', lag: 0 }]), T('Z', 'Z', 0, 12)];
  // by hand: A float 3 (G ends day 8, finish 11), B float 9; B has most float, fits from day 3 (3..5), so F follows to day 6..7; A stays
  const l5 = R.level(c5, crew(1));
  const a5 = apply(c5, l5), p5 = S.plan(a5);
  ok(l5.moves.map((m) => m.name + m.to).join() === `B${d0 + 3},F${d0 + 6}` && p5.finish === d0 + 11, 'level case 5: the follower moves with the task, the link holds, finish day 11');
  // 500 tasks, a time limit
  const big = Array.from({ length: 500 }, (_, i) => T('t' + i, 'task ' + i, i % 60, 4, i > 0 && i % 7 === 0 ? [{ uid: 't' + (i - 1), type: 'FS', lag: 0 }] : [], C1()));
  big.push(T('end', 'end', 0, 400));
  const t0 = Date.now(), lb = R.level(big, crew(12)), ms = Date.now() - t0;
  ok(ms < 20000 && lb.sameFinish && finishOf(apply(big, lb)) === finishOf(big), `level on 501 tasks in ${ms} ms (limit 20000), finish unchanged`);
  const after = R.demand(apply(big, lb), crew(12), { dates: 'early' }).resources[0];
  ok(after.overDays <= R.demand(big, crew(12), { dates: 'early' }).resources[0].overDays, '501 tasks: no more days over than before');

  // ---- histogram ----
  const svg = R.histogramSvg(cr, { width: 760, height: 90, from: d0, to: d0 + 16 });
  ok(svg.startsWith('<svg') && (svg.match(/is-over/g) || []).length === 4 && svg.includes('class="hl"') && !svg.includes('#') && !svg.includes('<script'), 'histogram: four bars over, the count line, classes not colours');
  ok(R.histogramSvg({ name: 'x', days: [], peak: 0, count: 0 }) === '' && R.histogramSvg(null) === '', 'histogram of nothing is empty');
  const g = S.ganttSvg(S.plan(dt), { width: 760, from: d0, to: d0 + 16 }), gx = /<line x1="([\d.]+)"/.exec(g)[1], hx = /<rect class="hb[^"]*" x="([\d.]+)"/.exec(svg)[1];
  ok(gx === '220.0' && hx === '220.0', 'histogram starts at the same x as the Gantt chart day scale');
  console.log(`schedule-resources: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
