#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-setups-full.mjs — MW.707 in the lab build, as a person uses it: an export setup with a linetype, text styles, a hatch
 * name, meters and shared survey coordinates; the plan DXF opened in lab CadCraft; the drawing set and the sheet-set CAD publish
 * with the setup; the default files (compared byte for byte with copies saved before the change, when tmp/mw707-before holds them: add `--with tmp/mw707-before`).
 * The model is the small house, and a copy of it given a map conversion (500000 E, 4000000 N, turned 30 degrees).
 *   tools/gpu-remote/run.sh --session mw707 --lab -- tools/bimcraft-test/browser-cad-setups-full.mjs
 * What it writes to tmp/: office.dxf, office-model.ifc (the model saved with the setup, for the headless tool and `cadcraft plot`).
 */
// gpu-with: fixtures/bimcraft/small-house.ifc
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab, REPO, BASE, M } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';

const OUT = gpu.remote ? path.join(REPO, 'tmp') : fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mw707-'));
fs.mkdirSync(OUT, { recursive: true });
const HOUSE = path.join(REPO, 'fixtures/bimcraft/small-house.ifc');
const E0 = 500000, N0 = 4000000, TURN = 30 * Math.PI / 180;
const geo = path.join(OUT, 'house-geo.ifc');
fs.writeFileSync(geo, fs.readFileSync(HOUSE, 'latin1').replace(/ENDSEC;\s*END-ISO-10303-21;/, `#90001=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#90002=IFCPROJECTEDCRS('EPSG:32613',$,$,$,$,$,#90001);
#90003=IFCMAPCONVERSION(#14,#90002,${E0}.,${N0}.,0.,${Math.cos(TURN)},${Math.sin(TURN)},0.001);
ENDSEC;
END-ISO-10303-21;`), 'latin1');
const pat = path.join(OUT, 'brick.pat');
fs.writeFileSync(pat, '*BRICK, courses\n0, 0,0, 0,75\n90, 0,0, 75,75, 75,-75\n');

process.env.BK_WAIT = 'load';   // the lab page keeps the network busy on a loaded day; the model's own waits follow
const L = await openLab({ tag: 'bimmw707', units: 'mm', viewport: { width: 1600, height: 1100 }, launcher: gpu.remote ? gpu : null });
const { page, ok } = L;
const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + '.png') });
const download = async (sel, to) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click(sel)]);
  const file = path.join(OUT, to);
  await dl.saveAs(file);
  return fs.readFileSync(file);
};
const openModel = async (file) => {
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => !!window.bimcraftRes?.api && !!document.querySelector('[data-file]'), null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.setInputFiles('[data-file]', file);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  await L.settled();
};
const savePlan = async (fmt, to, setup = '') => {
  await page.click('[data-model-cad]');
  await page.waitForSelector('dialog[data-cad-dlg][open]');
  await page.selectOption('[data-cad-format]', fmt);
  await page.selectOption('[data-cad-setup]', setup);
  return download('[data-cad-save]', to);
};
const openSheets = async () => {
  await page.click('[data-res-sheetsopen]');
  await page.waitForSelector('[data-res-shlist] [data-sheet]', { timeout: 180000 });
};
const saveSet = async (to, setup = '') => {
  await page.click('[data-res-shcad]');
  await page.waitForSelector('dialog[data-cad-dlg][open]');
  await page.selectOption('[data-cad-format]', 'dxf');
  await page.selectOption('[data-cad-setup]', setup);
  return download('[data-cad-save]', to);
};
const publish = async (to, setup = '') => {
  if (await page.isHidden('[data-shs]')) await page.click('[data-res-shsets]');
  await page.selectOption('[data-shs-out]', 'cad-each');
  await page.selectOption('[data-shs-cad]', 'dxf');
  await page.selectOption('[data-shs-setup]', setup);
  return download('[data-shs-publish]', to);
};
/** The files of a stored (uncompressed) zip. */
const unzip = (b) => {
  const out = [];
  for (let at = 0; at + 30 < b.length && b.readUInt32LE(at) === 0x04034b50;) {
    const size = b.readUInt32LE(at + 18), n = b.readUInt16LE(at + 26), x = b.readUInt16LE(at + 28), from = at + 30 + n + x;
    out.push({ name: b.toString('utf8', at + 30, at + 30 + n), data: b.subarray(from, from + size) });
    at = from + size;
  }
  return out;
};
/** A DXF read with CadCraft's own reader in the page. */
const inspect = (bytes) => page.evaluate(async ([url, text]) => {
  const { readDxf } = await import(url);
  const r = readDxf(text);
  const wall = r.entities.filter((e) => e.layer === 'WALLS');
  const pts = wall.flatMap((e) => (e.type === 'line' ? [[e.x1, e.y1], [e.x2, e.y2]] : (e.pts || e.points || []).map((p) => (Array.isArray(p) ? p : [p.x, p.y]))));
  return {
    units: r.meta.units, layers: r.layers.map((l) => l.name), walls: r.layers.find((l) => l.name === 'WALLS') || null,
    n: r.entities.length, box: pts.length ? [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))] : null,
    hatches: [...new Set(r.entities.filter((e) => e.type === 'hatch' && !e.solid).map((e) => e.pattern))],
    textStyles: [...new Set(r.entities.filter((e) => e.type === 'text').map((e) => e.style || e.textStyle))],
  };
}, [BASE + '/assets/apps/cadcraft/dev/dxf.js', bytes.toString('latin1')]);
const styleRecord = (bytes, name) => new RegExp('AcDbTextStyleTableRecord\\r\\n  2\\r\\n' + name + '\\r\\n[\\s\\S]{0,120}?\\r\\n  3\\r\\n([^\\r]*)').exec(bytes.toString('latin1'))?.[1];

try {
  console.log('== the default files of the small house');
  await openModel(HOUSE);
  const def = { 'plan-dxf.dxf': await savePlan('dxf', 'plan-dxf.dxf'), 'plan-dwg.dwg': await savePlan('dwg', 'plan-dwg.dwg') };
  await openSheets();
  def['set-dxf.dxf'] = await saveSet('set-dxf.dxf');
  def['sheets.zip'] = await publish('sheets.zip');
  await page.click('[data-res-shclose]');
  const before = path.join(REPO, 'tmp/mw707-before');
  if (fs.existsSync(before)) for (const [name, data] of Object.entries(def)) {
    const old = fs.readFileSync(path.join(before, name));
    if (name.endsWith('.zip')) { const a = unzip(old), b = unzip(data); ok(a.length === b.length && a.length > 0 && a.every((f, i) => f.name === b[i].name && Buffer.compare(f.data, b[i].data) === 0), name + ': ' + b.length + ' sheet files, each identical to before the change'); }
    else if (name.endsWith('.dwg')) {   // a DWG carries the moment it was written (TDCREATE / TDUPDATE): all else is compared
      const [a, b] = await page.evaluate(async ([url, x, y]) => {
        const { readDwg } = await import(url);
        const read = (b64) => { const m = readDwg(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); delete m.header.TDCREATE; delete m.header.TDUPDATE; delete m.header.TDUCREATE; delete m.header.TDUUPDATE; delete m.header.FINGERPRINTGUID; delete m.header.VERSIONGUID; delete m.report; return JSON.stringify(m, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : typeof v === 'bigint' ? String(v) : v)); };
        return [read(x), read(y)];
      }, [M('dwg/read.js'), old.toString('base64'), data.toString('base64')]);
      ok(a === b, name + ': the same drawing as before the change (only its time stamps and two random GUIDs differ)');
    } else ok(Buffer.compare(old, data) === 0, name + ' (' + data.length + ' bytes) identical to before the change');
  }

  console.log('== a model with a map position, a BRICK hatch region');
  await openModel(geo);
  await page.click('[data-model-layout="plan"]');
  await L.settled();
  await L.tool('dhatch');
  await page.waitForSelector('[data-dr-patterns]', { state: 'visible' });
  await page.click('[data-dr-patterns]');
  await page.waitForSelector('dialog[data-pat-dlg][open]');
  await page.selectOption('[data-pat-unit]', 'mm');
  await page.setInputFiles('[data-pat-file]', pat);
  await page.waitForSelector('[data-pat-item="BRICK"]');
  await L.settled();
  await page.click('[data-pat-item="BRICK"]');
  await page.click('[data-pat-close]');
  await page.waitForFunction(() => !document.querySelector('[data-pat-dlg]'));
  const box = await page.evaluate(() => { const S = window.bimcraftPlan.state, w = S.data.walls.filter((x) => x.storey === S.level); const xs = w.flatMap((x) => [x.a[0], x.b[0]]), ys = w.flatMap((x) => [x.a[1], x.b[1]]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const [x0, y0, x1, y1] = [box[2] + 1500, box[1], box[2] + 4500, box[1] + 3000];
  await L.frame(box[0], box[1], x1 + 500, box[3]);
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) await L.mouseClick(x, y);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Enter');
  await L.settled();
  await page.waitForFunction(() => window.bimcraftDrafting.state.items.some((d) => d.kind === 'hatch'), null, { timeout: 60000 });
  await L.tool('select');

  console.log('== 1. the setup "Office"');
  await page.click('[data-model-cad]');
  await page.waitForSelector('dialog[data-cad-dlg][open]');
  await page.click('[data-cad-setups]');
  await page.waitForSelector('dialog[data-cadset-dlg][open]');
  await page.fill('[data-cadset-layer="A-WALL"]', 'WALLS');
  await page.fill('[data-cadset-color="A-WALL"]', '1');
  await page.selectOption('[data-cadset-lt="A-WALL"]', 'DASHED');
  for (const kind of ['A-ANNO-TEXT', 'A-AREA-IDEN', 'A-ANNO-DIMS', 'A-GRID-IDEN', 'A-VIEW-TITL']) { await page.fill(`[data-cadset-style="${kind}"]`, 'NOTES'); await page.fill(`[data-cadset-font="${kind}"]`, 'romans.shx'); }
  await page.selectOption('[data-cadset-units]', 'm');
  await page.selectOption('[data-cadset-coords]', 'survey');
  await page.click('[data-cadset-hatch-add]');
  await page.fill('[data-cadset-hatch-from="0"]', 'BRICK');
  await page.fill('[data-cadset-hatch-to="0"]', 'SOLID');
  await page.click('[data-cadset-save]');
  ok(/SOLID is not a pattern name/.test(await page.textContent('[data-cadset-error]')), 'a bad hatch name is refused in words');
  await page.fill('[data-cadset-hatch-to="0"]', 'AR-B816');
  await page.click('[data-cadset-save]');
  await L.settled();
  ok((await page.textContent('[data-cadset-error]')) === '', 'the setup is saved');
  ok(!/cadset\./.test(await page.textContent('[data-cadset-dlg]')), 'every row of the window is in words');
  await shot(page, 'mw707-01-setup');
  await page.evaluate(() => { const s = document.querySelector('.bc-cadset-scroll'); s.scrollTop = s.scrollHeight; });
  await shot(page, 'mw707-02-setup-text-hatch');
  const sf = await download('[data-cadset-export]', 'office.layers.json');
  const j = JSON.parse(sf.toString());
  ok(j.layers['A-WALL'].lt === 'DASHED' && j.units === 'm' && j.coords === 'survey' && j.hatches[0].to === 'AR-B816' && j.text['A-AREA-IDEN'].font === 'romans.shx', 'the setup file holds every part');
  await page.click('[data-cadset-delete]');
  await L.settled();
  await page.setInputFiles('[data-cadset-file]', path.join(OUT, 'office.layers.json'));
  await page.waitForFunction(() => document.querySelector('[data-cadset-units]')?.value === 'm');
  await page.click('[data-cadset-save]');
  await L.settled();
  await page.click('[data-cadset-close]');
  await page.waitForFunction(() => !document.querySelector('[data-cadset-dlg]'));
  await page.selectOption('[data-cad-setup]', 'Office');
  ok(/Meters, Shared survey coordinates/.test(await page.textContent('[data-cad-writes]')), 'the save window says what the setup changes: ' + await page.textContent('[data-cad-writes]'));
  await shot(page, 'mw707-03-save');
  await page.click('[data-cad-cancel]');
  const office = await savePlan('dxf', 'office.dxf', 'Office');
  const oi = await inspect(office);
  console.log('  Office DXF: ' + JSON.stringify(oi));
  ok(oi.units === 'meters', 'units: meters');
  ok(/dashed/i.test(oi.walls?.linetype || ''), 'layer WALLS is DASHED');
  ok(oi.hatches.join() === 'AR-B816', 'the BRICK region is a hatch named AR-B816');
  ok(oi.textStyles.includes('NOTES') && !oi.textStyles.includes('Bold') && styleRecord(office, 'NOTES') === 'romans.shx', 'text style NOTES with romans.shx: ' + oi.textStyles.join());
  // every plan point p (mm) → E0 + (p turned 30 degrees) / 1000 (m)
  const corners = await page.evaluate(() => { const S = window.bimcraftPlan.state; return S.data.walls.filter((x) => x.storey === S.level).flatMap((w) => [w.a, w.b]); });
  const to = ([x, y]) => [E0 + (Math.cos(TURN) * x - Math.sin(TURN) * y) / 1000, N0 + (Math.sin(TURN) * x + Math.cos(TURN) * y) / 1000];
  const want = corners.map(to), bx = [Math.min(...want.map((p) => p[0])), Math.min(...want.map((p) => p[1])), Math.max(...want.map((p) => p[0])), Math.max(...want.map((p) => p[1]))];
  ok(oi.box && oi.box.every((v, i) => Math.abs(v - bx[i]) < 0.35), 'the walls are at their shared coordinates, in meters: ' + JSON.stringify(oi.box?.map((v) => +v.toFixed(3))) + ' against the axes ' + JSON.stringify(bx.map((v) => +v.toFixed(3))));

  console.log('== 1b. opened in lab CadCraft');
  const cc = await L.ctx.newPage();
  const ccErrors = [];
  cc.on('pageerror', (e) => ccErrors.push(e.message));
  await cc.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 120000 });
  await cc.waitForFunction(() => !!window.cadcraft, null, { timeout: 120000 });
  await cc.setInputFiles('[data-file]', path.join(OUT, 'office.dxf'));
  await cc.waitForFunction(() => window.cadcraft.doc.layers.has('WALLS'), null, { timeout: 120000 });
  const got = await cc.evaluate(() => { const d = window.cadcraft.doc, all = d.all(); return { layer: d.layers.get('WALLS'), units: d.meta.units, hatch: all.filter((e) => e.type === 'hatch' && !e.solid).map((e) => e.pattern), style: all.filter((e) => e.type === 'text').map((e) => e.style || e.textStyle)[0], wall: all.find((e) => e.layer === 'WALLS') }; });
  ok(/dashed/i.test(got.layer.linetype || '') && got.units === 'meters' && got.hatch.join() === 'AR-B816' && got.style === 'NOTES' && JSON.stringify(got.wall).includes('4000'), 'CadCraft: WALLS dashed, meters, hatch AR-B816, style NOTES, coordinates near 500000, 4000000', JSON.stringify(got).slice(0, 600));
  await cc.keyboard.type('zoom\n');
  await cc.keyboard.type('e\n');
  await cc.waitForTimeout(2000);
  await shot(cc, 'mw707-04-cadcraft');
  for (const line of ['zoom', 'c', '500001,4000000.6', '2.5']) await cc.keyboard.type(line + '\n');
  await cc.waitForTimeout(2000);
  await shot(cc, 'mw707-06-cadcraft-near');
  ok(!ccErrors.length, 'CadCraft: no page errors', ccErrors.join(' | '));
  await cc.close();
  await page.bringToFront();

  console.log('== 2. the default with the setup in the project');
  const plain = await savePlan('dxf', 'geo-default.dxf');
  const di = await inspect(plain);
  ok(di.units === 'millimeters' && di.layers.includes('A-WALL') && !di.layers.includes('WALLS') && !di.hatches.length && !/NOTES|AR-B816/.test(plain.toString('latin1')), 'Default layers: BimCraft\'s own, in mm, at the project origin, no hatch name');

  console.log('== 3. the drawing set and the sheet set with "Office"');
  await openSheets();
  const set = await saveSet('set-office.dxf', 'Office');
  const si = await inspect(set);
  console.log('  set: ' + JSON.stringify(si));
  ok(si.units === 'meters' && si.layers.includes('WALLS') && !si.layers.includes('A-WALL') && /dashed/i.test(si.walls?.linetype || '') && si.textStyles.includes('NOTES') && si.hatches.includes('AR-B816') && Math.abs(si.box[0] - E0) < 100, 'the drawing set: Office layers, meters, shared coordinates');
  const zip = unzip(await publish('sheets-office.zip', 'Office'));
  const files = [];
  for (const f of zip) files.push({ name: f.name, ...(await inspect(f.data)) });
  ok(files.length === 4 && files.every((f) => f.units === 'meters' && !f.layers.includes('A-WALL')), files.length + ' sheet files, all in meters with no A-WALL layer: ' + files.map((f) => f.name).join(', '));
  const walled = files.filter((f) => f.layers.includes('WALLS'));
  ok(walled.length >= 1 && walled.every((f) => f.walls.color === 1 || /red|#ff0000|aci:1/i.test(String(f.walls.color))), walled.length + ' of them have walls, each on the Office layer WALLS', JSON.stringify(walled[0]?.walls));
  ok(zip.every((f) => f.data.toString('latin1').includes('NOTES') || !/AcDbText\r\n/.test(f.data.toString('latin1'))), 'every sheet file with text uses NOTES');
  await shot(page, 'mw707-05-sheetset');
  await page.click('[data-res-shclose]');

  console.log('== the model saved, for the assistant tool and the command line');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  await dl.saveAs(path.join(OUT, 'office-model.ifc'));
  const saved = fs.readFileSync(path.join(OUT, 'office-model.ifc'));
  ok(saved.toString('latin1').includes('CadCraft_ExportSetups') && saved.toString('latin1').includes('AR-B816'), 'the saved model holds the setup');
} catch (e) { ok(false, 'ran to the end', e.stack || e); await shot(page, 'mw707-fail').catch(() => {}); }
// the test machine's own request throttle (many runs share it) is not the build's error
for (let i = L.problems.length - 1; i >= 0; i--) if (/status of 429/.test(L.problems[i])) L.problems.splice(i, 1);
const code = L.done();
await L.close();
if (!gpu.remote) console.log('files in ' + OUT);
process.exit(code);
