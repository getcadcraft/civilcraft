#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-placed.mjs — DetailCraft: a dapped end placed on a concrete beam and a corbel on a column (MW.1506), in the real app: the notch and
 * bracket in 3D, the bars in the schedule, the seat, a wider beam, the member's sheet, IFC out and back, the same file in BimCraft, copy and
 * paste, and undo back to the plain beam. No console errors.
 *
 *   tools/gpu-remote/run.sh --session mw1506 --lab --timeout 600 -- tools/detailcraft-test/browser-placed.mjs --shots tmp/mw1506/shots
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : 'tmp/mw1506/shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
const watch = (p) => { p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); }); p.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); };
watch(page);
const dc = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms = 350) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const tab = async (t) => { await page.click(`[data-tab="${t}"]`); await wait(); };
const type = async (attr, key, v) => { const i = page.locator(`[data-${attr}-in="${key}"]`).first(); await i.fill(String(v)); await i.press('Tab'); await wait(250); };
const state = () => dc(() => JSON.parse(window.detailcraft.model.toJSON()));
const info = () => dc(() => {
  const rb = window.detailcraft.rcBuild, v = window.detailcraft.view;
  return { seats: rb.seats.length, roles: rb.items.flatMap((i) => i.res.groups.map((g) => g.role)).filter((r) => /^(dap|cb)-/.test(r)), rows: rb.schedule.rows.length,
    meshes: v.pickables.map((m) => m.userData.ref?.tab).filter(Boolean), fails: rb.items.flatMap((i) => i.checks.filter((c) => c.status === 'fail').map((c) => c.code)) };
});

try {
  await ctx.addCookies(labCookie());
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 30000 });
  const [col, bm] = await dc(() => { const m = window.detailcraft.model; return [m.change('column', (tx) => tx.addRc({ kind: 'column', x: 0, y: 0, z0: 0, z1: 4000, w: 400, d: 400 })), m.change('beam', (tx) => tx.addRc({ kind: 'beam', a: [250, 0, 3600], b: [6250, 0, 3600], w: 300, h: 600 }))]; });
  await wait(700);
  const plainRows = (await info()).rows;
  // the dapped end
  await tab('dapped'); await page.click('[data-dapped-add]'); await page.waitForSelector('[data-dapped-checks]');
  if (await page.locator('[data-dapped-in="units"]').inputValue() !== 'si') { await page.selectOption('[data-dapped-in="units"]', 'si'); await wait(); }
  await type('dapped', 'dn', 300); await type('dapped', 'ln', 250); await type('dapped', 'ext', 800);
  await page.selectOption('[data-dapped-place-at]', bm + '|start');
  await page.click('[data-dapped-place-go]'); await wait(700);
  let s = await state();
  ok(s.dappedEnds[0].host?.el === bm && s.dappedEnds[0].host.end === 'start', 'Place on a beam end places it on the start');
  const h = page.locator('[data-dapped-in="h"]');
  ok(await h.isDisabled() && await h.inputValue() === '600' && await page.locator('[data-dapped-in="bw"]').inputValue() === '300' && await page.locator('[data-dapped-in="cover"]').isDisabled(), 'width 300, depth 600 and cover are taken from the beam, greyed');
  let i = await info();
  ok(i.meshes.includes('dapped') && ['dap-nib', 'dap-hanger', 'dap-htie', 'dap-vtie'].every((r) => i.roles.includes(r)) && i.rows > plainRows, `3D has the nib piece and the bars; schedule rows ${plainRows} → ${i.rows}`);
  await tab('bending');
  const sched = await page.locator('[data-report]').innerText();
  ok(/Dapped end hanger stirrups/.test(sched) && /Dapped end nib bars/.test(sched), 'the bar schedule names the dapped end bars');
  // a second dap on the taken end is refused
  await tab('dapped'); await page.click('[data-dapped-add]'); await wait();
  await page.selectOption('[data-dapped-place-at]', bm + '|start');
  await page.click('[data-dapped-place-go]'); await wait();
  ok((await state()).dappedEnds.filter((d) => d.host).length === 1, 'a second dap on a taken end is refused');
  await dc(() => window.detailcraft.act('undo')); await wait();
  // the corbel
  await tab('corbel'); await page.click('[data-corbel-add]'); await page.waitForSelector('[data-corbel-checks]');
  await type('corbel', 'proj', 300); await type('corbel', 'h', 450); await type('corbel', 'h1', 250); await type('corbel', 'av', 150);
  await page.selectOption('[data-corbel-place-at]', col); await wait();
  const z = await page.locator('[data-corbel-place-z]').inputValue(), face = await page.locator('[data-corbel-place-face]').inputValue();
  ok(z === '3300' && face === '0', `face and height filled from the nib over the column: face ${face}, z ${z}`);
  await page.click('[data-corbel-place-go]'); await wait(700);
  i = await info();
  ok(i.seats === 1 && i.meshes.includes('corbel') && ['cb-main', 'cb-tie', 'cb-frame'].every((r) => i.roles.includes(r)), 'bracket and bars in 3D; the beam sits on it (seat tied)');
  ok(await page.locator('[data-corbel-seat]').count() === 1, 'the Corbels tab says the dapped end sits on it');
  await page.click('[data-corbel-take]'); await wait(500);
  s = await state();
  ok(s.corbels[0].Vu === s.dappedEnds[0].Vu && s.corbels[0].bl === s.dappedEnds[0].bl, `Take from the seated beam: Vu ${s.corbels[0].Vu} kN, bearing ${s.corbels[0].bl} mm`);
  ok((await info()).fails.every((c) => c !== 'seat-width' && c !== 'seat-over'), 'no width or overhang problem at 300 wide');
  await dc(() => window.detailcraft.setView('iso')); await dc(() => window.detailcraft.act('fit')); await wait(900); await shot('placed-iso');
  await dc(() => window.detailcraft.view.focusPoint([300, 0, 3300], 1900)); await wait(900); await shot('placed-close');
  // a click on the nib opens its tab
  await tab('bom');
  const at = await dc(() => window.detailcraft.nodeScreen([350, -150, 3450]));
  const box = await page.locator('canvas').first().boundingBox();
  const px = Array.isArray(at) ? at : [at.x, at.y];
  await page.mouse.click(box.x + px[0], box.y + px[1]); await wait(600);
  const openTab = await dc(() => document.querySelector('.dc-tabs [aria-selected="true"]')?.dataset.tab);
  ok(openTab === 'dapped', 'a click on the nib opens the Dapped ends tab: ' + openTab);
  const at2 = await dc(() => window.detailcraft.nodeScreen([420, -200, 3150]));
  const p2 = Array.isArray(at2) ? at2 : [at2.x, at2.y];
  await page.mouse.click(box.x + p2[0], box.y + p2[1]); await wait(600);
  const openTab2 = await dc(() => document.querySelector('.dc-tabs [aria-selected="true"]')?.dataset.tab);
  ok(openTab2 === 'corbel' && await page.locator('[data-corbel-on]').count() === 1, 'a click on the bracket opens the Corbels tab: ' + openTab2);
  await dc(() => window.ccProblems.open()); await wait(500);
  const pid = await dc(() => window.ccProblems.store.list({}).find((p) => /corbel-check/.test(p.code || ''))?.id);
  if (pid) { await tab('bom').catch(() => {}); await dc(() => window.ccProblems.open()); await wait(400); await page.click(`[data-problem="${pid}"] [data-problem-show]`); await wait(600);
    ok(await dc(() => document.querySelector('.dc-tabs [aria-selected="true"]')?.dataset.tab) === 'corbel', 'the member\'s failing corbel check in Problems opens the Corbels tab'); }
  await dc(() => window.ccProblems.close()); await wait(300);
  await dc((b) => window.detailcraft.setSelection([{ kind: 'rc', id: b }]), bm); await page.locator('canvas').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
  await dc((b) => window.detailcraft.setSelection([{ kind: 'rc', id: b }]), bm); await page.keyboard.press('Delete'); await wait(600);
  let st0 = await state();
  ok(st0.rc.elements.length === 1 && !st0.dappedEnds[0].host && st0.dappedEnds.length >= 1, 'deleting the beam keeps the dapped end\'s record, not its placing');
  await dc(() => window.detailcraft.act('undo')); await wait(500);
  // wider beam
  await dc((id) => window.detailcraft.model.change('wide', (tx) => tx.updateRc(id, { w: 350 })), bm); await wait(700);
  await tab('dapped');
  ok(await page.locator('[data-dapped-in="bw"]').first().inputValue() === '350', 'beam 350: the tab shows 350');
  i = await info();
  ok(i.fails.includes('seat-width') && i.seats === 1, 'and the narrower pad is listed: ' + [...new Set(i.fails)].join());
  await tab('dapped'); await page.locator('[data-dapped-fig]').first().scrollIntoViewIfNeeded(); await shot('dapped-tab');
  await page.locator('[data-dapped-place]').first().scrollIntoViewIfNeeded(); await page.locator('[data-report]').screenshot({ path: path.join(SHOTS, 'dapped-panel.png') });
  await tab('corbel'); await shot('corbel-tab');
  // the member sheets
  const sheets = await dc(([b, c]) => [b, c].map((id) => { const sh = window.detailcraft.rc.sheets(id)[0]; return { texts: sh.items.filter((x) => x.k === 'text').map((x) => x.s), outline: sh.items.filter((x) => x.k === 'path' && x.w === 0.5 && x.closed && x.pts.length >= 6).length }; }), [bm, col]);
  ok(sheets[0].outline >= 1 && sheets[0].texts.some((t) => /Dapped end/.test(t)) && sheets[0].texts.some((t) => /^Checks:/.test(t)), 'beam sheet: notched elevation, the dapped detail and its check line');
  ok(sheets[1].texts.some((t) => /Corbel/.test(t)) && sheets[1].texts.some((t) => /^Checks:/.test(t)), 'column sheet: the corbel detail and its check line');
  await dc((b) => window.detailcraft.rc.openSheets(b), bm); await wait(1200); await shot('beam-sheet');
  await page.keyboard.press('Escape'); await wait();
  await dc((c) => window.detailcraft.rc.openSheets(c), col); await wait(1200); await shot('column-sheet');
  await page.keyboard.press('Escape'); await wait();
  // IFC out
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await dc(() => { window.detailcraft.act('ifc'); });
  await page.waitForSelector('dialog[open] button'); await page.locator('dialog[open] button', { hasText: /4(?!\.3|X3)/ }).first().click();
  const file = path.join(SHOTS, 'placed.ifc'); await (await dl).saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  ok(/IFCARBITRARYCLOSEDPROFILEDEF/.test(text) && /IFCBUILDINGELEMENTPROXY/.test(text), 'IFC saved with the notched profile and the corbel element');
  // copy and paste, then undo back to the plain beam
  await dc(([b, c]) => window.detailcraft.setSelection([{ kind: 'rc', id: b }, { kind: 'rc', id: c }]), [bm, col]);
  await dc(() => window.detailcraft.act('duplicate')); await wait(700);
  s = await state();
  ok(s.rc.elements.length === 4 && s.dappedEnds.filter((d) => d.host).length === 2 && s.corbels.filter((d) => d.host).length === 2, 'duplicate copies the members with their dapped end and corbel');
  await dc(() => window.detailcraft.act('undo')); await wait(500);
  const steps = [];
  for (let k = 0; k < 14; k++) {
    s = await state();
    const d = s.dappedEnds?.find((x) => x.host), c = s.corbels?.find((x) => x.host), b = s.rc?.elements.find((x) => x.id === bm);
    steps.push(`${b?.w}/${d ? 'dap' : '-'}/${c ? 'corbel' : '-'}`);
    if (!d && !c) break;
    await dc(() => window.detailcraft.act('undo')); await wait(250);
  }
  i = await info();
  ok(!i.roles.length && !i.meshes.length && i.rows === plainRows, 'undo, step by step, back to the plain beam: ' + [...new Set(steps)].join(' → '));
  // open the IFC again
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 30000 });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => window.detailcraft.model.state.rc?.elements.length === 2, null, { timeout: 60000 });
  await wait(800);
  s = await state(); i = await info();
  ok(s.dappedEnds?.[0]?.host && s.corbels?.[0]?.host && i.seats === 1 && i.meshes.includes('dapped') && i.meshes.includes('corbel') && i.roles.length > 0, 'IFC opened again: notched beam, corbel, bars and both records, seated');
  await shot('reopened');
  // and in BimCraft
  const bim = await ctx.newPage(); watch(bim);
  await bim.goto(`${BASE}/lab/bimcraft?space=paper`, { waitUntil: 'load' });
  await bim.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await bim.setInputFiles('[data-file]', file);
  await bim.waitForFunction(() => window.bimcraftLive?.editor, null, { timeout: 90000 });
  await bim.waitForTimeout(6000);
  await bim.screenshot({ path: path.join(SHOTS, 'bimcraft.png') });
  ok(true, 'BimCraft opened the file (see bimcraft.png)');
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' ; ').slice(0, 600) : ''));
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e).toString().slice(0, 700)); console.log('  errors: ' + errors.join(' ; ').slice(0, 500)); await shot('fail').catch(() => {}); }
await browser.close();
console.log(`browser-placed: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
