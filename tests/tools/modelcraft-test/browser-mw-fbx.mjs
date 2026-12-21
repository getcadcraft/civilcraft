#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mw-fbx.mjs — ORS5.2 (0.13, lane mw-fbx): FBX export from the 3D apps, in the real /lab pages. For each app a person exports
 * with the app's own menu or button, the file is saved, and ModelCraft's own FBX reader opens it in the /lab/modelcraft page:
 *   model  ModelCraft: a model with push/pull faces, a painted face, a component placed three times, a group and two meshes is exported
 *          (File › Export › FBX), then the .fbx is opened again: same object names, triangle count, bounding box, base colours.
 *   part   PartCraft: a part (20 x 10 x 5 mm block) and an assembly (two placements of one part, one turned) → Export › FBX; opened in
 *          ModelCraft: millimetres and Y up come back as the right size in metres, Z up; the assembly keeps its names and placements.
 *   bim    BimCraft: the showcase house is opened and exported with the FBX button; opened in ModelCraft: element count, storeys, triangles.
 *   baked  MW.633: normal and occlusion maps baked from a bumpy mesh onto a flat quad show in the 3D view and in the fast render.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/modelcraft-test/browser-mw-fbx.mjs [--row model|part|bim|baked] [--shots dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ROW = flag('--row', null);
const want = (r) => !ROW || ROW.split(',').includes(r);
const SHOTS = flag('--shots', null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TMP = path.join(REPO, 'tmp/mw-fbx/browser');
fs.mkdirSync(TMP, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * (1 + Math.abs(b));

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', locale: 'en-US', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* private window */ } });
const problems = [];
const watch = (page, label) => {
  page.setDefaultTimeout(60000);
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebGL|GPU stall|GL_|429|Too Many/i.test(m.text())) problems.push(label + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(label + ' pageerror: ' + e.message));
};
const settle = (page, ms = 1500) => new Promise((r) => setTimeout(r, ms));   // the site answers 429 when hit too fast
const download = async (page, fn, name) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, name); await d.saveAs(f); return { file: f, bytes: fs.readFileSync(f), name: d.suggestedFilename() }; };
const header = (b) => ({ magic: b.subarray(0, 18).toString('latin1'), version: b.readUInt32LE(23) });

/** In the ModelCraft page: what the model shows (hidden left out), as numbers. `fromLast` = only the newest placement in the root. */
const STATS = `async ({ fromLast }) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const find = (re) => { const k = Object.keys(map).find((x) => re.test(x)); return map[k] || k; };
  const M = await import(find(/\\/modelcraft\\/dev\\/model\\.js$/));
  const model = window.modelcraft.model;
  const lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18], names = [], colours = new Set();
  let tris = 0;
  const take = (p, wm) => { const q = [wm[0] * p[0] + wm[4] * p[1] + wm[8] * p[2] + wm[12], wm[1] * p[0] + wm[5] * p[1] + wm[9] * p[2] + wm[13], wm[2] * p[0] + wm[6] * p[1] + wm[10] * p[2] + wm[14]]; for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i]); hi[i] = Math.max(hi[i], q[i]); } };
  const cb = (d, wm, path_, pc) => {
    let drew = false;
    if (d.mesh) {
      const Mm = d.mesh, T = Mm.triangulate();
      for (let t = 0; t < T.n; t++) { tris++; drew = true; const pt = Mm.facePaint(T.face[t]) || pc; if (pt) colours.add(pt.toLowerCase()); for (let c = 0; c < 3; c++) { const v = Mm.hV[T.tri[t * 3 + c]]; take([Mm.P[v * 3], Mm.P[v * 3 + 1], Mm.P[v * 3 + 2]], wm); } }
    } else {
      for (const f of d.faces.values()) {
        const tt = M.faceTris(d, f); if (!tt.length) continue;
        const pt = f.color || pc; if (pt) colours.add(pt.toLowerCase());
        for (const tri of tt) { tris++; drew = true; for (const v of tri) take(d.verts.get(v), wm); }
      }
    }
    if (drew) names.push(d.name || 'Model');
  };
  if (fromLast) { const e = [...model.root.insts.values()].pop(); const d = model.defs.get(e.def); model.walkShown(cb, d, e.m); }
  else model.walkShown(cb);
  return { tris, lo, hi, names: names.sort(), colours: [...colours].sort(), instances: model.root.insts.size };
}`;
const stats = (page, fromLast = false) => page.evaluate(`(${STATS})(${JSON.stringify({ fromLast })})`);

async function openModelCraft() {
  const page = await ctx.newPage();
  watch(page, 'modelcraft');
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  return page;
}
const statusText = (page, sel = '[data-status]') => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel);
const waitStatus = (page, re, sel = '[data-status]') => page.waitForFunction(([src, s]) => new RegExp(src).test(document.querySelector(s)?.textContent || ''), [re.source, sel], { timeout: 60000 });

try {
  // ------------------------------------------------------------------------------------------ ModelCraft
  if (want('model')) {
    console.log('== ORS5.2 ModelCraft: File > Export > FBX, then open the file again');
    const page = await openModelCraft();
    await page.evaluate(`(async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const find = (re) => { const k = Object.keys(map).find((x) => re.test(x)); return map[k] || k; };
      const M = await import(find(/\\/modelcraft\\/dev\\/model\\.js$/)), P = await import(find(/\\/modelcraft\\/dev\\/mesh\\/primitives\\.js$/));
      const m = window.modelcraft.model;
      m.units = 'mm';
      const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
      const RZ = (a) => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
      m.change('build', (x) => {
        M.addPolygon(x.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 3));
        M.pushPull(x.root, [...x.root.faces.keys()][0], 1.5);
        let top = null;
        for (const [fid, f] of x.root.faces) { const zs = f.loops[0].map((v) => x.root.verts.get(v)[2]); if (zs.every((z) => Math.abs(z - 1.5) < 1e-9)) top = fid; }
        x.root.faces.get(top).color = '#aa3300';
        const c = x.newDef('component', 'Slab');
        M.addPolygon(c, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 1));
        M.pushPull(c, [...c.faces.keys()][0], 0.5);
        x.place(x.root, c.id, T(5, 0, 0));
        x.place(x.root, c.id, mul(T(8, 0, 0), RZ(Math.PI / 6)));
        x.place(x.root, c.id, mul(T(-4, 0, 0), [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
        const g = x.newDef('group', 'Shelf');
        x.place(g, c.id, T(0, 0, 3));
        x.place(x.root, g.id, T(0, 10, 0));
        const a = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Cube');
        x.place(x.root, a.id, T(0, -5, 0));
        const b = x.newMeshDef(P.makePrimitive('cylinder', { r: 0.5, h: 2, segs: 24 }), 'Cyl');
        const iid = x.place(x.root, b.id, T(3, -5, 0)); x.root.insts.get(iid).color = '#2266cc';
      });
    })()`);
    const before = await stats(page);
    ok(before.tris > 100 && before.instances === 6, 'a model to export: ' + before.tris + ' triangles, 6 placements', JSON.stringify(before));
    await page.click('[data-export-menu] > summary');
    const hasItem = await page.$('[data-export="fbx"]');
    ok(!!hasItem && /FBX/.test(await hasItem.textContent()), 'File > Export lists "' + (hasItem ? (await hasItem.textContent()).trim() : '') + '"');
    const out = await download(page, () => page.click('[data-export="fbx"]'), 'modelcraft.fbx');
    const h = header(out.bytes);
    ok(/\.fbx$/.test(out.name) && h.magic === 'Kaydara FBX Binary' && h.version === 7400, 'the file is binary FBX 7400: ' + out.name + ', ' + out.bytes.length + ' bytes');
    await page.waitForTimeout(300);
    const msg = await statusText(page, '[data-msg]');
    ok(/Saved .*\.fbx/.test(msg) && /Y up/.test(msg) && /millimeters/.test(msg), 'the status line says what was written', msg);
    // 0.16 MW.1104: the menu's second entry writes the same model Z up; opened again it stands the same way up
    await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
    const hasZ = await page.$('[data-export="fbx-z"]');
    ok(!!hasZ && /Z up/.test(await hasZ.textContent()), 'File > Export also lists "' + (hasZ ? (await hasZ.textContent()).trim() : '') + '"');
    const outZ = await download(page, () => page.click('[data-export="fbx-z"]'), 'modelcraft-z.fbx');
    ok(/\.fbx$/.test(outZ.name) && header(outZ.bytes).magic === 'Kaydara FBX Binary' && Buffer.from(outZ.bytes).toString('latin1').includes('UpAxis'), 'the Z up file is binary FBX 7400: ' + outZ.name);
    await page.waitForTimeout(300);
    const msgZ = await statusText(page, '[data-msg]');
    ok(/Saved .*\.fbx/.test(msgZ) && /Z up\.$/.test(msgZ.trim()) && !/Y up/.test(msgZ), 'the status line ends "Z up."', msgZ);
    ok(outZ.bytes.length !== out.bytes.length || Buffer.compare(Buffer.from(outZ.bytes), Buffer.from(out.bytes)) !== 0, 'the Z up file differs from the Y up file');
    // into an empty model (a second open here would join the first one's group of the same name)
    const pageZ = await openModelCraft();
    await pageZ.setInputFiles('[data-file-import]', outZ.file);
    await pageZ.waitForFunction(() => window.modelcraft.model.root.insts.size >= 1, null, { timeout: 60000 });
    await pageZ.waitForTimeout(500);
    const afterZ = await stats(pageZ, true);
    await pageZ.close();
    ok(afterZ.tris === before.tris && before.lo.every((v, i) => near(v, afterZ.lo[i], 1e-6)) && before.hi.every((v, i) => near(v, afterZ.hi[i], 1e-6)), 'the Z up file opened again: same triangle count, same box, same way up', before.tris + ' vs ' + afterZ.tris + ' ' + JSON.stringify([before.lo, before.hi]) + ' vs ' + JSON.stringify([afterZ.lo, afterZ.hi]));
    // read it back through the app's own open
    await page.setInputFiles('[data-file-import]', out.file);
    await page.waitForFunction(() => window.modelcraft.model.root.insts.size >= 7, null, { timeout: 60000 });
    await page.waitForTimeout(500);
    const after = await stats(page, true);
    ok(after.tris === before.tris, 'opened again: same triangle count (' + after.tris + ')', before.tris + ' vs ' + after.tris);
    const sameBox = before.lo.every((v, i) => near(v, after.lo[i], 1e-6)) && before.hi.every((v, i) => near(v, after.hi[i], 1e-6));
    ok(sameBox, 'opened again: same bounding box', JSON.stringify([before.lo, before.hi]) + ' vs ' + JSON.stringify([after.lo, after.hi]));
    ok(['Cube', 'Cyl', 'Slab'].every((n) => after.names.includes(n)), 'opened again: the objects keep their names (' + [...new Set(after.names)].join(', ') + ')');
    const hexv = (s) => [1, 3, 5].map((o) => parseInt(s.slice(o, o + 2), 16));
    const within = (a, b) => hexv(a).every((v, i) => Math.abs(v - hexv(b)[i]) <= 6);
    ok(before.colours.every((c) => after.colours.some((d) => within(c, d))), 'opened again: the base colours come back (within 6/255)', before.colours + ' vs ' + after.colours);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'model.png') });
    // a person who exports twice gets the same bytes except the time stamp
    await page.close();
    await settle(page, 1200);
  }

  // ------------------------------------------------------------------------------------------ PartCraft
  if (want('part')) {
    console.log('== ORS5.2 PartCraft: Export > FBX, a part and an assembly');
    const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
    (await import(pathToFileURL(DEV + 'i18n.js').href)).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
    const S = await import(pathToFileURL(DEV + 'sketch.js').href), PA = await import(pathToFileURL(DEV + 'part.js').href), A = await import(pathToFileURL(DEV + 'assembly.js').href), V = await import(pathToFileURL(DEV + 'vec.js').href);
    const block = (name, w, d, h) => { const part = PA.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, d]); const s1 = PA.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); PA.addFeature(part, 'extrude', { sketch: s1.id, depth: h }); return part; };
    const partFile = path.join(TMP, 'bracket.partcraft.json');
    fs.writeFileSync(partFile, PA.toJSON(block('Bracket', 20, 10, 5)));
    const asm = A.newAssembly('Frame');
    const i1 = A.insertPart(asm, block('Bracket', 20, 10, 5), { place: V.translation([0, 0, 0]) });
    A.insertPart(asm, block('Plate', 100, 50, 2), { place: V.translation([0, 0, -10]) });
    A.insertPart(asm, block('Bracket', 20, 10, 5), { pid: i1.part, place: V.translation([50, 0, 0]) });
    const asmFile = path.join(TMP, 'frame.partcraft-asm.json');
    fs.writeFileSync(asmFile, A.toJSON(asm));
    const page = await ctx.newPage();
    watch(page, 'partcraft');
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await page.evaluate(() => window.partcraft.built());
    await page.evaluate(([t, n]) => window.partcraft.openText(t, n), [fs.readFileSync(partFile, 'utf8'), 'bracket.partcraft.json']);
    await page.evaluate(() => window.partcraft.built());
    await page.waitForTimeout(800);
    // the part's own mesh box (mm, Y up) → ModelCraft's metres, Z up: (x, y, z) → (x, -z, y) / 1000
    const meshBox = await page.evaluate(() => { const P = window.partcraft.regen.mesh.positions; const lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18]; for (let i = 0; i < P.length; i += 3) { const q = [P[i], -P[i + 2], P[i + 1]]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k] / 1000); hi[k] = Math.max(hi[k], q[k] / 1000); } } return { lo, hi }; });
    await page.click('[data-export-menu] > summary');
    const item = await page.$('[data-cmd="export-fbx"]');
    ok(!!item && /FBX/.test(await item.textContent()), 'the Export menu lists "' + (item ? (await item.textContent()).trim() : '') + '"');
    const out = await download(page, () => page.click('[data-cmd="export-fbx"]'), 'partcraft-part.fbx');
    ok(header(out.bytes).magic === 'Kaydara FBX Binary' && header(out.bytes).version === 7400 && /\.fbx$/.test(out.name), 'the part is binary FBX 7400: ' + out.name + ', ' + out.bytes.length + ' bytes');
    await page.waitForTimeout(300);
    const pmsg = await statusText(page);
    ok(/Exported .*\.fbx/.test(pmsg) && /millimeters/.test(pmsg) && /12 triangles/.test(pmsg), 'the status line says what was written', pmsg);
    // the assembly
    await page.evaluate(([t, n]) => window.partcraft.openText(t, n), [fs.readFileSync(asmFile, 'utf8'), 'frame.partcraft-asm.json']);
    await page.waitForFunction(() => window.partcraft.mode === 'assembly', null, { timeout: 30000 });
    await page.waitForFunction(() => window.partcraft.asmBuilds && window.partcraft.asm?.instances?.every((i) => window.partcraft.asmBuilds.get(i.part)?.mesh), null, { timeout: 60000 }).catch(() => {});
    await page.evaluate(() => window.partcraft.asmBuilt?.());
    await page.waitForTimeout(1500);
    await page.click('[data-export-menu] > summary');
    const asmOut = await download(page, () => page.click('[data-cmd="export-fbx"]'), 'partcraft-asm.fbx');
    ok(header(asmOut.bytes).magic === 'Kaydara FBX Binary', 'the assembly is binary FBX: ' + asmOut.name + ', ' + asmOut.bytes.length + ' bytes');
    await page.waitForTimeout(300);
    const amsg = await statusText(page);
    ok(/Exported .*\.fbx: 2 parts, 3 placements/.test(amsg), 'the status line counts parts and placements', amsg);
    await page.close();
    await settle(page, 1200);
    // open both in ModelCraft
    const mc = await openModelCraft();
    await mc.setInputFiles('[data-file-import]', out.file);
    await mc.waitForFunction(() => window.modelcraft.model.root.insts.size >= 8, null, { timeout: 60000 });
    await mc.waitForTimeout(500);
    const ps = await stats(mc, true);
    // PartCraft (x, y, z) mm, Y up → ModelCraft (x, -z, y) metres, Z up: the box must be the part's own mesh box, 20 x 10 x 5 mm
    const dims = ps.hi.map((v, i) => v - ps.lo[i]).sort((x, y) => x - y);
    ok(ps.tris === 12 && ps.lo.every((v, i) => near(v, meshBox.lo[i], 1e-9)) && ps.hi.every((v, i) => near(v, meshBox.hi[i], 1e-9)), 'the part opens at the mesh\'s own place in metres, Z up (box ' + JSON.stringify([ps.lo, ps.hi]) + ')');
    ok(near(dims[0], 0.005, 1e-9) && near(dims[1], 0.01, 1e-9) && near(dims[2], 0.02, 1e-9), 'and is 5 x 10 x 20 mm in size');
    await mc.setInputFiles('[data-file-import]', asmOut.file);
    await mc.waitForFunction(() => window.modelcraft.model.root.insts.size >= 2, null, { timeout: 60000 });
    await mc.waitForTimeout(500);
    const as = await stats(mc, true);
    ok(as.tris === 36 && as.names.filter((n) => /Bracket|Plate/.test(n)).length === 3, 'the assembly opens with its placements named (' + as.names.join(', ') + '), ' + as.tris + ' triangles', JSON.stringify(as));
    ok(as.hi[0] > 0.06 && as.lo[0] >= -1e-9, 'the second bracket sits 50 mm along x and the plate 100 mm wide: box x 0 to ' + as.hi[0].toFixed(4) + ' m');
    await mc.close();
    await settle(page, 1200);
  }

  // ------------------------------------------------------------------------------------------ BimCraft
  if (want('bim')) {
    console.log('== ORS5.2 BimCraft: the FBX button on the showcase house');
    const IFC = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
    const page = await ctx.newPage();
    watch(page, 'bimcraft');
    await page.goto(BASE + '/lab/bimcraft?space=model', { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', IFC);
    await waitStatus(page, /^Opened /);
    await page.waitForTimeout(2500);
    const btn = await page.$('[data-fbx-export]');
    ok(!!btn && /FBX/.test(await btn.textContent()), 'the 3D tools list an "FBX" button');
    const visible = btn ? await btn.isVisible() : false;
    const out = await download(page, () => (visible ? page.click('[data-fbx-export]') : page.evaluate(() => document.querySelector('[data-fbx-export]').click())), 'bimcraft-house.fbx');
    if (!visible) console.log('  note: the button was not in view in the default tab; clicked through its element');
    ok(header(out.bytes).magic === 'Kaydara FBX Binary' && header(out.bytes).version === 7400 && /\.fbx$/.test(out.name), 'binary FBX 7400: ' + out.name + ', ' + (out.bytes.length / 1e6).toFixed(1) + ' MB');
    await page.waitForTimeout(500);
    const last = await page.evaluate(() => window.bimcraftFbx.last);
    const msg = await statusText(page);
    ok(last && last.report.elements > 50 && /Saved .*\.fbx: \d+ elements in \d+ storeys/.test(msg), 'the status line: ' + msg);
    await page.close();
    await settle(page, 1200);
    const mc = await openModelCraft();
    await mc.setInputFiles('[data-file-import]', out.file);
    await mc.waitForFunction(() => window.modelcraft.model.root.insts.size >= 8, null, { timeout: 120000 });
    await mc.waitForTimeout(800);
    const bs = await stats(mc, true);
    ok(bs.tris === last.report.triangles, 'opened in ModelCraft: ' + bs.tris + ' triangles = the exporter\'s ' + last.report.triangles);
    ok(bs.names.length >= last.report.elements * 0.9, 'opened in ModelCraft: ' + bs.names.length + ' named objects (' + last.report.elements + ' elements written)');
    await mc.close();
  }

  // ------------------------------------------------------------------------------------------ MW.633 baked maps
  if (want('baked')) {
    console.log('== MW.633: baked normal and occlusion maps in the 3D view and the fast render');
    const page = await openModelCraft();
    const IMPORTS = `const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const find = (re) => import(Object.entries(map).find(([k]) => re.test(k))[1]);`;
    const low = await page.evaluate(`(async () => {
      ${IMPORTS}
      const { Mesh } = await find(/\\/modelcraft\\/dev\\/mesh\\.js$/), B = await find(/\\/modelcraft\\/dev\\/mesh\\/bake-maps\\.js$/);
      const mc = window.modelcraft, m = mc.model;
      const hi = new Mesh(), n = 60;
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = i / n * 4, y = j / n * 4; hi.addVertex(x, y, 0.14 * Math.sin(x * Math.PI * 2) * Math.cos(y * Math.PI * 2)); }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hi.addFace([j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i]);
      const lo = new Mesh(), vs = [lo.addVertex(0, 0, 0), lo.addVertex(4, 0, 0), lo.addVertex(4, 4, 0), lo.addVertex(0, 4, 0)];
      const f = lo.addFace(vs); lo.addAttr('uv', 'corner', 2);
      const a = lo.attrArray('uv'), uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
      lo.faceCorners(f, []).forEach((h, i) => { a[h * 2] = uv[i][0]; a[h * 2 + 1] = uv[i][1]; });
      const r = await B.bakeMaps(lo, hi, { size: 512, rays: 16, maps: { normal: true, ao: true, color: false } });
      const png = async (rgba) => { const c = document.createElement('canvas'); c.width = c.height = r.size; const g = c.getContext('2d'), im = g.createImageData(r.size, r.size); im.data.set(rgba); g.putImageData(im, 0, 0); return c.toDataURL('image/png').split(',')[1]; };
      const nd = await png(r.normal), od = await png(r.ao);
      return m.change('low', (mm) => {
        const d = mm.newMeshDef(lo, 'Low');
        mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        d.maps = { normal: mm.addImage({ name: 'Low normal', mime: 'image/png', data: nd }), occlusion: mm.addImage({ name: 'Low occlusion', mime: 'image/png', data: od }) };
        return { def: d.id, maps: { ...d.maps } };
      });
    })()`);
    const setMaps = async (maps) => { await page.evaluate(([id, mp]) => { const mc = window.modelcraft; mc.model.meshEdit(id, 'maps', (me, d) => { d.maps = mp; }); mc.host.changed(); mc.view.invalidate(); }, [low.def, maps]); await page.waitForTimeout(900); };
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.fit(mc.model.bbox(), [-0.3, -0.5, 1]); mc.host.changed(); mc.view.invalidate(); });
    await page.waitForTimeout(1500);
    /** Luminance statistics of the middle of a picture (base64 PNG): mean and standard deviation. */
    const lum = (b64) => page.evaluate(async (d) => { const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob()), c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const w = Math.round(bmp.width * 0.16), h = Math.round(bmp.height * 0.16), px = g.getImageData((bmp.width - w) >> 1, (bmp.height - h) >> 1, w, h).data; let s = 0, q = 0, n = 0; for (let i = 0; i < px.length; i += 4) { const v = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; s += v; q += v * v; n++; } return { mean: s / n, sd: Math.sqrt(Math.max(0, q / n - (s / n) ** 2)) }; }, b64);
    const box = await page.evaluate(() => { const r = window.modelcraft.view.renderer.domElement.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    await page.click('[data-hint-close]', { timeout: 3000 }).catch(() => {});   // the start card lies over the drawing
    const viewShot = async (name) => { const b = await page.screenshot({ clip: box }); if (SHOTS) fs.writeFileSync(path.join(SHOTS, name), b); return lum(b.toString('base64')); };
    const vOn = await viewShot('view-maps.png');
    await setMaps(null);
    const vOff = await viewShot('view-plain.png');
    await setMaps(low.maps);
    ok(vOn.sd > vOff.sd * 2 + 4, '3D view: the flat quad shows the baked detail', JSON.stringify({ on: vOn, off: vOff }));
    const render = async (name) => {
      await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
      await page.click('[data-export="render"]');
      await page.waitForSelector('[data-render-dialog][open]');
      await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-quality]', 'draft');
      const prev = await page.evaluate(() => document.querySelector('[data-render-image]')?.src || '');
      await page.click('[data-render-go]');
      await page.waitForFunction((p) => { const i = document.querySelector('[data-render-image]'); return i && i.src && i.src !== p && /^(Done|Stopped)/.test(document.querySelector('[data-render-status]')?.textContent || ''); }, prev, { timeout: 240000 });
      const d = await page.evaluate(async () => { const b = await (await fetch(document.querySelector('[data-render-image]').src)).blob(); return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(b); }); });
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, name), Buffer.from(d, 'base64'));
      const st = await lum(d);
      await page.evaluate(() => document.querySelector('[data-render-dialog]')?.close?.());
      await page.waitForTimeout(300);
      return st;
    };
    const rOn = await render('render-maps.png');
    await setMaps(null);
    const rOff = await render('render-plain.png');
    await setMaps({ occlusion: low.maps.occlusion });
    const rAo = await render('render-ao.png');
    ok(rOn.sd > rOff.sd * 2 + 4, 'Fast render: the flat quad shows the baked detail', JSON.stringify({ on: rOn, off: rOff }));
    ok(rAo.mean < rOff.mean - 0.3 && rAo.mean > rOff.mean * 0.6, 'Fast render: the occlusion map alone darkens a little (the light from all round, not the sun)', JSON.stringify({ ao: rAo, off: rOff }));
    // FBX: the flat quad wears a color picture too; File > Export > FBX gives a .zip with the .fbx and the three pictures
    await setMaps(low.maps);
    await page.evaluate(`(async (id) => {
      ${IMPORTS}
      const M = await find(/\\/modelcraft\\/dev\\/model\\.js$/), mc = window.modelcraft;
      const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d'); g.fillStyle = '#2c6fbb'; g.fillRect(0, 0, 8, 8);
      const data = c.toDataURL('image/png').split(',')[1];
      mc.model.meshEdit(id, 'color', (m) => { const img = mc.model.addImage({ name: 'Low color', mime: 'image/png', data, avg: '#2c6fbb' }); const pi = m.paintIndex(M.imagePaint(img, [1, 0, 0, 0], [0, 1, 0, 0], '#2c6fbb')); for (let f = 0; f < m.nf; f++) m.setFaceMat(f, pi); });
      mc.host.changed();
    })(${JSON.stringify(low.def)})`);
    await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
    const zipped = await download(page, () => page.click('[data-export="fbx"]'), 'baked.zip');
    const entries = {};
    for (let i = 0; i + 30 < zipped.bytes.length && zipped.bytes.readUInt32LE(i) === 0x04034b50;) {
      const method = zipped.bytes.readUInt16LE(i + 8), size = zipped.bytes.readUInt32LE(i + 18), nl = zipped.bytes.readUInt16LE(i + 26), xl = zipped.bytes.readUInt16LE(i + 28), at = i + 30 + nl + xl;
      const data = zipped.bytes.subarray(at, at + size);
      entries[zipped.bytes.subarray(i + 30, i + 30 + nl).toString()] = method === 8 ? zlib.inflateRawSync(data) : data;
      i = at + size;
    }
    const names = Object.keys(entries), fbxName = names.find((x) => x.endsWith('.fbx'));
    ok(/\.zip$/.test(zipped.name) && !!fbxName && ['Low color.png', 'Low normal.png', 'Low occlusion.png'].every((x) => names.includes(x)), 'FBX export of a baked mesh: a .zip with the .fbx and the three pictures', zipped.name + ': ' + names.join(', '));
    await page.waitForTimeout(300);
    const msg = await statusText(page, '[data-msg]');
    ok(/3 pictures/.test(msg), 'the status line names the pictures', msg);
    const fbxFile = path.join(TMP, 'baked.fbx');
    fs.writeFileSync(fbxFile, entries[fbxName] || Buffer.alloc(0));
    const had = await page.evaluate(() => window.modelcraft.model.defs.size);
    await page.setInputFiles('[data-file-import]', fbxFile);
    await page.waitForFunction((n) => window.modelcraft.model.defs.size > n, had, { timeout: 60000 });
    await page.waitForTimeout(1200);
    const back = await page.evaluate((id) => { const m = window.modelcraft.model, d = [...m.defs.values()].filter((x) => x.mesh && x.id !== id && x.maps).pop(); if (!d) return null; const nm = (k) => m.images.get(d.maps[k])?.name; const p = d.mesh.facePaint(0) || ''; return { normal: nm('normal'), occlusion: nm('occlusion'), color: m.images.get(p.slice(4).split('|')[0])?.name }; }, low.def);
    ok(back && /normal/.test(back.normal) && /occlusion/.test(back.occlusion) && /color/.test(back.color), 'the .fbx opened again: normal and occlusion maps on the mesh, the color picture as its paint', JSON.stringify(back));
    await page.close();
    await settle(page, 1200);
  }
} catch (err) {
  fail++;
  console.log('  FAIL run: ' + (err.stack || err.message));
} finally {
  await browser.close();
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
