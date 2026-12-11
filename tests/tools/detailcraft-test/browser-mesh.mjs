#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mesh.mjs — welded mesh sheets in slabs and walls, in the real app (0.14 MW.407; lib/rc/mesh.js + rc-detail.js + rc-ui.js),
 * at /lab/detailcraft as a person reaches it: the Concrete tab, a 6 m × 4 m slab, Bottom layer: Mesh with the example sheet, the plan
 * (outlines, diagonals, marks), the wire heights, the mesh list, an opening, stagger and shift, take out / move / undo, the top layer
 * kept as bars, the cover check naming the mesh layer, a wall on its near face, the slab's shop drawing and the CSV, save / reload / open.
 *
 *   flock /var/lock/cadcraft-lab-browser.lock node tools/detailcraft-test/browser-mesh.mjs [--shots <dir>]   (as root: signs in through tools/shell-test/admin.php)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const DL = path.join(REPO, 'tmp/mesh-browser');
fs.mkdirSync(DL, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
let page = await ctx.newPage();
const problems = [];
const watch = (p) => {
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  p.on('dialog', (d) => { if (d.type() === 'beforeunload') { d.accept(); return; } problems.push('native dialog: ' + d.message()); d.dismiss(); });
};
watch(page);
const dc = (fn, arg) => page.evaluate(fn, arg);
const settle = () => page.waitForTimeout(200);
async function download(action) {
  const [d] = await Promise.all([page.waitForEvent('download'), action()]);
  const f = path.join(DL, d.suggestedFilename());
  await d.saveAs(f);
  return f;
}
const rc = () => dc(() => JSON.parse(JSON.stringify(window.detailcraft.model.state.rc || null)));
const undoN = () => dc(() => window.detailcraft.model.undoStack.length);
const meshOf = (i = 0, key = 'bottom') => dc(([i, key]) => { const m = window.detailcraft.rcBuild.items[i].res.info.mesh?.find((x) => x.key === key); return m ? { n: m.pieces.length, taken: m.removed, heights: m.heights, marks: m.pieces.map((p) => p.mark), sizes: m.pieces.map((p) => Math.round(p.length) + 'x' + Math.round(p.width)), rows: m.pieces.map((p) => p.row), len: m.pieces.map((p) => Math.round(p.length)), areaLaid: m.areaLaid } : null; }, [i, key]);
async function fillN(sel, v) { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await settle(); }
async function addByGrid(kind, picks, sizes = {}) {
  await page.selectOption('#dc-rc-add-kind', kind);
  await settle();
  for (const [k, v] of Object.entries(picks)) await page.selectOption('#dc-rc-add-' + k, v);
  for (const [k, v] of Object.entries(sizes)) { await page.fill('#dc-rc-add-' + k, String(v)); await page.press('#dc-rc-add-' + k, 'Tab'); }
  await page.click('[data-rc-add-go]');
  await settle();
}

try {
  await ctx.addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.detailcraft && !!window.detailcraft.rc);
  await page.click('[data-tab="rc"]');
  await page.waitForSelector('[data-rc-add]');
  ok(await page.locator('[data-output-menu] [data-act="rc-mesh"]').count() === 1, 'Output › More › Mesh list (CSV) is in the menu');

  // ---- 1. a slab 6 m × 4 m, 200 thick, cover 25; bottom layer Mesh ----
  await addByGrid('slab', { x1: '1', y1: 'A', x2: '2', y2: 'B', lv: 'Level 2' }, { t: 200 });
  let s = await rc();
  ok(s.elements.length === 1 && s.elements[0].kind === 'slab', 'a slab added by grid', JSON.stringify(s.elements.map((e) => [e.kind, e.L, e.B])));
  await fillN('#dc-rc-L', 6000); await fillN('#dc-rc-B', 4000); await fillN('#dc-rc-cover-bot', 25);
  s = await rc();
  ok(s.elements[0].L === 6000 && s.elements[0].B === 4000 && s.elements[0].t === 200 && s.elements[0].cover.bot === 25, 'the slab is 6000 × 4000 × 200, cover 25', JSON.stringify([s.elements[0].L, s.elements[0].B, s.elements[0].t, s.elements[0].cover]));
  const slabId = s.elements[0].id;
  ok(await page.locator('#dc-rc-mesh-bottom-mode').count() === 1 && await page.locator('#dc-rc-mesh-top-mode').count() === 1, 'the slab has Bars / Mesh for the bottom and the top layer');
  const u0 = await undoN();
  await page.selectOption('#dc-rc-mesh-bottom-mode', 'mesh'); await settle();
  s = await rc();
  const m0 = s.elements[0].mesh?.bottom;
  ok(m0 && m0.type.dL === 8 && m0.type.pL === 200 && m0.type.length === 4800 && m0.type.width === 2400 && m0.lapEnd === 250 && m0.lapSide === 250 && await undoN() === u0 + 1, 'Mesh: the example sheet (8 at 200 both ways, 4800 × 2400, laps 250), one undo step', JSON.stringify(m0));
  const L1 = await meshOf();
  ok(L1.n === 4 && L1.sizes.slice().sort().join() === '1400x1800,1400x2400,4800x1800,4800x2400', 'sheets cover the slab: four pieces', L1.sizes.join());
  ok(await page.locator('[data-rc-mesh-plan="bottom"] [data-rc-mesh-sheet]').count() === 4, 'the plan shows four sheets');
  const planInfo = await dc(() => [...document.querySelectorAll('[data-rc-mesh-plan="bottom"] [data-rc-mesh-sheet]')].map((g) => ({ rect: !!g.querySelector('rect'), diag: !!g.querySelector('line'), mark: g.querySelector('text')?.textContent })));
  ok(planInfo.every((g) => g.rect && g.diag && /^M1[a-z]?$/.test(g.mark)) && planInfo.some((g) => g.mark === 'M1'), 'each sheet has an outline, a diagonal and its mark (M1, M1a …)', JSON.stringify(planInfo.map((g) => g.mark)));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mesh-01-plan.png') });

  // ---- 2. wire heights ----
  ok(L1.heights.outer === 29 && L1.heights.inner - L1.heights.outer === 8, 'the outer wire centre is 25 + 4 = 29 mm above the soffit, the inner wire 8 mm above that', JSON.stringify(L1.heights));
  const z = await dc(() => { const r = window.detailcraft.rcBuild.items[0]; const F = r.res.info.frame, L = r.res.info.mesh[0]; return { soffit: F.O[2], zs: [...new Set(Array.from({ length: 1 }, () => 0))], outer: L.n.outer, inner: L.n.inner }; });
  ok(z.outer === 29 && z.inner === 37, 'through the thickness: 29 and 37 mm from the soffit', JSON.stringify(z));

  // ---- 3. the mesh list ----
  const rows = await dc(() => [...document.querySelectorAll('[data-rc-mesh-list] tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)));
  ok(rows.length === 5 && rows.at(-1)[0] === 'Total', 'the Mesh list: four rows and a total', JSON.stringify(rows.map((r) => r[0])));
  const full = rows.find((r) => r[0] === 'M1');
  ok(full && full[1] === 'Full sheet' && full[2] === '4800' && full[3] === '2400' && full[4] === '1', 'full sheet M1: 4800 × 2400, one', JSON.stringify(full));
  const A8 = Math.PI * 64 / 4, kg = (mm) => mm * A8 * 7850 * 1e-9;
  const hand = kg(13 * 4800 + 25 * 2400) + kg(13 * 1400 + 8 * 2400) + kg(10 * 4800 + 25 * 1800) + kg(10 * 1400 + 8 * 1800);
  const tot = rows.at(-1);
  ok(Math.abs(Number(tot[9]) - hand) < 0.006, 'the total weight is the wire lengths × the wire area × 7850 kg/m³ (' + hand.toFixed(2) + ' kg by hand)', tot[9]);
  ok(Number(tot[7]) >= (6 - 0.05) * (4 - 0.05) - 0.01, 'area laid is at least the slab area less the edge covers', tot[7]);

  // ---- 4. an opening 1 m × 1 m ----
  await page.click('[data-rc-open-add]'); await settle();
  await fillN('#dc-rc-op0-w', 1000); await fillN('#dc-rc-op0-h', 1000);
  const L4 = await meshOf();
  ok(L4.n > 4, 'an opening 1 m × 1 m: the sheets are cut round it (' + L4.n + ' pieces)', JSON.stringify(L4.sizes));
  const rows4 = await dc(() => [...document.querySelectorAll('[data-rc-mesh-list] tbody tr')].length);
  ok(rows4 > 5, 'the list changes (' + rows4 + ' rows)');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mesh-02-opening.png') });
  await page.click('[data-rc-openings] .dc-linkbtn'); await settle();
  ok((await meshOf()).n === 4, 'the opening taken out: four pieces again');

  // ---- 5. stagger and shift ----
  await page.check('#dc-rc-mesh-bottom-stagger'); await settle();
  const L5 = await meshOf();
  const r1 = L5.len.filter((_, i) => L5.rows[i] === 1);
  ok(r1.includes(2400), 'stagger on: the second row starts with a half sheet (2400)', JSON.stringify(L5.len) + ' rows ' + L5.rows);
  await page.uncheck('#dc-rc-mesh-bottom-stagger'); await settle();
  await fillN('#dc-rc-mesh-bottom-shiftx', 100);
  const L6 = await meshOf();
  ok(L6.n === 6 && L6.len.includes(350), 'shift by 100: all sheets move and the edges are cut again (a 350 piece)', JSON.stringify(L6.len));
  await fillN('#dc-rc-mesh-bottom-shiftx', 0);
  ok((await meshOf()).n === 4, 'shift back to 0');

  // ---- 6. take out one sheet, undo, move one by 50: one undo step each ----
  await page.click('[data-rc-mesh-plan="bottom"] [data-rc-mesh-sheet="0"]'); await settle();
  ok(await page.locator('[data-rc-mesh-picked="0"]').count() === 1, 'a click on a sheet picks it');
  let un = await undoN();
  await page.click('[data-rc-mesh-take="bottom"]'); await settle();
  ok((await meshOf()).n === 3 && (await rc()).elements[0].mesh.bottom.removed.join() === '0' && await undoN() === un + 1, 'Take out: three pieces, one undo step');
  await page.waitForSelector('[data-rc-mesh-back="0"]');
  await dc(() => window.detailcraft.act('undo')); await settle();
  ok((await meshOf()).n === 4 && await undoN() === un, 'undo: the sheet is back');
  await page.click('[data-rc-mesh-take="bottom"]').catch(() => {});
  await page.click('[data-rc-mesh-plan="bottom"] [data-rc-mesh-sheet="0"]'); await settle();
  un = await undoN();
  await fillN('#dc-rc-mesh-bottom-movex', 50);
  await page.click('[data-rc-mesh-move="bottom"]'); await settle();
  const mv = (await rc()).elements[0].mesh.bottom.moved;
  ok(mv[0] && mv[0][0] === 50 && await undoN() === un + 1, 'Move by 50: one undo step', JSON.stringify(mv));
  await dc(() => window.detailcraft.act('undo')); await settle();
  ok(!(await rc()).elements[0].mesh.bottom.moved[0], 'undo puts the sheet back where it was');

  // ---- 7. the top layer stays bars: both draw; cover passes; cover 5 fails and names the mesh layer ----
  const g = await dc(() => ({ top: window.detailcraft.rcBuild.items[0].res.groups.filter((x) => /^top-/.test(x.role)).length, bot: window.detailcraft.rcBuild.items[0].res.groups.filter((x) => /^bot-/.test(x.role)).length }));
  ok(g.top > 0 && g.bot === 0, 'the top layer keeps its bars; the bottom has none (the mesh is there)', JSON.stringify(g));
  const cover = await dc(() => window.detailcraft.rcBuild.items[0].checks.filter((c) => /^(cover|edge)/.test(c.id)).map((c) => c.id + ':' + c.status));
  ok(cover.includes('cover:bottom-mesh:ok') && cover.includes('edge:bottom-mesh:ok') && cover.includes('cover:top-u:ok'), 'the cover check passes for the mesh and the top bars', cover.join());
  await fillN('#dc-rc-cover-bot', 5);
  const bad = await page.textContent('[data-rc-checks]');
  ok(/Mesh, bottom layer: cover 5 mm/.test(bad), 'cover 5: the check fails and names the mesh layer', bad.slice(0, 160));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mesh-03-cover.png') });
  await fillN('#dc-rc-cover-bot', 25);

  // ---- 8. a wall with mesh on the near face ----
  await addByGrid('wall', { x1: '1', y1: 'A', x2: '2', y2: 'A', lv: 'Level 1', lv2: 'Level 2' }, { t: 250 });
  await page.selectOption('#dc-rc-mesh-near-mode', 'mesh'); await settle();
  const wm = await meshOf(1, 'near');
  ok(wm && wm.n >= 2 && wm.heights.outer === 29 && await page.locator('[data-rc-mesh-plan="near"] [data-rc-mesh-sheet]').count() === wm.n, 'a wall with mesh on the near face: the same, standing up (' + wm.n + ' pieces, wire 29 mm in)', JSON.stringify(wm));
  const wallGroups = await dc(() => window.detailcraft.rcBuild.items[1].res.groups.filter((x) => /^f1-/.test(x.role)).length);
  ok(wallGroups === 0, 'the near face has no bars of its own where the mesh is');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mesh-04-wall.png') });

  // ---- the 3D view draws the wires ----
  const lines = await dc(() => { let n = 0; window.detailcraft.view?.root?.traverse?.((o) => { if (o.isLineSegments && o.geometry.attributes.position.count > 200) n++; }); return n; });
  ok(lines >= 1, 'the 3D view draws mesh wires as lines (' + lines + ' line sets)');

  // ---- 9. the shop drawing of the slab, the CSV ----
  await dc((id) => window.detailcraft.select?.({ kind: 'rc', id }), slabId).catch(() => {});
  const sheet = await dc((id) => { const sh = window.detailcraft.rc.sheets(id)[0]; return { labels: sh.labels, dims: sh.dims.filter((d) => d.value === 250).map((d) => d.dir), texts: sh.items.filter((i) => i.k === 'text' && /Mesh/.test(i.s)).map((i) => i.s) }; }, slabId);
  ok(sheet.labels.includes('M1') && sheet.dims.includes('h') && sheet.dims.includes('v') && sheet.texts.length >= 2, 'the shop drawing shows the mesh layer: marks, the lap dimensioned both ways, the cover note', JSON.stringify(sheet));
  await page.click(`[data-rc-sheet="${slabId}"]`); await settle();
  ok(await page.locator('[data-rc-sheets] canvas').count() === 1, 'the drawing window opens');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mesh-05-sheet.png') });
  await page.click('[data-rc-close]'); await settle();
  const csvFile = await download(() => page.click('[data-rc-mesh-csv]'));
  const csv = fs.readFileSync(csvFile, 'utf8');
  ok(csv.charCodeAt(0) === 0xFEFF && /Mark,Kind,Length \(mm\),Width \(mm\),Number/.test(csv) && /\r\n/.test(csv) && /Total/.test(csv) && /M1,Full sheet,4800,2400,/.test(csv), 'the CSV of the Mesh list: BOM, header, M1 full sheet row, total (opens in a spreadsheet)', csv.split('\r\n').slice(0, 3).join(' | '));

  // ---- saved sheet type ----
  await page.selectOption('#dc-rc-mesh-bottom-mode', 'mesh').catch(() => {});
  await dc((id) => window.detailcraft.select?.({ kind: 'rc', id }), slabId).catch(() => {});
  await settle();
  await page.fill('#dc-rc-mesh-bottom-typename', 'Example A'); await page.click('[data-rc-mesh-save="bottom"]'); await settle();
  ok((await rc()).meshTypes?.[0]?.name === 'Example A', 'Save as: the sheet type is kept with the structure');

  // ---- 10. save, reload, open ----
  const before = await rc();
  const f = await download(() => page.keyboard.press('Control+s'));
  ok(/\.detailcraft(\.json)?$/.test(f), 'saved as a file', path.basename(f));
  await dc(() => { window.onbeforeunload = null; });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.detailcraft && !!window.detailcraft.rc);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), dc(() => { window.detailcraft.act('open'); })]);
  await chooser.setFiles(f);
  await page.waitForFunction(() => window.detailcraft.model.state.rc?.elements?.length === 2, null, { timeout: 15000 });
  const after = await rc();
  ok(JSON.stringify(after.elements) === JSON.stringify(before.elements) && after.meshTypes?.[0]?.name === 'Example A', 'reload and open: the slab, the wall, their mesh and the saved sheet type are all there');
  ok((await meshOf()).n === 4, 'and the sheets lay out the same (four pieces)');
  // a file from before this row (no mesh anywhere) opens unchanged
  const old = await dc(async () => {
    const mod = await import(new URL('model.js', document.querySelector('script[type=module][src*="detailcraft.js"]').src).href);
    const m = new mod.Model(mod.emptyState('old'));
    m.change('a', (tx) => tx.addRc({ kind: 'slab', x: 0, y: 0, L: 6000, B: 4000, z: 3000 }));
    const j = JSON.parse(m.toJSON());
    const r = mod.readModel(JSON.stringify(j));
    return { mesh: 'mesh' in r.state.rc.elements[0], types: 'meshTypes' in r.state.rc, warnings: r.warnings.length, same: JSON.stringify(r.state.rc.elements) === JSON.stringify(j.rc.elements) };
  });
  ok(!old.mesh && !old.types && old.warnings === 0 && old.same, 'a file from before this row opens unchanged (no mesh key, no warnings)', JSON.stringify(old));
} catch (e) {
  fail++;
  console.log('  FAIL browser run stopped — ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mesh-error.png') }).catch(() => {});
}
ok(problems.length === 0, 'no console errors, page errors or native dialogs', problems.slice(0, 3).join(' | '));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
