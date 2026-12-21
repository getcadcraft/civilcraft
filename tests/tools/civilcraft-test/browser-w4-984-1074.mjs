#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-w4-984-1074.mjs — 0.16 lane W4 against /lab/civilcraft:
 *  FX.984  the assistant tools that build (pad_create, corridor_create, alignment_radius_set, route_alignment_add with a radius per bend, route_find along
 *          existing roads, landscape_grade with slope names and a pad / daylight split, landxml_export's description) called through the page's own tool dispatcher
 *  FX.1074 line codes in the Description keys dialog: a curve from PC / PT codes, a point style per key, the key file out as CSV and in again in another project
 *   tools/gpu-remote/run.sh --session w4-984-1074 --lab --timeout 600 -- tools/civilcraft-test/browser-w4-984-1074.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/w4-984-1074'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const near = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e;
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.civilcraftControl);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const fresh = async () => { await E(() => { window.civilcraft.project.saved = window.civilcraft.project.version; return window.civilcraft.command('new'); }); await page.waitForTimeout(500); };
  await E(() => window.civilcraftControl.configure({ enabled: true, groups: ['read', 'edit', 'export'] }));
  const call = (name, args) => E(async ([n, a]) => { const r = await window.civilcraftControl.call(n, a).catch((e) => ({ isError: true, content: [{ text: String(e) }] })); return { err: !!r.isError, v: r.structuredContent || null, text: r.content?.[0]?.text || '' }; }, [name, args]);

  console.log('\nFX.984: the assistant tools that build');
  await fresh();
  await E(() => { const p = window.civilcraft.project, pts = []; let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 200; y += 10) pts.push({ n: String(n++), x, y, z: 100 + 0.1 * x, d: 'GR' }); p.setPoints(pts, 'slope.csv'); p.state.units = 'ft'; });
  const names = await E(() => window.civilcraftControl.list().map((x) => x.name));
  ok(['pad_create', 'corridor_create', 'alignment_radius_set', 'route_alignment_add', 'route_find', 'landscape_grade'].every((n) => names.includes(n)), 'the page offers the build tools', names.filter((n) => /pad|corridor|radius|route|grade/.test(n)));
  const rf = names.length && (await E(() => window.civilcraftControl.list().find((x) => x.name === 'route_find').inputSchema.properties));
  ok(!!rf.followExistingRoads && !!rf.roadFactor, 'route_find offers followExistingRoads');
  const pad = await call('pad_create', { corners: [{ x: 60, y: 60 }, { x: 100, y: 60 }, { x: 100, y: 100 }, { x: 60, y: 100 }], level: 106, name: 'House pad' });
  ok(!pad.err && pad.v?.earthwork?.pad && pad.v?.earthwork?.daylightSlopes, 'pad_create: a pad with its own volumes and its daylight slopes apart', pad.err ? pad.text : pad.v);
  const nPads = await E(() => window.civilcraft.project.state.pads.length);
  ok(nPads === 1, 'the pad is in the project');
  const radius = await call('route_alignment_add', { points: [{ x: 20, y: 20 }, { x: 100, y: 20 }, { x: 100, y: 100 }, { x: 180, y: 100 }], radii: [30, 15], name: 'Bendy' });
  ok(!radius.err, 'route_alignment_add with one radius per bend', radius.text.slice(0, 200));
  const al = await E(() => JSON.parse(JSON.stringify(window.civilcraft.project.state.alignments.find((a) => a.name === 'Bendy'))));
  ok(al && al.pis[1].r === 30 && al.pis[2].r === 15, 'bend 1 has radius 30 and bend 2 radius 15', al?.pis);
  const rad = await call('alignment_radius_set', { alignment: 'Bendy', bends: [{ pi: 2, radius: 25 }] });
  ok(!rad.err && (await E(() => window.civilcraft.project.state.alignments.find((a) => a.name === 'Bendy').pis[1].r)) === 25, 'alignment_radius_set changes one bend');
  const big = await call('alignment_radius_set', { alignment: 'Bendy', bends: [{ pi: 2, radius: 5000 }] });
  ok(big.err || /fit|largest|reduced/i.test(big.text + JSON.stringify(big.v || {})), 'a radius too big is refused or cut to the largest that fits', big.text.slice(0, 160));
  const cor = await call('corridor_create', { alignment: 'Bendy', profile: [{ station: 0, elevation: 102 }, { station: 300, elevation: 110 }] });
  ok(!cor.err, 'corridor_create: a corridor on the alignment from a design profile', cor.text.slice(0, 200));
  const nCor = await E(() => window.civilcraft.corridors.list().length);
  ok(nCor >= 1, 'the Corridors list holds it (' + nCor + ')');
  const old = await call('route_alignment_add', { points: [{ x: 120, y: 20 }, { x: 120, y: 180 }], name: 'Old road' });
  const r0 = await call('route_find', { from: { x: 132, y: 20 }, to: { x: 132, y: 180 }, maxGradePercent: 12, cell: 4, width: 20, earthCostPerCubicUnit: 0.001, limit: 1000 });
  const r1 = await call('route_find', { from: { x: 132, y: 20 }, to: { x: 132, y: 180 }, maxGradePercent: 12, cell: 4, width: 20, earthCostPerCubicUnit: 0.001, limit: 1000, followExistingRoads: true, roadFactor: 0.3, roadWidth: 20 });
  ok(!old.err && r0.v?.found && r1.v?.found && r1.v.cut + r1.v.fill < (r0.v.cut + r0.v.fill) * 0.7, 'route_find along existing roads counts less new earthwork', { free: r0.v && [r0.v.cut, r0.v.fill], follow: r1.v && [r1.v.cut, r1.v.fill], err: r1.text.slice(0, 100) });
  const lg = await call('landscape_grade', { kind: 'platform', points: [{ x: 150, y: 150 }, { x: 160, y: 150 }, { x: 160, y: 160 }, { x: 150, y: 160 }], z: 115, cutSlope: 2, fillSlope: 3 });
  ok(!lg.err && lg.v?.earthwork?.surface && lg.v?.earthwork?.daylightSlopes && lg.v?.slopes?.fillSlope === 3, 'landscape_grade: slopes named cutSlope / fillSlope, platform and daylight slopes apart', lg.err ? lg.text.slice(0, 200) : lg.v);
  const lx = await E(() => window.civilcraftControl.list().find((x) => x.name === 'landxml_export')?.description || '');
  ok(/where|saved|download|file/i.test(lx), 'landxml_export says where the file goes', lx.slice(0, 200));
  await shot('01-assistant-tools.png');

  console.log('\nFX.1074: line codes in the Description keys dialog');
  await fresh();
  await E(() => {
    const p = window.civilcraft.project, c = { x: 0, y: 10 }, R = 10, pt = (n, deg, d) => ({ n: String(n), x: c.x + R * Math.cos((deg * Math.PI) / 180), y: c.y + R * Math.sin((deg * Math.PI) / 180), z: 100, d });
    p.setPoints([pt(1, -90, 'EP B PC'), pt(2, -45, 'EP'), pt(3, 0, 'EP'), pt(4, 45, 'EP'), pt(5, 90, 'EP E PT'), { n: '6', x: 30, y: 0, z: 101, d: 'CP1 control' }, { n: '7', x: 40, y: 5, z: 101, d: 'CP2 control' }, { n: '8', x: 30, y: 20, z: 100, d: 'TOPO' }], 'codes.csv');
  });
  await page.locator('[data-codes-open]').first().evaluate((b) => b.click()); await page.waitForSelector('[data-codes-dialog][open]');
  ok(await page.locator('#cv-lc-pc').count() === 1 && await page.locator('#cv-lc-pt').count() === 1, 'the dialog has the PC and PT code fields');
  await page.fill('#cv-lc-pc', 'PC'); await page.fill('#cv-lc-pt', 'PT');
  await page.click('[data-codes-add]'); await page.waitForTimeout(150);
  const row = page.locator('[data-codes-rows] tr').last();
  await row.locator('input').first().fill('CP*'); await row.locator('[data-codes-es]').first().evaluate((s) => { const o = [...s.options].find((x) => /control/i.test(x.textContent)) || s.options[1]; s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); });
  const style = await row.locator('[data-codes-es]').first().inputValue();
  ok(!!style, 'a point style is chosen for the key CP*: "' + style + '"');
  await shot('02-codes-dialog.png');
  await page.click('[data-codes-go]'); await page.waitForTimeout(500);
  const st = await E(() => { const p = window.civilcraft.project, f = p.figures(null, { coded: true }), s = p.state.surface; return { keys: s.descKeys, lc: s.lineCodes, figs: f.map((x) => ({ code: x.code, n: x.pts.length, curves: x.curves || null })) }; });
  ok(st.lc?.pc?.includes('PC') && st.lc?.pt?.includes('PT'), 'the curve codes are kept', st.lc);
  ok(st.figs.some((f) => f.code === 'EP' && f.curves?.length === 1 && f.curves[0][0] === 0 && f.curves[0][1] === 4), 'the EP line runs PC to PT as one curve', st.figs);
  const items = await E(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /desckeys\.js/.test(n));
    const DK = await import(url), p = window.civilcraft.project;
    return p.figures(null, { coded: true }).filter((f) => f.coded).map((f) => { const l = DK.figureLine(f); return { n: l.length, r: l.map((a) => Math.hypot(a.x - 0, a.y - 10)) }; });
  });
  ok(items.length >= 1 && items.some((q) => q.n > 5 && q.r.every((r) => near(r, 10, 0.05))), 'the drawn line is the arc: more than 5 points, all 10 from the center', items.map((q) => q.n));
  ok(st.keys?.some((k) => k.code === 'CP*' && k.es), 'the key CP* keeps its point style', st.keys);
  await shot('03-curve-on-plan.png');

  console.log('\nFX.1074: the key file shared between projects');
  await page.locator('[data-codes-open]').first().evaluate((b) => b.click()); await page.waitForSelector('[data-codes-dialog][open]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-codes-export]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(/^\uFEFFCode,Group,Use,Element style,Existing,Description/.test(csv) && /CP\*/.test(csv), 'Export: description-keys.csv holds the key', csv.slice(0, 160));
  await page.keyboard.press('Escape');
  await fresh();
  await page.locator('[data-codes-open]').first().evaluate((b) => b.click()); await page.waitForSelector('[data-codes-dialog][open]');
  const before = await page.locator('[data-codes-rows] tr').count();
  await page.setInputFiles('[data-codes-file]', { name: 'description-keys.csv', mimeType: 'text/csv', buffer: Buffer.from(csv.replace(/^\uFEFF/, '')) });
  await page.waitForFunction((n) => document.querySelectorAll('[data-codes-rows] tr').length > n, before, { timeout: 5000 }).catch(() => {});
  ok((await page.locator('[data-codes-rows] tr').count()) > before && (await page.locator('[data-codes-rows] input').first().inputValue()) === 'CP*', 'Import in a new project brings the key back with its style');
  await shot('04-imported-keys.png');
  ok(problems.length === 0, 'no console errors', problems);
} catch (e) { fail++; console.log('  FAIL crashed ' + e.stack); } finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
