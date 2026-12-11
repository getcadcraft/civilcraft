#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw172.mjs — MW.172: Alignment from a line on the real page: a feature line with a tangent arc of radius 200 and a
 * sharp corner (menu entry, command search, dialog, PI table, start station, one undo step, reverse, keep off), two arcs in a
 * row (the list of places, zoom), a closed line refused, picking by click, the profile view, save and reopen, and a DXF
 * polyline opened as linework (arcs read back from its chords). Headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag mw172). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-mw172.mjs
 * Shots in tmp/shots/mw172/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/mw172'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'mw172'], { encoding: 'utf8' }) || '{}');

/** Straights and arcs end to end → feature line vertices (bulges) and the true length. */
function turtle(steps, x, y, h = 0) {
  const pts = [{ x, y, z: 100 }]; let length = 0;
  for (const s of steps) {
    if (s.turn !== undefined) h += s.turn * Math.PI / 180;
    else if (s.line) { x += s.line * Math.cos(h); y += s.line * Math.sin(h); length += s.line; pts.push({ x, y, z: 100 }); }
    else {
      const d = s.deg * Math.PI / 180, sg = Math.sign(d), cx = x - sg * s.r * Math.sin(h), cy = y + sg * s.r * Math.cos(h), a0 = Math.atan2(y - cy, x - cx);
      pts[pts.length - 1].b = Math.tan(d / 4); x = cx + s.r * Math.cos(a0 + d); y = cy + s.r * Math.sin(a0 + d); h += d; length += s.r * Math.abs(d); pts.push({ x, y, z: 100 });
    }
  }
  return { pts, length };
}
const L1 = turtle([{ line: 300 }, { r: 200, deg: 40 }, { line: 250 }, { turn: -70 }, { line: 180 }], 0, 0);
const L2 = turtle([{ line: 150 }, { r: 200, deg: 40 }, { r: 350, deg: 25 }, { line: 150 }], 0, -500);
const fl = (id, name, pts, closed = false) => ({ id, name, pts, closed, use: 'off', cut: 2, fill: 3, daylight: false });
const mkpoints = []; { let n = 1; for (let x = -100; x <= 1100; x += 100) for (let y = -700; y <= 500; y += 100) mkpoints.push([String(n++), x, y, 100 + x * 0.004, 'G']); }
const MINE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'mw172', units: 'ft', points: mkpoints, seq: 900, alignments: [], pads: [], features: [
  fl('f1', 'Centerline A', L1.pts), fl('f2', 'Centerline B', L2.pts), fl('f3', 'Pond edge', [{ x: 800, y: -300, z: 100 }, { x: 900, y: -300, z: 100 }, { x: 900, y: -200, z: 100 }], true)] });

// a DXF with one lightweight polyline: straight, a 40° arc of radius 200, straight
const D = turtle([{ line: 300 }, { r: 200, deg: 40 }, { line: 250 }], 0, 300);
const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015', '9', '$INSUNITS', '70', '2', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LWPOLYLINE', '5', '2A', '100', 'AcDbEntity', '8', 'ROAD-CL', '100', 'AcDbPolyline', '90', String(D.pts.length), '70', '0',
  ...D.pts.flatMap((p) => ['10', String(p.x), '20', String(p.y), ...(p.b ? ['42', String(p.b)] : [])]), '0', 'ENDSEC', '0', 'EOF'].join('\n') + '\n';
const DXF = path.join(SHOTS, 'road.dxf'); fs.writeFileSync(DXF, dxf);

admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const open = async (text) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'mw172.civilcraft.json'); }, text);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const status = () => page.locator('[data-status]').textContent();
  const state = () => E(() => { const p = window.civilcraft.project; return { al: p.state.alignments.map((a) => { const x = p.alignment(a); return { id: a.id, start: a.start, pis: a.pis, ok: x.ok, length: x.length, end: x.end, curves: x.curves.length, p0: x.ok ? x.pointAt(x.start) : null }; }), features: (p.state.features || []).map((f) => f.id), sel: window.civilcraft.sel }; });
  const run = async () => { await E(() => window.civilcraft.command('alignment-from-line')); await page.waitForTimeout(250); };
  const dialog = async ({ sta, reverse, keep } = {}) => {
    await page.waitForSelector('[data-alfl-dialog][open]');
    if (sta !== undefined) await page.fill('[data-alfl-start]', sta);
    if (reverse) await page.check('[data-alfl-reverse]');
    if (keep === false) await page.uncheck('[data-alfl-keep]');
    await page.click('[data-alfl-ok]'); await page.waitForTimeout(400);
  };
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(300); };
  const select = async (id) => { await E((i) => window.civilcraft.select(i ? { kind: 'feature', id: i } : null), id); await page.waitForTimeout(150); };

  await open(MINE);
  ok(await page.locator('.cv-tools [data-cmd="alignment-from-line"]').count() === 1, 'the command is in the toolbar menu');

  console.log('\nA feature line: straight, tangent arc R200, straight, corner, straight');
  await select('f1');
  const more = page.locator('.cv-tools [aria-label="Surface"] [data-group-menu], .cv-tools [aria-label="Surface"] [data-bs-toggle="dropdown"], .cv-tools [aria-label="Surface"] [aria-haspopup]').first();
  if (await more.count()) { await more.click(); await page.waitForTimeout(200); }
  if (await page.locator('.cv-tools [data-cmd="alignment-from-line"]').isVisible()) { await page.click('.cv-tools [data-cmd="alignment-from-line"]'); ok(true, 'run from Surface › More'); } else { ok(false, 'the menu entry could be clicked'); await run(); }
  await page.waitForSelector('[data-alfl-dialog][open]');
  ok((await page.locator('[data-alfl-start]').inputValue()).startsWith('0+00'), 'start station defaults to 0+00: ' + await page.locator('[data-alfl-start]').inputValue());
  ok(await page.locator('[data-alfl-keep]').isChecked() && !(await page.locator('[data-alfl-reverse]').isChecked()), 'Keep on, Reverse off');
  await shot('01-dialog.png');
  await dialog({ sta: '10+00' });
  let s = await state(); const a = s.al[0];
  ok(s.al.length === 1 && a.ok, 'one alignment made', s.al);
  ok(a.pis.length === 4 && near(a.pis[1].r, 200) && a.pis[2].r === 0, 'radius 200 at the first interior PI, none at the corner', a.pis);
  ok(near(a.length, L1.length), 'length equals the line: ' + a.length.toFixed(4) + ' vs ' + L1.length.toFixed(4));
  ok(a.start === 1000 && near(a.end, 1000 + L1.length), 'stationing from 10+00');
  ok(await page.locator('[data-alfl-notes]').count() === 0, 'no list: everything fitted');
  ok(s.sel?.kind === 'alignment' && s.sel.id === a.id && s.features.length === 3, 'the alignment is selected and the line kept');
  ok(/1 curve\./.test(await status()), 'status: ' + await status());
  const radii = await E(() => [...document.querySelectorAll('[data-props] input')].map((i) => i.value));
  ok(radii.some((v) => /^200(\.0+)?$/.test(v)), 'the PI table shows radius 200', radii);
  await shot('02-made.png');
  await undo(); s = await state();
  ok(s.al.length === 0 && s.features.length === 3, 'one Undo removes the alignment; the line is there', s);

  console.log('\nReverse, and the line not kept (command search)');
  await select('f1');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(400);
  await page.keyboard.type('Alignment from a line'); await page.waitForTimeout(500); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const viaSearch = await page.locator('[data-alfl-dialog][open]').count() === 1;
  ok(viaSearch, 'command search runs it');
  if (!viaSearch) { await page.keyboard.press('Escape'); await run(); }
  await dialog({ reverse: true });
  s = await state();
  const end = L1.pts.at(-1);
  ok(near(s.al[0].p0.x, end.x, 1e-5) && near(s.al[0].p0.y, end.y, 1e-5) && near(s.al[0].pis[2].r, 200), 'reversed: stations start at the other end', s.al[0]);
  await undo();
  await select('f1'); await run();
  await page.waitForSelector('[data-alfl-dialog][open]'); await page.uncheck('[data-alfl-keep]');
  ok(/deleted/.test(await page.locator('[data-alfl-side]').textContent()), 'unticking Keep says the line will be deleted');
  await page.fill('[data-alfl-start]', 'abc'); await page.click('[data-alfl-ok]');
  ok(await page.locator('[data-alfl-wrong]').isVisible() && (await state()).al.length === 0, 'a bad station is refused in the dialog');
  await page.fill('[data-alfl-start]', '0+00'); await page.click('[data-alfl-ok]'); await page.waitForTimeout(400);
  s = await state();
  ok(s.al.length === 1 && !s.features.includes('f1'), 'line removed with the alignment made', s);
  await undo(); s = await state();
  ok(s.al.length === 0 && s.features.includes('f1'), 'one Undo brings the line back and removes the alignment', s);

  console.log('\nTwo arcs in a row');
  await select('f2'); await run(); await dialog();
  s = await state();
  ok(s.al.length === 1 && s.al[0].ok && s.al[0].curves === 2 && near(s.al[0].length, L2.length, 1e-5), 'alignment with two curves, same length', s.al[0]);
  await page.waitForSelector('[data-alfl-notes]');
  const note = await page.locator('[data-alfl-note]').first().textContent();
  ok(await page.locator('[data-alfl-note]').count() === 1 && /^\d+\+\d\d/.test(note.trim()) && /no straight between/.test(note) && /Differs by/.test(note), 'the list names the station, what and how far: ' + note);
  await shot('03-notes.png');
  const z0 = await E(() => window.civilcraft.view.zoom);
  await page.click('[data-alfl-zoom]'); await page.waitForTimeout(400);
  ok(await E(() => window.civilcraft.view.zoom) > z0 * 1.5, 'Zoom goes to the place');
  await shot('04-zoomed.png');
  await undo();
  ok(await page.locator('[data-alfl-notes]').count() === 0, 'the list closes when the alignment is undone');

  console.log('\nClosed line, and picking by click');
  await select('f3'); await run();
  ok(await page.locator('[data-alfl-dialog]').count() === 0 && /closed/.test(await status()), 'a closed line is refused with words: ' + await status());
  await E(() => window.civilcraft.command('fit')); await select(null); await page.waitForTimeout(400); await run();
  const at = await E(() => window.civilcraft.toScreen(150, 0));
  await page.mouse.click(at.x, at.y); await page.waitForTimeout(500);
  ok(await page.locator('[data-alfl-dialog][open]').count() === 1 && /Centerline A/.test(await page.locator('[data-alfl-dialog]').textContent()), 'a click on the line picks it');
  await dialog({ sta: '10+00' });

  console.log('\nProfile, save and reload');
  s = await state(); const made = s.al[0];
  await E(() => window.civilcraft.command('profile')); await page.waitForTimeout(700);
  ok(await page.locator('[data-profile-panel]').isVisible(), 'the profile view opens on it');
  const eg = await E((id) => { const p = window.civilcraft.project; return (p.egProfile(p.state.alignments.find((x) => x.id === id)) || []).length; }, made.id);
  ok(eg > 2, 'existing ground along it (' + eg + ' points)');
  await shot('05-profile.png');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(saved);
  s = await state();
  ok(s.al.length === 1 && near(s.al[0].length, made.length, 1e-9) && s.al[0].start === 1000 && near(s.al[0].pis[1].r, 200), 'saved and reopened: the same alignment', s.al[0]);

  console.log('\nA DXF polyline opened as linework');
  await open(MINE);
  const chooser = page.waitForEvent('filechooser');
  await E(() => window.civilcraft.command('cad-open'));
  await (await chooser).setFiles(DXF);
  await page.waitForSelector('[data-cad-go]'); await page.click('[data-cad-go]'); await page.waitForTimeout(1200);
  await select(null); await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(500); await run();
  const on = await E(() => window.civilcraft.toScreen(150, 300));
  await page.mouse.click(on.x, on.y); await page.waitForTimeout(700);
  ok(await page.locator('[data-alfl-dialog][open]').count() === 1, 'a click picks the layer line', await status());
  ok(await page.locator('[data-alfl-keep]').isDisabled() && /always kept/.test(await page.locator('[data-alfl-side]').textContent()), 'a layer line is always kept, and it says so');
  await dialog();
  s = await state();
  ok(s.al.length === 1 && s.al[0].curves === 1 && near(s.al[0].pis[1].r, 200, 1e-4) && near(s.al[0].length, D.length, 1e-4), 'one curve of radius 200, the true length', s.al[0]);
  ok(/read back/.test(await status()), 'status says the curve was read back: ' + await status());
  await shot('06-dxf.png');

  ok(problems.length === 0, 'no console or page errors', problems);
} finally {
  await browser.close();
  admin('down');
}
console.log(`\nMW.172 browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
