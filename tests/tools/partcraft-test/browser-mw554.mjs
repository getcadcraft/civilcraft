#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw554.mjs — 0.14 MW.554 in the lab: https://getcadcraft.com/lab/partcraft (headless Chromium). A part of three bodies
 * (a housing with a bore, a bush pressed into it, a pin in the bush) on the Exact Solids add-on: a section with a hatch for each body,
 * the pin left uncut, a second section, the bush's hatch set by hand, save and reopen, the PDF; then the default kernel.
 *   PC_EXACT=0 flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/partcraft-test/browser-mw554.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0: this check is of Exact Solids WITHOUT the OpenCascade oracle.');
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw554/shots');
const TMP = path.join(REPO, 'tmp/mw554'); fs.mkdirSync(TMP, { recursive: true });
const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot, tool } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.pending, null, { timeout: 60000 }); await wait(150); };
const propsTab = async () => { await pc(() => { const b = [...document.querySelectorAll('[id^="pc-tab-"]')].find((x) => /prop/.test(x.id)); b?.click(); }); await wait(150); };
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
const pdfOps = (f) => { const b = fs.readFileSync(f); const s = b.indexOf('stream\n') + 7, z = b.indexOf('\nendstream'); const c = b.subarray(s, z); return (b.includes('/FlateDecode') ? zlib.inflateSync(c) : c).toString('latin1'); };
const client = (x, y) => page.evaluate(([x, y]) => { const paper = document.querySelector('[data-sheet] svg g'); const m = paper.getScreenCTM(); return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; }, [x, y]);
const clickSheet = async (x, y) => { const [cx, cy] = await client(x, y); await page.mouse.click(cx, cy); await wait(200); };
const build = () => {
  const { P, S } = window.partcraft, FRONT = { kind: 'base', name: 'front' };
  const part = P.newPart('Housing with bush and pin');
  const run = (draw, extra) => { const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: FRONT, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 20, ...extra }); };
  run((sk) => { S.addRect(sk, [-40, -40], [40, 40]); S.addCircle(sk, [0, 0], 12); });
  run((sk) => { S.addCircle(sk, [0, 0], 12); S.addCircle(sk, [0, 0], 7); }, { op: 'new' });
  run((sk) => { S.addCircle(sk, [0, 0], 7); }, { op: 'new' });
  return JSON.stringify(part);
};
const openIt = async (json) => { await pc((t) => window.partcraft.openText(t, 'Bush.partcraft.json'), json); await built(); };
const drawing = async () => { await pc(() => window.partcraft.enterDrawing()); await page.waitForFunction(() => window.partcraft.drawing?.sheet, null, { timeout: 60000 }); await settled(); await propsTab(); };

try {
  console.log('\n== 1. Exact Solids: three bodies, a section with a hatch for each');
  await setAddon(true); await h.open();
  await openIt(await pc(build));
  await page.waitForFunction(() => (window.partcraft.regen?.bodies || []).length >= 3, null, { timeout: 60000 }).catch(() => {});
  const bodies = await pc(() => (window.partcraft.regen.bodies || []).map((b) => b.id));
  ok(bodies.length === 3, 'three bodies: ' + bodies.join(', '));
  await drawing();
  await page.locator('[data-props]').getByLabel('Section A-A', { exact: true }).selectOption('front');
  await page.waitForFunction(() => window.partcraft.drawing?.data?.views?.section, null, { timeout: 60000 });
  await settled();
  ok((await hatchAngles('section'))[45] > 3 && (await pc(() => !window.partcraft.drawing.data.bodies)), 'a drawing with no choices yet: one plain hatch, cut as one solid');
  ok(await page.locator('[data-props] [data-cut-block]').count() === 1, 'the panel "Hatching and uncut bodies" is there');
  await page.locator('[data-props] [data-cut-each] input').check();
  await page.waitForFunction(() => (window.partcraft.drawing?.data?.views?.section?.cuts || []).length >= 3, null, { timeout: 60000 });
  await settled();
  ok((await cutParts('section')).length === 3, 'the cut faces belong to three bodies: ' + (await cutParts('section')).join(', '));
  const three = await hatchAngles('section');
  ok(Object.keys(three).length >= 3, 'three different hatches on the sheet: ' + JSON.stringify(three));
  await shot('mw554-1-three-hatches');

  console.log('\n== 2. the pin left uncut');
  const [housing, bush, pin] = bodies;
  await page.locator(`[data-props] [data-cut-uncut="${pin}"] input`).check();
  await page.waitForFunction((n) => { const c = window.partcraft.drawing?.data?.views?.section?.cuts; return c && c.length === 2 && !c.some((q) => q.part === n); }, pin, { timeout: 60000 });
  await settled();
  ok(JSON.stringify(await cutParts('section')) === JSON.stringify([housing, bush].sort()), 'only the housing and the bush are cut; the pin is drawn whole');
  await shot('mw554-2-pin-uncut');

  console.log('\n== 3. a second section shows the same hatches');
  const base = await hatchAngles('section');
  const line = await pc(() => { const d = window.partcraft.drawing.data.views.top.box, m = window.partcraft.drawing.sheet.maps.top; const v = (d.v0 + d.v1) / 2; return [m.toSheet(d.u0 - 1.5, v), m.toSheet(d.u1 + 1.5, v)]; });
  await page.click('.pc-tools summary:has-text("Add view"), .pc-tools button:has-text("Add view")'); await wait(200);
  await page.click('[data-cmd="dr-section"]:visible'); await wait(200);
  await clickSheet(...line[0]); await clickSheet(...line[1]);
  await page.waitForFunction(() => (window.partcraft.part.drawing.views || []).some((v) => v.type === 'section'), null, { timeout: 20000 });
  const v2 = await pc(() => window.partcraft.part.drawing.views.find((v) => v.type === 'section').id);
  await page.waitForFunction((v) => window.partcraft.drawing?.data?.views?.[v] && window.partcraft.drawing.sheet.maps[v], v2, { timeout: 60000 });
  await settled();
  const second = await hatchAngles(v2);
  ok(JSON.stringify(await cutParts(v2)) === JSON.stringify([housing, bush].sort()) && Object.keys(second).length >= 2, 'the second section cuts the same two bodies, hatches ' + JSON.stringify(second) + ' (first ' + JSON.stringify(base) + ')');

  console.log('\n== 4. the bush at 30 degrees by hand');
  await pc(() => document.activeElement?.blur());
  const done = page.locator('[data-props] button', { hasText: /^Done$/ });
  if (await done.count()) await done.first().click(); else await page.keyboard.press('Escape');
  await settled(); await propsTab();
  await page.click(`[data-props] [data-cut-edit="${bush}"]`); await wait();
  const ang = page.locator(`[data-props] [data-cut-angle="${bush}"]`);
  await ang.fill('30'); await ang.press('Enter'); await settled(); await wait(400);
  const s1 = await hatchAngles('section'), s2 = await hatchAngles(v2);
  ok(s1[30] > 1 && s2[30] > 1, 'both sections follow: 30 degrees ' + s1[30] + ' and ' + s2[30] + ' lines');
  await shot('mw554-4-bush-30');
  const json = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc(() => window.partcraft.leaveDrawing()); await built();
  await openIt(json);
  ok(await pc((b) => window.partcraft.part.drawing.cut.hatch[b].angle === 30 && window.partcraft.part.drawing.cut.uncut.length === 1, bush), 'saved and reopened: the hatch and the uncut pin are kept');
  await drawing();
  ok((await hatchAngles('section'))[30] > 1, 'reopened sheet still has the 30 degree hatch');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-props] button:has-text("Export PDF")')]);
  const file = path.join(TMP, 'mw554.pdf'); await dl.saveAs(file);
  const ops = pdfOps(file);
  ok(ops.length > 500 && /\bl\b|\bm\b/.test(ops), 'the PDF is written (' + ops.length + ' bytes of drawing operators)');
  const sh = await pc(() => { const m = window.partcraft.drawing.sheet; return m.strokes.find((q) => q.width === 0.18 && !q.dash && !q.color).segs.length; });
  ok(sh > 20, 'the sheet the PDF is made from has ' + sh + ' hatch and outline lines');
  await pc(() => window.partcraft.leaveDrawing()); await built();

  console.log('\n== 5. the default kernel: one hatch and the line that says why');
  await setAddon(false); await h.open();
  await openIt(json);
  await drawing();
  const note = await page.locator('[data-props] [data-cut-block="one"]').innerText();
  ok(/one solid/i.test(note) && /Exact Solids/.test(note), 'the panel says: "' + note.replace(/\n/g, ' ') + '"');
  ok((await page.locator('[data-props] [data-cut-uncut]').count()) === 0, 'no per-body list on the default kernel');
  await shot('mw554-5-default');
  ok(!h.problems.filter((p) => !/status of 429/.test(p)).length, 'no page errors: ' + h.problems.join(' | ').slice(0, 400));
} catch (e) {
  ok(false, 'stopped: ' + e.stack.split('\n').slice(0, 4).join(' / '));
  await shot('mw554-stopped').catch(() => {});
}
await h.finish();
