#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-slotted.mjs — 0.14 MW.453 on the page (mesh kernel), beside browser-weldment.mjs: the five acceptance steps.
 *   1  a 600 × 400 × 500 box as lines (bottom and top rectangles, uprights from two planes), Structural member, family
 *      Slotted aluminium 30x30, Corners Butt: the uprights run through (530), rails 570 and 370
 *   2  all joints corner brackets, one end fastener: the hardware count, a cross hole in the upright (cut list)
 *   3  a panel in a side bay, 4 mm: no warning; 9 mm: a warning that it does not fit a slot of 8
 *   4  the cut list: lengths by count, one tapped, one cross-drilled, the panel, brackets, screws and slot nuts matching the joints; CSV
 *   5  the sketches' height 500 → 600: the frame and the list follow
 *   node tools/partcraft-test/browser-slotted.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const part = P.newPart('Box');
const rect = (plane) => { const sk = S.newSketch(); S.addRect(sk, [0, 0], [600, 400]); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
const legs = (z) => { const sk = S.newSketch(); S.addLine(sk, [0, 0], [0, 500]); S.addLine(sk, [600, 0], [600, 500]); return P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, z], n: [0, 0, 1] }, sketch: sk }); };
rect({ kind: 'base', name: 'top' }); rect({ kind: 'fixed', o: [0, 500, 0], n: [0, 1, 0] }); legs(0); legs(-400);

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const mem = () => pc(() => { const p = window.partcraft, f = p.part.features.find((x) => x.type === 'member'); const r = p.regen.results.get(f.id); return { status: r.status, info: r.info, f: JSON.parse(JSON.stringify(f)), vol: p.regen.stats?.volume || 0, bb: p.regen.stats?.bbox }; });
const rows = () => page.$$eval('[data-cut-list] tbody tr', (rs) => rs.map((r) => [...r.cells].map((c) => c.textContent.trim())));

try {
  console.log('\n== slotted aluminium frames (0.14 MW.453)');
  await pc((t) => window.partcraft.openText(t, 'Box.partcraft.json'), P.toJSON(part));
  await built();
  // 1: Structural member from the last sketch, then every sketch ticked
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features[3].id));
  await page.locator('.pc-tools details:has([data-cmd="member"]) > summary').click();
  await page.click('.pc-tools [data-cmd="member"]');
  await page.waitForFunction(() => window.partcraft.part.features.some((f) => f.type === 'member'));
  await built();
  for (const n of [1, 2, 3]) await page.locator(`.pc-props label:has-text("Sketch${n}") input[type=checkbox]`).check();
  await built();
  await page.locator('.pc-props select:has(option[value="SLOT"])').selectOption('SLOT');
  await built();
  await page.locator('.pc-props select:has(option[value="SL30X30"])').selectOption('SL30X30');
  await built();
  await page.locator('.pc-props select:has(option[value="butt"])').selectOption('butt');
  await built();
  let m = await mem();
  const lens = (r) => { const t = new Map(); for (const x of r) if (x[2] === '30x30') t.set(x[3], (t.get(x[3]) || 0) + Number(x[1])); return [...t].sort().map(([l, q]) => `${q}×${l}`).join(' '); };   // members only: count by length
  let r1 = await rows();
  ok(m.status === 'ok' && m.f.segs.length === 12 && m.f.section === 'SL30X30' && m.f.corner === 'butt', `1: Structural member on the 12 lines, Slotted aluminium 30x30, butt: ${m.status}`);
  ok(lens(r1) === '4×370 4×530 4×570', '1: uprights run through (530), rails 570 and 370: ' + lens(r1));
  await page.screenshot({ path: path.join(out, 'slotted-1.png') });
  // 2: all joints brackets, one end fastener
  await page.locator('.pc-props select:has(option[value="bracket"])').first().selectOption('bracket');
  await built();
  await page.locator('.pc-props label:has-text("Show hardware") input[type=checkbox]').check();
  await built();
  const vShown = (await mem()).vol;
  const firstJoint = page.locator('.pc-props select:has(option[value="endfastener"])').nth(1);   // 0: all joints, 1: the first joint's own choice
  await firstJoint.selectOption('endfastener');
  await built();
  m = await mem();
  const hw = (k) => (m.info.hardware.find((x) => x.kind === k) || { qty: 0 }).qty;
  ok(hw('bracket') === 15 && hw('screw') === 61 && hw('slotnut') === 60 && hw('tap') === 1, `2: 15 brackets (one joint is an end fastener): ${hw('bracket')} brackets, ${hw('screw')} screws, ${hw('slotnut')} slot nuts`);
  ok(m.info.members.length === 12 && vShown > 0, '2: the bracket bodies are in the model (show hardware ticked)');
  await page.screenshot({ path: path.join(out, 'slotted-2.png') });
  // 3: a panel in a side bay
  const bays = await page.$$('[data-weld-bay]');
  ok(bays.length === 6, `3: ${bays.length} bays offered (the 6 sides)`);
  await page.locator('[data-weld-bay="1"]').click();
  await built();
  m = await mem();
  ok(m.f.panels?.length === 1 && m.f.panels[0].t === 4 && !m.info.warnings.some((w) => w.code === 'panel_thick'), '3: a 4 mm panel is added; no warning');
  const pw = m.info.panels[0];
  ok(pw && pw.t === 4 && pw.w > 300 && pw.h > 300, `3: panel ${pw.w} × ${pw.h} × ${pw.t}`);
  await pc(() => { const p = window.partcraft, f = p.part.features.find((x) => x.type === 'member'); p.commit('panel thickness', () => { f.panels[0].t = 9; }); });
  await built();
  const warn = await page.$$eval('[data-weld-warn]', (els) => els.map((e) => e.dataset.weldWarn + ': ' + e.textContent.trim()));
  ok(warn.some((w) => /^panel_thick: .*9 mm does not fit the slot \(8 mm opening\)/.test(w)), '3: 9 mm shows the warning: ' + warn.join(' | '));
  await page.screenshot({ path: path.join(out, 'slotted-3.png') });
  await pc(() => { const p = window.partcraft, f = p.part.features.find((x) => x.type === 'member'); p.commit('panel thickness', () => { f.panels[0].t = 4; }); });
  await built();
  // 4: the cut list
  const r4 = await rows();
  const text = r4.map((r) => r.join(' | '));
  ok(lens(r4).includes('530') && text.some((r) => /tapped one end/.test(r)) && text.some((r) => /cross hole at 15/.test(r)) && text.some((r) => /\| Panel \|/.test(r)), '4: the list: lengths by count, a tapped end, a cross-drilled upright, the panel');
  ok(text.some((r) => /^\d+ \| 15 \| Corner bracket/.test(r)) && text.some((r) => /\| 61 \| Screw/.test(r) || /^\d+ \| 61 \| Screw/.test(r)) && text.some((r) => /^\d+ \| 60 \| Slot nut/.test(r)), '4: 15 brackets, 61 screws, 60 slot nuts in the list');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-cut-csv]')]);
  const file = path.join(out, d.suggestedFilename());
  await d.saveAs(file);
  const csv = fs.readFileSync(file, 'utf8');
  ok(/Corner bracket,30,/.test(csv) && /Slot nut,M6,/.test(csv) && /,Panel,/.test(csv), '4: the CSV has the brackets, the slot nuts and the panel');
  await page.screenshot({ path: path.join(out, 'slotted-4.png') });
  // 5: height 500 → 600
  const before = (await mem()).bb;
  await pc(() => {
    const p = window.partcraft;
    p.commit('height 600', () => {
      for (const f of p.part.features) {
        if (f.type !== 'sketch') continue;
        if (f.plane.kind === 'fixed' && f.plane.n[1] === 1 && f.plane.o[1] === 500) f.plane.o = [0, 600, 0];
        for (const e of f.sketch.entities) if (e.type === 'point' && e.y === 500 && f.plane.n[2] === 1) e.y = 600;
      }
    });
  });
  await built();
  m = await mem();
  const r5 = await rows();
  ok(m.status === 'ok' && m.bb.max[1] - m.bb.min[1] > before.max[1] - before.min[1] + 99 && lens(r5) === '4×370 4×570 4×630', `5: the height is 600: the uprights are 630 (${lens(r5)}), the frame ${(m.bb.max[1] - m.bb.min[1]).toFixed(1)} high`);
  ok(m.info.panels.length === 1 && m.info.hardware.find((x) => x.kind === 'bracket')?.qty === 15, '5: the panel and the hardware counts follow');
  await page.screenshot({ path: path.join(out, 'slotted-5.png') });
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
