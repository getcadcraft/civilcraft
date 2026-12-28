#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-grid-below.mjs (MW.1551): Settings > ModelCraft > Grid and ground from below. Pixels of fixed views of the lab page,
 * from above and from below, at 100, 50 and 0 %, against a before-picture drawn with the change stubbed out; turning through
 * edge-on; the slider in Settings, kept after a reload; CadCraft's 3D tab starts with the synced view.
 *   node tools/modelcraft-test/browser-grid-below.mjs        (on the lab server, as root)
 */
import { execFileSync } from 'node:child_process';
import { start, ok, BASE, adminPhp } from './mw-1209-lib.mjs';
import { showSetting } from '../shell-test/show-setting.mjs';

const T = await start();
const { ev, frame, shot, page } = T;
await ev(() => { try { localStorage.removeItem('modelcraft.settings.gridBelow'); } catch {} });
// a fresh profile: no setting stored. Helpers in the page.
await ev(() => {
  const v = window.modelcraft.view;
  const G = window.__g = {
    pics: {},
    cam(z, persp = true, dz = 0) { v.cam.set({ eye: [5, -7, z + dz], target: [0.5, 0.5, dz], fov: 45, persp }); },
    draw() { v.draw(); },
    grab(name) { v.draw(); const c = document.createElement('canvas'); c.width = v.gl.width; c.height = v.gl.height; const g = c.getContext('2d'); g.drawImage(v.gl, 0, 0); G.pics[name] = g.getImageData(0, 0, c.width, c.height).data; return name; },
    // how many pixels differ, and the summed difference
    diff(a, b) { const p = G.pics[a], q = G.pics[b]; let n = 0, sum = 0; for (let i = 0; i < p.length; i += 4) { const d = Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]); if (d > 3) n++; sum += d; } return { n, sum }; },
    percent(p) { const o = G.ui || (G.ui = v.ui); G.p = p; v.ui = () => ({ ...o(), gridBelow: G.p, floorGrid: G.grid ?? o().floorGrid }); v.builtFor = null; },
    // the view as it was before this row: no fading at all
    before(name) { const f = v.fadeBelow; v.fadeBelow = () => {}; v.ground.material.opacity = 0.28; v.ground.material.visible = true; v.builtFor = null; G.grab(name); v.fadeBelow = f; v.builtFor = null; return name; },
  };
});
const g = (fn, arg) => ev(fn, arg);
ok(await g(() => window.modelcraft.settings.gridBelow) === 100, 'a fresh profile: the setting is 100 %');

for (const persp of [true, false]) {
  const kind = persp ? 'perspective' : 'parallel';
  console.log('\n== grid lines alone, ' + kind);
  for (const [side, z] of [['above', 5], ['below', -5]]) {
    const r = await g(([z, persp]) => {
      const G = window.__g; G.cam(z, persp);
      G.grid = false; G.percent(100); G.grab('none');
      G.grid = true; G.before('before');
      const out = {};
      for (const p of [100, 50, 0]) { G.percent(p); G.grab('p' + p); out['s' + p] = G.diff('p' + p, 'none').sum; out['d' + p] = G.diff('p' + p, 'before').n; }
      return out;
    }, [z, persp]);
    console.log('  ' + side + ' ' + JSON.stringify(r));
    ok(r.s100 > 0 && r.d100 === 0, `${kind} ${side}: 100 % is pixel for pixel the picture from before the change`);
    if (side === 'above') ok(r.d50 === 0 && r.d0 === 0, `${kind} above: 50 % and 0 % change no pixel`);
    else {
      const half = r.s50 / r.s100, none = r.s0 / r.s100;
      ok(half > 0.55 && half < 0.8, `${kind} below: at 50 % the lines are about two thirds as strong`, half.toFixed(3));
      ok(none > 0.2 && none < 0.5, `${kind} below: at 0 % the lines remain at about a third`, none.toFixed(3));
    }
  }
}

console.log('\n== a box on the ground, shadows on');
await g(() => { window.__box([0, 0, 0], [2, 2, 1]); window.modelcraft.view.style = { ...window.modelcraft.view.style, shadows: true }; window.__g.grid = false; });
await frame();
for (const [side, z] of [['above', 5], ['below', -5]]) {
  const r = await g(([z]) => {
    const G = window.__g, v = window.modelcraft.view; G.cam(z); G.before('before');
    const out = { shadows: v.ground.visible };
    for (const p of [100, 50, 0]) {
      G.percent(p); G.grab('p' + p); out['d' + p] = G.diff('p' + p, 'before').n;
      out['mat' + p] = [v.ground.material.opacity, v.ground.material.visible];
      const up = v.fadeBelow; v.fadeBelow = (...a) => { up.apply(v, a); v.ground.material.visible = false; };
      G.grab('bare'); v.fadeBelow = up; v.builtFor = null;
      out['ground' + p] = G.diff('p' + p, 'bare').n;   // pixels the shadow catcher covers
    }
    return out;
  }, [z]);
  console.log('  ' + side + ' ' + JSON.stringify(r));
  ok(r.shadows && r.d100 === 0, `box ${side}: 100 % is the picture from before`);
  if (side === 'above') ok(r.ground0 > 100 && r.d0 === 0 && r.mat0[1] === true && r.mat0[0] === 0.28, 'box above at 0 %: ground and shadow as before');
  else ok(r.ground0 === 0 && r.mat0[1] === false && Math.abs(r.mat50[0] - 0.14) < 1e-12, 'box below at 0 %: no ground pixel covers the box; 50 % halves the shadow');
  await g(([z]) => { window.__g.cam(z); window.__g.percent(0); window.__g.grid = true; window.__g.draw(); window.__g.grid = false; }, [z]);
  await shot('grid-below-box-' + side);
}

console.log('\n== turning slowly through edge-on');
for (const persp of [true, false]) {
  const r = await g((persp) => {
    const G = window.__g, v = window.modelcraft.view; G.grid = true; G.percent(0);
    const seq = [];
    for (let deg = 4; deg >= -12; deg -= 0.25) {
      const a = deg * Math.PI / 180;
      v.cam.set({ eye: [0, -9 * Math.cos(a), 9 * Math.sin(a)], target: [0, 0, 0], fov: 45, persp });
      G.draw();
      seq.push([v.ground.material.visible ? v.ground.material.opacity / 0.28 : 0, v.xmat('floor').opacity / v.xmat('floor').userData.full]);
    }
    let back = 0, step = 0;
    for (let i = 1; i < seq.length; i++) for (const k of [0, 1]) { if (seq[i][k] > seq[i - 1][k] + 1e-12) back++; step = Math.max(step, seq[i - 1][k] - seq[i][k]); }
    return { first: seq[0], last: seq.at(-1), back, step };
  }, persp);
  console.log('  ' + JSON.stringify(r));
  ok(r.first[0] === 1 && r.first[1] === 1 && r.last[0] < 0.001 && Math.abs(r.last[1] - 1 / 3) < 1e-9 && r.back === 0 && r.step < 0.1, (persp ? 'perspective' : 'parallel') + ': the fade only goes one way, in small steps');
}

console.log('\n== the slider in Settings, kept after a reload');
await g(() => { const v = window.modelcraft.view; v.ui = window.__g.ui; v.builtFor = null; v.invalidate(); window.modelcraft.model.dirty = false; });
const open = async () => { await page.click('[data-settings-open]'); await page.click('[data-settings-tab="app"]'); await showSetting(page, 'input[name="mcGridBelow"]'); };
await open();
await page.locator('input[name="mcGridBelow"]').fill('35'); await frame();
let s = await g(() => ({ set: window.modelcraft.settings.gridBelow, ui: window.modelcraft.view.ui().gridBelow, out: document.querySelector('[data-mc-gridbelow-out]').textContent }));
ok(s.set === 35 && s.ui === 35 && s.out === '35 %', 'the slider sets it and says so', JSON.stringify(s));
await shot('grid-below-settings');
await page.keyboard.press('Escape'); await frame();
ok(!(await g(() => JSON.stringify(window.modelcraft.file()).includes('gridBelow'))), 'not in the saved file');
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 }); await frame();
s = await g(() => ({ set: window.modelcraft.settings.gridBelow, ui: window.modelcraft.view.ui().gridBelow, box: document.querySelector('input[name="mcGridBelow"]').value }));
ok(s.set === 35 && s.ui === 35 && s.box === '35', 'kept after a reload', JSON.stringify(s));
await open(); await page.locator('input[name="mcGridBelow"]').fill('100'); await page.keyboard.press('Escape'); await frame();

console.log('\n== CadCraft 3D tab with the synced view');
await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'load' });
await page.waitForFunction(() => window.cadcraft?.host, null, { timeout: 90000 });
await page.click('[data-tabs] [role="tab"]:has-text("3D")');
await page.waitForFunction(() => window.cadcraft.host.ws3d?.active === true, null, { timeout: 30000 });
await frame();
ok(await g(() => typeof window.cadcraft.host.ws3d.view3d?.fadeBelow === 'function' && window.cadcraft.host.ws3d.view3d.ground.material.opacity === 0.28), 'the 3D tab is up, the new view code loaded, nothing faded');
await shot('grid-below-cad3d');
await T.finish('grid-below');
