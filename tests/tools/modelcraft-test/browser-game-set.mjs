#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-game-set.mjs — Game engine set (0.14 MW.149), headless Chromium at /lab/modelcraft:
 *   1  a ball "Ball" of 5,120 triangles: three levels with falling counts and a "strays by" figure; OK; the outliner has the names,
 *      the two tags exist and are hidden       2  each level shown alone: closed, fewer faces
 *   3  a box painted half and half: LOD1 keeps both colors with the border where it was
 *   4  Box on an L-shaped solid gives UBX_; a hull for each loose piece on two separate cubes gives two UCX_
 *   5  FBX and GLB with the set, each imported again: the names are there; unticked, they are left out
 *   6  run again with two levels: LOD3 gone; one Undo brings the earlier set back; a second removes it all
 *   7  loose faces refused in words; the saved file opened again keeps the set and the hidden tags
 * No console errors.   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-game-set.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/game-set.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/game-set')));
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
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
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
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

const problems = [];
const imp = (page, re) => page.evaluate(async (re) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; window.__M = window.__M || {}; window.__M[re] = await import(Object.entries(map).find(([k]) => new RegExp(re).test(k))[1]); }, re);
const info = (page) => page.evaluate(() => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m), si = M.solidInfo(d), pr = M.solidProblems(d); return { id, name: d.name, size: [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(4)), min: b.min.map((v) => +v.toFixed(4)), closed: si.closed, vol: +Math.abs(si.volume).toFixed(9), faces: d.faces.size, bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0) }; });
});

const gone = (page, d = 'game-set') => page.waitForFunction((d) => !document.querySelector(`dialog[data-dialog="${d}"]`), d);
const run = (page, sel, cmd = 'edit.game-set') => page.evaluate(([sel, cmd]) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run(cmd); }, [sel, cmd]);
const ready = (page) => page.waitForFunction(() => { const d = document.querySelector('dialog[data-dialog="game-set"][open]'); return d && (!d.querySelector('[data-gs="apply"]').disabled || d.querySelector('[data-gs="err"]').textContent); }, null, { timeout: 30000 });
const open = async (page, sel) => { await run(page, sel); await ready(page); };
const rows = (page) => page.$$eval('[data-gs="table"] tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)));
const apply = async (page) => { await page.click('[data-gs="apply"]'); await gone(page); await page.waitForTimeout(250); };
const text = (page) => page.evaluate(() => document.body.innerText);
const shot = (page, f) => page.screenshot({ path: path.join(OUT, f) });
const placed = (page) => page.evaluate(() => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), g = d.mesh ? M.meshGeometry(d.shown) : d; let tris = 0; for (const f of g.faces.values()) tris += M.faceTris(g, f).length; return { id, name: i.name || d.name, tag: i.tag || '', hidden: !!i.hidden, tris, closed: M.solidInfo(g).closed, colors: [...new Set([...g.faces.values()].map((f) => f.color || ''))].sort() }; });
});
const names = async (page) => (await placed(page)).map((o) => o.name).sort().join();
const tags = (page) => page.evaluate(() => window.modelcraft.model.tags.map((g) => g.name + (g.hidden ? ' (hidden)' : '')).join(', '));
const sel = (...ids) => ids.map((id) => ({ t: 'i', id }));
const clear = (page) => page.evaluate(() => { const m = window.modelcraft.model; window.modelcraft.host.setSel([]); window.modelcraft.host.path = []; while (m.undoStack.length) m.undo(); });
// solids made in the page: a ball (an icosahedron cut), a box with every side cut in 10 x 10 and painted by half, prisms
const make = (page, kind, name, at = [0, 0, 0]) => page.evaluate(([kind, name, at]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'], V = window.__M['/modelcraft/dev/vec\\.js'];
  const polys = [];
  if (kind === 'ball') {
    const f = (1 + Math.sqrt(5)) / 2;
    const unit = (p) => { const l = Math.hypot(...p); return p.map((x) => x / l / 2); };
    const P = [[-1, f, 0], [1, f, 0], [-1, -f, 0], [1, -f, 0], [0, -1, f], [0, 1, f], [0, -1, -f], [0, 1, -f], [f, 0, -1], [f, 0, 1], [-f, 0, -1], [-f, 0, 1]].map(unit);
    let T = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map((t) => t.map((i) => P[i]));
    for (let s = 0; s < 4; s++) { const mid = (a, b) => unit([0, 1, 2].map((i) => a[i] + b[i])); T = T.flatMap(([a, b, c]) => { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; }); }
    polys.push(...T);
  } else if (kind === 'box') {
    for (const [o, u, v] of [[[0, 0, 0], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[1, 1, 0], [-1, 0, 0], [0, 0, 1]], [[0, 1, 0], [0, -1, 0], [0, 0, 1]]]) {
      const p = (i, j) => [0, 1, 2].map((k) => o[k] + u[k] * i / 10 + v[k] * j / 10);
      for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) polys.push([p(i, j), p(i + 1, j), p(i + 1, j + 1)], [p(i, j), p(i + 1, j + 1), p(i, j + 1)]);
    }
  } else {
    const solid = (ring, z0, z1, tri) => {
      const b = ring.map(([x, y]) => [x, y, z0]), t = ring.map(([x, y]) => [x, y, z1]);
      ring.forEach((_, i) => { const j = (i + 1) % ring.length; polys.push([b[i], b[j], t[j]], [b[i], t[j], t[i]]); });
      for (const [a, c, d] of tri) polys.push([t[a], t[c], t[d]], [b[a], b[d], b[c]]);
    };
    if (kind === 'ell') solid([[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]], 0, 1, [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]]);
    else for (const x of [0, 3]) solid([[x, 0], [x + 1, 0], [x + 1, 1], [x, 1]], 0, 1, [[0, 1, 2], [0, 2, 3]]);
  }
  return window.modelcraft.model.change('solid', (m) => {
    const d = M.meshDef(m, polys, name, 'group');
    if (kind === 'box') for (const f of d.faces.values()) f.color = f.loops[0].reduce((s, v) => s + d.verts.get(v)[0], 0) / 3 < 0.5 ? '#cc0000' : '#0000cc';
    if (kind === 'ball') M.softenEdges(d, [...d.edges.keys()], 30);
    return m.place(m.root, d.id, V.translation(at));
  });
}, [kind, name, at]);
const dlName = {};
const exportFile = async (page, kind, { write = true } = {}) => {
  await run(page, [], 'export.' + kind);
  await page.waitForSelector('dialog[data-dialog="game-set-export"][open]');
  if (!write) await page.uncheck('[data-gs="write"]');
  if (write && kind === 'fbx') await shot(page, '06-export-ask.png');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-gs="export"]')]);
  const f = path.join(OUT, (write ? 'set.' : 'plain.') + kind);
  await d.saveAs(f);
  return f;
};
const gltfNames = (f) => { const b = fs.readFileSync(f); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')).nodes.map((n) => n.name); };
// every placement name anywhere in the model that the last import added
const importFile = async (page, f) => {
  const before = await page.evaluate(() => [...window.modelcraft.model.defs.keys()]);
  await page.setInputFiles('[data-file-import]', f);
  await page.waitForFunction((n) => window.modelcraft.model.defs.size > n, before.length, { timeout: 60000 });
  await page.waitForTimeout(800);
  return page.evaluate((before) => { const m = window.modelcraft.model, out = []; for (const d of m.defs.values()) if (!before.includes(d.id)) for (const i of d.insts.values()) out.push(i.name || m.def(i.def).name); return out; }, before);
};

try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('  note  HTTP ' + r.status() + ' ' + r.url()); });
  const boot = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
    await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
    await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/vec\\.js');
    await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  };
  await boot();
  await page.evaluate(() => { window.modelcraft.model.units = 'mm'; });
  const zoom = () => page.evaluate(() => { window.modelcraft.host.setSel([]); window.ccInput.run('camera.extents'); });

  console.log('== 1: a ball, three levels and a hull');
  const ball = await make(page, 'ball', 'Ball');
  await zoom(); await page.waitForTimeout(400);
  await shot(page, '00-ball.png');
  await open(page, sel(ball));
  const r1 = await rows(page);
  const counts = r1.map((r) => +r[1].replace(/,/g, ''));
  ok(r1.map((r) => r[0]).join() === 'Ball_LOD0,Ball_LOD1,Ball_LOD2,Ball_LOD3' && counts.every((n, i) => !i || n < counts[i - 1]), 'three levels with falling counts: ' + counts.join(' > '));
  ok(r1.slice(1).every((r) => /\d.*mm$/.test(r[2])), 'a "strays by" figure for each: ' + r1.slice(1).map((r) => r[2]).join(', '));
  ok(/UCX_Ball_01/.test(await page.textContent('[data-gs="shapes"]')), 'the shape is named');
  await shot(page, '01-dialog.png');
  await page.fill('[data-gs="share2"]', '80');
  ok(/smaller than the one before/.test(await page.textContent('[data-gs="err"]')) && await page.$eval('[data-gs="apply"]', (b) => b.disabled), 'shares that do not fall: said, OK off');
  await page.fill('[data-gs="share2"]', '25'); await ready(page);
  await apply(page);
  ok((await names(page)) === 'Ball_LOD0,Ball_LOD1,Ball_LOD2,Ball_LOD3,UCX_Ball_01', 'the names: ' + await names(page));
  ok((await tags(page)) === 'Levels of detail (hidden), Collision (hidden)', 'the tags: ' + await tags(page));
  const tree = await page.evaluate(() => window.modelcraft.ui.tree.textContent);
  ok(['Ball_LOD0', 'Ball_LOD1', 'Ball_LOD2', 'Ball_LOD3', 'UCX_Ball_01'].every((n) => tree.includes(n)), 'the outliner shows them');
  ok(/Game engine set made/.test(await text(page)), 'a line is printed');
  await shot(page, '02-made.png');

  console.log('== 2: the levels shown one at a time');
  const made = await placed(page);
  const by = (n) => made.find((o) => o.name === n);
  const f = ['Ball_LOD0', 'Ball_LOD1', 'Ball_LOD2', 'Ball_LOD3'].map((n) => by(n).tris);
  ok(f.every((n, i) => !i || n < f[i - 1]) && ['Ball_LOD1', 'Ball_LOD2', 'Ball_LOD3', 'UCX_Ball_01'].every((n) => by(n).closed), 'each closed, each fewer faces: ' + f.join(' > '));
  for (const n of ['Ball_LOD1', 'Ball_LOD3']) {
    await page.evaluate((n) => { const m = window.modelcraft.model; m.setTagHidden('Levels of detail', false); for (const i of m.root.insts.values()) { if ((i.name || m.def(i.def).name) === n) delete i.hidden; else i.hidden = true; } m.version++; window.modelcraft.view.invalidate(); }, n);
    await zoom(); await page.waitForTimeout(500);
    await shot(page, '03-' + n + '.png');
  }
  await page.evaluate(() => { const m = window.modelcraft.model; m.setTagHidden('Levels of detail', true); for (const i of m.root.insts.values()) delete i.hidden; m.version++; window.modelcraft.view.invalidate(); });

  console.log('== 5: FBX and GLB with the set, opened again');
  const want = ['Ball_LOD0', 'Ball_LOD1', 'Ball_LOD2', 'Ball_LOD3', 'UCX_Ball_01'];
  const fbx = await exportFile(page, 'fbx');
  const glb = await exportFile(page, 'glb');
  ok(want.every((n) => fs.readFileSync(fbx).toString('latin1').includes(n)), 'FBX holds every name');
  ok(want.every((n) => gltfNames(glb).includes(n)), 'GLB holds every name');
  const plain = await exportFile(page, 'glb', { write: false });
  ok(gltfNames(plain).includes('Ball_LOD0') && !gltfNames(plain).some((n) => /Ball_LOD[1-9]|UCX_/.test(n)), 'not ticked: the object without its set');
  const nUndo = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  for (const [kind, file] of [['FBX', fbx], ['GLB', glb]]) {
    const got = await importFile(page, file);
    ok(want.every((n) => got.includes(n)), kind + ' imported again: the names letter for letter', got.join());
    await page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n) m.undo(); }, nUndo);
  }

  console.log('== 6: run again with two levels');
  await open(page, sel(ball));
  ok(/already has is replaced/.test((await page.$$eval('[data-gs="warn"]', (w) => w.map((x) => x.textContent))).join()), 'the window says the set is replaced');
  await page.selectOption('[data-gs="levels"]', '2'); await ready(page);
  await apply(page);
  ok((await names(page)) === 'Ball_LOD0,Ball_LOD1,Ball_LOD2,UCX_Ball_01', 'LOD3 is gone: ' + await names(page));
  await page.evaluate(() => window.modelcraft.model.undo());
  ok((await names(page)) === want.join(), 'one Undo brings the earlier set back');
  await page.evaluate(() => window.modelcraft.model.undo());
  ok((await names(page)) === 'Ball' && (await tags(page)) === '', 'a second Undo removes it all and gives the old name: ' + await names(page));

  console.log('== 3: a box painted half and half');
  await clear(page);
  const box = await make(page, 'box', 'Two color box');
  await open(page, sel(box));
  ok(/Two color box becomes Two_color_box_LOD0/.test((await page.$$eval('[data-gs="warn"]', (w) => w.map((x) => x.textContent))).join()), 'the changed name is said');
  await apply(page);
  const l1 = (await placed(page)).find((o) => o.name === 'Two_color_box_LOD1');
  const border = await page.evaluate((id) => {
    const m = window.modelcraft.model, d = m.def(m.root.insts.get(id).def), M = d.mesh, T = M.triangulate();
    let wrong = 0;
    for (let t = 0; t < T.n; t++) { const xs = [0, 1, 2].map((c) => M.pos(M.hV[T.tri[t * 3 + c]])[0]), p = M.facePaint(T.face[t]); if (p === '#cc0000' ? xs.some((x) => x > 0.5 + 1e-9) : xs.some((x) => x < 0.5 - 1e-9)) wrong++; }
    return wrong;
  }, l1.id);
  ok(l1.colors.join() === '#0000cc,#cc0000' && border === 0 && l1.closed && l1.tris < 1200, `LOD1 keeps both colors, the border at the middle (${l1.tris} triangles)`, border);
  await page.evaluate(() => { const m = window.modelcraft.model; m.setTagHidden('Levels of detail', false); for (const i of m.root.insts.values()) if (m.def(i.def).name !== 'Two_color_box_LOD1') i.hidden = true; m.version++; window.modelcraft.view.invalidate(); });
  await zoom(); await page.waitForTimeout(500);
  await shot(page, '04-two-color-lod1.png');

  console.log('== 4: Box on an L-shaped solid; a hull for each loose piece on two cubes');
  await clear(page);
  const ell = await make(page, 'ell', 'Corner');
  await run(page, sel(ell)); await ready(page);
  await page.selectOption('[data-gs="levels"]', '0');
  await page.selectOption('[data-gs="collision"]', 'box'); await ready(page);
  await apply(page);
  ok((await names(page)) === 'Corner_LOD0,UBX_Corner_01', 'Box: ' + await names(page));
  const pair = await make(page, 'pair', 'Pair', [0, 4, 0]);
  await run(page, sel(pair)); await ready(page);
  await page.selectOption('[data-gs="levels"]', '0');
  await page.selectOption('[data-gs="collision"]', 'pieces'); await ready(page);
  await apply(page);
  ok(/UCX_Pair_01,UCX_Pair_02/.test(await names(page)), 'two hulls: ' + await names(page));
  await page.evaluate(() => { window.modelcraft.model.setTagHidden('Collision', false); window.modelcraft.model.version++; window.modelcraft.view.invalidate(); });
  await zoom(); await page.waitForTimeout(500);
  await shot(page, '05-collision.png');

  console.log('== 7: loose faces refused; saved and opened again');
  await clear(page);
  const ball7 = await make(page, 'ball', 'Ball');
  await open(page, sel(ball7)); await apply(page);
  const faceId = await page.evaluate(() => { const M = window.__M['/modelcraft/dev/model\\.js']; window.modelcraft.model.change('face', (m) => { M.addPolygon(m.root, [[2, 2, 0], [3, 2, 0], [3, 3, 0]], [0, 0, 1]); }); return [...window.modelcraft.model.root.faces.keys()].at(-1); });
  await run(page, [{ t: 'f', id: faceId }]);
  await page.waitForTimeout(600);
  ok(!(await page.$('dialog[data-dialog="game-set"]')) && /Group the loose faces and edges first/.test(await text(page)), 'a loose face: refused in words');
  const saved = path.join(OUT, 'saved.modelcraft');
  fs.writeFileSync(saved, await page.evaluate(() => window.modelcraft.fileText()));
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await clear(page);
  await boot();
  await page.setInputFiles('[data-file-open]', saved);
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size >= 5, null, { timeout: 60000 });
  await imp(page, '/modelcraft/dev/model\\.js');
  ok((await names(page)) === 'Ball_LOD0,Ball_LOD1,Ball_LOD2,Ball_LOD3,UCX_Ball_01' && (await tags(page)) === 'Levels of detail (hidden), Collision (hidden)', 'the set and the hidden tags are as left: ' + await tags(page));
  await shot(page, '07-reopened.png');
} catch (e) {
  fail++; console.log('  FAIL crash — ' + (e && e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
