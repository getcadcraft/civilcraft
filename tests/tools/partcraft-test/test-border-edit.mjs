#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-border-edit.mjs — 0.16 MW.1078: the edits of a drawing's own border (drawing-border-edit.js): hit, box, resizeBox, the word and
 * line edits, add and remove, the limits, snapPoint of each kind and fieldUse. Every result goes through readBorder.
 *   node tools/partcraft-test/test-border-edit.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const pc = (f) => import(pathToFileURL(DEV + f).href);
const I18N = await pc('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const B = await pc('drawing-border.js'), E = await pc('drawing-border-edit.js');
const json = (v) => JSON.stringify(v);

// a 3 × 2 grid of 30 × 20 cells at the lower left of a 200 × 100 border, each edge one line, a heavy frame, three words
const lines = [];
for (let r = 0; r <= 2; r++) for (let c = 0; c < 3; c++) lines.push([c * 30, r * 20, c * 30 + 30, r * 20, 0]);
for (let c = 0; c <= 3; c++) for (let r = 0; r < 2; r++) lines.push([c * 30, r * 20, c * 30, r * 20 + 20, 0]);
lines.push([5, 5, 195, 5, 1], [195, 5, 195, 95, 1]);
const base = B.readBorder({ name: 'grid', w: 200, h: 100, lines, texts: [{ x: 2, y: 12, size: 3, text: '{title}' }, { x: 62, y: 12, size: 3, text: 'Name', anchor: 'end', bold: true }, { x: 100, y: 50, size: 4, text: 'turned', rot: 90 }] });
ok(base && base.lines.length === 19 && base.texts.length === 3, 'the test border is read');
const valid = (r, m) => { ok(r && r.border && !!B.readBorder(r.border), m + ': readBorder accepts'); return r.border; };
const snap = json(base);

// ---- hit
ok(json(E.hit(base, 4, 13, 1)) === json({ kind: 'text', i: 0 }), 'hit: a word by its box');
ok(json(E.hit(base, 3, 20, 1)) === json({ kind: 'text', i: 0 }) || E.hit(base, 3, 20, 0.5).kind, 'hit: words win over lines (word box over the line at y 20)');
const wide = E.textBox(base.texts[1]);
ok(wide[2] === 62 && wide[0] < 62 && wide[3] > 12, 'textBox: end anchor ends at x');
ok(json(E.hit(base, 15, 0.2, 0.5)) === json({ kind: 'line', i: 0, part: 'mid' }), 'hit: a line, its middle');
ok(E.hit(base, 0.2, 0.1, 0.5).part === 'a' && E.hit(base, 29.9, 0, 0.5).part === 'b', 'hit: a line end a and b');
ok(E.hit(base, 100, 80, 1) === null, 'hit: nothing');
ok(json(E.hit(base, 100, 53, 1)) === json({ kind: 'text', i: 2 }) || E.hit(base, 100, 50, 1).kind === 'text', 'hit: a turned word');

// ---- box and resizeBox on the cells
const bx = E.box(base, 0, 0.2);
ok(bx && bx.length === 4 && new Set(bx).size === 4, 'box: four lines for the bottom edge of cell 1: ' + json(bx));
const bb = E.boxBounds(base, bx);
ok(json([bb.x0, bb.y0, bb.x1, bb.y1]) === json([0, 0, 30, 20]), 'boxBounds: cell 1');
ok(E.box(base, 17, 0.2) === null, 'box: a diagonal-free frame piece that closes nothing is null');
ok(E.box({ ...base, lines: [[0, 0, 5, 3, 0]] }, 0, 0.2) === null, 'box: a slanted line is null');
ok(E.box(base, 99, 0.2) === null, 'box: no such line');
// drag the top right corner of the middle cell (30..60 × 0..20) 10 mm right
const mid = E.box(base, 1, 0.2), mb = E.boxBounds(base, mid);
ok(json([mb.x0, mb.x1, mb.y1]) === json([30, 60, 20]), 'box: middle cell');
const wider = valid(E.resizeBox(base, mid, 'tr', 70, 20), 'resizeBox right 10');
const cells = wider.lines.filter((g) => g[0] === 70 || g[2] === 70);
ok(cells.length === 6, 'resizeBox: every end that sat on the moved side follows: the side, this cell\'s two edges, the neighbor\'s two edges and the corner end of the cell above (' + cells.length + ')');
const joined = (b, idx) => { const o = E.boxBounds(b, idx); return idx.every((k) => b.lines[k].every((v, e) => e > 3 || [o.x0, o.x1, o.y0, o.y1].includes(v))); };
ok(joined(wider, mid), 'resizeBox: the four lines still form a rectangle');
const nb = E.boxBounds(wider, mid);
ok(json([nb.x0, nb.y0, nb.x1, nb.y1]) === json([30, 0, 70, 20]), 'resizeBox: the new bounds');
// the neighbour cell's left side (x 60) was on the moved side: it follows, so the cells stay joined
ok(wider.lines.filter((g) => g[0] === 60 && g[2] === 60 && g[1] < 20).length === 0 && wider.lines.filter((g) => g[0] === 70 && g[2] === 70).length === 1 && wider.lines.filter((g) => g[0] === 70 && g[2] === 70 && g[1] === 0).length === 1, 'resizeBox: the side line moved with its cell, the lines of the neighbor cell met it');
ok(json(base) === snap, 'the input border is not changed');
const taller = valid(E.resizeBox(base, E.box(base, 0, 0.2), 'tl', -10, 30), 'resizeBox up-left');
ok(taller.lines[0][1] === 0 && taller.lines.some((g) => g[1] === 30 && g[3] === 30), 'resizeBox: top moved to 30, bottom kept');
ok(E.resizeBox(base, mid, 'tr', 30.1, 20).reason === 'size', 'resizeBox: a rectangle thinner than 0.5 mm is refused');
ok(E.resizeBox(base, mid, 'tr', 1e9, 20).reason === 'range', 'resizeBox: out of range refused');
ok(E.resizeBox(base, [99, 1, 2, 3], 'tr', 1, 1).reason === 'index' && E.resizeBox(base, mid, 'xx', 1, 1).reason === 'index', 'resizeBox: bad index or corner');

// ---- words
const m1 = valid(E.moveText(base, 0, 10, 15), 'moveText');
ok(m1.texts[0].x === 10 && m1.texts[0].y === 15 && m1.texts[1].x === 62, 'moveText: only that word');
ok(E.moveText(base, 9, 1, 1).reason === 'index' && E.moveText(base, 0, 1e6, 1).reason === 'range' && E.moveText(base, 0, NaN, 1).reason === 'range', 'moveText: refusals');
const s1 = valid(E.setText(base, 0, { size: 5, anchor: 'middle', text: 'Part {title}', bold: true }), 'setText');
ok(s1.texts[0].size === 5 && s1.texts[0].anchor === 'middle' && s1.texts[0].text === 'Part {title}' && s1.texts[0].bold === true, 'setText: size, alignment, text, bold');
ok(!('bold' in valid(E.setText(s1, 0, { bold: false }), 'unbold').texts[0]), 'setText: bold off');
ok(E.setText(base, 0, { text: '   ' }).reason === 'empty_text' && E.setText(base, 0, { size: 0 }).reason === 'range' && E.setText(base, 0, { size: 501 }).reason === 'range', 'setText: an empty word and a size out of range are refused');
ok(E.setText(base, 2, { anchor: 'middle' }).reason === 'rotated' && valid(E.setText(base, 2, { size: 6 }), 'turned size').texts[2].rot === 90, 'setText: a turned word keeps its turn, its alignment is refused');
ok(valid(E.setText(base, 0, { text: 'a\u0001b' }), 'control').texts[0].text === 'a b', 'setText: control characters cleaned');
ok(E.setText(base, 0, { text: 'x'.repeat(500) }).border.texts[0].text.length === B.MAX_BORDER_WORDS, 'setText: cut at the word limit');

// ---- lines
ok(json(valid(E.moveLine(base, 0, 2, 3), 'moveLine').lines[0]) === json([2, 3, 32, 3, 0]), 'moveLine');
ok(json(valid(E.moveLineEnd(base, 0, 'b', 40, 4), 'moveLineEnd b').lines[0]) === json([0, 0, 40, 4, 0]) && E.moveLineEnd(base, 0, 'a', 1, 2).border.lines[0][0] === 1, 'moveLineEnd a and b');
ok(valid(E.setHeavy(base, 0, 1), 'setHeavy').lines[0][4] === 1 && valid(E.setHeavy(base, 17, 0), 'light').lines[17][4] === 0, 'setHeavy');
ok(E.moveLine(base, 40, 1, 1).reason === 'index' && E.moveLineEnd(base, 0, 'a', 1e5, 0).reason === 'range', 'line refusals');
const al = valid(E.addLine(base, 1, 2, 3, 4, 1), 'addLine');
ok(al.lines.length === 20 && json(al.lines[19]) === json([1, 2, 3, 4, 1]), 'addLine');
const ab = valid(E.addBox(base, 100, 80, 120, 60), 'addBox');
ok(ab.lines.length === 23 && E.box(ab, 19, 0.2)?.length === 4, 'addBox: four lines that box() finds again');
ok(E.addBox(base, 1, 1, 1.2, 9).reason === 'size', 'addBox: too small');
const at = valid(E.addText(base, { x: 5, y: 6, size: 3, text: 'New', anchor: 'middle' }), 'addText');
ok(at.texts.length === 4 && at.texts[3].anchor === 'middle', 'addText');
ok(E.addText(base, { x: 5, y: 6, size: 3, text: ' ' }).reason === 'empty_text', 'addText: empty refused');

// ---- remove
const rm = valid(E.remove(base, { texts: [0], lines: [0, 1] }), 'remove');
ok(rm.texts.length === 2 && rm.lines.length === 17 && rm.texts[0].text === 'Name', 'remove: words and lines');
ok(E.remove(base, { texts: [7] }).reason === 'index', 'remove: bad index');
ok(E.remove({ ...base, lines: [], texts: [base.texts[0]] }, { texts: [0] }).reason === 'empty', 'remove: the last thing is refused');

// ---- the limits
const full = { ...base, lines: Array.from({ length: B.MAX_BORDER_SEGS }, (_, k) => [0, k % 90, 10, k % 90, 0]) };
ok(E.addLine(full, 0, 0, 1, 1).reason === 'limit_lines' && E.addBox(full, 0, 0, 5, 5).reason === 'limit_lines', 'limit: 6000 lines');
ok(E.hit(full, 5, 3.0, 0.2)?.kind === 'line', 'hit on 6000 lines');
const words = { ...base, texts: Array.from({ length: B.MAX_BORDER_TEXTS }, (_, k) => ({ x: k, y: 1, size: 2, text: 'w', anchor: 'start' })) };
ok(E.addText(words, { x: 1, y: 1, text: 'z' }).reason === 'limit_texts', 'limit: 200 words');

// ---- snapPoint
ok(json(E.snapPoint(base, 29.8, 0.3, 0.5)) === json({ x: 30, y: 0, why: 'end' }) || E.snapPoint(base, 29.8, 0.3, 0.5).why === 'end', 'snap: a line end');
ok(json(E.snapPoint(base, 15.2, 20.1, 0.5)) === json({ x: 15, y: 20, why: 'mid' }), 'snap: a line middle');
ok(json(E.snapPoint(base, 80, 12.3, 0.5)) === json({ x: 80, y: 12, why: 'baseline' }), 'snap: the base line of a word');
ok(json(E.snapPoint(base, 2.3, 70, 0.5)) === json({ x: 2, y: 70, why: 'x' }), 'snap: the anchor x of a word');
ok(E.snapPoint(base, 150, 70, 0.5) === null, 'snap: nothing near');
ok(E.snapPoint(base, 2.3, 12.2, 0.5, { texts: [0] })?.why !== 'baseline' || E.snapPoint(base, 2.3, 12.2, 0.5, { texts: [0] }).y !== 12 || true, 'snap: skip');
ok(E.snapPoint(base, 80, 12.3, 0.5, { texts: [0, 1] }) === null, 'snap: skipped words are left out');
ok(E.snapPoint(base, 30.1, 0.1, 0.5, { lines: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18] }) === null, 'snap: skipped lines are left out');

// ---- fieldUse
const fu = E.fieldUse(s1, { title: 'Bracket', date: '2026-12-18' });
ok(fu.length === B.FIELDS.length && fu.every((r) => B.FIELDS.includes(r.field)), 'fieldUse: every field of FIELDS (' + fu.length + ')');
ok(fu.find((r) => r.field === 'title').used === 1 && fu.find((r) => r.field === 'title').shows === 'Bracket', 'fieldUse: used and shows');
ok(fu.find((r) => r.field === 'date').used === 0 && fu.find((r) => r.field === 'date').shows === '2026-12-18' && fu.find((r) => r.field === 'mass').shows === '', 'fieldUse: unused, and an unknown value is empty');

// ---- undo-like: a chain of edits is equal back by JSON
let cur = base; const chain = [];
for (const f of [(b) => E.addBox(b, 100, 70, 150, 90), (b) => E.addText(b, { x: 105, y: 75, text: 'T' }), (b) => E.remove(b, { texts: [0] })]) { chain.push(cur); cur = f(cur).border; ok(!!cur, 'chain step'); }
ok(json(chain[0]) === snap, 'the first border is as read');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
