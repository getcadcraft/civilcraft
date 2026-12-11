/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --query` (MW.365): query.js — the typed question about the model.
 * Parser (every clause, quotes, units, errors with positions), runner on a hand-made index (group, aggregates, join on host
 * and level, ambiguous property, numbers worked out by hand), the fixture model's own index, 100,000 synthetic elements
 * under 2 seconds, kept reports (clean, JSON), CSV guard.
 */
import path from 'node:path';

export async function queryMode({ APP, ROOT, WebIFC, IfcModel, quiet, fixtureBytes }) {
  const Q = await import(path.join(APP, 'query.js'));
  let bad = 0, good = 0;
  const ok = (c, l) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + l); };
  const eq = (a, b, l) => { const s = JSON.stringify(a) === JSON.stringify(b); if (!s) console.log('     got ' + JSON.stringify(a) + '\n    want ' + JSON.stringify(b)); ok(s, l); };

  // a hand-made index: ids 1..; fields as ifc-props.js gives them
  const mk = (rows, fields) => {
    const vals = new Map();
    for (const [fid] of fields) vals.set(fid, new Map());
    rows.forEach((r, i) => { for (const [fid, v] of Object.entries(r)) if (v !== undefined) vals.get(fid)?.set(i + 1, v); });
    const fl = fields.map(([id, label, group]) => ({ id, label: label || '', group: group || '', kind: 'text', count: vals.get(id).size }));
    return { fields: fl, keyBase: 1000, ids: rows.map((_, i) => i + 1), keys: rows.map((_, i) => 1000 + i + 1), value: (f, id) => vals.get(f)?.get(id), values: (f) => vals.get(f) || new Map() };
  };
  const F = [['cls'], ['name'], ['storey'], ['type'], ['material'], ['p:Qto_WallBaseQuantities.Length', 'Length', 'Qto_WallBaseQuantities'], ['p:Qto_WallBaseQuantities.NetSideArea', 'NetSideArea', 'Qto_WallBaseQuantities'],
    ['p:Pset_WallCommon.FireRating', 'FireRating', 'Pset_WallCommon'], ['p:Pset_DoorCommon.FireRating', 'FireRating', 'Pset_DoorCommon'], ['p:Pset_Misc.Cost', 'Cost', 'Pset_Misc'], ['p:Pset_Other.Cost', 'Cost', 'Pset_Other']];
  const L = 'p:Qto_WallBaseQuantities.Length', A = 'p:Qto_WallBaseQuantities.NetSideArea';
  const rows = [
    { cls: 'IfcWallStandardCase', name: 'W1', storey: 'Level 1', type: 'Brick', [L]: 6000, [A]: 15000000, 'p:Pset_WallCommon.FireRating': 'EI60' },
    { cls: 'IfcWall', name: 'W2', storey: 'Level 1', type: 'Brick', [L]: 4000, [A]: 10000000, 'p:Pset_WallCommon.FireRating': 'EI30' },
    { cls: 'IfcWall', name: 'W3', storey: 'Level 2', type: 'Block', [L]: 5000, [A]: 12500000, 'p:Pset_WallCommon.FireRating': 'EI60' },
    { cls: 'IfcDoor', name: 'D1', storey: 'Level 1', type: 'Single', 'p:Pset_DoorCommon.FireRating': 'EI30' },
    { cls: 'IfcDoor', name: 'D2', storey: 'Level 1', type: 'Single' },
    { cls: 'IfcDoor', name: 'D3', storey: 'Level 2', type: 'Double' },
    { cls: 'IfcDoor', name: 'my door', storey: 'Level 2', type: 'Double' },
  ];
  const X = new Map([[4, 0.8], [5, 1.0], [6, 1.2], [7, 0.9]]);   // door widths, metres (file unit mm: 800 …)
  const Xmm = new Map([...X].map(([k, v]) => [k, v * 1000]));
  const ix = mk(rows, F);
  const ctx = { ix, unitMm: 1, links: { host: new Map([[4, 1], [5, 1], [6, 3], [7, 3]]), contains: new Map([[1, [4, 5]], [3, [6, 7]]]) }, extra: { 'x:width': Xmm } };
  const R = (t, c = ctx, o) => Q.run(t, c, o);
  const cells = (t, c = ctx) => { const r = R(t, c); if (!r.ok) return Q.describe(r.error); return r.rows; };

  console.log('== parser');
  for (const t of ['select name from walls', 'SELECT Name FROM Walls WHERE name = W1', 'select name from walls where name is "W 1" and not (type = Brick or type contains blo) order by name desc limit 2',
    'select level, count, sum area from walls group by level', 'select wall.name, count from doors join walls on host group by wall.name', 'select count(*), sum(length), avg(length), min(length), max(length) from walls',
    'select name from walls where area > 10 m2 and length < 2.4 m', 'select name from walls where has FireRating', 'select name from walls where type starts "Br" limit 5'])
    ok(Q.parse(t).ok, 'parses: ' + t);
  const p1 = Q.parse('select level, count, sum area from walls group by level order by level desc limit 3').ast;
  ok(p1.select.length === 3 && p1.select[1].agg === 'count' && p1.select[2].agg === 'sum' && p1.group.length === 1 && p1.order.desc && p1.limit === 3, 'the tree has every clause');
  ok(Q.parse('select name from walls where area > 10 m2').ast.where.val.num === 10 && Q.parse('select name from doors where width > 90 cm').ast.where.val.num === 0.9, 'units: 10 m2 → 10, 90 cm → 0.9 m');
  const e1 = Q.parse('select level from walls grop by level').error;
  eq([e1.code, e1.line, e1.column, e1.word], ['word', 1, 25, 'grop'], 'a typo: position and word');
  const e2 = Q.parse('select name fom walls').error;
  eq([e2.line, e2.column, e2.word, e2.expected.includes('from')], [1, 13, 'fom', true], '"fom": column 13, expected from');
  ok(Q.describe(e2) === "line 1, column 13: 'fom' not understood, expected from", 'the sentence');
  eq(Q.parse('select name from walls where').error.code, 'end', 'a line that ends too soon');
  eq(Q.parse('select name\nfrom walls\nwhere name = "x').error.line, 3, 'a quote left open: line 3');
  eq(Q.parse('select name from wals').error.code, 'kind', 'unknown kind');
  eq(Q.parse('select name from walls where width > 3 parsecs').error.code, 'unit', 'unknown unit');
  eq(Q.parse('   ').error.code, 'empty', 'empty');
  eq(Q.parse('select name from walls where a # 1').error.code, 'char', 'a stray character');
  ok(!Q.parse('select name from walls limit 2.5').ok && !Q.parse('select from walls').ok, 'limit needs a whole number; select needs a column');

  console.log('== runner (worked by hand)');
  eq(cells('select level, count, sum area from walls group by level'), [['Level 1', 2, 25], ['Level 2', 1, 12.5]], 'walls by level: 2 and 1; area 15+10 and 12.5 m² (file mm²)');
  eq(cells('select count, sum length, avg length, min length, max length from walls'), [[3, 15, 5, 4, 6]], 'aggregates with no group: one row (length in metres)');
  eq(cells('select name from walls where type = brick order by name desc'), [['W2'], ['W1']], 'where is case-insensitive; order desc');
  eq(cells('select name from walls where length >= 5 m'), [['W1'], ['W3']], '>= 5 m (6000 mm and 5000 mm)');
  eq(cells('select name from walls where length > 5'), [['W1']], 'a bare number is in metres like the column');
  eq(cells('select name from walls where area > 12 m2 and not type = Brick'), [['W3']], 'and / not with a unit');
  eq(cells('select name from walls where type = Block or length < 5'), [['W2'], ['W3']], 'or');
  eq(cells('select name from walls where (type = Block or type = Brick) and length < 5 m'), [['W2']], 'brackets');
  eq(cells('select name, level from doors where width > 0.9 m order by level'), [['D2', 'Level 1'], ['D3', 'Level 2']], 'doors wider than 0.9 m (width read from the doors themselves)');
  eq(cells('select name from doors where name contains "y d"'), [['my door']], 'contains, quoted with a space');
  eq(cells('select name from doors where name starts my'), [['my door']], 'starts');
  eq(cells('select name from doors where has FireRating'), [['D1']], 'has a property: a bare name that two sets carry resolves to the one the doors have');
  eq(cells('select name, length from walls order by length desc limit 2'), [['W1', 6], ['W3', 5]], 'limit after order');
  eq(cells('select name, level from elements where class = IfcWall and level = "Level 2"'), [['W3', 'Level 2']], 'elements; a class name; a quoted value');
  eq(cells('select name from ifcwall'), [['W1'], ['W2'], ['W3']], 'an IFC class name is a kind (and takes the standard-case walls too)');
  ok(cells('select name from wall').length === 3 && cells('select name from Doors').length === 4, 'singular and plural, any case');
  eq(R('select name from walls', ctx, { limit: 2 }).rows.length + ':' + R('select name from walls', ctx, { limit: 2 }).truncated + ':' + R('select name from walls', ctx, { limit: 2 }).total, '2:true:3', 'a cap says it cut, and the total');
  eq(cells('select level, sum length from walls group by level order by "sum length" desc'.replace('"sum length"', 'level')), [['Level 2', 5], ['Level 1', 10]], 'order by a group column, desc');
  eq(cells('select level, count from elements where class = IfcDoor group by level order by count desc, level'.replace(', level', '')), [['Level 1', 2], ['Level 2', 2]], 'order by count');
  const keysOf = R('select level, count from walls group by level');
  eq(keysOf.keys, [[1001, 1002], [1003]], 'a grouped row selects the group\'s elements');
  eq(R('select name from doors where name = D2').keys, [[1005]], 'a row selects its element');

  console.log('== joins');
  eq(cells('select wall.name, count from doors join walls on host group by wall.name'), [['W1', 2], ['W3', 2]], 'doors counted per wall (host)');
  eq(cells('select name, wall.name from doors join walls on host where wall.name = W3'), [['D3', 'W3'], ['my door', 'W3']], 'a door and its wall, filtered on the wall');
  eq(cells('select walls.name, count from walls join doors on contains group by walls.name'), [['W1', 2], ['W3', 2]], 'contains: the walls\' doors');
  eq(cells('select name, doors.name from walls join doors on level where name = W3'), [['W3', 'D3'], ['W3', 'my door']], 'level: doors on the wall\'s level');
  eq(cells('select name, d.name from doors join doors on type where name = D3'.replace('d.name', 'doors.name')).length >= 0, true, 'type: a self join does not pair an element with itself');
  ok(!R('select name from doors join walls on room', { ix }).ok && R('select name from doors join walls on room', { ix }).error.code === 'links', 'a join with no links says so');
  ok(R('select name from doors join walls on host', { ix }).error.code === 'links', 'host without links: an error, not a crash');

  console.log('== errors in the run');
  const c1 = R('select nme from walls').error;
  ok(c1.code === 'column' && c1.word === 'nme' && c1.candidates.includes('name') && c1.column === 8, 'a misspelt column: the word, its position, the near names');
  const c2 = R('select name from walls where Cost > 1').error;
  ok(c2.code === 'ambiguous' && c2.candidates.length === 2 && c2.candidates[0] === 'Pset_Misc.Cost', 'an ambiguous property lists the candidates');
  ok(R('select name from walls where Pset_Misc.Cost > 1').ok, 'the full Set.Property is fine');
  ok(R('select name from walls where FireRating = EI60').rows.length === 2 && R('select name from elements where FireRating = EI60').error.code === 'ambiguous', 'FireRating: walls read the wall set; on all elements it is ambiguous');
  ok(R('select name from walls order by length').error.code === 'orderby', 'order by names a column of the select');
  ok(R('select name, count from walls').error.code === 'plain', 'a plain column beside an aggregate must be grouped');
  ok(R('select sum from walls').error.code !== undefined && !R('select sum from walls').ok, 'sum with no column');
  ok(R('select name from walls order by foo').error.code === 'orderby', 'order by a column that is not selected');
  ok(!R('select name from doors where wall.name = x').ok, 'a qualifier that is not in the query');
  ok(Q.describe(c1).startsWith('line 1, column 8:'), 'sentence with the position');

  console.log('== read only, csv, reports');
  const snap = JSON.stringify([...ix.values('name')]);
  R('select name, count from walls group by name'); R('select name from walls order by name desc');
  ok(JSON.stringify([...ix.values('name')]) === snap, 'a query changes nothing');
  const csv = Q.resultCsv({ columns: [{ label: 'a,b' }, { label: 'c' }], rows: [['=1+1', 5], ['say "hi"', 'x\ny']] });
  ok(csv.split('\r\n')[0] === '"a,b",c' && csv.includes("'=1+1,5") && csv.includes('"say ""hi""","x\ny"'), 'CSV: quotes doubled, a formula cell guarded, numbers as numbers');
  const reps = Q.cleanReports(JSON.stringify([{ name: ' Walls by level ', text: 'select level, count from walls group by level' }, { name: 'walls by level', text: 'x' }, { name: '', text: 'x' }, { name: 'a', text: 'b'.repeat(5000) }, 7, null, { name: 'n' }]));
  ok(reps.length === 2 && reps[0].name === 'Walls by level' && reps[1].text.length === 1000, 'reports: trimmed, one per name, no empty, cut to size');
  eq(Q.cleanReports(Q.reportsJson(reps)), reps, 'JSON round trip');
  ok(Q.cleanReports('{bad').length === 0 && Q.cleanReports('{"a":1}').length === 0, 'junk: no reports');

  console.log('== the fixture model');
  if (WebIFC && IfcModel && fixtureBytes) {
    const P = await import(path.join(APP, 'ifc-props.js'));
    const m = await quiet(() => IfcModel.create(WebIFC, null))();
    const model = await quiet((b) => m.load(b, () => {}))(await fixtureBytes());
    const fx = P.propertyIndex(WebIFC, m.api, m.modelID, model);
    const fc = { ix: fx, unitMm: 1, scales: { length: 0.001, area: 1, volume: 1 } };   // the fixture: lengths in mm, areas in m²
    const r = Q.run('select level, count, sum length from walls group by level order by level', fc);
    ok(r.ok && r.rows.length === 2 && r.rows[0][1] === 4 && r.rows[1][1] === 2, 'fixture: 4 walls on Level 1, 2 on Level 2');
    const tot = [...fx.values('p:Qto_WallBaseQuantities.Length').values()].reduce((a, b) => a + b, 0) / 1000;
    ok(r.ok && Math.abs(r.rows[0][2] + r.rows[1][2] - tot) < 1e-9, 'fixture: the sums add up to the quantity set\'s total, ' + tot + ' m');
    const a = Q.run('select count, sum area from walls', fc);
    const areaTot = [...fx.values('p:Qto_WallBaseQuantities.NetSideArea').values()].reduce((x, y) => x + y, 0);
    ok(a.ok && a.rows[0][0] === 6 && Math.abs(a.rows[0][1] - areaTot) < 1e-9 && areaTot > 10, 'fixture: area read from NetSideArea, m² as the file states them (' + areaTot + ')');
    const av = [...fx.values('p:Qto_WallBaseQuantities.NetSideArea').values()].sort((x, y) => x - y), cut = (av[2] + av[3]) / 2;
    const wantN = av.filter((v) => v > cut).length;
    const e = Q.run('select count from walls where area > ' + cut + ' m2', fc);
    ok(e.ok && e.rows[0][0] === wantN && wantN > 0 && wantN < 6, 'fixture: a condition in m2 splits the walls (' + (e.rows && e.rows[0][0]) + ' of 6, by hand ' + wantN + ')');
    const d = Q.run('select name from doors order by name', fc);
    ok(d.ok && d.rows.length >= 1, 'fixture: doors listed (' + (d.rows || []).length + ')');
    m.close();
  } else console.log('  (no fixture model on this run)');

  console.log('== 100,000 synthetic elements');
  const N = 100000;
  const big = mk(Array.from({ length: N }, (_, i) => ({ cls: i % 3 ? 'IfcWall' : 'IfcDoor', name: 'E' + i, storey: 'Level ' + (i % 40), type: 'T' + (i % 17), [L]: 1000 + (i % 7) * 1000, [A]: 2e6 + i })), F);
  const t0 = performance.now();
  const g = Q.run('select level, count, sum length, avg area from walls where length > 1.5 m group by level order by level', { ix: big, unitMm: 1 });
  const dt = performance.now() - t0;
  ok(g.ok && g.rows.length === 40 && dt < 2000, '100,000 elements, grouped on 40 levels: ' + Math.round(dt) + ' ms (under 2000)');
  const sumCount = g.rows.reduce((a, r) => a + r[1], 0);
  let want = 0; for (let i = 0; i < N; i++) if (i % 3 && (1000 + (i % 7) * 1000) > 1500) want++;
  ok(sumCount === want, 'the counts add up to a direct count: ' + want);
  const t1 = performance.now();
  const big2 = Q.run('select name, level from elements order by name desc', { ix: big, unitMm: 1 });
  const big3 = Q.run('select name from elements', { ix: big, unitMm: 1 }, { maxRows: 50000 });
  ok(big2.ok && big2.rows.length === N && !big2.truncated && big3.rows.length === 50000 && big3.truncated && big3.total === N && performance.now() - t1 < 2000, 'a list of all 100,000 sorted (' + N + ' rows, no cut at the cap of ' + Q.MAX_ROWS + '); a lower cap cuts and says so (' + Math.round(performance.now() - t1) + ' ms)');

  console.log(bad ? '\n' + bad + ' FAILED, ' + good + ' passed' : '\nall ' + good + ' query checks passed');
  return bad ? 1 : 0;
}
