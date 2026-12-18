#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-chain.mjs — 0.16 MW.935 in /lab/partcraft: a one-line chain opened from a .pcscript file. The history holds four
 * steps, the part is a hollow rounded box with a hole, the shell thickness is changed by mouse in Properties, the part written as
 * a chain rebuilds the same volume, a misspelled step is named with its place; no console errors.
 *   tools/gpu-remote/run.sh --session mw935 --lab -- tools/partcraft-test/browser-script-chain.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietInit } from './browser-harness.mjs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const LINE = 'box 40 30 10 | round 2 | shell 1.5 | cut (cylinder 5 20 | move 10 0 0)';

export async function run(h) {
  const { page, ok, pc, built, shot, OUT } = h;
  const settle = async () => { await built(); await page.waitForTimeout(400); };
  const open = async (name, text) => {
    const p = path.join(OUT, name); fs.writeFileSync(p, text);
    await page.click('#pc-tab-params');
    await page.setInputFiles('[data-script-file]', [p]);
    await page.waitForTimeout(700);
  };
  // some layouts have a Top button under the view, some a Properties tab beside Parameters: use what this one shows
  const press = async (loc) => { if (await loc.count()) { await loc.last().click(); await page.waitForTimeout(700); } };
  const top = () => press(page.locator('button:visible', { hasText: /^Top$/ }));
  const state = () => pc(() => {
    const { part, regen } = window.partcraft;
    return { types: part.features.map((f) => f.type), names: part.features.map((f) => f.name), t: part.features.find((f) => f.type === 'shell')?.t,
      volume: regen.stats?.volume, bad: [...regen.results.values()].filter((r) => r.status !== 'ok').map((r) => r.message || r.status) };
  });

  await open('line.pcscript', LINE + '\n');
  await settle();
  const s = await state();
  ok(s.types.join() === 'shape,fillet,shell,shape' && !s.bad.length, 'the line builds four steps: ' + s.names.join(', ') + ' ' + s.bad.join('; '));
  ok(s.volume > 2500 && s.volume < 4000, 'a hollow rounded box with a hole, ' + s.volume?.toFixed(1) + ' mm³');
  await page.click('#pc-tab-history').catch(() => {});
  await page.waitForTimeout(300);
  const rows = await page.locator('.pc-node:visible').allInnerTexts();
  ok(['Shape1', 'Fillet1', 'Shell1', 'Shape2'].every((n) => rows.some((r) => r.includes(n))), 'the history shows the four steps: ' + rows.map((r) => r.replace(/\s+/g, ' ')).join(' | '));
  await shot('chain-1-built');
  await top();
  await shot('chain-1b-top');

  // the shell thickness, by mouse: click the step, click into its box, type the number, click elsewhere
  await page.locator('.pc-node:visible', { hasText: 'Shell1' }).first().click();
  await page.waitForTimeout(300);
  await press(page.locator('[role=tab]:visible', { hasText: /^Properties$/ }));
  const inputs = await page.locator('input:visible').evaluateAll((xs) => xs.map((x) => ({ value: x.value, data: Object.keys(x.dataset).join(), label: x.getAttribute('aria-label') || '' })));
  console.log('    boxes: ' + JSON.stringify(inputs));
  const at = inputs.findIndex((x) => x.value === '1.5');
  ok(at >= 0, 'Properties has the thickness box, 1.5');
  await page.locator('input:visible').nth(at).click({ clickCount: 3 });
  await page.keyboard.type('3');
  await page.mouse.click(700, 870);
  await settle();
  const s2 = await state();
  ok(s2.t === 3 && !s2.bad.length && s2.volume > s.volume * 1.4, 'thickness 3: the walls are thicker, ' + s2.volume?.toFixed(1) + ' mm³ ' + s2.bad.join('; '));
  await shot('chain-2-thickness');

  // as a chain (the button), and back
  await page.click('#pc-tab-params');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-chain]')]);
  const to = path.join(OUT, 'saved.pcscript'); await dl.saveAs(to);
  const made = fs.readFileSync(to, 'utf8');
  ok(made.trim().split('\n').pop() === 'box 40 30 10 | round 2 | shell 3 open top | cut (cylinder 5 20 | move 10 0 0)', 'written as one line: ' + JSON.stringify(made));
  await open('back.pcscript', made);
  await settle();
  const s3 = await state();
  ok(Math.abs(s3.volume - s2.volume) < 1e-6 * s2.volume, 'that line rebuilds the same volume, ' + s3.volume?.toFixed(3) + ' and ' + s2.volume?.toFixed(3));

  // a misspelled step
  await open('wrong.pcscript', 'box 40 30 10 | round 2 | shel 1.5\n');
  const said = (await page.locator('dialog[open]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(/Step 3, column 26/.test(said) && /"shel"/.test(said) && /"shell"/.test(said), 'a misspelled step is named with its place: ' + said);
  await shot('chain-3-misspelled');
  for (const b of await page.$$('dialog[open] .pc-btn')) await b.click();
  ok((await state()).types.length === 4, 'and the open part is left as it was');
  // a prism from points, a hole, and a cutter repeated around the up axis
  await open('more.pcscript', 'prism -30,-20 30,-20 30,20 -30,20 10 | hole 6 | cut (cylinder 4 20 | move 18 0 0 | ring 4)\n');
  await settle();
  const m = await state();
  ok(m.types.join() === 'sketch,extrude,sketch,hole,shape,cpattern' && !m.bad.length, 'prism, hole and a ring build: ' + m.names.join(', ') + ' ' + m.bad.join('; '));
  await top();
  await shot('chain-4-prism');
  await page.click('#pc-tab-params');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-chain]')]);
  const to2 = path.join(OUT, 'more-back.pcscript'); await dl2.saveAs(to2);
  const back = fs.readFileSync(to2, 'utf8').trim();
  ok(back === 'prism -30,-20 30,-20 30,20 -30,20 10 | hole 6 | cut (cylinder 4 20 | move 18 0 0) | ring 4', 'Save as one line writes it back: ' + back);
  await open('full.pcscript', 'pcscript 1\nsketch S\n  on top\n  point c 0, 0\n  circle k c 5\nextrude E\n  sketch S\n');
  await settle();
  await page.click('#pc-tab-params');
  await page.click('[data-script-chain]'); await page.waitForTimeout(400);
  const why = (await page.textContent('[data-status]').catch(() => '')) || '';
  ok(/starts with an added shape/.test(why), 'a part a chain cannot say: told why: ' + why);
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/partcraft-chain');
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
  const h = { page, ok, problems, OUT, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); } };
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
