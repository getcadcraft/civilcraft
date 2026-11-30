#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-addonfeat.mjs — 0.12 ORS4.18 (lane addonfeat; log docs/0.12-sessions/ors4-addonfeat.md) in the lab page
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel: no OpenCascade).
 * The test add-on tools/addons-test/partcraft/zz-features goes into THIS throwaway browser only, as an unsigned package with the
 * developer switch on (localStorage cc-addons-dev). It is in no Library and no index.json, and nothing is written to the database.
 * A person's path: the add-on's toolbar buttons, the Properties panel, suppress / move / undo, Save, then the same file without the
 * add-on, and with it again.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-addonfeat.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const FIX = path.join(REPO, 'tools/addons-test/partcraft/zz-features');
const TMP = path.join(REPO, 'tmp/ors4-addonfeat/browser');
const ID = 'zz-test.features';
fs.mkdirSync(TMP, { recursive: true });

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const rel = (a, b, r = 2e-5) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const circle = (r, n = 64) => (n / 2) * r * r * Math.sin((2 * Math.PI) / n);
  const built = () => pc(() => window.partcraft.built());
  const volume = () => pc(() => window.partcraft.regen?.stats?.volume || 0);
  const row = (name) => page.locator('.pc-node[data-id]', { hasText: name }).first();
  const rowText = async (name) => (await row(name).textContent()) || '';
  const propsText = async () => (await page.textContent('[data-props]')) || '';
  const status = async () => (await h.statusText()) || '';
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, Date.now() + '-' + d.suggestedFilename()); await d.saveAs(f); return f; };
  const pkg = { manifest: JSON.parse(fs.readFileSync(path.join(FIX, 'addon.json'), 'utf8')), files: Object.fromEntries(['addon.json', 'main.js', 'lang/en.json'].map((p) => [p, fs.readFileSync(path.join(FIX, p), 'utf8')])) };
  const ready = async () => { await h.open(); await page.waitForFunction(() => window.ccAddons, null, { timeout: 30000 }); await built(); };
  const type = async (key, value) => { const box = page.locator(`[data-props] [data-addon-input="${key}"]`); await box.fill(String(value)); await box.press('Tab').catch(() => {}); await built(); };
  const button = async (re) => { await page.locator('[data-props] button', { hasText: re }).first().click(); await built(); };

  console.log('\n== ORS4.18 an add-on\'s own feature type in the history');
  await ready();
  // without the developer switch the unsigned package is refused: the trust rules are as before
  await pc((p) => window.ccAddons.installPackage(p), pkg);
  await ready();
  await page.waitForFunction((id) => window.ccAddons.list().some((a) => a.id === id), ID, { timeout: 15000 });
  const refused = await pc((id) => window.ccAddons.list().find((a) => a.id === id), ID);
  ok(refused && refused.state === 'refused' && refused.reason === 'unsigned', 'an unsigned package stays refused without the developer switch (' + (refused && refused.state + ' / ' + refused.reason) + ')');
  await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-addons-dev', '1'); } catch { /* no storage */ } });
  await ready();
  await page.waitForSelector(`[data-addon-group="${ID}:main"]`, { timeout: 15000 });
  ok(await page.isVisible(`[data-addon-tool="${ID}:pegs"]`) && await page.isVisible(`[data-addon-tool="${ID}:block"]`), 'the add-on\'s two toolbar buttons are there');

  const text = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Plate with pegs');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addPoint(b, 20, 20); S.addPoint(b, 60, 30);
    P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'plate.partcraft.json'), text);
  await built();
  await page.click(`[data-addon-tool="${ID}:pegs"]`);
  await built();
  ok(/Peg row1/.test(await rowText('Peg row1')), 'Peg row: the feature is in the history');
  ok(rel(await volume(), 60000 + 2 * circle(3) * 8), `two pegs on the plate: ${(await volume()).toFixed(2)} mm³`);
  ok(await page.isVisible('[data-props] [data-addon-input="diameter"]') && await page.isVisible('[data-props] [data-addon-input="height"]') && await page.isVisible('[data-props] [data-addon-input="mode"]') && await page.isVisible('[data-props] [data-addon-sketch]') && /zz Test features/.test(await propsText()), 'Properties: its fields, the sketch it reads and the add-on\'s name');
  const selects = await page.$$eval('[data-props] select', (l) => l.map((s) => getComputedStyle(s).backgroundColor));
  ok(selects.length >= 2, 'select boxes drawn: ' + selects.join(' '));
  await shot('ors4-addonfeat-pegs');
  await type('height', 15);
  ok(rel(await volume(), 60000 + 2 * circle(3) * 15), 'Height 15 typed: built again');
  await page.click('.pc-tools [data-cmd="undo"]'); await built();
  ok(rel(await volume(), 60000 + 2 * circle(3) * 8), 'Undo: one step back');
  await page.click('.pc-tools [data-cmd="redo"]'); await built();
  ok(rel(await volume(), 60000 + 2 * circle(3) * 15), 'Redo');
  await row('Peg row1').click();
  await page.selectOption('[data-props] [data-addon-input="mode"]', 'cut'); await built();
  ok(rel(await volume(), 60000 - 2 * circle(3) * 10), 'Make: Holes (15 deep through the 10 mm plate)');
  await page.selectOption('[data-props] [data-addon-input="mode"]', 'add'); await built();
  await type('height', 8);
  await button(/^Suppress$/);
  ok(rel(await volume(), 60000) && await row('Peg row1').evaluate((e) => e.classList.contains('is-off')), 'Suppress: not built, greyed in the history');
  await button(/^Unsuppress$/);
  ok(rel(await volume(), 60000 + 2 * circle(3) * 8), 'Unsuppress');

  await row('Sketch2').click();
  const t0 = Date.now();
  await page.click(`[data-addon-tool="${ID}:block"]`);
  console.log('       (the Test block button answered in ' + (Date.now() - t0) + ' ms)');
  await built();
  ok(await page.isVisible('[data-props] [data-zz-double]'), 'Test block: the add-on\'s own panel is under the fields');
  const before = await volume();
  await page.click('[data-props] [data-zz-double]'); await built();
  ok((await page.inputValue('[data-props] [data-addon-input="width"]')) === '80' && (await volume()) > before, 'the panel\'s button changes a setting and the feature rebuilds');
  await type('height', 0.5);
  ok(/could not build this: The height must be at least 1 mm/.test(await propsText()) && await row('Test block1').evaluate((e) => e.classList.contains('is-error')), 'the add-on says no: a feature error with its words');
  await type('height', 10);
  const order = () => page.$$eval('.pc-node[data-id] .pc-node-name', (l) => l.map((x) => x.textContent));
  const o0 = await order();
  await button(/^Move up$/);
  const o1 = await order();
  ok(o1.indexOf('Test block1') === o0.indexOf('Test block1') - 1, 'Move up: reordered (' + o1.join(', ') + ')');
  await button(/^Move down$/);
  // a long build goes to the mesh kernel's worker: the worker builds the add-on's solids from the same plain data
  await pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.name === 'Test block1'); w.commit('pattern', () => w.P.addFeature(w.part, 'lpattern', { seeds: [f.id], dir: { kind: 'world', axis: 'z' }, count: 160, spacing: 25 })); });
  await built();
  const many = await pc(() => ({ st: [...window.partcraft.regen.results.values()].map((r) => r.status), bodies: window.partcraft.regen.stats.bodies }));
  ok(many.st.every((s) => s === 'ok') && many.bodies >= 159, `160 copies by a linear pattern (built in the worker when the part is this big): all built, ${many.bodies} bodies`);
  await page.click('.pc-tools [data-cmd="undo"]'); await built();
  const full = await volume();

  const saved = await download(() => page.click('.pc-tools [data-cmd="save"]'));
  const file = JSON.parse(fs.readFileSync(saved, 'utf8'));
  const feats = file.features.filter((f) => f.type === 'addonfeature');
  ok(file.version === 7 && feats.length === 2 && feats.every((f) => f.addon === ID && f.out && f.inputs && f.stamp), 'Save: version 7, both features with their add-on, settings and shapes');

  // switched off (what Settings, Add-ons does)
  await pc((id) => window.ccAddons.loader.setEnabled(id, false), ID);
  await page.waitForFunction(() => /add-on missing/.test(document.querySelector('[data-tree], .pc-tree')?.textContent || document.body.textContent));
  await built();
  ok(/add-on missing/.test(await rowText('Peg row1')) && /add-on missing/.test(await rowText('Test block1')), 'add-on switched off: both rows say "add-on missing"');
  ok(rel(await volume(), full, 1e-9), 'and the part keeps its shape');

  // another browser tab without the add-on at all
  await pc((id) => window.ccAddons.uninstall(id), ID);
  await ready();
  ok(!(await pc((id) => window.ccAddons.list().some((a) => a.id === id), ID)) && !(await page.$(`[data-addon-group="${ID}:main"]`)), 'a page without the add-on');
  await pc((t) => window.partcraft.openText(t, 'saved.partcraft.json'), fs.readFileSync(saved, 'utf8'));
  await built();
  await page.waitForFunction(() => /missing or older/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 15000 });
  ok(/2 features come from add-ons that are missing or older/.test(await status()), 'Open says it: "' + (await status()).trim() + '"');
  ok(rel(await volume(), full, 1e-9) && /add-on missing/.test(await rowText('Peg row1')), 'same shape; the row says "add-on missing"');
  await row('Peg row1').click();
  const t1 = await propsText();
  ok(/Add-on missing: zz Test features \(zz-test\.features\)\./.test(t1) && /The shape is the one it last built/.test(t1) && /diameter/.test(t1) && /height/.test(t1) && !(await page.$('[data-props] [data-addon-input]')), 'Properties: what is missing, the settings as kept, nothing to edit');
  await shot('ors4-addonfeat-missing');
  await button(/^Suppress$/);
  ok(rel(await volume(), full - 2 * circle(3) * 8, 2e-5), 'Suppress works without the add-on');
  await button(/^Unsuppress$/);
  await row('Test block1').click();
  await button(/^Move up$/);
  ok(rel(await volume(), full, 1e-6), 'Move up works without the add-on');
  await button(/^Move down$/);
  const again = await download(() => page.click('.pc-tools [data-cmd="save"]'));
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x));
  ok(canon(JSON.parse(fs.readFileSync(again, 'utf8')).features.filter((f) => f.type === 'addonfeature')) === canon(feats), 'saved again without the add-on: every field of both features is unchanged');

  // and it comes back
  await pc((p) => window.ccAddons.installPackage(p), pkg);
  await ready();
  // open the part first, with the add-on still switched off (this browser remembers that), then switch it on: the open part is built again
  await pc((t) => window.partcraft.openText(t, 'saved.partcraft.json'), fs.readFileSync(again, 'utf8'));
  await built();
  ok(/add-on missing/.test(await rowText('Peg row1')), 'added again but still switched off (this browser remembers that): still missing');
  await pc((id) => window.ccAddons.loader.setEnabled(id, true), ID);
  await page.waitForSelector(`[data-addon-group="${ID}:main"]`, { timeout: 15000 });
  await built();
  await row('Peg row1').click();
  ok(!/add-on missing/.test(await rowText('Peg row1')) && await page.isVisible('[data-props] [data-addon-input="height"]') && rel(await volume(), full, 1e-9), 'with the add-on again: editable, no flag, same shape');
  await type('height', 12);
  ok(rel(await volume(), full + 2 * circle(3) * 4, 2e-5), 'and it rebuilds');
  await pc((id) => window.ccAddons.uninstall(id), ID);
  // the only console lines expected: the loader's own words about the refused unsigned package, if it writes one
  const real = h.problems.filter((p) => !/unsigned|zz-test/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-addonfeat/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
