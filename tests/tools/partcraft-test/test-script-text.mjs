#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-script-text.mjs — 0.16 MW.1098: sketch text and linked patterns in a part script. A text is a `text` line with its letters'
 * outlines in `#@loops` data lines; a pattern is a `pattern` line. part → script → part gives the same part; a script from before
 * (with the two old comments) reads as before; words changed by hand leave the letters stale (the app makes them again); a changed
 * count is refused with a plain line, a changed step is applied; every refusal carries its line number.
 *   node tools/partcraft-test/test-script-text.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const SC = await import(DEV + 'script.js'), P = await import(DEV + 'part.js'), ST = await import(DEV + 'script-text.js'), CV = await import(DEV + 'code-view-text.js');

const SQUARE = [0, 0, 4, 0, 4, 6, 0, 6];
const BODY = `pcscript 1
part "Name plate"
sketch Plate
  on top
  point p1 0, 0
  point p2 10, 0
  line l1 p1 p2
  point p3 20, 0
  point p4 30, 0
  line l2 p3 p4
  point p5 40, 0
  point p6 50, 0
  line l3 p5 p6
  point c1 0, 40
  point c2 5, 40
  point c3 -5, 40
  point k1 0, -20
  point k2 20, -20
  line path1 k1 k2
  point q1 3, -30
  point q2 8, -30
  point q3 13, -30
  TEXT
  pattern n1 linear 3 20, 0 of l1 p1 p2 -> l2 p3 p4 | l3 p5 p6
  pattern n2 circular 3 O 180 of c1 -> c2 | c3
  pattern n3 curve 3 path1 of q1 -> q2 | q3 [at 0.25; spacing 4; align]
`;
const TEXT = '  text t1 "FRONT" sans 10 5, 20 [angle 15; align center; bold; kern; tracking 5; stencil 1.5 2 45 3]\n  text t2 "A \\"B\\"\\nC" mono 4 -3.5, 7.25\n  text t3 "own" sans 8 0, 0 [family "My Font"; file f0123456789abcdef "my font; v2.ttf"]';
const build = (body = BODY.replace('  TEXT', TEXT)) => {
  const part = SC.scriptToPart(body).part;
  const sk = part.features[0].sketch;
  for (const r of sk.texts) r.loops = [SQUARE.slice(), [1, 1, 2, 1, 2, 2]];   // the letters (the app makes them from the font)
  return part;
};

// ---- a part with texts and the three kinds of pattern: part → script → part is exact
let part;
try { part = build(); } catch (e) { console.log(e.message); process.exit(1); }
const sk0 = part.features[0].sketch;
ok(sk0.texts.length === 3 && sk0.patterns.length === 3, 'the script reads three texts and three patterns', [sk0.texts?.length, sk0.patterns?.length]);
ok(sk0.texts[0].stencil?.height === 3 && sk0.texts[0].align === 'center' && sk0.texts[0].tracking === 5 && sk0.texts[0].angle === 15, 'text settings are read', sk0.texts[0]);
ok(sk0.texts[1].text === 'A "B"\nC', 'words with quotes and a line break', sk0.texts[1].text);
ok(sk0.texts[2].file === "f0123456789abcdef" && sk0.texts[2].fileName === 'my font; v2.ttf' && sk0.texts[2].family === 'My Font', 'a font file name with a semicolon', sk0.texts[2]);
for (const exact of [false, true]) {
  const s = SC.partToScript(part, { exact }).text;
  ok(/^  text t1 "FRONT" sans 10 5, 20 \[/m.test(s) && /^  pattern n1 linear 3 20, 0 of l1 p1 p2 -> l2 p3 p4 \| l3 p5 p6$/m.test(s), 'text and pattern lines are written', s.split('\n').filter((l) => /text|pattern/.test(l)));
  ok(!/text is not written|linked patterns are not written/.test(s), 'the two old comments are gone');
  ok(/^  #@loops t1 [0-9a-f]{8} 0 0 4 0 4 6 0 6$/m.test(s) && /^  #@loops t1 \+ 1 1 2 1 2 2$/m.test(s), 'the outlines are data lines after the text');
  const back = SC.scriptToPart(s).part;
  ok(JSON.stringify(P.toJSON(back)) === JSON.stringify(P.toJSON(part)), `part → script → part is the same part (exact: ${exact})`);
  ok(SC.partToScript(back, { exact }).text === s, 'and the script of the result is the same text');
}

// ---- long outlines are cut into short lines
const big = build();
big.features[0].sketch.texts[0].loops = [Array.from({ length: 2000 }, (_, i) => Math.round(Math.sin(i) * 1e4) / 1e4)];
const bs = SC.partToScript(big, { exact: true }).text;
ok(Math.max(...bs.split('\n').map((l) => l.length)) < 4000 && bs.split('\n').filter((l) => /#@loops t1/.test(l)).length === Math.ceil(2000 / ST.CHUNK), 'an outline is cut into lines of bounded length');
ok(JSON.stringify(SC.scriptToPart(bs).part.features[0].sketch.texts[0].loops) === JSON.stringify(big.features[0].sketch.texts[0].loops), 'and joined again exactly');

// ---- changed words: the letters are stale; position only: they stay
const s1 = SC.partToScript(part).text;
const edited = SC.scriptToPart(s1.replace('"FRONT"', '"BACK"')).part;
ok(ST.staleTexts(edited).length === 1 && ST.staleTexts(edited)[0].rec.text === 'BACK', 'FRONT changed to BACK: the letters are marked stale', ST.staleTexts(edited).map((x) => x.rec.id));
const moved = SC.scriptToPart(s1.replace('sans 10 5, 20', 'sans 10 9, 21')).part.features[0].sketch.texts[0];
ok(moved.loops.length === 2 && moved.x === 9 && moved.y === 21, 'moving the text keeps its letters');
const sized = SC.scriptToPart(s1.replace('sans 10 5, 20', 'sans 12 5, 20')).part;
ok(ST.staleTexts(sized).length === 1, 'a new size makes the letters again');
const noData = SC.scriptToPart(s1.split('\n').filter((l) => !/#@loops/.test(l)).join('\n')).part;
ok(ST.staleTexts(noData).length === 3, 'a text with no data lines is stale: a hand-written script gets its letters made on open');
const baked = SC.scriptToPart(s1.replace('"FRONT"', '"BACK"')).part;
await ST.bakeStale(baked, { resolveText: async () => ({ font: 1 }), bake: (rec) => { rec.loops = [SQUARE.slice()]; } });
ok(ST.staleTexts(baked).length === 0 && SC.scriptToPart(SC.partToScript(baked).text).part.features[0].sketch.texts[0].text === 'BACK', 'bakeStale sets the letters; they are then written and read as they are');

// ---- patterns: count refused with a line, step applied
let err = null;
try { SC.scriptToPart(s1.replace('linear 3 20, 0', 'linear 5 20, 0')); } catch (e) { err = e; }
const pl = s1.split('\n').findIndex((l) => /pattern n1/.test(l)) + 1;
ok(err?.errors?.[0]?.line === pl && /pattern's own dialog/.test(err.message), 'a changed count is refused with the line and where to change it', err?.message);
const stepped = SC.scriptToPart(s1.replace('linear 3 20, 0', 'linear 3 25, 0')).part.features[0].sketch.patterns[0];
ok(stepped.step[0] === 25 && stepped.count === 3, 'a changed step is applied', stepped);
err = null;
try { SC.scriptToPart(s1.replace('of l1 p1 p2 ->', 'of l1 p1 zz ->')); } catch (e) { err = e; }
ok(err?.errors?.[0]?.line === pl, 'a pattern naming something that is not there is refused with its line', err?.message);
err = null;
try { SC.scriptToPart(s1.replace('sans 10 5, 20', 'comic 10 5, 20')); } catch (e) { err = e; }
ok(err?.errors?.[0]?.line === s1.split('\n').findIndex((l) => /text t1/.test(l)) + 1, 'a font that is not there is refused with its line', err?.message);
err = null;
try { SC.scriptToPart(s1.replace('text t2', 'text t1')); } catch (e) { err = e; }
ok(!!err && /t1/.test(err.message), 'two texts with one name are refused', err?.message);

// ---- the ids of a text and a pattern are claimed: the next new item gets a fresh one
ok(sk0.seq > 3, 'the sketch counter is past the text and pattern ids', sk0.seq);

// ---- a script from before (two comments, no such lines) reads as before
const old = BODY.replace('  TEXT\n', '  # text is not written here: a script keeps the geometry only\n').replace(/  pattern n2.*\n  pattern n3.*\n/, '').replace(/  pattern n1.*\n/, '  # linked patterns are not written here: their copies are listed as plain geometry\n');
const o = SC.scriptToPart(old).part.features[0].sketch;
ok(!o.texts && !o.patterns && o.entities.length >= 15, 'a script with the old comments opens with its geometry only');

// ---- the Code view: letters hidden, put back on apply, notes stay by their lines
const canon = SC.partToScript(part, { comment: false }).text;
const shown = CV.compose(canon, part);
ok(!/#@loops/.test(shown) && /^  text t1 "FRONT"/m.test(shown), 'the editor shows the text and pattern lines and not the letters data');
const typed = shown.replace('"FRONT"', '"BACK"').replace('lines', 'lines');
const full = CV.withLoops(typed, canon);
ok(/#@loops t2 /.test(full.text) && /#@loops t1 /.test(full.text), 'apply puts the data back');
const lineOf = (txt, re) => txt.split('\n').findIndex((l) => re.test(l)) + 1;
ok(full.back(lineOf(full.text, /pattern n1/)) === lineOf(typed, /pattern n1/), 'error lines are mapped back to what the person sees');
const re = SC.scriptToPart(full.text).part;
ok(ST.staleTexts(re).length === 1 && re.features[0].sketch.texts[1].loops.length === 2, 'only the changed text is stale');
const noted = shown.replace(/^(  text t1 .*)$/m, '  # the main word\n$1   # keep');
const live = JSON.parse(JSON.stringify(part));
const after = SC.scriptToPart(CV.withLoops(noted, canon).text).part, before = SC.scriptToPart(canon).part;
const merged = CV.mergeText(live, before, after);
CV.takeNotes(noted, SC.partToScript(after, { comment: false }).text, merged);
ok(CV.compose(canon, merged).includes('  # the main word\n  text t1 "FRONT"') && /text t1 .*# keep/.test(CV.compose(canon, merged)), 'a note stays by its text line');
const edited2 = CV.compose(canon.replace('"FRONT"', '"BACK"'), merged);
ok(/# the main word\n  text t1 "BACK"/.test(edited2), 'and by its line when the words change (the key is the id)');
ok(CV.statements('part "x"\n  resolution 64\n  # text is not written here: old\n  # linked patterns are not written here: old\n').list[0].rows.every((r) => !r.before.length) && !CV.statements('part "x"\n  # text is not written here: old\n').tail.length, 'the two old generated comments are never taken for a note');

console.log(`script text: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
