#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-package.mjs — 0.14 MW.224 (Save a package) in PartCraft, headless Chromium, mesh kernel: an assembly of three parts,
 * Export › Save a package…, the list, the ticks, the downloaded zip read with unzip, each part file opened by itself; a single
 * part with a drawing; a linked sub-assembly that cannot be found, then found in the Documents panel's folder; Cancel.
 *   node tools/partcraft-test/browser-package.mjs [--state <file>] [--out dir]
 */
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startHarness, cliArgs } from './browser-harness.mjs';

const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok } = h;
page.setDefaultTimeout(30000);
const bad = [];
page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const unzip = (...a) => execFileSync('unzip', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const names = (z) => unzip('-Z1', z).trim().split('\n');

try {
  const P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), SUB = await import(DEV + 'asm-sub.js');
  const block = (name, w, d, t, drawing = false) => {
    const part = P.newPart(name);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: h.F.blockSketch(w, d).sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: t });
    if (drawing) part.drawing = { section: null, detail: null, notes: [], rings: true };
    return part;
  };
  const at = (x) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
  const frame = (drawn) => {
    const asm = A.newAssembly('Frame');
    [['Base', 80, 50, 6], ['Post', 10, 10, 40], ['Cap', 20, 20, 5]].forEach(([n, w, d, t], k) => A.insertPart(asm, block(n, w, d, t, drawn.includes(n)), { place: at(100 * k) }));
    return asm;
  };
  /** Open a file's text; answer "Discard" when the app asks about unsaved changes. */
  const openText = async (text, name) => {
    let done = false;
    const opening = page.evaluate(async ([txt, n]) => { await window.partcraft.openText(txt, n); await window.partcraft.built(); if (window.partcraft.mode === 'assembly') await window.partcraft.asmBuilt(); }, [text, name]).finally(() => { done = true; });
    while (!done) {
      const b = page.locator('dialog[open] button', { hasText: /Discard/ });
      if (await b.count().catch(() => 0)) await b.first().click().catch(() => {});
      await page.waitForTimeout(150);
    }
    await opening;
  };
  const openWindow = async () => {
    await page.click('[data-export-menu] > summary');
    await page.click('[data-cmd="save-package"]');
    await page.waitForSelector('dialog[data-package][open]');
  };
  const measured = () => page.waitForFunction(() => { const x = document.querySelector('[data-package-total]'); return x && !/Working out/.test(x.textContent); }, null, { timeout: 60000 });
  const save = async (file) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('dialog[data-package] button[data-key="save"]')]);
    const zip = path.join(h.OUT, file);
    await dl.saveAs(zip);
    await page.waitForSelector('dialog[data-package]', { state: 'detached' });
    return { zip, suggested: dl.suggestedFilename() };
  };

  console.log('\n== 1: an assembly of three parts with one drawing');
  await openText(A.toJSON(frame(['Base'])), 'frame.partcraft-asm.json');
  await openWindow();
  await measured();
  const rows = () => page.$$eval('dialog[data-package] [data-package-row]', (n) => n.filter((x) => x.offsetParent).map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  const r1 = await rows();
  ok(r1.length === 5 && /^Frame\.partcraft-asm\.json/.test(r1[0]) && r1.filter((x) => x.startsWith('parts/')).length === 3 && r1.filter((x) => x.startsWith('drawings/Base.pdf')).length === 1 && r1.every((x) => /\d (B|KB|MB)$/.test(x)), 'the window lists the assembly, three parts and one drawing, with sizes: ' + r1.join(' | '));
  ok(await page.$('dialog [data-package-kind="step"]') && await page.$('dialog [data-package-kind="stl"]') && await page.$('dialog [data-package-kind="3mf"]'), 'STEP, STL and 3MF boxes are there');
  ok(/needs the exact kernel/.test(await page.textContent('dialog [data-package-step-why]')), 'the STEP box says why there is no STEP of the whole assembly');
  ok((await page.inputValue('dialog [data-package-name]')) === 'Frame-package.zip', 'the name is Frame-package.zip');
  await h.shot('package-dialog');
  await page.click('dialog[data-package] button[data-key="cancel"]');

  console.log('\n== 2: untick one drawing, tick STL, save');
  await openText(A.toJSON(frame(['Base', 'Cap'])), 'frame.partcraft-asm.json');
  await openWindow();
  await measured();
  const before = await page.textContent('dialog [data-package-total]');
  const capKey = await page.$$eval('dialog [data-package-drawing]', (n) => n.find((x) => /Cap\.pdf/.test(x.closest('label').textContent)).dataset.packageDrawing);
  await page.uncheck(`dialog [data-package-drawing="${capKey}"]`);
  await page.check('dialog [data-package-kind="stl"]');
  await measured();
  const after = await page.textContent('dialog [data-package-total]');
  ok(before !== after && /^8 files|^9 files/.test(after), 'the total changes with the boxes: ' + before + ' → ' + after);
  const one = await save('package-asm.zip');
  const n2 = names(one.zip);
  console.log(unzip('-l', one.zip));
  const contents = unzip('-p', one.zip, 'CONTENTS.txt');
  console.log(contents);
  execFileSync('unzip', ['-tq', one.zip]);
  ok(one.suggested === 'Frame-package.zip' && n2[0] === 'CONTENTS.txt' && n2.includes('Frame.partcraft-asm.json') && n2.filter((x) => /^parts\/.*\.partcraft\.json$/.test(x)).length === 3 && n2.filter((x) => x.startsWith('drawings/')).join() === 'drawings/Base.pdf' && n2.includes('neutral/Frame.stl'), 'the zip holds the assembly, three part files, the one ticked PDF and STL under neutral/');
  ok(n2.slice(1).every((x) => contents.includes('- ' + x + ' (')), 'CONTENTS.txt names every one');
  ok(/drawings\/Cap\.pdf: Left out/.test(contents) && /Made with: PartCraft \S+/.test(contents), 'CONTENTS.txt says the other drawing was left out, and the version');
  ok(/Saved Frame-package\.zip/.test(await h.statusText()), 'status: ' + (await h.statusText()).trim());

  console.log('\n== 3: each part file opens by itself; the assembly opens as before');
  for (const f of n2.filter((x) => x.startsWith('parts/'))) {
    await openText(unzip('-p', one.zip, f), path.basename(f));
      await page.evaluate(() => window.partcraft.built());
    const r = await page.evaluate(() => ({ mode: window.partcraft.mode, tri: window.partcraft.regen?.mesh?.indices.length || 0, name: window.partcraft.part.name }));
    ok(r.mode === 'model' && r.tri > 0 && f.includes(r.name), f + ' opens as the part ' + r.name + ' (' + r.tri / 3 + ' triangles)');
  }
  await openText(unzip('-p', one.zip, 'Frame.partcraft-asm.json'), 'Frame.partcraft-asm.json');
  ok(await page.evaluate(() => window.partcraft.mode === 'assembly' && window.partcraft.asm.instances.length === 3), 'the assembly file opens with its three parts');

  console.log('\n== 4: a single part with a drawing');
  await openText(P.toJSON(block('Plate', 60, 40, 8, true)), 'Plate.partcraft.json');
  await page.evaluate(() => window.partcraft.built());
  await openWindow();
  await measured();
  const single = await save('package-part.zip');
  const n4 = names(single.zip);
  ok(n4.join('|') === 'CONTENTS.txt|Plate.partcraft.json|drawings/Plate.pdf' && unzip('-p', single.zip, 'drawings/Plate.pdf').startsWith('%PDF-'), 'part, PDF and contents: ' + n4.join(', '));
  await openWindow();
  await page.check('dialog [data-package-kind="step"]');
  await page.check('dialog [data-package-kind="3mf"]');
  const copies = await save('package-part-copies.zip');
  ok(['neutral/Plate.step', 'neutral/Plate.3mf'].every((x) => names(copies.zip).includes(x)) && unzip('-p', copies.zip, 'neutral/Plate.step').startsWith('ISO-10303-21;'), 'STEP and 3MF copies of the part: ' + names(copies.zip).join(', '));

  console.log('\n== command search and Cancel');
  const found = await page.evaluate(async () => { const m = await import(new URL('input-partcraft.js', document.querySelector('script[type="module"][src*="partcraft.js"]').src).href); return m.COMMANDS.some((c) => c.id === 'file.package' && document.querySelector(c.sel)); });
  ok(found, 'the command is registered for the command search and its button is on the page');
  await openWindow();
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog[data-package]', { state: 'detached' });
  ok(true, 'Escape closes the window and saves nothing');

  console.log('\n== 5: a linked sub-assembly that cannot be found');
  const gear = A.newAssembly('Gearbox');
  A.insertPart(gear, block('Wheel', 15, 15, 4));
  const linked = frame([]);
  SUB.insertSub(linked, gear, { at: at(400), linked: true, file: 'gearbox.partcraft-asm.json' });
  await openText(A.toJSON(linked), 'frame.partcraft-asm.json');
  await openWindow();
  await measured();
  const miss = await page.textContent('dialog [data-package-missing]');
  ok(/gearbox\.partcraft-asm\.json/.test(miss) && /Not found: no project folder/.test(miss), 'the window says it is not found: ' + miss);
  await h.shot('package-missing');
  const lost = await save('package-missing.zip');
  const c5 = unzip('-p', lost.zip, 'CONTENTS.txt');
  ok(/Not included:\r?\n- gearbox\.partcraft-asm\.json \(Gearbox<1>\): Not found/.test(c5) && names(lost.zip).includes('parts/Wheel.partcraft.json'), 'the package is written, the link is under Not included:\n' + c5);

  console.log('\n== 5b: the same link, found in the Documents panel\'s folder');
  await page.evaluate(async (txt) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('mw224', { create: true });
    const w = await (await dir.getFileHandle('gearbox.partcraft-asm.json', { create: true })).createWritable();
    await w.write(txt); await w.close();
    window.showDirectoryPicker = async () => dir;
  }, A.toJSON(gear));
  await page.evaluate(() => window.partcraft.run('documents'));
  await page.click('[data-vault-pick]');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await openWindow();
  await measured();
  const r5 = await rows();
  ok(r5.some((x) => x.startsWith('linked/gearbox.partcraft-asm.json')), 'found in the project folder: ' + r5.join(' | '));
  const got = await save('package-linked.zip');
  ok(names(got.zip).includes('linked/gearbox.partcraft-asm.json') && A.readAssembly(unzip('-p', got.zip, 'linked/gearbox.partcraft-asm.json')).instances.length === 1, 'the linked file is in the zip and reads');
  await page.evaluate(async () => { await (await navigator.storage.getDirectory()).removeEntry('mw224', { recursive: true }); });

  if (bad.length) console.log('  responses with an error status: ' + bad.join(' , '));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  await h.finish();
} catch (e) { await h.failed(e); await h.finish(); }
