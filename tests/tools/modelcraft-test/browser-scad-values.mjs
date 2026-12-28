#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-scad-values.mjs: MW.1101 in the lab ModelCraft: a .scad script is imported as one component, its values are fields in
 * Entity info, a change runs it again (one undo step), place and color stay, copies share the definition, Edit script, an error
 * leaves the shape, save + open keeps the fields, files picked together, convex minkowski.
 *   tools/gpu-remote/run.sh --session mw1101 --lab --timeout 600 -- tools/modelcraft-test/browser-scad-values.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw1101'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw1101-'));
const put = (n, s) => { const p = path.join(TMP, n); fs.writeFileSync(p, s); return p; };
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? ' | ' + d : '')); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

const MAIN = `// A box with a lid
// Width of the box
width = 40; // [10:100]
lid = true;
/* [Style] */
style = "round"; // [round, square]
/* [Hidden] */
secret = 3;
/* [Size] */
count = 2;
cube([width, 20, 10]);
if (lid) translate([0, 0, 10]) cube([width, 20, 2]);
if (style == "square") translate([width, 0, 0]) cube([5, 5, 5]);
`;

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch {} });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|Failed to load resource/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const ev = (f, a) => page.evaluate(f, a);
const ready = async () => { await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' }); await page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.view?.renderer, null, { timeout: 90000 }); };
const msg = () => ev(() => document.querySelector('[data-msg]')?.textContent || '');
const info = () => ev(() => document.querySelector('[data-info]')?.innerText || '');
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
// every scad component: { id, w (x size in m), h, d, faces, values, insts }
const comps = () => ev(() => { const m = window.modelcraft.model; const counts = m.instanceCounts(); return [...m.defs.values()].filter((d) => d.made?.kind === 'scad' && counts.get(d.id)).map((d) => { const b = m.bbox(d); return { id: d.id, w: b.max[0] - b.min[0], h: b.max[2] - b.min[2], d: b.max[1] - b.min[1], x0: b.min[0], faces: d.faces.size, values: d.made.scad.values, src: d.made.scad.src, insts: counts.get(d.id) || 0 }; }); });
const importFiles = async (paths) => { await page.setInputFiles('[data-file-import]', paths); await page.waitForTimeout(500); };
const waitComp = (cond, arg, t = 60000) => page.waitForFunction(cond, arg, { timeout: t });
const select = () => ev(() => { const mc = window.modelcraft; const ids = [...mc.model.root.insts.keys()]; mc.host.setSel([{ t: 'i', id: ids[ids.length - 1] }]); });
const undo = async () => { await page.locator('[data-over]').focus(); await page.keyboard.press('Control+z'); await page.waitForTimeout(500); };
const redo = async () => { await page.locator('[data-over]').focus(); await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(500); if (!(await comps())[0]?.values.width || (await comps())[0].values.width === 40) { await page.keyboard.press('Control+y'); await page.waitForTimeout(500); } };
const setNum = async (key, v) => { const f = page.locator('#mc-scad-' + key); await f.fill(String(v)); await f.press('Enter'); await f.blur().catch(() => {}); };

const asked = [];
page.on('request', (r) => asked.push(r.url()));
try {
  await ready();
  ok(!asked.some((u) => /\/modelcraft\/dev\/(component-scad-mc|io\/meshfmt\/read-scad)\.js/.test(u)), 'a start does not load the script reader or the script fields');
  // 1. import: one component, four fields, groups, the hidden one is not shown
  await importFiles(put('box.scad', MAIN));
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.kind === 'scad'));
  await page.waitForSelector('[data-scad-box]');
  await shot('1-imported');
  let c = await comps();
  ok(c.length === 1 && c[0].insts === 1, 'the script is ONE component placed once', JSON.stringify(c.map((x) => ({ w: x.w, insts: x.insts }))));
  ok(near(c[0].w, 0.04) && near(c[0].d, 0.02) && near(c[0].h, 0.012), 'the shape is 40 x 20 x 12 mm', [c[0].w, c[0].d, c[0].h].join(','));
  let t = await info();
  ok(/Width of the box/.test(t) && /Lid/.test(t) && /Style/.test(t) && /Count/.test(t), 'Entity info shows the four fields with the labels from the comments', t.slice(0, 300).replace(/\n/g, ' | '));
  ok(!/Secret/i.test(t), 'the hidden value is not shown');
  const kinds = await ev(() => ({ range: !!document.querySelector('[data-scad-range="width"]'), num: document.querySelector('#mc-scad-width')?.type, lid: document.querySelector('#mc-scad-lid')?.type, style: document.querySelector('#mc-scad-style')?.tagName, count: document.querySelector('#mc-scad-count')?.type, groups: [...document.querySelectorAll('[data-scad-group]')].map((x) => x.textContent), min: document.querySelector('[data-scad-range="width"]')?.min, max: document.querySelector('[data-scad-range="width"]')?.max }));
  ok(kinds.range && kinds.min === '10' && kinds.max === '100' && kinds.lid === 'checkbox' && kinds.style === 'SELECT' && kinds.count === 'number' && kinds.groups.join() === 'Style,Size', 'a slider 10 to 100, a tick, a list, a number box, under their groups', JSON.stringify(kinds));
  // 3 (first): move and color the component
  await ev(() => { const m = window.modelcraft.model; m.change('move + paint', (mm) => { const i = [...mm.root.insts.values()].pop(); i.m[12] += 0.5; i.color = '#cc2222'; }); window.modelcraft.host.changed?.(); });
  const before = await ev(() => { const i = [...window.modelcraft.model.root.insts.values()].pop(); return { x: i.m[12], color: i.color }; });
  await select(); await page.waitForSelector('#mc-scad-width');
  // 2. change the number
  await setNum('width', 60);
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.scad?.values.width === 60));
  c = await comps();
  ok(near(c[0].w, 0.06) && near(c[0].d, 0.02), 'Width 60: rebuilt, 60 mm wide', String(c[0].w));
  ok(/was built again/.test(await msg()), 'the status line says so', await msg());
  const after = await ev(() => { const i = [...window.modelcraft.model.root.insts.values()].pop(); return { x: i.m[12], color: i.color }; });
  ok(after.x === before.x && after.color === '#cc2222', 'place and color stay', JSON.stringify(after));
  await shot('2-width-60');
  await undo(); c = await comps();
  ok(near(c[0].w, 0.04) && c[0].values.width === undefined || c[0].values.width === 40, 'one Undo brings 40 back', JSON.stringify(c[0].values) + ' w=' + c[0].w);
  await redo(); c = await comps();
  ok(near(c[0].w, 0.06) && c[0].values.width === 60, 'Redo brings 60 again', JSON.stringify(c[0].values) + ' w=' + c[0].w);
  // the tick and the list
  await select(); await page.waitForSelector('#mc-scad-lid');
  await page.locator('#mc-scad-lid').uncheck();
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.scad?.values.lid === false));
  c = await comps(); ok(near(c[0].h, 0.01), 'the tick off: no lid, 10 mm high', String(c[0].h));
  await select(); await page.waitForSelector('#mc-scad-style');
  await page.locator('#mc-scad-style').selectOption('square');
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.scad?.values.style === 'square'));
  c = await comps(); ok(near(c[0].w, 0.065), 'the list: square adds the 5 mm block', String(c[0].w));
  // 4. two copies change together; Make unique changes one alone
  await ev(() => { const mc = window.modelcraft, m = mc.model; const [iid, i] = [...m.root.insts].pop(); m.change('copy', (mm) => { const mt = i.m.slice(); mt[13] += 0.2; mm.place(mm.root, i.def, mt); }); });
  c = await comps(); ok(c.length === 1 && c[0].insts === 2, 'a second copy shares the one definition', JSON.stringify(c.map((x) => x.insts)));
  await select(); await page.waitForSelector('#mc-scad-width'); await setNum('width', 30);
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.scad?.values.width === 30));
  c = await comps(); ok(c.length === 1 && near(c[0].w, 0.035) && c[0].insts === 2, 'both copies change together', JSON.stringify(c.map((x) => x.w)));
  await ev(() => { const m = window.modelcraft.model; const iid = [...m.root.insts.keys()].pop(); m.change('unique', (mm) => mm.makeUnique(mm.root, iid), [m.root.id]); window.modelcraft.host.setSel([{ t: 'i', id: iid }]); });
  await page.waitForSelector('#mc-scad-width'); c = await comps(); ok(c.length === 2, 'Make unique gives it a definition of its own', String(c.length));
  await setNum('width', 80);
  await waitComp(() => [...window.modelcraft.model.defs.values()].filter((d) => d.made?.scad?.values.width === 80).length === 1);
  c = await comps(); ok(c.length === 2 && c.some((x) => near(x.w, 0.085)) && c.some((x) => near(x.w, 0.035)), 'then one changes alone', JSON.stringify(c.map((x) => x.w)));
  // drop the second copy again to keep the rest simple
  await ev(() => { const m = window.modelcraft.model; const ids = [...m.root.insts.keys()]; m.change('del', (mm) => { mm.root.insts.delete(ids[0]); }, [m.root.id]); });
  await select();
  // 5. Edit script: a hole; the fields follow the new text
  await page.waitForSelector('[data-scad-edit]'); await page.locator('[data-scad-edit]').click();
  await page.waitForSelector('[data-scad-text]');
  const facesBefore = (await comps())[0].faces;
  const edited = MAIN.replace('cube([width, 20, 10]);', 'depth = 20; // [5:50]\ndifference() { cube([width, depth, 10]); translate([5, 5, -1]) cylinder(h = 12, r = 3, $fn = 16); }');
  await page.locator('[data-scad-text]').fill(edited);
  await shot('5-edit');
  await page.locator('[data-scad-run]').click();
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => /depth = 20/.test(d.made?.scad?.src || '')));
  await page.waitForSelector('#mc-scad-depth');
  c = await comps(); ok(c[0].faces > facesBefore, 'the shape has the hole', facesBefore + ' -> ' + c[0].faces);
  ok(await page.locator('#mc-scad-depth').count() === 1 && await page.locator('[data-scad-text]').count() === 0, 'the fields follow the new text (Depth), the box is closed');
  await shot('5-hole');
  // 6. an error: the message names the line, the shape is as before
  const f1 = (await comps())[0].faces, w1 = (await comps())[0].w;
  await page.locator('[data-scad-edit]').click(); await page.waitForSelector('[data-scad-text]');
  await page.locator('[data-scad-text]').fill('width = 40;\ncube(width);\n\ncube([');
  await page.locator('[data-scad-run]').click();
  await page.waitForSelector('[data-scad-error]');
  const er = await page.locator('[data-scad-error]').innerText();
  c = await comps();
  ok(/line 4/.test(er) && c[0].faces === f1 && near(c[0].w, w1), 'a script with an error: the message names the line, the shape is as before', er);
  await shot('6-error');
  await page.locator('[data-scad-cancel]').click();
  // 7. save, reload, open
  const saved = await ev(() => JSON.stringify(window.modelcraft.model.toJSON()));
  const file = put('saved.modelcraft', saved);
  const widthBefore = (await comps())[0].values;
  await ready();
  await page.setInputFiles('[data-file-open]', file); await page.waitForTimeout(1500);
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.kind === 'scad'));
  await select(); await page.waitForSelector('#mc-scad-depth');
  c = await comps(); ok(c.length === 1 && c[0].values.width === widthBefore.width, 'saved, reloaded, opened: the record and the fields are there', JSON.stringify(c[0].values));
  await setNum('depth', 30);
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.scad?.values.depth === 30));
  c = await comps(); ok(near(c[0].d, 0.03), 'and it still rebuilds', String(c[0].d));
  await shot('7-reopened');
  // 8. several files picked together; the main one includes the other
  const inc = put('main2.scad', 'include <parts.scad>\nbox(w = 25);\ntranslate([0, 20, 0]) cube(5);\n');
  const parts = put('parts.scad', 'module box(w = 10) { cube([w, 10, 10]); }\n');
  await ready();
  await importFiles([parts, inc]);
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.kind === 'scad'));
  c = await comps(); const m8 = await msg();
  ok(c.length === 1 && near(c[0].w, 0.025) && /main2\.scad/.test(m8), 'picked together (parts first): the one the other includes is the main file, and the message says so', m8);
  await ready();
  await importFiles(inc);
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.kind === 'scad') || /could not|failed/i.test(document.querySelector('[data-msg]')?.textContent || ''));
  const m8b = await msg();
  ok(/parts\.scad/.test(m8b), 'picked alone: it builds what it can and names the missing file, or says why not', m8b);
  // 8b. a .zip that holds the two scripts
  const zipOf = (entries) => { const parts = [], cen = []; let off = 0; for (const [name, text] of entries) { const data = Buffer.from(text), nm = Buffer.from(name); const crc = (() => { let c, t = [], r = 0xffffffff; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } for (const b of data) r = t[(r ^ b) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; })(); const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42); parts.push(h, nm, data); cen.push(Buffer.concat([c, nm])); off += 30 + nm.length + data.length; } const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); return Buffer.concat([...parts, cd, e]); };
  fs.writeFileSync(path.join(TMP, 'set.zip'), zipOf([['set/parts.scad', 'module box(w = 10) { cube([w, 10, 10]); }\n'], ['set/main3.scad', 'include <parts.scad>\nbox(w = 31);\n']]));
  await ready();
  await importFiles(path.join(TMP, 'set.zip'));
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.kind === 'scad'));
  c = await comps(); ok(c.length === 1 && near(c[0].w, 0.031) && /main3\.scad/.test(await msg()), 'a .zip of two scripts: the one that includes the other is the main file and builds', await msg());
  // 9. minkowski
  await ready();
  await importFiles(put('mink.scad', 'minkowski() { cube(10); sphere(2); }\n'));
  await waitComp(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.kind === 'scad'));
  c = await comps(); ok(near(c[0].w, 0.014, 1e-5) && near(c[0].h, 0.014, 1e-5), 'minkowski of a cube and a sphere is 14 across', [c[0].w, c[0].d, c[0].h].join(','));
  await shot('9-minkowski');
} catch (e) { fail++; console.log('  FAIL exception: ' + e.message); await shot('x-fail').catch(() => {}); console.log((await info().catch(() => '')).slice(0, 400)); console.log('msg:', await msg().catch(() => '')); }
if (problems.length) { console.log('  page problems: ' + problems.slice(0, 5).join(' || ')); }
console.log(`scad-values (browser): ${pass} ok, ${fail} failed`);
await browser.close();
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
