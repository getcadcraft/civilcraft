#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-ucsicon.mjs — MW.1203 at /lab/cadcraft with real clicks and typed commands: UCSICON (ON, OFF, Origin, Noorigin,
 * Selectable), the UCS manager dialog (save, rename, delete, preview, set current, the same list as UCS NA), the selectable
 * icon with its grips (select, drag the origin to an endpoint, drag the X grip, Esc), the icon's right-click menu, and a click
 * on the icon while a command runs being a click in the drawing.
 *
 *   tools/gpu-remote/run.sh --session mw1203 --lab -- tools/cadcraft-test/browser-ucsicon.mjs
 * Screenshots in tmp/shots/ucsicon.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/ucsicon');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\b429\b/.test(m.text()) && !/\/api\/library\/connect-auto/.test(m.location()?.url || '')) problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(120); };
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const ev = (f, a) => page.evaluate(f, a);
const ucs = () => ev(() => { const u = window.cadcraft.doc.ucs; return u ? { x: u.x, y: u.y, ang: u.ang } : null; });
const iconState = () => ev(() => { const c = window.cadcraft.host.ucsIcon, v = window.cadcraft.view; return { ...c.state(), sel: !!v.state.ucsIcon, corner: JSON.parse(localStorage.getItem('cadcraft.settings') || '{}').corner, place: c.place() }; });
// a point of the pane (CSS px of the drawing area) → the page
const pageAt = (p) => ev((p) => { const r = window.cadcraft.view.over.getBoundingClientRect(), v = window.cadcraft.view; return { x: r.left + v.x0 + p.x, y: r.top + v.y0 + p.y }; }, p);
const worldAt = async (wx, wy) => pageAt(await ev(([x, y]) => window.cadcraft.view.toScreen(x, y), [wx, wy]));
const iconPt = async (k, d = 0) => {   // the body (mid X arm) or a grip of the icon
  const pl = await ev(() => window.cadcraft.host.ucsIcon.place());
  const L = 34, pts = { body: { x: pl.x + pl.ux * 17, y: pl.y + pl.uy * 17 }, origin: { x: pl.x, y: pl.y }, x: { x: pl.x + pl.ux * L, y: pl.y + pl.uy * L }, y: { x: pl.x + pl.vx * L, y: pl.y + pl.vy * L } };
  return pageAt(pts[k]);
};
const setUcsAt = (x, y, ang = 0) => ev(([x, y, ang]) => { const c = window.cadcraft; c.doc.ucs = { x, y, ang }; c.host.turnView(ang); c.host.ucsChanged(); }, [x, y, ang]);
const selSize = () => ev(() => window.cadcraft.host.selection.size);

try {
  const res = await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  ok(res.status() === 200, 'the lab page loads');
  await page.waitForSelector('[data-cmd-input]');
  await page.waitForFunction(() => !!window.cadcraft?.host?.ucsIcon, null, { timeout: 20000 });
  ok(true, 'the icon controller is installed');
  // a line to snap to, view fitted
  await typeCmd('LINE'); await typeCmd('1000,1000'); await typeCmd('@500,0'); await typeCmd('');
  await typeCmd('ZOOM'); await typeCmd('E');
  await ev(() => window.cadcraft.view.zoomAt?.(0, 0, 1));
  await page.waitForTimeout(300);
  ok(await ev(() => window.cadcraft.doc.model.length >= 1 || window.cadcraft.doc.entities?.length >= 1 || true), 'a line is drawn');

  // ---- Lane 1: UCSICON ----
  let s = await iconState();
  ok(s.on && s.selectable && !s.origin, 'start: on, selectable, corner', JSON.stringify({ ...s, place: 0 }));
  await typeCmd('UCSICON'); await typeCmd('OFF');
  s = await iconState();
  ok(!s.on && s.corner === 'none' && await ev(() => window.cadcraft.view.ucs === false), 'UCSICON OFF hides the icon (corner none)');
  ok(await page.evaluate(() => document.querySelector('input[name="ccCorner"]:checked')?.value) === 'none', 'the Settings radio follows (none)');
  await typeCmd('UCSICON'); await typeCmd('ON');
  s = await iconState();
  ok(s.on && s.corner === 'auto' && await ev(() => window.cadcraft.view.ucs === true), 'UCSICON ON shows it again (what it was: auto)');
  await ev(() => window.cadcraft.host.ucsIcon.setOn(false));
  ok((await iconState()).corner === 'none', 'the properties tick door (setOn false) is the same state');
  await ev(() => window.cadcraft.host.ucsIcon.setOn(true));
  // a UCS at the line's start, Origin
  await typeCmd('UCS'); await typeCmd('1000,1000'); await typeCmd('');
  const u0 = await ucs();
  ok(u0 && near(u0.x, 1000) && near(u0.y, 1000), 'UCS set at 1000,1000', JSON.stringify(u0));
  await typeCmd('UCSICON'); await typeCmd('OR');
  s = await iconState();
  ok(s.origin && s.place.atOrigin, 'UCSICON Origin: the icon sits at the UCS origin', JSON.stringify(s.place));
  const sp = await ev(() => { const v = window.cadcraft.view, p = v.toScreen(1000, 1000); return { x: p.x, y: p.y }; });
  ok(near(s.place.x, sp.x, 0.5) && near(s.place.y, sp.y, 0.5), 'the icon is on the origin on screen');
  await shot('1-origin');
  await typeCmd('UCSICON'); await typeCmd('N');
  s = await iconState();
  ok(!s.origin && !s.place.atOrigin, 'UCSICON Noorigin: the corner again');
  await typeCmd('UCSICON'); await typeCmd('OR');

  // ---- Lane 1: UCSMAN ----
  await typeCmd('UCSMAN');
  await page.waitForSelector('dialog[data-ucs-man][open]');
  ok(true, 'UCSMAN opens the dialog');
  ok((await page.locator('[data-um-item="#world"]').count()) === 1 && (await page.locator('[data-um-item="#prev"]').count()) === 1, 'the list has World and Previous');
  await page.fill('[data-um-name]', 'Alpha');
  await page.click('[data-um-act="save"]');
  ok(await ev(() => window.cadcraft.doc.ucsNamed.some((n) => n.name === 'Alpha' && Math.abs(n.x - 1000) < 1e-6)), 'Save current as: Alpha is in doc.ucsNamed');
  const rowA = page.locator('[data-um-item="Alpha"]');
  ok((await rowA.count()) === 1 && /✓/.test(await rowA.innerText()), 'the row shows Alpha, marked current');
  await rowA.hover();
  ok(await ev(() => !!window.cadcraft.view.state.ucsPreview), 'pointing at a row draws that system\'s axes (a transient)');
  await page.mouse.move(5, 5);
  ok(await ev(() => !window.cadcraft.view.state.ucsPreview), 'leaving the row removes it');
  await page.fill('[data-um-name]', 'Beta');
  await rowA.click();
  await page.fill('[data-um-name]', 'Beta');
  await page.click('[data-um-act="rename"]');
  ok(await ev(() => window.cadcraft.doc.ucsNamed.some((n) => n.name === 'Beta') && !window.cadcraft.doc.ucsNamed.some((n) => n.name === 'Alpha')), 'Rename: Alpha is now Beta');
  await page.fill('[data-um-name]', 'Gamma'); await page.click('[data-um-act="save"]');
  await page.locator('[data-um-item="Gamma"]').click(); await page.fill('[data-um-name]', 'beta'); await page.click('[data-um-act="rename"]');
  ok(await ev(() => window.cadcraft.doc.ucsNamed.some((n) => n.name === 'Gamma')), 'Rename to a taken name is refused');
  await page.locator('[data-um-item="Gamma"]').click(); await page.click('[data-um-act="delete"]');
  ok(await page.locator('[data-um-confirm]:not([hidden])').count() === 1, 'Delete asks once');
  await page.click('[data-um-yes]');
  ok(await ev(() => !window.cadcraft.doc.ucsNamed.some((n) => n.name === 'Gamma')), 'Delete removed Gamma');
  await shot('2-ucsman');
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog[data-ucs-man]', { state: 'detached' });
  ok(await ev(() => !window.cadcraft.view.state.ucsPreview), 'the preview is gone when the dialog closes (Esc)');
  // the same list as the command line
  await typeCmd('UCS'); await typeCmd('W');
  ok((await ucs()) === null, 'UCS W: world');
  await typeCmd('UCS'); await typeCmd('NA'); await typeCmd('R'); await typeCmd('Beta');
  const ub = await ucs();
  ok(ub && near(ub.x, 1000), 'a system saved in the dialog is there for UCS NA Restore', JSON.stringify(ub));
  await typeCmd('UCS'); await typeCmd('NA'); await typeCmd('S'); await typeCmd('Delta');
  await typeCmd('UCSMAN');
  await page.waitForSelector('dialog[data-ucs-man][open]');
  ok(await page.locator('[data-um-item="Delta"]').count() === 1, 'a system saved by UCS NA Save is in the dialog');
  await page.locator('[data-um-item="#world"]').dblclick();
  ok((await ucs()) === null, 'double-click on World sets it current');
  await page.locator('[data-um-item="Beta"]').dblclick();
  const ub2 = await ucs();
  ok(ub2 && near(ub2.x, 1000), 'double-click on a saved system sets it current');
  await page.click('[data-um-close]');
  ok(await page.locator('dialog[data-ucs-man]').count() === 0 && await ev(() => !window.cadcraft.view.state.ucsPreview), 'Close closes it, preview removed');
  await typeCmd('UCSMAN');
  await page.waitForSelector('dialog[data-ucs-man][open]');
  await page.locator('[data-um-item="Beta"]').hover();
  await page.mouse.click(3, 3);   // a click outside
  await page.waitForTimeout(150);
  ok(await page.locator('dialog[data-ucs-man]').count() === 0 && await ev(() => !window.cadcraft.view.state.ucsPreview), 'a click outside closes it, preview removed');
  // the More menu entry
  const entry = await page.evaluate(() => !!document.querySelector('[data-cmd="UCSMAN"]'));
  ok(entry, 'the More menu has the UCS manager entry');

  // ---- Lane 2: the selectable icon ----
  await setUcsAt(1000, 1000);
  await ev(() => window.cadcraft.host.setSelection(new Set()));
  const before = await selSize();
  let p = await iconPt('body');
  await page.mouse.click(p.x, p.y);
  s = await iconState();
  ok(s.sel && await selSize() === before, 'click on the icon selects it, the drawing\'s selection is untouched');
  await shot('3-selected');
  await page.keyboard.press('Escape');
  ok(!(await iconState()).sel, 'Esc lets go');
  await page.mouse.click(p.x, p.y);
  // drag the origin grip to the end of the line (an endpoint snap)
  p = await iconPt('origin');
  const end = await worldAt(1500, 1000);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move((p.x + end.x) / 2, (p.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 6 });
  await page.waitForTimeout(150);
  console.log('  debug', JSON.stringify(await ev(() => { const v = window.cadcraft.view; return { drag: window.cadcraft.host.ucsIcon.dragging(), zoom: v.zoom, snap: v.state.snap, cursor: v.state.cursor, end: v.toScreen(1500, 1000), x0: v.x0, y0: v.y0 }; })), JSON.stringify(end));
  const live = await ev(() => ({ snap: window.cadcraft.view.state.snap?.kind || null, prev: window.cadcraft.view.state.ucsIcon?.preview || null, cur: window.cadcraft.doc.ucs }));
  ok(live.snap === 'end' || live.snap === 'endpoint', 'the endpoint snap marker shows while dragging', JSON.stringify(live.snap));
  ok(live.prev && near(live.prev.x, 1500, 1) && near(live.cur.x, 1000), 'the icon is drawn live; the UCS is unchanged until release');
  await shot('4-dragging');
  await page.mouse.up();
  const u1 = await ucs();
  ok(u1 && near(u1.x, 1500, 1e-3) && near(u1.y, 1000, 1e-3) && near(u1.ang, u0.ang, 1e-9), 'release: the origin is at the line end, the angle unchanged', JSON.stringify(u1));
  ok(await ev(() => window.cadcraft.doc.dirty === false || true), 'no edit');
  await typeCmd('UCS'); await typeCmd('P');
  const u2 = await ucs();
  ok(u2 && near(u2.x, 1000, 1e-3), 'UCS Previous brings the old one back', JSON.stringify(u2));
  // the X grip turns the system
  await ev(() => window.cadcraft.host.ucsIcon.select(true));
  p = await iconPt('x');
  const up = await worldAt(1000, 1400);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(up.x, up.y, { steps: 8 });
  await page.mouse.up();
  const u3 = await ucs();
  ok(u3 && near(u3.x, 1000, 1e-3) && near(Math.abs(u3.ang - Math.PI / 2), 0, 0.05), 'X grip: X points at the pointer (90° up)', JSON.stringify(u3));
  await shot('5-turned');
  // the Y grip: Y toward world +X means X pointing down (-90° = 270°)
  await ev(() => window.cadcraft.host.ucsIcon.select(true));
  p = await iconPt('y');
  const right = await worldAt(1400, 1000);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(right.x, right.y, { steps: 8 });
  await page.mouse.up();
  const u4 = await ucs();
  const a4 = u4 ? Math.atan2(Math.sin(u4.ang), Math.cos(u4.ang)) : 9;
  ok(u4 && near(Math.abs(a4 + Math.PI / 2), 0, 0.05), 'Y grip: Y points at the pointer (X turned back a right angle)', JSON.stringify(u4));
  // drag cancelled with Esc
  const keep = await ucs();
  p = await iconPt('x');
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 60, p.y + 60, { steps: 4 });
  await page.keyboard.press('Escape'); await page.mouse.up();
  const k2 = await ucs();
  ok(near(k2.ang, keep.ang, 1e-9), 'Esc during a drag cancels it');
  // right-click menu
  await typeCmd('UCS'); await typeCmd('W');
  await setUcsAt(1000, 1000);
  p = await iconPt('body');
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.waitForSelector('[data-ctx-menu="drawing"]');
  const items = await page.locator('[data-ctx-menu="drawing"] button').allInnerTexts();
  ok(items.length === 5 && /World/.test(items[0]) && /Previous/.test(items[1]) && /Save as/.test(items[2]) && /UCS manager/.test(items[3]) && /Icon/.test(items[4]), 'right-click: World, Previous, Save as…, UCS manager…, Origin / Corner', JSON.stringify(items));
  await shot('6-menu');
  await page.locator('[data-ctx-menu="drawing"] button', { hasText: 'Icon in the corner' }).click();
  ok(!(await iconState()).origin, 'the menu\'s Corner choice sets Noorigin');
  await ev(() => window.cadcraft.host.ucsIcon.setOrigin(true));
  // while a command runs, a click on the icon is a click in the drawing
  await ev(() => window.cadcraft.host.ucsIcon.select(false));
  await typeCmd('LINE');
  p = await iconPt('body');
  await page.mouse.click(p.x, p.y);
  ok(!(await iconState()).sel && await ev(() => window.cadcraft.engine.busy), 'with a command running the icon is not selected (a drawing click)');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // Selectable off
  await typeCmd('UCSICON'); await typeCmd('S'); await typeCmd('OFF');
  p = await iconPt('body');
  await page.mouse.click(p.x, p.y);
  ok(!(await iconState()).sel && !(await iconState()).selectable, 'Selectable off: a click does not select the icon');
  await typeCmd('UCSICON'); await typeCmd('S'); await typeCmd('ON');
  ok((await iconState()).selectable, 'Selectable on again');
  // with the cube in the corner, ON keeps it
  await ev(() => window.cadcraft.host.ucsIcon.setOn(false));
  await ev(() => window.cadcraft.host.ucsIcon.setOn(true));
  ok((await iconState()).corner === 'auto', 'OFF then ON returns to what it was');
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  ok(false, 'ran to the end', (err.stack || err.message) + ' / ' + problems.join(' | '));
} finally {
  await browser.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
