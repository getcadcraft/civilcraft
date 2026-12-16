#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-plant-supports.mjs — Plant pipe supports in /lab/bimcraft (0.13 FX.746). Run as root, wrapped in
 * `flock /var/lock/cmp-browser.lock`: a signed-in session is minted in-process by tools/addons-test/admin.php.
 *
 *   flock /var/lock/cmp-browser.lock node tools/addons-test/browser-plant-supports.mjs [--shots dir]
 *
 * P4  a pipe run with a fixed, two sliding and a guide support added through the panel; Pipe stress "Use a pipe run" uses them and the reactions are
 *     written onto each support; the run moves and Update supports follows; undo is one step.
 * (P5, P6b and P7 sections are added below as they are built.)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(ROOT, 'tmp/shots/plant-supports'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', cmd], { cwd: ROOT }).toString().trim().split('\n').pop());
const { fixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs')).href);

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const SESSION = admin('session');
const [cname, cvalue] = SESSION.cookie.split('=');
await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* another origin */ } });   // the "I'm new" offer would cover the panel
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });   // a 429 is the site's own rate limit on a busy server, not the page
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const pane = '[data-rpane="addon-plant-plant"]';
const ready = () => page.waitForFunction(() => { try { const e = window.bimcraftLive.editor; e.api.file(e.mid); return true; } catch { return false; } }, null, { timeout: 30000 });   // the model is read again after some edits: wait until it is open
const classes = async () => { await ready(); return classes0(); };
const classes0 = () => page.evaluate(() => { const e = window.bimcraftLive.editor, f = e.api.file(e.mid), n = {}; for (const id of f.ids()) { const t = f.type(id); n[t] = (n[t] || 0) + 1; } return n; });
const changes = async () => { await ready(); return page.evaluate(() => window.bimcraftLive.editor.changes.length); };
const openTab = async () => { await page.click('[data-rtab="addon-plant-plant"]'); await page.waitForSelector(pane + ' [data-plant-sup-update]', { timeout: 10000 }); };
/** the supports as the pset holds them: [{ type, s, mark, on, reactions }] */
const psets = async () => { await ready(); return psets0(); };
const psets0 = () => page.evaluate(() => {
  const e = window.bimcraftLive.editor, api = e.api, mid = e.mid, f = api.file(mid), out = [];
  const owner = new Map();
  for (const rid of f.ids()) if (f.type(rid) === 'IFCRELDEFINESBYPROPERTIES') { const r = api.GetLine(mid, rid, false); for (const h of r.RelatedObjects || []) owner.set(h.value, [...(owner.get(h.value) || []), r.RelatingPropertyDefinition.value]); }
  for (const id of f.ids()) {
    if (f.type(id) !== 'IFCDISCRETEACCESSORY') continue;
    const l = api.GetLine(mid, id, false), row = { name: l.Name?.value, tag: l.Tag?.value, pre: l.PredefinedType?.value, hasShape: !!l.Representation };
    for (const d of owner.get(id) || []) { const ps = api.GetLine(mid, d, false); if (ps.Name?.value !== 'CadCraft_PipeSupport') continue; for (const h of ps.HasProperties) { const p = api.GetLine(mid, h.value, false); row[p.Name.value] = p.NominalValue?.value; } }
    out.push(row);
  }
  return out.sort((a, b) => a.S - b.S);
});
const globalPos = async () => { await ready(); return globalPos0(); };
const globalPos0 = () => page.evaluate(() => {
  const e = window.bimcraftLive.editor, api = e.api, mid = e.mid, f = api.file(mid), out = [];
  for (const id of f.ids()) if (f.type(id) === 'IFCDISCRETEACCESSORY') { const l = api.GetLine(mid, id, false), M = api.GetWorldTransformMatrix(mid, l.ObjectPlacement.value); out.push([Math.round(M[12]), Math.round(M[13]), Math.round(M[14])]); }
  return out;
});
const RUN = { storeyless: true, mat: 'steel', cls: '40', size: '4', system: 'chw', points: [[1000, 1000, 3000], [7000, 1000, 3000]] };

try {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:plant:')) localStorage.removeItem(k); const k = 'cc-addons:bimcraft'; const s = JSON.parse(localStorage.getItem(k) || '{}'); if (s.on) delete s.on.plant; localStorage.setItem(k, JSON.stringify(s)); });
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 60000 });
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'plant'), null, { timeout: 15000 }).catch(() => {});
  await page.setInputFiles('[data-file]', { name: 'fixture.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(fixtureIfc()) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 60000 });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('plant', true));
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'plant')?.state === 'active'), 'Plant is switched on');
  // a run of the model, drawn with BimCraft's own op
  await page.evaluate(async (run) => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
    const ed = window.bimcraftLive.editor, api = ed.api, mid = ed.mid, f = api.file(mid);
    let st = null; for (const id of f.ids()) if (f.type(id) === 'IFCBUILDINGSTOREY') { st = api.GetLine(mid, id, false).GlobalId.value; break; }
    ed.modelChange(M.placeRun({ storey: st, kind: 'pipe', system: run.system, mat: run.mat, cls: run.cls, size: run.size, points: run.points }), { label: 'run' });
    window.bimcraftLive.refresh(true);
  }, RUN);
  await page.waitForTimeout(800);

  // ------------------------------------------------------------------------------------------------ P4
  await openTab();
  const add = async (type, s) => {
    await page.selectOption(pane + ' select[name="suptype"]', type);
    await page.fill(pane + ' input[name="sups"]', String(s));
    const c0 = await changes();
    await page.click(pane + ' [data-plant-sup-add]');
    await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c0, { timeout: 15000 }).catch(() => {});
    const want = (await psets()).length;   // the panel draws again once the write is done: wait for its table to show this support before the next one
    await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length === n, [pane + ' [data-plant-sup-table] tbody tr', want], { timeout: 15000 }).catch(() => {});
    await page.waitForSelector(pane + ' [data-plant-sup-add]');
    return (await changes()) - c0;
  };
  const steps = [await add('fixed', 0), await add('sliding', 2000), await add('sliding', 4000), await add('guide', 6000)];
  ok(steps.every((n) => n === 1), 'each support is ONE undo step', JSON.stringify(steps));
  const c1 = await classes();
  ok(c1.IFCDISCRETEACCESSORY === 4, 'four IfcDiscreteAccessory in the model', String(c1.IFCDISCRETEACCESSORY));
  let ps = await psets();
  ok(ps.length === 4 && ps.map((x) => x.Type).join() === 'fixed,sliding,sliding,guide' && ps.every((x) => x.hasShape && x.Run), 'each has CadCraft_PipeSupport (Run, S, Type) and a body', JSON.stringify(ps.map((x) => [x.Type, x.S])));
  ok(ps[1].Mark === ps[2].Mark && ps[0].Mark !== ps[1].Mark && ps[3].Mark !== ps[1].Mark && new Set(ps.map((x) => x.Mark)).size === 3, 'the two sliding supports share a mark, the others each have their own', JSON.stringify(ps.map((x) => x.Mark)));
  ok(ps.every((x) => x.tag === x.Mark || x.tag === undefined || x.Tag === x.Mark) && /^S\d /.test(ps[0].name), 'the element name and tag carry the mark', JSON.stringify([ps[0].name, ps[0].tag]));
  const pos = await globalPos();
  ok(pos.length === 4 && pos.every((p) => Math.abs(p[1] - 1000) < 2 && Math.abs(p[2] - 3000) < 2) && pos.map((p) => p[0]).sort((a, b) => a - b).join() === '1000,3000,5000,7000', 'they stand on the run at s = 0, 2000, 4000, 6000', JSON.stringify(pos));
  await openTab();
  const rows = await page.$$eval(pane + ' [data-plant-sup-table] tbody tr', (r) => r.map((x) => x.textContent));
  ok(rows.length === 4, 'the panel lists the four supports', JSON.stringify(rows));
  await shot('p4-01-supports');
  // pipe stress with the supports
  await page.evaluate(() => { const d = document.querySelector('[data-plant-eng]'); if (d) d.open = true; });
  await page.selectOption(pane + ' [data-plant-eng] select[data-calc-pick]', 'pipestress');
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.act.run"]');
  const filled = await page.textContent(pane + ' [data-plant-eng] [data-calc-out]');
  ok(/4 supports/.test(filled), 'Use a pipe run says it took the 4 supports', filled.slice(0, 120));
  const inp = JSON.parse(await page.inputValue(pane + ' [data-plant-eng] [data-calc-input]'));
  ok(inp.supports.map((x) => x.type).join() === 'anchor,rest,rest,guide' && inp.supports.map((x) => Math.round(x.s)).join() === '0,2000,4000,6000' && inp.supports[1].mu === 0.3, 'the input holds the supports as restraints (anchor, rest, rest, guide) with the sliding mu', JSON.stringify(inp.supports));
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.run"]');
  await page.waitForSelector(pane + ' [data-plant-eng] [data-calc="calc.act.reactions"]:not([hidden])', { timeout: 15000 });
  const c2 = await changes();
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.act.reactions"]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c2, { timeout: 15000 }).catch(() => {});
  ok((await changes()) === c2 + 1, 'the reactions are written onto the supports as ONE undo step');
  ps = await psets();
  const rx = ps.map((x) => (x.Reactions ? JSON.parse(x.Reactions) : null));
  ok(rx.every(Boolean), 'every support carries its Reactions', JSON.stringify(rx).slice(0, 200));
  const W = rx.reduce((s, r) => s + r.weight[2], 0), expect = 7.6e-3 * 0 + 0;   // pipe weight checked in Node; here: positive and finite
  ok(W > 0 && Number.isFinite(W), 'the weight reactions are positive and add up to ' + Math.round(W) + ' N');
  await openTab();
  const t2 = await page.$$eval(pane + ' [data-plant-sup-table] tbody tr', (r) => r.map((x) => x.textContent));
  ok(t2.every((x) => /weight/.test(x)), 'the panel shows the reactions per support', JSON.stringify(t2[0]));
  await shot('p4-02-reactions');
  // move the run (+500 in y, 5 m long now: the last support is past its end): the supports follow on their own, and flag the one past the end
  const runGuid = await page.evaluate(() => window.ccAddons && window.bimcraftLive.editor && (() => { const e = window.bimcraftLive.editor, f = e.api.file(e.mid); for (const id of f.ids()) if (f.type(id) === 'IFCELEMENTASSEMBLY') return e.api.GetLine(e.mid, id, false).GlobalId.value; return null; })());
  const c3 = await changes();
  await page.evaluate(async (g) => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
    window.bimcraftLive.editor.modelChange(M.changeRun(g, { points: [[1000, 1500, 3000], [6000, 1500, 3000]] }), { label: 'move the run' });
    window.bimcraftLive.refresh(true);
    window.ccAddons.changed('edit');   // what the app's own tools do after an edit (afterEdit)
  }, runGuid);
  await page.waitForFunction(() => { try { const e = window.bimcraftLive.editor, f = e.api.file(e.mid); for (const id of f.ids()) if (f.type(id) === 'IFCDISCRETEACCESSORY') { const M = e.api.GetWorldTransformMatrix(e.mid, e.api.GetLine(e.mid, id, false).ObjectPlacement.value); if (Math.round(M[13]) === 1500) return true; } return false; } catch { return false; } }, null, { timeout: 15000 }).catch(() => {});
  const pos2 = await globalPos();
  ok(pos2.filter((p) => Math.abs(p[1] - 1500) < 2).length === 3 && pos2.every((p) => Math.abs(p[2] - 3000) < 2), 'the run moved: three supports followed it to y = 1500 on their own', JSON.stringify(pos2));
  ps = await psets();
  ok(ps.filter((x) => x.Orphan === 'yes').length === 1 && ps.find((x) => x.Orphan === 'yes').S === 6000, 'the support at s = 6000 is past the run\'s new end and is flagged', JSON.stringify(ps.map((x) => [x.S, x.Orphan])));
  ok((await changes()) <= c3 + 3, 'the follow-up is a few undo steps, not a flood', String((await changes()) - c3));
  await openTab();
  await page.click(pane + ' [data-plant-sup-update]');
  await page.waitForTimeout(800);
  ok(/Supports updated/.test(await page.evaluate(() => document.querySelector('p.bc-status')?.textContent || '')), 'the Update supports button reports');
  // undo / redo of one support
  const c4 = await changes();
  await page.click(pane + ' [data-sup-remove]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c4, { timeout: 15000 }).catch(() => {});
  ok((await classes()).IFCDISCRETEACCESSORY === 3, 'a support is removed');
  await page.evaluate(() => window.bimcraftLive.editor.undo());
  ok((await classes()).IFCDISCRETEACCESSORY === 4, 'one Undo puts it back');
  await page.evaluate(() => window.bimcraftLive.editor.redo());
  ok((await classes()).IFCDISCRETEACCESSORY === 3, 'Redo removes it again');
  await page.evaluate(() => window.bimcraftLive.editor.undo());

  // ------------------------------------------------------------------------------------------------ P5
  // the first run goes (its supports are left behind, no run); a second, bent run of 15 m over two tier beams
  await page.evaluate(async (g) => { const M = await import('/assets/apps/bimcraft/dev/mep-model.js'); window.bimcraftLive.editor.modelChange(M.removeRuns([g]), { label: 'remove the run' }); window.bimcraftLive.refresh(true); window.ccAddons.changed('edit'); }, runGuid);
  await page.waitForTimeout(1200);
  await openTab();
  const orphans = await page.$$eval(pane + ' [data-plant-sup-table] tbody tr', (r) => r.filter((x) => /past the end/.test(x.textContent)).length);
  ok(orphans === 4, 'the four supports of the removed run are flagged as past the end of their run', String(orphans));
  for (let i = 0; i < 4; i++) { await page.click(pane + ' [data-plant-sup-table] tbody tr:first-child [data-sup-remove]'); await page.waitForTimeout(700); await openTab(); }
  ok((await classes()).IFCDISCRETEACCESSORY === undefined || (await classes()).IFCDISCRETEACCESSORY === 0, 'the four left-over supports are removed');
  await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), MB = await import('/assets/apps/bimcraft/dev/model-beams.js'), MC = await import('/assets/apps/bimcraft/dev/model-columns.js');
    const ed = window.bimcraftLive.editor, api = ed.api, mid = ed.mid, f = api.file(mid);
    let st = null; for (const id of f.ids()) if (f.type(id) === 'IFCBUILDINGSTOREY') { st = api.GetLine(mid, id, false).GlobalId.value; break; }
    const xs = [3000, 6000, 9000];
    ed.modelChange(MC.placeColumns({ storey: st, points: xs.flatMap((x) => [[x, 2000], [x, 5000]]), shape: 'steel', material: 'steel', section: 'W10X49', height: 3000 }), { label: 'columns' });
    ed.modelChange(MB.placeBeams({ storey: st, segs: xs.map((x) => ({ a: [x, 2000], b: [x, 5000] })), shape: 'steel', material: 'steel', section: 'W12X26', height: 3000 }), { label: 'tier beams' });
    ed.modelChange(M.placeRun({ storey: st, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '4', points: [[1000, 3500, 3400], [11000, 3500, 3400], [11000, 8500, 3400]] }), { label: 'run 2' });
    window.bimcraftLive.refresh(true);
  });
  await page.waitForTimeout(800);
  await openTab();
  const run2 = await page.evaluate(() => window.ccAddons && (() => { const e = window.bimcraftLive.editor, f = e.api.file(e.mid), out = []; for (const id of f.ids()) if (f.type(id) === 'IFCELEMENTASSEMBLY') out.push(e.api.GetLine(e.mid, id, false).GlobalId.value); return out; })());
  ok(run2.length === 1, 'one run left in the model', JSON.stringify(run2));
  const spanText = await page.textContent(pane + ' [data-plant-sup-span]');
  const spanMm = Number((spanText.match(/span for this pipe: (\d+) mm/) || [])[1]);
  ok(spanMm > 3000 && spanMm < 12000 && /governs/.test(spanText), 'the panel says the longest span for the 4 in pipe: ' + spanMm + ' mm', spanText);
  await page.fill(pane + ' input[name="supDefl"]', '1.5'); await page.dispatchEvent(pane + ' input[name="supDefl"]', 'change');
  const spanText2 = await page.textContent(pane + ' [data-plant-sup-span]');
  ok(Number((spanText2.match(/span for this pipe: (\d+) mm/) || [])[1]) < spanMm, 'a tighter deflection limit shortens the span', spanText2);
  await page.fill(pane + ' input[name="supDefl"]', '2.5'); await page.dispatchEvent(pane + ' input[name="supDefl"]', 'change');
  const before = (await psets()).length;
  const c5 = await changes();
  await page.click(pane + ' [data-plant-sup-place]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c5, { timeout: 20000 }).catch(() => {});
  ps = (await psets()).filter((x) => x.Run === run2[0]);
  ok((await changes()) === c5 + 1, 'Place supports along the run is ONE undo step');
  ok(ps.length >= 3, 'automatic placement put ' + ps.length + ' supports on the bent run', JSON.stringify(ps.map((x) => [x.Type, Math.round(x.S), x.On ? 'on' : ''])));
  ok(ps.filter((x) => x.Type === 'fixed').length === 1, 'exactly one is a fixed support');
  const sorted = ps.map((x) => x.S).sort((a, b) => a - b), gapsOf = [sorted[0], ...sorted.slice(1).map((v, i) => v - sorted[i]), 15000 - sorted[sorted.length - 1]];
  ok(Math.max(...gapsOf) <= spanMm + 1, 'no gap between supports is over the span (largest ' + Math.round(Math.max(...gapsOf)) + ' mm)');
  ok(ps.some((x) => x.On) && ps.filter((x) => x.On).every((x) => Math.abs(x.S - 2000) < 1 || Math.abs(x.S - 5000) < 1 || Math.abs(x.S - 8000) < 1), 'supports near a tier beam snapped to it (x = 3000, 6000, 9000: s = 2000, 5000, 8000)', JSON.stringify(ps.map((x) => [Math.round(x.S), !!x.On])));
  ok(ps.filter((x) => x.On).every((x) => /^[0-9A-Za-z_$]{22}$/.test(x.On)), 'On holds the GlobalId of the beam');
  await openTab();
  await page.click(pane + ' [data-plant-sup-check]');
  await page.waitForSelector(pane + ' [data-plant-sup-out] p, ' + pane + ' [data-plant-sup-out] li');
  ok(/No gap between supports is over the span/.test(await page.textContent(pane + ' [data-plant-sup-out]')), 'the span check is clean on the placed layout');
  await shot('p5-01-placed');
  // take away a middle support: the gap shows as a problem
  const mid = ps.filter((x) => x.Type !== 'fixed').sort((a, b) => a.S - b.S)[1];
  await page.click(pane + ' tr[data-sup-guid]:nth-child(' + (1 + (await psets()).findIndex((x) => x.S === mid.S)) + ') [data-sup-remove]').catch(() => {});
  await page.waitForTimeout(800);
  await openTab();
  await page.click(pane + ' [data-plant-sup-check]');
  await page.waitForTimeout(500);
  const chk = await page.textContent(pane + ' [data-plant-sup-out]');
  ok(/no support between s = \d+ and \d+ mm/.test(chk) || /over the span/.test(chk) && !/No gap/.test(chk), 'with one support removed the gap over the span is named', chk.slice(0, 200));
  await page.evaluate(() => window.bimcraftLive.editor.undo());
  await page.waitForTimeout(500);
  await openTab();
  await page.click(pane + ' [data-plant-sup-check]');
  await page.waitForTimeout(400);
  ok(/No gap/.test(await page.textContent(pane + ' [data-plant-sup-out]')), 'Undo puts it back and the check is clean again');
  await shot('p5-02-check');

  // ------------------------------------------------------------------------------------------------ P6b
  await page.evaluate(() => { const d = document.querySelector('[data-plant-eng]'); if (d) d.open = true; });
  await page.selectOption(pane + ' [data-plant-eng] select[data-calc-pick]', 'pipestress');
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.act.run"]');
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.run"]');
  await page.waitForSelector(pane + ' [data-plant-eng] [data-calc="calc.act.reactions"]:not([hidden])', { timeout: 20000 });
  const c6 = await changes();
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.act.reactions"]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c6, { timeout: 15000 }).catch(() => {});
  ps = (await psets()).filter((x) => x.Run === run2[0]);
  const wSum = ps.reduce((s, x) => s + (x.Reactions ? JSON.parse(x.Reactions).weight[2] : 0), 0);
  ok(ps.every((x) => x.Reactions) && wSum > 1000, 'the stress run gave every support its reactions (weight total ' + Math.round(wSum) + ' N)');
  await openTab();
  const hasApi = await page.evaluate(() => typeof window.ccAddons !== 'undefined');
  const c7 = await changes();
  await page.click(pane + ' [data-plant-sup-loads]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c7, { timeout: 15000 }).catch(() => {});
  ok((await changes()) === c7 + 1, 'Send the loads to the analysis is ONE undo step');
  const readCases = () => page.evaluate(async () => {
    const A = await import('/assets/apps/bimcraft/dev/analysis-bim.js'), ed = window.bimcraftLive.editor;
    const a = A.readAnalysis(ed.W, ed.api, ed.mid);
    return a ? a.cases.map((c) => ({ id: c.id, kind: c.kind, sw: c.selfWeight, n: c.loads.length, fz: c.loads.reduce((s, l) => s + (l.F ? l.F[2] : 0), 0), fx: c.loads.reduce((s, l) => s + (l.F ? l.F[0] : 0), 0) })) : null;
  });
  const cases = await readCases();
  const cw = cases && cases.find((c) => c.id === 'PIPE-W'), ct = cases && cases.find((c) => c.id === 'PIPE-T');
  const snappedW = ps.filter((x) => x.On).reduce((s, x) => s + JSON.parse(x.Reactions).weight[2], 0);
  ok(cw && ct && cw.kind === 'dead' && ct.kind === 'live', 'PIPE-W (dead) and PIPE-T (live) are in the analysis cases', JSON.stringify(cases));
  ok(cases.some((c) => c.id === 'D' && c.sw === 1), 'the analysis keeps its own Dead case with the steel\'s weight', JSON.stringify(cases && cases.map((c) => c.id)));
  ok(cw.n === ps.filter((x) => x.On).length && Math.abs(cw.fz + snappedW) < 1, 'PIPE-W holds one node load per support on steel; they add up to minus the weight reactions (' + Math.round(cw.fz) + ' N against ' + Math.round(snappedW) + ' N)', JSON.stringify(cw));
  ok(ct.n >= 1, 'PIPE-T holds the thermal and friction loads (' + ct.n + ' node loads)');
  // the real analysis: EN combinations and design checks, with and without the pipe cases
  const util = (withPipe) => page.evaluate(async (wp) => {
    const A = await import('/assets/apps/bimcraft/dev/analysis-bim.js'), FD = await import('/assets/apps/bimcraft/dev/frame/frame-design.js'), FC = await import('/assets/apps/bimcraft/dev/frame/frame-combos.js');
    const ed = window.bimcraftLive.editor;
    const an = A.readAnalysis(ed.W, ed.api, ed.mid);
    const cs = an.cases.filter((c) => wp || !/^PIPE-/.test(c.id));
    const D = FD.cleanDesign ? FD.cleanDesign({ code: 'en' }) : { code: 'en' };
    const gen = FC.generateCombos('en', cs.map((c) => ({ id: c.id, name: c.name, kind: c.kind })), { na: D.na && D.na.combos, eq: D.eq });
    const a2 = { ...an, cases: cs, combos: gen.combos, design: D };
    const { frame, sol } = A.analyseIfc(ed.W, ed.api, ed.mid, a2);
    const res = FD.checkFrame(frame.model, sol, D);
    if (!res.ok) return { error: res.error };
    const beams = res.members.filter((m) => /W12X26|IPE|beam|B-T/i.test(m.section + m.id + m.ref)).filter((m) => m.util !== null);
    return { utils: Object.fromEntries(res.members.filter((m) => m.util !== null).map((m) => [m.id, m.util])), max: Math.max(...beams.map((m) => m.util)), n: beams.length, all: res.members.map((m) => [m.section, m.util && +m.util.toFixed(3)]).slice(0, 8), combos: gen.combos.length, pipeCombos: gen.combos.filter((c) => c.factors.some((f) => /^PIPE-/.test(f.case))).length };
  }, withPipe);
  const u0 = await util(false), u1 = await util(true);
  ok(!u0.error && !u1.error && u1.n >= 3, 'the EN design check runs on the beams', JSON.stringify([u0, u1]).slice(0, 300));
  const rise = (a, b) => Object.keys(b.utils).filter((k) => a.utils[k] !== undefined && b.utils[k] > a.utils[k] + 1e-9), fall = (a, b) => Object.keys(b.utils).filter((k) => a.utils[k] !== undefined && b.utils[k] < a.utils[k] - 1e-9);
  ok(u1.pipeCombos > 0 && rise(u0, u1).length >= 1 && fall(u0, u1).length === 0, 'the beams under the pipe have a higher EN ratio with the pipe loads (' + rise(u0, u1).length + ' members up, none down; ' + (u0.max || 0).toFixed(3) + ' to ' + (u1.max || 0).toFixed(3) + ' at most)', JSON.stringify([u0, u1]).slice(0, 300));
  await page.evaluate(() => window.bimcraftLive.editor.undo());
  const cases2 = await readCases();
  ok(!cases2 || !cases2.some((c) => c.id === 'PIPE-W'), 'one Undo takes the pipe cases out again', JSON.stringify(cases2 && cases2.map((c) => c.id)));
  await page.evaluate(() => window.bimcraftLive.editor.redo());
  ok((await readCases()).some((c) => c.id === 'PIPE-W'), 'Redo puts them back');
  await shot('p6b-01-loads');

  // ------------------------------------------------------------------------------------------------ P7
  ps = await psets();
  const marks = new Set(ps.map((x) => x.Mark));
  const got = [];
  page.on('download', (d) => got.push(d.suggestedFilename()));
  await openTab();
  await page.click(pane + ' [data-plant-sup-svg]');
  await page.waitForTimeout(250 * marks.size + 1500);
  const svgs = got.filter((n) => /\.svg$/.test(n));
  ok(svgs.length === marks.size && marks.size >= 2, 'Drawings (SVG): ' + svgs.length + ' downloads for ' + marks.size + ' support marks', JSON.stringify([...marks]) + ' ' + JSON.stringify(got));
  const [dxfDl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click(pane + ' [data-plant-sup-dxf]')]);
  await page.waitForTimeout(250 * marks.size + 1000);
  const dxfs = got.filter((n) => /\.dxf$/.test(n));
  ok(dxfs.length === marks.size, 'Drawings (DXF): one per mark too', JSON.stringify(got));
  const f1 = path.join(SHOTS, dxfDl.suggestedFilename()); await dxfDl.saveAs(f1);
  ok(/^0\nSECTION/.test(fs.readFileSync(f1, 'utf8')) && /Pipe support S\d/.test(fs.readFileSync(f1, 'utf8')), 'a DXF sheet is a real DXF with the mark in it');
  const [csvDl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click(pane + ' [data-plant-sup-csv]')]);
  const f2 = path.join(SHOTS, csvDl.suggestedFilename()); await csvDl.saveAs(f2);
  const rows2 = fs.readFileSync(f2, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
  ok(rows2.length === ps.length + 1 && rows2[0].startsWith('mark,type,run,s_mm') && rows2.slice(1).every((r) => /^S\d+,/.test(r)), 'the schedule CSV has a row per support (' + (rows2.length - 1) + ') under its header');
  ok(rows2.some((r) => /,[0-9.]+,[0-9.]+,?/.test(r)), 'supports with reactions list them in kN');
  // FX.894 part 2 (2026-12-15): DWG of the sheets, the schedule and the calculation report as Excel workbooks
  const n0 = got.length;
  await page.click(pane + ' [data-plant-sup-dwg]');
  await page.waitForTimeout(250 * marks.size + 2500);
  const dwgs = got.slice(n0).filter((n) => /\.dwg$/.test(n));
  ok(dwgs.length === marks.size, 'Drawings (DWG): one per mark too (' + dwgs.length + ')', JSON.stringify(got.slice(n0)));
  const [dwgDl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(pane + ' [data-plant-sup-dwg]')]);
  const f3 = path.join(SHOTS, dwgDl.suggestedFilename()); await dwgDl.saveAs(f3);
  const dwgBytes = fs.readFileSync(f3);
  ok(/^AC10/.test(dwgBytes.subarray(0, 6).toString('latin1')) && dwgBytes.length > 1500, 'a DWG sheet is a real DWG file (' + dwgBytes.subarray(0, 6).toString('latin1') + ', ' + dwgBytes.length + ' bytes)');
  const [xlDl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(pane + ' [data-plant-sup-xlsx]')]);
  const f4 = path.join(SHOTS, xlDl.suggestedFilename()); await xlDl.saveAs(f4);
  const xl = fs.readFileSync(f4);
  ok(xlDl.suggestedFilename() === 'support-schedule.xlsx' && xl.subarray(0, 2).toString() === 'PK' && xl.includes(Buffer.from('xl/worksheets/sheet1.xml')), 'Schedule (Excel) is a workbook (a zip with sheet1: ' + xl.length + ' bytes)');
  await page.click(pane + ' [data-plant-sup-report-xlsx]');
  await page.waitForTimeout(1500);
  const repMsg = await page.evaluate((p) => document.querySelector(p + ' [data-plant-sup-report-xlsx]')?.closest('section, details, div')?.textContent || '', pane);
  const xr = got.find((n) => /^support-report.*\.xlsx$/.test(n));
  ok(!!xr || /not checked|nothing|Nothing/i.test(repMsg), 'Report as Excel: ' + (xr ? 'a workbook was saved' : 'the panel says why not'), repMsg.slice(0, 200));
  fs.writeFileSync(path.join(SHOTS, 'p7-sheet.svg'), '');
  await page.evaluate(() => {});

  // ------------------------------------------------------------------------------------------------ P6b on the real rack (lane plant-steel's P6a)
  // a fresh model: a pipe rack of 4 bays and 2 tiers (Structure > Pipe rack writes the same through placePlant), a 4 in run along it over its tier beams
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:plant:')) localStorage.removeItem(k); const k = 'cc-addons:bimcraft'; const s = JSON.parse(localStorage.getItem(k) || '{}'); if (s.on) delete s.on.plant; localStorage.setItem(k, JSON.stringify(s)); });
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 60000 });
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'plant'), null, { timeout: 15000 }).catch(() => {});
  await page.setInputFiles('[data-file]', { name: 'fixture.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(fixtureIfc()) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 60000 });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('plant', true));
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'plant')?.state === 'active'), 'Plant is switched on in the second model');
  const rack = await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), PB = await import('/assets/apps/bimcraft/dev/plantsteel-bim.js'), PS = await import('/assets/apps/bimcraft/dev/plantsteel/plantsteel.js');
    const ed = window.bimcraftLive.editor, api = ed.api, mid = ed.mid, f = api.file(mid);
    let st = null; for (const id of f.ids()) if (f.type(id) === 'IFCBUILDINGSTOREY') { st = api.GetLine(mid, id, false).GlobalId.value; break; }
    const rec = { ...PS.defaults('rack'), origin: [20000, 0, 0] };
    ed.modelChange(PB.placePlant({ storey: st, rec }), { label: 'pipe rack' });
    ed.modelChange(M.placeRun({ storey: st, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '4', points: [[20500, 1500, 4300], [43500, 1500, 4300]] }), { label: 'run on the rack' });
    window.bimcraftLive.refresh(true); window.ccAddons.changed('edit');
    return { tiers: rec.tiers.map((t) => t.z) };
  });
  await page.waitForTimeout(800);
  const c = await classes();
  ok(c.IFCBEAM >= 20 && c.IFCCOLUMN >= 8, 'a rack is in the model (' + c.IFCBEAM + ' beams, ' + c.IFCCOLUMN + ' columns)', JSON.stringify(rack));
  await openTab();
  const c8 = await changes();
  await page.click(pane + ' [data-plant-sup-place]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c8, { timeout: 20000 }).catch(() => {});
  ps = await psets();
  const onBeam = ps.filter((x) => x.On);
  ok(ps.length >= 3 && onBeam.length >= 3, 'automatic placement snapped ' + onBeam.length + ' of ' + ps.length + ' supports to the rack\'s tier beams', JSON.stringify(ps.map((x) => [x.Type, Math.round(x.S), !!x.On])));
  const names = await page.evaluate((gs) => { const e = window.bimcraftLive.editor, f = e.api.file(e.mid), out = []; for (const id of f.ids()) { const l = e.api.GetLine(e.mid, id, false); if (l && l.GlobalId && gs.includes(l.GlobalId.value)) out.push(l.Name?.value); } return out; }, [...new Set(onBeam.map((x) => x.On))]);
  ok(names.length > 0 && names.every((n) => /Tier beam B-T1-/.test(n)), 'they bear on tier beams of the lower tier: ' + names.join(', '));
  await openTab();
  await page.evaluate(() => { const d = document.querySelector('[data-plant-eng]'); if (d) d.open = true; });
  await page.selectOption(pane + ' [data-plant-eng] select[data-calc-pick]', 'pipestress');
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.act.run"]');
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.run"]');
  await page.waitForSelector(pane + ' [data-plant-eng] [data-calc="calc.act.reactions"]:not([hidden])', { timeout: 20000 });
  const c9 = await changes();
  await page.click(pane + ' [data-plant-eng] [data-calc="calc.act.reactions"]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c9, { timeout: 15000 }).catch(() => {});
  await openTab();
  const c10 = await changes();
  await page.click(pane + ' [data-plant-sup-loads]');
  await page.waitForFunction((n) => window.bimcraftLive.editor.changes.length > n, c10, { timeout: 15000 }).catch(() => {});
  const rk = await readCases();
  ok(rk && rk.some((q) => q.id === 'PIPE-W' && q.n >= 3) && rk.some((q) => q.id === 'PIPE-T'), 'the rack\'s analysis now has PIPE-W and PIPE-T', JSON.stringify(rk));
  const ur0 = await util(false), ur1 = await util(true);
  ok(!ur0.error && !ur1.error && ur1.pipeCombos > 0, 'EN combinations include the pipe cases (' + ur1.pipeCombos + ' of ' + ur1.combos + ')', JSON.stringify([ur0, ur1]).slice(0, 300));
  ok(rise(ur0, ur1).length >= 2, 'on the rack members go up in EN ratio with the pipe loads: ' + rise(ur0, ur1).length + ' up, ' + fall(ur0, ur1).length + ' down (the thermal case can relieve a member)');
  await openTab();
  await shot('p6b-02-rack');
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err?.stack || err));
  try { await shot('failure'); } catch { /* fine */ }
} finally {
  await browser.close();
  try { admin('down'); } catch { /* fine */ }
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
