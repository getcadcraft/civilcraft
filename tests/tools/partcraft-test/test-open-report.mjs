#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.391: the open report module: levels, counts, text and JSON, the result check on closed and open meshes, mapped reader notes.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev');
const R = await import(pathToFileURL(path.join(DEV, 'open-report.js')).href);
const MI = await import(pathToFileURL(path.join(DEV, 'meshimport.js')).href);
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const P = Float64Array.from([0,0,0, 1,0,0, 1,1,0, 0,1,0, 0,0,1, 1,0,1, 1,1,1, 0,1,1]);
const I = Uint32Array.from([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7]);
let r = R.newReport({ format: 'STL', name: 'a<b>.stl', size: 12 });
ok(r.name === 'a b .stl'.replace(/ \./, '.') || !/[<>]/.test(r.name), 'name escaped');
R.checkMesh(r, { positions: P, indices: I }, { statedBox: [1, 1, 1] });
ok(r.check.closed === 1 && r.check.open === 0 && r.check.flipped === 0 && r.counts.triangles === 12, 'closed cube ' + JSON.stringify(r.check));
ok(R.hasProblems(r).warnings === 0, 'no warnings on closed cube');
const J = I.slice(0, I.length - 6); // delete two facets
r = R.newReport({ format: 'STL' });
R.checkMesh(r, { positions: P, indices: J });
ok(r.check.open === 1 && r.check.openEdges === 4 && R.hasProblems(r).warnings === 1 && r.items[0].where, 'open cube ' + JSON.stringify(r.check));
r = R.newReport({}); const K = I.slice(); [K[1], K[2]] = [K[2], K[1]];
R.checkMesh(r, { positions: P, indices: K });
ok(r.check.flipped > 0 || r.check.open === 1, 'flipped face seen');
r = R.newReport({ format: 'STL' }); R.checkMesh(r, { positions: P, indices: I }, { statedBox: [10, 10, 10] });
ok(r.items.some((i) => i.code === 'check.box'), 'box warning');
R.fromNotes(r, [{ key: 'mesh.note.3mf_skipped', vars: { n: 1 } }, { key: 'mesh.err.x' }]);
ok(r.items.some((i) => i.code === 'mesh.note.3mf_skipped' && i.level === 'warning') && R.hasProblems(r).errors === 1, 'notes mapped');
const txt = R.reportText(r), back = R.readReportObject(JSON.parse(R.reportJson(r)));
ok(/warning:/i.test(txt) && /error:/i.test(txt), 'text'); ok(back.items.length === r.items.length && back.check.closed === 1, 'json round trip');
const stl = 'solid x\n' + [[0,2,1],[0,3,2]].map((t) => 'facet normal 0 0 1\nouter loop\n' + t.map((i) => `vertex ${P[i*3]} ${P[i*3+1]} ${P[i*3+2]}`).join('\n') + '\nendloop\nendfacet\n').join('') + 'endsolid\n';
const m = await MI.readMeshFile(new TextEncoder().encode(stl), 'q.stl');
r = R.newReport({ format: m.format }); R.checkMesh(r, m); ok(r.check.open === 1 && r.counts.triangles === 2, 'STL reader fixture');
// MW.391 import report: a cube STL with two facets removed (the hole is filled by the repair, the report still says the file was open)
{
  const facets = []; for (let f = 0; f < 10; f++) { const t = [I[f*3], I[f*3+1], I[f*3+2]]; facets.push('facet normal 0 0 0\nouter loop\n' + t.map((i) => `vertex ${P[i*3]*10} ${P[i*3+1]*10} ${P[i*3+2]*10}`).join('\n') + '\nendloop\nendfacet\n'); }
  const holed = new TextEncoder().encode('solid h\n' + facets.join('') + 'endsolid\n');
  const rd = await MI.readMeshFile(holed, 'holed.stl'), fx = MI.repairMesh(rd);
  const rp = R.reportFromImport({ name: 'holed.stl', size: holed.length, read: rd, rep: fx.report, lines: MI.reportLines(fx.report, rd.notes), box: [10, 10, 10], mmPerUnit: 1, where: { x: 1, y: 2, z: 3 } });
  const w = rp.items.find((i) => i.code === 'check.open');
  ok(w && w.level === 'warning' && /open edge/.test(w.text) === false /* no t: key text */ && rp.check.open === 1 && rp.check.openEdges >= 3 && w.where && R.hasProblems(rp).warnings >= 1, 'holed STL: open warning ' + JSON.stringify(rp.check));
  ok(rp.counts.bodies === 1 && rp.counts.triangles > 0 && rp.format === 'STL', 'holed STL counts');
  const full = new TextEncoder().encode('solid h\n' + [...Array(12).keys()].map((f) => { const t = [I[f*3], I[f*3+1], I[f*3+2]]; return 'facet normal 0 0 0\nouter loop\n' + t.map((i) => `vertex ${P[i*3]*10} ${P[i*3+1]*10} ${P[i*3+2]*10}`).join('\n') + '\nendloop\nendfacet\n'; }).join('') + 'endsolid\n');
  const rd2 = await MI.readMeshFile(full, 'cube.stl'), fx2 = MI.repairMesh(rd2);
  const rp2 = R.reportFromImport({ name: 'cube.stl', size: full.length, read: rd2, rep: fx2.report, lines: MI.reportLines(fx2.report, rd2.notes), box: [10, 10, 10], mmPerUnit: 1 });
  ok(rp2.check.closed === 1 && rp2.check.open === 0 && R.hasProblems(rp2).errors === 0 && R.hasProblems(rp2).warnings === 0, 'clean cube STL: no warnings ' + JSON.stringify(rp2.items));
  const rp3 = R.reportFromImport({ name: 'x.iges', size: 1, read: { format: 'iges', unit: 'mm', notes: [] }, rep: fx2.report, lines: [], box: [10, 10, 10], mmPerUnit: 1 });
  ok(rp3.items.some((i) => i.code === 'report.no_list'), 'a reader that lists nothing says so');
  ok(R.markerSegments({ x: 1, y: 2, z: 3 }, 2).length === 3, 'marker');
}
// the command line: `report <file>` prints the warning and exits 0 (no errors); a file that cannot be read exits 1; --json gives the object
{
  const { spawnSync } = await import('node:child_process'), fs = await import('node:fs'), os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw391-')), cli = path.resolve(DEV, '../../../../../tools/partcraft-cli/partcraft.mjs');
  const rows = []; for (let f = 0; f < 10; f++) rows.push('facet normal 0 0 0\nouter loop\n' + [0, 1, 2].map((k) => { const i = I[f*3+k]; return `vertex ${P[i*3]*20} ${P[i*3+1]*20} ${P[i*3+2]*20}`; }).join('\n') + '\nendloop\nendfacet\n');
  fs.writeFileSync(path.join(dir, 'holed.stl'), 'solid h\n' + rows.join('') + 'endsolid\n'); fs.writeFileSync(path.join(dir, 'bad.stl'), 'not a mesh');
  const a = spawnSync('node', [cli, 'report', path.join(dir, 'holed.stl')], { encoding: 'utf8', timeout: 60000 });
  ok(a.status === 0 && /1 body is open, 4 open edges/.test(a.stdout), 'cli report: warning printed, exit 0 ' + a.status + a.stderr);
  const b = spawnSync('node', [cli, 'report', path.join(dir, 'holed.stl'), '--json'], { encoding: 'utf8', timeout: 60000 });
  ok(JSON.parse(b.stdout).report.check.open === 1, 'cli report --json');
  const c = spawnSync('node', [cli, 'report', path.join(dir, 'bad.stl')], { encoding: 'utf8', timeout: 60000 });
  ok(c.status === 1, 'cli report: an unreadable file exits 1 (' + c.status + ')');
  const run = (name, bytes) => { fs.writeFileSync(path.join(dir, name), bytes); return spawnSync('node', [cli, 'report', path.join(dir, name), '--json'], { encoding: 'utf8', timeout: 60000 }); };
  const ln = (a, b, c2, d2) => `0\nLINE\n8\n0\n10\n${a}\n20\n${b}\n11\n${c2}\n21\n${d2}\n`;
  const x = run('sq.dxf', '0\nSECTION\n2\nENTITIES\n' + ln(0, 0, 40, 0) + ln(40, 0, 40, 20) + ln(40, 20, 0, 20) + ln(0, 20, 0, 0) + '0\nHATCH\n8\n0\n0\nENDSEC\n0\nEOF\n');
  const xr = x.status === 0 ? JSON.parse(x.stdout).report : null;
  ok(xr && xr.format === 'DXF' && xr.counts.lines === 4 && xr.items.some((i) => i.level === 'warning' && /HATCH/i.test(i.text)), 'cli report: a DXF ' + x.status + x.stderr + x.stdout.slice(0, 300));
  const y = run('plate.3dm', fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'mw391-plate.3dm')));
  ok(y.status === 0 && JSON.parse(y.stdout).report.format === '3DM', 'cli report: a .3dm ' + y.status + y.stderr);
  fs.rmSync(dir, { recursive: true, force: true });
}
// MW.391: the readers that give sentences (designs, drawings, boards): items by level, a sketch has no body to check
{
  const I18N = await import(pathToFileURL(path.join(DEV, 'i18n.js')).href);
  I18N.init({ strings: JSON.parse((await import('node:fs')).default.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
  const s = R.reportFromLists({ format: 'DXF', name: 'd.dxf', size: 9 }, { counts: { sketches: 1, lines: 4, arcs: 0 }, warnings: ['1 HATCH skipped'], notes: ['a note'], noCheck: true });
  ok(R.hasProblems(s).warnings === 1 && R.hasProblems(s).errors === 0 && s.counts.lines === 4 && !('arcs' in s.counts), 'lists: levels and counts ' + JSON.stringify(s.counts));
  ok(s.check.none === true && R.readReportObject(JSON.parse(R.reportJson(s))).check.none === true && /no solid body/.test(R.reportText(s)) && /lines 4/.test(R.reportText(s)), 'lists: no body to check, kept through JSON');
  const b = R.reportFromLists({ format: 'SLDPRT', name: 'a.sldprt' }, { counts: { bodies: 2 }, closed: 2, errors: ['feature x did not build'] });
  ok(b.check.closed === 2 && R.hasProblems(b).errors === 1, 'lists: closed bodies and errors');
}
console.log(bad ? `FAIL ${bad}` : 'PASS open-report'); process.exit(bad ? 1 : 0);
