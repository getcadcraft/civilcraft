#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-lib.mjs — MW.927: the packed tarball installed in a scratch folder on the test machine, the 10-line script run there, the
 * saved file opened in the real /lab BimCraft, and the help paragraph read in /lab/cadcraft. Pack first (pack.mjs, npm pack):
 *   tools/gpu-remote/run.sh --session mw927 --lab --with tmp/mw927 -- tools/mcp/test/browser-lib.mjs
 */
// gpu-with: tools/bimcraft-test public_html/assets/apps/bimcraft/dev/samples
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { launch, labCookie, BASE, remote } from '../../gpu-remote/browser.mjs';

const SHOTS = 'tmp/mw927-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };

const tgz = fs.readdirSync('tmp/mw927').find((f) => f.endsWith('.tgz'));
const PROJ = fs.mkdtempSync(path.join(os.tmpdir(), 'mw927-'));
fs.writeFileSync(path.join(PROJ, 'package.json'), '{ "name": "scratch", "private": true, "type": "module" }\n');
fs.copyFileSync(path.join('tmp/mw927', tgz), path.join(PROJ, tgz));
const inst = spawnSync('npm install ./' + tgz + ' --omit=optional --offline --no-audit --no-fund', { cwd: PROJ, shell: true, encoding: 'utf8', timeout: 120000 });
ok(inst.status === 0, 'the tarball installs in a scratch folder', inst.stderr);
fs.copyFileSync('public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc', path.join(PROJ, 'house.ifc'));
fs.writeFileSync(path.join(PROJ, 'ten.mjs'), `import { open } from '@getcadcraft/mcp';
const model = await open('house.ifc');
const walls = await model.call('ifc_query', { class: 'IfcWall' });
console.log('walls', walls.total);
await model.call('element_set', { guid: walls.elements[0].guid, attribute: 'Name', value: 'Garden wall' });
await model.call('ifc_save', { path: 'out.ifc' });
await model.close();
`);
const ten = spawnSync(process.execPath, ['ten.mjs'], { cwd: PROJ, encoding: 'utf8', timeout: 100000 });
ok(ten.status === 0 && /^walls 13\s*$/.test(ten.stdout), 'the 10-line script: 13 walls, one renamed, saved (node ' + process.version + ' on ' + process.platform + ')', ten.stdout + ten.stderr);

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url().replace(/\?.*/, '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dismiss = async () => { if (await page.waitForSelector('[data-autosave-dialog][open] [data-autosave-discard-all]', { timeout: 3000 }).catch(() => null)) await page.click('[data-autosave-dialog][open] [data-autosave-discard-all]'); };

try {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
  await dismiss();
  await page.setInputFiles('[data-file]', path.join(PROJ, 'out.ifc'));
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  // open the model tree level by level until the renamed wall shows
  for (let i = 0; i < 6; i++) {
    const n = await page.evaluate(() => { let k = 0; for (const d of document.querySelectorAll('[data-tree] details:not([open])')) { d.open = true; k++; } for (const b of document.querySelectorAll('[data-tree] [aria-expanded="false"]')) { (b.matches('button') ? b : b.querySelector('button'))?.click(); k++; } return k; });
    if (!n) break;
    await page.waitForTimeout(500);
  }
  const hit = await page.evaluate(() => { const t = document.querySelector('[data-tree]'); return { all: t.textContent.includes('Garden wall'), n: t.querySelectorAll('li').length }; });
  ok(hit.all, '/lab/bimcraft opens the saved file and its model tree shows "Garden wall"', hit);
  // the tree's panel is not on screen in every layout: show the named row in a picture only when it is
  const row = page.locator('[data-tree] >> text=Garden wall').first();
  if (await row.isVisible()) { await row.click(); await page.waitForTimeout(1200); }
  await page.screenshot({ path: path.join(SHOTS, 'bim-renamed.png') });

  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await dismiss();
  await page.waitForFunction(() => window.cadcraftHelp, null, { timeout: 60000 });
  await page.evaluate(() => window.cadcraftHelp.open('use-with-ai-assistants'));
  const h = page.locator('h3', { hasText: 'Use it from your own program' });
  await h.waitFor({ timeout: 30000 });
  await h.scrollIntoViewIfNeeded();
  ok(await h.isVisible(), '/lab/cadcraft Help shows the library section');
  await page.screenshot({ path: path.join(SHOTS, 'help.png') });
} catch (e) { ok(false, 'browser run', e.message); await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {}); }
ok(!problems.length, 'no console or page errors', problems.slice(0, 5));
await browser.close();
fs.rmSync(PROJ, { recursive: true, force: true });
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
