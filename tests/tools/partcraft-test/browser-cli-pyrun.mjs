#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cli-pyrun.mjs — MW.917: the files `partcraft run part.py --kernel exact` writes open in the lab with the right size: STL and
 * 3MF in PartCraft, GLB in ModelCraft; the two help topics name the command. Make the files first, then run:
 *   node tools/partcraft-cli/partcraft.mjs run tmp/mw917/p.py --kernel exact --out tmp/mw917/p.stl --out tmp/mw917/p.3mf --out tmp/mw917/p.glb
 *   tools/gpu-remote/run.sh --session mw917 --lab --with tmp/mw917 -- tools/partcraft-test/browser-cli-pyrun.mjs
 * The part is 60 × 40 × 10 mm (Y up) with a 12 mm hole and four rounded edges.
 * gpu-with: tmp/mw917 tools/partcraft-test public_html/assets/apps/partcraft/dev
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(REPO, 'tmp/mw917');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, BASE } = h;
const VOLUME = 22725.2;
const noRecover = async () => { for (let i = 0; i < 3 && await page.locator('dialog[data-autosave-dialog][open]').count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); } };

try {
  for (const ext of ['stl', '3mf']) {
    await h.open(); await noRecover();
    await page.setInputFiles('input[data-file]', path.join(DIR, 'p.' + ext));
    await page.waitForSelector('dialog.pc-dialog[open]', { timeout: 30000 });
    console.log('  dialog: ' + (await page.locator('dialog.pc-dialog[open]').last().innerText()).replace(/\s+/g, ' ').slice(0, 220));
    await page.locator('dialog.pc-dialog[open] button[data-key="new"]').click();
    await page.waitForFunction(() => window.partcraft.part?.features.length >= 1 && window.partcraft.regen?.stats?.volume > 0, null, { timeout: 60000 });
    await built();
    const s = await pc(() => { const x = window.partcraft.regen.stats; return { volume: x.volume, size: [0, 1, 2].map((i) => x.bbox.max[i] - x.bbox.min[i]) }; });
    const size = [...s.size].sort((a, b) => a - b);
    ok(h.near(size[0], 10, 0.01) && h.near(size[1], 40, 0.01) && h.near(size[2], 60, 0.01) && h.nearRel(s.volume, VOLUME, 0.002), `PartCraft opens p.${ext}: size ${s.size.map((v) => v.toFixed(3)).join(' × ')} mm, volume ${s.volume.toFixed(2)} mm³`);
    await shot('mw917-' + ext);
  }
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 60000 });
  await page.evaluate((b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'p.glb'));
    const stage = window.modelcraft.ui.stage;
    stage.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true }));
    stage.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, fs.readFileSync(path.join(DIR, 'p.glb')).toString('base64'));
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size > 0 || document.querySelector('dialog[open]'), null, { timeout: 90000 });
  if (await page.locator('dialog[open]').count()) {
    console.log('  dialog: ' + (await page.locator('dialog[open]').last().innerText()).replace(/\s+/g, ' ').slice(0, 300));
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.modelcraft.model.root.insts.size > 0, null, { timeout: 90000 });
  }
  await page.waitForTimeout(1000);
  const g = await page.evaluate(() => { const m = window.modelcraft.model; return { bb: m.bbox(), msg: window.modelcraft.ui.msg.textContent, units: m.units || window.modelcraft.docData?.()?.units || null }; });
  console.log('  ModelCraft: ' + JSON.stringify(g));
  const min = g.bb.min || g.bb.lo, max = g.bb.max || g.bb.hi;
  const size = [0, 1, 2].map((i) => (max[i] - min[i]) * 1000).sort((a, b) => a - b);   // ModelCraft holds lengths in meters
  ok(h.near(size[0], 10, 0.01) && h.near(size[1], 40, 0.01) && h.near(size[2], 60, 0.01), `ModelCraft opens p.glb: size ${size.map((v) => v.toFixed(3)).join(' × ')} mm`);
  await page.evaluate(() => window.modelcraft.view.zoomExtents?.()).catch(() => {});
  await shot('mw917-glb');
  await h.open(); await noRecover();
  const P = '[data-help-panel]';
  for (const [title, re] of [['Scripts in Python', /Part scripts from the command line/], ['Scripts and the command line', /run part\.py --out x\.step/]]) {
    if (!(await page.evaluate(() => { const p = document.querySelector('[data-help-panel]'); return !!p && !p.hidden; }))) await page.click('[data-help-open]');
    await page.waitForSelector(P + ' .help-search', { timeout: 30000 });
    await page.fill(P + ' .help-search', title);
    await page.locator(P + ' .help-topic-title', { hasText: title }).first().click({ timeout: 20000 });
    await page.waitForFunction((t) => document.querySelector('[data-help-panel] .help-body h2.help-h')?.textContent === t, title, { timeout: 30000 });
    ok(re.test(await page.locator(P + ' .help-body').innerText()), `help topic "${title}" shows the new text`);
    await shot('mw917-help-' + title.split(' ').pop().toLowerCase());
  }
  const errs = h.problems.filter((p) => !/favicon/.test(p));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ').slice(0, 400) : ''));
} catch (e) { await h.failed(e); }
await h.finish();
