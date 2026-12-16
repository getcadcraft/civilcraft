#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw495-cut-priority.mjs — MW.495 in the lab, headless: cut priority in a section.
 *   node tools/bimcraft-test/browser-mw495-cut-priority.mjs [--shots <dir>]      (run as root: Playwright Chromium + a minted session)
 * A wall that runs past the edge of a floor, cut by a section. 1 the floor is whole and the wall stops at it; 2 the wall given a higher
 * priority in the file is whole and the floor stops at it; 3 equal priorities draw both whole as before; 4 "use cut priority" off in the
 * section's settings draws as before, and the setting is kept in the file; the Properties row is there and writes the value.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' - ' + JSON.stringify(d).slice(0, 400) : '')); } };
const { launch, labCookie } = await import('../gpu-remote/browser.mjs');
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of (429|404)|\/api\/(library\/connect|v1\/hardware)/.test(m.text() + (m.location()?.url || ''))) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const M = '/assets/apps/bimcraft/dev/';
// area of the cut faces by class, from the section the drawing set draws
const areas = () => page.evaluate(() => {
  const v = window.bimcraftRes.api.ask('sheetInput').sections[0].view;
  const A = (loops) => loops.reduce((s, p) => s + Math.abs(p.reduce((q, a, i) => { const b = p[(i + 1) % p.length]; return q + a[0] * b[1] - a[1] * b[0]; }, 0) / 2), 0);
  const out = {};
  for (const c of v.cuts) out[c.cls] = { area: Math.round(A(c.loops)), loops: c.loops.length };
  return out;
});
try {
  await ctx.addCookies(labCookie());
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'CutPri'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForFunction(() => /^New building CutPri/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.waitForFunction(() => window.bimcraftPicture?.ext, null, { timeout: 90000 });
  await page.evaluate(async (m) => {
    const OPS = await import((m + 'model-ops.js')), MW = await import((m + 'model-walls.js')), MF = await import((m + 'model-floors.js'));
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: MW.typeAt('int-2x4', 150), height: 3000 }), { label: 'Walls', verb: 'Drew' });
    A.commit(MF.placeDrawnFloor({ storey: lv[0].guid, points: [[-1000, -3000], [3000, -3000], [3000, 0], [-1000, 0]], kind: 'concrete', use: 'floor', offset: 1500 }), { label: 'Floor', verb: 'Drew' });
  }, M);
  await settled();
  await page.evaluate(async (m) => {
    const RS = await import((m + 'res-sheets.js')), A = window.bimcraftRes.api, lv = window.bimcraftPlan.state.data.levels[0];
    A.commit(RS.placeSectionLine({ level: lv.guid, a: [1000, -1500], b: [1000, 1500], name: 'P' }), { label: 'Section', verb: 'Placed' });
  }, M);
  await settled();
  const wallArea = 150 * 3000;

  console.log('== 1. Start values: the floor (structural, 700) is whole, the wall (600) stops at it');
  const a1 = await areas();
  console.log('   ', JSON.stringify(a1));
  ok(a1.IfcSlab && a1.IfcWall, 'the section cuts a floor and a wall', a1);
  ok(a1.IfcWall && a1.IfcWall.area < wallArea - 1000, 'the wall has lost the part inside the floor', a1.IfcWall);
  ok(a1.IfcWall && a1.IfcWall.loops >= 2, 'the wall is drawn above and below the floor (' + a1.IfcWall?.loops + ' pieces)');
  const floorWhole = a1.IfcSlab.area;

  console.log('== Properties row');
  const wallId = await page.evaluate(async (m) => { const MW = await import((m + 'model-walls.js')), { ModelWriter } = await import((m + 'model-write.js')); const ed = window.bimcraftPicture.ext.ed(); return MW.readWalls(new ModelWriter(ed.W, ed.api, ed.mid))[0].id; }, M);
  const blockOk = await page.evaluate(async ([m, id]) => {
    const { cutPriorityBlock } = await import((m + 'cut-priority-ui.js')), ed = window.bimcraftPicture.ext.ed();
    const n = cutPriorityBlock({ editor: () => ed, id, cls: 'IfcWall', afterEdit: () => {}, status: () => {} });
    document.body.append(n);
    const input = n.querySelector('[data-cutpri]');
    const placeholder = input.placeholder; input.value = '900'; input.dispatchEvent(new Event('change'));
    return { placeholder, cats: n.querySelectorAll('[data-cutpri-cat]').length };
  }, [M, wallId]).catch((e) => ({ err: e.message }));
  ok(blockOk.placeholder === '600' && blockOk.cats === 8, 'the Cut priority row shows the start value 600 and the 8-category table', blockOk);
  await settled();

  console.log('== 2. The wall has 900: the wall is whole, the floor stops at it');
  const a2 = await areas();
  console.log('   ', JSON.stringify(a2));
  ok(a2.IfcWall && Math.abs(a2.IfcWall.area - wallArea) < 5, 'the wall is whole', a2.IfcWall);
  ok(a2.IfcSlab && a2.IfcSlab.area < floorWhole - 1000, 'the floor has lost the part inside the wall', a2.IfcSlab);

  console.log('== 3. Equal priorities (both 700): both whole as before');
  await page.evaluate(async ([m, id]) => { const CP = await import((m + 'cut-priority.js')); window.bimcraftPicture.ext.commit(CP.setCutPriorityOp([id], 700), { label: 'Cut priority', verb: 'Set' }); }, [M, wallId]);
  await settled();
  const a3 = await areas();
  ok(a3.IfcWall && Math.abs(a3.IfcWall.area - wallArea) < 5 && Math.abs(a3.IfcSlab.area - floorWhole) < 5, 'both faces whole (overlap drawn twice, as before)', a3);

  console.log('== 4. "Use cut priority" off in the section settings: as before; kept in the file form');
  await page.evaluate(async ([m, id]) => { const CP = await import((m + 'cut-priority.js')); window.bimcraftPicture.ext.commit(CP.setCutPriorityOp([id], null), { label: 'Cut priority', verb: 'Set' }); }, [M, wallId]);
  await settled();
  await page.evaluate(async (m) => { const PV = await import((m + 'projected-views.js')), sl = window.bimcraftRes.state.secs[0]; window.bimcraftRes.api.commit(PV.setProjectedView('section:' + sl.guid, { cutPriority: false }), { label: 'Section', verb: 'Changed' }); }, M);
  await settled();
  const a4 = await areas();
  ok(a4.IfcWall && Math.abs(a4.IfcWall.area - wallArea) < 5 && Math.abs(a4.IfcSlab.area - floorWhole) < 5, 'off: the wall is whole as before', a4);
  const kept = await page.evaluate(async (m) => { const PV = await import((m + 'projected-views.js')), { ModelWriter } = await import((m + 'model-write.js')), ed = window.bimcraftPicture.ext.ed(), sl = window.bimcraftRes.state.secs[0]; return PV.readProjectedView(new ModelWriter(ed.W, ed.api, ed.mid), 'section:' + sl.guid).cutPriority; }, M);
  ok(kept === false, 'the switch is read back from the model');
  await page.evaluate(async (m) => { const PV = await import((m + 'projected-views.js')), sl = window.bimcraftRes.state.secs[0]; window.bimcraftRes.api.commit(PV.setProjectedView('section:' + sl.guid, { cutPriority: true }), { label: 'Section', verb: 'Changed' }); }, M);
  await settled();
  const a5 = await areas();
  ok(a5.IfcWall.area < wallArea - 1000, 'on again: the wall stops at the floor', a5.IfcWall);
  console.log('== 5. A priority on the wall type (950), none on the wall: the wall is whole; cleared: back to the start value');
  const typeRes = await page.evaluate(async ([m, id]) => {
    const CP = await import((m + 'cut-priority.js')), { ModelWriter } = await import((m + 'model-write.js')), { cutPriorityBlock } = await import((m + 'cut-priority-ui.js')), ed = window.bimcraftPicture.ext.ed();
    const tid = CP.typeOfMap(new ModelWriter(ed.W, ed.api, ed.mid)).get(id);
    if (tid === undefined) return { err: 'no type' };
    const n = cutPriorityBlock({ editor: () => ed, id, cls: 'IfcWall', afterEdit: () => {}, status: () => {} });
    const input = n.querySelector('[data-cutpri-type]'); document.body.append(n);
    input.value = '950'; input.dispatchEvent(new Event('change'));
    return { field: !!input };
  }, [M, wallId]).catch((e) => ({ err: e.message }));
  ok(typeRes.field, 'the type row is in the Properties block and writes', typeRes);
  await settled();
  const a6 = await areas();
  ok(a6.IfcWall && Math.abs(a6.IfcWall.area - wallArea) < 5 && a6.IfcSlab.area < floorWhole - 1000, 'type value: wall whole, floor stops at it', a6);
  const back = await page.evaluate(async ([m, id]) => { const CP = await import((m + 'cut-priority.js')), { ModelWriter } = await import((m + 'model-write.js')), ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), tid = CP.typeOfMap(w).get(id); const v = CP.readTypePriority(w, tid); window.bimcraftPicture.ext.commit(CP.setTypePriorityOp(tid, null), { label: 'Cut priority', verb: 'Set' }); return v; }, [M, wallId]);
  ok(back === 950, 'the type value is read back from the model', back);
  await settled();
  const a7 = await areas();
  ok(a7.IfcWall.area < wallArea - 1000, 'type value cleared: the wall stops at the floor again', a7.IfcWall);
  console.log('== 6. Save and reopen: the wall value and the section switch come back from the file');
  await page.evaluate(async ([m, id]) => { const CP = await import((m + 'cut-priority.js')); window.bimcraftPicture.ext.commit(CP.setCutPriorityOp([id], 900), { label: 'Cut priority', verb: 'Set' }); }, [M, wallId]);
  await settled();
  await page.evaluate(async (m) => { const PV = await import((m + 'projected-views.js')), sl = window.bimcraftRes.state.secs[0]; window.bimcraftRes.api.commit(PV.setProjectedView('section:' + sl.guid, { cutPriority: false }), { label: 'Section', verb: 'Changed' }); }, M);
  await settled();
  const b64 = await page.evaluate(() => { const u = window.bimcraftPicture.ext.ed().save(); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
  const bytes = Buffer.from(b64, 'base64');
  ok(bytes.length > 1000 && /DATA;/.test(bytes.toString('latin1', 0, 4000)), 'the model is saved as IFC bytes (' + bytes.length + ')');
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', { name: 'cutpri.ifc', mimeType: 'application/x-step', buffer: bytes });
  await page.waitForSelector('dialog[data-autosave-dialog][open] [data-autosave-later]', { timeout: 4000 }).then(() => page.click('dialog[data-autosave-dialog][open] [data-autosave-later]')).catch(() => {});   // the page offers to recover the unsaved model first
  await page.click('dialog[open] button:has-text("Discard changes")', { timeout: 1500 }).catch(() => {});
  const stage = async (what, fn) => { try { await page.waitForFunction(fn, null, { timeout: 90000 }); } catch (e) { console.log('   waiting for ' + what + ' timed out; status: ' + JSON.stringify(await page.evaluate(() => ({ status: document.querySelector('[data-status]')?.textContent, start: document.documentElement.getAttribute('data-bc-start'), ext: !!window.bimcraftPicture?.ext, secs: window.bimcraftRes?.state?.secs?.length })))); throw e; } };
  await stage('the model to open', () => window.bimcraftPicture?.ext?.ed()?.mid != null);
  await stage('the plan', () => window.bimcraftPlan?.state?.on || (document.querySelector('[data-model-toggle]')?.click(), false));
  await settled();
  await stage('its section lines', () => window.bimcraftRes?.state?.secs?.length > 0);
  await settled();
  const a8 = await areas();
  ok(a8.IfcWall && Math.abs(a8.IfcWall.area - wallArea) < 5 && Math.abs(a8.IfcSlab.area - floorWhole) < 5, 'reopened: the switch is off, both faces whole', a8);
  await page.evaluate(async (m) => { const PV = await import((m + 'projected-views.js')), sl = window.bimcraftRes.state.secs[0]; window.bimcraftRes.api.commit(PV.setProjectedView('section:' + sl.guid, { cutPriority: true }), { label: 'Section', verb: 'Changed' }); }, M);
  await settled();
  const a9 = await areas();
  ok(a9.IfcWall && Math.abs(a9.IfcWall.area - wallArea) < 5 && a9.IfcSlab.area < floorWhole - 1000, 'switch on again: the wall keeps its 900 from the file, the floor stops at it', a9);
  ok(!problems.length, 'no console errors', problems);
} catch (e) { fail++; console.log('  FAIL ' + e.message + ' ' + problems.join(' | ').slice(0, 600)); } finally { await browser.close(); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
