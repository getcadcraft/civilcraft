#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-component-reuse.mjs — 0.16 MW.934 in /lab/partcraft (extends browser-script-components.mjs): identical component
 * instances are built once. 200 uses with 3 input sets report 3 built and 197 reused; one instance's input builds one;
 * a changed definition line builds them again; reuse off gives the same solid; Clear cache.
 *   tools/gpu-remote/run.sh --session mw934 --lab -- tools/partcraft-test/browser-component-reuse.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietInit } from './browser-harness.mjs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const HOLES = Array.from({ length: 8 }, (_, i) => `  point p${i} ${(3 * Math.cos((i * Math.PI) / 4)).toFixed(4)}, ${(3 * Math.sin((i * Math.PI) / 4)).toFixed(4)}\n  circle q${i} p${i} 0.6\n`).join('');
const PEG = (factor = '') => `component Peg(height = 10 in 2..80)
sketch Ring
  on top
  point c 0, 0
  circle outer c 5
extrude Body
  sketch Ring
  depth = height${factor}
sketch Holes
  on top
${HOLES}extrude Drill
  sketch Holes
  op cut
  depth = 6
  reverse
end
`;
const many = (n, factor) => 'pcscript 1\n' + PEG(factor) + Array.from({ length: n }, (_, i) => `use Peg(height = ${[8, 12, 16][i % 3]}) at (${(i % 20) * 12}, 0, ${Math.floor(i / 20) * 12})`).join('\n') + '\n';

export async function run(h) {
  const { page, ok, pc, built, shot, OUT } = h;
  const settle = async () => { await page.waitForTimeout(200); await built(); await page.waitForTimeout(400); };
  const openText = async (name, text) => {
    const p = path.join(OUT, name);
    fs.writeFileSync(p, text);
    await page.click('#pc-tab-params');
    await page.setInputFiles('[data-script-file]', [p]);
    await page.waitForTimeout(800);
    for (const b of await page.$$('dialog[open] .pc-btn.is-primary')) await b.click();
    await settle();
  };
  const state = () => pc(() => {
    const r = window.partcraft.regen;
    return { made: r.components, volume: r.stats.volume, faces: r.stats.faces, edges: r.stats.edges, bodies: r.stats.bodies, bad: [...r.results.values()].filter((x) => x.status !== 'ok').length };
  });
  const said = (m) => `${m.built} built, ${m.reused} reused, ${m.stepwise} step by step`;
  /** A full rebuild with an empty cache (Clear cache), in ms as the page sees it. */
  const timedClear = async () => {
    const t0 = Date.now();
    await page.click('[data-comp-clear]');
    await page.waitForTimeout(20);
    await built();
    return Date.now() - t0;
  };
  const pick = async (id) => {
    await page.click('#pc-tab-history').catch(() => {});
    await page.click(`.pc-node.pc-folder[data-folder="${id}"]`);
    await page.waitForTimeout(400);
    await page.evaluate(() => document.getElementById('pc-tab-props').click());
    await page.waitForTimeout(300);
    if (!(await page.isVisible('[data-comp-clear]'))) {
      console.log('    hidden: ' + await page.evaluate(() => { const out = []; for (let e = document.querySelector('[data-comp-clear]'); e; e = e.parentElement) if (e.hidden || getComputedStyle(e).display === 'none' || getComputedStyle(e).visibility === 'hidden') out.push(e.id || e.className); return out.join(' < '); }));
    }
  };

  // ---- 3 instances alone, for the time
  await openText('three.pcscript', many(3));
  await pick('d1');
  const t3 = [await timedClear(), await timedClear()];

  // ---- 1: 200 uses of one component, 3 input sets
  await openText('many.pcscript', many(200));
  let s = await state();
  ok(!s.bad, 'every step of the 200 instances builds');
  ok(s.made?.built === 3 && s.made.reused === 197, 'first build: ' + said(s.made));
  const status1 = await h.statusText();
  ok(/3 built, 197 reused/.test(status1), 'the status line says it: ' + status1);
  await shot('reuse-1-first');
  await pick('d101');
  ok(/3 built, 197 reused/.test(await page.textContent('[data-comp-report]')), 'Properties of an instance shows the rebuild report and the controls');
  const t200 = [await timedClear(), await timedClear()];
  s = await state();
  ok(s.made.built === 3 && s.made.reused === 197, 'after Clear cache: ' + said(s.made));
  await shot('reuse-2-properties');

  // ---- 3: the same solid with reuse off
  const t0 = Date.now();
  await page.click('[data-comp-reuse]');
  await page.waitForTimeout(20);
  await built();
  const offMs = Date.now() - t0;
  await page.waitForTimeout(300);
  const off = await state();
  ok(off.made.on === false && off.made.reused === 0 && off.made.stepwise === 200, 'reuse off: ' + said(off.made));
  ok(h.nearRel(off.volume, s.volume, 1e-6) && off.faces === s.faces && off.edges === s.edges && off.bodies === s.bodies, `same solid: volume ${s.volume.toFixed(3)} / ${off.volume.toFixed(3)}, faces ${s.faces} / ${off.faces}, bodies ${s.bodies} / ${off.bodies}`);
  ok(/reuse is off/.test(await h.statusText()), 'the status line says reuse is off');
  await shot('reuse-3-off');
  await page.click('[data-comp-reuse]');
  await settle();
  const on = await state();
  ok(on.made.built === 3, 'on again: ' + said(on.made));

  // ---- 2: one instance's input builds one
  await pick('d101');
  await page.fill('[data-comp-input="height"]', '30');
  await page.press('[data-comp-input="height"]', 'Tab');
  await settle();
  s = await state();
  ok(s.made.built === 1 && s.made.reused === 199, 'one instance to height 30: ' + said(s.made));
  await shot('reuse-4-one');
  // ---- 2: a definition line changed builds them again
  await openText('changed.pcscript', many(200, ' * 1.5'));
  s = await state();
  ok(!s.bad && s.made.built === 3 && s.made.reused === 197, 'one definition line changed: ' + said(s.made));

  console.log(`  time, rebuild with an empty cache: 3 instances ${t3.join(' / ')} ms; 200 instances ${t200.join(' / ')} ms; 200 with reuse off ${offMs} ms`);
  ok(t200[1] < offMs, '200 with reuse rebuild faster than with reuse off');
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/partcraft-component-reuse');
  fs.mkdirSync(OUT, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await quietInit(ctx);
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const h = {
    page, ok, problems, OUT, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    nearRel: (a, b, rel) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)),
    shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); }, statusText: () => page.textContent('[data-status]'),
  };
  try {
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await h.built();
    console.log('machine: ' + await machine(page));
    await run(h);
  } catch (e) {
    ok(false, e.stack || String(e));
    if (problems.length) console.log('    ' + problems.join('\n    '));
    await h.shot('zz-failure').catch(() => {});
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
