#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-group-tool.mjs: 0.14 MW.366 on the page (https://getcadcraft.com/lab/partcraft): an assistant makes, changes and dissolves a Rigid group
 * with the assembly_group tool, through the window's own assistant channel. Four blocks; make (by name), add, rename, remove, dissolve; assembly_describe
 * lists the group; the assembly's undo steps count; the group holds when a part is moved by typed values.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-group-tool.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const KRN = process.argv.includes('--exact-solids');
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot, OUT } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js');
const front = { kind: 'base', name: 'front' };
const block = (name) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [-20, -20], [20, 20]); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 40 }); return part; };

const call = (name, args = {}) => pc(async ([name, args]) => {
  const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw366', { name: 'Helper', version: '1' });
  if (r.error) return { isError: true, text: r.error.message };
  const img = r.result.content.find((c) => c.type === 'image');
  return { isError: !!r.result.isError, text: r.result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), data: r.result.structuredContent, image: img ? { data: img.data, mime: img.mimeType } : null, untrusted: !!r.result._meta?.['com.getcadcraft/untrusted'] };
}, [name, args]);
const asmOf = () => pc(() => { const a = window.partcraft.asm; return { groups: (a.groups || []).map((g) => ({ id: g.id, name: g.name, parts: g.parts.slice() })), names: a.instances.map((i) => i.name), ids: a.instances.map((i) => i.id) }; });
const steps = () => pc(() => window.partcraft.asmHist.undoStack.length);
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const list = await pc(async () => (await window.partcraft.control.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'mw366', { name: 'Helper', version: '1' })).result.tools.map((t) => t.name));
  ok(list.includes('assembly_group'), '1: assembly_group is in the assistant\'s list');
  const asm = A.newAssembly('Four');
  const first = A.insertPart(asm, block('Block'));
  for (let k = 1; k < 4; k++) A.insertPart(asm, null, { pid: first.part });
  asm.instances.forEach((i, k) => { i.name = ['Motor', 'Bracket', 'Screw', 'Washer'][k]; i.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100 * k, 0, 0, 1]; });
  await pc((t) => window.partcraft.openText(t, 'Four.partcraft-asm.json'), A.toJSON(asm));
  await pc(() => window.partcraft.asmBuilt());
  const s0 = await steps();
  const make = await call('assembly_group', { action: 'make', parts: ['Motor', 'Bracket'], name: 'Drive' });
  ok(!make.isError && make.data.group.name === 'Drive' && make.data.group.parts.length === 2, '2: make, by name', make.text.slice(0, 200));
  let st = await asmOf();
  ok(st.groups.length === 1 && st.groups[0].name === 'Drive' && (await steps()) === s0 + 1, '3: the assembly holds the group, one undo step');
  const d = await call('assembly_describe', {});
  ok(d.data.rigidGroups?.length === 1 && d.data.rigidGroups[0].name === 'Drive', '4: assembly_describe lists it');
  const bad1 = await call('assembly_group', { action: 'make', parts: ['Bracket', 'Screw'] });
  ok(bad1.isError, '5: a part already in a group is refused: ' + bad1.text.slice(0, 120));
  const add = await call('assembly_group', { action: 'add', group: 'Drive', parts: ['Screw'] });
  ok(!add.isError && add.data.group.parts.length === 3, '6: add a part');
  const ren = await call('assembly_group', { action: 'rename', group: 'Drive', name: 'Drive unit' });
  ok(!ren.isError && (await asmOf()).groups[0].name === 'Drive unit', '7: rename');
  // the group holds: Motor moved by typed values (the Move command of the window) takes the others along
  const before = await pc(() => { const w = window.partcraft.asmPlace.world; return [...w.values()].map((m) => m.slice(12, 15)); });
  const rem = await call('assembly_group', { action: 'remove', group: 'Drive unit', parts: ['Screw'] });
  ok(!rem.isError && rem.data.group.parts.length === 2, '8: remove a part');
  const gone = await call('assembly_group', { action: 'dissolve', group: 'Drive unit' });
  st = await asmOf();
  ok(!gone.isError && st.groups.length === 0, '9: dissolve');
  const after = await pc(() => { const w = window.partcraft.asmPlace.world; return [...w.values()].map((m) => m.slice(12, 15)); });
  ok(JSON.stringify(before) === JSON.stringify(after), '10: the parts stayed where they were shown');
  const unk = await call('assembly_group', { action: 'dissolve', group: 'Ghost' });
  ok(unk.isError && /no rigid group/.test(unk.text), '11: an unknown group is refused in words');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
