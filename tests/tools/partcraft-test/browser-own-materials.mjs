#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-own-materials.mjs — your own materials in headless Chromium at /lab/partcraft: My materials, Copy from Aluminum 6061, renamed, yield 250,
 * a source typed, saved and in the material pick; density 0 refused with the range named; Different along and across (E 3200 / 2400, studies
 * use across); five curve points draw the graph; the card given to a 100 × 50 × 20 block (mass follows the density); a static study's report names
 * the card, its source and the stiffness used; export, delete, import: the card is back with curve and sources; a part opened with no cards of
 * its own still has its material; the drawing's title block shows the name.
 * Then libraries in a folder (MW.777): a chosen folder's cards in the Material list, a random .json skipped with a count, a library made and reopened,
 * the question when the file changed outside, copy, delete, a study, the folder offered again, a browser with no picker.
 * Then several folders at once (MW.804): two added, same names told apart, a card written into its own folder only, one removed, both remembered,
 * the one folder of before carried over. --folder-only runs the two folder parts, --several-only the last.
 *   node tools/partcraft-test/browser-own-materials.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cantileverPart, helpers } from './browser-simulation.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const { facePoint, viewAs, choose, setNum } = helpers(h);
  console.log('\n== own materials');
  await pc(() => window.partcraft.exactReady());
  await pc(() => localStorage.removeItem('partcraft.materials'));
  const part = await cantileverPart(100, 50, 20);
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(part));
  await built();
  // 1. copy from Aluminum 6061, rename, yield 250, source
  await page.click('[data-part-my-materials]');
  await page.waitForSelector('[data-my-materials][open]');
  await page.selectOption('[data-mym-copy]', 'al6061');
  await page.click('[data-mym-copy-btn]');
  await page.fill('[data-mym="name"]', '6082-T6 (supplier sheet)');
  await page.fill('[data-mym="yield"]', '250');
  await page.fill('[data-mym="src_yield"]', 'supplier sheet 2026-11');
  // 2. density 0 refused, the range named
  await page.fill('[data-mym="density"]', '0');
  await page.click('[data-mym-save]');
  let msg = await page.textContent('[data-mym-msg]');
  ok(/Density/.test(msg) && /1/.test(msg) && /30000/.test(msg) && /kg\/m³/.test(msg), 'density 0 refused, the range is named: ' + msg);
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.materials') || '[]').length)) === 0, 'nothing was kept');
  await page.fill('[data-mym="density"]', '2700');
  // 3. different along and across, E 3200 / 2400, studies use across; five curve points
  await page.check('[data-mym="two"]');
  await page.fill('[data-mym="E"]', '3200'); await page.fill('[data-mym="E2"]', '2400');
  await page.selectOption('[data-mym="use"]', 'across');
  await page.fill('[data-mym="src_E"]', 'datasheet table 3');
  await page.fill('[data-mym="curve"]', '0\t0\n0,2\t170\n1\t240\n5\t270\n10\t285');
  ok((await page.getAttribute('[data-mym-graph]', 'data-points')) === '5', 'five curve points: the graph draws');
  const px = await page.evaluate(() => { const c = document.querySelector('[data-mym-graph]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 150 && d[i] < 100 && d[i + 3] > 0) n++; return n; });
  ok(px > 100, `the graph has a blue line (${px} pixels)`);
  await page.click('[data-mym-save]');
  msg = await page.textContent('[data-mym-msg]');
  ok(/Saved 6082-T6/.test(msg), 'saved: ' + msg);
  const kept = await pc(() => JSON.parse(localStorage.getItem('partcraft.materials')));
  ok(kept.length === 1 && kept[0].yield === 250 && kept[0].E2 === 2400 && kept[0].use === 'across' && kept[0].curve.length === 5 && kept[0].curve[1][0] === 0.2 && kept[0].src.yield === 'supplier sheet 2026-11', 'kept in this browser with the curve, the decimal comma read, the sources');
  await shot('own-materials-card');
  // 5a. export, delete, import
  const dl = page.waitForEvent('download');
  await page.click('[data-mym-export-json]');
  const file = path.join(h.OUT, 'my-materials.json');
  await (await dl).saveAs(file);
  const exported = fs.readFileSync(file, 'utf8');
  ok(/partcraft-materials/.test(exported) && /supplier sheet 2026-11/.test(exported) && /"curve"/.test(exported), 'the exported file has the format, the sources and the curve');
  await page.click('[data-mym-delete]');
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.materials') || '[]').length)) === 0, 'deleted');
  await page.setInputFiles('[data-mym-file]', file);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('partcraft.materials') || '[]').length === 1);
  const back = await pc(() => JSON.parse(localStorage.getItem('partcraft.materials'))[0]);
  ok(back.curve.length === 5 && back.src.E === 'datasheet table 3' && back.E2 === 2400, 'import: the card is back with its curve and sources');
  // a refused import is listed
  const badFile = path.join(h.OUT, 'bad-materials.json');
  fs.writeFileSync(badFile, JSON.stringify({ format: 'partcraft-materials', version: 1, materials: [{ name: 'Bad', density: 0, E: 1000, nu: 0.3, yield: 5 }] }));
  await page.setInputFiles('[data-mym-file]', badFile);
  await page.waitForFunction(() => /Refused Bad/.test(document.querySelector('[data-mym-msg]').textContent));
  ok(true, 'a refused card is listed with its reason');
  await page.click('[data-mym-close]');
  await page.waitForFunction(() => !document.querySelector('[data-my-materials]'));
  // 4. give the card to the block
  const opt = await page.$eval('[data-part-material]', (s) => { const o = [...s.options].find((x) => x.textContent.startsWith('6082-T6')); return o ? o.value : null; });
  ok(!!opt, 'the card is in the material pick');
  await page.selectOption('[data-part-material]', opt);
  const pm = await pc(() => window.partcraft.part.material);
  ok(pm.name === '6082-T6 (supplier sheet)' && Math.abs(pm.density - 2.7) < 1e-9 && pm.card.E2 === 2400, 'the part keeps a copy of the card');
  // study
  await choose('simulation');
  await page.click('[data-sim-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.simulation);
  await page.selectOption('[data-sim-mesher]', 'voxel');
  await page.selectOption('[data-sim-material]', await page.$eval('[data-sim-material]', (s) => [...s.options].find((x) => x.textContent.startsWith('6082-T6')).value));
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.material?.E === 2400);
  await setNum('[data-sim-size]', 5);
  await viewAs('left'); await tool('simulation-fixed');
  await page.waitForSelector('[data-sim-pick][aria-pressed="true"]');
  const left = await facePoint([-1, 0, 0]); await page.mouse.click(left.x, left.y);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.constraints[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  await viewAs('right'); await tool('simulation-force');
  const right = await facePoint([1, 0, 0]); await page.mouse.click(right.x, right.y);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.loads[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  await page.selectOption('[data-sim-dir]', '-y'); await setNum('[data-sim-force]', 100);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.loads[0]?.total === 100);
  await tool('simulation-solve');
  await page.waitForSelector('[data-sim-max-disp]', { timeout: 120000 });
  const rep = (await page.textContent('[data-sim-table]')).replace(/\s+/g, ' ');
  ok(/6082-T6 \(supplier sheet\)/.test(rep) && /supplier sheet 2026-11/.test(rep) && /datasheet table 3/.test(rep) && /Studied as isotropic with E across = 2400/.test(rep), 'the report names the card, its sources and the stiffness used: ' + rep.slice(0, 260));
  await shot('own-materials-report');
  // mass follows the density: 100 × 50 × 20 mm = 100 cm³ × 2.7 = 270 g
  const mass = await pc(() => { const m = window.partcraft.regen.stats; return m ? m.volume * window.partcraft.part.material.density / 1000 : null; });
  ok(mass && Math.abs(mass - 270) < 1, `mass follows the density: ${mass && mass.toFixed(2)} g (100 × 50 × 20 mm × 2.7 g/cm³ = 270 g)`);
  // 6. the title block shows the name
  await choose('design');
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  const words = await page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((x) => x.textContent));
  ok(words.some((w) => w.includes('6082-T6 (supplier sheet)')), 'the drawing\'s title block shows the name');
  // 5b. the file keeps the material: open it with no cards of its own
  const text = await pc(() => window.partcraft.host.P.toJSON(window.partcraft.part));
  await pc(() => localStorage.removeItem('partcraft.materials'));
  const ctx2 = await h.browser.newContext({ viewport: { width: 1440, height: 900 }, ...(fs.existsSync('/tmp/claude-0/pc-browser-state.json') ? { storageState: '/tmp/claude-0/pc-browser-state.json' } : {}) });
  if (process.env.CC_GPU_REMOTE === '1') await ctx2.addCookies((await import('../gpu-remote/browser.mjs')).labCookie());   // on the workstation the lab cookie comes from the runner
  const p2 = await ctx2.newPage();
  await p2.goto(h.BASE + '/lab/partcraft');
  await p2.waitForFunction(() => !!window.partcraft && !!window.partcraft.openText, null, { timeout: 60000 });
  await p2.evaluate(() => localStorage.removeItem('partcraft.materials'));
  await p2.evaluate((t) => window.partcraft.openText(t, 'Block.partcraft.json'), text);
  await p2.waitForTimeout(800);
  const m2 = await p2.evaluate(() => window.partcraft.part.material);
  const sel = await p2.$eval('[data-part-material]', (s) => s.options[s.selectedIndex].textContent).catch(() => '');
  ok(m2 && m2.name === '6082-T6 (supplier sheet)' && m2.card && m2.card.E2 === 2400 && /6082-T6/.test(sel), 'a browser with no cards: the part still has its material card (' + sel + ')');
  await ctx2.close();
  const own = h.problems.filter((p) => !/status of 429/.test(p));
  ok(own.length === 0, 'no console errors' + (own.length ? ': ' + own.join(' | ') : ''));
}

/** MW.777: libraries in a chosen folder. The system's folder dialog cannot be driven from a test, so showDirectoryPicker hands back a real
 *  directory handle of this origin's private file system; reading, writing, remembering and permission are the browser's own. */
export async function runFolder(h) {
  const { ok } = h;
  console.log('\n== material libraries in a folder');
  const problems = [];
  const page = await h.ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });   // the site's own rate limit on the account library calls of the shared test sign-in
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('mw777-Materials', { create: true });
    if (sessionStorage.getItem('mw777-prompt')) {
      FileSystemHandle.prototype.queryPermission = async () => 'prompt';
      FileSystemHandle.prototype.requestPermission = async () => 'granted';
    }
  });
  const boot = async () => {
    await page.goto(h.BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.partcraft && !!window.partcraft.regen, null, { timeout: 60000 });
  };
  const disk = (name, text) => page.evaluate(async ([n, t]) => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('mw777-Materials', { create: true });
    if (t === undefined) { try { return await (await (await d.getFileHandle(n)).getFile()).text(); } catch { return null; } }
    const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(t); await w.close(); return t;
  }, [name, text]);
  const msg = () => page.textContent('[data-mym-msg]');
  const note = () => page.textContent('[data-mym-folders]');
  const says = (re) => page.waitForFunction((r) => new RegExp(r).test(document.querySelector('[data-mym-msg]').textContent), re.source);
  const options = () => page.$$eval('[data-part-material] optgroup', (g) => g.map((x) => x.label + ': ' + [...x.children].map((o) => o.textContent.split(' — ')[0]).join(', ')));
  const openDlg = async () => { await page.click('[data-part-my-materials]'); await page.waitForSelector('[data-my-materials][open]'); };
  const closeDlg = async () => { await page.click('[data-mym-close]'); await page.waitForFunction(() => !document.querySelector('[data-my-materials]')); };

  await boot();
  await page.evaluate(async () => {
    localStorage.removeItem('partcraft.materials'); localStorage.removeItem('partcraft.matlib'); indexedDB.deleteDatabase('partcraft-matlib');
    try { await (await navigator.storage.getDirectory()).removeEntry('mw777-Materials', { recursive: true }); } catch { /* none */ }
  });
  await boot();
  // 1. a folder holding an exported cards file, and 4. a random JSON file
  await openDlg();
  await page.click('[data-mym-copy-btn]');
  await page.fill('[data-mym="name"]', 'Exported alloy');
  await page.click('[data-mym-save]'); await says(/Saved/);
  const dl = page.waitForEvent('download');
  await page.click('[data-mym-export-all]');
  const file = path.join(h.OUT, 'Exported.json');
  await (await dl).saveAs(file);
  await page.click('[data-mym-delete]');
  await disk('Exported.json', fs.readFileSync(file, 'utf8'));
  await disk('random.json', '{"hello":[1,2,3]}');
  await page.click('[data-mym-folder-choose]');
  await page.waitForSelector('[data-mym-lib="Exported.json"]');
  ok(/1 library/.test(await note()) && /1 \.json file is not a material library and was skipped/.test(await note()), 'the random JSON file is skipped with a count: ' + await note());
  await closeDlg();
  ok((await options()).join('|') === 'Exported: Exported alloy', 'the folder\'s card is in the Material list under its library: ' + (await options()).join('|'));
  await page.selectOption('[data-part-material]', { value: 'f0:0' });
  let pm = await page.evaluate(() => window.partcraft.part.material);
  ok(pm.name === 'Exported alloy' && pm.card && pm.card.E > 0, 'a part takes a copy of the folder card');
  ok((await page.$eval('[data-part-material]', (s) => s.value)) === 'f0:0', 'the list shows it as the part\'s material');
  // 2. new library "Shop" with a card
  await openDlg();
  await page.fill('[data-mym-lib-name]', 'Shop');
  await page.click('[data-mym-lib-new]'); await says(/Made Shop\.json/);
  ok(/partcraft-materials/.test(await disk('Shop.json') || ''), 'Shop.json appears');
  await page.click('[data-mym-new]');
  ok((await page.inputValue('[data-mym="where"]')) === '1/Shop.json', 'a new card goes to the library just made');
  await page.fill('[data-mym="name"]', 'Shop ply');
  await page.fill('[data-mym="density"]', '650');
  await page.click('[data-mym-save]'); await says(/Saved Shop ply in Shop\.json/);
  ok(JSON.parse(await disk('Shop.json')).materials[0].density === 650, 'the card is written to Shop.json');
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('partcraft.materials') || '[]').length)) === 0, 'and not into the browser\'s own list');
  await page.screenshot({ path: path.join(h.OUT, 'matlib-dialog.png') });
  // reopen: the page is loaded again, the folder comes back by itself
  await boot();
  await page.waitForSelector('[data-part-material] optgroup[label="Shop"]', { state: 'attached', timeout: 15000 });
  ok((await options()).some((x) => x === 'Shop: Shop ply'), 'after a reload the folder is remembered and Shop opens with the card: ' + (await options()).join('|'));
  await openDlg();
  await page.click('[data-mym-card="Shop ply"]');
  ok((await page.inputValue('[data-mym="density"]')) === '650', 'the card reopens with its values');
  // 3. changed outside, then save: it asks
  const outside = JSON.parse(await disk('Shop.json'));
  outside.materials.push({ name: 'Added outside', density: 900, E: 900, nu: 0.3, yield: 9 });
  await disk('Shop.json', JSON.stringify(outside));
  await page.fill('[data-mym="yield"]', '33');
  await page.click('[data-mym-folder-reread]');
  await page.waitForSelector('[data-mym-lib="Shop.json"][data-mym-card="Added outside"]');
  ok((await page.inputValue('[data-mym="yield"]')) === '33', 'Read the folder again lists the outside card and keeps what was typed');
  await page.click('[data-mym-save]');
  await page.waitForSelector('#pc-ask-h');
  const q = await page.textContent('dialog:has(#pc-ask-h) .pc-dialog-text');
  ok(/Shop\.json changed on disk since it was read/.test(q), 'the file changed outside: it asks: ' + q);
  await page.screenshot({ path: path.join(h.OUT, 'matlib-changed.png') });
  const before = await disk('Shop.json');
  await page.click('dialog:has(#pc-ask-h) [data-key="cancel"]'); await says(/left as it is/);
  ok((await disk('Shop.json')) === before && (await page.inputValue('[data-mym="yield"]')) === '33', 'Leave the file: nothing written, the typed value stays');
  await page.click('[data-mym-save]'); await page.waitForSelector('#pc-ask-h');
  await page.click('dialog:has(#pc-ask-h) [data-key="ok"]'); await says(/Saved Shop ply/);
  let now = JSON.parse(await disk('Shop.json')).materials;
  ok(now.length === 2 && now[0].yield === 33 && now[1].name === 'Added outside', 'Write: the change is put in, the outside card is kept');
  // edit, copy to the browser, delete
  await page.selectOption('[data-mym="where"]', '');
  ok(await page.isVisible('[data-mym-copies]'), 'choosing another place says that Save makes a copy');
  await page.click('[data-mym-save]'); await says(/Saved Shop ply\./);
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('partcraft.materials'))[0].name)) === 'Shop ply' && JSON.parse(await disk('Shop.json')).materials.length === 2, 'the copy is in this browser, the file keeps its own');
  await page.click('[data-mym-lib="Shop.json"][data-mym-card="Added outside"]');
  await page.click('[data-mym-delete]'); await says(/Deleted Added outside/);
  ok(JSON.parse(await disk('Shop.json')).materials.map((m) => m.name).join() === 'Shop ply', 'Delete takes the card out of the file');
  await closeDlg();
  // a study takes a folder card
  await page.selectOption('[data-part-material]', await page.$eval('[data-part-material] optgroup[label="Shop"] option', (o) => o.value));
  ok((await page.evaluate(() => window.partcraft.part.material.name)) === 'Shop ply', 'the part takes the Shop card');
  await page.selectOption('[data-workspace]', 'simulation');
  await page.click('[data-sim-new]');
  await page.waitForSelector('[data-sim-material] optgroup[label="Shop"]', { state: 'attached' });
  await page.selectOption('[data-sim-material]', await page.$eval('[data-sim-material] optgroup[label="Exported"] option', (o) => o.value));
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.material?.name === 'Exported alloy');
  ok(true, 'a study takes a folder card');
  // the browser asks again: the folder is offered
  await page.evaluate(() => sessionStorage.setItem('mw777-prompt', '1'));
  await boot();
  await openDlg();
  await page.waitForSelector('[data-mym-folder-again]');
  ok(/mw777-Materials/.test(await page.textContent('[data-mym-folder-again]')) && (await page.$$('[data-mym-lib="Shop.json"]')).length === 0, 'without permission the folder is offered again, not opened');
  await page.click('[data-mym-folder-again]');
  await page.waitForSelector('[data-mym-lib="Shop.json"]');
  ok(true, 'Open again brings the libraries back');
  await closeDlg();
  // a browser with no folder picker says so
  const p3 = await h.ctx.newPage();
  await p3.addInitScript(() => { delete window.showDirectoryPicker; delete Window.prototype.showDirectoryPicker; });
  await p3.goto(h.BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await p3.waitForFunction(() => !!window.partcraft && !!window.partcraft.regen, null, { timeout: 60000 });
  await p3.click('[data-part-my-materials]');
  ok(/cannot open a folder/.test(await p3.textContent('[data-mym-folder-note]')) && (await p3.$$('[data-mym-folder-choose]')).length === 0, 'no folder picker: the dialog says so');
  await p3.close();
  await page.evaluate(() => { localStorage.removeItem('partcraft.materials'); localStorage.removeItem('partcraft.matlib'); indexedDB.deleteDatabase('partcraft-matlib'); });
  await page.close();
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
}

/** MW.804: several folders at once. The stand-in picker hands back the private directory named in window.__pick (a path, so two can share a name). */
export async function runSeveral(h) {
  const { ok } = h;
  console.log('\n== several material library folders');
  const problems = [];
  const page = await h.ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      let d = await navigator.storage.getDirectory();
      for (const p of window.__pick.split('/')) d = await d.getDirectoryHandle(p, { create: true });
      return d;
    };
    if (sessionStorage.getItem('mw804-prompt')) {
      FileSystemHandle.prototype.queryPermission = async () => 'prompt';
      FileSystemHandle.prototype.requestPermission = async () => 'granted';
    }
  });
  const boot = async () => {
    await page.goto(h.BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.partcraft && !!window.partcraft.regen, null, { timeout: 60000 });
  };
  const disk = (dir, name, text) => page.evaluate(async ([p, n, t]) => {
    let d = await navigator.storage.getDirectory();
    for (const x of p.split('/')) d = await d.getDirectoryHandle(x, { create: true });
    if (t === null) { try { return await (await (await d.getFileHandle(n)).getFile()).text(); } catch { return null; } }
    const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(t); await w.close(); return t;
  }, [dir, name, text ?? null]);
  const lib = (...cards) => JSON.stringify({ format: 'partcraft-materials', version: 1, materials: cards.map(([name, density]) => ({ name, density, E: 1000, nu: 0.3, yield: 10 })) });
  const msg = () => page.textContent('[data-mym-msg]');
  const says = (re) => page.waitForFunction((r) => new RegExp(r).test(document.querySelector('[data-mym-msg]').textContent), re.source);
  const heads = () => page.$$eval('[data-mym-list] [data-mym-head]', (x) => x.map((e) => e.textContent));
  const rows = () => page.$$eval('[data-mym-folders] li', (x) => x.map((e) => e.querySelector('span').textContent));
  const groups = () => page.$$eval('[data-part-material] optgroup', (g) => g.map((x) => x.label + ': ' + [...x.children].map((o) => o.textContent.split(' — ')[0]).join(', ')));
  const openDlg = async () => { await page.click('[data-part-my-materials]'); await page.waitForSelector('[data-my-materials][open]'); };
  const closeDlg = async () => { await page.click('[data-mym-close]'); await page.waitForFunction(() => !document.querySelector('[data-my-materials]')); };
  const add = async (path, n) => {
    await page.evaluate((p) => { window.__pick = p; }, path);
    await page.click('[data-mym-folder-choose]');
    await page.waitForFunction((k) => document.querySelectorAll('[data-mym-folders] li').length === k, n);
  };
  const material = () => page.evaluate(() => window.partcraft.part.material);
  const clear = () => page.evaluate(async () => {
    for (const k of ['partcraft.materials', 'partcraft.matlib', 'partcraft.matlibs']) localStorage.removeItem(k);
    sessionStorage.removeItem('mw804-prompt');
    await new Promise((r) => { const q = indexedDB.deleteDatabase('partcraft-matlib'); q.onsuccess = q.onerror = q.onblocked = r; });
    for (const n of ['mw804-A', 'mw804-B', 'mw804-other']) { try { await (await navigator.storage.getDirectory()).removeEntry(n, { recursive: true }); } catch { /* none */ } }
  });

  await boot(); await clear(); await boot();
  await disk('mw804-A', 'Shop.json', lib(['Alu', 2700], ['Only A', 500]));
  await disk('mw804-B', 'Shop.json', lib(['Alu', 2800]));
  await disk('mw804-B', 'junk.json', '{"a":1}');
  // 1. add A and B: cards of both listed, each says its folder
  await openDlg();
  await add('mw804-A', 1);
  ok((await heads()).includes('Shop'), 'one folder: the library is headed by its name');
  ok(/Add a library folder/.test(await page.textContent('[data-mym-folder-choose]')), 'the button offers another folder');
  await add('mw804-B', 2);
  await page.waitForSelector('[data-mym-dir="mw804-B"][data-mym-card="Alu"]');
  let r = await rows();
  ok(/mw804-A.*1 library/.test(r[0]) && /mw804-B.*1 library.*1 \.json file is not a material library/.test(r[1]), 'a line for each folder, with its skipped count: ' + r.join(' | '));
  const h1 = await heads();
  ok(h1.includes('Shop · mw804-A') && h1.includes('Shop · mw804-B'), 'two libraries named Shop, told apart by folder: ' + h1.join(' | '));
  ok((await page.$$('[data-mym-card="Alu"]')).length === 2 && (await page.$$('[data-mym-card="Only A"]')).length === 1, 'two cards named Alu are both listed');
  await page.evaluate(() => { window.__pick = 'mw804-B'; });
  await page.click('[data-mym-folder-choose]'); await says(/in the list already/);
  ok((await rows()).length === 2, 'the same folder is not added twice: ' + await msg());
  await page.screenshot({ path: path.join(h.OUT, 'several-dialog.png') });
  await closeDlg();
  const g1 = await groups();
  ok(g1.join('|') === 'Shop · mw804-A: Alu, Only A|Shop · mw804-B: Alu', 'the Material list names the folder of each: ' + g1.join('|'));
  // the part takes A's Alu
  await page.selectOption('[data-part-material]', { value: 'f0:0' });
  ok((await material()).density === 2.7, 'the part takes the Alu of folder A');
  // 2. make and edit a card in B: written into B only
  const aShop = await disk('mw804-A', 'Shop.json');
  await openDlg();
  await page.click('[data-mym-dir="mw804-B"][data-mym-card="Alu"]');
  ok((await page.inputValue('[data-mym="density"]')) === '2800', 'B\'s Alu opens with B\'s values');
  await page.fill('[data-mym="yield"]', '44');
  await page.click('[data-mym-save]'); await says(/Saved Alu in mw804-B\/Shop\.json/);
  ok((await page.$$('#pc-ask-h')).length === 0, 'the part uses A\'s card: editing B\'s of the same name asks nothing');
  ok(JSON.parse(await disk('mw804-B', 'Shop.json')).materials[0].yield === 44 && (await disk('mw804-A', 'Shop.json')) === aShop, 'the edit is in B only, A\'s file is byte for byte as it was');
  await page.click('[data-mym-new]');
  ok((await page.inputValue('[data-mym="where"]')) === '2/Shop.json', 'a new card goes to B\'s library');
  await page.fill('[data-mym="name"]', 'Made in B');
  await page.click('[data-mym-save]'); await says(/Saved Made in B/);
  ok(/Made in B/.test(await disk('mw804-B', 'Shop.json')) && (await disk('mw804-A', 'Shop.json')) === aShop, 'the new card is in B only');
  await page.selectOption('[data-mym-lib-dir]', '2');
  await page.fill('[data-mym-lib-name]', 'Extra');
  await page.click('[data-mym-lib-new]'); await says(/Made mw804-B\/Extra\.json/);
  ok(!!(await disk('mw804-B', 'Extra.json')) && !(await disk('mw804-A', 'Extra.json')), 'a new library is made in the folder chosen');
  await closeDlg();
  ok((await material()).density === 2.7, 'the part still has A\'s Alu');
  // 5. reload: both remembered
  await boot();
  await page.waitForSelector('[data-part-material] optgroup[label="Shop · mw804-B"]', { state: 'attached', timeout: 15000 });
  const g2 = await groups();
  ok(g2.join('|') === 'Shop · mw804-A: Alu, Only A|Shop · mw804-B: Alu, Made in B', 'after a reload both folders are there: ' + g2.join('|'));
  // a part and a study that use B's card show B's; then remove A
  await page.selectOption('[data-part-material]', await page.$eval('[data-part-material] optgroup[label="Shop · mw804-A"] option', (o) => o.value));
  const kept = await material();
  const aAll = (await disk('mw804-A', 'Shop.json'));
  await openDlg();
  await page.click('[data-mym-folder-remove="mw804-A"]'); await says(/taken off the list/);
  ok((await rows()).length === 1 && (await page.$$('[data-mym-dir="mw804-A"]')).length === 0 && (await page.$$('[data-mym-card="Only A"]')).length === 0, 'Remove: A\'s cards leave the list: ' + await msg());
  ok((await disk('mw804-A', 'Shop.json')) === aAll, 'nothing on disk is deleted');
  await closeDlg();
  const after = await material();
  ok(JSON.stringify(after) === JSON.stringify(kept) && after.card.name === 'Alu' && after.density === 2.7, 'the part that used A\'s card keeps its material');
  const sel = await page.$eval('[data-part-material]', (s) => [s.value, s.options[s.selectedIndex].textContent]);
  ok(sel[0] === 'own' && /Alu/.test(sel[1]) && /2\.7/.test(sel[1]), 'the list shows the part\'s own card, not B\'s of the same name: ' + sel.join(' '));
  // a study takes B's card and shows it
  await page.selectOption('[data-workspace]', 'simulation');
  if (await page.$('[data-sim-new]')) await page.click('[data-sim-new]');
  await page.waitForSelector('[data-sim-material] optgroup[label="Shop"]', { state: 'attached' });
  const bOpt = await page.$eval('[data-sim-material] optgroup[label="Shop"] option', (o) => o.value);
  await page.selectOption('[data-sim-material]', bOpt);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.material?.density === 2800);
  ok((await page.$eval('[data-sim-material]', (s) => s.value)) === bOpt, 'a study takes B\'s card and the list shows it');
  await boot();
  await openDlg();
  await page.waitForSelector('[data-mym-dir="mw804-B"][data-mym-card="Alu"]');
  ok((await rows()).length === 1 && (await page.$$('[data-mym-dir="mw804-A"]')).length === 0, 'after a reload the removed folder stays off the list');
  // two folders of one name
  await disk('mw804-other/mw804-B', 'Shop.json', lib(['Alu', 1111]));
  await add('mw804-other/mw804-B', 2);
  await page.waitForSelector('[data-mym-dir="mw804-B (2)"][data-mym-card="Alu"]');
  const h2 = await heads();
  ok(h2.includes('Shop · mw804-B') && h2.includes('Shop · mw804-B (2)'), 'two folders of one name are told apart: ' + h2.join(' | '));
  await closeDlg();
  // the browser asks again: each folder is offered on its own
  await page.evaluate(() => sessionStorage.setItem('mw804-prompt', '1'));
  await boot();
  await openDlg();
  await page.waitForFunction(() => document.querySelectorAll('[data-mym-folder-again]').length === 2);
  ok((await page.$$('[data-mym-card="Alu"]')).length === 0, 'without permission both are offered again, neither opened');
  await page.click('[data-mym-folder-again="mw804-B (2)"]');
  await page.waitForSelector('[data-mym-card="Alu"]');
  await page.click('[data-mym-folder-again="mw804-B"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-mym-card="Alu"]').length === 2);
  ok((await heads()).filter((x) => /^Shop · /.test(x)).length === 2, 'Open again brings each back');
  await closeDlg();
  // the one folder of before is kept, and another can be added to it
  await page.evaluate(() => sessionStorage.removeItem('mw804-prompt'));
  await clear();
  await disk('mw804-A', 'Shop.json', lib(['Alu', 2700]));
  await disk('mw804-B', 'Shop.json', lib(['Alu', 2800]));
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('mw804-A');
    localStorage.setItem('partcraft.matlib', dir.name);
    await new Promise((done, fail) => {
      const open = indexedDB.open('partcraft-matlib', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('folder');
      open.onsuccess = () => { const tx = open.result.transaction('folder', 'readwrite'); tx.objectStore('folder').put(dir, 'last'); tx.oncomplete = () => { open.result.close(); done(); }; tx.onerror = fail; };
      open.onerror = fail;
    });
  });
  await boot();
  await page.waitForSelector('[data-part-material] optgroup[label="Shop"]', { state: 'attached', timeout: 15000 });
  ok((await groups()).join('|') === 'Shop: Alu', 'the one folder kept from before comes back');
  await openDlg();
  await add('mw804-B', 2);
  await closeDlg();
  await boot();
  await page.waitForSelector('[data-part-material] optgroup[label="Shop · mw804-B"]', { state: 'attached', timeout: 15000 });
  ok((await groups()).join('|') === 'Shop · mw804-A: Alu|Shop · mw804-B: Alu', 'with a second one added, both are remembered: ' + (await groups()).join('|'));
  await clear();
  await page.close();
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-own-materials');
  const h = await startHarness(args);
  try { if (!process.argv.includes('--folder-only') && !process.argv.includes('--several-only')) await run(h); if (!process.argv.includes('--several-only')) await runFolder(h); await runSeveral(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
