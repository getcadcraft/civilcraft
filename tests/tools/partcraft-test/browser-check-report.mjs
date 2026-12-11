#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-check-report.mjs — 0.14 MW.527 on the page: `partcraft check --report` writes report.json and part.step for the example
 * bracket; the STEP file is opened in /lab/partcraft (Open › the file, as a body) and is the same part: the volume matches the
 * report's to 0.5 %, the size matches, no console errors. Shot: check-report-step.png.
 *   node tools/partcraft-test/browser-check-report.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { state, out } = cliArgs();
const TMP = path.join(out, 'check-report');
fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
const c = spawnSync(process.execPath, [path.join(REPO, 'tools/partcraft-cli/partcraft.mjs'), 'check', path.join(REPO, 'tools/partcraft-cli/examples/bracket.pcscript'), '--report', TMP], { encoding: 'utf8' });
const rep = JSON.parse(fs.readFileSync(path.join(TMP, 'report.json'), 'utf8'));
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));
try {
  console.log('\n== check --report: the STEP file it wrote opens as the same part');
  ok(c.status === 0 && rep.solid.closed && fs.existsSync(path.join(TMP, 'part.step')), 'the command exits 0 and wrote report.json and part.step (volume ' + rep.measures.volume.toFixed(3) + ')');
  await page.setInputFiles('[data-file]', path.join(TMP, 'part.step'));
  await page.waitForSelector('.pc-dialog');
  await page.waitForSelector('[data-step-facts]');
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  const s = await pc(() => { const p = window.partcraft, st = p.regen.stats; return { vol: st.volume, size: st.bbox.max.map((v, i) => v - st.bbox.min[i]).sort((a, b) => a - b), status: p.regen.results.get(p.part.features[0].id).status }; });
  const want = [...rep.measures.size].sort((a, b) => a - b);
  ok(s.status === 'ok' && rel(s.vol, rep.measures.volume, 5e-3), `opened as a body: ${s.vol.toFixed(2)} mm³ against the report's ${rep.measures.volume.toFixed(2)}`);
  ok(s.size.every((v, i) => rel(v, want[i], 1e-3)), `size ${s.size.map((v) => v.toFixed(2)).join(' × ')} against the report's ${want.join(' × ')}`);
  await page.screenshot({ path: path.join(out, 'check-report-step.png') });
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
