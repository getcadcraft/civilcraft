#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-serve.mjs — MW.937: the packed tarball installed in a scratch folder on the test machine, `cadcraft serve` started from it
 * and used with curl; then the model saved over HTTP opened in the real /lab BimCraft and the help section read in /lab/cadcraft.
 * Pack first (pack.mjs, npm pack into tmp/mw937):
 *   tools/gpu-remote/run.sh --session mw937 --lab --with tmp/mw937 -- tools/mcp/test/browser-serve.mjs
 */
// gpu-with: tools/bimcraft-test public_html/assets/apps/bimcraft/dev/samples fixtures/dwg/base-plan.dxf
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { launch, labCookie, BASE } from '../../gpu-remote/browser.mjs';

const SHOTS = 'tmp/mw937-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };

const tgz = fs.readdirSync('tmp/mw937').find((f) => f.endsWith('.tgz'));
const PROJ = fs.mkdtempSync(path.join(os.tmpdir(), 'mw937-'));
const DATA = path.join(PROJ, 'data');
fs.mkdirSync(DATA);
fs.writeFileSync(path.join(PROJ, 'package.json'), '{ "name": "scratch", "private": true }\n');
fs.copyFileSync(path.join('tmp/mw937', tgz), path.join(PROJ, tgz));
const inst = spawnSync('npm install ./' + tgz + ' --omit=optional --offline --no-audit --no-fund', { cwd: PROJ, shell: true, encoding: 'utf8', timeout: 120000 });
ok(inst.status === 0, 'the tarball installs in a scratch folder', inst.stderr);
fs.copyFileSync('public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc', path.join(PROJ, 'house.ifc'));
fs.copyFileSync('fixtures/dwg/base-plan.dxf', path.join(DATA, 'plan.dxf'));
const CLI = path.join(PROJ, 'node_modules/@getcadcraft/mcp/cli/cadcraft.mjs');

const start = (extra) => new Promise((resolve, reject) => {
  const p = spawn(process.execPath, [CLI, 'serve', '--port', '0', '--print-token', '--root', DATA, ...extra], { env: { ...process.env, CADCRAFT_SERVE_TOKEN: '' } });
  let text = '', err = '';
  const t = setTimeout(() => { p.kill(); reject(new Error('serve did not start: ' + text + err)); }, 60000);
  p.stderr.on('data', (d) => { err += d; });
  p.stdout.on('data', (d) => { text += d; const u = /Listening on (\S+)/.exec(text), k = /Token: (\S+)/.exec(text); if (u && k && /Stop with/.test(text)) { clearTimeout(t); console.log(text.replace(k[1], '<token>').trimEnd()); resolve({ p, url: u[1], token: k[1] }); } });
});
/** curl, as a person would type it; → { status, body }. */
const curl = (srv, args, { token = srv.token } = {}) => {
  const r = spawnSync('curl', ['-s', '-w', '\n%{http_code}', ...(token ? ['-H', 'Authorization: Bearer ' + token] : []), ...args.map((a) => (a.startsWith('/') ? srv.url + a : a))], { cwd: PROJ, encoding: 'utf8', timeout: 90000, maxBuffer: 16 * 1048576 });
  const at = r.stdout.lastIndexOf('\n'), text = r.stdout.slice(0, at);
  let body = text; try { body = JSON.parse(text); } catch { /* a file */ }
  return { status: +r.stdout.slice(at + 1), body };
};
const post = (srv, route, body) => curl(srv, ['-H', 'Content-Type: application/json', '-d', JSON.stringify(body), route]);

const servers = [];
let saved = null;
try {
  const a = await start([]); servers.push(a);
  const health = curl(a, ['/health']);
  ok(health.status === 200 && health.body.ok, 'curl /health (node ' + process.version + ' on ' + process.platform + ')', health);
  const tools = curl(a, ['/tools']);
  ok(tools.status === 200 && tools.body.tools.length > 20, 'curl /tools: ' + (tools.body.tools || []).length + ' tools', tools.status);
  const up = curl(a, ['--data-binary', '@house.ifc', '/files?name=house.ifc']);
  ok(up.status === 200 && up.body.size === fs.statSync(path.join(PROJ, 'house.ifc')).size, 'curl uploads the sample IFC', up);
  const open = post(a, '/call', { tool: 'ifc_open', arguments: { path: up.body.path } });
  const walls = post(a, '/call', { tool: 'ifc_query', arguments: { doc: open.body.result.doc, class: 'IfcWall' } });
  ok(walls.status === 200 && walls.body.result.total === 13, 'a query tool answers: 13 walls', walls.status);
  const conv = post(a, '/convert', { input: 'plan.dxf', to: 'pdf' });
  ok(conv.status === 200, 'convert a DXF to PDF', conv);
  curl(a, ['-o', 'plan.pdf', '/files/' + conv.body.file.id]);
  const pdf = fs.existsSync(path.join(PROJ, 'plan.pdf')) ? fs.readFileSync(path.join(PROJ, 'plan.pdf')) : Buffer.alloc(0);
  ok(pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length === conv.body.file.size, 'the PDF downloads (' + pdf.length + ' bytes)');
  ok(curl(a, ['/health'], { token: '' }).status === 401 && curl(a, ['/tools'], { token: 'wrong-wrong-wrong-wrong' }).status === 401, 'no token and a wrong token: 401');
  const outside = post(a, '/convert', { input: path.join(PROJ, 'house.ifc'), to: 'pdf' });
  const outside2 = post(a, '/call', { tool: 'ifc_open', arguments: { path: '../house.ifc' } });
  ok(outside.status === 403 && outside2.status === 403 && outside2.body.error.code === 'outside_folders', 'a path outside the root is refused', [outside, outside2]);
  const api = curl(a, ['/openapi.json']);
  ok(api.status === 200 && api.body.openapi === '3.1.0', 'curl /openapi.json');

  const b = await start(['--allow', 'read,edit,save']); servers.push(b);
  const o = post(b, '/call', { tool: 'ifc_open', arguments: { path: (curl(b, ['--data-binary', '@house.ifc', '/files?name=house.ifc'])).body.path } });
  const w = post(b, '/call', { tool: 'ifc_query', arguments: { doc: o.body.result.doc, class: 'IfcWall' } });
  const set = post(b, '/call', { tool: 'element_set', arguments: { doc: o.body.result.doc, guid: w.body.result.elements[0].guid, attribute: 'Name', value: 'Garden wall' } });
  const save = post(b, '/call', { tool: 'ifc_save', arguments: { doc: o.body.result.doc, path: 'out.ifc' } });
  const share = post(b, '/share', { path: 'out.ifc' });
  ok(set.status === 200 && save.status === 200 && share.status === 200, 'with --allow read,edit,save: rename a wall, save, share', [set.status, save, share]);
  curl(b, ['-o', 'downloaded.ifc', '/files/' + share.body.id]);
  saved = path.join(PROJ, 'downloaded.ifc');
  ok(/'Garden wall'/.test(fs.readFileSync(saved, 'utf8')), 'the downloaded model holds the new name');
} catch (e) { ok(false, 'serve run', e.message); }
for (const s of servers) s.p.kill();

const has = (cmd) => spawnSync(cmd, { shell: true, encoding: 'utf8', timeout: 30000 });
const where = ['docker --version', 'podman --version', 'wsl -e sh -lc "docker --version || podman --version"'].map((c) => [c, has(c)]).filter(([, r]) => r.status === 0);
console.log('  container tool: ' + (where.length ? where.map(([c, r]) => c + ' -> ' + r.stdout.trim()).join('; ') : 'image not built: no container tool here'));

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
  await page.setInputFiles('[data-file]', saved);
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
  const h = page.locator('h3', { hasText: 'Call the tools over HTTP' });
  await h.waitFor({ timeout: 30000 });
  await h.scrollIntoViewIfNeeded();
  ok(await h.isVisible(), '/lab/cadcraft Help shows the HTTP section');
  await page.screenshot({ path: path.join(SHOTS, 'help.png') });
} catch (e) { ok(false, 'browser run', e.message); await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {}); }
ok(!problems.length, 'no console or page errors', problems.slice(0, 5));
await browser.close();
fs.rmSync(PROJ, { recursive: true, force: true });
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
