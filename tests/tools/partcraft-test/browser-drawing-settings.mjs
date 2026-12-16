#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts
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
  // MW.654: a color for a kind of model line, and Print in black
  await page.click('[data-props] [data-line-kind="visible"] button[data-color="green"]'); await page.waitForTimeout(400);
  const inked = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg path[data-ink="#17803d"]')].length);
  ok(await pc(() => window.partcraft.part.drawing.lineColors?.visible === '#17803d') && await inked() > 0, 'MW.654: visible edges green on the sheet, saved with the drawing');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok(!(await pc(() => window.partcraft.part.drawing.lineColors)) && await inked() === 0, 'MW.654: Undo takes the color back');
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
  await levelText(h);
  await briefSteps(h);
  await templates(h);
  await cadBorders(h);
  const app = h.problems.filter((p) => !/status of 429|Too Many Requests/.test(p));
  ok(app.length === 0, 'no console errors' + (app.length ? ': ' + app.join(' | ') : ''));
}

/** MW.385 batch 12: ASME dimension text level in a break, zeros to the precision, PDF and DXF as the sheet. */
async function levelText(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== ASME dimension text and zeros (MW.385)');
  const { default: fs } = await import('node:fs');
  const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const part = P.newPart('Block');
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: h.F.blockSketch(38.1, 38.1).sk });
  P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', depth: 38.1 });
  const uv = (u, v) => ({ k: 'uv', uv: [u, v] });
  part.drawing = { units: { unit: 'in' }, noOverall: true, dims: [
    { id: 'm1', view: 'front', type: 'h', refs: [uv(0, 0), uv(38.1, 0)], off: [0, -11], dec: 2 },
    { id: 'm2', view: 'front', type: 'v', refs: [uv(0, 0), uv(0, 38.1)], off: [-13, 0], dec: 2 }] };
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(part)); await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  const pick = (name, v) => page.selectOption(`[data-props] [data-draw="${name}"]`, v);
  // the two figures, and whether any thin line runs through the middle of one
  const read = () => pc(() => {
    const sh = window.partcraft.drawing.sheet, segs = sh.strokes.filter((q) => q.width < 0.3 && !q.dash).flatMap((q) => q.segs);
    return sh.dims.map((d) => {
      const [x0, y0, x1, y1] = d.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const t = sh.texts.find((q) => q.text === d.text && q.x > x0 - 6 && q.x < x1 + 6 && q.y > y0 - 6 && q.y < y1 + 6);
      const through = segs.filter(([a, b, c, e]) => Array.from({ length: 101 }, (_, i) => [a + (c - a) * i / 100, b + (e - b) * i / 100]).some(([x, y]) => Math.abs(x - cx) < 1 && Math.abs(y - cy) < 1)).length;
      return { text: d.text, rot: t?.rot || 0, found: !!t, through };
    });
  });
  const iso = await read();
  ok(iso.length === 2 && iso.every((d) => d.text === '1.50' && d.found) && iso[0].rot === 0 && iso[1].rot === 90, 'ISO: 1.50 along the lines, the vertical one turned: ' + JSON.stringify(iso));
  await shot('level-0-iso');
  await pick('standard', 'asme'); await page.waitForTimeout(600);
  const asme = await read();
  ok(asme.every((d) => d.text === '1.50' && d.found && d.rot === 0 && d.through === 0), 'ASME: both read 1.50, level, in a break of the line: ' + JSON.stringify(asme));
  ok(await pc(() => window.partcraft.drawing.sheet.projection === 'third'), 'ASME: third angle');
  await page.locator('[data-props] [data-draw="use-default"]').scrollIntoViewIfNeeded();
  await shot('level-1-asme');
  const save = async (click, file) => { const dl = page.waitForEvent('download'); await click(); const p = path.join(h.OUT, file); await (await dl).saveAs(p); return p; };
  const pdf = fs.readFileSync(await save(() => page.click('[data-props] button:has-text("Export PDF")'), 'level.pdf'));
  const { inflateSync } = await import('node:zlib');
  const latin = pdf.toString('latin1');
  const ops = [...latin.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => { try { return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return m[1]; } }).join('\n');
  const figs = ops.split('\n').filter((l) => l.includes('(1.50)'));
  ok(figs.length === 2, 'the PDF writes 1.50 twice: ' + figs.join(' | '));
  const dxf = fs.readFileSync(await save(() => page.click('[data-props] [data-sheet-format="dxf"]'), 'level.dxf'), 'utf8').split(/\r?\n/);
  const rots = [];
  for (let i = 0; i < dxf.length; i++) if (dxf[i] === '1.50') { let r = 0; for (let j = i + 1; j < i + 6; j += 2) if (dxf[j].trim() === '50') r = Number(dxf[j + 1]); rots.push(r); }
  ok(rots.length === 2 && rots.every((r) => r === 0), 'the DXF writes both 1.50 level: ' + rots);
  const box = page.locator('[data-props] [data-draw="zeros"] input');
  await box.uncheck(); await page.waitForTimeout(500);
  ok((await read()).every((d) => d.text === '1.5') && await pc(() => window.partcraft.part.drawing.zeros === 'trim'), 'Keep zeros off: 1.5');
  await box.check(); await page.waitForTimeout(500);
  ok((await read()).every((d) => d.text === '1.50'), 'Keep zeros on again: 1.50');
  await pick('decimal', 'comma'); await page.waitForTimeout(500);
  ok((await read()).every((d) => d.text === '1,50'), 'Decimal mark comma: 1,50');
  await pick('decimal', ''); await pick('dim-text', 'aligned'); await page.waitForTimeout(500);
  ok((await read())[1].rot === 90 && await pc(() => window.partcraft.part.drawing.dimText === 'aligned' && window.partcraft.part.drawing.standard === 'asme'), 'a mix: ASME with the figures along the lines');
  await pick('dim-text', 'level'); await pick('view-names', 'iso'); await page.waitForTimeout(400);
  ok(await pc(() => window.partcraft.part.drawing.viewNames === 'iso' && window.partcraft.part.drawing.dimText === undefined), 'view names can be changed by themselves');
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), saved); await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  ok(await pc(() => window.partcraft.part.drawing.standard === 'asme' && window.partcraft.part.drawing.viewNames === 'iso'), 'saved and reopened: the settings are kept');
  await pick('standard', 'iso'); await page.waitForTimeout(600);
  const back = await read();
  ok(back[1].rot === 90 && back[0].rot === 0 && await pc(() => window.partcraft.drawing.sheet.projection === 'first' && window.partcraft.part.drawing.viewNames === undefined), 'back to ISO: along and above the lines, first angle: ' + JSON.stringify(back));
  await shot('level-2-iso-again');
}

/** MW.385: the brief's own steps: section and detail names by standard, line widths in the PDF, font, German, DXF in CadCraft. */
async function briefSteps(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== detail names, widths, font, German, CadCraft (MW.385)');
  const { default: fs } = await import('node:fs');
  const I = await import(new URL('../../public_html/assets/apps/partcraft/dev/drawing-items.js', import.meta.url).href);
  const part = h.F.flange().part;
  part.drawing = { section: { of: 'front' }, detail: { of: 'front', at: [-90, 10], r: 15, scale: 2 }, notes: [] };
  I.addItem(part.drawing, { kind: 'note', sheet: 's1', at: [150, 60], s: 'Break all edges', h: 3.5 });
  await pc((t) => window.partcraft.openText(t, 'Steps.partcraft.json'), JSON.stringify(part)); await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  const pick = async (name, v) => { await page.selectOption(`[data-props] [data-draw="${name}"]`, v); await page.waitForTimeout(700); };
  const words = () => pc(() => window.partcraft.drawing.sheet.texts.map((q) => q.text));
  await pick('standard', 'asme');
  let w = await words();
  ok(w.includes('SECTION A-A') && w.includes('DETAIL B') && w.includes('SCALE 1:1'), 'ASME: SECTION A-A, DETAIL B, SCALE 1:1 beneath (twice the 1:2 sheet)');
  await pick('standard', 'iso');
  w = await words();
  ok(w.includes('Section A-A') && w.some((x) => /^Detail B \(1:1\)$/.test(x)), 'ISO: Section A-A, Detail B (1:1)');
  await pick('line-group', '0.7'); await pick('font', 'serif');
  // every title block word stays inside its cell: no upright line of the sheet runs through a word
  const crossed = () => pc(() => {
    const sh = window.partcraft.drawing.sheet, lines = sh.strokes.flatMap((q) => q.segs).filter((g) => Math.abs(g[0] - g[2]) < 1e-6);
    const svg = document.querySelector('[data-sheet] svg');
    return [...svg.querySelectorAll('text')].map((e) => ({ s: e.textContent, b: e.getBBox() })).map(({ s, b }) => {
      const q = sh.texts.find((t) => t.text === s && !t.rot);
      if (!q || q.y > 50 || q.x < sh.w - 195) return null;
      return lines.some((g) => g[0] > q.x + 0.3 && g[0] < q.x + b.width - 0.3 && Math.min(g[1], g[3]) < q.y && Math.max(g[1], g[3]) > q.y) ? s : null;
    }).filter(Boolean);
  });
  ok((await crossed()).length === 0 && await pc(() => window.partcraft.drawing.sheet.font === 'serif'), 'serif font: no title block word runs over a cell line ' + await crossed());
  await pick('language', 'de');
  w = await words();
  const de = JSON.parse(fs.readFileSync(new URL('../../public_html/assets/apps/partcraft/dev/lang/de.json', import.meta.url), 'utf8'));
  const heads = ['drawing.tb.scale', 'drawing.tb.title', 'drawing.tb.date'].map((k) => de[k]).filter(Boolean);
  ok(heads.length > 0 && heads.every((x) => w.includes(x)) && w.includes('Break all edges') && await pc(() => document.documentElement.lang.startsWith('en')), 'German drawing, English app: ' + heads.join(', ') + '; the typed note stays');
  ok((await crossed()).length === 0, 'German captions stay inside their cells ' + await crossed());
  await shot('steps-german');
  const save = async (click, file) => { const dl = page.waitForEvent('download'); await click(); const p = path.join(h.OUT, file); await (await dl).saveAs(p); return p; };
  const pdf = fs.readFileSync(await save(() => page.click('[data-props] button:has-text("Export PDF")'), 'steps.pdf'));
  const { inflateSync } = await import('node:zlib');
  const ops = [...pdf.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => { try { return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return m[1]; } }).join('\n');
  const widths = [...new Set([...ops.matchAll(/^([\d.]+) w\b/gm)].map((m) => Number(m[1])))].sort();
  ok(widths.includes(0.7) && widths.includes(0.35) && !widths.includes(0.5) && !widths.includes(0.25), 'the PDF line widths are ' + widths);
  const dxfPath = await save(() => page.click('[data-props] [data-sheet-format="dxf"]'), 'steps.dxf');
  const cc = await h.ctx.newPage();
  await cc.goto(h.BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await cc.waitForFunction(() => !!window.cadcraft, null, { timeout: 30000 });
  await cc.locator('input[type=file]').first().setInputFiles(dxfPath);
  await cc.waitForFunction(() => window.cadcraft.doc.meta.source === 'steps.dxf', null, { timeout: 30000 });
  await cc.waitForTimeout(1200);
  const cad = await cc.evaluate(() => {
    const d = window.cadcraft.doc, all = [...d.entities.values()];
    const layers = [...(d.layers?.values?.() || d.layers || [])];
    const weights = new Set([...all.map((e) => e.lw ?? e.lineweight), ...layers.map((l) => l.lw ?? l.lineweight)].filter((v) => v !== undefined && v !== null));
    return { n: all.length, weights: [...weights], styles: JSON.stringify([...(d.textStyles?.values?.() || d.tables?.styles || Object.values(d.textStyles || {}))]).slice(0, 300) };
  });
  console.log('  ' + JSON.stringify(cad));
  ok(cad.n > 50 && cad.weights.some((v) => v === 70 || v === 0.7) && cad.weights.some((v) => v === 35 || v === 0.35), 'CadCraft opens the DXF with lineweights 0.7 and 0.35: ' + cad.weights);
  ok(/times/i.test(cad.styles), 'its text style names the Times font: ' + cad.styles.slice(0, 120));
  await cc.screenshot({ path: path.join(h.OUT, 'steps-cadcraft.png') });
  await cc.close();
}

/** MW.663: drawing templates and an own border read from an SVG. */
async function templates(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== drawing templates and own border (MW.663)');
  const { default: fs } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  await page.evaluate(() => localStorage.removeItem('partcraft.drawingTemplates'));
  const openPart = async (name) => {
    const part = h.F.flange().part; part.name = name;
    await pc(([t, f]) => window.partcraft.openText(t, f), [JSON.stringify(part), name + '.partcraft.json']); await built();
    if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
    await tool('drawing');
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  };
  const pick = (name, v) => page.selectOption(`[data-props] [data-draw="${name}"]`, v);
  const click = (sel) => page.click('[data-props] ' + sel);
  const dialog = (key) => page.click(`dialog.pc-dialog button[data-key="${key}"]`);
  const dset = () => pc(() => { const d = window.partcraft.part.drawing || {}, sh = window.partcraft.drawing.sheet; return { paper: sh.paper, standard: d.standard || 'iso', lineGroup: d.lineGroup || null, company: d.title?.company || '' }; });
  const words = () => pc(() => window.partcraft.drawing.sheet.texts.map((q) => q.text));

  await openPart('Flange');
  await pick('sheet-size', 'a3'); await pick('standard', 'iso'); await pick('line-group', '0.5'); await page.waitForTimeout(400);
  await page.fill('[data-props] [data-title-field="company"]', 'Acme Works'); await page.press('[data-props] [data-title-field="company"]', 'Tab'); await page.waitForTimeout(400);
  await page.fill('[data-props] [data-template-name]', 'Office A3'); await click('[data-template-save]'); await page.waitForTimeout(300);
  ok((await page.locator('[data-props] [data-template-pick] option').allTextContents()).includes('Office A3'), 'Save as template: Office A3 is listed');
  const a = await dset();
  await openPart('Second'); await pick('sheet-size', 'a4'); await page.waitForTimeout(400);
  await click('[data-template-apply]'); await page.waitForTimeout(1200);
  const b = await dset();
  ok(JSON.stringify(a) === JSON.stringify(b) && b.paper === 'a3' && b.lineGroup === 0.5 && b.company === 'Acme Works', 'new part, Apply: same sheet and settings ' + JSON.stringify(b));
  await shot('template-applied');

  // the border
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 420 297">
<rect x="8" y="8" width="404" height="281" fill="none" stroke="#000" stroke-width="0.7"/>
<polyline points="232,289 232,249 412,249" fill="none" stroke="#000" stroke-width="0.5"/>
<line x1="232" y1="269" x2="412" y2="269" stroke="#000" stroke-width="0.25"/>
<text x="236" y="262" font-size="7" font-family="Arial">{title}</text>
<text x="236" y="282" font-size="5" font-family="Arial">Date {date}</text>
<image x="10" y="10" width="20" height="20" href="data:image/png;base64,AAAA"/>
</svg>`;
  const svgPath = path.join(h.OUT, 'office-border.svg'); fs.writeFileSync(svgPath, svg);
  const choose = async (sel, file) => { const fc = page.waitForEvent('filechooser'); await click(sel); await (await fc).setFiles(file); await page.waitForTimeout(900); };
  await choose('[data-border-read]', svgPath);
  const today = new Date().toISOString().slice(0, 10);
  const w1 = await words();
  ok(w1.includes('Second') && w1.includes('Date ' + today) && !w1.includes('Company'), 'the sheet shows the own border with the title and today: ' + w1.filter((x) => /Second|Date/.test(x)));
  ok(/Pictures left out: 1/.test(await h.statusText()), 'the status says the picture was left out: ' + await h.statusText());
  ok(await page.locator('[data-props] [data-border-state="drawn"]').count() === 1, 'the panel says the own border is used');
  await shot('border-svg');
  const dl = page.waitForEvent('download');
  await page.click('[data-props] button:has-text("Export PDF")');
  const pdfPath = path.join(h.OUT, 'border.pdf'); await (await dl).saveAs(pdfPath); await page.waitForTimeout(500);
  if (spawnSync('which', ['pdftotext']).status === 0) {
    const txt = spawnSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' }).stdout;
    ok(txt.includes('Second') && txt.includes('Date ' + today), 'the PDF shows the title and today');
    spawnSync('pdftoppm', ['-png', '-r', '80', '-singlefile', pdfPath, path.join(h.OUT, 'border-pdf')]);
  } else console.log('  skip pdftotext missing');
  // saved with the part
  const saved = await pc(async () => JSON.stringify(window.partcraft.part));
  ok(JSON.parse(saved).drawing.border?.lines.length === 7, 'the part keeps the border (' + JSON.parse(saved).drawing.border?.lines.length + ' lines)');
  await pick('sheet-size', 'ansi-b'); await page.waitForTimeout(500);
  ok(await page.locator('[data-props] [data-border-state="shape"]').count() === 1 && (await words()).includes('Company'), 'on ANSI B (another shape) the built-in block is drawn and the panel says so');
  await pick('sheet-size', 'a3'); await page.waitForTimeout(500);

  // the template keeps the border; file out, delete, file in
  await page.fill('[data-props] [data-template-name]', 'Office A3 border'); await click('[data-template-save]'); await page.waitForTimeout(300);
  const d2 = page.waitForEvent('download'); await click('[data-template-file]');
  const tplPath = path.join(h.OUT, 'office.pctemplate.json'); await (await d2).saveAs(tplPath);
  await click('[data-template-delete]'); await dialog('go'); await page.waitForTimeout(300);
  const names = () => page.locator('[data-props] [data-template-pick] option').allTextContents();
  ok(!(await names()).includes('Office A3 border') && (await names()).includes('Office A3'), 'deleted: ' + await names());
  await choose('[data-template-read]', tplPath);
  ok((await names()).includes('Office A3 border'), 'read back from the file: ' + await names());
  // New drawing from it, on another part
  await openPart('Third');
  await page.selectOption('[data-props] [data-template-pick]', 'Office A3 border'); await page.waitForTimeout(300);
  await click('[data-template-new]'); await page.waitForTimeout(300);
  if (await page.locator('dialog.pc-dialog').count()) await dialog('go');
  await page.waitForTimeout(1500);
  const w3 = await words(), d3 = await dset();
  ok(w3.includes('Third') && w3.includes('Date ' + today) && d3.company === 'Acme Works' && d3.lineGroup === 0.5, 'New drawing from it: border filled for this part, ' + JSON.stringify(d3));
  await shot('template-new');
  await click('[data-border-remove]'); await page.waitForTimeout(500);
  ok((await words()).includes('Company') && !(await pc(() => window.partcraft.part.drawing.border)), 'Remove own border: the built-in block is back');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  ok(await pc(() => !!window.partcraft.part.drawing.border), 'Undo brings the border back');
  await page.evaluate(() => localStorage.removeItem('partcraft.drawingTemplates'));
}

/** MW.749: the drawing's border and title block read from a DXF and a DWG drawing. */
export async function cadBorders(h) {
  const { page, ok, pc, built, shot, tool } = h;
  console.log('\n== own border from DWG and DXF (MW.749)');
  const { default: fs } = await import('node:fs');
  const F = await import('./border-cad-files.mjs');
  const dir = path.join(h.OUT, 'cad-borders'); fs.mkdirSync(dir, { recursive: true });
  const file = (name, data) => { const p = path.join(dir, name); fs.writeFileSync(p, data); return p; };
  const dxf = file('a3.dxf', F.a3Border()), dwg = file('a3.dwg', await F.a3Dwg()), hatch = file('a3-hatch.dxf', F.a3Border({ hatch: true })), big = file('too-big.dxf', F.tooBig());
  await page.evaluate(() => localStorage.removeItem('partcraft.drawingTemplates'));
  const openPart = async (name) => {
    const part = h.F.flange().part; part.name = name;
    await pc(([t, f]) => window.partcraft.openText(t, f), [JSON.stringify(part), name + '.partcraft.json']); await built();
    if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
    await tool('drawing');
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  };
  const click = (sel) => page.click('[data-props] ' + sel);
  const choose = async (sel, f) => { const fc = page.waitForEvent('filechooser'); await click(sel); await (await fc).setFiles(f); await page.waitForTimeout(1800); };
  const words = () => pc(() => window.partcraft.drawing.sheet.texts.map((q) => q.text));
  const border = () => pc(() => window.partcraft.part.drawing.border || null);
  const said = async () => (await page.locator('[data-props] [data-border-report]').textContent().catch(() => '')) || '';
  const extent = (b) => { const x = b.lines.flatMap((g) => [g[0], g[2]]), y = b.lines.flatMap((g) => [g[1], g[3]]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)].map((v) => +v.toFixed(3)); };

  await openPart('Flange');
  await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a3'); await page.waitForTimeout(400);
  for (const [kind, f] of [['DXF', dxf], ['DWG', dwg]]) {
    if (await border()) { await click('[data-border-remove]'); await page.waitForTimeout(500); }
    await choose('[data-border-read]', f);
    const b = await border(), w = await words(), m = await said();
    ok(b && JSON.stringify(extent(b)) === '[10,10,410,287]', kind + ': the border is on the sheet at size: ' + (b && extent(b)));
    ok(w.includes('DRAWING TITLE') && w.includes('ACME WORKS') && w.includes('Flange') && !w.includes('Company'), kind + ': its words, with the title filled: ' + w.filter((x) => /TITLE|ACME|Flange/.test(x)));
    ok(/real size \(1:1\)/.test(m) && !/Left out/.test(m), kind + ': the message says real size, nothing left out: ' + m);
    ok(await page.locator('[data-props] [data-border-state="drawn"]').count() === 1, kind + ': the panel says the own border is used');
    await shot('border-' + kind.toLowerCase());
  }
  // save the template, use it on another part
  await page.fill('[data-props] [data-template-name]', 'From DWG'); await click('[data-template-save]'); await page.waitForTimeout(400);
  await openPart('Second'); await page.selectOption('[data-props] [data-template-pick]', 'From DWG'); await click('[data-template-apply]'); await page.waitForTimeout(1500);
  const w2 = await words();
  ok(w2.includes('Second') && w2.includes('ACME WORKS') && JSON.stringify(extent(await border())) === '[10,10,410,287]', 'another part, Apply: the same frame with its own title: ' + w2.filter((x) => /Second|ACME/.test(x)));
  await shot('border-template-applied');
  // Read template file takes a drawing too
  await choose('[data-template-read]', hatch);
  const m3 = await said();
  ok(/Left out: hatches 1\./.test(m3), 'the hatch is named as left out: ' + m3);
  ok(/Left out: hatches 1\./.test(await h.statusText()), 'the status line says it too');
  ok((await page.locator('[data-props] [data-template-name]').inputValue()) === 'a3-hatch', 'Read template file: the name is ready to save');
  await shot('border-hatch');
  // over the limits
  const before = JSON.stringify(await border());
  await choose('[data-border-read]', big);
  ok(/more than 6000 line pieces/.test(await said()) && JSON.stringify(await border()) === before, 'a file over the limits is refused with a reason and nothing changes: ' + await said());
  await shot('border-too-big');
  await choose('[data-border-read]', file('notes.dwg', 'not a drawing'));
  ok(/not a DWG/.test(await said()), 'a file that is no DWG is refused: ' + await said());
  // another sheet size: scaled, and said so
  await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a4'); await page.waitForTimeout(500);
  await choose('[data-border-read]', dxf);
  ok(/drawn at 1:1\.458/.test(await said()) && /centered/.test(await said()), 'on A4 it is scaled and centred: ' + await said());
  await page.evaluate(() => localStorage.removeItem('partcraft.drawingTemplates'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { if (process.argv.includes('--borders-only')) { await templates(h); await cadBorders(h); } else await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
