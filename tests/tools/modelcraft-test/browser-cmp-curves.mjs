#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cmp-curves.mjs — DC.131 (0.12 comparison build, lane curves): the Tween tool in ModelCraft's Surfaces panel, in the real
 * /lab page. Two curves are made from typed points (the Curves group), Tween curves is pressed, two curves are picked, the number
 * of curves in between and the match are set, the tool is run and the result is read back from the patch set: new curves at equal
 * steps, exact at the ends of the blend, by length and with Refit, the result line, the panel's undo, and a second run on the same pair.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/modelcraft-test/browser-cmp-curves.mjs [--shots dir]
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = flag('--shots', null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', locale: 'en-US' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* private window */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebGL|GPU stall|GL_|429|Too Many/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
const items = () => page.evaluate(() => window.modelcraft.surfaces.session.doc.items.filter((i) => i.kind === 'curve').map((i) => ({ id: i.id, name: i.name, deg: i.curve.deg, cvs: i.curve.cvs.length })));
const point = (id, u) => page.evaluate(([id, u]) => { const s = window.modelcraft.surfaces.session, N = s.N, it = s.doc.items.find((i) => i.id === id); const [a, b] = N.curve.domain(it.curve); return N.curve.point(it.curve, a + (b - a) * u); }, [id, u]);
const said = () => page.evaluate(() => document.body.innerText);
const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
const curve = async (pts) => {
  await page.click('[data-nurbs-start="curve.points"]');
  await page.fill('[data-nurbs-points]', pts);
  await page.dispatchEvent('[data-nurbs-points]', 'change');
  await page.click('[data-nurbs-run]');
  await wait(200);
};

try {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
  await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
  await page.click('[data-nurbs-open]');
  await page.waitForSelector('[data-nurbs-panel]');
  console.log('== DC.131: Tween curves in the Surfaces panel');
  const btn = await page.$('[data-nurbs-group="nurbs.ui.g.curves"] [data-nurbs-start="curve.tween"]');
  ok(!!btn, 'the Curves group has a Tween curves button');
  ok(btn && /Tween curves/.test(await btn.textContent()), 'it is named Tween curves', btn && await btn.textContent());

  await curve('0, 0, 0\n20, 10, 0\n40, -5, 0\n60, 5, 0');
  await curve('0, 40, 0\n20, 50, 5\n40, 35, 0\n60, 45, 0');
  const two = await items();
  ok(two.length === 2, 'two curves from typed points', JSON.stringify(two));
  const [A, B] = two.map((c) => c.id);

  await page.click('[data-nurbs-start="curve.tween"]');
  ok((await page.getAttribute('[data-nurbs-need]', 'data-nurbs-need')) === 'curve', 'Tween asks for curves');
  const fields = await page.$$eval('[data-nurbs-opt]', (e) => e.map((x) => x.dataset.nurbsOpt));
  ok(['copies', 'match', 'refit', 'tol'].every((f) => fields.includes(f)), 'the options: how many, match, refit, tolerance', fields.join());
  const labels = await page.$$eval('.nui-field label', (l) => l.map((x) => x.textContent));
  ok(labels.some((l) => /Curves in between/.test(l)) && labels.some((l) => /Match points by/.test(l)) && labels.some((l) => /Refit/.test(l)), 'with plain labels', labels.join(' | '));
  await page.click(`[data-nurbs-pick="${A}"]`); await page.click(`[data-nurbs-pick="${B}"]`);
  ok((await page.getAttribute('[data-nurbs-need]', 'data-nurbs-need')) === 'ready', 'two curves picked: ready');
  await opt('copies', '3');
  await page.click('[data-nurbs-run]');
  await wait(400);
  const five = await items();
  ok(five.length === 5, 'three curves in between, the two picked stay (5 curves)', String(five.length));
  const mids = five.slice(2);
  // by parameter the in-between curve k is (1 − t) A + t B at every parameter: the points at u = 0.37
  const pa = await point(A, 0.37), pb = await point(B, 0.37);
  let worst = 0;
  for (let k = 0; k < 3; k++) { const t = (k + 1) / 4, p = await point(mids[k].id, 0.37); worst = Math.max(worst, Math.hypot(p[0] - ((1 - t) * pa[0] + t * pb[0]), p[1] - ((1 - t) * pa[1] + t * pb[1]), p[2] - ((1 - t) * pa[2] + t * pb[2]))); }
  ok(worst < 1e-6, 'by parameter: each is the exact blend of the two at equal steps (worst ' + worst.toExponential(1) + ' mm)');
  ok(/Tween made 3 curves in between, matched by parameter/.test(await said()), 'the result line says how many and how');
  await shot('tween-param');
  await page.evaluate(() => window.modelcraft.surfaces.session.undo());
  await wait(200);
  ok((await items()).length === 2, 'the panel\'s undo takes the three away in one step');

  // by length, with a tolerance
  await page.click('[data-nurbs-start="curve.tween"]');
  await page.click(`[data-nurbs-pick="${A}"]`); await page.click(`[data-nurbs-pick="${B}"]`);
  await opt('copies', '2');
  await page.selectOption('[data-nurbs-opt="match"]', 'length');
  await opt('tol', '0.005');
  await page.click('[data-nurbs-run]');
  await wait(800);
  const four = await items();
  ok(four.length === 4, 'by length: two curves in between', String(four.length));
  ok(/matched by arc length/.test(await said()) && /Largest fitting error/.test(await said()), 'the line says arc length and the largest fitting error', (await said()).split('\n').filter((l) => /Tween/.test(l)).join('|'));
  // the ends of an in-between curve are the blend of the ends
  const e0 = await point(four[2].id, 0), e1 = await point(four[2].id, 1), a0 = await point(A, 0), b0 = await point(B, 0), a1 = await point(A, 1), b1 = await point(B, 1);
  const t = 1 / 3;
  ok(Math.hypot(e0[0] - ((1 - t) * a0[0] + t * b0[0]), e0[1] - ((1 - t) * a0[1] + t * b0[1])) < 1e-6 && Math.hypot(e1[0] - ((1 - t) * a1[0] + t * b1[0]), e1[1] - ((1 - t) * a1[1] + t * b1[1])) < 1e-6, 'its ends are the blend of the two curves\' ends');
  await page.evaluate(() => window.modelcraft.surfaces.session.undo());
  await wait(200);

  // refit
  await page.click('[data-nurbs-start="curve.tween"]');
  await page.click(`[data-nurbs-pick="${A}"]`); await page.click(`[data-nurbs-pick="${B}"]`);
  await opt('copies', '1');
  await page.check('[data-nurbs-opt="refit"]');
  await opt('tol', '0.05');
  await page.click('[data-nurbs-run]');
  await wait(600);
  const three = await items();
  ok(three.length === 3 && three[2].cvs <= 12, 'Refit: one curve in between' + (three[2] ? ' with ' + three[2].cvs + ' control points' : ''), JSON.stringify(three));
  await page.evaluate(() => window.modelcraft.surfaces.session.undo());
  await wait(200);

  // a bad count says so and changes nothing
  await page.click('[data-nurbs-start="curve.tween"]');
  await page.click(`[data-nurbs-pick="${A}"]`); await page.click(`[data-nurbs-pick="${B}"]`);
  await opt('copies', '0');
  await page.click('[data-nurbs-run]');
  await wait(300);
  ok((await items()).length === 2 && /whole number from 1 to 500/.test(await said()), 'a count of 0 is refused in words, nothing is made');
  await shot('tween-error');
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 3).join(' | '));
} catch (e) {
  ok(false, 'the run stopped', e.message.split('\n')[0]);
  await shot('stopped');
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
