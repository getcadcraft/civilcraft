#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-curtain-materials.mjs: MW.1027 on /lab/bimcraft (the dev build): a curtain system's mullion, frame and pane materials, set in
 * Properties with the real lists, kept when the grid or height changes, one undo step each, two systems together, saved and reopened.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1027 --lab --timeout 600 -- tools/bimcraft-test/browser-curtain-materials.mjs --shots tmp/mw1027
 * The materials Steel, Timber and Clear (fill none = see-through) are put in the project's library through the model's own commit.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as gpu from '../gpu-remote/browser.mjs';
import { openLab, M } from './bk-page.mjs';

const L = await openLab({ tag: 'bimcurtmat', units: 'mm', launcher: gpu.remote ? gpu : null });
const { page, ok, inPage } = L;
const near = (a, b, t = 0.5) => Math.abs(a - b) <= t;
const list = () => inPage(() => { window.bimcraftCurtain.api.read(); return window.bimcraftCurtain.api.list().map((c) => ({ guid: c.guid, id: c.id, m: c.materials, members: c.members.length, plates: c.plates.length, w: c.totals.uMax - c.totals.uMin, h: c.totals.vMax - c.totals.vMin })); });
/** Each piece of each system: its material in the file, its kind (border or inner) from the layout, its volume (m3), and the panes' materials. */
const pieces = (guidIdx = 0) => page.evaluate(async ([MM, gi]) => {
  const { ids, val } = await import(MM + 'ifc-util.js'), { ModelWriter } = await import(MM + 'model-write.js'), LY = await import(MM + 'curtain/layout.js'), CW = await import(MM + 'model-curtain.js');
  const ed = window.bimcraftRes.api.ed(), api = ed.api, mid = ed.mid, w = new ModelWriter(ed.W, api, mid), matOf = new Map();
  for (const rid of ids(api, mid, 'IFCRELASSOCIATESMATERIAL')) { const r = api.GetLine(mid, rid, false), n = val(api.GetLine(mid, r.RelatingMaterial.value, false).Name); for (const h of r.RelatedObjects) matOf.set(h.value, n); }
  const c = CW.readCurtains(w)[gi], Ly = LY.layoutCurtain(c);
  const vol = (id) => { const d = w.defNamed(id, 'Qto_MemberBaseQuantities'); for (const h of d?.line.Quantities || []) { const q = api.GetLine(mid, h.value, false); if (val(q.Name) === 'NetVolume') return Number(val(q.VolumeValue)); } return NaN; };
  return { members: c.members.map((id, i) => ({ mat: matOf.get(id), kind: Ly.mullions[i]?.kind, vol: vol(id) })), panes: c.plates.map((id) => matOf.get(id)), settings: c.materials };
}, [M(''), guidIdx]);
const bytes = () => page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
const styleShade = async (name) => { const t = Buffer.from(await bytes()).toString('latin1'); const m = t.match(new RegExp("IFCSURFACESTYLE\\('" + name.replace(/[()]/g, '\\$&') + "',[^\\n]*?\\(#(\\d+)\\)\\)")); if (!m) return null; const s = t.match(new RegExp('#' + m[1] + '=IFCSURFACESTYLESHADING\\(#(\\d+),([^)]*)\\)')); const col = s && t.match(new RegExp('#' + s[1] + '=IFCCOLOURRGB\\(\\$?,?([^)]*)\\)')); return s ? { transparency: Number(s[2]), color: col && col[1] } : { raw: m[0] }; };
const pick = async (idx = 0) => { await inPage((i) => { const c = window.bimcraftCurtain.api.list()[i], kb = window.bimcraftRes.api.kb(); window.bimcraftVis.pick([kb + c.id]); }, idx); await page.waitForSelector('[data-mp-cwmat-mullion]', { timeout: 20000 }); await page.waitForTimeout(300); };
const pickBoth = async () => { await inPage(() => { const kb = window.bimcraftRes.api.kb(); window.bimcraftVis.pick(window.bimcraftCurtain.api.list().map((c) => kb + c.id)); }); await page.waitForSelector('[data-mp-cwmat-mullion]', { timeout: 20000 }); await page.waitForTimeout(300); };
const setList = async (k, v) => { if (!(await page.$('[data-mp-cwmat-' + k + ']'))) await pick(); await page.evaluate(([k, v]) => { const s = document.querySelector('[data-mp-cwmat-' + k + ']'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]); await page.waitForTimeout(500); await L.settled(); };
const listOf = (k) => page.evaluate((k) => [...document.querySelectorAll('[data-mp-cwmat-' + k + '] option')].map((o) => o.textContent), k);
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(500); await L.settled(); };
const redo = async () => { await page.click('[data-act="redo"]'); await page.waitForTimeout(500); await L.settled(); };
try {
  await L.newBuilding({ name: 'Curtain materials', levels: 2, height: '3000' });
  await L.frame(-1500, -3000, 9500, 8000);
  await L.tool('curtain');
  await inPage(() => { window.bimcraftPlan.move([0, 0]); window.bimcraftPlan.click([0, 0]); window.bimcraftPlan.move([6000, 0]); window.bimcraftPlan.click([6000, 0]); });
  await page.waitForTimeout(500); await L.settled();
  let C = await list();
  ok(C.length === 1 && near(C[0].w, 6000) && near(C[0].h, 3000) && C[0].plates === 4 && C[0].members === 7, 'a system 6 m by 3 m, a line every 1.5 m, border on: 4 panes, 7 mullion pieces', JSON.stringify(C[0]));
  // the project's materials (a person adds them in the materials editor; here through the model's commit)
  await inPage(async (MM) => {
    const PM = await import(MM + 'project-materials.js'), OPS = await import(MM + 'model-ops.js');
    const mk = (id, name, color, fill) => ({ ...PM.STARTER_MATERIALS[0], id, name, legacyName: name, color, fill: fill || 'solid' });
    window.bimcraftRes.api.commit(OPS.op((w) => { for (const m of [mk('material-steel', 'Steel', '#336699'), mk('material-timber', 'Timber', '#aa7733'), mk('material-clear', 'Clear', '#ccddee', 'none')]) PM.saveMaterial(w, m); return { ids: [] }; }), { label: 'Materials', verb: 'Changed' });
  }, M(''));
  await page.waitForTimeout(600); await L.settled();
  console.log('== 1 defaults');
  await pick();
  ok(await page.evaluate(() => !!document.querySelector('[data-mp-cwmat-mullion]') && !!document.querySelector('[data-mp-cwmat-frame]') && !!document.querySelector('[data-mp-cwmat-panel]')), 'Properties lists Mullion material, Frame material and Pane material');
  const lm = await listOf('mullion'), lf = await listOf('frame'), lp = await listOf('panel');
  ok(lm[0] === 'Aluminum (default)' && lf[0] === 'Same as mullions' && lp[0] === 'Glass (default)' && lm.includes('Steel') && lm.includes('Timber'), 'first choices are the defaults; the project\'s Steel and Timber follow', JSON.stringify([lm, lf, lp]));
  let P0 = await pieces();
  ok(P0.members.every((m) => m.mat === 'Aluminum') && P0.panes.every((m) => m === 'Glass') && !P0.settings.mullion && !P0.settings.frame && !P0.settings.panel, 'defaults: aluminum mullions, glass panes');
  const txt0 = Buffer.from(await bytes()).toString('latin1');
  ok(!/MullionMaterial|FrameMaterial|PanelMaterial/.test(txt0), 'the file carries none of the three settings before a change');
  await L.shot('mat-1-default');
  console.log('== 2 Mullion material Steel');
  await setList('mullion', 'Steel');
  P0 = await pieces();
  ok(P0.members.every((m) => m.mat === 'Steel') && P0.panes.every((m) => m === 'Glass'), 'Steel: every mullion piece Steel; panes unchanged', JSON.stringify(P0.members.map((m) => m.mat)));
  const st = await styleShade('Steel \\(CadCraft curtain system\\)'.replace(/\\/g, ''));
  ok(st && st.transparency === 0 && /0\.2/.test(st.color || '') && /0\.6/.test(st.color || ''), 'the Steel style carries the project color (#336699)', JSON.stringify(st));
  console.log('== 3 Frame material Timber');
  await setList('frame', 'Timber');
  P0 = await pieces();
  const bi = P0.members.filter((m) => m.kind === 'border'), ii = P0.members.filter((m) => m.kind !== 'border');
  ok(bi.length === 4 && ii.length === 3 && bi.every((m) => m.mat === 'Timber') && ii.every((m) => m.mat === 'Steel'), 'Timber: the 4 border pieces Timber, the 3 inner mullions Steel', JSON.stringify(P0.members));
  await L.shot('mat-2-steel-timber');
  console.log('== 4 pane material');
  await setList('panel', 'Timber');
  const solid = await styleShade('Timber (CadCraft curtain system)');
  P0 = await pieces();
  ok(P0.panes.every((m) => m === 'Timber') && solid && solid.transparency === 0, 'a solid pane material: panes Timber, style without transparency', JSON.stringify(solid));
  await L.shot('mat-3-solid-panes');
  await setList('panel', 'Clear');
  const clear = await styleShade('Clear (CadCraft curtain system)');
  ok(clear && clear.transparency > 0, 'a material with fill none: panes see-through', JSON.stringify(clear));
  await setList('panel', '');
  P0 = await pieces();
  ok(P0.panes.every((m) => m === 'Glass'), 'back to the default: glass again');
  console.log('== 5 the settings stay');
  await inPage(async (MM) => { const CW = await import(MM + 'model-curtain.js'), c = window.bimcraftCurtain.api.list()[0]; window.bimcraftRes.api.commit(CW.gridChange(c.guid, { dir: 'u', move: [0, 1000] }), { label: 'Grid', verb: 'Changed' }); }, M(''));
  await page.waitForTimeout(500); await L.settled();
  P0 = await pieces();
  ok(P0.members.filter((m) => m.kind === 'border').every((m) => m.mat === 'Timber') && P0.members.filter((m) => m.kind !== 'border').every((m) => m.mat === 'Steel'), 'a grid line moved: the materials stay');
  await pick();
  await page.evaluate(() => { const i = document.querySelector('[data-mp-cwheight]'); i.value = '2500'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(500); await L.settled();
  P0 = await pieces(); C = await list();
  ok(near(C[0].h, 2500) && P0.members.filter((m) => m.kind === 'border').every((m) => m.mat === 'Timber') && P0.members.filter((m) => m.kind !== 'border').every((m) => m.mat === 'Steel'), 'the height changed to 2500: the materials stay', JSON.stringify(C[0]));
  await pick();
  await page.evaluate(() => { const c = document.querySelector('[data-mp-cwlinem="u0"]'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(500); await L.settled();
  await pick();
  await page.evaluate(() => { const c = document.querySelector('[data-mp-cwlinem="u0"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(500); await L.settled();
  P0 = await pieces();
  ok(P0.members.filter((m) => m.kind === 'border').every((m) => m.mat === 'Timber') && P0.members.filter((m) => m.kind !== 'border').every((m) => m.mat === 'Steel'), 'a line\'s mullions off and on: the materials stay');
  console.log('== 7 takeoff by material');
  const sums = {}; for (const m of P0.members) sums[m.mat] = (sums[m.mat] || 0) + m.vol;
  const tot = P0.members.reduce((t, m) => t + m.vol, 0);
  console.log('  note volumes by material (m3): ' + JSON.stringify(sums) + ', all mullions ' + tot);
  ok(near(((sums.Steel || 0) + (sums.Timber || 0)) / tot, 1, 1e-9) && sums.Steel > 0 && sums.Timber > 0, 'mullion volume is under Steel and Timber and the two sums equal the system\'s mullion volume', JSON.stringify(sums));
  console.log('== 8 undo, redo, two systems');
  await undo();
  P0 = await pieces();
  ok(P0.members.every((m) => m.mat === 'Timber' || m.mat === 'Steel'), 'Undo (the mullions on again): still the chosen materials');
  await redo();
  await pick(); await setList('mullion', 'Timber');
  P0 = await pieces();
  ok(P0.members.every((m) => m.mat === 'Timber'), 'mullion material Timber, frame Timber: all Timber');
  await undo();
  P0 = await pieces();
  ok(P0.members.filter((m) => m.kind !== 'border').every((m) => m.mat === 'Steel'), 'one Undo takes that one change back: inner mullions Steel again');
  await redo();
  // a second system, then both picked
  await L.tool('curtain');
  await inPage(() => { window.bimcraftPlan.move([0, 4000]); window.bimcraftPlan.click([0, 4000]); window.bimcraftPlan.move([4500, 4000]); window.bimcraftPlan.click([4500, 4000]); });
  await page.waitForTimeout(500); await L.settled();
  C = await list();
  ok(C.length === 2, 'a second system drawn');
  await inPage(() => window.bimcraftPlan.tool?.('select'));
  const nSteps = (await L.changes()).length;
  await pickBoth();
  await setList('panel', 'Clear');
  C = await list();
  ok(C.every((c) => c.m.panel === 'Clear') && (await L.changes()).length === nSteps + 1, 'two systems picked: Pane material Clear on both in one step', JSON.stringify(C.map((c) => c.m)));
  await undo();
  C = await list();
  ok(C.every((c) => !c.m.panel), 'one Undo takes it off both');
  await redo();
  console.log('== 9 save and reopen, copy');
  const saved = path.join(os.tmpdir(), 'bim-curtmat-' + process.pid + '.ifc');
  fs.writeFileSync(saved, Buffer.from(await bytes()));
  const before = (await list()).map((c) => JSON.stringify(c.m)).sort();
  await page.reload({ waitUntil: 'load' });
  await page.setInputFiles('[data-file]', saved);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftCurtain?.api.list().length === 2, null, { timeout: 120000 });
  await L.settled();
  const after = (await list()).map((c) => JSON.stringify(c.m)).sort();
  ok(JSON.stringify(after) === JSON.stringify(before) && after.some((x) => /Clear/.test(x)) && after.some((x) => /Timber/.test(x)), 'reopened: the settings are back', after.join(' '));
  const copy = await inPage(async (MM) => { const CW = await import(MM + 'model-curtain.js'), OPS = await import(MM + 'model-ops.js'), c = window.bimcraftCurtain.api.list()[0]; window.bimcraftRes.api.commit(OPS.op((w) => { CW.copyCurtainIn(w, CW.readCurtains(w).find((x) => x.guid === c.guid), w.guid()); return { ids: [] }; }), { label: 'Copy', verb: 'Copied' }); return JSON.stringify(c.materials); }, M(''));
  await page.waitForTimeout(500); await L.settled();
  C = await list();
  ok(C.length === 3 && C.filter((c) => JSON.stringify(c.m) === copy).length >= 2, 'a copy of the system carries its materials', JSON.stringify(C.map((c) => c.m)));
  await L.shot('mat-4-reopened');
} catch (e) { ok(false, 'the run: ' + e.message); try { await L.shot('mat-error'); } catch (x) { /* none */ } }
const code = L.done();
await L.close();
process.exit(code);
