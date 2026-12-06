#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw90.mjs: MW.90, the rest of the drawing while working inside a sheet viewport or a block edited in place. On /lab/cadcraft.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw90.mjs
 * Reads pixels of the drawing canvas (view.base) where a sheet line / the other viewport's content / a block's neighbour sit.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' | ' + JSON.stringify(extra) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'mw90'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
const typeAll = async (...a) => { for (const s of a) await typeCmd(s); };
const settle = (ms = 250) => page.waitForTimeout(ms);
// the darkest value in a 7 × 7 patch of the drawing canvas around CSS point (sx, sy) of the view: 255 = paper, lower = ink
const ink = (sx, sy) => page.evaluate(([sx, sy]) => {
  const v = window.cadcraft.view, d = v.dpr, c = v.base, g = c.getContext('2d');
  const x = Math.round((sx + v.x0) * d) - 3, y = Math.round((sy + v.y0) * d) - 3, im = g.getImageData(Math.max(0, x), Math.max(0, y), 7, 7).data;
  let m = 255; for (let i = 0; i < im.length; i += 4) m = Math.min(m, (im[i] + im[i + 1] + im[i + 2]) / 3); return Math.round(m);
}, [sx, sy]);
// the darkest value over a rectangle (CSS px of the view), looked at every 2nd pixel
const inkBox = (x0, y0, x1, y1) => page.evaluate(([x0, y0, x1, y1]) => {
  const v = window.cadcraft.view, d = v.dpr, g = v.base.getContext('2d');
  const X = Math.max(0, Math.round((Math.min(x0, x1) + v.x0) * d)), Y = Math.max(0, Math.round((Math.min(y0, y1) + v.y0) * d)), W = Math.max(1, Math.round(Math.abs(x1 - x0) * d)), H = Math.max(1, Math.round(Math.abs(y1 - y0) * d));
  const im = g.getImageData(X, Y, W, H).data; let m = 255;
  for (let i = 0; i < im.length; i += 8) m = Math.min(m, (im[i] + im[i + 1] + im[i + 2]) / 3);
  return Math.round(m);
}, [x0, y0, x1, y1]);
const toScreen = (x, y) => page.evaluate(([x, y]) => window.cadcraft.view.toScreen(x, y), [x, y]);
const frame = () => page.evaluate(() => window.cadcraft.view.enteredFrame());
const mode = async (m) => { await page.click(`[data-inside-bar] [data-mode="${m}"]`); await settle(); };
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => !!window.cadcraft?.host?.props && !!window.cadcraft.host.sheetSet);
  await page.evaluate(() => localStorage.removeItem('cadcraft.settings'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft?.host?.props && !!window.cadcraft.host.sheetSet);
  console.log('\n== a sheet: title block line, a note, two viewports');
  await page.evaluate(() => { const { doc } = window.cadcraft; doc.change('mw90 model', () => { doc.add({ type: 'line', x1: -50000, y1: 0, x2: 50000, y2: 0, layer: '0', color: '#000000', lw: 0.8 }); doc.add({ type: 'line', x1: 0, y1: -50000, x2: 0, y2: 50000, layer: '0', color: '#000000', lw: 0.8 }); }); });
  await typeCmd('LAYOUT'); await settle(500);
  const setup = await page.evaluate(() => {
    const { doc, view } = window.cadcraft, lay = doc.layout, vp1 = [...lay.entities.values()].find((e) => e.type === 'viewport');
    // viewport 1 on the left half, a second one on the right half; both show the model. A heavy dark line stands for the title block
    doc.change('mw90', () => {
      doc.update(vp1.id, { ...vp1, x: vp1.x - vp1.w / 4, w: vp1.w / 2.2 }, lay.entities);
      const v2 = { ...vp1, x: vp1.x + vp1.w * 0.27, w: vp1.w / 2.2 }; delete v2.id; doc.add(v2, lay.entities);
      doc.add({ type: 'line', x1: lay.paper.x0 + 10, y1: lay.paper.y0 + 8, x2: lay.paper.x0 + lay.paper.w - 10, y2: lay.paper.y0 + 8, layer: '0', color: '#000000', lw: 0.8 }, lay.entities);
    });
    const vps = [...lay.entities.values()].filter((e) => e.type === 'viewport');
    return { paper: lay.paper, vps: vps.map((e) => ({ id: e.id, x: e.x, y: e.y, w: e.w, h: e.h })) };
  });
  await typeAll('ZOOM', 'E'); await settle(400);
  const [A, B] = setup.vps;
  const titleY = setup.paper.y0 + 8, titleX = setup.paper.x0 + setup.paper.w / 2;
  const pTitle = await toScreen(titleX, titleY);
  const b0 = await toScreen(B.x - B.w / 2, B.y + B.h / 2), b1 = await toScreen(B.x + B.w / 2, B.y - B.h / 2);   // viewport 2 on the sheet
  const bFrame = () => inkBox(b0.x - 2, Math.min(b0.y, b1.y) + 10, b0.x + 2, Math.max(b0.y, b1.y) - 10);          // its left frame edge
  const bContent = () => inkBox(Math.min(b0.x, b1.x) + 8, Math.min(b0.y, b1.y) + 8, Math.max(b0.x, b1.x) - 8, Math.max(b0.y, b1.y) - 8);   // inside it, away from the frame
  const pOut = await toScreen(setup.paper.x0 + 3, setup.paper.y0 + setup.paper.h - 3);   // paper, outside both viewports
  ok((await ink(pTitle.x, pTitle.y)) < 120, 'before entering: the title line is dark', await ink(pTitle.x, pTitle.y));
  const inkB0 = await bFrame(), inkBc0 = await bContent();
  const box = await page.evaluate(() => { const r = window.cadcraft.view.base.getBoundingClientRect(); return { l: r.left, t: r.top }; });
  const pA = await toScreen(A.x, A.y);
  await page.mouse.dblclick(box.l + pA.x, box.t + pA.y); await settle(500);
  ok(await page.evaluate(() => !!window.cadcraft.view.entered), '1. double-click enters viewport 1');
  ok((await page.locator('[data-inside-bar] [role="radio"]').count()) === 3 && (await page.getAttribute('[data-inside-bar] [role="radiogroup"]', 'aria-label')) !== null, 'the banner has a radio group of three');
  ok((await page.getAttribute('[data-inside-bar] [data-mode="show"]', 'aria-checked')) === 'true', 'the default inside a viewport is Show');
  const tShow = await ink(pTitle.x, pTitle.y), bShow = await bFrame(), cShow = await bContent();
  ok(tShow < 120 && bShow === inkB0 && cShow === inkBc0, 'Show: as at the start (title, viewport 2 frame and content unchanged)', { tShow, bShow, cShow, inkB0, inkBc0 });
  const fr = await frame(), fx = Math.min(fr[0].x, fr[2].x), fy = Math.min(fr[0].y, fr[2].y);
  await mode('fade');
  const tF = await ink(pTitle.x, pTitle.y), bF = await bFrame(), cF = await bContent(), fF = await ink(fx, fy + 20);
  ok(tF > tShow + 60, 'Fade: the title line goes pale', { tShow, tF });
  ok(bF > bShow + 20 || bShow > 240, 'Fade: viewport 2\'s frame goes pale', { bShow, bF });
  ok(cF > cShow + 20 || cShow > 240, 'Fade: viewport 2\'s content goes pale', { cShow, cF });
  const aC = await toScreen(A.x, A.y);
  const aShowInk = await page.evaluate(() => 0);
  ok(fF < 200, 'the heavy frame of the entered viewport stays', fF);
  await mode('hide');
  const tH = await ink(pTitle.x, pTitle.y), bH = await bFrame(), cH = await bContent();
  ok(tH > 240 && bH > 240 && cH > 240, 'Hide: title, viewport 2 frame and content are gone', { tH, bH, cH });
  ok((await ink(fx, fy + 20)) < 200, 'Hide: the entered frame is still drawn heavy');
  await mode('show');
  ok((await ink(pTitle.x, pTitle.y)) === tShow && (await bContent()) === cShow, 'Show again: as at the start');
  console.log('\n== EDITFADE');
  await typeAll('EDITFADE', '80');
  const t80 = await ink(pTitle.x, pTitle.y);
  ok(t80 > tF, 'EDITFADE 80: the rest is paler than at the default 70', { t80, tF });
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.settings')).insideFade)) === 80, 'stored: insideFade 80');
  const before = await page.evaluate(() => document.querySelector('[data-cmdlog], [data-log]')?.textContent?.length ?? 0);
  await typeCmd('EDITFADE'); await page.keyboard.press('Escape'); await settle();
  const logTxt = await page.evaluate(() => document.body.innerText);
  ok(/fades by 80%/.test(logTxt), 'EDITFADE alone prints the state');
  console.log('\n== draw, pan, zoom inside; leave');
  await typeAll('L', '3500,1500', '4500,1500', '');
  await page.evaluate(() => window.cadcraft.view.panBy(30, 20)); await settle();
  ok((await ink(pTitle.x, pTitle.y)) > 150, 'after pan: the rest stays faded');
  const nLines = await page.evaluate(() => window.cadcraft.doc.model.size);
  const ff = await frame();
  await page.mouse.dblclick(box.l + pOut.x, box.t + pOut.y); await settle(500);
  ok(await page.evaluate(() => !window.cadcraft.view.entered), 'double-click outside leaves the viewport');
  ok((await ink(pTitle.x, pTitle.y)) < 120, 'back on the sheet: the title line at full strength', await ink(pTitle.x, pTitle.y));
  ok(nLines === 3 && (await page.evaluate(() => window.cadcraft.doc.model.size)) === 3, 'the line drawn inside is in the model', nLines);
  console.log('\n== keyboard');
  await page.mouse.dblclick(box.l + pA.x, box.t + pA.y); await settle(500);
  await mode('show');
  await page.evaluate(() => document.querySelector('[data-inside-bar] [aria-checked="true"]').focus());
  await page.keyboard.press('ArrowRight'); await settle();
  const checked = await page.evaluate(() => [...document.querySelectorAll('[data-inside-bar] [role="radio"]')].map((b) => b.getAttribute('aria-checked')).join());
  ok(checked === 'false,true,false', 'arrow key moves Show → Fade (aria-checked says so)', checked);
  await page.keyboard.press('ArrowRight'); await settle();
  ok((await page.evaluate(() => window.cadcraft.view.insideSet.insideRest)) === 'hide', 'arrow again: Hide');
  console.log('\n== plot while Hide is on (the same PDF as with Show)');
  const plotNow = async () => {
    await page.evaluate(() => { window.__blobs = []; if (!window.__cou) { window.__cou = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { if (b instanceof Blob && b.type === 'application/pdf') window.__blobs.push(b.arrayBuffer().then((ab) => { const txt = new TextDecoder('latin1').decode(new Uint8Array(ab)).replace(/\/(CreationDate|ModDate)\s*\([^)]*\)/g, '').replace(/\/ID\s*\[[^\]]*\]/g, ''); let x = 0; for (let k = 0; k < txt.length; k++) x = (x * 31 + txt.charCodeAt(k)) >>> 0; return { txt, len: txt.length, h: x, pages: (txt.match(/\/Type\s*\/Page[^s]/g) || []).length }; })); return window.__cou(b); }; } });
    await typeCmd('PLOT');
    await page.waitForSelector('[data-plot-save]:not([disabled])', { timeout: 10000 }).catch(() => {});
    await page.click('[data-plot-save]').catch(() => {});
    await settle(2500);
    const out = await page.evaluate(() => Promise.all(window.__blobs));
    await page.evaluate(() => { const d = document.querySelector('[data-plot]'); if (d?.open) d.close(); });
    return out[0] || null;
  };
  const hidePdf = await plotNow();
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.cadcraft.host.settings.insideRest = 'show'; window.cadcraft.host.insideChanged(); });
  const showPdf = await plotNow();
  const diff = (a, b) => { if (!a || !b) return 'none'; let i = 0; while (i < a.txt.length && a.txt[i] === b.txt[i]) i++; return [i, JSON.stringify(a.txt.slice(Math.max(0, i - 40), i + 40)), JSON.stringify(b.txt.slice(Math.max(0, i - 40), i + 40))]; };
  console.log('    PDF while Hide / Show:', JSON.stringify([hidePdf?.len, showPdf?.len]), JSON.stringify(diff(hidePdf, showPdf)));
  ok(hidePdf && showPdf && hidePdf.len > 500 && hidePdf.len === showPdf.len && hidePdf.h === showPdf.h, '4. the PDF made inside the viewport while Hide is on is byte for byte the one made with Show (inside, PLOT draws what the doc has open: the model)', [hidePdf, showPdf]);
  // and the sheet itself, with Hide still chosen: leave, plot, compare with Show
  await page.evaluate(() => { window.cadcraft.host.settings.insideRest = 'hide'; window.cadcraft.host.insideChanged(); });
  await page.mouse.dblclick(box.l + pOut.x, box.t + pOut.y); await settle(500);
  const sheetHide = await plotNow();
  await page.evaluate(() => { window.cadcraft.host.settings.insideRest = 'show'; window.cadcraft.host.insideChanged(); });
  const sheetShow = await plotNow();
  console.log('    sheet PDF Hide / Show:', JSON.stringify([sheetHide, sheetShow]));
  ok(sheetHide && sheetShow && sheetHide.len > 500 && sheetHide.h === sheetShow.h, 'the sheet\'s PDF is the whole sheet and the same with either choice', [sheetHide, sheetShow]);
  await page.evaluate(() => { window.cadcraft.host.settings.insideRest = 'hide'; window.cadcraft.host.settings.insideFade = 80; window.cadcraft.host.insideChanged(); window.cadcraft.host.saveSettings(); });
  console.log('\n== reload keeps the choice; Settings; Reset');
  await page.evaluate(() => window.cadcraft.engine.escape?.());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft?.host?.props && !!window.cadcraft.host.sheetSet);
  ok((await page.evaluate(() => window.cadcraft.view.insideSet.insideRest)) === 'hide', 'after reload: Hide is kept');
  const set = await page.evaluate(() => { const d = document.querySelector('[data-inside-set]'); return d ? { hide: d.querySelector('input[value="hide"]').checked, range: d.querySelector('input[type=range]').value } : null; });
  ok(set && set.hide && set.range === '80', 'Settings shows Hide and 80', set);
  await page.evaluate(() => document.querySelector('[data-inside-set]').closest('dialog, [data-settings]')?.dispatchEvent(new CustomEvent('cc-settings-reset')));
  await settle();
  ok(await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('cadcraft.settings')); return s.insideRest === undefined && s.insideFade === 70; }), 'Reset puts the defaults back');
  console.log('\n== REFEDIT');
  await page.evaluate(() => localStorage.removeItem('cadcraft.settings'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft?.host?.props && !!window.cadcraft.host.sheetSet);
  await typeAll('REC', '0,0', '100,100', 'BLOCK', 'BX', '0,0', 'ALL', '', 'INSERT', 'BX', '300,0');
  await page.keyboard.press('Escape'); await settle();
  const rf = await page.evaluate(() => {
    const { doc, host } = window.cadcraft;
    doc.change('mw90 ref', () => { doc.add({ type: 'insert', block: 'BX', x: 300, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' }); doc.add({ type: 'line', x1: -200, y1: 50, x2: -100, y2: 50, layer: '0', color: '#000000', lw: 0.8 }); });
    const r = doc.all().filter((e) => e.type === 'insert').pop(); host.setSelection(new Set([r.id])); return { id: r.id, blocks: [...doc.blocks.keys()] };
  });
  console.log('    ', JSON.stringify(rf));
  await typeCmd('REFEDIT'); await settle(400);
  const hasRe = await page.evaluate(() => !!window.cadcraft.doc.refEdit);
  ok(hasRe, '5. REFEDIT opens on a block reference');
  if (hasRe) {
    await typeAll('ZOOM', 'E'); await settle(300);
    const pn = await toScreen(-150, 50);
    const iF = await ink(pn.x, pn.y);
    ok(iF > 120 && iF < 245, 'the neighbouring line is faded, as before this row', iF);
    ok((await page.getAttribute('[data-refedit] [data-mode="fade"]', 'aria-checked')) === 'true', 'the banner switch says Fade');
    await page.click('[data-refedit] [data-mode="hide"]'); await settle();
    const blank = await ink(pn.x, pn.y + 60);   // an empty spot (the grid dots give its value)
    ok((await ink(pn.x, pn.y)) >= blank - 3, 'Hide: the neighbour is not drawn (as light as an empty spot)', [await ink(pn.x, pn.y), blank]);
    const snapped = await page.evaluate(() => { const v = window.cadcraft.view; const s = v.snap({ x: -150, y: 50 }, { kinds: new Set(['end', 'mid', 'near']), px: 40 }); return s ? { x: s.x, y: s.y } : null; });
    ok(snapped === null, 'Hide: nothing outside the block is snapped to', snapped);
    await page.click('[data-refedit] [data-mode="fade"]'); await settle();
    const snapped2 = await page.evaluate(() => { const v = window.cadcraft.view; const s = v.snap({ x: -150, y: 50 }, { kinds: new Set(['end', 'mid', 'near']), px: 40 }); return s ? { x: s.x, y: s.y } : null; });
    ok(snapped2 !== null, 'Fade: it can be snapped to', snapped2);
    await typeAll('REFCLOSE', 'D'); await settle(300);
    ok((await ink(pn.x, pn.y)) < 120, 'REFCLOSE: everything is back at full strength', await ink(pn.x, pn.y));
  }
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
console.log('\nconsole errors / page errors: ' + problems.length); for (const p of problems.slice(0, 8)) console.log('  ' + p);
console.log(`\n${pass} passed, ${fail} failed`);
await ctx.close(); await browser.close();
process.exit(fail ? 1 : 0);
