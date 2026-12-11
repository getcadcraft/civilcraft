#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.260 in the lab app: .bak / .sv$ open (Open, drop, refusal, Save asks a name), and Keep a backup when saving, written into real folder
 *  handles. The browser's folder and file windows cannot be driven headless: they are replaced by handles from the page's own private file
 *  system (OPFS), which are real FileSystemDirectoryHandle / FileSystemFileHandle objects. Last part: Firefox, which has no folder access.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw260.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { start, ok, finish, problems, REPO, BASE } from './msg1206-harness.mjs';

const DWG = fs.readFileSync(path.join(REPO, '../testfiles/dwg-samples/example_2013.dwg'));
const H = await start('mw260', 'mw260');
const t0 = Date.now();

const stubs = () => {
  const opfs = async (p, create = false) => {   // 'dir/sub/file' → handle; a trailing '/' = a folder
    const parts = p.split('/').filter(Boolean), isDir = p.endsWith('/');
    let d = await navigator.storage.getDirectory();
    for (const part of parts.slice(0, isDir ? parts.length : -1)) d = await d.getDirectoryHandle(part, { create: true });
    return isDir ? d : d.getFileHandle(parts[parts.length - 1], { create });
  };
  window.__t = { opfs, opens: [], dirs: [], saveAs: [], openTypes: null, dirAsked: 0 };
  window.__realOpen = window.showOpenFilePicker?.bind(window);
  window.showOpenFilePicker = async (o) => { window.__t.openTypes = o.types; const p = window.__t.opens.shift(); if (!p) throw new DOMException('closed', 'AbortError'); return [await opfs(p)]; };
  window.showSaveFilePicker = async (o) => { window.__t.saveAs.push(o.suggestedName); throw new DOMException('closed', 'AbortError'); };
  window.showDirectoryPicker = async () => { window.__t.dirAsked++; const p = window.__t.dirs.shift(); if (!p) throw new DOMException('closed', 'AbortError'); return opfs(p); };
};

try {
  const ctx = await H.browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  const first = await H.open({ lunits: 0 });   // its cookie and first-run switches, copied
  await ctx.addCookies(await first.ctx.cookies());
  await first.ctx.close();
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch {} });
  await ctx.addInitScript(stubs);
  // the sample drawing holds 3D solids: the open question about their curved faces is answered as it appears
  await ctx.addInitScript(() => { setInterval(() => document.querySelector('dialog[open] [data-acis-open-quality]')?.closest('dialog').querySelector('button[data-key="go"]')?.click(), 200); });
  const T = await H.open({ ctx, lunits: 0 });
  const { page, cc } = T;
  const put = (p, bytes) => cc(async ([p, b]) => { const h = await window.__t.opfs(p, true); const w = await h.createWritable(); await w.write(new Uint8Array(b)); await w.close(); }, [p, [...bytes]]);
  const get = (p) => cc(async (p) => { try { return [...new Uint8Array(await (await (await window.__t.opfs(p)).getFile()).arrayBuffer())]; } catch { return null; } }, p).then((a) => (a ? Buffer.from(a) : null));
  const list = (p) => cc(async (p) => { const out = []; for await (const n of (await window.__t.opfs(p)).keys()) out.push(n); return out.sort(); }, p);
  const state = () => cc(() => { const d = window.cadcraft.doc; return { name: d.meta.name, source: d.meta.source, n: d.model.size, dirty: d.dirty }; });
  const log = () => T.history();
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 });
  const open = async (p, name) => {
    await cc((p) => window.__t.opens.push(p), p);
    await T.typeCmd('OPEN');
    await wait((n) => window.cadcraft.doc.meta.source === n, name).catch(async (e) => { console.log('  history: ' + (await log()).slice(-600), JSON.stringify(await state()), await cc(() => JSON.stringify({ q: window.__t.opens, types: window.__t.openTypes, dlg: document.querySelector('dialog[open]')?.textContent.slice(0, 200) }))); await T.shot('fail'); throw e; });
    await page.waitForTimeout(500);
  };
  const addLine = (y) => cc((y) => { const d = window.cadcraft.doc; d.change('line', () => d.add({ type: 'line', layer: '0', x1: 0, y1: y, x2: 100, y2: y })); }, y);
  const save = async (until) => { const n = (await log()).split(until).length; await page.click('[data-cmd-input]'); await page.keyboard.press('Control+s'); return n; };
  const said = (text, n) => wait(([text, n]) => (document.querySelector('.cc-history')?.textContent || '').split(text).length > n, [text, n]);
  const choose = async () => { await page.waitForSelector('dialog.cc-ask button[data-key="go"]', { timeout: 30000 }); await T.shot('3-asked'); await page.click('dialog.cc-ask button[data-key="go"]'); };

  // ---- 1: open backup and autosave files ----
  console.log('1. Open');
  await put('in/plan.bak', DWG); await put('in/plan.sv$', DWG);
  const realCheck = await cc(async () => {
    if (!window.__realOpen) return 'no picker';
    const tryIt = (types) => Promise.race([window.__realOpen({ types }).then(() => 'shown', (e) => e.name + ': ' + e.message), new Promise((r) => setTimeout(() => r('shown'), 1500))]);
    return { dollar: await tryIt([{ description: 'x', accept: { 'application/octet-stream': ['.sv$'] } }]) };
  });
  console.log('  the browser picker with ".sv$":', JSON.stringify(realCheck));
  await open('in/plan.bak', 'plan.bak');
  let s = await state();
  const objects = s.n;
  ok(s.name === 'plan' && s.dirty && s.n > 0, 'plan.bak opens as "plan", unsaved, with its objects', JSON.stringify(s));
  const types = await cc(() => window.__t.openTypes.map((t) => t.description + ': ' + Object.values(t.accept).flat().join(' ')));
  ok(types.some((t) => /Backup and autosave files: \.bak/.test(t)), 'Open lists backup files', types.join(' | '));
  const real = await cc(() => Promise.race([window.__realOpen({ types: window.__t.openTypes }).then(() => 'shown', (e) => e.name), new Promise((r) => setTimeout(() => r('shown'), 1500))]));
  ok(real !== 'TypeError', 'the browser\'s own picker accepts the types it is given', real);
  ok(/Opened the backup "plan\.bak" as the unsaved drawing "plan"/.test(await log()), 'the command line says what happened');
  await save('Not saved'); await page.waitForTimeout(1500);
  ok((await cc(() => window.__t.saveAs.join())) === 'plan.dwg', 'Save asks for a name, suggesting plan.dwg', await cc(() => window.__t.saveAs.join()));
  ok((await get('in/plan.bak')).equals(DWG) && (await state()).dirty, 'the backup is untouched; still unsaved');
  await T.shot('1-opened-backup');
  await open('in/plan.sv$', 'plan.sv$');
  s = await state();
  ok(s.name === 'plan' && s.dirty && s.n === objects, 'plan.sv$ opens as "plan", unsaved', JSON.stringify(s));

  // ---- 2: drop ----
  console.log('2. Drop');
  const drop = (name, bytes) => cc(([name, b]) => {
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(b)], name));
    document.querySelector('[data-over]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [name, [...bytes]]);
  await drop('site.bak', DWG);
  await wait(() => window.cadcraft.doc.meta.source === 'site.bak'); await page.waitForTimeout(500);
  s = await state();
  ok(s.name === 'site' && s.dirty && s.n === objects, 'a dropped .bak opens the same way', JSON.stringify(s));
  await drop('letter.bak', Buffer.from('Dear all,\nplease find the notes attached.\n'));
  await said('This backup is not a drawing', 1);
  ok((await state()).source === 'site.bak', 'a text file renamed .bak is refused in plain words; nothing opens');
  await T.shot('2-refused');

  // ---- 3: beside the drawing ----
  console.log('3. Beside the drawing');
  const setMode = async (v) => {
    await cc((v) => { const r = document.querySelector('[data-app-settings] input[name="ccBackup"][value="' + v + '"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, v);
    await page.waitForTimeout(300);
  };
  ok((await cc(() => document.querySelector('input[name="ccBackup"]:checked')?.value)) === 'off', 'off by default');
  await setMode('beside');
  await put('work/plan.dwg', DWG);
  await open('work/plan.dwg', 'plan.dwg');
  const n0 = (await state()).n;
  await addLine(10);
  await cc(() => window.__t.dirs.push('work/'));
  let before = await save('Backup written');
  await choose();
  await said('Backup written', before);
  let bak = await get('work/plan.bak');
  ok(!!bak && bak.equals(DWG), 'first save: plan.bak beside the drawing holds the drawing as opened', String(bak?.length));
  await addLine(20);
  before = await save('Backup written');
  await said('Backup written', before);
  bak = await get('work/plan.bak');
  ok(!!bak && !bak.equals(DWG), 'second save: plan.bak replaced, the folder not asked again', String(bak?.length));
  ok((await cc(() => window.__t.dirAsked)) === 1, 'one folder window in all');
  await open('work/plan.bak', 'plan.bak');
  s = await state();
  ok(s.n === n0 + 1, 'plan.bak opened: the state before the last save (' + (n0 + 1) + ' objects, one added line)', JSON.stringify(s));

  // ---- 4: one folder for all ----
  console.log('4. One folder for all');
  await cc(() => window.__t.dirs.push('backups/'));
  await setMode('folder');
  await wait(() => /Backups go to: backups/.test(document.querySelector('[data-backup-folder-name]').textContent));
  ok(true, 'choosing One folder asks for it and the settings name it');
  await put('a/plan.dwg', DWG); await put('b/plan.dwg', DWG);
  for (const [p, y] of [['a/plan.dwg', 30], ['b/plan.dwg', 40]]) {
    await open(p, 'plan.dwg');
    await addLine(y);
    before = await save('Backup written');
    await said('Backup written', before);
  }
  const files = await list('backups/');
  ok(files.join() === 'plan (2).bak,plan.bak', 'two drawings called plan: two backups', files.join());

  // ---- the folder is kept over a reload ----
  await cc(() => window.cadcraft.doc.markSaved());
  page.on('dialog', (d) => d.accept());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.commands); await page.waitForTimeout(800);
  await cc(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await open('a/plan.dwg', 'plan.dwg');
  await addLine(50);
  before = await save('Backup written');
  await said('Backup written', before);
  ok((await list('backups/')).join() === 'plan (2).bak,plan.bak' && (await cc(() => window.__t.dirAsked)) === 0, 'after a reload: same folder, same name for the same drawing, nothing asked', (await list('backups/')).join());

  // ---- the settings as a person sees them: the dialog's own button, its Files tab ----
  await page.click('[data-settings-open]');
  await page.waitForSelector('dialog[data-app-settings][open]');
  await page.locator('[data-app-settings] [data-settings-tab]').filter({ hasText: 'CadCraft' }).first().click();
  await page.locator('[data-app-settings] li button').filter({ hasText: 'Keep a backup when saving' }).first().click();
  await page.waitForTimeout(300);
  const set = page.locator('[data-cc-backup-set]');
  await set.scrollIntoViewIfNeeded();
  ok(await set.isVisible() && /Keep a backup when saving/.test(await set.innerText()) && /Backups go to: backups/.test(await set.innerText()), 'Settings, Files: the setting, what it writes, and the chosen folder are on screen', (await set.innerText()).slice(0, 200));
  await T.shot('4-settings');
  await cc(() => document.querySelector('[data-app-settings]').close());
  await setMode('off');
  await ctx.close();

  // ---- 5: a browser without folder access ----
  console.log('5. Firefox');
  try {
    const { firefox } = await import('playwright-core');
    const ff = await firefox.launch({ firefoxUserPrefs: { 'network.dns.forceResolve': '127.0.0.1' } });
    try {
      const c2 = await ff.newContext({ viewport: { width: 1440, height: 900 } });
      const g = await H.open({ lunits: 0 }); const cookies = await g.ctx.cookies(); await g.ctx.close();
      await c2.addCookies(cookies);
      await c2.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
      await c2.addInitScript(() => { setInterval(() => document.querySelector('dialog[open] [data-acis-open-quality]')?.closest('dialog').querySelector('button[data-key="go"]')?.click(), 200); });
      const p2 = await c2.newPage();
      p2.on('pageerror', (e) => problems.push('firefox pageerror: ' + e.message));
      await p2.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
      await p2.waitForFunction(() => !!window.cadcraft?.commands, null, { timeout: 90000 });
      await p2.waitForTimeout(1000);
      const r = await p2.evaluate(() => ({ picker: typeof window.showDirectoryPicker, line: document.querySelector('[data-backup-unavailable]').hidden ? null : document.querySelector('[data-backup-unavailable]').textContent, disabled: [...document.querySelectorAll('input[name="ccBackup"]')].map((x) => x.disabled).join() }));
      ok(r.picker === 'undefined' && /need the desktop app, or a browser/.test(r.line || '') && r.disabled === 'true,true,true', 'Firefox: the setting says why it is not offered; the choices are off', JSON.stringify(r));
      await p2.locator('[data-over]').evaluate((el, b) => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(b)], 'plan.sv$')); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, [...DWG]);
      const dropped = await p2.waitForFunction(() => window.cadcraft.doc.meta.source === 'plan.sv$' && window.cadcraft.doc.meta.name, null, { timeout: 30000 }).then(() => true, () => false);
      console.log('  Firefox drop of plan.sv$ opened:', dropped);
      await p2.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
      await p2.evaluate(() => { HTMLInputElement.prototype.__click = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === 'file') window.__accept = this.accept; else this.__click(); }; });   // read what the window would be given
      await p2.click('[data-cmd-input]'); await p2.keyboard.type('OPEN'); await p2.keyboard.press('Enter');
      const accept = await p2.waitForFunction(() => window.__accept, null, { timeout: 20000 }).then((h) => h.jsonValue(), async () => 'none; history: ' + await p2.evaluate(() => (document.querySelector('.cc-history')?.textContent || '').slice(-300)));
      ok(/\.bak/.test(accept) && /\.sv\$/.test(accept), 'the plain file window lists .bak and .sv$', accept);
    } finally { await ff.close(); }
  } catch (e) { ok(false, 'Firefox part ran', String(e.message || e).split('\n')[0]); }
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); problems.push('threw'); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
