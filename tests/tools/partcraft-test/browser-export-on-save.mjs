#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-export-on-save.mjs — 0.14 MW.590 Export on every save in PartCraft: tick it with STEP and the drawing PDF, pick a folder, change a
 * dimension, Save: the line says both files were written and the STEP has the new size; reopen: still on; switch off from the line: Save writes only the part.
 * Headless Chromium cannot click the folder picker, so showDirectoryPicker is answered with a real directory handle of the page's own file system (OPFS).
 *   node tools/partcraft-test/browser-export-on-save.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import * as P from '../../public_html/assets/apps/partcraft/dev/part.js';
const block = () => { const b = P.newPart('Block'), { sk } = F0.blockSketch(100, 50), s1 = P.addFeature(b, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(b, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 30 }); return b; };
const F0 = await import('./fixtures.mjs');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { ok, page, F } = h;
const zExtent = (text) => { const v = [...text.matchAll(/CARTESIAN_POINT\s*\([^,]*,\s*\(\s*([-0-9.eE+]+)\s*,\s*([-0-9.eE+]+)\s*,\s*([-0-9.eE+]+)\s*\)/g)].map((m) => +m[2]); return Math.max(...v) - Math.min(...v); };   // the extrusion runs along Y (a sketch on the front plane)
const readDir = () => page.evaluate(async () => { const d = await window.__eosDir(); const o = {}; for await (const [n, hd] of d.entries()) { const f = await hd.getFile(); o[n] = { size: f.size, at: f.lastModified, head: await f.slice(0, 8).text(), text: n.endsWith('.step') ? await f.text() : '' }; } return o; });
try {
  console.log('\n== Export on every save (MW.590)');
  await page.evaluate(async (t) => {
    const root = await navigator.storage.getDirectory(); await root.removeEntry('eos-test', { recursive: true }).catch(() => {});
    const dir = await root.getDirectoryHandle('eos-test', { create: true });
    window.__eosDir = async () => dir; window.showDirectoryPicker = async () => dir;
    await window.partcraft.openText(t, 'Block.partcraft.json'); await window.partcraft.built();
  }, JSON.stringify(block()));
  // 1: the dialog
  const dlg = page.evaluate(() => window.partcraft.exportOnSave.open());
  await page.waitForSelector('[data-export-on-save]');
  await page.check('[data-eos-on]'); await page.check('[data-eos-format="step"]'); await page.check('[data-eos-format="pdf"]');
  await page.fill('[data-eos-pattern]', '{name}-{sheet}');
  await page.click('dialog[open] button:has-text("Keep")'); await dlg;
  ok(await page.evaluate(() => { const s = window.partcraft.part.exportOnSave; return s && s.on && s.formats.join() === 'step,pdf'; }), 'the part carries the setting: on, STEP and PDF');
  // 2: change a dimension, Save
  const before = await page.evaluate(() => { const f = window.partcraft.part.features.find((x) => x.type === 'extrude'); return f.depth; });
  await page.evaluate(() => window.partcraft.commit('Longer', () => { const f = window.partcraft.part.features.find((x) => x.type === 'extrude'); f.depth += 10; }));
  await page.evaluate(() => window.partcraft.built());
  await page.evaluate(() => window.partcraft.savePart());
  await page.waitForFunction(() => /Also wrote/.test(document.querySelector('[data-export-on-save-text]')?.textContent || ''), null, { timeout: 60000 });
  const line = await page.textContent('[data-export-on-save-line]');
  ok(/Also wrote: .*\.step.*\.pdf.* s\)/.test(line) || /Also wrote: .*\.pdf.*\.step/.test(line), `the line says both were written: "${line.trim()}"`);
  await h.shot('eos-line');
  let files = await readDir(); const names = Object.keys(files);
  ok(names.length === 2 && names.some((n) => n.endsWith('.step')) && names.some((n) => /-Sheet1\.pdf$/.test(n)), 'two files in the folder: ' + names.join(', '));
  const stepName = names.find((n) => n.endsWith('.step')), pdfName = names.find((n) => n.endsWith('.pdf'));
  ok(files[pdfName].head.startsWith('%PDF'), 'the PDF is a PDF');
  const z1 = zExtent(files[stepName].text);
  // change again: the STEP is not older than the part
  await page.evaluate(() => window.partcraft.commit('Longer', () => { const f = window.partcraft.part.features.find((x) => x.type === 'extrude'); f.depth += 10; }));
  await page.evaluate(() => window.partcraft.built());
  await page.evaluate(() => window.partcraft.savePart());
  await page.waitForFunction(() => /Also wrote/.test(document.querySelector('[data-export-on-save-text]')?.textContent || ''), null, { timeout: 60000 });
  await page.waitForTimeout(300);
  files = await readDir(); const z2 = zExtent(files[stepName].text);
  ok(z1 > 0 && Math.abs((z2 - z1) - 10) < 1e-3, `the STEP shows the new size: depth ${z1.toFixed(3)} then ${z2.toFixed(3)} mm (depth was ${before}, +10 each save)`);
  // 3: reopen, still on; switch off from the line
  const text = await page.evaluate(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(text).exportOnSave?.on === true && JSON.parse(text).version === 54, 'the saved part file holds the setting (version 54)');
  await page.evaluate((t) => window.partcraft.openText(t, 'Block.partcraft.json'), text);
  ok(await page.evaluate(() => window.partcraft.part.exportOnSave?.on === true), 'reopened: the setting is still on');
  await page.evaluate(() => window.partcraft.savePart());
  await page.waitForSelector('[data-export-on-save-off]', { timeout: 60000 });
  await page.waitForFunction(() => /Also wrote|not written/.test(document.querySelector('[data-export-on-save-text]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-export-on-save-off]');
  const at = (await readDir())[stepName].at;
  await page.waitForTimeout(1100);
  await page.evaluate(() => window.partcraft.savePart());
  await page.waitForTimeout(2500);
  const after = await readDir();
  ok(!(await page.evaluate(() => window.partcraft.part.exportOnSave)) && after[stepName].at === at && Object.keys(after).length === 2, 'switched off: Save writes only the part (the STEP is not touched)');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
