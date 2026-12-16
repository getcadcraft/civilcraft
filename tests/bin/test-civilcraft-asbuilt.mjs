#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-asbuilt.mjs — CivilCraft: the As-built check (asbuilt.js), DOM-free, in Node.
 *
 *   node bin/test-civilcraft-asbuilt.mjs [--build dev|x.y] [--verbose]
 *
 * By hand. String: a straight alignment due east from (1000, 5000), design profile 2 % from 100.00, so the design at 1+00 is
 * 102.00; south of the line is right. Surface: the plane z = 10 + x / 100. Drainage: three 100 ft pipes due east with 1.00 ft
 * fall each and a 0.10 drop through each structure; one lower end shot 0.30 high, one pipe surveyed running uphill.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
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
const AB = await mod('asbuilt.js');
const AL = await mod('alignment.js');
const PF = await mod('profile.js');
const PL = await mod('plot.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-9, `${m} (${a} vs ${b})`);
const section = (s) => console.log('\n== ' + s);
const pt = (n, x, y, z) => ({ n: String(n), x, y, z, d: '' });
const by = (rows, n) => rows.find((r) => r.n === String(n));

section('alignment and profile');
const al = AL.buildAlignment({ pis: [{ x: 1000, y: 5000 }, { x: 1200, y: 5000 }] });
const pr = PF.buildProfile([{ sta: 0, z: 100, L: 0 }, { sta: 200, z: 104, L: 0 }]);
const sTol = { tolH: 0.1, tolV: 0.05, reach: 50 };
const str = AB.checkString(al, [pt(1, 1050, 5000, 101.02), pt(2, 1100, 4999.7, 102), pt(3, 1150, 5000.05, 103.2), pt(4, 1200.5, 5000, 104),
  pt(5, 1120, 4900, 102), pt(6, 1080, 5000, null), pt(7, 1060, 4999.5, 100.9), pt(8, 1040, 5000.1, 100.85)], { ...sTol, level: (s) => pr.elevationAt(s) });
{
  const r = str.rows;
  near(by(r, 1).sta, 50, 'point 1 at 0+50'); near(by(r, 1).dz, 0.02, '101.02 − 101.00 = +0.02'); ok(by(r, 1).status === 'pass', 'point 1 passes');
  near(by(r, 2).off, 0.3, '0.30 south of an eastbound line is 0.30 right'); ok(by(r, 2).status === 'fail' && by(r, 2).fails.join() === 'line', 'point 2 fails on line');
  near(by(r, 3).off, -0.05, 'point 3 is 0.05 left'); near(by(r, 3).dz, 0.2, '103.20 − 103.00 = +0.20'); ok(by(r, 3).fails.join() === 'level', 'point 3 fails on level');
  ok(by(r, 4).status === 'none' && by(r, 4).why === 'beyond', 'past the end: not checked');
  ok(by(r, 5).status === 'none' && by(r, 5).why === 'far', '100 ft away: not checked');
  ok(by(r, 6).status === 'none' && by(r, 6).why === 'noz', 'no elevation: not passed');
  near(by(r, 7).dz, -0.3, '100.90 − 101.20 = −0.30'); ok(by(r, 7).fails.join() === 'line,level', 'point 7 fails on both');
  ok(by(r, 8).status === 'pass', 'exactly on both tolerances passes');
  ok(str.sum.total === 8 && str.sum.pass === 2 && str.sum.fail === 3 && str.sum.none === 3, `8 points: 2 passed, 3 failed, 3 not checked (${JSON.stringify(str.sum)})`);
  const gap = AB.checkString(al, [pt(9, 1100, 5000, 102)], { ...sTol, level: () => null });
  ok(gap.rows[0].status === 'none' && gap.rows[0].why === 'nodesign', 'no design level: not checked, never passed');
  ok(AB.signed(0.02, 'ft') === '+0.02' && AB.signed(-0.3, 'ft') === '-0.30' && AB.signed(-0.001, 'ft') === '0.00' && AB.signed(0.0123, 'm') === '+0.012', 'signed differences');
  ok(AB.offText(0.3, 'ft') === '0.30 R' && AB.offText(-0.05, 'ft') === '0.05 L', 'R and L');
}

section('design surface');
const surf = AB.checkSurface([pt(1, 50, 50, 10.52), pt(2, 20, 20, 10.1), pt(3, 200, 0, 5), pt(4, 10, 10, null)],
  { elevation: (x, y) => (x >= 0 && x <= 100 && y >= 0 && y <= 100 ? 10 + x / 100 : null), tolV: 0.05 });
{
  near(by(surf.rows, 1).dz, 0.02, '10.52 − 10.50'); ok(by(surf.rows, 1).status === 'pass', 'within 0.05');
  near(by(surf.rows, 2).dz, -0.1, '10.10 − 10.20'); ok(by(surf.rows, 2).status === 'fail', '0.10 low fails');
  ok(by(surf.rows, 3).why === 'offsurface' && by(surf.rows, 3).status === 'none', 'off the surface says so');
  ok(by(surf.rows, 4).why === 'noz', 'no elevation');
}

section('drainage');
const net = { name: 'Storm', structures: [0, 100, 200, 300].map((x, i) => ({ id: 's' + i, x, y: 0 })), pipes: [
  { id: 'p1', name: 'P1', from: 's0', to: 's1', invUp: 100, invDn: 99 },
  { id: 'p2', name: 'P2', from: 's1', to: 's2', invUp: 98.9, invDn: 97.9 },
  { id: 'p3', name: 'P3', from: 's2', to: 's3', invUp: 97.8, invDn: 96.8 }] };
const dTol = { reach: 5, endReach: 5, tolInv: 0.05, tolH: 0.25, tolFall: 0.05 };
const dr = AB.checkDrain(net, [pt('A', 1, 0, 99.99), pt('B', 99, -0.1, 99.31), pt('C', 101, 0, 98.89), pt('D', 199, 0.5, 99), pt('E', 201, 0, 97.79), pt('F', 150, 30, 98), pt('G', 250, 0, null)], dTol);
{
  const r = dr.rows;
  ok(by(r, 'A').status === 'pass' && by(r, 'A').pipeName === 'P1' && by(r, 'A').end === 'up', 'A: the upper end of P1 passes');
  near(by(r, 'B').design, 99.01, 'design invert 99 ft down P1'); near(by(r, 'B').dz, 0.3, 'B is 0.30 high'); near(by(r, 'B').off, 0.1, 'B 0.10 right of the pipe'); ok(by(r, 'B').status === 'fail', 'B fails');
  near(by(r, 'D').off, -0.5, 'D 0.50 left'); ok(by(r, 'D').fails.join() === 'line,level', 'D fails on line and level');
  ok(by(r, 'F').status === 'none' && by(r, 'F').why === 'far', 'F is beyond the reach of any pipe');
  ok(by(r, 'G').status === 'none' && by(r, 'G').why === 'noz', 'G has no elevation');
  const [f1, f2, f3] = ['P1', 'P2', 'P3'].map((n) => dr.falls.find((f) => f.name === n));
  near(f1.surveyed, 0.68, '99.99 − 99.31'); near(f1.design, 0.98, 'design 99.99 − 99.01'); near(f1.diff, -0.3, 'P1 falls 0.30 short'); ok(f1.status === 'fail' && !f1.reverse, 'P1 fall fails');
  near(f2.surveyed, -0.11, '98.89 − 99.00'); ok(f2.reverse && f2.status === 'fail', 'P2 runs uphill: reverse fall');
  ok(f3.status === 'none' && f3.why === 'nodn' && f3.up === 'E', 'P3: no shot at the lower end');
  ok(AB.fallText(f2) === 'Fail: reverse fall', 'said in words');
  // shots at the structure centers
  const flat = { name: 'S', structures: [0, 100, 200].map((x, i) => ({ id: 's' + i, x, y: 0 })), pipes: [
    { id: 'p1', name: 'P1', from: 's0', to: 's1', invUp: 100, invDn: 99 }, { id: 'p2', name: 'P2', from: 's1', to: 's2', invUp: 99, invDn: 98 }] };
  const c = AB.checkDrain(flat, [pt(1, 0, 0, 100), pt(2, 100, 0, 99), pt(3, 200, 0, 98)], dTol);
  ok(c.falls.length === 2 && c.falls.every((f) => f.status === 'pass' && Math.abs(f.surveyed - 1) < 1e-9), 'no drop: one center shot serves both pipes');
  ok(by(c.rows, 2).pipeName === 'P2', 'a center shot is listed on the pipe leaving');
  const d = AB.checkDrain({ ...flat, pipes: [flat.pipes[0], { ...flat.pipes[1], invUp: 98.9, invDn: 97.9 }] }, [pt(1, 0, 0, 100), pt(2, 100, 0, 98.9), pt(3, 200, 0, 97.9)], dTol);
  ok(d.falls.find((f) => f.name === 'P1').why === 'nodn' && d.falls.find((f) => f.name === 'P2').status === 'pass', 'with a drop the center shot is the outgoing invert only');
  ok(AB.checkDrain({ name: 'x', structures: flat.structures, pipes: [{ id: 'q', name: 'Q', from: 's0', to: 's1' }] }, [pt(1, 50, 0, 5)], dTol).rows[0].why === 'nodesign', 'a pipe without inverts: not checked');
}

section('CSV and PDF');
{
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'asbuilt-'));
  const cases = [['string', str, sTol, ['+0.20', '0.30 R', 'Fail: off line, level', 'Not checked: beyond']], ['surface', surf, { tolV: 0.05 }, ['-0.10', 'Not checked: off the surface']], ['drain', dr, dTol, ['Fail: reverse fall', '+0.30', 'P3']]];
  for (const [kind, result, tol, words] of cases) {
    const csv = AB.asBuiltCsv(kind, result, { units: 'ft', title: 'Test As-built check', tol });
    ok(words.every((w) => csv.includes(w)), kind + ' CSV holds its figures');
    ok(csv.includes('does not certify') && csv.includes('+ is higher than design'), kind + ' CSV says the signs and that it certifies nothing');
    ok(!/comply|complies|compliant/i.test(csv), kind + ' CSV never says it complies');
    const { sheets } = AB.asBuiltSheets(kind, result, { paper: 'letter', units: 'ft', title: 'Test As-built check', name: 'Test', tol });
    const { bytes } = await PL.toPdfPages(sheets, { title: 'Test' });
    const f = path.join(out, kind + '.pdf');
    fs.writeFileSync(f, bytes);
    const text = execFileSync('pdftotext', ['-layout', f, '-']).toString();
    ok(words.every((w) => text.includes(w.slice(0, 20))), kind + ' PDF reads back: ' + words.filter((w) => !text.includes(w.slice(0, 20))).join(' | '));
  }
  const many = AB.checkSurface(Array.from({ length: 90 }, (_, i) => pt(i + 1, 1, 1, 1)), { elevation: () => 1, tolV: 0.1 });
  const { sheets, perPage } = AB.asBuiltSheets('surface', many, { tol: { tolV: 0.1 } });
  ok(sheets.length === Math.ceil(90 / perPage) && sheets.reduce((n, s) => n + s.views[0].texts.filter((t) => t.text === 'Pass').length, 0) === 90, 'every row is on a page');
  fs.rmSync(out, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
