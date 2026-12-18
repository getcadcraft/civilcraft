#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mw922-names.mjs — MW.922 in the lab page: faces and edges by name from the Python panel (a fillet on a named edge that stays
 * on it when the sketch changes size), the name shown on hover, and a 300-character body name through save, reopen, STEP out and in.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw922 --lab --timeout 280 -- tools/partcraft-test/browser-mw922-names.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { launch, labCookie, BASE } = await import('../gpu-remote/browser.mjs');
const OUT = path.join(HERE, '../../tmp/shots/mw922');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') }).catch(() => {});
const h = { OUT, page, ctx, problems, built: () => page.evaluate(() => window.partcraft.built()), statusText: () => page.textContent('[data-status]'),
  async open() { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await page.evaluate(() => window.partcraft.built()); } };
const wait = (ms) => page.waitForTimeout(ms);
const built = async () => { await h.built(); await wait(400); };
try {
  await h.ctx.addInitScript(() => { try { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), python: true, 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
  await h.open();
  await page.waitForSelector('.pyp-ta', { state: 'attached', timeout: 60000 });
  const runPy = async (text) => {
    await page.evaluate((s) => { const ta = document.querySelector('.pyp-ta'); ta.value = s; ta.dispatchEvent(new Event('input')); document.querySelector('.pyp-con').textContent = ''; [...document.querySelectorAll('.pyp-bar .pyp-b')].find((b) => b.textContent.trim() === 'Run').click(); }, text);
    await wait(300);
    await page.waitForFunction(() => !document.querySelector('.pyp-stop') || document.querySelector('.pyp-stop').disabled, null, { timeout: 90000 });
    await built();
    return page.evaluate(() => document.querySelector('.pyp-con').textContent);
  };
  const fresh = async (name) => { await page.evaluate((n) => { const w = window.partcraft; w.liveReplace(w.P.newPart(n)); }, name); await built(); };
  const state = () => page.evaluate(() => { const w = window.partcraft; return { types: w.part.features.map((f) => f.type), vol: w.regen?.stats?.volume ?? 0, bad: [...(w.regen?.results || [])].filter(([, r]) => r.status === 'error' || r.status === 'skipped').map(([, r]) => r.message), exact: !!w.regen?.exact }; });

  console.log('\n== 1. Python panel: fillet a named edge; change the sketch size');
  await fresh('Names');
  let o = await runPy("import cadcraft\npart = cadcraft.part\npart.param('w', 60)\ns = part.sketch('top')\ns.rect([-30, -20], width=60, height=40, name='r')\ns.dim('distance', 'r.bottom', equation='w')\ns.finish()\npart.add('extrude', sketch=s.name, depth=10)\npart.fillet(part.edge(\"Extrude1.end\",\"Extrude1.side:L1\"), 2)\nfor e in part.edges():\n    if 'Fillet1.' in e.name: print(e)\n");
  let s = await state();
  const lines1 = o.split('\n').filter((l) => /Fillet1\./.test(l)).sort();
  console.log(o);
  console.log(JSON.stringify(s));
  const cut = 4 * (1 - Math.PI / 4);
  ok(s.types.join() === 'sketch,extrude,fillet' && !s.bad.length && Math.abs(s.vol - (24000 - cut * 60)) < 2, 'the edge is rounded, 2 mm: volume ' + s.vol.toFixed(2));
  ok(lines1.some((l) => l.includes('Extrude1.end')) && lines1.some((l) => /Extrude1\.side:r\.bottom( |$)/.test(l)), 'the round lies between the top and that side', lines1.join(';'));
  o = await runPy("import cadcraft\npart = cadcraft.part\npart.param('w', 100)\nfor e in part.edges():\n    if 'Fillet1.' in e.name: print(e)\n");
  s = await state();
  const lines2 = o.split('\n').filter((l) => /Fillet1\./.test(l)).sort();
  ok(!s.bad.length && Math.abs(s.vol - (40000 - cut * 100)) < 3 && JSON.stringify(lines1) === JSON.stringify(lines2), 'sketch 100 wide, rebuilt: still that edge; volume ' + s.vol.toFixed(2));
  await shot('1-fillet');

  console.log('\n== 2. the names on hover and the names partcraft lists');
  const listed = await page.evaluate(async () => { const r = await window.partcraft.control.person.call('names_list', {}); return r.structuredContent || r; });
  fs.writeFileSync(path.join(h.OUT, 'names-part.partcraft.json'), await page.evaluate(() => window.partcraft.P.toJSON(window.partcraft.part)));
  fs.writeFileSync(path.join(h.OUT, 'names-app.json'), JSON.stringify(listed));
  const known = new Set([...(listed.faces || []), ...(listed.edges || [])].map((x) => x.name));
  await page.evaluate(() => { window.partcraft.view.view?.('iso'); window.partcraft.view.fit?.(); });
  await wait(800);
  const box = await page.locator('.pc-gl').boundingBox();
  const seen = new Set();
  for (let y = box.y + box.height * 0.15; y < box.y + box.height * 0.9; y += 17) for (let x = box.x + box.width * 0.2; x < box.x + box.width * 0.8; x += 23) {
    await page.mouse.move(x, y);
    await wait(25);
    const t = await page.evaluate(() => { const e = document.querySelector('.pc-hovername'); return e && !e.hidden ? e.textContent : null; });
    if (t && !seen.has(t)) { seen.add(t); if (seen.size === 2) await shot('2-hover'); }
  }
  console.log('  hover saw: ' + [...seen].join(' / '));
  ok(seen.size >= 3 && [...seen].every((n) => known.has(n)), 'every name shown on hover is in the list (' + seen.size + ' seen of ' + known.size + ')');

  console.log('\n== 3. a 300-character body name: save, reopen, STEP out and in');
  await fresh('Two');
  await runPy("import cadcraft\npart = cadcraft.part\ns = part.sketch('top')\ns.rect([-30, -20], width=60, height=40)\ns.finish()\npart.add('extrude', sketch=s.name, depth=10)\ns2 = part.sketch('top')\ns2.circle([80, 0], 10)\ns2.finish()\npart.add('extrude', sketch=s2.name, depth=5)\n");
  const long = 'Mounting boss for the left hand drive bracket, Ø20 "rev B" '.repeat(6).slice(0, 299) + '.';
  const inputs = page.locator('[data-body-name]');
  await inputs.first().waitFor({ state: 'attached', timeout: 20000 });
  await page.evaluate((n) => { const i = document.querySelectorAll('[data-body-name]')[1]; i.value = n; i.dispatchEvent(new Event('change')); }, long);
  await built();
  const namesOfBodies = () => page.evaluate(() => Object.values(window.partcraft.part.bodyInfo || {}).map((e) => e.name));
  ok((await namesOfBodies()).includes(long), 'typed in the Bodies list: kept whole (' + long.length + ')');
  await shot('3-named');
  const saved = await page.evaluate(() => window.partcraft.P.toJSON(window.partcraft.part));
  await page.evaluate((t) => window.partcraft.openText(t, 'Two.partcraft.json'), saved);
  await built();
  ok((await namesOfBodies()).includes(long), 'after save and reopen');
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.evaluate(() => document.querySelector('[data-cmd="export-step"]').click());
  const file = await dl.catch(async (e) => { console.log(await h.statusText()); throw e; });
  const stepPath = path.join(h.OUT, 'two.step');
  await file.saveAs(stepPath);
  const step = fs.readFileSync(stepPath, 'utf8');
  console.log('  ' + (await h.statusText()));
  ok(/MANIFOLD_SOLID_BREP\('Mounting boss/.test(step), 'STEP out: the solid carries the name');
  await fresh('Back');
  await page.setInputFiles('input[data-file]', stepPath);
  await page.locator('dialog[open] button.is-primary').click({ timeout: 90000 });
  await page.waitForFunction(() => window.partcraft.part.features.some((f) => f.type === 'import'), null, { timeout: 90000 });
  await built();
  await wait(1500);
  const back = await page.evaluate(async () => { const r = await window.partcraft.control.person.call('names_list', {}); return (r.structuredContent || r).bodies.map((b) => b.name); });
  ok(back.length === 2 && back.filter((n) => n === long).length === 1, 'STEP in: two bodies, one with the whole name again (lengths ' + back.map((n) => n.length).join(', ') + ')');
  await page.keyboard.press('Escape'); await wait(500); await page.keyboard.press('Escape'); await wait(800);   // back to the part's own panel, where the Bodies list is
  const listedLen = await page.evaluate(() => [...document.querySelectorAll('[data-body-name]')].map((i) => i.value.length));
  ok(listedLen.includes(long.length), 'the Bodies list shows it whole: ' + JSON.stringify(listedLen));
  await shot('3-imported');
  ok(h.problems.length === 0, 'no page errors: ' + h.problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); console.log('    ' + problems.join('\n    ')); await shot('zz-failure'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
