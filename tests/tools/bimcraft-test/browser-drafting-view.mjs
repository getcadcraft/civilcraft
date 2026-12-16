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
 *   6 (MW.657, alone with --mw657) insulation round an L, width 100 → 50; a brick repeated along 2 m at 225 mm (9), a longer path
 *     (more); a DXF placed under a plan, Explode drawing: selectable items, Undo takes them away
 *   7 (MW.562, alone with --mw562) a piece with a stretch line: placed at typed and clicked lengths, Length in Properties, reload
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
process.env.BK_WAIT ||= 'load';   // the shared lab's request limit keeps the network from ever going idle: wait for the page, then for the app
const L = await openLab({ tag: 'bimdraftview', units: 'mm', viewport: { width: 1600, height: 1100 }, url: '/lab/bimcraft?space=paper&workspace=standard', launcher: process.argv.includes('--here') ? null : gpu });   // --here: this machine's headless Chromium, for a short run
const { page, ok, frame, tool, mouseClick, settled, shot, inPage, at } = L;
const T0 = Date.now(), step = (s) => console.log('== ' + s + '  (' + ((Date.now() - T0) / 1000).toFixed(0) + ' s)');
const status = () => page.textContent('[data-status]');
/** The box (mm) in the lower part of the plan's canvas: in a narrow split pane the plan's bar covers its upper half. */
const low = (x0, y0, x1, y1) => page.evaluate(([x0, y0, x1, y1]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(); pv.scale = Math.min(r.width / (x1 - x0), r.height / 4 / (y1 - y0)) * 0.7; pv.cx = (x0 + x1) / 2; pv.cy = (y0 + y1) / 2 + r.height * 0.28 / pv.scale; pv.userMoved = true; pv.render(); }, [x0, y0, x1, y1]);
const wait = (ms) => page.waitForTimeout(ms);
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const under = async (label, pts) => { for (const p of pts) { const [px, py] = await L.at(p[0], p[1]); console.log('       under ' + label + ' ' + p + ' at ' + Math.round(px) + ',' + Math.round(py) + ': ' + await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className + ' < ' + (e.parentElement?.className || '') : 'nothing'; }, [px, py])); } };
/** What each real press on the page lands on, and what the plan then holds (MW.562: the lost first click). */
const probe = () => page.evaluate(() => { window.__pd = []; if (window.__pdOn) return; window.__pdOn = true; for (const n of ['pointerdown', 'pointerup']) document.addEventListener(n, (e) => { const c = window.bimcraftPlan?.view?.canvas, r = c?.getBoundingClientRect(), x = e.target; window.__pd.push(n.slice(7) + ' ' + Math.round(e.clientX) + ',' + Math.round(e.clientY) + ' ' + x.tagName + '.' + String(x.className).slice(0, 40) + (r ? ' canvas y ' + Math.round(r.top) + '-' + Math.round(r.bottom) : '')); setTimeout(() => window.__pd.push('  then pts ' + JSON.stringify(window.bimcraftDrafting?.state?.pts) + ' tool ' + window.bimcraftPlan?.state?.tool), 0); }, true); });
const probed = async (label) => console.log('       presses ' + label + ': ' + await page.evaluate(() => JSON.stringify(window.__pd)) + ' | ' + await status());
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

// MW.657: insulation, repeating detail, explode a placed drawing
const g = (...p) => p.join('\n') + '\n';
const DXF = g(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS',
  0, 'BLOCK', 8, '0', 2, 'POST', 70, 0, 10, 0, 20, 0, 0, 'CIRCLE', 8, '0', 10, 0, 20, 0, 40, 150, 0, 'ENDBLK', 8, '0', 0, 'ENDSEC',
  0, 'SECTION', 2, 'ENTITIES',
  0, 'LINE', 8, 'GRIDLINES', 10, 0, 20, 0, 11, 4000, 21, 0,
  0, 'LWPOLYLINE', 8, 'CASEWORK', 90, 3, 70, 1, 10, 500, 20, 500, 10, 2000, 20, 500, 10, 2000, 20, 1500,
  0, 'ARC', 8, 'SWINGS', 10, 3000, 20, 500, 40, 900, 50, 0, 51, 90,
  0, 'INSERT', 8, 'POSTS', 2, 'POST', 10, 4000, 20, 2000,
  0, 'TEXT', 8, 'NOTES', 10, 500, 20, 2000, 40, 200, 1, 'KITCHEN',
  0, 'HATCH', 8, 'FILL', 10, 0, 20, 0, 30, 0, 2, 'ANSI31', 70, 0, 71, 0, 91, 1, 92, 7, 72, 0, 73, 1, 93, 4, 10, 2500, 20, 1500, 10, 3200, 20, 1500, 10, 3200, 20, 2100, 10, 2500, 20, 2100, 97, 0, 75, 0, 76, 1, 98, 0,
  0, 'ENDSEC', 0, 'EOF');
const scene = () => inPage(() => (window.bimcraftPlan.view.scene.drafting || []).map((d) => { const P = (d.lines || []).flat(), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); return { key: String(d.key), n: P.length, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), at: P[Math.floor(P.length / 3)], hatch: !!(d.segs?.length || d.solid), arc: !!d.arc }; }));
const field = async (sel, value) => { await page.waitForSelector(sel, { state: 'attached', timeout: 8000 }); await page.evaluate(([s, v]) => { const i = document.querySelector(s); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, value]); await wait(1200); await settled(); };
/** Click on a drawn point of a scene item. */
const pick = async (it) => { await tool('select'); await wait(200); await mouseClick(it.at[0], it.at[1]); await wait(600); };

async function mw657() {
  step('6 MW.657: insulation round an L, in a drafting view');
  await L.newBuilding({ name: 'Insulation', levels: 1, height: '3000 mm' });
  await openGroups();
  await click('[data-pb-newdrafting]');
  await page.waitForSelector('[data-dv-dialog]');
  await page.fill('[data-dv-name]', 'Wall detail');
  await page.fill('[data-dv-scale]', '1:10');
  await page.click('[data-dv-make]');
  await page.waitForFunction(() => window.bimcraftPlan.state.callout === 'drafting-1', null, { timeout: 30000 });
  await settled(); await wait(900);
  await frame(-300, -900, 1500, 1100);
  await tool('dinsul'); await wait(300);
  ok(await inPage(() => !document.querySelector('[data-mopts="dinsul"]').hidden && !!document.querySelector('[data-dr-width]').value), 'Insulation line: width and loop ratio on the bar');
  for (const p of [[0, 0], [1000, 0], [1000, 800]]) { await mouseClick(p[0], p[1]); await wait(200); }
  await page.keyboard.press('Enter'); await wait(1200); await settled();
  await page.keyboard.press('Escape'); await tool('select'); await wait(300);
  let it = await scene();
  ok(it.length === 1 && it[0].n > 150 && Math.abs(it[0].y0 + 50) < 3 && Math.abs(it[0].x1 - 1050) < 3, 'one item whose loops follow the bend, 100 wide', JSON.stringify(it) + ' ' + await status());
  await shot('m1-insulation-100');
  await pick(it[0]);
  await field('[data-mp-drwidth]', '50');
  it = await scene();
  ok(it.length === 1 && Math.abs(it[0].y0 + 25) < 2 && Math.abs(it[0].x1 - 1025) < 2, 'width 100 to 50: drawn again', JSON.stringify(it));
  await shot('m2-insulation-50');

  step('a brick repeated along 2 m');
  await low(-100, -600, 500, -200);
  await draw('drect', [[0, -400], [215, -335]]);
  await page.keyboard.press('Escape'); await tool('select'); await wait(300);
  await mouseClick(100, -400); await wait(600);
  await tool('dpsave'); await wait(300);
  await page.fill('[data-dp-name]', 'Brick');
  await mouseClick(0, -400); await wait(1200); await settled();
  ok(/Brick/.test(await status()), 'the brick is saved as a piece', await status());
  const had = (await scene()).length;
  await low(-200, -1100, 2800, -700);
  await tool('drepeat'); await wait(300);
  await field('[data-rp-spacing]', '225');
  for (const p of [[0, -900], [2000, -900]]) { await mouseClick(p[0], p[1]); await wait(200); }
  await page.keyboard.press('Enter'); await wait(1200); await settled();
  await page.keyboard.press('Escape'); await tool('select'); await wait(300);
  const copies = async () => (await scene()).filter((d) => d.y0 < -700);
  let c = await copies();
  ok(c.length === 9 && new Set(c.map((d) => d.key)).size === 1, '9 copies along 2 m at 225 mm, one item', c.length + ' of ' + (await scene()).length + ' after ' + had + ' | ' + await status());
  await shot('m3-repeat-9');
  await mouseClick(c[2].x0, (c[2].y0 + c[2].y1) / 2); await wait(600);
  ok((await page.textContent('[data-mp-rpcount]').catch(() => '')) === '9', 'Properties counts 9 copies');
  await field('[data-mp-drlength]', '2600');
  c = await copies();
  ok(c.length === 12, 'a longer path: 12 copies', String(c.length));
  await shot('m4-repeat-12');

  step('a DXF under a plan, Explode drawing');
  await click('[data-dv-back]'); await wait(900); await settled();
  const file = path.join(TMP, 'explode-sample.dxf');
  fs.writeFileSync(file, DXF);
  await click('[data-trace-open]');
  await page.waitForSelector('[data-trace-dialog]');
  await page.setInputFiles('[data-trace-file]', file);
  await page.waitForSelector('[data-trace-make]:not([disabled])', { timeout: 60000 });
  await click('[data-trace-make]'); await wait(1500); await settled();
  ok((await scene()).length === 0, 'placed under the plan: nothing of it is drafting yet');
  await frame(-500, -500, 5000, 3000);
  await click('[data-trace-open]');
  await page.waitForSelector('[data-trace-explode]');
  await shot('m5-dialog');
  await click('[data-trace-explode]'); await wait(2000); await settled();
  const msg = await status();
  it = await scene();
  ok(it.length === 5 && it.filter((d) => d.hatch).length === 1 && it.filter((d) => d.arc).length === 2 && /5 drafting objects and text notes: 1 made/.test(msg), 'lines, arc, circle and hatch made, and the text note', it.length + ' | ' + msg);
  const notes = await inPage(() => window.bimcraftAnnos.items().filter((a) => a.kind === 'text').map((a) => a.text));
  ok(notes.join() === 'KITCHEN', 'the word is a note', notes.join());
  await low(-200, -200, 4400, 600);
  await mouseClick(3000, 0); await wait(700);
  ok((await inPage(() => document.querySelector('[data-mp-drstyle]')?.value)) === 'GRIDLINES', 'a line picked: its line style is the layer name', String(await inPage(() => document.querySelector('[data-mp-drstyle]')?.value)));
  await low(-500, -300, 4800, 2400); await wait(500);
  await shot('m6-exploded');
  await click('[data-undo]'); await wait(1500); await settled();
  ok((await scene()).length === 0 && (await inPage(() => window.bimcraftAnnos.items().length)) === 0, 'Undo removes them');
}
// MW.562 lane 3: a piece with a stretch line, placed at typed and clicked lengths, changed in Properties, saved and opened again
async function stretch562() {
  step('7 MW.562: a piece that stretches');
  await L.newBuilding({ name: 'Studs', levels: 1, height: '3000 mm' });
  const openView = async () => { await page.waitForFunction(() => window.bimcraftPlan.state.callout === 'drafting-1', null, { timeout: 30000 }); await settled(); await wait(900); };
  await openGroups();
  await click('[data-pb-newdrafting]');
  await page.waitForSelector('[data-dv-dialog]');
  await page.fill('[data-dv-name]', 'Studs');
  await page.fill('[data-dv-scale]', '1:5');
  await page.click('[data-dv-make]');
  await openView();
  await frame(-60, -60, 560, 340);
  await under('framed', [[0, 0], [45, 90]]);
  await low(-30, -20, 480, 200);
  await under('low', [[0, 0], [45, 90], [420, 160]]);
  await shot('s0-before');
  await probe();
  await draw('drect', [[0, 0], [45, 90]]);
  await probed('rect7');
  await shot('s0-rect');
  console.log('       after rect: ' + await inPage(() => window.bimcraftDrafting.api.items().map((d) => d.kind).join()) + ' | ' + await status());
  await draw('dline', [[0, 0], [45, 90]]); await page.keyboard.press('Escape');
  await draw('dline', [[0, 90], [45, 0]]); await page.keyboard.press('Escape');
  await tool('select'); await wait(200);
  await mouseClick(0, 45); await wait(250); await page.keyboard.down('Shift');
  for (const p of [[10, 20], [10, 70]]) { await mouseClick(p[0], p[1]); await wait(250); }
  await page.keyboard.up('Shift'); await wait(300);
  await tool('dpsave'); await wait(300);
  await page.fill('[data-dp-name]', 'Stud'); await page.dispatchEvent('[data-dp-name]', 'input');
  await page.check('[data-dp-stretch]');
  await mouseClick(0, 0); await wait(400);
  await mouseClick(-20, 45); await wait(400);
  await mouseClick(65, 45); await wait(900); await settled();
  const pcs = () => inPage(() => window.bimcraftDrafting.state.pieces.map((p) => p.name + ':' + p.items.length + ':' + (p.stretch ? 'stretch' : 'fixed')));
  ok((await pcs()).join() === 'Stud:3:stretch', 'saved with a stretch line across the 90 side', (await pcs()).join() + ' | ' + await status());
  const placed = () => inPage(() => window.bimcraftDrafting.api.items().filter((d) => d.kind === 'piece').map((d) => Math.round(d.plen || 0)));
  const typeIn = async (v) => { if (v) await page.keyboard.type(v); await page.keyboard.press('Enter'); await wait(800); await settled(); };
  await tool('dpiece'); await wait(300);
  await mouseClick(120, 0); await wait(400); await typeIn('');
  await mouseClick(220, 0); await wait(400); await typeIn('140');
  await mouseClick(320, 0); await wait(400); await typeIn('190');
  ok((await placed()).join() === '90,140,190', 'placed at the saved length and at typed lengths 140 and 190', (await placed()).join() + ' | ' + await status());
  await mouseClick(420, 0); await wait(400); await mouseClick(420, 160); await wait(900); await settled();
  const l4 = (await placed())[3];
  ok(Math.abs(l4 - 160) <= 1, 'a second click gives the length', String(l4));
  await page.keyboard.press('Escape'); await tool('select'); await wait(400);
  const boxes = async () => { const by = new Map(); for (const d of await scene()) { if (d.x0 < 100) continue; const b = by.get(d.key) || { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }; by.set(d.key, { x0: Math.min(b.x0, d.x0), x1: Math.max(b.x1, d.x1), y0: Math.min(b.y0, d.y0), y1: Math.max(b.y1, d.y1) }); } return [...by.values()].sort((a, b) => a.x0 - b.x0); };
  const bx = await boxes();
  ok(bx.length === 4 && [90, 140, 190, 160].every((h, i) => Math.abs(bx[i].y1 - h) < 1.5 && Math.abs(bx[i].y0) < 1.5 && Math.abs(bx[i].x1 - bx[i].x0 - 45) < 1.5), 'drawn: each 45 wide and as long as asked', JSON.stringify(bx));
  const corners = await inPage(() => (window.bimcraftPlan.view.scene.drafting || []).flatMap((d) => d.lines || []).filter((l) => l.length === 2 && Math.abs(Math.abs(l[1][0] - l[0][0]) - 45) < 0.5 && Math.abs(Math.abs(l[1][1] - l[0][1]) - 140) < 0.5).length);
  ok(corners === 2, 'the cross of the 140 stud reaches its corners', String(corners));
  await shot('s1-studs');
  await mouseClick(220, 70); await wait(700);
  ok((await inPage(() => document.querySelector('[data-mp-dplen]')?.value || '')).startsWith('140'), 'Properties shows Length 140', String(await inPage(() => document.querySelector('[data-mp-dplen]')?.value)));
  await field('[data-mp-dplen]', '120');
  ok((await placed()).join() === '90,120,190,' + l4, 'a new Length redraws that place only', (await placed()).join());
  await click('[data-undo]'); await wait(900); await settled();
  ok((await placed()).join() === '90,140,190,' + l4, 'one Undo puts it back', (await placed()).join());
  await shot('s2-studs-after');
  // edit the piece under the same name: every place follows; explode one; one Undo each
  const drawn = () => inPage(() => (window.bimcraftPlan.view.scene.drafting || []).length);
  await draw('dline', [[0, 45], [45, 45]]); await page.keyboard.press('Escape');
  await tool('select'); await wait(200);
  await mouseClick(0, 30); await wait(250); await page.keyboard.down('Shift');
  for (const p of [[10, 20], [10, 70], [35, 45]]) { await mouseClick(p[0], p[1]); await wait(250); }
  await page.keyboard.up('Shift'); await wait(300);
  await tool('dpsave'); await wait(300);
  await page.uncheck('[data-dp-stretch]');
  await page.fill('[data-dp-name]', 'stud'); await page.dispatchEvent('[data-dp-name]', 'input');
  const n0 = await drawn();
  await mouseClick(0, 0); await wait(900); await settled();
  ok((await pcs()).join() === 'Stud:4:stretch' && (await drawn()) === n0 + 4 && (await placed()).join() === '90,140,190,' + l4, 'saved again: all four places drew the extra line and kept their lengths', (await pcs()).join() + ' | ' + n0 + ' then ' + (await drawn()) + ' | ' + await status());
  await tool('select'); await wait(200);
  await mouseClick(420, 70); await wait(700);
  await page.waitForSelector('[data-mp-dpexplode]', { state: 'attached', timeout: 8000 });
  const kinds = () => inPage(() => window.bimcraftDrafting.api.items().length);
  const k0 = await kinds();
  await click('[data-mp-dpexplode]'); await wait(900); await settled();
  ok((await placed()).join() === '90,140,190' && (await kinds()) === k0 + 3, 'Explode: that place is four plain items, the three others stay pieces', (await placed()).join() + ' | ' + k0 + ' then ' + (await kinds()));
  await click('[data-undo]'); await wait(900); await settled();
  ok((await placed()).join() === '90,140,190,' + l4 && (await kinds()) === k0, 'one Undo brings the place back', (await placed()).join());
  await shot('s2b-edited');
  const saved = await download(() => click('[data-save]'));
  await page.reload({ waitUntil: 'load' }); await wait(2500);
  await page.setInputFiles('[data-file]', saved.path);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await inPage(() => !!window.bimcraftPlan?.state?.on))) await click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on, null, { timeout: 60000 });
  await settled(); await wait(900); await openGroups();
  await click('[data-pb-drafting="drafting-1"]'); await openView();
  ok((await placed()).join() === '90,140,190,' + l4 && (await pcs()).join() === 'Stud:4:stretch', 'saved and opened again: the piece, its stretch line and each length', (await placed()).join() + ' | ' + (await pcs()).join());
  await frame(-60, -60, 560, 340); await wait(500);
  await shot('s3-reopened');
}

/** MW.562 (0.15, alone with --mw562arc): an arc as an edge of a hatch region and of a masking region, drawn with the mouse; DXF holds a true arc bulge. */
async function arcEdge562() {
  step('8 MW.562: an arc as an edge of a hatch region');
  await openHouse();
  await openGroups();
  await click('[data-pb-newdrafting]');
  await page.waitForSelector('[data-dv-dialog]');
  await page.fill('[data-dv-name]', 'Round');
  await page.fill('[data-dv-scale]', '1:5');
  await page.click('[data-dv-make]');
  await page.waitForFunction(() => window.bimcraftPlan.state.callout === 'drafting-1', null, { timeout: 30000 });
  await settled(); await wait(900);
  await low(-900, -300, 1500, 900);   // room all round: a corner at the very edge of the pane falls under its bars
  await tool('dhatch'); await wait(300);
  ok(await inPage(() => !!document.querySelector('[data-mopts="dhatch"] [data-dr-arcedge]') && !!document.querySelector('[data-mopts="dmask"] [data-dr-arcedge]')), 'the hatch and mask bars both have Next edge is an arc');
  // the first click after a tool is chosen is sometimes lost (the same thing as the open question of step 1c): click until the first corner is there
  for (let n = 0; n < 4 && (await inPage(() => window.bimcraftDrafting.state.pts.length)) < 1; n++) { await mouseClick(0, 0); await wait(400); }
  ok(await inPage(() => window.bimcraftDrafting.state.pts.length === 1), 'the first corner is placed');
  await mouseClick(400, 0); await wait(300);
  await page.keyboard.press('a'); await wait(200);   // the next edge is an arc
  ok(await inPage(() => window.bimcraftDrafting.state.arcEdge === true && [...document.querySelectorAll('[data-dr-arcedge]')].every((c) => c.checked)), 'A turns the arc edge on, and the tick shows it');
  await mouseClick(470, 150); await wait(200);   // a point the arc passes through
  ok(await inPage(() => !!window.bimcraftDrafting.state.via), 'the first click of an arc edge is a point it passes through (waiting for the corner)');
  await mouseClick(400, 300); await wait(200);   // where it ends
  ok(await inPage(() => window.bimcraftDrafting.state.pts.length === 3 && Math.abs(window.bimcraftDrafting.state.bulges[1] - 0.4687) < 0.03), 'the corner is placed and the edge has a bulge of about 0.47 (' + await inPage(() => (window.bimcraftDrafting.state.bulges || []).map((b) => Math.round((b || 0) * 100) / 100).join(',')) + ')');
  await page.keyboard.press('a'); await wait(150);   // straight again
  await mouseClick(0, 300); await wait(200);
  await page.keyboard.press('Enter'); await wait(700); await settled();
  const it = await inPage(() => (window.bimcraftPlan.view.scene.drafting || []).map((d) => ({ arc: !!d.arcEdge, n: d.arcEdge?.corners?.length || 0, b: d.arcEdge?.bulges || [], ring: (d.rings?.[0] || []).length })));
  ok(it.length === 1 && it[0].arc && it[0].n === 4 && it[0].b.length === 4 && Math.abs(it[0].b[1] - 0.4687) < 0.03 && it[0].ring > 8, 'Enter closes it: one hatch region, four corners, one arc edge, the ring cut into chords ' + JSON.stringify(it));
  const area = await inPage(() => { const r = window.bimcraftPlan.view.scene.drafting[0].rings[0]; return Math.abs(r.reduce((a, q, i) => a + q[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * q[1], 0) / 2); });
  ok(Math.abs(area - (400 * 300 + 15725)) < 2500, 'the region bulges: its area is the rectangle plus the arc segment (' + Math.round(area) + ' mm2)');
  // a masking region closed by an arc: the last click on the first corner while the arc edge is on
  await tool('dmask'); await wait(300);
  for (const p of [[0, 350], [400, 350], [400, 480]]) { await mouseClick(p[0], p[1]); await wait(180); }
  await page.keyboard.press('a'); await wait(150);
  await mouseClick(200, 520); await wait(180);   // a point on the closing arc
  await mouseClick(0, 350); await wait(180);     // the first corner: closes with an arc
  await wait(600); await settled();
  const both = await inPage(() => (window.bimcraftPlan.view.scene.drafting || []).map((d) => ({ mask: !!d.mask, arc: !!d.arcEdge, b: d.arcEdge?.bulges || [] })));
  ok(both.length === 2 && both.some((d) => d.mask && d.arc && d.b.some((v) => v !== 0)), 'a masking region closed by an arc through the first corner: its last edge is the arc ' + JSON.stringify(both));
  await page.keyboard.press('Escape'); await tool('select');
  // the DXF of the drafting view holds the arc edge as a true bulge
  const dxfBtn = await inPage(() => !!document.querySelector('[data-dv-dxf], [data-drafting-dxf]'));
  const cad = await inPage(async () => {
    const C = await import('/assets/apps/bimcraft/dev/plan-cad.js'), m = C.planCad(window.bimcraftPlan.view.scene, { units: 'mm', ratio: 5 }), mm = m.model || m;
    const ents = mm.blocks.flatMap((b) => b.entities), txt = new TextDecoder().decode(C.cadFile(m, 'dxf').bytes);
    return { bulged: ents.filter((e) => e.type === 'LWPOLYLINE' && e.vertices.some((v) => v.bulge)).length, dxf: /^\s*42\s*$/m.test(txt) };
  });
  ok(cad.bulged >= 1 && cad.dxf, 'the DXF / DWG model has the arc edge as a polyline bulge (group 42), not as chords ' + JSON.stringify(cad));
  const saved = await download(() => click('[data-save]'));
  ok(saved.bytes.includes('"b":['), 'Save as IFC: the corners and bulges are in the property set');
  await shot('s8-arc-edge');
}
const STOP = new Error('stop');
await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {}); await wait(2000);

try {
  if (process.argv.includes('--mw657')) { await mw657(); throw STOP; }
  if (process.argv.includes('--mw562')) { await stretch562(); throw STOP; }
  if (process.argv.includes('--mw562arc')) { await arcEdge562(); throw STOP; }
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
  const beforePieces = await inPage(() => window.bimcraftDrafting.api.items().length);
  const dbgN = async (m) => console.log('       ' + m + ': ' + await inPage(() => JSON.stringify({ n: window.bimcraftDrafting.api.items().map((d) => d.kind).join(), tool: window.bimcraftPlan.state.tool, st: document.querySelector('[data-status]').textContent.slice(0, 80) })));
  await tool('drect'); await wait(300); console.log('       drect btn: ' + await inPage(() => { const b = document.querySelector('[data-mtool="drect"]'); return JSON.stringify({ tool: window.bimcraftPlan.state.tool, dis: b.getAttribute('aria-disabled'), cls: b.className, pressed: b.getAttribute('aria-pressed'), callout: window.bimcraftPlan.state.callout, dlg: [...document.querySelectorAll('dialog[open]')].map((d) => d.className) }); }));
  await tool('select'); await wait(200);
  await under('framed', [[800, 0], [845, 90]]);
  await low(780, -40, 1100, 150);
  await under('low', [[800, 0], [845, 90], [1000, 0]]);
  await shot('dv-03c0-before');
  await probe();
  await draw('drect', [[800, 0], [845, 90]]); await dbgN('rect'); await probed('rect1c');
  await shot('dv-03c1-rect');
  await draw('dline', [[800, 0], [845, 90]]); await page.keyboard.press('Escape'); await dbgN('line1');
  await draw('dline', [[800, 90], [845, 0]]); await page.keyboard.press('Escape'); await dbgN('line2');
  await tool('select'); await wait(300);
  const kinds = () => inPage(() => window.bimcraftDrafting.api.items().map((d) => d.kind));
  const nPlain = (await kinds()).length;
  const pickMany = async (pts) => { await tool('select'); await wait(200); await mouseClick(pts[0][0], pts[0][1]); await wait(250); await page.keyboard.down('Shift'); for (const p of pts.slice(1)) { await mouseClick(p[0], p[1]); await wait(250); } await page.keyboard.up('Shift'); await wait(300); };
  await pickMany([[800, 45], [810, 20], [810, 70]]);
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
  // one Undo per step, back to where this part began (the later steps count the view's items)
  let undos = 0;
  while (undos < 30 && (await inPage(() => window.bimcraftDrafting.api.items().length + window.bimcraftDrafting.state.pieces.length)) > beforePieces) { await click('[data-undo]'); await wait(700); await settled(); undos++; }
  ok(undos === 10, 'ten steps, ten Undos: the pieces and their places are gone', String(undos));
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
  await page.reload({ waitUntil: 'load' }); await wait(2500);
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
  await page.reload({ waitUntil: 'load' }); await wait(2500);
  await mw657();
  await page.reload({ waitUntil: 'load' }); await wait(2500);
  await stretch562();
} catch (e) { if (e !== STOP) { ok(false, 'ran to the end', e.stack || e); await shot('dv-error'); } }
L.problems.splice(0, L.problems.length, ...L.problems.filter((p) => !/status of 429 .*\/api\/v1\/hardware/.test(p)));   // the test machine's own throttle
const code = L.done();
await L.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log('took ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s');
process.exit(code);
