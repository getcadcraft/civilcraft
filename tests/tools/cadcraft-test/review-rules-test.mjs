#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** Review rules on a compare result (MW.449), engine only.   node tools/cadcraft-test/review-rules-test.mjs */
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { compareDrawings } = await load('drawing-compare.js');
const R = await load('review-rules.js');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };

let nid = 1;
const mk = (list) => ({ model: new Map(list.map((e) => { const x = { id: nid++, ...e }; return [x.id, x]; })), layouts: [], blocks: new Map(), layers: new Map() });
const ents = (d) => [...d.model.values()];
const wall = (x = 0, layer = 'WALL') => { const y = { WALL: 0, STRUCT: 2000, OTHER: 4000, JUNK: 6000 }[layer] ?? 0; return { type: 'line', x1: x, y1: y, x2: x + 5000, y2: y, layer }; };
const dim = (x2, text = '') => ({ type: 'dim', kind: 'linear', layer: 'DIM', p1: { x: 0, y: 0 }, p2: { x: x2, y: 0 }, loc: { x: 0, y: -500 }, rot: 0, text, st: {} });
const txt = (s, x, y) => ({ type: 'text', x, y, h: 250, s, layer: 'TEXT', rot: 0 });
const cloud = (x1, y1, x2, y2) => ({ type: 'poly', closed: true, layer: 'REV-CLOUD', pts: [{ x: x1, y: y1, b: 0 }, { x: x2, y: y1, b: 0 }, { x: x2, y: y2, b: 0 }, { x: x1, y: y2, b: 0 }] });
const only = (kind, over = {}) => R.defaultSet().map((r) => ({ ...r, on: r.kind === kind, ...(r.kind === kind ? over : {}) }));
const run = (A, B, set, extra = {}) => R.runReview(compareDrawings(A, B), { space: '', blocksA: A.blocks, blocksB: B.blocks, newer: ents(B), allowedLayers: [], lockedLayers: [], gap: 600, ...extra }, set);

// the ten kinds are there, the default set is clean
ok(R.KINDS.length === 10 && R.defaultSet().length === 10, 'ten rule kinds, default set of ten');
ok(R.cleanSet(R.defaultSet()).length === 10, 'default set is clean');

// layerChange
{ const A = mk([wall(0, 'STRUCT'), wall(100, 'WALL')]), B = mk([{ ...wall(0, 'STRUCT'), x2: 5600 }, wall(100, 'WALL')]);
  const f = run(A, B, only('layerChange', { settings: { layers: ['struct'], locked: false } }));
  ok(f.length === 1 && f[0].detail.layer === 'STRUCT', 'layerChange: named layer only', f.length);
  const g = run(A, B, only('layerChange', { settings: { layers: [], locked: true } }), { lockedLayers: ['WALL'] });
  ok(g.length === 0, 'layerChange: locked layer unchanged -> nothing', g.length); }
// moveFar
{ const A = mk([wall(0), wall(0, 'OTHER')]), B = mk([{ ...wall(300) }, wall(0, 'OTHER')]);
  ok(run(A, B, only('moveFar', { settings: { distance: 100 } })).length === 1, 'moveFar: 300 > 100');
  ok(run(A, B, only('moveFar', { settings: { distance: 300 } })).length === 0, 'moveFar: 300 not > 300');
  ok(run(A, B, only('moveFar', { settings: { distance: 100 } }))[0].detail.distance === 300, 'moveFar: distance 300'); }
// dimValue both ways
{ const A = mk([dim(5000)]), B = mk([{ ...dim(5000), text: '5200' }]);
  const f = run(A, B, only('dimValue'));
  ok(f.length === 1 && f[0].detail.way === 'value', 'dimValue: typed-over value, same points', JSON.stringify(f.map((x) => x.detail)));
  const C = mk([{ ...dim(5000), text: '5000' }]), D = mk([{ ...dim(5000), text: '5000', p2: { x: 5000, y: 300 }, loc: { x: 0, y: -500 } }]);
  const g = run(C, D, only('dimValue'));
  ok(g.length === 0 || g[0].detail.way === 'points', 'dimValue: other way is points');
  const E = mk([dim(5000)]), F = mk([dim(5300)]);
  ok(run(E, F, only('dimValue')).length === 0, 'dimValue: points and value both followed -> nothing'); }
// dimOverride
{ const A = mk([dim(5000)]), B = mk([{ ...dim(5000), text: '5200' }]), C = mk([{ ...dim(5000), text: '<>' }]);
  ok(run(A, B, only('dimOverride')).length === 1, 'dimOverride: new typed text');
  ok(run(A, C, only('dimOverride')).length === 0, 'dimOverride: <> is not an override'); }
// titleText
{ const A = mk([txt('REV A', 9000, 100), txt('note', 100, 100)]), B = mk([txt('REV B', 9000, 100), txt('note2', 100, 100)]);
  const set = only('titleText', { settings: { region: { minX: 8000, minY: 0, maxX: 10000, maxY: 500 }, block: '' } });
  const f = run(A, B, set);
  ok(f.length === 1 && f[0].detail.to === 'REV B', 'titleText: only inside region', f.length);
  ok(run(A, B, only('titleText')).length === 0, 'titleText: no region marked and no corner known -> idle');
  const corner = R.defaultTitleRegion({ minX: 0, minY: 0, maxX: 10000, maxY: 4000 });
  const g = run(A, B, only('titleText'), { titleRegion: corner });
  ok(corner.minX === 7000 && corner.maxY === 1000 && g.length === 1 && g[0].detail.to === 'REV B', 'titleText: no region marked -> the lower right corner'); }
// removedLayer
{ const A = mk([wall(0, 'STRUCT'), wall(100, 'WALL')]), B = mk([wall(100, 'WALL')]);
  const f = run(A, B, only('removedLayer', { settings: { layers: ['STRUCT'] } }));
  ok(f.length === 1 && f[0].idsOld.length === 1 && f[0].ids.length === 0, 'removedLayer: the STRUCT object only'); }
// offStandard
{ const A = mk([wall(0)]), B = mk([wall(0), wall(900, 'JUNK'), wall(1900, 'WALL')]);
  ok(run(A, B, only('offStandard'), { allowedLayers: ['WALL'] }).length === 1, 'offStandard: JUNK only');
  ok(run(A, B, only('offStandard'), { allowedLayers: [] }).length === 0, 'offStandard: no standards layers -> idle'); }
// blockSwap
{ const A = mk([{ type: 'insert', name: 'DOOR1', x: 0, y: 0, layer: 'DOOR', sx: 1, sy: 1, rot: 0 }]), B = mk([{ type: 'insert', name: 'DOOR2', x: 0, y: 0, layer: 'DOOR', sx: 1, sy: 1, rot: 0 }]);
  const f = run(A, B, only('blockSwap'));
  ok(f.length === 1 && f[0].detail.to === 'DOOR2', 'blockSwap: swapped', f.length); }
// noCloud / emptyCloud
{ const A = mk([wall(0), wall(0, 'FAR')].map((e, i) => (i ? { ...e, y1: 9000, y2: 9000 } : e))), moved = (e, dy) => ({ ...e, y1: e.y1 + dy, y2: e.y2 + dy });
  const base = ents(A);
  const B = mk([moved(base[0], 100), moved(base[1], 100), cloud(-200, -200, 5200, 300)]);
  const f = run(A, B, only('noCloud'));
  ok(f.length === 1 && f[0].box.minY > 8000, 'noCloud: the uncovered change only', f.length);
  const C = mk([base[0], base[1], cloud(-200, -200, 5200, 300)]);
  ok(run(A, C, only('emptyCloud')).length === 1, 'emptyCloud: cloud with nothing inside');
  ok(run(A, B, only('emptyCloud')).length === 0, 'emptyCloud: cloud round a change -> nothing'); }
// switch off, weights, sort
{ const A = mk([wall(0, 'STRUCT'), txt('x', 100, 100)]), B = mk([{ ...txt('y', 100, 100) }]);
  const set = R.defaultSet().map((r) => (r.kind === 'removedLayer' ? { ...r, weight: 'note' } : r.kind === 'noCloud' ? { ...r, weight: 'warn' } : r));
  const f = run(A, B, set);
  ok(f.length >= 2 && f.every((x, i) => i === 0 || R.WEIGHTS.indexOf(f[i - 1].weight) <= R.WEIGHTS.indexOf(x.weight)), 'sorted stops first, then warn, then note', f.map((x) => x.weight).join());
  ok(run(A, B, set.map((r) => ({ ...r, on: false }))).length === 0, 'all off -> nothing'); }
// accept, counts, carry
{ const A = mk([wall(0, 'STRUCT')]), B = mk([]);
  let f = run(A, B, only('removedLayer')); const c0 = R.counts(f);
  ok(c0.stop === 1 && c0.open === 1, 'counts: one stop');
  ok(R.acceptFinding(f, f[0].key, '  ', 'u', 'd')[0].accepted === undefined, 'accept needs a reason');
  f = R.acceptFinding(f, f[0].key, 'kept on purpose', 'jo', '2026-12-09');
  ok(f.length === 1 && f[0].accepted.reason === 'kept on purpose' && R.counts(f).open === 0 && R.counts(f).stop === 0, 'accepted stays in the list, count falls');
  const again = R.carryAccepted(run(A, B, only('removedLayer')), f);
  ok(again[0].accepted?.reason === 'kept on purpose', 'accepted carried through a new run');
  const back = R.cleanRecord(JSON.parse(JSON.stringify({ other: { name: 'rev-B.dwg', date: '2026-12-01' }, ran: '2026-12-09', findings: f })));
  ok(back && back.findings.length === 1 && back.findings[0].accepted.reason === 'kept on purpose' && back.other.name === 'rev-B.dwg', 'findings round trip');
  ok(R.cleanRecord({ findings: [{ kind: 'bogus' }] }) === null, 'findings record: junk dropped'); }
// rule set file
{ const s = R.defaultSet(); s[1].on = false; s[0].settings.layers = ['STRUCT']; s[0].settings.locked = false;
  const back = R.setFromText(R.setToText(s));
  ok(back && back.length === 10 && back[1].on === false && back[0].settings.layers[0] === 'STRUCT' && back[0].settings.locked === false, 'rule set file round trip');
  ok(R.setFromText('{"format":"x"}') === null && R.setFromText('nope') === null, 'rule set file: wrong format refused');
  ok(R.cleanSet([{ kind: 'moveFar', settings: { distance: -5 }, weight: 'zzz' }, { kind: 'evil' }])?.[0].settings.distance === 0, 'cleanSet: negative distance clamped, unknown kind dropped'); }
// csv
{ const A = mk([wall(0, 'STRUCT')]), B = mk([]); const f = run(A, B, only('removedLayer'));
  const csv = R.findingsCsv(f, { head: ['Weight', 'Rule', 'What', 'x1', 'y1', 'x2', 'y2', 'Accepted'], weight: (w) => w, rule: (k) => k, detail: () => '=cmd, "q"', accepted: 'Accepted' });
  ok(csv.split('\r\n').length === 3 && csv.includes("\"'=cmd, \"\"q\"\"\""), 'csv: quoted and formula-safe'); }
// the drawing keeps the findings: DXF R12, DXF 2000, DWG
{ const { Doc } = await load('doc.js'); const { readDxf, writeDxf } = await load('dxf.js'); const { writeDxf2000 } = await load('dxf2000.js');
  const { saveDwg } = await load('dwg-save.js'); const { readDwg } = await load('dwg/read.js'); const { importDwg } = await load('dwg-import.js');
  const A = mk([wall(0, 'STRUCT')]), B = mk([]);
  let f = run(A, B, only('removedLayer')); f = R.acceptFinding(f, f[0].key, 'kept, see RFI 12', 'jo', '2026-12-09');
  const src = new Doc(); src.change('x', () => { src.add({ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0, layer: '0' }); src.setMeta({ standards: { files: [], ignored: [], review: { other: { name: 'rev-B.dwg', date: '2026-12-01' }, ran: '2026-12-09', findings: f } } }); });
  for (const [how, make] of [['DXF R12', () => readDxf(writeDxf(src).text)], ['DXF 2000', () => readDxf(writeDxf2000(src).text)], ['DWG', () => { const b = saveDwg(src).bytes; return importDwg(readDwg(b), { versionTag: new TextDecoder().decode(b.subarray(0, 6)) }); }]]) {
    const d = new Doc(); d.load(make());
    const r = d.meta.standards?.review;
    ok(r && r.other.name === 'rev-B.dwg' && r.findings.length === 1 && r.findings[0].accepted?.reason === 'kept, see RFI 12' && r.findings[0].key === f[0].key, how + ': findings and the accepted one come back', JSON.stringify(r)?.slice(0, 120));
  } }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
