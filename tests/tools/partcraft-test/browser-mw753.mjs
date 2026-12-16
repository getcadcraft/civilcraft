#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw753.mjs — 0.15 MW.753: Tab and slot at /lab/partcraft, on the GPU workstation. Two 3 mm plates at a right angle: a real click on
 * the upright plate, Ctrl+click on the face it stands on, Features > More > Tab and slot; then undo and redo, the settings, the joint flush
 * with an edge, a longer plate, save and open again, and the flat DXF of each plate.
 *   tools/gpu-remote/run.sh --session mw753 --lab -- tools/partcraft-test/browser-mw753.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw753');
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ off: { print3d: 'user' } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const pc = (fn, a) => page.evaluate(fn, a);
const wait = (ms = 250) => page.waitForTimeout(ms);
const settle = async () => { await pc(() => window.partcraft.built()); await wait(300); await pc(() => window.partcraft.built()); };
const shot = async (name) => { await wait(400); await page.screenshot({ path: path.join(out, name + '.png') }); };
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const vol = () => pc(() => window.partcraft.regen.stats.volume);
const feat = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.type === 'tabslot') || null)));
const facts = () => pc(() => { const n = document.querySelector('[data-props] [data-tabs-count]'); return n ? { ...n.dataset, text: n.textContent } : null; });
const setField = async (key, v) => { const i = page.locator(`input[data-param-key$=".${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await wait(300); if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]'); await settle(); };
const plates = ({ bx = 60, a = 60, ay = 10 } = {}) => pc(async ([bx, a, ay]) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Stand');
  const sb = S.newSketch(); S.addRect(sb, [0, 0], [bx, 40]);
  const skb = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sb }); P.addFeature(part, 'extrude', { sketch: skb.id, depth: 3 });
  const sa = S.newSketch(); S.addRect(sa, [0, ay], [a, ay + 3]);
  const ska = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', n: [0, 0, 1], o: [0, 0, 3] }, sketch: sa }); P.addFeature(part, 'extrude', { sketch: ska.id, depth: 37 });
  return P.toJSON(part);
}, [bx, a, ay]);
/** The same part, its plates' sizes changed (the step stays in it). */
const changed = (fn) => pc(async (src) => {
  const P = await import('/assets/apps/partcraft/dev/part.js');
  const part = P.readPart(P.toJSON(window.partcraft.part));
  new Function('part', src)(part);
  return P.toJSON(part);
}, fn);
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
/** Look from the front-left, above: the -y face of the upright plate and the top of the base are both seen. */
const look = async () => {
  await pc(() => { const v = window.partcraft.view; v.view('iso'); v.fit(); }); await wait(500);
  await pc(() => { const v = window.partcraft.view, c = v.camera, t = v.controls.target, d = c.position.distanceTo(t), k = d / Math.hypot(0.5, 1, 0.8); c.up.set(0, 0, 1); c.position.set(t.x - 0.5 * k, t.y - k, t.z + 0.8 * k); c.lookAt(t); v.controls.update(); v.render?.(); v.requestRender?.(); });
  await wait(600);
};
const clickAt = async (w, ctrl) => {
  const [x, y] = await toPage(w);
  await page.mouse.move(x, y); await wait(200);
  if (ctrl) await page.keyboard.down('Control');
  await page.mouse.click(x, y);
  if (ctrl) await page.keyboard.up('Control');
  await wait(400);
};
const unzip = (buf) => {
  const files = {};
  for (let i = 0; i + 30 < buf.length && buf.readUInt32LE(i) === 0x04034b50;) {
    const size = buf.readUInt32LE(i + 18), nl = buf.readUInt16LE(i + 26), xl = buf.readUInt16LE(i + 28), name = buf.toString('utf8', i + 30, i + 30 + nl);
    files[name] = buf.toString('utf8', i + 30 + nl + xl, i + 30 + nl + xl + size);
    i += 30 + nl + xl + size;
  }
  return files;
};
const loops = (text) => {
  const L = text.split(/\r?\n/), res = [];
  for (let i = 0; i + 1 < L.length; i += 2) {
    if (L[i].trim() !== '0' || L[i + 1].trim() !== 'LWPOLYLINE') continue;
    const xs = [], ys = [];
    for (let k = i + 2; k + 1 < L.length && L[k].trim() !== '0'; k += 2) { if (L[k].trim() === '10') xs.push(+L[k + 1]); if (L[k].trim() === '20') ys.push(+L[k + 1]); }
    res.push({ w: +(Math.max(...xs) - Math.min(...xs)).toFixed(4), h: +(Math.max(...ys) - Math.min(...ys)).toFixed(4), n: xs.length });
  }
  return res;
};
const download = async (name) => {
  await page.waitForSelector('dialog[open] [data-fp-window]');
  await shot(name);
  const rows = await pc(() => [...document.querySelectorAll('dialog[open] [data-fp-part]')].map((r) => r.textContent));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog[open] button[data-key="download"]')]);
  const f = path.join(out, name + '.zip'); await dl.saveAs(f);
  return { rows, files: unzip(fs.readFileSync(f)) };
};

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  if (await page.$('input[type="password"]')) throw new Error('the lab session was not accepted: the page asks to sign in');
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
  await settle();
  console.log(await machine(page));
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default kernel');

  console.log('\n== 1. two 3 mm plates at a right angle');
  await open(await plates(), 'Stand.partcraft.json');
  const v0 = await vol();
  ok(near(v0, 13860, 0.01), 'the plates: ' + v0);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="tabslot"]'); await wait(400);
  ok((await feat()) === null && /Click a face of plate A/.test(await pc(() => document.body.innerText)), 'with nothing picked it says what to click');
  await look();
  await clickAt([40, 10, 22], false);
  await clickAt([40, 4, 3], true);
  const picked = await pc(() => window.partcraft.multi?.map((m) => m.ref?.name || m.info?.name) ?? null);
  console.log('  picked: ' + JSON.stringify(picked));
  await shot('1-picked');
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="tabslot"]'); await settle();
  let f = await feat();
  ok(f && f.count === 3 && f.gap === 0.1 && (await bad()).length === 0, `Tab and slot added by clicks (${f?.name}) ${(await bad()).join()}`);
  const v1 = await vol();
  ok(near(v1, 13836.24, 0.01), 'volume ' + v1 + ' (three 10 x 3 x 3 tabs, three 10.2 x 3.2 slots)');
  await pc((id) => window.partcraft.selectFeature(id), f.id); await settle();
  let n = await facts();
  ok(n && n.tabsCount === '3' && near(+n.tabsLength, 10, 1e-4) && near(+n.tabsA, 3, 1e-4) && near(+n.tabsB, 3, 1e-4), 'panel: ' + n?.text);
  await look(); await shot('1-joint');

  console.log('\n== 4. undo takes the whole step');
  await page.click('[data-cmd="undo"]'); await settle();
  ok((await feat()) === null && near(await vol(), v0, 0.01), 'one Undo: the step is gone, ' + (await vol()));
  await page.click('[data-cmd="redo"]'); await settle();
  ok(!!(await feat()) && near(await vol(), v1, 0.01), 'Redo brings it back');
  await pc((id) => window.partcraft.selectFeature(id), f.id); await settle();

  console.log('\n== settings in the panel');
  await setField('gap', 0.3);
  ok(near(await vol(), 13860 - 3 * 10.6 * 3.6 * 3 + 270, 0.01), 'gap 0.3: ' + (await vol()));
  await setField('gap', 0.1);
  await setField('relief', 1.5);
  ok((await bad()).length === 0 && (await vol()) < v1 - 3, 'corner relief 1.5: ' + (await vol()));
  await look(); await shot('2-relief');
  await setField('relief', 0);
  await setField('count', 40); await setField('count', 100);
  ok(/do not fit/.test((await bad()).join()) && near(await vol(), v0, 0.01), 'too many tabs refused in words: ' + (await bad()).join());
  await setField('count', 3);
  await page.selectOption('[data-props] select[data-tabs-layout]', 'spacing'); await settle();
  await setField('spacing', 16); await setField('length', 6);
  ok((await facts())?.tabsCount === '3' && (await bad()).length === 0, 'by spacing: ' + (await facts())?.text);
  await page.selectOption('[data-props] select[data-tabs-layout]', 'count'); await settle();
  await setField('length', 0);

  console.log('\n== 5. a flat DXF for each plate');
  await page.click('[data-props] [data-tabs-dxf]');
  let dx = await download('5-dxf-window');
  console.log('  files ' + Object.keys(dx.files).join(', ') + ' | ' + dx.rows.join(' | '));
  const dxfOf = (w) => dx.files[Object.keys(dx.files).find((k) => k.endsWith(`plate ${w}.dxf`))] || '';
  const a = loops(dxfOf('A')), b = loops(dxfOf('B'));
  ok(dx.rows.length === 2, 'two plates listed');
  ok(a.length === 1 && a[0].w === 60 && a[0].h === 40 && a[0].n === 16, 'plate A: one outline with three tabs ' + JSON.stringify(a));
  const holes = b.filter((q) => q.w < 20);
  ok(b.length === 4 && holes.length === 3 && holes.every((q) => near(q.w, 10.2, 1e-3) && near(q.h, 3.2, 1e-3)), 'plate B: three 10.2 x 3.2 slots ' + JSON.stringify(b));

  console.log('\n== 4. save and open again');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 }); await settle();
  await open(saved, 'Stand.partcraft.json');
  ok(!!(await feat()) && near(await vol(), v1, 0.01) && (await bad()).length === 0, 'reload and open: kept, file version ' + JSON.parse(saved).version);

  console.log('\n== 3. plate A longer');
  await open(await changed("for (const f of part.features) if (f.type === 'sketch') for (const e of f.sketch.entities) if (e.type === 'point' && e.x === 60) e.x = 90;"), 'Long.partcraft.json');
  f = await feat(); await pc((id) => window.partcraft.selectFeature(id), f.id); await settle();
  n = await facts();
  ok((await bad()).length === 0 && near(+n?.tabsJoint, 90, 1e-3) && near(+n?.tabsLength, 16, 1e-3), 'the tabs follow: ' + n?.text);
  await look(); await shot('3-longer');

  console.log('\n== 2. flush with an edge of B');
  await open(await plates({ ay: 10 }), 'Flush.partcraft.json');
  await look(); await clickAt([40, 10, 22], false); await clickAt([40, 4, 3], true);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="tabslot"]'); await settle();
  await open(await changed("const s = part.features[2].sketch; for (const e of s.entities) if (e.type === 'point') e.y -= 10;"), 'Flush.partcraft.json');
  ok((await bad()).length === 0 && near(await vol(), 13860 - 3 * 10.2 * 3.1 * 3 + 270 , 0.01), 'moved to the edge: still builds, ' + (await vol()) + ' ' + (await bad()).join());
  await look(); await shot('2-flush');
  await page.click('.pc-tools [data-cmd="export-flat-dxf"]', { force: true }).catch(async () => { await pc(() => document.querySelector('[data-cmd="export-flat-dxf"]').click()); });
  dx = await download('2-flush-dxf');
  const fb = loops(dxfOf('B'));
  ok(fb.length === 1 && fb[0].n === 16, 'Export > Flat parts as DXF: B has three open slots ' + JSON.stringify(fb));

  const help = await pc(async () => { const r = await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'no-store' }); return (await r.text()).includes('tab-and-slot'); });
  ok(help, 'the help bundle holds the Tab and slot topic');
  const errs = problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); await shot('failed').catch(() => {}); }
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
