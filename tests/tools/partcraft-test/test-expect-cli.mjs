#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-expect-cli.mjs — MW.52 in the command line tool (tools/partcraft-cli/partcraft.mjs), spawned: `check` exits 1 and names a
 * failed expectation (also with --json), exits 0 on the passing part and as before on a part with none; `info` prints them; a
 * shelled box with 2 mm walls fails `wall >= 3` with the measured 2 (the exact kernel, when it loads); not measured is no failure.
 *   node tools/partcraft-test/test-expect-cli.mjs [--verbose]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLI = path.join(REPO, 'tools/partcraft-cli/partcraft.mjs');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-expect-'));
const cli = (...a) => { const r = spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8', cwd: TMP, timeout: 120000 }); let json = null; try { json = JSON.parse(r.stdout); } catch { /* text */ } return { code: r.status, out: r.stdout, err: r.stderr, json }; };
const BOX = fs.readFileSync(path.join(REPO, 'tools/partcraft-cli/examples/bracket.pcscript'), 'utf8');
const write = (name, text) => { const f = path.join(TMP, name); fs.writeFileSync(f, text); return f; };

const BOXSCRIPT = `pcscript 1
part "Box"
param width = 100
sketch Sketch1
  on top
  point p1 0, 0
  point p2 100, 0
  point p3 100, 40
  point p4 0, 40
  line l1 p1 p2
  line l2 p2 p3
  line l3 p3 p4
  line l4 p4 p1
  coincident p1 O
  horizontal l1
  horizontal l3
  vertical l2
  vertical l4
  distance l1 = width
  distance l2 40
extrude Extrude1
  sketch Sketch1
  depth 10
`;
try {
  console.log('\n== CLI: check and info (mesh kernel)');
  const plain = write('plain.pcscript', BOXSCRIPT);
  const pass1 = write('pass.pcscript', BOXSCRIPT + '\nexpect size x <= 120\nexpect volume between 39000, 41000\nexpect bodies = 1\n');
  const fail1 = write('fail.pcscript', BOXSCRIPT.replace('param width = 100', 'param width = 150') + '\nexpect size x <= 120\nexpect volume between 39000, 41000\nexpect bodies = 1\n');
  const nm = write('nm.pcscript', BOXSCRIPT + '\nexpect mass <= 50\n');
  const a = cli('check', plain, '--kernel', 'mesh'), b = cli('check', pass1, '--kernel', 'mesh'), c = cli('check', fail1, '--kernel', 'mesh');
  ok(a.code === b.code && !/expect/.test(b.out), `a part with passing expectations exits as the part without any (${a.code} / ${b.code}) and lists no expectation`);
  ok(c.code === 1 && /error\s+expect e1: Expected size x <= 120, it is 150/.test(c.out) && /expect e2: Expected volume between/.test(c.out) && !/expect e3/.test(c.out), 'check on the failing part exits 1 and names the two failed expectations');
  const cj = cli('check', fail1, '--kernel', 'mesh', '--json');
  ok(cj.code === 1 && cj.json && cj.json.ok === false && cj.json.findings.filter((f) => f.kind === 'expect' && f.level === 'error').length === 2, 'the same in --json: ok false, two expect errors');
  const n = cli('check', nm, '--kernel', 'mesh');
  ok(n.code === a.code && !/expect/.test(n.out), 'not measured (mass, no material) is not an error');
  const i1 = cli('info', c.code === 1 ? fail1 : fail1, '--kernel', 'mesh'), i2 = cli('info', pass1, '--kernel', 'mesh', '--json'), i3 = cli('info', nm, '--kernel', 'mesh');
  ok(/Expectations: 3/.test(i1.out) && /NOT MET\s+Expected size x <= 120, it is 150/.test(i1.out) && /met\s+volume between/.test(i1.out) === false, 'info prints the expectations with the failed ones marked');
  ok(i2.json && i2.json.expects.length === 3 && i2.json.expects.every((x) => x.ok === true), 'info --json: three expects, all ok');
  ok(/not measured\s+mass <= 50: not measured/.test(i3.out), 'info says "not measured" in words');
  const plainI = cli('info', plain, '--kernel', 'mesh');
  ok(!/Expectations/.test(plainI.out), 'a part with none prints no Expectations line');
  const toS = cli('to-script', pass1, '-o', path.join(TMP, 'out.pcscript'));
  ok(toS.code === 0 && (fs.readFileSync(path.join(TMP, 'out.pcscript'), 'utf8').match(/^expect /gm) || []).length === 3, 'to-script keeps the three expect lines');
  const bad = write('bad.pcscript', BOXSCRIPT + '\nexpect colour = red\n');
  const be = cli('check', bad);
  ok(be.code !== 0 && /:\d+:/.test(be.err + be.out) && /colour/.test(be.err + be.out), `expect colour = red: an error naming the line (${(be.err + be.out).trim().slice(0, 100)})`);

  console.log('\n== CLI: a shelled box, 2 mm walls (exact kernel)');
  const shell = write('shell.pcscript', BOXSCRIPT.replace('depth 10', 'depth 30') + `
shell Shell1
  faces json [{"name":"f2.end"}]
  t 2
expect wall >= 3
`);
  const s = cli('check', shell, '--json');
  const built = s.json && s.json.kernel === 'exact';
  if (!built) console.log('  (the exact kernel did not load here: ' + (s.json ? s.json.note : s.err) + ')');
  else {
    const hit = s.json.findings.find((f) => f.kind === 'expect');
    ok(s.code === 1 && hit && /Expected wall >= 3, it is 2/.test(hit.message), `wall >= 3 on 2 mm walls: ${hit ? hit.message : JSON.stringify(s.json.findings)}`);
  }
} finally { fs.rmSync(TMP, { recursive: true, force: true }); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
