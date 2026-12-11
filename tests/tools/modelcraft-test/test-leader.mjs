#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-leader.mjs: Leader text (0.14 MW.416): the store (a dim of kind 'lead'), following moves and resizes, the file round trip,
 * older files, undo, the layout the view and the page draw.
 *   node tools/modelcraft-test/test-leader.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' — ' + d : '')); };
const near = (a, b, tol = 1e-9) => a.every((x, i) => Math.abs(x - b[i]) <= tol);

const I = await imp('i18n.js');
I.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), F = await imp('infer.js');

const m = new M.Model();
m.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
const corner = [4, 3, 2.5];
console.log('== store');
const id = m.change('Leader text', (mm) => mm.addLeader(corner, [1, 0.5, 0], 'oak, oiled', 'arrow', []), []);
let dm = m.dims.get(id);
ok(dm.kind === 'lead' && dm.text === 'oak, oiled' && dm.end === 'arrow', 'leader stored with its words and end');
ok(!!dm.a.path && Number.isInteger(dm.a.v), 'its point sits on the corner (follows the geometry)');
ok(m.dimScope(id).length === 0, 'it resizes nothing');
ok(near(m.dimEnds(dm)[0], corner), 'its point is the corner');
const bad = m.change('x', (mm) => mm.dims.get(mm.addLeader(corner, [1, 0, 0], 'a', 'wavy', [])) , []);
ok(bad.end === 'arrow', 'an unknown end becomes an arrow');
m.undo();

console.log('== follows');
const top = [...m.root.faces].find(([, f]) => f.loops[0].every((v) => m.root.verts.get(v)[2] > 2.4))[0];
m.change('pull', (mm) => M.pushPull(mm.root, top, 1));
ok(near(m.dimEnds(m.dims.get(id))[0], [4, 3, 3.5]), 'push/pull the top: the point stays on the corner');
ok(near(m.dims.get(id).off, [1, 0.5, 0]), 'the words keep their offset');
m.undo();
ok(near(m.dimEnds(m.dims.get(id))[0], corner), 'undo of the pull puts the point back');
// the whole model moves
m.change('move', (mm) => { for (const [v, q] of mm.root.verts) mm.root.verts.set(v, [q[0] + 10, q[1], q[2]]); });
ok(near(m.dimEnds(m.dims.get(id))[0], [14, 3, 2.5]), 'move the box: the point follows');

console.log('== edit and undo');
m.change('words', (mm) => { mm.dims.get(id).text = 'ash'; }, []);
m.change('end', (mm) => { mm.dims.get(id).end = 'dot'; }, []);
m.change('drag', (mm) => { mm.dims.get(id).off = [2, 2, 0]; }, []);
ok(m.dims.get(id).text === 'ash' && m.dims.get(id).end === 'dot', 'words and end changed');
m.undo(); ok(near(m.dims.get(id).off, [1, 0.5, 0]), 'undo: the words back where they were');
m.undo(); ok(m.dims.get(id).end === 'arrow', 'undo: the end back');
m.undo(); ok(m.dims.get(id).text === 'oak, oiled', 'undo: the words back');
m.change('resnap', (mm) => mm.setLeaderPoint(id, [14, 0, 2.5], []), []);
ok(near(m.dimEnds(m.dims.get(id))[0], [14, 0, 2.5]) && near(M_add(m.dimEnds(m.dims.get(id))[0], m.dims.get(id).off), [15, 3.5, 2.5]), 're-snapped end: the words stay where they were');
m.undo();
function M_add(a, b) { return a.map((x, i) => x + b[i]); }

console.log('== file');
const j = JSON.parse(JSON.stringify(m.toJSON()));
const jd = j.dims.find((d) => d.id === id);
ok(jd.kind === 'lead' && jd.text === 'oak, oiled' && jd.end === 'arrow' && jd.a.path, 'written with kind, words, end, anchor');
const m2 = new M.Model(); m2.load(j);
const d2 = m2.dims.get(id);
ok(d2?.kind === 'lead' && d2.text === 'oak, oiled' && near(m2.dimEnds(d2)[0], [14, 3, 2.5]), 'reopened: kept and still anchored');
const hostile = JSON.parse(JSON.stringify(j)); hostile.dims.push({ id: 9999, kind: 'lead', a: { p: [0, 0, 0] }, off: [1, 0, 0], text: 'x'.repeat(5000), end: '<b>' }, { id: 10000, kind: 'lead', a: 3, off: [1, 0, 0] });
const m3 = new M.Model(); m3.load(hostile);
ok(m3.dims.get(9999).text.length <= 200 && m3.dims.get(9999).end === 'arrow' && !m3.dims.has(10000), 'a hostile file is cleaned and a broken leader dropped');
const old = JSON.parse(JSON.stringify(j)); old.dims = old.dims.filter((d) => d.kind !== 'lead');
const m4 = new M.Model(); m4.load(old);
ok(m4.dims.size === 0 && m4.root.faces.size > 0, 'a file with no leader opens unchanged');

console.log('== layout (the view and the page)');
const cam = { project: (p) => [p[0] * 10, p[1] * 10], viewProj: () => null };
const l = F.dimLayout(m, m.dims.get(id), cam);
ok(l.kind === 'lead' && near(l.A, [140, 30]) && near(l.B, [150, 35]) && F.dimText(l) === 'oak, oiled', 'layout: point, words, text');
ok(F.leadPart(l, 141, 31) === 'end' && F.leadPart(l, 150, 35) === 'words' && F.leadPart(l, 0, 0) === null, 'hit test: end, words, nothing');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
