#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * FX.862 (support 1883): a loaded linked drawing stays a link when the drawing is saved. Node only: a host drawing with 3 objects of its own
 * and a link with 2 references (one clipped) and settings on two linked layers, written in every format and read back, reloaded.
 *   node tools/cadcraft-test/test-xref-1206.mjs [--build dev] [--probe]
 */
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const bi = process.argv.indexOf('--build');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft', bi > 0 ? process.argv[bi + 1] : 'dev');
const PROBE = process.argv.includes('--probe');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18n = await load('i18n.js'); I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js'); await load('commands.js');
const { readDxf, writeDxf } = await load('dxf.js'); const { writeDxf2000 } = await load('dxf2000.js');
const { saveDwg } = await load('dwg-save.js'); const { readDwg } = await load('dwg/read.js'); const { importDwg } = await load('dwg-import.js');
const X = await load('xref.js');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

// the linked drawing: a 3.3 MB survey in the real report; here walls, doors, a block, and OC layers
const plan = {
  meta: { units: 'millimeters' },
  layers: [{ name: '0', color: 7 }, { name: 'OC-Walls', color: 1 }, { name: 'OC-Doors', color: 3 }, { name: 'OC-Spot', color: 4 }],
  blocks: [{ name: 'Door', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: 'OC-Doors', x1: 0, y1: 0, x2: 900, y2: 0 }] }],
  entities: [...Array.from({ length: 60 }, (_, i) => ({ type: 'line', layer: 'OC-Walls', x1: 0, y1: i * 100, x2: 5000, y2: i * 100 })),
    { type: 'insert', layer: 'OC-Doors', block: 'Door', x: 1000, y: 0, sx: 1, sy: 1, rot: 0 }, { type: 'circle', layer: 'OC-Spot', cx: 50, cy: 50, r: 20 }],
};
const CLIP = [{ x: 10, y: 10 }, { x: 4000, y: 10 }, { x: 4000, y: 3000 }, { x: 10, y: 3000 }];
function make() {
  const d = new Doc();
  d.change('host', () => {
    d.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0 });
    d.add({ type: 'circle', layer: '0', cx: 5, cy: 5, r: 2 });
    d.add({ type: 'line', layer: '0', x1: 0, y1: 5, x2: 10, y2: 5 });
    X.attachXref(d, plan, 'C:\\Survey\\Survey.dwg', { name: 'Survey' });
    d.add({ type: 'insert', layer: '0', color: null, block: 'Survey', x: 100, y: 200, sx: 1, sy: 1, rot: 0, clip: { pts: CLIP } });
    d.add({ type: 'insert', layer: '0', color: null, block: 'Survey', x: 9000, y: 0, sx: 2, sy: 2, rot: Math.PI / 6 });
  });
  d.setLayer('Survey|OC-Walls', { color: 5, linetype: 'DASHED', frozen: true });
  d.setLayer('Survey|OC-Doors', { on: false, locked: true, plot: false, lineweight: 0.35 });
  return d;
}
const refsOf = (d) => [...d.model.values()].filter((e) => e.type === 'insert' && /^survey$/i.test(e.block)).sort((a, b) => a.x - b.x);
const FORMATS = [
  ['DXF R12', (d) => { const o = writeDxf(d); return { back: readDxf(o.text), size: o.text.length, notes: o.report.notes }; }, true],
  ['DXF 2000', (d) => { const o = writeDxf2000(d); return { back: readDxf(o.text), size: o.text.length, notes: o.report.notes }; }, false],
  ...['2000', '2004', '2007', '2010', '2013', '2018'].map((v) => ['DWG ' + v, (d) => { const o = saveDwg(d, { version: v }); return { back: importDwg(readDwg(o.bytes), { versionTag: 'x' }), size: o.bytes.length, notes: o.report.notes }; }, false]),
];
const hostOnly = (() => { const d = new Doc(); d.change('h', () => { d.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 0 }); d.add({ type: 'circle', layer: '0', cx: 5, cy: 5, r: 2 }); d.add({ type: 'line', layer: '0', x1: 0, y1: 5, x2: 10, y2: 5 }); }); return d; })();

for (const [fname, fn, r12] of FORMATS) {
  console.log('== ' + fname);
  const d = make();
  const out = fn(d);
  const back = new Doc(); back.load(out.back);
  const U = (s) => (r12 ? String(s).toUpperCase() : s);
  const bnames = [...back.blocks.keys()], lnames = [...back.layers.keys()];
  if (PROBE) console.log('  blocks', JSON.stringify(bnames), 'layers', JSON.stringify(lnames), 'size', out.size, 'notes', JSON.stringify(out.notes));
  ok(![...bnames, ...lnames].some((n) => n.includes('$0$')), fname + ': no $0$ name in blocks or layers', JSON.stringify([...bnames, ...lnames].filter((n) => n.includes('$0$'))));
  const root = back.blocks.get(U('Survey'));
  ok(root && X.isXrefRoot(root) && root.xref.path === 'C:\\Survey\\Survey.dwg' && root.entities.length === 0, fname + ': the link is a link with its file, no objects of its own', JSON.stringify(root && root.xref));
  const rf = refsOf(back);
  ok(rf.length === 2, fname + ': two references', String(rf.length));
  if (!r12 || true) {
    ok(rf[0] && near(rf[0].x, 100, 1e-4) && near(rf[0].y, 200, 1e-4) && near(rf[0].sx, 1, 1e-6) && near(rf[0].rot, 0, 1e-6), fname + ': first reference position, scale, rotation', JSON.stringify(rf[0] && [rf[0].x, rf[0].y, rf[0].sx, rf[0].rot]));
    ok(rf[1] && near(rf[1].x, 9000, 1e-4) && near(rf[1].y, 0, 1e-4) && near(rf[1].sx, 2, 1e-6) && near(rf[1].sy, 2, 1e-6) && near(rf[1].rot, Math.PI / 6, 1e-6), fname + ': second reference position, scale, rotation', JSON.stringify(rf[1] && [rf[1].x, rf[1].y, rf[1].sx, rf[1].rot]));
  }
  if (r12) ok(out.notes.some((n) => /clip/i.test(n)), fname + ': the save says clips are not kept in this format', JSON.stringify(out.notes));
  else {
    const pts = rf[0]?.clip?.pts || [];
    ok(pts.length === 4 && CLIP.every((p) => pts.some((q) => near(q.x, p.x, 1e-4) && near(q.y, p.y, 1e-4))) && !rf[1]?.clip, fname + ': clip of the first reference, none on the second', JSON.stringify(rf.map((e) => e.clip)));
  }
  // reload from the file: the settings are in place the moment it is loaded
  back.change('XREF', () => X.attachXref(back, plan, 'C:\\Survey\\Survey.dwg', { name: U('Survey') }));
  const L = (n) => [...back.layers.values()].find((l) => l.name.toUpperCase() === ('Survey|' + n).toUpperCase());
  const w = L('OC-Walls'), dr = L('OC-Doors');
  ok(w && w.color === 5 && String(w.linetype).toUpperCase() === 'DASHED' && w.frozen === true, fname + ': Walls layer color, linetype, frozen', JSON.stringify(w));
  ok(dr && dr.on === false && dr.locked === true && (r12 || (dr.plot === false && near(dr.lineweight, 0.35, 1e-6))),   // R12 has no plot flag or lineweight on a layer (its notes say so)
     fname + ': Doors layer off, locked, no plot, lineweight', JSON.stringify(dr));
  ok(back.blocks.size === d.blocks.size, fname + ': same block count after the reload', back.blocks.size + ' vs ' + d.blocks.size);
  ok(refsOf(back).length === 2 && X.xrefs(back)[0].loaded, fname + ': loaded again, both references there');
  // size: close to the host's own objects
  const own = fn(hostOnly).size;
  ok(out.size < own * 1.6 + 6000, fname + ': file size close to the host alone (' + out.size + ' vs ' + own + ')');
  ok(!out.notes.some((n) => /bound into the file/.test(n)), fname + ': the save does not say it bound the link', JSON.stringify(out.notes));
}
console.log('== the session copy (autosave: "Recover your work?") keeps a loaded link loaded');
{
  const d = make();
  const o = saveDwg(d, { version: '2018', keepLinkData: true });
  const back = new Doc(); back.load(importDwg(readDwg(o.bytes), { versionTag: 'x' }));
  const root = back.blocks.get('Survey');
  ok(root && X.isXrefRoot(root) && root.entities.length === d.blocks.get('Survey').entities.length && X.xrefs(back)[0].loaded && root.xref.path === 'C:\\Survey\\Survey.dwg', 'recovered: the link is loaded again, same objects, same file', JSON.stringify(X.xrefs(back)));
  ok(back.blocks.has('Survey|Door') && back.blocks.get('Survey|Door').xref?.of === 'Survey' && root.entities.some((e) => e.type === 'insert' && e.block === 'Survey|Door'), 'its own block comes back as Survey|Door, inside the link');
  ok(![...back.blocks.keys(), ...back.layers.keys()].some((n) => n.includes('$0$') || n.startsWith('CADCRAFT_XLINK')), 'no $0$ names and no data block left', JSON.stringify([...back.blocks.keys()]));
  ok(refsOf(back).length === 2 && refsOf(back)[0].clip?.pts?.length === 4 && back.layers.get('Survey|OC-Walls')?.color === 5 && back.layers.get('Survey|OC-Doors')?.on === false, 'references, clip and layer settings are there');
  const again = saveDwg(back, { version: '2000' }), b2 = new Doc(); b2.load(importDwg(readDwg(again.bytes), { versionTag: 'x' }));
  ok(X.isXrefRoot(b2.blocks.get('Survey')) && b2.blocks.get('Survey').entities.length === 0&& b2.blocks.size === 1, 'and saving that recovered drawing again keeps it a link', String(b2.blocks.size));
  ok(!fs.readFileSync(path.join(APP, 'dwg-autosave.js'), 'utf8').includes("version: '2018' })") , 'autosave asks for the link data');
}
console.log('== Studio: links load themselves on open (xref-open.js), with one line each');
{
  const XO = await load('xref-open.js');
  const c1 = XO.linkCandidates('C:\\Survey\\Survey.dwg', 'D:\\Jobs\\Host.dwg');
  ok(c1.join() === 'C:/Survey/Survey.dwg,D:/Jobs/Survey.dwg', 'stored path first, then the file name beside the drawing', c1.join());
  const c2 = XO.linkCandidates('.\\XRefs\\Site.dwg', '/home/a/Host.dwg');
  ok(c2.join() === '/home/a/XRefs/Site.dwg,/home/a/Site.dwg', 'a relative path is relative to the drawing, then beside it', c2.join());
  ok(XO.linkCandidates('\\\\server\\share\\x.dwg', 'C:\\a.dwg').length === 0 && XO.linkCandidates('C:\\x.exe', 'C:\\a.dwg').length === 0, 'a network share or a file that is not a drawing is never read');
  const d = make(); const o = saveDwg(d, { version: '2018' });
  const mk = () => { const x = new Doc(); x.load(importDwg(readDwg(o.bytes), { versionTag: 'x' })); return x; };
  const lines = []; const tt = (k, v) => k + ' ' + JSON.stringify(v);
  const planBytes = new Uint8Array([1, 2, 3]);
  let r1 = mk(); const asked = [];
  const res = await XO.relinkOnOpen({ doc: r1, hostPath: 'D:\\Jobs\\Host.dwg', print: (x) => lines.push(x), t: tt,
    readBytes: async (p) => { asked.push(p); if (p === 'D:/Jobs/Survey.dwg') return planBytes; throw new Error('nope'); }, readDrawing: async () => ({ drawing: plan }) });
  ok(res.loaded === 1 && res.missing === 0 && asked.join() === 'C:/Survey/Survey.dwg,D:/Jobs/Survey.dwg' && X.xrefs(r1)[0].loaded && lines.length === 1 && /xref.open.loaded/.test(lines[0]), 'found beside the drawing: loaded, one line', JSON.stringify([asked, lines]));
  const L = r1.layers.get('Survey|OC-Walls'), dr = r1.layers.get('Survey|OC-Doors');
  ok(L.color === 5 && L.frozen && dr.on === false && dr.locked && refsOf(r1).length === 2 && refsOf(r1)[0].clip?.pts?.length === 4, 'references, clip and layer settings are in place the moment it loads');
  let r2 = mk(); lines.length = 0;
  const res2 = await XO.relinkOnOpen({ doc: r2, hostPath: 'D:\\Jobs\\Host.dwg', print: (x) => lines.push(x), t: tt, readBytes: async () => { throw new Error('not_allowed: the app can reach only files you opened'); }, readDrawing: async () => ({ drawing: plan }) });
  ok(res2.missing === 1 && !X.xrefs(r2)[0].loaded && /xref.open.refused/.test(lines[0]), 'the shell refuses: it says so and the link stays a link that is not loaded', lines.join());
  let r3 = mk(); lines.length = 0;
  const res3 = await XO.relinkOnOpen({ doc: r3, hostPath: 'D:\\Jobs\\Host.dwg', print: (x) => lines.push(x), t: tt, readBytes: async () => { throw new Error('ENOENT'); }, readDrawing: async () => ({ drawing: plan }) });
  ok(res3.missing === 1 && /xref.open.missing/.test(lines[0]), 'not found anywhere: one line, still a link');
}
console.log('== ETRANSMIT: the packed copy keeps the link and packs its file beside it');
{
  const ET = await load('etransmit.js');
  const d = make(); const o = saveDwg(d, { version: '2018' });
  const files = new Map([['C:/Survey/Survey.dwg', saveDwg((() => { const q = new Doc(); q.load(plan); return q; })(), { version: '2018' }).bytes]]);
  const pk = await ET.packDrawing({ name: 'Host.dwg', bytes: o.bytes, rootPath: 'C:/Jobs/Host.dwg', folder: { read: async (p) => { if (files.has(p)) return files.get(p); throw new Error('no'); } } });
  ok(pk.files.some((f) => f.kind === 'xref' && /Survey\.dwg$/i.test(f.path)) && pk.missing.length === 0, 'the linked drawing is in the pack', JSON.stringify([pk.files.map((f) => f.path), pk.missing]));
}
console.log('== an old file that was bound by an earlier save stays as it is');
{
  const d = make(); d.change('XREF', () => X.bindXref(d, 'Survey'));
  const o = saveDwg(d, { version: '2018' }); const back = new Doc(); back.load(importDwg(readDwg(o.bytes), { versionTag: 'x' }));
  ok(back.blocks.has('Survey') && !X.isXrefRoot(back.blocks.get('Survey')) && back.layers.has('Survey$0$OC-Walls'), 'a link bound with XREF Bind still saves as ordinary blocks and layers');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
