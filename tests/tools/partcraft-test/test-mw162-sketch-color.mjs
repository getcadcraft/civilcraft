#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw162-sketch-color.mjs — a color of its own for a sketch (0.14 MW.162): kept in the part file, a bad value dropped (the part
 * opens), nothing written when absent, no new file version, several selected sketches together, one undo step, the script text keeps
 * it, and the eight colors offered read on a light and a dark ground. No geometry kernel. (A file of its own rather than a block in
 * test-design-features.mjs, which loads the exact kernel.)
 *   node tools/partcraft-test/test-mw162-sketch-color.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
await import('./fixtures.mjs');   // the English words
const [P, S, C, SC] = await Promise.all(['part.js', 'sketch.js', 'sketch-color.js', 'script.js'].map((f) => import(DEV + f)));
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const part = P.newPart('Plate');
const draw = (fn) => { const sk = S.newSketch(); fn(sk); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); };
const a = draw((sk) => S.addRect(sk, [0, 0], [40, 20]));
const b = draw((sk) => S.addCircle(sk, [10, 10], 3));
const plain = P.toJSON(P.readPart(P.toJSON(part)));
const read = () => P.readPart(plain);

ok(!plain.includes('"color"'), 'a part with no colored sketch writes no color');
ok(P.toJSON(read()) === plain, 'and saves the same text as before');

const one = read();
ok(C.setColor(one.features, [a.id], '#2F7FE0', true) === 1 && P.toJSON(one) === plain, 'a dry run counts and changes nothing');
ok(C.setColor(one.features, [a.id], '#2F7FE0') === 1 && one.features[0].color === '#2f7fe0', 'the color is kept in lower case');
ok(C.setColor(one.features, [a.id], '#2f7fe0') === 0, 'the same color again is no change (no undo step)');
const text = P.toJSON(one);
ok(JSON.parse(text).version === JSON.parse(plain).version, 'no new file version');
const back = P.readPart(text);
ok(back.features[0].color === '#2f7fe0' && !('color' in back.features[1]), 'open again: the first keeps its color, the second has none');
ok(P.toJSON(back) === text, 'a round trip writes the same text');
ok(C.setColor(back.features, [a.id], null) === 1 && P.toJSON(back) === plain, 'Usual color takes the key away: the text is as before');

for (const bad of ['red', '#12345', '#1234567', '#gggggg', 'url(x)', '#fff', 7, null, { r: 1 }, ['#000000']]) {
  const j = JSON.parse(plain); j.features[0].color = bad;
  let opened = null;
  try { opened = P.readPart(JSON.stringify(j)); } catch (e) { opened = null; }
  ok(opened && !('color' in opened.features[0]), 'a bad color is dropped and the part opens: ' + JSON.stringify(bad));
}
ok(C.setColor(one.features, [a.id], 'blue') === 0 && one.features[0].color === '#2f7fe0', 'a bad color is not set');

const feats = [...one.features, { id: 'f9', type: 'extrude', sketch: a.id }];
ok(C.colorTargets(feats, a.id, [a.id, b.id, 'f9']).join() === [a.id, b.id].join(), 'several selected sketches take it together; other steps do not');
ok(C.colorTargets(feats, b.id, [a.id, 'f9']).join() === b.id, 'a sketch outside the selection is colored alone');
ok(C.colorTargets(feats, 'f9', []).length === 0, 'a step that is no sketch has no targets');

const hist = new P.History(), live = read();
hist.push(live, 'Sketch color'); C.setColor(live.features, [a.id, b.id], '#d93a3a');
const un = hist.undo(live);
ok(un.part.features.every((f) => !f.color), 'undo takes the color of both away in one step');
const re = hist.redo(un.part);
ok(re.part.features.every((f) => f.color === '#d93a3a'), 'redo gives it back');

const script = SC.partToScript(one, {});
const scriptText = typeof script === 'string' ? script : script.text;
ok(/^ {2}color 2f7fe0$/m.test(scriptText), 'the script text of the part says the color');
const fromScript = SC.scriptToPart(scriptText).part;
ok(fromScript.features[0].color === '#2f7fe0' && !fromScript.features[1].color, 'and reading the script keeps it');

// WCAG relative luminance: 3:1 is what a line needs to be seen against its ground
const lum = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
ok(C.SWATCHES.length === 8 && new Set(C.SWATCHES.map(([, c]) => c)).size === 8, 'eight different colors');
for (const [name, c] of C.SWATCHES) ok(contrast(c, '#ffffff') >= 3 && contrast(c, '#15191f') >= 3, `${name} ${c} reads on light (${contrast(c, '#ffffff').toFixed(2)}) and dark (${contrast(c, '#15191f').toFixed(2)})`);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
