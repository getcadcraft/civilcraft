#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.584 in the lab app: a note when a linked drawing changed, Reload from the note, Later, the panel's marks.
 *  Files are real browser file handles (the page's own file system), so a save from a second tab really changes what the first tab sees.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-xref-watch-1210.mjs */
import { start, ok, finish } from './msg1209-harness.mjs';
const H = await start('mw584', 'xref-watch');
const MOD = '/assets/apps/cadcraft/dev/';
// B.dwg with n lines, written through a file handle (what a second tab does when it saves over the file)
const WRITE = async ({ name, n, mod }) => {
  const { Doc } = await import(mod + 'doc.js'); const { saveDwg } = await import(mod + 'dwg-save.js');
  const d = new Doc(); d.change('x', () => { for (let i = 0; i < n; i++) d.add({ type: 'line', layer: '0', x1: 0, y1: i * 10, x2: 100, y2: i * 10 }); });
  const root = await navigator.storage.getDirectory(), h = await root.getFileHandle(name, { create: true });
  const w = await h.createWritable(); await w.write(saveDwg(d, { version: '2018' }).bytes); await w.close();
  return (await h.getFile()).size;
};
try {
  const A = await H.open({});
  A.ctx.on('weberror', (w) => console.log('PAGEERR', w.error().message, String(w.error().stack || '').split('\n').slice(1, 4).join(' / ')));
  console.log('T0 loaded');
  await A.cc(WRITE, { name: 'B.dwg', n: 1, mod: MOD });
  await A.cc(() => { window.showOpenFilePicker = async () => { const r = await navigator.storage.getDirectory(); return [await r.getFileHandle('B.dwg')]; }; });
  await A.typeCmd('XATTACH'); await A.page.waitForTimeout(1500);
  await A.key('Enter'); await A.typeCmd('0,0'); await A.page.waitForTimeout(800);
  const ents = () => A.cc(() => [...window.cadcraft.doc.blocks.values()].filter((b) => b.xref).map((b) => b.name + ':' + b.entities.length).join());
  console.log('links', await ents());
  ok((await ents()) === 'B:1', 'B.dwg is linked with one line', await ents());
  const panel = async (open) => { if (open) { await A.typeCmd('LINKS'); await A.page.waitForSelector('dialog[data-xref-panel][open]'); await A.page.waitForTimeout(500); } return A.cc(() => ({ watch: document.querySelector('[data-xref-name="B"] [data-xref-watch]')?.textContent, ws: document.querySelector('[data-xref-name="B"] [data-xref-watch]')?.dataset.xrefWatch, lock: document.querySelector('[data-xref-name="B"] [data-xref-lock]')?.textContent, ls: document.querySelector('[data-xref-name="B"] [data-xref-lock]')?.dataset.xrefLock })); };
  let p = await panel(true); console.log('panel 1', JSON.stringify(p)); await A.shot('1-panel-same');
  ok(p.ws === 'same', 'the panel marks B up to date');
  ok(p.ls === 'unknown' && /not visible here/.test(p.lock), 'a browser cannot read lock files: the panel says so', JSON.stringify(p));
  await A.cc(() => document.querySelector('[data-xref-do="close"]').click());
  // second tab saves over B.dwg with two lines
  const B = await A.ctx.newPage(); await B.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  const size2 = await B.evaluate(WRITE, { name: 'B.dwg', n: 2, mod: MOD });
  await B.close(); await A.page.bringToFront();
  await A.cc(() => window.dispatchEvent(new Event('focus')));
  await A.page.waitForSelector('[data-xref-note="B"]', { timeout: 8000 });
  const note = await A.cc(() => document.querySelector('[data-xref-note="B"]').textContent);
  console.log('note:', note); await A.shot('2-note');
  ok(/B\.dwg has changed since it was loaded/.test(note), 'the note names B.dwg');
  await A.cc(() => window.dispatchEvent(new Event('focus'))); await A.page.waitForTimeout(800);
  ok((await A.cc(() => document.querySelectorAll('[data-xref-note="B"]').length)) === 1, 'one note, not one per look');
  await A.page.click('[data-xref-note="B"] [data-xref-note-do="reload"]'); await A.page.waitForTimeout(1200);
  ok((await ents()) === 'B:2', 'Reload from the note shows the moved line (two lines)', await ents());
  ok((await A.cc(() => document.querySelectorAll('[data-xref-note]').length)) === 0, 'the note is gone');
  p = await panel(true); await A.shot('3-panel-after');
  ok(p.ws === 'same', 'the Changed mark goes after Reload', JSON.stringify(p));
  await A.cc(() => document.querySelector('[data-xref-do="close"]').click());
  // Later
  await A.cc(WRITE, { name: 'B.dwg', n: 3, mod: MOD });
  await A.cc(() => window.dispatchEvent(new Event('focus')));
  await A.page.waitForSelector('[data-xref-note="B"]', { timeout: 8000 });
  await A.page.click('[data-xref-note="B"] [data-xref-note-do="later"]');
  await A.cc(() => window.dispatchEvent(new Event('focus'))); await A.page.waitForTimeout(1000);
  ok((await A.cc(() => document.querySelectorAll('[data-xref-note]').length)) === 0, 'Later: no note again for the same change');
  p = await panel(true); console.log('panel later', JSON.stringify(p));
  ok(p.ws === 'later' && /Changed/.test(p.watch), 'the panel still marks B Changed after Later', JSON.stringify(p));
  await A.cc(() => document.querySelector('[data-xref-do="close"]').click());
  await A.cc(WRITE, { name: 'B.dwg', n: 4, mod: MOD });
  await A.cc(() => window.dispatchEvent(new Event('focus')));
  await A.page.waitForSelector('[data-xref-note="B"]', { timeout: 8000 });
  ok(true, 'Later ends when the file changes again: the note returns');
  // a link picked without a handle
  await A.cc(() => { window.showOpenFilePicker = undefined; });
  await A.cc(WRITE, { name: 'C.dwg', n: 1, mod: MOD });
  await A.cc(() => { document.querySelector('[data-xref-note="B"]')?.remove(); });
  const chooser = A.page.waitForEvent('filechooser');
  await A.typeCmd('XATTACH');
  const fc = await chooser;
  const bytes = await A.cc(async () => { const r = await navigator.storage.getDirectory(); const f = await (await r.getFileHandle('C.dwg')).getFile(); return [...new Uint8Array(await f.arrayBuffer())]; });
  await fc.setFiles({ name: 'C.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await A.page.waitForTimeout(1500); await A.key('Enter'); await A.typeCmd('200,0'); await A.page.waitForTimeout(800);
  await A.typeCmd('LINKS'); await A.page.waitForSelector('dialog[data-xref-panel][open]'); await A.page.waitForTimeout(600);
  const c = await A.cc(() => document.querySelector('[data-xref-name="C"] [data-xref-watch]')?.textContent);
  console.log('C:', c); await A.shot('4-cannot');
  ok(/cannot check here/.test(c || ''), 'a link picked without a handle shows "cannot check here"', c);
  const edit = await A.cc(() => { document.querySelector('[data-xref-row="B"]')?.click(); document.querySelector('[data-xref-do="edit"]').click(); return true; });
  await A.page.waitForTimeout(500);
  ok(/another window or tab/.test(await A.cc(() => document.querySelector('[data-xref-status]').textContent)), 'Open to edit says how in a browser');
} catch (e) { ok(false, 'run failed: ' + (e.stack || e).toString().slice(0, 600)); }
await H.done(); finish();
