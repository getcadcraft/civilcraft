#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw505-face-angle.mjs: ModelCraft 0.14 MW.505, Set face angle, in the lab at 1280x800.
 * A gable house (box 4 x 6 x 3 with a ridge at z 4.5): the tool turns one slope about its eave to 45, then 6 in 12; a box beside it
 * leans by a drag, and a typed angle that would make its top vanish is refused; Undo; closed solid throughout.
 * Run as root: node tools/modelcraft-test/browser-mw505-face-angle.mjs [--out dir]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw505')));
const STATE = path.join(REPO, 'tmp/render-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });
const pw = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const newest = (re) => fs.readdirSync(cacheDir).filter((d) => re.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const chromeExe = (() => { const b = newest(/^chromium-\d+$/); return b && ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p)); })();
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function storage(chromium) {
  if (fs.existsSync(STATE)) {
    const c = await chromium.newContext({ storageState: STATE, ignoreHTTPSErrors: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await c.close();
    if (good) return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await chromium.newContext({ ignoreHTTPSErrors: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  return JSON.parse(fs.readFileSync(STATE, 'utf8'));
}

const browser = await pw.chromium.launch({ executablePath: chromeExe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ storageState: await storage(browser), viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|429|Too Many/.test(m.text())) errs.push(m.text()); });
const wait = (ms) => page.waitForTimeout(ms);
const mc = (fn, arg) => page.evaluate(fn, arg);
try {
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model && window.modelcraft.view?.renderer, null, { timeout: 60000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});

  // build the house and the box with the app's own kernel
  await mc(async () => {
    const src = [...document.querySelectorAll('script[type="module"]')].map((s) => s.src).find((s) => /modelcraft\.js/.test(s)) || '';
    const base = src.replace(/modelcraft\.js.*$/, '');
    const M = await import(base + 'model.js');
    const m = window.modelcraft.model;
    m.change('house', (mm) => {
      const d = mm.root;
      M.addPolygon(d, [[0, 0, 0], [4, 0, 0], [4, 6, 0], [0, 6, 0]], [0, 0, 1]);
      const top = [...d.faces].find(([, f]) => f.loops[0].length === 4)[0];
      M.pushPull(d, top, 3);
      const roof = [...d.faces].find(([, f]) => M.faceNormal(d, f)[2] > 0.99)[0];
      void roof;
      M.addEdge(d, [2, 0, 3], [2, 6, 3]);
      const vs = new Set([...d.verts].filter(([, p]) => p[0] === 2 && p[2] === 3).map(([id]) => id));
      M.transformVerts(d, vs, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1.5, 1]);
    });
    m.change('box', (mm) => {
      const d = mm.root;
      M.addPolygon(d, [[10, 0, 0], [12, 0, 0], [12, 2, 0], [10, 2, 0]], [0, 0, 1]);
      const top = [...d.faces].find(([, f]) => f.loops[0].length === 4 && d.verts.get(f.loops[0][0])[0] >= 10)[0];
      M.pushPull(d, top, 2);
    });
    window.__M = M;
  });
  const info = () => mc(() => {
    const d = window.modelcraft.model.root, M = window.__M, n = new Map();
    for (const f of d.faces.values()) for (const l of f.loops) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], k = a < b ? a + ',' + b : b + ',' + a; n.set(k, (n.get(k) || 0) + 1); }
    const flat = [...d.faces.values()].every((f) => { const nn = M.faceNormal(d, f), p0 = d.verts.get(f.loops[0][0]); return f.loops.every((l) => l.every((v) => { const q = d.verts.get(v); return Math.abs(nn[0] * (q[0] - p0[0]) + nn[1] * (q[1] - p0[1]) + nn[2] * (q[2] - p0[2])) < 1e-6; })); });
    return { faces: d.faces.size, edges: d.edges.size, verts: d.verts.size, closed: [...n.values()].every((c) => c === 2), flat, vols: M.solidInfo(d).closed };
  });
  const slopes = () => mc(() => {
    const d = window.modelcraft.model.root, M = window.__M, out = [];
    for (const [id, f] of d.faces) { const n = M.faceNormal(d, f); const z = Math.abs(n[2]); if (z > 0.05 && z < 0.99 && f.loops[0].length === 4 && d.verts.get(f.loops[0][0])[0] < 6) out.push({ id, deg: Math.acos(z) * 180 / Math.PI, n, c: f.loops[0].map((v) => d.verts.get(v)).reduce((a, p) => a.map((x, i) => x + p[i] / 4), [0, 0, 0]) }); }
    return out;
  });
  const i0 = await info();
  ok(i0.closed && i0.flat, 'the house and the box are closed and flat before', JSON.stringify(i0));
  const sl0 = await slopes();
  ok(sl0.length === 2 && Math.abs(sl0[0].deg - 36.8699) < 1e-3, 'two slopes at 36.87 degrees (1.5 over 2)', sl0.map((s) => s.deg.toFixed(4)).join(','));

  // iso view, fit
  await mc(() => { const c = window.modelcraft.cam; c.standard('iso'); c.fit?.(window.modelcraft.model.root ? window.modelcraft.model.bbox(window.modelcraft.model.root) : undefined); window.modelcraft.view?.render?.(); });
  await mc(() => window.modelcraft.view?.invalidate?.());
  await wait(400);
  const scr = (p) => mc((p) => { const r = window.modelcraft.ui.over.getBoundingClientRect(), q = window.modelcraft.cam.project(p); return { x: r.left + q[0], y: r.top + q[1] }; }, p);
  const hoverAt = async (p) => { const s = await scr(p); await page.mouse.move(s.x - 5, s.y + 2); await page.mouse.move(s.x, s.y, { steps: 3 }); await wait(150); return s; };
  const clickAt = async (p) => { await hoverAt(p); await page.mouse.down(); await page.mouse.up(); await wait(300); };
  const tool = async (n) => { await mc((n) => document.querySelector('[data-tool="' + n + '"]').click(), n); await wait(200); };
  const typeValue = async (text) => { await mc(() => window.modelcraft.ui.over.focus()); await page.keyboard.type(text); await page.keyboard.press('Enter'); await wait(400); };
  const msg = () => mc(() => document.querySelector('[data-msg]')?.textContent || '');
  const toolName = () => mc(() => window.modelcraft.tools.name);

  const btn = await mc(() => { const b = document.querySelector('[data-tool="faceangle"]'); return b ? { title: b.title, vis: !!(b.offsetWidth || b.offsetHeight) } : null; });
  ok(btn && btn.vis && /face/i.test(btn.title), 'the toolbar has a Set face angle button with a tooltip', JSON.stringify(btn));

  // the slope that faces the camera
  const eye = await mc(() => window.modelcraft.cam.eye);
  const vis = sl0.map((s) => ({ ...s, facing: s.n.reduce((a, x, i) => a + x * (eye[i] - s.c[i]), 0) })).sort((a, b) => b.facing - a.facing)[0];
  // the eave of that slope is the lower edge, at x = 0 (left slope) or x = 4 (right slope)
  const ex = vis.c[0] < 2 ? 0 : 4;
  const eaveMid = [ex, 3, 3];
  await tool('faceangle');
  ok(await toolName() === 'faceangle', 'the button starts the tool');
  await clickAt(vis.c);
  const st1 = await mc(() => ({ stage: window.modelcraft.tools.tool.stage, fid: window.modelcraft.tools.tool.fid, hinge: window.modelcraft.tools.tool.hinge, vcb: document.querySelector('[data-vcb]')?.textContent || document.body.innerText.match(/Angle[^\n]*/)?.[0] || '' }));
  ok(st1.stage === 1 && st1.fid === vis.id, 'a click on the slope picks it; the hinge is offered', JSON.stringify(st1));
  const hingeEdge = await mc(() => { const t = window.modelcraft.tools.tool, d = window.modelcraft.model.root, e = d.edges.get(t.hinge); const a = d.verts.get(e.a), b = d.verts.get(e.b); return [a, b]; });
  ok(hingeEdge.every((p) => Math.abs(p[2] - 3) < 1e-9 && Math.abs(p[0] - ex) < 1e-9), 'the lowest edge (the eave) is the hinge offered first', JSON.stringify(hingeEdge));
  await page.screenshot({ path: path.join(OUT, '1-face-and-hinge.png') });
  await clickAt(eaveMid);
  ok((await mc(() => window.modelcraft.tools.tool.stage)) === 2, 'a click on the eave edge starts the turn');
  await typeValue('45');
  let sl = await slopes();
  const mine = sl.find((s) => s.id === vis.id), other = sl.find((s) => s.id !== vis.id);
  ok(mine && Math.abs(mine.deg - 45) < 1e-6, 'typed 45: the slope is at 45 degrees', mine && mine.deg.toFixed(6));
  ok(other && Math.abs(other.deg - sl0.find((s) => s.id === other.id).deg) < 1e-6, 'the other slope kept its angle', other && other.deg.toFixed(6));
  let i1 = await info();
  ok(i1.closed && i1.flat && i1.faces === i0.faces && i1.edges === i0.edges && i1.verts === i0.verts, 'solid closed, every face flat, no new faces, edges or corners (nothing folded)', JSON.stringify(i1));
  const gable = await mc(() => { const d = window.modelcraft.model.root, M = window.__M; return [...d.faces.values()].filter((f) => Math.abs(M.faceNormal(d, f)[1]) > 0.999999 && d.verts.get(f.loops[0][0])[0] < 6).length; });
  ok(gable === 2, 'both gable ends are still upright', String(gable));
  const tipText = () => mc(() => document.querySelector('[data-tip]')?.textContent || '');
  ok(/45/.test(await tipText()), 'the status line says the angle', await tipText());
  await page.screenshot({ path: path.join(OUT, '2-at-45.png') });
  // 6 in 12
  await clickAt(vis.c); await clickAt(eaveMid);
  await typeValue('6 in 12');
  sl = await slopes();
  ok(Math.abs(sl.find((s) => s.id === vis.id).deg - 26.565051) < 1e-5, '6 in 12: 26.57 degrees', sl.find((s) => s.id === vis.id).deg.toFixed(6));
  // undo twice
  await mc(() => window.modelcraft.model.undo()); await mc(() => window.modelcraft.model.undo()); await wait(200);
  sl = await slopes();
  ok(Math.abs(sl.find((s) => s.id === vis.id).deg - 36.8699) < 1e-3, 'Undo twice gives the first shape back', sl.find((s) => s.id === vis.id).deg.toFixed(4));
  const i2 = await info();
  ok(i2.closed && i2.flat && i2.faces === i0.faces, 'still closed after Undo');

  // the box: lean a side by dragging
  const box = await mc(() => { const d = window.modelcraft.model.root, M = window.__M; const f = [...d.faces].find(([, f]) => d.verts.get(f.loops[0][0])[0] >= 10 && M.faceNormal(d, f)[1] < -0.99); return { id: f[0], pts: f[1].loops[0].map((v) => d.verts.get(v)) }; });
  void box;
  await mc(() => { const c = window.modelcraft.cam; const bb = { min: [9.5, -0.5, -0.5], max: [12.5, 2.5, 2.5] }; c.standard('iso', bb); window.modelcraft.view?.invalidate?.(); });
  await wait(400);
  const front = [11, 0, 1];   // middle of the box's front face
  await tool('faceangle');
  await clickAt(front);

  const hb = await mc(() => { const t = window.modelcraft.tools.tool, d = window.modelcraft.model.root, e = d.edges.get(t.hinge); return [d.verts.get(e.a), d.verts.get(e.b)]; });
  ok(hb.every((p) => Math.abs(p[2]) < 1e-9 && Math.abs(p[1]) < 1e-9), 'box side: the bottom edge is offered', JSON.stringify(hb));
  await clickAt([11, 0, 0]);
  // pointer to 70 degrees inward-up from the hinge (the front face leans toward +y)
  const target = [11, 2 * Math.cos(70 * Math.PI / 180), 2 * Math.sin(70 * Math.PI / 180)];
  const ts = await scr(target);
  await page.mouse.move(ts.x, ts.y, { steps: 8 }); await wait(250);
  const during = await mc(() => ({ tip: document.body.innerText.match(/from level[^\n]*/)?.[0] || '', ang: (() => { const d = window.modelcraft.model.root, M = window.__M; const f = window.modelcraft.tools.tool.fid; const n = M.faceNormal(d, d.faces.get(f)); return Math.acos(Math.abs(n[2])) * 180 / Math.PI; })() }));
  await page.screenshot({ path: path.join(OUT, '3-box-drag.png') });
  ok(Math.abs(during.ang - 70) <= 6 && Math.abs(during.ang - Math.round(during.ang)) < 1e-6, 'dragging turns the side live, in whole degrees, to about 70 (pointer placed in a slanted view)', during.ang.toFixed(3));
  await page.mouse.down(); await page.mouse.up(); await wait(300);
  const bi = await mc(() => { const d = window.modelcraft.model.root, M = window.__M; const f = [...d.faces.values()].filter((f) => d.verts.get(f.loops[0][0])[0] >= 10); const top = f.find((q) => M.faceNormal(d, q)[2] > 0.99); const zs = top.loops[0].map((v) => d.verts.get(v)[2]); const ys = top.loops[0].map((v) => d.verts.get(v)[1]); return { zs, depth: Math.max(...ys) - Math.min(...ys) }; });
  ok(bi.zs.every((z) => Math.abs(z - 2) < 1e-9), 'the box top stays level at z = 2', JSON.stringify(bi.zs));
  const exp = 2 - 2 / Math.tan(during.ang * Math.PI / 180);
  ok(Math.abs(bi.depth - exp) < 0.05 && bi.depth < 2, 'the box top is shorter (hand-worked 2 - 2 cot angle = ' + exp.toFixed(4) + ')', bi.depth.toFixed(4));
  ok((await info()).closed, 'closed after the drag');
  // refuse: 45 makes the top vanish
  await mc(() => window.modelcraft.model.undo()); await wait(200);
  const before = await mc(() => JSON.stringify([...window.modelcraft.model.root.verts]));
  await tool('faceangle');
  if ((await mc(() => window.modelcraft.tools.tool.stage)) === 0) await clickAt(front);   // a selected face is picked at once when the tool starts
  ok((await mc(() => window.modelcraft.tools.tool.stage)) === 1, 'with the face selected first, the tool starts with its hinge offered');
  await typeValue('45');
  const m2 = await mc(() => document.querySelector('[data-tip]')?.textContent || '');
  const after = await mc(() => JSON.stringify([...window.modelcraft.model.root.verts]));
  ok(/shrink to nothing|vanish|inside out/i.test(m2), 'an angle that makes the top vanish is refused with the reason', m2);
  ok(before === after, 'nothing changed after the refusal');
  await page.screenshot({ path: path.join(OUT, '4-refused.png') });
  // check for solid
  const solid = await mc(() => { const d = window.modelcraft.model.root; return window.__M.solidInfo(d).closed; });
  ok(solid, 'Check for solid: the shape is closed');
  ok(errs.length === 0, 'no console or page errors', errs.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL  run stopped: ' + (e && e.stack || e));
  await page.screenshot({ path: path.join(OUT, 'stopped.png') }).catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
