#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-qrcode.mjs — MW.32 QRCODE, the acceptance steps of docs/market-builds/MW.32.md against the lab CadCraft, headless.
 *
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-qrcode.mjs [--shots dir]
 *
 * Run as root (test admin through tools/cadcraft-test/admin.php, disabled again at the end). The code is read back from the
 * document's hatch runs into a matrix and decoded; nothing here scans with a phone (a person has to do that).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const a = process.argv.slice(2), SHOTS = a.includes('--shots') ? a[a.indexOf('--shots') + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qrcode-'));
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { qr: benchQr } = await import(pathToFileURL(path.join(REPO, 'lib/bench/codes.js')).href);
const { encodeQr } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/cadcraft/dev/qr-encode.js')).href);

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'qrcode'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const sleep = (ms) => page.waitForTimeout(ms);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s, { delay: 0 }); await page.keyboard.press('Enter'); await sleep(250); };
const history = () => page.evaluate(() => [...document.querySelectorAll('.cc-history li')].map((li) => li.textContent));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'qrcode-' + n + '.png') }); };
const download = async (action) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), action()]);
  const file = path.join(tmp, dl.suggestedFilename());
  await dl.saveAs(file);
  return { name: dl.suggestedFilename(), bytes: fs.readFileSync(file), file };
};
/** Every insert that carries a QR recipe, with its block's objects: [{ id, x, y, rot, layer, recipe, ents }]. */
const codes = () => page.evaluate(() => {
  const d = window.cadcraft.doc;
  return d.all().filter((e) => e.type === 'insert' && e.xd?.CADCRAFT_QR).map((e) => ({
    id: e.id, x: e.x, y: e.y, rot: e.rot, layer: e.layer, block: e.block, recipe: JSON.parse(e.xd.CADCRAFT_QR.map((r) => r[1]).join('')),
    ents: (d.blocks.get(e.block)?.entities || []).map((b) => ({ type: b.type, loops: b.loops, pts: b.pts, closed: b.closed })),
  }));
});
const counts = () => page.evaluate(() => { const d = window.cadcraft.doc; const all = d.all(); return { n: all.length, inserts: all.filter((e) => e.type === 'insert').length, hatches: all.filter((e) => e.type === 'hatch').length, undo: d.undoStack.length }; });
/** The block's hatches → { minX, minY, maxX, maxY, mod?, cells: matrix rows } with `mod` = one square's side. */
function readCode(c, mod) {
  const xs = [], ys = [];
  const rects = c.ents.filter((e) => e.type === 'hatch').map((h) => { const l = h.loops[0]; return { x0: Math.min(l[0], l[2], l[4], l[6]), x1: Math.max(l[0], l[2], l[4], l[6]), y0: Math.min(l[1], l[3], l[5], l[7]), y1: Math.max(l[1], l[3], l[5], l[7]) }; });
  for (const r of rects) { xs.push(r.x0, r.x1); ys.push(r.y0, r.y1); }
  const b = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  return { rects, b };
}
const matrixOf = (rects, mod, x0, y1, n) => {
  const m = new Uint8Array(n * n);
  for (const r of rects) for (let row = Math.round((y1 - r.y1) / mod); row < Math.round((y1 - r.y0) / mod); row++) for (let col = Math.round((r.x0 - x0) / mod); col < Math.round((r.x1 - x0) / mod); col++) m[row * n + col] = 1;
  return m;
};
const fresh = () => page.evaluate(() => { window.cadcraft.engine.qrSpec = undefined; });
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const LINK = 'https://example.com/part/123';

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc && !!window.cadcraft?.view);
  await page.evaluate(() => document.querySelectorAll('.cc-hint, .nh-offer').forEach((n) => n.remove()));

  console.log('== 1 place a code: text, Ecc M, size 30, a click');
  await fresh(); await typeCmd('QRCODE');
  await typeCmd(LINK);
  let h = await history();
  ok(h.some((x) => /whole square/i.test(x)) && h.some((x) => /Specify insertion point/i.test(x)) || (await page.evaluate(() => document.querySelector('[data-prompt]')?.textContent || '')).includes('whole square'), 'the prompt says Size is the whole square, margin included', h.slice(-3).join(' | '));
  await typeCmd('E'); await typeCmd('M');
  await typeCmd('S'); await typeCmd('30');
  await typeCmd('10,10'); await typeCmd('');   // the point, then the rotation <0>
  let cs = await codes(), n0 = await counts();
  ok(cs.length === 1 && n0.n === 1 && n0.inserts === 1 && n0.hatches === 0, '1. one object in the drawing (a block reference), no loose hatches', JSON.stringify(n0));
  const c1 = cs[0];
  ok(c1.layer === '0' && c1.recipe.text === LINK && c1.recipe.ecc === 'M' && c1.recipe.size === 30, '1. on the current layer, the recipe is kept', JSON.stringify(c1.recipe));
  let rd = readCode(c1);
  const mod1 = 30 / 37;
  ok(near(rd.b.maxX - rd.b.minX, 30 * 29 / 37) && near(rd.b.maxY - rd.b.minY, 30 * 29 / 37), '1. the dark part is 30 × 29/37 wide, so the whole square (with margin) is 30', JSON.stringify(rd.b));
  ok(near(rd.b.minX, 4 * mod1) && near(c1.x, 10) && near(c1.y, 10), '1. margin of 4 squares; placed at the clicked corner (10,10)');
  await typeCmd('ZOOM'); await typeCmd('E'); await sleep(500);
  await shot('1-placed');
  // 2. decode the squares
  const mat = matrixOf(rd.rects, mod1, 4 * mod1, 4 * mod1 + 29 * mod1, 29);
  const dec = benchQr.decodeMatrix({ size: 29, modules: mat });
  ok(dec.ok && dec.text === LINK, '2. the squares read from the document decode to the same text', JSON.stringify({ ok: dec.ok, text: dec.text, why: dec.why }));
  const want = encodeQr(LINK, { ecc: 'M' });
  ok(want.modules.every((v, i) => v === mat[i]), '2. and are the same squares the encoder gives');
  console.log('  note 2: a phone scan of the screen picture was NOT done (unattended run).');

  console.log('== 3 Module 1, no margin: version 3 is 29 x 29');
  await fresh(); await typeCmd('QRCODE'); await typeCmd(LINK);
  await typeCmd('MO'); await typeCmd('1'); await typeCmd('MA');
  await typeCmd('100,10'); await typeCmd('');
  cs = await codes();
  const c3 = cs.find((c) => !c.recipe.margin);
  rd = c3 ? readCode(c3) : null;
  ok(!!c3 && c3.recipe.module === 1 && near(rd.b.maxX - rd.b.minX, 29) && near(rd.b.maxY - rd.b.minY, 29), '3. Module 1 without margin measures 29 × 29', JSON.stringify(rd?.b));

  console.log('== 4 Ecc H gives a larger version; 400 characters refused with the count that fits');
  await fresh(); await typeCmd('QRCODE'); await typeCmd(LINK);
  await typeCmd('E'); await typeCmd('H');
  h = await history();
  const hv = h.filter((x) => /version \d+/.test(x)).pop() || '';
  const verH = +(/version (\d+)/.exec(hv)?.[1] || 0);
  ok(verH > 3, '4. Ecc H on the same text gives a larger version (' + verH + ')', hv);
  await typeCmd('200,10'); await typeCmd('');
  cs = await codes();
  const c4 = cs.find((c) => c.recipe.ecc === 'H');
  ok(!!c4 && readCode(c4).rects.length > 0, '4. the H code is placed');
  await fresh(); await typeCmd('QRCODE'); await typeCmd('x'.repeat(400));
  h = await history();
  ok(h.some((x) => /too long: 400 bytes, and 213 fit/.test(x)), '4. 400 characters are refused with the number that fit', h.slice(-3).join(' | '));
  await page.keyboard.press('Escape'); await sleep(200); await page.keyboard.press('Escape'); await sleep(200);

  console.log('== 5 edit: select it, QRCODE, new text; same place and size; one Undo');
  const before = await codes(); const b0 = await counts();
  const first = before.find((c) => near(c.x, 10) && c.recipe.size === 30);
  await page.evaluate((id) => window.cadcraft.selection?.clear?.(), first.id).catch(() => {});
  await page.evaluate((id) => { const cc = window.cadcraft; (cc.setSelection || cc.host?.setSelection)?.call(cc.host || cc, new Set([id])); }, first.id);
  await fresh(); await typeCmd('QRCODE');
  h = await history();
  ok(h.some((x) => x.includes(LINK)) || await page.evaluate((u) => document.querySelector('[data-cmd-input]')?.value?.includes(u) || document.body.innerText.includes(u), LINK), '5. the old text is offered', h.slice(-3).join(' | '));
  await typeCmd('https://example.org/other/9999');
  await typeCmd('');   // Enter: take the values as they are
  const after = await codes(); const b1 = await counts();
  const e5 = after.find((c) => c.id === first.id);
  const r5 = e5 && readCode(e5);
  ok(!!e5 && e5.recipe.text === 'https://example.org/other/9999' && near(e5.x, 10) && near(e5.y, 10) && e5.recipe.size === 30, '5. same place and size, new text', JSON.stringify(e5?.recipe));
  const side5 = encodeQr('https://example.org/other/9999', { ecc: 'M' }).size;
  ok(r5 && near(r5.b.maxX - r5.b.minX, 30 * side5 / (side5 + 8)), '5. the whole square is still 30', JSON.stringify(r5?.b));
  ok(b1.n === b0.n && b1.undo === b0.undo + 1, '5. still the same number of objects, one undo step', JSON.stringify({ b0, b1 }));
  await page.evaluate(() => window.cadcraft.doc.undo());
  const back = (await codes()).find((c) => c.id === first.id);
  ok(back && back.recipe.text === LINK && JSON.stringify(back.ents) === JSON.stringify(first.ents), '5. one Undo brings the old pattern back');
  await page.evaluate(() => window.cadcraft.doc.redo?.());

  console.log('== 6 Outline: closed polylines, no hatches; Invert');
  await fresh(); await typeCmd('QRCODE'); await typeCmd('HI');
  await typeCmd('O'); await typeCmd('300,10'); await typeCmd('');
  cs = await codes();
  const c6 = cs.find((c) => c.recipe.outline);
  ok(!!c6 && c6.ents.length > 0 && c6.ents.every((e) => e.type === 'poly' && e.closed), '6. Outline gives closed polylines and no hatches', JSON.stringify(c6?.ents.slice(0, 1)));
  await fresh(); await typeCmd('QRCODE'); await typeCmd('HI'); await typeCmd('I'); await typeCmd('400,10'); await typeCmd('');
  cs = await codes();
  const c6i = cs.find((c) => c.recipe.invert), c6n = (await codes()).find((c) => c.recipe.text === 'HI' && !c.recipe.invert && !c.recipe.outline);
  const ri = readCode(c6i);
  const ns = encodeQr('HI', { ecc: 'M' }).size + 8, modi = 30 / ns;
  ok(near(ri.b.minX, 0) && near(ri.b.maxX - ri.b.minX, 30), '6. Invert: the margin is dark, so the dark part covers the whole square', JSON.stringify(ri.b));
  if (c6n) { const m1 = matrixOf(readCode(c6n).rects, modi, 0, 30, ns), m2 = matrixOf(ri.rects, modi, 0, 30, ns); ok(m1.every((v, i) => v !== m2[i]), '6. every square is swapped'); }
  await shot('6-outline-invert');

  console.log('== 7 save and reopen; DXF');
  const all0 = await codes();
  const dxf = await download(() => typeCmd('DXFOUT'));
  ok(dxf.name.toLowerCase().endsWith('.dxf') && dxf.bytes.length > 1000, '7. DXF written', dxf.name);
  const dxfText = dxf.bytes.toString('latin1');
  console.log('  note 7: DXF head ' + JSON.stringify(dxfText.slice(0, 120)) + ' version ' + (/\$ACADVER\s+1\s+(\S+)/.exec(dxfText)?.[1] || '?') + ' HATCH ' + (dxfText.match(/\nHATCH/g) || []).length + ' CADCRAFT_QR ' + (dxfText.match(/CADCRAFT_QR/g) || []).length);
  ok(/CADCRAFT_QR/.test(dxfText) && /\n(HATCH|SOLID)/.test(dxfText), '7. the DXF holds the filled squares (' + (dxfText.match(/\nSOLID/g) || []).length + ' SOLID in this R12 file) and the recipe');
  await page.evaluate(() => window.cadcraft.doc.markSaved());
  await page.setInputFiles('[data-file]', dxf.file);
  await page.waitForFunction((n) => window.cadcraft.doc.meta.source === n && window.cadcraft.doc.model.size > 0, path.basename(dxf.file), { timeout: 60000 });
  await sleep(500);
  const re = await codes();
  ok(re.length === all0.length && all0.every((c) => re.some((r) => r.recipe.text === c.recipe.text && r.recipe.ecc === c.recipe.ecc && near(r.x, c.x))), '7. DXF reopened: every code is back with its recipe (still editable)', re.length + ' of ' + all0.length);
  const rh = re.find((c) => c.recipe.text === LINK && c.recipe.size === 30);
  ok(rh && readCode(rh).rects.length === readCode(all0.find((c) => c.recipe.text === LINK && c.recipe.size === 30)).rects.length, '7. the squares are there (same number of runs)');

  {
    const dwg = await download(() => page.evaluate(() => window.cadcraft.host.saveFile('dwg', false)));
    ok(dwg.name.toLowerCase().endsWith('.dwg') && dwg.bytes.length > 1000, '7. DWG written', dwg.name);
    await page.evaluate(() => window.cadcraft.doc.markSaved());
    await page.setInputFiles('[data-file]', dwg.file);
    await page.waitForFunction((n) => window.cadcraft.doc.meta.source === n && window.cadcraft.doc.model.size > 0, path.basename(dwg.file), { timeout: 60000 });
    await sleep(500);
    const rw = await codes();
    ok(rw.length === all0.length && rw.every((r) => readCode({ ents: r.ents }).rects.length > 0 || r.recipe.outline), '7. DWG reopened: every code is back with its recipe and squares', rw.length + ' of ' + all0.length);
  }
  console.log('== 8 plot to PDF; Laser panel Fill');
  await page.keyboard.press('Escape');
  await fresh(); await typeCmd('QRCODE'); await typeCmd(LINK); await typeCmd('E'); await typeCmd('M'); await typeCmd('S'); await typeCmd('30'); await typeCmd('50,50'); await typeCmd('');
  await typeCmd('ZOOM'); await typeCmd('E'); await sleep(400);
  await typeCmd('PLOT');
  await page.waitForSelector('[data-plot-info]', { state: 'visible' });
  await sleep(800);
  const pdf = await download(() => page.click('[data-plot-save]'));
  const raw = pdf.bytes;
  let streams = [];
  { const zlib = await import('node:zlib'); let at = 0; const txt = raw.toString('latin1'); for (;;) { const i = txt.indexOf('stream', at); if (i < 0) break; const st = txt.indexOf('\n', i) + 1, en = txt.indexOf('endstream', st); if (en < 0) break; try { streams.push(zlib.inflateSync(raw.subarray(st, en)).toString('latin1')); } catch { streams.push(txt.slice(st, en)); } at = en + 9; } }
  const content = streams.join('\n');
  const fills = (content.match(/\n(f|f\*|B|b)\s*(?=\n|$)/g) || []).length;
  ok(pdf.name.toLowerCase().endsWith('.pdf') && raw.subarray(0, 4).toString() === '%PDF', '8. the plot is a PDF', pdf.name + ' ' + raw.length + ' bytes');
  ok(fills >= 20, '8. the PDF content has filled shapes for the code (' + fills + ' fill operators)', content.slice(0, 200));
  await page.evaluate(() => document.querySelector('[data-plot-close]')?.click()); await sleep(300);
  await typeCmd('LASER');
  await page.waitForSelector('[data-laser-panel]', { timeout: 10000 });
  await sleep(500);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-laser-panel] [data-lp-layer]')].map((r) => r.dataset.lpLayer));
  ok(rows.includes('0'), '8. the Laser panel lists the layer the code is on', rows.join());
  await page.selectOption('[data-laser-panel] [data-lp-layer="0"] select[data-lp="mode"]', 'fill'); await sleep(600);
  const lm = await page.evaluate(() => window.cadcraft.doc.meta.laser?.layers?.find((l) => l.name === '0')?.mode);
  ok(lm === 'fill', '8. the layer is set to Fill', lm);
  const stats = await page.locator('[data-lp-stats]').textContent();
  const [gd] = await Promise.all([page.waitForEvent('download'), page.click('[data-lp-save]')]);
  const g = fs.readFileSync(await gd.path(), 'utf8');
  const burn = (g.match(/^G1 .*S\d+/gm) || g.match(/^G1/gm) || []).length;
  ok(/G1/.test(g) && burn >= 20, '8. the engrave plan has the rows of the code (' + burn + ' G1 moves); stats: ' + stats.trim().slice(0, 80));
  await shot('8-laser');
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e.stack || e));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' }); } catch {}
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
