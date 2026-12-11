#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * toolpalettes-test.mjs — Tool palettes (0.14 MW.238), no browser: tool records, the palette file round trip with a block that
 * has attributes and nested blocks, merge and replace on import, a newer file refused, names with < & ", the pictures, and the
 * two commands a click runs (_TPBLOCK, _TPHATCH).
 *   node tools/cadcraft-test/toolpalettes-test.mjs
 * The panel: tools/cadcraft-test/browser-toolpalettes.mjs.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js');
const { Engine } = await load('commands.js');
await load('toolpalettes-cmd.js');
const P = await load('toolpalettes.js');
const { readDxf } = await load('dxf.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('FAIL', m, extra); } };
const near = (a, b) => Math.abs(a - b) < 1e-12;

function harness() {
  const doc = new Doc();
  const log = [], asked = [];
  let answer = 'rename';
  const host = { cursor: { x: 0, y: 0 }, selection: new Set(), print: (s) => log.push(s), prompt: () => {}, setSelection: (s) => { host.selection = new Set(s); }, preview: () => {}, pickAt: () => null, zoomExtents: () => {}, zoomWindow: () => {},
    choose: async (q) => { asked.push(q); return answer; } };
  const eng = new Engine(doc, host);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return { doc, host, eng, log, asked, tick, setAnswer: (a) => { answer = a; } };
}

// a drawing with a block that has an attribute and a nested block, and a hatch
function source() {
  const d = new Doc();
  d.change('src', () => {
    d.addLayer({ name: 'A-DOOR', color: 3 });
    d.addLayer({ name: 'A-HATCH', color: 5 });
    d.defineBlock({ name: 'HANDLE', base: { x: 0, y: 0 }, entities: [{ type: 'circle', layer: '0', color: null, cx: 0, cy: 0, r: 0.5 }] });
    d.defineBlock({ name: 'DOOR', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: '0', color: null, x1: 0, y1: 0, x2: 10, y2: 0 }, { type: 'insert', layer: '0', color: null, block: 'HANDLE', x: 9, y: 1, sx: 1, sy: 1, rot: 0 }],
      attdefs: [{ tag: 'NO', prompt: 'Door number', def: '01', x: 1, y: 1, h: 2.5, layer: '0', color: null }] });
  });
  const ref = d.change('ref', () => d.add({ type: 'insert', layer: 'A-DOOR', block: 'DOOR', x: 5, y: 5, sx: 2, sy: 2, rot: Math.PI / 2, attrs: { NO: '07' } }));
  const hatch = d.change('h', () => d.add({ type: 'hatch', layer: 'A-HATCH', color: 1, solid: false, pattern: 'ANSI31', pscale: 2.5, pangle: Math.PI / 12, piso: true, loops: [[0, 0, 20, 0, 20, 20, 0, 20]] }));
  return { d, ref, hatch };
}

console.log('== tool records');
const S = source();
const bt = P.blockToolFromRef(S.d, S.ref).tool;
ok(bt && bt.kind === 'block' && bt.name === 'DOOR' && bt.layer === 'A-DOOR' && bt.scale === 2 && near(bt.rotation, 90) && !bt.explode, 'block tool from a reference: layer, scale, rotation', JSON.stringify(bt));
ok(bt.def.blocks.map((b) => b.name).join() === 'HANDLE,DOOR' && bt.def.blocks[1].attdefs[0].tag === 'NO', 'nested block first, attribute definition kept');
const ht = P.hatchToolFromEntity(S.d, S.hatch).tool;
ok(ht.pattern === 'ANSI31' && ht.scale === 2.5 && near(ht.angle, 15) && ht.layer === 'A-HATCH' && ht.color === 1, 'hatch tool: pattern, scale, angle, layer, color', JSON.stringify(ht));
ok(P.hatchToolFromEntity(S.d, { type: 'hatch', solid: true, layer: '0', loops: [] }).tool.pattern === 'SOLID', 'solid fill');
const file = P.hatchToolFromEntity(S.d, { type: 'hatch', layer: '0', pattern: 'MYOWN', pscale: 3, patlines: [{ angle: 45, x: 0, y: 0, dx: 0, dy: 4, dashes: [] }], loops: [] }).tool;
ok(file.scale === 1 && file.angle === 0 && file.patdef[0].dy === 4 && P.cleanTool(file), 'a file\'s own pattern lines are kept as the tool\'s pattern');
ok(P.hatchToolFromEntity(S.d, { type: 'hatch', layer: '0', pattern: 'NOPE', loops: [] }).error === 'nopattern', 'unknown pattern with no lines refused');
ok(P.toolFromEntity(S.d, { type: 'line' }).error === 'kind', 'a line is not a tool');
const ct = P.commandTool('', 'circle 0,0 5');
ok(ct.name === 'circle 0,0 5' && ct.macro === 'circle 0,0 5', 'command tool, named by its line when no name is given');
ok(P.cleanTool({ kind: 'command', macro: '   ' }) === null && P.cleanTool({ kind: 'dim' }) === null && P.cleanTool({ kind: 'block', block: 'X', def: { blocks: [] } }) === null, 'unusable records are dropped');
ok(P.cleanTool({ ...bt, def: { ...bt.def, blocks: [{ name: 'DOOR', entities: [{ type: 'insert', block: 'DOOR', x: 0, y: 0 }] }] } }) === null, 'a block that contains itself is refused');

console.log('== pictures');
ok(P.toolThumb(bt).d.length > 10 && !P.toolThumb(bt).empty, 'block picture');
const hp = P.toolThumb(ht);
ok(hp.d.split('M').length > 6, 'hatch picture shows pattern lines', hp.d.slice(0, 80));
ok(P.toolThumb({ ...ht, pattern: 'SOLID' }).solid === 'currentColor' || typeof P.toolThumb({ ...ht, pattern: 'SOLID' }).solid === 'string', 'solid picture');
ok(P.toolThumb(ct) === null, 'a command tool shows an icon');

console.log('== the file');
const odd = 'Tabs <&" here';
const set = P.emptySet();
set.tabs = [{ ...P.newTab(odd), tools: [{ ...bt, name: 'Door <&">' }, ht, ct] }];
const text = P.exportSet(set);
const back = P.readSet(text);
ok(!back.error && back.tabs[0].name === odd && back.tabs[0].tools[0].name === 'Door <&">' && back.commands === 1 && back.dropped === 0, 'round trip with names holding < & "', JSON.stringify(back).slice(0, 200));
ok(JSON.stringify(back.tabs[0].tools[0].def) === JSON.stringify(bt.def), 'the block definitions come back the same (attributes, nested block)');
ok(JSON.parse(text).version === 1 && JSON.parse(text).format === 'cadcraft-toolpalettes' && !('size' in JSON.parse(text)), 'versioned file without this computer\'s view settings');
ok(P.readSet(JSON.stringify({ ...JSON.parse(text), version: 2 })).error === 'newer', 'a newer version is refused');
ok(P.readSet('{').error === 'format' && P.readSet('{"format":"x"}').error === 'format' && P.readSet(JSON.stringify({ format: 'cadcraft-toolpalettes', version: 1, tabs: [] })).error === 'empty', 'not a palette file / no tabs');
ok(I18n.t('toolpal.import.newer', { file: 'a.cctoolpalette' }).includes('newer version'), 'the refusal has a message');
const sneaky = JSON.parse(text); sneaky.tabs[0].tools[2].ask = undefined; sneaky.tabs[0].tools.push({ kind: 'command', macro: 'ERASE ALL ', ask: 'x' }, { kind: 'nope' });
const r2 = P.readSet(JSON.stringify(sneaky));
ok(r2.dropped === 1 && r2.tabs[0].tools.every((x) => !x.ask), 'a file cannot say a command was already trusted; unreadable tools are counted');

console.log('== merge, replace, trust');
const mine = P.emptySet();
mine.tabs = [{ ...P.newTab(odd), tools: [{ ...ct }] }];
const incoming = P.readSet(text).tabs;
const batch = P.markImported(incoming);
ok(P.batchCount({ tabs: incoming }, batch) === 1, 'command tools of an imported file are marked');
const m = P.mergeTabs(mine, incoming);
ok(mine.tabs.length === 1 && m.added === 2 && m.same === 1 && mine.tabs[0].tools.length === 3, 'merge: same-named tab takes the new tools, one already there is left', JSON.stringify(m));
const changed = P.readSet(text).tabs; changed[0].tools[1].scale = 9;
P.mergeTabs(mine, changed);
ok(mine.tabs[0].tools.some((x) => x.name === 'ANSI31 (2)' && x.scale === 9), 'a different tool of the same name comes in as (2)');
ok(new Set(mine.tabs.flatMap((x) => x.tools.map((y) => y.id))).size === mine.tabs[0].tools.length, 'ids stay unique');
const rep = P.emptySet(); rep.tabs = incoming;
const stored = P.cleanSet(JSON.parse(JSON.stringify(rep))).data;
ok(stored.tabs[0].tools[2].ask === batch, 'replace: the mark survives this computer\'s storage');
ok(!P.exportSet(stored).includes('"ask"'), 'and is not written to a file');
P.trustBatch(stored, batch);
ok(!stored.tabs[0].tools.some((x) => x.ask), 'one yes trusts the file\'s commands');
const l = [1, 2, 3]; ok(P.moveItem(l, 0, 2) && l.join() === '2,3,1' && !P.moveItem(l, 0, -5), 'reorder');
ok(P.uniqueName(['A', 'A (2)'], 'a') === 'a (3)', 'unique names, any case');

console.log('== using a tool');
{
  const h = harness();
  const run = async (name, tool) => { h.eng.toolPaletteUse = tool; h.eng.run(name); await h.tick(); };
  await run('_TPBLOCK', bt);
  h.eng.click({ x: 100, y: 50 }, { x: 100, y: 50 }); await h.tick();
  h.eng.text('12'); await h.tick();   // the attribute
  await h.eng.done;
  const e = h.doc.all().find((x) => x.type === 'insert');
  ok(e && e.block === 'DOOR' && e.layer === 'A-DOOR' && e.sx === 2 && near(e.rot, Math.PI / 2) && e.x === 100 && e.attrs.NO === '12', 'block tool: definition brought in, placed on its layer with scale, rotation and attribute', JSON.stringify(e) + h.log.join('|'));
  ok(h.doc.blocks.has('HANDLE') && h.doc.layers.get('A-DOOR').color === 3 && h.asked.length === 0, 'nested block and the layer\'s look came too');
  await run('_TPBLOCK', bt); h.eng.click({ x: 200, y: 50 }, { x: 200, y: 50 }); await h.tick(); h.eng.text(''); await h.tick(); await h.eng.done;
  ok(h.asked.length === 0 && [...h.doc.blocks.keys()].sort().join() === 'DOOR,HANDLE', 'a second use asks nothing and copies nothing');
  h.doc.change('mine', () => h.doc.defineBlock({ name: 'DOOR', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 1, y2: 1 }] }));
  await run('_TPBLOCK', { ...bt, explode: true }); await h.tick();
  ok(h.asked.length === 1, 'a different block of that name here: INSERT\'s own question');
  h.eng.click({ x: 300, y: 50 }, { x: 300, y: 50 }); await h.tick(); h.eng.text(''); await h.tick(); await h.eng.done;   // Enter keeps the attribute's default
  ok(h.doc.blocks.has('DOOR (2)') && !h.doc.all().some((x) => x.type === 'insert' && x.x === 300) && h.doc.all().some((x) => x.type === 'line'), 'renamed as INSERT does; explode leaves plain objects');
}
{
  const h = harness();
  h.doc.change('box', () => h.doc.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] }));
  h.eng.hatch = { pattern: 'ANSI37', scale: 7, angle: 0 };
  h.eng.toolPaletteUse = ht; h.eng.run('_TPHATCH'); await h.tick();
  h.eng.click({ x: 5, y: 5 }, { x: 5, y: 5 }); await h.tick(); h.eng.text(''); await h.tick(); await h.eng.done;
  const e = h.doc.all().find((x) => x.type === 'hatch');
  ok(e && e.pattern === 'ANSI31' && e.pscale === 2.5 && near(e.pangle, Math.PI / 12) && e.layer === 'A-HATCH' && e.color === 1, 'hatch tool runs HATCH with its pattern, scale, angle, layer and color', JSON.stringify(e) + h.log.join('|'));
  ok(h.eng.hatch.pattern === 'ANSI37' && h.eng.hatch.scale === 7 && !h.eng.hatch.own && h.doc.current.layer === '0', 'HATCH\'s own settings and the current layer are as before', JSON.stringify(h.eng.hatch));
}

console.log('== a whole drawing as a tool');
const dxf = '0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nWALL\n10\n0\n20\n0\n11\n4\n21\n3\n0\nENDSEC\n0\nEOF\n';
const fd = P.blockToolFromDrawing(readDxf(dxf), 'Chair <1>.dxf').tool;
ok(fd && fd.name === 'Chair _1_' && fd.block === 'Chair _1_' && fd.def.blocks[0].entities.length === 1 && fd.layer === '' && P.cleanTool(fd), 'a DXF file becomes one block tool', JSON.stringify(fd));
ok(P.blockToolFromDrawing({ entities: [], blocks: [] }, 'e.dxf').error === 'empty', 'an empty drawing gives none');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
