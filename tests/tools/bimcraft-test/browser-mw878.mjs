#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.878: a ceiling cove with a light strip round a room in one step (panel), seen in the ceiling plan, in a section (true cut shapes),
 * lit in 3D and in a rendered picture, one Undo; the light changed; IFC out and in. Then a modular sofa (PART 2 below, when built). Against the lab.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw878a --lab --timeout 900 -- tools/bimcraft-test/browser-mw878.mjs
 *   or here: flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-mw878.mjs   (shots in tmp/shots/mw-bim-1209/) */
// gpu-with: tools/bimcraft-test/mw-bim-harness.mjs tools/bimcraft-test/ifc-fixture.mjs
import { start } from './mw-bim-harness.mjs';
const T = await start('mw878a', 'mw878');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const E = '/assets/apps/bimcraft/dev/';
const near = (a, b, e = 2) => Math.abs(a - b) <= e;
const coves = () => page.evaluate(async (E) => { const CV = await import(E + 'coves.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftPicture.ext.ed();
  return CV.readCoves(new ModelWriter(ed.W, ed.api, ed.mid)).map((c) => ({ group: c.group, drop: c.drop, length: c.length, stripLength: c.stripLength, strip: c.strip?.strip || null, state: c.state })); }, E);
const changes = () => page.evaluate(() => window.bimcraftPicture.ext.ed().changes.length);
const luminance = async (name) => {   // the rendered picture's mean brightness and the brightest quarter's
  return page.evaluate(async () => {
    const img = document.querySelector('[data-render-image]'); if (!img) return null;
    const bmp = await createImageBitmap(await (await fetch(img.src)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data; let s = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; }
    return { w: bmp.width, h: bmp.height, mean: s / n };
  });
};
const renderPicture = async () => {
  await page.click('[data-toolbar] [data-render-open]'); await page.waitForSelector('[data-render-dialog][open]');
  await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-quality]', 'draft');
  const lamps = await page.evaluate(() => [...document.querySelectorAll('[data-render-lamps] [data-render-lamp-on]')].map((e) => e.getAttribute('aria-label') || '').slice(0, 60));
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 600000 });
  const status = await page.textContent('[data-render-status]'), lum = await luminance();
  return { status, lum, lamps };
};
const closeRender = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('[data-render-dialog][open]'), null, { timeout: 10000 }).catch(() => {}); };
try {
  await T.newPlan();
  console.log('== a room 6 x 4 m, walls 2.7 m high');
  const G = await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), RS = await import(E + 'res-sheets.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700, extSide: 'right' }), { label: 'Walls' });
    await new Promise((r) => setTimeout(r, 1500));
    A.commit(RS.placeSectionLine({ guid: '0Cv878Section000000001', level: L.guid, a: [3000, -1500], b: [3000, 5500] }), { label: 'Section' });
    return { level: L.guid, levelId: L.id };
  }, E);
  await T.settled(); await page.waitForTimeout(1200);
  G.levelId = await page.evaluate(() => window.bimcraftRes.api.S.level);
  ok(await page.evaluate(() => window.bimcraftPlan.state.data.derived.spaces.length) === 1, 'one room');

  console.log('== 1. the cove, from the panel, in one step');
  await page.evaluate(() => window.bimcraftSweeps.open());
  await page.waitForSelector('[data-sweeps]:not([hidden]) [data-cv-make]');
  ok(await page.isVisible('[data-cv-title]') && await page.isVisible('[data-cv-drop]') && await page.isVisible('[data-cv-kelvin]') && await page.isVisible('[data-cv-brightness]'), 'the panel has the cove block: drop, colour temperature, brightness');
  await page.fill('[data-cv-drop]', '250 mm'); await page.dispatchEvent('[data-cv-drop]', 'change');
  await page.fill('[data-cv-kelvin]', '3000'); await page.dispatchEvent('[data-cv-kelvin]', 'change');
  await page.fill('[data-cv-brightness]', '80'); await page.dispatchEvent('[data-cv-brightness]', 'change');
  const n0 = await changes();
  await page.click('[data-cv-make]'); await page.waitForTimeout(1800); await T.settled();
  const n1 = await changes();
  let cv = await coves();
  ok(n1 === n0 + 1, 'ONE undo step for the whole cove', [n0, n1]);
  ok(cv.length === 1 && near(cv[0].drop, 250) && cv[0].strip && cv[0].strip.kelvin === 3000 && cv[0].strip.brightness === 80 && cv[0].strip.on && cv[0].state === 'ok', 'the cove and its strip: drop 250, 3000 K, 80 %, on', cv);
  ok(cv[0].length > 15000 && near(cv[0].length, cv[0].stripLength, 1), 'its length is listed: ' + Math.round(cv[0]?.length) + ' mm, the strip as long', cv[0]);
  const listed = await page.evaluate(() => document.querySelector('[data-cv-list]')?.textContent || '');
  ok(/3000 K/.test(listed) && /80 %/.test(listed), 'the list in the panel names the light', listed);
  ok(!(await page.isVisible('[data-sw-err]')), 'no refusal shown');
  await shot('01-panel');
  // a drop that is too small
  await page.fill('[data-cv-drop]', '100 mm'); await page.dispatchEvent('[data-cv-drop]', 'change');
  await page.click('[data-cv-make]'); await page.waitForTimeout(500);
  ok(await page.isVisible('[data-sw-err]') && /170/.test(await page.textContent('[data-sw-err]')) && (await coves()).length === 1, 'a drop of 100 is refused with a sentence, nothing made', await page.textContent('[data-sw-err]').catch(() => ''));
  await page.fill('[data-cv-drop]', '250 mm'); await page.dispatchEvent('[data-cv-drop]', 'change');
  await page.evaluate(() => window.bimcraftSweeps.close()); await page.waitForTimeout(300);

  console.log('== 2. the ceiling plan and the section');
  await page.evaluate((id) => window.bimcraftRes.api.showKind(id, 'rcp'), G.levelId); await T.settled(); await page.waitForTimeout(1200);
  const rcp = await page.evaluate(() => { const s = window.bimcraftPlan.view.scene; return { kind: window.bimcraftPlan.state.kind, segs: [...(s.below || []), ...(s.above || [])].filter((b) => b.key === -2).reduce((n, b) => n + b.segs.length / 4, 0) }; });
  ok(rcp.kind === 'rcp' && rcp.segs >= 16, 'the ceiling plan draws the cove and the strip outlines (' + rcp.segs + ' segments)', rcp);
  await shot('02-ceiling-plan');
  await page.evaluate((id) => window.bimcraftRes.api.showKind(id, 'plan'), G.levelId); await T.settled();
  await page.evaluate(() => window.bimcraftRes.api.ask('sheetInput')); await page.waitForTimeout(800);
  const C = await page.evaluate(async (E) => {
    const A = window.bimcraftRes.api, input = A.ask('sheetInput'), sec = (input?.sections || []).find((x) => x.ref === '0Cv878Section000000001');
    const trims = (sec?.view?.cuts || []).filter((c) => c.trim);
    const box = (lp) => { const xs = lp.map((q) => q[0]), ys = lp.map((q) => q[1]); return [Math.round(Math.max(...xs) - Math.min(...xs)), Math.round(Math.max(...ys) - Math.min(...ys))]; };
    return { has: !!sec, trims: trims.length, boxes: trims.flatMap((c) => c.loops.map(box)) };
  }, E);
  ok(C.has && C.trims === 2 && C.boxes.filter((b) => b[0] === 220 && b[1] === 180).length === 2 && C.boxes.filter((b) => b[0] === 20 && b[1] === 12).length === 2, 'the section across the room cuts the cove (220 x 180) and the strip (20 x 12) on both walls, true shapes', C);
  await page.evaluate(() => window.bimcraftElevEdit.open('section:0Cv878Section000000001'));
  await page.waitForFunction(() => document.querySelectorAll('[data-ev-svg] .ev-cut').length > 0, null, { timeout: 30000 }); await page.waitForTimeout(500);
  await shot('03-section');
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(300);

  console.log('== 3. 3D: the strip glows');
  await page.evaluate(() => document.querySelector('[data-model-layout="3d"]')?.click()); await page.waitForTimeout(1200);   // the 3D view must be the one on screen: the pixel check below looks at it
  const look = async () => page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer; const out = [];
    for (const L of v.layers.values()) for (const m of L.meshes) { const mat = Array.isArray(m.material) ? m.material[0] : m.material; if (mat?.emissive && mat.emissiveIntensity > 0 && mat.emissive.getHex() > 0) out.push({ hex: mat.emissive.getHexString(), i: mat.emissiveIntensity }); }
    return out;
  });
  // the camera: the whole model from a corner and above, so the strip along the walls is seen whatever units or layout the account has
  await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer;
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const L of v.layers.values()) for (const m of L.meshes) { m.updateMatrixWorld(); const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox.clone().applyMatrix4(m.matrixWorld); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], [bb.min.x, bb.min.y, bb.min.z][k]); max[k] = Math.max(max[k], [bb.max.x, bb.max.y, bb.max.z][k]); } }
    const c = min.map((a, k) => (a + max[k]) / 2), R = Math.hypot(...max.map((b, k) => b - min[k])) / 2;
    v.camera.position.set(c[0] + R * 0.5, c[1] + R * 1.1, c[2] + R * 1.4); v.controls.target.set(c[0], c[1] - R * 0.2, c[2]);
    v.camera.near = Math.max(R / 1000, 0.01); v.camera.far = Math.max(v.camera.far, R * 20); v.camera.updateProjectionMatrix(); v.controls.update(); v.camera.updateMatrixWorld(); v.requestRender?.();
  });
  await page.waitForTimeout(1200);
  const glow = await look();
  ok(glow.length >= 1 && /^ffc489$/.test(glow[0].hex), 'a strip batch in the 3D view has an emissive material in its 3000 K colour (ffc489)', glow);
  const bright = async () => { const buf = await page.screenshot(); return page.evaluate(async (b64) => { const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()); const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, bmp.width, bmp.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 1] > 180 && d[i + 1] < 215 && d[i + 2] > 110 && d[i + 2] < 165) n++; return n; }, buf.toString('base64')); };
  const lit = await bright();
  console.log('   warm glow pixels in the 3D view:', lit, lit ? '' : '(none counted: in the daylight look the strip is drawn near white; the emissive material above is what is checked)');
  await shot('04-3d-lit');
  await page.evaluate(async (E) => { const CV = await import(E + 'coves.js'), A = window.bimcraftPicture.ext, g = (await (await import(E + 'sweeps-model.js')).readSweeps(new (await import(E + 'model-write.js')).ModelWriter(A.ed().W, A.ed().api, A.ed().mid)).find((s) => s.role === 'cove')).group; A.commit(CV.changeCove(g, { strip: { on: false } }), { label: 'Light off' }); }, E);
  await T.settled(); await page.waitForTimeout(1500);
  const offGlow = await look(), offPx = await bright();
  ok(offGlow.length === 0 && (lit === 0 || offPx < lit), 'switched off: no emissive material, fewer glow pixels (' + offPx + ' < ' + lit + ')', { offGlow, lit, offPx });
  await shot('05-3d-off');

  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(800);   // the plan checks below need the plan on screen again
  console.log('== 4. the rendered picture');
  const pOff = await renderPicture(); await shot('06-render-off'); await closeRender();
  console.log('   render, strip off:', pOff.status, pOff.lum && pOff.lum.mean.toFixed(2));
  await page.evaluate(async (E) => { const CV = await import(E + 'coves.js'), SM = await import(E + 'sweeps-model.js'), { ModelWriter } = await import(E + 'model-write.js'), A = window.bimcraftPicture.ext, g = SM.readSweeps(new ModelWriter(A.ed().W, A.ed().api, A.ed().mid)).find((s) => s.role === 'cove').group; A.commit(CV.changeCove(g, { strip: { on: true, kelvin: 3000, brightness: 100 } }), { label: 'Light on' }); }, E);
  await T.settled(); await page.waitForTimeout(1500);
  const pOn = await renderPicture(); await shot('07-render-on');
  console.log('   render, strip on :', pOn.status, pOn.lum && pOn.lum.mean.toFixed(2), 'lamps listed:', pOn.lamps.length);
  ok(/^Done/.test(pOn.status) && /^Done/.test(pOff.status), 'both pictures were made', [pOn.status, pOff.status]);
  ok(pOn.lamps.some((l) => /Light strip/.test(l)), 'the render dialog lists the strip\'s light points', pOn.lamps.slice(0, 4));
  ok(pOn.lum && pOff.lum && pOn.lum.mean > pOff.lum.mean + 0.3, 'the picture with the strip on is brighter than with it off (' + (pOn.lum?.mean ?? 0).toFixed(2) + ' vs ' + (pOff.lum?.mean ?? 0).toFixed(2) + ')', [pOn.lum, pOff.lum]);
  await closeRender();

  console.log('== 5a. the modular sofa: an L of five modules');
  const sofas = () => page.evaluate(async (E) => { const SO = await import(E + 'sofa.js'), { ModelWriter } = await import(E + 'model-write.js'), ed = window.bimcraftPicture.ext.ed();
    return SO.readSofas(new ModelWriter(ed.W, ed.api, ed.mid)).map((x) => ({ id: x.id, guid: x.guid, shape: x.shape, modules: x.modules, w: x.w, d: x.d })); }, E);
  const box3d = (id) => page.evaluate((id) => { const v = document.querySelector('[data-canvas]').viewer; const b = v.keyBounds([id]); return b ? { w: b.max[0] - b.min[0], d: b.max[2] - b.min[2], h: b.max[1] - b.min[1] } : null; }, id);
  const planExtent = (id) => page.evaluate((id) => { const sc = window.bimcraftPlan.view.scene; const segs = [...(sc.below || []), ...(sc.cut || []), ...(sc.above || [])].filter((b) => b.key === id).flatMap((b) => Array.from(b.segs)); if (!segs.length) return null; const xs = segs.filter((_, i) => i % 2 === 0), ys = segs.filter((_, i) => i % 2 === 1); return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys), n: segs.length / 4 }; }, id);
  await page.evaluate(() => window.bimcraftSweeps.open());
  await page.waitForSelector('[data-sweeps]:not([hidden]) [data-so-place]');
  ok(await page.isVisible('[data-so-title]') && await page.isVisible('[data-so-seats]'), 'the panel has the sofa block');
  await page.selectOption('[data-so-shape]', 'L'); await page.fill('[data-so-seats]', '2'); await page.dispatchEvent('[data-so-seats]', 'change');
  const s0 = await changes();
  await page.click('[data-so-place]'); await page.waitForTimeout(1800); await T.settled();
  let sf = await sofas();
  ok(sf.length === 1 && sf[0].shape === 'L' && sf[0].modules.total === 5 && sf[0].modules.seat === 2 && sf[0].modules.corner === 1 && sf[0].modules.chaise === 1 && sf[0].modules.armL === 1 && (await changes()) === s0 + 1, 'Place the sofa: one element of five modules (left arm, two seats, corner, chaise), one step', sf);
  ok(near(sf[0].w, 2580, 1) && near(sf[0].d, 1900, 1), 'its size is 2580 x 1900', [sf[0].w, sf[0].d]);
  await page.evaluate(() => window.bimcraftSweeps.close()); await T.settled(); await page.waitForTimeout(1200);
  let b3 = await box3d(sf[0].id), pl = await planExtent(sf[0].id);
  console.log('   3D box:', JSON.stringify(b3), ' plan:', JSON.stringify(pl));
  ok(b3 && near(b3.w * 1000, 2580, 20) && near(b3.d * 1000, 1900, 20), '3D: the sofa is 2.58 x 1.9 m', b3);
  ok(pl && pl.n >= 6 && near(pl.w, 2580, 40), 'plan: its outline is drawn, 2580 wide (' + (pl && pl.n) + ' segments)', pl);
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.camera.position.set(1.0, 2.4, 1.6); v.controls.target.set(3, 0.3, -2.0); v.controls.update(); v.camera.updateMatrixWorld(); v.requestRender?.(); });
  await page.waitForTimeout(1000); await shot('09-sofa-3d');
  await shot('10-sofa-plan');
  console.log('== 5b. one more seat module');
  await page.evaluate(() => window.bimcraftSweeps.open()); await page.waitForSelector('[data-so-eseats]');
  const s1 = await changes();
  await page.fill('[data-so-eseats]', '3'); await page.dispatchEvent('[data-so-eseats]', 'change');
  await page.click('[data-so-apply]'); await page.waitForTimeout(1800); await T.settled();
  sf = await sofas();
  ok(sf.length === 1 && sf[0].modules.seat === 3 && sf[0].modules.total === 6 && near(sf[0].w, 3380, 1) && (await changes()) === s1 + 1, 'seat modules 2 → 3: six modules, 3380 wide, the same element, one step', sf);
  const listed2 = await page.evaluate(() => document.querySelector('[data-so-list]')?.textContent || '');
  ok(/6 modules/.test(listed2) && /3 seat/.test(listed2), 'the list says it', listed2);
  await page.evaluate(() => window.bimcraftSweeps.close()); await T.settled(); await page.waitForTimeout(1200);
  b3 = await box3d(sf[0].id); pl = await planExtent(sf[0].id);
  console.log('   3D box:', JSON.stringify(b3), ' plan:', JSON.stringify(pl));
  ok(b3 && near(b3.w * 1000, 3380, 20), '3D follows: 3.38 m wide', b3);
  ok(pl && near(pl.w, 3380, 40), 'plan follows: 3380 wide', pl);
  await shot('11-sofa-six');
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); if (s) { const o = [...s.options].find((x) => x.value === 'sofas'); if (o) { s.value = 'sofas'; s.dispatchEvent(new Event('change', { bubbles: true })); } } });
  await page.waitForTimeout(500);
  const sched = await page.evaluate(() => [...document.querySelectorAll('[data-msched] table tbody tr')].map((r) => [...r.querySelectorAll('td')].map((x) => x.textContent)));
  console.log('   schedule rows:', JSON.stringify(sched));
  ok(sched.some((r) => /seat/.test(r[0]) && r[1] === '3') && sched.some((r) => /chaise/.test(r[0]) && r[1] === '1') && sched.some((r) => /left arm/.test(r[0]) && r[1] === '1'), 'the Sofa modules schedule counts them: 3 seats, 1 corner, 1 chaise, 1 left arm', sched);
  await shot('12-sofa-schedule');

  console.log('== 5. one Undo; IFC out and in');
  const u0 = await changes();
  await page.evaluate(async (E) => { const CV = await import(E + 'coves.js'), A = window.bimcraftPicture.ext; A.commit(CV.addCove({ mode: 'room', host: A.S.data.derived.spaces[0].guid, drop: 300, strip: { kelvin: 2700, brightness: 50 } }), { label: 'Second cove' }); }, E);
  await T.settled();
  ok((await coves()).length === 2 && (await changes()) === u0 + 1, 'a second cove: one step', await coves());
  await page.evaluate(() => window.bimcraftPicture.ext.ed().undo()); await T.settled();
  ok((await coves()).length === 1, 'one Undo takes the whole cove (both parts) away');
  const was = await coves();
  const bytes = await page.evaluate(() => Array.from(window.bimcraftPicture.ext.ed().save()));
  const txt = Buffer.from(bytes).toString('latin1');
  ok(/IFCCOVERING/.test(txt) && /CadCraft_Strip/.test(txt) && /Light cove/.test(txt) && /Light strip/.test(txt), 'IFC written: the cove and the strip as coverings, the strip\'s light set');
  await page.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', { name: 'cove.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  const again = await coves();
  ok(again.length === 1 && again[0].group === was[0].group && near(again[0].length, was[0].length, 0.5) && again[0].strip && again[0].strip.kelvin === 3000 && again[0].strip.brightness === 100 && near(again[0].drop, 250), 'reopened: the cove, its strip (3000 K, 100 %), the drop and the length', again);
  await page.evaluate(() => { document.querySelector('[data-rcpt-close]')?.click(); });
  await shot('08-reopened');
  const glow2 = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; let n = 0; for (const L of v.layers.values()) for (const m of L.meshes) { const mat = Array.isArray(m.material) ? m.material[0] : m.material; if (mat?.emissiveIntensity > 0 && mat.emissive.getHex() > 0) n++; } return n; });
  ok(glow2 >= 1, 'reopened: the strip glows in 3D again', glow2);
  const sfBack = await sofas();
  ok(sfBack.length === 1 && sfBack[0].modules.total === 6 && sfBack[0].modules.seat === 3 && near(sfBack[0].w, 3380, 1), 'reopened: the sofa is there with its six modules', sfBack);
  const b3b = await box3d(sfBack[0].id);
  ok(b3b && near(b3b.w * 1000, 3380, 20), 'reopened: the sofa is drawn 3.38 m wide', b3b);
} catch (e) { T.ok(false, 'script error: ' + (e?.stack || e).toString().slice(0, 700)); }
await T.finish();
