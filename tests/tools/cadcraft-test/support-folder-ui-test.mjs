#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * support-folder-ui-test.mjs — the page side of the support folders (MW.1177) with a few stubs for the browser (no DOM): two folders
 * (your own, then the set's; the set wins, the history says so), a folder outside the set's, a stored handle that needs a click
 * before it can be read, Forget, and plot style tables listed (marked with the folder) and not copied into the page storage.
 *   node tools/cadcraft-test/support-folder-ui-test.mjs
 * The browser run (a real folder picker hook, fonts, the Plot window): tools/cadcraft-test/browser-supportfolder.mjs.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
globalThis.window = globalThis;
globalThis.localStorage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
globalThis.document = { createElement() { return {}; }, addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, body: {}, fonts: {} };
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { installSupportFolder } = await load('supportfolder-ui.js');
const P = await load('plotstyle.js');
const { writeTable } = await load('stb.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('FAIL', m, extra); } };
const enc = (s) => new TextEncoder().encode(s);
const ctb = (lw) => writeTable({ name: 'x', description: '', pens: { 1: { ...P.DEFAULT_PEN, color: '#ff0000', lw } } });
const folder = (name, files) => ({ name, async list() { return Object.keys(files); }, async read(p) { return files[p]; } });
/** a directory handle as the browser gives one, with the permission asked for by a click */
const handle = (name, files, perm) => ({ kind: 'directory', name,
  async queryPermission() { return perm.state; }, async requestPermission() { perm.asks++; perm.state = perm.grant ? 'granted' : 'denied'; return perm.state; },
  async *entries() { for (const n of Object.keys(files)) yield [n, { kind: 'file' }]; },
  async getFileHandle(n) { if (!(n in files)) throw new Error('none'); return { getFile: async () => ({ arrayBuffer: async () => files[n].buffer.slice(files[n].byteOffset, files[n].byteOffset + files[n].byteLength) }) }; } });
const mkHost = () => { const mem = new Map(); const out = []; const doc = { linetypes: new Map(), change(n, f) { f(); }, setStyle(k, n, v) { if (v) this.linetypes.set(n, v); else this.linetypes.delete(n); } };
  const host = {}; const store = { async get(k) { return mem.get(k); }, async set(k, v) { mem.set(k, v); } };
  const sf = installSupportFolder({ doc, engine: {}, host, t: I18n.t, ask: async () => 'no', print: (s) => out.push(s), store });
  return { sf, doc, out, mem, host }; };
const setOf = (x) => ({ name: 'S', ...x });

// ---- outside folder: the same loader as an inside one
{
  const { sf, doc, out } = mkHost();
  const shared = folder('Shared', { 'a.lin': enc('*WAVY,s\nA,9,-9\n'), 't.ctb': await ctb(0.5) });
  sf.attach(setOf({ supportOutsideV1: 'Shared' }), folder('SetFolder', {}), 'SetFolder/s.ccsheets');
  ok(!sf.state().loaded && sf.state().path === 'Shared', 'an outside folder named in the set is not loaded until asked');
  await sf.useOutside({ folder: shared, handle: null });
  ok(sf.state().outside && sf.state().loaded && sf.state().entries.length === 2, 'it loads like an inside folder', JSON.stringify(sf.state()));
  ok(JSON.stringify(doc.linetypes.get('WAVY').pattern) === '[9,-9]', 'its line type is in the drawing');
  ok(out.some((l) => /Support folder Shared: 2 files loaded/.test(l)), 'the history says what loaded', out.join('|'));
  ok(P.tableNames({ meta: {} }).some((x) => x.name === 't' && x.support === 'Shared'), 'its plot style table is listed, marked with the folder');
  ok(!localStorage.getItem('cadcraft.plotStyleLibrary.v1'), 'and not copied into the page storage');
  const cp = P.tablesWith({ meta: {} }, 't');
  ok(cp && cp[0].name === 't' && !('support' in cp[0]) && cp[0].pens[1].lw === 0.5, 'plotting with it copies it into the drawing, without the folder mark');
  const own = { meta: { plotStyles: { tables: [{ name: 't', description: '', pens: { 1: { ...P.DEFAULT_PEN, lw: 0.13 } } }] } } };
  ok(P.findTable(own, 't').pens[1].lw === 0.13, 'a drawing that has its own copy keeps it');
  sf.attach(null, null, '');
  ok(!sf.state().path, 'closing the set takes its folder away');
}

// ---- two folders: your own first, the set's over it
{
  const { sf, doc, out, mem } = mkHost();
  const mine = handle('Mine', { 'a.lin': enc('*WAVY,o\nA,3,-3\n'), 'only.lin': enc('*ONLY,o\nA,1,-1\n') }, { state: 'granted', asks: 0, grant: true });
  mem.set('support:own', { name: 'Mine', handle: mine });
  const own = await sf.start();
  ok(own && sf.ownState().loaded && sf.ownState().entries.length === 2, 'start() loads a stored folder of your own when the browser allows it', JSON.stringify(sf.ownState()));
  ok(doc.linetypes.has('ONLY'), 'for every drawing: no set is open');
  sf.attach(setOf({ supportFolder: 'sup' }), folder('Set', { 'sup/a.lin': enc('*WAVY,s\nA,9,-9\n') }), 'Set/s');
  out.length = 0;
  await sf.load(); sf.intoDoc();
  const iOwn = out.findIndex((l) => /Support folder Mine:/.test(l)), iSet = out.findIndex((l) => /Support folder sup:/.test(l));
  ok(iOwn >= 0 && iSet > iOwn, 'your folder loads first, then the set\'s', out.join('|'));
  ok(out.some((l) => /wins over Mine for wavy/.test(l)), 'a name both hold: the history says the set\'s wins', out.join('|'));
  ok(JSON.stringify(doc.linetypes.get('WAVY').pattern) === '[9,-9]' && doc.linetypes.has('ONLY'), 'the set\'s line type is in use, your other one stays');
  const ownBefore = sf.ownState().name;
  await sf.forgetOwn();
  ok(sf.ownState().forgotten && doc.linetypes.has('ONLY') && mem.get('support:own') === null, 'Forget: gone for the next start, what was loaded stays', ownBefore);
  const again = mkHost(); again.mem.set('support:own', null);
  ok(!(await again.sf.start()) && !again.sf.ownState().has, 'the next start has no folder of your own');
}

// ---- a stored handle that needs a click
{
  const { sf, doc, out, mem } = mkHost();
  const perm = { state: 'prompt', asks: 0, grant: true };
  mem.set('support:own', { name: 'Mine', handle: handle('Mine', { 'a.lin': enc('*WAVY,o\nA,3,-3\n') }, perm) });
  await sf.start();
  ok(sf.ownState().pending === 'permission' && perm.asks === 0 && !doc.linetypes.size, 'a stored handle without permission: nothing read, nothing asked');
  ok(out.some((l) => /needs your permission again/.test(l)), 'one line says so');
  await sf.grant();
  ok(perm.asks === 1 && sf.ownState().loaded && doc.linetypes.has('WAVY'), 'the click asks once and the files load');
  // the set's outside folder: a computer with no handle
  sf.attach(setOf({ supportOutsideV1: 'Shared' }), folder('Set', {}), 'Set/other');
  await sf.load();
  ok(sf.state().pending === 'choose' && sf.state().expected === 'Shared', 'a set whose folder this computer lacks: the name it expects, nothing fails');
  // a stored handle of another name is not taken for it
  mem.set('support:set:Set/other', { name: 'Elsewhere', handle: handle('Elsewhere', {}, { state: 'granted', asks: 0 }) });
  sf.attach(setOf({ supportOutsideV1: 'Shared2' }), folder('Set', {}), 'Set/other');
  await sf.load();
  ok(sf.state().pending === 'choose', 'a handle of another name is not used for it');
}

// ---- the answer about scripts is told apart per folder
{
  const { sf } = mkHost();
  const a = folder('Same', { 'x.lsp': enc('(princ)') });
  let asked = 0;
  const h1 = mkHost();
  h1.sf.attach(setOf({ supportOutsideV1: 'Same' }), folder('Set', {}), 'Set/a');
  await h1.sf.useOutside({ folder: a, handle: null });
  ok(h1.sf.state().scripts === 'ask' || h1.sf.state().scripts === 'no', 'scripts of an outside folder have their own answer');
  const keys = Object.keys(JSON.parse(localStorage.getItem('cadcraft.support.scripts') || '{}'));
  h1.sf.attach(setOf({ supportFolder: 'Same' }), folder('Same', { 'Same/x.lsp': enc('(princ)') }), 'Same/b');
  await h1.sf.load();
  const keys2 = Object.keys(JSON.parse(localStorage.getItem('cadcraft.support.scripts') || '{}'));
  ok(keys.length === 1 && keys2.length === 2 && keys[0] !== keys2.find((k) => k !== keys[0]) && /^outside:/.test(keys[0]), 'an outside folder and an inside one of the same name get two answers', JSON.stringify([keys, keys2]));
  void sf; void asked;
}
console.log(`support-folder-ui-test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
