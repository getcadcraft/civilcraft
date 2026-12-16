#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware-nfc.mjs — MW.671 (NFC tag pocket) on the page as it ships: https://getcadcraft.com/lab/partcraft (the mesh kernel).
 * A 40 x 40 x 6 block, a real click on its top face, More > NFC tag pocket: sealed, pause at 5.4 mm (layer 27). A magnet pocket 6 mm away: warned;
 * 15 mm away (on a 90 mm block): no warning. Print check says the pause. Save, reload, open: kept. STL: the pocket is closed inside.
 *   tools/gpu-remote/run.sh --session mw671 --lab -- tools/partcraft-test/browser-hardware-nfc.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw671/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const shot = async (n) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const goto = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await built(); await pc(() => { for (const b of document.querySelectorAll('button')) if (/^not now$/i.test(b.textContent.trim())) b.click(); }); };
const open = async (text, name) => { await pc((a) => window.partcraft.openText(a.text, a.name), { text, name }); await settle(); };
const empty = () => open(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json');
/** A block w x d, 6 high, on the top plane (up is y), centered. */
const block = async (w, d) => {
  const text = await pc(async ({ w, d }) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Block'), s = S.newSketch();
    S.addRect(s, [-w / 2, -d / 2], [w / 2, d / 2]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s });
    P.addFeature(part, 'extrude', { sketch: sk.id, depth: 6 });
    return P.toJSON(part);
  }, { w, d });
  await empty(); await open(typeof text === 'string' ? text : JSON.stringify(text), 'Block.partcraft.json');
};
const feats = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features)));
const last = async () => (await feats()).at(-1);
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([, r]) => r.message || r.status));
const nfcResult = () => pc(() => { for (const f of window.partcraft.part.features) if (f.kind === 'nfcpocket') { const r = window.partcraft.regen.results.get(f.id); return { id: f.id, warning: r.warning || '', nfc: r.info && r.info.nfc }; } return null; });
const top = async () => { await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(900); };
const click = async (w) => { const [x, y] = await pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w); await page.mouse.click(x, y); await page.waitForTimeout(300); return pc(() => { const p = window.partcraft.pick; return p ? { kind: p.kind, normal: p.normal } : null; }); };
/** The command from the Features More menu when the layout shows it, else run by name (another layout puts it on a ribbon tab). */
const cmd = async (c) => {
  if (await page.locator('.pc-tools [data-features-menu] summary').isVisible()) { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); console.log('  (' + c + ' from the More menu)'); }
  else { ok(await page.locator(`[data-cmd="${c}"]`).count() > 0, c + ' is a command on the toolbar of this layout'); await pc((c) => { window.partcraft.run(c); }, c); }
  await settle();
};
const setField = async (id, k, v) => { const i = page.locator(`input[data-param-key="${id}.${k}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const select = async (id) => { await pc((id) => window.partcraft.selectFeature(id), id); await settle(); };
const panel = () => pc(() => document.querySelector('[data-props]').textContent.replace(/\s+/g, ' '));
const note = (attr) => pc((a) => { const n = document.querySelector(`[data-props] [data-${a}]`); return n ? { ...n.dataset, text: n.textContent.trim() } : null; }, attr);
const stlShells = () => pc(async () => {
  const E = await import('/assets/apps/partcraft/dev/export.js'), buf = E.stlBinary(window.partcraft.regen.mesh, 'x');
  const dv = new DataView(buf.buffer ?? buf, buf.byteOffset ?? 0), n = dv.getUint32(80, true), par = new Map(), edges = new Map();
  const find = (a) => { while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); } return a; };
  for (let t = 0; t < n; t++) {
    const ks = [0, 1, 2].map((v) => [0, 1, 2].map((c) => dv.getFloat32(84 + t * 50 + 12 + v * 12 + c * 4, true).toFixed(4)).join());
    for (const k of ks) if (!par.has(k)) par.set(k, k);
    par.set(find(ks[0]), find(ks[1])); par.set(find(ks[1]), find(ks[2]));
    for (let e = 0; e < 3; e++) { const a = ks[e], b = ks[(e + 1) % 3], key = a < b ? a + '|' + b : b + '|' + a; edges.set(key, (edges.get(key) || 0) + 1); }
  }
  return { triangles: n, shells: new Set([...par.keys()].map(find)).size, openEdges: [...edges.values()].filter((c) => c !== 2).length };
});

try {
  console.log('== ' + JSON.stringify(await machine(page)));
  await goto();
  console.log('\n== MW.671 1: a 40 x 40 x 6 block, NFC pocket clicked into the top face');
  await block(40, 40);
  await top();
  const pick = await click([0, 6, 0]);
  ok(pick && pick.kind === 'face', 'a real click picked the top face: ' + JSON.stringify(pick));
  await cmd('hardware-nfcpocket');
  let f = await last();
  ok(f.kind === 'nfcpocket' && f.tagSize === 'r25' && f.coverLayers === 3 && f.layer === 0.2 && (await bad()).length === 0, `added: ${f.kind} at ${f.at.join(', ')}, ${f.coverLayers} layers of ${f.layer}; ` + (await bad()).join(' '));
  let r = await nfcResult();
  ok(r.nfc.state === 'ok' && !r.warning && near(r.nfc.pause.z, 5.4, 1e-3) && r.nfc.pause.layer === 27, `sealed, no warning, pause ${r.nfc.pause.z} layer ${r.nfc.pause.layer} ${r.warning}`);
  const p = await note('nfc-pause');
  ok(p && /pause at 5\.4 mm \(layer 27\)/.test(p.text), 'panel: ' + (p && p.text));
  await pc(() => window.partcraft.view.view('iso')); await shot('1-pocket-panel');

  console.log('\n== MW.671 2: a magnet pocket 6 mm from the tag pocket');
  const nfcId = f.id;
  await top();
  const d = 21.75 / Math.SQRT2;   // corner: 6 mm between the two pockets
  await click([d, 6, -d]);
  await cmd('hardware-magnetpocket');
  let mg = await last();
  r = await nfcResult();
  ok(mg.kind === 'magnetpocket' && /Metal is [\d.]+ mm from the tag pocket/.test(r.warning), `magnet at ${mg.at.map((v) => v.toFixed(2)).join(', ')}: ${r.warning}`);
  ok(near(r.nfc.near[0].gap, 6, 0.8), `gap ${r.nfc.near[0]?.gap} mm`);
  await select(nfcId);
  ok(/Metal is/.test(await panel()), 'the tag pocket panel says it');
  await shot('2-metal-warning');

  console.log('\n== MW.671 2b: moved 15 mm away (a 90 mm long block)');
  await block(90, 40);
  await top(); await click([0, 6, 0]); await cmd('hardware-nfcpocket');
  const n2 = (await last()).id;
  await top(); await click([21.75, 6, 0]); await cmd('hardware-magnetpocket');
  mg = await last();
  r = await nfcResult();
  ok(/Metal is/.test(r.warning), `magnet beside it: ${r.warning}`);
  await select(mg.id);
  await pc(async ({ id }) => { const w = window.partcraft; w.commit('move magnet', () => { const g = w.part.features.find((x) => x.id === id); const n = w.part.features.find((x) => x.kind === 'nfcpocket'); g.at = [n.at[0] + 12.7 + 15 + 3.05, n.at[1]]; }); }, { id: mg.id }); await settle();
  r = await nfcResult();
  ok(!r.warning && !r.nfc.near.length, 'moved to 15 mm: the warning is gone ' + r.warning);
  await select(n2);
  ok(/No metal in this part is closer than 10 mm/.test(await panel()), 'panel: no metal nearer than 10 mm');
  await shot('3-moved-away');

  console.log('\n== MW.671 3: Print check, save, reload, STL');
  await block(40, 40); await top(); await click([0, 6, 0]); await cmd('hardware-nfcpocket');
  await setField((await last()).id, 'coverLayers', 4);
  await setField((await last()).id, 'coverLayers', 3);
  await pc(() => { window.partcraft.run('export-print'); });
  await page.waitForSelector('dialog.pc-dialog [data-print-nfc]', { timeout: 20000 }).catch(() => {});
  const line = await pc(() => document.querySelector('dialog.pc-dialog [data-print-nfc]')?.textContent || '');
  ok(/pause at 5\.4 mm \(layer 27\)/.test(line), 'Print check: ' + line);
  await shot('4-print-check');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const before = await feats();
  const st = await stlShells();
  ok(st.shells === 2 && st.openEdges === 0, `STL: ${st.triangles} triangles, ${st.shells} shells (outside and the closed pocket), open edges ${st.openEdges}`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.keyboard.press('Control+s')]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  ok(JSON.parse(text).version >= 71, 'saved file version ' + JSON.parse(text).version);
  await goto(); await open(text, 'saved.partcraft.json');
  const after = await feats(), a = after.at(-1), b = before.at(-1);
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x));   // the same fields and values, in any key order
  ok(a.kind === 'nfcpocket' && canon(a) === canon(b), 'after reload and open, every field kept' + (canon(a) === canon(b) ? '' : ' ' + canon(a) + ' vs ' + canon(b)));
  r = await nfcResult();
  ok(r.nfc.pause.layer === 27 && (await stlShells()).shells === 2, 'same pause and the pocket still closed');
} catch (e) { fail++; console.log('  FAIL ' + e.stack); await shot('error').catch(() => {}); }
ok(!problems.length, 'no page errors: ' + problems.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
