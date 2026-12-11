#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cstiff.mjs — MW.502 in the real app at 1280 x 800: column stiffeners on an end plate (the Details panel's select), their parts in
 * the model, a template saved (project, then "my list"), used on a second joint (a too-wide plate is changed and listed), the file saved,
 * undo, and no console errors.   node tools/detailcraft-test/browser-cstiff.mjs [--shots <dir>]   (root: a signed-in lab session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const lab = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/shell-test/admin.php'), 'session'], { encoding: 'utf8' })).cookie.split('=');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
try {
  await ctx.addCookies([{ name: lab[0], value: lab.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 20000 });
  await dc(() => { localStorage.removeItem('detailcraft.connection-templates'); });
  const ids = await dc(() => {
    const m = window.detailcraft.model;
    return m.change('joints', (tx) => {
      const c = tx.addMember({ type: 'column', profile: 'W12x50', start: [0, 0, 0], end: [0, 0, 4000], rotation: 0 });
      const b1 = tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 0, 3500], end: [5000, 0, 3500] });
      const c2 = tx.addMember({ type: 'column', profile: 'W12x50', start: [8000, 0, 0], end: [8000, 0, 4000], rotation: 0 });
      const b2 = tx.addMember({ type: 'beam', profile: 'W16x26', start: [8000, 0, 3500], end: [3000, 0, 3500] });
      const j1 = tx.addConnection({ type: 'endplate', beam: b1, end: 'start', column: c });
      const j2 = tx.addConnection({ type: 'endplate', beam: b2, end: 'start', column: c2, });
      return { c, b1, j1, j2 };
    });
  });
  await dc((id) => window.detailcraft.select({ kind: 'conn', id }), ids.j1);
  const sel = page.getByLabel('Column stiffeners', { exact: true });
  await sel.waitFor({ timeout: 5000 });
  ok(await page.getByText('Templates', { exact: true }).first().isVisible(), 'the Templates block shows in the panel');
  await sel.selectOption('2');
  const n1 = await dc((id) => window.detailcraft.built.parts.filter((p) => p.id.startsWith(id + '.cs')).length, ids.j1);
  ok(n1 === 4, 'Both sides of the web: four stiffener parts in the build (' + n1 + ')');
  const part = await dc((id) => { const p = window.detailcraft.built.byId.get(id + '.cs1'); return { att: p.attachTo, role: p.role, mark: window.detailcraft.marks.partMark.get(p.id) || '', asm: window.detailcraft.marks.asmMark.get(p.id) || '' }; }, ids.j1);
  ok(part.att === ids.c && part.mark !== '', 'belongs to the column assembly, has a part mark: ' + JSON.stringify(part));
  const bom = await dc(() => window.detailcraft.schedule ? JSON.stringify(window.detailcraft.schedule).includes('Column stiffener') : null);
  console.log('  info schedule mentions the stiffener: ' + bom);
  await shot('1-stiffened');
  await dc((id) => window.detailcraft.model.change('wide', (tx) => tx.updateConnection(id, { width: 250 })), ids.j1);   // the template will carry a plate wider than the flange
  // save as a template in the project
  await page.locator('[data-tpl-name]').fill('Stiffened plate');
  await page.locator('[data-tpl-save]').click();
  ok(await dc(() => window.detailcraft.model.state.connTemplates?.[0]?.name === 'Stiffened plate' && window.detailcraft.model.state.connTemplates[0].params.cstSides === 2), 'Save as template keeps it in the project with the stiffener setting');
  // and in my list on this computer
  await page.locator('[data-tpl-where]').selectOption('local');
  await page.locator('[data-tpl-name]').fill('Mine');
  await page.locator('[data-tpl-save]').click();
  ok(await dc(() => (localStorage.getItem('detailcraft.connection-templates') || '').includes('"Mine"')), 'my list on this computer keeps the second one');
  // use on the second joint (plate 250 wide, wider than the W12x50 flange)
  await dc((id) => window.detailcraft.select({ kind: 'conn', id }), ids.j2);
  await page.locator('[data-tpl-use]').waitFor();
  const opts = await page.locator('[data-tpl-use] option').allTextContents();
  ok(opts.length === 2 && opts.some((o) => /Stiffened plate \(this project\)/.test(o)) && opts.some((o) => /Mine \(my list/.test(o)), 'both lists offered: ' + opts.join(' | '));
  await page.locator('[data-tpl-use]').selectOption({ label: 'Stiffened plate (this project)' });
  await page.locator('[data-tpl-apply]').click();
  const j2 = await dc((id) => window.detailcraft.model.connection(id).params, ids.j2);
  ok(j2.cstSides === 2 && Math.abs(j2.width - 205.2) < 0.2, 'applied: stiffeners on, 250 mm plate fitted to the flange width: width ' + j2.width + ', sides ' + j2.cstSides);
  const rep = await page.locator('[data-tpl-report] li').allTextContents();
  ok(rep.some((l) => /plate width|width/i.test(l) && /250/.test(l)), 'the change is listed under the block: ' + rep.join(' // '));
  const n2 = await dc((id) => window.detailcraft.built.parts.filter((p) => p.id.startsWith(id + '.cs')).length, ids.j2);
  ok(n2 === 4, 'the second joint has its four stiffeners (' + n2 + ')');
  await shot('2-used');
  // undo the use
  await page.keyboard.press('Control+z');
  const w2 = await dc((id) => window.detailcraft.model.connection(id).params.width, ids.j2);
  ok(w2 === 180 && await dc((id) => window.detailcraft.model.connection(id).params.cstSides, ids.j2) === 0, 'undo puts the joint back as it was: 180 mm plate, no stiffeners (' + w2 + ')');
  // the file
  const dl = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await page.locator('[data-tpl-file-save]').click();
  const d = await dl;
  if (d) { const f = '/tmp/claude-0/s/744327904923/scratchpad/tpl.json'; await d.saveAs(f); const j = JSON.parse(fs.readFileSync(f, 'utf8')); ok(j.format === 'detailcraft-connection-templates' && j.templates.length === 2, 'file holds both templates: ' + j.templates.map((t) => t.name).join(', ')); }
  else ok(false, 'the template file downloads');
  // look at the stiffeners in 3D
  await dc((id) => window.detailcraft.select({ kind: 'conn', id }), ids.j1);
  await dc(() => window.detailcraft.setView?.('iso'));
  await shot('3-3d');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('error').catch(() => {}); }
await browser.close();
console.log(`browser-cstiff: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
