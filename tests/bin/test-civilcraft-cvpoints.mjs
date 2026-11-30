#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-cvpoints.mjs — CV.7 design points, CV.8 point groups, CV.9 points on a profile view (DOM-free, Node).
 *
 *   node bin/test-civilcraft-cvpoints.mjs [--build dev|x.y] [--verbose]
 *
 * By hand: a line due east from (0,0) to the PI (300,0), a 200 ft curve to the right to (500,-200): 45 degrees, T = 200·tan 22.5° = 82.8427, the PC at
 * station 217.1573, the arc 157.0796 long, the PT at 374.2369, then 200 ft of tangent: 574.2369 in all. A point 10 ft north of Sta 100 is 10 L; one 10 ft
 * inside the curve (190 from its centre) at 22.5° into it is at Sta 217.1573 + 78.5398 and 10 R.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });

const DP = await mod('design-points.js');
const PG = await mod('point-groups.js');
const PP = await mod('point-profile.js');
const AL = await mod('alignment.js');
const PJ = await mod('project.js');
const PE = await mod('point-edit.js');
const TN = await mod('terrains.js');
const SK = await mod('staking.js');
const PT = await mod('point-table.js');
const BP = await mod('block-points.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);
const reload = (p) => PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
const survey = (n, x, y, z, d) => ({ n: String(n), x, y, z, d });

section('CV.7 design points: numbering');
{
  const p = new PJ.Project();
  p.editPointTable('seed', (ed) => ed.add([survey(1, 0, 0, 10, 'GRD'), survey(2, 10, 0, 11, 'GRD'), survey(7, 20, 0, 12, 'EP')]));
  ok(DP.nextNumber(p.pointTable).n === '8', 'no range: the highest whole number + 1');
  ok(DP.nextNumber(p.pointTable, { range: { from: 1000, to: 1999 } }).n === '1000', 'range: starts at its start');
  const r = DP.addDesignPoint(p, { x: 5, y: 6, z: '101.5', d: 'DSG TOP', n: '' });
  ok(r.ok && r.point.n === '8' && p.points.length === 4, 'added, numbered 8');
  const q = p.points[3];
  ok(DP.isDesign(q) && DP.sourceOf(q) === 'design' && DP.sourceOf(p.points[0]) === 'survey', 'marked design; the others survey');
  ok(q.z === 101.5 && q.x === 5 && q.y === 6 && q.d === 'DSG TOP', 'values kept (64-bit, no rounding)');
  p.state.designRange = { from: 5000, to: 5002 };
  const a = DP.addDesignPoint(p, { x: 1, y: 1, z: 1 }), b = DP.addDesignPoint(p, { x: 2, y: 2, z: 2 }), c = DP.addDesignPoint(p, { x: 3, y: 3, z: 3 }), d = DP.addDesignPoint(p, { x: 4, y: 4, z: 4 });
  ok([a, b, c].map((x) => x.point.n).join() === '5000,5001,5002', 'design range numbers 5000, 5001, 5002');
  ok(d.ok && d.point.n === '9', 'range full: falls back to the next point number');
  ok(DP.nextNumber(p.pointTable, { range: { from: 1, to: 3 } }).n === '3' && DP.nextNumber(p.pointTable, { range: { from: 1, to: 3 } }).inRange, 'a free number inside the range is found (3)');
  ok(!DP.addDesignPoint(p, { x: 'abc', y: 1 }).ok && !DP.addDesignPoint(p, { x: 1, y: 1, z: 'x' }).ok && !DP.addDesignPoint(p, { x: 1, y: 1, n: '1' }).ok, 'refused: junk coordinate, junk elevation, number taken');
  ok(DP.addDesignPoint(p, { x: 1, y: 1, z: '' , n: 'D-1' }).point.z === null, 'an empty elevation = none');
  ok(DP.designPoints(p).length === 6 && DP.designPoints(p).every(DP.isDesign), 'designPoints lists the six design points');
  ok(JSON.stringify(DP.cleanRange({ from: '10', to: '5' })) === 'null' && JSON.stringify(DP.cleanRange({ from: 10 })) === '{"from":10,"to":null}', 'cleanRange');
}

section('CV.7 design points: edit, move, delete, undo, save');
{
  const p = new PJ.Project();
  p.editPointTable('seed', (ed) => ed.add([survey(1, 0, 0, 10, 'GRD')]));
  DP.addDesignPoint(p, { x: 5, y: 6, z: 20, d: 'DSG' });
  const n = DP.designPoints(p)[0].n;
  const e = PE.editPoint(p, n, { z: '21.25', d: 'DSG CL' });
  ok(e.ok && p.points[1].z === 21.25 && DP.isDesign(p.points[1]), 'edited through the point editor, still design');
  PE.movePoint(p, n, 50, 60);
  ok(p.points[1].x === 50 && p.points[1].y === 60 && DP.isDesign(p.points[1]), 'moved, still design');
  p.undo(); ok(p.points[1].x === 5, 'undo of the move');
  p.undo(); ok(p.points[1].z === 20, 'undo of the edit');
  p.undo(); ok(p.points.length === 1, 'undo of the placement');
  p.redo(); ok(p.points.length === 2 && DP.isDesign(p.points[1]), 'redo brings it back, as design');
  const file = JSON.parse(JSON.stringify(p.toJSON()));
  const row = file.points[1];
  ok(Array.isArray(row) && row.length === 6 && row[5].src === 'design' && row[1] === 5, 'the file row is [n, x, y, z, d, { src: "design" }]');
  ok(file.points[0].length === 5, 'a survey row is unchanged: five values');
  const back = PJ.Project.fromJSON(file).project;
  ok(back.points.length === 2 && DP.isDesign(back.points[1]) && !DP.isDesign(back.points[0]), 'reloaded: still design');
  // an older build: cleanBlk there needs a name, so the mark is dropped and the row is a plain point
  const old = (raw) => (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' ? undefined : raw);
  ok(old(row[5]) === undefined && row[0] === n && Number.isFinite(row[1]) && Number.isFinite(row[2]), 'an older build reads the same row as a survey point');
  ok(BP.cleanBlk({ src: 'design', name: 5 })?.src === 'design' && BP.cleanBlk({ name: 'B', layer: 'L', handle: 'H' }).name === 'B' && BP.cleanBlk({ src: 'other' }) === undefined, 'cleanBlk: design mark, block record, junk');
  const del = new PJ.Project(); DP.addDesignPoint(del, { x: 1, y: 1, z: 1 });
  del.editPointTable('delete', (ed) => ed.removeWhereName((x) => x === '1'));
  ok(del.points.length === 0, 'deleted'); del.undo(); ok(del.points.length === 1 && DP.isDesign(del.points[0]), 'undelete keeps the mark');
  // saved design range
  p.state.designRange = { from: 100, to: 200 };
  ok(JSON.stringify(reload(p).state.designRange) === '{"from":100,"to":200}', 'design range saved in the file');
  ok(reload(new PJ.Project()).state.designRange === undefined && !('designRange' in new PJ.Project().toJSON()), 'a project without one writes nothing (older files stay as they were)');
  ok(DP.setSource(p, [n], 'survey') === 1 && !DP.isDesign(p.points[1]) && DP.setSource(p, [n], 'design') === 1 && DP.isDesign(p.points[1]), 'setSource flips survey/design');
}

section('CV.7 design points: used like survey points');
{
  const p = new PJ.Project();
  p.editPointTable('seed', (ed) => ed.add([survey(1, 0, 0, 100, 'GRD'), survey(2, 100, 0, 100, 'GRD'), survey(3, 0, 100, 100, 'GRD'), survey(4, 100, 100, 100, 'GRD')]));
  const eg0 = p.eg().surface;
  DP.addDesignPoint(p, { x: 50, y: 50, z: 150, d: 'DSG' });
  const eg1 = p.eg().surface;
  near(eg1.elevationAt(50, 50, 1e-6), eg0.elevationAt(50, 50, 1e-6), 1e-9, 'the existing ground ignores a design point');
  ok(p.egPoints().length === 4 && p.figures().every((f) => f.pts.every((q) => !DP.isDesign(q))), 'not in the existing ground points or the survey linework');
  const tn = { id: 'tn1', name: 'T', on: true, features: [], points: ['1', '2', '3', '4', '5'], boundary: null, holes: [] };
  const b = TN.buildTerrain(tn, [], p.points);
  ok(b.surface && b.counts.points === 5 && b.problems.length === 0, 'a terrain takes the design point by its number, like a survey point');
  near(b.surface.elevationAt(50, 50, 1e-6), 150, 1e-6, 'and the terrain passes through its elevation');
  const al = AL.buildAlignment({ pis: [{ x: 0, y: 40 }, { x: 100, y: 40 }] });
  const r = SK.pointRows(al, p.points, {});
  ok(r.rows.length === 5 && r.rows.some((x) => x.id === '5' && Math.abs(x.off + 10) < 1e-9), 'staking lists the design point with its station and offset');
  ok(PG.pnezdCsv(p.points).split('\r\n').some((l) => l.startsWith('5,50.000,50.000,150.000,DSG')), 'the PNEZD export has it');
  const dup = PT.PointTable.from(p.points);
  ok(DP.isDesign(dup.get(4)), 'a copy of the table keeps the mark (paste, undo records)');
}

section('CV.8 point groups: rules');
{
  ok(JSON.stringify(PG.parseRanges('1-100, 205')) === '[[1,100],[205,205]]' && PG.parseRanges('5-2').error === '5-2' && PG.parseRanges('a').error === 'a', 'number ranges: 1-100, 205; 5-2 and a refused');
  ok(PG.rangesText([[1, 100], [205, 205]]) === '1-100, 205', 'rangesText');
  const pts = [survey(1, 0, 0, 10, 'EP BEG'), survey(2, 0, 0, 12, 'EP'), survey(50, 0, 0, 15, 'TREE oak'), survey(205, 0, 0, null, 'TOPO'), survey(300, 0, 0, 30, 'ep'), survey('A1', 0, 0, 5, 'CURB')];
  pts.push({ ...survey(400, 0, 0, 7, 'DSG'), blk: { src: 'design' } });
  const names = (g) => PG.members(pts, PG.cleanGroup({ id: 'pg1', ...g })).map((p) => p.n).join();
  ok(names({ rules: { code: 'EP' } }) === '1,2,300', 'code EP matches EP, ep (case-blind), the first word');
  ok(names({ rules: { code: 'E*' } }) === '1,2,300' && names({ rules: { code: 'T*' } }) === '50,205', 'code wildcards');
  ok(names({ rules: { code: 'T?EE' } }) === '50', '? is one character');
  ok(names({ rules: { raw: 'EP BEG' } }) === '1' && names({ rules: { raw: '*oak' } }) === '50' && names({ rules: { raw: 'EP BEG; CURB' } }) === '1,A1', 'raw description patterns (; separated)');
  ok(names({ rules: { numbers: '1-100, 205' } }) === '1,2,50,205', 'number ranges (names that are not whole numbers never match)');
  ok(names({ rules: { source: 'design' } }) === '400' && names({ rules: { source: 'survey', code: 'DSG' } }) === '', 'source design / survey');
  ok(names({ rules: { zMin: 10, zMax: 15 } }) === '1,2,50' && names({ rules: { zMin: 20 } }) === '300', 'elevation range (a point with none never matches)');
  ok(names({ rules: { code: 'EP', numbers: '1-100' } }) === '1,2', 'rules together are AND');
  ok(names({ rules: { code: 'EP' }, include: ['50', 'A1'], exclude: ['2'] }) === '1,50,300,A1', 'include adds, exclude removes');
  ok(names({}) === '' && names({ include: ['205'] }) === '205', 'no rules and no include = empty');
  ok(PG.cleanGroup({ id: 'x', name: '  ' }) .id === null && PG.cleanGroups([{ id: 'pg1' }, { id: 'pg1' }, { id: 'pg2', name: 'B' }]).length === 2, 'untrusted input cleaned: bad ids, repeats');
}

section('CV.8 point groups: live, bulk edit, reports, plan, file');
{
  const p = new PJ.Project();
  p.editPointTable('seed', (ed) => ed.add([survey(1, 0, 0, 10, 'EP'), survey(2, 1, 0, 11, 'EP'), survey(3, 2, 0, 12, 'TREE'), survey(4, 3, 0, null, 'EP')]));
  const g = PG.addGroup(p, { name: 'Edges', rules: { code: 'EP' } });
  ok(g.id && p.state.pointGroups.length === 1 && PG.groupCount(p.points, g) === 3, 'new group has its three members');
  p.editPointTable('more', (ed) => ed.add([survey(5, 4, 0, 13, 'EP')]));
  ok(PG.groupCount(p.points, p.state.pointGroups[0]) === 4, 'live: a new point is in it');
  PE.editPoint(p, '3', { d: 'EP X' });
  ok(PG.groupCount(p.points, p.state.pointGroups[0]) === 5, 'live: an edited description joins it');
  p.undo();
  PG.renameGroup(p, g.id, 'Edge of pavement');
  ok(p.state.pointGroups[0].name === 'Edge of pavement', 'rename');
  p.undo(); ok(p.state.pointGroups[0].name === 'Edges', 'rename is one undo step');
  const r = PG.bulkEdit(p, g.id, { desc: { suffix: ' CHK' }, dz: '0.5' });
  ok(r.n === 4 && p.points[0].d === 'EP CHK' && p.points[0].z === 10.5 && p.points[3].d === 'EP CHK' && p.points[3].z === null && p.points[2].d === 'TREE', 'bulk: description suffix, raise 0.5 (no elevation stays none, others untouched)');
  p.undo(); ok(p.points[0].d === 'EP' && p.points[0].z === 10, 'bulk edit is one undo step');
  PG.bulkEdit(p, g.id, { desc: { find: 'EP', replace: 'EDGE' }, dz: -2 });
  ok(p.points[0].d === 'EDGE' && p.points[0].z === 8, 'bulk: find and replace, lower 2');
  ok(PG.bulkEdit(p, g.id, { dz: 'x' }).n === 0, 'bulk with junk amount does nothing');
  p.undo();
  const rows = PG.reportRows(PG.members(p.points, p.state.pointGroups[0]));
  ok(rows.map((x) => x.n).join() === '1,2,4,5' && rows[2].z === null, 'report rows in number order');
  const csv = PG.reportCsv(PG.members(p.points, p.state.pointGroups[0])).split('\r\n');
  ok(csv[0].split(',').length === 6 && csv[1].startsWith('1,0.000,0.000,10.000,EP,survey') && csv.length === 6, 'report CSV: header + 4 rows');
  ok(PG.pnezdCsv(PG.members(p.points, p.state.pointGroups[0])).split('\r\n')[0] === '1,0.000,0.000,10.000,EP', 'PNEZD export');
  PG.updateGroup(p, g.id, { show: false });
  ok(PG.visibleTable(p).length === 1 && p.pointTable.length === 5, 'hidden: the drawn table has only the other group’s points');
  ok(PG.visibleTable(p) === PG.visibleTable(p), 'and is kept until something changes');
  PG.updateGroup(p, g.id, { show: true });
  ok(PG.visibleTable(p) === p.pointTable, 'shown again: the project’s own table');
  const back = reload(p);
  ok(back.state.pointGroups.length === 1 && back.state.pointGroups[0].rules.code === 'EP' && back.state.pointGroups[0].id === g.id, 'saved in the file and read back');
  ok(!('pointGroups' in new PJ.Project().toJSON()), 'no groups: nothing written');
  ok(PG.deleteGroup(p, g.id) && !p.state.pointGroups, 'delete'); p.undo(); ok(p.state.pointGroups.length === 1, 'delete is one undo step');
  ok(p.groupCounts().get('EP') === 4 && p.groupCounts().get('TREE') === 1, 'the description-key groups still count as before (EP 4, TREE 1)');
  const terr = { id: 'tn1', name: 'T', on: true, features: [], points: PG.members(p.points, p.state.pointGroups[0]).map((q) => q.n), boundary: null, holes: [] };
  ok(terr.points.length === 4, 'a group’s members are the list a terrain takes');
}

section('CV.9 points on a profile: station and offset on a line + arc');
{
  const al = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 300, y: 0, r: 200 }, { x: 500, y: -200 }] });
  const T = 200 * Math.tan(Math.PI / 8), pc = 300 - T, arcLen = 200 * Math.PI / 4;
  near(al.length, 300 - T + arcLen + (Math.hypot(200, 200) - T), 1e-6, 'alignment length by hand');
  const cx = pc, cy = -200, ang = Math.PI / 2 - Math.PI / 8;
  const at = (r) => ({ x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) });
  const inside = at(190), outer = at(210);
  const pts = [survey('L', 100, 10, 50, 'A'), survey('R', 100, -10, 51, 'B'), { n: 'IN', ...inside, z: 52, d: 'C' }, { n: 'OUT', ...outer, z: 53, d: 'D' },
    survey('E', al.pointAt(al.end).x, al.pointAt(al.end).y, 54, 'END'), survey('BEFORE', -5, 0, 1, ''), survey('AFTER', 600, -300, 2, ''), survey('FAR', 100, 80, 3, ''), survey('NOZ', 150, 5, null, 'NZ')];
  const r = PP.projectPoints(al, pts, { band: 50 });
  const get = (n) => r.rows.find((x) => x.n === n);
  near(get('L').sta, 100, 1e-9, 'Sta of the point 10 ft north of Sta 100'); near(get('L').off, -10, 1e-9, '10 L (north of an eastbound line)');
  near(get('R').off, 10, 1e-9, '10 R');
  near(get('IN').sta, pc + 200 * Math.PI / 8, 1e-6, 'a point on the curve: PC + R·22.5°'); near(get('IN').off, 10, 1e-6, '10 inside the curve (to the right) is 10 R');
  near(get('OUT').off, -10, 1e-6, '10 outside the curve is 10 L');
  near(get('E').sta, al.end, 1e-6, 'a point at the end is at the end station');
  ok(!get('BEFORE') && !get('AFTER') && r.outside === 2, 'points beyond either end are left out (2)');
  ok(!get('FAR') && r.beyond === 1, 'a point 80 ft off is outside a ±50 band');
  ok(get('NOZ') && get('NOZ').z === null, 'a point with no elevation is listed, with none');
  ok(r.rows.every((x, i, a) => !i || a[i - 1].sta <= x.sta), 'rows in station order');
  near(get('L').z, 50, 0, 'shown at its own elevation');
  ok(PP.projectPoints(al, pts, { band: null }).rows.some((x) => x.n === 'FAR'), 'no band: every point on the line');
  ok(PP.offsetLabel(-10) === '10.00 L' && PP.offsetLabel(10) === '10.00 R' && PP.offsetLabel(0.001) === '0.00', 'offset labels');
  ok(PP.labelText(get('L'), 'ft') === 'L  1+00.00  10.00 L  50.00', 'label: number, station, offset, elevation (' + PP.labelText(get('L'), 'ft') + ')');
  ok(PP.defaultBand('ft') === 50 && PP.defaultBand('m') === 15, 'default band 50 ft / 15 m');
  const csv = PP.profileCsv(r.rows).split('\r\n');
  ok(csv.length === r.rows.length + 2 && csv[0].split(',').length === 6, 'CSV of the table');
}

section('CV.9 points on a profile: modes, live, settings');
{
  const p = new PJ.Project();
  p.state.units = 'ft';
  p.editPointTable('seed', (ed) => ed.add([survey(1, 100, 10, 5, 'EP'), survey(2, 200, -20, 6, 'EP'), survey(3, 150, 200, 7, 'TREE'), survey(4, 250, 40, 8, 'GRD')]));
  DP.addDesignPoint(p, { x: 120, y: -5, z: 9, d: 'DSG' });
  p.state.alignments.push({ id: 'a1', name: 'Road', pis: [{ x: 0, y: 0 }, { x: 400, y: 0 }], pvis: [], start: 0 });
  const a = p.state.alignments[0], al = p.alignment(a);
  const band = PP.selectRows(al, p.points, { mode: 'band', band: null, defaultBand: null }, { units: 'ft' });
  ok(band.rows.map((x) => x.n).join() === '1,5,2,4' && band.rows.find((x) => x.n === '5').source === 'design' && band.band === 50, 'band: survey and design points within ±50 (3 is 200 off)');
  const wide = PP.selectRows(al, p.points, { mode: 'band', band: 300 }, { units: 'ft' });
  ok(wide.rows.length === 5, 'a wider band takes them all');
  const pk = PP.selectRows(al, p.points, { mode: 'picked', names: ['3', '4'] }, {});
  ok(pk.rows.map((x) => x.n).join() === '4,3'.split(',').reverse().join() || pk.rows.map((x) => x.n).sort().join() === '3,4', 'picked points, whatever their offset');
  const g = PG.addGroup(p, { name: 'EPs', rules: { code: 'EP' } });
  const gr = PP.selectRows(al, p.points, { mode: 'group', group: g.id }, { groups: p.state.pointGroups });
  ok(gr.rows.map((x) => x.n).join() === '1,2', 'a point group');
  PE.movePoint(p, '1', 300, 15);
  const moved = PP.selectRows(al, p.points, { mode: 'group', group: g.id }, { groups: p.state.pointGroups });
  near(moved.rows.find((x) => x.n === '1').sta, 300, 1e-9, 'live: a moved point is at its new station'); near(moved.rows.find((x) => x.n === '1').off, -15, 1e-9, 'and its new offset');
  PE.editPoint(p, '1', { z: 77.5 });
  near(PP.selectRows(al, p.points, { mode: 'group', group: g.id }, { groups: p.state.pointGroups }).rows.find((x) => x.n === '1').z, 77.5, 0, 'live: a new elevation');
  p.state.profilePoints = { band: 25, al: { a1: { on: true, mode: 'picked', band: 60, group: g.id, names: ['1', '2'] } } };
  const back = reload(p);
  const s = PP.settingsFor(back.state, 'a1');
  ok(s.on && s.mode === 'picked' && s.band === 60 && s.group === g.id && s.names.join() === '1,2' && s.defaultBand === 25, 'settings saved in the file and read back');
  ok(PP.cleanSettings({ band: -3, al: { a1: { mode: 'x', band: 'y' }, bad: {} } }).al.a1.mode === 'band' && PP.cleanSettings({ al: { bad: {} } }) === null && PP.cleanSettings(null) === null, 'untrusted settings cleaned');
  ok(!('profilePoints' in new PJ.Project().toJSON()), 'no settings: nothing written');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
