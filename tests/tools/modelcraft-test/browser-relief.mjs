#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-relief.mjs — the Relief modifier (MW.130) in a real page, headless Chromium at /lab/modelcraft: a knurled
 * cylinder, a sunk honeycomb, bricks, a picture, two on one stack, a coarse box, Apply + print check + STL, save and
 * open again, undo.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-relief.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`). Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/relief')));
const STATE = path.join(REPO, 'tmp/relief-browser-state.json');
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const problems = [];
try {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US', acceptDownloads: true });
  const lp = await ctx.newPage();
  await lp.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await lp.fill('input[name="email"]', admin.email);
  await lp.fill('input[name="password"]', admin.password);
  await Promise.all([lp.waitForNavigation(), lp.click('form button[type="submit"]')]);
  await lp.close();

  const open = async () => {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.modelcraft);
    await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
    // the first-visit cards would cover the view in the screenshots
    await page.waitForTimeout(600);
    await page.addStyleTag({ content: '[class*="guide"]:not(body):not(html), [class*="tour"]:not(body):not(html) { display: none !important; }' });
    return page;
  };
  let page = await open();

  /** A mesh object made with the app's own kernel (its import-map URLs), alone in the model, selected. mm in, meters inside. */
  const make = async (spec) => {
    const o = await page.evaluate(async (s) => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const find = (re) => Object.entries(map).find(([k]) => re.test(k))?.[1];
      const MM = await import(find(/\/modelcraft\/dev\/mesh\.js/)), PR = await import(find(/\/modelcraft\/dev\/mesh\/primitives\.js/));
      const mc = window.modelcraft;
      let mesh;
      if (s.kind === 'cylinder') mesh = PR.makePrimitive('cylinder', { r: s.r / 1000, h: s.h / 1000 });
      else {
        const [x, y, z] = s.size.map((v) => v / 1000);
        mesh = MM.Mesh.fromLists([[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]], [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
        for (let h = 0; h < mesh.nh; h++) mesh.hFl[h] |= 8;
      }
      mc.model.units = 'mm';
      const out = mc.model.change('make', (mm) => {
        for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id);
        const d = mm.newMeshDef(mesh, s.name);
        return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) };
      });
      mc.host.changed();
      mc.host.setSel([{ t: 'i', id: out.inst }]);
      return out;
    }, spec);
    await page.waitForTimeout(300);
    return o;
  };
  const state = (o) => page.evaluate((id) => {
    const d = window.modelcraft.model.def(id), s = d.shown, b = s.bounds(), I = s.info();
    let h = 0x811c9dc5;
    const u8 = new Uint8Array(s.P.buffer, s.P.byteOffset, s.nv * 24);
    for (let i = 0; i < u8.length; i++) h = Math.imul(h ^ u8[i], 16777619) >>> 0;
    let tris = 0; for (let f = 0; f < s.nf; f++) if (!s.faceDead(f)) tris += s.faceSize(f) - 2;
    let rlo = 1e9, rhi = 0; for (let v = 0; v < s.nv; v++) { const z = s.P[v * 3 + 2]; if (z > 0.005 && z < 0.015) { const r = Math.hypot(s.P[v * 3], s.P[v * 3 + 1]); rlo = Math.min(rlo, r); rhi = Math.max(rhi, r); } }
    return { hash: h, faces: s.faceCount, tris, closed: I.closed, volume: I.volume * 1e9, min: b.min.map((x) => x * 1000), max: b.max.map((x) => x * 1000), rlo: rlo * 1000, rhi: rhi * 1000, mods: d.mods.map((m) => ({ type: m.type, on: m.on, ...m.params })), undo: window.modelcraft.model.undoStack.length, own: d.mesh.faceCount };
  }, o.def);
  /** Wait until the shown mesh stops changing (a big stack is worked out in the background). */
  const settle = async (o) => {
    let last = null, same = 0;
    for (let i = 0; i < 60; i++) {
      await page.waitForTimeout(700);
      const s = await state(o);
      same = last && last.hash === s.hash && last.faces === s.faces ? same + 1 : 0;
      last = s;
      if (same >= 2) return s;
    }
    return last;
  };
  const add = async (type) => { await page.selectOption('[data-mod-add]', type); await page.waitForTimeout(400); };
  const field = async (i, k, v) => { await page.fill(`#mc-mod-${i}-${k}`, String(v)); await page.press(`#mc-mod-${i}-${k}`, 'Enter'); await page.waitForTimeout(400); };
  const pick = async (i, k, v) => { await page.selectOption(`#mc-mod-${i}-${k}`, v); await page.waitForTimeout(400); };
  const look = async (view, name, wait = 900) => {
    await page.evaluate((v) => { const mc = window.modelcraft; mc.host.setSel([]); const b = mc.model.def([...mc.model.root.insts.values()][0].def).shown.bounds(); if (Array.isArray(v)) mc.cam.fit({ min: v[0], max: v[1] }, v[2]); else mc.cam.standard(v, b); mc.view.builtFor = null; mc.view.invalidate(); }, view);
    await page.waitForTimeout(wait);   // a big mesh's drawing is built over many frames (slow with a software GPU)
    await page.screenshot({ path: path.join(OUT, name + '.png') });
  };
  const sel = async (o) => { await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), o.inst); await page.waitForTimeout(400); };
  const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await page.waitForTimeout(500); };

  // 1 + 4 (cylinder). Relief, knurling 2 mm, 0.5 mm: too coarse at first; the button adds the subdivision above
  const C = await make({ kind: 'cylinder', r: 20, h: 20, name: 'Cap' });
  const opts = await page.$$eval('[data-mod-add] option', (x) => x.map((y) => y.value));
  ok(opts.includes('relief'), '1. Add a modifier lists Relief');
  await add('relief');
  await field(0, 'size', '2mm');
  await field(0, 'depth', '0.5mm');
  ok(await page.$eval('#mc-mod-0-pattern', (e) => e.value) === 'knurl' && !(await page.$('#mc-mod-0-seed')), '1. knurling is the pattern, no seed for it');
  ok(!!(await page.$('[data-relief-coarse]')) && !!(await page.$('[data-relief-preview="knurl"]')), '1. the coarse cylinder says so, the preview square is there');
  await page.screenshot({ path: path.join(OUT, '01-panel-coarse.png') });
  await page.click('[data-relief-subdivide]');
  let s = await settle(C);
  await sel(C);
  ok(s.mods.length === 2 && s.mods[0].type === 'subsurf' && s.mods[0].flat === true && s.mods[1].type === 'relief', '4. the button put a shape-keeping Subdivision (level ' + s.mods[0].levels + ') above');
  ok(!(await page.$('[data-relief-coarse]')), '4. the coarse line is gone');
  ok(s.closed && s.rlo < 20.01 && s.rhi > 20.4 && s.rhi < 20.5001, `1. diamonds round the side: radius ${s.rlo.toFixed(3)}…${s.rhi.toFixed(3)} mm, closed, ${s.tris} triangles`);
  const said = Number(await page.$eval('[data-relief-tris]', (e) => e.dataset.reliefTris));
  ok(said === s.tris, '4. the panel says the triangle count: ' + said);
  await look('iso', '02-knurled-cylinder');
  await look('front', '03-knurled-cylinder-front');
  await sel(C);
  const knurled = s;

  // 3. a second Relief on the same stack; off takes only its own away
  await add('relief');
  await pick(2, 'pattern', 'grooves');
  await field(2, 'size', '6mm');
  await field(2, 'depth', '0.8mm');
  s = await settle(C);
  await sel(C);
  ok(s.mods.length === 3 && s.hash !== knurled.hash && s.rhi > knurled.rhi + 0.3, `3. two Reliefs: both show (radius to ${s.rhi.toFixed(3)} mm)`);
  await look('iso', '04-two-reliefs');
  await sel(C);
  await page.uncheck('#mc-mod-2-on');
  s = await settle(C);
  ok(s.hash === knurled.hash, '3. the second turned off: exactly the knurled shape again');
  await undo();
  s = await settle(C);
  ok(s.mods[2].on === true && s.hash !== knurled.hash, '6. one Ctrl+Z puts the switch back');
  await undo(); s = await settle(C);
  ok(s.mods[2].depth === 0.0005 && s.mods[2].size === 0.006, '6. the next Ctrl+Z takes back the depth only: ' + s.mods[2].depth);

  // 4 + 2. a coarse box: honeycomb sunk 0.3 mm
  const B = await make({ kind: 'box', size: [40, 30, 8], name: 'Back' });
  await add('relief');
  await pick(0, 'pattern', 'honeycomb');
  await field(0, 'size', '5mm');
  await field(0, 'depth', '-0.3mm');
  s = await state(B);
  const flatHash = s.hash;
  ok(!!(await page.$('[data-relief-coarse]')) && s.faces === 6, '4. a coarse box says it is too coarse (6 faces, nothing to carry the pattern)');
  await page.evaluate(() => document.querySelector('[data-relief-tris]').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: path.join(OUT, '04b-honeycomb-coarse-panel.png') });
  await page.click('[data-relief-subdivide]');
  s = await settle(B);
  ok(s.hash !== flatHash && s.closed && s.volume < 9590 && s.volume > 8800 && s.max[0] <= 40.0001 && s.min[0] >= -0.0001, `4+2. after the button the honeycomb is cut in: ${s.volume.toFixed(1)} mm³ of 9600, nothing outside the box`);
  await look('top', '05-honeycomb-top');
  await look('iso', '06-honeycomb-iso');
  await sel(B);
  const before = s.undo;
  await undo(); s = await settle(B);
  ok(s.mods.length === 1 && s.undo === before - 1, '6. one Ctrl+Z takes the added Subdivision away');

  // 2. bricks on a wall-sized box
  const W = await make({ kind: 'box', size: [3000, 200, 2000], name: 'Wall' });
  await add('relief');
  await pick(0, 'pattern', 'bricks');
  await field(0, 'size', '250mm');
  await field(0, 'depth', '10mm');
  if (await page.$('[data-relief-subdivide]')) await page.click('[data-relief-subdivide]');
  s = await settle(W);
  ok(s.closed && s.max[1] > 209 && s.max[1] <= 210.0001 && s.min[1] >= -10.0001 && s.min[1] < -9, `2. bricks stand 10 mm out of the wall's two faces (green ${s.min[1].toFixed(2)}…${s.max[1].toFixed(2)} mm), ${s.tris} triangles`);
  await look('front', '07-bricks-wall', 20000);
  ok(await page.evaluate((id) => { const mc = window.modelcraft, d = mc.model.def(id); return [...mc.view.cache.values()].some((g) => g.def === d && g.mesh === d.shown); }, W.def), '2. the view draws the result worked out in the background');
  // upright joints too, not only the courses: across the middle of one course the face dips about every brick
  const joints = await page.evaluate((id) => {
    const m = window.modelcraft.model.def(id).shown, row = [];
    for (let v = 0; v < m.nv; v++) { const x = m.P[v * 3], y = m.P[v * 3 + 1], z = m.P[v * 3 + 2]; if (y < 0.001 && x > 0.1 && x < 2.9 && Math.abs(z - (250 / 3) * 12.5 / 1000) < 0.009) row.push([x, -y * 1000, z]); }
    const z0 = row[0]?.[2], line = row.filter((p) => p[2] === z0).sort((a, b) => a[0] - b[0]);
    let n = 0; for (let k = 1; k < line.length; k++) if (line[k][1] < 7 && line[k - 1][1] >= 7) n++;
    return { points: line.length, dips: n };
  }, W.def);
  ok(joints.dips >= 10 && joints.dips <= 12, '2. upright joints show across one course: ' + JSON.stringify(joints));

  // 2. a picture: white F and ring on black, raised 1 mm on a plaque
  const P = await make({ kind: 'box', size: [100, 100, 5], name: 'Plaque' });
  await add('relief');
  await pick(0, 'pattern', 'picture');
  await field(0, 'size', '100mm');
  await field(0, 'depth', '1mm');
  const png = Buffer.from((await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 400;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 400, 400);
    g.fillStyle = '#fff'; g.fillRect(110, 80, 50, 240); g.fillRect(110, 80, 180, 50); g.fillRect(110, 180, 130, 45);
    g.strokeStyle = '#888'; g.lineWidth = 22; g.beginPath(); g.arc(200, 200, 182, 0, 7); g.stroke();
    return c.toDataURL('image/png');
  })).split(',')[1], 'base64');
  await page.setInputFiles('[data-relief-file="0"]', { name: 'grey-test.png', mimeType: 'image/png', buffer: png });
  await page.waitForTimeout(1200);
  await sel(P);
  if (await page.$('[data-relief-subdivide]')) await page.click('[data-relief-subdivide]');
  s = await settle(P);
  await sel(P);
  ok(s.closed && Math.abs(s.max[2] - 6) < 0.01 && s.mods.at(-1).image !== '', `2. the picture is raised 1 mm (top at ${s.max[2].toFixed(3)} mm), ${s.tris} triangles`);
  const heights = await page.evaluate((id) => {
    const d = window.modelcraft.model.def(id), m = d.shown;
    const at = (x, y) => { let best = 1e9, z = 0; for (let v = 0; v < m.nv; v++) { if (m.P[v * 3 + 2] < 0.004) continue; const q = Math.hypot(m.P[v * 3] - x / 1000, m.P[v * 3 + 1] - y / 1000); if (q < best) { best = q; z = m.P[v * 3 + 2] * 1000; } } return z; };
    return { stem: at(34, 50), bar: at(55, 74), mirror: at(66, 50), ground: at(75, 30) };
  }, P.def);
  ok(heights.stem > 5.9 && heights.bar > 5.9 && heights.mirror < 5.1 && heights.ground < 5.1, '2. the F reads the right way round on top: ' + JSON.stringify(heights));
  await page.screenshot({ path: path.join(OUT, '08-picture-panel.png') });
  await look('top', '09-picture-top');
  await sel(P);

  // 6. save, open again in a fresh page: the same positions
  const saved = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  const file = path.join(OUT, 'relief.modelcraft');
  fs.writeFileSync(file, saved);
  const want = s;
  ok(saved.includes('"images"') && saved.includes('grey-test.png'), '6. the saved file carries the picture');
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.close();
  page = await open();
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForTimeout(1500);
  const R = await page.evaluate(() => { const mc = window.modelcraft, i = [...mc.model.root.insts][0]; return i ? { inst: i[0], def: i[1].def } : null; });
  ok(!!R, '6. the saved file opens');
  s = await settle(R);
  ok(s.hash === want.hash && s.faces === want.faces, `6. opened again: the same shape (position hash ${s.hash} / ${want.hash})`);

  // 5. Apply, the print check, the STL
  await sel(R);
  const last = (await state(R)).mods.length - 1;
  await page.click(`[data-mod-apply="${last}"]`);
  await page.waitForTimeout(1500);
  s = await settle(R);
  ok(s.mods.length === 0 && s.own === want.faces && s.hash !== 0 && s.closed, '5. Apply: the mesh itself carries the relief (' + s.own + ' faces), closed');
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 });
  const chk = await page.evaluate(() => { const d = document.querySelector('dialog.mc-dialog'); return { ok: d.querySelector('[data-print-ok]').dataset.printOk, problems: [...d.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent), text: d.querySelector('[data-print-ok]').textContent }; });
  ok(chk.ok === '1' && !chk.problems.length, '5. the print check: nothing to fix — ' + chk.text + ' ' + chk.problems.join('; '));
  await page.screenshot({ path: path.join(OUT, '10-print-check.png') });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('dialog.mc-dialog button[data-key="stl"]')]);
  const stl = path.join(OUT, 'relief.stl');
  await dl.saveAs(stl);
  const buf = fs.readFileSync(stl), n = buf.readUInt32LE(80);
  ok(n === s.tris && buf.length === 84 + n * 50, `5. the STL has ${n} triangles, the mesh ${s.tris}`);
  fs.rmSync(stl);

  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
  if (fs.existsSync(STATE)) fs.unlinkSync(STATE);
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
