#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw913-remote.mjs — MW.913 on /lab/partcraft: Record, a rectangle drawn with real clicks, extrude, a hole, a parameter added
 * and changed, Stop, Language Python, Copy and Save as .py; New part, the Python panel, Run: the same volume and step names; a step
 * with no Python tool gives a comment line and the count.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw913 --lab -- tools/partcraft-test/browser-mw913-remote.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
import { quietInit } from './browser-harness.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  console.log('machine: ' + await machine(await browser.newPage()));
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await quietInit(ctx);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), python: true }; if (p.off) delete p.off.python; localStorage.setItem(k, JSON.stringify(p)); } catch { /* none */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const pc = (fn, a) => page.evaluate(fn, a);
  const built = async () => { await page.waitForTimeout(150); await pc(() => window.partcraft.built()); };
  const tool = (cmd) => page.click(`.pc-tools [data-cmd="${cmd}"]`);
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor, r = e.canvas.getBoundingClientRect(), [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { await page.mouse.click(...await sk2page(p)); await page.waitForTimeout(80); };
  const vol = () => pc(() => window.partcraft.regen?.stats?.volume ?? 0);
  const names = () => pc(() => window.partcraft.part.features.map((f) => f.name));
  const newPart = async () => {
    await page.click('[data-cmd="new"]');
    await page.waitForFunction(() => document.querySelector('dialog[open]') || (window.partcraft.part.features.length === 0 && window.partcraft.mode === 'model'));
    if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0 && !document.querySelector('dialog[open]'));
    await built();
  };
  const params = async () => { await page.click('#pc-tab-params'); await page.waitForTimeout(150); };

  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  await newPart();

  console.log('\n== 1: record');
  await params();
  await page.click('[data-rec-toggle="start"]');
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await page.keyboard.press('r');
  await clickSk([0, 0]); await clickSk([40, 30]);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.partcraft.mode === 'model');
  await tool('extrude'); await built();
  const v0 = await vol();
  ok(v0 > 0, `a rectangle drawn with two clicks, extruded 10: volume ${v0.toFixed(3)}`);
  // the hole: a point on the top face, then Hole
  const made = await pc(() => { const { P, S } = window.partcraft, w = window.partcraft, box = w.part.features.find((f) => f.type === 'extrude'); return box.id; });
  await pc((id) => { const w = window.partcraft; w.commit('hole sketch', () => { const sk = w.S.newSketch(); const b = w.part.features[0].sketch.entities.filter((e) => e.type === 'point'); const cx = b.reduce((a, p) => a + p.x, 0) / b.length, cy = b.reduce((a, p) => a + p.y, 0) / b.length; w.S.addPoint(sk, cx, cy); return w.P.addFeature(w.part, 'sketch', { plane: { kind: 'face', feature: id, face: 'end' }, sketch: sk }); }); }, made);
  await built();
  await page.click(`.pc-tree [data-id="${await pc(() => window.partcraft.part.features.at(-1).id)}"]`);
  await tool('hole'); await built();
  ok((await pc(() => window.partcraft.part.features.at(-1).type)) === 'hole' && (await vol()) < v0 - 1, `a hole from the Hole tool: volume ${(await vol()).toFixed(3)}`);
  await params();
  await page.fill('[data-new-name]', 'thick'); await page.fill('[data-new-expr]', '10'); await page.click('[data-add-var]'); await built();
  await page.click(`.pc-tree [data-id="${made}"]`); await page.click('#pc-tab-props');
  const depth = page.locator('.pc-right [data-param-key$=".depth"]').first();
  await depth.fill('=thick'); await depth.press('Enter'); await built();
  await params();
  const wv = '[data-params] tr[data-var="thick"] td:nth-child(2) input';
  await page.fill(wv, '14'); await page.press(wv, 'Tab'); await built();
  const v1 = await vol(), n1 = await names();
  ok(v1 > v0, `the parameter changed to 14: volume ${v1.toFixed(3)}; steps ${n1.join(', ')}`);
  await page.click('[data-rec-toggle="stop"]');
  await page.selectOption('[data-rec-lang]', 'python');
  const text = await page.inputValue('[data-rec-text]');
  console.log(text);
  ok(/cc\.part\.param\("thick", 14\)/.test(text) && /s\.rect\(/.test(text) && /cc\.part\.add\("extrude"/.test(text) && /cc\.part\.add\("hole"/.test(text) && !/not recorded/.test(text), 'Python text shows the parameter, rectangle, extrude and hole');
  ok(!(await page.$('[data-rec-skipped]')), 'no skipped line for this recording');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  await page.click('[data-rec-copy]');
  const clip = await pc(() => navigator.clipboard.readText().catch((e) => 'no clipboard: ' + e.message));
  ok(clip.replace(/\r\n/g, '\n') === text, 'Copy puts the Python text on the clipboard (' + clip.length + ' characters: ' + clip.slice(0, 60).replace(/\s+/g, ' ') + ')');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-rec-save]')]);
  const saved = fs.readFileSync(await dl.path(), 'utf8');
  ok(/-steps\.py$/.test(dl.suggestedFilename()) && saved === text, `Save as .py: ${dl.suggestedFilename()}`);
  await page.screenshot({ path: 'tmp/mw913-box.png' });
  await page.selectOption('[data-rec-lang]', 'script');
  ok(/^pcscript /m.test(await page.inputValue('[data-rec-text]')), 'Part script is still there under Language');

  console.log('\n== 2: a new part, the Python panel, Run');
  await newPart();
  await page.waitForSelector('.pyp-ta', { state: 'attached', timeout: 60000 });
  await page.evaluate((s) => { const ta = document.querySelector('.pyp-ta'); ta.value = s; ta.dispatchEvent(new Event('input')); document.querySelector('.pyp-con').textContent = ''; [...document.querySelectorAll('.pyp-bar .pyp-b')].find((b) => b.textContent.trim() === 'Run').click(); }, text);
  await page.waitForFunction(() => /Done in|Error|Traceback/.test(document.querySelector('.pyp-con').textContent), null, { timeout: 90000 });
  const con = await pc(() => document.querySelector('.pyp-con').textContent);
  await built();
  ok(/Done in/.test(con) && !/Traceback/.test(con), 'the script runs in the Python panel: ' + con.slice(-200));
  const v2 = await vol(), n2 = await names();
  ok(Math.abs(v2 - v1) <= 1e-6 * v1, `same volume to 6 digits: ${v1} and ${v2}`);
  ok(n2.join() === n1.join(), `same step names: ${n2.join(', ')}`);
  await page.screenshot({ path: 'tmp/mw913-run.png' });

  console.log('\n== 3: a step with no Python tool');
  await params();
  await page.click('[data-rec-toggle="start"]');
  await pc(() => { const w = window.partcraft; w.commit('oval', () => { const sk = w.S.newSketch(); w.S.addEllipse(sk, [80, 0], [90, 0], 4); return w.P.addFeature(w.part, 'sketch', { name: 'Oval', plane: { kind: 'base', name: 'front' }, sketch: sk }); }); });
  await built();
  await params();
  await page.click('[data-rec-toggle="stop"]');
  await page.selectOption('[data-rec-lang]', 'python');
  const t3 = await page.inputValue('[data-rec-text]');
  ok(/^# not recorded: sketch Oval$/m.test(t3), 'comment line: ' + t3.split('\n').filter((l) => /not recorded/.test(l)).join(' | '));
  const n = await page.locator('[data-rec-skipped]').innerText();
  ok(/^1 step /.test(n), 'the count is shown: ' + n);
  await page.screenshot({ path: 'tmp/mw913-skip.png' });
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message).split('\n').slice(0, 8).join('\n')); }
ok(problems.length === 0, 'no console errors ' + problems.slice(0, 5).join(' | '));
await browser.close();
console.log(`mw913 browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
