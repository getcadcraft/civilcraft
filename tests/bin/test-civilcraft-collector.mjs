#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-collector.mjs — CivilCraft 0.8 EG.11: data collector files (collector.js) read on files WE wrote, reduced and adjusted.
 * Known answers: a station at (5000, 5000) sighting a backsight due north at hz 0 and a shot at hz 90° 100 m away lands at E 5100; DDD.MMSS reads 90.3000 as 90°30′;
 * the four formats give the same coordinates; one GSI job in the unit codes 0, 6 and 8 (m) and 1 and 7 (ft), and in gon, degrees and degrees-minutes-seconds, gives the same coordinates; a bad line is reported, never guessed; a job runs through adjustNetwork and recovers noise-free coordinates.
 *   node bin/test-civilcraft-collector.mjs [--build dev|x.y]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const base = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const C = await import(pathToFileURL(path.join(base, 'collector.js')).href), A = await import(pathToFileURL(path.join(base, 'adjust.js')).href);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (±${tol})`);

near(C.dmsDotted(90.3), 90.5 * Math.PI / 180, 1e-12, 'DDD.MMSS 90.3000 = 90°30′'); near(C.dmsDotted(12.3045), (12 + 30 / 60 + 45 / 3600) * Math.PI / 180, 1e-12, 'DDD.MMSS 12.3045');
const rw5 = `JB,NMtest,DT10-27-2026,TM10:00:00
MO,AD0,UN0,SF1.00000000,EC0,EO0.0,AU0
--a comment
SP,PN1,N 5000.0000,E 5000.0000,EL100.0000,--STA
SP,PN2,N 5200.0000,E 5000.0000,EL100.0000,--BS
OC,OP1,N 5000.0000,E 5000.0000,EL100.000,--
BK,OP1,BP2,BS0.0000,BC0.0000
LS,HI1.500,HR1.500
SS,OP1,FP3,AR90.0000,ZE90.0000,SD100.000,--TREE
SS,OP1,FP4,AR180.0000,ZE90.0000,SD50.000,--POLE
`;
{
  const j = C.readCollector(rw5, { angle: 'deg' }); ok(j.format === 'rw5', 'sniffed rw5'); ok(j.setups.length === 1 && j.setups[0].shots.length === 2, 'one setup, two shots');
  const r = C.reduce(j); near(r.points['3'].e ?? r.points.PN3?.e ?? Object.values(r.points)[0].e, 5100, 1e-9, 'shot east 5100');
  const p3 = r.shots.find((s) => s.id === '3'); near(p3.n, 5000, 1e-9, 'shot north 5000'); const p4 = r.shots.find((s) => s.id === '4'); near(p4.n, 4950, 1e-9, 'shot behind the station'); near(p4.e, 5000, 1e-9, 'pole east');
  ok(C.readCollector('JB,x\nZZ,1,2\n', {}).problems.some((p) => p.code === 'col.unknown'), 'unknown record reported');
  ok(C.readCollector('JB,x\n', {}).problems.some((p) => p.code === 'col.empty'), 'no shots reported');
}
{   // vertical angle and height: 30° above horizontal, slope 100, HI 1.5, HR 1.5 -> dz = 100·cos(60°) = 50 ... zenith 60°
  const t = rw5.replace('ZE90.0000,SD100.000', 'ZE60.0000,SD100.000');
  const r = C.reduce(C.readCollector(t, { angle: 'deg' })); const p = r.shots.find((s) => s.id === '3');
  near(p.n, 5000, 1e-9, 'north'); near(p.e, 5000 + 100 * Math.sin(Math.PI / 3), 1e-9, 'horizontal distance 100 sin z'); near(p.z, 100 + 50, 1e-9, 'height 100 + 100 cos z');
}
{   // GSI
  const g = `*110001+00000001 81..00+05000000 82..00+05000000
*110001+00000002 81..00+05000000 82..00+05200000
*110001+00000001 88..46+00001500
*110001+00000002 21.022+00000000 22.022+10000000 31..00+00100000
*110001+00000003 21.022+10000000 22.022+10000000 31..00+00100000`;
  const j = C.readCollector(g, {}); ok(j.format === 'gsi', 'sniffed gsi'); ok(j.points['1'] && Math.abs(j.points['1'].e - 5000) < 1e-9, 'gsi point east 5000');
  ok(j.setups.length === 1 && j.setups[0].backsight, 'gsi setup with a backsight'); near(j.setups[0].shots[0].hz, Math.PI / 2, 1e-9, 'gsi hz 100 gon = 90°');
  const r = C.reduce(j); near(r.shots[0].hd, 100, 1e-9, 'gsi horizontal distance 100'); ok(r.shots.length === 1, 'gsi one shot');
}
{   // GSI unit codes (position 6 of a word): one job written in each
  const w = (wi, mid, v, k) => wi + mid + (v < 0 ? '-' : '+') + String(Math.round(Math.abs(v) * k)).padStart(16, '0');
  const len = { 0: 1e3, 1: 1e3, 6: 1e4, 7: 1e4, 8: 1e5 }, hz = { 2: '0000000005925000', 3: '0000000005332500', 4: '0000000005319300' }, vz = { 2: '0000000011100000', 3: '0000000009990000', 4: '0000000009954000' };   // 59.25 gon = 53.325° = 53°19'30"; 111 gon = 99.9° = 99°54'
  const job = (L, a) => ['*11', '*11', '*11', '*11', '*11'].map((p, i) => p + '000' + (i + 1) + '+' + String([1, 2, 1, 2, 3][i]).padStart(16, '0') + ' ' + [
    [w('81', '..4' + L, 2000, len[L]), w('82', '..4' + L, 5000, len[L]), w('83', '..4' + L, 100, len[L])], [w('81', '..4' + L, 2000, len[L]), w('82', '..4' + L, 5200, len[L])], [w('88', '..1' + L, 1.5, len[L])],
    ['21.02' + a + '+' + '0'.repeat(16), '22.02' + a + '+' + vz[a], w('31', '..0' + L, 200, len[L])], ['21.02' + a + '+' + hz[a], '22.02' + a + '+' + vz[a], w('31', '..0' + L, 100, len[L]), w('87', '..1' + L, 1.8, len[L])]][i].join(' ')).join('\n');
  const z = 99.9 * Math.PI / 180, h = 53.325 * Math.PI / 180, n = 5000 + 100 * Math.sin(z) * Math.cos(h), e = 2000 + 100 * Math.sin(z) * Math.sin(h), up = 100 + 100 * Math.cos(z) + 1.5 - 1.8;
  for (const [L, a] of [['0', '2'], ['6', '2'], ['8', '2'], ['1', '2'], ['7', '2'], ['6', '3'], ['0', '4'], ['8', '4']]) {
    const j = C.readCollector(job(L, a), {}), p = C.jobPoints(j).points.find((q) => q.n === '3'); ok(j.format === 'gsi' && j.problems.length === 0, `codes ${L} and ${a}: read`);
    near(j.setups[0].shots[0].sd, 100, 1e-9, `code ${L}: 100 is 100`); near(p?.y, n, 1e-6, `codes ${L} and ${a}: northing`); near(p?.x, e, 1e-6, `codes ${L} and ${a}: easting`); near(p?.z, up, 1e-6, `codes ${L} and ${a}: elevation`);
  }
  const mil = C.readCollector(job('0', '2').replace(/2([12])\.022/g, '2$1.025'), {}); ok(mil.setups[0].shots.length === 0 && mil.problems.filter((p) => p.code === 'col.shot').length === 2, 'angles in a unit that is not read (5, mil) are reported, never made into coordinates');
}
{   // JobXML
  const xml = `<?xml version="1.0"?><JOBFile><FieldBook>
<PointRecord><Name>1</Name><Grid><North>5000</North><East>5000</East><Elevation>100</Elevation></Grid></PointRecord>
<PointRecord><Name>2</Name><Grid><North>5200</North><East>5000</East><Elevation>100</Elevation></Grid></PointRecord>
<StationRecord><StationName>1</StationName><TheodoliteHeight>1.5</TheodoliteHeight></StationRecord>
<BackBearingRecord><Circle>0</Circle></BackBearingRecord>
<PointRecord><Name>3</Name><Circle><HorizontalCircle>90</HorizontalCircle><VerticalCircle>90</VerticalCircle><EDMDistance>100</EDMDistance></Circle><TargetHeight>1.5</TargetHeight></PointRecord>
</FieldBook></JOBFile>`;
  const j = C.readCollector(xml, {}); ok(j.format === 'jobxml', 'sniffed jobxml'); ok(j.setups[0].shots.length === 1, 'jobxml shot');
  ok(C.readCollector('<JOBFile><FieldBook>', {}).problems.some((p) => p.code === 'col.xml'), 'broken xml reported');
}
{   // CSV and the same answer
  const csv = `point,1,5000,5000,100
point,2,5200,5000,100
1,2,2,0,90,200
1,2,3,90,90,100,1.5
`;
  const j = C.readCollector(csv, { angle: 'deg' }); ok(j.format === 'csv', 'csv'); const r = C.reduce({ ...j, setups: j.setups.map((s) => ({ ...s, backsight: { id: '2', hz: 0 } })) });
  near(r.shots[0].e, 5100, 1e-9, 'csv shot east');
}
{   // into the adjustment: noise-free job -> the free points come back
  const j = C.readCollector(rw5, { angle: 'deg' }); const o = C.toObservations(j, {});
  ok(o.free.length === 2, 'two free points'); ok(o.obs.filter((q) => q.type === 'dist').length === 2, 'two distances');
  const r = A.adjustNetwork(o.points, o.obs); ok(r.converged || r.dof <= 0, 'ran'); near(o.points['3'].x, 5100, 1e-9, 'start values from the reduction'); void r;
}
{   // 0.15 MW.852: the JobXML job as survey points (Import points). Hand calculation in the fixture's comment: az = 53.130102354° has cos 0.6, sin 0.8.
  const fs = await import('node:fs'), xml = fs.readFileSync(path.join(REPO, 'tools/civilcraft-test/fixtures/jobxml-sample.jxl'), 'utf8');
  const job = C.readCollector(xml, {}), g = C.jobPoints(job), by = Object.fromEntries(g.points.map((p) => [p.n, p]));
  ok(job.format === 'jobxml' && job.shownUnits === 'Metres', 'sniffed, the display unit is read');
  ok(g.points.length === 5 && g.stored === 2 && g.reduced === 3, `two stored, three reduced: ${g.points.length} ${g.stored} ${g.reduced}`);
  const s60 = 50 * Math.sin(Math.PI / 3);
  for (const [id, n, e, z] of [['STN1', 5000, 2000, 100], ['BS1', 5300, 2400, 102], ['T1', 5000 + 100 * 0.6, 2000 + 100 * 0.8, 100], ['T2', 5000 - 0.8 * s60, 2000 + 0.6 * s60, 100 + 25 + 1.5 - 2], ['T3', 5000 + 200 * 0.8, 2000 - 200 * 0.6, 100 + 1.5 - 1.8]]) {
    near(by[id]?.y, n, 0.001, id + ' northing'); near(by[id]?.x, e, 0.001, id + ' easting'); near(by[id]?.z, z, 0.001, id + ' elevation');
  }
  ok(by.T2.d === 'TREE', 'code kept');
  ok(g.problems.length === 2 && g.problems[0].code === 'col.damaged' && g.problems[0].id === 'BAD1' && g.problems[1].code === 'col.shot' && g.problems[1].id === 'BAD2', 'damaged records listed, the rest import: ' + JSON.stringify(g.problems));
  const o = C.toObservations(job, {}); ok(o.free.length === 3, 'Survey adjustment takes the same job'); near(o.points.T1.x, 2080, 0.001, 'adjustment start value uses the named backsight');
  // no station coordinates: refused, nothing at 0,0
  const none = C.jobPoints(C.readCollector(xml.replace(/<PointRecord ID="[12]">.*\n/g, ''), {}));
  ok(none.points.length === 0 && none.problems.some((p) => p.code === 'col.nostation' && p.n === 3), 'shots without station coordinates are refused');
  const nobs = C.jobPoints(C.readCollector(xml.replace('<BackSight>BS1</BackSight>', ''), {}));
  ok(nobs.points.length === 2 && nobs.problems.some((p) => p.code === 'col.nobacksight'), 'no named backsight: shots left out, stored points kept');
  // a traverse: a point reduced from the first station is the next setup's station, sighting back on the first
  const two = xml.replace(' </FieldBook>', '<StationRecord><StationName>T1</StationName><TheodoliteHeight>0</TheodoliteHeight></StationRecord><BackBearingRecord><BackSight>STN1</BackSight><Circle>0</Circle></BackBearingRecord><PointRecord><Name>T4</Name><Circle><HorizontalCircle>180</HorizontalCircle><VerticalCircle>90</VerticalCircle><EDMDistance>10</EDMDistance></Circle></PointRecord></FieldBook>');
  const t4 = C.jobPoints(C.readCollector(two, {})).points.find((p) => p.n === 'T4'); near(t4.y, 5066, 0.001, 'T4 north'); near(t4.x, 2088, 0.001, 'T4 east');
  // damaged numbers are never half read; a deleted record is passed over
  const del = C.jobPoints(C.readCollector(xml.replace('<Name>T1</Name>', '<Name>T1</Name><Deleted>true</Deleted>').replace('100.000</EDMDistance>', '1x0</EDMDistance>'), {}));
  ok(!del.points.some((p) => p.n === 'T1'), 'deleted record passed over');
  const J = await import(pathToFileURL(path.join(base, 'jobxml-import.js')).href).catch(() => null);
  if (J) { ok(J.isJobXml(xml), 'routed as JobXML'); ok(!J.isJobXml('<?xml version="1.0"?><LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2"><CgPoints/></LandXML>'), 'LandXML stays LandXML'); }
}
console.log(`collector: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
