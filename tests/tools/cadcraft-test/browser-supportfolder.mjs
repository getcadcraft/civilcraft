#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/cadcraft-test/fixtures fixtures/shx fixtures/ctb
/**
 * browser-supportfolder.mjs — a sheet set's support folder in the lab (MW.592), headless Chromium, beside browser-sheetset.mjs:
 * the public sheet-set fixture plus a small folder "support" (our own SHX font, a .lin, a .pat, a .lsp that sets a marker), the folder
 * in the browser's own file system and showDirectoryPicker handed to the panel.
 *   1. Support folder… on the set: path kept in the set file; opening a sheet loads the font, line type and pattern (before the
 *      sheet shows), the history line says what loaded, the panel lists the files by kind.
 *   2. The first time the folder holds a script: it asks; No leaves it out (the marker is not set); the panel says so.
 *   3. Change the .lin on disk, focus the window: the note names it and offers Reload; Reload redraws with the new line type.
 *   4. Ask again about scripts, Reload, Yes: the script runs, and the answer is kept (a second Reload does not ask).
 *
 * MW.1177 (steps 5 to 9): a folder anywhere (not inside the set's folder): Choose a folder… in the set's dialog, the set file keeps only
 * its name, files load as an inside folder's do (a .ttf and an .otf drawn in their own face, a .ctb and an .stb listed in the Plot
 * window and copied into the drawing only when it plots with one, a palette, an alias); Reload after a change on disk; the next
 * session asks for permission with one button (queryPermission / requestPermission are replaced to say "prompt" until the click);
 * a set on a computer with no handle says which folder it expects; your own folder in Options (loaded first, the set's wins, Forget).
 * Folders are handed in through the one picker hook (window.showDirectoryPicker, as step 1): id 'cadcraft-support' returns the
 * origin-private folder named in window.__supportPick; any other id returns the set's folder.
 *
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/cadcraft-test/browser-supportfolder.mjs   (on ws11a; here it needs CC_GPU_REMOTE or the VPS test admin)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FX = path.join(REPO, 'tools/cadcraft-test/fixtures/sheetset');
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/cadcraft-supportfolder');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { launch, labCookie, BASE } = await import('../gpu-remote/browser.mjs');
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1800 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {   // the one picker hook: the support folders by name, anything else is the set's folder
  window.showDirectoryPicker = async (o) => { const root = await navigator.storage.getDirectory(); return root.getDirectoryHandle(o?.id === 'cadcraft-support' ? window.__supportPick : 'Clinic'); };
});
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });   // 429 = the site's own rate limit on a burst of reloads, not the page
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const log = () => page.textContent('[data-history]').catch(() => '');
const menu = async (key) => { await page.click('[data-sheetset-menu] > summary'); await page.click('[data-sheetset-menu] [data-ss="' + key + '"]'); };
const b64 = (b) => Buffer.from(b).toString('base64');
const LIN = (a) => `*WAVY,test wavy\nA,${a},-${a}\n`;
const files = {};
const walk = (dir, pre = '') => { for (const n of fs.readdirSync(dir)) { const f = path.join(dir, n); if (fs.statSync(f).isDirectory()) walk(f, pre + n + '/'); else files[pre + n] = fs.readFileSync(f).toString('base64'); } };
walk(FX);
const set = JSON.parse(Buffer.from(files['Clinic.ccsheets'], 'base64').toString());
files['Clinic.ccsheets'] = b64(JSON.stringify(set));   // the dialog writes supportFolder in the step below
files['support/cc-block.shx'] = b64(fs.readFileSync(path.join(REPO, 'fixtures/shx/cc-block.shx')));
files['support/wavy.lin'] = b64(LIN(5));
files['support/boxes.pat'] = b64('*BOXES2,small boxes\n0,0,0,0,4\n90,0,0,0,4\n');
files['support/late.lsp'] = b64('(setq *mw592-marker* "ran")\n');
const putFile = (p, text) => page.evaluate(async ([p, text]) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('Clinic');
  const parts = p.split('/');
  for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
  const w = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
  await w.write(text); await w.close();
}, [p, text]);

try {
  await page.goto(BASE + '/lab/cadcraft?space=model', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.host.sheetSet && !!window.cadcraft.host.supportFolder);
  for (const name of ['No thanks', "Don't show this again"]) { const b = page.getByText(name, { exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.keyboard.press('Escape');
  if (!(await page.isVisible('[data-sheetset-empty]'))) await page.click('#cc-ss-head');
  await page.evaluate(() => { try { localStorage.removeItem('cadcraft.support.scripts'); } catch {} });
  await page.evaluate(async (files) => {
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry('Clinic', { recursive: true }); } catch { /* first run */ }
    const top = await root.getDirectoryHandle('Clinic', { create: true });
    for (const [p, b64] of Object.entries(files)) {
      let d = top;
      const parts = p.split('/');
      for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x, { create: true });
      const w = await (await d.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await w.close();
    }
  }, files);

  console.log('\n== 1. set the support folder, open a sheet');
  await menu('open');
  await page.waitForFunction(() => !!window.cadcraft.host.sheetSet.state.set);
  await menu('support');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  await page.fill('dialog.cc-ss-dialog [data-key="path"]', '../outside');
  await page.click('dialog.cc-ss-dialog [data-key="ok"]');
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => !window.cadcraft.host.sheetSet.state.set.supportFolder), 'a path outside the set is refused');
  await menu('support');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  await page.fill('dialog.cc-ss-dialog [data-key="path"]', 'support');
  await page.click('dialog.cc-ss-dialog [data-key="ok"]');
  // the set's own change loads the folder at once: its script question comes up
  await page.waitForSelector('.cc-ask[open] button[data-key="no"]', { timeout: 10000 });
  ok(/support\.pgp|late\.lsp/.test(await page.textContent('.cc-ask[open]')), 'the first time the folder holds a script, it asks (names the file)');
  await page.screenshot({ path: path.join(SHOTS, '01-ask.png') });
  await page.click('.cc-ask[open] button[data-key="no"]');
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.state().loaded);
  await page.waitForTimeout(400);
  const saved = JSON.parse(await page.evaluate(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Clinic')).getFileHandle('Clinic.ccsheets')).getFile()).text()));
  ok(saved.supportFolder === 'support', 'the set file in the folder keeps supportFolder');
  const h = await log();
  ok(/Support folder support: 3 files loaded/.test(h), 'the history line says what was loaded', h.slice(-500));
  ok(/cc-block\.shx: font loaded/.test(h) && /wavy\.lin: 1 line type loaded/.test(h) && /boxes\.pat: 1 hatch pattern loaded/.test(h), 'one line for each file');
  ok(/1 start-up script in the support folder was left out/.test(h), 'No leaves the script out, and says so');
  ok(await page.evaluate(() => window.cadcraft.engine?.lisp?.get?.('*mw592-marker*') == null && !window.__mwMarker), 'the script did not run');
  await page.dblclick('[data-sheetset-tree] [data-id="p1"]');
  await page.waitForFunction(() => window.cadcraft.doc.meta.name === 'Level 1', null, { timeout: 15000 });
  const drawn = await page.evaluate(async () => {
    const C = window.cadcraft, doc = C.doc;
    const shx = await import('/assets/apps/cadcraft/dev/shx-text.js');
    doc.change('T', () => {
      doc.setStyle('textStyles', 'Blocky', { font: 'cc-block.shx', h: 0, wf: 1, obl: 0 });
      doc.add({ type: 'text', layer: '0', color: null, x: 0, y: 0, h: 20, rot: 0, s: 'LOMBS', ha: 'left', va: 'baseline', wf: 1, style: 'Blocky' });
      doc.add({ type: 'line', layer: '0', color: null, lt: 'WAVY', x1: 0, y1: -30, x2: 200, y2: -30 });
    });
    return { font: shx.LIB.has('cc-block'), lt: doc.linetypes.has('WAVY') ? doc.linetypes.get('WAVY').pattern : null, pat: C.engine.hatchLib?.has('BOXES2') };
  });
  ok(drawn.font && drawn.pat && JSON.stringify(drawn.lt) === '[5,-5]', 'font, line type (5, -5) and hatch pattern are there when the sheet shows', JSON.stringify(drawn));
  await page.evaluate(() => window.cadcraft.view?.fit?.());
  await page.screenshot({ path: path.join(SHOTS, '02-sheet.png') });
  const panel = await page.textContent('[data-ss-support]');
  ok(/Support folder support: 4 files/.test(panel) && /Fonts 1/.test(panel) && /Line types 1/.test(panel) && /Hatch patterns 1/.test(panel) && /Start-up scripts 1/.test(panel), 'the panel lists what the folder holds, by kind', panel);
  ok(/cc-block\.shx/.test(panel) && /wavy\.lin/.test(panel) && /Start-up scripts: left out/.test(panel), 'file names and the script answer show');

  console.log('\n== 2. change the .lin on disk, focus the window');
  ok(!(await page.isVisible('[data-ss-support-changed]')), 'no note before a change');
  await putFile('support/wavy.lin', LIN(9));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForSelector('[data-ss-support-changed]', { timeout: 5000 });
  ok(/wavy\.lin/.test(await page.textContent('[data-ss-support-changed]')), 'the note names the changed file');
  await page.screenshot({ path: path.join(SHOTS, '03-changed.png') });
  await page.click('[data-ss-support-reload]');
  await page.waitForFunction(() => JSON.stringify(window.cadcraft.doc.linetypes.get('WAVY')?.pattern) === '[9,-9]', null, { timeout: 5000 });
  ok(true, 'Reload: the line type in the drawing is now 9, -9');
  ok(!(await page.isVisible('[data-ss-support-changed]')), 'the note is gone after Reload');
  ok(!(await page.isVisible('.cc-ask[open]')), 'Reload did not ask again: the answer No was kept');

  console.log('\n== 3. scripts: ask again, Yes');
  await menu('supportask');
  ok(/not asked yet/.test(await page.textContent('[data-ss-support-scripts]')), 'Ask again forgets the answer');
  await menu('supportreload');
  await page.waitForSelector('.cc-ask[open] button[data-key="yes"]');
  await page.click('.cc-ask[open] button[data-key="yes"]');
  await page.waitForFunction(() => /late\.lsp: start-up script run/.test(document.querySelector('[data-history]').textContent), null, { timeout: 15000 });
  ok(/Start-up scripts: run/.test(await page.textContent('[data-ss-support-scripts]')), 'Yes: the script ran and the panel says so');
  await menu('supportreload');
  await page.waitForTimeout(800);
  ok(!(await page.isVisible('.cc-ask[open]')), 'the Yes is kept for the folder: no second question');

  // ================= MW.1177 =================
  const hist = async () => (await log()) || '';
  const pickIs = (name) => page.evaluate((n) => { window.__supportPick = n; }, name);
  const mkDir = (name, list) => page.evaluate(async ([name, list]) => {
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry(name, { recursive: true }); } catch { /* new */ }
    const d = await root.getDirectoryHandle(name, { create: true });
    for (const [file, spec] of list) {
      let bytes;
      if (spec.url) bytes = new Uint8Array(await (await fetch(spec.url)).arrayBuffer());
      else if (spec.table) {
        const { writeTable } = await import('/assets/apps/cadcraft/dev/stb.js');
        const { DEFAULT_PEN } = await import('/assets/apps/cadcraft/dev/plotstyle.js');
        const pens = { 1: { ...DEFAULT_PEN, color: '#ff0000', lw: spec.lw } };
        bytes = await writeTable(spec.table === 'stb' ? { name: 'x', description: '', named: true, styles: [{ name: 'Normal', ...DEFAULT_PEN }, { name: 'Heavy', ...DEFAULT_PEN, lw: spec.lw }] } : { name: 'x', description: '', pens });
      } else bytes = new TextEncoder().encode(spec.text);
      const w = await (await d.getFileHandle(file, { create: true })).createWritable();
      await w.write(bytes); await w.close();
    }
  }, [name, list]);
  const patchPermission = () => page.evaluate(() => {   // the browser asks again each session: "prompt" until the click that asks
    window.__granted = false; window.__asks = 0;
    FileSystemDirectoryHandle.prototype.queryPermission = async () => (window.__granted ? 'granted' : 'prompt');
    FileSystemDirectoryHandle.prototype.requestPermission = async () => { window.__asks++; window.__granted = true; return 'granted'; };
  });
  const fresh = async () => {   // a new page load = the next session: the browser's own storage (IndexedDB, OPFS) stays
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.host.sheetSet && !!window.cadcraft.host.supportFolder);
    await page.keyboard.press('Escape');
    if (!(await page.isVisible('[data-sheetset-empty]'))) await page.click('#cc-ss-head');
  };
  const mkDirFile = (dir, file, spec) => page.evaluate(async ([dir, file, spec]) => {
    const { writeTable } = await import('/assets/apps/cadcraft/dev/stb.js');
    const { DEFAULT_PEN } = await import('/assets/apps/cadcraft/dev/plotstyle.js');
    const bytes = await writeTable({ name: 'x', description: '', pens: { 1: { ...DEFAULT_PEN, color: '#ff0000', lw: spec.lw } } });
    const w = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle(dir)).getFileHandle(file, { create: true })).createWritable();
    await w.write(bytes); await w.close();
  }, [dir, file, spec]);
  const PGP = 'ZZL, *LINE\n';
  const PAL = JSON.stringify({ format: 'cadcraft-toolpalettes', version: 1, tabs: [{ id: 't1', name: 'Shared', tools: [{ id: 'c1', kind: 'command', name: 'MW1177 line', macro: 'LINE' }] }] });

  console.log('\n== 5. a folder outside the set\'s folder (Choose a folder…)');
  try {
  await mkDir('SharedCad', [
    ['wavy.lin', { text: LIN(7) }], ['arvotest.ttf', { url: '/assets/vendor/arvo-font/1/Arvo-Regular.ttf' }], ['serifit.otf', { url: '/assets/vendor/source-serif-font/1/SourceSerif4-It.otf' }],
    ['shared.ctb', { table: 'ctb', lw: 0.5 }], ['heavy.stb', { table: 'stb', lw: 0.7 }], ['shared.cctoolpalette', { text: PAL }], ['shared.pgp', { text: PGP }],
  ]);
  await pickIs('SharedCad');
  const widthBefore = await page.evaluate(async () => { const F = await import('/assets/apps/cadcraft/dev/font.js'); return [F.advanceIn('arvotest', 'Hamburgefonstiv'), F.advanceIn('serifit', 'Hamburgefonstiv')]; });
  await page.evaluate(() => { const h = window.cadcraft.host, f = h.supportFolderChanged; window.__chg = []; h.supportFolderChanged = () => { window.__chg.push([...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family)); f?.(); }; });
  await menu('support');
  await page.waitForSelector('dialog.cc-ss-dialog[open]');
  ok(await page.isVisible('dialog.cc-ss-dialog [data-key="choose"]'), 'the dialog has Choose a folder… beside the path field');
  await page.screenshot({ path: path.join(SHOTS, '04-dialog.png') });
  await page.click('dialog.cc-ss-dialog [data-key="choose"]');
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.state().outside && window.cadcraft.host.supportFolder.state().loaded, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const saved2 = JSON.parse(await page.evaluate(async () => (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Clinic')).getFileHandle('Clinic.ccsheets')).getFile()).text()));
  ok(saved2.supportOutsideV1 === 'SharedCad' && saved2.supportFolder === undefined, 'the set file keeps only the folder\'s name (new field), no path', JSON.stringify([saved2.supportOutsideV1, saved2.supportFolder]));
  ok(!JSON.stringify(saved2).includes('handle'), 'no handle in the set file');
  const h5 = await hist();
  ok(/Support folder SharedCad: 7 files loaded/.test(h5), 'the history says what was loaded from the outside folder', h5.slice(-600));
  const panel5 = await page.textContent('[data-ss-support]');
  ok(/outside the set's folder/.test(panel5) && /SharedCad/.test(panel5) && /Fonts 2/.test(panel5) && /Plot styles 2/.test(panel5), 'the panel names the folder and says it is outside the set', panel5);
  await page.screenshot({ path: path.join(SHOTS, '05-outside.png') });
  await page.waitForFunction(() => window.cadcraft.host.supportFolder && [...document.fonts].some((f) => f.family === 'arvotest' && f.status === 'loaded') && [...document.fonts].some((f) => f.family === 'serifit' && f.status === 'loaded'), null, { timeout: 15000 });
  const widthAfter = await page.evaluate(async () => { const F = await import('/assets/apps/cadcraft/dev/font.js'); return [F.advanceIn('arvotest', 'Hamburgefonstiv'), F.advanceIn('serifit', 'Hamburgefonstiv'), F.advanceIn('nosuchfontxyz', 'Hamburgefonstiv')]; });
  ok(Math.abs(widthAfter[0] - widthAfter[2]) > 20 && Math.abs(widthAfter[1] - widthAfter[2]) > 20, 'a .ttf and an .otf: text measures in their own face, not the fallback\'s', JSON.stringify([widthBefore, widthAfter]));
  ok(Math.abs(widthBefore[0] - widthAfter[2]) < 1 && Math.abs(widthAfter[0] - widthBefore[0]) > 20, 'before the file loaded the text was in the fallback (the same width as an unknown face)', JSON.stringify([widthBefore, widthAfter]));
  ok(await page.evaluate(() => window.__chg.some((fams) => fams.includes('arvotest') && fams.includes('serifit'))), 'the page is told to draw again when the fonts have loaded');
  // plot style list
  await page.evaluate(() => { window.cadcraft.engine.text('PLOT'); });
  await page.waitForSelector('[data-plot-style]', { state: 'visible', timeout: 10000 });
  const opts = await page.$$eval('[data-plot-style] option', (o) => o.map((x) => x.textContent));
  ok(opts.includes('shared (folder SharedCad)') && opts.includes('heavy (folder SharedCad)'), 'the Plot window lists the .ctb and .stb marked with the folder', JSON.stringify(opts));
  ok(!(await page.evaluate(() => (localStorage.getItem('cadcraft.plotStyleLibrary.v1') || '').includes('shared'))), 'listed tables are not copied into the page storage');
  await page.screenshot({ path: path.join(SHOTS, '06-plot.png') });
  const chosen = await page.evaluate(() => { const sel = document.querySelector('[data-plot-style]'); const o = [...sel.options].find((x) => x.textContent === 'shared (folder SharedCad)'); sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); return o.value; });
  await page.waitForTimeout(400);
  const copy = await page.evaluate(() => { const d = window.cadcraft.doc; const t = (d.meta.plotStyles?.tables || []).find((x) => x.name === 'shared'); return { has: !!t, lw: t?.pens?.[1]?.lw, support: t?.support, style: d.layout ? d.layout.plotStyle : d.meta.plotStyles?.model }; });
  ok(copy.has && copy.lw === 0.5 && !copy.support && copy.style === 'shared', 'plotting with it copies it into the drawing (without the folder mark)', JSON.stringify(copy));
  ok(!(await page.evaluate(() => (localStorage.getItem('cadcraft.plotStyleLibrary.v1') || '').includes('shared'))), 'choosing it did not put it into the page storage either');
  await page.evaluate(() => document.querySelector('[data-plot-close]')?.click());
  // palette and alias
  await page.evaluate(() => { window.cadcraft.engine.text('TOOLPALETTES'); });
  await page.waitForSelector('[data-tp-tool="MW1177 line"]', { timeout: 10000 }).catch(() => {});
  ok(await page.isVisible('[data-tp-tool="MW1177 line"]'), 'the .cctoolpalette shows its tool in the palette');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.fill('[data-cmd-input]', ''); await page.click('[data-cmd-input]');
  await page.keyboard.type('ZZL'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.cadcraft.engine.running || null) === 'LINE', 'the .pgp alias ZZL typed at the command line runs LINE');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  } catch (err) {
    ok(false, 'step 5 stopped', String(err.message).split('\n')[0].slice(0, 300));
    await page.screenshot({ path: path.join(SHOTS, 'error-5.png') }).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }

  console.log('\n== 6. the file changes on disk');
  try {
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(500);
  ok(!(await page.isVisible('[data-ss-support-changed]')), 'no note before a change');
  await mkDirFile('SharedCad', 'shared.ctb', { table: 'ctb', lw: 0.7 });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForSelector('[data-ss-support-changed]', { timeout: 6000 });
  ok(/shared\.ctb/.test(await page.textContent('[data-ss-support-changed]')), 'the Reload note names the table file');
  await page.click('[data-ss-support-reload]');
  await page.waitForTimeout(800);
  const after = await page.evaluate(async () => {
    const P = await import('/assets/apps/cadcraft/dev/plotstyle.js');
    const d = window.cadcraft.doc;
    return { list: P.findTable({ meta: {} }, 'shared')?.pens?.[1]?.lw, mine: (d.meta.plotStyles.tables.find((x) => x.name === 'shared') || {}).pens?.[1]?.lw };
  });
  ok(after.list === 0.7, 'after Reload the list holds the new table', JSON.stringify(after));
  ok(after.mine === 0.5, 'a drawing that already took a copy keeps its copy', JSON.stringify(after));
  } catch (err) {
    ok(false, 'step 6 stopped', String(err.message).split('\n')[0].slice(0, 300));
    await page.screenshot({ path: path.join(SHOTS, 'error-6.png') }).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }

  console.log('\n== 7. the next session: one line and a button, never a question on its own');
  try {
  await fresh();
  await patchPermission();
  await menu('open');
  await page.waitForFunction(() => !!window.cadcraft.host.sheetSet.state.set);
  await page.dblclick('[data-sheetset-tree] [data-id="p1"]');
  await page.waitForFunction(() => window.cadcraft.doc.meta.name === 'Level 1', null, { timeout: 15000 });
  await page.waitForSelector('[data-ss-support-grant]', { timeout: 10000 });
  ok(/needs your permission again/.test(await page.textContent('[data-ss-support-pending]')), 'the panel has one line about the permission, with a Load support folder button');
  ok(await page.evaluate(() => window.__asks) === 0 && !(await page.isVisible('dialog[open]')), 'nothing asked on its own: no permission request, no dialog');
  ok(!(await page.evaluate(() => window.cadcraft.host.supportFolder.state().entries.length)), 'nothing loaded yet');
  await page.screenshot({ path: path.join(SHOTS, '07-permission.png') });
  await page.click('[data-ss-support-grant]');
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.state().entries.length === 7, null, { timeout: 15000 });
  ok(await page.evaluate(() => window.__asks) === 1 && !(await page.isVisible('[data-ss-support-grant]')), 'after the click the browser was asked once and the files load');
  await page.waitForFunction(() => /Support folder SharedCad: 7 files loaded/.test(document.querySelector('[data-history]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/Support folder SharedCad: 7 files loaded/.test(await hist()), 'the history says what was loaded', (await hist()).slice(-400));
  } catch (err) {
    ok(false, 'step 7 stopped', String(err.message).split('\n')[0].slice(0, 300));
    await page.screenshot({ path: path.join(SHOTS, 'error-7.png') }).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }

  console.log('\n== 8. a computer with no handle for the set');
  try {
  await page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const q = indexedDB.open('cadcraft-backup', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    await new Promise((res) => { const tx = db.transaction('kv', 'readwrite'), st = tx.objectStore('kv'); st.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { if (String(c.key).startsWith('support:set:')) c.delete(); c.continue(); } }; tx.oncomplete = res; });
    db.close();
  });
  await fresh();
  await patchPermission();
  await menu('open');
  await page.waitForFunction(() => !!window.cadcraft.host.sheetSet.state.set);
  await page.dblclick('[data-sheetset-tree] [data-id="p1"]');
  await page.waitForSelector('[data-ss-support-choose]', { timeout: 10000 });
  ok(/expects the support folder SharedCad/.test(await page.textContent('[data-ss-support-pending]')), 'one line says which folder name the set expects, with a Choose button');
  ok(!(await page.isVisible('dialog[open]')), 'nothing fails and nothing is asked');
  await page.screenshot({ path: path.join(SHOTS, '08-expected.png') });
  await pickIs('SharedCad');
  await page.click('[data-ss-support-choose]');
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.state().entries.length === 7, null, { timeout: 15000 });
  ok(true, 'Choose: the folder loads');
  } catch (err) {
    ok(false, 'step 8 stopped', String(err.message).split('\n')[0].slice(0, 300));
    await page.screenshot({ path: path.join(SHOTS, 'error-8.png') }).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }

  console.log('\n== 9. your own folder in Options: first, the set\'s wins, Forget');
  try {
  await mkDir('MineCad', [['wavy.lin', { text: LIN(3) }], ['mineonly.lin', { text: '*MINEONLY,m\nA,2,-2\n' }]]);
  await pickIs('MineCad');
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.showModal?.());
  await page.waitForSelector('[data-support-choose]', { state: 'attached', timeout: 5000 });
  ok(/No folder chosen/.test(await page.textContent('[data-support-name]')), 'Options: Support folder with Choose…, no folder yet');
  await page.screenshot({ path: path.join(SHOTS, '09-options.png') });
  await page.evaluate(() => document.querySelector('[data-support-choose]').click());
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.ownState().loaded, null, { timeout: 15000 });
  await page.waitForFunction(() => /Line types/.test(document.querySelector('[data-support-kinds]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/MineCad/.test(await page.textContent('[data-support-name]')) && /Line types 2/.test(await page.textContent('[data-support-kinds]')), 'Options names the folder and lists what it holds by kind', await page.textContent('[data-support-kinds]'));
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.close?.());
  await page.click('[data-sheetset-menu] > summary'); await page.click('[data-sheetset-menu] [data-ss="supportreload"]');
  await page.waitForTimeout(1500);
  const h9 = await hist();
  const iOwn = h9.lastIndexOf('Support folder MineCad:'), iSet = h9.lastIndexOf('Support folder SharedCad:');
  ok(iOwn >= 0 && iSet > iOwn, 'your folder loads first, then the set\'s', String([iOwn, iSet]));
  ok(/support folder wins over MineCad for wavy/i.test(h9) || /wins over MineCad/.test(h9), 'on a name both hold the history says the set\'s wins', h9.slice(-500));
  const lts = await page.evaluate(() => ({ wavy: window.cadcraft.doc.linetypes.get('WAVY')?.pattern, mine: window.cadcraft.doc.linetypes.has('MINEONLY') }));
  ok(JSON.stringify(lts.wavy) === '[7,-7]' && lts.mine, 'the set\'s line type is in use, your own other one is there too', JSON.stringify(lts));
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.showModal?.());
  await page.evaluate(() => document.querySelector('[data-support-forget]').click());
  await page.waitForFunction(() => /forgotten/.test(document.querySelector('[data-support-name]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/forgotten for the next start/.test(await page.textContent('[data-support-name]')) && /stays until/.test(await page.textContent('[data-support-name]')), 'Forget: the line says what was loaded stays until reload');
  ok(await page.evaluate(() => window.cadcraft.doc.linetypes.has('MINEONLY')), 'what was loaded this session stays');
  await page.screenshot({ path: path.join(SHOTS, '10-forgot.png') });
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.close?.());
  // a browser with no folder picker
  await page.evaluate(() => { window.showDirectoryPicker = undefined; });
  await page.evaluate(() => window.cadcraft.host.supportFolderChanged());
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.showModal?.());
  ok(await page.evaluate(() => !document.querySelector('[data-support-nopicker]').hidden && !!document.querySelector('[data-support-choose]')), 'without a folder picker the buttons are there and say it is picked again each session');
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.close?.());
  } catch (err) {
    ok(false, 'step 9 stopped', String(err.message).split('\n')[0].slice(0, 300));
    await page.screenshot({ path: path.join(SHOTS, 'error-9.png') }).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }

  console.log('\n== 10. your own folder at start, for every drawing (no set open)');
  try {
  await fresh();
  ok(await page.evaluate(() => !window.cadcraft.host.supportFolder.ownState().has), 'after Forget the next start has no folder of your own');
  await page.addInitScript(() => {   // the next loads: permission is "prompt" from the very start of the page
    window.__granted = false; window.__asks = 0;
    FileSystemDirectoryHandle.prototype.queryPermission = async () => (window.__granted ? 'granted' : 'prompt');
    FileSystemDirectoryHandle.prototype.requestPermission = async () => { window.__asks++; window.__granted = true; return 'granted'; };
  });
  await pickIs('MineCad');
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.showModal?.());
  await page.evaluate(() => document.querySelector('[data-support-choose]').click());
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.ownState().loaded, null, { timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.close?.());
  await fresh();
  await patchPermission();
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.ownState().pending === 'permission', null, { timeout: 10000 });
  ok(await page.evaluate(() => window.__asks) === 0 && !(await page.isVisible('dialog[open]')), 'at start the browser needs a click: nothing is asked on its own');
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.showModal?.());
  ok(await page.evaluate(() => !document.querySelector('[data-support-grant]').hidden), 'Options shows the one Load support folder button');
  await page.evaluate(() => document.querySelector('[data-support-grant]').click());
  await page.waitForFunction(() => window.cadcraft.host.supportFolder.ownState().loaded, null, { timeout: 15000 });
  ok(await page.evaluate(() => window.cadcraft.doc.linetypes.has('MINEONLY')), 'your folder loaded for a drawing with no set open');
  await page.evaluate(() => document.querySelector('[data-app-settings]')?.close?.());
  } catch (err) {
    ok(false, 'step 10 stopped', String(err.message).split('\n')[0].slice(0, 300));
    await page.screenshot({ path: path.join(SHOTS, 'error-10.png') }).catch(() => {});
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).catch(() => {});
  }

  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  ok(false, 'browser run', err.stack || err.message);
  await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {});
} finally {
  await page.evaluate(async () => { for (const n of ['Clinic', 'SharedCad', 'MineCad']) { try { await (await navigator.storage.getDirectory()).removeEntry(n, { recursive: true }); } catch { /* gone */ } } }).catch(() => {});
  await page.evaluate(() => { try { localStorage.removeItem('cadcraft.support.scripts'); } catch {} }).catch(() => {});
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
