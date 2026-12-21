#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw1131-cli.mjs — 0.16 MW.1131: `partcraft drawing <part> --view … --out x.dxf|.svg|.dwg` (spawned): the DXF of a box 80 x 40 x 20
 * from the front is four lines, 80 by 20; every option; each refusal ends with exit code 1 and one line saying why.
 *   node tools/partcraft-test/test-mw1131-cli.mjs [--verbose]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLI = path.join(REPO, 'tools/partcraft-cli/partcraft.mjs');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/'), CAD = path.join(REPO, 'public_html/assets/apps/cadcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-mw1131-'));
const cli = (...a) => { const r = spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8', cwd: TMP, timeout: 120000 }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const imp = (dir) => (f) => import(pathToFileURL(dir + f).href);
const P = await imp(DEV)('part.js'), S = await imp(DEV)('sketch.js'), { solveSketch } = await imp(DEV)('solver.js');
const CI = await imp(CAD)('i18n.js'); CI.init({ strings: JSON.parse(fs.readFileSync(CAD + 'lang/en.json', 'utf8')) });
const { readDxf } = await imp(CAD)('dxf.js');

const make = (name, hole) => {
  const part = P.newPart(name), sk = S.newSketch(), r = S.addRect(sk, [0, 0], [80, 40]);
  S.addConstraint(sk, 'distance', [r.lines[0]]); S.addConstraint(sk, 'distance', [r.lines[1]]); solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  if (hole) { const b = S.newSketch(); S.addPoint(b, 40, 20); const s = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: b }); P.addFeature(part, 'hole', { sketch: s.id, d: 10, depth: 8, through: false }); }
  const f = path.join(TMP, name + '.partcraft.json'); fs.writeFileSync(f, P.toJSON(part)); return f;
};
const box = make('box', false), holed = make('holed', true);
const empty = path.join(TMP, 'empty.partcraft.json'); fs.writeFileSync(empty, P.toJSON(P.newPart('Empty')));
const dxf = (f) => readDxf(fs.readFileSync(path.join(TMP, f), 'latin1'));
const box2 = (doc) => { const xs = doc.entities.flatMap((e) => [e.x1, e.x2]).filter((v) => v !== undefined), ys = doc.entities.flatMap((e) => [e.y1, e.y2]).filter((v) => v !== undefined); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), Math.min(...xs), Math.min(...ys)]; };
const oneLine = (r) => r.err.trim().split('\n').length === 1 && r.err.trim().length > 5;

let r = cli('drawing', box, '--view', 'front', '--out', 'front.dxf');
ok(r.code === 0, 'front DXF: exit 0 ' + r.err);
let doc = dxf('front.dxf'), lines = doc.entities.filter((e) => e.type === 'line');
ok(lines.length === 4 && doc.entities.length === 4, 'a box from the front is four lines (' + doc.entities.length + ')');
let b = box2(doc);
ok(Math.abs(b[0] - 80) < 1e-6 && Math.abs(b[1] - 20) < 1e-6 && Math.abs(b[2]) < 1e-6 && Math.abs(b[3]) < 1e-6, '80 by 20, lower left at 0,0: ' + b.join(' '));
ok(!doc.entities.some((e) => /BORDER|TEXT|STAMP/.test(e.layer)), 'no border, title block or words');
r = cli('drawing', box, '--out', 'default.dxf'); ok(r.code === 0 && fs.readFileSync(path.join(TMP, 'default.dxf')).equals(fs.readFileSync(path.join(TMP, 'front.dxf'))), 'no --view is front');
r = cli('drawing', box, '--view', 'top', '--out', 'top.dxf'); b = box2(dxf('top.dxf')); ok(r.code === 0 && Math.abs(b[0] - 80) < 1e-6 && Math.abs(b[1] - 40) < 1e-6, 'top: 80 by 40');
r = cli('drawing', box, '--view', 'right', '--out', 'right.dxf'); b = box2(dxf('right.dxf')); ok(r.code === 0 && Math.abs(b[0] - 40) < 1e-6 && Math.abs(b[1] - 20) < 1e-6, 'right: 40 by 20');
for (const v of ['left', 'back', 'bottom', 'iso']) { r = cli('drawing', box, '--view', v, '--out', v + '.dxf'); ok(r.code === 0 && dxf(v + '.dxf').entities.length >= 4, v + ' view written ' + r.err); }
b = box2(dxf('left.dxf')); ok(Math.abs(b[0] - 40) < 1e-6 && Math.abs(b[1] - 20) < 1e-6, 'left: 40 by 20');
r = cli('drawing', box, '--view', 'front', '--out', 'front.svg'); const svg = fs.readFileSync(path.join(TMP, 'front.svg'), 'utf8');
ok(r.code === 0 && /width="80mm" height="20mm"/.test(svg), 'SVG: width and height in mm are the view\'s');
r = cli('drawing', box, '--view', 'front', '--out', 'front.dwg'); ok(r.code === 0 && fs.readFileSync(path.join(TMP, 'front.dwg')).subarray(0, 6).toString() === 'AC1015', 'DWG written');
// hidden lines
r = cli('drawing', holed, '--view', 'front', '--out', 'h1.dxf'); r = cli('drawing', holed, '--view', 'front', '--no-hidden', '--out', 'h2.dxf');
const n1 = dxf('h1.dxf').entities.filter((e) => e.layer === 'PC-HIDDEN').length, n2 = dxf('h2.dxf').entities.filter((e) => e.layer === 'PC-HIDDEN').length;
ok(n1 > 0 && n2 === 0 && r.code === 0, '--no-hidden: ' + n1 + ' hidden lines, then ' + n2);
r = cli('drawing', box, '--tangent', 'thin', '--out', 'tt.dxf'); ok(r.code === 0, '--tangent thin accepted');
r = cli('drawing', box, '--tangent', 'sideways', '--out', 'ts.dxf'); ok(r.code !== 0 && /tangent/.test(r.err), '--tangent with a wrong word is refused');
// refusals: exit 1, one line
r = cli('drawing', box, '--view', 'front', '--out', 'front.dxf'); ok(r.code === 1 && oneLine(r) && /exists/.test(r.err), 'an existing file without --overwrite: exit 1, ' + r.err.trim());
r = cli('drawing', box, '--view', 'front', '--out', 'front.dxf', '--overwrite'); ok(r.code === 0, '--overwrite replaces it');
r = cli('drawing', box, '--view', 'sideways', '--out', 'x.dxf'); ok(r.code === 1 && oneLine(r) && /sideways/.test(r.err) && !fs.existsSync(path.join(TMP, 'x.dxf')), 'an unknown view: exit 1, ' + r.err.trim());
r = cli('drawing', empty, '--view', 'front', '--out', 'e.dxf'); ok(r.code === 1 && oneLine(r) && /no solid/.test(r.err) && !fs.existsSync(path.join(TMP, 'e.dxf')), 'a part with no solid: exit 1, ' + r.err.trim());
r = cli('drawing', box, '--view', 'front', '--out', 'x.txt'); ok(r.code !== 0, 'an unknown file ending is refused');
r = cli('--help'); ok(/partcraft drawing/.test(r.out), 'the help lists the command');
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
