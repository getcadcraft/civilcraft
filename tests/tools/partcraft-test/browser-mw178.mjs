#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw178.mjs — 0.14 MW.178 in the lab: https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh
 * kernel). An assembly of a housing, a cover, a shaft and four screws: a hatch per part, parts left uncut, the fastener
 * switch; colors on dimensions and a note of a part's drawing and on balloons; the PDF, Print in black, save and reopen.
 *   PC_EXACT=0 flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/partcraft-test/browser-mw178.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
import { gearbox } from './mw178-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw178/browser'); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw178/shots');
const imp = (f) => import(pathToFileURL(DEV + f).href);
const P = await imp('part.js'), S = await imp('sketch.js'), A = await imp('assembly.js'), I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const { asm, ids } = gearbox({ A, P, S });
const RED = '#c0161c', BLUE = '#1447b8';

const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot, tool } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.pending, null, { timeout: 40000 }); await wait(150); };
const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download').catch(async (e) => { console.log('       no download · status: ' + await h.statusText() + ' · ' + h.problems.join(' | ').slice(0, 600) + ' · mode ' + await pc(() => window.partcraft.mode + ' sel ' + window.partcraft.drawing?.sel)); throw e; }), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
const propsTab = async () => { await pc(() => { const b = [...document.querySelectorAll('[id^="pc-tab-"]')].find((x) => /prop/.test(x.id)); b?.click(); }); await wait(150); };
const pdfOps = (f) => { const b = fs.readFileSync(f); const s = b.indexOf('stream\n') + 7, z = b.indexOf('\nendstream'); const c = b.subarray(s, z); return (b.includes('/FlateDecode') ? zlib.inflateSync(c) : c).toString('latin1'); };
const client = (x, y) => page.evaluate(([x, y]) => { const sv = document.querySelector('[data-sheet] svg').getBoundingClientRect(); const paper = document.querySelector('[data-sheet] svg g'); const m = paper.getScreenCTM(); return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f, sv.width]; }, [x, y]);
const clickSheet = async (x, y, mods = []) => { const [cx, cy] = await client(x, y); for (const k of mods) await page.keyboard.down(k); await page.mouse.click(cx, cy); for (const k of mods) await page.keyboard.up(k); await wait(200); };
/** The hatch lines of a view on screen's sheet, counted by angle. */
const hatchAngles = (view) => page.evaluate((view) => {
  const sheet = window.partcraft.drawing.sheet, map = sheet.maps[view], seen = {};
  for (const s of sheet.strokes.find((q) => q.width === 0.18 && !q.dash && !q.color).segs) {
    if (Math.min(s[0], s[2]) < map.x - 0.1 || Math.max(s[0], s[2]) > map.x + map.w + 0.1 || Math.min(s[1], s[3]) < map.y - 0.1 || Math.max(s[1], s[3]) > map.y + map.h + 0.1) continue;
    const g = Math.round(((Math.atan2(s[3] - s[1], s[2] - s[0]) * 180 / Math.PI) % 180 + 180) % 180);
    seen[g] = (seen[g] || 0) + 1;
  }
  return seen;
}, view);
const cutParts = (view) => page.evaluate((view) => [...new Set((window.partcraft.drawing.data.views[view].cuts || []).map((c) => c.part))].sort(), view);
const names = (list) => list.map((p) => asm.parts[p].name).join(', ');
const same = (a1, ...want) => JSON.stringify(a1) === JSON.stringify(want.map((k) => ids[k]).sort());
const idle = async () => {   // back to the sheet's own panel (Escape with nothing selected would leave the drawing)
  await pc(() => document.activeElement?.blur());
  const done = page.locator('[data-props] button', { hasText: /^Done$/ });
  if (await done.count()) await done.first().click();
  else if (await pc(() => !!(window.partcraft.drawing.sel || window.partcraft.drawing.view || window.partcraft.drawing.tool))) await page.keyboard.press('Escape');
  await settled(); await propsTab();
};

try {
  console.log('\n== 1. a section: a hatch per part, screws and shaft whole');
  await pc((t) => window.partcraft.openText(t, 'Gearbox.partcraft-asm.json'), A.toJSON(asm));
  await pc(() => window.partcraft.asmBuilt()); await wait(400);
  await pc(() => window.partcraft.enterDrawing());
  await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await settled(); await propsTab();
  ok(await pc(() => window.partcraft.asm.drawing.cut.each && window.partcraft.asm.drawing.cut.fasteners), 'a new assembly drawing: a hatch per part and fasteners uncut are on');
  await page.locator('[data-props]').getByLabel(I18N.t('app.drawing.section_aa'), { exact: true }).selectOption('front');
  await page.waitForFunction(() => window.partcraft.drawing?.data?.views?.section, null, { timeout: 40000 });
  await settled();
  ok(same(await cutParts('section'), 'housing', 'cover', 'shaft'), 'section A-A cuts ' + names(await cutParts('section')) + ', not the screws');
  await page.locator(`[data-props] [data-cut-uncut="${ids.shaft}"] input`).check();
  await page.waitForFunction((n) => window.partcraft.drawing?.data?.views?.section?.cuts && !window.partcraft.drawing.data.views.section.cuts.some((c) => c.part === n), ids.shaft, { timeout: 40000 });
  await settled();
  ok(same(await cutParts('section'), 'housing', 'cover'), 'shaft ticked Left uncut: only housing and cover are cut');
  const first = await hatchAngles('section');
  ok(first[45] > 3 && first[135] > 1, 'housing 45 degrees, cover 135 degrees on the sheet: ' + JSON.stringify(first));
  await shot('mw178-1-section');

  console.log('\n== 2. a second section has the same hatch');
  const line = await pc(() => { const m = window.partcraft.drawing.sheet.maps.top; return [m.toSheet(-52, 4), m.toSheet(52, 4)]; });
  // Add view › Section view (a menu on the toolbar)
  await page.click('.pc-tools summary:has-text("Add view"), .pc-tools button:has-text("Add view")'); await wait(200);
  await page.click('[data-cmd="dr-section"]:visible'); await wait(200);
  await clickSheet(...line[0]); await clickSheet(...line[1]);
  await page.waitForFunction(() => (window.partcraft.asm.drawing.views || []).some((v) => v.type === 'section'), null, { timeout: 20000 });
  const v2 = await pc(() => window.partcraft.asm.drawing.views.find((v) => v.type === 'section').id);
  await page.waitForFunction((v) => window.partcraft.drawing?.data?.views?.[v] && window.partcraft.drawing.sheet.maps[v], v2, { timeout: 40000 });
  await idle();
  const second = await hatchAngles(v2);
  ok(same(await cutParts(v2), 'housing', 'cover') && second[45] > 3 && second[135] > 1, 'the second section: the same two parts at 45 and 135 degrees: ' + JSON.stringify(second));
  await shot('mw178-2-two-sections');

  console.log('\n== 3. a wider spacing by hand, then Automatic');
  const a1 = await hatchAngles('section');
  await page.click(`[data-props] [data-cut-edit="${ids.cover}"]`); await wait();
  const spacing = page.locator(`[data-props] [data-cut-spacing="${ids.cover}"]`);
  await spacing.fill('7'); await spacing.press('Enter'); await settled(); await wait(400);
  const w1 = await hatchAngles('section'), w2 = await hatchAngles(v2);
  ok(w1[135] < a1[135] && w2[135] < second[135] && w1[45] === a1[45], 'cover 7 mm apart: fewer of its lines in both sections (' + a1[135] + ' → ' + w1[135] + ', ' + second[135] + ' → ' + w2[135] + '), the housing unchanged');
  await shot('mw178-3-wider');
  await page.click(`[data-props] [data-cut-auto="${ids.cover}"]`); await settled(); await wait(300);
  ok(JSON.stringify(await hatchAngles('section')) === JSON.stringify(a1) && (await pc(() => !window.partcraft.asm.drawing.cut.hatch)), 'Automatic puts it back');

  console.log('\n== 4. fasteners switch off');
  await page.locator('[data-props] [data-cut-fasteners] input').uncheck();
  await page.waitForFunction((n) => window.partcraft.drawing?.data?.views?.section?.cuts?.some((c) => c.part === n), ids.screw, { timeout: 40000 });
  await settled();
  ok(same(await cutParts('section'), 'housing', 'cover', 'screw') && same(await cutParts(v2), 'housing', 'cover', 'screw'), 'the screws are cut and hatched in both sections');
  const off = await hatchAngles('section');
  ok(off[120] > 0 || off[30] > 0 || off[60] > 0, 'the screws have a hatch of their own: ' + JSON.stringify(off));
  await shot('mw178-4-screws-cut');
  await page.locator('[data-props] [data-cut-fasteners] input').check(); await settled();

  console.log('\n== 4b. one section with a list of its own');
  await page.click(`[data-props] [data-cut-edit="${ids.cover}"]`); await wait();
  await shot('mw178-4b-hatch-form');
  await page.click(`[data-props] [data-cut-edit="${ids.cover}"]`); await wait();
  await page.locator(`[data-props] li:has-text("${await pc((v) => 'Section ' + window.partcraft.asm.drawing.views.find((q) => q.id === v).letter, v2)}") button`).first().click();
  await settled(); await propsTab();
  await page.locator('[data-props] [data-cut-view-own] input').check(); await settled(); await propsTab();
  await page.locator(`[data-props] [data-cut-view-part="${ids.shaft}"] input`).uncheck();
  await page.waitForFunction(([v, n]) => window.partcraft.drawing.data.views[v]?.cuts?.some((c) => c.part === n), [v2, ids.shaft], { timeout: 40000 });
  await settled();
  ok(same(await cutParts(v2), 'housing', 'cover', 'shaft') && same(await cutParts('section'), 'housing', 'cover'), 'its own list: this section cuts the shaft, section A-A still does not');
  await shot('mw178-4b-view-list');
  await page.locator('[data-props] [data-cut-view-own] input').uncheck(); await settled();
  await idle();

  console.log('\n== 5a. balloons start blue');
  await page.click('[data-props] [data-color-default="balloons"] [data-color="blue"]'); await settled();
  await page.click('[data-props] [data-balloon-auto]'); await settled(); await wait(400);
  const balloons = await pc(() => window.partcraft.asm.drawing.items.filter((q) => q.kind === 'balloon').map((q) => q.color));
  ok(balloons.length >= 3 && balloons.every((c) => c === BLUE), balloons.length + ' new balloons are blue');
  ok((await page.locator(`[data-sheet] svg text[data-ink="${BLUE}"]`).count()) === balloons.length, 'and blue on screen');
  await shot('mw178-5a-balloons');
  await idle();
  const apdf = pdfOps(await download(() => page.click('[data-props] button:has-text("Export PDF")')));
  ok(/q 0\.0784 0\.2784 0\.7216 rg\nBT/.test(apdf), 'the assembly PDF draws the balloon numbers in blue');

  console.log('\n== 6a. save and reopen the assembly');
  if (!(await page.locator(`[data-props] [data-cut-spacing="${ids.cover}"]`).count())) { await page.click(`[data-props] [data-cut-edit="${ids.cover}"]`); await wait(); }
  const sp = page.locator(`[data-props] [data-cut-spacing="${ids.cover}"]`);
  await sp.fill('6'); await sp.press('Enter'); await settled();
  const saved = await pc(() => ({ cut: JSON.stringify(window.partcraft.asm.drawing.cut), colors: JSON.stringify(window.partcraft.asm.drawing.colors) }));
  // File › Save: the assembly file as the app writes it
  const file = fs.readFileSync(await download(() => page.keyboard.press('Control+s')), 'utf8');
  await pc((t) => window.partcraft.openText(t, 'Gearbox2.partcraft-asm.json'), file);
  await pc(() => window.partcraft.asmBuilt()); await wait(400);
  await pc(() => window.partcraft.enterDrawing()); await settled(); await propsTab();
  const again = await pc(() => ({ cut: JSON.stringify(window.partcraft.asm.drawing.cut), colors: JSON.stringify(window.partcraft.asm.drawing.colors), blue: window.partcraft.asm.drawing.items.filter((q) => q.color === '#1447b8').length }));
  const norm = (j) => JSON.stringify(JSON.parse(j), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  ok(norm(again.cut) === norm(saved.cut) && again.colors === saved.colors && again.blue === balloons.length, 'reopened: hatch choice, uncut list, starting color and blue balloons are kept: ' + again.cut);
  await pc(() => window.partcraft.leaveDrawing()); await wait(300);

  console.log('\n== 5b. a part drawing: two dimensions and a note in red');
  const part = JSON.parse(P.toJSON(asm.parts[ids.housing].part));
  part.drawing = { section: null, detail: null, noOverall: true, notes: [],
    dims: [{ id: 'm1', view: 'front', type: 'h', refs: [{ k: 'uv', uv: [-50, 0] }, { k: 'uv', uv: [50, 0] }], off: [0, -12] }, { id: 'm2', view: 'front', type: 'v', refs: [{ k: 'uv', uv: [-50, 0] }, { k: 'uv', uv: [-50, 40] }], off: [-12, 0] }],
    items: [{ id: 'a1', kind: 'note', sheet: 's1', at: [40, 270], s: 'INSPECT THIS', h: 5 }] };
  const partText = JSON.stringify(part);
  await pc((t) => window.partcraft.openText(t, 'Housing.partcraft.json'), partText);
  await built(); await propsTab(); await tool('drawing');
  await settled(); await propsTab();
  ok((await page.locator('[data-sheet] svg [data-ink]').count()) === 0, 'a drawing saved without colors: nothing on the sheet is colored');
  const boxes = await pc(() => { const s = window.partcraft.drawing.sheet; return [...s.items, ...s.dims].filter((q) => ['a1', 'm1', 'm2'].includes(q.id)).map((q) => [q.id, (q.box[0] + q.box[2]) / 2, (q.box[1] + q.box[3]) / 2]); });
  for (const [i, [, x, y]] of boxes.entries()) await clickSheet(x, y, i ? ['Shift'] : []);
  await propsTab();
  ok((await page.getAttribute('[data-props] [data-color-block]', 'data-color-block')) === '3', 'three things selected with Shift: the color row is for 3');
  await page.click('[data-props] [data-color-block] [data-color="red"]'); await settled();
  ok(await pc(() => window.partcraft.part.drawing.items[0].color === '#c0161c' && window.partcraft.part.drawing.dims.every((q) => q.color === '#c0161c')), 'all three are red');
  const reds = await page.$$eval(`[data-sheet] svg text[data-ink="${RED}"]`, (n) => n.map((x) => x.textContent));
  const strokeRed = await page.$$eval(`[data-sheet] svg path[data-ink="${RED}"]`, (n) => n.map((x) => getComputedStyle(x).stroke + '/' + getComputedStyle(x).fill));
  ok(reds.includes('INSPECT THIS') && reds.includes('100') && reds.includes('40') && strokeRed.some((s) => s.startsWith('rgb(192, 22, 28)')), 'red on screen, words and lines: ' + reds.join(', ') + ' · ' + strokeRed.join(' '));
  await shot('mw178-5b-red');
  await idle();
  const pdf = pdfOps(await download(() => page.click('[data-props] button:has-text("Export PDF")')));
  const R = 'q 0\\.7529 0\\.0863 0\\.1098 ';
  ok(new RegExp(R + 'rg\\nBT[^\\n]*\\(INSPECT THIS\\)').test(pdf) && new RegExp(R + 'rg\\nBT[^\\n]*\\(100\\)').test(pdf) && new RegExp(R + 'RG\\n').test(pdf), 'the PDF has the note, the figures and the lines in red');

  console.log('\n== 6b. Print in black, save and reopen');
  await page.locator('[data-props] [data-print-black] input').check();
  const bpdf = pdfOps(await download(() => page.click('[data-props] button:has-text("Export PDF")')));
  ok(!/0\.7529/.test(bpdf) && /\(INSPECT THIS\)/.test(bpdf), 'Print in black: the same words, no red anywhere');
  ok((await page.locator(`[data-sheet] svg [data-ink="${RED}"]`).count()) > 0, 'the sheet on screen stays red');
  await pc(() => window.partcraft.leaveDrawing()); await built();
  const kept = fs.readFileSync(await download(() => page.keyboard.press('Control+s')), 'utf8');
  await pc((t) => window.partcraft.openText(t, 'Housing2.partcraft.json'), kept);
  await built(); await propsTab(); await tool('drawing'); await settled();
  ok((await page.locator(`[data-sheet] svg text[data-ink="${RED}"]`).count()) >= 3, 'saved and reopened: still red');
  ok(!h.problems.filter((p) => !/status of 429/.test(p)).length, 'no page errors: ' + h.problems.join(' | ').slice(0, 400));
} catch (e) {
  ok(false, 'stopped: ' + e.stack.split('\n').slice(0, 4).join(' / '));
  await shot('mw178-stopped').catch(() => {});
}
await h.finish();
