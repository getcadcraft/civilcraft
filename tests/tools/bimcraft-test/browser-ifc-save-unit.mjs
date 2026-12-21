#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ifc-save-unit.mjs — MW.1008 on /lab/bimcraft (the dev build): Save as IFC writes the length unit chosen, and lists rooms
 * or areas that are not enclosed first.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1008 --lab --timeout 600 -- tools/bimcraft-test/browser-ifc-save-unit.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = path.resolve('tmp/mw1008');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + String(x).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* private window */ } delete window.showSaveFilePicker; performance.setResourceTimingBufferSize(20000); });
let page = await ctx.newPage();
const problems = [];
const watch = (p) => {
  p.setDefaultTimeout(30000);
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push(m.text()); });
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  p.on('dialog', (d) => d.accept());
};
watch(page);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });

const go = async () => { await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' }); await page.waitForSelector('[data-empty] [data-new]'); };
const fresh = async (name) => {
  await go();
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  await page.fill('[data-new-levels]', '1');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForFunction(() => window.bimcraftMep && window.bimcraftLive?.editor && window.bimcraftSaveUnit, null, { timeout: 90000 });
  await page.waitForTimeout(2000);
  await roomCheck(true);
};
/** The setting through its own checkbox: the test account keeps settings between runs, so every run sets what it needs and puts it back. */
const roomCheck = (on) => page.evaluate((v) => {
  const c = document.querySelector('[name="bcSaveRoomCheck"]');
  if (!c) return null;
  if (window.bimcraftSettings.saveRoomCheck !== v) { c.checked = !v; c.click(); }
  return { now: window.bimcraftSettings.saveRoomCheck, label: c.parentElement.textContent.trim() };
}, on);
const openBytes = async (name, buffer) => {
  await page.setInputFiles('[data-file]', { name, mimeType: 'application/x-step', buffer });
  await page.waitForFunction((n) => new RegExp('Opened .*' + n).test(document.querySelector('[data-status]')?.textContent || ''), name.replace(/\.ifc$/, ''), { timeout: 90000 });
  await page.waitForFunction(() => window.bimcraftLive?.editor && window.bimcraftSaveUnit);
  await page.waitForTimeout(1500);
};
/** Model ops through the app's own commit (one undo step each). */
const commit = async (kind, spec) => {
  await page.evaluate(async ({ kind, spec }) => {
    const url = [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => /\/bimcraft\/dev\/model-ops\.js/.test(n));
    const O = await import(url), S = await import(url.replace('model-ops.js', 'spaces-ops.js'));
    const ed = window.bimcraftLive.editor;
    const storey = O.snapshotModel(ed).levels[0].guid;
    const op = kind === 'walls' ? O.drawWalls({ storey, segs: spec, height: 3000 })
      : kind === 'bounds' ? S.drawBounds({ storey, kind: 'area', scheme: 'gross', lines: spec })
        : S.placeArea({ storey, scheme: 'gross', seed: spec });
    const n = ed.changes.length;
    window.bimcraftMep.commit(op, { label: 'test', verb: 'Placed' });
    // the page takes a change in its turn (a reload of the last one may still run): wait for this one to be in
    for (let i = 0; i < 150 && window.bimcraftLive.editor.changes.length <= n; i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 2000));
  }, { kind, spec });
};
const unit = () => page.evaluate(() => { const s = document.querySelector('[data-ifc-unit]'); return s && { value: s.value, first: s.options[0].textContent, values: [...s.options].map((o) => o.value).join(), next: s.previousElementSibling?.getAttribute('data-ifc-schema') !== null }; });
const setUnit = (v) => page.selectOption('[data-ifc-unit]', v, { force: true });
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const clickSave = () => page.evaluate(() => { const b = document.querySelector('[data-save]'); const off = b.disabled; b.click(); return !off; });
const dialog = () => page.locator('dialog[data-ifc-schema-dialog]');
const read = async (dl) => ({ name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) });
/** Press Save and take the file that comes down (no question expected). */
const save = async () => {
  const wait = page.waitForEvent('download', { timeout: 30000 });
  await clickSave();
  const dl = await read(await wait);
  await page.waitForTimeout(700);
  return dl;
};
const noDownload = async (act, ms = 2500) => { let got = false; const on = () => { got = true; }; page.on('download', on); await act(); await page.waitForTimeout(ms); page.off('download', on); return !got; };
const text = (b) => b.toString('utf8');
const unitLine = (b) => (/IFCCONVERSIONBASEDUNIT\([^;]*\.LENGTHUNIT\.,'(\w+)'/.exec(text(b)) || [])[1] || (/IFCSIUNIT\(\*,\.LENGTHUNIT\.,(\$|\.\w+\.),\.METRE\.\)/g.exec(text(b)) || [])[1];
const points = (b) => [...text(b).matchAll(/IFCCARTESIANPOINT(?:LIST2D)?\(\(([^;]*)\)\)/g)].flatMap((m) => m[1].match(/-?\d+(\.\d*)?([Ee]-?\d+)?/g).map(Number));
const wallLength = () => page.evaluate(async () => {
  const url = [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => /\/bimcraft\/dev\/model-ops\.js/.test(n));
  const O = await import(url); const w = O.snapshotModel(window.bimcraftLive.editor).walls[0];
  return w ? Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) : null;
});
/** The files of a zip (a project bundle). */
const unzip = (b) => {
  const out = {};
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = b.readUInt32LE(end + 16);
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), n = b.readUInt16LE(p + 28), extra = b.readUInt16LE(p + 30), com = b.readUInt16LE(p + 32), at = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + n);
    const from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
    out[name] = method === 8 ? zlib.inflateRawSync(b.subarray(from, from + size)) : b.subarray(from, from + size);
    p += 46 + n + extra + com;
  }
  return out;
};

try {
  console.log('== 1. a new building, one 6 m wall, As the file');
  await fresh('Unit house');
  await commit('walls', [{ a: [0, 0], b: [6000, 0] }]);
  let u = await unit();
  ok(u && u.value === '' && u.first === 'As the file (mm)' && u.values === ',mm,cm,m,in,ft' && u.next, 'the Length unit list stands beside the IFC version, As the file (mm)', JSON.stringify(u));
  const today = await page.evaluate(async () => {
    const url = [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => /\/bimcraft\/dev\/model-ops\.js/.test(n));
    const T = await import(url.replace('model-ops.js', 'ifc-export-tidy.js'));
    return new TextDecoder().decode(T.tidyForExport(window.bimcraftLive.editor.save()).bytes);
  });
  await shot('1-before');
  const first = await save();
  const bare = (s) => s.replace(/^FILE_NAME\(.*$/m, '').replace(/^#\d+=IFCPROPERTYSINGLEVALUE\('DocInfo'.*$/m, '').replace(/^#\d+=IFCPROPERTYSET\('[^']*',#\d+,'CadCraft_Shell'.*$/m, '').split('\n').filter((l) => l.trim()).join('\n');   // the document stamp (times, revision) differs per save
  ok(bare(text(first.bytes)).split('\n').filter((l) => !/CadCraft_Shell/.test(l)).join('\n') === bare(today).split('\n').filter((l) => !/CadCraft_Shell/.test(l)).join('\n') && unitLine(first.bytes) === '.MILLI.' && !/Saved in/.test(await status()), 'the file is what it was before (header time aside), millimeters', first.name + ' ' + unitLine(first.bytes) + ' ' + JSON.stringify(bare(text(first.bytes)).split('\n').filter((l) => !bare(today).split('\n').includes(l)).slice(0, 4)) + ' / only before: ' + JSON.stringify(bare(today).split('\n').filter((l) => !bare(text(first.bytes)).split('\n').includes(l)).slice(0, 4)));

  console.log('== 2. feet');
  await setUnit('ft');
  const before = await page.evaluate(() => ({ changes: window.bimcraftLive.editor.changes.length, unsaved: window.bimcraftLive.editor.unsavedSteps }));
  const feet = await save();
  ok(unitLine(feet.bytes) === 'FOOT', 'the file states a conversion-based FOOT unit', unitLine(feet.bytes));
  ok(points(feet.bytes).some((v) => Math.abs(v - 6 / 0.3048) < 1e-6), 'the wall reads 19.685');
  ok(/Saved in feet\./.test(await status()), 'the done line says feet', await status());
  const after = await page.evaluate(() => ({ changes: window.bimcraftLive.editor.changes.length, unsaved: window.bimcraftLive.editor.unsavedSteps }));
  ok(after.unsaved === before.unsaved && after.changes - before.changes <= 1 &&   // the shell's own stamp may add one step; the unit adds none
     (await wallLength()) === 6000 && (await unit()).first === 'As the file (mm)', 'the open model is unchanged, still millimeters', JSON.stringify([before, after]));
  await commit('walls', [{ a: [0, 4000], b: [6000, 4000] }]);
  ok((await wallLength()) === 6000, 'and still editable');
  await setUnit('');
  const again = await save();
  ok(unitLine(again.bytes) === '.MILLI.' && points(again.bytes).includes(6000), 'a second save with As the file is millimeters', unitLine(again.bytes));
  await setUnit('ft');
  ok(!(await page.evaluate(() => document.querySelector('[data-save]').disabled)), 'with nothing changed, picking another unit still offers Save');
  await setUnit('');

  console.log('== 3. the feet file opened in a new tab');
  const old = page;
  page = await ctx.newPage(); watch(page);
  await go();
  await openBytes('feet-house.ifc', feet.bytes);
  const len = await wallLength();
  const said = await page.evaluate(() => document.body.innerText.split('\n').filter((l) => /foot|feet/i.test(l)).slice(0, 4).join(' | '));
  ok(Math.abs(len - 6000) < 0.01, 'the wall measures 6.000 m', len);
  console.log('    status: ' + await status() + ' · on screen: ' + said);
  ok((await unit()).first === 'As the file (ft)' && /foot|feet/i.test(await status() + said), 'feet is named', said);
  await shot('3-feet-opened');
  await page.close(); page = old;

  console.log('== 4. meters with IFC 4.3');
  await commit('walls', [{ a: [0, 8000], b: [6000, 8000] }]);
  await page.selectOption('[data-ifc-schema]', 'IFC4X3_ADD2', { force: true });
  await setUnit('m');
  let dl = null; const take = (d) => { dl = d; }; page.on('download', take);
  await clickSave(); await page.waitForTimeout(5000);
  if (await dialog().count()) {
    console.log('    4.3 notes: ' + (await dialog().innerText()).replace(/\n+/g, ' | ').slice(0, 300));
    await dialog().locator('[data-ifc-schema-choice="cancel"]').click(); await page.waitForTimeout(2000);
    ok(!dl, 'Cancel on the notes writes nothing');
    await clickSave(); await dialog().locator('[data-ifc-schema-choice="go"]').click(); await page.waitForTimeout(3000);
  } else console.log('    this model has no warning or error notes about 4.3: no question was asked');
  page.off('download', take);
  const m = dl && await read(dl);
  ok(m && /FILE_SCHEMA\(\('IFC4X3/.test(text(m.bytes)) && unitLine(m.bytes) === '$' && points(m.bytes).includes(6), 'the file is IFC4X3 in meters', m && unitLine(m.bytes));
  await page.selectOption('[data-ifc-schema]', 'IFC4', { force: true });

  console.log('== 5. the project bundle');
  await setUnit('ft');
  const wait = page.waitForEvent('download');
  await page.evaluate(() => document.querySelector('[data-pic-bundle]')?.click());
  const zip = await read(await wait);
  const files = zip.name.endsWith('.ccbundle') ? unzip(zip.bytes) : {};
  const inside = Object.keys(files).find((k) => k.endsWith('.ifc'));
  ok(inside && unitLine(files[inside]) === 'FOOT', 'the IFC inside the bundle is in feet', zip.name + ' ' + Object.keys(files).join());

  console.log('== 6. an area with a gap');
  await fresh('Unit areas');
  await setUnit('');
  await commit('walls', [{ a: [0, 0], b: [6000, 0] }]);
  await commit('bounds', [{ a: [0, 10000], b: [4000, 10000] }, { a: [4000, 10000], b: [4000, 13000] }, { a: [4000, 13000], b: [0, 13000] }]);
  await commit('area', [2000, 11500]);
  const state6 = await page.evaluate(async () => {
    const url = [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => /\/bimcraft\/dev\/model-ops\.js/.test(n));
    const B = await import(url.replace('model-ops.js', 'room-bounds.js')), W = await import(url.replace('model-ops.js', 'model-write.js'));
    const ed = window.bimcraftLive.editor, w = new W.ModelWriter(ed.W, ed.api, ed.mid);
    return { areas: B.readAreas(w).map((a) => [a.name, a.enclosed]), bounds: B.readBounds(w).length, changes: ed.changes.map((c) => c.label), check: window.bimcraftSettings.saveRoomCheck };
  });
  console.log('    model: ' + JSON.stringify(state6));
  await clickSave();
  await dialog().waitFor();
  const said6 = await dialog().innerText();
  ok(/not enclosed/i.test(said6) && /Level 1: not enclosed/.test(said6), 'the question lists the area with its level', said6);
  await shot('6-question');
  ok(await noDownload(() => dialog().locator('[data-ifc-schema-choice="cancel"]').click()), 'Cancel writes nothing');
  await clickSave();
  ok(await noDownload(() => dialog().locator('[data-ifc-schema-choice="show"]').click()), 'Show writes nothing');
  const sel = await page.evaluate(() => { const v = window.bimcraftLive.viewer; return { n: v.selection.size, spaces: v.spacesOn, panel: document.querySelector('[data-props]')?.textContent.slice(0, 200) }; });
  ok(sel.n === 1 && sel.spaces === true && /Area 1|Space/i.test(sel.panel || ''), 'Show selects the area and shows spaces', JSON.stringify(sel));
  await page.waitForTimeout(1000);
  // the plan keeps room for its bars (padLeft), so the view's own center is not the middle of what shows: the area's point must be on screen, with the scale of an 8 m window
  const at = await page.evaluate(() => { const v = window.bimcraftMep.api.pv(), q = v.toScreen([2000, 11500]); return [Math.round(q.x), Math.round(q.y), Math.round(v.w), Math.round(v.h2), +v.scale.toFixed(3)]; });
  console.log('    probe: ' + JSON.stringify(await page.evaluate(() => { const L = window.bimcraftLive, m = L.modelUi, v = window.bimcraftMep.api.pv(); return { on: m?.on, lvl: m?.level, cc: typeof m?.centerPlan, w: v.w, h: v.h2, sc: v.scale, fitted: v.fitted, moved: v.userMoved, layout: m?.viewMode?.() }; })));
  ok(at[0] > 0.1 * at[2] && at[0] < 0.9 * at[2] && at[1] > 0.1 * at[3] && at[1] < 0.9 * at[3] && at[4] > 0.03, 'Show brings the plan to the area (its point is on screen, near the middle) [x, y, w, h, scale]', JSON.stringify(at));
  await shot('6-show');
  await clickSave();
  const w6 = page.waitForEvent('download');
  await dialog().locator('[data-ifc-schema-choice="anyway"]').click();
  ok(!!(await read(await w6)).bytes.length, 'Save anyway writes the file');
  await page.waitForTimeout(700);
  await commit('bounds', [{ a: [0, 13000], b: [0, 10000] }]);
  const closed = await save();
  ok(!(await dialog().count()) && unitLine(closed.bytes) === '.MILLI.', 'gap closed: no question');

  console.log('== 7. a file from elsewhere with a space outside its walls');
  await fresh('Unit rooms');
  await commit('walls', [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }]);
  const drawn = await save();
  ok(!(await dialog().count()) && /IFCSPACE\(/.test(text(drawn.bytes)), 'a drawn room is never listed');
  let t = text(drawn.bytes);
  const st = /#(\d+)=IFCBUILDINGSTOREY\('[^']{22}',[^,]+,'Level 1'[^;]*?,(#\d+),/.exec(t);
  const g = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(t)[1];
  const rows = ['#900001=IFCCARTESIANPOINT((9000.,2000.,0.));', '#900002=IFCAXIS2PLACEMENT3D(#900001,$,$);', '#900003=IFCLOCALPLACEMENT(' + st[2] + ',#900002);',
    '#900004=IFCCARTESIANPOINT((0.,0.));', '#900005=IFCAXIS2PLACEMENT2D(#900004,$);', '#900006=IFCRECTANGLEPROFILEDEF(.AREA.,$,#900005,1000.,1000.);', '#900007=IFCDIRECTION((0.,0.,1.));',
    '#900008=IFCEXTRUDEDAREASOLID(#900006,$,#900007,2500.);', "#900009=IFCSHAPEREPRESENTATION(#" + g + ",'Body','SweptSolid',(#900008));", '#900010=IFCPRODUCTDEFINITIONSHAPE($,$,(#900009));',
    "#900011=IFCSPACE('3MW1008spaceOutside000',$,'Store',$,$,#900003,#900010,'Store',.ELEMENT.,$,$);", "#900012=IFCRELAGGREGATES('3MW1008relOutside00000',$,$,$,#" + st[1] + ',(#900011));'];
  const i = t.lastIndexOf('ENDSEC;');
  await go();
  await openBytes('elsewhere.ifc', Buffer.from(t.slice(0, i) + rows.join('\n') + '\n' + t.slice(i)));
  await setUnit('ft');
  await clickSave();
  await dialog().waitFor();
  const said7 = await dialog().innerText();
  ok(/Store, Level 1: outside every wall/.test(said7) && (said7.match(/outside every wall/g) || []).length === 1, 'the space outside is listed, the drawn room is not', said7);
  await shot('7-outside');
  await dialog().locator('[data-ifc-schema-choice="cancel"]').click();

  console.log('== 8. the setting off, and the save tool');
  const has = await roomCheck(false);
  ok(has && has.now === false && /not enclosed/.test(has.label), 'the setting is in Settings and can be turned off', JSON.stringify(has));
  const off = await save();
  ok(!(await dialog().count()) && unitLine(off.bytes) === 'FOOT', 'setting off: no question, the file is written');
  const rpc = (name, args) => page.evaluate(([n, a]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: 'tools.call', params: { name: n, arguments: a } }, 'mw1008', { name: 'Test script', version: '1' }), [name, args]);
  await page.evaluate(() => window.bimcraftControl.configure({ enabled: true, groups: ['read', 'save'] }));
  await setUnit('');
  const w8 = page.waitForEvent('download');
  const res = (await rpc('model_save', { unit: 'ft' })).result?.structuredContent;
  const tool = await read(await w8);
  ok(unitLine(tool.bytes) === 'FOOT' && res?.saved === true && res.warnings?.length === 1 && res.warnings[0].kind === 'room-outside' && (await unit()).value === '', 'model_save with unit ft writes feet, returns the warning, keeps the pick', JSON.stringify(res)?.slice(0, 300));
  const bad = await rpc('model_save', { unit: 'yd' });
  ok(/must be one of/.test(JSON.stringify(bad)), 'unit yd is refused with the list', JSON.stringify(bad)?.slice(0, 300));

  await roomCheck(true);
  console.log('== 9. the pick is remembered');
  await setUnit('cm');
  await fresh('Unit again');
  ok((await unit()).value === 'cm', 'after a reload the list shows Centimeters', JSON.stringify(await unit()));
  await setUnit('');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  console.log('    status: ' + await status().catch(() => ''));
  await shot('zz-failed').catch(() => {});
}
await roomCheck(true).then(() => page.waitForTimeout(3000)).catch(() => {});
ok(problems.length === 0, 'no console errors', problems.slice(0, 4).join(' | '));
await browser.close();
console.log(`\nbrowser-ifc-save-unit: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
