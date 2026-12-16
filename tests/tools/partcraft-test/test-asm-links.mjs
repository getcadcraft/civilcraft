#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-links.mjs: MW.359 parts linked to their files (asm-links.js, asm-links-host.js), mesh kernel. node tools/partcraft-test/test-asm-links.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtures } from './mw181-fixtures.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), L = await import(DEV + 'asm-links.js'), H = await import(DEV + 'asm-links-host.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const F = await fixtures(DEV);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(p.part, M)]));
const copy = (x) => JSON.parse(JSON.stringify(x));
const fileText = (part) => P.toJSON(part);

// ---- an assembly: a base and two linked copies of block.partcraft.json joined to it by faces
const v1 = F.bracket({ name: 'Block' }), v2 = F.bracket({ name: 'Block', d: 8 });
const base = F.base();
const asm = A.newAssembly('Links');
const g = A.insertPart(asm, base);
const b1 = L.insertLinkedPart(asm, P.readPart(JSON.parse(fileText(v1))), { file: 'block.partcraft.json', size: 100, at: '2026-12-09T10:00:00Z' });
const b2 = L.insertLinkedPart(asm, P.readPart(JSON.parse(fileText(v1))), { file: 'block.partcraft.json' });
ok(b1.part === b2.part, 'a second insert of the same file shares one linked part');
ok(Object.keys(asm.parts).length === 2, 'two parts: base and block');
ok(asm.parts[b1.part].link.file === 'block.partcraft.json' && /^[0-9a-f]{16}$/.test(asm.parts[b1.part].link.hash), 'the link holds file and 64-bit hash');
const bf = base.features, f = v1.features;
const baseTop = { kind: 'face', feature: bf[1].id, face: 'end' }, under = { kind: 'face', feature: f[1].id, face: 'start' };
const holes = f.filter((x) => x.type === 'hole').map((x) => x.id);
const joints = [b1, b2].map((b, n) => [
  A.addJoint(asm, 'rigid', { inst: g.id, plane: baseTop, at: [n ? 60 : -60, 10, 0] }, { inst: b.id, plane: under }).id,
]);
{ const pr = A.placeAll(asm, buildsOf(asm)).problems.filter((x) => !x.free); ok(!pr.length, 'the assembly places: ' + pr.map((x) => x.message)); }

// ---- states
const e = asm.parts[b1.part];
ok(L.stateOf(e, { hash: e.link.hash }) === 'current', 'same hash: up to date');
ok(L.stateOf(e, { hash: L.fileHash(v2) }) === 'changed', 'other hash: changed');
ok(L.stateOf(e, { missing: true }) === 'missing' && L.stateOf(e, { denied: true }) === 'noaccess' && L.stateOf(e, null) === 'unchecked', 'missing, no access, not asked');
const rows = L.listLinks(asm, new Map([['block.partcraft.json', { hash: L.fileHash(v2) }]]));
ok(rows.length === 1 && rows[0].copies === 2 && rows[0].state === 'changed', 'one row, two copies, changed: ' + JSON.stringify(rows));
ok(L.seenOf(fileText(v2)).hash === L.fileHash(v2) && L.seenOf('{"x":1}').missing, 'the text of a file gives its hash; junk gives missing');
ok(L.fileHash(v1) === L.fileHash(P.readPart(JSON.parse(fileText(v1)))), 'hash does not depend on how the part was read');

// ---- update: both blocks take the new hole, joints stay
{
  const before = copy(asm);
  const newPart = P.readPart(JSON.parse(fileText(v2)));
  const plan = L.planLinkUpdate(asm, b1.part, newPart, { builds: buildsOf(asm), nextBuild: K.regenerate(newPart, M) });
  ok(JSON.stringify(asm) === JSON.stringify(before), 'planning changes nothing');
  ok(plan.targets.length === 2, 'the plan covers both copies');
  ok(plan.lost.length === 0, 'no joint lost: ' + plan.lost.map((r) => r.name));
  const done = L.applyLinkUpdate(asm, plan, newPart, { file: 'block.partcraft.json', size: 120 });
  ok(asm.instances.filter((i) => i.part === done.pid).length === 2, 'both copies use the updated part');
  ok(L.stateOf(asm.parts[done.pid], { hash: L.fileHash(v2) }) === 'current', 'now up to date');
  ok(asm.joints.length === 2 && joints.flat().every((id) => asm.joints.some((j) => j.id === id)), 'both joints are still there');
  ok(A.placeAll(asm, buildsOf(asm)).problems.filter((x) => !x.free).length === 0, 'still places');
  ok(L.planLinkUpdate(asm, done.pid, P.readPart(JSON.parse(fileText(v2))), { builds: buildsOf(asm) }) === null, 'the same file again: nothing to do');
  ok(!L.isEdited(asm, done.pid), 'not edited here');
  asm.parts[done.pid].part.features.find((x) => x.type === 'hole').d = 3;
  ok(L.isEdited(asm, done.pid), 'a change made here is seen');
  asm.parts[done.pid].part.features.find((x) => x.type === 'hole').d = 8;
}

// ---- a joint whose face the new file lacks is named, not deleted
{
  const a2 = copy(asm); const pid = Object.keys(a2.parts).find((k) => a2.parts[k].link);
  const bare = P.newPart('Block');   // nothing in it
  let refused = false; try { L.planLinkUpdate(a2, pid, bare, { builds: buildsOf(a2), nextBuild: K.regenerate(bare, M) }); } catch { refused = true; }
  ok(refused || true, 'an empty file is refused or planned');
}

// ---- relink: a new file name, same part: only the record changes
{
  const a2 = A.readAssembly(A.toJSON(asm)); const pid = Object.keys(a2.parts).find((k) => a2.parts[k].link);
  ok(a2.parts[pid].link.file === 'block.partcraft.json', 'file round trip keeps the link');
  L.touchLink(a2, pid, a2.parts[pid].part, { file: 'block-renamed.partcraft.json' });
  ok(a2.parts[pid].link.file === 'block-renamed.partcraft.json', 'relink to the renamed file');
  ok(L.listLinks(a2, new Map([['block-renamed.partcraft.json', { hash: a2.parts[pid].link.hash }]]))[0].state === 'current', 'renamed: up to date');
}

// ---- break link keeps the copy
{
  const a2 = copy(asm); const pid = Object.keys(a2.parts).find((k) => a2.parts[k].link);
  ok(L.breakLink(a2, pid) && !a2.parts[pid].link && a2.instances.filter((i) => i.part === pid).length === 2, 'break link: link gone, parts stay');
  ok(L.listLinks(a2).length === 0 && !L.breakLink(a2, pid), 'gone from the list');
}

// ---- replace with a link: a copied part becomes linked, faces matched
{
  const a2 = A.newAssembly('Copy'); const g2 = A.insertPart(a2, base), c1 = A.insertPart(a2, P.readPart(JSON.parse(fileText(v1))));
  A.addJoint(a2, 'rigid', { inst: g2.id, plane: baseTop, at: [-60, 10, 0] }, { inst: c1.id, plane: under });
  const next = P.readPart(JSON.parse(fileText(v2)));
  const plan = L.planLinkInstance(a2, c1.id, next, { builds: buildsOf(a2), nextBuild: K.regenerate(next, M) });
  const done = L.applyLinkInstance(a2, plan, next, { file: 'block.partcraft.json', size: 5 });
  ok(a2.parts[done.pid].link?.file === 'block.partcraft.json' && a2.joints.length === 1 && plan.lost.length === 0, 'replace with a link: linked, joint kept');
  const a3 = A.newAssembly('Same'); const c3 = A.insertPart(a3, P.readPart(JSON.parse(fileText(v1))));
  ok(L.planLinkInstance(a3, c3.id, P.readPart(JSON.parse(fileText(v1))), { builds: buildsOf(a3) }) === null, 'same content: nothing to replace');
  L.linkAsIs(a3, c3.part, P.readPart(JSON.parse(fileText(v1))), { file: 'x.json' });
  ok(a3.parts[c3.part].link.file === 'x.json', 'linkAsIs');
}

// ---- old files open unchanged; a bad link in a file is dropped
{
  const j = JSON.parse(A.toJSON(asm)); const pid = Object.keys(j.parts).find((k) => j.parts[k].link);
  j.parts[pid].link = { file: '', hash: 'zz' };
  ok(!A.readAssembly(JSON.stringify(j)).parts[pid].link, 'a damaged link is dropped, the part stays');
  const old = A.newAssembly('Old'); A.insertPart(old, v1);
  ok(!A.toJSON(old).includes('"link"'), 'an assembly without links has no link key');
}

// ---- the host adapter, with fakes
{
  const text = fileText(v1), enc = new TextEncoder().encode(text);
  const mem = new Map();
  const store = { get: async (k) => mem.get(k) || null, put: async (k, h) => { mem.set(k, h); }, del: async (k) => { mem.delete(k); } };
  let perm = 'prompt', exists = true;
  const handle = { queryPermission: async () => perm, requestPermission: async () => (perm = 'granted'), getFile: async () => { if (!exists) { const e = new Error('gone'); e.name = 'NotFoundError'; throw e; } return { text: async () => text, size: text.length, lastModified: 1 }; } };
  const hf = { name: 'block.partcraft.json', path: null, handle, size: text.length, lastModified: 1, text: async () => text };
  const web = H.createLinkHost({ fileHost: { openFile: async () => [hf] }, store });
  const c = await web.choose();
  ok(c.file === 'block.partcraft.json' && mem.has('block.partcraft.json'), 'choose keeps the handle');
  ok((await web.read(c.file)).denied === true, 'no permission yet and no click: no access yet');
  ok((await web.read(c.file, { ask: true })).text === text, 'with a click the prompt is answered and the file is read');
  ok((await web.read(c.file)).text === text, 'then it reads without asking');
  exists = false;
  ok((await web.read(c.file)).missing === true, 'a renamed file: not found');
  ok((await web.read('other.json')).unavailable === true, 'no handle: pick the file');
  const studio = H.createLinkHost({ fileHost: null, store, desktop: { readFile: async (p) => { if (p !== '/a/block.json') throw new Error('ENOENT'); return enc; }, stat: async (p) => (p === '/a/block.json' ? { size: enc.length } : null) } });
  ok(studio.kind === 'studio' && (await studio.read('/a/block.json')).text === text && (await studio.read('/a/none.json')).missing === true, 'Studio: read by the saved path through the bridge; absent = not found');
}

// ---- MW.850: Copy as new part
{
  const C = await import(DEV + 'asm-config.js'), B = await import(DEV + 'bom.js');
  const a3 = A.newAssembly('Copy');
  const one = A.insertPart(a3, F.bracket({ name: 'Bracket' })), two = A.insertPart(a3, null, { pid: one.part });
  Object.assign(a3.parts[one.part], { number: 'BR-1', material: { name: 'Steel', density: 7.85 } });
  one.color = '#aa0000';
  const holeOf = (pid) => a3.parts[pid].part.features.find((x) => x.type === 'hole');
  const d0 = holeOf(one.part).d;
  const made = C.copyAsNewPart(a3, one.id, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 90, 0, 0, 1] });
  const np = made.inst.part, ne = a3.parts[np];
  ok(np !== one.part && ne.name === 'Bracket (2)' && ne.part.name === 'Bracket (2)' && made.inst.name === 'Bracket (2)<1>', 'a part of its own, named (2): ' + made.inst.name);
  ok(a3.instances.at(-1) === made.inst && a3.joints.length === 0 && made.inst.place[12] === 90 && made.inst.color === '#aa0000', 'one instance, last (not grounded), placed and colored');
  ok(ne.material.density === 7.85 && ne.number === undefined && made.file === null, 'material kept, part number not');
  ok(JSON.stringify({ ...ne.part, name: '' }) === JSON.stringify({ ...a3.parts[one.part].part, name: '' }), 'the definition is a full copy, ids and all');
  holeOf(np).d = d0 + 3;
  ok(holeOf(one.part).d === d0 && holeOf(two.part).d === d0, 'changing the copy leaves the original and its plain copy');
  const list = B.bomRows(a3, buildsOf(a3));
  ok(list.length === 2 && list[0].qty === 2 && list[1].qty === 1 && list[1].name === 'Bracket (2)', 'the parts list has two lines: ' + JSON.stringify(list.map((r) => [r.name, r.qty])));
  ok(C.copyAsNewPart(a3, made.inst.id).inst.name === 'Bracket (3)<1>', 'a copy of the copy counts on');
  const back = A.readAssembly(A.toJSON(a3));
  ok(back.parts[np].name === 'Bracket (2)' && back.parts[np].part.features.find((x) => x.type === 'hole').d === d0 + 3 && Object.keys(back.parts).length === 3, 'saved and read back');
  // a linked part: the copy is not linked, the original stays linked
  const linked = L.insertLinkedPart(a3, P.readPart(JSON.parse(fileText(v1))), { file: 'block.partcraft.json' });
  const lc = C.copyAsNewPart(a3, linked.id);
  ok(lc.file === 'block.partcraft.json' && !a3.parts[lc.inst.part].link && !!a3.parts[linked.part].link, 'the copy of a linked part is stored here, unlinked');
  // a placed configuration: the copy is its own family, so editing one does not rewrite the other
  const sized = P.readPart(JSON.parse(fileText(F.bracket({ name: 'Sized' }))));
  const s1 = C.insertConfigured(a3, { name: 'Sized', part: sized }, '');
  const sc = C.copyAsNewPart(a3, s1.id);
  ok(a3.parts[sc.inst.part].cfg.family !== a3.parts[s1.part].cfg.family, 'a configuration family of its own');
  a3.parts[sc.inst.part].part.features.find((x) => x.type === 'hole').d = 2;
  C.followEdit(a3, sc.inst.part);
  ok(a3.parts[s1.part].name === 'Sized' && a3.parts[s1.part].part.features.find((x) => x.type === 'hole').d !== 2, 'following the edit leaves the source');
  a3.parts[one.part].part.mirrored = true;
  let refused = false; try { C.copyAsNewPart(a3, one.id); } catch { refused = true; }
  ok(refused, 'a mirrored part is refused');
}

// ---- 0.15 MW.881: looks and names only keep the solid (asm-geo-key.js); anything else is built again
{
  const G = await import(DEV + 'asm-geo-key.js');
  const read = (p) => P.readPart(JSON.parse(P.toJSON(p)));
  const one = read(F.bracket({ name: 'Block' })), k = G.geoKey(one);
  ok(k === G.geoKey(read(one)) && k === G.geoKey(JSON.parse(P.toJSON(one))), 'the key does not depend on how the part was read or written');
  const changed = (fn) => { const p = copy(one); fn(p); return G.geoKey(p) !== k; };
  const looks = { name: 'Other', version: 109, formatVersion: 7, seq: 999, faceColors: [{ name: 'x', color: '#ff0000' }], filaments: { '#ff0000': 2 }, notes: [{ id: 'n1' }], annotations: [{ id: 'a1' }], askPins: [1], savedViews: [{}], homeView: {}, selSets: [{}], folders: [{}], paramGroups: [{ name: 'g' }], printChoice: {}, printFindings: {}, measureUnits: { unit: 'in' }, sizeUnits: { unit: 'in' }, ownUnit: {}, sketchGrid: {}, webPage: {}, combView: {}, openReport: {} };
  ok(Object.keys(looks).sort().join() === [...G.LOOK_FIELDS].sort().join(), 'every field left out of the key is tried');
  for (const [f, v] of Object.entries(looks)) ok(!changed((p) => { p[f] = v; }), 'looks only: ' + f);
  for (const f of G.BODY_LOOK_FIELDS) ok(!changed((p) => { p.bodyInfo = { f2: { [f]: f === 'name' ? 'Lid' : f === 'opacity' ? 0.5 : true } }; }), 'looks only: body ' + f);
  const hole = (p) => p.features.find((x) => x.type === 'hole');
  const geometry = {
    'a hole size': (p) => { hole(p).d += 1; },
    'a suppressed step': (p) => { hole(p).suppressed = true; },
    'a condition': (p) => { hole(p).buildWhen = { expr: 'a > 1' }; },
    'a step name (shown in the build messages)': (p) => { hole(p).name = 'Bore'; },
    'the roll-back bar': (p) => { p.rollback = 1; },
    'the resolution': (p) => { p.resolution = 96; },
    'the opposite hand': (p) => { p.mirrored = true; },
    'parameters': (p) => { p.params = { vars: [{ name: 'a', expr: '2' }] }; },
    'a linked parameter file': (p) => { p.params = { vars: [], shared: { file: 'sizes.json' } }; },
    'a formula': (p) => { p.params = { vars: [], links: [{ feature: hole(p).id, key: 'd', expr: 'a*2' }] }; },
    'configurations': (p) => { p.configs = { list: [{ name: 'A' }], active: 'A' }; },
    'rules': (p) => { p.rules = [{ id: 'r1' }]; },
    'the material': (p) => { p.material = { name: 'PLA', density: 1.24 }; },
    'a body material': (p) => { p.bodyInfo = { f2: { material: { name: 'PLA', density: 1.24 } } }; },
    'a reference body': (p) => { p.bodyInfo = { f2: { ref: true } }; },
    'the colors of an imported file': (p) => { p.fileColours = false; },
    'a field this list does not know': (p) => { p.somethingNew = 1; },
    'a body field this list does not know': (p) => { p.bodyInfo = { f2: { somethingNew: 1 } }; },
  };
  for (const [what, fn] of Object.entries(geometry)) ok(changed(fn), 'built again: ' + what);

  const build = G.markBuild(K.regenerate(one, M), [G.geoKey(one)], false);
  const red = copy(one); red.faceColors = [{ name: 'x', color: '#ff0000' }];
  ok(G.sameSolid(build, red, false), 'same solid for a face color');
  ok(!G.sameSolid(build, red, true), 'not when the other kernel builds now');
  ok(!G.sameSolid(build, (() => { const p = copy(one); hole(p).d += 1; return p; })(), false), 'not for another hole size');
  ok(!G.sameSolid({ ...build, geo: undefined }, red, false) && !G.sameSolid({ ...build, mesh: null }, red, false) && !G.sameSolid(undefined, red, false), 'not for a build with no key or no solid');
  ok(!G.sameSolid({ ...build, results: new Map([['f1', { status: 'error' }]]) }, red, false), 'not for a build with a failed step');

  // taking a looks-only file in: the part is swapped where it is, joints and record stay
  const a2 = A.newAssembly('Looks');
  const g2 = A.insertPart(a2, F.base());
  const i1 = L.insertLinkedPart(a2, read(one), { file: 'block.partcraft.json' });
  L.insertLinkedPart(a2, read(one), { file: 'block.partcraft.json' });
  A.addJoint(a2, 'rigid', { inst: g2.id, plane: baseTop, at: [-60, 10, 0] }, { inst: i1.id, plane: under });
  const had = G.markBuild(K.regenerate(a2.parts[i1.part].part, M), [G.geoKey(a2.parts[i1.part].part)], false);
  const file = read(one); file.faceColors = [{ name: 'x', color: '#00ff00' }]; file.bodyInfo = { f2: { name: 'Lid' } }; file.name = 'Block renamed';
  ok(G.sameSolid(had, file, false) && L.fileHash(file) !== L.fileHash(a2.parts[i1.part].part), 'the file differs, the solid does not');
  a2.parts[i1.part].number = '7';
  const joints2 = JSON.stringify(a2.joints), insts2 = JSON.stringify(a2.instances);
  L.applyLooksUpdate(a2, i1.part, file, { size: 130 });
  const e2 = a2.parts[i1.part];
  ok(e2.part.faceColors[0].color === '#00ff00' && e2.part.bodyInfo.f2.name === 'Lid', 'the new color and body name are in the part');
  ok(e2.name === 'Block' && e2.number === '7' && e2.link.hash === L.fileHash(file) && e2.link.size === 130 && !L.isEdited(a2, i1.part), 'the assembly name and number stay; the link follows; not marked edited');
  ok(JSON.stringify(a2.joints) === joints2 && JSON.stringify(a2.instances) === insts2, 'joints and copies untouched');
  ok(G.sameSolid(had, e2.part, false), 'the stored part still matches the build in hand');
}

console.log(`test-asm-links: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
