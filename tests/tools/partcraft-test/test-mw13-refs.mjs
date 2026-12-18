#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw13-refs.mjs — 0.13 MW.13, add-on API 1.5: edge and vertex references (topo-refs.js) like face references, and add-on
 * features that take faces, edges and vertices as inputs and keep them through rebuilds. Uses the test add-on
 * tools/addons-test/partcraft/zz-refs with the real loader and the mesh kernel; the host is like the app's (History, prepare, rebuild,
 * then the add-ons' changed() hook, which asks for one more rebuild when a reference moved).
 *   node tools/partcraft-test/test-mw13-refs.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const FIX = path.join(REPO, 'tools/addons-test/partcraft/zz-refs');
const ID = 'zz-test.refs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } if (c && process.argv.includes('--verbose')) console.log('  ok: ' + m); };
const section = (s) => console.log('== ' + s);

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const [P, S, K, AF, A, PA, TR] = await Promise.all(['part.js', 'sketch.js', 'kernel.js', 'addon-features.js', 'addons.js', 'addons/partcraft-api.js', 'topo-refs.js'].map((f) => import(DEV + f)));
const mod = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await mod.default(); M.setup();
const near = (a, b, e = 1e-4) => Math.abs(a - b) <= e;
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };
globalThis.document = globalThis.document || { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null };

let part = P.newPart('Refs'), regen = null, selected = null, rebuilds = 0, started = null;
const hist = new P.History();
const rebuild = () => { rebuilds++; AF.prepare(part); regen = K.regenerate(part, M); AF.decorate(part, regen); started?.changed('rebuild'); return regen; };
const commit = (label, fn) => { hist.push(part, label); const r = fn(); rebuild(); return r; };
const host = { get part() { return part; }, get regen() { return regen; }, commit, rebuild, status() {}, renderAll() {} };
const store = new Map();
started = await PA.startAddons({
  host, selection: () => selected, select: (id) => { selected = { kind: 'feature', id }; },
  base: pathToFileURL(path.dirname(FIX) + '/').href, importer: (u) => import(u), verify: async () => false, bundledOnly: false, noGlobal: true,
  storage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  fetchJson: async (u) => { if (/\/index\.json$/.test(u)) return { addons: ['zz-refs'] }; try { return JSON.parse(fs.readFileSync(fileURLToPath(u), 'utf8')); } catch { return null; } },
  packages: A.packageStore(null),
});
const entry = started.loader.entries.get(ID);
section('API version and registration');
ok(PA.PARTCRAFT_API_VERSION === '1.5' && started.loader.apiVersion === '1.5', 'PartCraft add-on API is 1.5');
ok(entry.state === 'active' && AF.registered().map((r) => r.kind).sort().join() === 'dot,pad,rod', 'the add-on (api 1.5) loads and registers rod, pad and dot');
const api = entry.api;
ok(typeof api.view.edges === 'function' && typeof api.view.vertices === 'function' && typeof api.view.pickEdges === 'function' && typeof api.view.pickVertices === 'function' && typeof api.view.resolveEdges === 'function', 'api.view has the edge and vertex calls');

section('a part: a plate, its references listed');
const plate = S.newSketch(); S.addRect(plate, [0, 0], [100, 60]);
const sk = commit('plate sketch', () => P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: plate }));
const e1 = commit('plate', () => P.addFeature(part, 'extrude', { sketch: sk.id, depth: 10 }));
const edges0 = api.view.edges(), verts0 = api.view.vertices();
ok(edges0.length === 12 && verts0.length === 8, `a box has 12 edges and 8 corners (got ${edges0.length}, ${verts0.length})`);
ok(edges0.every((e) => e.kind === 'edge' && e.name === e.faces.join('|') && e.faces.length === 2 && e.a && e.b && e.at.length === 3), 'an edge is named by its two faces (sorted), with its ends and a point on it');
ok(verts0.every((v) => v.kind === 'vertex' && v.faces.length === 3 && v.name === v.faces.join('|')), 'a corner is named by the three faces that meet there');
const endName = e1.id + '.end';
const top = edges0.filter((e) => e.faces.includes(endName) && e.type === 'line' && near(e.len, 100));
ok(top.length === 2, 'two 100 mm edges lie on the end face');
const edge = top.reduce((a, b) => (b.at[1] > a.at[1] ? b : a));
const eref = { kind: 'edge', name: edge.name, faces: edge.faces, at: edge.at };
const corner = verts0.filter((v) => v.faces.includes(endName)).reduce((a, b) => (b.at[0] + b.at[1] < a.at[0] + a.at[1] ? b : a));
const vref = { kind: 'vertex', name: corner.name, at: corner.at };
const endFace = api.view.faces().find((f) => f.name === endName);
const fref = { name: endFace.name, at: endFace.at };

section('resolve: the same rule as faces');
let r = api.view.resolveEdges([eref]);
ok(r.gone === 0 && r.indices.length === 1 && r.found[0].name === edge.name && near(r.found[0].len, 100), 'resolveEdges finds the edge');
r = api.view.resolveVertices([vref]);
ok(r.gone === 0 && r.found[0].at.every((v, i) => near(v, corner.at[i])), 'resolveVertices finds the corner');
ok(api.view.resolveEdges([{ ...eref, name: 'f9.x|f9.y', faces: ['f9.x', 'f9.y'] }]).gone === 1 && api.view.resolveVertices([{ ...vref, name: 'nope' }]).gone === 1, 'a name nothing has is gone, never moved to another');
ok(api.view.resolveEdges([{ nonsense: 1 }]).gone === 1, 'a malformed reference is gone, not an error');
ok(api.view.resolve([fref]).gone === 0, 'face resolve is unchanged');
const marks = []; const fake = { setMarks: (m) => marks.push(m), setHighlight: () => {}, setHover: () => {}, selFilter: { tag: 'orig' } };
started.loader && (api.view.mark([fref, eref, vref]));
ok(true, 'mark with no view does not throw');

section('picking edges and vertices (the app\'s click and hover hooks)');
let got = null;
const off = api.view.pickEdges((p) => { got = p; });
ok(started.hover({ kind: 'edge', edge: edge.index }) === true, 'while picking, hover is taken');
started.pick({ kind: 'face', face: 0 }, null);
ok(got === null, 'a click on a face does nothing while picking edges (and is not passed on)');
ok(started.pick({ kind: 'edge', edge: edge.index }, { shiftKey: true }) === true && got && got.ref.name === edge.name && got.shift && got.index === edge.index && got.ref.faces.join('|') === got.ref.name, 'a click on an edge calls fn with its reference');
off();
ok(started.pick({ kind: 'edge', edge: 0 }) === false, 'stopped: clicks go back to the app');
got = null;
const off2 = api.view.pickVertices((p) => { got = p; });
started.pick({ kind: 'point', p: corner.at.map((v) => v + 0.001) }, null);
ok(got && got.ref.kind === 'vertex' && got.ref.name === corner.name, 'a click on a corner calls fn with the vertex reference');
got = null; started.pick({ kind: 'point', p: [1e4, 1e4, 1e4] }, null);
ok(got === null, 'a point far from every corner picks nothing');
off2();

section('feature inputs: validation');
ok(throws(() => api.features.add('rod', { inputs: { edge: [fref] } }), /does not fit/), 'a face reference in an edge input is refused');
ok(throws(() => api.features.add('rod', { inputs: { edge: [eref, eref] } }), /does not fit/), 'more references than max are refused');
ok(throws(() => api.features.add('rod', { inputs: { edge: [{ kind: 'edge', name: 'a|b', faces: ['a', 'c'], at: [0, 0, 0] }] } }), /does not fit/), 'an edge reference whose name is not its two faces is refused');
ok(throws(() => AF.register({ id: 'x.y', name: 'X' }, { name: 'bad', label: 'Bad', build() {}, inputs: [{ key: 'e', label: 'e', type: 'edge', max: 99 }] }), /max/), 'max above the limit is refused at register');
ok(hist.undoStack.length === 2, 'no undo step was made by the refusals');

section('an edge input follows an upstream edit');
const steps = hist.undoStack.length;
const rid = api.features.add('rod', { inputs: { edge: [eref], radius: 1 } });
const rod = () => P.featureById(part, rid);
const tool = () => rod().out.tools[0].solid;
ok(!!rid && hist.undoStack.length === steps + 1 && regen.results.get(rid).status === 'ok', 'the rod feature is added in one undo step and builds');
ok(tool().type === 'cylinder' && near(tool().h, 100) && near(tool().at[2], 10), `its cylinder lies along the edge (h ${tool().h}, z ${tool().at[2]})`);
ok(rod().inputs.edge[0].name === edge.name && typeof rod().refs === 'string', 'the reference is kept in the feature, with a refs stamp');
ok(regen.faces.some((f) => f.name === rid + '.addon:0-wall'), 'its faces are named (a later feature may refer to them)');
const before = rebuilds;
commit('thicker plate', () => { P.featureById(part, e1.id).depth = 25; });
ok(near(tool().at[2], 25) && near(tool().h, 100), `the plate got thicker: the rod moved with its edge (z ${tool().at[2]})`);
ok(rebuilds - before === 2, `one extra rebuild followed the moved reference (${rebuilds - before} rebuilds in all)`);
const stampNow = rod().stamp;
rebuild();
ok(rod().stamp === stampNow && rebuilds - before === 3, 'and then it holds: no more rebuilds');
commit('narrower plate', () => { const g = P.featureById(part, sk.id).sketch; const xs = g.entities.filter((e) => e.type === 'point'); for (const p of xs) if (p.x > 50) p.x = 80; });
ok(near(tool().h, 80) && near(tool().at[2], 25), `the plate got narrower: the rod is 80 mm now (h ${tool().h})`);
section('gone, suppressed, later, undo');
commit('suppress plate', () => { P.featureById(part, e1.id).suppressed = true; });
ok(regen.results.get(rid).status === 'error' || regen.results.get(rid).status === 'skipped' || !!rod().fail, `with the plate suppressed the edge is gone: the feature says so (${rod().fail || regen.results.get(rid).status})`);
commit('unsuppress plate', () => { delete P.featureById(part, e1.id).suppressed; });
ok(!rod().fail && near(tool().h, 80) && regen.results.get(rid).status === 'ok', 'unsuppressed: the same reference resolves again, no picking needed');
hist.undo(part); rebuild();
ok(!!rod().fail, 'undo of the unsuppress: the plate is suppressed again and the edge is gone again');
hist.redo(part); rebuild();
ok(!rod().fail && near(tool().h, 80), 'redo: the edge is back');
commit('move before the plate', () => P.moveFeature(part, rid, 0));
ok(!!rod().fail && /gone/.test(rod().fail), 'a feature above the one that makes its edge cannot use it: gone');
commit('move back', () => P.moveFeature(part, rid, part.features.length - 1));
ok(!rod().fail, 'moved back below it: resolves');

section('faces and vertices as inputs');
const pid = api.features.add('pad', { inputs: { face: [fref], height: 5 } });
const pad = () => P.featureById(part, pid);
ok(!!pid && regen.results.get(pid).status === 'ok' && near(pad().out.tools[0].solid.axis[2], 1) && near(pad().out.tools[0].solid.at[2], 25), 'a face input: the pad stands on the end face (normal +z, z 25)');
commit('plate again', () => { P.featureById(part, e1.id).depth = 12; });
ok(near(pad().out.tools[0].solid.at[2], 12), 'the face moved with the plate: the pad followed (z 12)');
const did = api.features.add('dot', { inputs: { corner: [vref] } });
const dot = () => P.featureById(part, did);
const c0 = dot().out.tools[0].solid;
ok(near((c0.min[2] + c0.max[2]) / 2, 12), 'a vertex input: the peg sits on the corner');
commit('plate deeper', () => { P.featureById(part, e1.id).depth = 30; });
ok(near((dot().out.tools[0].solid.min[2] + dot().out.tools[0].solid.max[2]) / 2, 30) && near(pad().out.tools[0].solid.at[2], 30), 'the corner and the face both moved with the plate');
ok(api.features.list().find((x) => x.id === did).inputs.corner[0].name === corner.name, 'features.list gives the references');

section('the file: version 8, read back, untrusted data');
ok(P.fileVersion(part) === 8 && P.uses013(part), 'a part with a reference input says file version 8 (the released reader, 7, refuses it)');
const j = JSON.parse(P.toJSON(part));
const back = P.readPart(j);
ok(P.featureById(back, rid).inputs.edge[0].name === edge.name && P.featureById(back, rid).refs === rod().refs, 'it reads back with the references and the stamp');
const plain = P.newPart('plain'); const fb = P.addFeature(plain, 'addonfeature', { addon: ID, kind: 'rod', v: 1, label: 'Edge rod', addonName: 'x', by: '1', inputs: { radius: 1 } });
ok(P.fileVersion(plain) === 7, 'an add-on feature with no reference stays version 7');
const bad = JSON.parse(P.toJSON(part)); P.featureById(bad, rid).inputs.edge = [{ name: 'a b', at: [0, 0, 0] }];
ok(throws(() => P.readPart(bad)), 'a reference with a bad name is refused when reading a file');
const bad2 = JSON.parse(P.toJSON(part)); P.featureById(bad2, rid).inputs.edge = Array.from({ length: 21 }, () => ({ name: 'a|b', at: [0, 0, 0] }));
ok(throws(() => P.readPart(bad2)), 'too many references are refused when reading a file');

section('without the add-on: the stored shape stays');
const noPrep = K.regenerate(back, M);   // no prepare(): nobody builds the add-on features, the kernel reads the stored shapes
ok(['rod', 'pad', 'dot'].every((k) => noPrep.results.get(back.features.find((f) => f.kind === k).id).status === 'ok') && noPrep.faces.some((f) => f.name.includes('.addon:')), 'the part with reference inputs builds from the stored shapes alone');
section('MW.922: the names of a script (topo-names.js) lead to the same records');
{
  const TN = await import(DEV + 'topo-names.js');
  const t = TR.tables(regen), all = TN.namedTopology(part, regen);
  ok(all.faces.length === t.faces.length && all.edges.length === t.edges.length, 'one name per referable face and edge');
  ok(all.faces.every((f) => TR.find('face', t, f.ref)?.name === f.ref.name) && all.edges.every((e) => TR.find('edge', t, { name: [...e.ref.faces].sort().join('|'), at: e.ref.at })), 'every ref is found again');
  const side = all.faces.find((f) => /\.side:L1$/.test(f.name));
  ok(side && TN.faceByName(part, regen, side.name).name === side.ref.name && TN.faceByName(part, regen, side.ref.name).name === side.ref.name, 'by shown name and by internal name');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
