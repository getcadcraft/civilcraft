/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheet-rebend.mjs — 0.15 MW.896: Convert to sheet metal gives the bends of a thin solid a new inside radius, in /lab/partcraft:
 * a person's path (click the outside face, Convert, tick the box, type the radius, Lay flat, undo, Save and open, single bends).
 * runRebend(h) is called by browser-ors4-sheet.mjs; run by itself it uses the shared GPU-test launcher:
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw896 --lab --timeout 280 -- tools/partcraft-test/browser-sheet-rebend.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const PI = Math.PI;
const fx = (v) => String(+v.toFixed(3));
const BA = (ri) => (PI / 2) * (ri + 0.44 * 2);
const FLAT = (ri) => 40 - (ri + 2) + BA(ri) + 30 - (ri + 2);

export async function runRebend(h) {
  const { page, ok, pc, shot } = h;
  const built = () => h.built();
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const last = () => pc(() => window.partcraft.part.features.at(-1));
  const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message).join('; '));
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const radii = () => pc(() => window.partcraft.regen.faces.filter((x) => x.type === 'cylinder').map((x) => +x.r.toFixed(4) + '@' + +x.axis.o[0].toFixed(3)).sort());
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const setNum = async (label, v) => { const c = control(label); await c.fill(String(v)); await c.press('Enter'); await built(); };
  const tick = async (label) => {
    const l = page.locator('[data-props] label', { hasText: label }).first();
    const box = l.locator('xpath=descendant-or-self::input[@type="checkbox"] | following-sibling::*[1]/descendant-or-self::input[@type="checkbox"] | preceding-sibling::*[1]/descendant-or-self::input[@type="checkbox"]').first();
    await box.click(); await built();
  };
  const screenOf = (p) => pc((q0) => {
    const v = window.partcraft.view, cam = v.camera;
    const q = cam.position.clone().set(q0[0], q0[1], q0[2]).project(cam);
    const r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, p);
  const clickAt = async (p) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await built(); };
  const look = async (name = 'iso') => { await pc((n) => { window.partcraft.view.view(n); window.partcraft.view.fit(); }, name); await page.waitForTimeout(450); };
  const openPart = async (make, arg) => { const json = await pc(make, arg); await pc((t) => window.partcraft.openText(t, 'Rebend.partcraft.json'), json); await built(); await look(); };
  const layFlat = async () => {
    await page.click('[data-props] [data-sheet-flat]');
    await page.waitForSelector('[data-sheet-flat-svg], [data-sheet-flat-block] .pc-msg', { timeout: 30000 });
    return (await page.$('[data-sheet-flat-facts]')) ? (await page.textContent('[data-sheet-flat-facts]')).replace(/\s+/g, ' ') : (await page.textContent('[data-sheet-flat-block]'));
  };
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(h.OUT, 'mw896-' + d.suggestedFilename()); await d.saveAs(f); return fs.readFileSync(f, 'utf8'); };
  const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await built(); };

  const bracket = (ri) => pc((r) => {
    const { P, S } = window.partcraft; const part = P.newPart('L'); const sk = S.newSketch();
    if (r === 0) { const pts = [[0, 0], [40, 0], [40, 2], [2, 2], [2, 30], [0, 30]]; const first = S.addLine(sk, pts[0], pts[1]); let prev = first; for (let i = 2; i < pts.length; i++) prev = S.addLine(sk, prev.p2, pts[i]); S.addLine(sk, prev.p2, first.p1); }
    else { const c = r + 2; const a = S.addLine(sk, [0, 30], [0, c]); const o = S.addArc(sk, [c, c], a.p2, [c, 0]); const b = S.addLine(sk, o.e, [40, 0]); const d0 = S.addLine(sk, b.p2, [40, 2]); const d = S.addLine(sk, d0.p2, [c, 2]); const i = S.addArc(sk, [c, c], [2, c], d.p2); const g = S.addLine(sk, i.s, [2, 30]); S.addLine(sk, g.p2, a.p1); }
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 50 });
    return JSON.stringify(part);
  }, ri).then((t) => pc((j) => window.partcraft.openText(j, 'L.partcraft.json'), t)).then(built).then(() => look());
  const channel = () => pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('U'); const s = S.newSketch();
    const a = S.addLine(s, [0, 20], [0, 3]); const o1 = S.addArc(s, [3, 3], a.p2, [3, 0]); const b = S.addLine(s, o1.e, [37, 0]); const o2 = S.addArc(s, [37, 3], b.p2, [40, 3]);
    const c = S.addLine(s, o2.e, [40, 20]); const d = S.addLine(s, c.p2, [38, 20]); const e = S.addLine(s, d.p2, [38, 3]);
    const i2 = S.addArc(s, [37, 3], [37, 2], e.p2); const f = S.addLine(s, i2.s, [3, 2]); const i1 = S.addArc(s, [3, 3], [2, 3], f.p2); const g = S.addLine(s, i1.s, [2, 20]); S.addLine(s, g.p2, a.p1);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 50 });
    return JSON.stringify(part);
  }).then((t) => pc((j) => window.partcraft.openText(j, 'U.partcraft.json'), t)).then(built).then(() => look());
  const convert = async (at) => { await look('bottom'); await clickAt(at); await menu('sheetconvert'); };

  console.log('\n== MW.896 a new inside radius for the bends');
  await bracket(1);
  const vol0 = await vol();
  await convert([22, 0, 25]);
  ok((await last()).type === 'sheetconvert' && !(await bad()) && /Found: 2 mm thick, 1 bends/.test(await page.textContent('[data-sheet-found]')), 'Convert on the rounded L (inside radius 1) finds one bend');
  ok(!(await page.$('[data-sheet-rebuilt]')) && Math.abs((await vol()) - vol0) < 1e-6, 'with the box empty the solid is as it was');
  let facts = await layFlat();
  ok(facts.includes(`${fx(FLAT(1))} × 50 mm`), `Lay flat with the solid's own radius: ${fx(FLAT(1))} × 50 (${facts})`);
  await tick('New inside radius for the bends');
  await setNum('Inside radius of all bends', 3);
  ok(!(await bad()), 'no error after typing 3 ' + await bad());
  const r3 = await radii();
  ok(r3.join() === '3@5,5@5', `the solid has inside 3.0 and outside 5.0 (${r3})`);
  const dv = 50 * ((9 - 1 * 0) * (1 - PI / 4) - (25 - 9) * (1 - PI / 4) - (1 - PI / 4) * 1 + 0);   // wedge(3) − wedge(5) − (wedge(1) − wedge(3)) = 9 − 25 + 9 − 1 … see below
  void dv;
  const w = (R) => R * R * (1 - PI / 4), hand = 50 * ((w(3) - w(5)) - (w(1) - w(3)));
  const gained = (await vol()) - vol0;
  ok(Math.abs(gained - hand) < 0.01 * Math.abs(hand), `volume change ${gained.toFixed(3)} (hand ${hand.toFixed(3)})`);
  ok(/Rebuilt 1 bends in the solid \(inside radius was 1 mm\)/.test(await page.textContent('[data-sheet-rebuilt]')), 'the panel says: ' + await page.textContent('[data-sheet-rebuilt]'));
  facts = await layFlat();
  ok(facts.includes(`${fx(FLAT(3))} × 50 mm`), `Lay flat: ${fx(FLAT(3))} × 50 (${facts})`);
  await shot('mw896-radius3');
  // undo: one step each
  await undo();
  ok((await pc(() => window.partcraft.part.features.at(-1).bendR)) !== 3, 'one undo takes back the typed radius');
  await undo();
  ok(Math.abs((await vol()) - vol0) < 1e-6 && (await radii()).join() === '1@3,3@3', 'a second undo (the tick) gives the original solid again');
  await tick('New inside radius for the bends');
  await setNum('Inside radius of all bends', 3);
  // a radius that does not fit
  await setNum('Inside radius of all bends', 29);
  ok(/largest radius there is 28 mm/.test(await bad()), 'a radius past the leg is refused in words: ' + await bad());
  await setNum('Inside radius of all bends', 3);
  ok(!(await bad()), 'back to 3, no error');
  // Save and open again
  const saved = await download(() => page.click('.pc-tools [data-cmd="save"]'));
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), saved);
  await built();
  ok(!(await bad()) && (await radii()).join() === '3@5,5@5' && JSON.parse(saved).version === 129, 'Save and open keeps the new radius (file version 129)');
  noProblems(h);

  console.log('\n== MW.896 a sharp corner becomes a bend');
  await bracket(0);
  await convert([22, 0, 25]);
  await tick('New inside radius for the bends');
  await setNum('Inside radius of all bends', 2);
  ok(!(await bad()) && (await radii()).join() === '2@4,4@4', `a real bend of 2 / 4 in the solid (${await radii()}) ${await bad()}`);
  facts = await layFlat();
  ok(facts.includes(`${fx(FLAT(2))} × 50 mm`), `Lay flat ${fx(FLAT(2))} × 50 (${facts})`);
  await shot('mw896-sharp');
  // Check sheet metal reads the new radius (and its fix types it into the box), then an edge flange builds on the changed sheet
  await setNum('Inside radius of all bends', 0.5);
  await menu('sheet-check');
  const crow = page.locator('[data-sheetcheck-row-item="radius-small"]');
  ok(await crow.count() === 1 && /0\.5/.test(await crow.textContent()) && (await crow.locator('[data-sheetcheck-fix]').getAttribute('data-sheetcheck-fix')) === 'bendR', 'Check sheet metal lists the radius 0.5 and fixes the box: ' + (await crow.textContent()).replace(/\s+/g, ' '));
  await crow.locator('[data-sheetcheck-fix]').click(); await built();
  ok((await pc(() => window.partcraft.part.features.find((f) => f.type === 'sheetconvert').bendR)) >= 2 && !(await bad()), 'the fix raised the radius to the limit');
  await menu('sheetflange');
  await look();
  await clickAt([2, 30, 25]);
  ok((await last()).type === 'sheetflange' && !(await bad()), 'an edge flange added to a leg of the changed sheet builds ' + await bad());
  await shot('mw896-flange');

  console.log('\n== MW.896 one bend of a channel');
  await channel();
  await convert([20, 0, 25]);
  ok(!(await bad()) && /2 bends/.test(await page.textContent('[data-sheet-found]')), 'the channel has two bends');
  await look('iso');
  await page.click('[data-sheet-slot="bend"]');
  ok(/Click the round face of a bend/.test(await h.statusText()), 'Pick a bend waits for a click: ' + await h.statusText());
  await clickAt([3 - Math.SQRT1_2, 3 - Math.SQRT1_2, 25]);
  const pk = (await last()).bends?.[0]?.at || null;
  if (process.env.MW896_DUMP) console.log((await page.innerHTML('[data-props]')).replace(/\s+/g, ' ').slice(0, 6000));
  const row = page.locator('xpath=//*[@data-sheet-slot="bend"]/following::input[1]');
  await row.fill('4'); await row.press('Enter'); await built();
  const feat = await last();
  ok(Array.isArray(feat.bends) && feat.bends.length === 1 && feat.bends[0].r === 4 && !(await bad()), `a bend picked (${JSON.stringify(pk)}) with radius 4: ${JSON.stringify(feat.bends)} ${await bad()}`);
  const cy = await radii();
  ok(cy.join() === '1@37,3@37,4@6,6@6', `one bend changed, one stays: ${cy}`);
  facts = await layFlat();
  const want = 14 + BA(4) + 31 + BA(1) + 17;
  ok(facts.includes(`${fx(want)} × 50 mm`), `the flat is ${fx(want)} × 50 (${facts})`);
  await shot('mw896-channel');
  noProblems(h);
}
function noProblems(h) { h.ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : '')); h.problems.length = 0; }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { launch, labCookie, machine, BASE } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw896');
  fs.mkdirSync(OUT, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); localStorage.removeItem('cc-workspace'); } catch { /* no storage */ } });
  const { quietInit } = await import('./browser-harness.mjs');
  await quietInit(ctx);
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const h = { page, ok, problems, OUT, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    shot: async (n) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, n + '.png') }); }, statusText: () => page.textContent('[data-status]') };
  try {
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    console.log('url ' + page.url() + ' | ' + await machine(page));
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await h.built();
    if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
    await runRebend(h);
  } catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log(problems.join('\n')); await h.shot('zz-failure').catch(() => {}); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
