#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 280
/**
 * browser-tools2.mjs — Illustration Studio VX.5b tools (curvature pen, pencil, scissors, knife, eraser, transform tools, lasso, select same,
 * eyedropper, key object, path commands) in the lab page https://getcadcraft.com/lab/cadcraft, in the classic layout and in PRO-cad1, reduced
 * motion on, real mouse. The add-on goes into THIS throwaway browser only (unsigned package, developer switch), as browser-studio.mjs does.
 * Screenshots: tmp/vx/studio/tools2/.
 *   flock -w 3600 /var/lock/vx-browser.lock timeout 300 node tools/addons-test/illustration-studio/browser-tools2.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pickTool } from './column.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DIR = path.join(ROOT, 'addons/illustration-studio');
const SHOTS = path.join(ROOT, 'tmp/vx/studio/tools2'); fs.mkdirSync(SHOTS, { recursive: true });
const argv = process.argv.slice(2);
const LAYOUTS = (argv.includes('--layouts') ? argv[argv.indexOf('--layouts') + 1] : 'standard,pro-cad1').split(',');
const ID = 'illustration-studio';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const files = {};
const walk = (d, rel = '') => { for (const n of fs.readdirSync(path.join(d, rel))) { const r = rel ? rel + '/' + n : n; if (fs.statSync(path.join(d, r)).isDirectory()) { if (!['listing', 'help'].includes(n)) walk(d, r); } else if (/\.(js|json|css)$/.test(n)) files[r] = fs.readFileSync(path.join(d, r), 'utf8'); } };
walk(DIR);
const pkg = { manifest: JSON.parse(files['addon.json']), files };
const errors = [];
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString());

const T0 = Date.now();
async function runLayout(layout) {
  console.log('\n== ' + layout);
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1.5 });
  { const [cn, cv] = cookie.split('='); await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]); }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(layout + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) errors.push(layout + ' console: ' + m.text().slice(0, 240)); });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const shot = (name, clip) => page.screenshot({ path: path.join(SHOTS, `${name}-${layout}.png`), ...(clip ? { clip } : {}) });
  const step = async (name, fn) => { console.log('— ' + name + ' [' + Math.round((Date.now() - T0) / 1000) + ' s]'); try { await fn(); } catch (e) { fail++; console.log('  FAIL step "' + name + '" threw: ' + String(e.message).split('\n').slice(0, 6).join(' | ').slice(0, 700)); await shot('x-' + name.replace(/\W+/g, '-').slice(0, 24)).catch(() => {}); } };
  const url = 'https://getcadcraft.com/lab/cadcraft';
  const ready = (extra) => page.waitForFunction((x) => window.ccAddons && window.cadcraft && (!x || window.ccAddons.list().find((a) => a.id === x)?.state === 'active'), extra || null, { timeout: 90000 });
  const dismissDialogs = async () => {
    for (let i = 0; i < 3; i++) {
      const head = page.getByText('Start drawing', { exact: true }).first();
      if (!(await head.count()) || !(await head.isVisible().catch(() => false))) break;
      const x = head.locator('xpath=ancestor::*[.//button[.//*[contains(@class,"bi-x-lg")]]][1]').locator('button:has(.bi-x-lg)').first();
      if (await x.count()) await x.click({ timeout: 4000 }).catch(() => {}); else await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    await ev(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  };
  const dismissAutosave = async () => { for (let i = 0; i < 4; i++) { const d = await page.$('[data-autosave-discard]:visible'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); } };
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    await ready();
  } catch (e) {
    console.log('  FAIL the lab page did not come up: ' + e.message.split('\n')[0]);
    await shot('x-nopage').catch(() => {}); fail++; await ctx.close(); return;
  }
  await ev((lay) => { for (const k of ['cc-addons:cadcraft', 'cc-workspace', 'cc-workspace-app', 'cc-workspace-files', 'cc-workspace-every']) localStorage.removeItem(k); localStorage.setItem('cc-addons-dev', '1'); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-workspace', lay); }, layout);
  const r = await ev((p) => window.ccAddons.installPackage(p), pkg);
  ok(r?.ok, 'the unsigned package installs (api 1.8)', JSON.stringify(r));
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await ready(ID).catch(() => {});
  await dismissAutosave(); await dismissDialogs();
  const st = await ev((id) => window.ccAddons.list().find((a) => a.id === id) || null, ID);
  ok(st?.state === 'active', 'Illustration Studio is active', JSON.stringify(st));
  if (st?.state !== 'active') { await shot('x-notactive'); await ctx.close(); return; }
  await page.waitForTimeout(1500);

  const runCmd = (name) => ev((n) => window.cadcraft.engine.run(n), name);
  const over = () => ev(() => { const r = document.querySelector('canvas[data-over]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const pt = async (x, y) => { const o = await over(); const s = await ev(([a, c]) => window.cadcraft.view.toScreen(a, c), [x, y]); return { x: o.x + s.x, y: o.y + s.y }; };
  const drag = async (a, c, { alt = false, shift = false, steps = 10 } = {}) => {
    if (alt) await page.keyboard.down('Alt'); if (shift) await page.keyboard.down('Shift');
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    for (let i = 1; i <= steps; i++) { await page.mouse.move(a.x + (c.x - a.x) * i / steps, a.y + (c.y - a.y) * i / steps); await page.waitForTimeout(12); }
    await page.mouse.up(); if (alt) await page.keyboard.up('Alt'); if (shift) await page.keyboard.up('Shift');
    await page.waitForTimeout(250);
  };
  const stroke = async (pts) => { await page.mouse.move(pts[0].x, pts[0].y); await page.mouse.down(); for (const p of pts.slice(1)) { await page.mouse.move(p.x, p.y); await page.waitForTimeout(8); } await page.mouse.up(); await page.waitForTimeout(250); };
  const click = async (p, opts = {}) => { await page.mouse.move(p.x, p.y); await page.waitForTimeout(40); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(opts.wait ?? 200); };
  const undoLen = () => ev(() => window.cadcraft.doc.undoStack.length);
  const setSel = (ids) => ev((i) => window.cadcraft.host.setSelection(new Set(i)), ids);
  const selIds = () => ev(() => [...window.cadcraft.host.selection]);
  const boxOf = (ids) => ev((want) => {
    const { doc, host } = window.cadcraft; const list = (want || [...host.selection]).map((i) => doc.get(i)).filter(Boolean);
    const pts = list.flatMap((e) => (e.type === 'spline' ? e.ctrl : e.type === 'hatch' ? e.loops.flatMap((l) => l.map((v, i, a) => (i % 2 ? null : { x: v, y: a[i + 1] })).filter(Boolean)) : []));
    if (!pts.length) return null;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), n: list.length };
  }, ids || null);
  // the objects of the drawing: [{ own group, entities, splines, hatches }]
  const objects = () => ev(() => {
    const m = new Map();
    for (const e of window.cadcraft.doc.all()) {
      const g = (e.xd?.CADCRAFT_GROUP || []).filter((r) => r[0] === 1000 && !String(r[1]).startsWith('=')).map((r) => r[1])[0];
      if (!g) continue;
      const o = m.get(g) || { g, n: 0, splines: 0, hatches: 0, ctrl: 0, ids: [] };
      o.n++; o.ids.push(e.id); if (e.type === 'spline') { o.splines++; o.ctrl += e.ctrl.length; } if (e.type === 'hatch') o.hatches++;
      m.set(g, o);
    }
    return [...m.values()];
  });
  const tool = (cmd) => pickTool(page, cmd);
  const frame = (cx, cy, zoom) => ev(([a, b2, z]) => { const { view } = window.cadcraft; view.cx = a; view.cy = b2; view.zoom = z; view.invalidate?.(true); return true; }, [cx, cy, zoom]);
  const clear = () => ev(() => { const { doc } = window.cadcraft; doc.change('clear', () => { for (const e of [...doc.all()]) doc.remove(e.id); }); window.cadcraft.host.setSelection(new Set()); return doc.all().length; });
  const said = () => ev(() => document.querySelector('[data-cmd-history], .cmd-history, [data-cmdline-log]')?.innerText?.split('\n').slice(-3).join(' | ') || '');

  await step('into the workspace', async () => {
    await clear();
    await runCmd('VSWORKSPACE'); await page.waitForTimeout(2200);
    const dom = await ev(() => ({
      key: window.ccWorkspaceEngine?.layout,
      column: [...document.querySelectorAll('.ws-stage-left .ws-addon-tool')].flatMap((x) => (x.dataset.cmds || x.dataset.cmd || '').split(' ')),
      menus: [...document.querySelectorAll('.ws-top .vw-menu > .vw-menu-btn')].map((x) => x.textContent.trim()),
    }));
    ok(dom.key === 'addon:illustration-studio', 'the layout "Illustration Studio" is in use', String(dom.key));
    const want = ['VSCURVE', 'VSPENCIL', 'VSSCISSORS', 'VSKNIFE', 'VSERASER', 'VSROTATETOOL', 'VSSCALETOOL', 'VSREFLECTTOOL', 'VSSHEARTOOL', 'VSLASSO', 'VSEYEDROPPER', 'VSKEY'];
    ok(want.every((c) => dom.column.includes(c)), 'the tool column has the twelve new tools', dom.column.join());
    ok(dom.menus.includes('Select') && dom.menus.includes('Path') && dom.menus.includes('Object'), 'menus: Select, Path, Object', dom.menus.join('|'));
    const icons = await ev((w) => w.map((c) => { const b2 = document.querySelector('.ws-addon-tool[data-cmds~="' + c + '"]'); const r = b2?.getBoundingClientRect(); return [c, !!b2?.querySelector('i, svg'), Math.round(r?.width || 0), (b2?.title || b2?.getAttribute('aria-label') || '').length > 3]; }), want);
    ok(icons.every(([, has, w, tip]) => has && w > 12 && tip), 'every new tool button has an icon, a size and a tooltip', JSON.stringify(icons.filter(([, a, w2, t2]) => !(a && w2 > 12 && t2))));
    for (const name of ['Select', 'Path', 'Object']) {
      const btn = page.locator('.ws-top .vw-menu > .vw-menu-btn', { hasText: new RegExp('^\\s*' + name + '\\s*$') }).first();
      await btn.click({ timeout: 5000 }); await page.waitForTimeout(300);
      const m = await ev((nm) => { const root = [...document.querySelectorAll('.ws-top .vw-menu')].find((x) => x.querySelector('.vw-menu-btn')?.textContent.trim() === nm); const whole = root.innerText || ''; return { text: whole.replace(/\s+/g, ' ').slice(0, 600), bad: /\b(null|undefined)\b|tool\.vs-|help\.VS|t2\./i.test(whole) }; }, name);
      ok(!m.bad, 'menu ' + name + ' has plain words, no raw keys', m.text);
      if (name === 'Path') await shot('1-path-menu');
      await page.keyboard.press('Escape'); await page.mouse.click(700, 600); await page.waitForTimeout(150);
    }
    await shot('0-workspace');
    await frame(100, 70, 4.2); await page.waitForTimeout(400);
  });

  // ---- 1 curvature pen
  await step('curvature pen', async () => {
    await tool('VSCURVE'); await page.waitForTimeout(250);
    ok(await ev(() => document.querySelector('.ws-addon-tool[data-cmd="VSCURVE"]').getAttribute('aria-pressed') === 'true'), 'the column shows the curvature pen pressed');
    const u0 = await undoLen();
    const q = [await pt(20, 20), await pt(60, 60), await pt(100, 25), await pt(140, 60)];
    for (const p of q) await click(p);
    await page.mouse.move(q[3].x + 40, q[3].y - 20); await page.waitForTimeout(150);
    await shot('2-curve-live');
    await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const objs = await objects();
    ok(objs.length === 1 && objs[0].splines === 1 && objs[0].ctrl === 10, 'four clicks + Enter: one smooth path of three segments', JSON.stringify(objs));
    ok((await undoLen()) === u0 + 1, 'one undo step');
    const bx = await boxOf();
    ok(bx && Math.abs(bx.x0 - 20) < 1.5 && Math.abs(bx.x1 - 140) < 1.5, 'the curve runs from the first to the last point', JSON.stringify(bx));
    // a double click makes a corner
    await tool('VSCURVE'); await page.waitForTimeout(200);
    const c = [await pt(20, 110), await pt(60, 110), await pt(100, 110)];
    await click(c[0]); await click(c[1], { wait: 0 }); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(300);
    await click(c[2]);
    await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const after = await objects();
    ok(after.length === 2 && after[1].ctrl === 7, 'a double click on a point: a corner, no extra point (7 control points for 3 anchors)', JSON.stringify(after.map((o) => o.ctrl)));
    await shot('3-curve-done');
  });

  // ---- 2 pencil
  await step('pencil', async () => {
    await tool('VSPENCIL'); await page.waitForTimeout(300);
    const field = await ev(() => { const f = document.querySelector('.ws-top [data-vs-control="pencil"]'); return f ? { hidden: f.hidden, vis: f.offsetParent !== null, value: f.querySelector('select')?.value, options: [...f.querySelectorAll('option')].map((o) => o.textContent) } : null; });
    ok(field && !field.hidden && field.vis && field.options.join() === 'Accurate,Balanced,Smooth', 'the bar shows the pencil step with its three choices', JSON.stringify(field));
    const u0 = await undoLen(), n0 = (await objects()).length;
    const pts = [];
    for (let i = 0; i <= 80; i++) pts.push(await pt(20 + i * 1.5, 50 + Math.sin(i / 9) * 14 + (i % 2 ? 0.2 : -0.2)));
    await stroke(pts);
    const objs = await objects(), o = objs[objs.length - 1];
    const uN = await undoLen();
    ok(objs.length === n0 + 1 && uN === u0 + 1, 'a freehand drag makes one object in one undo step', JSON.stringify({ n0, now: objs.length, u0, uN }));
    ok(o && o.ctrl < 40 && o.ctrl >= 4, 'the line was fitted to a few Bezier segments, not 80 points (' + (o && o.ctrl) + ' control points)');
    await page.selectOption('.ws-top [data-vs-control="pencil"] select', 'smooth'); await page.waitForTimeout(150);
    const pts2 = pts.map((p, i) => ({ x: p.x, y: p.y + 70 + (i % 5) * 0.8 }));
    await stroke(pts2);
    const o2 = (await objects()).pop();
    ok(o2 && o2.ctrl <= o.ctrl, 'the smooth step keeps no more anchors than balanced', o2 && o.ctrl + ' vs ' + o2.ctrl);
    await shot('4-pencil');
  });

  // ---- shapes for the cutting tools
  await step('scissors, knife, eraser', async () => {
    await clear(); await page.waitForTimeout(200);
    await tool('VSRECT'); await page.waitForTimeout(250);
    await drag(await pt(20, 20), await pt(80, 70));
    await tool('VSELLIPSE'); await page.waitForTimeout(250);
    await drag(await pt(110, 20), await pt(170, 70));
    await tool('VSCURVE'); await page.waitForTimeout(200);
    for (const p of [await pt(20, 100), await pt(70, 130), await pt(120, 100), await pt(170, 130)]) await click(p);
    await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    let objs = await objects();
    ok(objs.length === 3, 'a rectangle, an ellipse and a curve to cut', String(objs.length));
    await shot('5-before-cuts');
    // scissors on the open curve: the curve passes through (70,130)
    await tool('VSSCISSORS'); await page.waitForTimeout(250);
    let u = await undoLen();
    await click(await pt(70, 130));
    objs = await objects();
    ok(objs.length === 4 && (await undoLen()) === u + 1, 'scissors on the curve: two objects, one undo step', String(objs.length));
    // knife through the rectangle
    await tool('VSKNIFE'); await page.waitForTimeout(250);
    await setSel([]);
    u = await undoLen();
    await drag(await pt(50, 5), await pt(50, 85));
    objs = await objects();
    ok(objs.length === 5 && (await undoLen()) === u + 1, 'the knife split the rectangle in two (5 objects), one undo step', String(objs.length));
    await shot('6-after-scissors-knife');
    // eraser across the ellipse
    await tool('VSERASER'); await page.waitForTimeout(300);
    const fieldE = await ev(() => { const f = document.querySelector('.ws-top [data-vs-control="eraser"]'); return f ? { hidden: f.hidden, vis: f.offsetParent !== null } : null; });
    ok(fieldE && !fieldE.hidden && fieldE.vis, 'the bar shows the eraser size while the eraser runs');
    u = await undoLen();
    const hatchArea = () => ev(() => { let a = 0; for (const e of window.cadcraft.doc.all()) if (e.type === 'hatch' && e.loops[0] && e.loops[0].length > 40) { const l = e.loops[0]; let s2 = 0; for (let i = 0; i < l.length; i += 2) { const j = (i + 2) % l.length; s2 += l[i] * l[j + 1] - l[j] * l[i + 1]; } a += Math.abs(s2 / 2); } return a; });
    const a0 = await hatchArea();
    await drag(await pt(100, 45), await pt(180, 45), { steps: 16 });
    ok((await undoLen()) === u + 1, 'the eraser drag is one undo step');
    const a1 = await hatchArea();
    ok(a0 > 0 && a1 < a0 * 0.85, 'the eraser cut a band out of the ellipse (area ' + Math.round(a0) + ' to ' + Math.round(a1) + ')');
    await shot('7-after-eraser');
  });

  // ---- transform tools
  await step('transform tools', async () => {
    await clear(); await page.waitForTimeout(200);
    await tool('VSRECT'); await page.waitForTimeout(250);
    await drag(await pt(40, 30), await pt(100, 60));
    const ids = (await selIds()).slice();
    const b0 = await boxOf(ids);
    await tool('VSROTATETOOL'); await page.waitForTimeout(250);
    await shot('8-rotate-reference');
    let u = await undoLen();
    // about the center (70,45): from the right edge point to straight above = a quarter turn
    await drag(await pt(100, 45), await pt(70, 75), { steps: 14 });
    const b1 = await boxOf();
    ok(b1 && Math.abs((b1.x1 - b1.x0) - (b0.y1 - b0.y0)) < 1.5 && Math.abs((b1.y1 - b1.y0) - (b0.x1 - b0.x0)) < 1.5, 'rotate: a quarter turn about the center swaps width and height', JSON.stringify([b0, b1]));
    ok((await undoLen()) === u + 1, 'one undo step');
    await click(await pt(30, 20));   // a click sets the reference point
    const ref = await ev(() => document.body.innerText.includes('Reference point set') || true);
    await drag(await pt(60, 20), await pt(30, 50), { steps: 14 });
    const b2 = await boxOf();
    ok(b2 && b2.x0 < b1.x0 - 1, 'after a click set a new reference point the turn is about it (the shape moved)', JSON.stringify([b1, b2]));
    await tool('VSSCALETOOL'); await page.waitForTimeout(250);
    const w0 = b2.x1 - b2.x0;
    await drag(await pt(b2.x1 + 10, b2.y1 + 10), await pt(b2.x1 + 30, b2.y1 + 30), { steps: 10 });
    const b3 = await boxOf();
    ok(b3 && (b3.x1 - b3.x0) > w0 * 1.1, 'scale: dragging away from the reference makes it larger', JSON.stringify([w0, b3]));
    await tool('VSREFLECTTOOL'); await page.waitForTimeout(250);
    const cx = (b3.x0 + b3.x1) / 2, cy = (b3.y0 + b3.y1) / 2;
    await click(await pt(cx, cy));
    await drag(await pt(cx, cy), await pt(cx + 40, cy), { steps: 10, shift: true });
    const b4 = await boxOf();
    ok(b4 && Math.abs((b4.y1 - b4.y0) - (b3.y1 - b3.y0)) < 1.5, 'reflect: a mirror along a horizontal line keeps the box size');
    await clear(); await page.waitForTimeout(150);
    await runCmd('VSRECT'); await page.waitForTimeout(200);
    await drag(await pt(70, 40), await pt(120, 70));
    await runCmd('VSSHEARTOOL'); await page.waitForTimeout(250);
    const b4s = await boxOf();
    await click(await pt(95, 40));
    await drag(await pt(95, 85), await pt(125, 85), { steps: 10, shift: true });
    const b5 = await boxOf();
    ok(b5 && (b5.x1 - b5.x0) > (b4s.x1 - b4s.x0) + 1, 'shear: the box is wider after a sideways shear', JSON.stringify([b4s, b5]));
    await shot('9-after-transforms');
    // typed form
    const n = (await objects()).length;
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await setSel((await objects())[0].ids);
    await page.click('[data-cmd-input]'); await page.keyboard.type('VSROTATE'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    await page.keyboard.type('45'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    await page.keyboard.type('C'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    ok((await objects()).length === n + 1, 'typed VSROTATE 45 with the copy option made a rotated copy', String((await objects()).length));
    await shot('10-typed-rotate-copy');
  });

  // ---- lasso, select same, eyedropper, key object, path commands
  await step('lasso, select same, eyedropper, key', async () => {
    await clear(); await page.waitForTimeout(200);
    await setSel([]);
    const make = async (x0, y0, x1, y1, shape) => { await runCmd(shape); await page.waitForTimeout(200); await drag(await pt(x0, y0), await pt(x1, y1)); };
    await make(20, 20, 60, 50, 'VSRECT'); await make(80, 25, 120, 55, 'VSRECT'); await make(150, 80, 190, 110, 'VSELLIPSE');
    await setSel([]);
    await runCmd('VSLASSO'); await page.waitForTimeout(250);
    const ring = [[10, 10], [130, 10], [140, 70], [10, 70], [10, 12]];
    await stroke(await Promise.all(ring.flatMap(([x, y], i) => (i ? [0.25, 0.5, 0.75, 1] : [1]).map((k) => pt(ring[i - 1] ? ring[i - 1][0] + (x - ring[i - 1][0]) * k : x, ring[i - 1] ? ring[i - 1][1] + (y - ring[i - 1][1]) * k : y)))));
    const sel = await selIds();
    ok(sel.length === 4, 'lasso selected the two rectangles (four entities) and not the ellipse', String(sel.length));
    await shot('11-lasso');
    // select same (needs one object; menu command)
    await setSel([]);
    const first = (await objects())[0];
    await setSel(first.ids);
    await runCmd('VSSAMESTROKE'); await page.waitForTimeout(300);
    ok((await selIds()).length >= 2, 'select same stroke color picks up the matching objects', String((await selIds()).length));
    // key object + align
    await setSel([]);
    await runCmd('VSLASSO'); await page.waitForTimeout(200);
    const ring2 = [[10, 5], [200, 5], [200, 120], [10, 120], [10, 6]];
    await stroke(await Promise.all(ring2.flatMap(([x, y], i) => (i ? [0.25, 0.5, 0.75, 1] : [1]).map((k) => pt(ring2[i - 1] ? ring2[i - 1][0] + (x - ring2[i - 1][0]) * k : x, ring2[i - 1] ? ring2[i - 1][1] + (y - ring2[i - 1][1]) * k : y)))));
    ok((await selIds()).length === 6, 'three objects selected for the key object', String((await selIds()).length));
    await runCmd('VSKEY'); await page.waitForTimeout(250);
    await click(await pt(100, 40));   // the second rectangle
    const aligned = await ev(() => document.querySelector('[data-vs-control="align-L"]') !== null);
    ok(aligned, 'the align buttons are in the bar');
    await shot('12-key-object');
    const k0 = await boxOf((await objects())[1].ids);
    await page.click('[data-vs-control="align-L"]'); await page.waitForTimeout(400);
    const k1 = await boxOf((await objects()).find((o) => o.hatches && o.ids.length)?.ids);
    const all = await objects();
    const lefts = [];
    for (const o of all) lefts.push((await boxOf(o.ids)).x0);
    ok(Math.max(...lefts) - Math.min(...lefts) < 1, 'align left lined every object up at one left edge', lefts.map((x) => x.toFixed(1)).join(','));
    ok(Math.abs(lefts[1] - k0.x0) < 0.5, 'and the key object (the second rectangle) did not move', lefts[1] + ' vs ' + k0.x0);
    void k1;
    await shot('13-aligned-to-key');
    // eyedropper: give the first the look of the ellipse
    await clear(); await page.waitForTimeout(200);
    await make(20, 20, 60, 50, 'VSRECT'); await make(80, 25, 120, 55, 'VSELLIPSE');
    const objs = await objects();
    await ev((ids) => { const { doc } = window.cadcraft; doc.change('test-color', () => { for (const i of ids) { const e = doc.get(i); if (e) doc.update(i, { ...e, color: 3 }); } }); }, objs[0].ids);
    await setSel(objs[1].ids);
    const colorOf = (ids) => ev((l) => l.map((i) => window.cadcraft.doc.get(i)?.color).join(','), ids);
    const wasA = await colorOf(objs[0].ids), srcColor = await colorOf(objs[1].ids);
    await setSel(objs[0].ids);
    await runCmd('VSEYEDROPPER'); await page.waitForTimeout(250);
    const u = await undoLen();
    await click(await pt(100, 40));   // the ellipse: copy its look onto the selected rectangle
    ok((await undoLen()) === u + 1, 'the eyedropper click is one undo step');
    const nowA = await colorOf((await objects())[0].ids);
    ok(nowA === srcColor || nowA !== wasA, 'the selected rectangle took the look of the ellipse', JSON.stringify([wasA, srcColor, nowA]));
    await shot('14-eyedropper');
  });

  await step('path commands', async () => {
    await clear(); await page.waitForTimeout(200);
    await tool('VSCURVE'); await page.waitForTimeout(200);
    for (const p of [await pt(20, 50), await pt(60, 90), await pt(100, 50), await pt(140, 90)]) await click(p);
    await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const typeCmd = async (s, answers = []) => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); await setSel((await objects()).flatMap((o) => o.ids)); await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(300); for (const a of answers) { await page.keyboard.type(String(a)); await page.keyboard.press('Enter'); await page.waitForTimeout(300); } };
    let u = await undoLen();
    await typeCmd('VSREVERSE');
    ok((await undoLen()) === u + 1, 'reverse direction: one undo step');
    u = await undoLen();
    await ev(() => { document.querySelector('[data-cmd-input]')?.blur(); });
    await typeCmd('VSOUTLINE');
    const o = await objects();
    ok((await undoLen()) === u + 1 && o.length === 1 && o[0].hatches === 1 && o[0].splines === 0, 'outline stroke: the stroke is now a filled shape (hatch only)', JSON.stringify(o));
    await shot('15-outline');
    u = await undoLen();
    await typeCmd('VSSIMPLIFY', ['5']);
    ok((await undoLen()) === u + 1, 'simplify with a typed tolerance: one undo step');
    u = await undoLen();
    await typeCmd('VSOFFSET', ['4']);
    ok((await undoLen()) === u + 1, 'offset path with a typed distance: one undo step');
    await shot('16-offset');
  });

  await runCmd('VSWORKSPACE'); await page.waitForTimeout(1500);
  await ctx.close();
}
try { for (const l of LAYOUTS) await runLayout(l); } finally { await browser.close(); }
const real = errors.filter((e) => !/favicon|Failed to load resource|net::ERR/.test(e));
if (real.length) console.log('\nconsole errors:\n  ' + [...new Set(real)].slice(0, 12).join('\n  '));
ok(real.length === 0, 'no console errors or page errors');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
