#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bvh.mjs — BimCraft /lab with a model of several batches (ifc-model.js BATCH_TRIS) and picking trees from Workers (bvh-build.js):
 * batches capped with elements whole; the tree gives the same picks as every-triangle raycasting; hide, isolate, Show all, selection, colour,
 * section caps, removal while trees are building, the page build without Workers, and the carbon total of a big model.
 *   node tools/bimcraft-test/browser-bvh.mjs                                                            (VPS: SwiftShader, slow)
 *   tools/gpu-remote/run.sh --session bim-lag --lab --with public_html/assets/samples/lib-test-5e1d0bc1e5 -- tools/bimcraft-test/browser-bvh.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FILE = path.join(REPO, 'public_html/assets/samples/lib-test-5e1d0bc1e5/2-100-new.ifc');   // 3.1 M triangles, 100 elements
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch({ webgl: true });
const problems = [];
async function open(noWorker) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((off) => { window.showOpenFilePicker = undefined; if (off) window.ccBvhWorker = false; }, noWorker);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('         (' + r.status() + ' ' + r.url().split('?')[0] + ')'); });
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); if (m.type() === 'warning' && /bvh-build/.test(m.text())) problems.push(m.text()); });
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(3000);
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForFunction(() => document.querySelector('[data-canvas]')?.viewer?.batches.length > 0, null, { timeout: 400000, polling: 100 });
  return { ctx, page };
}
const trees = (page) => page.waitForFunction(() => { const v = document.querySelector('[data-canvas]').viewer; return v.meshes.every((m) => m.geometry.boundsTree || !m.geometry.index.count); }, null, { timeout: 300000, polling: 100 });
const PICKS = () => {
  const v = document.querySelector('[data-canvas]').viewer, r = v.canvas.getBoundingClientRect(), out = [];
  for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) { const h = v.hitAt(r.left + (r.width * i) / 12, r.top + (r.height * j) / 8); out.push(h ? h.id + '@' + h.point.map((x) => x.toFixed(3)).join(',') : '-'); }
  return out.join(' ');
};

try {
  const { ctx, page } = await open(false);
  console.log(await machine(page));
  ok(await page.evaluate(() => document.querySelector('[data-canvas]').viewer.hitsPending), 'right after the open the trees are pending: pointer looks wait');
  await trees(page);
  const s = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, where = new Map();
    let runsOk = true, sum = 0;
    v.batches.forEach((b, i) => {
      sum += b.indices.length / 3;
      let t = 0;
      for (let r = 0; r < b.elems.ids.length; r++) {
        runsOk = runsOk && b.elems.t0[r] === t && b.triIds[t] === b.elems.ids[r]; t += b.elems.tn[r];
        const k = b.storey + '|' + b.color.join() + '|' + b.elems.ids[r];
        where.set(k, (where.get(k) || new Set()).add(i));
      }
      runsOk = runsOk && t * 3 === b.indices.length;
    });
    return { n: v.batches.length, max: Math.max(...v.batches.map((b) => b.indices.length / 3)), sum, total: v.layers.get(0).model.triangles, split: [...where.values()].filter((x) => x.size > 1).length, runsOk,
      broken: v._bvhWorkers.broken, pending: v.hitsPending, elements: v.allKeys().size };
  });
  ok(s.n >= 6 && s.max <= 500000, `${s.n} batches, biggest ${s.max} triangles`);
  ok(s.sum === s.total && s.runsOk && s.elements === 100, `every triangle in a batch once (${s.sum}), runs contiguous, ${s.elements} elements`);
  ok(s.split === 0, 'no element is split between batches of one storey and color');
  ok(!s.broken && !s.pending, 'the trees came from Workers; nothing pending');
  const withTrees = await page.evaluate(PICKS);
  const plain = await page.evaluate(`(() => { const v = document.querySelector('[data-canvas]').viewer, T = Object.getPrototypeOf(Object.getPrototypeOf(v.meshes[0])), kept = v.meshes.map((m) => [m.geometry.boundsTree, m.raycast]);
    const base = v.meshes[0].constructor.prototype.raycast;
    v.meshes.forEach((m) => { m.geometry.boundsTree = null; m.raycast = base; });
    const out = (${PICKS})();
    v.meshes.forEach((m, i) => { m.geometry.boundsTree = kept[i][0]; m.raycast = kept[i][1]; });
    return out; })()`);
  const hits = withTrees.split(' ').filter((x) => x !== '-').length;
  ok(hits > 5 && withTrees === plain, `tree picks = every-triangle picks (${hits} of 77 rays hit)`);

  const h = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, key = v.batches[2].elems.ids[0], at = v.meshes.findIndex((m) => m.userData.batch === v.batches[2]);
    const full = v.meshes[at].geometry.boundsTree;
    v.vis.hide([key]); v.applyVisibility();
    const dropped = v.meshes.filter((m) => !m.geometry.boundsTree).length;
    window.__t = { key, at, full };
    return { dropped, shown: v.shownKeys().size };
  });
  ok(h.dropped === 1 && h.shown === 99, `Hide one element: 1 batch needs a new tree (${h.dropped}), 99 shown`);
  await trees(page);
  ok(await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.vis.showAll(); v.applyVisibility(); return v.meshes[window.__t.at].geometry.boundsTree === window.__t.full && v.shownKeys().size === 100; }), 'Show all: the first tree is back at once');
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.vis.isolate([window.__t.key], { ghost: true }); v.applyVisibility(); });
  await trees(page);
  ok(await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; const g = v.meshes.reduce((a, m) => a + m.geometry.groups.reduce((s, x) => s + (x.materialIndex === 1 ? x.count / 3 : 0), 0), 0); return g > 0 && v.shownKeys().size === 1; }), 'Isolate with see-through others: one solid, the rest faint, trees rebuilt');
  const iso = await page.evaluate(PICKS);
  const key = await page.evaluate(() => window.__t.key);
  ok(iso.split(' ').every((x) => x === '-' || x.startsWith(key + '@')), 'picking goes through the see-through ones');
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.vis.showAll(); v.applyVisibility(); });
  await trees(page);
  ok(await page.evaluate(PICKS) === withTrees, 'after Show all the picks are the first ones again');

  ok(await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, keys = [v.batches[0].elems.ids[0], v.batches.at(-1).elems.ids.at(-1)];
    v.select(keys);
    const want = v.batches.reduce((a, b) => a + [...b.elems.ids].reduce((s, id, r) => s + (keys.includes(id) ? b.elems.tn[r] : 0), 0), 0);
    const got = v.highlight.geometry.getAttribute('position').count / 3;
    v.select(null);
    return got === want && v.keyBounds(keys) !== null;
  }), 'selection across the first and last batch lights every triangle of both');
  ok(await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, k = v.batches.at(-1).elems.ids.at(-1);
    v.setColors(new Map([[k, '#ff0000']]));
    const m = v.meshes.at(-1), c = m.geometry.getAttribute('color'), all = v.meshes.every((x) => x.geometry.getAttribute('color'));
    const red = c.getX(c.count - 1) === 1 && c.getY(c.count - 1) === 0;
    v.setColors(null);
    return all && red && !m.geometry.getAttribute('color');
  }), 'Color by paints the listed element in its batch, and clears');
  const sec = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, rng = v.sectionRange('top');
    v.setSection({ axis: 'top', offset: (rng.min + rng.max) / 2, flip: false });
    const out = { stencil: v.caps.filter((o) => o.userData.capStencil).length, cap: v.caps.filter((o) => o.userData.capPlane).length, batches: v.batches.length };
    v.renderer.render(v.scene, v.camera);
    return out;
  });
  ok(sec.cap === 1 && sec.stencil > 0 && sec.stencil <= sec.batches, `section: one cut face, ${sec.stencil} stencil passes over ${sec.batches} batches`);
  const cut = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, r = v.canvas.getBoundingClientRect(); let bad = 0; for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) { const h = v.hitAt(r.left + (r.width * i) / 12, r.top + (r.height * j) / 8); if (h && !v.keeps({ x: h.point[0], y: h.point[1], z: h.point[2] })) bad++; } v.setSection(null); return bad; });
  ok(cut === 0, 'picking skips what the section cuts away');

  const carbon = await page.waitForFunction(() => { const c = window.ccTotals?.snapshot().find((t) => t.measure === 'carbon'); return c && c.value !== null ? c.text : null; }, null, { timeout: 120000, polling: 200 }).then((x) => x.jsonValue(), () => null);
  ok(!!carbon, 'the carbon total of the big model arrives: ' + carbon);

  const gone = await page.evaluate(async () => {
    const v = document.querySelector('[data-canvas]').viewer, L = v.layers.get(0), meshes = [...L.meshes];
    v.setModel(L.model, { keepCamera: true });   // a rebuild: new meshes, trees asked for
    await new Promise((r) => setTimeout(r, 30));
    const asked = v.meshes.filter((m) => m.userData.treeWant).length;
    v.removeModel(0);
    await new Promise((r) => setTimeout(r, 800));
    return { asked, queue: v._bvhWorkers.queue.length, busy: v._bvhWorkers.workers.filter((s) => s.job).length, old: meshes.some((m) => m.geometry.boundsTree), pending: v.hitsPending };
  });
  ok(gone.asked > 0 && gone.queue === 0 && gone.busy === 0 && !gone.old && !gone.pending, `removing the model stops its builds (${gone.asked} were asked)`);
  await ctx.close();

  const two = await open(true);
  await trees(two.page);
  ok(await two.page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; return v._bvhWorkers.broken && v._bvhWorkers.workers.length === 0; }), 'without Workers: the trees are built on the page');
  const onPage = await two.page.evaluate(PICKS);
  ok(onPage === withTrees, 'and give the same picks');
  await two.ctx.close();
} catch (e) { fail++; console.log('  FAIL ' + e.message); }
ok(!problems.length, 'no page errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
