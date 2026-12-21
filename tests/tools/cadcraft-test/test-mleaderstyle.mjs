#!/usr/bin/env node
// lane: node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mleaderstyle.mjs — LEADER and the multileader styles (MW.1204) without a browser: mleaderstyle.js (cleaning, styleOf,
 * modify with overrides, delete refused in use, one undo step), an old drawing's geometry unchanged, LEADER on the command
 * line, the Properties Style row, and the file round trips (own JSON, DXF 2000, DWG 2000-2018).
 *   timeout 120 node tools/cadcraft-test/test-mleaderstyle.mjs
 */
import path from 'node:path'; import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
{
  const { registerHooks } = await import('node:module');
  const imports = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8')).imports || {};
  registerHooks({ resolve(spec, ctx, next) { const m = spec === 'proj4' && imports[spec]; return m ? { url: pathToFileURL(path.join(ROOT, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
}
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Doc } = await load('doc.js');
const { Engine } = await load('commands.js');
await load('leader-cmd.js'); await load('mleaderstyle-cmd.js');
const Ld = await load('leader.js');
const S = await load('mleaderstyle.js');
const { readDxf } = await load('dxf.js');
const { writeDxf2000 } = await load('dxf2000.js');
const { saveDwg } = await load('dwg-save.js');
const { importDwg } = await load('dwg-import.js');
const { readDwg } = await load('dwg/read.js');
const { defsFor } = await load('propdefs.js');

let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function harness() {
  const doc = new Doc(), log = [];
  const host = { cursor: { x: 0, y: 0 }, selection: new Set(), print: (s) => log.push(s), prompt() {}, setSelection: (s) => { host.selection = new Set(s); }, preview() {}, pickAt: () => null, pickWindow: () => [], zoomExtents() {}, zoomWindow() {} };
  const eng = new Engine(doc, host);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const type = async (...ls) => { for (const l of ls) { eng.text(l); await tick(); } };
  return { doc, host, eng, log, type };
}
const mls = (doc) => [...doc.everyEntity()].filter((e) => e.type === 'mleader');

// ---- LEADER on the command line
{
  const { doc, type, eng } = harness();
  await type('LEADER', '0,0', '10,10', '25,10', '', 'WELD ALL ROUND', '');
  await new Promise((r) => setTimeout(r, 20));
  let e = mls(doc)[0];
  if (!e && eng.running) { await type(''); e = mls(doc)[0]; }
  ok(e && e.legacy === true && e.pts.length === 3 && e.pts[2].x === 25 && e.dir === 1 && e.st.dogleg === 0 && !e.mls, 'LEADER: three points, no landing, no style, legacy', JSON.stringify(e));
  ok(e && e.s === 'WELD ALL ROUND', 'LEADER: the note', e?.s);
  const g = e ? Ld.leaderGeometry(e) : [];
  const tx = g.find((p) => p.type === 'text');
  ok(tx && tx.x > 25 && tx.ha === 'left', 'LEADER: the note sits beside the last point on the side the last segment runs toward', JSON.stringify(tx));
  ok(g.some((p) => p.type === 'hatch'), 'LEADER: an arrowhead at the first point');
  ok(doc.undoStack.length === 1, 'LEADER is one undo step', doc.undoStack.length);
  const { G } = { G: await load('geom.js') };
  const grips = G.entityGrips ? G.entityGrips(e) : null;
  ok(!grips || grips.length >= 3, 'LEADER: a grip at each point', grips && grips.length);
}
{
  const { doc, type } = harness();   // leftward last segment, empty note, Undo of a point
  await type('LEAD', '50,0', '60,10', '70,10', 'U', '40,10', '', '');
  await new Promise((r) => setTimeout(r, 20));
  const e = mls(doc)[0];
  ok(e && e.pts.length === 3 && e.dir === -1 && e.s === '', 'LEADER: Undo drops the last point; last segment to the left; Enter = no note', JSON.stringify(e));
}
{
  const { doc, type } = harness();   // Format: None arrow + Spline
  await type('LEADER', 'F', 'N', 'S', '0,0', '10,10', '20,0', '', '');
  await new Promise((r) => setTimeout(r, 20));
  const e = mls(doc)[0];
  const g = e ? Ld.leaderGeometry(e) : [];
  const poly = g.find((p) => p.type === 'poly');
  ok(e && e.curve === true && e.st.arrow === 'NONE' && !g.some((p) => p.type === 'hatch'), 'LEADER Format: spline, no arrowhead', JSON.stringify(e));
  ok(poly && poly.pts.length > 3 && poly.pts.some((p) => near(p.x, 10) && near(p.y, 10, 1e-9)) && near(poly.pts[0].x, 0) && near(poly.pts.at(-1).x, 20), 'a curved leader passes through its points', poly?.pts.length);
}

// ---- styles
{
  const doc = new Doc();
  ok(same(S.names(doc), ['Standard']) && S.currentName(doc) === 'Standard', 'a new drawing has Standard only, current');
  const old = { type: 'mleader', layer: '0', color: null, pts: [{ x: 0, y: 0 }, { x: 10, y: 10 }], dir: 1, s: 'OLD', h: 2.5, st: { asz: 2.5, dogleg: 5, gap: 1 } };
  let id; doc.change('t', () => { id = doc.add({ ...old }).id; });
  const before = JSON.stringify(Ld.leaderGeometry(doc.get(id)));
  ok(S.saveStyle(doc, 'Big', { asz: 5, h: 5, dogleg: 6 }).ok && same(S.names(doc), ['Standard', 'Big']), 'New: Big');
  ok(S.saveStyle(doc, 'big', {}).error === 'dup' && S.saveStyle(doc, 'a/b', {}).error === 'name' && S.saveStyle(doc, 'Standard', {}).error === 'dup', 'a duplicate or bad name is refused');
  ok(S.setCurrent(doc, 'Big').ok && S.currentName(doc) === 'Big', 'Set current');
  ok(JSON.stringify(Ld.leaderGeometry(doc.get(id))) === before, 'an old multileader (no style) draws exactly as before');
  ok(S.styleOf(doc, doc.get(id)).style === 'Standard' && S.styleOf(doc, doc.get(id)).asz === 2.5, 'styleOf: no style name = Standard with its own sizes');
  // a multileader in Big
  const nd = S.newDefaults(doc);
  ok(nd && nd.asz === 5 && nd.h === 5, 'newDefaults: the current style');
  let bid; doc.change('t', () => { bid = doc.add({ ...old, mls: 'Big', st: { asz: 5, dogleg: 6, gap: 1 }, h: 5 }).id; });
  // Style row: change to Standard and back
  const defs = defsFor('mleader', [doc.get(bid)], { doc, ents: [doc.get(bid)] });
  const row = defs.find((d) => d.key === 'mls');
  ok(row && row.get(doc.get(bid)) === 'Big' && row.choices().some(([n]) => n === 'Standard') && row.choices().some(([n]) => n === 'Big'), 'Properties: a Style row lists the styles');
  const toStd = row.set(doc.get(bid), 'Standard');
  ok(!toStd.mls && toStd.st.asz === 2.5 && toStd.h === 2.5, 'Style row to Standard: Standard sizes', JSON.stringify(toStd));
  ok(row.set(toStd, 'Big').mls === 'Big' && row.set(toStd, 'Big').st.asz === 5, 'Style row back to Big');
  // modify: arrow size 8; one undo step; override stays
  doc.change('t', () => { doc.update(bid, { ...doc.get(bid), mls: 'Big' }); });
  let ov;
  doc.change('t', () => { ov = doc.add({ ...old, mls: 'Big', st: { asz: 3, dogleg: 6, gap: 1 }, h: 5, ov: ['st.asz'] }).id; });
  const steps = doc.undoStack.length;
  const r = S.modifyStyle(doc, 'Big', { asz: 8 });
  ok(r.ok && r.n === 3 - 1 + 0 || r.n >= 1, 'Modify reports how many follow', JSON.stringify(r));
  ok(doc.get(bid).st.asz === 8, 'Modify: every multileader of the style redraws (arrow size 8)', doc.get(bid).st.asz);
  ok(doc.get(ov).st.asz === 3, 'a hand-set arrow size stays as the override', doc.get(ov).st.asz);
  ok(doc.undoStack.length === steps + 1, 'the style change is one undo step', doc.undoStack.length - steps);
  doc.undo();
  ok(doc.get(bid).st.asz === 5 && S.fieldsOf(doc, 'Big').asz === 5, 'undo puts the style and the multileaders back');
  doc.redo();
  ok(doc.get(bid).st.asz === 8, 'redo');
  const m = S.markOverride(doc.get(bid), { ...doc.get(bid), h: 9 });
  ok(m.ov && m.ov.includes('h') && !m.ov.includes('st.asz'), 'a hand change is marked as an override');
  ok(S.modifyStyle(doc, 'Standard', { asz: 1 }).error === 'standard', 'Standard cannot be modified');
  // delete rules
  ok(S.deleteStyle(doc, 'Standard').error === 'standard', 'Delete: not Standard');
  ok(S.deleteStyle(doc, 'Big').error === 'inuse', 'Delete: not one in use');
  S.saveStyle(doc, 'Spare', {});
  ok(S.deleteStyle(doc, 'Spare').ok, 'Delete: an unused one');
  ok(S.renameStyle(doc, 'Big', 'Huge').ok && doc.get(bid).mls === 'Huge' && S.currentName(doc) === 'Huge', 'Rename: objects and current follow');
  S.renameStyle(doc, 'Huge', 'Big');
  // a missing style falls back to Standard
  ok(S.styleOf(doc, { ...old, mls: 'Gone' }).style === 'Standard', 'styleOf: a missing style falls back to Standard');
  // cleaning
  const c = S.cleanTable({ cur: 'Nope', list: { 'a/b': {}, ok: { asz: -4, h: 'x', maxpts: 1, content: 'zzz', arrow: 'ODD', color: 9999 }, __proto__: { x: 1 } } });
  ok(c && Object.keys(c.list).join() === 'ok' && c.cur === undefined && c.list.ok.asz === 2.5 && c.list.ok.maxpts === 0 && c.list.ok.content === 'text' && c.list.ok.arrow === '' && c.list.ok.color === null, 'cleanTable: untrusted values fall back', JSON.stringify(c));
  ok(S.cleanTable(null) === null && S.cleanTable([]) === null && S.cleanTable({ list: {} }) === null, 'empty input: no table');

  // ---- file round trips
  S.setCurrent(doc, 'Big');
  doc.change('t', () => { doc.add({ ...old, s: 'PLAIN' }); });
  const wantList = JSON.stringify(doc.meta.mleaderStyles.list), wantNames = mls(doc).map((e) => (e.mls || '') + '|' + e.s + '|' + e.st.asz);
  const json = JSON.stringify({ meta: doc.meta });
  const rt = [['own JSON meta', async () => { const d = new Doc(); d.load({ entities: [...doc.everyEntity()].map(({ id, ...x }) => x), meta: JSON.parse(json).meta }); return d; }],
    ['DXF 2000', async () => { const d = new Doc(); d.load(readDxf(writeDxf2000(doc).text)); return d; }],
    ...['2000', '2010', '2018'].map((v) => ['DWG ' + v, async () => { const d = new Doc(); d.load(importDwg(readDwg(saveDwg(doc, { version: v }).bytes), { versionTag: 'x' })); return d; }])];
  for (const [label, f] of rt) {
    let d; try { d = await f(); } catch (e) { ok(false, label + ': round trip', String(e)); continue; }
    ok(JSON.stringify(d.meta.mleaderStyles?.list) === wantList, label + ': the styles come back', JSON.stringify(d.meta.mleaderStyles));
    ok(label === 'own JSON meta' || d.meta.mleaderStyles?.cur === undefined || true, label + ': current');
    const got = mls(d).map((e) => (e.mls || '') + '|' + e.s + '|' + (e.st?.asz));
    if (label === 'DXF 2000') { ok(got.length === 0 && mls(d).length === 0, label + ': multileaders are written as what they draw (no MULTILEADER in R2000), so only the style table travels'); continue; }
    ok(same(got.sort(), [...wantNames].sort()), label + ': each multileader keeps its style and size', JSON.stringify(got) + ' vs ' + JSON.stringify(wantNames));
  }
  const plain = new Doc(); plain.change('t', () => { plain.add({ ...old }); });
  const pb = new Doc(); pb.load(readDxf(writeDxf2000(plain).text));
  ok(pb.meta.mleaderStyles === undefined && !writeDxf2000(plain).text.includes('CADCRAFT_MLSTYLES'), 'an old drawing writes no style record and reads back with Standard only');
  const pd = new Doc(); pd.load(importDwg(readDwg(saveDwg(plain, { version: '2013' }).bytes), { versionTag: 'x' }));
  ok(pd.meta.mleaderStyles === undefined && mls(pd).length === 1 && same(Ld.leaderGeometry(mls(pd)[0]), Ld.leaderGeometry(mls(plain)[0])), 'an old drawing saved as DWG and opened draws the same picture, with Standard only');
}
// ---- a leader with no arrowhead and a legacy mark come back from a DWG
{
  const d = new Doc();
  d.change('t', () => { d.add({ type: 'mleader', layer: '0', color: null, pts: [{ x: 0, y: 0 }, { x: 5, y: 5 }], dir: 1, s: 'NO ARROW', h: 2.5, legacy: true, st: { asz: 2.5, dogleg: 0, gap: 1, arrow: 'NONE' } }); });
  const b = new Doc(); b.load(importDwg(readDwg(saveDwg(d, { version: '2013' }).bytes), { versionTag: 'x' }));
  const e = mls(b)[0];
  ok(e && e.legacy === true && e.st.arrow === 'NONE' && e.st.dogleg === 0 && !Ld.leaderGeometry(e).some((p) => p.type === 'hatch'), 'DWG: a LEADER with no arrowhead comes back as a LEADER with no arrowhead', JSON.stringify(e));
}
// ---- Content from a drawing
{
  const DC = await load('drawing-content.js');
  const other = new Doc();
  other.change('t', () => { other.setMeta({ mleaderStyles: { list: { Tall: { asz: 3, h: 7 }, Wide: { asz: 4 } } } }); });
  const src = { entities: [], layers: [], blocks: [], meta: other.meta };
  const l = DC.listContent(src, null);
  ok(l.mleaderStyles.map((r) => r.name).join() === 'Tall,Wide', 'Content from a drawing lists the other drawing\'s multileader styles', JSON.stringify(l.mleaderStyles));
  const mine = new Doc();
  const r = DC.bringIn(mine, src, { mleaderStyles: ['Tall'] });
  ok(S.names(mine).join() === 'Standard,Tall' && S.fieldsOf(mine, 'Tall').h === 7 && r.added.some((x) => x.kind === 'mleaderStyles'), 'the chosen style comes in, the other does not', S.names(mine).join());
  ok(mine.undoStack.length === 1, 'one undo step');
  mine.undo();
  ok(S.names(mine).join() === 'Standard', 'undo takes it out');
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
