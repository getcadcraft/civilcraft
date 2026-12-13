#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-settings.mjs — 0.14 MW.385: the Drawing panel's Standard and Line group (headless Chromium, lab).
 * A part with a section view: pick ASME (the name reads SECTION A-A), back to ISO, pick line group 0.7 / 0.35 (the sheet's
 * pens, the saved keys), Undo, save and reopen.
 *   PC_EXACT=0 node tools/partcraft-test/browser-drawing-settings.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== drawing settings: standard and line group (MW.385)');
  const part = h.F.flange().part; part.drawing = { section: { of: 'front' } };
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), JSON.stringify(part));
  await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  const words = () => pc(() => window.partcraft.drawing.sheet.texts.map((q) => q.text));
  const pens = () => pc(() => [...new Set(window.partcraft.drawing.sheet.strokes.filter((q) => q.segs.length).map((q) => q.width))].sort());
  const pick = (name, v) => page.selectOption(`[data-props] [data-draw="${name}"]`, v);
  ok(await page.locator('[data-props] [data-draw="standard"]').count() === 1 && await page.locator('[data-props] [data-draw="line-group"]').count() === 1, 'the Drawing panel has Standard and Line group');
  ok((await words()).includes('Section A-A'), 'ISO: the section is named Section A-A');
  const p0 = await pens();
  await pick('standard', 'asme'); await page.waitForTimeout(400);
  ok((await words()).includes('SECTION A-A') && await pc(() => window.partcraft.part.drawing.standard === 'asme'), 'ASME: the section is named SECTION A-A, the key is saved');
  await shot('settings-asme');
  await pick('standard', 'iso'); await page.waitForTimeout(400);
  ok((await words()).includes('Section A-A') && await pc(() => window.partcraft.part.drawing.standard === undefined), 'back to ISO: Section A-A, the key is gone');
  await pick('line-group', '0.7'); await page.waitForTimeout(400);
  const p1 = await pens();
  ok(p1.includes(0.7) && p1.includes(0.35) && !p1.includes(0.5), 'line group 0.7 / 0.35: the sheet pens are ' + p1 + ' (before: ' + p0 + ')');
  const w = await page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg [stroke-width]')].map((e) => Number(e.getAttribute('stroke-width'))));
  ok(w.includes(0.7), 'the sheet in the page draws a 0.7 mm line');
  await shot('settings-line-group');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok(!(await pc(() => window.partcraft.part.drawing.lineGroup)), 'Undo takes the line group back');
  await pick('line-group', '0.35'); await page.waitForTimeout(300);
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), saved); await built();
  ok(await pc(() => window.partcraft.part.drawing?.lineGroup === 0.35), 'saved and reopened: the line group is kept');
  // lane 2: font, language, use as my default
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  ok(await page.locator('[data-props] [data-draw="font"]').count() === 1 && await page.locator('[data-props] [data-draw="language"]').count() === 1 && await page.locator('[data-props] [data-draw="use-default"]').count() === 1, 'the panel has Font, Language and Use as my default');
  const before = await pc(() => window.partcraft.drawing.sheet.texts.find((q) => /Section A-A/.test(q.text))?.text);
  await pick('font', 'serif'); await page.waitForTimeout(400);
  ok(await pc(() => window.partcraft.part.drawing.font === 'serif' && window.partcraft.drawing.sheet.font === 'serif'), 'Font serif: the key is saved and the sheet carries it');
  const fam = await page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((e) => getComputedStyle(e).fontFamily).filter(Boolean).slice(0, 3));
  ok(fam.length > 0 && fam.every((f) => /Times|serif/i.test(f)), 'the sheet in the page writes its words in a serif family: ' + fam[0]);
  const wid = await pc(() => window.partcraft.drawing.sheet.texts.find((q) => /^Section/.test(q.text))?.text);
  await shot('settings-font-serif');
  await pick('standard', 'asme'); await pick('language', 'es-ES'); await page.waitForTimeout(900);
  const ws = await words();
  ok(await pc(() => window.partcraft.part.drawing.language === 'es-ES'), 'language Spanish is saved with the drawing');
  ok(ws.some((x) => /SECCI.N A-A/i.test(x)) && !ws.includes('Section A-A') && !ws.includes('SECTION A-A'), 'ASME with Spanish: the section name is Spanish: ' + ws.filter((x) => /A-A/.test(x)));
  ok(ws.some((x) => /^Escala$|^ESCALA|^Escala/i.test(x)) || ws.some((x) => /escala/i.test(x)), 'the title block captions are Spanish: ' + ws.filter((x) => /scale|escala/i.test(x)).join(','));
  await shot('settings-asme-spanish');
  const dl = page.waitForEvent('download');
  await page.click('[data-props] button:has-text("Export PDF")');
  const pdfPath = path.join(h.OUT, 'drawing-settings.pdf');
  await (await dl).saveAs(pdfPath);
  const { spawnSync } = await import('node:child_process');
  if (spawnSync('which', ['pdftotext']).status === 0) {
    const txt = spawnSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' }).stdout, fonts = spawnSync('pdffonts', [pdfPath], { encoding: 'utf8' }).stdout;
    ok(/SECCI.N A-A/i.test(txt) && /Escala/i.test(txt) && !/SECTION A-A/.test(txt), 'the PDF has the Spanish section name and title block caption');
    ok(/Times/.test(fonts), 'the PDF names the Times face: ' + fonts.split('\n').slice(2, 3).join(''));
  } else console.log('  skip pdftotext missing');
  await page.locator('[data-props] [data-draw="use-default"]').click(); await page.waitForTimeout(300);
  const dflt = await page.evaluate(() => JSON.parse(localStorage.getItem('pc.drawing.defaults') || 'null'));
  ok(dflt && dflt.font === 'serif' && dflt.language === 'es-ES' && dflt.standard === 'asme', 'Use as my default keeps the settings in this browser: ' + JSON.stringify(dflt));
  // a new part's drawing starts with the default
  const part2 = h.F.flange().part;
  await pc((t) => window.partcraft.openText(t, 'Plain.partcraft.json'), JSON.stringify(part2)); await built();
  await page.waitForTimeout(500);
  const started = await pc(() => { const d = window.partcraft.part.drawing; return d ? { font: d.font, language: d.language, standard: d.standard } : null; });
  ok(!started || started.font === undefined, 'a part saved before keeps looking as it did until the drawing is opened (' + JSON.stringify(started) + ')');
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  await page.waitForTimeout(800);
  ok(await pc(() => window.partcraft.drawing.sheet.font === 'serif') && (await page.locator('[data-props] [data-draw="standard"]').inputValue()) === 'asme' && (await page.locator('[data-props] [data-draw="language"]').inputValue()) === 'es-ES', 'a drawing opened for the first time starts with the default (serif, ASME, Spanish)');
  await page.evaluate(() => localStorage.removeItem('pc.drawing.defaults'));
  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
