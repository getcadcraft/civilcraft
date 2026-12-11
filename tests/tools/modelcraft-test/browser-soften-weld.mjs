#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-soften-weld.mjs: Soften slider, Soft edges dashed, Weld edges (0.14 MW.237), headless Chromium at /lab/modelcraft,
 * with the pointer and the menus:
 *   1  a 24-sided cylinder as a group: Soften edges, drag the slider 0 → 20 (side edges gone in the view, model untouched),
 *      Cancel, again with Escape, drag and Apply (one step), one Undo
 *   2  the same on an imported STL cylinder (a mesh object)
 *   3  Views > Soft edges dashed: a softened edge shows and a click picks it
 *   4  six lines drawn in an S with the Line tool, Weld edges, one click selects six, Follow me with a circle, Explode curve
 *   5  a Y of three lines: the message names the branching point, nothing is welded
 *   6  a large mesh: the panel says the view updates on release; time of a slider step
 * No console errors.   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-soften-weld.mjs
 * Run as root. Shots in tmp/shots/soften-weld.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const OUT = path.join(REPO, 'tmp/shots/soften-weld');
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (good) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/modelcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}

/** An ASCII STL of a 24-sided cylinder, radius 1000 mm, height 2000 mm. */
function stl() {
  const n = 24, at = (i, z) => [1000 * Math.cos(((i % n) * 2 * Math.PI) / n), 1000 * Math.sin(((i % n) * 2 * Math.PI) / n), z];   // i % n: the seam closes exactly
  const tri = (a, b, c) => `facet normal 0 0 0\nouter loop\n${[a, b, c].map((p) => 'vertex ' + p.join(' ')).join('\n')}\nendloop\nendfacet\n`;
  let s = 'solid cyl\n';
  for (let i = 0; i < n; i++) s += tri(at(i, 0), at(i + 1, 0), at(i + 1, 2000)) + tri(at(i, 0), at(i + 1, 2000), at(i, 2000)) + tri([0, 0, 2000], at(i, 2000), at(i + 1, 2000)) + tri([0, 0, 0], at(i + 1, 0), at(i, 0));
  return s + 'endsolid cyl\n';
}

const problems = [];
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const load = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
    await page.evaluate(async () => {
      window.ccInput.setStyle('modelcraft');
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f);
      window.__M = await load('model\\.js');
      const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
      // what the status line was told
      window.__said = [];
      const p = window.modelcraft.print;
      window.__lastSaid = p;
    });
  };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
  const act = (name) => ev((n) => document.querySelector(`.mc-tools [data-act="${n}"]`).click(), name);
  const text = () => ev(() => document.body.innerText);
  const said = async (re) => { try { await page.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: 8000 }); return true; } catch { return false; } };
  /** Screen place (page pixels) of a world point. */
  const screen = (p) => ev((q) => { const mc = window.modelcraft, s = mc.cam.project(q), r = mc.ui.over.getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, p);
  const clickAt = async (p, opts = {}) => { const [x, y] = await screen(p); await page.mouse.move(x, y); await page.mouse.down(opts); await page.mouse.up(opts); await frame(); };
  const dashedCount = () => ev(() => { let n = 0; window.modelcraft.view.root.traverse((o) => { if (o.isLineSegments && o.material.isLineDashedMaterial) n += o.geometry.attributes.position.count / 2; }); return n; });
  const drawnEdges = () => ev(() => { let n = 0; window.modelcraft.view.root.traverse((o) => { if (o.isLineSegments && !o.material.isLineDashedMaterial) n += o.geometry.attributes.position.count / 2; }); return n; });
  const softN = () => ev(() => { const m = window.modelcraft.model; let n = 0; for (const d of m.defs.values()) for (const e of d.edges.values()) if (e.soft) n++; return n; });
  const steps = () => ev(() => window.modelcraft.model.undoStack.length);
  /** Drag the panel's slider with the mouse to `deg`; calls `during` while the button is still down. */
  const drag = async (deg, during) => {
    const r = await page.locator('#mc-softp-range').boundingBox();
    const val = Number(await page.inputValue('#mc-softp-range'));
    const x = (v) => r.x + 8 + (r.width - 16) * (v / 180), y = r.y + r.height / 2;
    await page.mouse.move(x(val), y);
    await page.mouse.down();
    await page.mouse.move(x(deg), y, { steps: 6 });
    await frame();
    if (during) await during(Number(await page.inputValue('#mc-softp-range')));
    await page.mouse.up();
    await frame();
  };
  const openSoften = async () => { await act('soften-edges'); await page.waitForSelector('dialog.mc-softp[open]', { timeout: 20000 }); await frame(); };
  const closed = () => page.waitForFunction(() => !document.querySelector('dialog.mc-softp'));

  // ---- 1: a cylinder of 24 flat sides as a group ----
  await load();
  const gid = await ev(() => {
    const M = window.__M, mc = window.modelcraft;
    const iid = mc.model.change('cylinder', (m) => {
      M.addPolygon(m.root, Array.from({ length: 24 }, (_, i) => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12), 0]), [0, 0, 1]);
      M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 2);
      for (const e of m.root.edges.values()) delete e.soft;
      return m.makeGroup(m.root, [...m.root.faces.keys()].map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].map((id) => ({ t: 'e', id }))), 'group');
    });
    document.querySelector('.mc-tools [data-act="extents"]').click();
    mc.host.setSel([{ t: 'i', id: iid }]);
    return iid;
  });
  await frame();
  const e0 = await drawnEdges(), before = await ev(() => JSON.stringify(window.modelcraft.model.toJSON())), s0 = await steps();
  await openSoften();
  ok(await page.inputValue('#mc-softp-deg') === '0', 'panel opens at 0°');
  await page.screenshot({ path: path.join(OUT, '1-open-0.png') });
  let mid = null;
  await drag(20, async (v) => { mid = { v, edges: await drawnEdges(), soft: await softN(), line: await page.textContent('[data-softp="count"]') }; await page.screenshot({ path: path.join(OUT, '2-dragging.png') }); });
  ok(mid.v >= 15 && mid.v < 90, 'slider dragged with the mouse', String(mid.v));
  ok(mid.edges === e0 - 24, 'while dragging, the 24 side edges are not drawn', `${e0} → ${mid.edges}`);
  ok(mid.soft === 0 && await steps() === s0, 'while dragging the model and the undo stack are untouched');
  ok(/24 of 72/.test(mid.line), 'the panel counts 24 of 72', mid.line);
  await page.click('[data-softp="cancel"]');
  await closed(); await frame();
  ok(await drawnEdges() === e0 && await ev(() => JSON.stringify(window.modelcraft.model.toJSON())) === before && await steps() === s0, 'Cancel: the edges are back, nothing changed');
  ok(await ev(() => window.modelcraft.host.sel.length === 1), 'the selection is put back');
  await openSoften();
  await drag(20);
  await page.keyboard.press('Escape');
  await closed(); await frame();
  ok(await drawnEdges() === e0 && await softN() === 0 && await steps() === s0, 'Escape: the model is as it was');
  await openSoften();
  await drag(20);
  await page.click('[data-softp="apply"]');
  await closed(); await frame();
  ok(await softN() === 24 && await steps() === s0 + 1, 'Apply: 24 soft edges in one undo step', `${await softN()} soft, ${await steps() - s0} steps`);
  await page.screenshot({ path: path.join(OUT, '3-applied.png') });
  await act('undo').catch(async () => { await page.keyboard.press('Control+z'); });
  await frame();
  ok(await softN() === 0 && await drawnEdges() === e0, 'one Undo restores them');

  // a change under the open panel (an undo, a live session): the preview is worked out again
  await ev((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), gid);
  await openSoften();
  await drag(20);
  await ev(() => { const M = window.__M, mc = window.modelcraft; mc.model.change('line', (m) => M.addEdge(m.root, [3, 0, 0], [4, 0, 0])); mc.view.invalidate(); });
  await frame();
  ok(await drawnEdges() === e0 - 24 + 1, 'a line added while the panel is open is drawn, the preview stays', `${e0} → ${await drawnEdges()}`);
  await ev(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); });
  await frame();
  ok(await drawnEdges() === e0 - 24, 'and goes again with Undo', String(await drawnEdges()));
  await page.keyboard.press('Escape');
  await closed(); await frame();
  ok(await drawnEdges() === e0 && await softN() === 0, 'closed: the model is as it was');

  // Entity info opens the same panel
  await ev((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), gid);
  const link = page.locator('[data-soft-panel]').first();
  await link.waitFor({ state: 'attached', timeout: 8000 });
  await ev(() => document.querySelector('[data-soft-panel]').click());
  await page.waitForSelector('dialog.mc-softp[open]');
  ok(true, 'Entity info > Slider… opens the panel');
  await page.fill('#mc-softp-deg', '20');
  await frame();
  await page.click('[data-softp="apply"]');
  await closed();
  ok(await softN() === 24, 'typed 20 and Apply');

  // ---- 3: soft edges dashed, and picking one (inside the open group) ----
  await ev((id) => { const mc = window.modelcraft; mc.host.setSel([]); mc.host.openContext([id]); document.querySelector('.mc-tools [data-tool="select"]').click(); }, gid);
  await frame();
  ok(await dashedCount() === 0, 'the switch is off at the start');
  // the soft edge nearest the camera, at its middle
  const target = await ev(() => {
    const mc = window.modelcraft, c = mc.model.context(mc.host.path), eye = mc.cam.eye;
    let best = null;
    for (const [id, e] of c.def.edges) {
      if (!e.soft) continue;
      const a = c.def.verts.get(e.a), b = c.def.verts.get(e.b), q = [0, 1, 2].map((k) => (a[k] + b[k]) / 2), M = c.m;
      const p = [0, 1, 2].map((k) => M[k] * q[0] + M[4 + k] * q[1] + M[8 + k] * q[2] + M[12 + k]);   // the group's place in the world
      const d = Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]);
      if (!best || d < best.d) best = { id, p, d };
    }
    return best;
  });
  await clickAt(target.p);
  ok(await ev(() => window.modelcraft.host.sel.every((s) => s.t !== 'e')), 'switch off: a click where a soft edge lies does not pick it');
  await ev(() => document.querySelector('[data-soft-dashed]').click());
  await frame();
  ok(await dashedCount() === 24 && await ev(() => document.querySelector('[data-soft-dashed]').getAttribute('aria-checked') === 'true'), 'switch on: 24 edges drawn dashed', String(await dashedCount()));
  await ev(() => window.modelcraft.host.setSel([]));
  await page.waitForTimeout(700);
  await clickAt(target.p);
  const picked = await ev(() => window.modelcraft.host.sel);
  ok(picked.length === 1 && picked[0].t === 'e' && picked[0].id === target.id, 'a click picks the dashed edge', JSON.stringify(picked));
  await page.screenshot({ path: path.join(OUT, '4-dashed-picked.png') });
  await ev(() => document.querySelector('[data-soft-dashed]').click());
  await frame();
  ok(await dashedCount() === 0, 'switch off again: no dashed lines');

  // ---- 2: an imported STL (a mesh object) ----
  await load();
  const file = path.join(OUT, 'cylinder24.stl');
  fs.writeFileSync(file, stl());
  await page.setInputFiles('[data-file-import]', file);
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.mesh), null, { timeout: 30000 });
  await ev(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); document.querySelector('.mc-tools [data-act="extents"]').click(); });
  await page.waitForTimeout(800);
  const m0 = await drawnEdges(), ms = await steps();
  await openSoften();
  await page.screenshot({ path: path.join(OUT, '5-stl-0.png') });
  const atZero = await drawnEdges();
  let during = 0;
  await drag(20, async () => { during = await drawnEdges(); await page.screenshot({ path: path.join(OUT, '6-stl-dragging.png') }); });
  ok(during < atZero && await steps() === ms, 'STL: facets go while dragging, no undo step', `${m0} drawn, ${atZero} at 0, ${during} at 20`);
  ok(/96 of 144/.test(await page.textContent('[data-softp="count"]')), 'STL: 96 of 144 soft (only the 48 rim edges stay)', await page.textContent('[data-softp="count"]'));
  await page.click('[data-softp="cancel"]');
  await closed(); await frame();
  ok(await drawnEdges() === m0, 'STL: Cancel brings the edges back');
  await openSoften();
  await drag(20);
  await page.click('[data-softp="apply"]');
  await closed(); await frame();
  const applied = await drawnEdges();
  ok(applied === during && await steps() === ms + 1, 'STL: Apply, one step', `${applied}`);
  await act('undo').catch(async () => { await page.keyboard.press('Control+z'); });
  await frame();
  ok(await drawnEdges() === m0, 'STL: one Undo restores', `${await drawnEdges()} vs ${m0}`);

  // ---- 4: six lines in an S, drawn with the Line tool ----
  await load();
  const S = [[-2, -2, 0], [0, -2, 0], [1, -1, 0], [0, 0, 0], [-1, 1, 0], [0, 2, 0], [2, 2, 0]];
  await ev(() => { const mc = window.modelcraft; document.querySelector('[data-std="top"], .mc-tools [data-view="top"]')?.click(); mc.cam.eye = [0, -0.001, 14]; mc.cam.target = [0, 0, 0]; mc.view.invalidate(); });
  await frame();
  await ev(() => document.querySelector('.mc-tools [data-tool="line"]').click());
  for (const p of S) { await clickAt(p); await page.waitForTimeout(500); }
  await page.keyboard.press('Escape');
  await ev(() => document.querySelector('.mc-tools [data-tool="select"]').click());
  await frame();
  ok(await ev(() => window.modelcraft.model.root.edges.size) === 6, 'six lines drawn', String(await ev(() => window.modelcraft.model.root.edges.size)));
  await ev(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.edges.keys()].map((id) => ({ t: 'e', id }))); });
  await act('weld-edges');
  ok(await said(/1 curve made\./), 'Weld edges says 1 curve made');
  await ev(() => window.modelcraft.host.setSel([]));
  await page.waitForTimeout(700);
  await clickAt([-1, -2, 0]);
  ok(await ev(() => window.modelcraft.host.sel.length === 6), 'one click selects all six', String(await ev(() => window.modelcraft.host.sel.length)));
  await page.screenshot({ path: path.join(OUT, '7-welded.png') });
  const [rx, ry] = await screen([-1, -2, 0]);
  await page.mouse.click(rx, ry, { button: 'right' });
  await frame();
  const menu = await ev(() => [...document.querySelectorAll('.shell-ctx:not([hidden]) [role="menuitem"]')].map((x) => x.textContent.trim()));
  ok(['Weld edges', 'Explode curve', 'Soften edges…'].every((w) => menu.some((x) => x.startsWith(w))), 'right-click menu offers Weld edges, Explode curve, Soften edges', menu.join(' | '));
  await page.keyboard.press('Escape');
  // a small circle across the start of the path, then Follow me with the path selected
  await ev(() => { const M = window.__M, mc = window.modelcraft; mc.model.change('circle', (m) => M.addPolygon(m.root, M.ngonPts([-2, -2, 0], [1, 0, 0], [0, 1, 0], 0.3, 12), [1, 0, 0])); mc.afterHistory(); });
  await frame();
  const fs0 = await ev(() => window.modelcraft.model.root.faces.size);
  const path6 = await ev(() => window.modelcraft.host.sel.length);
  await ev(() => document.querySelector('.mc-tools [data-tool="follow"]').click());
  ok(path6 === 6, 'the path is still selected');
  await ev(() => { const mc = window.modelcraft; mc.cam.eye = [-9, -7, 6]; mc.cam.target = [-1, -1, 0]; mc.view.invalidate(); });
  await frame();
  await clickAt([-2, -2, 0.18]);   // inside the circle, off the path edge that starts at its middle
  const fs1 = await ev(() => window.modelcraft.model.root.faces.size);
  ok(fs1 >= fs0 + 6 * 12, 'Follow me with the circle runs along the welded path', `${fs0} → ${fs1} faces`);
  await page.screenshot({ path: path.join(OUT, '8-follow.png') });
  await ev(() => { document.querySelector('.mc-tools [data-tool="select"]').click(); window.modelcraft.model.undo(); window.modelcraft.afterHistory(); });
  await ev(() => { const mc = window.modelcraft, e = [...mc.model.root.edges].find(([, x]) => x.curve); mc.host.setSel([{ t: 'e', id: e[0] }]); });
  await act('explode-curve');
  ok(await said(/6 edges select on their own/), 'Explode curve says six edges');
  ok(await ev(() => [...window.modelcraft.model.root.edges.values()].every((e) => !e.curve || !/^curve:/.test(e.curve))), 'no welded curve is left');

  // ---- 5: a Y of three lines ----
  await load();
  await ev(() => {
    const M = window.__M, mc = window.modelcraft;
    mc.model.change('y', (m) => { for (const p of [[2, 0, 0], [-1, 1.7, 0], [-1, -1.7, 0]]) M.addEdge(m.root, [0, 0, 0], p); });
    mc.afterHistory();
    mc.host.setSel([...mc.model.root.edges.keys()].map((id) => ({ t: 'e', id })));
  });
  const ys = await steps();
  await act('weld-edges');
  ok(await said(/1 branching point skipped/), 'a Y: the message names the branching point');
  ok(await ev(() => [...window.modelcraft.model.root.edges.values()].every((e) => !e.curve)) && await steps() === ys, 'nothing is welded there, no undo step');
  await page.screenshot({ path: path.join(OUT, '9-y.png') });

  // ---- 6: a large mesh: the note, and how long a step takes ----
  await load();
  await ev(async () => {
    const mc = window.modelcraft, n = 9000, tris = [];
    const P = await import('/assets/apps/modelcraft/dev/print-solid.js');
    const at = (i, z) => [Math.cos((i * 2 * Math.PI) / n), Math.sin((i * 2 * Math.PI) / n), z];
    for (let i = 0; i < n; i++) tris.push([at(i, 0), at(i + 1, 0), at(i + 1, 1)], [at(i, 0), at(i + 1, 1), at(i, 1)], [[0, 0, 1], at(i, 1), at(i + 1, 1)], [[0, 0, 0], at(i + 1, 0), at(i, 0)]);
    const iid = mc.model.change('big', (m) => { const d = m.newMeshDef(P.meshFromTris(tris, { sharpDeg: 30 }), 'big'); return m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
    document.querySelector('.mc-tools [data-act="extents"]').click();
    mc.host.setSel([{ t: 'i', id: typeof iid === 'number' ? iid : [...mc.model.root.insts.keys()][0] }]);
  });
  await page.waitForTimeout(2500);
  await openSoften();
  ok(/large selection \(54000 edges\)|large selection \(54,000 edges\)/.test(await page.textContent('[data-softp="notes"]')), 'large selection: the panel says the view updates on release', await page.textContent('[data-softp="notes"]'));
  const t = await ev(() => new Promise((res) => {
    const r = document.querySelector('#mc-softp-range'), t0 = performance.now();
    r.value = 20; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true }));
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => res(performance.now() - t0), 0)));
  }));
  console.log(`  timing: 54,000-edge mesh, one slider step to the next frame (software GL): ${t.toFixed(0)} ms`);
  await page.keyboard.press('Escape');
  await closed();
} catch (e) {
  fail++;
  console.log('  FAIL the run stopped: ' + e.stack.split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' / '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
