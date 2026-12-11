#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-vplayer-ovr.mjs — "Layer overrides per viewport" (MW.198) in the lab, headless: two viewports of one plan on a sheet,
 * FURN given another color, linetype, lineweight and transparency in the first from the Layers panel (the real color dialog,
 * lists and field), the pixels of both viewports and the model, PUBLISH to PDF, VPLAYER Color / Reset and undo, the ✕ and
 * "Clear" buttons, the Layer manager's columns, DWG save and reopen, DXF save's note.
 *
 *   flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-vplayer-ovr.mjs [--shots <dir>]
 * Run as root (test admin via tools/cadcraft-test/admin.php up|down).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/cadcraft-vplayer-ovr');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.plot', JSON.stringify({ ink: 'color' })); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms = 250) => page.waitForTimeout(ms);
const typeCmd = async (s) => { await page.focus('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(150); };
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const vps = () => page.evaluate(() => [...window.cadcraft.doc.layouts[0].entities.values()].filter((e) => e.type === 'viewport').sort((a, b) => a.x - b.x).map((e) => ({ id: e.id, lov: e.lov || null })));
const select = (id) => page.evaluate((id) => window.cadcraft.host.setSelection(new Set(id ? [id] : [])), id);
const J = JSON.stringify;

/** The colored pixels inside viewport i's frame (or the whole canvas for the model): { red, blue, gray, pale }. */
async function pixels(i) {
  await page.mouse.move(2, 2); await wait(400);
  const r = await page.evaluate((i) => {
    const cc = window.cadcraft, box = document.querySelector('.cc-canvases').getBoundingClientRect();
    if (i === null) return { x: box.x + 4, y: box.y + 4, width: box.width - 8, height: box.height - 8 };
    const v = [...cc.doc.layouts[0].entities.values()].filter((e) => e.type === 'viewport').sort((a, b) => a.x - b.x)[i];
    const a = cc.view.toScreen(v.x - v.w / 2, v.y + v.h / 2), b = cc.view.toScreen(v.x + v.w / 2, v.y - v.h / 2);
    return { x: box.x + a.x + 6, y: box.y + a.y + 6, width: b.x - a.x - 12, height: b.y - a.y - 12 };
  }, i);
  const png = (await page.screenshot({ clip: r })).toString('base64');
  return page.evaluate(async (png) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, out = { red: 0, blue: 0, gray: 0, green: 0 };
    const bg = [d[0], d[1], d[2]];
    for (let k = 0; k < d.length; k += 4) {
      const [R, G, B] = [d[k], d[k + 1], d[k + 2]];
      if (Math.abs(R - bg[0]) + Math.abs(G - bg[1]) + Math.abs(B - bg[2]) < 25) continue;
      if (R - G > 90 && R - B > 90) out.red++;
      else if (B - R > 90 && B - G > 90) out.blue++;
      else if (G - R > 90) out.green++;
      else if (Math.max(R, G, B) - Math.min(R, G, B) < 30) out.gray++;
    }
    return out;
  }, png);
}

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);

  console.log('\n== the drawing: FURN red, two viewports');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.setLayer('FURN', { color: 1, linetype: 'Continuous', lineweight: 0.5 }); d.setLayer('A-ONE', { color: 3 }); d.setLayer('FURN', {}, { current: true }); });
  await typeCmd('L'); await typeCmd('0,0'); await typeCmd('200,0'); await typeCmd('');
  await typeCmd('L'); await typeCmd('0,60'); await typeCmd('200,60'); await typeCmd('');
  await typeCmd('L'); await typeCmd('0,120'); await typeCmd('200,120'); await typeCmd('');
  await page.evaluate(() => { const d = window.cadcraft.doc; const l = d.all().filter((e) => e.type === 'line')[2]; d.change('t', () => d.update(l.id, { ...l, color: 5 })); d.setLayer('0', {}, { current: true }); });
  await page.click('[data-cmd="LAYOUT"] >> visible=true', { force: true }); await wait(900);
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('t', () => { for (const e of d.all()) d.remove(e.id); }); });
  await typeCmd('MVIEW'); await typeCmd('15,40'); await typeCmd('135,160');
  await typeCmd('MVIEW'); await typeCmd('150,40'); await typeCmd('270,160');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('t', () => { for (const e of d.all().filter((x) => x.type === 'viewport')) d.update(e.id, { ...e, cx: 100, cy: 60, s: 0.55 }); }); });
  await typeCmd('Z'); await typeCmd('E');
  let V = await vps();
  ok(V.length === 2 && !V[0].lov && !V[1].lov, 'two viewports, no overrides', J(V));
  const before = [await pixels(0), await pixels(1)];
  ok(before[0].red > 200 && before[1].red > 200 && before[0].blue > 50, 'both show the red lines and the blue one', J(before));
  await shot('01-before');
  ok(await page.locator('[data-vpo]').count() === 0, 'no viewport selected: no override cells');

  console.log('\n== 1. Layers panel: viewport 1');
  await select(V[0].id); await wait(500);
  const row = '[data-layer-row="FURN"] ';
  await page.locator(row + '[data-vpo="color"]').scrollIntoViewIfNeeded();
  ok(await page.locator(row + '[data-vpo]').count() === 4 && await page.locator('[data-vpo-head]').count() === 1 && await page.locator('[data-vpo-clear-all]').isDisabled(), 'four cells per layer, a heading, Clear disabled');
  await page.click(row + '[data-vpo="color"]');
  await page.fill('[data-color-dialog] [data-cd-entry]', '8');
  await page.click('[data-color-dialog] [data-cd-ok]'); await wait(300);
  await page.selectOption(row + '[data-vpo="lt"]', 'DASHED'); await wait(300);
  await page.selectOption(row + '[data-vpo="lw"]', '0.13'); await wait(300);
  await page.fill(row + '[data-vpo="tr"]', '50'); await page.press(row + '[data-vpo="tr"]', 'Enter'); await wait(400);
  V = await vps();
  ok(J(V[0].lov) === '{"FURN":{"color":8,"lt":"DASHED","lw":0.13,"tr":50}}' && !V[1].lov, 'viewport 1 has the four overrides, viewport 2 none', J(V));
  ok(await page.locator(row + '.cc-vpo-cell.is-set [data-vpo-clear]').count() === 4, 'each set cell is marked and has an ✕');
  ok(/\(4\)/.test(await page.textContent('[data-vpo-clear-all]')), 'the button counts 4');
  await shot('02-panel-set');
  await select(null); await wait(400);
  const after = [await pixels(0), await pixels(1)];
  ok(after[0].red === 0 && after[0].gray > 30 && after[0].blue > 20, 'viewport 1: FURN gray; the line with its own color stays blue (thin and see-through, so fewer pixels)', J(after[0]));
  ok(after[1].red === before[1].red && after[1].blue === before[1].blue, 'viewport 2 unchanged', J([before[1], after[1]]));
  await shot('03-sheet-after');
  await page.evaluate(() => window.cadcraft.doc.setSpace(null)); await typeCmd('Z'); await typeCmd('E');
  const model = await pixels(null);
  ok(model.red > 200 && model.blue > 50, 'the model tab still shows FURN red', J(model));
  await page.evaluate(() => window.cadcraft.doc.setSpace(window.cadcraft.doc.layouts[0].name)); await typeCmd('Z'); await typeCmd('E');

  console.log('\n== 2. PUBLISH to PDF');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), (async () => { await typeCmd('PUBLISH'); for (let i = 0; i < 3; i++) await typeCmd(''); })()]);
  const pdfPath = path.join(SHOTS, 'sheet.pdf'); await dl.saveAs(pdfPath);
  const raw = fs.readFileSync(pdfPath), text = raw.toString('latin1');
  let body = '';
  for (const m of text.matchAll(/stream\r?\n/g)) { const from = m.index + m[0].length, to = text.indexOf('endstream', from); try { body += zlib.inflateSync(raw.subarray(from, to)).toString('latin1') + '\n'; } catch { body += text.slice(from, to) + '\n'; } }
  fs.writeFileSync(path.join(SHOTS, 'sheet-streams.txt'), body.slice(0, 200000));
  ok(/1 0 0 RG/.test(body) && /0\.50\d* 0\.50\d* 0\.50\d* RG/.test(body) && /0 0 1 RG/.test(body), 'PDF: red (viewport 2), gray (viewport 1) and blue strokes');
  ok(/\/CA 0\.5\b/.test(text + body), 'PDF: a 50 percent stroke transparency is defined');

  console.log('\n== 3. VPLAYER');
  await select(null);
  await typeCmd('VPLAYER'); await typeCmd('C'); await typeCmd('4'); await typeCmd('FURN,A-*'); await typeCmd('A'); await typeCmd('');
  V = await vps();
  ok(V[0].lov.FURN.color === 4 && V[1].lov.FURN.color === 4 && V[0].lov['A-ONE'].color === 4 && V[1].lov['A-ONE'].color === 4 && V[0].lov.FURN.lt === 'DASHED', 'C, FURN,A-*, All: both viewports change', J(V));
  await select(V[1].id);
  await typeCmd('VPLAYER'); await typeCmd('R'); await typeCmd('FURN'); await typeCmd('C'); await typeCmd('');
  V = await vps();
  ok(!V[1].lov.FURN && V[0].lov.FURN.color === 4 && V[1].lov['A-ONE'], 'R FURN Current: cleared in the current one only', J(V));
  await typeCmd('U');
  V = await vps();
  ok(V[1].lov.FURN?.color === 4, 'Undo: the Reset comes back', J(V));
  await typeCmd('U');
  V = await vps();
  ok(!V[1].lov && V[0].lov.FURN.color === 8 && !V[0].lov['A-ONE'], 'Undo again: the Color answer is gone', J(V));
  await select(V[0].id);
  await typeCmd('VPLAYER'); await typeCmd('L'); await typeCmd('NOSUCH'); await typeCmd(''); await typeCmd('');
  ok((await page.textContent('body')).includes('Linetype "NOSUCH" is not loaded. LINETYPE ?'), 'a linetype that is not loaded is refused, naming LINETYPE');

  console.log('\n== the ✕, Clear, undo, the Layer manager');
  await select(V[0].id); await wait(400);
  await page.click(row + '[data-vpo-clear="tr"]'); await wait(300);
  ok(J((await vps())[0].lov.FURN) === '{"color":8,"lt":"DASHED","lw":0.13}', 'the ✕ clears one value', J(await vps()));
  await select((await vps())[0].id); await typeCmd('LAYER'); await wait(500);
  ok(await page.locator('[data-layer-manager] [data-lm-row="FURN"] [data-vpo]').count() === 4, 'Layer manager: the four viewport columns');
  await page.selectOption('[data-layer-manager] [data-lm-row="A-ONE"] [data-vpo="lw"]', '0.5'); await wait(400);
  ok((await vps())[0].lov['A-ONE']?.lw === 0.5, 'set from the Layer manager', J(await vps()));
  await shot('04-manager');
  await page.click('[data-layer-manager] [data-lm-close]'); await wait(400);
  await select((await vps())[0].id); await wait(400);
  await page.click('[data-layer-list] [data-vpo-clear-all]'); await wait(300);
  ok(!(await vps())[0].lov, 'Clear this viewport\'s layer overrides');
  await typeCmd('U');
  ok((await vps())[0].lov?.FURN?.lt === 'DASHED', 'and Undo brings them back', J(await vps()));

  console.log('\n== 4. DWG save and reopen; DXF note');
  const want = J((await vps()).map((v) => v.lov));
  await page.evaluate(() => window.cadcraft.doc.setSpace(null));
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  const [dx] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), typeCmd('DXFOUT')]);
  await dx.saveAs(path.join(SHOTS, 'sheet.dxf')); await wait(800);
  ok(/shows? some layers in (its|their) own color[^.]*: DXF from CadCraft does not keep that yet/.test(await page.textContent('body')), 'DXF save: the history says the overrides are left out');
  const back = await page.evaluate(async () => {
    const S = await import('/assets/apps/cadcraft/dev/dwg-save.js'), R = await import('/assets/apps/cadcraft/dev/dwg/read.js'), I = await import('/assets/apps/cadcraft/dev/dwg-import.js');
    const d = window.cadcraft.doc;
    d.load(I.importDwg(R.readDwg(S.saveDwg(d, { version: '2018' }).bytes), { versionTag: 'AC1032' }));
    d.setSpace(d.layouts[0].name);
    return JSON.stringify([...d.layouts[0].entities.values()].filter((e) => e.type === 'viewport').sort((a, b) => a.x - b.x).map((e) => e.lov || null));
  });
  ok(back === want, 'DWG saved and reopened: the same overrides on the same viewports', back + ' vs ' + want);
  await typeCmd('Z'); await typeCmd('E');
  const re = [await pixels(0), await pixels(1)];
  ok(re[0].red === 0 && re[1].red > 200, 'and drawn the same', J(re));
  await select((await vps())[0].id); await wait(500);
  await page.locator(row + '[data-vpo="color"]').scrollIntoViewIfNeeded();
  await shot('05-reopened');
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  ok(false, 'browser run', err.stack || err.message);
  console.log('  problems: ' + problems.join(' | ').slice(0, 800));
  await shot('error').catch(() => {});
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
