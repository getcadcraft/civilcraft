#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-313-1209.mjs: building class and status (MW.313), headless Chromium at /lab/modelcraft: the Building class and Status boxes in Entity
 * info for one group and for several at once (one undo step), the mixed state, the Outliner sorted by Building class with a heading that selects,
 * Export IFC (the file READ BACK: the elements, the status, the quantities, the status line's count), saved and reopened, undo.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-313-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ok, OUT, start } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
await page.selectOption('[data-units]', 'm');
await ev(() => { window.__msgs = []; new MutationObserver(() => window.__msgs.push(document.querySelector('[data-msg]').textContent)).observe(document.querySelector('[data-msg]'), { childList: true, characterData: true, subtree: true }); });
// a wall, two slabs, a door, a plain box
const ids = await ev(() => {
  const mc = window.modelcraft;
  const g = (lo, hi, name, kind = 'group') => { const id = window.__box(lo, hi, kind); mc.model.change('name', (m) => { m.root.insts.get(id).name = name; }); return id; };
  const out = { wall: g([0, 0, 0], [4, 0.2, 3], 'North wall'), slab1: g([10, 0, 0], [14, 5, 0.25], 'Floor A'), slab2: g([20, 0, 0], [24, 5, 0.25], 'Floor B', 'component'), door: g([30, 0, 0], [30.9, 0.1, 2.1], 'Front door'), box: g([40, 0, 0], [41, 1, 1], 'Box') };
  mc.afterHistory(); mc.host.setSel([]); document.querySelector('.mc-tools [data-act="extents"]').click();
  return out;
});
await frame();
const props = () => ev((ids) => Object.fromEntries(Object.entries(ids).map(([k, id]) => { const i = window.modelcraft.model.root.insts.get(id); return [k, [i.ifcClass || '', i.ifcStatus || '']]; })), ids);
const undoN = () => ev(() => window.modelcraft.model.undoStack.length);
const sel = async (names) => { await ev(({ ids, names }) => window.modelcraft.host.setSel(names.map((n) => ({ t: 'i', id: ids[n] }))), { ids, names }); await page.waitForTimeout(400); };   // Entity info follows a moment later
const said = (re) => ev((src) => window.__msgs.filter((m) => new RegExp(src).test(m)).at(-1) || '', re.source);

// 1: one group: the boxes are there, choose
await sel(['wall']);
await page.waitForSelector('#mc-bclass', { timeout: 10000 });
ok(await page.isVisible('#mc-bstatus'), 'Entity info of a group shows Building class and Status');
const opts = await ev(() => [...document.querySelectorAll('#mc-bclass option')].map((o) => o.textContent));
ok(opts.length === 14 && opts[0] === 'Plain object' && opts.includes('Wall') && opts.includes('Footing'), 'the class box lists a plain object and the thirteen classes', JSON.stringify(opts));
const sopts = await ev(() => [...document.querySelectorAll('#mc-bstatus option')].map((o) => o.textContent));
ok(JSON.stringify(sopts) === JSON.stringify(['Not set', 'New', 'Existing', 'To demolish']), 'the status box: not set, new, existing, to demolish', JSON.stringify(sopts));
await shot('313-1-entity-info');
let u0 = await undoN();
await page.selectOption('#mc-bclass', 'wall');
await frame();
await page.selectOption('#mc-bstatus', 'existing');
await frame();
let p = await props();
ok(p.wall[0] === 'wall' && p.wall[1] === 'existing', 'the wall is a Wall, Existing', JSON.stringify(p.wall));
ok((await undoN()) === u0 + 2, 'each choice is one undo step');
ok((await said(/Set to Existing/)) !== '', 'the status line says what was set');

// 2: several at once: one step
await sel(['slab1', 'slab2', 'door']);
await page.waitForSelector('#mc-bclass');
u0 = await undoN();
await page.selectOption('#mc-bclass', 'slab');
await frame();
p = await props();
ok(p.slab1[0] === 'slab' && p.slab2[0] === 'slab' && p.door[0] === 'slab', 'three objects set to Slab with one choice', JSON.stringify(p));
ok((await undoN()) === u0 + 1, 'in one undo step');
ok((await said(/Set 3 objects to Slab/)) !== '', 'the count is in the status line');
await sel(['door']);
await page.waitForSelector('#mc-bclass');
await page.selectOption('#mc-bclass', 'door');
await page.selectOption('#mc-bstatus', 'demolish');
await frame();
await sel(['wall', 'door', 'slab1']);
await page.waitForSelector('#mc-bclass');
ok((await ev(() => document.querySelector('#mc-bclass').selectedOptions[0].textContent)) === 'Different', 'a mixed selection says Different');
ok((await ev(() => document.querySelector('#mc-bstatus').selectedOptions[0].textContent)) === 'Different', 'and so does the status');
await sel(['slab1', 'slab2']);
await page.waitForSelector('#mc-bclass');
await page.selectOption('#mc-bstatus', 'new');
await frame();
p = await props();
ok(p.slab1[1] === 'new' && p.slab2[1] === 'new' && p.door[1] === 'demolish' && p.box[0] === '', 'status set on the two slabs; the box is untouched', JSON.stringify(p));
await shot('313-2-set');

// 3: the Outliner sorted by Building class; a heading selects
await ev(() => { window.modelcraft.host.setSel([]); });
await page.selectOption('[data-tree-sort]', 'class');
await frame();
const heads = await ev(() => [...document.querySelectorAll('.mc-tree-head .mc-head')].map((h) => h.textContent));
console.log('  headings: ' + JSON.stringify(heads));
ok(heads.length === 4 && /^Wall/.test(heads[0]) && /^Slab/.test(heads[1]) && /^Door/.test(heads[2]) && /^Plain object/.test(heads[3]), 'the Outliner reads as headings: Wall, Slab, Door, then Plain object', JSON.stringify(heads));
ok(/2$/.test(heads[1]) , 'with their counts');
await page.click('.mc-tree-head:has-text("Slab") .mc-head');
await frame();
const picked = await ev(() => window.modelcraft.host.sel.map((s) => s.id).sort());
ok(JSON.stringify(picked) === JSON.stringify([ids.slab1, ids.slab2].sort()), 'a click on a heading selects the objects of that class', JSON.stringify(picked));
await shot('313-3-outliner-by-class');
await page.selectOption('[data-tree-sort]', 'built');

// 4: Export IFC, read back
await page.click('.mc-tools [data-export-menu] > summary');
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('.mc-tools [data-export="ifc"]')]);
const file = path.join(OUT, 'mw313.ifc');
await dl.saveAs(file);
const ifc = fs.readFileSync(file, 'utf8');
const count = (re) => (ifc.match(re) || []).length;
ok(count(/IFCWALL\(/g) === 1 && count(/IFCSLAB\(/g) === 2 && count(/IFCDOOR\(/g) === 1 && count(/IFCBUILDINGELEMENTPROXY\(/g) === 1, 'the file holds 1 wall, 2 slabs, 1 door, 1 generic element', [count(/IFCWALL\(/g), count(/IFCSLAB\(/g), count(/IFCDOOR\(/g), count(/IFCBUILDINGELEMENTPROXY\(/g)].join(' '));
ok(/IFCPROPERTYSINGLEVALUE\('Status',\$,IFCLABEL\('EXISTING'\),\$\)/.test(ifc) && /IFCPROPERTYSINGLEVALUE\('Status',\$,IFCLABEL\('DEMOLISH'\),\$\)/.test(ifc) && count(/IFCLABEL\('NEW'\)/g) === 2, 'the statuses: EXISTING, DEMOLISH and NEW twice', '');
ok(/IFCPROPERTYSET\('[^']+',\$,'Pset_WallCommon'/.test(ifc) && /'Pset_DoorCommon'/.test(ifc) && /'Pset_SlabCommon'/.test(ifc), 'in the common property sets of each class');
ok(/IFCQUANTITYVOLUME\('NetVolume',\$,\$,2\.4,\$\)/.test(ifc), 'the wall\'s volume 2.4 m3 is in the quantity set');
ok(/IFCQUANTITYLENGTH\('Length',\$,\$,4\.,\$\)/.test(ifc) && /IFCQUANTITYLENGTH\('Thickness',\$,\$,0\.2,\$\)/.test(ifc) && /IFCQUANTITYLENGTH\('Height',\$,\$,3\.,\$\)/.test(ifc), 'and its length 4, thickness 0.2, height 3');
const m1 = await said(/Wrote .*\.ifc: 1 wall, 2 slabs, 1 door, 1 generic element\./);
ok(m1 !== '', 'the status line counts what was written per class', m1 || JSON.stringify(await ev(() => window.__msgs.slice(-3))));
const conf = await ev(async (text) => {
  const m = await window.__load('ifc/conform\\.js');
  const r = m.conform(new TextEncoder().encode(text));
  return { ok: r.ok, lines: r.lines, errors: r.errors.slice(0, 3) };
}, ifc);
ok(conf.ok, 'the file passes the IFC4 schema check (' + conf.lines + ' lines)', JSON.stringify(conf.errors));

// 5: saved and reopened; undo
const reopened = await ev((ids) => {
  const j = JSON.parse(JSON.stringify(window.modelcraft.file())), m2 = new window.__M.Model(); m2.load(j);
  return Object.fromEntries(Object.entries(ids).map(([k, id]) => { const i = m2.root.insts.get(id); return [k, [i?.ifcClass || '', i?.ifcStatus || '']]; }));
}, ids);
ok(JSON.stringify(reopened) === JSON.stringify(await props()), 'saved and reopened: every class and status is there', JSON.stringify(reopened));
await ev(() => { window.modelcraft.model.undo(); }); await frame();
p = await props();
ok(p.slab1[1] === '' && p.slab2[1] === '' && p.door[1] === 'demolish', 'one undo takes back the last choice (the two slabs\' status) and nothing else', JSON.stringify(p));
await finish('MW.313');
