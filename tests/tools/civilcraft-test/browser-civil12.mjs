#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civil12.mjs: session civil-12 (0.12 W1.7) in the real page, https://getcadcraft.com/lab/civilcraft, headless.
 *   BK.144  a person's sign-off (Drawing details > Sign-off, kinds estimate and audit) is written into the project file, comes back when the file
 *           is opened again, is stale after an edit, and a file without it opens unsigned (the label every output carries)
 *   flock /var/lock/cmp-browser.lock node tools/civilcraft-test/browser-civil12.mjs     (root: a test admin session, tag civil12)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' (' + JSON.stringify(x).slice(0, 500) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const sess = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'civil12'], { encoding: 'utf8' }));
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 20) for (let y = 0; y <= 200; y += 20) points.push([String(n++), x, y, 100 + x / 20, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'civil12', units: 'ft', points, seq: 900, alignments: [], pads: [], features: [] });
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|net::ERR/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.ccDocInfo);
  const open = async (text) => { await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'civil12.civilcraft.json'); }, text); await page.waitForFunction(() => window.civilcraft.project.points.length > 50); await page.waitForTimeout(500); };
  await open(FILE);

  console.log('== BK.144: the sign-off lives in the file');
  const st0 = await page.evaluate(() => ({ e: window.ccDocInfo.info.signoff('estimate'), a: window.ccDocInfo.info.signoff('audit') }));
  ok(!st0.e.signed && !st0.a.signed, 'a file that was never signed opens unsigned (outputs say so)', st0);
  // the person signs in the Drawing details panel (rule 49: through the panel, not the API)
  await page.evaluate(() => window.ccDocInfo.open());
  await page.waitForSelector('[data-k="so-sign-estimate"]', { timeout: 8000 });
  await page.fill('[data-k="so-by-estimate"]', 'Test Engineer');
  await page.fill('[data-k="so-note-estimate"]', 'quantities checked');
  await page.click('[data-k="so-sign-estimate"]');
  await page.waitForTimeout(400);
  const line = await page.evaluate(() => document.querySelector('[data-k="signoff-estimate"]')?.textContent || '');
  ok(/Test Engineer/.test(line) && !/Not signed/.test(line), 'the panel says who signed the estimate', line);
  const json = await page.evaluate(() => JSON.stringify(window.civilcraft.project.toJSON()));
  const doc = JSON.parse(json).shell?.docinfo;
  ok(!!doc && JSON.stringify(doc).includes('Test Engineer') && JSON.stringify(doc).includes('quantities checked'), 'the saved project JSON carries the sign-off (shell.docinfo)', doc && Object.keys(doc));
  ok(!JSON.stringify(doc).includes('"what":"audit"'), 'only the kind that was signed is in the file');
  // a new load of the same text: the sign-off comes back
  await open(json);
  const st1 = await page.evaluate(() => ({ e: window.ccDocInfo.info.signoff('estimate'), a: window.ccDocInfo.info.signoff('audit') }));
  ok(st1.e.signed && st1.e.by === 'Test Engineer' && st1.e.note === 'quantities checked' && !st1.a.signed, 'opened again: signed by the same person, audit still unsigned', st1);
  // the shell stamps a revision at every save (app-docinfo.js save()), so a file saved after the signing reads "saved after the sign-off": the shell's own rule, recorded here, not asserted
  console.log('  note the signed record read back is ' + (st1.e.stale ? 'stale (the save after the signing counts as a later save)' : 'current'));
  // an edit after the sign-off: "saved after the sign-off"
  await page.evaluate(() => { const p = window.civilcraft.project; p.change('civil12 edit', () => { p.state.name = 'civil12 edited'; }); window.ccDocInfo.info.stamp('t'); });
  const st2 = await page.evaluate(() => window.ccDocInfo.info.signoff('estimate'));
  ok(st2.signed && st2.stale, 'a save after the sign-off marks it stale (sign it off again)', st2);
  // the sign-off survives a real reload through the autosave copy? the file is the proof: a file saved while signed, then a file without it
  const json3 = JSON.parse(json); delete json3.shell;
  await open(JSON.stringify(json3));
  const st3 = await page.evaluate(() => window.ccDocInfo.info.signoff('estimate'));
  ok(!st3.signed, 'a file with no details opens unsigned: the sign-off does not leak from the earlier file', st3);
  // a hand-edited file cannot sign for someone: malformed records are dropped by the shell
  const bad = JSON.parse(json); bad.shell.docinfo = { signoffs: [{ what: 'estimate', by: '', at: 'x' }, { what: 'bogus', by: 'x', at: new Date().toISOString() }] };
  await open(JSON.stringify(bad));
  const st4 = await page.evaluate(() => window.ccDocInfo.info.signoff('estimate'));
  ok(!st4.signed, 'a record with no name or a made-up kind is not a sign-off', st4);
  ok(problems.length === 0, 'no console errors', problems.slice(0, 4));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
