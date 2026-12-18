#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-script-grammar.mjs — 0.14 MW.135: the grammar file and the JSON Schema of the part script (script-grammar.js).
 * The drift test (every kind the reader takes is in the grammar), the help's and the examples' scripts and the
 * writer's output of test parts accepted by our own matcher (gbnf-match.mjs), the refusals, one accepted-but-wrong
 * script, schema answer → script → part, and the command line writing the same bytes as the app's module.
 *   node tools/partcraft-test/test-script-grammar.mjs [--verbose]     (or runScriptGrammarTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compile } from './gbnf-match.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

/** A checker for the part of JSON Schema the file uses. → [] when valid, else the first few reasons. */
export function validate(schema, value, root = schema, at = '$') {
  if (schema.$ref) return validate(root.$defs[schema.$ref.replace('#/$defs/', '')], value, root, at);
  const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  const isType = (t) => typeOf(value) === t || (t === 'number' && typeOf(value) === 'integer');
  if (schema.anyOf) return schema.anyOf.some((s) => !validate(s, value, root, at).length) ? [] : [`${at}: matches none of the choices`];
  if (schema.type && ![].concat(schema.type).some(isType)) return [`${at}: not ${schema.type}`];
  if ('const' in schema && value !== schema.const) return [`${at}: not ${schema.const}`];
  if (schema.enum && !schema.enum.includes(value)) return [`${at}: not in the list`];
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern, 'u').test(value)) return [`${at}: pattern`];
  if (schema.minimum !== undefined && value < schema.minimum) return [`${at}: below minimum`];
  if (schema.maximum !== undefined && value > schema.maximum) return [`${at}: above maximum`];
  const out = [];
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${at}: too few`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${at}: too many`);
    if (schema.items) value.forEach((v, i) => out.push(...validate(schema.items, v, root, `${at}[${i}]`)));
  } else if (value && typeof value === 'object') {
    for (const k of schema.required || []) if (!(k in value)) out.push(`${at}: ${k} missing`);
    for (const [k, v] of Object.entries(value)) {
      if (schema.propertyNames && !new RegExp(schema.propertyNames.pattern, 'u').test(k)) out.push(`${at}: name ${k}`);
      if (schema.properties && Object.hasOwn(schema.properties, k)) out.push(...validate(schema.properties[k], v, root, `${at}.${k}`));
      else if (schema.additionalProperties === false) out.push(`${at}: ${k} not allowed`);
      else if (schema.additionalProperties) out.push(...validate(schema.additionalProperties, v, root, `${at}.${k}`));
    }
  }
  return out.slice(0, 5);
}

/** A schema-held answer, as a model would give it (also used by the browser check). */
export const ANSWER = {
  statements: [
    { kind: 'part', name: 'Plate from an answer', settings: { resolution: 48 } },
    { kind: 'param', name: 'width', settings: { value: 80, note: 'Plate width # with "marks"' } },
    { kind: 'param', name: 'thick', settings: { value: 'width / 10' } },
    {
      kind: 'sketch', name: 'Base outline', settings: {
        on: 'top',
        geometry: [
          { type: 'line', id: 'l1', p1: 'a', p2: 'b' }, { type: 'line', id: 'l2', p1: 'b', p2: 'c' }, { type: 'line', id: 'l3', p1: 'c', p2: 'd' }, { type: 'line', id: 'l4', p1: 'd', p2: 'a' },
          { type: 'point', id: 'a', x: 0, y: 0 }, { type: 'point', id: 'b', x: 80, y: 0 }, { type: 'point', id: 'c', x: 80, y: 40 }, { type: 'point', id: 'd', x: 0, y: 40 },
        ],
        relations: [
          { type: 'coincident', refs: ['a', 'O'] }, { type: 'horizontal', refs: ['l1'] }, { type: 'horizontal', refs: ['l3'] }, { type: 'vertical', refs: ['l2'] }, { type: 'vertical', refs: ['l4'] },
          { type: 'distance', refs: ['l1'], expr: 'width' }, { type: 'distance', refs: ['l2'], value: 40 },
        ],
      },
    },
    { kind: 'extrude', name: 'Plate', settings: { sketch: 'Base outline', depth: { expr: 'thick' } } },
    { kind: 'sketch', name: 'Centres', settings: { on: 'face Plate end', geometry: [{ type: 'point', id: 'h1', x: 10, y: 10 }] } },
    { kind: 'hole', name: 'Bolt', settings: { sketch: 'Centres', d: 6.5, through: true } },
    { kind: 'lpattern', name: 'Row', settings: { seeds: ['Bolt'], dir: 'x', count: 3, spacing: { expr: '(width - 20) / 2' } } },
    { kind: 'expect', name: 'size x', settings: { op: '<=', value: 'width + 1' } },
    { kind: 'rollback', name: 'end' },
  ],
};

/** A standoff: a ring on the top plane, extruded. */
export const COMPONENTS = `pcscript 1
component Standoff(height = 10 in 2..80, bore = 4, lid = no)
sketch Ring
  on top
  point c 0, 0
  circle outer c 5
  circle inner c bore / 2
extrude Body
  sketch Ring
  depth = height
sketch Cap
  on face Body end
  point c 0, 0
  circle top c 5
extrude Lid
  sketch Cap
  depth 1
  buildWhen "lid"
end
use Standoff(height = 8) at (0, 0, 0)
use Standoff(height = 8) at (20, 0, 0)
use Standoff(height = 16) at (40, 0, 0)
use Standoff(height = 16, lid = yes) at (60, 0, 0) turned (0, 0, 90)
`;
export const NESTED = `pcscript 1
param gap = 30
component Post(height = 12)
sketch S
  on top
  point c 0, 0
  circle r c 3
extrude E
  sketch S
  depth = height
end
component Pair(spread = 20, height = 6)
use Post(height = height) at (0, 0, 0)
use Post(height = height * 2) at (spread, 0, 0)
end
use Pair(spread = gap) at (0, 0, 25)
`;

export function componentChecks({ ok, SC, P, gbnf }) {
  const same = (a, b) => JSON.stringify(a, (k, v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 + 0 : v)) === JSON.stringify(b, (k, v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 + 0 : v));
  const bad = (text, re, what, opts) => { let m = ''; try { SC.scriptToPart(text, opts); } catch (e) { m = e.message; } ok(re.test(m), `${what}: ${m.slice(0, 90)}`); };
  const grammar = compile(gbnf);
  const acc = (t) => { const r = grammar.accepts ? grammar.accepts(t) : grammar.match(t); return r === true || !!r?.ok; };
  ok(acc(COMPONENTS) && acc(NESTED), 'the grammar takes component definitions and uses');
  const a = SC.scriptToPart(COMPONENTS).part;
  ok(a.folders.length === 4 && a.features.length === 16 && a.folders.every((f) => f.use && !f.open), 'four uses: four folded steps of the history');
  ok(a.folders.map((f) => f.name).join() === 'Standoff1,Standoff2,Standoff3,Standoff4' && a.features.every((f) => /^Standoff\d\./.test(f.name)), 'inner steps carry the instance name');
  ok(a.features.filter((f) => f.type === 'extrude' && f.name.endsWith('.Body')).map((f) => f.depth).join() === '8,8,16,16', 'two heights');
  ok(a.features.filter((f) => f.name.endsWith('.Lid')).map((f) => !!f.suppressed).join() === 'true,true,true,false', 'a yes/no input switches a step');
  const before = JSON.stringify(a.features.filter((f) => !a.folders[1].use.ids.includes(f.id)));
  SC.setComponentInstance(a, a.folders[1].id, { args: { height: '30' } });
  ok(a.features[5].depth === 30 && before === JSON.stringify(a.features.filter((f) => !a.folders[1].use.ids.includes(f.id))) && a.features.map((f) => f.id).join() === Array.from({ length: 16 }, (_, i) => 'f' + (i + 1)).join(), 'one instance edited: that one changes, ids stay');
  let threw = '';
  try { SC.setComponentInstance(a, a.folders[1].id, { args: { height: '300' } }); } catch (e) { threw = e.message; }
  ok(/300/.test(threw) && a.features[5].depth === 30, 'a value outside its range is refused and nothing changes');
  const text = SC.partToScript(a).text;
  ok(/^component Standoff\(/m.test(text) && (text.match(/^use Standoff\(/gm) || []).length === 4 && !/^extrude/m.test(text.slice(text.lastIndexOf('\nend\n'))), 'to script: the component and its four uses');
  const b = SC.scriptToPart(text).part;
  ok(same(a.features, b.features) && same(a.folders, b.folders), 'to script rebuilds the same part');
  const saved = P.readPart(JSON.stringify(a));
  ok(same(saved.features, a.features) && same(saved.folders, a.folders) && saved.components.length === 1, 'saved and opened again: components and instances kept');
  const n = SC.scriptToPart(NESTED).part;
  ok(n.folders.length === 1 && n.features.length === 4 && n.features[1].name === 'Pair1.Post1.E' && n.features[3].depth === 12, 'a component that uses another');
  ok(same(n.features[2].plane, { kind: 'fixed', o: [0, 0, 0], n: [0, 1, 0] }) && same(n.features[2].sketch.entities.find((e) => e.id === 'c'), { id: 'c', type: 'point', x: 30, y: -25 }), 'placed: at (30, 0, 25) on the top plane');
  const n2 = SC.scriptToPart(SC.partToScript(P.readPart(JSON.stringify(n))).text).part;
  ok(same(n.features, n2.features) && /use Pair\(spread = gap\) at \(0, 0, 25\)/.test(SC.partToScript(n).text), 'nested: save, reopen, to script rebuilds the same part, the parameter still written');
  n.params.vars[0].expr = '50';
  ok(SC.refreshComponents(n).length === 0 && n.features[2].sketch.entities.find((e) => e.id === 'c').x === 50, 'a parameter change builds the instance again');
  n.features[1].depth = 99;
  const edited = SC.partToScript(n).text;
  ok(!/^use Pair/m.test(edited) && SC.scriptToPart(edited).part.features[1].depth === 99, 'a step changed by hand is written out in full, not lost');
  const lib = NESTED.slice(NESTED.indexOf('component Post'), NESTED.indexOf('component Pair'));
  const viaFile = SC.scriptToPart('import "posts.pcscript"\nuse Post(height = 4)\n', { readFile: () => lib }).part;
  ok(viaFile.features.length === 2 && viaFile.components[0].name === 'Post', 'import takes the components of a file');
  const old = SC.scriptToPart('sketch end\n  point c 0, 0\n  circle r c 3\nextrude use\n  sketch end\n  end mid\n  depth 4\n').part;
  ok(old.features.length === 2 && old.features[1].end === 'mid' && !old.components && !old.folders, 'the words count only at the left edge');
  const CH = 'component Pin(style = round in round|square, r = 3)\nsketch S\n  on top\n  point c 0, 0\n  circle k c r\nextrude E\n  sketch S\n  depth = 4 + style\nsketch T\n  on top\n  point c 20, 0\n  circle k c 1\nextrude Flag\n  sketch T\n  depth 1\n  buildWhen "style_square"\nend\n';
  const ch = SC.scriptToPart(CH + 'use Pin()\nuse Pin(style = square) at (40, 0, 0)\n').part;
  ok(ch.features[1].depth === 4 && ch.features[3].suppressed === true && ch.features[5].depth === 5 && !ch.features[7].suppressed && grammar.match(CH + 'use Pin(style = square)\n').ok, 'a choice input');
  ok(same(SC.scriptToPart(SC.partToScript(ch).text).part.features, ch.features), 'a choice: to script and back');
  bad(CH + 'use Pin(style = star)\n', /round, square/, 'a word that is not a choice');
  bad('use Nothing()\n', /Nothing/, 'an unknown component');
  bad('component A()\nuse A()\nend\nuse A()\n', /uses itself/, 'a component that uses itself');
  bad('component A()\nsketch S\n  on top\n', /not closed/, 'no end');
  bad('end\n', /no component is open/, 'end alone');
  bad(COMPONENTS.replace('height = 8)', 'heigth = 8)'), /heigth/, 'a misspelled input');
  bad('component A(h = 1)\nsketch S\n  on top\n  point c 0, 0\n  circle r c nope\nend\nuse A()\n', /line 5/i, 'an error inside a component names its line');
  bad('import "x.pcscript"\n', /both files/, 'a library without the file');
}

export async function runScriptGrammarTests({ ok, section, log = () => {} }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
  const SC = await import(DEV + 'script.js');
  const P = await import(DEV + 'part.js');
  const S = await import(DEV + 'sketch.js');
  const PP = await import(DEV + 'params-part.js');
  const G = await import(DEV + 'script-grammar.js');
  const { gbnf, schema, version } = G.scriptGrammar();
  const g = compile(gbnf);
  const accepts = (text) => g.match(text).ok;

  section('script grammar: the file, and nothing the reader takes is missing');
  const first = gbnf.split('\n').filter((l) => l && !l.startsWith('#'))[0];
  ok(version === SC.SCRIPT_VERSION && gbnf.startsWith('# ') && first.startsWith('root ::= '), 'the file starts with its comment lines, then root');
  ok(/does NOT check meaning/.test(gbnf), 'the comment lines say what is not checked');
  ok(!g.unused.length, `every rule is reachable from root${g.unused.length ? ': unused ' + g.unused.join(' ') : ''} (${g.rules.size} rules, ${gbnf.length} bytes)`);
  const kinds = SC.statementKinds();
  const missing = (reader, listed) => reader.filter((k) => !listed.includes(k)).join(' ');
  const same = (what, reader, listed, prefix) => {
    const m = missing(reader, listed), extra = missing(listed, reader), noRule = reader.filter((k) => !g.rules.has(prefix(k))).join(' ');
    ok(!m && !extra && !noRule, `${what}: ${reader.length} in the reader, each listed and with its own rule${m ? ' — NOT IN THE GRAMMAR: ' + m : ''}${extra ? ' — not in the reader: ' + extra : ''}${noRule ? ' — no rule: ' + noRule : ''}`);
  };
  same('statements', kinds.top, [...G.GRAMMAR_TOP], (k) => 'st-' + k);
  same('feature types', kinds.features, [...G.GRAMMAR_FEATURES], (k) => 'ft-' + k);
  same('sketch geometry', kinds.entities, [...G.GRAMMAR_ENTITIES], (k) => 'ent-' + k);
  same('sketch words', kinds.sketchWords, [...G.GRAMMAR_SKETCH_WORDS], (k) => 'sk-' + k);
  same('relations and dimensions', kinds.relations, [...G.GRAMMAR_RELATIONS, ...G.GRAMMAR_DIMENSIONS], (k) => 'rel-' + k);
  ok(Object.entries(S.CONSTRAINTS).every(([k, d]) => G.GRAMMAR_DIMENSIONS.includes(k) === !!d.dim), 'dimensions are the relations that take a value');
  ok(kinds.features.every((k) => k === 'sketch' || Object.keys(PP.PARAM_FIELDS[k] || {}).every((f) => gbnf.split('\n').find((l) => l.startsWith(`num-${k} ::= `))?.includes(`"${f}"`))), 'every number setting an equation may drive takes "= expression"');
  const schemaKinds = Object.values(schema.$defs).map((d) => d.properties?.kind?.const).filter(Boolean);
  ok(!missing([...kinds.features, ...kinds.top.filter((k) => !['pcscript', 'component', 'use', 'end'].includes(k))], schemaKinds), `the schema has an object for every statement (${schemaKinds.length})`);
  ok(schema.$schema === 'https://json-schema.org/draft/2020-12/schema', 'the schema says draft 2020-12');

  section('script grammar: components (MW.933)');
  componentChecks({ ok, SC, P, gbnf });

  section('script grammar: scripts that must be accepted');
  const texts = [];
  const help = fs.readFileSync(path.join(DEV, 'help/scripts-and-cli.md'), 'utf8');
  for (const [i, m] of [...help.matchAll(/^```[a-z]*\n([\s\S]*?)^```$/gm)].entries()) if (SC.looksLikeScript(m[1])) texts.push([`help example ${i + 1}`, m[1]]);
  const fromHelp = texts.length;
  const exampleDirs = [path.join(REPO, 'tools/partcraft-cli/examples')];
  for (const d of exampleDirs) for (const f of fs.readdirSync(d)) if (f.endsWith('.pcscript')) texts.push([f, fs.readFileSync(path.join(d, f), 'utf8')]);
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  const parts = [];
  for (const [name, fn] of Object.entries(F)) {
    if (typeof fn !== 'function' || fn.length) continue;
    let r;
    try { r = fn(); } catch { continue; }
    const part = r?.format === P.FORMAT ? r : r?.part?.format === P.FORMAT ? r.part : null;
    if (part) parts.push([name, part]);
  }
  for (const text of [...texts.map((x) => x[1])]) parts.push(['read back', SC.scriptToPart(text).part]);
  parts.push(['answer', SC.scriptToPart(G.scriptFromJson(ANSWER)).part]);
  // the part files kept in the repository (samples, showcase, evaluation fixtures); the study readers, as the CLI loads them
  await Promise.all(['ws-script.js', 'ws-simulation.js', 'ws-manufacture.js', 'ws-generative.js', 'ws-form.js'].map((m) => import(DEV + m)));
  const skipped = [];
  for (const d of ['fixtures/showcase', 'tools/mcp/evals/fixtures', path.relative(REPO, path.join(DEV, 'samples'))]) {
    for (const f of fs.readdirSync(path.join(REPO, d)).filter((x) => x.endsWith('.partcraft.json'))) {
      try { parts.push([f, P.readPart(fs.readFileSync(path.join(REPO, d, f), 'utf8'))]); } catch (e) { skipped.push(`${f}: ${e.message.slice(0, 60)}`); }
    }
  }
  if (skipped.length) log('part files the reader would not open (not counted): ' + skipped.join(' | '));
  // one part per feature type holding its default settings, so the writer's words for every type are tried
  for (const type of kinds.features) {
    const part = P.newPart('Defaults');
    P.addFeature(part, type, {});
    try { SC.partToScript(part); parts.push([`default ${type}`, part]); } catch (e) { skipped.push(type); ok(false, `the writer cannot write a default ${type}: ${e.message}`); }
  }
  let written = 0;
  for (const [name, part] of parts) {
    for (const opts of [{ inlineStep: true }, { exact: true, inlineStep: true }]) { texts.push([`partToScript(${name})`, SC.partToScript(part, opts).text]); written++; }
  }
  // one script with every sketch word, the optional parts and the forms the writer uses rarely
  texts.push(['every form', `# a comment first\npcscript 1\npart "Every form"\n  resolution 32\n  units mm\nparam a = 2" + 1' + 3mm\n  note Plain words, with a comma\nparam b = max(a, min(3, sqrt((2 + 1 * 2) ^ 2)))\n  #@source a measured "with a rule"\nsketch S1\n  on fixed 0, 0, 0 normal 0, 0, 1\n  point p1 0, 0\n  point p2 -10, 5.5e1 [construction]\n  line l1 p1 p2\n  circle c1 p1 b / 2\n  arc a1 p1 p2 p2\n  spline s1 fit p1 p2 [closed; a0 0.5; a1 1; knots 0, 0, 1, 1; degree 3; weights 1, 1]\n  ellipse e1 p1 p2 4 [arc p1 p2]\n  conic q1 p1 p2 p1 0.5\n  k9: offsetlink l1 l1 [side -1; of k3]\n  fix p1 [value 0, 0]\n  coincident p2 l1 [along 0.5]\n  tangent l1 c1 [ext; label 1, 2; at 3, 4]\n  distance l1 = a * 2 [driven; kind none; side none]\n  angle l1 l1 45°\nrevolve R1\n  id f2\n  suppressed\n  sketch S1\n  axis line S1 l1\nmirror M1\n  seeds R1, S1\n  plane face R1 side l1\ncpattern C1\n  seeds R1 S1\n  axis fixed 0, 0, 0 dir 0, 0, 1\nfillet F1\n  edge f2.side:l1 f2.end [at 1, 2, 3]\n  face f2.end [at 0, 0, 1]\n  r = a\n  faces json []\nimport I1\n  step "ISO-10303-21;\\nEND;"\nexpect volume between a, b * 2\nexpect size z = 4 within 0.1\n  id e7\n  note why # trailing comment\nrollback F1\ndrawing json {"a":[1,-2.5e3,true,null,"x # y"]}\nmaterial json {}\nconfigs json {"rows":[]}\nstudy sim json {"k": 1}\n`]);
  let accepted = 0;
  const refusedList = [];
  for (const [name, text] of texts) {
    const r = g.match(text);
    if (r.ok) accepted++; else refusedList.push(`${name} line ${r.line}: ${JSON.stringify(text.split('\n')[r.line - 1] ?? '').slice(0, 90)}`);
  }
  ok(fromHelp >= 1, `${fromHelp} script example(s) in the help`);
  ok(parts.length > 5 && accepted === texts.length, `accepted ${accepted} of ${texts.length} scripts (${fromHelp} from the help, ${texts.length - fromHelp - written - 1} examples, ${written} written from ${parts.length} test parts, 1 with every form)${refusedList.length ? '\n    ' + refusedList.slice(0, 8).join('\n    ') : ''}`);
  log(`accepted ${accepted} / ${texts.length}; test parts: ${parts.map((x) => x[0]).join(', ')}`);
  ok(accepts('part x\r\nextrude E\r\n  sketch S\r\n'), 'CRLF line ends');

  // 0.16 MW.935: the one-line chain, as typed and as the writer writes it
  const chains = ['box 40 30 10 | round 2 | shell 1.5 | cut (cylinder 5 20 | move 10 0 0)', 'param w = 40\nbox w 30 10 "Base | plate" | round 1.5 top | bevel 0.5 vertical | shell 1 open top or bottom out', 'box 60 30 8 | cut (cylinder 4 20 | move -20 0 0 | turn 30) | row 3 20 x | ring 4 180 | mirror z', 'prism 0,0 40,0 20,30 10 | scale 2 | hole 4 20 10 | cut (cylinder 4 20 | scale 2 | ring 4)'];
  const refusedChains = chains.flatMap((c) => [c + '\n', SC.partToScript(SC.scriptToPart(chains[0]).part, { chain: true }).text]).filter((c) => !accepts(c));
  ok(!refusedChains.length, 'chain lines are accepted' + (refusedChains.length ? ': ' + refusedChains.join(' | ') : ''));

  section('script grammar: refused, and accepted on purpose');
  const good = 'sketch S\n  on top\n  point p1 0, 0\nextrude E\n  sketch S\n  depth = 2 * (3 + 1)\n';
  ok(accepts(good), 'the base script of the refusals is accepted');
  const refused = [
    ['prose before the first statement', 'Here is your part:\n' + good],
    ['prose after the script', good + 'I hope this helps!\n'],
    ['an unknown statement word', good + 'wobble W\n'],
    ['a feature with no name', good + 'fillet\n  r 2\n'],
    ['a setting indented under no statement', '  depth 5\n' + good],
    ['a setting at the left edge', 'depth 5\n' + good],
    ['an unbalanced bracket', good.replace('(3 + 1)', '(3 + 1')],
    ['a bracket too many', good.replace('(3 + 1)', '(3 + 1))')],
    ['half an expression', good.replace('2 * (3 + 1)', '2 *')],
    ['half a statement', good + 'param w =\n'],
    ['a line with no line end', good + 'fillet F'],
    ['an extrude with no sketch', 'extrude E\n  depth 4\n'],
    ['a setting that is two words', good + 'fillet F\n  r two words\n'],
    ['an equation on a setting that is not a number', good.replace('  depth', '  op = a\n  depth')],
    ['an unknown sketch word', 'sketch S\n  wiggle p1\n'],
    ['nothing at all', ''],
  ];
  for (const [what, text] of refused) ok(!accepts(text), 'refused: ' + what);
  const wrong = 'extrude E\n  sketch Nope\n  depth 4\n';
  let why = '';
  try { SC.scriptToPart(wrong); } catch (e) { why = e.message; }
  ok(accepts(wrong) && /Nope/.test(why), 'accepted although wrong: an extrude naming a sketch that does not exist (the reader reports it)');
  let deep = '';
  deep = '((((1))))';
  ok(accepts(`param a = ${deep}\n`) && !accepts(`param a = (${deep})\n`), 'brackets 4 deep are held; a fifth is refused');

  section('script grammar: a schema answer becomes a script');
  const bad = validate(schema, ANSWER);
  ok(!bad.length, 'the answer is valid under the schema' + (bad.length ? ': ' + bad.join('; ') : ''));
  const text = G.scriptFromJson(ANSWER);
  let r = null, err = '';
  try { r = SC.scriptToPart(text); } catch (e) { err = e.message; }
  ok(r && r.warnings.length === 0, `scriptToPart reads it without warnings${err ? ': ' + err : r?.warnings.length ? ': ' + r.warnings.map((w) => w.message).join(' ') : ''}`);
  ok(r && r.part.features.length === 5 && r.part.params.vars[0].note === 'Plate width # with "marks"' && r.part.features[1].depth === 8 && r.part.name === 'Plate from an answer', 'five features; the note with # and quotes kept; the depth follows width / 10 = 8');
  ok(accepts(text), 'and the grammar accepts the same text');
  ok(G.scriptFromJson(JSON.stringify(ANSWER)) === text && G.scriptFromJson(ANSWER.statements) === text, 'also from JSON text or a bare list');
  const inject = [
    { statements: [{ kind: 'param', name: 'a', settings: { value: '1\nextrude X' } }] },
    { statements: [{ kind: 'extrude', name: 'E', settings: { sketch: 'S', depth: { expr: '1 # x' } } }] },
    { statements: [{ kind: 'fillet', name: 'F', settings: { 'r 2\nshell': 1 } }] },
    { statements: [{ kind: 'sketch', name: 'S', settings: { on: 'face a\nb end' } }] },
    { statements: [{ kind: 'wobble', name: 'W' }] },
    { statements: [] },
  ];
  ok(inject.every((x) => { try { G.scriptFromJson(x); return false; } catch { return true; } }), 'a value cannot start a line or a comment of its own; unknown kinds and an empty list are refused');
  ok(validate(schema, { statements: [{ kind: 'extrude', name: 'E' }] }).length && validate(schema, { statements: [{ kind: 'wobble' }] }).length, 'the schema refuses an extrude without a sketch and an unknown kind');

  section('script: the kernel line');
  {
    const src = 'kernel exact\npart "K"\n\nsketch S\n  on top\n  circle c O 5\n  point O 0, 0\n';
    const base = 'part "K"\n';
    const named = SC.scriptToPart('kernel exact\n' + base).part;
    ok(named.kernel === 'exact' && SC.scriptToPart('kernel mesh\n' + base).part.kernel === 'mesh' && SC.scriptToPart(base).part.kernel === undefined, 'a first line kernel exact|mesh is the part\'s kernel; without it the part names none');
    const back = SC.partToScript(named).text;
    ok(/^kernel exact$/m.test(back) && SC.scriptToPart(back).part.kernel === 'exact' && !/^kernel /m.test(SC.partToScript(SC.scriptToPart(base).part).text), 'the line is written back, and not written for a part that names none');
    ok(SC.looksLikeScript('kernel mesh\n' + base), 'a text that starts with the kernel line is a script');
    const why = (t) => { try { SC.scriptToPart(t); return ''; } catch (e) { return e.message; } };
    ok(/nurbs/.test(why('kernel nurbs\n' + base)) && /exact, mesh/.test(why('kernel nurbs\n' + base)), 'an unknown kernel is refused and the kernels are listed: ' + why('kernel nurbs\n' + base));
    ok(why('kernel mesh\nkernel exact\n' + base) !== '', 'two kernel lines are refused');
    ok(validate(schema, { statements: [{ kind: 'kernel', name: 'exact' }] }).length === 0 && /^kernel exact$/m.test(G.scriptFromJson({ statements: [{ kind: 'kernel', name: 'exact' }, { kind: 'part', name: 'K' }] })), 'the schema and its writer have the kernel statement');
  }

  // 0.15 MW.435: the bracket on the "Coming from other code CAD" page is run from the page itself, so the page cannot drift
  section('script grammar: the part script on the code CAD page builds the bracket');
  {
    const page = fs.readFileSync(path.join(DEV, 'help/coming-from-code-cad.md'), 'utf8');
    const text = [...page.matchAll(/^```\n([\s\S]*?)^```$/gm)].map((m) => m[1]).find((b) => b.startsWith('pcscript 1'));
    ok(!!text, 'the page holds a part script');
    const file = path.join(REPO, 'tmp/mw435-' + process.pid + '.pcscript');
    fs.writeFileSync(file, text);
    const r = spawnSync(process.execPath, [path.join(REPO, 'tools/partcraft-cli/partcraft.mjs'), 'info', file, '--kernel', 'mesh', '--json'], { encoding: 'utf8', timeout: 120000 });
    fs.rmSync(file, { force: true });
    const d = JSON.parse(r.stdout || '{}'), want = (60 * 40 - (4 - Math.PI) * 36) * 5 - 4 * Math.PI * 6.25 * 5;
    ok(r.status === 0 && d.solid && Math.abs(d.solid.volume - want) / want < 0.005, 'volume within 0.5 % of the hand figure: ' + d.solid?.volume + ' against ' + want.toFixed(1));
    const size = d.solid ? d.solid.bbox.max.map((v, i) => +(v - d.solid.bbox.min[i]).toFixed(3)).join() : '';
    ok(size === '60,5,40', 'size 60 x 5 x 40: ' + size);
  }

  section('script grammar: the command line writes the same two files');
  const dir = path.join(REPO, 'tmp/partcraft-grammar-test-' + process.pid);
  fs.rmSync(dir, { recursive: true, force: true });
  const run = spawnSync(process.execPath, [path.join(REPO, 'tools/partcraft-cli/partcraft.mjs'), 'grammar', '--out-dir', dir], { encoding: 'utf8', timeout: 60000 });
  const files = G.grammarFiles();
  ok(run.status === 0, 'partcraft grammar --out-dir: exit 0' + (run.status ? ' ' + run.stderr : ''));
  ok(files.map((f) => f.name).join() === 'pcscript.gbnf,pcscript.schema.json' && files.every((f) => fs.existsSync(path.join(dir, f.name)) && fs.readFileSync(path.join(dir, f.name)).equals(Buffer.from(f.text, 'utf8'))), 'pcscript.gbnf and pcscript.schema.json, byte for byte as the app makes them');
  ok(JSON.parse(files[1].text).$defs.feature_extrude.properties.kind.const === 'extrude', 'the schema file is JSON');
  fs.rmSync(dir, { recursive: true, force: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const verbose = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (verbose) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  await runScriptGrammarTests({ ok, section: (t) => console.log('== ' + t), log: (m) => console.log('  ' + m) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
