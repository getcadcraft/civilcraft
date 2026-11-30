/* SPDX-License-Identifier: Apache-2.0 */
// LENGTHEN total-after-measure and the FROM point modifier (customer report 2026-11-20).
// node tools/cadcraft-test/lengthen-from.mjs [--verbose] [--app=dev]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ver = (process.argv.find((a) => a.startsWith('--app=')) || '--app=dev').slice(6);
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft', ver) + '/';
const imp = (f) => import(pathToFileURL(APP + f).href);
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;

const I18n = await imp('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await imp('doc.js');
const { Engine } = await imp('commands.js');
const G = await imp('geom.js');

function rig() {
  const doc = new Doc(), log = [], prompts = [];
  const host = { cursor: { x: 0, y: 0 }, selection: new Set(), shift: false, print: (s) => log.push(s), prompt: (s) => prompts.push(s), setSelection: (s) => { host.selection = new Set(s); }, preview: () => {},
    pickAt: (p) => { let best = null, bd = 0.5; for (const e of doc.all()) { const d = G.distToEntity(e, p, doc.blocks); if (d < bd) { bd = d; best = e.id; } } return best; },
    pickWindow: () => [], zoomExtents: () => {}, zoomWindow: () => {} };
  const eng = new Engine(doc, host);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const type = async (...lines) => { for (const l of lines) { eng.text(l); await tick(); await tick(); } };
  const click = async (x, y) => { eng.click({ x, y }); await tick(); await tick(); };
  return { doc, log, prompts, host, eng, type, click };
}
const lineOf = (doc) => doc.all().find((e) => e.type === 'line');
const len = (e) => Math.hypot(e.x2 - e.x1, e.y2 - e.y1);

console.log('== LENGTHEN: pick, then type the new total');
{
  const R = rig();
  R.doc.change('seed', () => R.doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0 }));
  await R.type('LENGTHEN'); await R.click(9, 0);
  ok(R.log.some((s) => /Current length: 10/.test(s)), 'picking measures the line', R.log);
  ok(/new total length/i.test(R.prompts.at(-1)) && /<10>/.test(R.prompts.at(-1)), 'then asks the new total, current length as default', R.prompts.at(-1));
  await R.type('6');
  let e = lineOf(R.doc);
  ok(near(len(e), 6) && near(e.x1, 0) && near(e.x2, 6), 'typing 6 shortens to 6, the clicked end moves and the far end stays', e);
  await R.click(1, 0); await R.type('8');
  e = lineOf(R.doc);
  ok(near(len(e), 8) && near(e.x2, 6) && near(e.x1, -2), 'picked near the start: the start moves to make 8', e);
  await R.click(5, 0); await R.type('');
  ok(near(len(lineOf(R.doc)), 8), 'Enter keeps the length');
  await R.type('');   // Enter at the measure prompt: on to changing objects, in Total
  ok(/Total 8/.test(R.prompts.at(-1)), 'the change prompt names the mode and its value', R.prompts.at(-1));
  await R.click(0, 0);
  ok(near(len(lineOf(R.doc)), 8), 'Total 8 on an 8 line changes nothing');
  await R.type('DE', '-1'); await R.click(5.9, 0);
  ok(near(len(lineOf(R.doc)), 7), 'modes switch inside the change loop (DElta -1)', lineOf(R.doc));
  await R.type('');
}

console.log('== LENGTHEN: Enter first time asks the total, never a silent 1');
{
  const R = rig();
  R.doc.change('seed', () => R.doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0 }));
  R.eng.lengthen = undefined;
  await R.type('LENGTHEN', '');
  ok(/total length/i.test(R.prompts.at(-1)), 'Enter at the first prompt asks the total length', R.prompts.at(-1));
  await R.type('4'); await R.click(9, 0);
  ok(near(len(lineOf(R.doc)), 4), 'then sets it', lineOf(R.doc));
  await R.type('');
}

console.log('== FROM at a point prompt');
{
  const R = rig();
  await R.type('LINE', 'from', '10,10', '@3,4');
  ok(/Base point/.test(R.prompts.at(-3) || '') || R.prompts.some((p) => /Base point/.test(p)), 'FROM asks a base point', R.prompts);
  ok(R.prompts.some((p) => /Offset from the base point/.test(p)), 'then an offset', R.prompts);
  await R.type('fro', '0,0', '5,0', '');   // offset without @ counts from the base
  const e = lineOf(R.doc);
  ok(e && near(e.x1, 13) && near(e.y1, 14) && near(e.x2, 5) && near(e.y2, 0), 'LINE from 10,10 offset @3,4 → 13,14, then FRO 0,0 offset 5,0 → 5,0', e);
}
{
  const R = rig();
  await R.type('CIRCLE', 'from'); await R.click(2, 2);
  R.host.cursor = { x: 2, y: 10 };   // the pointer shows the direction: straight up
  await R.type('5', '1');
  const c = R.doc.all().find((x) => x.type === 'circle');
  ok(c && near(c.cx, 2) && near(c.cy, 7) && near(c.r, 1), 'CIRCLE centre: FROM a clicked base, a distance along the pointer', c);
}
{
  const R = rig();
  await R.type('LINE', '0,0', 'from', '', '4,4', '');
  const e = lineOf(R.doc);
  ok(e && near(e.x2, 4) && near(e.y2, 4), 'Enter at the base prompt drops FROM; the next point is ordinary', e);
  await R.type('LINE', 'from', '@1<0', '@1<90', '@1,0', '');
  const l2 = R.doc.all().filter((x) => x.type === 'line')[1];
  ok(l2 && near(l2.x1, 5) && near(l2.y1, 5) && near(l2.x2, 6) && near(l2.y2, 5), 'base typed relative to the last point; @ after FROM counts from the resolved point', l2);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
