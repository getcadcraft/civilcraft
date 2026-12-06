/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --fee-time` (0.13 MW.115, lane 1): fee-time.js — the clock over a hand-made run of ticks (visible, hidden,
 * no focus, idle, sleep gap, midnight), totals with empty fields, corrections and their refusal, the CSV round trip, hostile input, two tabs.
 * Times are built from local calendar parts, so the result does not depend on the time zone.
 */
import path from 'node:path';

export async function feeTimeMode({ APP }) {
  const F = await import(path.join(APP, 'fee-time.js'));
  let bad = 0, good = 0;
  const ok = (c, l, x = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l + (c || x === '' ? '' : ' — ' + JSON.stringify(x))); };
  const at = (h, m, s = 0, day = 4) => new Date(2026, 11, day, h, m, s).getTime();
  const near = (a, b) => Math.abs(a - b) < 0.01;

  // 1. new record
  const r0 = F.newRecord('House.ifc');
  ok(r0.stages.length === 6 && r0.stages[0].name === 'fee.stage.1' && r0.stages[5].name === 'fee.stage.6' && r0.current === 's1' && r0.idleMin === 5, 'a new record has six stages named by word keys, the first current, idle 5');
  ok(r0.stages.every((s) => s.fee === null && s.hours === null && s.rate === null), 'fee, hours and rate start empty');
  ok(F.storageKey('a b') === 'bimcraft.feeTime.a b', 'storage key');

  // 2. the clock: each tick adds the time since the last one
  const rec = F.newRecord('p'), clk = new F.Clock();
  const open = (extra = {}) => ({ visible: true, focused: true, lastInput: at(10, 0), open: true, ...extra });
  let r = clk.tick(rec, at(10, 0, 0), open());
  ok(r.running && r.why === 'running' && !rec.days['2026-12-04'], 'first tick starts and counts nothing');
  r = clk.tick(rec, at(10, 0, 15), open());
  r = clk.tick(rec, at(10, 0, 30), open());
  ok(near(rec.days['2026-12-04'].s1, 30), 'two ticks of 15 s add 30 s to today and the current stage', rec.days);
  r = clk.tick(rec, at(10, 0, 45), open({ visible: false }));
  ok(!r.running && r.why === 'hidden' && near(rec.days['2026-12-04'].s1, 30), 'hidden: stopped, nothing added');
  r = clk.tick(rec, at(10, 1, 0), open({ focused: false }));
  ok(r.why === 'no-focus' && near(rec.days['2026-12-04'].s1, 30), 'no focus: stopped');
  r = clk.tick(rec, at(10, 1, 15), open());
  ok(r.running && near(rec.days['2026-12-04'].s1, 45), 'back in front: the 15 s since the last tick are counted');
  r = clk.tick(rec, at(10, 1, 30), open({ open: false }));
  ok(r.why === 'no-project', 'no project open');
  const rn = F.newRecord('p'); rn.current = 'zz';
  ok(new F.Clock().tick(rn, at(10, 0), open()).why === 'no-stage', 'no stage: current stage is not in the list');
  // idle: last input 5 minutes ago with a 5 minute limit is idle; 4:59 is not
    const ci2 = new F.Clock(), ri2 = F.newRecord('p');
  ci2.tick(ri2, at(11, 4, 50), open({ lastInput: at(11, 0, 0) }));
  r = ci2.tick(ri2, at(11, 4, 59), open({ lastInput: at(11, 0, 0) }));
  ok(r.running, 'last input 4:59 ago with idle limit 5: still counting');
  r = ci2.tick(ri2, at(11, 5, 0), open({ lastInput: at(11, 0, 0) }));
  ok(r.why === 'idle' && !r.running, 'last input exactly 5 minutes ago: idle');
  ri2.idleMin = 1;
  ci2.tick(ri2, at(11, 5, 15), open({ lastInput: at(11, 5, 10) }));
  ok(ci2.tick(ri2, at(11, 5, 30), open({ lastInput: at(11, 5, 10) })).running && ci2.tick(ri2, at(11, 6, 11), open({ lastInput: at(11, 5, 10) })).why === 'idle', 'idle limit 1: idle after a minute without input');
  // sleep gap
  const cs = new F.Clock(), rs = F.newRecord('p');
  cs.tick(rs, at(12, 0, 0), open({ lastInput: at(12, 0, 0) }));
  cs.tick(rs, at(12, 0, 15), open({ lastInput: at(12, 0, 15) }));
  r = cs.tick(rs, at(14, 0, 0), open({ lastInput: at(14, 0, 0) }));
  ok(r.running && near(rs.days['2026-12-04'].s1, 15), 'a gap of two hours (sleep) counts as nothing', rs.days);
  cs.tick(rs, at(14, 1, 30), open({ lastInput: at(14, 1, 30) }));
  ok(near(rs.days['2026-12-04'].s1, 15 + 90), 'a gap of exactly 90 s is counted');
  cs.tick(rs, at(14, 3, 1), open({ lastInput: at(14, 3, 1) }));
  ok(near(rs.days['2026-12-04'].s1, 105), 'a gap of 91 s is not');
  // midnight
  const cm = new F.Clock(), rm = F.newRecord('p');
  cm.tick(rm, at(23, 59, 50), open({ lastInput: at(23, 59, 50) }));
  cm.tick(rm, at(0, 0, 5, 5), open({ lastInput: at(0, 0, 5, 5) }));
  ok(near(rm.days['2026-12-05'].s1, 15) && !rm.days['2026-12-04'], 'midnight: the 15 s go to the day the tick ends in', rm.days);
  // stage switch: seconds follow the current stage
  rm.current = 's3'; cm.tick(rm, at(0, 0, 20, 5), open({ lastInput: at(0, 0, 20, 5) }));
  ok(near(rm.days['2026-12-05'].s3, 15), 'time goes to the stage chosen');

  // 3. totals
  const t = F.newRecord('p');
  let tt = F.totals(t);
  ok(tt.stages.every((s) => s.pct === null && s.left === null && s.cost === null && s.seconds === 0 && !s.over) && tt.sum.left === null && tt.sum.pct === null, 'empty fields: pct, cost and left are null, never NaN');
  t.stages[0].fee = 6000; t.stages[0].hours = 60; t.stages[0].rate = 80;
  let e = F.addEdit(t, { day: '2026-12-04', stage: 's1', hours: 30, note: 'booked', at: 1 });
  ok(e.ok, 'book 30 hours');
  tt = F.totals(t);
  let s1 = tt.stages[0];
  ok(s1.hours === 30 && s1.pct === 50 && s1.cost === 2400 && s1.left === 3600 && !s1.over, '30 h: 50 %, cost 2400, left 3600', s1);
  F.addEdit(t, { day: '2026-12-04', stage: 's1', hours: 50, at: 2 });
  s1 = F.totals(t).stages[0];
  ok(s1.hours === 80 && near(s1.pct, 133.333) && s1.cost === 6400 && s1.left === -400 && s1.over, '80 h: over, left −400', s1);
  ok(F.totals(t).sum.fee === 6000 && F.totals(t).sum.cost === 6400 && F.totals(t).sum.left === -400, 'the sum row');
  const nb = F.newRecord('p'); nb.stages[0].rate = 10; F.addEdit(nb, { day: '2026-12-04', stage: 's1', hours: 2 });
  const nbt = F.totals(nb).stages[0];
  ok(nbt.pct === null && nbt.left === null && nbt.cost === 20 && !nbt.over, 'no budget, no fee: pct and left null, cost still shown');

  // 4. edits
  const ed = F.newRecord('p');
  F.addEdit(ed, { day: '2026-12-04', stage: 's2', hours: 30 });
  let x = F.addEdit(ed, { day: '2026-12-04', stage: 's2', hours: -100 });
  ok(!x.ok && x.error === 'negative' && F.totals(ed).stages[1].hours === 30, 'minus 100 on 30 is refused, nothing changed');
  x = F.addEdit(ed, { day: '2026-12-04', stage: 's2', hours: -30 });
  ok(x.ok && F.totals(ed).stages[1].hours === 0, 'minus 30 on 30 reaches 0');
  ok(F.addEdit(ed, { day: 'xx', stage: 's2', hours: 1 }).error === 'day' && F.addEdit(ed, { day: '2026-12-04', stage: 'q', hours: 1 }).error === 'stage' && F.addEdit(ed, { day: '2026-12-04', stage: 's2', hours: 'abc' }).error === 'hours' && F.addEdit(ed, { day: '2026-12-04', stage: 's2', hours: 0 }).error === 'hours', 'bad day, stage, hours, zero: refused');
  ok(F.addEdit(ed, { day: '2026-12-04', stage: 's2', hours: '1,5' }).ok && near(F.totals(ed).stages[1].hours, 1.5), 'a comma is read as the point');
  const bd = F.byDay(t);
  ok(bd.length === 1 && bd[0].day === '2026-12-04' && bd[0].rows[0].seconds === 80 * 3600, 'by day: one row, corrections included');

  // 5. CSV round trip
  const c = F.newRecord('Haus, "Süd".ifc');
  c.currency = 'CHF'; c.idleMin = 3; c.current = 's4'; c.stages[0].name = 'Brief, "short"'; c.stages[0].fee = 6000.5; c.stages[0].hours = 60; c.stages[1].rate = 80.25; c.stages.push({ id: 'x7', name: 'Extra\nline', fee: null, hours: 5, rate: null });
  c.days['2026-12-04'] = { s1: 3723.4, s3: 10 }; c.days['2026-12-03'] = { s2: 59.999 };
  F.addEdit(c, { day: '2026-12-02', stage: 's1', hours: -0.5, note: 'oops, "typo"', at: 1700000000000 });
  F.addEdit(c, { day: '2026-12-02', stage: 's1', hours: 2, note: '', at: 0 });
  const csv = F.toCsv(c), back = F.fromCsv(csv);
  const sorted = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  ok(back && sorted(back) === sorted(F.cleanRecord(c)), 'CSV round trip gives an equal record', back);
  ok(csv.includes('6000.5') && csv.includes('Day,Stage,Hours,Note') && csv.split('\r\n').includes(''), 'numbers with a point; two blocks, the second headed Day,Stage,Hours,Note');
  ok(F.fromCsv('a,b\n1,2') === null && F.fromCsv('') === null, 'a file that is not ours reads as null');

  // 6. hostile input
  const h = F.cleanRecord({ v: 9, project: 'x'.repeat(500), currency: 'y'.repeat(99), idleMin: 'abc', current: '__proto__',
    stages: [...Array.from({ length: 80 }, (_, i) => ({ id: 'a' + i, name: 'n'.repeat(200), fee: -5, hours: 1e99, rate: 'NaN', evil: 1 })), { id: '__proto__' }, { id: 'a1' }, null, 7],
    days: { '2026-13-45': { a0: 5 }, '2026-12-04': { a0: 80000, a1: -3, nope: 4, a2: 'x' }, '__proto__': { a0: 1 }, 'bad': {} },
    edits: [{ day: '2026-12-04', stage: 'a0', seconds: 1e12, note: 'z'.repeat(999) }, { day: '2026-12-04', stage: 'a0', seconds: 5, note: 'n', at: 7, junk: 1 }, 'x'], extra: { a: 1 } });
  ok(h.stages.length === 40 && h.stages.every((s) => s.name.length === 60 && s.fee === null && s.hours === null && s.rate === null && Object.keys(s).length === 5), 'hostile: 40 stages at most, names cut to 60, bad numbers null, unknown keys dropped');
  ok(h.project.length === 200 && h.currency.length === 12 && h.idleMin === 5 && h.current === 'a0', 'hostile: project, currency cut; idle falls back; current falls back to a stage');
  ok(Object.keys(h.days).length === 1 && JSON.stringify(h.days['2026-12-04']) === '{"a0":80000}', 'hostile: only the valid day survives', h.days);
  ok(h.edits.length === 1 && h.edits[0].seconds === 5 && h.edits[0].at === 7 && !('junk' in h.edits[0]) && !('extra' in h), 'hostile: out-of-bound edit dropped, unknown keys dropped');
  ok(F.cleanRecord(null).stages.length === 6 && F.cleanRecord('x').stages.length === 6 && F.cleanRecord([]).stages.length === 6, 'hostile: not an object gives a fresh record');
  ok(({}).polluted === undefined && Object.prototype.hasOwnProperty.call(F.cleanRecord(JSON.parse('{"days":{"__proto__":{"s1":5}}}')).days, '__proto__') === false, 'no prototype pollution');

  // 7. two tabs
  const A = F.newRecord('p'), B = F.newRecord('p');
  A.days['2026-12-04'] = { s1: 100, s2: 10 }; B.days['2026-12-04'] = { s1: 60, s2: 40 }; B.days['2026-12-03'] = { s1: 5 };
  F.addEdit(A, { day: '2026-12-04', stage: 's1', hours: 1, at: 5 }); F.addEdit(B, { day: '2026-12-04', stage: 's1', hours: 1, at: 5 }); F.addEdit(B, { day: '2026-12-04', stage: 's1', hours: 2, at: 6 });
  const m = F.mergeRecords(JSON.parse(JSON.stringify(B)), A);
  ok(m.days['2026-12-04'].s1 === 100 && m.days['2026-12-04'].s2 === 40 && m.days['2026-12-03'].s1 === 5, 'merge: the larger seconds of each day and stage');
  ok(m.edits.length === 2, 'merge: the same correction is not doubled, the other tab\'s is kept', m.edits);
  ok(F.mergeRecords(null, A) === A, 'merge with nothing stored');

  console.log(`fee-time: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
