#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-new.mjs — MW.1414: the packed tarball installed in a scratch folder on the test machine, `cadcraft serve` started from it,
 * a part made from nothing over HTTP (part_new, sketch_add, feature_add, part_save), a second one from its part script, the refusals;
 * then the saved file opened in the real /lab PartCraft and the help sentence read there.
 * Pack first (pack.mjs --out tmp/mw1414/pkg, npm pack into tmp/mw1414):
 *   tools/gpu-remote/run.sh --session mw1414 --lab --with tmp/mw1414 -- tools/mcp/test/browser-part-new.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../../gpu-remote/browser.mjs';

const SHOTS = 'tmp/mw1414-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 600) + ')' : '')); } };

const tgz = fs.readdirSync('tmp/mw1414').find((f) => f.endsWith('.tgz'));
const PROJ = fs.mkdtempSync(path.join(os.tmpdir(), 'mw1414-'));
const DATA = path.join(PROJ, 'data');
fs.mkdirSync(DATA);
fs.writeFileSync(path.join(PROJ, 'package.json'), '{ "name": "scratch", "private": true }\n');
fs.copyFileSync(path.join('tmp/mw1414', tgz), path.join(PROJ, tgz));
const inst = spawnSync('npm install ./' + tgz + ' --omit=optional --offline --no-audit --no-fund', { cwd: PROJ, shell: true, encoding: 'utf8', timeout: 120000 });
ok(inst.status === 0, 'the tarball installs in a scratch folder', inst.stderr);
const CLI = path.join(PROJ, 'node_modules/@getcadcraft/mcp/cli/cadcraft.mjs');

const p = spawn(process.execPath, [CLI, 'serve', '--port', '0', '--json', '--print-token', '--root', DATA, '--allow', 'read,edit,save'], { env: { ...process.env, CADCRAFT_SERVE_TOKEN: '' } });
let saved = null;
try {
  const srv = await new Promise((resolve, reject) => {
    let text = '', err = '';
    const t = setTimeout(() => reject(new Error('serve did not start: ' + err)), 60000);
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', (d) => { text += d; if (text.includes('\n')) { clearTimeout(t); resolve(JSON.parse(text)); } });
  });
  const auth = { Authorization: 'Bearer ' + srv.token, 'Content-Type': 'application/json' };
  const call = async (tool, args, headers = auth) => { const r = await fetch(srv.url + '/call', { method: 'POST', headers, body: JSON.stringify({ tool, arguments: args }) }); const b = await r.json().catch(() => ({})); return { status: r.status, ...b, text: b.error?.message || '' }; };
  const tools = (await (await fetch(srv.url + '/tools', { headers: auth })).json()).tools.map((t) => t.name);
  ok(tools.includes('part_new'), 'GET /tools lists part_new (node ' + process.version + ' on ' + process.platform + ')', tools.length);
  const api = await (await fetch(srv.url + '/openapi.json', { headers: auth })).json();
  ok(!!api.paths['/tools/part_new'], 'GET /openapi.json has part_new');
  const bare = await call('part_new', {}, { 'Content-Type': 'application/json' });
  ok(bare.status === 401, 'POST /call part_new without a token: 401', bare.status);
  const a = await call('part_new', { name: 'Plate' });
  ok(a.status === 200 && a.result.doc && a.result.features === 0 && a.result.solid === null, 'part_new with a token: a handle and an empty part', a);
  const doc = a.result.doc;
  await call('sketch_add', { doc, plane: 'front', entities: [{ type: 'rect', corner: [0, 0], width: 40, height: 20 }] });
  await call('feature_add', { doc, kind: 'extrude', inputs: { sketch: 'Sketch1', depth: 10 } });
  const d = await call('part_describe', { doc });
  ok(d.result.features === 2 && Math.abs(d.result.solid.volume - 8000) < 1e-6, 'sketch_add + feature_add: 2 features, 8000 mm3', d);
  const no = await call('part_save', { doc });
  ok(no.status !== 200 && /no file yet/.test(no.text), 'part_save without a path is refused: ' + no.text, no);
  const sv = await call('part_save', { doc, path: 'plate.partcraft.json' });
  const again = await call('part_save', { doc });
  ok(sv.status === 200 && again.status === 200 && again.result.path === sv.result.path, 'part_save with a path, then without one', [sv, again]);
  saved = fs.readFileSync(path.join(DATA, 'plate.partcraft.json'), 'utf8');
  const back = await call('part_open', { path: 'plate.partcraft.json' });
  ok(back.result.features === 2 && Math.abs(back.result.solid.volume - 8000) < 1e-6, 'part_open reads it back', back);
  const APPDIR = path.join(PROJ, 'node_modules/@getcadcraft/mcp/cli/apps/partcraft');   // the installed package's own script writer
  const dev = pathToFileURL(APPDIR + path.sep).href;
  const I = await import(dev + 'i18n.js'); I.init({ strings: JSON.parse(fs.readFileSync(path.join(APPDIR, 'lang/en.json'), 'utf8')) });
  const SC = await import(dev + 'script.js'), PJ = await import(dev + 'part.js');
  const script = SC.partToScript(PJ.readPart(JSON.parse(saved))).text;
  const s = await call('part_new', { script });
  ok(s.status === 200 && s.result.features === 2 && Math.abs(s.result.solid.volume - 8000) < 1e-6, 'part_new { script }: the same features and volume', s);
  const bad = await call('part_new', { script: 'part Wrong\n\nbogus thing\n' });
  const none = await call('doc_close', { doc: 'd' + (Number(s.result.doc.slice(1)) + 1) });
  ok(bad.status !== 200 && /line 3:/.test(bad.text) && none.status !== 200 && /No open file/.test(none.text), 'a mistake on line 3 is refused naming it; nothing to close: ' + bad.text.slice(0, 90), [bad, none]);
  const file = await call('part_new', { script: 'part File\n\nimport Block\n  step-file "block.step"\n' });
  ok(file.status !== 200 && /block\.step/.test(file.text), 'a script that asks for a file is refused: ' + file.text, file);
} catch (e) { ok(false, 'serve run', e.stack || e.message); }
p.kill();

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
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.partcraft, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.ready);
  await dismiss();
  await page.evaluate((txt) => window.partcraft.openText(txt, 'plate.partcraft.json'), saved);
  await page.waitForFunction(() => window.partcraft.part.features.length === 2 && !!window.partcraft.regen?.mesh, null, { timeout: 30000 });
  const got = await page.evaluate(() => ({ name: window.partcraft.part.name, volume: window.partcraft.regen.stats?.volume, names: window.partcraft.part.features.map((f) => f.name) }));
  ok(got.name === 'Plate' && Math.abs(got.volume - 8000) < 1e-6 && got.names.join() === 'Sketch1,Extrude1', '/lab/partcraft opens the saved part: ' + JSON.stringify(got), got);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SHOTS, 'opened.png') });
  await page.waitForFunction(() => window.cadcraftHelp, null, { timeout: 60000 });
  await page.evaluate(() => window.cadcraftHelp.open('use-with-ai-assistants'));
  const h = page.locator('p', { hasText: 'a part can also be started there from nothing' }).first();
  await h.waitFor({ timeout: 30000 });
  await h.scrollIntoViewIfNeeded();
  ok(await h.isVisible(), 'the help topic shows the part_new paragraph');
  await page.screenshot({ path: path.join(SHOTS, 'help.png') });
} catch (e) { ok(false, 'browser run', e.message); await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {}); }
ok(!problems.length, 'no console or page errors', problems.slice(0, 5));
await browser.close();
try { fs.rmSync(PROJ, { recursive: true, force: true }); } catch { /* Windows may still hold it */ }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
