#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-code-view.mjs — 0.16 MW.936: the Code view's pure half (code-view-text.js): comments kept with their step through a
 * model change and a save and reopen, a text edit merged into the part by the steps' names with ids and unscripted data kept,
 * a removed step gone, the line diff and the caret mapping. The panel is browser-code-view.mjs.
 *   node tools/partcraft-test/test-code-view.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const SC = await import(DEV + 'script.js'), P = await import(DEV + 'part.js'), CV = await import(DEV + 'code-view-text.js');

const gen = (p) => SC.partToScript(p, { comment: false }).text;
const show = (p) => CV.compose(gen(p), p);
const read = (text, live) => SC.scriptToPart(text, live ? { ids: CV.idHints(text, live, P.FEATURE_LABELS) } : {}).part;
/** What the panel does with typed text. */
function type(live, text) {
  const before = read(gen(live)), after = read(text, live);
  const merged = CV.mergeText(live, before, after);
  CV.takeNotes(text, gen(after), merged);
  return P.readPart(JSON.parse(JSON.stringify(merged)));
}

const SOURCE = `pcscript 1
part "Plate"
param w = 40
sketch Base
  on top
  point p1 0, 0
  point p2 40, 0
  point p3 40, 30
  point p4 0, 30
  line l1 p1 p2
  line l2 p2 p3
  line l3 p3 p4
  line l4 p4 p1
extrude Body
  sketch Base
  depth 10
fillet Round
  edge f2.side:l1 f2.side:l2
  radius 2
`;
let part = P.readPart(JSON.parse(JSON.stringify(read(SOURCE))));
const plain = show(part);
ok(!/codeNote/.test(plain) && plain.includes('  depth 10'), 'the text shows the part', plain);
ok(show(type(part, plain)) === plain, 'unchanged text changes nothing');
ok(CV.modelOf(type(part, plain)) === CV.modelOf(part), 'unchanged text: same model');

// comments and blank lines
const commented = plain.replace('pcscript 1\n', '# my plate\npcscript 1\n').replace('extrude Body\n', '# the main block\n\nextrude Body\n')
  .replace('  depth 10', '  # how thick\n  depth 10   # mm') + '# the end\n';
part = type(part, commented);
ok(show(part) === commented, 'comments are kept as typed', show(part));
const body = part.features.find((f) => f.name === 'Body');
ok(body.codeNote?.lead?.includes('# the main block'), 'a comment above a step is stored on the step', body.codeNote);
ok(!gen(part).includes('codeNote'), 'the script writer does not write the note as a setting');
// a mouse edit of that step, then save and reopen
body.depth = 25;
const moved = show(part);
ok(moved.includes('# the main block\n\nextrude Body') && moved.includes('  # how thick\n  depth 25   # mm'), 'the comment survives an edit of the step', moved);
const reopened = P.readPart(JSON.stringify(part));
ok(show(reopened) === moved, 'and a save and reopen', show(reopened));
ok(reopened.codeNotes && show(reopened).startsWith('# my plate\n') && show(reopened).endsWith('# the end\n'), 'head and tail comments too');

// a typed depth rebuilds; ids and unscripted data stay
part.designKind = 'both';   // something a script does not write
const ids = part.features.map((f) => f.id);
const before = JSON.parse(JSON.stringify(part));
const edited = type(part, moved.replace('depth 25', 'depth 31.5'));
ok(edited.features.find((f) => f.name === 'Body').depth === 31.5, 'a typed number reaches the step');
ok(JSON.stringify(edited.features.map((f) => f.id)) === JSON.stringify(ids), 'ids kept', edited.features.map((f) => f.id));
ok(JSON.stringify(edited.features[0]) === JSON.stringify(before.features[0]), 'an untouched step is kept as it was');
ok(edited.designKind === 'both', 'what a script does not write is kept');

// add a step by text, then remove one in the middle: the steps after it keep their ids
let p2 = type(part, show(part) + 'fillet Extra\n  edge f2.side:l2 f2.side:l3\n  radius 1\n');
ok(p2.features.length === 4 && p2.features[3].name === 'Extra', 'a typed step is added', p2.features.map((f) => f.name));
const gone = type(p2, show(p2).replace(/\nfillet Round\n(  .*\n)+/, ''));
ok(gone.features.map((f) => f.name).join() === 'Base,Body,Extra', 'removed lines remove the step', gone.features.map((f) => f.name));
ok(gone.features[2].id === p2.features[3].id && gone.features[1].id === ids[1], 'the others keep their ids');
const renamed = type(gone, show(gone).replace('extrude Body', 'extrude Slab'));
ok(renamed.features[1].id === ids[1] && renamed.features[1].name === 'Slab', 'a renamed step keeps its id', renamed.features[1]);

// a mistake: nothing is read
let err = null;
try { type(part, show(part).replace('depth 25', 'depth banana(')); } catch (e) { err = e; }
ok(err?.errors?.[0]?.line > 0, 'a mistake is reported with its line', err?.message);

// diff and caret
const a = 'one\ntwo\nthree\nfour', b = 'zero\none\ntwo\nTHREE\nfour';
ok(JSON.stringify(CV.changedLines(a, b)) === '[1,4]', 'changed lines', CV.changedLines(a, b));
ok(b.slice(CV.mapOffset(a, b, a.indexOf('four') + 2)).startsWith('ur'), 'the caret stays on its line and column');
ok(CV.diffLines(a, a).length === 0, 'no change, no runs');

console.log(`code view: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
