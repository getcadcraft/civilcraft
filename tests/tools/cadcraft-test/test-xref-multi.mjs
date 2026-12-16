#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.784: XATTACH with several drawings: one kind question, one point, own scale each, refused files named, one Undo. Node only:
 *   node tools/cadcraft-test/test-xref-multi.mjs */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18n = await load('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js'); const { Engine } = await load('commands.js');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const tick = () => new Promise((r) => setTimeout(r, 0));

const src = (units = '') => ({ entities: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0 }], blocks: [], layers: [], meta: units ? { units } : {} });
const file = (fileName, drawing = src()) => ({ fileName, drawing });

/** A drawing with a fake host; XATTACH, Enter for Attach, then the point typed (or `point: null` to cancel). */
async function run({ files, picked = files.length, doc = new Doc(), point = '5,7', single = false }) {
  const lines = [], watched = [];
  const host = { print: (s) => lines.push(String(s)), prompt: (s) => lines.push('? ' + s), preview() {}, setSelection() {}, selection: new Set(),
    pickDrawing: async () => files[0] || null, xrefUi: { watched: (n) => watched.push(n), askFiles: async () => [] } };
  if (!single) host.pickDrawings = async () => ({ files, picked });
  const eng = new Engine(doc, host);
  const done = eng.run('XATTACH');
  for (let i = 0; i < 5; i++) await tick();
  if (eng.busy) { eng.text(''); for (let i = 0; i < 20; i++) await tick(); }
  if (eng.busy) { if (point === null) eng.escape(); else eng.text(point); }
  await done;
  return { doc, lines, watched };
}
const inserts = (d) => [...d.model.values()].filter((e) => e.type === 'insert');
const links = (d) => [...d.blocks.values()].filter((b) => b.xref && b.xref.of === undefined).map((b) => b.name).sort().join();

{
  const d = new Doc(); d.change('x', () => { d.meta.units = 'millimeters'; });
  const r = await run({ doc: d, files: [file('A.dwg', src('millimeters')), file('B.dxf', src('meters')), file('C.dwg')] });
  ok(links(r.doc) === 'A,B,C', 'three links', links(r.doc));
  const ins = inserts(r.doc);
  ok(ins.length === 3 && ins.every((e) => e.x === 5 && e.y === 7), 'all at the one point', JSON.stringify(ins));
  ok(ins.find((e) => e.block === 'B').sx === 1000 && ins.find((e) => e.block === 'A').sx === 1, 'each at its own unit scale');
  ok(r.lines.filter((s) => /^Linked /.test(s)).length === 3, 'one line per file', r.lines.join('|'));
  ok(r.lines.filter((s) => /Kind/.test(s) && s.startsWith('?')).length === 1, 'the kind is asked once');
  ok(r.watched.join() === 'A,B,C', 'each link is watched', r.watched.join());
  r.doc.undo();
  ok(links(r.doc) === '' && !inserts(r.doc).length, 'one Undo takes all back', links(r.doc));
}
{
  // same name: in the pick, and already linked
  const first = await run({ files: [file('Plan.dwg')], single: true });
  const r = await run({ doc: first.doc, files: [file('plan.dxf'), file('Site.dwg'), file('Site.dxf')] });
  ok(links(r.doc) === 'Plan,Site', 'same name refused, the others attach', links(r.doc));
  ok(r.lines.some((s) => s === 'plan.dxf was not attached: a linked drawing is already called plan.') && r.lines.some((s) => /^Site\.dxf was not attached/.test(s)), 'refused files are named', r.lines.join('|'));
}
{
  // loop: the open drawing itself among the picks
  const d = new Doc(); d.change('x', () => { d.meta.source = 'Host.dwg'; });
  const r = await run({ doc: d, files: [file('Host.dwg'), file('Other.dwg')] });
  ok(links(r.doc) === 'Other' && r.lines.some((s) => /^Host\.dwg was not attached: .*circle/.test(s)), 'a loop is named, the other attaches', r.lines.join('|'));
}
{
  // two of three could be read (the reader has named the third): still one point and one Undo
  const r = await run({ files: [file('A.dwg'), file('B.dwg')], picked: 3 });
  ok(links(r.doc) === 'A,B' && inserts(r.doc).length === 2, 'two attach');
  const c = await run({ files: [file('A.dwg'), file('B.dwg')], point: null });
  ok(!inserts(c.doc).length, 'Esc at the point places nothing');
  c.doc.undo();
  ok(links(c.doc) === '', 'and one Undo takes the links');
}
{
  // one file: as before, a second link of the name gets "(2)"
  const a = await run({ files: [file('Plan.dwg')] });
  const b = await run({ doc: a.doc, files: [file('Plan.dwg')] });
  ok(links(b.doc) === 'Plan,Plan (2)', 'one file alone behaves as before', links(b.doc));
  ok(b.lines.some((s) => s === '? ' || /insertion point for Plan \(2\)/.test(s)), 'the prompt names the file', b.lines.join('|'));
}
console.log(`xref-multi: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
