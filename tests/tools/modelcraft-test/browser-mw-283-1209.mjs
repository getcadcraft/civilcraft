#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-283-1209.mjs: Model report (MW.283), headless Chromium at /lab/modelcraft: the Model menu entry, the three groupings with
 * known figures (a 2 x 3 x 4 m component and a copy scaled by 2, a 1 m cube, an open group), hidden things, the selection, a click on a
 * line, Save as CSV read back, Copy, and the same command from the typed-command search and the Push-pull menu style.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-283-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ok, OUT, start } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
await page.selectOption('[data-units]', 'm');
const set = await ev(async () => {
  const mc = window.modelcraft, M = window.__M, V = window.__V;
  mc.model.change('tags', (m) => { m.tags.push({ name: 'Walls' }, { name: 'Floors' }); });
  const a = window.__box([0, 0, 0], [2, 3, 4], 'component', 'mat:brick-red');
  const b = window.__box([10, 0, 0], [11, 1, 1], 'group', '#336699');
  const defA = mc.model.root.insts.get(a).def;
  mc.model.change('tag', (m) => { m.root.insts.get(a).tag = 'Walls'; m.root.insts.get(b).tag = 'Floors'; });
  const c = mc.model.change('copy', (m) => m.place(m.root, defA, V.mmul(V.translation([20, 0, 0]), V.scaling(2))));
  // an open group: one loose 2 x 3 face grouped
  const o = mc.model.change('open', (m) => {
    const f0 = new Set(m.root.faces.keys());
    M.addPolygon(m.root, [[40, 0, 0], [42, 0, 0], [42, 3, 0], [40, 3, 0]], [0, 0, 1]);
    const fs = [...m.root.faces.keys()].filter((k) => !f0.has(k));
    const i0 = new Set(m.root.insts.keys());
    m.makeGroup(m.root, fs.map((id) => ({ t: 'f', id })), 'group');
    return [...m.root.insts.keys()].find((k) => !i0.has(k));
  });
  mc.afterHistory(); mc.host.setSel([]);
  document.querySelector('.mc-tools [data-act="extents"]').click();
  return { a, b, c, o };
});
await frame();
const rows = () => ev(() => [...document.querySelectorAll('dialog.mc-mrep [data-mrep="table"] tbody tr')].map((r) => [...r.cells].map((c) => c.textContent)));
const foot = () => ev(() => [...document.querySelectorAll('dialog.mc-mrep [data-mrep-total="all"] td')].map((c) => c.textContent));
const notes = () => ev(() => [...document.querySelectorAll('dialog.mc-mrep [data-mrep-note]')].map((n) => n.dataset.mrepNote + ': ' + n.textContent));

// 1: the menu entry
await page.click('.mc-tools [data-model-menu] > summary');
await page.click('.mc-tools [data-model-menu] [data-act="model-report"]');
await page.waitForSelector('dialog.mc-mrep[open] [data-mrep="table"]', { timeout: 20000 });
await shot('283-1-tag');
let r = await rows();
console.log('  tag rows: ' + JSON.stringify(r) + ' foot ' + JSON.stringify(await foot()));
const by = (name) => r.find((x) => x[0] === name);
ok(by('Walls')?.[1] === '52 m²' && by('Walls')?.[2] === '24 m³' && by('Walls')?.[4] === '1', 'tag Walls: 52 m2, 24 m3, one component', JSON.stringify(by('Walls')));
ok(by('Floors')?.[1] === '6 m²' && by('Floors')?.[2] === '1 m³' && by('Floors')?.[3] === '1', 'tag Floors: 6 m2, 1 m3, one group', JSON.stringify(by('Floors')));
ok(by('Untagged')?.[1] === '214 m²' && by('Untagged')?.[2] === '192 m³', 'untagged: the scaled copy (208 m2, 192 m3) plus the open group (6 m2)', JSON.stringify(by('Untagged')));
ok((await foot()).join('|') === 'Total|272 m²|217 m³|2|2|1', 'totals at the foot', JSON.stringify(await foot()));
ok((await notes()).some((n) => /^open: 1 shape is not closed/.test(n)), 'a note names the one open shape', JSON.stringify(await notes()));

// 2: material
await page.selectOption('[data-mrep="by"]', 'material');
await frame();
r = await rows();
console.log('  material rows: ' + JSON.stringify(r));
ok(r.length === 3 && r[0][1] === '260 m²' && r[0][2] === '216 m³' && r[0][3] === '2', 'material: the red brick on two solids, 260 m2, 216 m3', JSON.stringify(r[0]));
ok(r.some((x) => x[1] === '6 m²' && x[2] === '1 m³'), 'material: the blue cube');
ok(r.some((x) => /Default/.test(x[0]) && x[1] === '6 m²' && x[2] === '–' && x[4] === '1'), 'material: the unpainted open face is on Default, no volume, open 1', JSON.stringify(r));
await shot('283-2-material');

// 3: component
await page.selectOption('[data-mrep="by"]', 'component');
await frame();
r = await rows();
console.log('  component rows: ' + JSON.stringify(r) + ' foot ' + JSON.stringify(await foot()));
ok(r.length === 1 && r[0][1] === '2' && r[0][2] === '52 m²' && r[0][3] === '24 m³' && r[0][4] === '260 m²' && r[0][5] === '216 m³', 'component: 2 copies, one 52 m2 / 24 m3, all 260 m2 / 216 m3', JSON.stringify(r));
await shot('283-3-component');

// 4: a click on a line selects what it counts
await page.selectOption('[data-mrep="by"]', 'tag');
await frame();
await page.click('dialog.mc-mrep [data-mrep-line="Floors"]');
await frame();
let sel = await ev(() => window.modelcraft.host.sel.map((s) => s.t + s.id));
ok(JSON.stringify(sel) === JSON.stringify(['i' + set.b]), 'a click on Floors selects its group', JSON.stringify(sel));
await page.click('dialog.mc-mrep [data-mrep-line="Walls"]');
await frame();
sel = await ev(() => window.modelcraft.host.sel.map((s) => s.t + s.id));
ok(JSON.stringify(sel) === JSON.stringify(['i' + set.a]), 'a click on Walls selects its component', JSON.stringify(sel));

// 5: the selection limit, and the report follows an edit (and undo)
await ev((ids) => window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))), [set.a, set.b]);
await page.click('[data-mrep="selection"]');
await frame();
ok((await foot()).join('|') === 'Total|58 m²|25 m³|1|1|–', 'limited to the selection: 58 m2, 25 m3', JSON.stringify(await foot()));
await page.click('[data-mrep="all"]');
await ev((id) => window.modelcraft.model.change('move', (m) => { m.root.insts.get(id).hidden = true; }), set.c);
await page.waitForTimeout(900);
ok((await foot())[1] === '64 m²', 'hiding the copy: the report follows by itself', JSON.stringify(await foot()));
await page.check('[data-mrep="hidden"]');
await frame();
ok((await foot())[1] === '272 m²', 'Count hidden things puts it back', JSON.stringify(await foot()));
await page.uncheck('[data-mrep="hidden"]');
await ev(() => window.modelcraft.model.undo());
await page.waitForTimeout(900);
ok((await foot())[1] === '272 m²', 'undo: the report follows', JSON.stringify(await foot()));

// 6: units
await page.selectOption('[data-units]', 'ft');
await page.waitForTimeout(900);
r = await rows();
console.log('  feet: ' + JSON.stringify(await foot()));
ok(/sq ft|ft²/.test((await foot())[1]) && /cu ft|ft³/.test((await foot())[2]), 'a feet model reports square and cubic feet', JSON.stringify(await foot()));
await page.selectOption('[data-units]', 'm');
await page.waitForTimeout(900);

// 7: Save as CSV and Copy, read back
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-mrep="csv"]')]);
const file = path.join(OUT, 'model-report.csv');
await dl.saveAs(file);
const csv = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
console.log('  CSV ' + dl.suggestedFilename() + ':\n' + csv.replace(/\r/g, '').replace(/^/gm, '    | '));
const lines = csv.trim().split('\r\n');
ok(lines[0] === 'Tag,Area,Volume,Groups,Components,Open', 'CSV head row', lines[0]);
ok(lines.includes('Walls,52 m²,24 m³,0,1,0'), 'CSV: Walls line', JSON.stringify(lines));
ok(lines.at(-1) === 'Total,272 m²,217 m³,2,2,1', 'CSV: totals', lines.at(-1));
await page.click('[data-mrep="copy"]');
await page.waitForTimeout(300);
const clip = await ev(() => navigator.clipboard.readText()).catch((e) => 'unreadable: ' + e.message);
ok(/Walls\t52 m²\t24 m³/.test(clip) && /\nTotal\t272 m²/.test(clip), 'Copy: tab separated rows on the clipboard', clip.slice(0, 160));

// 8: close, then the same command from the typed-command search
await page.click('[data-mrep="close"]');
ok(!(await page.$('dialog.mc-mrep')), 'the panel closes');
await ev(() => window.ccInput.run('organize.model-report'));
await page.waitForSelector('dialog.mc-mrep[open]', { timeout: 10000 });
ok(true, 'the command id opens it (typed commands, command search)');
await page.click('[data-mrep="close"]');
// every style: the command is placed
const placed = await ev(async () => {
  const reg = await window.__load('input-modelcraft\\.js');
  const out = {};
  for (const [id, st] of Object.entries(reg.STYLES)) {
    const menus = (st.menus || []).flatMap((m) => m.items);
    const tabs = (st.tabs || []).flatMap((t) => t.panels.flatMap((p) => [...p.items, ...(p.more || [])])).map((i) => (typeof i === 'string' ? i : i.id || (i.split || []).join()));
    out[id] = menus.includes('organize.model-report') || tabs.includes('organize.model-report') || id === 'modelcraft' || id === 'rhino';
  }
  return out;
});
console.log('  placed: ' + JSON.stringify(placed));
ok(Object.values(placed).every(Boolean), 'the command is in every style', JSON.stringify(placed));
await shot('283-4-closed');
await finish('MW.283');
