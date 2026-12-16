#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-elevation.mjs — the ribbon's Elevation and Tile Views (0.10 BT.10, BT.11) in the real page (/lab/bimcraft, headless), in the
 * "Ribbon and project browser" (docked) layout.
 *   node tools/bimcraft-test/browser-elevation.mjs [--shots <dir>]   (as root)
 *   --mw689: only the drafting case (lines, hatch and masks in a section; trim, move, copy, delete, undo; sheet PDF, DXF; reopen):
 *   tools/gpu-remote/run.sh --session <name> --lab --with tools/bimcraft-test/bk-page.mjs -- tools/bimcraft-test/browser-elevation.mjs --mw689
 * Elevation: the View tab's button starts the tool; two clicks (where it stands, the way it looks) place an elevation marker; the plan
 * draws it; the Project Browser lists "Elevation 1" under Elevations (not Sections); its view draws the walls in front of it; it opens
 * in the elevation editor; undo / redo; a second one is "Elevation 2"; a section line drawn after is still "Section A"; the saved file
 * opened again has them. Tile Views: the plan and the 3D view side by side. Then the classic layout: the Draw tool and the command.
 */
import fs from 'node:fs';
import { openLab } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';

const MW689 = process.argv.includes('--mw689');
const L = await openLab({ tag: 'bkelev', units: 'mm', ...(MW689 ? { viewport: { width: 1600, height: 1200 }, launcher: process.argv.includes('--here') ? null : gpu } : {}) });
const { page, ok, inPage } = L;
page.on('response', (r) => { if (r.status() >= 400) console.log('  note ' + r.status() + ': ' + r.url().slice(0, 140)); });
const planClick = async (x, y) => { await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await page.waitForTimeout(250); await L.settled(); };
const tab = async (name) => { await page.click('[data-ws-tab="' + name + '"]'); await page.waitForTimeout(500); };
const ribbon = async (cmd) => { await page.click('.ws-ribbon [data-ws-command="' + cmd + '"]'); await page.waitForTimeout(600); };
const tool = () => inPage(() => window.bimcraftPlan.state.tool);
const lines = () => inPage(() => window.bimcraftRes.state.secs.map((s) => ({ guid: s.guid, id: s.id, name: s.name, kind: s.kind, a: s.a, b: s.b, look: s.look })));
const press = async (what) => { const sel = (await inPage((w) => [...document.querySelectorAll('[data-ws-command="' + w + '"]')].some((b) => b.offsetParent), what)) ? '[data-ws-command="' + what + '"]:visible' : '[data-' + what + ']'; await page.locator(sel).first().click(); await page.waitForTimeout(500); await L.settled(); };
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
/** MW.689: drafting lines, hatch and masks in a section. */
async function mw689() {
  const wait = (ms) => page.waitForTimeout(ms);
  const settle = async () => { await wait(900); await L.settled(); await wait(400); };
  // the DXF's entities as { type, layer }, from its group code pairs
  const dxfEntities = (text) => { const l = text.split(/\r?\n/).map((x) => x.trim()), out = []; let cur = null, on = false; for (let i = 0; i + 1 < l.length; i += 2) { const c = l[i], v = l[i + 1]; if (c === '2' && v === 'ENTITIES') on = true; else if (!on) continue; else if (c === '0') { if (v === 'ENDSEC') break; cur = { type: v, layer: '' }; out.push(cur); } else if (c === '8' && cur && !cur.layer) cur.layer = v; } return out; };
  const download = async (act) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), act()]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };
  const click = (sel) => inPage((s) => document.querySelector(s).click(), sel);
  await L.newBuilding({ name: 'Drafting', levels: 2, height: '3000 mm' });
  await L.tool('wall');
  await L.frame(-4000, -5000, 10000, 9000);
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) await planClick(x, y);
  await page.keyboard.press('Escape'); await wait(300);
  await inPage(async () => { const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api, lv = O.snapshotModel(A.ed()).levels[0]; A.commit(O.placeFloor({ storey: lv.guid, seed: [3000, 2000], mode: 'building' }), { label: 'Floor' }); });
  await settle();
  await L.tool('section'); await planClick(-1000, 2000); await planClick(7000, 2000);
  await page.keyboard.press('Escape'); await wait(300);
  const G = (await lines())[0]?.guid;
  ok(!!G, 'a room with a floor and section A');
  const key = 'section:' + G;
  const openView = async () => { await inPage((k) => window.bimcraftElevEdit.open(k), key); await page.waitForSelector('[data-evdr-row]:not([hidden])'); await page.locator('[data-ev-svg]').scrollIntoViewIfNeeded(); await wait(1200); };
  await openView();
  const items = () => inPage(() => window.bimcraftElevDraft.items().map((d) => ({ guid: d.guid, kind: d.arc ? 'arc' : d.kind, pts: d.lines[0].map((p) => [Math.round(p[0]), Math.round(p[1])]), pen: d.pen || null })));
  const scr = (x, y) => inPage(([x, y]) => { const p = new DOMPoint(x, -y).matrixTransform(document.querySelector('[data-ev-svg]').getScreenCTM()); return [p.x, p.y]; }, [x, y]);
  const press = async (x, y, o) => { const [px, py] = await scr(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.click(px, py, o); await wait(250); };
  const drag = async (a, b) => { const [ax, ay] = await scr(...a), [bx, by] = await scr(...b); await page.mouse.move(ax, ay, { steps: 3 }); await page.mouse.down(); await page.mouse.move(bx, by, { steps: 8 }); await page.mouse.up(); await settle(); };
  const tool = async (n) => { await page.click('[data-ev-tool="' + n + '"]'); await wait(300); await page.locator('[data-ev-svg]').scrollIntoViewIfNeeded(); };
  const undo = async () => { await click('[data-undo]'); await settle(); };
  const hint = () => inPage(() => document.querySelector('[data-ev-hint]').textContent);
  const box = await inPage(() => window.bimcraftElevEdit.state.view.bounds);
  const edges = await inPage(() => window.bimcraftElevDraft.edges());
  const xm = Math.round((box.x0 + box.x1) / 2 / 100) * 100;
  // the floor's underside: the highest level edge of the drawing below the ground level, under the middle of the view
  const under = Math.max(...edges.filter(([a, b]) => Math.abs(a[1] - b[1]) < 0.01 && a[1] < -1 && Math.min(a[0], b[0]) < xm && Math.max(a[0], b[0]) > xm).map(([a]) => a[1]));
  ok(Number.isFinite(under), 'the section draws the cut floor: its underside is at ' + under);

  await tool('dline');
  await press(xm - 700, under - 700); await press(xm - 700, 1600);
  await settle();
  await page.keyboard.press('Escape'); await wait(300);
  let I = await items();
  ok(I.length === 1 && I[0].kind === 'lines' && Math.abs(I[0].pts[0][1] - (under - 700)) <= 2, 'a line drawn through the floor', JSON.stringify(I) + ' | ' + await hint());
  await tool('dhatch');
  for (const [x, y] of [[xm + 200, 500], [xm + 1400, 500], [xm + 1400, 1500], [xm + 200, 1500]]) await press(x, y);
  await page.keyboard.press('Enter'); await settle();
  I = await items();
  ok(I.length === 2 && I[1].kind === 'hatch' && await inPage(() => !!document.querySelector('[data-evdr-kind="hatch"] .ev-dr-pat')), 'a hatch region drawn, with its pattern', JSON.stringify(I));
  await shot('1-drawn');
  const line0 = I[0].pts, hatch0 = I[1].pts;

  await tool('dtrim');
  await press(xm - 100, under);
  await press(xm - 700, 800); await settle();
  I = await items();
  ok(Math.abs(Math.min(...I[0].pts.map((p) => p[1])) - under) <= 1 && Math.max(...I[0].pts.map((p) => p[1])) === Math.max(...line0.map((p) => p[1])), 'trimmed to the floor\'s underside, the part above kept', JSON.stringify(I[0].pts) + ' | ' + await hint());
  await shot('2-trimmed');
  await undo();
  ok(JSON.stringify((await items())[0].pts) === JSON.stringify(line0), 'one Undo: the whole line again');
  await tool('dtrim'); await press(xm - 100, under); await press(xm - 700, 800); await settle();   // trimmed again, to keep

  await tool('select');
  await drag([xm + 800, 1000], [xm + 800, 1900]);
  I = await items();
  ok(I[1].pts[0][1] - hatch0[0][1] > 700, 'the hatch dragged up', JSON.stringify(I[1].pts));
  await undo();
  ok(JSON.stringify((await items())[1].pts) === JSON.stringify(hatch0), 'one Undo: the hatch is back');

  // two-point move, copy, delete, a mask, an arc, the line type
  await press(xm + 800, 1000);
  await tool('dmove'); await press(xm + 200, 500); await press(xm + 200, 2200); await settle();   // a long move: the snaps reach about 200 mm at this zoom
  ok(Math.abs((await items())[1].pts[0][1] - hatch0[0][1] - 1700) <= 5, 'Move by two points', JSON.stringify((await items())[1].pts) + ' | ' + await hint());
  await undo();
  await tool('select'); await press(xm + 800, 1000);
  await tool('dcopy'); await press(xm + 200, 500); await press(xm - 2000, 500); await settle();
  I = await items();
  ok(I.length === 3 && I[2].kind === 'hatch' && Math.abs(I[2].pts[0][0] - (xm - 2000)) <= 5, 'Copy by two points', JSON.stringify(I.map((x) => [x.kind, x.pts[0]])));
  await tool('select'); await press(xm - 1700, 1000);
  await page.keyboard.press('Delete'); await settle();
  ok((await items()).length === 2, 'Delete removes the picked copy', (await items()).length);
  await undo();
  ok((await items()).length === 3, 'one Undo brings it back');
  await undo();
  ok((await items()).length === 2, 'and another takes the copy away');
  await tool('dmask');
  for (const [x, y] of [[xm + 900, 1000], [xm + 1800, 1000], [xm + 1800, 1800]]) await press(x, y);
  await page.keyboard.press('Enter'); await settle();
  await tool('darc'); await press(xm - 1800, 1800); await press(xm - 1000, 1800); await press(xm - 1400, 2100); await settle();
  I = await items();
  ok(I.length === 4 && I[2].kind === 'mask' && I[3].kind === 'arc', 'a masking region and an arc', JSON.stringify(I.map((x) => x.kind)));
  await tool('select'); await press(xm - 700, 800);
  await page.selectOption('[data-evdr-dash]', 'dot'); await settle();
  ok((await items())[0].pen?.dash === 'dot', 'the line is dotted (its own pen)', JSON.stringify((await items())[0]));
  await shot('3-all');

  // the sheet: PDF, then the set's DXF
  await click('[data-ev-close]'); await wait(800);
  await inPage(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
  await click('[data-pb-newsheet]');
  await page.waitForSelector('[data-sh-dialog]');
  await click('[data-sh-add="' + key + '"]'); await wait(1500);
  const svg = await inPage(() => { const s = document.querySelector('[data-sh-dialog] svg'); return { dot: !!s?.querySelector('[stroke-dasharray]'), n: s?.querySelectorAll('path, line, polyline, polygon').length || 0 }; });
  ok(svg.dot && svg.n > 20, 'the sheet shows the section with its drafting', JSON.stringify(svg));
  await shot('4-sheet');
  const pdf = await download(() => page.click('[data-sh-pdf]'));
  const text = pdf.bytes.toString('latin1');
  ok(/\[1\.4\d* 2\.5\d*\] 0 d/.test(text), 'the sheet\'s PDF draws the dotted drafting line: ' + pdf.name, [...new Set(text.match(/\[[\d. ]+\] 0 d/g))].join(' '));
  await inPage(() => document.querySelector('dialog[open]')?.close()); await wait(500);
  await inPage(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('[data-res-sheets-dlg][open]'); await page.waitForSelector('[data-res-shlist] [data-sheet]', { timeout: 120000 });
  await page.click('[data-res-shcad]');
  await page.waitForSelector('dialog[data-cad-dlg][open]');
  await page.selectOption('[data-cad-format]', 'dxf');
  const dxf = await download(() => page.click('[data-cad-save]'));
  const ents = dxfEntities(dxf.bytes.toString('latin1'));
  const onL = (l) => ents.filter((e) => e.layer === l).map((e) => e.type);
  ok(onL('A-DETL').length >= 2 && onL('A-DETL').some((t) => /^arc$/i.test(t)) && onL('A-DETL-PATT').length > 3 && onL('A-DETL-MASK').length >= 1, 'the DXF holds the line, arc, hatch and mask: ' + dxf.name, 'A-DETL ' + onL('A-DETL').join() + ' PATT ' + onL('A-DETL-PATT').length + ' MASK ' + onL('A-DETL-MASK').length);
  await inPage(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); });

  // saved, opened again
  const bytes = await inPage(() => Array.from(window.bimcraftRes.api.ed().save()));
  page.once('dialog', (d) => d.accept().catch(() => {}));
  await page.setInputFiles('input[type="file"][data-file-input], input[type="file"]', { name: 'drafting.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  await L.waitStatus(/^Opened /, 120000).catch(() => {});
  await wait(1500);
  await inPage(() => { const t = document.querySelector('[data-model-toggle]'); if (t.getAttribute('aria-pressed') !== 'true') t.click(); }); await settle();
  await openView();
  I = await items();
  ok(I.length === 4 && I.map((x) => x.kind).join() === 'lines,hatch,mask,arc' && I[0].pen?.dash === 'dot' && Math.abs(Math.min(...I[0].pts.map((p) => p[1])) - under) <= 1, 'saved and opened again: line (trimmed, dotted), hatch, mask and arc are in the section', JSON.stringify(I.map((x) => [x.kind, x.pen])));
  await shot('5-reopened');
  // a floor plan shows none of it
  await click('[data-ev-close]'); await wait(800);
  ok(await inPage(() => !(window.bimcraftPlan.view.scene.drafting || []).length), 'the floor plan shows none of the section\'s drafting');
}
const shot = (n) => L.shot('mw689-' + n);

let code = 1;
try {
  if (MW689) { await mw689(); code = L.done(); await L.close(); process.exit(code); }
  await L.newBuilding({ name: 'Elevation', levels: 2, height: '3000 mm' });
  // a 6 x 4 m room
  await L.tool('wall');
  await L.frame(-4000, -5000, 10000, 9000);
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) await planClick(x, y);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok((await L.walls()).length === 4, 'four walls drawn', (await L.walls()).length);

  await inPage(() => window.ccShellWorkspace.set('docked')); await page.waitForTimeout(2000);
  ok(await inPage(() => document.querySelector('main')?.dataset.wsLayout === 'docked'), 'the "Ribbon and project browser" layout is on');
  await tab('view');
  const st = await inPage(() => ['elevation', 'tile'].map((k) => { const b = document.querySelector('.ws-ribbon [data-ws-command="' + k + '"]'); return k + ':' + (b ? b.getAttribute('aria-disabled') + ':' + b.classList.contains('ws-notbuilt') : 'missing'); }));
  ok(st.every((s) => /:false:false$/.test(s)), 'View tab: Elevation and Tile Views are enabled, not marked "not built"', st.join(' '));

  // ---------------------------------------------------------------- Elevation
  console.log('== Elevation');
  await ribbon('elevation');
  ok(await tool() === 'elevation', 'the ribbon\'s Elevation starts the tool (no "Not built" box)', await tool());
  ok(!(await page.$('dialog[open]')), 'no dialog is open');
  await L.frame(-4000, -5000, 10000, 9000);
  await planClick(3000, -3000); await planClick(3000, 0);   // south of the room, looking north
  let S = await lines();
  ok(S.length === 1 && S[0].kind === 'elevation' && S[0].name === '1', 'two clicks: one elevation marker, named 1', JSON.stringify(S));
  const G = S[0]?.guid;
  const dirOk = await inPage(async (g) => { const m = await import('/assets/apps/bimcraft/dev/res-sheets.js'); const s = window.bimcraftRes.state.secs.find((x) => x.guid === g); const e = m.elevationMarkerOf(s); return [e.at, e.dir, m.sectionTitle(s)]; }, G);
  ok(near(dirOk[0][0], 3000) && near(dirOk[0][1], -3000) && near(dirOk[1][0], 0, 1e-6) && near(dirOk[1][1], 1, 1e-6) && dirOk[2] === 'Elevation 1', 'it stands at 3000, -3000 and looks north; it is called "Elevation 1"', JSON.stringify(dirOk));
  const sym = await inPage(() => { const pv = window.bimcraftPlan.view, kb = window.bimcraftRes.api.kb(), s = window.bimcraftRes.state.secs[0]; const y = pv.scene.symbols.find((x) => x.key === kb + s.id), r = pv.scene.rooms.find((x) => x.key === kb + s.id); return y ? { lines: y.lines.length, label: r?.label } : null; });
  ok(sym && sym.lines === 26 && sym.label?.[0] === '1', 'the plan draws the marker: a circle, a pointer and its number', JSON.stringify(sym));
  await L.shot('1-marker');
  // the Project Browser
  const pb = await inPage((g) => { const row = document.querySelector('[data-pb-section="' + g + '"]'); const inGroup = (n) => { let p = n; while (p && !(p.matches?.('details, section, li') && /Elevations|Sections/.test(p.querySelector('summary, h3, h4, .bc-pb-head')?.textContent || ''))) p = p.parentElement; return p ? (p.querySelector('summary, h3, h4, .bc-pb-head')?.textContent || '').trim() : ''; }; return row ? { text: row.textContent.trim(), marker: row.getAttribute('data-pb-elevmarker'), group: inGroup(row), sideGroup: inGroup(document.querySelector('[data-pb-elev="north"]')) } : null; }, G);
  ok(pb && /Elevation 1/.test(pb.text) && pb.marker === '1' && pb.group === pb.sideGroup && /Elevations/.test(pb.group), 'the Project Browser lists "Elevation 1" under Elevations, with the four sides', JSON.stringify(pb));
  // its view: the sheets' input
  const view = await inPage((g) => { const inp = window.bimcraftRes.api.host && window.bimcraftViews.api ? null : null; const i = window.bimcraftRes.state && window.bimcraftPlan ? window.bimcraftRes.api.ask?.('sheetInput') : null; const v = (i?.sections || []).find((x) => x.ref === g); return v ? { title: v.title, bounds: v.view.bounds, lines: (v.view.lines || v.view.visible || []).length, keys: Object.keys(v.view) } : null; }, G);
  ok(view && view.title === 'Elevation 1' && view.bounds, 'the sheets have its view, titled "Elevation 1", with something drawn in it', JSON.stringify(view)?.slice(0, 300));
  // the elevation editor
  await inPage((g) => document.querySelector('[data-pb-section="' + g + '"]').click(), G);   // the row's own button (its group may be folded)
  await page.waitForSelector('[data-ev-dialog][open]');
  await page.waitForSelector('[data-ev-wall]', { state: 'attached' });
  const ev = await inPage(() => ({ walls: document.querySelectorAll('[data-ev-wall]').length, levels: document.querySelectorAll('[data-ev-level]').length, title: document.querySelector('[data-ev-dialog] h2, [data-ev-dialog] [data-ev-title]')?.textContent || '' }));
  ok(ev.walls >= 2 && ev.levels === 2, 'it opens in the elevation editor: the walls that face it (south and north) and both levels', JSON.stringify(ev));
  ok(/Elevation 1/.test(ev.title), 'the editor names it "Elevation 1"', ev.title);
  await L.shot('2-editor');
  await inPage(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(300);
  // undo / redo
  await press('undo');
  ok((await lines()).length === 0, 'Undo takes the marker away');
  await press('redo');
  S = await lines();
  ok(S.length === 1 && S[0].guid === G, 'Redo brings it back');
  // a second one, then a section line
  await tab('view'); await ribbon('elevation');
  await planClick(9000, 2000); await planClick(6000, 2000);   // east of the room, looking west
  S = await lines();
  ok(S.length === 2 && S.filter((x) => x.kind === 'elevation').map((x) => x.name).sort().join() === '1,2', 'a second one is "2"', JSON.stringify(S.map((x) => [x.kind, x.name])));
  await ribbon('section');
  await planClick(-1000, 2000); await planClick(7000, 2000);
  S = await lines();
  ok(S.length === 3 && S.find((x) => x.kind === 'section')?.name === 'A', 'a section line drawn after is still "Section A"', JSON.stringify(S.map((x) => [x.kind, x.name])));
  const groups = await inPage(() => ({ elevs: document.querySelectorAll('[data-pb-elevmarker]').length, secs: [...document.querySelectorAll('[data-pb-section]')].filter((r) => !r.hasAttribute('data-pb-elevmarker')).length }));
  ok(groups.elevs === 2 && groups.secs === 1, 'Project Browser: two placed elevations, one section', JSON.stringify(groups));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);

  // ---------------------------------------------------------------- Tile Views
  console.log('== Tile Views');
  await tab('view'); await ribbon('tile');
  await page.waitForTimeout(800);
  const tile = await inPage(() => { const st = document.querySelector('.bc-stage'), plan = document.querySelector('[data-plan-wrap]'), c3 = document.querySelector('[data-canvas-wrap]'); const vis = (n) => { if (!n) return null; const r = n.getBoundingClientRect(), cs = getComputedStyle(n); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), shown: cs.visibility !== 'hidden' && cs.display !== 'none' }; }; return { split: st.classList.contains('is-plan-split'), layout: window.bimcraftPlan.state.layout, plan: vis(plan), three: vis(c3) }; });
  ok(tile.split && tile.layout === 'split' && tile.plan?.shown && tile.three?.shown && tile.plan.w > 200 && tile.three.w > 200 && tile.plan.h > 200 && tile.three.h > 200, 'Tile Views: the plan and the 3D view are both on screen', JSON.stringify(tile));
  ok(tile.three.x >= tile.plan.x + tile.plan.w - 2 && Math.abs(tile.plan.w - tile.three.w) <= 4, 'side by side, half each: the 3D view starts where the plan ends (neither covers the other)', JSON.stringify(tile));
  const div = await inPage(() => { const s = document.querySelector('[data-model-splitter]'), r = s.getBoundingClientRect(), p = document.querySelector('[data-plan-wrap]').getBoundingClientRect(); return { hidden: s.hidden || getComputedStyle(s).display === 'none', mid: Math.round(r.left + r.width / 2), edge: Math.round(p.right) }; });
  ok(!div.hidden && Math.abs(div.mid - div.edge) <= 2, 'the divider is between them', JSON.stringify(div));
  // a view tab goes back to one view
  await inPage(() => [...document.querySelectorAll('[data-ws-drawing]')].find((x) => /Level 1/.test(x.textContent))?.click()); await page.waitForTimeout(1000);
  const one = await inPage(() => ({ layout: window.bimcraftPlan.state.layout, w: Math.round(document.querySelector('[data-plan-wrap]').getBoundingClientRect().width), stage: Math.round(document.querySelector('.bc-stage').getBoundingClientRect().width), div: document.querySelector('[data-model-splitter]').hidden }));
  ok(one.layout === 'plan' && Math.abs(one.w - one.stage) <= 2 && one.div, 'a click on the Level 1 tab: the plan alone again, full width, no divider', JSON.stringify(one));
  await tab('view'); await ribbon('tile'); await page.waitForTimeout(600);
  ok(!(await page.$('dialog[open]')), 'no "Not built" box');
  await L.shot('3-tile');

  // ---------------------------------------------------------------- saved and opened again; the classic layout
  console.log('== Saved and opened again');
  const bytes = await inPage(() => Array.from(window.bimcraftRes.api.ed().save()));
  const text = Buffer.from(bytes).toString('latin1');
  ok(/'Elevation marker'/.test(text) && /'Section line'/.test(text) && /'Kind'/.test(text), 'the saved IFC holds the elevation markers (ObjectType "Elevation marker", Kind) and the section line');
  await inPage(() => window.ccShellWorkspace.set('standard')); await page.waitForTimeout(1500);
  page.once('dialog', (d) => d.accept().catch(() => {}));
  await page.setInputFiles('input[type="file"][data-file-input], input[type="file"]', { name: 'elevation.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => /elevation\.ifc/.test(document.title + ' ' + (document.querySelector('[data-status]')?.textContent || '')), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await inPage(() => { const t = document.querySelector('[data-model-toggle]'); if (t.getAttribute('aria-pressed') !== 'true') t.click(); }); await page.waitForTimeout(1200); await L.settled();
  S = await lines();
  ok(S.length === 3 && S.filter((x) => x.kind === 'elevation').map((x) => x.name).sort().join() === '1,2' && S.some((x) => x.guid === G), 'opened again: Elevation 1 and 2 and Section A', JSON.stringify(S.map((x) => [x.kind, x.name])));
  console.log('== Classic layout');
  await L.tool('elevation');
  ok(await tool() === 'elevation', 'classic layout: Build has an Elevation tool');
  const hint = await inPage(() => document.querySelector('[data-model-hint]')?.textContent || '');
  ok(/where the elevation stands/.test(hint), 'its hint says what to click', hint);
  await page.keyboard.press('Escape');
  const cmd = await inPage(() => { const c = window.ccInput?.commands; const list = Array.isArray(c) ? c : c ? [...(c.values?.() || Object.values(c))] : []; const x = list.find((k) => k.id === 'build.elevation'); return x ? (x.label || x.id) : null; });
  ok(!!cmd, 'the Elevation command is in the command list for the menu styles', String(cmd));
  // ---------------------------------------------------------------- MW.276: click a figure in an elevation and type
  console.log('== Click-and-type figures');
  await inPage(() => { localStorage.removeItem('bimcraft.tdim'); document.querySelector('[data-model-layout="plan"]').click(); }); await page.waitForTimeout(800); await L.settled();
  await L.tool('window'); await L.frame(-4000, -5000, 10000, 9000); await planClick(2500, 0); await L.tool('select');
  const opening = () => inPage(() => window.bimcraftPlan.state.data.openings[0]);
  await inPage(() => window.bimcraftElevEdit.open('elevation:south')); await page.waitForTimeout(700);
  await page.locator('[data-ev-opening]').first().scrollIntoViewIfNeeded();
  await page.locator('[data-ev-opening]').first().click(); await page.waitForTimeout(700);
  const figs = () => inPage(() => window.bimcraftTempDimViews.list('elev'));
  let F = await figs();
  ok(['sill', 'head', 'width', 'height', 'fromstart', 'fromend'].every((k) => F.some((d) => d.id === k)), 'click the window: sill, head, width, height and both wall ends', JSON.stringify(F.map((d) => d.id)));
  const sill = (await opening()).sill, at = F.find((d) => d.id === 'sill');
  await page.mouse.click(at.x, at.y); await page.waitForTimeout(300);
  await page.keyboard.type('1050'); await page.keyboard.press('Enter'); await page.waitForTimeout(900); await L.settled();
  ok((await opening()).sill === 1050, 'typed 1050: the window\'s sill is at 1050', String((await opening()).sill));
  await inPage(() => document.querySelector('[data-undo]').click()); await page.waitForTimeout(900); await L.settled();
  ok((await opening()).sill === sill, 'one Undo restores it', String((await opening()).sill));
  await inPage(() => window.bimcraftElevEdit.close());
  code = L.done();
} catch (e) { console.error(e); code = 1; }
await L.close();
process.exit(code);
