#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-decimate-mw812.mjs: ModelCraft MW.812, Decimate to a triangle count, in the lab: a 20,184 triangle hollow box asked for 2,000
 * in the panel, a thin hollow ball that cannot go to 4, Apply / Undo / Redo, save and reopen, a file from before with a share. On the GPU
 * workstation:
 *   tools/gpu-remote/run.sh --session mw812 --lab -- tools/modelcraft-test/browser-decimate-mw812.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw812');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) pass++; else fail++; console.log((c ? '  ok    ' : '  FAIL  ') + what + (detail ? ' (' + detail + ')' : '')); };

const objText = (P, F) => Buffer.from([...P.map((p) => 'v ' + p.map((x) => x.toFixed(9)).join(' ')), ...F.map((f) => 'f ' + f.map((v) => v + 1).join(' '))].join('\n') + '\n');
function hollowBox(w = 0.001, n = 29) {
  const P = [], F = [], key = new Map();
  for (const [lo, hi, inward] of [[[0, 0, 0], [0.1, 0.1, 0.06], false], [[w, w, w], [0.1 - w, 0.1 - w, 0.06 - w], true]]) {
    for (let a = 0; a < 3; a++) for (const side of [0, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([s, t]) => { const p = [0, 0, 0]; p[a] = side ? hi[a] : lo[a]; p[u] = lo[u] + (hi[u] - lo[u]) * s / n; p[v] = lo[v] + (hi[v] - lo[v]) * t / n; const k = p.map((x) => x.toFixed(9)).join(); if (!key.has(k)) { key.set(k, P.length); P.push(p); } return key.get(k); });
      if ((side === 0) !== inward) q.reverse();
      F.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
    }
  }
  return objText(P, F);
}
function hollowBall(div = 4, w = 0.0005, R = 0.05) {
  const t = (1 + Math.sqrt(5)) / 2;
  const P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((x) => x / l); });
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < div; d++) {
    const mid = new Map(), G = [];
    const m = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (!mid.has(k)) { const q = P[a].map((x, i) => (x + P[b][i]) / 2), l = Math.hypot(...q); P.push(q.map((x) => x / l)); mid.set(k, P.length - 1); } return mid.get(k); };
    for (const [a, b, c] of F) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); G.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    F = G;
  }
  const n = P.length;
  return objText([...P.map((p) => p.map((x) => x * R)), ...P.map((p) => p.map((x) => x * (R - w)))], [...F, ...F.map(([a, b, c]) => [a + n, c + n, b + n])]);
}

const browser = await launch({ webgl: true });
const errs = [];
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (/error|warn/.test(m.type()) && !/favicon|Failed to load resource|GL Driver|Service Worker registration|powerPreference|429|No available adapters/.test(m.text())) errs.push(m.text()); });
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.view && window.modelcraft.host, null, { timeout: 90000 });
  return { ctx, page };
}
const mesh = () => { const m = window.modelcraft.model, i = [...m.root.insts.values()].find((x) => m.def(x.def).mesh); return { m, i, d: i && m.def(i.def) }; };
// an import puts the mesh in a group: it is placed at the top level in its stead, where it lies
const hoist = () => {
  const m = window.modelcraft.model, mul = (a, b) => Array.from({ length: 16 }, (_, k) => [0, 1, 2, 3].reduce((s, j) => s + a[j * 4 + (k % 4)] * b[Math.floor(k / 4) * 4 + j], 0));
  let found = null;
  const walk = (def, M, depth) => { for (const i of def.insts.values()) { const d = m.def(i.def), W = mul(M, i.m); if (d.mesh) found ||= { id: d.id, W, depth }; else walk(d, W, depth + 1); } };
  walk(m.root, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 0);
  if (!found) return false;
  if (found.depth) m.change('hoist', (x) => { x.root.insts.clear(); x.place(x.root, found.id, found.W); });
  return true;
};
/** After select(): if the info panel did not follow the selection set through the host, click the mesh in the view as a person does. */
const pick = async (page, sel) => {
  if (await page.waitForSelector(sel, { timeout: 6000 }).then(() => true, () => false)) return;
  await page.click('button:has-text("No thanks")', { timeout: 1500 }).catch(() => {});
  await page.mouse.click(776, 548);
  await page.waitForTimeout(800);
};
const select = async (page) => {
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.mesh) && !window.modelcraft.view.building, null, { timeout: 120000 });
  await page.evaluate(hoist);
  await page.evaluate(`(() => { const { i } = (${mesh})(); window.modelcraft.host.setSel([{ t: 'i', id: i.id }]); window.modelcraft.host.changed(); })()`);
};
/** Triangles shown, open edges and triangles meeting away from what they share (checked with the app's own pair test). */
const faults = (page) => page.evaluate(`(async () => {
  const url = '/assets/apps/modelcraft/dev/mesh/decimate-guard.js';
  const { conflict } = await import(url);
  const { BoxTree } = await import(url.replace('mesh/decimate-guard.js', 'bvh.js'));
  const { d } = (${mesh})(), m = d.shown, T = m.triangulate({ hidden: true }), P = m.P, tv = [...T.tri].slice(0, T.n * 3).map((h) => m.hV[h]), E = new Map();
  const boxes = new Float64Array(T.n * 6);
  for (let t = 0; t < T.n; t++) for (let k = 0; k < 3; k++) {
    const x = [0, 1, 2].map((i) => P[tv[t * 3 + i] * 3 + k]); boxes[t * 6 + k] = Math.min(...x) - 1e-7; boxes[t * 6 + 3 + k] = Math.max(...x) + 1e-7;
    const u = tv[t * 3 + k], v = tv[t * 3 + (k + 1) % 3], key = u < v ? u + ',' + v : v + ',' + u; E.set(key, (E.get(key) || 0) + 1);
  }
  const tree = new BoxTree(boxes); let meet = 0;
  for (let t = 0; t < T.n; t++) {
    const b = boxes.subarray(t * 6, t * 6 + 6), a = tv.slice(t * 3, t * 3 + 3);
    tree.walk((lo, hi) => [0, 1, 2].every((k) => lo[k] <= b[k + 3] && hi[k] >= b[k]), (u) => { if (u > t) { const c = tv.slice(u * 3, u * 3 + 3); if (conflict(a, P, a[0], a[1], a[2], c, P, c[0], c[1], c[2], 2e-7)) meet++; } return false; });
  }
  return { tris: T.n, open: [...E.values()].filter((n) => n !== 2).length, meet };
})()`);
const note = async (page, state, limit = 120000) => {
  await page.waitForSelector(`[data-decimate-note="${state}"]`, { timeout: limit });
  return page.locator(`[data-decimate-note="${state}"]`).first().textContent();
};
const type = async (page, sel, v) => { await page.fill(sel, v); await page.press(sel, 'Tab'); };

const { ctx, page } = await open();
console.log('  machine: ' + await machine(page));
await page.setInputFiles('[data-file-import]', { name: 'mw812-box.obj', mimeType: 'text/plain', buffer: hollowBox() });
await select(page);
await page.selectOption('[data-mod-add]', 'decimate');
await page.waitForSelector('#mc-mod-0-mode');
ok(await page.inputValue('#mc-mod-0-mode') === 'share' && await page.locator('#mc-mod-0-ratio').count() === 1 && await page.locator('#mc-mod-0-count').count() === 0, 'a new Decimate asks for a share');
ok((await page.locator('#mc-mod-0-mode option').allTextContents()).join('|') === 'Share|Triangle count', 'the choice is Share or Triangle count');
console.log('  share note: ' + await note(page, 'result'));
await page.selectOption('#mc-mod-0-mode', 'count');
await page.waitForSelector('#mc-mod-0-count');
ok(await page.inputValue('#mc-mod-0-count') === '10092' && await page.locator('#mc-mod-0-ratio').count() === 0, 'going to a count starts at the number shown', await page.inputValue('#mc-mod-0-count'));
let t0 = Date.now();
await type(page, '#mc-mod-0-count', '2,000');
await page.waitForFunction(() => /^2,?000 of /.test(document.querySelector('[data-decimate-note="result"]')?.textContent || ''), null, { timeout: 120000 });
console.log(`  2,000 reached in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${await note(page, 'result')} | ${await note(page, 'walls')}`);
let f = await faults(page);
ok(f.tris >= 1980 && f.tris <= 2020 && f.open === 0 && f.meet === 0, 'hollow box: within 1 percent of 2,000, no holes, no touching', JSON.stringify(f));
await page.screenshot({ path: path.join(OUT, '1-box-2000.png') });

// Apply, Undo, Redo
await page.click('[data-mod-apply="0"]');
const state = () => page.evaluate(`(() => { const { d } = (${mesh})(); return { mods: d.mods.length, faces: d.mesh.faceCount }; })()`);
await page.waitForFunction(`(${mesh})().d.mods.length === 0`, null, { timeout: 60000 });
let s = await state();
ok(s.faces === 2000 || (s.faces >= 1980 && s.faces <= 2020), 'Apply makes it part of the mesh', JSON.stringify(s));
await page.locator('canvas.mc-over').first().hover();
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
s = await state();
ok(s.mods === 1 && s.faces === 20184, 'Undo brings the mesh and the modifier back', JSON.stringify(s));
await page.keyboard.press('Control+y'); await page.waitForTimeout(500);
s = await state();
ok(s.mods === 0 && s.faces <= 2020, 'Redo applies it again', JSON.stringify(s));
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);

// save and reopen with the modifier on
const saved = await page.evaluate(() => window.modelcraft.fileText());
ok(/"mode":\s*"count"/.test(saved) && /"count":\s*2000/.test(saved), 'the file holds the count');
const reopen = async (text) => {
  const b = await open();
  await b.page.setInputFiles('[data-file-open]', { name: 'mw812.modelcraft', mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await select(b.page);
  await pick(b.page, '#mc-mod-0-mode');
  try { await b.page.waitForSelector('#mc-mod-0-mode', { timeout: 20000 }); } catch {
    // say what the page holds, then select once more
    const look = () => b.page.evaluate(`(() => { const { m, i, d } = (${mesh})(); return { sel: window.modelcraft.host.sel, inst: i && i.id, mods: d && d.mods, faces: d && d.mesh.faceCount, add: !!document.querySelector('[data-mod-add]'), path: window.modelcraft.host.path, insts: m.root.insts.size, said: [...document.querySelectorAll('[aria-live]')].map((e) => e.textContent.trim()).filter(Boolean).join(' / ').slice(0, 300) }; })()`);
    console.log('  no modifier row after opening: ' + JSON.stringify(await look()));
    await b.page.screenshot({ path: path.join(OUT, 'reopen-' + Date.now() + '.png') });
    await select(b.page);
    await b.page.waitForSelector('#mc-mod-0-mode', { timeout: 20000 }).catch(async () => console.log('  and after selecting again: ' + JSON.stringify(await look())));
  }
  return b;
};
const step = async (name, fn) => { try { await fn(); } catch (e) { ok(false, name, String(e.message || e).split('\n')[0]); } };
await step('save and reopen', async () => {
  const b = await reopen(saved);
  await note(b.page, 'result');
  const g = await faults(b.page);
  ok(await b.page.inputValue('#mc-mod-0-mode') === 'count' && await b.page.inputValue('#mc-mod-0-count') === '2000' && g.tris === f.tris && g.meet === 0 && g.open === 0, 'reopened: the same count and result', JSON.stringify(g));
  await b.ctx.close();
});
// a file from before: the modifier holds a share only
await step('an old file with a share', async () => {
  const j = JSON.parse(saved);
  let changed = 0;
  const walk = (o) => { if (!o || typeof o !== 'object') return; if (o.type === 'decimate' && o.params) { o.params = { ratio: 0.25 }; changed++; } else for (const v of Object.values(o)) walk(v); };
  walk(j);
  const b = await reopen(JSON.stringify(j));
  const said = await note(b.page, 'result');
  const g = await faults(b.page);
  ok(changed === 1 && await b.page.inputValue('#mc-mod-0-mode') === 'share' && await b.page.inputValue('#mc-mod-0-ratio') === '0.25' && g.tris === 5046, 'an old file with a share opens as a share', `${JSON.stringify(g)} ${said}`);
  await b.ctx.close();
});
await ctx.close();

// thin curved walls: a count that cannot be reached stops and says the number
await step('thin hollow ball', async () => {
  const b = await open(), p = b.page;
  await p.setInputFiles('[data-file-import]', { name: 'mw812-ball.obj', mimeType: 'text/plain', buffer: hollowBall() });
  await select(p);
  await pick(p, '[data-mod-add]');
  await p.selectOption('[data-mod-add]', 'decimate');
  await p.waitForSelector('#mc-mod-0-mode');
  await p.selectOption('#mc-mod-0-mode', 'count');
  await type(p, '#mc-mod-0-count', '2048');
  await p.waitForFunction(() => /^2,?0[0-4]\d of /.test(document.querySelector('[data-decimate-note="result"]')?.textContent || ''), null, { timeout: 180000 });
  let g = await faults(p);
  ok(g.tris <= 2068 && g.tris >= 2028 && g.open === 0 && g.meet === 0, 'thin hollow ball to 2,048: no crossing', JSON.stringify(g));
  await p.screenshot({ path: path.join(OUT, '2-ball-2048.png') });
  t0 = Date.now();
  await type(p, '#mc-mod-0-count', '4');
  const said = await note(p, 'stopped', 180000);
  g = await faults(p);
  ok(g.tris > 4 && said.includes(g.tris.toLocaleString('en-US')) && g.open === 0 && g.meet === 0, 'asked for 4: stops and says the number', `${said} ${JSON.stringify(g)} ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await p.screenshot({ path: path.join(OUT, '3-ball-stopped.png') });
  await b.ctx.close();
});
ok(errs.length === 0, 'no page errors', errs.slice(0, 5).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
