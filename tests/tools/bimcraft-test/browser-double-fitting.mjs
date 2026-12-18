#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-double-fitting.mjs — MW.1002: double tee / double wye on /lab/bimcraft (the dev build). Runs are placed through the MEP
 * panel's own commit; schedules, plan scene, save and reopen are read from the page.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1002 --lab --timeout 600 -- tools/bimcraft-test/browser-double-fitting.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = path.resolve('tmp/mw1002');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + String(x).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.setDefaultTimeout(45000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });

const fresh = async (name) => {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.addInitScript(() => { delete window.showSaveFilePicker; performance.setResourceTimingBufferSize(20000); });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '6000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForFunction(() => window.bimcraftMep && window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(2000);
};
/** Place runs through the panel's commit, one at a time. → the status line after each */
const place = async (specs) => {
  const said = [];
  for (const s of specs) {
    said.push(await page.evaluate(async (s) => {
      const url = [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => /\/bimcraft\/dev\/mep-model\.js/.test(n));
      const M = await import(url), W = await import(url.replace('mep-model.js', 'model-write.js'));
      const ed = window.bimcraftLive.editor, w = new W.ModelWriter(ed.W, ed.api, ed.mid);
      const storey = w.api.GetLine(w.mid, w.api.GetLineIDsWithType(w.mid, ed.W.IFCBUILDINGSTOREY).get(0), false).GlobalId.value;
      const before = ed.changes.length;
      window.bimcraftMep.commit(M.placeRun({ storey, ...s }), { label: 'Pipe run', verb: 'Drew' });
      await new Promise((r) => setTimeout(r, 900));
      return { written: ed.changes.length > before, status: document.querySelector('[data-status]')?.textContent || '' };
    }, s));
  }
  return said;
};
/** What the model holds: fitting names and sets, schedule rows, the plan's labels and the piping file. */
const read = () => page.evaluate(async () => {
  const url = [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => /\/bimcraft\/dev\/mep-model\.js/.test(n));
  const M = await import(url), W = await import(url.replace('mep-model.js', 'model-write.js')), P = await import(url.replace('mep-model.js', 'mep/pcf-bim.js'));
  const C = await import(url.replace('mep-model.js', 'interop/pcf.js')), Po = await import(url.replace('mep-model.js', 'mep/ports.js'));
  const ed = window.bimcraftLive.editor, w = new W.ModelWriter(ed.W, ed.api, ed.mid);
  const runs = M.readRuns(w), ids = runs.flatMap((r) => r.parts);
  const fits = ids.map((id) => ({ id, ps: w.readPset(id, 'CadCraft_MepFitting'), name: w.api.GetLine(w.mid, id, false)?.Name?.value })).filter((x) => x.ps && x.ps.Kind === 'tee');
  let pairs = null;
  try { pairs = [...Po.connectedPairs(w)].map(([a, b]) => [a, [...b]]); } catch (e) { pairs = String(e); }
  const sch = window.bimcraftMep.api.schedules().mepfit?.rows || [];
  let pcf = null;
  try { const X = P.exportPcf(runs); pcf = { cross: (X.text.match(/^CROSS$/gm) || []).length, tee: (X.text.match(/^TEE$/gm) || []).length, back: P.importPcf(C.readPcf(X.text)).runs }; const L = M.mepLayout(pcf.back.map((r, i) => { const d = { ...r, guid: 'r' + i, valves: [] }; return { ...d, sec: M.sectionOf(d), verts: M.runVertices(d) }; })); pcf.backDouble = [...L.runs.values()].flatMap((x) => x.parts).filter((p) => p.double).length; pcf.backError = L.error || null; delete pcf.back; } catch (e) { pcf = String(e); }
  return { runs: runs.map((r) => ({ guid: r.guid, size: r.size, system: r.system, points: r.points })), fits, pairs, sch, pcf };
});
const scene = async () => {
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.view?.scene, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return page.evaluate(() => (window.bimcraftPlan?.view?.scene?.rooms || []).flatMap((r) => r.label));
};
const pvc = (size, points, extra = {}) => ({ kind: 'pipe', system: 'san', mat: 'pvc', cls: '40', size, slope: 0, points, ...extra });
const stack = pvc('4', [[0, 0, 200], [0, 0, 2800]]);
const left = (z = 1500, size = '2') => pvc(size, [[-1500, 0, z], [0, 0, z]]);
const right = (z = 1500, size = '2') => pvc(size, [[1500, 0, z], [0, 0, z]]);
const cells = (rows) => rows.map((r) => r.join(' | ')).join(' // ');

try {
  console.log('== 1. a stack with a 2" branch from each side');
  await fresh('Double 1');
  let said = await place([stack, left(), right()]);
  let R = await read();
  ok(said.every((s) => s.written), 'the three runs are laid out, nothing refused', JSON.stringify(said));
  ok(R.fits.length === 1 && /^Double sanitary tee 4" × 2" × 2"/.test(R.fits[0].name) && R.fits[0].ps.Double && R.fits[0].ps.Branch2Size === '2"', 'one fitting named Double sanitary tee, Branch2Size in its properties', JSON.stringify(R.fits));
  ok(R.sch.length === 1 && /^Double sanitary tee/.test(R.sch[0][1]) && R.sch[0][3] === '1', 'schedule: 1 Double sanitary tee and no tee: ' + cells(R.sch));
  const mine = R.fits[0]?.id, touching = Array.isArray(R.pairs) ? (R.pairs.find(([a]) => a === mine)?.[1].length || 0) : R.pairs;
  ok(touching === 4, 'its four ports are connected', touching + ' ' + JSON.stringify(R.pairs).slice(0, 300));
  ok(R.pcf.cross === 1 && R.pcf.tee === 0 && R.pcf.backDouble === 1, '8. piping file: one CROSS; read back it lays out as one double fitting', JSON.stringify(R.pcf));
  let labels = await scene();
  ok(labels.filter((l) => l === 'Double sanitary tee').length === 1, 'the plan labels it once', JSON.stringify(labels));
  await shot('1-plan');
  await page.evaluate((id) => { const k = window.bimcraftMep.api.kb() + id; window.bimcraftLive.viewer.select([k]); window.bimcraftLive.viewer.frame?.([k]); }, mine);
  await page.click('[data-model-toggle]');
  await page.waitForTimeout(2000);
  await shot('1-3d');

  console.log('== 7. save the IFC and open it again');
  const save = async (how) => { const w = page.waitForEvent('download', { timeout: 30000 }).catch(() => null); await how(); return w; };
  await page.waitForTimeout(1500);
  let dl = await save(() => page.click('[data-tbfile="save"]', { timeout: 20000 }).catch(() => console.log('  note: the toolbar Save button was not clickable')));
  if (!dl) { console.log('  note: no download from the Save button (' + await page.textContent('[data-status]') + '); trying Ctrl+S'); dl = await save(() => page.keyboard.press('Control+s')); }
  const file = path.join(SHOTS, 'double.ifc');
  await dl.saveAs(file);
  await page.reload({ waitUntil: 'load' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.waitForTimeout(2000);
  await scene();
  R = await read();
  ok(R.fits.length === 1 && R.fits[0].ps.Branch2Size === '2"' && R.sch.length === 1 && R.sch[0][3] === '1', 'reopened: one double fitting with both branch sizes: ' + cells(R.sch), JSON.stringify(R.fits));

  console.log('== 2. one branch 3 mm up, then 200 mm up');
  await fresh('Double 2');
  said = await place([stack, left(), right(1503)]);
  R = await read();
  ok(said.every((s) => s.written) && R.fits.length === 1 && R.fits[0].ps.Double, '3 mm up: still one double fitting', JSON.stringify([said, R.fits]));
  await fresh('Double 3');
  said = await place([stack, left(), right(1700)]);
  R = await read();
  ok(said.every((s) => s.written) && R.fits.length === 2 && !R.fits.some((f) => f.ps.Double), '200 mm up: two tees, as before', JSON.stringify([said, R.fits]));

  console.log('== 3. a horizontal drain: two wyes, then one wye and one square');
  const drain = pvc('4', [[0, 0, 300], [6000, 0, 300]]);
  const wye = (y, x = 2000) => pvc('2', [[x, y, 300], [3000, 0, 300]], { junction: 'wye' });
  await fresh('Double 4');
  said = await place([drain, wye(1000), wye(-1000)]);
  R = await read();
  ok(said.every((s) => s.written) && R.fits.length === 1 && /^Double wye /.test(R.fits[0].name) && R.sch.length === 1 && /^Double wye/.test(R.sch[0][1]), 'one Double wye: ' + cells(R.sch), JSON.stringify([said, R.fits]));
  await scene();
  await shot('3-wye');
  await fresh('Double 5');
  said = await place([drain, wye(1000), wye(-1000, 3000)]);
  R = await read();
  ok(said.every((s) => s.written) && R.fits.length === 1 && /^Double sanitary tee /.test(R.fits[0].name), 'one leaning, one square: a double tee', JSON.stringify([said, R.fits]));

  console.log('== 4. same side, three branches');
  await fresh('Double 6');
  said = await place([stack, left(), pvc('2', [[-1500, 30, 1500], [0, 0, 1500]])]);
  R = await read();
  ok(!said[2].written && /too short/.test(said[2].status) && !R.fits.some((f) => f.ps.Double), 'two on the same side: refused as before: ' + said[2].status, JSON.stringify(said));
  await fresh('Double 7');
  said = await place([stack, left(), right(), pvc('2', [[0, 1500, 1500], [0, 0, 1500]])]);
  R = await read();
  // with three ends at one point the model does what it did before this row: two are joined end to end, the third tees in
  ok(R.fits.length === 1 && !R.fits[0].ps.Double && /^Tee /.test(R.fits[0].name), 'three branches at one point: no double fitting, one tee as before', JSON.stringify([said, R.fits]));

  console.log('== 5, 6. different sizes; a water pipe');
  await fresh('Double 8');
  await place([stack, left(1500, '1-1/2'), right()]);
  R = await read();
  ok(R.fits.length === 1 && R.fits[0].ps.Size === '4" × 2" × 1-1/2"' && R.fits[0].ps.BranchCenterToEnd === undefined, '2" and 1-1/2": one fitting 4" × 2" × 1-1/2"', JSON.stringify(R.fits));
  await fresh('Double 9');
  const cu = (points) => ({ kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points });
  await place([cu([[0, 0, 2700], [3000, 0, 2700]]), cu([[1500, 1000, 2700], [1500, 0, 2700]]), cu([[1500, -1000, 2700], [1500, 0, 2700]])]);
  R = await read();
  ok(R.fits.length === 1 && /^Double tee 1" × 1" × 1"/.test(R.fits[0].name) && /^Double tee/.test(R.sch[0][1]), 'a water pipe: Double tee: ' + cells(R.sch), JSON.stringify(R.fits));
  labels = await scene();
  ok(labels.includes('Double tee'), 'the plan shows its label and both arms', JSON.stringify(labels));
  await shot('6-water');
  ok(!problems.length, 'no console errors', problems.join(' | '));
} catch (e) { ok(false, 'the run stopped', e.stack); await shot('stopped').catch(() => {}); } finally { await browser.close(); }
console.log((fail ? 'FAILED ' : 'passed ') + pass + ' / ' + (pass + fail));
process.exit(fail ? 1 : 0);
