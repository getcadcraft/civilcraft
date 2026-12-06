#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-stair-detail.mjs: MW.81 stairs drawn per view, in the real page, /lab, headless:
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 400 node tools/bimcraft-test/browser-stair-detail.mjs [--shots <dir>]      run as root
 * A two-level house with a straight stair on the ground floor: the plan as it was before any change (by scale at the drawing scale = the model's own
 * lines), Outline / Simple / Full from the view settings, tread numbers, by scale (1:200, 1:100, 1:20), a duplicated view set to Full (the source stays),
 * a template with Stairs = Outline applied to the upper plan, a save and reopen of the settings, and a PDF export of the plan.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimstairdetail'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-certificate-errors'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, ignoreHTTPSErrors: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const settle = () => page.waitForTimeout(900);
const stat = () => page.evaluate(() => {
  const sc = window.bimcraftRes.api.pv().scene, y = sc.symbols.find((x) => x.thin && x.lines && x.key && !x.mark && x.poly && x.lines.length > 3 && /stair|\d+/.test(String(x.key)) && x.lines.length);
  const st = sc.symbols.filter((x) => x.poly && x.thin && x.dashed && x.lines)[0];
  const n = (l) => (l || []).length;
  return { mode: st?.stairDetail || 'now', cut: n(st?.lines), below: n(st?.thin), above: n(st?.dashed), labels: (sc.labels || []).map((l) => l.text).join(','), scale: sc.scale, stairSymbols: sc.symbols.filter((x) => x.poly && x.thin && x.dashed && x.lines).length };
});
const hash = () => page.evaluate(() => { const c = window.bimcraftRes.api.pv().canvas; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0; return h; });
const openRange = async (guid, copyBtn = null) => {
  await page.evaluate(([g, c]) => (document.querySelector(c ? `[data-pb-cpedit="${c}"]` : `[data-pb-range="${g}"]`)).click(), [guid, copyBtn]);
  if (copyBtn) { await page.waitForSelector('[data-cp-range]'); await page.click('[data-cp-range]'); }
  await page.waitForSelector('[data-pv-dialog]');
};
const setStairs = async (guid, { detail, numbers, scale, copy = null, text, brk, above } = {}) => {
  await openRange(guid, copy);
  if (detail) await page.selectOption('[data-pv-stairs-detail]', detail);
  if (numbers) await page.selectOption('[data-pv-stairs-numbers]', numbers);
  if (scale !== undefined) await page.selectOption('[data-pv-scale]', String(scale));
  if (text !== undefined) await page.setChecked('[data-pv-stairs-text]', text);
  if (brk !== undefined) await page.setChecked('[data-pv-stairs-break]', brk);
  if (above !== undefined) await page.setChecked('[data-pv-stairs-above]', above);
  await page.click('[data-pv-ok]');
  await page.waitForTimeout(1200);
};
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Stair house'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  const L = await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), RS = await import('/assets/apps/bimcraft/dev/res-stair.js');
    const A = window.bimcraftRes.api, levels = OPS.snapshotModel(A.ed()).levels;
    A.commit(OPS.drawWalls({ storey: levels[0].guid, segs: [{ a: [0, 0], b: [7000, 0] }, { a: [7000, 0], b: [7000, 4000] }, { a: [7000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700 }), { label: 'Walls' });
    A.commit(RS.placeStair({ level: levels[0].guid, kind: 'straight', start: [1000, 1500], angle: 0, width: 1000, railings: 'both' }), { label: 'Stair' });
    return levels.map((l) => l.guid);
  });
  await page.waitForTimeout(1800);
  // the stair of a ground-floor plan is cut at 1200 by default: a plan view must exist for the settings to be saved
  await page.evaluate(() => document.querySelector('.bc-pb details:not([open]) summary')?.click());
  const base = await stat();
  ok(base.mode === 'now' && base.stairSymbols === 1 && base.cut > 0 && base.below > 0 && base.above > 0, '1 before any change: the stair is drawn as before (by scale, drawing scale)', base);
  const baseHash = await hash();
  await shot('1-before');

  console.log('== 2 Outline, Simple, Full');
  await setStairs(L[0], { detail: 'outline' });
  const o = await stat();
  ok(o.cut > 0 && o.below > 0 && o.above === 0 && !o.labels, 'outline: footprint and arrow only', o);
  await shot('2-outline');
  await setStairs(L[0], { detail: 'simple' });
  const s = await stat();
  ok(s.cut > o.cut && s.above > 0 && s.below > o.below, 'simple: treads, arrow, break line', s);
  await shot('2-simple');
  await setStairs(L[0], { detail: 'full' });
  const f = await stat();
  ok(f.below > s.below && f.above > s.above, 'full: nosings, dashed upper part, stringers, railing lines', f);
  await shot('2-full');

  console.log('== 3 Tread numbers');
  await setStairs(L[0], { numbers: 'fifth' });
  const n5 = await stat();
  ok(n5.labels === '5,10,15', 'every fifth: 5,10,15', n5.labels);
  await setStairs(L[0], { numbers: 'ends' });
  const ne = await stat();
  ok(ne.labels === '1,15', 'first and last: two numbers', ne.labels);
  await shot('3-numbers');
  await setStairs(L[0], { numbers: 'none', detail: 'scale' });
  const back = await stat();
  ok(back.mode === 'now' && (await hash()) === baseHash, 'by scale again: the plan is pixel for pixel the one from before', back);

  console.log('== 4 By scale');
  const byScale = async (scale) => { await setStairs(L[0], { detail: 'scale', scale }); return stat(); };
  const r200 = await byScale(384), r100 = await byScale(96), r20 = await byScale(24);
  ok(r200.mode === 'outline' && r200.above === 0 && r200.below === o.below, '1/32\" = 1 ft (ratio 384, the list is imperial) is outline', r200);
  ok(r100.mode === 'simple' && r100.cut === s.cut && r100.above === s.above, 'ratio 96 (1/8\" = 1 ft) is simple', r100);
  ok(r20.mode === 'full' && r20.below === f.below && r20.above === f.above, 'ratio 24 (1/2\" = 1 ft) is full', r20);
  await shot('4-scale-20');
  await setStairs(L[0], { detail: 'scale', scale: 0 });

  console.log('== 5 Duplicate the view, set the copy to Full');
  await setStairs(L[0], { detail: 'outline' });
  await page.evaluate((g) => document.querySelector(`[data-pb-dup="plan:${g}"]`).click(), L[0]);
  await page.waitForTimeout(600);
  const dlg = await page.$('dialog:has([data-dup-name]), dialog:has(input[type=text])');
  ok(!!dlg, 'the duplicate dialog opens');
  if (dlg) {
    const nm = await dlg.$('input[type=text]'); if (nm) await nm.fill('Stair copy');
    const own = await dlg.$('input[type=radio][value="own"]'); if (own) await own.check();
    await dlg.evaluate((d) => (d.querySelector('[data-dup-ok], button[type=submit], [data-ok]'))?.click());
    await page.waitForTimeout(1200);
  }
  const cid = await page.evaluate(() => document.querySelector('[data-pb-copy]')?.getAttribute('data-pb-copy'));
  const cinfo = await page.evaluate(() => { const r = document.querySelector('[data-pb-copy]'); return r ? { mode: r.getAttribute('data-pb-copymode'), btn: !!document.querySelector('[data-pb-cpedit]') } : null; });
  ok(!!cid && cinfo?.mode === 'own' && cinfo.btn, 'the copy is listed, an own copy with its settings button', cinfo);
  if (cid) {
    await setStairs(null, { detail: 'full', copy: cid });
    const copyStat = await stat();
    ok(copyStat.below === f.below && copyStat.above === f.above, 'the copy is Full', copyStat);
    await page.evaluate((g) => document.querySelector(`[data-pb-plan="${g}"]`)?.click(), L[0]);
    await page.waitForTimeout(1200);
    const srcStat = await stat();
    ok(srcStat.above === 0 && srcStat.below === o.below, 'the source stays Outline', srcStat);
  }

  console.log('== 6 Template with Stairs = Outline on the upper plan');
  await setStairs(L[0], { detail: 'outline' });
  const tplOk = await page.evaluate(async (g) => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), A = window.bimcraftRes.api;
    A.commit(V.saveTemplate({ name: 'Plain stairs', cut: 1200, top: 0, bottom: 0, depth: 50, hidden: [], scale: 0, stairs: { detail: 'outline' } }), { label: 'Template' });
    A.commit(V.setPlanView(g, { template: 'Plain stairs' }), { label: 'Apply' });
    return /Plain stairs/.test(new TextDecoder('latin1').decode(A.ed().save()));
  }, L[1]);
  ok(tplOk, 'the template is saved in the project', tplOk);
  await page.evaluate((g) => document.querySelector(`[data-pb-plan="${g}"]`)?.click(), L[1]);
  await page.waitForTimeout(1500);
  const up = await stat();
  ok(up.mode === 'outline' && up.stairSymbols === 1 && up.above === 0, 'the upper floor plan, set from the template: its stair is outline', up);
  await shot('6-upper-outline');

  console.log('== 7 PDF and DXF export');
  await page.evaluate((g) => document.querySelector(`[data-pb-plan="${g}"]`)?.click(), L[0]);
  await page.waitForTimeout(800);
  const exp = async (settings) => {
    await setStairs(L[0], settings);
    return page.evaluate(async () => {
      const A = window.bimcraftRes.api, sc = A.pv().scene, P = await import('/assets/apps/bimcraft/dev/model-pdf.js'), C = await import('/assets/apps/bimcraft/dev/plan-cad.js');
      const pdf = P.planPdf(sc, { title: 't', units: 'ftin', paper: 'letter' }), pdfBytes = pdf.bytes || pdf;
      const txt = new TextDecoder('latin1').decode(pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes.buffer || pdfBytes));
      const cad = C.planCad(sc, { units: 'ftin' });
      const dxf = C.cadFile(cad.model || cad, 'dxf'), dtxt = new TextDecoder('latin1').decode(dxf.bytes);
      return { pdfDash: (txt.match(/\[[0-9. ]+\] 0 d/g) || []).length, pdfText: (txt.match(/\((5|10|15)\) Tj/g) || []).length, dxfText: (dtxt.match(/^M?TEXT\s*$/gm) || []).length, dxfLines: (dtxt.match(/^(LINE|LWPOLYLINE)\s*$/gm) || []).length, labels: (sc.labels || []).length };
    });
  };
  const e0 = await exp({ detail: 'full', numbers: 'none' }), e5 = await exp({ detail: 'full', numbers: 'fifth' });
  ok(e5.pdfDash > 0 && e0.pdfDash > 0, 'PDF: the part above the cut is dashed', { e0, e5 });
  ok(e5.pdfText - e0.pdfText === 3, 'PDF: the numbers 5, 10, 15 are printed', { e0, e5 });
  ok(e5.dxfLines > 0 && e5.dxfText - e0.dxfText === 3, 'DXF: the lines are there and the three numbers are text', { e0, e5 });

  console.log('== 8 Save and reload the settings');
  await page.evaluate((g) => document.querySelector(`[data-pb-plan="${g}"]`)?.click(), L[0]);
  await page.waitForTimeout(800);
  await setStairs(L[0], { detail: 'full', numbers: 'fifth' });
  const bytes = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  const file = '/tmp/stair-detail-saved.ifc';
  fs.writeFileSync(file, Buffer.from(bytes));
  const txt = fs.readFileSync(file, 'latin1');
  ok(/StairDetail/.test(txt) && /StairNumbers/.test(txt) && /'full'/.test(txt), 'the saved file carries the setting (StairDetail, StairNumbers)');
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForTimeout(6000);
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Not now')?.click());
  await page.getByRole('button', { name: 'Plan', exact: true }).first().click();
  await page.waitForTimeout(3000);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await shot('8-reload-state');
  const re = await stat();
  ok(re.mode === 'full' && re.labels === '5,10,15', 'after reload: Full and every fifth number are back', re);
  await shot('8-reloaded');
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e));
  try { await shot('error'); } catch { /* none */ }
}
const real = problems.filter((p) => !/favicon|429/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 3));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
