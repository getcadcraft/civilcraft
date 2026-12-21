#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-param-words.mjs — MW.1149: word and choice parameters (params.js kind 'word' | 'choice', links to sketch text through
 * params-part.js textTargets), in Node with real glyph outlines and no page.
 *   node tools/partcraft-test/test-param-words.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const R = await import(DEV + 'params.js');
const PP = await import(DEV + 'params-part.js');
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const TF = await import(DEV + 'text-font.js');
const TX = await import(DEV + 'sketch-text.js');
const CF = await import(DEV + 'configs.js');
const SC = await import(DEV + 'script.js');
const ST = await import(DEV + 'script-text.js');

let n = 0;
const pending = [];
const test = (name, fn) => { try { const r = fn(); if (r && r.then) { pending.push(r.then(() => { n++; console.log('  ok   ' + name); }, (e) => { console.log('  FAIL ' + name + '\n       ' + (e.message || e)); process.exitCode = 1; })); return; } n++; console.log('  ok   ' + name); } catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.message || e)); process.exitCode = 1; } };

const fonts = {};
const fontPath = (family, bold, italic) => path.join(REPO, 'public_html', TF.BUNDLED[family].base, TF.fontFile(family, bold, italic));
const font = (family = 'sans', bold = false, italic = false) => (fonts[`${family}${bold}${italic}`] ||= TF.parseFont(fs.readFileSync(fontPath(family, bold, italic)), { overlaps: TF.BUNDLED[family].base !== TF.FONT_BASE }));
PP.setTextBaker((rec) => { rec.loops = TF.layoutText(font(rec.font, !!rec.bold, !!rec.italic), rec); return rec.loops.length ? null : 'no letters'; });

function textPart() {
  const part = P.newPart('Plate');
  const sk = S.newSketch();
  const rec = TF.addText(sk, { text: 'ACME', font: 'sans', size: 10 }, font('sans'));
  const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  return { part, f, rec };
}
const keyText = (f, rec) => `${f.id}.${rec.id}.text`, keyFont = (f, rec) => `${f.id}.${rec.id}.font`;
const freshParams = (part) => { part.params = R.emptyParams(); return part.params; };

test('a word and a choice are written only with their kind; a number parameter file stays byte for byte', () => {
  const plain = { vars: [{ name: 'w', expr: '40' }, { name: 'h', expr: 'w / 2', note: 'half' }], links: [] };
  assert.equal(JSON.stringify(R.readParams(JSON.parse(JSON.stringify(plain)))), JSON.stringify(plain));
  const p = R.emptyParams();
  assert.ok(R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' }).ok);
  assert.ok(R.setTextVar(p, 'face', { kind: 'choice', text: 'sans', choices: ['sans', 'serif', 'mono'] }).ok);
  assert.deepEqual(p.vars[0], { name: 'label', expr: '0', kind: 'word', text: 'ACME' });
  assert.deepEqual(R.readParams(JSON.parse(JSON.stringify(p))), p);
});
test('the refusals each say why', () => {
  const p = R.emptyParams();
  assert.match(R.setTextVar(p, 'a', { kind: 'word', text: 'x'.repeat(201) }).error, /200/);
  assert.match(R.setTextVar(p, 'a', { kind: 'choice', text: 'a', choices: [] }).error, /at least one/);
  assert.match(R.setTextVar(p, 'a', { kind: 'choice', text: 'a', choices: Array.from({ length: 51 }, (_, i) => 'c' + i) }).error, /50/);
  assert.match(R.setTextVar(p, 'a', { kind: 'choice', text: 'z', choices: ['a', 'b'] }).error, /not one of the choices/);
  assert.match(R.setTextVar(p, 'a', { kind: 'choice', text: 'a', choices: ['a', 'a'] }).error, /twice/);
  assert.equal(p.vars.length, 0);
  assert.ok(R.setTextVar(p, 'w', { kind: 'word', text: 'ok' }).ok);
  assert.match(R.setTextValue(p, 'w', 'y'.repeat(300)).error, /200/);
  assert.deepEqual(R.setTextVar(p, 'c', { kind: 'choice', text: 'a', choices: ['a', 'b'] }), { ok: true });
  assert.match(R.setTextValue(p, 'c', 'q').error, /not one of the choices/);
  assert.throws(() => R.readParams({ vars: [{ name: 'c', expr: '0', kind: 'choice', text: 'z', choices: ['a'] }], links: [] }), /choices/);
  assert.throws(() => R.readParams({ vars: [{ name: 'c', expr: '0', kind: 'word', text: 5 }], links: [] }), /not valid/);
});
test('a formula that names a word is refused in words, never "unknown name"', () => {
  const p = R.emptyParams();
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  R.setVar(p, 'n', '3');
  const r = R.setVar(p, 'm', 'label * 2');
  assert.match(r.error, /label is a word, not a number/);
  assert.equal(R.varByName(p, 'm'), null);
  assert.match(R.setVar(p, 'label', '5').error, /word, not a number/);
  p.vars.push({ name: 'x', expr: 'label + 1' });   // a file written by hand
  const ev = R.evaluateVars(p);
  assert.match(ev.errors.get('x'), /label is a word/);
  assert.equal(ev.values.has('label'), false);
  assert.equal(ev.texts.get('label'), 'ACME');
  assert.equal(R.isDriving(R.varByName(p, 'label')), false);
});
test('the kind cannot change while something depends on it; a used word cannot go', () => {
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  assert.ok(R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'label').ok);
  assert.match(R.removeVar(p, 'label').error, /used by/);
  assert.match(R.setTextVar(p, 'label', { kind: 'choice', text: 'ACME', choices: ['ACME'] }).error, /cannot change/);
  assert.match(R.setNumberKind(p, 'label').error, /cannot change/);
});
test('a word drives the sketch text: one key changed, the letters made again, set back gives ACME', () => {
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  assert.ok(R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'label').ok);
  const before = JSON.stringify(rec.loops);
  let r = PP.applyPartParams(part);
  assert.ok(r.ok && r.changed.length === 0, 'already ACME: nothing changes');
  R.setTextValue(p, 'label', 'BOLT 7');
  r = PP.applyPartParams(part);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(r.changed, [keyText(f, rec)]);
  assert.equal(rec.text, 'BOLT 7');
  assert.notEqual(JSON.stringify(rec.loops), before);
  const wide = TX.textBox(rec);
  assert.ok(wide.x1 > 20, 'six letters are wider than four');
  R.setTextValue(p, 'label', 'ACME');
  PP.applyPartParams(part);
  assert.equal(JSON.stringify(rec.loops), before);
});
test('a choice drives the font; a choice that is no font is refused when the link is made, naming the fonts', () => {
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'face', { kind: 'choice', text: 'sans', choices: ['sans', 'serif', 'mono'] });
  assert.ok(R.setTextLink(p, PP.partAdapter, part, keyFont(f, rec), 'face').ok);
  R.setTextValue(p, 'face', 'mono');
  const r = PP.applyPartParams(part);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.equal(rec.font, 'mono');
  assert.ok(rec.loops.length);
  R.setTextVar(p, 'caps', { kind: 'choice', text: 'Serif', choices: ['Sans', 'Serif', 'Mono'] });
  assert.ok(R.setTextLink(p, PP.partAdapter, part, keyFont(f, rec), 'caps').ok, 'Sans, Serif, Mono are the fonts of the app');
  R.setTextValue(p, 'caps', 'Serif');
  assert.ok(PP.applyPartParams(part).ok);
  assert.equal(rec.font, 'serif');
  R.removeTextLink(p, keyFont(f, rec));
  R.setTextLink(p, PP.partAdapter, part, keyFont(f, rec), 'face');
  R.setTextVar(p, 'odd', { kind: 'choice', text: 'Comic', choices: ['Comic', 'sans'] });
  const bad = R.setTextLink(p, PP.partAdapter, part, keyFont(f, rec), 'odd');
  assert.match(bad.error, /Comic is not a font of the app/);
  assert.match(bad.error, /sans, serif, mono/);
  R.setTextVar(p, 'w', { kind: 'word', text: 'x' });
  assert.match(R.setTextLink(p, PP.partAdapter, part, keyFont(f, rec), 'w').error, /needs a choice/);
  assert.ok(R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'face').ok, 'a choice may also give the words');
});
test('a bake that fails is an error on that link, the text stays as it was, nothing throws', () => {
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'label');
  R.setTextValue(p, 'label', '   ');
  const r = PP.applyPartParams(part);
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /could not be made/);
  assert.equal(rec.text, 'ACME');
});
test('save and open: file, part script and the links read back the same', () => {
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'BOLT 7', note: 'what it says' });
  R.setTextVar(p, 'face', { kind: 'choice', text: 'serif', choices: ['sans', 'serif', 'mono'] });
  R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'label');
  R.setTextLink(p, PP.partAdapter, part, keyFont(f, rec), 'face');
  PP.applyPartParams(part);
  const back = P.readPart(JSON.parse(P.toJSON(part)));
  assert.deepEqual(back.params.vars, part.params.vars);
  assert.deepEqual(back.params.wlinks, part.params.wlinks);
  assert.equal(JSON.stringify(JSON.parse(P.toJSON(back)).params), JSON.stringify(JSON.parse(P.toJSON(part)).params));
  const text = SC.partToScript(part).text;
  assert.match(text, /#@word label \{"kind":"word","text":"BOLT 7"\}/);
  assert.match(text, /#@word face \{"kind":"choice","text":"serif","choices":\["sans","serif","mono"\]\}/);
  assert.match(text, /#@textlink \S+\.text label/);
  assert.match(text, /#@textlink \S+\.font face/);
  assert.match(text, /param label = 0/);
  const again = SC.scriptToPart(text).part;
  assert.deepEqual(again.params.vars.map((v) => ({ ...v, from: undefined })), part.params.vars.map((v) => ({ ...v, from: undefined })));
  assert.deepEqual(again.params.wlinks, part.params.wlinks);
  assert.equal(SC.partToScript(again).text, text);
});
test('an older reader meets a number 0 and the text as last baked: the file reads as plain numbers', () => {
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  const j = JSON.parse(P.toJSON(part));
  for (const v of j.params.vars) { delete v.kind; delete v.text; delete v.choices; }   // what a reader that does not know the keys keeps
  delete j.params.wlinks;
  const old = P.readPart(j);
  assert.equal(old.params.vars[0].expr, '0');
  assert.equal(old.features[0].sketch.texts[0].text, 'ACME');
});
test('the RELEASED PartCraft (current/) opens a part with words, choices and links as plain 0 and keeps the text as baked', async () => {
  const CUR = path.join(REPO, 'public_html/assets/apps/partcraft/current/');
  if (!fs.existsSync(CUR + 'part.js')) return;
  const OP = await import(CUR + 'part.js');
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  R.setTextVar(p, 'face', { kind: 'choice', text: 'sans', choices: ['sans', 'serif'] });
  R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'label');
  const old = OP.readPart(P.toJSON(part));
  assert.deepEqual(old.params.vars.map((v) => [v.name, v.expr]), [['label', '0'], ['face', '0']]);
  assert.equal(old.features[0].sketch.texts[0].text, 'ACME');
});
test('configurations hold their own words and choices', () => {
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  R.setTextVar(p, 'face', { kind: 'choice', text: 'sans', choices: ['sans', 'serif'] });
  R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'label');
  R.setTextLink(p, PP.partAdapter, part, keyFont(f, rec), 'face');
  let cfg = CF.saveRow(null, CF.rowFromCurrent(p, 'Small'));
  assert.deepEqual(cfg.rows[0].texts, { label: 'ACME', face: 'sans' });
  R.setTextValue(p, 'label', 'BOLT 7'); R.setTextValue(p, 'face', 'serif');
  cfg = CF.saveRow(cfg, CF.rowFromCurrent(p, 'Big'));
  CF.applyRow(p, cfg.rows[0]);
  PP.applyPartParams(part);
  assert.equal(rec.text, 'ACME'); assert.equal(rec.font, 'sans');
  assert.ok(CF.rowMatches(p, cfg.rows[0]) && !CF.rowMatches(p, cfg.rows[1]));
  CF.applyRow(p, cfg.rows[1]);
  PP.applyPartParams(part);
  assert.equal(rec.text, 'BOLT 7'); assert.equal(rec.font, 'serif');
  part.configs = cfg;
  const back = P.readPart(JSON.parse(P.toJSON(part)));
  assert.deepEqual(back.configs.rows.map((r) => r.texts), cfg.rows.map((r) => r.texts));
  assert.throws(() => CF.readConfigs({ rows: [{ name: 'x', values: {}, texts: { face: 'nope' } }], active: null }, p), /not one of the choices/);
  const noText = CF.rowFromCurrent({ vars: [{ name: 'a', expr: '1' }], links: [] }, 'r');
  assert.equal('texts' in noText, false);
});
test('a text deleted with its sketch takes its link along', () => {
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'label');
  assert.deepEqual(R.pruneLinks(p, PP.partAdapter, part), []);
  delete f.sketch.texts;
  assert.deepEqual(R.pruneLinks(p, PP.partAdapter, part), [keyText(f, rec)]);
  assert.equal(p.wlinks, undefined);
});
test('the assistant sets a word as a word and refuses a number formula for it', async () => {
  const A = await import(DEV + 'agents.js');
  const { part, f, rec } = textPart();
  const p = freshParams(part);
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  R.setTextLink(p, PP.partAdapter, part, keyText(f, rec), 'label');
  const r = A.setParameter(part, 'label', 'HELLO');
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(rec.text, 'HELLO');
  assert.match(A.setParameter(part, 'label', 'x'.repeat(300)).error, /200/);
});
test('search finds a word by its value and a choice by its current choice (params-find)', async () => {
  const F = await import(DEV + 'params-find.js');
  const p = R.emptyParams();
  R.setTextVar(p, 'label', { kind: 'word', text: 'ACME' });
  R.setTextVar(p, 'face', { kind: 'choice', text: 'serif', choices: ['sans', 'serif'] });
  const hit = (q) => p.vars.filter((v) => F.matchVar(v, '', F.findWords(q))).map((v) => v.name);
  assert.deepEqual(hit('acme'), ['label']);
  assert.deepEqual(hit('serif'), ['face']);
  assert.deepEqual(hit('0'), [], 'the harmless 0 under a word is not searched');
});
await Promise.all(pending);
console.log(`\n${n} passed`);
