#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.784 in the lab app: several linked drawings in one go (XATTACH and the panel's Attach button). Files are real browser file handles.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-xref-multi-1213.mjs */
import { start, ok, finish } from './msg1209-harness.mjs';
const H = await start('mw784', 'xref-multi');
const MOD = '/assets/apps/cadcraft/dev/';
// name with n lines (DWG or DXF), or bytes that are no drawing
const WRITE = async ({ name, n, mod, junk }) => {
  const { Doc } = await import(mod + 'doc.js'); const { saveDwg } = await import(mod + 'dwg-save.js'); const { writeDxf2000 } = await import(mod + 'dxf2000.js');
  const d = new Doc(); d.change('x', () => { for (let i = 0; i < n; i++) d.add({ type: 'line', layer: '0', x1: 0, y1: i * 10, x2: 100, y2: i * 10 }); });
  const root = await navigator.storage.getDirectory(), h = await root.getFileHandle(name, { create: true });
  const w = await h.createWritable(); await w.write(junk ? 'this is not a drawing at all' : /dxf$/.test(name) ? writeDxf2000(d).text : saveDwg(d, { version: '2018' }).bytes); await w.close();
};
const PICK = (names) => { window.showOpenFilePicker = async (o) => { window.__multiple = o.multiple; const r = await navigator.storage.getDirectory(); return Promise.all(names.map((n) => r.getFileHandle(n))); }; };
try {
  const A = await H.open({});
  console.log('loaded');
  const wait = (ms) => A.page.waitForTimeout(ms);
  for (const [name, n, junk] of [['A.dwg', 1], ['B.dxf', 2], ['C.dwg', 3], ['J.dwg', 0, true], ['K.dxf', 0, true]]) await A.cc(WRITE, { name, n, junk, mod: MOD });
  const state = () => A.cc(() => { const d = window.cadcraft.doc; return { links: [...d.blocks.values()].filter((b) => b.xref && b.xref.of === undefined).map((b) => b.name + ':' + b.entities.length).sort().join(), ins: [...d.model.values()].filter((e) => e.type === 'insert').map((e) => e.block + '@' + e.x + ',' + e.y).sort().join(' ') }; });
  const attach = async (names, point = '200,100') => { await A.cc(PICK, names); await A.typeCmd('XATTACH'); await wait(2000); await A.key('Enter'); await wait(1500); if (point) { await A.typeCmd(point); await wait(1200); } };
  const panelRows = async () => { await A.typeCmd('LINKS'); await A.page.waitForSelector('dialog[data-xref-panel][open]'); await wait(700); return A.cc(() => [...document.querySelectorAll('[data-xref-name]')].map((r) => r.dataset.xrefName + ':' + r.dataset.xrefState + ':' + r.querySelector('[data-xref-watch]').dataset.xrefWatch).join()); };
  const close = () => A.cc(() => document.querySelector('[data-xref-do="close"]').click());

  console.log('1: three files');
  await attach(['A.dwg', 'B.dxf', 'C.dwg'], null);
  const prompt = await A.cc(() => document.body.innerText.match(/Specify insertion point for [^\n]*/g)?.pop());
  ok(/3 linked drawings/.test(prompt || ''), 'one prompt for all three', prompt);
  ok((await A.cc(() => window.__multiple)) === true, 'the picker takes several files');
  await A.typeCmd('200,100'); await wait(1200);
  let s = await state(); console.log(JSON.stringify(s));
  ok(s.links === 'A:1,B:2,C:3', 'three links', s.links);
  ok(s.ins === 'A@200,100 B@200,100 C@200,100', 'each at the point', s.ins);
  let hist = await A.history();
  ok((hist.match(/Linked [ABC]\.(dwg|dxf) as [ABC]:/g) || []).length === 3, 'one line per file', hist.slice(-600));
  await A.shot('1-attached');
  let rows = await panelRows(); await A.shot('2-panel');
  ok(rows === 'A:loaded:same,B:loaded:same,C:loaded:same', 'three in the panel, watched', rows);
  await close();
  console.log('3: one U');
  await A.typeCmd('U'); await wait(800);
  s = await state();
  ok(s.links === '' && s.ins === '', 'one U takes all back', JSON.stringify(s));

  console.log('2: one unreadable');
  await attach(['A.dwg', 'J.dwg', 'C.dwg']);
  s = await state(); hist = await A.history();
  ok(s.links === 'A:1,C:3' && s.ins === 'A@200,100 C@200,100', 'two attach', JSON.stringify(s));
  ok(/Could not read J\.dwg: /.test(hist), 'the unreadable one is named with the reason', hist.slice(-600));
  console.log(hist.slice(-500));
  await A.shot('3-unreadable');
  await A.typeCmd('U'); await wait(800);
  ok((await state()).links === '', 'U again takes both');
  await attach(['A.dwg', 'K.dxf']);
  s = await state(); hist = await A.history();
  ok(s.links === 'A:1' && /K\.dxf was not attached: it is not a DXF drawing\./.test(hist), 'a .dxf that is no drawing is named, not linked empty', JSON.stringify(s) + hist.slice(-300));
  await A.typeCmd('U'); await wait(800);

  console.log('4: change note');
  await attach(['A.dwg', 'B.dxf', 'C.dwg']);
  await A.cc(WRITE, { name: 'B.dxf', n: 5, mod: MOD });
  await A.cc(() => window.dispatchEvent(new Event('focus')));
  await A.page.waitForSelector('[data-xref-note="B"]', { timeout: 8000 });
  ok(/B\.dxf has changed/.test(await A.cc(() => document.querySelector('[data-xref-note="B"]').textContent)), 'the change note names B.dxf');
  await A.shot('4-note');
  await A.page.click('[data-xref-note="B"] [data-xref-note-do="reload"]'); await wait(1500);
  ok((await state()).links === 'A:1,B:5,C:3', 'Reload works');

  console.log('panel Attach');
  await A.typeCmd('U'); await wait(500); await A.typeCmd('U'); await wait(800);
  await A.cc(() => { document.querySelectorAll('[data-xref-note]').forEach((n) => n.remove()); });
  ok((await state()).links === '', 'clean again', (await state()).links);
  await A.cc(PICK, ['A.dwg', 'C.dwg']);
  await panelRows(); await A.shot('5-panel-button');
  await A.page.click('[data-xref-do="attach"]'); await wait(2000);
  ok((await A.cc(() => document.querySelectorAll('dialog[data-xref-panel]').length)) === 0, 'the panel closes for the command');
  await A.key('Enter'); await wait(1200); await A.clickAt(100, 100); await wait(1000);
  s = await state(); console.log(JSON.stringify(s));
  ok(s.links === 'A:1,C:3' && s.ins.split(' ').length === 2 && s.ins.split(' ')[0].split('@')[1] === s.ins.split(' ')[1].split('@')[1], 'the panel button attaches two at one clicked point', JSON.stringify(s));
  await A.typeCmd('U'); await wait(800);
  ok((await state()).links === '', 'one U after the panel button');

  console.log('plain file input');
  const bytes = await A.cc(async () => { const r = await navigator.storage.getDirectory(); return Promise.all(['A.dwg', 'B.dxf', 'C.dwg'].map(async (n) => [n, [...new Uint8Array(await (await (await r.getFileHandle(n)).getFile()).arrayBuffer())]])); });
  await A.cc(() => { window.showOpenFilePicker = undefined; });
  const chooser = A.page.waitForEvent('filechooser');
  await A.typeCmd('XATTACH');
  const fc = await chooser;
  ok(fc.isMultiple(), 'the file input takes several');
  await fc.setFiles(bytes.map(([name, b]) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(b) })));
  await wait(2000); await A.key('Enter'); await wait(1500); await A.typeCmd('0,0'); await wait(1200);
  s = await state();
  ok(s.links.split(',').length === 3 && s.ins === 'A@0,0 B@0,0 C@0,0', 'three through the file input', JSON.stringify(s));
  rows = await panelRows();
  ok(/A:loaded:cannot/.test(rows), 'no handle: cannot check here, as before', rows);
  await close();
} catch (e) { ok(false, 'run failed: ' + (e.stack || e).toString().slice(0, 700)); }
await H.done(); finish();
