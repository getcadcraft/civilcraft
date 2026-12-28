#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-feature-quick.mjs — s-3311 (2026-12-26), with the mouse on https://getcadcraft.com/lab/civilcraft: "No end condition" under "Along the line",
 * the "Curve returns" element styles, "Boundary from outside elements", "Quick feature template".
 * Run as root:  flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-feature-quick.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), BASE = 'https://getcadcraft.com', TAG = 'fq3311';
const SHOTS = path.join(REPO, 'tmp/shots/s3311-quick'); fs.mkdirSync(SHOTS, { recursive: true });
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

  const open = async (f) => { await E(async (x) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(x, 'h.civilcraft.json'); }, f); await wait(700); };
  const F = JSON.parse(FILE); F.offsetAlignments = [{ id: 'oa1', name: 'Main edge', parent: 'a1', hz: [{ sta: 0, off: 12 }], vt: [{ sta: 0, slope: -0.02 }] }, { id: 'oa2', name: 'Oak edge', parent: 'a2', hz: [{ sta: 0, off: -12 }], vt: [{ sta: 0, slope: 0.02 }] }];
  await open(JSON.stringify(F));
  await E(() => window.civilcraft.view.fit({ minX: 450, maxX: 590, minY: -90, maxY: 20 })); await wait();
  const at = (x, y) => E(([a, b]) => { const c = window.civilcraft, z = c.view.toScreen(a, b), r = document.querySelector('[data-plan] canvas').getBoundingClientRect(); return { x: r.left + z.x, y: r.top + z.y }; }, [x, y]);
  const on = async (id, sta) => { const m = await E(([i, q]) => { const p = window.civilcraft.project.lineRef(i).al.pointAt(q); return [p.x, p.y]; }, [id, sta]); return at(m[0], m[1]); };
  const clickAt = async (q, opt = {}) => { await page.mouse.move(q.x, q.y); if (opt.alt) await page.keyboard.down('Alt'); await page.mouse.click(q.x, q.y); if (opt.alt) await page.keyboard.up('Alt'); await wait(300); };


  const rclick = async (q) => { await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y, { button: 'right' }); await wait(500); };
  // the toolbar, as a person does it: Surface > More > the entry
  const ribbon = async (cmd) => { await page.click('[data-group-menu="Surface"] > summary'); await page.click('[data-group-menu="Surface"] [data-cmd="' + cmd + '"]:visible'); await wait(500); };

  console.log('\nQuick feature template along a curve return, one control');
  await E(() => window.civilcraft.command('curve-return')); await wait(200); await clickAt(await on('oa1', 560)); await clickAt(await on('oa2', 60));
  const rt = await st((s) => s.curveReturns[0].id);
  await E(() => window.civilcraft.project.change('tpl', (s) => { (s.templates ||= []).push({ id: 'tp801', name: 'Lane with slope', kind: 'pavement', params: [], points: [{ code: 'EOP', from: '0', kind: 'slope', dx: 8, slope: -0.02, top: true }, { code: 'DL', from: 'EOP', kind: 'daylight', cut: 2, fill: 3, top: true }], components: [] });
    s.features = [{ id: 'f801', name: 'Main crown', closed: false, use: 'off', pts: [{ x: 470, y: 0, z: 102 }, { x: 560, y: 0, z: 102 }] }, { id: 'f802', name: 'Oak crown', closed: false, use: 'off', pts: [{ x: 500, y: 0, z: 102 }, { x: 503, y: -60, z: 101 }] }]; s.seq = 900; }));
  await wait(500);
  const len = await st((s, p) => p.curveReturn(s.curveReturns[0]).length);
  await ribbon('fl-quickft'); await page.waitForSelector('[data-fq-panel="fl-quickft"]');
  await clickAt(await on(rt, len / 2)); await clickAt(await at(540, 0)); await shot('01-quick-picking.png'); await rclick(await at(530, -40));
  const one = await st((s, p) => { const f = (s.featureTemplates || [])[0]; const it = f && p.graded().items.find((x) => x.id === f.id); return f && { f, problems: it?.problems, stas: (it?.sections || []).map((q) => q.sta) }; });
  ok(one && one.f.line === rt && one.f.noEnd && one.f.ctl.length >= 1 && one.f.ctl.every((r) => r.src === 'f801') && !one.problems?.length, 'right click after one control makes it', one?.f);
  ok(one && [one.f.from, one.f.to].every((v) => one.stas.some((s) => Math.abs(s - v) < 1e-3)), 'a section at each control limit', one && [one.f.from, one.f.to, one.stas]);
  ok(await page.locator('[data-ft="' + one?.f.id + '"]').count() === 1, 'it shows in the curve return properties');
  await E(() => window.civilcraft.project.undo()); await wait(500);
  ok(await st((s) => !s.featureTemplates?.length), 'one undo takes it out');

  console.log('\nTwo controls');
  await ribbon('fl-quickft'); await clickAt(await on(rt, len / 2)); await clickAt(await at(540, 0)); await clickAt(await at(501.9, -45));
  const two = await st((s, p) => { const f = (s.featureTemplates || [])[0]; const it = f && p.graded().items.find((x) => x.id === f.id); const sec = it?.sections || []; const hit = sec.filter((q) => q.sta >= f.from - 1e-4 && q.sta <= f.to + 1e-4).map((q) => { const d = q.det[f.side === 'L' ? 'L' : 'R'].find((x) => x.code === 'EOP'); return d && Math.min(Math.abs(d.y), Math.abs(d.x - 500 + (d.y * 3) / 60)); }); return f && { f, off: Math.max(...hit), problems: it?.problems, dbg: sec.map((q) => { const d = q.det.R.find((x) => x.code === 'EOP'); return [Math.round(q.sta * 100) / 100, Math.round(d.x * 10) / 10, Math.round(d.y * 10) / 10]; }) }; });
  ok(two && new Set(two.f.ctl.map((r) => r.src)).size === 2 && two.off < 0.02 && !two.problems?.length, 'both elements control it, the outer point lies on them', two && [two.off, two.dbg]);
  await E(() => window.civilcraft.view.fit({ minX: 460, maxX: 570, minY: -70, maxY: 15 })); await wait(500); await shot('02-quick-made-2d.png');
  await E(() => window.civilcraft.command('view3d')); await wait(1500); await shot('03-quick-made-3d.png'); await E(() => window.civilcraft.command('view3d')); await wait(700);
  await E(() => window.civilcraft.project.undo()); await wait(400);

  console.log('\nNo end condition: curve return, offset alignment, feature line, a saved drawing');
  const width = (id) => E((i) => { const p = window.civilcraft.project, f = p.state.featureTemplates.find((x) => x.id === i), r = p.featureTemplateRig(f), it = p.graded().items.find((x) => x.id === i); return Math.max(0, ...(it?.sections || []).flatMap((q) => ['L', 'R'].flatMap((k) => q.det[k].map((d) => Math.hypot(d.x - q.det[k][0].x, d.y - q.det[k][0].y))))); }, id);
  const select = async (q, want) => { await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); for (let i = 0; i < 6; i++) { await clickAt(q, { alt: i > 0 }); if (await E(() => window.civilcraft.sel?.id) === want) return true; } return false; };
  for (const [id, q] of [[rt, await on(rt, len / 2)], ['oa1', await on('oa1', 530)], ['f801', await at(545, 0)]]) {
    await E(() => window.civilcraft.view.fit({ minX: 450, maxX: 590, minY: -90, maxY: 20 })); await wait(400);
    ok(await select(id === 'f801' ? await at(545, 0) : await on(id, id === 'oa1' ? 530 : len / 2), id), id + ': picked on the plan', await E(() => window.civilcraft.sel));
    await page.click('[data-ft-apply="' + id + '"]'); await wait(500);
    const ft = await st((s) => s.featureTemplates.at(-1).id);
    await page.selectOption('[data-ft-tpl="' + ft + '"]', 'tp801'); await wait(); await page.click('[data-ap-apply="ft-' + id + '"]'); await wait(700);
    const before = await width(ft);
    await page.click('[data-ft-along="' + ft + '"] > summary'); await wait(200); await page.check('[data-ft-noend="' + ft + '"]'); await wait(700);
    const after = await width(ft);
    ok(before > 9 && Math.abs(after - 8.01) < 0.02 && await st((s) => !s.featureTemplates.at(-1).pend), id + ': the box takes the side slopes off at once', [before, after]);
    await page.uncheck('[data-ft-noend="' + ft + '"]'); await wait(700);
    ok(await width(ft) > 9, id + ': and unticked they come back', await width(ft));
    await page.check('[data-ft-noend="' + ft + '"]'); await wait(500);
  }
  await E(() => window.civilcraft.view.fit({ minX: 450, maxX: 590, minY: -90, maxY: 20 })); await wait(500); await shot('04-noend-2d.png');
  await E(() => window.civilcraft.command('view3d')); await wait(1500); await shot('05-noend-3d.png'); await E(() => window.civilcraft.command('view3d')); await wait(700);
  const saved = await E(() => window.civilcraft.project.serialize ? JSON.stringify(window.civilcraft.project.serialize()) : JSON.stringify(window.civilcraft.project.toJSON()));
  await open(saved); await wait(3000);
  ok(await st((s) => s.featureTemplates?.length === 3 && s.featureTemplates.every((f) => f.noEnd)), 'the saved drawing opens with the box still ticked', await st((s) => s.featureTemplates));
  for (const id of await st((s) => s.featureTemplates.map((f) => f.id))) ok(Math.abs(await width(id) - 8.01) < 0.02, id + ': still no side slope after reopening', await width(id));
  await st((s, p) => p.change('clear', (x) => { delete x.featureTemplates; }));

  console.log('\nCurve returns element styles');
  await E(() => window.civilcraft.view.fit({ minX: 450, maxX: 590, minY: -90, maxY: 20 })); await wait(500);
  ok(await select(await on(rt, len / 2), rt), 'the return is picked');
  const opts = await E(() => [...document.querySelectorAll('select[data-rt-es-es] option')].map((o) => o.textContent));
  ok(['Curve Return Blue', 'Curve Return Red', 'Pavement crown', 'Pavement edge', 'Pavement seam'].every((n) => opts.includes(n)) && !opts.some((n) => /^Offset/.test(n)), 'the list is the curve return styles', opts);
  await page.selectOption('select[data-rt-es-es]', 'Curve Return Red'); await wait(700); await shot('06-curve-return-red.png');
  ok(await st((s) => s.curveReturns[0].es === 'Curve Return Red'), 'the style is kept on the return');
  await E(() => window.civilcraft.command('element-styles')); await wait(800);
  const types = await E(() => [...document.querySelectorAll('[data-es-type] option')].map((o) => o.textContent)); ok(types.includes('Curve returns'), 'Element styles lists the type', types.slice(0, 20)); await shot('07-element-styles.png');
  await page.keyboard.press('Escape'); await E(() => document.querySelector('#cv-es [data-es-close], .cv-es [data-es-close]')?.click()); await wait(300);

  console.log('\nBoundary from outside elements');
  const ln = (id, a, b) => ({ id, name: id, closed: false, use: 'off', pts: [{ x: a[0], y: a[1], z: 100 }, { x: b[0], y: b[1], z: 100 }] });
  const sq = async (gap) => { await E((L) => window.civilcraft.project.change('sq', (s) => { s.features = L; s.seq = 950; delete s.curveReturns; delete s.featureGroups; delete s.offsetAlignments; s.alignments = []; }), [ln('f901', [0, 0], [100, 0]), ln('f902', [100, 0], [100, 100]), ln('f903', [100, 100], [0, 100]), ln('f904', [0, 100], [0, gap]), ln('f905', [50, 0], [50, 100])]); await E(() => window.civilcraft.view.fit({ minX: -20, maxX: 120, minY: -20, maxY: 120 })); await wait(600); };
  const pickAll = async () => { for (const [x, y] of [[30, 0], [100, 50], [30, 100], [0, 60], [50, 40]]) await clickAt(await at(x, y)); };
  await sq(0); await ribbon('fl-boundary'); await pickAll(); await shot('08-boundary-picking.png'); await rclick(await at(70, 60));
  const b1 = await st((s) => s.features.find((f) => f.construction && f.closed));
  ok(b1 && b1.pts.length >= 4, 'right click makes a closed construction line', b1);
  await E((id) => { const c = window.civilcraft; c.project.change('g', (s) => { s.featureGroups = [{ id: 'fg990', name: 'G', on: true, members: s.features.filter((f) => !f.construction).map((f) => ({ kind: 'line', id: f.id })), boundary: id }]; }); }, b1?.id); await wait(500);
  const g = await st((s, p) => { const B = p.groupBuilt(s.featureGroups[0]); return { n: B.stats?.triangles, outer: B.outer?.length, notes: B.notes, problems: B.problems }; });
  ok(g.n > 0 && g.outer > 0, 'a feature group takes it as its boundary', g);
  await sq(2); await ribbon('fl-boundary'); await pickAll(); await page.keyboard.press('Enter'); await wait(600);
  ok(await page.locator('[data-fq-result="gaps"]').count() === 1 && await page.locator('[data-fq-gaps] li').count() === 1 && await st((s) => !s.features.some((f) => f.construction)), 'a 2 ft gap is listed and nothing is made yet', await page.locator('[data-fq-body]').textContent().catch(() => ''));
  await shot('09-boundary-gap.png'); await page.click('[data-fq-join]'); await wait(500);
  ok(await st((s) => s.features.some((f) => f.construction && f.closed)), 'the button makes it');
  await sq(30); await ribbon('fl-boundary'); await pickAll(); await page.keyboard.press('Enter'); await wait(600);
  ok(await page.locator('[data-fq-result="open"]').count() === 1 && await st((s) => !s.features.some((f) => f.construction)), 'a 30 ft gap: said, nothing made');
  await shot('10-boundary-open.png'); await page.click('[data-fq-close]'); await wait(300);
  console.log('\nThe made boundary on a terrain, and an alignment as the source of a quick template');
  await sq(0); await ribbon('fl-boundary'); await pickAll(); await page.keyboard.press('Enter'); await wait(600);
  await E(() => window.civilcraft.project.change('tn', (s) => { s.terrains = [{ id: 'tn990', name: 'T', on: true, features: ['f901', 'f902', 'f903', 'f904', 'f905'], points: [], boundary: null, holes: [] }]; }));
  const made = await st((s) => s.features.find((f) => f.construction && f.closed)?.id);
  await select(await at(100, 30), made);
  await E(() => window.civilcraft.command('terrains')); await page.waitForSelector('[data-tn="tn990"]');
  await page.click('[data-tn="tn990"] summary', { button: 'right' }); await shot('11-terrain-menu.png');
  await page.click('[data-tn-act="boundary-sel"]'); await wait(700);
  const tn = await st((s, p) => { const x = s.terrains[0]; const B = p.terrainBuilt(x); return { boundary: x.boundary, tris: B.stats?.triangles, outer: B.outer?.length, problems: B.problems }; });
  ok(made && tn.boundary === made && tn.tris > 0, 'the terrain takes the selected boundary', { made, tn });
  await shot('12-terrain-boundary.png');
  await open(FILE); await E(() => window.civilcraft.project.change('c', (s) => { s.features = [{ id: 'f801', name: 'Edge', closed: false, use: 'off', pts: [{ x: 100, y: -20, z: 100 }, { x: 400, y: -20, z: 101 }] }]; s.seq = 960; }));
  await E(() => window.civilcraft.view.fit({ minX: 50, maxX: 450, minY: -60, maxY: 30 })); await wait(600);
  await ribbon('fl-quickft'); await clickAt(await at(150, 0)); await clickAt(await at(250, -20)); await rclick(await at(300, 20));
  const al = await st((s, p) => { const f = (s.featureTemplates || [])[0]; const it = f && p.graded().items.find((x) => x.id === f.id); return f && { line: f.line, from: f.from, to: f.to, problems: it?.problems }; });
  ok(al && al.line === 'a1' && Math.abs(al.from - 100) < 0.1 && Math.abs(al.to - 400) < 0.1 && !al.problems?.length, 'an alignment is the source, over the control element extents', al);
  await shot('13-quick-alignment.png');
  const bad = problems.filter((x) => !/429/.test(x));
  ok(!bad.length, 'no page errors', bad.slice(0, 5));
} finally {
  await browser.close(); admin('down');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
