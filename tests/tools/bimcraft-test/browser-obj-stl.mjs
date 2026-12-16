#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.668 OBJ and STL export in the lab: tools/gpu-remote/run.sh --session mw668 --lab -- tools/bimcraft-test/browser-obj-stl.mjs
 *  Sample house: OBJ (zip), reopened in ModelCraft; STL at 1:200, reopened in ModelCraft; a selection only; the review's counts. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mw668'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d !== '' ? ' (' + d + ')' : '')); };
const info = (m) => console.log('  info ' + m);

/** Entries of a stored zip. */
function unzip(b) {
  const out = {}; let o = 0;
  while (o + 30 <= b.length && b.readUInt32LE(o) === 0x04034b50) {
    const n = b.readUInt32LE(o + 18), nl = b.readUInt16LE(o + 26), el = b.readUInt16LE(o + 28);
    out[b.toString('utf8', o + 30, o + 30 + nl)] = b.subarray(o + 30 + nl + el, o + 30 + nl + el + n);
    o += 30 + nl + el + n;
  }
  return out;
}
function readStl(b) {
  const n = b.readUInt32LE(80), lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30], edges = new Map();
  let vol = 0;
  for (let t = 0; t < n; t++) {
    const p = [0, 1, 2].map((v) => [0, 1, 2].map((k) => b.readFloatLE(84 + t * 50 + 12 + v * 12 + k * 4)));
    for (const v of p) v.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); });
    const [a, c, d] = p;
    vol += (a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0])) / 6;
    for (let k = 0; k < 3; k++) { const u = p[k].join(), w = p[(k + 1) % 3].join(); const key = u < w ? u + '|' + w : w + '|' + u; edges.set(key, (edges.get(key) || 0) + (u < w ? 1 : -1)); }
  }
  return { n, size: hi.map((v, k) => v - lo[k]), open: [...edges.values()].filter((v) => v !== 0).length, edges: edges.size, vol, exact: b.length === 84 + n * 50 };
}

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const problems = [];
const watch = (page, tag) => { page.on('console', (m) => { if (m.type() === 'error') problems.push(tag + ' console: ' + m.text() + ' ' + (m.location().url || '')); }); page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message)); };
try {
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage(); watch(page, 'bim');
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle', timeout: 120000 });
  info(await machine(page));
  const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  await click('[data-sample-open]');
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 });
  info(await status());
  const count = async (k) => Number((await page.textContent(`[data-xrev-count="${k}"]`)).replace(/[^\d]/g, ''));
  const run = async (kind, set, name) => {
    await click(`[data-${kind}-export]`);
    await page.waitForSelector('[data-mesh-dialog][open]', { timeout: 60000 });
    for (const [k, v] of Object.entries(set)) { if (k === 'scale') await page.fill('[data-mesh-scale]', v); else await page.selectOption(`[data-mesh-${k}]`, v); }
    await page.screenshot({ path: path.join(OUT, name + '-dialog.png') });
    await page.click('[data-mesh-go]');
    await page.waitForSelector('[data-xrev-sha]', { timeout: 120000 });
    const r = { objects: await count('objects'), triangles: await count('triangles'), cats: await page.textContent('[data-xrev-cats]'), left: await page.textContent('[data-xrev-leftlist]') };
    await page.screenshot({ path: path.join(OUT, name + '-review.png') });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-xrev-download]')]);
    const file = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(file);
    r.name = dl.suggestedFilename(); r.buf = fs.readFileSync(file); r.status = await status();
    return r;
  };

  // 1: OBJ
  const o = await run('obj', { scope: 'view' }, '1-obj');
  const files = unzip(o.buf), names = Object.keys(files);
  ok(names.length === 2 && names.some((n) => n.endsWith('.obj')) && names.some((n) => n.endsWith('.mtl')), 'OBJ: a zip with .obj and .mtl', o.name + ': ' + names.join(', '));
  const objName = names.find((n) => n.endsWith('.obj')), mtlName = names.find((n) => n.endsWith('.mtl'));
  const obj = files[objName].toString('utf8'), mtl = files[mtlName].toString('utf8');
  const groups = obj.split('\n').filter((l) => l.startsWith('g ')).map((l) => l.slice(2));
  const tris = obj.split('\n').filter((l) => l.startsWith('f ')).length;
  ok(groups.length === o.objects && tris === o.triangles && new Set(groups).size === groups.length, 'OBJ: one group per element, counts as reviewed', `${groups.length} groups, ${tris} faces`);
  ok(['Wall', 'Slab', 'Door'].every((k) => groups.some((g) => g.startsWith(k + '_'))), 'OBJ: walls, slabs, doors are groups', groups.slice(0, 40).join(' '));
  const kd = [...mtl.matchAll(/^Kd (.*)$/gm)].map((m) => m[1]);
  ok(kd.length >= 2 && new Set(kd).size >= 2, 'OBJ: the MTL carries colours', kd.length + ' materials');
  info(o.status); info('cats: ' + o.cats); info('left: ' + o.left);

  // 2: STL 1:200
  const s = await run('stl', { scope: 'view', scale: '1:200' }, '2-stl');
  const S = readStl(s.buf);
  ok(S.exact && S.n === s.triangles, 'STL: binary, exact length, triangle count as reviewed', S.n + ' triangles, ' + s.name);
  ok(S.size[2] > 20 && S.size[2] < 100, 'STL: height in mm at 1:200 (ground included)', S.size.map((v) => v.toFixed(2)).join(' × '));
  ok(S.open === 0, 'STL: closed (no edge without its other side)', `${S.open} open of ${S.edges} edges`);
  ok(S.vol > 0, 'STL: faces point out (positive volume)', S.vol.toFixed(1) + ' mm³');
  info(s.status);

  // the building alone: hide what is over 40 m across (the site terrain), then export again
  const ground = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, box = new Map();
    for (const L of v.layers.values()) for (const m of L.meshes) { const b = m.userData.batch; if (!b) continue; const E = b.elems, P = m.geometry.getAttribute('position').array;
      for (let k = 0; k < E.ids.length; k++) { let r = box.get(E.ids[k]); if (!r) box.set(E.ids[k], (r = [1e30, -1e30, 1e30, -1e30])); for (let i = E.v0[k]; i < E.v0[k] + E.vn[k]; i++) { r[0] = Math.min(r[0], P[i * 3]); r[1] = Math.max(r[1], P[i * 3]); r[2] = Math.min(r[2], P[i * 3 + 2]); r[3] = Math.max(r[3], P[i * 3 + 2]); } } }
    const keys = [...box].filter(([, r]) => Math.max(r[1] - r[0], r[3] - r[2]) > 40).map(([k]) => k); v.vis.hide(keys); v.applyVisibility(); return keys.length; });
  const h = await run('stl', { scope: 'view', scale: '200' }, '2b-stl-building');
  const H = readStl(h.buf);
  ok(ground >= 1 && H.size[0] > 30 && H.size[0] < 150 && H.size[1] > 30 && H.size[1] < 150, 'STL: the building alone is house-sized at 1:200 (mm)', ground + ' hidden; ' + H.size.map((v) => v.toFixed(2)).join(' × '));
  ok(H.open === 0 && H.vol > 0, 'STL: building alone closed', H.open + ' open');
  ok(/hidden/.test(h.left), 'STL: the review says what is hidden', h.left.slice(0, 100));

  // 3: selection only
  const picked = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; const ids = []; for (const L of v.layers.values()) for (const m of L.meshes) if (m.userData.batch) ids.push(...m.userData.batch.elems.ids); const k = [...new Set(ids)].slice(0, 2); v.select(k); return { keys: k, n: v.selection.size }; });
  const sel = await run('obj', { scope: 'selection' }, '3-selection');
  const selFiles = unzip(sel.buf), selObj = selFiles[Object.keys(selFiles).find((n) => n.endsWith('.obj'))].toString('utf8');
  const selGroups = selObj.split('\n').filter((l) => l.startsWith('g ')).map((l) => l.slice(2));
  ok(picked.n === 2 && selGroups.length === 2 && sel.objects === 2, 'Selection: only the two picked elements written; review shows 2 objects', selGroups.join(' '));
  ok(/not selected/.test(sel.left), 'Selection: the review names what was not picked', sel.left.slice(0, 160));

  // a bad scale is refused in the dialog
  await click('[data-stl-export]'); await page.waitForSelector('[data-mesh-dialog][open]');
  await page.fill('[data-mesh-scale]', 'abc'); await page.click('[data-mesh-go]');
  ok(await page.isVisible('[data-mesh-dialog] [role="alert"]'), 'STL: a scale that is not a number is refused in the dialog');
  await page.keyboard.press('Escape');

  // 4: ModelCraft reopens them
  const mc = await ctx.newPage(); watch(mc, 'model');
  await mc.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle', timeout: 120000 });
  await mc.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  const dt = await mc.evaluateHandle(({ a, b }) => { const d = new DataTransfer(); d.items.add(new File([a[1]], a[0])); d.items.add(new File([b[1]], b[0])); return d; }, { a: [objName, obj], b: [mtlName, mtl] });
  const target = 'canvas';
  for (const type of ['dragenter', 'dragover', 'drop']) await mc.dispatchEvent(target, type, { dataTransfer: dt });
  const read = () => mc.evaluate(() => {
    const M = window.modelcraft.model, defs = [];
    for (const d of M.defs.values()) if (d.mesh) { const paints = new Set(); for (let f = 0; f < d.mesh.nf; f++) { const p = d.mesh.facePaint(f); if (p) paints.add(p); } defs.push({ name: d.name, paints: [...paints] }); }
    return defs;
  });
  await mc.waitForFunction((n) => [...window.modelcraft.model.defs.values()].filter((d) => d.mesh).length >= n, groups.length, { timeout: 90000 }).catch(() => {});
  const defs = await read();
  const paints = new Set(defs.flatMap((d) => d.paints));
  ok(defs.length === groups.length && ['Wall', 'Slab', 'Door'].every((k) => defs.some((d) => d.name.startsWith(k + '_'))), 'ModelCraft: the OBJ reopens with walls, slabs and doors as separate groups', defs.length + ' groups');
  ok(paints.size >= 2 && defs.every((d) => d.paints.length), 'ModelCraft: colours kept', [...paints].join(' '));
  await mc.waitForTimeout(5000);
  const tree = await mc.evaluate(() => { const M = window.modelcraft.model; let meshes = 0, faces = 0; M.walk((d) => { if (d.mesh) { meshes++; faces += d.mesh.nf; } }); return { meshes, faces, said: document.querySelector('[data-status]')?.textContent || '' }; });
  ok(tree.meshes === groups.length && tree.faces === tris, 'ModelCraft: every group is placed in the model', JSON.stringify(tree));
  const extents = mc.getByRole('button', { name: 'Extents', exact: true });
  if (await extents.isEnabled().catch(() => false)) await extents.click(); else info('Extents button disabled');
  await mc.waitForTimeout(1500);
  await mc.screenshot({ path: path.join(OUT, '4-modelcraft-obj.png') });
  // the STL, into a fresh ModelCraft page
  const mc2 = await ctx.newPage(); watch(mc2, 'model-stl');
  await mc2.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle', timeout: 120000 });
  await mc2.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  const before = await mc2.evaluate(() => [...window.modelcraft.model.defs.values()].filter((d) => d.mesh).length);
  await mc2.setInputFiles('[data-file-import]', { name: s.name.replace(/:/g, '-'), mimeType: 'model/stl', buffer: s.buf });
  await mc2.waitForTimeout(6000);
  await mc2.screenshot({ path: path.join(OUT, '5-modelcraft-stl.png') });
  const st = await mc2.evaluate(() => {
    const M = window.modelcraft.model; let faces = 0; const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
    for (const d of M.defs.values()) if (d.mesh) { faces += d.mesh.nf; const P = d.mesh.cols[0].a; for (let i = 0; i < d.mesh.nv * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); } }
    return { faces, size: hi.map((v, k) => v - lo[k]), dialog: document.querySelector('dialog[open]')?.textContent?.slice(0, 200) || '', said: document.querySelector('[data-status]')?.textContent || '' };
  });
  info('ModelCraft STL: ' + before + ' meshes before; ' + JSON.stringify(st));
  ok(st.faces >= s.triangles - 20 && st.size.every((v) => Number.isFinite(v) && v > 0), 'ModelCraft: the STL imports', st.faces + ' faces, ' + st.size.map((v) => v.toFixed(2)).join(' × '));
  const limited = problems.filter((p) => /status of 429 .*\/api\/(library|account)\//.test(p));
  if (limited.length) info(limited.length + ' account-library requests answered 429 (rate limit on the test account)');
  problems.splice(0, problems.length, ...problems.filter((p) => !limited.includes(p)));
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 6).join(' || '));
} catch (e) {
  fail++; console.log('  FAIL run stopped: ' + e.message);
} finally {
  await browser.close();
}
console.log(`\nobj-stl: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
