#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-section.mjs — the live section view (0.4 P13) in headless Chromium: View › Views › Section view and key X, the
 * card's plane / position / flip / caps, the filled cut read back from the rendered pixels (the cap is tinted, the hole
 * through it is not), picks that pass what is cut away, a flat face picked as the plane, Esc, and the same cut on an
 * assembly's two placed parts (clipping on both, caps written for both). No console errors, one toolbar row.
 *   node tools/partcraft-test/browser-section.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** 0.15 MW.838: "Facing the view" on the block with the hole, the part already open and no section showing. */
async function facingTheView(h, { sec, pixel, screenOf, pressX, reddish }) {
  const { page, ok, pc, built, shot } = h;
  const MID = [50, 25, 10];
  const menu = (cmd) => pc((cmd) => document.querySelector(`.pc-tools [data-cmd="${cmd}"]`).click(), cmd);   // an item of the closed Views menu
  console.log('\n== section view: facing the view');
  /** How far the cut's normal is from the direction toward the eye, and its depth from the middle of the box. */
  const state = () => pc((m) => {
    const v = window.partcraft.view, s = v.section, d = v.camera.getWorldDirection(v.camera.position.clone());
    return { n: s.n, c: s.c, off: Math.hypot(s.n[0] + d.x, s.n[1] + d.y, s.n[2] + d.z), depth: s.c - (s.n[0] * m[0] + s.n[1] * m[1] + s.n[2] * m[2]) };
  }, MID);
  /** Read the rendered pixels at spots of the cut plane that lie inside the solid: { spots, bad }. */
  const face = () => pc(([m]) => {
    const v = window.partcraft.view, s = v.section, V = v.camera.position.constructor;
    v.renderNow();
    const c = v.canvas, o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
    const g = o.getContext('2d'); g.drawImage(c, 0, 0);
    const img = g.getImageData(0, 0, c.width, c.height).data;
    const n = new V(...s.n), u = new V(1, 0, 0).applyQuaternion(v.camera.quaternion), w = new V(0, 1, 0).applyQuaternion(v.camera.quaternion);
    const p0 = new V(...m).addScaledVector(n, s.c - n.dot(new V(...m)));
    let spots = 0, bad = 0;
    for (let i = -56; i <= 56; i += 4) for (let j = -56; j <= 56; j += 4) {
      const p = p0.clone().addScaledVector(u, i).addScaledVector(w, j);
      if (p.x < 2 || p.x > 98 || p.y < 2 || p.y > 48 || p.z < 2 || p.z > 18 || Math.hypot(p.x - 50, p.y - 25) < 12) continue;
      const q = p.project(v.camera), x = Math.round((q.x + 1) / 2 * c.width), y = Math.round((1 - q.y) / 2 * c.height);
      if (x < 0 || y < 0 || x >= c.width || y >= c.height) continue;
      const k = (y * c.width + x) * 4;
      spots++; if (!(img[k] - img[k + 2] > 10)) bad++;
    }
    return { spots, bad };
  }, [MID]);

  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await pressX();
  await page.selectOption('[data-section-plane]', 'view'); await frames(page);
  let s = await state();
  ok(s.off < 1e-9 && Math.abs(s.depth) < 1e-9, `Plane › Facing the view: normal toward the eye (${s.n.map((v) => v.toFixed(4))}), through the middle of the box (depth ${s.depth})`);
  let f = await face();
  ok(f.spots > 10 && f.bad <= f.spots * 0.02, `the cut face is filled (${f.spots} spots read, ${f.bad} not tinted)`);
  await shot('section-facing-iso');

  // every frame drawn from here on: square to the camera, cut and fill in place
  await pc(() => {
    const v = window.partcraft.view, r = v.renderer, real = r.render.bind(r);
    window.__frames = { n: 0, wrong: 0, real };
    r.render = (scene, cam) => {
      if (scene === v.scene) {
        const s = v.section, d = cam.getWorldDirection(cam.position.clone()), q = v.capQuad;
        const nq = q && cam.position.clone().set(0, 0, 1).applyQuaternion(q.quaternion);
        window.__frames.n++;
        if (!s || !q || v.mesh.material.clippingPlanes?.length !== 1 || Math.hypot(s.n[0] + d.x, s.n[1] + d.y, s.n[2] + d.z) > 1e-9 || Math.hypot(nq.x + d.x, nq.y + d.y, nq.z + d.z) > 1e-6
          || Math.abs(v.mesh.material.clippingPlanes[0].constant - s.c) > 1e-12) window.__frames.wrong++;
      }
      return real(scene, cam);
    };
  });
  const seen = [];
  for (let k = 0; k < 12; k++) {
    await pc((k) => window.partcraft.view.orbitBy(30, k % 4 < 2 ? 11 : -11), k); await frames(page);
    f = await face(); seen.push(f);
  }
  ok(seen.every((x) => x.spots > 3 && x.bad <= x.spots * 0.02), `orbiting all the way round: filled at each of 12 stops (${seen.map((x) => x.bad + '/' + x.spots).join(' ')} not tinted)`);
  // the pointer's own orbit, a slow drag across the view
  const box = await page.locator('.pc-stage canvas').first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.2); await page.mouse.down();
  for (let k = 1; k <= 30; k++) await page.mouse.move(box.x + box.width * 0.75 - k * 12, box.y + box.height * 0.2 + k * 4);
  await page.mouse.up(); await frames(page);
  const fr = await pc(() => ({ n: window.__frames.n, wrong: window.__frames.wrong }));
  s = await state();
  ok(fr.n > 30 && fr.wrong === 0 && s.off < 1e-9, `every drawn frame (${fr.n}) had the cut square to the screen with its fill (${fr.wrong} wrong)`);
  await shot('section-facing-turned');

  // the depth
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await frames(page);
  await page.fill('[data-section-at]', '5'); await page.press('[data-section-at]', 'Enter'); await frames(page);
  s = await state();
  ok(Math.abs(s.depth - 5) < 1e-9, `typing 5: the cut is 5 mm nearer than the middle (${s.depth})`);
  const ends = () => pc(() => { const e = document.querySelector('[data-section-slider]'); return [Number(e.min), Number(e.max), Number(e.value)]; });
  const before = await ends();
  await pc(() => window.partcraft.view.orbitBy(70, 25)); await frames(page);
  s = await state();
  const after = await ends(), half = await pc(([n]) => Math.abs(n[0]) * 50 + Math.abs(n[1]) * 25 + Math.abs(n[2]) * 10, [s.n]);
  ok((await page.inputValue('[data-section-at]')) === '5' && Math.abs(s.depth - 5) < 1e-9 && s.off < 1e-9, 'after orbiting the box still says 5 and the cut is 5 mm from the middle along the new line of sight');
  ok(Math.abs(after[1] - half) < 1e-6 && Math.abs(after[0] + half) < 1e-6 && Math.abs(after[2] - 5) < 1e-6 && Math.abs(after[1] - before[1]) > 0.1, `the slider's ends are worked out again (±${before[1].toFixed(3)} → ±${after[1].toFixed(3)}), still at 5`);

  // pan and zoom
  const at = await state();
  await pc(() => window.partcraft.view.panBy(0.15, -0.1)); await frames(page);
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4); await page.mouse.wheel(0, -300); await frames(page);
  await page.mouse.wheel(0, 500); await frames(page);
  s = await state();
  ok(s.n.every((v, i) => Math.abs(v - at.n[i]) < 1e-9) && Math.abs(s.c - at.c) < 1e-9, 'panning and zooming do not move the cut');
  const off = await pc(() => { const e = document.querySelector('[data-section-flip]'), l = e.closest('label'); return { disabled: e.disabled, checked: e.checked, grey: l.classList.contains('is-off') && Number(getComputedStyle(l).opacity) < 1, why: l.getAttribute('title') || l.getAttribute('data-bs-original-title') || '' }; });
  ok(off.disabled && !off.checked && off.grey && /near side/i.test(off.why), `Cut away the other side is greyed, with the reason: "${off.why}"`);
  await pc(() => { window.partcraft.view.renderer.render = window.__frames.real; });

  // picking goes through the cut
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await frames(page);
  await page.fill('[data-section-at]', '0'); await page.press('[data-section-at]', 'Enter'); await frames(page);
  const hit = await pc(([x, y]) => { const hh = window.partcraft.view.pickAt(x, y, { edges: false, planes: false }); return hh && hh.point ? hh.point : null; }, await screenOf([20, 10, 20]));
  ok(!hit || hit[2] <= 10 + 1e-6, `a click goes through the cut (${hit ? 'z ' + hit[2].toFixed(3) : 'nothing behind'})`);
  // Measure reads the arc of the cut outline
  await menu('view-measure'); await page.waitForSelector('[data-measure]');
  const [ax, ay] = await screenOf([60, 25, 10]);
  await page.mouse.click(ax, ay); await page.waitForTimeout(600);
  const arc = await pc(() => [...document.querySelectorAll('[data-measure] dt')].map((d) => d.textContent + ': ' + d.nextElementSibling.textContent).join(' | '));
  ok(/(Radius|Diameter)/.test(arc) && /\b(10|20) mm/.test(arc), `Measure picks the hole's circle on the cut face (${arc})`);
  await menu('view-measure'); await page.waitForTimeout(100);

  // a sketch on a face left by the cut (the top face, behind the cut face): it opens on that face and the cut closes
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await frames(page);
  if (!(await page.isVisible('[data-section]'))) await pressX();
  await page.selectOption('[data-section-plane]', 'view'); await frames(page);
  const [fx, fy] = await screenOf([20, 50, 4]);
  await page.mouse.click(fx, fy); await page.waitForTimeout(150);
  await h.tool('sketch'); await page.waitForTimeout(400);
  const sk = await pc(() => ({ mode: window.partcraft.mode, cut: !!window.partcraft.view.section, n: window.partcraft.view.sketchFrame?.n, o: window.partcraft.view.sketchFrame?.o }));
  ok(sk.mode === 'sketch' && !sk.cut && sk.n && Math.abs(sk.n[1] - 1) < 1e-9 && Math.abs(sk.o[1] - 50) < 1e-9, `a sketch starts on the face picked through the cut (${JSON.stringify(sk)})`);
  await h.tool('exit-sketch'); await built();
  ok(await pc(() => window.partcraft.mode === 'model'), 'back in the model');

  // Freeze
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await frames(page);
  if (!(await page.isVisible('[data-section]'))) await pressX();
  await page.selectOption('[data-section-plane]', 'view'); await frames(page);
  const kept = await state();
  await page.click('[data-section-freeze]'); await frames(page);
  const label = await pc(() => { const e = document.querySelector('[data-section-plane]'); return [e.value, e.options[e.selectedIndex].textContent]; });
  ok(label[0] === 'face' && label[1] === 'Custom plane' && !(await page.isDisabled('[data-section-flip]')) && !(await page.isVisible('[data-section-freeze]')), `Freeze: the plane choice reads "${label[1]}"`);
  await pc(() => window.partcraft.view.orbitBy(90, 0)); await frames(page);
  let z = await state();
  ok(z.n.every((v, i) => Math.abs(v - kept.n[i]) < 1e-12) && Math.abs(z.c - kept.c) < 1e-12 && z.off > 0.5, `orbiting after Freeze: the plane stays in the model and is seen from the side (${z.off.toFixed(3)} off the line of sight)`);
  await shot('section-facing-frozen-side');
  await page.fill('[data-section-at]', String(kept.c - 7)); await page.press('[data-section-at]', 'Enter'); await frames(page);
  z = await state();
  ok(z.n.every((v, i) => Math.abs(v - kept.n[i]) < 1e-12) && Math.abs(z.c - (kept.c - 7)) < 1e-9, 'the position moves it along its own direction');
  await page.locator('[data-section-slider]').focus(); await page.keyboard.press('ArrowRight'); await frames(page);
  const z2 = await state();
  ok(z2.c > z.c && z2.n.every((v, i) => Math.abs(v - kept.n[i]) < 1e-12), `the slider moves it too (${z.c.toFixed(3)} → ${z2.c.toFixed(3)})`);
  await page.focus('.pc-stage canvas'); await page.keyboard.press('Escape'); await frames(page);
  ok((await sec()) === null && !reddish(await pixel([20, 10, 20])), 'Esc: the whole model is back');

  // a heavy mesh: the same orbit with a fixed cut and with the cut facing the view (the model is rebuilt after)
  const dense = await pc(() => {
    const v = window.partcraft.view, m = v.data;
    let P = Array.from(m.positions), I = Array.from(m.indices);
    while (I.length / 3 < 200000) {
      const mids = new Map(), out = [];
      const half = (a, b) => { const k = a < b ? a + ':' + b : b + ':' + a; let i = mids.get(k); if (i === undefined) { i = P.length / 3; for (let c = 0; c < 3; c++) P.push((P[a * 3 + c] + P[b * 3 + c]) / 2); mids.set(k, i); } return i; };
      for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]], ab = half(a, b), bc = half(b, c), ca = half(c, a); out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
      I = out;
    }
    v.setMesh({ positions: new Float32Array(P), indices: new Uint32Array(I), edgeSegs: m.edgeSegs });
    return I.length / 3;
  });
  const orbit = () => pc(() => new Promise((done) => {
    const v = window.partcraft.view, gl = v.renderer.getContext(), px = new Uint8Array(4), times = [];
    let k = 0, last = 0;
    const step = (now) => {
      if (last) times.push(now - last);
      last = now;
      if (k++ === 90) { times.sort((a, b) => a - b); done({ median: times[45], p95: times[84] }); return; }
      v.orbitBy(4, 0); v.renderNow(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // wait for the card
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }));
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await pressX();
  await page.selectOption('[data-section-plane]', 'front'); const fixed = await orbit();
  await page.selectOption('[data-section-plane]', 'view'); const turning = await orbit();
  const gpu = await pc(() => { const gl = window.partcraft.view.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
  ok(turning.median < 50 && turning.median < fixed.median + 8, `${dense} triangles: a frame takes ${turning.median.toFixed(1)} ms (p95 ${turning.p95.toFixed(1)}) facing the view, ${fixed.median.toFixed(1)} ms (p95 ${fixed.p95.toFixed(1)}) with a fixed plane — ${gpu}`);
  await page.focus('.pc-stage canvas'); await page.keyboard.press('Escape'); await frames(page);
  await pc(() => { const w = window.partcraft; w.view.setMesh(w.regen.mesh); });
  await built();
}

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const rows = () => page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
  const screenOf = (p) => pc((p) => {
    const v = window.partcraft.view, q = v.camera.position.clone().set(p[0], p[1], p[2]).project(v.camera), r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, p);
  /** The rendered RGB at a world point (the WebGL canvas keeps its drawing buffer). */
  const pixel = async (p) => {
    const [x, y] = await screenOf(p);
    return pc(([x, y]) => {
      const v = window.partcraft.view, c = v.canvas; v.renderNow();
      const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
      const g = o.getContext('2d'); g.drawImage(c, 0, 0);
      const r = c.getBoundingClientRect();
      return [...g.getImageData(Math.round((x - r.left) * c.width / r.width), Math.round((y - r.top) * c.height / r.height), 1, 1).data].slice(0, 3);
    }, [x, y]);
  };
  const reddish = (c) => c[0] - c[2] > 10;   // the cap: body grey pulled toward the warm layer colour (the grey body reads r − b ≈ −13)
  const sec = () => pc(() => window.partcraft.view.section && { n: window.partcraft.view.section.n, c: window.partcraft.view.section.c, caps: !!window.partcraft.view.capQuad });
  const turned = () => pc(() => { const v = window.partcraft.view, n = v.section.n, d = v.camera.getWorldDirection(v.camera.position.clone()); return Math.hypot(n[0] + d.x, n[1] + d.y, n[2] + d.z); });
  const near3 = (a, b, t = 1e-9) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= t);
  const pressX = async () => { await page.focus('.pc-stage canvas'); await page.keyboard.press('x'); await page.waitForTimeout(80); };

  console.log('\n== section view: a 100 × 50 × 20 block with a Ø20 hole along Z');
  // front-plane sketch extruded +Z: x 0…100, y 0…50, z 0…20; the hole's axis at (50, 25)
  await pc((t) => window.partcraft.openText(t, 'Section.partcraft.json'), await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Section');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]); S.addCircle(sk, [50, 25], 10);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    return JSON.stringify(part);
  }));
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(150);
  const items = await page.evaluate(() => [...document.querySelectorAll('[data-views-menu] [data-cmd]')].map((b) => b.dataset.cmd).join());
  ok(['view-measure', 'view-mass', 'view-section'].every((c) => items.split(',').includes(c)), `Views holds Measure, Mass properties, Section view (${items})`);
  const topBefore = await pixel([20, 10, 20]);
  ok(!reddish(topBefore), `before the cut the top face is body grey (${topBefore})`);

  await pressX();
  ok(await page.isVisible('[data-section]') && (await page.getAttribute('[data-cmd="view-section"]', 'aria-checked')) === 'true', 'X opens the Section view card; the menu item is checked');
  let s = await sec();
  ok(s && near3(s.n, [0, 0, 1]) && Math.abs(s.c - 10) < 1e-9 && s.caps, `default: the front plane through the middle of the model (cut away z > ${s?.c}), caps on`);
  await shot('section-front');
  const cap = await pixel([20, 10, 10]), hole = await pixel([50, 25, 10]);
  ok(reddish(cap), `the cut face at (20, 10, 10) is filled (${cap})`);
  ok(!reddish(hole), `the hole through it stays open (${hole} at its axis)`);
  const hit = await pc(([x, y]) => { const hh = window.partcraft.view.pickAt(x, y); return hh && hh.point ? hh.point : null; }, await screenOf([20, 10, 20]));
  ok(!hit || hit[2] <= 10 + 1e-6, `a click where the top face was goes through the cut (${hit ? 'z ' + hit[2].toFixed(3) : 'nothing'})`);
  ok(await pc(() => Math.abs(window.partcraft.regen.stats.volume - (100 * 50 - Math.PI * 100) * 20) < 1e-6), 'the part is unchanged: volume (5000 − 100π)·20');

  await page.fill('[data-section-at]', '5'); await page.press('[data-section-at]', 'Enter');
  s = await sec();
  ok(s && Math.abs(s.c - 5) < 1e-12 && Math.abs(Number(await page.inputValue('[data-section-slider]')) - 5) < 1e-9, 'typing 5 mm moves the plane and the slider');
  await page.check('[data-section-flip]');
  s = await sec();
  ok(s && near3(s.n, [0, 0, -1]) && Math.abs(s.c + 5) < 1e-12, 'Cut away the other side: the same plane, z < 5 cut away');
  await page.uncheck('[data-section-caps]');
  ok(!(await sec()).caps, 'Fill the cut faces off: no cap');
  await page.check('[data-section-caps]'); await page.uncheck('[data-section-flip]');
  await page.selectOption('[data-section-plane]', 'right');
  s = await sec();
  ok(s && near3(s.n, [1, 0, 0]) && Math.abs(s.c - 50) < 1e-9, `Plane › Right (YZ): through the middle, x = ${s?.c}`);

  // a picked flat face: the top (z 20) — then 15 mm puts the cut 5 below it
  await page.selectOption('[data-section-plane]', 'front');
  await page.fill('[data-section-at]', '30'); await page.press('[data-section-at]', 'Enter');   // nothing cut, so the top is clickable
  await page.click('[data-section-pick]');
  const [tx, ty] = await screenOf([20, 10, 20]);
  await page.mouse.click(tx, ty); await page.waitForTimeout(80);
  s = await sec();
  ok(s && near3(s.n, [0, 0, 1], 1e-9) && Math.abs(s.c - 20) < 1e-9 && (await page.inputValue('[data-section-plane]')) === 'face', 'Pick a face, then the top face: the plane lies on it (n +Z, at 20), "Picked face" chosen');
  await page.fill('[data-section-at]', '15'); await page.press('[data-section-at]', 'Enter');
  { const s15 = await sec(), p15 = await pixel([20, 10, 15]); ok(Math.abs(s15.c - 15) < 1e-12 && reddish(p15), `moved to 15 mm: cut 5 below the top, filled (${JSON.stringify(s15)}, ${p15})`); }
  await page.focus('.pc-stage canvas'); await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  ok(!(await page.isVisible('[data-section]')) && (await sec()) === null && !reddish(await pixel([20, 10, 20])), 'Esc closes it: the whole part again');
  ok((await rows()) === 1, 'the toolbar is one row' + ((await rows()) === 1 ? '' : ' — ' + await page.evaluate(() => [...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => (g.getAttribute('aria-label') || g.dataset.group || '?') + '@' + g.offsetTop + '/' + g.offsetWidth).join(', '))));

  await facingTheView(h, { sec, pixel, screenOf, pressX, reddish });

  console.log('\n== section view: an assembly of two copies');
  await h.tool('asm-new'); await pc(() => window.partcraft.asmBuilt());
  await h.tool('asm-insert-copy'); await pc(() => window.partcraft.asmBuilt());
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await pressX();
  const st = await pc(() => { const v = window.partcraft.view; return { insts: v.instances.length, clipped: v.batches.every((b) => b.mesh.material.clippingPlanes?.length === 1 && b.edges.material.clippingPlanes?.length === 1), groups: v.batches.length, writers: v.capParts.length, cap: !!v.capQuad }; });
  ok(st.insts === 2 && st.clipped && st.writers === 2 * st.groups && st.cap, `both placed parts are cut, each draw group (one per part) with its two stencil writers, one cap (${JSON.stringify(st)})`);
  const where = await pc(() => { const a = window.partcraft.asm; return a.instances.map((i) => [i.place[12], i.place[13], i.place[14]]); });
  const capA = await pixel([where[1][0] + 20, where[1][1] + 10, where[1][2] + 10]);
  ok(reddish(capA), `the second copy's cut is filled too (${capA})`);
  await shot('section-assembly');
  // 0.15 MW.838: facing the view, from the front, through the middle of both parts, then turned
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); });
  await page.selectOption('[data-section-plane]', 'view');
  await frames(page);
  const mid = await pc(() => { const b = window.partcraft.view.box; return [(b.min.z + b.max.z) / 2, b.max.z - b.min.z]; });
  let sa = await sec();
  ok(sa && near3(sa.n, [0, 0, 1], 1e-9) && Math.abs(sa.c - mid[0]) < 1e-9, `assembly, Facing the view from the front: n +Z through the middle z = ${mid[0]}`);
  const zs = where.map((w) => sa.c - w[2]);
  ok(zs.every((z) => z > 0.5 && z < 19.5), `the plane passes through both parts (${zs.join(', ')} mm into each)`);
  for (const w of where) { const px = await pixel([w[0] + 20, w[1] + 10, sa.c]); ok(reddish(px), `the cut face of the part at (${w.map((v) => +v.toFixed(1))}) is filled (${px})`); }
  await shot('section-assembly-facing');
  await pc(() => window.partcraft.view.orbitBy(35, 20)); await frames(page);
  sa = await sec();
  ok(await turned() < 1e-9 && sa.caps, 'turned: the assembly cut is square to the screen again');
  ok(await pc(() => window.partcraft.view.batches.every((b) => b.mesh.material.clippingPlanes?.length === 1)), 'both parts still cut');
  await page.focus('.pc-stage canvas'); await page.keyboard.press('Escape'); await frames(page);
  ok((await sec()) === null && await pc(() => window.partcraft.view.batches.every((b) => !b.mesh.material.clippingPlanes?.length)), 'Esc closes the section: both parts whole again');
  await pc(() => { window.partcraft.asmHist.clear(); });
  await h.tool('asm-close');
  const dlg = await page.$('dialog[open] [data-key="discard"]');
  if (dlg) await dlg.click();
  await page.waitForTimeout(200);
  ok(await pc(() => window.partcraft.mode === 'model'), 'assembly closed');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
