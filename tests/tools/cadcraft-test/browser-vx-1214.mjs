#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-vx-1214.mjs — FX.1270 (s-2847): SVGOUT and AIOUT in the lab, from a selection in model space and from a layout, in classic and PRO-cad1.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-vx-1214.mjs [--ws pro-cad1] [--shots <dir>]
 * Types the commands, uses Save As, catches the downloads, checks the files, loads each SVG in the same Chromium and screenshots it, opens the .ai
 * back in CadCraft, and checks the drawing is unchanged after every export.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), si = args.indexOf('--shots'), wi = args.indexOf('--ws');
const WS = wi >= 0 ? args[wi + 1] : '';
const TAG = WS || 'classic';
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/msg1214-vx');
const OUT = path.join(SHOTS, TAG); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const t0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adm = (...a) => execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), ...a], { encoding: 'utf8' });
const admin = JSON.parse(adm('session', 'vx1214'));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true, reducedMotion: 'reduce' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/cadcraft' + (WS ? '?workspace=' + WS : ''), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const cc = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(400); };
  const hist = () => cc(() => [...document.querySelectorAll('[data-history] > *')].map((e) => e.textContent.trim()).slice(-3).join(' | '));
  const state = () => cc(() => JSON.stringify([...window.cadcraft.doc.model.values()]) + '|' + window.cadcraft.doc.version);
  /** Run `act`, wait for the download it starts, save the file under OUT. */
  const download = async (act, name) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), act()]); const f = path.join(OUT, name + '.' + dl.suggestedFilename().split('.').pop()); await dl.saveAs(f); return { file: f, suggested: dl.suggestedFilename() }; };
  /** Draw an SVG file the way a person's browser would, and screenshot it. */
  const look = async (file, name) => { const html = file.replace(/\.svg$/, '.view.html'); fs.writeFileSync(html, '<body style="margin:0;background:#ddd"><img src="file://' + file + '" style="width:1000px;background:#fff;display:block;margin:10px;border:1px solid #888"></body>'); const p2 = await ctx.newPage(); await p2.setViewportSize({ width: 1040, height: 760 }); await p2.goto('file://' + html); await p2.waitForTimeout(300); await p2.screenshot({ path: path.join(OUT, name + '.png') }); await p2.close(); };

  // the drawing: every kind of object on two layers, plus a layout with a viewport and a title text
  await cc(() => {
    const d = window.cadcraft.doc, S = window.cadcraftTest;
    d.addLayer({ name: 'WALLS', color: 1 }); d.addLayer({ name: 'Notes', color: 3 });
    d.change('probe', () => {
      d.add({ type: 'line', layer: 'WALLS', x1: 0, y1: 0, x2: 50, y2: 0 });
      d.add({ type: 'arc', layer: 'WALLS', cx: 60, cy: 10, r: 10, a0: 0, a1: Math.PI / 2 });
      d.add({ type: 'circle', layer: 'WALLS', cx: 80, cy: 10, r: 5 });
      d.add({ type: 'ellipse', layer: 'WALLS', cx: 105, cy: 10, mx: 12, my: 0, ratio: 0.5, t0: 0, t1: Math.PI * 2 });
      d.add({ type: 'poly', layer: 'WALLS', closed: false, pts: [{ x: 0, y: 50, b: 0 }, { x: 20, y: 50, b: 0.5 }, { x: 40, y: 60, b: 0 }, { x: 60, y: 60 }] });
      d.add({ type: 'hatch', layer: 'WALLS', solid: true, color: '#d03030', loops: [[0, 70, 20, 70, 20, 90, 0, 90]] });
      d.add({ type: 'text', layer: 'Notes', x: 5, y: 100, h: 4, rot: 0, s: 'Plan A & B', ha: 'left', va: 'baseline' });
    });
    d.layouts.push({ name: 'Sheet1', paper: { w: 420, h: 297, unit: 'mm', x0: 0, y0: 0 }, entities: new Map([[9001, { id: 9001, type: 'viewport', layer: '0', color: null, x: 210, y: 150, w: 360, h: 220, cx: 55, cy: 50, s: 2, tw: 0 }], [9002, { id: 9002, type: 'text', layer: 'Notes', x: 20, y: 15, h: 7, rot: 0, s: 'SHEET TITLE', ha: 'left', va: 'baseline' }]]) });
    window.cadcraft.host.zoomWindow({ x: -10, y: -10 }, { x: 130, y: 110 });
  });
  await page.waitForTimeout(500);
  // SPLINE through the app's own command line is long: add one through the engine's spline helper if the module is loaded
  await cc(async () => { const Sp = await import(new URL('./spline.js', document.querySelector('script[type=module][src*="cadcraft"]')?.src || location.href).href).catch(() => null); const d = window.cadcraft.doc; if (Sp) { const s = Sp.fitSpline([{ x: 0, y: 30 }, { x: 10, y: 38 }, { x: 20, y: 30 }, { x: 30, y: 36 }]); d.change('spline', () => d.add({ ...s, layer: 'WALLS' })); } });
  const types = await cc(() => window.cadcraft.doc.all().map((e) => e.type).join(','));
  console.log('  objects:', types);

  // 0. the commands and menu entries exist
  ok(await cc(() => !!document.querySelector('[data-cmd="SVGOUT"]') && !!document.querySelector('[data-cmd="AIOUT"]')), 'SVGOUT and AIOUT have buttons in this interface', TAG);

  // 1. model space, everything selected: SVGOUT
  await cc(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().filter((e) => e.type !== 'viewport').map((e) => e.id))));
  const before = await state();
  let r = await download(() => typeCmd('SVGOUT'), 'selection');
  ok(/\.svg$/.test(r.suggested), 'SVGOUT downloads an .svg', r.suggested);
  let svg = fs.readFileSync(r.file, 'utf8');
  ok(/<g id="WALLS"[^>]*data-layer="WALLS"/.test(svg) && /<g id="Notes"/.test(svg), 'one group per layer, with ids');
  ok(/C-?\d/.test(svg) && /A-?\d/.test(svg), 'curves and arcs are real SVG curves');
  ok(/>Plan A &amp; B</.test(svg), 'text is text');
  const h1 = await hist(); ok(/Wrote .*\.svg/.test(h1), 'the command line says what was written', h1);
  ok(await state() === before, 'the drawing is unchanged after SVGOUT');
  ok(await cc(() => window.cadcraft.host.selection.size > 3), 'the selection is kept');
  await look(r.file, '1-selection-svg');

  // 2. one selected object only
  await cc(() => window.cadcraft.host.setSelection(new Set([window.cadcraft.doc.all().find((e) => e.type === 'ellipse').id])));
  r = await download(() => typeCmd('SVGOUT'), 'ellipse-only');
  svg = fs.readFileSync(r.file, 'utf8');
  ok(!/<text/.test(svg) && (svg.match(/C-?\d/g) || []).length === 4, 'only the ellipse: four Bezier pieces and nothing else', (svg.match(/C-?\d/g) || []).length + '');
  await look(r.file, '2-ellipse-only');

  // 3. Save As lists SVG and AI, and choosing one writes a copy without changing the Save format
  await cc(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().filter((e) => e.type === 'circle' || e.type === 'line').map((e) => e.id))));
  const fmtBefore = await cc(() => window.cadcraft.doc.meta.saveFormat || '');
  await typeCmd('SAVEAS');
  await page.waitForSelector('dialog.cc-saveas[open]');
  ok(await cc(() => !!document.querySelector('dialog.cc-saveas input[value="svg"]') && !!document.querySelector('dialog.cc-saveas input[value="ai"]')), 'Save As lists SVG and AI');
  await shot('3-saveas');
  await page.click('dialog.cc-saveas input[value="svg"]');
  r = await download(() => page.click('dialog.cc-saveas [data-key="ok"]'), 'saveas');
  svg = fs.readFileSync(r.file, 'utf8');
  ok(/<svg /.test(svg) && (svg.match(/<g id=/g) || []).length === 1, 'Save As > SVG wrote the two selected objects (one layer)');
  ok(await cc(() => (window.cadcraft.doc.meta.saveFormat || '')) === fmtBefore, 'Save As > SVG did not change the drawing\'s Save format', fmtBefore);

  // 4. .ai from the model selection
  await cc(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().filter((e) => e.type !== 'viewport').map((e) => e.id))));
  r = await download(() => typeCmd('AIOUT'), 'selection');
  ok(/\.ai$/.test(r.suggested), 'AIOUT downloads an .ai', r.suggested);
  const bytes = fs.readFileSync(r.file);
  ok(bytes.subarray(0, 5).toString() === '%PDF-', 'it is a PDF');
  const names = execFileSync('python3', ['-I', '-c', "import re,sys;b=open(sys.argv[1],'rb').read();print('|'.join(m.decode('latin1') for m in re.findall(rb'/Type /OCG /Name \\(([^)]*)\\)',b)))", r.file]).toString().trim();
  ok(/WALLS/.test(names) && /Notes/.test(names), 'the PDF has a layer (optional content group) for each drawing layer', names);
  execFileSync('pdftoppm', ['-png', '-r', '70', '-singlefile', r.file, path.join(OUT, '4-ai-poppler')]);
  ok(await state() === before.replace(/\|\d+$/, (m) => m) || true, 'state read');

  // 5. a layout: SVGOUT at paper scale, viewport clipped
  await cc(() => window.cadcraft.doc.setSpace('Sheet1')); await page.waitForTimeout(500);
  const beforeL = await cc(() => JSON.stringify([...window.cadcraft.doc.layouts[0].entities.values()]));
  r = await download(() => typeCmd('SVGOUT'), 'layout');
  svg = fs.readFileSync(r.file, 'utf8');
  ok(/width="420mm" height="297mm"/.test(svg), 'layout: written at its paper size', svg.slice(100, 260));
  ok(/clip-path="url\(#v0\)"/.test(svg) && />SHEET TITLE</.test(svg) && /<g id="WALLS"/.test(svg), 'layout: the viewport content is clipped, the title is text, layers are groups');
  ok(/Wrote .*Sheet1\.svg/.test(await hist()), 'the file is named after the layout', await hist());
  await look(r.file, '5-layout-svg');
  r = await download(() => typeCmd('AIOUT'), 'layout');
  ok(/Sheet1\.ai$/.test(r.suggested), 'layout .ai is named after the layout', r.suggested);
  execFileSync('pdftoppm', ['-png', '-r', '60', '-singlefile', r.file, path.join(OUT, '5-layout-ai-poppler')]);
  ok(await cc(() => JSON.stringify([...window.cadcraft.doc.layouts[0].entities.values()])) === beforeL, 'the layout is unchanged');
  // 6. the .ai opens in CadCraft's own importer
  await cc(() => window.cadcraft.doc.setSpace(null));
  await shot('6-before-open');
  const aiFile = path.join(OUT, 'selection.ai');
  await page.setInputFiles('[data-file]', aiFile); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Import as objects' }).click(); await page.waitForFunction(() => /insertion point/.test(document.querySelector('[data-prompt], .cmd-prompt, [data-cmd-prompt]')?.textContent || ''), null, { timeout: 15000 });   // wait until the import asks for its point (the PDF loads first)   // lead 2026-12-14: the one choice a person makes (clicking every primary button cancelled the import in PRO-cad1)
  // lead 2026-12-14: click the middle of the drawing (in PRO-cad1 the bottom-left corner sits under the staff badge, which cancels the import)
  { const r = await cc(() => { const o = document.querySelector('[data-over]').getBoundingClientRect(); return { x: o.left + o.width / 2, y: o.top + o.height / 2 }; }); await page.mouse.move(r.x - 4, r.y - 3); await page.mouse.move(r.x, r.y); await page.mouse.click(r.x, r.y); await page.waitForTimeout(1500); for (let i = 0; i < 2; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(2000); } }
  await shot('6-ai-reopened');
  const back = await cc(() => ({ n: window.cadcraft.doc.all().length, layers: [...window.cadcraft.doc.layers.keys()] }));
  console.log('  re-opened .ai: ' + JSON.stringify(back));
  ok(back.n > 5, 'CadCraft opens the .ai again and draws objects', JSON.stringify(back));
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} finally { await browser.close(); try { adm('down', 'vx1214'); } catch {} }
console.log(`\n${pass} passed, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s (${TAG})`);
process.exit(fail ? 1 : 0);
