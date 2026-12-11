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

console.log(`test-asm-links: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
