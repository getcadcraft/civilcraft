#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-templates-1203.mjs — FX.779 (s-2408): terrain template zones and shapes, feature templates, in headless Chromium at https://getcadcraft.com/lab/civilcraft
 * (minted test admin, tag tp1203; a project opened from text). Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-templates-1203.mjs
 * Shots in tmp/shots/s2408-templates/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/s2408-templates'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'tp1203'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const sq = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), closed: true, use: 'off', daylight: false, cut: 2, fill: 3 });
const padO = (id, name, x0, y0, x1, y1, z) => ({ id, name, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })), z, cut: 2, fill: 3 });
const EXT = JSON.parse(JSON.stringify({}));
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'tp1203', units: 'ft', points, seq: 900,
  pads: [padO('pd1', 'Pad A', 40, 40, 80, 80, 110)],
  features: [{ id: 'f1', name: 'Island', pts: [{ x: 110, y: 120, z: 101 }, { x: 170, y: 120, z: 101 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 }] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const st = (fn) => E((src) => { const s = window.civilcraft.project.state; return (0, eval)('(' + src + ')')(s); }, fn.toString());
  const zAt = (x, y) => E(([x, y]) => { const p = window.civilcraft.project; return (p.graded().surface || p.eg().surface)?.elevationAt(x, y) ?? null; }, [x, y]);
  const open = async (text = FILE) => {
    await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'tp1203.civilcraft.json'); }, text);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  };
  const sel = (x) => E((i) => { document.activeElement?.blur?.(); window.civilcraft.select(i); }, x).then(() => page.waitForTimeout(400));
  await open();
  const near = (a, b, e = 1e-6) => a !== null && Math.abs(a - b) <= e;


  const csel = async (sel2) => { await E(() => document.activeElement?.blur?.()); await page.waitForTimeout(100); };
  console.log('\nPad zones: gravel on top, topsoil on the slopes');
  await sel({ kind: 'pad', id: 'pd1' });
  await E(() => document.querySelector('[data-zone="both"]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  ok(await page.locator('[data-zone="both"]').count() === 1, 'the pad Properties offer the zones');
  await shot('01-pad-zones.png');
  await page.click('[data-zone="both"]'); await page.waitForTimeout(600);
  let tts = await st((s) => s.terrainTemplates);
  ok(tts?.length === 2 && tts[0].clip.kind === 'top' && tts[1].clip.kind === 'slopes', 'one click made two templates: top and slopes', tts);
  const res = await E(() => window.civilcraft.project.terrainResults().map((r) => ({ n: r.name, a: r.q?.layers?.[0]?.planArea, v: r.q?.layers?.[0]?.volume, m: r.q?.layers?.[0]?.material, p: r.problem })));
  ok(res.length === 2 && Math.abs(res[0].a - 1600) < 40 && Math.abs(res[0].v - 800) < 20, 'gravel on the top: about 1,600 sq ft and 800 cu ft', res);
  ok(Math.abs(res[1].a - 7627) < 150 && !res[1].p, 'topsoil on the slopes: 4,800 + corner arcs 2,827 = about 7,627 sq ft', res);
  await E(() => window.civilcraft.undo?.() ?? window.civilcraft.project.undo());
  await page.waitForTimeout(300);
  ok((await st((s) => (s.terrainTemplates || []).length)) === 0, 'one undo removes both');
  await E(() => window.civilcraft.project.redo?.()); await page.waitForTimeout(300);
  ok((await st((s) => (s.terrainTemplates || []).length)) === 2, 'redo brings them back');
  await E(() => window.civilcraft.command('terrain-templates')); await page.waitForTimeout(500);
  await E(() => document.querySelector('[data-tt]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  ok(await page.locator('[data-tt-shape]').count() >= 2 && await page.locator('[data-tt-mode]').count() >= 2, 'Terrain templates lists the shapes with exterior or interior');
  await shot('02-terrain-templates.png');
  // add an interior shape
  await page.click('[data-tt-shape-add]'); await page.waitForTimeout(500);
  // FX.1070: the new row waits (no shape yet, a hole); choose its shape, then Apply
  const wait0 = await st((s) => s.terrainTemplates[0].pend?.shapes);
  ok(wait0?.length === 2 && wait0[1].hole === true && !wait0[1].clip, 'Add a shape adds an interior shape (a hole) that waits for its shape', wait0);
  const firstShape = await page.locator('[data-tt-shape-n="1"] option').evaluateAll((o) => o.map((x) => x.value).find((v) => v && v !== '__whole' && v !== '__more'));
  await page.selectOption('[data-tt-shape-n="1"]', firstShape); await page.waitForTimeout(300);
  await page.click('[data-tt] [data-ap-apply]'); await page.waitForTimeout(600);
  const shp = await st((s) => s.terrainTemplates[0].shapes);
  ok(shp?.length === 2 && shp[1].hole === true, 'after Apply the template has the interior shape (a hole)', shp);
  await shot('03-shape-hole.png');
  const sections = await E(() => { const p = window.civilcraft.project; return p.terrainResults().map((r) => r.q?.ok); });
  ok(sections.every((x) => x !== undefined), 'quantities still work with a hole');
  // 3D + plan
  await E(() => window.civilcraft.command('view-3d')).catch(() => {}); await page.waitForTimeout(1500); await shot('04-3d.png');

  console.log('\nFeature template on a line');
  await sel({ kind: 'feature', id: 'f1' });
  await E(() => document.querySelector('[data-ft-apply]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  ok(await page.locator('[data-ft-apply]').count() === 1, "the line's Properties have Apply template");
  await shot('05-feature-props.png');
  await page.click('[data-ft-apply]'); await page.waitForTimeout(600);
  let fts = await st((s) => s.featureTemplates);
  ok(fts?.length === 1 && fts[0].line === 'f1', 'a feature template object was made, separate from the line', fts);
  const it = await E(() => { const g = window.civilcraft.project.graded().items.find((x) => x.kind === 'ftemplate'); return g ? { p: g.problems, n: g.sections?.length } : null; });
  ok(it && !it.p.length && it.n > 3, 'it is swept along the line like a corridor', it);
  await page.click('[data-ft-apply]'); await page.waitForTimeout(400);
  ok((await st((s) => s.featureTemplates.length)) === 2, 'several on one line');
  await E(() => document.querySelector('[data-ft-side]')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  await shot('06-feature-templates.png');
  await E(() => window.civilcraft.command('plan-fit')).catch(() => {}); await page.waitForTimeout(500); await shot('07-plan.png');
  // select the template away from the line, remove one
  await page.click('[data-ft-remove]'); await page.waitForTimeout(400);
  ok((await st((s) => s.featureTemplates.length)) === 1 && (await st((s) => s.features.length)) === 1, 'removing a template leaves the line');
  // save and reopen
  const txt = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await open(txt);
  ok((await st((s) => s.featureTemplates.length)) === 1 && (await st((s) => s.terrainTemplates.length)) === 2, 'both survive Save and reopen');
  ok(problems.length === 0, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
