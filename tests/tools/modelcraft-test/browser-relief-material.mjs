#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-relief-material.mjs — Relief From the material (MW.1787) at /lab/modelcraft: a 100 mm block painted oak with Material
 * scale 10 %, Relief from the material in one step, the raised grain against the drawn picture, brick joints against the drawn
 * joints in a top view, the print check and the STL, a plain color, a change of material, two faces painted differently, the
 * context menu item.
 *   tools/gpu-remote/run.sh --session mw1787 --lab -- tools/modelcraft-test/browser-relief-material.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw1787');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const page = await ctx.newPage();
  const limited = (m) => /status of 429/.test(m.text()) && /\/api\/(account\/library-session|library\/connect-auto)/.test(m.location().url);
  page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.host, null, { timeout: 150000 });
  await page.waitForTimeout(1200);
  await page.addStyleTag({ content: '[class*="guide"]:not(body):not(html), [class*="tour"]:not(body):not(html) { display: none !important; }' });
  console.log(await machine(page));
  // the first-visit card would lie over the block in the pictures
  await page.getByText("Don't show this again").click({ timeout: 4000 }).catch(() => {});
  await page.getByText('Start modeling', { exact: true }).locator('xpath=ancestor::*[.//button][1]//button').first().click({ timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);

  // a 100 × 100 × 20 mm block with no UVs (as a push/pull block turned into a mesh)
  const B = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const MM = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/mesh\.js/.test(k))[1]);
    const mc = window.modelcraft, x = 0.1, y = 0.1, z = 0.02;
    const mesh = MM.Mesh.fromLists([[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]], [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
    for (let h = 0; h < mesh.nh; h++) mesh.hFl[h] |= 8;
    mc.model.units = 'mm';
    const out = mc.model.change('make', (mm) => {
      for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id);
      const d = mm.newMeshDef(mesh, 'Block');
      const inst = mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      mm.root.insts.get(inst).color = 'mat:wood-oak';
      return { def: d.id, inst };
    });
    mc.host.changed();
    mc.host.setSel([{ t: 'i', id: out.inst }]);
    return out;
  });
  const sel = async () => { await page.evaluate((i) => window.modelcraft.host.setSel([{ t: 'i', id: i }]), B.inst); await page.waitForTimeout(500); };
  const state = () => page.evaluate((id) => {
    const d = window.modelcraft.model.def(id), s = d.shown, I = s.info();
    let tris = 0; for (let f = 0; f < s.nf; f++) if (!s.faceDead(f)) tris += s.faceSize(f) - 2;
    let h = 0x811c9dc5; const u8 = new Uint8Array(s.P.buffer, s.P.byteOffset, s.nv * 24);
    for (let i = 0; i < u8.length; i += 7) h = Math.imul(h ^ u8[i], 16777619) >>> 0;
    let hi = 0, lo = 1; for (let v = 0; v < s.nv; v++) { const x = s.P[v * 3], y = s.P[v * 3 + 1], z = s.P[v * 3 + 2]; if (x > 0.005 && x < 0.095 && y > 0.005 && y < 0.095 && z > 0.015) { hi = Math.max(hi, z); lo = Math.min(lo, z); } }
    return { hash: h, faces: s.faceCount, tris, closed: I.closed, lo: (lo - 0.02) * 1000, hi: (hi - 0.02) * 1000, mods: d.mods.map((m) => ({ type: m.type, ...m.params })) };
  }, B.def);
  const settle = async () => {
    let last = null, same = 0;
    for (let i = 0; i < 80; i++) {
      await page.waitForTimeout(700);
      const s = await state();
      same = last && last.hash === s.hash && last.faces === s.faces ? same + 1 : 0;
      last = s;
      if (same >= 3) return s;
    }
    return last;
  };
  const paint = async (c) => { await page.evaluate(({ i, c }) => { const mc = window.modelcraft; mc.model.change('paint', (m) => { m.root.insts.get(i).color = c; }); mc.host.changed(); }, { i: B.inst, c }); await page.waitForTimeout(900); };
  const scale = async (v) => { await sel(); await page.fill('#mc-texscale', v); await page.press('#mc-texscale', 'Enter'); await page.waitForTimeout(900); };
  const top = async (name) => {
    await page.evaluate(() => { for (const e of document.querySelectorAll('h2, h3, strong, p, div')) if (e.childElementCount === 0 && e.textContent.trim() === 'Start modeling') { let b = e; while (b.parentElement && !b.querySelector('button')) b = b.parentElement; b.remove(); } });
    await page.mouse.move(5, 5);
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.persp = false; mc.cam.standard('top', { min: [-0.005, -0.005, 0], max: [0.105, 0.105, 0.021] }); mc.view.builtFor = null; mc.view.invalidate(); });
    await page.waitForTimeout(3500);
    await page.screenshot({ path: path.join(OUT, name + '.png') });
  };
  /** In a top view: at each top point of the mesh, the pixel the view draws there. → [{x, y, z (mm above the block), rgb}] */
  const picked = async () => {
    const png = (await page.screenshot()).toString('base64');
    return page.evaluate(async ({ png, id }) => {
      const mc = window.modelcraft, s = mc.model.def(id).shown, cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0], r = cv.getBoundingClientRect();
      const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob());
      const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, img.width, img.height).data, k = img.width / innerWidth, vp = mc.cam.viewProj(), out = [];
      for (let v = 0; v < s.nv; v++) {
        const x = s.P[v * 3], y = s.P[v * 3 + 1], z = s.P[v * 3 + 2];
        if (!(x > 0.004 && x < 0.096 && y > 0.004 && y < 0.096 && z > 0.015)) continue;
        const q = mc.cam.project([x, y, z], vp), px = Math.round((r.left + (q.x ?? q[0])) * k), py = Math.round((r.top + (q.y ?? q[1])) * k), i = (py * img.width + px) * 4;
        const at = (dx, dy) => { const o = mc.cam.project([x + dx, y + dy, z], vp), j = (Math.round((r.top + (o.y ?? o[1])) * k) * img.width + Math.round((r.left + (o.x ?? o[0])) * k)) * 4; return [data[j], data[j + 1], data[j + 2]]; };
        out.push({ x, y, z: (z - 0.02) * 1000, rgb: [data[i], data[i + 1], data[i + 2]], off: [at(0.0015, 0), at(-0.0015, 0), at(0, 0.0015), at(0, -0.0015)] });
      }
      return out;
    }, { png, id: B.def });
  };
  const corr = (a, b) => { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n; let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; } return ab / Math.sqrt(aa * bb || 1); };

  // 1. oak, Material scale 10 % on the mesh, one step
  await sel();
  ok(!!(await page.$('#mc-texscale')), '1. a mesh painted with a material has Material scale');
  await scale('10%');
  const before = await state();
  ok(!!(await page.$('[data-relief-from-material]')), '1. Relief from the material is offered for the oak block');
  await top('01-oak-before');
  await sel();
  await page.click('[data-relief-from-material]');
  let s = await settle();
  await sel();
  const depthField = await page.$$eval('[data-mod-type="relief"] input[id$="-depth"]', (e) => e.map((x) => x.id));
  await page.fill('#' + depthField[0], '0.6mm'); await page.press('#' + depthField[0], 'Enter');
  s = await settle();
  await sel();
  ok(s.mods.length >= 2 && s.mods.at(-1).pattern === 'material' && s.mods[0].type === 'subsurf', '1. one step: Subdivision (keeping the shape) and Relief From the material', s.mods.map((m) => m.type).join(','));
  ok(s.tris > before.tris * 1000 && s.closed, '1. the triangles go up and the mesh is closed', before.tris + ' → ' + s.tris);
  ok(s.hi > 0.55 && s.hi <= 0.6001 && s.lo < 0.2, '1. the top stands up by at most 0.6 mm and has low joints', s.lo.toFixed(3) + '…' + s.hi.toFixed(3) + ' mm');
  const said = await page.$eval('[data-relief-material]', (e) => e.textContent);
  ok(/oak/i.test(said), '1. the panel says the material', said);
  const gone = await page.evaluate(() => ['size', 'angle', 'lay'].filter((k) => document.querySelector(`[data-mod-type="relief"] [id$="-${k}"]`)));
  ok(!gone.length && !(await page.$('[data-relief-from-material]')) && !(await page.$('[data-relief-coarse]')), '1. no size, angle or lay; no second offer; not too coarse', gone.join());
  await page.screenshot({ path: path.join(OUT, '02-oak-panel.png') });
  await top('03-oak-top');
  let P = await picked();
  const lum = (p) => 0.2126 * p.rgb[0] + 0.7152 * p.rgb[1] + 0.0722 * p.rgb[2];
  const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const oakLow = P.filter((p) => p.z < 0.12).map(lum), oakHigh = P.filter((p) => p.z > 0.3).map(lum);
  ok(oakLow.length > 100 && mean(oakLow) < mean(oakHigh) * 0.85, '1. where the mesh is low the picture shows the dark joint between boards', `${oakLow.length} low points, brightness ${mean(oakLow).toFixed(0)} against ${mean(oakHigh).toFixed(0)}`);
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.persp = true; mc.cam.fit({ min: [0.01, 0.01, 0.01], max: [0.06, 0.06, 0.022] }, [-0.4, -0.7, 0.6]); mc.view.invalidate(); });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, '04-oak-close.png') });

  // 2. brick: the joints are sunk, where the picture draws the mortar
  await paint('mat:brick-red');
  s = await settle();
  await top('05-brick-top');
  P = await picked();
  const grey = (p) => { const mx = Math.max(...p.rgb), mn = Math.min(...p.rgb); return (mx - mn) / (mx || 1) < 0.22; };   // mortar is grey, brick red
  const sunk = P.filter((p) => p.z < 0.15), up = P.filter((p) => p.z > 0.42);
  const a = sunk.filter(grey).length / (sunk.length || 1), b = up.filter(grey).length / (up.length || 1);
  ok(sunk.length > 100 && a > 0.75 && b < 0.08, '2. brick follows: the sunk points are on the drawn mortar, the raised ones on the drawn brick', `grey: ${(a * 100).toFixed(1)} % of ${sunk.length} sunk, ${(b * 100).toFixed(1)} % of ${up.length} raised`);
  const fit = (P) => { const z = P.map((p) => p.z), of = (f) => corr(z, P.map((p) => (grey({ rgb: f(p) }) ? 0 : 1))); return [of((p) => p.rgb), ...[0, 1, 2, 3].map((k) => of((p) => p.off[k]))]; };
  let c = fit(P);
  ok(c[0] > 0.7 && c.slice(1).every((x) => x < c[0] - 0.1), '2. the drawn joints fit the raised shape where they are, and not 1.5 mm to any side', c.map((x) => x.toFixed(2)).join(' '));
  const brickHash = s.hash;

  // 3. print check and STL of the relief
  await sel();
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 120000 });
  const chk = await page.evaluate(() => { const d = document.querySelector('dialog.mc-dialog'); return { ok: d.querySelector('[data-print-ok]').dataset.printOk, text: d.querySelector('[data-print-ok]').textContent + ' ' + [...d.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent).join('; ') }; });
  ok(chk.ok === '1', '3. the print check passes', chk.text);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('dialog.mc-dialog button[data-key="stl"]')]);
  const stl = path.join(OUT, 'relief.stl');
  await dl.saveAs(stl);
  const buf = fs.readFileSync(stl), n = buf.readUInt32LE(80);
  let zmax = -1e9, zlo = 1e9;
  for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) { const o = 84 + t * 50 + 12 + v * 12, x = buf.readFloatLE(o), y = buf.readFloatLE(o + 4), z = buf.readFloatLE(o + 8); if (x > 5 && x < 95 && y > 5 && y < 95 && z > 15) { zmax = Math.max(zmax, z); zlo = Math.min(zlo, z); } }
  ok(n === s.tris && zmax - zlo > 0.4, '3. the STL holds the relief', `${n} triangles, top ${zlo.toFixed(3)}…${zmax.toFixed(3)} mm`);
  fs.rmSync(stl);
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('dialog.mc-dialog')?.close());

  // 4. a plain color
  await paint('#3366cc');
  s = await settle();
  await sel();
  const nh = await page.$eval('[data-relief-no-height]', (e) => e.textContent).catch(() => '');
  ok(/no height picture/.test(nh) && Math.abs(s.hi) < 1e-6 && Math.abs(s.lo) < 1e-6, '4. a plain color: flat, and the panel says so', nh);
  await page.screenshot({ path: path.join(OUT, '06-plain.png') });
  await paint('mat:brick-red');
  s = await settle();
  ok(s.hash === brickHash, '4. painted brick again: the same shape again');
  await scale('20%');
  const s2 = await settle();
  ok(s2.hash !== brickHash, '4. another Material scale: the relief follows');
  await scale('10%');
  await settle();

  // 5. two faces painted differently: oak block, the top painted brick
  await page.evaluate(({ id, i }) => {
    const mc = window.modelcraft;
    mc.model.change('faces', (m) => {
      m.root.insts.get(i).color = 'mat:wood-oak';
    });
    mc.model.meshEdit(id, 'face', (me) => { const n = [0, 0, 0]; for (let f = 0; f < me.nf; f++) if (!me.faceDead(f) && me.faceNormal(f, n)[2] > 0.9) me.setFaceMat(f, me.paintIndex('mat:brick-red')); });
    mc.host.changed();
  }, { id: B.def, i: B.inst });
  await page.waitForTimeout(1200);
  s = await settle();
  await sel();
  const two = await page.$eval('[data-relief-material]', (e) => e.textContent);
  ok(s.hi - s.lo > 0.4 && /oak/i.test(two) && /brick/i.test(two), '5. two faces, two materials', two);
  const faces = await page.evaluate((id) => { const me = window.modelcraft.model.def(id).mesh, c = {}; for (let f = 0; f < me.nf; f++) if (!me.faceDead(f)) { const k = me.facePaint(f) || 'object'; c[k] = (c[k] || 0) + 1; } return c; }, B.def);
  ok(faces['mat:brick-red'] === 1 && faces.object === 5, '5. only the top face carries brick', JSON.stringify(faces));
  await top('07-two-top');
  P = await picked();
  c = fit(P);
  ok(c[0] > 0.7 && c.slice(1).every((x) => x < c[0] - 0.1), '5. the top takes its own brick, not the oak of the sides', c.map((x) => x.toFixed(2)).join(' '));
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.persp = true; mc.cam.fit({ min: [0, 0, 0], max: [0.1, 0.1, 0.022] }, [-0.5, -0.8, 0.6]); mc.view.invalidate(); });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, '08-two-faces.png') });

  // 7. a second placement painted differently: the kept material holds, Refresh takes the selected one
  const C = await page.evaluate(({ id }) => { const mc = window.modelcraft; const i2 = mc.model.change('copy', (m) => { const k = m.place(m.root, id, [1, 0, 0, 0.15, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); m.root.insts.get(k).color = 'mat:tile-white'; return k; }); mc.host.changed(); return i2; }, { id: B.def });
  await page.waitForTimeout(1200);
  await settle();
  await sel();
  const keptAt = () => page.$eval('[data-relief-material]', (e) => e.dataset.reliefMaterial);
  const k0 = await keptAt();
  await page.evaluate((i) => window.modelcraft.host.setSel([{ t: 'i', id: i }]), C);
  await page.waitForTimeout(600);
  await page.click('[data-relief-refresh]');
  await page.waitForTimeout(1200);
  await settle();
  const k1 = await keptAt();
  ok(k0 === 'mat:wood-oak' && k1 === 'mat:tile-white', '7. copies painted differently: the kept material holds, Refresh takes the selected one', k0 + ' → ' + k1);
  await page.evaluate((i) => { const mc = window.modelcraft; mc.model.change('drop', (m) => { m.root.insts.delete(i); }); mc.host.changed(); }, C);
  await page.waitForTimeout(600);

  // 6. the context menu item
  await page.evaluate(() => window.modelcraft.model.change('clear', (m) => {
    for (const [, inst] of m.root.insts) m.def(inst.def).mods = [];
  }));
  await page.evaluate(() => window.modelcraft.host.changed());
  await top('09-cleared');
  await sel();
  await page.keyboard.press('Shift+F10');
  const item = await page.waitForSelector('[data-ctx="relief-material"]', { timeout: 5000 }).catch(() => null);
  if (!item) { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Shift+F10'); }
  const it = await page.$('[data-ctx="relief-material"]');
  ok(!!it, '6. the context menu offers Relief from the material');
  if (it) { await page.screenshot({ path: path.join(OUT, '10-menu.png') }); await it.click(); s = await settle(); ok(s.mods.at(-1)?.pattern === 'material' && s.closed, '6. and it adds it', s.mods.map((m) => m.type).join(',')); }

  ok(!errors.length, 'no console errors', errors.slice(0, 3).join(' | '));
} catch (e) {
  ok(false, 'the run stopped', e.stack || e.message);
  console.log('  page errors: ' + errors.slice(0, 8).join(' | '));
} finally {
  await browser.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
