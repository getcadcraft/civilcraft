#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-turning.mjs — 0.14 MW.185 in headless Chromium at /lab/partcraft, with real mouse input and (CDP) touch:
 * upright and free turning, the speeds, the sets of mouse buttons, the middle click, two fingers and the step.
 *   node tools/partcraft-test/browser-view-turning.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, F } = h;
const D = 180 / Math.PI;
const cam = () => pc(() => {
  const v = window.partcraft.view; v.camera.updateMatrixWorld();
  const e = v.camera.matrixWorld.elements;
  return { f: [-e[8], -e[9], -e[10]], u: [e[4], e[5], e[6]], t: v.controls.target.toArray(), p: v.camera.position.toArray(), zoom: v.camera.zoom };
});
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))) * D;
const az = (c) => Math.atan2(-c.f[0], -c.f[2]) * D;
const el = (c) => Math.asin(Math.max(-1, Math.min(1, -c.f[1]))) * D;
const moved = (a, b) => Math.hypot(a.t[0] - b.t[0], a.t[1] - b.t[1], a.t[2] - b.t[2]);
const turned = (a, b) => Math.max(angle(a.f, b.f), angle(a.u, b.u));
const view = async (n) => { await pc((n) => { window.partcraft.view.view(n); }, n); await page.waitForTimeout(80); };
let R;   // the canvas box
const box = async () => { R = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }); };
const at = (dx, dy) => [R.x + R.w / 2 + dx, R.y + R.h / 2 + dy];
async function drag(from, to, buttons = ['left'], steps = 12) {
  await page.mouse.move(...from);
  for (const b of buttons) await page.mouse.down({ button: b });
  await page.mouse.move(...to, { steps });
  for (const b of [...buttons].reverse()) await page.mouse.up({ button: b });
  await page.waitForTimeout(60);
}
const during = async (f, buttons = ['left']) => { const a = await cam(); await drag(at(-60, 120), at(40, 150), buttons); const b = await cam(); return f(a, b); };

async function settings(fn) {
  await page.click('[data-settings-open]');
  await page.waitForSelector('dialog[data-app-settings][open]');
  await page.click('[data-settings-tab="app"]');
  await pc(() => {
    const fs = document.querySelector('[data-pc-move]').closest('[data-settings-pane] > *');
    const b = [...document.querySelectorAll('dialog[data-app-settings] .shell-sec-nav button')].find((x) => x.ccSet === fs);
    if (b) b.setAttribute('data-test-sec', '');
  });
  if (await page.$('dialog[data-app-settings] .shell-sec-nav [data-test-sec]')) await page.click('dialog[data-app-settings] .shell-sec-nav [data-test-sec]');
  const r = await fn();
  await page.click('dialog[data-app-settings] button[type="submit"].btn-plot');
  await page.waitForTimeout(100);
  await box();
  return r;
}
const radio = (name, value) => page.click(`label:has(input[name="${name}"][value="${value}"])`);
const pick = (name, value) => page.selectOption(`[data-pc-move] select[name="${name}"]`, value);
const words = () => page.textContent('[data-pc-map-words]');
const stored = () => pc(() => JSON.parse(localStorage.getItem('partcraft.settings') || '{}'));

try {
  await pc(() => localStorage.removeItem('partcraft.settings'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await h.built();
  await box();

  console.log('\n== the defaults are as before; turning speed (acceptance 2)');
  await view('front');
  let a = await cam();
  await drag(at(-50, 150), at(50, 150));
  let b = await cam();
  const full = Math.abs(az(b) - az(a)), want = 360 * 100 / R.h;
  ok(Math.abs(full - want) < 0.5 && moved(a, b) < 1e-6, `default: a 100 px left drag turns ${full.toFixed(2)}° (360·100/height = ${want.toFixed(2)}°)`);
  ok((await during(moved, ['right'])) > 1 && (await during(turned, ['middle'])) < 0.01, 'default: right and middle drags pan');
  await settings(async () => {
    ok((await words()) === 'Turn: left button. Pan: middle button, right button. Zoom: wheel.', 'the line under the list: ' + (await words()));
    await page.fill('input[name="pcTurnSpeed"]', '0.5');
    ok((await page.textContent('[data-pc-speed="pcTurnSpeed"]')) === '0.5×', 'the slider shows 0.5×');
    await h.shot('mw185-settings');
  });
  await view('front');
  a = await cam(); await drag(at(-50, 150), at(50, 150)); b = await cam();
  const half = Math.abs(az(b) - az(a));
  ok(Math.abs(half / (360 * 100 / R.h) - 0.5) < 0.01, `turning speed 0.5: the same drag turns ${half.toFixed(2)}°, half`);
  a = await cam(); await drag(at(-50, 150), at(50, 150), ['right']); b = await cam();
  const pan1 = moved(a, b);
  await settings(async () => { await page.fill('input[name="pcPanSpeed"]', '2'); await page.fill('input[name="pcZoomSpeed"]', '2'); });
  await view('front');
  a = await cam(); await drag(at(-50, 150), at(50, 150), ['right']); b = await cam();
  ok(Math.abs(moved(a, b) / pan1 - 2) < 0.03, `pan speed 2: the same drag pans ${(moved(a, b) / pan1).toFixed(2)}× as far`);
  ok((await pc(() => window.partcraft.view.controls.zoomSpeed)) === 2, 'zoom speed 2 is the control\'s zoom speed');
  await settings(async () => { await page.click('[data-pc-move-reset]'); ok(await page.inputValue('input[name="pcTurnSpeed"]') === '1', 'Reset puts the sliders back to 1'); });

  console.log('\n== Shift while turning: 15° steps (acceptance 7)');
  await view('front');
  await page.mouse.move(...at(-100, 150)); await page.mouse.down();
  await page.keyboard.down('Shift');
  const seen = [];
  for (let x = -90; x <= 100; x += 10) { await page.mouse.move(...at(x, 150)); seen.push(az(await cam())); }
  await page.mouse.up(); await page.keyboard.up('Shift');
  const offStep = Math.max(...seen.map((v) => Math.abs(v - 15 * Math.round(v / 15))));
  const levels = new Set(seen.map((v) => Math.round(v / 15)));
  ok(offStep < 0.01 && levels.size >= 3, `every position is a multiple of 15° (worst ${offStep.toExponential(1)}°), ${levels.size} steps seen`);
  await view('front');
  a = await cam();
  await page.keyboard.down('Shift'); await drag(at(-50, 150), at(50, 150)); await page.keyboard.up('Shift');
  b = await cam();
  ok(turned(a, b) < 0.01 && moved(a, b) > 1, 'Shift held before the drag still pans, as before');

  console.log('\n== Free turning (acceptance 1)');
  await settings(async () => { await radio('pcTurnStyle', 'free'); });
  await view('front');
  const r = 0.92 * Math.min(R.w, R.h) / 2, on = (d) => at(r * Math.cos(d / D), -r * Math.sin(d / D));
  a = await cam();
  await page.mouse.move(...on(190)); await page.mouse.down();
  for (let d = 193; d <= 235; d += 3) await page.mouse.move(...on(d));
  await page.mouse.up(); await page.waitForTimeout(80);
  b = await cam();
  ok(angle(a.f, b.f) < 0.5 && Math.abs(angle(a.u, b.u) - 45) < 1.5, `a drag round the rim rolls: looking direction moved ${angle(a.f, b.f).toFixed(2)}°, up turned ${angle(a.u, b.u).toFixed(2)}° (45° of arc)`);
  await h.shot('mw185-rolled');
  await page.click('[data-vc-face="front"] [data-vc-key="front"]');
  await page.waitForTimeout(700);
  b = await cam();
  ok(angle(b.u, [0, 1, 0]) < 0.1 && angle(b.f, [0, 0, -1]) < 0.1, 'the view cube\'s Front stands it upright again');
  a = await cam(); await drag(at(0, 100), at(0, -100)); await drag(at(0, 100), at(0, -100)); b = await cam();
  ok(angle(a.f, b.f) > 90, `free: two upward drags carry on over the pole (${angle(a.f, b.f).toFixed(0)}°), no up direction kept`);
  await settings(async () => { await radio('pcTurnStyle', 'upright'); });
  b = await cam();
  ok(Math.abs(await pc(() => window.partcraft.view.camera.up.y) - 1) < 1e-9 && b.u[1] >= -1e-6, 'choosing Upright levels the view');
  await view('front');
  a = await cam(); await drag(at(-50, 150), at(50, 150)); b = await cam();
  ok(Math.abs(el(b) - el(a)) < 0.01 && angle(b.u, [0, 1, 0]) < 0.01, 'upright as before: a level drag keeps up up');

  console.log('\n== Right button turns (acceptance 3)');
  await settings(async () => {
    await pick('pcMouseSet', 'right');
    ok((await words()) === 'Turn: right button. Pan: middle button. Zoom: wheel.', 'the line: ' + (await words()));
    ok(await pc(() => document.querySelector('[data-pc-settings]').disabled) && await page.isVisible('[data-pc-old-off]'), 'the Left / Middle choice is greyed out and says why');
  });
  await pc(() => { window.partcraft.settings.markMenu = true; window.partcraft.markMenu?.sync?.(); });
  if (!(await pc(() => window.partcraft.settings.markMenu))) throw new Error('no settings hook');
  await settings(async () => {
    await pc(() => { const f = document.querySelector('[data-pc-markmenu]'); const b = [...document.querySelectorAll('dialog[data-app-settings] .shell-sec-nav button')].find((x) => x.ccSet === f); b?.setAttribute('data-test-mm', ''); });
    if (await page.$('[data-test-mm]')) await page.click('[data-test-mm]');
    if (!(await page.isChecked('input[name="pcMarkMenu"]'))) await page.check('input[name="pcMarkMenu"]');
    else { await page.uncheck('input[name="pcMarkMenu"]'); await page.check('input[name="pcMarkMenu"]'); }
  });
  await view('front');
  ok((await during(turned, ['right'])) > 5, 'a right drag turns');
  await page.waitForTimeout(250);
  ok(!(await page.$('.mm-ring')), 'and opens no menu');
  ok((await during(turned, ['left'])) < 0.01 && (await during(moved, ['middle'])) > 1, 'the left button does not turn, the middle one pans');
  await page.mouse.click(...at(0, 150), { button: 'right' });
  await page.waitForTimeout(200);
  ok(!!(await page.$('.mm-ring')), 'a right click without a drag opens the menu');
  await h.shot('mw185-right-menu');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await settings(async () => {
    await pc(() => { const f = document.querySelector('[data-pc-markmenu]'); const b = [...document.querySelectorAll('dialog[data-app-settings] .shell-sec-nav button')].find((x) => x.ccSet === f); b?.setAttribute('data-test-mm', ''); });
    if (await page.$('[data-test-mm]')) await page.click('[data-test-mm]');
    await page.uncheck('input[name="pcMarkMenu"]');
  });

  console.log('\n== Middle and right together turn (acceptance 3)');
  await settings(async () => { await pick('pcMouseSet', 'both'); });
  await view('front');
  ok((await during(turned, ['right'])) < 0.01, 'the right button alone does not turn');
  ok((await during(turned, ['middle'])) < 0.01, 'the middle button alone does not turn');
  ok((await during(turned, ['left'])) < 0.01, 'the left button alone does not turn');
  ok((await during(turned, ['middle', 'right'])) > 5, 'middle and right together turn');
  ok((await during(turned, ['right', 'middle'])) > 5, 'in either order');
  a = await cam(); await drag(at(-60, 120), at(40, 150), ['left', 'middle']); b = await cam();
  ok(turned(a, b) < 0.01 && moved(a, b) > 1, 'left and middle together pan');

  console.log('\n== Middle click centers (acceptance 4)');
  await settings(async () => { await pick('pcMouseSet', 'click'); ok((await words()).endsWith('Middle click: center that point.'), 'the line: ' + (await words())); });
  await view('iso');
  const corner = await pc(() => {
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect();
    const mid = [r.x + r.width / 2, r.y + r.height / 2];
    let best = null;
    for (const p of v.vertexPoints()) {
      const q = v.camera.position.clone().set(p[0], p[1], p[2]).project(v.camera);
      const x = r.x + (q.x + 1) / 2 * r.width, y = r.y + (1 - q.y) / 2 * r.height;
      const d = Math.hypot(x - mid[0], y - mid[1]);
      if (d > 60 && v.canvas === document.elementFromPoint(x, y) && v.vertexAt(x, y) && (!best || d > best.d)) best = { x, y, d, p: v.vertexAt(x, y).p };
    }
    return best;
  });
  ok(!!corner, 'a corner of the part away from the middle: ' + JSON.stringify(corner?.p?.map((n) => +n.toFixed(2))));
  a = await cam();
  await page.mouse.click(corner.x, corner.y, { button: 'middle' });
  await page.waitForTimeout(120);
  b = await cam();
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(); v.camera.updateMatrixWorld(); const q = v.camera.position.clone().set(...p).project(v.camera); return [(q.x + 1) / 2 * r.width - r.width / 2, (1 - q.y) / 2 * r.height - r.height / 2]; }, p);
  let s = await screenOf(corner.p);
  ok(Math.hypot(...s) < 1 && turned(a, b) < 0.01, `the corner is now in the middle (${Math.hypot(...s).toFixed(2)} px off) and the view did not turn`);
  await drag(at(-60, 120), at(40, 150), ['right']);
  const c2 = await cam(); s = await screenOf(corner.p);
  ok(turned(b, c2) > 5 && Math.hypot(...s) < 1, `turning is then about it: turned ${turned(b, c2).toFixed(0)}°, corner stays in the middle`);
  a = await cam(); await drag(at(-60, 120), at(40, 150), ['middle']); b = await cam();
  ok(moved(a, b) > 1 && turned(a, b) < 0.01, 'a middle drag pans (and does not center)');

  console.log('\n== My own, kept after a reload (acceptance 5)');
  await settings(async () => {
    await pick('pcMouseSet', 'own');
    await pick('pcOwn_left', 'none'); await pick('pcOwn_middle', 'orbit'); await pick('pcOwn_right', 'zoom');
    ok((await words()) === 'Turn: middle button. Pan: no button. Zoom: wheel, right button.', 'the line: ' + (await words()));
  });
  await h.open();
  await box();
  const st = await stored();
  ok(st.mouseSet === 'own' && st.ownButtons.middle === 'orbit' && st.ownButtons.right === 'zoom', 'stored');
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await h.built(); await box();
  await view('front');
  ok((await during(turned, ['middle'])) > 5 && (await during(turned, ['left'])) < 0.01 && (await during((x, y) => y.zoom / x.zoom, ['right'])) !== 1, 'after the reload: middle turns, left does nothing, right zooms');
  await settings(async () => {
    ok(await page.inputValue('select[name="pcMouseSet"]') === 'own' && await page.inputValue('select[name="pcOwn_right"]') === 'zoom' && await page.isVisible('[data-pc-own]'), 'the lists show My own after the reload');
    await page.click('[data-pc-move-reset]');
    ok(await page.inputValue('select[name="pcMouseSet"]') === 'partcraft' && !(await pc(() => document.querySelector('[data-pc-settings]').disabled)), 'Reset: the PartCraft set, the Left / Middle choice back');
  });

  console.log('\n== touch (acceptance 6, emulated touch input)');
  const cdp = await h.ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
  const fingers = async (from, to, n = 10) => {
    await touch('touchStart', [from[0]]);
    for (let k = 2; k <= from.length; k++) await touch('touchStart', from.slice(0, k));
    for (let i = 1; i <= n; i++) await touch('touchMove', from.map((p, j) => [p[0] + (to[j][0] - p[0]) * i / n, p[1] + (to[j][1] - p[1]) * i / n]));
    await touch('touchEnd', []);
    await page.waitForTimeout(100);
  };
  const together = (dx, dy, xs = [-60, 60]) => [xs.map((x) => at(x, 140)), xs.map((x) => at(x + dx, 140 + dy))];
  await view('front');
  a = await cam(); await fingers(...together(90, 0)); b = await cam();
  ok(turned(a, b) < 0.5 && moved(a, b) > 1, `default: two fingers pan (turned ${turned(a, b).toFixed(2)}°)`);
  await settings(async () => { await radio('pcTouchTwo', 'turn'); });
  await view('front');
  a = await cam(); await fingers(...together(90, 0)); b = await cam();
  ok(turned(a, b) > 10, `Two fingers = Turn: two fingers turn (${turned(a, b).toFixed(1)}°)`);
  await view('front');
  a = await cam(); await fingers([at(-40, 140), at(40, 140)], [at(-140, 140), at(140, 140)]); b = await cam();
  ok(b.zoom > a.zoom * 1.8 && turned(a, b) < 3, `pinch still zooms (×${(b.zoom / a.zoom).toFixed(2)}, turned ${turned(a, b).toFixed(2)}°)`);
  await view('front');
  a = await cam(); await fingers(...together(90, 30, [-90, 0, 90])); b = await cam();
  ok(turned(a, b) < 0.5 && moved(a, b) > 1, 'three fingers pan');
  ok(await page.isVisible('[data-touchbar] [data-touch="step"]'), 'the touch keys show Step');
  await page.waitForTimeout(700);   // a tap straight after a three-finger gesture is not turned into a click by the headless browser
  const stepBtn = await page.locator('[data-touchbar] [data-touch="step"]').boundingBox();
  await touch('touchStart', [[stepBtn.x + stepBtn.width / 2, stepBtn.y + stepBtn.height / 2]]); await touch('touchEnd', []);
  await page.waitForTimeout(200);
  ok((await page.getAttribute('[data-touchbar] [data-touch="step"]', 'aria-pressed')) === 'true', 'Step stays pressed');
  await view('front');
  await fingers([at(-80, 140)], [at(55, 140)], 14);
  b = await cam();
  ok(Math.abs(az(b) - 15 * Math.round(az(b) / 15)) < 0.01 && Math.abs(az(b)) > 14, `with Step, one finger turns to a multiple of 15° (${az(b).toFixed(3)}°)`);
  await page.mouse.click(...at(0, 200));
  ok(await page.isHidden('[data-touchbar]') && !(await pc(() => window.partcraft.view.stepOn)), 'a mouse takes the touch keys away and Step with them');

  console.log('\n== MW.467: turn about the selection (off by default)');
  await view('iso');
  const pickSome = async () => {   // click until a face is picked, away from the middle of the view
    for (const [dx, dy] of [[-150, 60], [150, 60], [-110, -40], [110, -40], [0, 120], [-200, 100], [200, 100], [0, -100]]) {
      await page.mouse.click(...at(dx, dy)); await page.waitForTimeout(120);
      if (await pc(() => !!window.partcraft.pick && !!window.partcraft.view.hl)) return true;
    }
    return false;
  };
  ok(await pickSome(), 'a face is picked (highlighted)');
  const centre = () => pc(() => { const v = window.partcraft.view; v.prefs.aboutSel; const c = v.turnPoint ? v.turnPoint() : null; return c ? c.toArray() : null; });
  ok((await centre()) === null, 'setting off: no turn point, whatever is picked');
  const before = await cam();
  await settings(async () => {
    ok(!(await page.isChecked('input[name="pcAboutSel"]')), '"Orbit about the selection" is off by default');
    await page.check('input[name="pcAboutSel"]');
    await h.shot('mw467-settings');
  });
  const after = await cam();
  ok(moved(before, after) < 1e-9 && turned(before, after) < 1e-9 && Math.hypot(...before.p.map((x, i) => x - after.p[i])) < 1e-9, 'switching it on does not move the camera');
  const Pc = await centre();
  ok(!!Pc, 'with a face picked the turn point is the middle of its box: ' + JSON.stringify(Pc?.map((n) => +n.toFixed(2))));
  const scrOf = (p) => pc((p) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(); v.camera.updateMatrixWorld(); const q = v.camera.position.clone().set(...p).project(v.camera); return [(q.x + 1) / 2 * r.width, (1 - q.y) / 2 * r.height]; }, p);
  const gap = (u, w) => Math.hypot(u[0] - w[0], u[1] - w[1]);
  const sBeg = await scrOf(Pc), cBeg = await cam();
  await page.mouse.move(...at(-60, 120)); await page.mouse.down(); await page.mouse.move(...at(-59, 120));
  const sFirst = await scrOf(Pc);
  ok(gap(sBeg, sFirst) < 0.5, `no jump at the first pixel of the drag (${gap(sBeg, sFirst).toFixed(3)} px)`);
  await page.mouse.move(...at(40, 150), { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(80);
  const sEnd = await scrOf(Pc), cEnd = await cam();
  ok(turned(cBeg, cEnd) > 5 && gap(sBeg, sEnd) < 0.5, `the view turns ${turned(cBeg, cEnd).toFixed(0)}° and the selection's middle stays at the same place on screen (${gap(sBeg, sEnd).toFixed(3)} px)`);
  ok(!(await pc(() => window.partcraft.view._mark?.visible)), 'the mark is gone when the drag ends');
  // the same by the keys
  const k0 = await scrOf(Pc), kc = await cam();
  await pc(() => window.partcraft.view.orbitBy(20, 5)); await page.waitForTimeout(50);
  ok(turned(kc, await cam()) > 5 && gap(k0, await scrOf(Pc)) < 0.5, 'a keyboard step turns about it as well');
  // cleared: about the middle of the view as before
  await page.mouse.click(...at(0, -200)); await page.waitForTimeout(120);
  if (await centre()) { await pc(() => window.partcraft.view.setHighlight(null)); }
  ok((await centre()) === null, 'selection cleared: no turn point');
  a = await cam();
  await drag(at(-60, 120), at(40, 150));
  b = await cam();
  ok(turned(a, b) > 5 && moved(a, b) < 1e-6, 'cleared: the turn is about the middle of the view again (target unchanged)');
  // kept after a reload
  await h.open(); await box();
  ok((await stored()).aboutSel === true, 'the choice is stored');
  await settings(async () => {
    ok(await page.isChecked('input[name="pcAboutSel"]'), 'after a reload the setting is still on');
    await page.uncheck('input[name="pcAboutSel"]');
  });
  ok((await stored()).aboutSel === false, 'off again: stored');
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await h.built(); await box();

  console.log('\n== trackpad swipe takes the turning speed');
  await pc(() => { window.partcraft.view.isPad = () => true; });
  const swipe = async () => { await view('front'); await page.mouse.move(...at(0, 150)); const x = await cam(); await page.mouse.wheel(80, 0); await page.waitForTimeout(150); return Math.abs(az(await cam()) - az(x)); };
  const s1 = await swipe();
  await settings(async () => { await page.fill('input[name="pcTurnSpeed"]', '0.5'); });
  await pc(() => { window.partcraft.view.isPad = () => true; });
  const s2 = await swipe();
  ok(s1 > 1 && Math.abs(s2 / s1 - 0.5) < 0.01, `swipe: ${s1.toFixed(1)}° at 1×, ${s2.toFixed(1)}° at 0.5×`);
  await settings(async () => { await page.click('[data-pc-move-reset]'); });

  const errs = h.problems.filter((p) => !/favicon|429|Failed to load resource/.test(p));
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
} catch (err) {
  await h.failed(err);
}
await h.finish();
