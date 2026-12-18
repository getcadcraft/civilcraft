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
// MW.949: the CAD formats read through the conversion engine: the one table of support levels, what a file says about itself,
// a file cut short, the report's format, version, level and warnings, and the help's table against the data
{
  const fs = (await import('node:fs')).default;
  const L = await import(pathToFileURL(path.join(DEV, 'open-levels.js')).href), S = await import(pathToFileURL(path.join(DEV, 'open-source.js')).href);
  const I18N = await import(pathToFileURL(path.join(DEV, 'i18n.js')).href);
  const strings = JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')); I18N.init({ strings });
  const tr = I18N.t;
  ok(L.LEVELS_TABLE.map((x) => x.module).sort().join() === 'alibre,catia,creo,f3d,inventor,nx,solidedge' && L.LEVELS_TABLE.every((x) => `open.level.${x.level}` in strings && `open.tested.${x.tested}` in strings && `open.tested.means.${x.tested}` in strings), 'seven formats, each with a worded level');
  const FIX = path.resolve(DEV, '../../../../../fixtures/convert-wire-13');
  const read = (f) => new Uint8Array(fs.readFileSync(path.join(FIX, f)));
  for (const [f, m, v] of [['INV_nist_ctc_01_asme1_2021.ipt', 'inventor', '2021'], ['nist_ftc_07_asme1_rd_ct5290_ra.CATPart', 'catia', 'V5R29SP3'], ['box.AD_PRT', 'alibre', '28.1.1.28227'], ['region_B.f3d', 'f3d', '']]) {
    const b = read(f);
    ok(!S.looksCut(b), f + ': a whole file is not called cut');
    ok(S.looksCut(b.slice(0, Math.floor(b.length * 0.6))) && S.looksCut(b.slice(0, Math.floor(b.length * 0.95))), f + ': the same file cut short is');
    const got = await S.sourceVersion(b, m);
    ok(got === v, f + ': version ' + JSON.stringify(got));
  }
  const text = (x) => new TextEncoder().encode(x);
  const creo = '#UGC:2 PART 1\n#-END_OF_UGC_HEADER\n#Creo  TM  10.0  (c) 2023\nabc\n#END_OF_UGC\n';
  ok(!S.looksCut(text(creo)) && S.looksCut(text(creo.slice(0, -14))) && await S.sourceVersion(text(creo), 'creo') === '10.0', 'a Creo file: end mark and version');
  ok(await S.sourceVersion(text('NX 9.0.0.19 ... NX 1980.1700 ... NX 12.0.0.27'), 'nx') === '1980.1700', 'NX: the newest release named');
  ok(await S.sourceVersion(text('1\u00000\u00004\u0000.\u00000\u00000\u0000.\u00000\u00000\u0000.\u00007\u00001\u0000'), 'solidedge') === '104.00.00.71', 'Solid Edge: two bytes a letter');
  ok(S.looksCut(new Uint8Array(0)), 'an empty file is cut');
  const fx = MI.repairMesh(await MI.readMeshFile(text('solid c\n' + [...Array(12).keys()].map((f) => 'facet normal 0 0 0\nouter loop\n' + [0, 1, 2].map((k) => { const i = I[f * 3 + k]; return `vertex ${P[i*3]*10} ${P[i*3+1]*10} ${P[i*3+2]*10}`; }).join('\n') + '\nendloop\nendfacet\n').join('') + 'endsolid\n'), 'c.stl'));
  const source = { label: 'Creo part', version: '10.0', level: 'bodies', tested: 'early', warnings: ['two bodies, one shown'] };
  const made = (src, box = [10, 10, 10]) => R.reportFromImport({ name: 'a.prt', size: 5, read: { format: 'Creo part', unit: 'mm', notes: [], source: src }, rep: fx.report, extraTexts: ['two bodies, one shown', 'another note'], box, mmPerUnit: 1, t: tr });
  const r = made(source);
  ok(r.format === 'Creo part' && r.version === '10.0' && r.level === 'bodies' && r.tested === 'early', 'report: format, version, level');
  ok(r.items.filter((i) => i.text === 'two bodies, one shown').length === 1 && R.hasProblems(r).warnings === 1, 'a missing body is one warning, not also a note');
  ok(/Support level: Bodies only\. Testing: Early/.test(R.reportText(r)) && R.readReportObject(JSON.parse(R.reportJson(r))).level === 'bodies', 'level in the text form and kept through JSON');
  ok(!r.items.some((i) => i.code === 'report.no_list') && !made({ ...source, line: 'another note' }).items.some((i) => i.text === 'another note'), 'no "lists nothing" line, and the support line is not said twice');
  ok(made({ ...source, version: '' }).version === '(version not stated)', 'no version in the file is said');
  ok(made(source, [16510, 6000, 6350]).items.some((i) => i.code === 'check.unit' && /16\.5 m/.test(i.text)), 'a part metres across is flagged for its unit');
  const help = fs.readFileSync(path.join(DEV, 'help/file-formats.md'), 'utf8');
  ok(R.LEVELS.every((l) => strings['openreport.level.' + l]), 'every line label of the report has its word');
  ok(!/openreport\.|open\.(level|tested)\./.test(R.reportText(r)), 'no raw key in the text form');
  const names = { f3d: 'Fusion', solidedge: 'Solid Edge', inventor: 'Inventor', catia: 'CATIA', creo: 'Creo', nx: 'NX', alibre: 'Alibre' };
  for (const x of L.LEVELS_TABLE) ok(new RegExp(`\\|[^|\\n]*${names[x.module]}[^|\\n]*\\|[^|\\n]*\\|\\s*${tr('open.level.' + x.level)}\\s*\\|\\s*${tr('open.tested.' + x.tested)}\\s*\\|`).test(help), `help table: ${names[x.module]} is ${x.level}, ${x.tested}`);
}
// MW.950: the command line's formats, its report with a support level, and convert
{
  const fs = await import('node:fs'), os = await import('node:os'), { spawnSync } = await import('node:child_process');
  const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const F = await import(pathToFileURL(path.join(DEV, 'open-formats.js')).href);
  const EM = await import(pathToFileURL(path.join(DEV, 'engine-map.js')).href);
  const en = JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-convert-'));
  const cli = (...a) => { const r = spawnSync(process.execPath, [path.join(REPO, 'tools/partcraft-cli/partcraft.mjs'), ...a], { encoding: 'utf8', timeout: 90000 }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const json = (...a) => { const r = cli(...a, '--json'); try { return { ...r, data: JSON.parse(r.out) }; } catch { return { ...r, data: {} }; } };

  const listed = json('formats').data.formats || [];
  ok(listed.length === F.FORMATS.length, 'formats lists every row');
  for (const e of EM.ACCEPT_EXTS) ok(F.FORMATS.some((f) => f.ext.some((x) => x.toLowerCase() === e)), 'every format File > Open takes from the engine has a row: ' + e);
  const table = fs.readFileSync(path.join(DEV, 'help/scripts-and-cli.md'), 'utf8').split('## Formats the command line reads and writes')[1].split('\n## ')[0];
  for (const f of listed) {
    const want = `| ${f.format} | ${f.extensions.map((e) => '`' + e + '`').join(' ')} | ${f.read ? en['open.level.' + f.read.level] : 'Not read'} | ${f.read ? en['open.tested.' + f.read.tested] : ''} | ${f.write ? en['open.write.' + f.write] : ''} |`;
    ok(table.includes(want), 'help table row matches formats: ' + f.format);
  }
  ok(table.split('\n').filter((l) => l.startsWith('| ')).length === listed.length + 1, 'the help table has no other row');

  const stlFile = path.join(tmp, 'box.stl');
  fs.writeFileSync(stlFile, 'solid c\n' + [...Array(12).keys()].map((f) => 'facet normal 0 0 0\nouter loop\n' + [0, 1, 2].map((k) => { const i = I[f * 3 + k]; return `vertex ${P[i * 3] * 20} ${P[i * 3 + 1] * 30} ${P[i * 3 + 2] * 10}`; }).join('\n') + '\nendloop\nendfacet\n').join('') + 'endsolid\n');
  const size = (file) => (json('report', file).data.report?.check.box || []).map((v) => Math.round(v * 1000) / 1000).join(' x ');
  const rs = json('report', stlFile);
  ok(rs.code === 0 && rs.data.support?.id === 'stl' && rs.data.support.level === 'bodies' && rs.data.report.counts.triangles === 12, 'report --json carries support ' + rs.out.slice(0, 200));
  for (const ext of ['step', '3mf', '3dm']) {
    const out = path.join(tmp, 'o.' + ext), r = json('convert', stlFile, out);
    ok(r.code === 0 && size(out) === '20 x 30 x 10', `STL -> ${ext} keeps size and axes: ${r.out.slice(0, 200)} ${size(out)}`);
  }
  for (const ext of ['stl', 'glb', 'partcraft.json']) ok(json('convert', stlFile, path.join(tmp, 'p.' + ext)).code === 0 && fs.statSync(path.join(tmp, 'p.' + ext)).size > 100, 'STL -> ' + ext);
  ok(json('report', path.join(tmp, 'p.partcraft.json')).data.support?.id === 'partcraft', 'the written part keeps its Open report');
  const inv = path.join(REPO, 'fixtures/convert-wire-13/INV_nist_ctc_01_asme1_2021.ipt'), st = path.join(tmp, 'x.step');
  const ri = json('report', inv);
  ok(ri.code === 0 && ri.data.support?.id === 'inventor' && ri.data.support.level === 'names' && ri.data.report.version === '2021' && ri.data.report.counts.faces === 139, 'report of an engine format: ' + ri.out.slice(0, 200));
  ok(json('convert', inv, st).code === 0 && size(st) === '800 x 450 x 150' && /ADVANCED_FACE/.test(fs.readFileSync(st, 'utf8')), 'ipt -> STEP with exact faces at the right size ' + size(st));
  const sw = path.join(REPO, 'fixtures/convert-14/plane_front_blind.SLDPRT');
  ok(json('convert', sw, path.join(tmp, 's.stl')).code === 0 && size(path.join(tmp, 's.stl')) === '20 x 10 x 10', 'a file that opens as a part converts');
  fs.writeFileSync(path.join(tmp, 'cut.ipt'), fs.readFileSync(inv).subarray(0, 200000));
  ok(cli('report', path.join(tmp, 'cut.ipt')).code === 1, 'a cut file: exit 1');
  ok(cli('convert', stlFile, path.join(tmp, 'a.xyz')).code === 2 && cli('report', path.join(tmp, 'none.ipt')).code === 2 && cli('formats', 'x').code === 2, 'bad usage: exit 2');
  const dxf = path.join(REPO, 'fixtures/showcase/cadcraft-sample-asbuilt.dxf');
  ok(cli('convert', dxf, path.join(tmp, 'd.step')).code === 1 && !fs.existsSync(path.join(tmp, 'd.step')), 'a 2D drawing is not converted');
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(bad ? `FAIL ${bad}` : 'PASS open-report'); process.exit(bad ? 1 : 0);
