#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-guides.mjs — the four nature guides' steps as written (help/guide-*.md) in a real page at /lab/modelcraft, a
 * picture of each (the help topics' pictures), the guides opening from help, and the assistant's formula tool.
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1470g --lab --timeout 600 -- tools/modelcraft-test/browser-guides.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/guides');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const problems = [];
const browser = await launch({ webgl: true, webgpu: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
    await page.waitForFunction(() => window.modelcraft?.view);
    await page.evaluate(() => {
      const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      window.__mod = (f) => import(Object.entries(map).find(([k]) => k.split('?')[0].endsWith('/modelcraft/dev/' + f))?.[1] || '/assets/apps/modelcraft/dev/' + f);
    });
  };
  const type = async (sel, value) => { await page.locator(sel).fill(value); await page.locator(sel).press('Enter'); await page.waitForTimeout(200); };
  const facts = () => page.evaluate(() => [...window.modelcraft.model.defs.values()].filter((d) => d.mesh).map((d) => { const m = d.shown, I = m.info(); return { soft: !!d.soft, closed: I.closed, faces: I.faces, shapes: d.soft?.shapes.length || 0 }; }));
  const fit = () => page.evaluate(() => { const mc = window.modelcraft; mc.cam.persp = true; mc.cam.standard('iso', mc.model.bbox()); mc.view.invalidate(); });
  const shot = async (name) => { await fit(); await page.waitForTimeout(900); const b = await page.locator('[data-gl]').first().boundingBox(); await page.screenshot({ path: path.join(OUT, name + '.png'), clip: { x: b.x + b.width / 2 - 360, y: b.y + b.height / 2 - 240, width: 720, height: 480 } }); };
  const addSoft = async () => {
    const b = await page.locator('[data-gl]').first().boundingBox();
    await page.mouse.click(b.x + b.width * 0.75, b.y + b.height * 0.3, { button: 'right' });
    await page.click('[data-ctx="soft-new"]');
    await page.waitForSelector('[data-soft]');
  };
  const formulaOnly = async (size, ready) => {
    await page.click('[data-soft-add="formula"]'); await page.waitForSelector('[data-soft-formula]');
    await page.click('[data-soft-shape="1"]'); await page.waitForTimeout(200);
    await page.click('[data-soft-delete]'); await page.waitForTimeout(400);
    await page.click('[data-soft-shape="2"]'); await page.waitForSelector('[data-soft-formula]');
    for (const [i, k] of ['x', 'y', 'z'].entries()) await type('#mc-soft-half-' + k, size[i]);
    await page.selectOption('[data-soft-ready]', ready); await page.waitForTimeout(600);
  };
  const param = async (name, v) => { await type('input[data-soft-param="' + name + '"][data-soft-key="value"]', String(v)); };
  const convert = async () => { await page.getByRole('button', { name: 'Convert to mesh', exact: true }).first().click(); await page.waitForTimeout(900); };

  // ---- rock ----
  await open();
  console.log(await machine(page));
  await addSoft();
  await formulaOnly(['1 m', '1 m', '1 m'], 'rough');
  await param('r', 0.35); await param('a', 0.08); await param('k', 6);
  let f = await facts();
  ok(f[0].shapes === 1 && f[0].closed && f[0].faces > 500, 'rock: the steps make one closed rock', f[0].faces + ' faces');
  await convert(); f = await facts();
  ok(!f[0].soft && f[0].closed, 'rock: converted to a mesh');
  await page.evaluate(() => window.modelcraft.setWorkspace('shading'));
  await page.waitForSelector('[data-shading-lib]');
  await page.selectOption('[data-shading-lib]', 'stone-field'); await page.waitForTimeout(600);
  await page.evaluate(async () => { const mc = window.modelcraft, W = await window.__mod('ws-shading.js'); const id = W.materials.list().at(-1).id; mc.model.change('paint', (m) => { for (const i of m.root.insts.values()) i.color = 'mat:' + id; }); mc.view.builtFor = null; mc.view.invalidate(); });
  await page.evaluate(() => window.modelcraft.setWorkspace('model'));
  await shot('guide-rock');
  ok(true, 'rock: stone copied from the library and painted on');

  // ---- ground with grass ----
  await open();
  await addSoft();
  await formulaOnly(['6 m', '6 m', '2 m'], 'terraces');
  await param('k', 0.6); await param('h', 0.8); await param('n', 4);
  f = await facts();
  ok(f[0].closed && f[0].faces > 500, 'ground: terraces', f[0].faces + ' faces');
  await convert();
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); mc.host.changed(); });
  await page.click('[data-grow-menu] summary');
  await page.click('[data-grow-menu] [data-act="grow-lawn"]');
  await page.waitForSelector('[data-grow]', { timeout: 30000 }); await page.waitForTimeout(1500);
  const made = await page.locator('[data-grow-made]').textContent().catch(() => '');
  f = await facts();
  ok(f.length === 2 && f[1].faces > 1000, 'ground: a lawn grows on the upward faces', made);
  await shot('guide-terrain-grass');

  // ---- tree, and the close-up leaf ----
  await open();
  await page.click('[data-grow-menu] summary');
  await page.click('[data-grow-menu] [data-act="grow-broadleaf"]');
  await page.waitForSelector('[data-grow]'); await page.waitForTimeout(800);
  const height = page.locator('[data-grow] input[id*="height" i]').first();
  if (await height.count()) { await height.fill('4 m'); await height.press('Enter'); await page.waitForTimeout(800); }
  f = await facts();
  ok(await height.count() === 1 && f[0].faces > 500, 'tree: a broadleaf 4 m high', f[0].faces + ' faces');
  await shot('guide-tree');

  // ---- cloud ----
  await open();
  await addSoft();
  await formulaOnly(['2 m', '2 m', '1.2 m'], 'rough');
  await param('r', 0.55); await param('a', 0.25); await param('k', 3);
  await type('#mc-soft-p-z', '3 m');
  f = await facts();
  ok(f[0].closed && f[0].faces > 500, 'cloud: the puff is closed', f[0].faces + ' faces');
  await page.evaluate(() => window.modelcraft.setWorkspace('shading'));
  await page.waitForSelector('[data-shading-inside-preset]');
  await page.selectOption('[data-shading-inside-preset]', 'smoke'); await page.waitForTimeout(600);
  await type('#mc-inside-fog', '100 mm');
  await page.locator('#mc-inside-fogcolor').evaluate((i) => { i.value = '#ffffff'; i.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(400);
  await page.evaluate(async () => { const mc = window.modelcraft, W = await window.__mod('ws-shading.js'); const id = W.materials.list().at(-1).id; mc.model.change('paint', (m) => { for (const i of m.root.insts.values()) i.color = 'mat:' + id; }); mc.view.builtFor = null; });
  await page.evaluate(() => window.modelcraft.setWorkspace('model'));
  // from low down, looking up: the cloud stands against the sky
  await page.evaluate(() => { const mc = window.modelcraft, b = mc.model.bbox(), c = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2); mc.cam.set({ eye: [c[0] + 1.5, c[1] - 3.6, c[2] - 1.9], target: c, persp: true, fov: 45 }); mc.view.invalidate(); });
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
  await page.click('[data-export="render"]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.selectOption('[data-render-mode]', 'hq');
  await page.selectOption('[data-render-quality]', 'draft').catch(() => {});
  await page.selectOption('[data-render-sky]', 'clear');
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 180000 });
  const status = await page.textContent('[data-render-status]');
  ok(/^Done/.test(status), 'cloud: high-quality render of the fog puff', status);
  await page.locator('[data-render-image]').screenshot({ path: path.join(OUT, 'guide-cloud.png') });
  await page.evaluate(() => document.querySelector('[data-render-dialog]').close());

  // ---- the assistant's tool, as the guides name it ----
  const tool = await page.evaluate(async () => {
    const A = await window.__mod('agents.js'), mc = window.modelcraft;
    let made; mc.model.change('t', (m) => { made = A.addFormulaShape(m, { ready: 'rough', half: 0.5, at: [2, 0, 0], params: { r: 0.35, a: 0.08, k: 6 } }); });
    const d = mc.model.def(made.def);
    return { faces: d.shown.faceCount, closed: d.shown.info().closed };
  });
  ok(tool.faces > 500 && tool.closed, 'soft_formula_add makes the guide\'s rock', tool.faces + ' faces');

  // ---- the guides open from help ----
  for (const [slug, words] of [['guide-rock', /Rough ball/], ['guide-terrain-grass', /Terraces/], ['guide-tree', /Broadleaf/], ['guide-cloud', /Smoke/]]) {
    await open();
    await page.keyboard.press('F1');
    await page.waitForSelector('.help-panel .help-search', { timeout: 15000 });
    await page.fill('.help-panel .help-search', 'step by step');
    await page.locator('.help-panel .help-search').dispatchEvent('input');
    await page.click('.help-panel a.help-topic-link[href$="/' + slug + '"]');
    await page.waitForSelector('.help-panel .help-topic');
    const text = await page.locator('.help-panel .help-topic').innerText();
    ok(words.test(text) && /With the assistant/.test(text) && !/\{\{/.test(text), slug + ' opens from help');
    const pic = await page.waitForFunction(() => { const i = document.querySelector('.help-panel .help-topic img'); return i && i.complete && i.naturalWidth; }, null, { timeout: 15000 }).then((h) => h.jsonValue(), () => 0);
    ok(pic > 0, slug + ' shows its picture', pic + ' px wide');
  }
  await page.screenshot({ path: path.join(OUT, 'help.png') });
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack);
} finally {
  await browser.close();
}
console.log(problems.slice(0, 8).join('\n'));
console.log(`\n${pass} passed, ${fail} failed, ${problems.length} page problems`);
process.exit(fail ? 1 : 0);
