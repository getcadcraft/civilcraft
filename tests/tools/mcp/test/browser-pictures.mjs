#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-pictures.mjs — MW.423 in a real CadCraft window at /lab/cadcraft: verified save, numbered marks, region, since.
 *   node tools/mcp/test/browser-pictures.mjs [--shots <dir>]     (root; own test admin, taken down at the end)
 * The tools are called through host.control.person.call: the dispatcher an MCP client reaches (schema, groups, log).
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const args = process.argv.slice(2), si = args.indexOf('--shots'), SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/mcp/test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + ' ' + (typeof x === 'string' ? x : JSON.stringify(x).slice(0, 400))); } };
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: 'block', acceptDownloads: true });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const call = (name, a = {}) => page.evaluate(async ([n, a]) => { const r = await window.cadcraft.control.person.call(n, a); return { isError: !!r.isError, sc: r.structuredContent, content: (r.content || []).map((c) => c.type === 'image' ? { type: 'image', len: c.data.length, head: c.data.slice(0, 12), data: c.data } : c) }; }, [name, a]);
const saveShot = (r, name) => { if (SHOTS && r.content[0]?.data) fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.content[0].data, 'base64')); };
try {
  await page.goto('https://getcadcraft.com/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  // a drawing of 20 objects (10 lines, 10 circles) on two layers
  await page.evaluate(() => { const d = window.cadcraft.doc; d.addLayer({ name: 'Walls', color: 1 }); d.change('seed', () => { for (let i = 0; i < 20; i++) d.add(i % 2 ? { type: 'circle', cx: i * 10, cy: 5, r: 3, layer: 'Walls' } : { type: 'line', x1: i * 10, y1: 0, x2: i * 10 + 8, y2: 10, layer: '0' }); }); window.cadcraft.view.fit?.(); });
  console.log('\n== 1 verified save');
  const dl = page.waitForEvent('download', { timeout: 20000 });
  const sv = await call('drawing_save', { format: 'dxf2000', verify: true });
  const file = await dl; const buf = fs.readFileSync(await file.path());
  ok(!sv.isError && sv.sc.verified === true, 'drawing_save verify: verified true', sv.sc);
  ok(sv.sc.bytes === buf.length, 'bytes (' + sv.sc.bytes + ') equals the download size (' + buf.length + ')');
  ok(sv.sc.sha256 === crypto.createHash('sha256').update(buf).digest('hex'), 'sha256 equals the hash of the downloaded file computed outside');
  ok(sv.sc.counts && sv.sc.counts.objectsFound === 20, 'counts: 20 objects read back', sv.sc.counts);
  const plain = page.waitForEvent('download', { timeout: 20000 });
  const sv0 = await call('drawing_save', { format: 'dxf2000' }); await plain;
  ok(!sv0.isError && sv0.sc.verified === undefined && sv0.sc.sha256 === undefined && 'saved' in sv0.sc && 'printed' in sv0.sc, 'without verify the answer is as before', sv0.sc);
  const dw = page.waitForEvent('download', { timeout: 20000 });
  const sv2 = await call('drawing_save', { format: 'dwg', verify: true }); await dw;
  ok(sv2.sc.verified === true, 'DWG verified true too', sv2.sc);

  console.log('\n== 2 marks');
  const view0 = await page.evaluate(() => { const v = window.cadcraft.view; return [v.cx, v.cy, v.zoom]; });
  const sh0 = await call('view_screenshot', { maxSize: 800 });
  ok(!sh0.isError && sh0.content[0].type === 'image' && sh0.sc.marks === undefined, 'plain screenshot as before (no marks key)');
  saveShot(sh0, '0-plain');
  const mk = await call('view_screenshot', { maxSize: 1000, marks: true });
  saveShot(mk, '1-marks');
  ok(!mk.isError && mk.sc.marks.length > 0 && mk.sc.marks.length + mk.sc.unmarked <= 20, 'marks listed: ' + mk.sc.marks?.length + ' tagged, ' + mk.sc.unmarked + ' unmarked');
  const t3 = mk.sc.marks[2]; const og = await call('object_get', { id: t3.id });
  ok(og.sc && og.sc.type === t3.type && og.sc.layer === t3.layer, 'object_get of the handle listed as 3 is that object', [t3, og.sc && og.sc.type]);
  const only = await call('view_screenshot', { marks: [t3.id] });
  ok(only.sc.marks.length === 1 && only.sc.marks[0].id === t3.id, 'marks as a list tags only those');

  console.log('\n== 3 region');
  const rg = await call('view_screenshot', { region: [30, -2, 50, 12], maxSize: 600 });
  saveShot(rg, '2-region');
  ok(!rg.isError && rg.sc.width === 600 && rg.sc.height === 420, 'region picture 600 x 420', rg.sc);
  const view1 = await page.evaluate(() => { const v = window.cadcraft.view; return [v.cx, v.cy, v.zoom]; });
  ok(JSON.stringify(view0) === JSON.stringify(view1), 'the view did not move', [view0, view1]);
  ok(await page.evaluate(() => window.cadcraft.host.selection.size === 0), 'selection untouched');

  console.log('\n== 4 since');
  const tok = await call('view_mark');
  ok(!tok.isError && /^m\d+$/.test(tok.sc.mark), 'view_mark mark', tok.sc);
  const cmd = await call('command_run', { input: ['CIRCLE', '95,50', '8'] });
  const ln = await page.evaluate(() => [...window.cadcraft.doc.model.values()].find((e) => e.type === 'line').id);
  const mv = await call('command_run', { input: ['MOVE', { entity: ln }, '', '0,0', '0,3', ''] });
  const sn = await call('view_screenshot', { since: tok.sc.mark, region: [-5, -5, 205, 70], maxSize: 1000, marks: true });
  saveShot(sn, '3-since');
  ok(!sn.isError && sn.sc.since.added.length === 1 && sn.sc.since.changed.length === 1 && sn.sc.since.changed[0] === ln && sn.sc.since.removed.length === 0, 'since lists the circle added and the line changed', sn.sc.since);
  const pix = await page.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let gray = 0, color = 0; for (let i = 0; i < d.length; i += 4) { const [r, gg, b] = [d[i], d[i + 1], d[i + 2]]; if (r > 250 && gg > 250 && b > 250) continue; if (Math.abs(r - gg) < 6 && Math.abs(gg - b) < 6) gray++; else color++; } return { gray, color }; }, sn.content[0].data);
  ok(pix.gray > 0 && pix.color > 0, 'picture has gray (unchanged) and colored (changed) pixels', pix);
  const bad = await call('view_screenshot', { since: 'nope' });
  ok(bad.isError && /view_mark/.test(JSON.stringify(bad.content)), 'unknown mark is an error in words', bad.content);
  ok(!problems.length, 'no console errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack || e)); }
finally { await browser.close(); execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
