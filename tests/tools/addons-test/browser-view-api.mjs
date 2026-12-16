#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 240
/**
 * browser-view-api.mjs — lane VX.4 (add-on API 1.8: api.view, api.overlay, api.pointer.tool, api.draworder, api.fills) in the lab page
 * https://getcadcraft.com/lab/cadcraft, in the classic interface style and in PRO-cad1, reduced motion on. The test add-on
 * tools/addons-test/cadcraft-view/viewtest goes into THIS throwaway browser only, as an unsigned package with the developer switch on
 * (localStorage cc-addons-dev). Screenshots: tmp/vx/view/.
 *   flock /var/lock/cmp-browser.lock node tools/addons-test/browser-view-api.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIX = path.join(ROOT, 'tools/addons-test/cadcraft-view/viewtest');
const SHOTS = path.join(ROOT, 'tmp/vx/view'); fs.mkdirSync(SHOTS, { recursive: true });
const argv = process.argv.slice(2);
const LAYOUTS = (argv.includes('--layouts') ? argv[argv.indexOf('--layouts') + 1] : 'standard,pro-cad1').split(',');
const ID = 'test.viewtest';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const FIX_ROOT = path.join(ROOT, 'tools/addons-test/cadcraft-view');
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString());
const errors = [];

async function runLayout(layout) {
  console.log('\n== ' + layout);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1100 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const [cn, cv] = cookie.split('=');
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(layout + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) errors.push(layout + ' console: ' + m.text().slice(0, 200)); });
  // the test add-on is served as the lab's addons/ folder by request interception (as browser-workspace.mjs does)
  const FIXED = new Set(['index.json', ...fs.readdirSync(FIX_ROOT).filter((d) => fs.statSync(path.join(FIX_ROOT, d)).isDirectory())]);
  await page.route(/\/assets\/apps\/cadcraft\/dev\/addons\/([^?]+)(\?.*)?$/, async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^.*\/dev\/addons\//, ''));
    if (!FIXED.has(rel.split('/')[0])) return route.continue();
    const f = path.join(FIX_ROOT, rel);
    if (!f.startsWith(FIX_ROOT + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    await route.fulfill({ status: 200, contentType: f.endsWith('.json') ? 'application/json' : 'text/javascript', body: fs.readFileSync(f) });
  });
  const url = 'https://getcadcraft.com/lab/cadcraft' + (layout === 'standard' ? '' : '?workspace=' + layout);
  await page.goto(url, { waitUntil: 'load', timeout: 40000 });
  await page.evaluate((lay) => { for (const k of ['cc-addons:cadcraft', 'cc-workspace', 'cc-workspace-app', 'cc-workspace-files', 'cc-workspace-every']) localStorage.removeItem(k); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-tours', 'off'); if (lay === 'standard') localStorage.setItem('cc-workspace', 'standard'); }, layout);
  await page.reload({ waitUntil: 'load', timeout: 40000 });
  await page.waitForFunction(() => window.ccAddons && window.cadcraft && window.ccAddons.list().some((a) => a.id === 'test.viewtest' && a.state === 'active') && window.__vx?.api, null, { timeout: 40000 }).catch(() => {});
  const st = await page.evaluate(() => window.ccAddons?.list().find((a) => a.id === 'test.viewtest') || null);
  for (let i = 0; i < 4; i++) { const d = await page.$('[data-autosave-discard]:visible'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  ok(st?.state === 'active', 'the test add-on is active on API 1.8', JSON.stringify(st));
  if (st?.state !== 'active') { await ctx.close(); return; }
  await page.waitForTimeout(1500);
  const lay = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || 'standard');
  ok(lay === layout || (layout === 'standard' && lay === 'standard'), 'interface style ' + layout + ' is on (' + lay + ')');
  const over = await page.evaluate(() => { const r = document.querySelector('canvas[data-over]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  ok(over.w > 400 && over.h > 300, 'the drawing area is ' + Math.round(over.w) + ' x ' + Math.round(over.h));

  // --- api.view
  const v0 = await page.evaluate(() => { const a = window.__vx.api.view; const s = a.size(), c = a.toWorld({ x: s.w / 2, y: s.h / 2 }); return { size: s, scale: a.scale(), center: c, box: a.box(), space: a.space(), units: a.units(), back: a.toWorld(a.toScreen({ x: 12.5, y: -3 })) }; });
  ok(near(v0.size.w, over.w, 1e-3) && near(v0.size.h, over.h, 1e-3), 'view.size() is the canvas size', JSON.stringify(v0.size));
  ok(v0.scale > 0 && v0.space === 'model' && typeof v0.units.mmPerUnit === 'number', 'view.scale / space / units', JSON.stringify([v0.scale, v0.space, v0.units]));
  ok(near(v0.back.x, 12.5) && near(v0.back.y, -3), 'toWorld(toScreen(p)) = p in the page');
  // probe: what the real canvas sees (the page's own events and frames), printed when a check below fails
  await page.evaluate(() => { const o = document.querySelector('canvas[data-over]'), P = window.__probe = { move: 0, wheel: 0, frames: 0 }; o.addEventListener('pointermove', () => P.move++, true); o.addEventListener('wheel', () => P.wheel++, true); window.cadcraft.view.onAfterFrame(() => { P.frames++; }); });
  const c0 = await page.evaluate(() => window.__vx.changes);
  await page.mouse.move(over.x + over.w / 2, over.y + over.h / 2);
  await page.mouse.wheel(0, -240);
  await page.waitForTimeout(700);
  const c1 = await page.evaluate(() => window.__vx.changes);
  ok(c1 > c0, 'view.onChange fired on a wheel zoom (' + c0 + ' → ' + c1 + ')', JSON.stringify(await page.evaluate(() => ({ probe: window.__probe, zoom: window.cadcraft.view.zoom, hooks: window.cadcraft.view._afterFrame?.size, rect: (() => { const r = document.querySelector('canvas[data-over]').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })() }))) + ' mouse ' + [over.x + over.w / 2, over.y + over.h / 2]);
  ok((await page.evaluate(() => window.__vx.cursors)) > 0, 'view.onCursor fired on the pointer');
  const cur = await page.evaluate(() => window.__vx.api.view.cursor());
  const expectCur = await page.evaluate(({ px, py, ox, oy }) => window.__vx.api.view.toWorld({ x: px - ox, y: py - oy }), { px: over.x + over.w / 2, py: over.y + over.h / 2, ox: over.x, oy: over.y });
  ok(cur && near(cur.x, expectCur.x, 1e-3) && near(cur.y, expectCur.y, 1e-3), 'view.cursor() is the pointer in drawing units', JSON.stringify([cur, expectCur]));

  // --- the rectangle tool: press-drag with a live overlay
  await page.evaluate(() => { const { doc } = window.cadcraft; for (const e of doc.all()) doc.change('clear', () => doc.remove(e.id)); window.cadcraft.view.fit(); });
  await page.evaluate(() => { const { doc } = window.cadcraft; doc.change('line', () => doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0 })); window.cadcraft.view.fit(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__vx.api.commands.run('VXRECT'));
  await page.waitForFunction(() => window.__vx.tool.active() && window.cadcraft.engine.expects === 'grab', null, { timeout: 5000 }).catch(() => {});
  ok(await page.evaluate(() => window.__vx.tool.active()), 'the command started the pointer tool: it is the running command');
  const P1 = { x: over.x + over.w * 0.25, y: over.y + over.h * 0.35 }, P2 = { x: over.x + over.w * 0.55, y: over.y + over.h * 0.75 };   // inside the drawing area, whatever its size
  await page.mouse.move(P1.x, P1.y); await page.waitForTimeout(100);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(P1.x + (P2.x - P1.x) * i / 8, P1.y + (P2.y - P1.y) * i / 8); await page.waitForTimeout(40); }
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, 'overlay-' + layout + '.png') });
  const mid = await page.evaluate(({ mx, my }) => { const c = document.querySelector('canvas[data-over]'); const x = c.getContext('2d'); const d = c.width / c.clientWidth; const px = x.getImageData(Math.round(mx * d), Math.round(my * d), 1, 1).data; return [...px]; }, { mx: (P1.x + P2.x) / 2 - over.x, my: (P1.y + P2.y) / 2 - over.y });
  ok(mid[3] > 0 && mid[0] > 150 && mid[1] < 120, 'the rubber band is on the overlay canvas while dragging (pink fill, rgba ' + mid.join(',') + ')');
  // middle button pan in the middle of the tool
  const before = await page.evaluate(() => ({ cx: window.cadcraft.view.cx, cy: window.cadcraft.view.cy, ev: window.__vx.events.length }));
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(P2.x - 60, P2.y + 30, { steps: 5 });
  await page.mouse.up({ button: 'middle' });
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ cx: window.cadcraft.view.cx, cy: window.cadcraft.view.cy, ev: window.__vx.events.length, active: window.__vx.tool.active() }));
  ok(Math.abs(after.cx - before.cx) > 1e-9 || Math.abs(after.cy - before.cy) > 1e-9, 'the middle button panned the view mid-tool');
  ok(after.active && after.ev === before.ev, 'the tool stayed active and heard no press for the middle button');
  // the pointer is where P2 was; the view has moved by the pan: release at a new place and compare with toWorld of the mouse position
  const P3 = { x: P2.x - 60, y: P2.y + 30 };
  await page.mouse.move(P3.x, P3.y); await page.waitForTimeout(100);
  const expect = await page.evaluate(({ a, b }) => ({ a: window.__vx.api.view.toWorld(a), b: window.__vx.api.view.toWorld(b) }), { a: { x: P1.x - over.x, y: P1.y - over.y }, b: { x: P3.x - over.x, y: P3.y - over.y } });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const made = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'poly').map((e) => e.pts.map((p) => [p.x, p.y])));
  ok(made.length === 1, 'releasing made one rectangle', JSON.stringify(made).slice(0, 100));
  // the press point is the world position at press time (before the pan): the pan moved the view, so compute that one from the press
  if (made[0]) {
    const [p0, p1, p2] = made[0];
    ok(near(p2[0], expect.b.x, 1e-6) && near(p2[1], expect.b.y, 1e-6), 'the far corner equals view.toWorld of the release position', JSON.stringify([p2, expect.b]));
    ok(near(p1[1], p0[1]) && near(p1[0], p2[0]) && near(made[0][3][0], p0[0]), 'it is a rectangle');
  }
  ok(await page.evaluate(() => window.__vx.tool.active()), 'the tool is still active after a rectangle');
  const undoSteps = await page.evaluate(() => window.cadcraft.doc.undoStack.filter((s) => s.label === 'VXRECT').length);
  ok(undoSteps === 1, 'one undo step (VXRECT) for the rectangle');
  // without panning: corners equal toWorld of the mouse positions, and snap takes the line's end
  await page.evaluate(() => window.cadcraft.view.fit());
  await page.waitForTimeout(400);
  const A = await page.evaluate(() => { const s = window.__vx.api.view.toScreen({ x: 100, y: 0 }); return s; });
  const Q1 = { x: over.x + A.x + 3, y: over.y + A.y + 2 }, Q2 = { x: over.x + over.w * 0.7, y: over.y + over.h * 0.8 };
  await page.mouse.move(Q1.x, Q1.y); await page.waitForTimeout(100);
  await page.mouse.down(); await page.mouse.move(Q2.x, Q2.y, { steps: 6 }); await page.waitForTimeout(200);
  const eq = await page.evaluate((q) => window.__vx.api.view.toWorld({ x: q.x, y: q.y }), { x: Q2.x - over.x, y: Q2.y - over.y });
  await page.mouse.up(); await page.waitForTimeout(300);
  const polys = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'poly').map((e) => e.pts.map((p) => [p.x, p.y])));
  const last = polys[polys.length - 1];
  ok(polys.length === 2 && near(last[0][0], 100, 1e-9) && near(last[0][1], 0, 1e-9), 'with snap on, the press at the line\'s end snapped to it (100, 0)', JSON.stringify(last));
  ok(near(last[2][0], eq.x, 1e-6) && near(last[2][1], eq.y, 1e-6), 'the far corner equals view.toWorld of the mouse (no snap target there)', JSON.stringify([last[2], eq]));
  // Escape
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const esc = await page.evaluate(() => ({ active: window.__vx.tool.active(), cancels: window.__vx.cancels, running: window.cadcraft.engine.running }));
  ok(!esc.active && esc.cancels >= 1 && !esc.running, 'Escape stops the tool and calls onCancel', JSON.stringify(esc));
  // an ordinary command ends a running tool; and a click selects again afterwards
  await page.evaluate(() => { window.__vx.api.commands.run('VXRECT'); return 1; }); await page.waitForTimeout(300);
  await page.evaluate(() => { window.cadcraft.engine.run('LINE'); return 1; }); await page.waitForTimeout(300);   // LINE waits for points: its promise ends only when it ends, so do not await it
  ok(!(await page.evaluate(() => window.__vx.tool.active())), 'starting another command stops the tool');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const ov = await page.evaluate(() => { const c = document.querySelector('canvas[data-over]'); return c.style.cursor; });
  ok(ov === '', 'the tool\'s cursor is given back');

  // --- draw order
  const order = await page.evaluate(() => {
    const { doc } = window.cadcraft, D = window.__vx.api.draworder;
    for (const e of doc.all()) doc.change('clear', () => doc.remove(e.id));
    const sq = (x, y) => ({ type: 'poly', closed: true, layer: '0', pts: [{ x, y, b: 0 }, { x: x + 10, y, b: 0 }, { x: x + 10, y: y + 10, b: 0 }, { x, y: y + 10, b: 0 }] });
    const ids = [];
    doc.change('sq', () => { for (const [x, y] of [[0, 0], [6, 6], [12, 12]]) { const r = doc.add(sq(x, y)); ids.push(r?.id ?? r); } });
    const log = [D.list().join()];
    D.forward([ids[0]]); log.push(D.list().join());
    D.backward([ids[2]]); log.push(D.list().join());
    D.front([ids[0]]); log.push(D.list().join());
    D.back([ids[0]]); log.push(D.list().join());
    doc.undo(); log.push(D.list().join());
    return { ids, log };
  });
  const [a, b2, c] = order.ids;
  ok(order.log[0] === [a, b2, c].join() && order.log[1] === [b2, a, c].join(), 'draworder.forward moved the first square one step past the one it overlaps', order.log[1]);
  ok(order.log[3].endsWith(',' + a) && order.log[4].startsWith(a + ',') && order.log[5].endsWith(',' + a), 'front / back / undo');
  await page.evaluate(() => { window.cadcraft.view.fit(); });
  await page.waitForTimeout(300);

  // --- a 4-stop gradient, drawn, read back, saved and reloaded
  const g = await page.evaluate(() => {
    const { doc, view } = window.cadcraft, F = window.__vx.api.fills;
    for (const e of doc.all()) doc.change('clear', () => doc.remove(e.id));
    let id;
    doc.change('h', () => { const r = doc.add({ type: 'hatch', layer: '0', solid: true, color: '#808080', loops: [[0, 0, 80, 0, 80, 40, 0, 40]] }); id = r?.id ?? r; });
    const e = F.gradient.set(id, { type: 'linear', stops: [{ at: 0, color: '#d7263d' }, { at: 0.33, color: '#f4b942' }, { at: 0.66, color: '#2ec4b6', opacity: 1 }, { at: 1, color: '#2b59c3' }] });
    let id2;
    doc.change('h2', () => { const e2 = doc.add({ type: 'hatch', layer: '0', solid: true, color: '#808080', loops: [[100, 0, 140, 0, 140, 40, 100, 40]] }); id2 = e2?.id ?? e2; });
    F.gradient.set(id2, { type: 'radial', stops: [{ at: 0, color: '#ffffff' }, { at: 0.5, color: '#7b2cbf' }, { at: 1, color: '#10002b' }], focus: { x: 0.35, y: 0.6 } });
    view.fit();
    return { id, id2, spec: F.gradient.get(id), spec2: F.gradient.get(id2) };
  });
  ok(g.spec?.stops?.length === 4 && g.spec.stops[1].color === '#f4b942' && g.spec2?.stops?.length === 3, 'gradient.get reads the 4-stop gradient back');
  await page.waitForTimeout(800);
  const px = await page.evaluate(() => {
    const { view } = window.cadcraft, c = document.querySelector('canvas[data-base]'), x = c.getContext('2d'), d = c.width / c.clientWidth;
    const at = (wx, wy) => { const s = view.toScreen(wx, wy); return [...x.getImageData(Math.round(s.x * d), Math.round(s.y * d), 1, 1).data]; };
    return [4, 20, 40, 60, 76].map((wx) => at(wx, 20));
  });
  const hex = (p) => '#' + p.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
  console.log('    pixels across the linear gradient: ' + px.map(hex).join(' '));
  ok(px[0][0] > px[0][2] + 80 && px[4][2] > px[4][0] + 80 && new Set(px.map(hex)).size === 5, 'the painted gradient runs red → yellow → teal → blue (five different colors across it)');
  const g20 = px[2];
  ok(g20[1] > 150 && g20[0] > 60 && g20[2] > 60, 'the middle of it shows the inner stops (' + hex(g20) + ')');
  await page.screenshot({ path: path.join(SHOTS, 'gradient-' + layout + '.png'), clip: { x: over.x, y: over.y, width: over.w, height: over.h } });
  // saved (DXF 2000 and DWG 2018, as Save does) and read back
  const back = await page.evaluate(async () => {
    const base = '/assets/apps/cadcraft/dev/';
    const [{ writeDxf2000 }, { readDxf }, { saveDwg }, { importDwg }, { readDwg }, { Doc }, HG] = await Promise.all(['dxf2000.js', 'dxf.js', 'dwg-save.js', 'dwg-import.js', 'dwg/read.js', 'doc.js', 'hatch-gradient.js'].map((f) => import(base + f)));
    const { doc } = window.cadcraft, out = {};
    const dxf = new Doc(); dxf.load(readDxf(writeDxf2000(doc).text));
    out.dxf = dxf.all().filter((e) => e.type === 'hatch').map((e) => HG.gradOf(e)?.s?.length);
    const dwg = new Doc(); dwg.load(importDwg(readDwg(saveDwg(doc, { version: '2018' }).bytes), { versionTag: 'x' }));
    out.dwg = dwg.all().filter((e) => e.type === 'hatch').map((e) => HG.gradOf(e)?.s?.length);
    // and into the open drawing, as opening a saved file does
    const text = writeDxf2000(doc).text;
    doc.load(readDxf(text));
    out.after = window.__vx.api.doc.all().filter((e) => e.type === 'hatch').map((e) => window.__vx.api.fills.gradient.get(e)?.stops?.length);
    window.cadcraft.view.fit();
    return out;
  });
  ok(back.dxf.sort().join() === '3,4' && back.dwg.sort().join() === '3,4', 'saved as DXF 2000 and as DWG 2018 and read back: 4 and 3 stops', JSON.stringify(back));
  ok(back.after.sort().join() === '3,4', 'the open drawing, loaded from the saved file, reads the stops through api.fills');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SHOTS, 'gradient-reloaded-' + layout + '.png'), clip: { x: over.x, y: over.y, width: over.w, height: over.h } });

  // --- switch-off leaves nothing behind
  await page.evaluate((id) => window.ccAddons.loader.setEnabled(id, false), ID);
  await page.waitForTimeout(500);
  const zoomBefore = await page.evaluate(() => window.__vx.changes);
  await page.mouse.move(over.x + 400, over.y + 300); await page.mouse.wheel(0, 120); await page.waitForTimeout(500);
  ok((await page.evaluate(() => window.__vx.changes)) === zoomBefore, 'switched off: view.onChange no longer fires');
  await ctx.close();
}

try { for (const l of LAYOUTS) await runLayout(l); }
finally { await browser.close(); }
console.log('\npage errors: ' + (errors.length ? '\n  ' + errors.slice(0, 12).join('\n  ') : 'none'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
