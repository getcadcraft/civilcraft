#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: fixtures/bimcraft public_html/assets/apps/cadcraft/dev tools/bimcraft-test/bk-page.mjs
/**
 * browser-drafting-view.mjs — MW.236 drafting views on the real /lab/bimcraft page, with the mouse.
 *   1 the small house › New drafting view 1:5: an empty page; lines, hatch, text, a dimension; no model, wall tools off with a message
 *   2 a masking region over part of the hatch hides it; Send to back: the hatch shows again
 *   3 on a sheet beside the floor plan: title and scale in the sheet's PDF; the view saved as DXF holds the detail
 *   4 save, a new building, Insert views from a file: the detail arrives with its scale
 *   5 a project saved before this row: no drafting views, saved as it was
 *   tools/gpu-remote/run.sh --session <name> --lab --with fixtures/bimcraft --with public_html/assets/apps/cadcraft/dev/dxf.js -- tools/bimcraft-test/browser-drafting-view.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openLab, REPO } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';   // the workstation's browser (run through tools/gpu-remote/run.sh --lab)

const HOUSE = path.join(REPO, 'fixtures/bimcraft/small-house.ifc');
const { readDxf } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/cadcraft/dev/dxf.js')).href);   // a file URL, so the Windows runner can load it too
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-dview-'));
const L = await openLab({ tag: 'bimdraftview', units: 'mm', viewport: { width: 1600, height: 1100 }, launcher: gpu });
const { page, ok, frame, tool, mouseClick, settled, shot, inPage, at } = L;
const T0 = Date.now(), step = (s) => console.log('== ' + s + '  (' + ((Date.now() - T0) / 1000).toFixed(0) + ' s)');
const status = () => page.textContent('[data-status]');
/** The box (mm) in the lower part of the plan's canvas: in a narrow split pane the plan's bar covers its upper half. */
const low = (x0, y0, x1, y1) => page.evaluate(([x0, y0, x1, y1]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(); pv.scale = Math.min(r.width / (x1 - x0), r.height / 4 / (y1 - y0)) * 0.7; pv.cx = (x0 + x1) / 2; pv.cy = (y0 + y1) / 2 + r.height * 0.28 / pv.scale; pv.userMoved = true; pv.render(); }, [x0, y0, x1, y1]);
const wait = (ms) => page.waitForTimeout(ms);
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const openGroups = () => inPage(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
const download = async (act) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), act()]); const p = path.join(TMP, dl.suggestedFilename().replace(/[^\w. -]/g, '_')); await dl.saveAs(p); return { name: dl.suggestedFilename(), path: p, bytes: fs.readFileSync(p) }; };
const items = () => inPage(() => (window.bimcraftPlan.view.scene.drafting || []).map((d) => ({ kind: d.mask ? 'mask' : d.segs?.length || d.solid ? 'hatch' : 'lines', guid: d.guid, edge: !d.noEdge })));
/** Dark pixels inside a box of the plan (mm), as drawn on screen. */
const dark = async (x0, y0, x1, y1) => { await page.mouse.move(5, 5); await wait(350); return inPage(([x0, y0, x1, y1]) => { const pv = window.bimcraftPlan.view, c = pv.canvas, k = c.width / c.getBoundingClientRect().width, a = pv.toScreen([x0, y1]), b = pv.toScreen([x1, y0]); const d = c.getContext('2d').getImageData(Math.round(a.x * k), Math.round(a.y * k), Math.max(1, Math.round((b.x - a.x) * k)), Math.max(1, Math.round((b.y - a.y) * k))).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40 && 0.3 * d[i] + 0.6 * d[i + 1] + 0.1 * d[i + 2] < 170) n++; return n; }, [x0, y0, x1, y1]); };
const openHouse = async () => {
  await page.setInputFiles('[data-file]', HOUSE);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await inPage(() => !!window.bimcraftPlan?.state?.on))) await click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  await settled(); await wait(1200);
};
const draw = async (name, pts, enter = false) => { await tool(name); await wait(250); for (const p of pts) { await mouseClick(p[0], p[1]); await wait(180); } if (enter) await page.keyboard.press('Enter'); await wait(500); await settled(); };

try {
  await openHouse();
  step('5 a project saved before this row');
  await openGroups();
  ok(await inPage(() => !document.querySelector('[data-pb-drafting]') && !!document.querySelector('[data-pb-newdrafting]')), 'it opens with no drafting views; the list has New drafting view');
  // with nothing changed Save offers no download (as before this row): one plan line, then Save, and look at what is written
  ok(await inPage(() => !document.querySelector('[data-drafting-view]') && !document.querySelector('[data-mtool="wall"]').getAttribute('aria-disabled')), 'the plan and its tools are as before');
  await low(0, 0, 3000, 1500);
  await draw('dline', [[500, 500], [2500, 500]]);
  await page.keyboard.press('Escape'); await tool('select');
  const old = await download(() => click('[data-save]')).catch((e) => ({ error: e.message }));
  ok(!old.error && !old.bytes.includes('CadCraft_DraftingViews'), 'saved after an ordinary change: nothing of drafting views in it', old.error || '');
  await click('[data-undo]'); await wait(900); await settled();
  step('1 a new drafting view at 1:5');
  const planBefore = (await items()).map((d) => d.guid).join();
  console.log('       the floor plan has ' + (await items()).length + ' drafting object(s) of its own before the view is made');
  const layout0 = await inPage(() => window.bimcraftPlan.state.layout);
  await click('[data-pb-newdrafting]');
  await page.waitForSelector('[data-dv-dialog]');
  await page.fill('[data-dv-name]', 'Eaves detail');
  await page.fill('[data-dv-scale]', '1:5');
  await shot('dv-01-new');
  await page.click('[data-dv-make]');
  await page.waitForFunction(() => window.bimcraftPlan.state.callout === 'drafting-1', null, { timeout: 30000 });
  await settled(); await wait(900);
  const sc = await inPage(() => { const s = window.bimcraftPlan.view.scene; return { walls: s.walls.length, cut: s.cut.length, below: s.below.length, symbols: s.symbols.length, rooms: s.rooms.length, grids: (s.grids || []).length, drafting: (s.drafting || []).length, scale: s.scale, chip: document.querySelector('[data-dv-chip]')?.textContent, layout: window.bimcraftPlan.state.layout }; });
  ok(sc.walls + sc.cut + sc.below + sc.symbols + sc.rooms + sc.grids + sc.drafting === 0 && sc.scale === 5, 'an empty page: nothing of the model, scale 1:5', JSON.stringify(sc));
  ok(/Eaves detail.*1:5/.test(sc.chip) && sc.layout === 'plan', 'the bar says which view it is; no 3D beside it', sc.chip);
  const off = await inPage(() => Object.fromEntries(['wall', 'door', 'dline', 'dmask', 'noteText', 'dimPts'].map((n) => [n, document.querySelector(`[data-mtool="${n}"]`)?.getAttribute('aria-disabled') || 'on'])));
  ok(off.wall === 'true' && off.door === 'true' && off.dline === 'on' && off.dmask === 'on' && off.noteText === 'on' && off.dimPts === 'on', 'wall and door tools are off; the drawing tools are on', JSON.stringify(off));
  await tool('wall'); await wait(300);
  const msg = await status();
  ok(/works on the model/.test(msg) && (await inPage(() => window.bimcraftPlan.state.tool)) === 'select', 'a press on Wall says why, in plain words', msg);
  await shot('dv-02-empty');
  await frame(-200, -200, 600, 600);
  await draw('drect', [[0, 0], [400, 300]]);
  await draw('dline', [[0, 350], [400, 350]]);
  if ((await items()).length < 2) await page.keyboard.press('Enter');
  await draw('dhatch', [[0, 0], [400, 0], [400, 300], [0, 300]], true);
  let it = await items();
  ok(it.length === 3 && it.map((x) => x.kind).join() === 'lines,lines,hatch', 'a rectangle, a line and a hatch region drawn', it.map((x) => x.kind).join() + ' | ' + await status());
  await tool('noteText'); await wait(250); await mouseClick(0, 420);
  await page.waitForSelector('[data-anno-text]'); await page.fill('[data-anno-text]', 'FASCIA BOARD'); await page.click('[data-anno-text-ok]'); await wait(700); await settled();
  await draw('dimPts', [[0, 0], [400, 0], [200, -100]]);
  await page.keyboard.press('Escape'); await wait(300);
  const an = await inPage(() => window.bimcraftAnnos.items().map((a) => a.kind + (a.text ? ':' + a.text : '')));
  ok(an.includes('text:FASCIA BOARD') && an.includes('dim'), 'text and a dimension drawn', an.join());
  await shot('dv-03-drawn');

  step('1b MW.562 arc and circle');
  await frame(-200, -200, 700, 600);
  const dr = () => inPage(() => window.bimcraftDrafting.api.items().filter((d) => d.kind === 'arc' || d.kind === 'circle').map((d) => ({ kind: d.kind, r: Math.round(d.radius * 100) / 100, c: d.center.map((v) => Math.round(v * 10) / 10), a0: Math.round(d.a0), a1: Math.round(d.a1) })));
  await draw('darc', [[420, 100], [560, 100], [490, 200]]);
  await draw('dcircle', [[500, 400], [520, 400]]);
  const ac = await dr();
  ok(ac.length === 2 && ac[0].kind === 'arc' && ac[1].kind === 'circle' && ac[1].r === 20 && ac[1].c.join() === '500,400', 'an arc through three points and a circle of radius 20 drawn', JSON.stringify(ac) + ' | ' + await status());
  ok(ac[0] && ac[0].a0 !== undefined && Math.abs(ac[0].c[0] - 490) < 1, 'the arc has its centre on the axis between its ends', JSON.stringify(ac[0]));
  await shot('dv-03b-arc-circle');
  await frame(430, 330, 570, 470);
  await tool('dline'); await wait(250);
  const [cx, cy] = await at(500, 400);
  await page.mouse.move(cx + 3, cy + 2, { steps: 4 }); await wait(400);
  const snapAt = await inPage(() => window.bimcraftDrafting.state.at);
  ok(snapAt && Math.hypot(snapAt[0] - 500, snapAt[1] - 400) < 0.6, 'a line snaps to the circle\'s centre', JSON.stringify(snapAt));
  await page.keyboard.press('Escape'); await tool('select'); await wait(300);
  await page.keyboard.press('Escape'); await frame(-200, -200, 600, 600); await wait(200);

  step('1c MW.562 detail pieces');
  await frame(780, -40, 1100, 150);
  const dbgN = async (m) => console.log('       ' + m + ': ' + await inPage(() => JSON.stringify({ n: window.bimcraftDrafting.api.items().map((d) => d.kind).join(), tool: window.bimcraftPlan.state.tool, st: document.querySelector('[data-status]').textContent.slice(0, 80) })));
  await tool('drect'); await wait(300); console.log('       drect btn: ' + await inPage(() => { const b = document.querySelector('[data-mtool="drect"]'); return JSON.stringify({ tool: window.bimcraftPlan.state.tool, dis: b.getAttribute('aria-disabled'), cls: b.className, pressed: b.getAttribute('aria-pressed'), callout: window.bimcraftPlan.state.callout, dlg: [...document.querySelectorAll('dialog[open]')].map((d) => d.className) }); }));
  await tool('select'); await wait(200);
  await draw('drect', [[800, 0], [845, 90]]); await dbgN('rect');
  await draw('dline', [[800, 0], [845, 90]]); await page.keyboard.press('Escape'); await dbgN('line1');
  await draw('dline', [[800, 90], [845, 0]]); await page.keyboard.press('Escape'); await dbgN('line2');
  await tool('select'); await wait(300);
  const kinds = () => inPage(() => window.bimcraftDrafting.api.items().map((d) => d.kind));
  const nPlain = (await kinds()).length;
  const pickMany = async (pts) => { await tool('select'); await wait(200); await mouseClick(pts[0][0], pts[0][1]); await wait(250); await page.keyboard.down('Shift'); for (const p of pts.slice(1)) { await mouseClick(p[0], p[1]); await wait(250); } await page.keyboard.up('Shift'); await wait(300); };
  await pickMany([[800, 45], [810, 20], [810, 70]]);
  console.log('       picked: ' + await inPage(() => JSON.stringify(Object.keys(window.bimcraftPlan.state).filter((k) => /sel/i.test(k)).map((k) => [k, String(window.bimcraftPlan.state[k]).slice(0, 80)]))));
  console.log('       picked: ' + await inPage(() => JSON.stringify({ sel: window.bimcraftPlan.state.sel, keys: window.bimcraftDrafting.api.items().length, tool: window.bimcraftPlan.state.tool })));
  await tool('dpsave'); await wait(300);
  console.log('       dpsave: ' + await inPage(() => JSON.stringify({ tool: window.bimcraftPlan.state.tool, saveGuids: window.bimcraftDrafting.state.saveGuids, status: document.querySelector('[data-status]').textContent })));
  await page.fill('[data-dp-name]', 'Stud'); await page.dispatchEvent('[data-dp-name]', 'input');
  await mouseClick(800, 0); await wait(900); await settled();
  const sv = await status();
  const pcs = () => inPage(() => window.bimcraftDrafting.state.pieces.map((p) => p.name + ':' + p.items.length));
  ok(/Piece "Stud" saved/.test(sv) && (await pcs()).join() === 'Stud:3', 'three items saved as the piece Stud, with its base point', sv + ' | ' + (await pcs()).join());
  await tool('dpiece'); await wait(300);
  ok(await page.evaluate(() => document.querySelector('[data-dp-piece]').textContent.includes('Stud')), 'Place piece lists it');
  for (const x of [900, 950, 1000]) { await mouseClick(x, 0); await wait(500); await settled(); }
  await page.keyboard.press('Escape'); await tool('select'); await wait(400);
  const ks = await kinds();
  ok(ks.filter((k) => k === 'piece').length === 3 && ks.length === nPlain + 3, 'three studs placed, each one item', ks.join());
  const sceneN = await inPage(() => window.bimcraftPlan.view.scene.drafting.length);
  await shot('dv-03c-pieces');
  // edit: an extra line, saved under the same name: every place follows
  await draw('dline', [[800, 45], [845, 45]]); await page.keyboard.press('Escape');
  await pickMany([[800, 45], [810, 20], [810, 70], [822, 45]]);
  await tool('dpsave'); await wait(300);
  await page.fill('[data-dp-name]', 'stud'); await page.dispatchEvent('[data-dp-name]', 'input');
  await mouseClick(800, 0); await wait(900); await settled();
  const sv2 = await status();
  ok(/replaced/.test(sv2) && (await pcs()).join() === 'Stud:4', 'the same name replaces the piece', sv2 + ' | ' + (await pcs()).join());
  ok((await inPage(() => window.bimcraftPlan.view.scene.drafting.length)) > sceneN, 'all three places drew the extra line');
  // explode one: plain items; the others stay pieces
  await tool('select'); await wait(200);
  await mouseClick(950, 0); await wait(500);
  await page.waitForSelector('[data-mp-dpexplode]', { state: 'attached', timeout: 8000 });
  await click('[data-mp-dpexplode]'); await wait(900); await settled();
  const ks2 = await kinds();
  ok(ks2.filter((k) => k === 'piece').length === 2 && ks2.length === ks.length - 1 + 4 + 1, 'Explode: two places left, the exploded one is plain items', ks2.join());
  await page.keyboard.press('Escape'); await tool('select'); await wait(300);
  await frame(-200, -200, 600, 600); await wait(200);

  step('2 masking region');
  const before = await dark(130, 80, 270, 220);
  await draw('dmask', [[100, 50], [300, 50], [300, 250], [100, 250]], true);
  await page.keyboard.press('Escape'); await tool('select'); await wait(400);
  const masked = await dark(130, 80, 270, 220);
  it = await items();
  ok(before > 50 && masked === 0 && it.at(-1).kind === 'mask', 'a masking region over part of the hatch hides it', before + ' dark pixels, then ' + masked);
  await shot('dv-04-masked');
  await mouseClick(200, 150); await wait(500);
  await page.waitForSelector('[data-mp-drback]', { state: 'attached', timeout: 8000 });
  await click('[data-mp-drback]'); await wait(700); await settled();
  await page.keyboard.press('Escape'); await wait(300);
  const backAgain = await dark(130, 80, 270, 220);
  it = await items();
  ok(it[0].kind === 'mask' && backAgain > 50, 'Send to back: the hatch shows again', it.map((x) => x.kind).join() + ', ' + backAgain + ' dark pixels');
  await shot('dv-05-back');
  await click('[data-undo]'); await wait(900); await settled();
  it = await items();
  ok(it.at(-1).kind === 'mask' && (await dark(130, 80, 270, 220)) === 0, 'Undo: the mask is on top again');

  step('3 on a sheet beside the plan; PDF and DXF');
  await click('[data-model-cad]');
  await page.waitForSelector('dialog[data-cad-dlg][open]');
  await page.selectOption('[data-cad-format]', 'dxf');
  const dxf = await download(() => page.click('[data-cad-save]'));
  const ents = readDxf(dxf.bytes.toString('latin1')).entities;
  ok(ents.some((e) => /^arc$/i.test(e.type)) && ents.some((e) => /^circle$/i.test(e.type)), 'MW.562: the DXF holds a true ARC and a CIRCLE', [...new Set(ents.map((e) => e.type))].join());
  ok(/Eaves detail\.dxf$/.test(dxf.name) && ents.some((e) => /FASCIA/.test(JSON.stringify(e))) && ents.some((e) => e.layer === 'A-DETL') && ents.some((e) => /^dim/i.test(e.type)) && !ents.some((e) => e.layer === 'A-WALL'), 'the view saves as DXF with the detail and no model: ' + dxf.name, [...new Set(ents.map((e) => e.type + '@' + e.layer))].join(' '));
  await click('[data-dv-back]'); await wait(900); await settled();
  const left = await inPage(() => ({ callout: window.bimcraftPlan.state.callout, layout: window.bimcraftPlan.state.layout, wall: document.querySelector('[data-mtool="wall"]').getAttribute('aria-disabled'), walls: window.bimcraftPlan.view.scene.walls.length, drafting: (window.bimcraftPlan.view.scene.drafting || []).map((d) => d.guid).join() }));
  ok(!left.callout && left.layout === layout0 && left.wall !== 'true' && left.walls > 0 && left.drafting === planBefore, 'back on the plan: the model, its tools and the layout as before; the detail is not on it', JSON.stringify(left));
  const level = await inPage(() => { const S = window.bimcraftPlan.state; return S.data.levels.find((l) => l.id === S.level).guid; });
  await openGroups();
  await click('[data-pb-newsheet]');
  await page.waitForSelector('[data-sh-dialog]');
  await click(`[data-sh-add="plan:${level}"]`); await wait(500);
  await click('[data-sh-add="drafting:drafting-1"]'); await wait(900);
  await shot('dv-06-sheet');
  const sheetText = await inPage(() => document.querySelector('[data-sh-dialog] svg')?.textContent || '');
  ok(/Eaves detail/.test(sheetText) && /1:5/.test(sheetText) && /FASCIA BOARD/.test(sheetText), 'on the sheet: the detail with its title and scale, beside the plan');
  ok(await inPage(() => [...document.querySelectorAll('[data-sh-dialog] svg polyline, [data-sh-dialog] svg path')].some((e) => (e.getAttribute('points') || e.getAttribute('d') || '').split(/[ ,LM]+/).length > 24)), 'MW.562: the circle and the arc are drawn on the sheet as many-point curves');
  const pdf = await download(() => page.click('[data-sh-pdf]'));
  const pt = pdf.bytes.toString('latin1');
  ok(pt.startsWith('%PDF') && /\(Eaves detail\)/.test(pt) && /\(1:5\)/.test(pt) && /FASCIA BOARD/.test(pt), 'the sheet\'s PDF shows the detail, its title and scale', pdf.name + ' ' + pdf.bytes.length);
  if (await page.$('[data-sh-save]')) await click('[data-sh-save]');
  await wait(1200); await settled();

  step('4 save, a new building, Insert views from a file');
  const saved = await download(() => click('[data-save]'));
  await page.reload({ waitUntil: 'networkidle' });
  await L.newBuilding({ name: 'Second house', levels: 1, height: '3000 mm' });
  await openGroups();
  ok(await inPage(() => !document.querySelector('[data-pb-drafting]')), 'the new building has no drafting view');
  await page.setInputFiles('[data-dv-file]', saved.path);
  await page.waitForSelector('[data-dv-insertdialog]', { timeout: 60000 });
  const list = await page.textContent('[data-dv-insertdialog]');
  ok(/Eaves detail \(1:5\)/.test(list), 'the file\'s drafting views are listed with their scales', list.slice(0, 160));
  await shot('dv-07-insert');
  await page.click('[data-dv-insertok]'); await wait(900); await settled(); await openGroups();
  const msg4 = await status();
  await click('[data-pb-drafting="drafting-1"]'); await wait(1000); await settled();
  it = await items();
  const got = await inPage(() => ({ chip: document.querySelector('[data-dv-chip]')?.textContent, annos: window.bimcraftAnnos.items().map((a) => a.kind).sort().join() }));
  ok(/Inserted 1 drafting view: Eaves detail/.test(msg4) && /Eaves detail.*1:5/.test(got.chip) && it.map((x) => x.kind).join() === 'lines,lines,hatch,lines,lines,mask' && got.annos === 'dim,text', 'the detail arrives with its scale, drawing, text and dimension', msg4 + ' | ' + got.chip + ' | ' + it.map((x) => x.kind).join() + ' | ' + got.annos);
  await shot('dv-08-inserted');

  step('also: copy to a drafting view, from a plan');
  await click('[data-dv-back]'); await wait(900); await settled();
  await low(0, 0, 2100, 1200);
  await draw('dline', [[300, 600], [1800, 600]]);
  await page.keyboard.press('Escape'); await tool('select'); await wait(300);
  ok((await items()).length === 1, 'a drafting line drawn on the new building\'s plan', (await items()).length + ' | ' + await status());
  await mouseClick(1000, 600); await wait(600);
  await page.waitForSelector('[data-mp-dvcopy]', { state: 'attached', timeout: 8000 });
  await click('[data-mp-dvcopy]');
  await page.waitForSelector('[data-dv-copydialog]');
  await page.fill('[data-dv-copydialog] [data-dv-name]', 'Copied');
  await shot('dv-09-copy');
  await page.click('[data-dv-copyok]'); await wait(900); await settled(); await openGroups();
  const msg5 = await status();
  ok(/Copied 1 thing into Copied/.test(msg5) && (await inPage(() => [...document.querySelectorAll('[data-pb-drafting]')].length)) === 2, 'a selected drafting line is copied into a new drafting view', msg5);
} catch (e) { ok(false, 'ran to the end', e.stack || e); await shot('dv-error'); }
L.problems.splice(0, L.problems.length, ...L.problems.filter((p) => !/status of 429 .*\/api\/v1\/hardware/.test(p)));   // the test machine's own throttle
const code = L.done();
await L.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log('took ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s');
process.exit(code);
