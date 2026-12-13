#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-apply-1088.mjs — FX.1088: the Apply step for the surface settings (longest edge, ground method, grid) and for feature templates on the real page. A change to
 * the surface settings waits (the project keeps the applied ones) until Apply, in ONE undo step; Discard drops it; "Apply each change at once" brings the old behavior back.
 * A new feature template is a draft with no template chosen, nothing worked out; Apply makes it; a later change waits as a pending copy. Headless Chromium at
 * https://getcadcraft.com/lab/civilcraft (minted test admin, tag civap1088). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-civ-apply-1088.mjs [--pro]
 * Shots in tmp/shots/fx1088-apply/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const PRO = process.argv.includes('--pro');
const SHOTS = path.join(REPO, 'tmp/shots/fx1088-apply'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { launch, labCookie } = await import(pathToFileURL(path.join(REPO, 'tools/gpu-remote/browser.mjs')).href);
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'apply1088', units: 'ft', points, seq: 900,
  features: [{ id: 'f2', name: 'Edge', pts: [{ x: 20, y: 120, z: 100 }, { x: 120, y: 120, z: 100 }, { x: 160, y: 150, z: 100 }], closed: false, use: 'off' }, { id: 'f1', name: 'Tank', pts: sq(150, 100, 170, 120).map((q) => ({ ...q, z: 100 })), closed: true, use: 'off', daylight: false, cut: 2, fill: 2 }],
  pads: [{ id: 'p1', name: 'Pad A', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 }, { id: 'p2', name: 'Pad B', pts: sq(120, 40, 160, 80), z: 104, cut: 2, fill: 2 }] });
const browser = await launch();
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage(); page.setDefaultTimeout(120000);
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft?shot=1' + (PRO ? '&workspace=pro-cad1' : ''), { waitUntil: 'load', timeout: 180000 }); await page.waitForTimeout(3000);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, (PRO ? 'pro-' : '') + n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => { window.civilcraft.select(null); });
    await page.waitForTimeout(300);
  };
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const runs = (k) => E((key) => window.civilcraft.project.__runs?.[key] || 0, k);
  const steps = () => state((p) => p.undoStack.length);
  const showProject = async () => { await E(() => { document.activeElement?.blur?.(); window.civilcraft.select(null); window.civilcraft.refresh?.(); }); await page.waitForTimeout(300); };
  const sel = async (kind, id) => { await E(([k, i]) => window.civilcraft.select(k ? { kind: k, id: i } : null), [kind, id]); await page.waitForTimeout(350); };

  await open(FILE, 'apply1088.civilcraft.json');
  await page.waitForFunction(() => window.civilcraft.project.state.pads.length === 2);
  await E(() => window.civilcraft.project.eg().surface);
  console.log('\nSurface settings');
  await showProject();
  await page.locator('[data-maxedge]').scrollIntoViewIfNeeded();
  const s0 = await steps();
  await page.fill('[data-maxedge]', '25'); await page.locator('[data-maxedge]').dispatchEvent('change'); await page.waitForTimeout(500);
  ok(await state((p) => !p.state.surface.maxEdge), 'a change of the longest edge waits: the project still has 0');
  ok(await page.locator('[data-ap="surface"] [data-ap-note][data-ap-state="pending"]').count() === 1, 'the panel says changes are waiting');
  ok(await page.inputValue('[data-maxedge]') === '25', 'and the box keeps what was typed');
  ok(!(await page.locator('[data-ap-apply="surface"]').isDisabled()), 'Apply is on');
  ok((await steps()) === s0, 'no undo step yet');
  await page.selectOption('[data-grid-method]', 'idw'); await page.waitForTimeout(400);
  ok(await state((p) => !p.state.surface.method), 'a method change waits too');
  await shot('01-surface-waiting.png');
  await page.click('[data-ap-apply="surface"]'); await page.waitForTimeout(800);
  ok(await state((p) => p.state.surface.maxEdge === 25 && p.state.surface.method === 'idw'), 'Apply takes both');
  ok((await steps()) === s0 + 1, 'in ONE undo step', [await steps(), s0]);
  ok(await page.locator('[data-ap="surface"] [data-ap-note]').count() === 0, 'the note is gone');
  await page.fill('[data-maxedge]', '40'); await page.locator('[data-maxedge]').dispatchEvent('change'); await page.waitForTimeout(300);
  await page.click('[data-ap-discard="surface"]'); await page.waitForTimeout(300);
  ok(await page.inputValue('[data-maxedge]') === '25' && await state((p) => p.state.surface.maxEdge === 25), 'Discard puts the applied value back');
  await E(() => { const c = document.querySelector('[data-ap-auto="surface"]'); c.click(); });
  await page.waitForTimeout(300);
  await page.fill('[data-maxedge]', '30'); await page.locator('[data-maxedge]').dispatchEvent('change'); await page.waitForTimeout(500);
  ok(await state((p) => p.state.surface.maxEdge === 30), '"Apply each change at once": a change is made at once');
  await E(() => { document.querySelector('[data-ap-auto="surface"]').click(); }); await page.waitForTimeout(300);

  console.log('\nFeature templates');
  await E(() => document.activeElement?.blur?.()); await page.waitForTimeout(400);   // a typed box that is still focused fires its change on the next click and the panel is drawn again under it
  await sel('feature', 'f2'); await page.waitForTimeout(400);
  const add = page.locator('[data-ft-apply="f2"]'); await add.scrollIntoViewIfNeeded();
  await add.click(); await page.waitForTimeout(600);
  await shot('99-after-add.png'); console.log('  problems', problems.slice(0,3), await E(() => [window.civilcraft.project.undoStack.map((u) => u.label || u.name || Object.keys(u).join('/')).slice(-3), document.querySelectorAll('[data-ft-apply]').length, document.querySelector('[data-ft-head]')?.textContent])); console.log('  debug', await state((p) => [p.undoStack.length, JSON.stringify(p.state.featureTemplates), p.state.features.map((f) => f.id)]));
  const ftid = await state((p) => p.state.featureTemplates[0].id);
  ok(await state((p) => p.state.featureTemplates[0].draft === true && !p.state.featureTemplates[0].tpl), 'a new feature template is a draft with no template');
  ok(await page.locator('[data-ft="' + ftid + '"]').count() === 1 && await page.locator('[data-ap-note][data-ap-state="draft"]').count() >= 1, 'the properties say it is not applied');
  ok(await state((p) => p.featureTemplateItems().length === 0), 'nothing is worked out for it');
  ok(await page.locator('[data-ap-apply^="ft-"]').isDisabled(), 'Apply is off while the template is missing');
  const opts = await page.locator('[data-ft-tpl="' + ftid + '"] option').evaluateAll((o) => o.map((x) => x.value).filter(Boolean));
  await E(async () => { const P = window.civilcraft.project; if (!(P.state.templates || []).some((x) => x.kind === 'pavement')) { /* the first example is added by the manager */ } });
  if (!opts.length) { await page.click('[data-tt-manage]').catch(() => {}); }
  ok(opts.length > 0, 'a template can be chosen', opts);
  await page.selectOption('[data-ft-tpl="' + ftid + '"]', opts[0]); await page.waitForTimeout(500);
  ok(await state((p) => p.featureTemplateItems().length === 0), 'choosing it still works nothing out');
  ok(!(await page.locator('[data-ap-apply^="ft-"]').isDisabled()), 'Apply is on now');
  await shot('02-ft-draft.png');
  await page.click('[data-ap-apply^="ft-"]'); await page.waitForTimeout(1000);
  ok(await state((p) => !p.state.featureTemplates[0].draft && p.featureTemplateItems().length === 1), 'Apply makes the template: one grading item');
  await page.selectOption('[data-ft-side="' + ftid + '"]', 'L'); await page.waitForTimeout(500);
  ok(await state((p) => p.state.featureTemplates[0].side === 'both' && p.state.featureTemplates[0].pend?.side === 'L'), 'a side change waits');
  ok(await page.locator('[data-ap-note][data-ap-state="pending"]').count() >= 1, 'and the properties say so');
  await page.click('[data-ap-apply^="ft-"]'); await page.waitForTimeout(800);
  ok(await state((p) => p.state.featureTemplates[0].side === 'L' && !p.state.featureTemplates[0].pend), 'Apply takes the side');
  await shot('03-ft-applied.png');
} finally { await browser.close(); }
ok(problems.length === 0, 'no page or console errors', problems.slice(0, 3));
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
