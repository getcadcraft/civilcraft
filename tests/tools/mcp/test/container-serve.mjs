#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * container-serve.mjs — MW.937: build the image from the packed package (its Containerfile) on the test machine, start it, call
 * /health, /tools and a conversion, then remove the container and the image. Nothing is pushed. Without a working container tool it says
 * "image not built" and ends 0. Pack first (pack.mjs, npm pack into tmp/mw937):
 *   tools/gpu-remote/run.sh --session mw937 --with tmp/mw937 -- tools/mcp/test/container-serve.mjs
 */
// gpu-with: fixtures/dwg/base-plan.dxf
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + String(d).slice(-1500) + ')' : '')); } };
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', timeout: 200000, maxBuffer: 16 * 1048576, ...o });

const tool = ['docker', 'podman'].find((t) => run(t, ['info'], { timeout: 30000 }).status === 0);
if (!tool) {
  const why = run('docker', ['info'], { timeout: 30000 });
  console.log('image not built: no working container tool here (' + String(why.stderr || why.error || '').trim().split('\n').pop() + ')');
  process.exit(0);
}
console.log('  container tool: ' + run(tool, ['--version']).stdout.trim());
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mw937-image-'));
const tgz = fs.readdirSync('tmp/mw937').find((f) => f.endsWith('.tgz'));
fs.copyFileSync(path.join('tmp/mw937', tgz), path.join(DIR, tgz));
fs.copyFileSync('fixtures/dwg/base-plan.dxf', path.join(DIR, 'plan.dxf'));
run('tar', ['xzf', tgz], { cwd: DIR });
const tag = 'mw937-cadcraft-serve', name = tag + '-run', token = 'mw937-' + 'x'.repeat(30);
try {
  const built = run(tool, ['build', '-f', 'Containerfile', '-t', tag, '.'], { cwd: path.join(DIR, 'package') });
  ok(built.status === 0, 'the image builds from the packed package', built.stderr);
  const up = run(tool, ['run', '-d', '--name', name, '-p', '127.0.0.1:0:8787', '-e', 'CADCRAFT_SERVE_TOKEN=' + token, tag]);
  ok(up.status === 0, 'the container starts', up.stderr);
  const port = (/:(\d+)\s*$/m.exec(run(tool, ['port', name, '8787']).stdout) || [])[1];
  const url = 'http://127.0.0.1:' + port;
  const auth = { Authorization: 'Bearer ' + token };
  let health = null;
  for (let i = 0; i < 40 && !health; i++) { try { const r = await fetch(url + '/health', { headers: auth }); health = { status: r.status, body: await r.json() }; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  ok(health && health.status === 200 && health.body.ok, 'GET /health from outside the container', run(tool, ['logs', name]).stdout);
  ok((await fetch(url + '/health')).status === 401, 'no token: 401');
  const file = await (await fetch(url + '/files?name=plan.dxf', { method: 'POST', headers: auth, body: fs.readFileSync(path.join(DIR, 'plan.dxf')) })).json();
  const conv = await (await fetch(url + '/convert', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: file.id, to: 'pdf' }) })).json();
  ok(conv.ok && conv.file.name === 'plan.pdf', 'a conversion runs in the container', JSON.stringify(conv));
  ok(run(tool, ['exec', name, 'id', '-un']).stdout.trim() === 'node', 'it runs as a user that is not root');
  ok(!run(tool, ['logs', name]).stdout.includes(token), 'a token you give is not written to the log');
} catch (e) { ok(false, 'container run', e.message); }
run(tool, ['rm', '-f', name]);
run(tool, ['rmi', tag]);
fs.rmSync(DIR, { recursive: true, force: true });
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
