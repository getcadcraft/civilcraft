#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-curve-templates.mjs — s-3311 (2026-12-25): templates along a curve return, stroking, snap, picking, the corridor outline, on
 * https://getcadcraft.com/lab/civilcraft with the mouse. Run as root:  flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-curve-templates.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), BASE = 'https://getcadcraft.com', TAG = 'ct3311';
const SHOTS = path.join(REPO, 'tmp/shots/s3311b'); fs.mkdirSync(SHOTS, { recursive: true });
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

  console.log('\nA click on the plan goes to Properties');
  await clickAt(await on('oa1', 560)); ok(await page.locator('[data-oa-props="oa1"]').count() === 1, 'an offset alignment that is in no corridor is picked on the plan', await page.locator('[data-oa-props]').count());

  console.log('\nThe curve return, its stroking interval and element style');
  await E(() => window.civilcraft.command('curve-return')); await wait(200); await clickAt(await on('oa1', 560)); await clickAt(await on('oa2', 60));
  ok(await st((s, p) => s.curveReturns?.length === 1 && p.curveReturn(s.curveReturns[0]).ok), 'two clicks make it', await st((s) => s.curveReturns));
  await page.waitForSelector('[data-rt-stroke]'); await page.fill('[data-rt-stroke]', '2'); await page.press('[data-rt-stroke]', 'Tab'); await wait();
  ok(await st((s, p) => s.curveReturns[0].stroke === 2 && p.refLine(s.curveReturns[0].id).pts.length > 18), 'stroking interval 2 ft');
  const styles = await E(() => [...document.querySelectorAll('select[data-rt-es-es] option')].map((o) => o.textContent)); ok(['Pavement crown', 'Pavement edge', 'Pavement seam'].every((n) => styles.includes(n)), 'the three pavement styles are offered', styles.slice(0, 8));

  console.log('\nA feature template along it');
  const rt = await st((s) => s.curveReturns[0].id), len = await st((s, p) => p.curveReturn(s.curveReturns[0]).length);
  await page.click('[data-ft-apply="' + rt + '"]'); await wait(500);
  const ft = await st((s) => (s.featureTemplates || [])[0]?.id); ok(!!ft, 'Apply template adds one');
  if (await page.locator('[data-ft-tpl="' + ft + '"] option[value=""]').count()) { await page.selectOption('[data-ft-tpl="' + ft + '"]', { index: 1 }); await wait(); }
  const apply = async () => { const b = page.locator('[data-ap-apply="ft-' + rt + '"], [data-apply="ft-' + rt + '"]'); if (await b.count() && await b.first().isEnabled()) { await b.first().click(); await wait(500); } };
  const openAlong = async () => { if (!(await page.locator('[data-ft-noend="' + ft + '"]').isVisible())) { await page.click('[data-ft-along="' + ft + '"] > summary'); await wait(200); } };
  await openAlong(); await page.check('[data-ft-noend="' + ft + '"]'); await wait(); await openAlong();
  await page.fill('[data-ft-every="' + ft + '"]', '3'); await page.press('[data-ft-every="' + ft + '"]', 'Enter'); await wait(); await openAlong();
  await page.fill('[data-ft-key-add="' + ft + '"]', '0+07.25'); await page.press('[data-ft-key-add="' + ft + '"]', 'Enter'); await wait(); await openAlong();
  await page.locator('[data-ft-along] [data-sta-pick]').first().click(); await wait(200); await clickAt(await on(rt, len * 0.6)); await openAlong();
  await page.click('[data-ft-pc-add="' + ft + '"]'); await wait(); await openAlong();
  await page.fill('[data-ft-pc-from="' + ft + '"]', '0+10'); await page.press('[data-ft-pc-from="' + ft + '"]', 'Enter'); await wait(); await openAlong();
  await page.fill('[data-ft-pc-to="' + ft + '"]', '0+30'); await page.press('[data-ft-pc-to="' + ft + '"]', 'Enter'); await wait(); await openAlong();
  await page.fill('[data-ft-pc-off="' + ft + '"]', '14'); await page.press('[data-ft-pc-off="' + ft + '"]', 'Enter'); await wait(); await openAlong();
  await page.fill('[data-ft-pc-off2="' + ft + '"]', '18'); await page.press('[data-ft-pc-off2="' + ft + '"]', 'Enter'); await wait();
  await apply();
  const got = await st((s, p) => { const f = s.featureTemplates[0], it = p.graded().items.find((x) => x.id === f.id), sec = it?.sections || it?.shown?.sections || []; return { f, n: sec.length, stas: sec.map((q) => q.sta), w: sec.map((q) => Math.max(...q.det.L.map((d) => Math.hypot(d.x - q.det.L[0].x, d.y - q.det.L[0].y)))), pt: sec.map((q) => { const d = q.det.L.find((x) => x.code === f.ctl[0].code); return d ? Math.hypot(d.x - q.det.L[0].x, d.y - q.det.L[0].y) : null; }), code: f.ctl[0].code, problems: it?.problems }; });
  ok(got.f.noEnd && got.f.every === 3 && got.f.keys?.length === 2 && got.f.ctl?.[0].off === 14 && got.f.ctl[0].off2 === 18 && !got.f.draft && !got.f.pend, 'the panel wrote and applied all of it', got.f);
  ok(got.n > 10 && !got.problems?.length && got.f.keys.every((k) => got.stas.some((s) => Math.abs(s - k) < 1e-5)), 'it is built, with a section at each key station', [got.n, got.problems, got.stas]);
  const wAt = (s) => got.pt[got.stas.findIndex((v) => Math.abs(v - s) < 1e-4)]; ok(Math.abs(wAt(10) - 14) < 0.01 && Math.abs(wAt(30) - 18) < 0.01 && Math.max(...got.w) < 19, 'the point goes from 14 to 18 ft between 0+10 and 0+30 and nothing runs out to the ground', [got.code, wAt(10), wAt(30), Math.max(...got.w)]);
  await openAlong(); await page.locator('[data-ft-along]').scrollIntoViewIfNeeded(); await shot('01-template-along-curve.png');

  console.log('\nSnap, and the object under another');
  await E(() => window.civilcraft.command('select')); await page.locator('[data-plan] canvas').last().focus().catch(() => {}); await page.keyboard.press('Escape'); await page.keyboard.press('l'); await wait(300);
  ok(await E(() => window.civilcraft.tool) === 'feature', 'the Feature line tool is on (L)');
  const q1 = await on(rt, len * 0.25), q2 = await on('oa2', 80);
  await clickAt({ x: q1.x + 4, y: q1.y + 3 }); await clickAt({ x: q2.x + 4, y: q2.y }); await page.keyboard.press('Enter'); await wait(500);
  const fl = await st((s, p) => { const f = (s.features || [])[0]; if (!f) return null; const off = (id, v) => Math.abs(p.lineRef(id).al.stationOffset(v.x, v.y).off); return { a: off(s.curveReturns[0].id, f.pts[0]), b: off('oa2', f.pts[f.pts.length - 1]), z: f.pts.map((v) => v.z) }; });
  ok(fl && fl.a < 1e-3 && fl.b < 1e-3, 'a linear feature snaps to a curve return and to an offset alignment', fl);
  await E(() => window.civilcraft.command('select')); await page.keyboard.press('Escape'); await wait(300);
  const p1 = await on(rt, len * 0.25); const sel = () => E(() => (window.civilcraft.sel ? window.civilcraft.sel.kind + ':' + window.civilcraft.sel.id : ''));
  await clickAt(p1); const first = await sel(); const seen = []; for (let i = 0; i < 4; i++) { await clickAt(p1, { alt: true }); seen.push(await sel()); }
  ok(new Set(seen).size >= 2 && seen[0] !== first, 'Alt+click steps through what is under the pointer', [first, seen]);

  console.log('\nOffset alignment: From picked on the plan');
  await E(() => window.civilcraft.command('offset-alignment')); await wait(300);
  if (await page.locator('[data-oa-explorer]').count() === 0) await clickAt(await at(480, 0));
  await page.waitForSelector('[data-oa-explorer]');
  await E(() => { document.querySelectorAll('[data-oa-al="a1"], [data-oa-item="oa1"]').forEach((d) => { d.open = true; }); }); await wait();
  await page.click('[data-oa-pick="from:oa1"]'); await wait(200); await clickAt(await at(470, 12));
  const fr = await st((s) => s.offsetAlignments[0].from); ok(Math.abs(fr - 470) < 3, 'From station taken from the click', fr);
  await E(() => window.civilcraft.project.undo()); await page.click('[data-oa-close]'); await wait();

  console.log('\nThe intersection corridor: live triangles, an outline with a gap, the terrain template by a click');
  const arcZ = await st((s, p) => p.refLine(s.curveReturns[0].id).pts);
  await E(() => { const c = window.civilcraft; c.project.change('corridor', (s) => {
    const rec = s.curveReturns[0], cr = c.project.curveReturn(rec), A = cr.ends.a, B = cr.ends.b;
    const ln = (id, a, b) => ({ id, name: id, closed: false, use: 'off', construction: true, pts: [{ x: a[0], y: a[1], z: 100 }, { x: b[0], y: b[1], z: 100 }] });
    s.features = [ln('f701', [A.x, A.y], [A.x, 0]), ln('f702', [A.x, 0], [500, 0]), ln('f703', [500, 0], [500.4, B.y]), ln('f704', [500.4, B.y], [B.x - 0.5, B.y])];
    s.featureGroups = [{ id: 'fg900', name: 'Corner', on: true, ix: true, boundary: null, members: [{ kind: 'curve', id: rec.id }, ...s.features.map((f) => ({ kind: 'line', id: f.id }))] }]; s.seq = 901;
  }); });
  await wait(500);
  const corner = await st((s, p) => { const g = s.featureGroups[0], B = p.groupBuilt(g), cr = p.curveReturn(s.curveReturns[0]), c = cr.arcs[0].c; let inside = 0; for (const t of B.surface?.triangles() || []) { const x = (t[0] + t[3] + t[6]) / 3, y = (t[1] + t[4] + t[7]) / 3; if (Math.hypot(x - c.x, y - c.y) < cr.arcs[0].r - 0.3) inside++; } return { notes: B.notes, n: B.stats?.triangles, inside }; });
  ok(corner.n > 3 && corner.inside === 0 && corner.notes.some((x) => /Small gaps/.test(x)), 'the gap is closed and no triangle lies outside the arc', corner);
  await E(() => window.civilcraft.command('intersection-corridors')); await page.waitForSelector('[data-ix-panel]'); await E(() => window.civilcraft.view.fit({ minX: 470, maxX: 560, minY: -60, maxY: 10 })); await wait(500); await shot('02-live-triangles.png');
  await page.locator('[data-ix-template="fg900"]').evaluate((b) => b.click()); await wait(600); await E(() => document.querySelector('[data-ix-close]').click()); await wait(400);
  const tt = await st((s) => s.terrainTemplates?.[0]); if (tt?.draft) { const b = page.locator('[data-tt="' + tt.id + '"]').getByRole('button', { name: /^Apply/ }); if (await b.count()) await b.first().click(); await wait(600); }
  const edge = await st((s, p) => { const R = p.ttRegion(p.ttApplied()[0]); return R ? p.groupOutline('fg900') : null; });
  ok(!!edge, 'the terrain template stands on the corridor', tt);
  if (edge) { const q = await at(515, 0), in_tt = () => E(() => !!document.activeElement?.closest('[data-tt], [data-tt-block]')); let hit = false; for (let i = 0; i < 6 && !hit; i++) { await clickAt(q, { alt: true }); hit = await in_tt(); } ok(hit, 'Alt+click on its shape goes to the terrain template in Properties'); await shot('03-terrain-template.png'); }

  const bad = problems.filter((x) => !/429/.test(x));
  ok(!bad.length, 'no page errors', bad.slice(0, 5));
} finally {
  await browser.close(); admin('down');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
