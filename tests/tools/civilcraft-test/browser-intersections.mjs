#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-intersections.mjs — s-3311: the Intersections add-on, curve returns and intersection corridors in headless Chromium at
 * https://getcadcraft.com/lab/civilcraft, on the person's own path (panel, dropdowns, clicks). Also: every bundled CivilCraft add-on still switches on
 * through the app's own loader. Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-intersections.mjs [--addons]
 * Shots in tmp/shots/s3311/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), BASE = 'https://getcadcraft.com', TAG = 'ix3311';
const SHOTS = path.join(REPO, 'tmp/shots/s3311'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, TAG], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 1000; x += 50) for (let y = -400; y <= 200; y += 50) points.push([String(n++), x, y, 97, 'G']); }
const road = (id, name, a, b, z) => ({ id, name, pis: [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], start: 0, pvis: [{ sta: 0, z: z[0] }, { sta: Math.hypot(b[0] - a[0], b[1] - a[1]), z: z[1] }] });
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: TAG, units: 'ft', points, seq: 900, alignments: [road('a1', 'Main Street', [0, 0], [1000, 0], [100, 104]), road('a2', 'Oak Lane', [500, 0], [520, -400], [102, 98])], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage(); page.setDefaultTimeout(12000);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.ccAddons);
  const E = (fn, arg) => page.evaluate(fn, arg), shot = (n) => page.screenshot({ path: path.join(SHOTS, n) }), st = (src) => E((q) => (0, eval)('(' + q + ')')(window.civilcraft.project.state, window.civilcraft.project), src.toString()), wait = (ms = 350) => page.waitForTimeout(ms);
  if (process.argv.includes('--addons')) {
    console.log('\nEvery bundled add-on switches on through CivilCraft\'s own loader');
    const list = await E(() => window.ccAddons.list().map((a) => ({ id: a.id || a.manifest?.id, state: a.state, why: a.reason || a.error || '' })));
    ok(list.length >= 35, list.length + ' add-ons are listed');
    for (const a of list) { const r = await E(async (id) => { const L = window.ccAddons.loader; try { await (L.enable || L.setEnabled).call(L, id, true); } catch (e) { return { state: 'threw', why: String(e.message) }; } const x = window.ccAddons.list().find((q) => (q.id || q.manifest?.id) === id); return { state: x?.state, why: String(x?.reason || x?.error || '') }; }, a.id); ok(r.state === 'active' || r.state === 'ready', a.id + ': ' + r.state, r.why); }
    throw Object.assign(new Error('done'), { done: true });
  }
  if (process.argv.includes('--hand')) {
    console.log('\nBy hand, no add-on');
    const F3 = JSON.parse(FILE); F3.offsetAlignments = [{ id: 'oa1', name: 'Main edge', parent: 'a1', hz: [{ sta: 0, off: 12 }], vt: [{ sta: 0, slope: -0.02 }] }, { id: 'oa2', name: 'Oak edge', parent: 'a2', hz: [{ sta: 0, off: -12 }], vt: [{ sta: 0, slope: 0.02 }] }];
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'h.civilcraft.json'); }, JSON.stringify(F3)); await wait(600);
    ok(await st((s, p) => s.offsetAlignments.length === 2 && p.lineRef('oa1').ok && p.lineRef('oa2').ok), 'two edges');
    await E(() => window.civilcraft.view.fit({ minX: 440, maxX: 620, minY: -110, maxY: 20 })); await wait();
    const on = (id, sta) => E(([i, q]) => { const c = window.civilcraft, m = c.project.lineRef(i).al.pointAt(q), z = c.view.toScreen(m.x, m.y), b = document.querySelector('[data-plan] canvas').getBoundingClientRect(); return { x: b.left + z.x, y: b.top + z.y }; }, [id, sta]);
    const ends = await st((s, p) => [p.lineRef('oa1').start, p.lineRef('oa1').end, p.lineRef('oa2').start]); const click = async (id, sta) => { const q = await on(id, sta); await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y); await wait(250); };
    await E(() => window.civilcraft.command('curve-return')); await wait(200); await click('oa1', ends[0] + 560); await click('oa2', ends[2] + 60);
    ok(await st((s, p) => s.curveReturns?.length === 1 && p.curveReturn(s.curveReturns[0]).ok && s.curveReturns[0].r[0] === 25), 'two clicks make a curve return of 25 ft', await st((s) => s.curveReturns));
    await page.selectOption('[data-rt-kind]', '3'); await wait(); ok(await st((s, p) => p.curveReturn(s.curveReturns[0]).ok && p.curveReturn(s.curveReturns[0]).arcs.length === 3), 'three centers in Properties'); await shot('20-three-centers.png');
    await E(() => window.civilcraft.command('intersection-corridors')); await page.waitForSelector('[data-ix-panel]'); await page.click('[data-ix-new]'); await wait();
    if (!(await page.locator('[data-ix-across]').isVisible())) await page.click('[data-ix] > summary'); await page.evaluate(() => document.querySelector('[data-ix-across]').click()); await wait(200);
    await click('oa1', ends[0] + 545); await click('oa2', ends[2] + 80);
    ok(await st((s) => s.features.length === 1 && !!s.features[0].ruled?.a && !!s.features[0].ruled?.b && s.featureGroups[0].members.length === 1), 'Line across: ruled at both ends, in the corridor', await st((s) => [s.features, s.featureGroups]));
    const z0 = await st((s) => s.features[0].pts); await E(() => window.civilcraft.project.change('raise', (s) => { for (const v of s.alignments[0].pvis) v.z += 5; s.offsetAlignments[0].hz.forEach((h) => { h.off = 16; }); })); await wait(400);
    const z1 = await st((s) => s.features[0].pts); ok(Math.abs(z1[0].z - z0[0].z - 4.92) < 0.01 && Math.abs(z1[0].y - z0[0].y + 4) < 1e-6 && Math.abs(z1[1].z - z0[1].z) < 1e-9, 'it follows its line, in plan and elevation', [z0, z1]);
    throw Object.assign(new Error('done'), { done: true });
  }
  if (process.argv.includes('--cross')) {
    console.log('\nA skewed crossing, driving on the left, metric, typed command');
    const F2 = JSON.parse(FILE); F2.units = 'm'; F2.alignments[0].pis = [{ x: 0, y: 0 }, { x: 600, y: 0 }]; F2.alignments[1].pis = [{ x: 180, y: -250 }, { x: 420, y: 250 }]; F2.alignments[0].pvis = [{ sta: 0, z: 100 }, { sta: 600, z: 103 }]; F2.alignments[1].pvis = [{ sta: 0, z: 101 }, { sta: 554, z: 101 }]; F2.points = [];
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'x.civilcraft.json'); }, JSON.stringify(F2)); await wait(600);
    await E(async () => { await window.ccAddons.loader.setEnabled('intersections', true); }); await page.waitForSelector('[data-ixa-panel]', { state: 'attached' });
    const typed = await E(async () => { const was = window.ccInput.current().id || window.ccInput.current(); await window.ccInput.setStyle('drafting'); const r = (window.ccInput).typed('INTERSECTION'); return { r, why: window.ccInput.why('surface.ix-new'), was, words: ['INTERSECTIONEDIT', 'INTERSECTIONREBUILD', 'INTERSECTIONEXPLODE', 'CURBRETURN'].map((w) => window.ccInput.words().find((c) => c.words.includes(w))?.id) }; }); await wait(800); ok(typed.words.every(Boolean), 'the other words are known', typed); ok(await page.locator('[data-ixa="type"]').isVisible(), 'INTERSECTION typed opens a new one', typed);
    ok(/Designer is responsible for confirming values\./.test(await page.locator('[data-ixa-disclaimer]').innerText()), 'the disclaimer stands with the values');
    await page.selectOption('[data-ixa="type"]', 'cross'); await wait(); await page.selectOption('[data-ixa-road="0"]', 'a1'); await wait(); await page.selectOption('[data-ixa-road="1"]', 'a2'); await wait();
    await page.selectOption('[data-ixa="traffic"]', 'left'); await wait(); await E(() => document.querySelectorAll('.ixa-sec').forEach((d) => { d.open = true; }));
    for (const [f, v] of [['A.lanes.thru', '2'], ['A.lanes.right', '1'], ['B.lanes.left', '2'], ['C.lanes.right', '1']]) { await page.selectOption('[data-ixa-field="' + f + '"]', v); await wait(250); }
    ok(!(await page.$('[data-ixa-error]')), 'uneven lanes build in the plan', await page.locator('[data-ixa-panel]').innerText()); await page.click('[data-ixa="create"]'); await wait(800);
    ok(await st((s, p) => s.curveReturns.length === 4 && !!p.groupBuilt(s.featureGroups[0]).surface && !p.groupBuilt(s.featureGroups[0]).problems.length), 'four curb returns, one surface', await page.locator('[data-ixa-panel]').innerText()); await shot('10-cross-left.png');
    await page.click('[data-ixa="explode"]'); await wait(); ok(await st((s) => !s.featureGroups[0].def && s.curveReturns.length === 4), 'Release the parts keeps the lines');
    await E(() => window.civilcraft.project.undo()); await wait(); ok(await st((s) => !!s.featureGroups[0].def), 'undo brings the definition back');
    throw Object.assign(new Error('done'), { done: true });
  }
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'ix3311.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.state.alignments.length === 2); await wait(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }

  console.log('\nThe add-on');
  ok(!(await page.$('[data-ixa-panel]')), 'it is off until the person switches it on');
  await E(async () => { const L = window.ccAddons.loader; await (L.enable || L.setEnabled).call(L, 'intersections', true); }); await page.waitForSelector('[data-ixa-panel]', { state: 'attached' });
  ok((await E(() => window.ccAddons.list().find((q) => (q.id || q.manifest?.id) === 'intersections').state)) === 'active', 'switched on');
  await E(() => document.querySelector('[data-ixa="new"]').click()); await wait();
  ok(await page.locator('[data-ixa="type"]').isVisible(), 'New opens the editor in the side panel');
  ok(await E(() => document.scrollingElement.scrollTop === 0 && document.body.scrollTop === 0 && document.querySelector('[data-plan] canvas').getBoundingClientRect().top > 0 && [...document.querySelectorAll('main, main *')].every((n) => n.scrollTop === 0 || /auto|scroll/.test(getComputedStyle(n).overflowY))), 'the app page itself did not scroll');
  ok((await page.locator('[data-ixa="type"] option').count()) >= 5 && await page.locator('[data-ixa-pic="sample"] svg').isVisible(), 'the types; a sample plan before roads are picked', await page.locator('[data-ixa-panel]').innerText());
  ok(await page.locator('[data-ixa="create"]').isDisabled(), 'Create waits for the roads'); await shot('01-new.png');
  await page.selectOption('[data-ixa-road="0"]', 'a1'); await wait(); await page.selectOption('[data-ixa-road="1"]', 'a2'); await wait();
  ok(await page.locator('[data-ixa-pic="real"] svg').isVisible() && /87\.1/.test(await page.locator('[data-ixa-facts]').innerText()), 'the plan is now of the two roads, with their angle', await page.locator('[data-ixa-panel]').innerText());
  await E(() => document.querySelectorAll('.ixa-sec').forEach((d) => { d.open = true; })); await wait(100);
  const lines0 = await page.locator('[data-ixa-pic] svg polyline').count();
  await page.selectOption('[data-ixa-field="A.lanes.right"]', '1'); await wait();
  ok((await page.locator('[data-ixa-pic] svg polyline').count()) > lines0, 'a right-turn lane on approach A shows in the plan at once');
  ok(!(await page.$('[data-ixa-field="A.lanes.left"]')), 'no field for a turn that leads nowhere');
  await page.selectOption('[data-ixa-field="B.lanes.left"]', '1'); await page.selectOption('[data-ixa-field="C.lanes.left"]', '1'); await wait();
  await page.selectOption('[data-ixa="template"]', { index: 1 }); await wait(); await shot('02-lanes.png');
  ok(await st((s) => !(s.featureGroups || []).length), 'nothing is in the drawing yet');
  await page.click('[data-ixa="create"]'); await wait(700);
  ok(await st((s) => s.featureGroups.length === 1 && s.curveReturns.length === 2 && s.terrainTemplates.length === 1), 'Create draws it: a corridor, 2 curb returns, its terrain template', await page.locator('[data-ixa-panel]').innerText());
  ok(await st((s, p) => { const B = p.groupBuilt(s.featureGroups[0]); return !!B.surface && !B.problems.length && p.graded().items.some((x) => x.id === s.featureGroups[0].id); }), 'it is part of the proposed surface'); await shot('03-created.png');

  console.log('\nLiving object');
  const step = () => st((s, p) => p.undoStack.length), n0 = await step();
  await page.fill('[data-ixa-field="Z1.radius"]', '40'); await page.press('[data-ixa-field="Z1.radius"]', 'Tab'); await wait(500);
  ok(await st((s) => s.curveReturns.some((r) => Math.abs(r.r[0] - 40) < 1e-6)) && (await step()) === n0 + 1, 'typing a radius changes the drawing, one undo step');
  await E(() => { const p = window.civilcraft.project; p.change('move', (s) => { s.alignments[1].pis[0].x += 30; s.alignments[1].pis[1].x += 30; }); }); await wait(500);
  ok(await st((s, p) => Math.abs(p.curveReturn(s.curveReturns[0]).corner.x - 530) < 25 && p.groupBuilt(s.featureGroups[0]).surface) && (await step()) === n0 + 2, 'the side road moved: the intersection followed in the same step');
  await E(() => window.civilcraft.project.undo()); await wait(400); ok(await st((s) => s.alignments[1].pis[0].x === 500), 'undo takes both back');
  // the grip: select the curve on the plan, drag its middle
  await E(() => { const c = window.civilcraft, r = c.project.state.curveReturns[1], k = c.project.curveReturn(r), m = k.al.pointAt((k.start + k.end) / 2); c.view.fit({ minX: m.x - 90, maxX: m.x + 90, minY: m.y - 60, maxY: m.y + 60 }); }); await wait(400);
  const at = () => E(() => { const c = window.civilcraft, r = c.project.state.curveReturns[1], k = c.project.curveReturn(r), m = k.al.pointAt(k.start + k.length * 0.5), n = k.al.pointAt(k.start + k.length * 0.25), b = document.querySelector('[data-plan] canvas').getBoundingClientRect(), S = (q) => { const z = c.view.toScreen(q.x, q.y); return { x: b.left + z.x, y: b.top + z.y }; }; return { mid: S(m), side: S(n), r: r.r[0], id: r.id, cx: S(k.arcs[0].c) }; });
  let g = await at(); await page.mouse.click(g.side.x, g.side.y); await wait(400);
  ok(await E((id) => window.civilcraft.sel?.id === id || document.querySelector('[data-rt-props="' + id + '"]') !== null, g.id), 'a click on the plan selects the curb return, with its Properties'); await shot('04-return.png');
  g = await at(); const dx = (g.cx.x - g.mid.x), dy = (g.cx.y - g.mid.y), L = Math.hypot(dx, dy);
  await page.mouse.move(g.mid.x, g.mid.y); await page.mouse.down(); await page.mouse.move(g.mid.x + dx / L * 8, g.mid.y + dy / L * 8, { steps: 4 }); await page.mouse.move(g.mid.x + dx / L * 16, g.mid.y + dy / L * 16, { steps: 4 }); await page.mouse.up(); await wait(600);
  const g2 = await at(); ok(g2.r > g.r + 1, 'dragging its middle makes the radius ' + g.r + ' into ' + g2.r);
  ok(await E((r) => { const x = window.ccIntersections.civil.corridors()[0]; return x.def.zones.some((z) => Math.abs(z.radius / window.ccIntersections.civil.metersPerUnit() - r) < 1e-6); }, g2.r), 'the definition took the new radius');

  console.log('\nCorridor panel, profile, browser, commands');
  await E(() => window.civilcraft.command('intersection-corridors')); await page.waitForSelector('[data-ix-panel]'); await wait();
  ok(/square ft/.test(await page.locator('[data-ix-panel]').innerText()) && (await page.locator('[data-ix-member]').count()) > 12, 'the Intersection corridors panel lists its lines and area'); await shot('05-corridor.png');
  await page.click('[data-ix-close]');
  await E((id) => { window.civilcraft.select({ kind: 'offalign', id }); document.querySelector('[data-rt-profile]').click(); }, g.id); await wait(500);
  ok(await E((id) => document.querySelector('[data-profile-align], [data-prof-al]')?.value === id || [...document.querySelectorAll('select')].some((s) => s.value === id), g.id), 'a curb return opens in the profile view'); await shot('06-profile.png');
  await E(() => { const c = window.civilcraft; c.project.change('es', (s) => { s.offsetAlignments[0].name = 'My edge'; }); }); await wait();
  await E(() => document.querySelector('[data-ixa="rebuild"]').click()); await wait(500);
  ok(await st((s) => s.offsetAlignments.some((o) => o.name === 'My edge')), 'Rebuild keeps a name given by hand', await page.locator('[data-ixa-panel]').innerText());
  await E(() => { window.civilcraft.project.saved = window.civilcraft.project.version; return window.civilcraft.openText(JSON.stringify(window.civilcraft.project.toJSON()), 'again.civilcraft.json'); }); await wait(900);
  ok(await E(() => window.ccIntersections.civil.corridors().length === 1), 'saved, opened again: still an intersection');
  await E(async () => { const L = window.ccAddons.loader; await (L.disable ? L.disable('intersections') : L.setEnabled('intersections', false)); }); await wait(500);
  ok(await st((s, p) => !document.querySelector('[data-ixa-panel]') && !!s.featureGroups[0].def && !!p.groupBuilt(s.featureGroups[0]).surface), 'add-on off: the lines and the surface stay, the definition is kept');
  await E(() => { const p = window.civilcraft.project; p.change('r', (s) => { s.curveReturns[0].r = [30]; }); }); await wait(); ok(await st((s, p) => !!p.groupBuilt(s.featureGroups[0]).surface), 'and a radius can still be changed');
  await E(() => window.civilcraft.view.fit({ minX: 250, maxX: 750, minY: -280, maxY: 60 })); await wait(400); await shot('07-plan.png');
} catch (e) { if (!e.done) { fail++; console.log('  FAIL stopped: ' + e.message.slice(0, 600)); } } finally {
  const mine = problems.filter((p) => !/favicon/.test(p)); ok(!mine.length, 'no page errors', mine.slice(0, 6));
  await browser.close(); admin('down');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
