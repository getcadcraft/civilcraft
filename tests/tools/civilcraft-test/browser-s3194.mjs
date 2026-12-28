#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-s3194.mjs: element styles and right of way follow-up (s-3194) against /lab/civilcraft, the way a person uses it.
 *   tools/gpu-remote/run.sh --session s3194 --lab --timeout 600 -- tools/civilcraft-test/browser-s3194.mjs
 * Screenshots in $CC_SHOTS, else tmp/ beside the run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-s3194');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const state = (k) => E((k) => JSON.parse(JSON.stringify(window.civilcraft.project.state[k] ?? null)), k);
  const cmd = async (c) => { await E((c) => window.civilcraft.command(c), c); await wait(600); };
  const select = async (s) => { await E((s) => window.civilcraft.select(s), s); await wait(); };
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  await wait(800);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const project = { format: 'civilcraft-project', version: 1, name: 's3194', units: 'ft', seq: 900,
    surface: { name: 'Ground', on: true },
    points: [['1', -50, -150, 10, 'GRD'], ['2', 450, -150, 14, 'GRD'], ['3', 450, 150, 16, 'GRD'], ['4', -50, 150, 12, 'GRD'], ['5', 200, 0, 13, 'GRD']],
    alignments: [{ id: 'a1', name: 'Main Street', pis: [{ x: 0, y: 0 }, { x: 400, y: 0 }], sampling: { step: 100, left: 100, right: 100, extra: [] },
      pvis: [{ sta: 0, z: 12, L: 0 }, { sta: 200, z: 16, L: 100 }, { sta: 400, z: 13, L: 0 }], profEs: 'Profile Green',
      profiles: [{ id: 'q1', name: 'Second', es: 'Profile Red', pvis: [{ sta: 0, z: 8, L: 0 }, { sta: 200, z: 9, L: 80 }, { sta: 400, z: 8, L: 0 }] }] }] };
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 's3194.civilcraft.json'); }, JSON.stringify(project));
  await wait(1500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  await cmd('fit');

  console.log('\n1. Element styles on the Home tab (ribbon)');
  await E(() => window.ccInput?.setStyle?.('ribbon')); await wait(1200);
  const homeBtn = page.locator('button:visible', { hasText: /^\s*Element styles/ }).first();
  ok(await homeBtn.count() > 0, 'a visible Element styles button on the Home tab');
  await shot('01-home');
  if (await homeBtn.count()) { await homeBtn.click(); await wait(700); ok(await page.locator('[data-es-ifc]').count() === 1, 'it opens the manager, with the IFC class list'); ok(await page.locator('[data-es-ifc] option').count() > 50, 'IFC classes to pick from'); await shot('02-styles'); await page.keyboard.press('Escape'); await wait(300); }
  await E(() => window.ccInput?.setStyle?.('toolbar')); await wait(800);

  console.log('\n2. Right of way that changes width, open ends, a parcel a side');
  await cmd('parcel-row');
  await page.fill('[data-row-left]', '30'); await page.fill('[data-row-right]', '20'); await wait(400);
  ok(await page.locator('[data-row-area-left]').count() === 1, 'left and right areas are shown');
  await page.locator('[data-row-vary] summary').click();
  await page.fill('[data-row-left-table]', '1+00 30\n2+00 50 straight\n3+00 50\n3+00 30');
  await page.check('[data-row-open]'); await page.check('[data-row-split]'); await wait(600);
  await shot('03-row-panel');
  await page.click('[data-row-make]'); await wait(900);
  const pcs = await state('parcels');
  ok(pcs?.length === 2 && pcs.every((p) => p.xs === 'rw' && p.pts.some((q) => q.h)), 'two parcels with the hidden sides kept', pcs);
  await shot('04-row-plan');

  console.log('\n3. R/W in the cross section');
  await select({ kind: 'alignment', id: 'a1' });
  await E(() => window.civilcraft.command('sections')); await wait(900);
  const marks = await E(async () => { const sv = window.civilcraft.sectionView?.data; return sv?.bounds || null; });
  console.log('  info bounds from the view: ' + JSON.stringify(marks));
  await shot('05-section');

  console.log('\n4. Profiles with their own colors');
  await E(() => window.civilcraft.command('profile')); await wait(900);
  await shot('06-profile');

  console.log('\n5. Section line tool');
  await E(() => window.civilcraft.setTool('dw-sectline')); await wait(200);
  for (const [x, y] of [[20, 120], [380, 120]]) { const p = await E(([x, y]) => window.civilcraft.toScreen(x, y), [x, y]); await page.mouse.move(p.x, p.y); await wait(80); await page.mouse.click(p.x, p.y); await wait(250); }
  await page.keyboard.press('Enter'); await wait(600);
  await E(() => window.civilcraft.setTool('select'));
  const f = (await state('features'))?.[0];
  ok(f?.es === 'Section line' && !f.construction, 'a section line drawn', f);
  const it = await E(() => window.civilcraft.view.scene().items.filter((i) => i.st?.type === 'Ownership' && i.st.name === 'Section line').map((i) => [i.layer, i.color]));
  ok(it.length > 0 && it[0][0] === 'V-PROP-SECT', 'on the section line layer', it);
  if (f) { await select({ kind: 'feature', id: f.id }); ok(await page.locator('[data-fl-es-es] option', { hasText: 'Section quarter line' }).count() === 1, 'the quarter line style can be picked'); }
  await shot('07-sectline');
  ok(problems.length === 0, 'no console errors', problems);
} catch (e) { fail++; console.log('  FAIL ' + e.message); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
