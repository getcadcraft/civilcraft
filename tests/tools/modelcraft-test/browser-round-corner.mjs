#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-round-corner.mjs — MW.1533 Round corner at /lab/modelcraft, headless Chromium, real clicks on the edges.
 *   node tools/modelcraft-test/browser-round-corner.mjs [--out <dir>]
 * Signs in as ModelCraft's test admin (sudo -u www-data php tools/modelcraft-test/admin.php up). Screenshots in tmp/shots/mw1533.
 * Fails on any page error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw1533')));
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
const ctx = await browser.newContext({ storageState: await storage(browser), viewport: { width: 1400, height: 850 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|429|Too Many/.test(m.text())) errs.push(m.text()); });
const wait = (ms = 250) => page.waitForTimeout(ms);
const mc = (fn, a) => page.evaluate(fn, a);

/** A fresh model with one prism (mm) made a group; colors = paint per face index. */
const make = (poly, h, opt = {}) => mc(async ({ poly, h, opt }) => {
  const M = window.__M, C = window.modelcraft, m = C.model;
  C.tools.set('select');
  m.change('clear', (mm) => { mm.root.insts.clear(); mm.root.edges.clear(); mm.root.faces.clear(); mm.root.verts.clear(); mm.root._ek = null; mm.purge(); });
  m.units = 'mm';
  m.change('make', (mm) => {
    const d = mm.root, s = (p) => [p[0] / 1000, p[1] / 1000, 0];
    M.addPolygon(d, poly.map(s), [0, 0, 1]);
    const top = [...d.faces][0][0];
    M.pushPull(d, top, h / 1000);
    if (opt.colors) { let i = 0; for (const f of d.faces.values()) f.color = i++ === opt.colors ? '#2060c0' : '#c04030'; }
    if (opt.soft) for (const e of d.edges.values()) { const a = d.verts.get(e.a), b = d.verts.get(e.b); if (Math.abs(a[2] - b[2]) > 0.001) e.soft = true; }
    if (!opt.loose) mm.makeGroup(d, [...d.faces.keys()].map((id) => ({ t: 'f', id })));
  });
  C.host.setSel([]); C.host.changed();
}, { poly, h, opt });
const state = () => mc(() => {
  const C = window.modelcraft, M = window.__M, iid = [...C.model.root.insts][0];
  const d = iid ? C.model.def(iid[1].def) : C.model.root, i = M.solidInfo(d);
  const soft = [...d.edges.values()].filter((e) => e.soft).length;
  return { closed: i.closed, vol: i.volume === null ? null : i.volume * 1e9, faces: d.faces.size, soft, paints: [...new Set([...d.faces.values()].map((f) => f.color || ''))], undo: C.model.undoStack.length };
});
/** Page position of the middle of the edge from p to q (mm). */
const where = async (p, q) => {
  const at = await mc(({ p, q }) => {
    const C = window.modelcraft, s = C.host.cam.project([(p[0] + q[0]) / 2000, (p[1] + q[1]) / 2000, (p[2] + q[2]) / 2000], C.host.cam.viewProj());
    const b = document.querySelector('[data-over]').getBoundingClientRect();
    return { x: b.x + s[0], y: b.y + s[1] };
  }, { p, q });
  return at;
};
const clickEdge = async (p, q, mods) => {
  const at = await where(p, q);
  if (mods) await page.keyboard.down(mods);
  await page.mouse.move(at.x, at.y); await wait(60); await page.mouse.down(); await page.mouse.up();
  if (mods) await page.keyboard.up(mods);
  await wait(500);   // not a double click
};
const tool = async () => { await mc(() => document.querySelector('[data-act="round-corner"]').click()); await wait(); };
const field = async (sel, v) => { await page.fill(sel, v); await page.locator(sel).dispatchEvent('change'); await wait(); };
const apply = async () => { await mc(() => document.querySelector('[data-over]').focus()); await page.keyboard.press('Enter'); await wait(400); };
const tip = () => mc(() => document.querySelector('[data-tip]').textContent);
/** Look from the front left and above, the model filling the view. */
const view = async (dir = [-0.55, -0.7, 0.55], mid = [0.05, 0.05, 0.05], far = 0.42) => {
  await mc(({ dir, mid, far }) => {
    const C = window.modelcraft, cam = C.host.cam;
    const l = Math.hypot(...dir), d = dir.map((x) => x / l), c = mid;
    const j = cam.toJSON();
    window.__camKeys = Object.keys(j);
    cam.target = c.slice(); cam.eye = c.map((x, i) => x + d[i] * far);
    C.view.invalidate();
  }, { dir, mid, far });
  await wait(400);
};

try {
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model && window.modelcraft.view?.renderer, null, { timeout: 60000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  await mc(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]')?.textContent || '{"imports":{}}').imports;
    const hit = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k));
    window.__M = await import(hit ? hit[1] : '/assets/apps/modelcraft/dev/model.js');
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
  });
  // the first-steps card lies over the view's lower right
  await page.addStyleTag({ content: '.mc-guide, [class^="mc-guide"] { display: none !important; }' });
  const sq = [[0, 0], [100, 0], [100, 100], [0, 100]];
  const E = { x: [[0, 0, 100], [100, 0, 100]], y: [[0, 0, 100], [0, 100, 100]], z: [[0, 0, 0], [0, 0, 100]] };

  // (a) one edge, Round 10, 12 segments
  await make(sq, 100); await view(); await tool();
  ok(await mc(() => window.modelcraft.tools.name) === 'roundcorner', 'the Tools list entry starts the tool');
  ok(await page.isVisible('[data-rc-row]'), 'the tool row shows');
  await field('[data-rc-size]', '10'); await field('[data-rc-segments]', '12');
  const u0 = (await state()).undo;
  await clickEdge(...E.x);
  let s = await state();
  ok(s.closed && Math.abs(s.vol - 997854) < 997854 * 0.0003 && s.undo === u0, '(a) preview before Enter, no undo step yet', JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, 'a-preview.png') });
  await apply();
  s = await state();
  ok(s.closed && Math.abs(s.vol - 997854) < 997854 * 0.0003 && s.undo === u0 + 1, '(a) Enter applies one step', s.vol.toFixed(1) + ' mm3, ' + await tip());
  // (h) one undo
  await mc(() => document.querySelector('[data-over]').focus()); await page.keyboard.press('Control+z'); await wait();
  s = await state();
  ok(s.faces === 6 && Math.abs(s.vol - 1e6) < 1, '(h) one Undo returns the sharp solid', JSON.stringify(s));
  // Esc leaves it
  await tool(); await clickEdge(...E.x); ok((await state()).faces > 6, 'preview again');
  await mc(() => document.querySelector('[data-over]').focus()); await page.keyboard.press('Escape'); await wait();
  s = await state(); ok(s.faces === 6 && s.undo === u0, 'Esc leaves the solid as it was', JSON.stringify(s));

  // Undo while the preview shows drops the preview; another tool does too and takes the row away
  await tool(); await clickEdge(...E.x);
  const u1 = (await state()).undo;
  await mc(() => document.querySelector('[data-over]').focus()); await page.keyboard.press('Control+z'); await wait();
  // as with every tool: the preview goes, then the step before it is undone; Redo brings the sharp solid back, no half change
  ok(!(await mc(() => window.modelcraft.model.previewing)), 'Ctrl+Z during the preview ends the preview');
  await page.keyboard.press('Control+y'); await wait();
  s = await state(); ok(s.closed && s.faces === 6 && s.undo === u1, 'Redo gives the sharp solid, unchanged', JSON.stringify([u1, s]));
  await make(sq, 100); await view(); await tool(); await clickEdge(...E.x);
  await mc(() => document.querySelector('[data-over]').focus()); await page.keyboard.press('l'); await wait();
  s = await state(); ok(s.faces === 6 && !(await page.isVisible('[data-rc-row]')), 'another tool drops the preview and hides the row', JSON.stringify(s));

  // (b) three edges of one corner
  await make(sq, 100); await view(); await tool();
  await clickEdge(...E.x); await clickEdge(...E.y); await clickEdge(...E.z);
  await page.screenshot({ path: path.join(OUT, 'b-corner-preview.png') });
  await apply();
  s = await state();
  const onBall = await mc(() => { const C = window.modelcraft, d = C.model.def([...C.model.root.insts][0][1].def); const pts = [...d.verts.values()].filter((p) => p[0] <= 0.0100001 && p[1] <= 0.0100001 && p[2] >= 0.0899999); return [pts.length, Math.max(...pts.map((p) => Math.abs(Math.hypot(p[0] - 0.01, p[1] - 0.01, p[2] - 0.09) - 0.01))) * 1000]; });
  ok(s.closed && Math.abs(s.vol - 993729) < 993729 * 0.0003, '(b) three edges', s.vol.toFixed(1) + ' mm3');
  ok(onBall[0] > 20 && onBall[1] < 0.05, '(b) corner points on the ball', onBall[0] + ' points, worst ' + onBall[1].toExponential(1) + ' mm');
  await page.screenshot({ path: path.join(OUT, 'b-corner.png') });

  // (c) inside edge of an L
  await make([[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100]], 100);
  await view([0.7, 0.55, 0.6]); await tool();
  const v0 = (await state()).vol;
  await clickEdge([50, 50, 0], [50, 50, 100]);
  await apply();
  s = await state();
  const grow = s.vol - v0, want = 100 * (1 - Math.PI / 4) * 100;
  ok(s.closed && Math.abs(grow - want) < want * 0.02, '(c) inside edge grows by 21.46 x length', grow.toFixed(1) + ' vs ' + want.toFixed(1));
  await page.screenshot({ path: path.join(OUT, 'c-inside.png') });

  // (d) chamfer
  await make(sq, 100); await view(); await tool();
  await page.selectOption('[data-rc-kind]', 'chamfer'); await wait();
  await clickEdge(...E.x); await apply();
  s = await state(); ok(s.closed && Math.abs(s.vol - 995000) < 1, '(d) Chamfer 10', s.vol.toFixed(1));
  await page.selectOption('[data-rc-kind]', 'round'); await wait();

  // (e) Round 60 refused; the value box takes a typed size
  await make(sq, 100); await view(); await tool();
  await clickEdge(...E.x);
  await page.fill('[data-vcb]', '60'); await page.press('[data-vcb]', 'Enter'); await wait();
  const msg = await tip();
  s = await state();
  ok(/does not fit/.test(msg) && /\b50 mm\b/.test(msg) && s.faces === 6, '(e) Round 60 refused in words', msg);
  ok(await page.isDisabled('[data-rc-apply]'), '(e) Apply is off');
  await apply(); ok((await state()).faces === 6, '(e) Enter changes nothing');
  await page.fill('[data-vcb]', '10'); await page.press('[data-vcb]', 'Enter'); await wait();
  ok((await state()).faces > 6, 'value box size 10 previews');
  // dragging from the picked edge sizes it
  { const at = await where(...E.x); await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.mouse.move(at.x, at.y + 40, { steps: 5 }); await page.mouse.up(); await wait(); }
  const dragged = await page.inputValue('[data-rc-size]');
  ok(dragged !== '10 mm' && (await state()).faces > 6, 'dragging from the edge sets the size', dragged);
  await field('[data-rc-size]', '10');
  await page.click('[data-rc-apply]'); await wait();
  ok((await state()).faces > 6, 'Apply button applies');

  // (f) the rim of a cylinder
  const ring = [...Array(24)].map((_, i) => [50 + 40 * Math.cos(i * Math.PI / 12), 50 + 40 * Math.sin(i * Math.PI / 12)]);
  await make(ring, 30, { soft: true }); await view([-0.3, -0.7, 0.65]); await tool();
  await field('[data-rc-size]', '5'); await field('[data-rc-segments]', '8');
  const soft0 = (await state()).soft;
  const front = 18;   // the rim piece toward the camera
  await clickEdge([...ring[front], 30], [...ring[front + 1], 30]);
  const picked = await mc(() => window.modelcraft.tools.tool.target?.eids.size);
  ok(picked === 24, '(f) one click takes the whole rim, shown before the change', String(picked));
  await page.screenshot({ path: path.join(OUT, 'f-rim-preview.png') });
  await apply();
  s = await state(); ok(s.closed && s.soft > soft0 + 24 * 7, '(f) rim rounded, closed and soft', JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, 'f-rim.png') });
  await make(ring, 30, { soft: true }); await view([-0.3, -0.7, 0.65]); await tool();
  await clickEdge([...ring[front], 30], [...ring[front + 1], 30], 'Alt');
  ok(await mc(() => window.modelcraft.tools.tool.target?.eids.size) === 1, 'Alt-click takes one piece');
  await mc(() => document.querySelector('[data-over]').focus()); await page.keyboard.press('Escape');

  // (g) two paints kept
  await make(sq, 100, { colors: 1 }); await view(); await tool();
  await field('[data-rc-size]', '10'); await clickEdge(...E.x); await apply();
  s = await state(); ok(s.closed && s.paints.length === 2 && !s.paints.includes(''), '(g) both paints kept', JSON.stringify(s.paints));

  // (i) loose faces
  await make(sq, 100, { loose: true }); await view(); await tool();
  await clickEdge(...E.x);
  ok(/not part of a solid/.test(await tip()), '(i) loose faces refused in words', await tip());

  // two separate solids
  await make(sq, 100);
  await mc(() => { const C = window.modelcraft, M = window.__M; C.model.change('second', (mm) => { const d = mm.root; M.addPolygon(d, [[0.14, 0, 0], [0.24, 0, 0], [0.24, 0.1, 0], [0.14, 0.1, 0]], [0, 0, 1]); M.pushPull(d, [...d.faces][0][0], 0.1); mm.makeGroup(d, [...d.faces.keys()].map((id) => ({ t: 'f', id }))); }); C.host.changed(); });
  await view([-0.2, -0.75, 0.6], [0.12, 0.05, 0.05], 0.7); await tool();
  await clickEdge(...E.x);
  await clickEdge([140, 0, 100], [240, 0, 100]);
  ok(/one solid at a time/i.test(await tip()) && await mc(() => window.modelcraft.tools.tool.target?.eids.size) === 1, 'edges of two solids refused in words', await tip());
  await mc(() => document.querySelector('[data-over]').focus()); await page.keyboard.press('Escape');

  // a component with two copies
  await make(sq, 100);
  await mc(() => { const C = window.modelcraft; C.model.change('copy', (mm) => { const [, inst] = [...mm.root.insts][0]; mm.def(inst.def).kind = 'component'; const m = inst.m.slice(); m[12] = 0.14; mm.root.insts.set(mm.takeId(), { def: inst.def, m }); }); C.host.changed(); });
  await view([-0.2, -0.75, 0.6], [0.12, 0.05, 0.05], 0.7); await tool();
  await clickEdge(...E.x); await apply();
  ok(/all 2 copies changed/.test(await tip()), 'a component says every copy changed', await tip());
  await page.screenshot({ path: path.join(OUT, 'component.png') });

  // inside an opened group, and a mixed corner of an L seen on screen
  await make([[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100]], 40);
  await mc(() => { const C = window.modelcraft; C.host.openContext([[...C.model.root.insts][0][0]]); });
  await view([0.55, 0.45, 0.7], [0.05, 0.05, 0.02], 0.36); await tool();
  await field('[data-rc-size]', '10');
  await clickEdge([50, 50, 0], [50, 50, 40]); await clickEdge([50, 50, 40], [100, 50, 40]); await clickEdge([50, 50, 40], [50, 100, 40]);
  await apply();
  const mixed = await state(); ok(mixed.closed && mixed.faces > 60, 'inside and outside edges at one corner, in an opened group', JSON.stringify(mixed));
  await page.screenshot({ path: path.join(OUT, 'mixed.png') });

  ok(!errs.length, 'no page errors', errs.join(' | '));
} catch (e) {
  fail++; console.log('  FAIL  ' + (e.stack || e));
  await page.screenshot({ path: path.join(OUT, 'fail.png') }).catch(() => {});
} finally {
  await browser.close();
}
console.log(`browser-round-corner: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
