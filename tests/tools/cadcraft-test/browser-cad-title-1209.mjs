#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** s-2568 in the lab app: Save as of the blank Drawing1 names the drawing (tab title, document tab, the name the shell reports).
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-title-1209.mjs */
import { start, ok, finish } from './msg1209-harness.mjs';
const H = await start('msg1209title', 'cad-title');
const t0 = Date.now();
try {
  const T = await H.open({});
  const state = () => T.cc(() => ({ title: document.title, name: window.cadcraft.doc.meta.name, dirty: !!window.cadcraft.doc.dirty }));
  // the browser's own save window, as Chrome gives it: the person types "Kitchen plan"
  await T.cc(() => { window.__written = 0; window.showSaveFilePicker = async () => ({ name: 'Kitchen plan.dwg', kind: 'file', createWritable: async () => ({ write: async () => { window.__written++; }, close: async () => {} }) }); });
  await T.typeCmd('LINE'); await T.typeCmd('0,0'); await T.typeCmd('100,100'); await T.key('Enter');
  await T.page.waitForTimeout(1200);
  let s = await state(); console.log('start', JSON.stringify(s));
  ok(/^• Drawing1 — /.test(s.title) && s.name === 'Drawing1', 'a new drawing is Drawing1 and unsaved', s.title);
  await T.typeCmd('SAVEAS');
  await T.page.waitForSelector('dialog.cc-saveas[open]');
  await T.shot('1-saveas');
  await T.key('Enter');
  await T.page.waitForTimeout(2200);
  s = await state(); console.log('after save as', JSON.stringify(s));
  ok(window_written(await T.cc(() => window.__written)), 'the file was written through the browser save window');
  ok(s.name === 'Kitchen plan', 'the drawing is named Kitchen plan', s.name);
  ok(/^Kitchen plan — /.test(s.title) && !/Drawing1/.test(s.title), 'the tab title follows within a second or two and is no longer dirty', s.title);
  const hostName = await T.cc(() => window.cadcraft.host && typeof window.cadcraft.host.document === 'function' ? window.cadcraft.host.document().name : 'n/a');
  console.log('host.document name', hostName);
  await T.shot('2-after');
  // a plain Save keeps the name; a second Save as renames again
  await T.typeCmd('LINE'); await T.typeCmd('0,0'); await T.typeCmd('50,0'); await T.key('Enter');
  await T.key('Control+s'); await T.page.waitForTimeout(1500);
  s = await state(); ok(s.name === 'Kitchen plan', 'Save keeps the name', s.name);
  await T.cc(() => { window.showSaveFilePicker = async () => ({ name: 'Second.dwg', kind: 'file', createWritable: async () => ({ write: async () => {}, close: async () => {} }) }); });
  await T.typeCmd('SAVEAS'); await T.page.waitForSelector('dialog.cc-saveas[open]'); await T.key('Enter'); await T.page.waitForTimeout(2200);
  s = await state(); ok(s.name === 'Second' && /^Second — /.test(s.title), 'a second Save as renames again', s.title);
  // note: a plain Save of a blank drawing in a browser without the save window downloads under the drawing's own name, so the name has nothing new to follow
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('wall-clock s', ((Date.now() - t0) / 1000).toFixed(1));
await H.done();
function window_written(n) { return n >= 1; }
finish();
