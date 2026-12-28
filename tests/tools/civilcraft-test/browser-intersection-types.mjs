#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 290
/**
 * browser-intersection-types.mjs — s-3311, round 2: the types of the Intersections add-on beyond the plain crossings, in headless Chromium at
 * https://getcadcraft.com/lab/civilcraft, on the person's own path: type, roads, fields, Create, a road moved, saved and opened again. Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-intersection-types.mjs [case ...]
 * Shots in tmp/shots/s3311-types/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), BASE = 'https://getcadcraft.com', TAG = 'ixtypes';
const SHOTS = path.join(REPO, 'tmp/shots/s3311-types'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, TAG], { encoding: 'utf8' }) || '{}');
const road = (id, name, pts, z) => ({ id, name, pis: pts.map(([x, y, r]) => ({ x, y, ...(r ? { r } : {}) })), start: 0, pvis: [{ sta: 0, z: z[0] }, { sta: pts.slice(1).reduce((l, q, i) => l + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0), z: z[1] }] });
const FILE = (roads, more = {}) => JSON.stringify({ format: 'civilcraft-project', version: 1, name: TAG, units: 'm', points: [], seq: 900, alignments: roads, pads: [], features: [], ...more });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage(); page.setDefaultTimeout(12000);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await page.route('**/api/v1/hardware', (r) => r.fulfill({ status: 204 }));   // a test browser is not a machine to count, and the endpoint takes 30 an hour
  page.on('response', (r) => { if (r.status() === 429) problems.push('429 ' + r.url()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.ccAddons);
  const E = (fn, arg) => page.evaluate(fn, arg), shot = (n) => page.screenshot({ path: path.join(SHOTS, n) }), st = (src) => E((q) => (0, eval)('(' + q + ')')(window.civilcraft.project.state, window.civilcraft.project), src.toString()), wait = (ms = 350) => page.waitForTimeout(ms);
  const field = async (key, v) => { const q = page.locator('[data-ixa-field="' + key + '"]'); await q.fill(String(v)); await q.press('Tab'); await wait(); };
  const pick = async (key, v) => { await page.selectOption('#ixa-' + key.replace(/\./g, '-'), v); await wait(); };
  const lanes = async (key, v) => { await page.selectOption('[data-ixa-field="' + key + '"]', String(v)); await wait(); };
  const text = () => page.locator('[data-ixa-panel]').innerText();
  async function open(roads, more) { await E(async (f) => { const c = window.civilcraft; c.project.saved = c.project.version; await c.openText(f, 'types.civilcraft.json'); }, FILE(roads, more)); await wait(500); }
  async function begin(type, n) {
    await E(() => document.querySelector('[data-ixa="new"]').click()); await wait(); await page.selectOption('[data-ixa="type"]', type); await wait();
    ok(await page.locator('[data-ixa-pic="sample"] svg').isVisible() && !(await page.$('[data-ixa-error]')), type + ': its own sample plan', await text());
    for (let i = 0; i < n; i++) { if (!(await page.$('[data-ixa-road="' + i + '"]'))) { await page.click('[data-ixa="addroad"]'); await wait(200); } await page.selectOption('[data-ixa-road="' + i + '"]', 'a' + (i + 1)); await wait(); }
    await E(() => document.querySelectorAll('.ixa-sec').forEach((d) => { d.open = true; })); await wait(150);
  }
  /** Create, then a road moved, undo, saved and opened again. */
  async function live(name, move) {
    ok(!(await page.$('[data-ixa-error]')), name + ': it builds in the plan', await text());
    await page.click('[data-ixa="create"]'); await wait(700);
    const facts = () => st((s, p) => { const g = s.featureGroups[0], B = g && p.groupBuilt(g); return { n: s.featureGroups.length, area: B?.stats?.area2d || 0, problems: B?.problems || ['none'], first: s.curveReturns?.[0]?.pis?.[1] || s.offsetAlignments?.[0]?.hz?.[0], islands: (g?.holes || []).length, rt: (s.curveReturns || []).length }; });
    const a = await facts(); ok(a.n === 1 && a.area > 0 && !a.problems.length, name + ': created, one surface', [a, await text()]);
    await E(() => { const c = window.civilcraft, g = c.project.state.featureGroups[0], o = c.project.groupOutline(g.id), xs = o.map((q) => q.x), ys = o.map((q) => q.y), m = 6; c.view.fit({ minX: Math.min(...xs) - m, maxX: Math.max(...xs) + m, minY: Math.min(...ys) - m, maxY: Math.max(...ys) + m }); }); await wait(500); await shot(name + '.png');
    if (move) {
      const undo = await st((s, p) => p.undoStack.length); await E((q) => { const p = window.civilcraft.project; p.change('move', (s) => { for (const [i, x, y] of q) for (const v of s.alignments[i].pis) { v.x += x; v.y += y; } }); }, move); await wait(600);
      const b = await facts(); ok(JSON.stringify(b.first) !== JSON.stringify(a.first) && !b.problems.length && b.area > 0 && await st((s, p) => p.undoStack.length) === undo + 1, name + ': a road moved, it followed in the same undo step', [a, b, await text()]);
      await E(() => window.civilcraft.project.undo()); await wait(400); const c = await facts(); ok(Math.abs(c.area - a.area) < 1e-6, name + ': undo takes both back', [a.area, c.area]);
    }
    await E(() => { const c = window.civilcraft; c.project.saved = c.project.version; return c.openText(JSON.stringify(c.project.toJSON()), 'again.civilcraft.json'); }); await wait(900);
    const d = await facts(); ok(d.n === 1 && Math.abs(d.area - a.area) < 1e-3 && await E(() => window.ccIntersections.civil.corridors().length === 1), name + ': saved and opened again', [a, d]);
    return a;
  }
  await E(async () => { const L = window.ccAddons.loader; await (L.enable || L.setEnabled).call(L, 'intersections', true); }); await page.waitForSelector('[data-ixa-panel]', { state: 'attached' });
  const CASES = {
    async culdesac() {
      for (const f of ['center', 'left', 'hammer']) {
        await open([road('a1', 'Court', [[-200, 0], [0, 0]], [100, 104])]); await begin('culdesac', 1); await pick('culdesac.form', f);
        if (f === 'center') { await field('culdesac.middle', 4); await field('A.section.walk', 1.5); }
        const a = await live('culdesac-' + f, [[0, 0, 12]]); if (f === 'center') ok(a.islands === 1, 'its center island is cut out', a);
      }
    },
    async knuckle() {
      await open([road('a1', 'Bend Lane', [[-200, 0], [0, 0, 40], [30, -200]], [100, 104])]); await begin('knuckle', 1); await live('knuckle', [[0, 0, 12]]);
      await open([road('a1', 'Straight Lane', [[-200, 0], [200, 0]], [100, 104])]); await E(() => document.querySelector('[data-ixa="back"]')?.click()); await begin('knuckle', 1);
      ok(/no bend/.test(await text()), 'a straight road says it has no bend'); await pick('knuckle.form', 'side'); await field('knuckle.shift', 9); await field('knuckle.middle', 4); await live('eyebrow', [[0, 0, 12]]);
    },
    async islands() {
      const roads = () => [road('a1', 'Main Street', [[-200, 0], [200, 0]], [100, 104]), road('a2', 'Oak Lane', [[-30, -200], [30, 200]], [101, 103])];
      await open(roads(), { features: [{ id: 'f1', name: 'Refuge', closed: true, use: 'off', pts: [{ x: -1, y: 1, z: 0 }, { x: 2, y: 1, z: 0 }, { x: 2, y: -2, z: 0 }] }] }); await begin('cross', 2);
      await pick('Z1.corner', 'island'); ok(await page.locator('[data-ixa-field="Z1.turnw"]').isVisible(), 'a corner island brings its own fields'); await page.selectOption('[data-ixa="addisle"]', 'f1'); await wait();
      for (const k of 'ABCD') await field(k + '.section.median', 2); await page.check('[data-ixa-check="medians"]'); await wait();
      const a = await live('islands', [[1, 5, 0]]); ok(a.islands === 6, 'a corner island, four medians and a drawn one are cut out', a);
      const z = await E(() => { const p = window.civilcraft.project, g = p.state.featureGroups[0], n = p.groupBuilt(g).stats.area2d; p.change('i', (s) => { s.features.find((f) => f.id === 'f1').pts[2].y = -6; }); return n; }); await wait(600);
      ok(Math.abs(z - await st((s, p) => p.groupBuilt(s.featureGroups[0]).stats.area2d) - 6) < 0.01, 'the drawn line changed by 6 square meters: the island followed');
    },
    async slip() {
      await open([road('a1', 'Main Street', [[-200, 0], [200, 0]], [100, 104]), road('a2', 'Oak Lane', [[0, 0], [10, -200]], [102, 98])], { traffic: 'left' }); await begin('tee', 2); await pick('Z1.corner', 'slip'); await field('Z1.radius', 30);
      const a = await live('slip-left', [[1, 10, 0]]); ok(a.islands === 1 && a.rt === 4, 'a slip lane with its edge, its middle and its island', a);
    },
    async roundabout() {
      const roads = () => [road('a1', 'Main Street', [[-200, 0], [200, 0]], [100, 104]), road('a2', 'Oak Lane', [[-30, -200], [30, 200]], [101, 103])];
      for (const [form, more, n] of [['single', {}, 5], ['mini', {}, 0], ['multi', { traffic: 'left' }, 5]]) {
        await open(roads(), more); await begin('roundabout', 2); await pick('roundabout.form', form);
        if (form === 'multi') for (const k of 'ABCD') { await lanes(k + '.lanes.thru', 2); await lanes(k + '.lanes.out', 2); }
        const a = await live('roundabout-' + form, [[1, 9, 0]]); ok(a.islands === n, 'the center and ' + (n ? 'four splitter islands are' : 'the painted islands are not') + ' cut out', a);
      }
    },
    ...Object.fromEntries([['diamond', 0, 4, {}], ['ddi', 5, 8, {}], ['spui', 0, 4, {}], ['clover', 0, 8, { traffic: 'left' }], ['trumpet', 0, 4, {}]].map(([type, islands, ramps, more]) => [type, async () => {
      await open([road('a1', 'Highway', [[-700, 0], [700, 0]], [100, 104]), road('a2', 'Mill Road', type === 'trumpet' ? [[0, 0], [30, 600]] : [[-30, -600], [30, 600]], [110, 110])], more); await begin(type, 2);
      if (type === 'ddi') for (const k of ['C', 'D']) await field(k + '.section.median', 3);
      const a = await live(type, [[1, 12, 0]]), z = await st((s) => ({ clips: s.merge?.clips?.map((c) => c.mode + ':' + c.shape.kind) || [], ramps: s.curveReturns.filter((r) => / ramp [A-Za-z0-9:]+$/.test(r.name)).length }));
      ok(z.ramps === ramps && a.islands === islands, ramps + ' ramps, ' + islands + ' infields inside the outline', [a, z]); ok(z.clips.includes('out:feature'), 'the ground under the bridge stays the through road', z);
      ok(/goes over/.test(await text()), 'the panel gives the clearance', (await text()).slice(-700));
      // the through road lifted over the crossroad: the same shape, the other way up
      await E(() => window.civilcraft.project.change('p', (s) => { for (const v of s.alignments[0].pvis) v.z += 17; })); await wait(500);
      const o = await st((s, p) => { const g = s.featureGroups[0], B = p.groupBuilt(g); return { p: B.problems, clips: s.merge?.clips?.map((c) => c.mode + ':' + c.shape.kind) || [] }; }); ok(!o.p.length && !o.clips.includes('out:feature'), 'the through road raised above it: rebuilt with the crossroad below', o);
    }])),
  };
  const want = process.argv.slice(2).filter((x) => x in CASES);
  for (const c of want.length ? want : Object.keys(CASES)) { console.log('\n' + c); await CASES[c](); if (await page.$('[data-ixa="back"]')) await E(() => document.querySelector('[data-ixa="back"]').click()); }
} catch (e) { if (!e.done) { fail++; console.log('  FAIL stopped: ' + e.message.slice(0, 600)); } } finally {
  const mine = problems.filter((p) => !/favicon/.test(p)); ok(!mine.length, 'no page errors', mine.slice(0, 6));
  await browser.close(); admin('down');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
