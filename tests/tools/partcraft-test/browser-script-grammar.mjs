#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-grammar.mjs — 0.14 MW.135 in /lab/partcraft: Parameters tab, Script, "Save the grammar…": two files arrive,
 * pcscript.gbnf starting with its comment lines and root, pcscript.schema.json in draft 2020-12, both the same bytes the
 * command line writes; the part is left as it was; then a script made from a schema answer (scriptFromJson) and held by
 * the grammar opens through Open script with its features; the help part is there; no console errors.
 *   node tools/partcraft-test/browser-script-grammar.mjs [--state file] [--out dir]      (PC_EXACT=0: the mesh kernel)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
import { compile } from './gbnf-match.mjs';
import { ANSWER } from './test-script-grammar.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, shot, OUT } = h;
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
  const G = await import(DEV + 'script-grammar.js');
  const settle = () => page.waitForTimeout(250);

  await page.click('#pc-tab-params'); await settle();
  const label = await page.textContent('[data-grammar-save]');
  const beside = await page.evaluate(() => document.querySelector('[data-grammar-save]').previousElementSibling?.matches('[data-script-save]'));
  ok(label === 'Save the grammar…' && beside, `the button "${label}" sits beside Save as script`);
  await page.locator('[data-grammar-save]').scrollIntoViewIfNeeded();
  const before = await pc(() => JSON.stringify(window.partcraft.part));

  const got = [];
  const onDl = (d) => got.push(d);
  page.on('download', onDl);
  await page.click('[data-grammar-save]');
  for (let i = 0; i < 40 && got.length < 2; i++) await page.waitForTimeout(200);
  page.off('download', onDl);
  ok(got.length === 2, `two files arrive: ${got.map((d) => d.suggestedFilename()).join(', ')}`);
  const files = {};
  for (const d of got) { const to = path.join(OUT, d.suggestedFilename()); await d.saveAs(to); files[d.suggestedFilename()] = fs.readFileSync(to, 'utf8'); }
  const gbnf = files['pcscript.gbnf'] || '';
  const lines = gbnf.split('\n');
  ok(lines[0].startsWith('# PartCraft script') && lines.find((l) => l && !l.startsWith('#'))?.startsWith('root ::= '), `pcscript.gbnf starts with the comment lines, then root (${lines.length} lines, ${gbnf.length} bytes)`);
  const schema = JSON.parse(files['pcscript.schema.json'] || '{}');
  ok(schema.$schema === 'https://json-schema.org/draft/2020-12/schema' && schema.$defs?.feature_extrude, 'pcscript.schema.json is a draft 2020-12 schema with the features');
  const cli = path.join(OUT, 'cli');
  execFileSync(process.execPath, [path.join(REPO, 'tools/partcraft-cli/partcraft.mjs'), 'grammar', '--out-dir', cli], { timeout: 60000 });
  ok(Object.keys(files).length === 2 && Object.entries(files).every(([n, text]) => fs.readFileSync(path.join(cli, n), 'utf8') === text), 'the command line writes the same two files, byte for byte');
  const status = await h.statusText();
  ok(status.includes('pcscript.gbnf') && status.includes('pcscript.schema.json'), 'the status line names both files: ' + status);
  ok(await pc(() => JSON.stringify(window.partcraft.part)) === before, 'saving the grammar changes nothing in the part');
  await shot('grammar-1-saved');

  const script = G.scriptFromJson(ANSWER);
  ok(compile(gbnf).match(script).ok, 'the downloaded grammar accepts a script made from a schema answer');
  const file = path.join(OUT, 'answer.pcscript');
  fs.writeFileSync(file, script);
  await page.setInputFiles('[data-script-file]', file); await built(); await settle();
  // an open part with changes may ask first
  for (const b of await page.$$('dialog[open] .pc-btn.is-primary')) await b.click();
  await built(); await settle();
  const names = await pc(() => window.partcraft.part.features.map((f) => f.name));
  ok(names.join() === 'Base outline,Plate,Centres,Bolt,Row', 'Open script opens it: ' + names.join(', '));
  await shot('grammar-2-opened');

  const help = await pc(async () => {
    const r = await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'no-store' });
    const x = await r.text();
    return x.includes('A grammar for language models') && x.includes('Save the grammar');
  });
  ok(help, 'the built help has the part "A grammar for language models"');
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (e) { await h.failed(e); }
  await h.finish();
}
