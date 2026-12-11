#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-project-pc.mjs: 0.14 MW.409 Surfaces > Project curve / Pull curve in the real pages /lab/partcraft and /lab/modelcraft (headless Chromium):
 * steps 1 and 5 of the brief in PartCraft (a circle projected on a half cylinder, trimmed by and lofted from the result), steps 4 and 6, and the
 * commands present in ModelCraft. node tools/nurbs/browser-project-pc.mjs [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/project')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const problems = [];
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 60000 });
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
  await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
  const S = (expr) => page.evaluate('(() => { const s = window.__pcS.session; return ' + expr + '; })()');
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const curve = async (pts) => { await page.click('[data-nurbs-start="curve.points"]'); await page.fill('[data-nurbs-points]', pts); await page.dispatchEvent('[data-nurbs-points]', 'change'); await page.click('[data-nurbs-run]'); };
  const setOpt = async (name, v) => { const sel = `[data-nurbs-opt="${name}"]`; if (await page.evaluate((q) => document.querySelector(q).tagName === 'SELECT', sel)) await page.selectOption(sel, v); else if (typeof v === 'boolean') await (v ? page.check(sel) : page.uncheck(sel)); else { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); } };
  const err = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] [role="alert"], [data-nurbs-panel] .nui-error')].map((e) => e.textContent).join(' '));
  await S('(s.load(null), true)');
  const ids = await page.evaluate(() => {
    const s = window.__pcS.session, N = s.N; let d = N.doc.newDoc();
    const half = N.construct.revolve(N.curve.line([0, 30, 0], [100, 30, 0]), [0, 0, 0], [1, 0, 0], Math.PI).surface;
    const add = (kind, g, name) => { const r = N.doc.add(d, kind, g, { name }); d = r.doc; return r.id; };
    const out = { cyl: add('surface', half, 'Cylinder'), circ: add('curve', N.curve.circle([50, 0, 80], [0, 0, 1], 10), 'Circle'),
      over: add('curve', N.curve.circle([5, 0, 80], [0, 0, 1], 10), 'Edge circle'), far: add('curve', N.curve.circle([500, 0, 80], [0, 0, 1], 10), 'Far circle'),
      other: add('curve', N.curve.circle([50, 0, 20], [0, 0, 1], 25), 'Other circle') };
    s.load(d); return out;
  });
  const runCmd = async (cmd, curve, surf, opts = {}) => {
    await page.click(`[data-nurbs-start="${cmd}"]`);
    for (const [k, v] of Object.entries(opts)) await setOpt(k, v);
    await page.click(`[data-nurbs-pick="${curve}"]`); await page.click(`[data-nurbs-pick="${surf}"]`);
    await page.click('[data-nurbs-run]'); await page.waitForTimeout(400);
  };
  const labels = await page.evaluate(() => ['curve.project', 'curve.pull'].map((c) => document.querySelector(`[data-nurbs-start="${c}"]`)?.textContent.trim()));
  ok(labels[0] === 'Project curve onto surface' && labels[1] === 'Pull curve onto surface', 'both buttons are in the panel: ' + labels.join(' | '));
  const n0 = await S('s.doc.items.length');
  console.log('== 1. circle R10 over a half cylinder R30, project along -Z');
  await runCmd('curve.project', ids.circ, ids.cyl, { along: '-z' });
  ok((await S('s.doc.items.length')) === n0 + 1, 'one new curve; the card says: ' + await note());
  ok(/1 piece\(s\)/.test(await note()) && /tolerance 0\.01/.test(await note()), 'card: 1 piece and the tolerance');
  const m = await S(`(() => { const N = s.N, sf = s.doc.items.find((i) => i.kind === 'surface').surface, it = s.doc.items.at(-1); const c = it.curve; let off = 0, plan = 0; for (let k = 0; k <= 200; k++) { const p = N.curve.point(c, c.knots[c.deg] + (c.knots[c.cvs.length] - c.knots[c.deg]) * k / 200); off = Math.max(off, N.surface.closestPoint(sf, p).d); plan = Math.max(plan, Math.abs(Math.hypot(p[0] - 50, p[1]) - 10)); } const e = N.curve.endsOf(c); return { off, plan, closed: Math.hypot(...e.start.map((x, i) => x - e.end[i])), name: it.name }; })()`);
  ok(m.off < 0.01 && m.plan < 0.01 && m.closed < 1e-9, `closed, on the cylinder (${m.off.toExponential(2)}), covers the circle seen from above (${m.plan.toExponential(2)}), name "${m.name}"`);
  const projId = await S('s.doc.items.at(-1).id');
  await page.screenshot({ path: path.join(OUT, '1-project.png') });
  console.log('== 5. trim the cylinder with the projected curve, loft between it and another curve');
  await page.click('[data-nurbs-start="surface.trimCurve"]'); await page.click(`[data-nurbs-pick="${ids.cyl}"]`); await page.click(`[data-nurbs-pick="${projId}"]`); await page.click('[data-nurbs-run]'); await page.waitForTimeout(400);
  ok(await S(`!!s.doc.items.find((i) => i.id === "${ids.cyl}").trim`), 'Trim by curve worked: the cylinder has a trim (' + (await note()) + ')');
  const ns = await S('s.doc.items.filter((i) => i.kind === "surface").length');
  await page.click('[data-nurbs-start="surface.loft"]'); await page.click(`[data-nurbs-pick="${projId}"]`); await page.click(`[data-nurbs-pick="${ids.other}"]`); await page.click('[data-nurbs-run]'); await page.waitForTimeout(500);
  ok((await S('s.doc.items.filter((i) => i.kind === "surface").length')) === ns + 1, 'Loft between the projected curve and another curve made a surface');
  await page.screenshot({ path: path.join(OUT, '5-trim-loft.png') });
  console.log('== 2. the circle over the border');
  await page.click('[data-nurbs-start="surface.untrim"]'); await page.click(`[data-nurbs-pick="${ids.cyl}"]`); await page.click('[data-nurbs-run]'); await page.waitForTimeout(300);   // a trimmed-away part takes no curve: show the whole surface again
  const n1 = await S('s.doc.items.length');
  await runCmd('curve.project', ids.over, ids.cyl, { along: '-z' });
  ok((await S('s.doc.items.length')) === n1 + 1, 'one open piece: ' + await note());
  const ends = await S(`(() => { const N = s.N, c = s.doc.items.at(-1).curve, e = N.curve.endsOf(c); return [e.start[0], e.end[0]]; })()`);
  ok(Math.abs(ends[0]) < 0.011 && Math.abs(ends[1]) < 0.011, 'both ends on the border x = 0: ' + ends.map((x) => x.toFixed(4)));
  console.log('== 4. pull the circle');
  const n2 = await S('s.doc.items.length');
  await runCmd('curve.pull', ids.other, ids.cyl, {});
  ok((await S('s.doc.items.length')) === n2 + 1 && /Pull curve onto surface: 1 piece/.test(await note()), 'Pull made one curve: ' + await note());
  console.log('== several curves in one run');
  const n2b = await S('s.doc.items.length');
  await page.click('[data-nurbs-start="curve.project"]'); await setOpt('along', '-z');
  for (const id of [ids.circ, ids.cyl, ids.over]) await page.click(`[data-nurbs-pick="${id}"]`);
  await page.click('[data-nurbs-run]'); await page.waitForTimeout(500);
  ok((await S('s.doc.items.length')) === n2b + 2 && /2 piece\(s\)/.test(await note()), 'a curve, a surface and one more curve: two new curves: ' + await note());
  console.log('== 6. a curve that misses');
  const n3 = await S('s.doc.items.length');
  await runCmd('curve.project', ids.far, ids.cyl, { along: '-z' });
  ok((await S('s.doc.items.length')) === n3, 'nothing added');
  const e6 = await err();
  ok(/does not reach the surface/.test(e6), 'a message in words: ' + e6);
  await page.click('[data-nurbs-undo]').catch(() => {});
  await ctx.close();
  console.log('== ModelCraft: the commands are present');
  const mc = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await mc.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const pm = await mc.newPage();
  pm.on('pageerror', (e) => problems.push('mc pageerror: ' + e.message));
  await pm.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* private window */ } });
  await pm.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await pm.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await pm.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  if (await pm.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await pm.click('#mc-nurbs-h');
  await pm.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
  await pm.click('[data-nurbs-open]');
  await pm.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
  const ml = await pm.evaluate(() => ['curve.project', 'curve.pull'].map((c) => document.querySelector(`[data-nurbs-start="${c}"]`)?.textContent.trim()));
  ok(ml[0] === 'Project curve onto surface' && ml[1] === 'Pull curve onto surface', 'ModelCraft has both commands: ' + ml.join(' | '));
  await pm.screenshot({ path: path.join(OUT, 'mc-panel.png') });
  await mc.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
