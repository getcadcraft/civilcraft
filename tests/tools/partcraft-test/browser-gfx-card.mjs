#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gfx-card.mjs — Settings › PartCraft › Graphics card (0.16 MW.995) at /lab/partcraft: the three choices and the
 * "In use" line, the request on the view's and the simulation window's contexts after a reload, a bad stored value, the
 * Settings search, and a browser that refuses to start with the request.
 *   tools/gpu-remote/run.sh --session mw995 --lab -- tools/partcraft-test/browser-gfx-card.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import { startHarness, cliArgs, BASE } from './browser-harness.mjs';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, shot } = h;

const stored = () => pc(() => JSON.parse(localStorage.getItem('partcraft.settings') || '{}'));
const attrs = () => pc(() => window.partcraft.view.renderer.getContext().getContextAttributes().powerPreference);
async function openSettings() {
  await page.click('[data-settings-open]');
  await page.waitForSelector('dialog[data-app-settings][open]');
  await page.click('[data-settings-tab="app"]');
  const legend = await pc(() => document.querySelector('[data-pc-gfx] legend').textContent.trim());
  await page.locator('dialog[data-app-settings] .shell-sec-nav button', { hasText: new RegExp('^' + legend + '$') }).click();
  await page.waitForSelector('select[name="pcGfx"]', { state: 'visible' });
}
const closeSettings = async () => { await page.click('dialog[data-app-settings] button[type="submit"].btn-plot'); await page.waitForTimeout(100); };
const lines = () => pc(() => ({
  value: document.querySelector('select[name="pcGfx"]').value,
  options: [...document.querySelectorAll('select[name="pcGfx"] option')].map((o) => o.value + '=' + o.textContent.trim()),
  state: document.querySelector('[data-pc-gfx-state]').textContent,
  reload: !document.querySelector('[data-pc-gfx-reload]').hidden,
  declined: !document.querySelector('[data-pc-gfx-declined]').hidden,
}));

try {
  await pc(() => localStorage.removeItem('partcraft.settings'));
  await h.open();

  console.log("\n== the start: the browser's choice");
  const before = await pc(() => ({ faces: window.partcraft.regen.mesh?.tris?.length ?? null }));
  await openSettings();
  let l = await lines();
  console.log('    ' + JSON.stringify(l));
  ok(l.value === 'auto' && l.options.length === 3, 'three choices, the browser decides');
  ok(l.state.length > 0 && !l.reload && !l.declined, 'the In use line is not empty: ' + l.state);
  ok(await attrs() === 'default', "the view's context asks for nothing: " + await attrs());
  await shot('gfx-start');

  console.log('\n== faster, power-saving, back');
  let was = 'default';
  for (const [value, want] of [['high', 'high-performance'], ['low', 'low-power'], ['auto', 'default']]) {
    await page.selectOption('select[name="pcGfx"]', value);
    l = await lines();
    ok(l.reload && await attrs() === was, value + ': the reload line shows and the live context has not changed');
    if (value === 'high') await shot('gfx-changed');
    await closeSettings();
    await h.open();
    ok(await attrs() === want, value + ' after a reload: ' + await attrs());
    await openSettings();
    l = await lines();
    ok(l.value === value && !l.reload && !l.declined && l.state.length > 0 && (await stored()).graphicsCard === value, value + ': still selected, no reload line; ' + l.state);
    was = want;
  }
  const after = await pc(() => ({ faces: window.partcraft.regen.mesh?.tris?.length ?? null }));
  ok(JSON.stringify(before) === JSON.stringify(after), 'the part is as before');

  console.log('\n== the simulation window carries the same request');
  await page.selectOption('select[name="pcGfx"]', 'high');
  await closeSettings();
  await h.open();
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
  const part = P.newPart('Block');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [60, 40]);
  const f1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s1 });
  P.addFeature(part, 'extrude', { sketch: f1.id, op: 'add', end: 'blind', depth: 20 });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(part));
  await h.built();
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.click('[data-mnew]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
  await h.tool('manufacture-face');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.ops.length === 1);
  await h.tool('manufacture-simulate');
  await page.click('[data-msimwin-open]', { timeout: 120000 });
  await page.waitForSelector('[data-msimwin-canvas]');
  const sim = await pc(() => { const c = document.querySelector('[data-msimwin-canvas]'); return (c.getContext('webgl2') || c.getContext('webgl'))?.getContextAttributes().powerPreference; });
  ok(sim === 'high-performance', "the simulation window's context: " + sim);
  await shot('gfx-simwin');
  await page.click('[data-msimwin-close]');

  console.log('\n== a bad stored value');
  for (const bad of ['"turbo"', '{"a":1}', '7']) {
    await pc((b) => localStorage.setItem('partcraft.settings', '{"graphicsCard":' + b + '}'), bad);
    await h.open();
    await openSettings();
    l = await lines();
    ok(l.value === 'auto' && !l.reload && await attrs() === 'default', 'stored ' + bad + " loads as the browser's choice");
    await closeSettings();
  }

  console.log('\n== a profile carries it and names it in words');
  await openSettings();
  await pc(() => localStorage.removeItem('partcraft.settings.profiles'));
  const nav = async (sel) => {
    const legend = await pc((q) => document.querySelector(q).closest('fieldset').querySelector('legend').textContent.trim(), sel);
    await page.locator('dialog[data-app-settings] .shell-sec-nav button', { hasText: new RegExp('^' + legend + '$') }).click();
  };
  await page.selectOption('select[name="pcGfx"]', 'low');
  await nav('[data-pc-prof-name]');
  await page.fill('[data-pc-prof-name]', 'Battery');
  await page.click('[data-pc-prof-save]');
  await nav('select[name="pcGfx"]');
  await page.selectOption('select[name="pcGfx"]', 'auto');
  await nav('[data-pc-prof-name]');
  await page.click('[data-pc-prof-act="apply"]');
  const pending = await page.textContent('[data-pc-prof-pending]');
  ok(/Graphics card/.test(pending) && /Power-saving card/.test(pending), 'the lines before Apply: ' + pending);
  await pc(() => localStorage.removeItem('partcraft.settings.profiles'));
  await closeSettings();

  console.log('\n== the Settings search');
  await openSettings();
  for (const word of ['graphics card', 'GPU', 'video card', 'discrete', 'integrated', 'battery']) {
    await page.fill('[data-settings-search]', word);
    await page.waitForTimeout(120);
    ok(await page.locator('select[name="pcGfx"]').isVisible(), 'found by "' + word + '"');
  }
  await page.fill('[data-settings-search]', '');
  await closeSettings();
  ok(h.problems.length === 0, 'no console errors: ' + h.problems.join(' | '));

  console.log('\n== a browser that will not start with the request (made to refuse here)');
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, a) { return a && a.powerPreference === 'high-performance' && /webgl/.test(type) ? null : real.call(this, type, a); };
  });
  await pc(() => localStorage.setItem('partcraft.settings', '{"graphicsCard":"high"}'));
  await h.open();
  await openSettings();
  l = await lines();
  ok(await attrs() === 'default' && l.declined && l.value === 'high' && !l.reload, 'the view started without it and the section says so');
  await shot('gfx-declined');
  await closeSettings();
  await pc(() => localStorage.removeItem('partcraft.settings'));
} catch (err) { await h.failed(err); }
await h.finish();
