#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print-colors.mjs — PartCraft's 3MF colors on /lab/partcraft (0.14 MW.319), real clicks, the downloads read back: an assembly of
 * three parts with different finish colors (keep, typed name, merge down to 2, one color, cancel), a two-body part with a finish color,
 * the body list's own export, a colored STEP part, OBJ as before. The STEP fixture comes from test-step-colours.mjs --write into
 * tools/partcraft-test/mw319-step (made before the run, removed after).
 *   node tools/partcraft-test/test-step-colours.mjs --write tools/partcraft-test/mw319-step
 *   tools/gpu-remote/run.sh --session mw319 --lab -- tools/partcraft-test/browser-print-colors.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, remote, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '../../tmp/shots/partcraft-print-colors');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const count = (s, re) => (s.match(re) || []).length;
/** The files of a stored zip (both writers store). */
const unzip = (b) => { const out = {}; let o = 0; while (o + 30 <= b.length && b.readUInt32LE(o) === 0x04034b50) { const cs = b.readUInt32LE(o + 18), nl = b.readUInt16LE(o + 26), xl = b.readUInt16LE(o + 28); out[b.subarray(o + 30, o + 30 + nl).toString()] = b.subarray(o + 30 + nl + xl, o + 30 + nl + xl + cs).toString('utf8'); o += 30 + nl + xl + cs; } return out; };
const xmlOf = (b) => unzip(b)['3D/3dmodel.model'] || '';
const names = (x) => [...x.matchAll(/<object [^>]*name="([^"]*)"/g)].map((m) => m[1]);
const bases = (x) => [...x.matchAll(/<base name="([^"]*)" displaycolor="(#[0-9A-F]{6})FF"/g)].map((m) => m[1] + '=' + m[2]);

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(90000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const open = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen); await page.evaluate(() => window.partcraft.built()); };
const menu = async (cmd) => { await page.click('[data-export-menu] summary'); await page.click(`[data-export-menu] [data-cmd="${cmd}"]`); };
const got = async (act) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), act()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
const colorWindow = () => page.waitForSelector('dialog [data-print-color-box]');
const exportBtn = () => page.click('dialog button[data-key="export"]');
const listed = () => page.$$eval('dialog li[data-color]', (n) => n.map((x) => x.dataset.color));
const forget = () => page.evaluate(() => localStorage.removeItem('pc.print3mf.colors'));

/** A part (kind 'two' = two bodies, else one box) with a finish color or none, or an assembly of three, built from the app's own modules. */
const load = (spec) => page.evaluate(async (s) => {
  const dev = '/assets/apps/partcraft/dev/';
  const P = await import(dev + 'part.js'), S = await import(dev + 'sketch.js'), A = await import(dev + 'assembly.js');
  const front = { kind: 'base', name: 'front' };
  const box = (p, a, b, depth, op) => { const sk = S.newSketch(); S.addRect(sk, a, b); const f = P.addFeature(p, 'sketch', { plane: front, sketch: sk }); P.addFeature(p, 'extrude', { sketch: f.id, op, end: 'blind', depth }); };
  const make = (name, color, two) => { const p = P.newPart(name); box(p, [0, 0], [40, 30], 10, 'add'); if (two) box(p, [60, 0], [80, 20], 15, 'new'); if (color) p.studies = { ...(p.studies || {}), render: { finish: 'paint-gloss', color } }; return p; };
  if (s.kind === 'asm') {
    const asm = A.newAssembly('Trio');
    s.colors.forEach((c, i) => { const inst = A.insertPart(asm, make(['Base', 'Lid', 'Knob'][i], c)); inst.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 60, 0, 0, 1]; });
    await window.partcraft.openText(JSON.stringify(asm), 'Trio.partcraft-asm.json');
  } else await window.partcraft.openText(JSON.stringify(make('Two', s.color, true)), 'Two.partcraft.json');
}, spec);
const loadAsm = async (colors) => { await open(); await load({ kind: 'asm', colors }); await page.waitForFunction(() => window.partcraft.asm?.instances?.length === 3 || document.querySelector('[data-export-menu] [data-cmd="export-3mf"]')); await page.evaluate(() => window.partcraft.asmBuilt?.()); await page.waitForTimeout(1500); };
// two bodies need the Exact Solids add-on
const exactSolids = (on) => page.evaluate((v) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (v) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
const loadTwo = async (color) => { await exactSolids(true); await open(); await load({ kind: 'two', color }); await page.waitForFunction(() => window.partcraft.regen?.bodies?.length === 2 && window.partcraft.regen.faceBody); await page.evaluate(() => window.partcraft.built()); };
const COLORS = ['#c0392b', '#c8463a', '#2b5fbd'];

try {
  await open();
  console.log(await machine(page));

  console.log('\n== an assembly of three parts, three finish colors');
  await loadAsm([null, null, null]);
  const plainAsm = await got(() => menu('export-3mf'));
  ok(!xmlOf(plainAsm.data).includes('basematerials') && (await page.locator('dialog [data-print-color-box]').count()) === 0, 'no chosen color: no color window, no color records');
  await loadAsm(COLORS); await forget();
  await menu('export-3mf'); await colorWindow();
  const three = await listed();
  ok(three.length === 3, 'the window lists three colors: ' + three);
  ok((await page.textContent('dialog [data-print-color-box]')).includes('Objects: 1'), 'each color says how many objects have it');
  await page.screenshot({ path: path.join(OUT, '01-colors.png') });
  await page.fill('dialog [data-color-name="#c0392b"]', 'Filament <1>');
  const keep = await got(exportBtn), x = xmlOf(keep.data);
  ok(count(x, /<object /g) === 3 && ['Base', 'Lid', 'Knob'].every((n) => names(x).some((m) => m.startsWith(n))) && bases(x).length === 3 && count(x, /<basematerials/g) === 1 && bases(x).includes('Filament &lt;1&gt;=#C0392B'), 'keep: three named objects, three colors, the typed name — ' + names(x).join(', ') + ' | ' + bases(x).join(', '));
  await menu('export-3mf'); await colorWindow();
  await page.selectOption('dialog [data-print-merge]', '2');
  const two = await listed();
  ok(two.length === 2 && two.includes('#2b5fbd'), 'merge down to 2: the two near reds become one, blue stays — ' + two);
  await page.screenshot({ path: path.join(OUT, '02-merged.png') });
  const merged = xmlOf((await got(exportBtn)).data);
  ok(bases(merged).length === 2 && count(merged, /<object /g) === 3, 'merged file: two bases, three objects — ' + bases(merged).join(', '));
  await menu('export-3mf'); await colorWindow();
  ok(await page.$eval('dialog [data-print-merge]', (s) => s.value) === '2', 'the choice is remembered');
  await page.click('dialog button[data-key="cancel"]');
  await menu('export-3mf'); await colorWindow();
  await page.click('dialog [data-print-color-mode="one"]');
  const one = await got(exportBtn);
  ok(Buffer.compare(one.data, plainAsm.data) === 0, 'one color: byte for byte the file of the same assembly with no colors (' + one.data.length + ' bytes)');

  console.log('\n== OBJ as before');
  const obj = await got(() => menu('export-obj')), z = unzip(obj.data), mtl = Object.keys(z).find((n) => n.endsWith('.mtl')), o = z[Object.keys(z).find((n) => n.endsWith('.obj'))] || '';
  ok(!!mtl && count(o, /^usemtl /gm) === 3, 'OBJ zip with .mtl and three usemtl lines: ' + Object.keys(z).join(', '));

  console.log('\n== a two-body part with a finish color');
  await loadTwo(null); await forget();
  const plain = await got(() => menu('export-3mf'));
  ok(count(xmlOf(plain.data), /<object /g) === 1 && !xmlOf(plain.data).includes('basematerials'), 'no chosen color: one object, no color window');
  await loadTwo('#c0392b');
  await menu('export-3mf'); await colorWindow();
  const t2 = xmlOf((await got(exportBtn)).data);
  ok(count(t2, /<object /g) === 2 && bases(t2).join() === '#C0392B=#C0392B' && count(t2, /pid="1" pindex="0"/g) === 2, 'two named objects with that color — ' + names(t2).join(', '));
  await menu('export-3mf'); await colorWindow();
  await page.click('dialog [data-print-color-mode="one"]');
  ok(Buffer.compare((await got(exportBtn)).data, plain.data) === 0, 'one color: byte for byte the old single-object file');
  await forget();
  const sel = page.locator('select').filter({ has: page.locator('option', { hasText: /^3MF$/ }) }).first();
  if (await sel.count() && await sel.isVisible()) {
    await sel.selectOption('3mf'); await colorWindow();
    const b = xmlOf((await got(exportBtn)).data);
    ok(count(b, /<object /g) === 1 && bases(b).length === 1, 'the body list’s 3MF asks too and writes that body with the color');
  } else console.log('  note: no body Export menu on screen, not checked here');

  console.log('\n== a colored STEP part');
  await exactSolids(false); await open(); await forget();
  await page.setInputFiles('[data-file]', path.join(HERE, 'mw319-step', 'two-colours.step'));
  await page.waitForSelector('.pc-dialog button[data-key="new"]');
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await page.evaluate(() => window.partcraft.built());
  await menu('export-3mf'); await colorWindow();
  const s = xmlOf((await got(exportBtn)).data);
  ok(count(s, /<object /g) === 2 && bases(s).includes('#FF0000=#FF0000') && bases(s).includes('#0000FF=#0000FF'), 'two objects, the file’s two colors, as before — ' + bases(s).join(', '));
  await forget();

  console.log('\n== ModelCraft: the same color section (shared file)');
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model);
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || Object.keys(map).find((k) => /\/modelcraft\/dev\/model\.js/.test(k));
    const M = await import(url);
    const mc = window.modelcraft;
    localStorage.removeItem('mc.print3mf.colors');
    mc.model.change('two groups', (mm) => {
      const box = (x) => { const before = new Set(mm.root.faces.keys()); M.addPolygon(mm.root, M.rectPts([x, 0, 0], [1, 0, 0], [0, 1, 0], 0.02, 0.02)); const f0 = [...mm.root.faces.keys()].find((k) => !before.has(k)); M.pushPull(mm.root, f0, 0.02); return [...mm.root.faces.keys()].filter((k) => !before.has(k)); };
      const a = box(0), b = box(0.05);
      const ga = mm.makeGroup(mm.root, a.map((id) => ({ t: 'f', id })), 'group', 'Red box'), gb = mm.makeGroup(mm.root, b.map((id) => ({ t: 'f', id })), 'group', 'Blue box');
      M.paintInstance(mm.root, ga, '#c0392b'); M.paintInstance(mm.root, gb, '#2b5fbd');
      const inner = mm.defs.get(mm.root.insts.get(gb).def); M.paintFaces(inner, [[...inner.faces.keys()][0]], '#f4f4f1');
    });
    mc.host.changed?.();
  });
  const mcOpen = async () => { await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]'); await page.waitForSelector('dialog.mc-dialog [data-print-merge]', { timeout: 120000 }); };
  await mcOpen();
  ok((await listed()).length === 3 && (await page.textContent('dialog [data-print-color-box]')).includes('triangles'), 'three colors, counted in triangles');
  await page.selectOption('dialog [data-print-merge]', '2');
  const m = xmlOf((await got(() => page.click('dialog button[data-key="3mf"]'))).data);
  ok(count(m, /<object /g) === 2 && count(m, /<base /g) === 2, 'two groups = two objects, merged to two bases');
  await mcOpen();
  ok(await page.$eval('dialog [data-print-merge]', (e) => e.value) === '2', 'remembered');
  await page.evaluate(() => localStorage.removeItem('mc.print3mf.colors'));
  // ---- 0.15 MW.796: filament numbers saved in the design. A fresh context = a browser with no site data; the file pickers are
  // taken away so Save downloads and Open asks with a file chooser.
  console.log('\n== filament numbers kept with the design (PartCraft)');
  const fresh = async (app) => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true });
    await c.addCookies(labCookie());
    await c.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } window.showSaveFilePicker = undefined; window.showOpenFilePicker = undefined; });
    const p = await c.newPage(); p.setDefaultTimeout(90000);
    p.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await p.goto(BASE + '/lab/' + app + (app === 'modelcraft' ? '?space=paper' : ''), { waitUntil: 'networkidle' });
    await p.waitForFunction((a) => window[a] && (a === 'modelcraft' ? window[a].model : window[a].regen), app);
    return { c, p };
  };
  const down = async (p, act) => { const [d] = await Promise.all([p.waitForEvent('download'), act()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  const boxes = (p) => p.$$eval('dialog [data-color-filament]', (n) => Object.fromEntries(n.map((x) => [x.dataset.colorFilament, x.value])));
  const slot = (x) => bases(x).map((b) => b.split('=')[1].toLowerCase());
  const at24 = (x) => slot(x)[1] === '#c0392b' && slot(x)[3] === '#2b5fbd';
  {
    const pcMenu = async (p) => { await p.click('[data-export-menu] summary'); await p.click('[data-export-menu] [data-cmd="export-3mf"]'); await p.waitForSelector('dialog [data-print-color-box]'); };
    const pcOpen = async (p, text, name) => {
      await p.setInputFiles('[data-file]', { name, mimeType: 'application/json', buffer: Buffer.from(text) });
      const d = p.locator('dialog[open] button[data-key="discard"]');
      await p.waitForTimeout(500); if (await d.count()) await d.click();
      await p.waitForFunction(() => window.partcraft.part.features.length === 2); await p.evaluate(() => window.partcraft.built());
    };
    const a = await fresh('partcraft'); let p = a.p;
    await p.evaluate(async () => {
      const q = window.partcraft.P.newPart('Two colors'), S = window.partcraft.S, sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]);
      const f = window.partcraft.P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
      window.partcraft.P.addFeature(q, 'extrude', { sketch: f.id, depth: 10 });
      q.studies = { render: { finish: 'paint-gloss', color: '#c0392b' } };
      await window.partcraft.openText(window.partcraft.P.toJSON(q), 'Two colors.partcraft.json');
      await window.partcraft.built();
      window.partcraft.part.faceColors = [{ name: window.partcraft.regen.faces.find((x) => x.n && x.n[1] > 0.99 || x.n && x.n[2] > 0.99).name, color: '#2b5fbd' }];
      await window.partcraft.openText(window.partcraft.P.toJSON(window.partcraft.part), 'Two colors.partcraft.json');
      await window.partcraft.built();
    });
    const noNumbers = (await down(p, () => p.click('[data-cmd="save"]'))).data.toString();
    ok(!noNumbers.includes('"filaments"') && JSON.parse(noNumbers).version < 109, 'a part with no numbers is written as before (version ' + JSON.parse(noNumbers).version + ')');
    await pcMenu(p); await down(p, () => p.click('dialog button[data-key="export"]'));
    ok(await p.evaluate(() => window.partcraft.part.filaments) === undefined, 'exporting with no number typed stores nothing');
    await pcMenu(p);
    await p.fill('dialog [data-color-filament="#c0392b"]', '2'); await p.fill('dialog [data-color-filament="#2b5fbd"]', '4');
    ok((await p.textContent('dialog [data-print-color-kept]')).includes('save'), 'the window says the numbers are kept in the design');
    await p.screenshot({ path: path.join(OUT, '03-numbers.png') });
    ok(at24(xmlOf((await down(p, () => p.click('dialog button[data-key="export"]'))).data)), 'the 3MF has the two colors in places 2 and 4');
    await p.click('[data-cmd="undo"]'); await p.evaluate(() => window.partcraft.built());
    ok(await p.evaluate(() => window.partcraft.part.filaments) === undefined, 'one Undo takes the numbers out of the part');
    await p.click('[data-cmd="redo"]'); await p.evaluate(() => window.partcraft.built());
    ok(JSON.stringify(await p.evaluate(() => window.partcraft.part.filaments)) === '{"#2b5fbd":4,"#c0392b":2}', 'Redo puts them back');
    const saved = (await down(p, () => p.click('[data-cmd="save"]'))).data.toString(), j = JSON.parse(saved);
    ok(j.filaments?.['#c0392b'] === 2 && j.filaments['#2b5fbd'] === 4 && j.version >= 109, 'Save writes them, with the newer file version ' + j.version);
    await a.c.close();
    const b = await fresh('partcraft'); p = b.p;
    ok(await p.evaluate(() => localStorage.getItem('pc.print3mf.colors')) === null, 'the second browser remembers nothing');
    await pcOpen(p, saved, 'Two colors.partcraft.json'); await pcMenu(p);
    ok(JSON.stringify(await boxes(p)) === '{"#c0392b":"2","#2b5fbd":"4"}' || ((await boxes(p))['#c0392b'] === '2' && (await boxes(p))['#2b5fbd'] === '4'), 'fresh profile: the window shows 2 and 4 — ' + JSON.stringify(await boxes(p)));
    ok(at24(xmlOf((await down(p, () => p.click('dialog button[data-key="export"]'))).data)), 'and the 3MF has them in those places');
    const remember = () => p.evaluate(() => localStorage.setItem('pc.print3mf.colors', JSON.stringify({ mode: 'keep', merge: 0, filaments: { '#c0392b': 5, '#2b5fbd': 6 } })));
    await remember(); await pcMenu(p);
    ok((await boxes(p))['#c0392b'] === '2' && (await boxes(p))['#2b5fbd'] === '4', 'numbers in the file win over the browser\u2019s 5 and 6');
    await p.click('dialog button[data-key="cancel"]');
    await remember(); await pcOpen(p, noNumbers, 'Plain.partcraft.json'); await pcMenu(p);
    ok((await boxes(p))['#c0392b'] === '5' && (await boxes(p))['#2b5fbd'] === '6', 'a file without numbers takes the numbers remembered in the browser');
    await p.click('dialog button[data-key="cancel"]');
    ok(await p.evaluate(() => window.partcraft.part.filaments) === undefined, 'and Cancel with nothing typed leaves the part as it was');
    await pcMenu(p); await p.fill('dialog [data-color-filament="#c0392b"]', '40'); await p.fill('dialog [data-color-filament="#2b5fbd"]', '');
    await p.click('dialog button[data-key="cancel"]');
    ok(JSON.stringify(await p.evaluate(() => window.partcraft.part.filaments)) === '{}' || await p.evaluate(() => window.partcraft.part.filaments) === undefined, 'a number out of range and an emptied box are not stored');
    await b.c.close();
  }

  console.log('\n== filament numbers kept with the model (ModelCraft)');
  {
    const mcMenu = async (p) => { await p.click('[data-export-menu] > summary'); await p.click('[data-export="print3d"]'); await p.waitForSelector('dialog.mc-dialog [data-print-color-box]', { timeout: 120000 }); };
    const mcOpenFile = async (p, text, name) => {
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.keyboard.press('Control+o')]);
      await fc.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
      await p.waitForFunction(() => window.modelcraft.model.root.insts.size === 2);
    };
    const a = await fresh('modelcraft'); let p = a.p;
    await p.evaluate(async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const M = await import(map[Object.keys(map).find((k) => /\/modelcraft\/dev\/model\.js/.test(k))]);
      const mc = window.modelcraft;
      mc.model.change('two groups', (mm) => {
        const box = (x) => { const before = new Set(mm.root.faces.keys()); M.addPolygon(mm.root, M.rectPts([x, 0, 0], [1, 0, 0], [0, 1, 0], 0.02, 0.02)); const f0 = [...mm.root.faces.keys()].find((k) => !before.has(k)); M.pushPull(mm.root, f0, 0.02); return [...mm.root.faces.keys()].filter((k) => !before.has(k)); };
        const a = box(0), b = box(0.05);
        const ga = mm.makeGroup(mm.root, a.map((id) => ({ t: 'f', id })), 'group', 'Red box'), gb = mm.makeGroup(mm.root, b.map((id) => ({ t: 'f', id })), 'group', 'Blue box');
        M.paintInstance(mm.root, ga, '#c0392b'); M.paintInstance(mm.root, gb, '#2b5fbd');
      });
      mc.host.changed?.();
    });
    ok((await p.evaluate(() => window.modelcraft.file())).filaments === undefined, 'a model with no numbers has no key');
    await mcMenu(p);
    await p.fill('dialog [data-color-filament="#c0392b"]', '2'); await p.fill('dialog [data-color-filament="#2b5fbd"]', '4');
    await p.screenshot({ path: path.join(OUT, '04-mc-numbers.png') });
    ok(at24(xmlOf((await down(p, () => p.click('dialog button[data-key="3mf"]'))).data)), 'the 3MF has the two colors in places 2 and 4');
    const saved = (await down(p, () => p.keyboard.press('Control+s'))).data.toString(), j = JSON.parse(saved);
    ok(j.version === 3 && j.filaments?.['#c0392b'] === 2 && j.filaments['#2b5fbd'] === 4, 'Save writes them, file version ' + j.version);
    await a.c.close();
    const b = await fresh('modelcraft'); p = b.p;
    ok(await p.evaluate(() => localStorage.getItem('mc.print3mf.colors')) === null, 'the second browser remembers nothing');
    await mcOpenFile(p, saved, 'Two.modelcraft'); await mcMenu(p);
    ok((await boxes(p))['#c0392b'] === '2' && (await boxes(p))['#2b5fbd'] === '4', 'fresh profile: the window shows 2 and 4 — ' + JSON.stringify(await boxes(p)));
    ok(at24(xmlOf((await down(p, () => p.click('dialog button[data-key="3mf"]'))).data)), 'and the 3MF has them in those places');
    const remember = () => p.evaluate(() => localStorage.setItem('mc.print3mf.colors', JSON.stringify({ mode: 'keep', merge: 0, filaments: { '#c0392b': 5, '#2b5fbd': 6 } })));
    await remember(); await mcMenu(p);
    ok((await boxes(p))['#c0392b'] === '2' && (await boxes(p))['#2b5fbd'] === '4', 'numbers in the file win over the browser\u2019s');
    await p.click('dialog button[data-key="cancel"]');
    const plain = { ...j, version: 1 }; delete plain.filaments;
    await remember(); await mcOpenFile(p, JSON.stringify(plain), 'Plain.modelcraft'); await mcMenu(p);
    ok((await boxes(p))['#c0392b'] === '5' && (await boxes(p))['#2b5fbd'] === '6', 'a file without numbers takes the numbers remembered in the browser');
    await p.click('dialog button[data-key="cancel"]');
    ok((await p.evaluate(() => window.modelcraft.file())).filaments === undefined, 'and Cancel with nothing typed leaves the model as it was');
    await b.c.close();
  }

  const bad = problems.filter((p) => !/status of 429/.test(p));
  if (bad.length !== problems.length) console.log('  note: ' + (problems.length - bad.length) + ' rate-limit (429) console lines set aside');
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await page.screenshot({ path: path.join(OUT, '99-failed.png') }).catch(() => {});
  console.log(problems.join('\n'));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed${remote ? '' : ' (VPS)'}`);
process.exit(fail ? 1 : 0);
